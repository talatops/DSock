/**
 * Multi-host Docker registry.
 *
 * Local/TCP: cached dockerode instances, requests in parallel.
 * SSH: one persistent SSH connection + one persistent Docker client per host.
 *      The Docker client uses an http.Agent that opens one SSH channel per
 *      HTTP request, sequentially queued so the SSH server isn't flooded.
 */
import fs from 'node:fs/promises';
import http from 'node:http';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import Docker from 'dockerode';
import { Client as SshClient } from 'ssh2';

const appDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const FILE = path.join(appDir, 'hosts.json');

export type HostType = 'local' | 'tcp' | 'ssh';

export type HostConfig = {
	id: string;
	label: string;
	type: HostType;
	host?: string;
	port?: number;
	tls?: boolean;
	sshHost?: string;
	sshPassword?: string;
	sshPort?: number;
};

const DEFAULT_HOSTS: HostConfig[] = [{ id: 'local', label: 'Local', type: 'local' }];

// ─── Persistence ─────────────────────────────────────────────────────────────

export async function loadHosts(): Promise<HostConfig[]> {
	try {
		const raw = await fs.readFile(FILE, 'utf8');
		const parsed = JSON.parse(raw) as HostConfig[];
		if (!Array.isArray(parsed) || parsed.length === 0) return DEFAULT_HOSTS;
		return parsed;
	} catch {
		return DEFAULT_HOSTS;
	}
}

export async function saveHosts(hosts: HostConfig[]): Promise<void> {
	await fs.writeFile(FILE, JSON.stringify(hosts, null, 2), 'utf8');
	// Destroy all cached instances so they reconnect with new config
	for (const entry of sshCache.values()) entry.destroy();
	sshCache.clear();
	localCache.clear();
}

// ─── Local / TCP cache ───────────────────────────────────────────────────────

const localCache = new Map<string, Docker>();

function getLocalDocker(config: HostConfig): Docker {
	if (localCache.has(config.id)) return localCache.get(config.id)!;
	const docker = config.type === 'local'
		? new Docker()
		: new Docker({ host: config.host ?? 'localhost', port: config.port ?? 2375, protocol: config.tls ? 'https' : 'http' } as any);
	localCache.set(config.id, docker);
	return docker;
}

// ─── SSH queued agent ────────────────────────────────────────────────────────

/**
 * http.Agent that serialises Docker HTTP requests through SSH channels.
 * Each request gets one forwarded stream. Requests queue if one is in flight.
 *
 * The correct way to inject a socket into Node's http.ClientRequest is to
 * call addRequest() and then emit 'socket' on the request — which is exactly
 * what http.Agent does internally. We override addRequest to do this with
 * our SSH stream instead of a TCP socket.
 */
class SshQueuedAgent extends http.Agent {
	private ssh: SshClient;
	private queue: Array<http.ClientRequest> = [];
	private busy = false;
	private destroyed = false;
	readonly DOCKER_SOCK = '/var/run/docker.sock';

	constructor(ssh: SshClient) {
		super({ keepAlive: false, maxSockets: 1 });
		this.ssh = ssh;
		this.setMaxListeners(100);
	}

	addRequest(req: http.ClientRequest, _opts: unknown): void {
		this.queue.push(req);
		process.nextTick(() => this.processNext());
	}

	private processNext(): void {
		if (this.busy || this.queue.length === 0 || this.destroyed) return;
		const req = this.queue.shift()!;
		this.busy = true;

		this.ssh.openssh_forwardOutStreamLocal(this.DOCKER_SOCK, (err, stream) => {
			if (err || !stream) {
				this.busy = false;
				req.destroy(new Error(err ? err.message : 'No stream returned'));
				this.processNext();
				return;
			}

			stream.setMaxListeners(20);
			const socket = stream as unknown as net.Socket;

			socket.once('close', () => {
				this.busy = false;
				this.processNext();
			});
			socket.once('error', () => {
				this.busy = false;
				this.processNext();
			});

			// Hand the socket to the request — this is how http.Agent does it
			req.onSocket(socket);
		});
	}

	destroy(): void {
		this.destroyed = true;
		this.queue.length = 0;
		super.destroy();
	}
}

// ─── SSH connection cache ────────────────────────────────────────────────────

type SshEntry = {
	docker: Docker;
	agent: SshQueuedAgent;
	ssh: SshClient;
	destroy: () => void;
};

const sshCache = new Map<string, SshEntry>();

function connectSsh(config: HostConfig): Promise<SshEntry> {
	return new Promise((resolve, reject) => {
		const target = config.sshHost ?? 'root@localhost';
		const at = target.lastIndexOf('@');
		const username = at > 0 ? target.slice(0, at) : 'root';
		const hostname = at > 0 ? target.slice(at + 1) : target;
		const port = config.sshPort ?? 22;

		const ssh = new SshClient();
		ssh.setMaxListeners(100);

		ssh.once('ready', () => {
			const agent = new SshQueuedAgent(ssh);

			const docker = new Docker({ host: 'localhost', port: 2375, protocol: 'http' } as any);
			const modem = (docker as any).modem;
			modem.agent = agent;
			modem.socketPath = undefined;

			const destroy = () => {
				agent.destroy();
				try { ssh.end(); } catch { /* ignore */ }
				sshCache.delete(config.id);
			};

			const entry: SshEntry = { docker, agent, ssh, destroy };
			sshCache.set(config.id, entry);

			ssh.on('error', () => { entry.destroy(); });
			ssh.on('close', () => { sshCache.delete(config.id); });

			resolve(entry);
		});

		ssh.once('error', err => {
			sshCache.delete(config.id);
			reject(new Error(`SSH error: ${err.message}`));
		});

		ssh.connect({
			host: hostname,
			port,
			username,
			...(config.sshPassword
				? { password: config.sshPassword }
				: { agent: process.env.SSH_AUTH_SOCK }),
			readyTimeout: 20_000,
			keepaliveInterval: 20_000,
			keepaliveCountMax: 5,
		});
	});
}

async function getSshEntry(config: HostConfig): Promise<SshEntry> {
	const existing = sshCache.get(config.id);
	if (existing) return existing;
	return connectSsh(config);
}

// ─── Public API ───────────────────────────────────────────────────────────────

export function getDockerForHost(config: HostConfig): Docker {
	if (config.type === 'ssh') return sshCache.get(config.id)?.docker ?? new Docker();
	return getLocalDocker(config);
}

export async function getDockerForHostAsync(
	config: HostConfig,
): Promise<{ docker: Docker; cleanup: () => void }> {
	if (config.type === 'ssh') {
		const entry = await getSshEntry(config);
		// cleanup is a no-op — connection stays alive for reuse
		return { docker: entry.docker, cleanup: () => {} };
	}
	return { docker: getLocalDocker(config), cleanup: () => {} };
}

export function closeSshDocker(_docker: Docker): void { /* no-op */ }

export async function pingHost(config: HostConfig): Promise<{ ok: boolean; version?: string; error?: string }> {
	try {
		// Force fresh connection for ping
		if (config.type === 'ssh') {
			sshCache.get(config.id)?.destroy();
		}
		const { docker } = await getDockerForHostAsync(config);
		const info = await docker.version();
		return { ok: true, version: info.Version };
	} catch (err) {
		return { ok: false, error: err instanceof Error ? err.message : String(err) };
	}
}
