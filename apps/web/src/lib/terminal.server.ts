/**
 * Docker exec terminal over WebSocket.
 *
 * Protocol (all JSON):
 *   Client → Server:
 *     { type: 'resize', cols: number, rows: number }
 *     { type: 'input',  data: string }         ← base64-encoded keystrokes
 *
 *   Server → Client:
 *     { type: 'output', data: string }          ← base64-encoded PTY output
 *     { type: 'exit',   code: number }
 *     { type: 'error',  message: string }
 *     { type: 'ready' }                         ← exec session started
 */
import type { IncomingMessage } from 'node:http';
import type { Duplex } from 'node:stream';
import { WebSocket, WebSocketServer } from 'ws';
import Docker from 'dockerode';
import { isAuthenticated } from '@/lib/auth.server';
import { loadHosts, getDockerForHostAsync } from '@/lib/hosts.server';

export const TERMINAL_PATH = '/terminal';

type TerminalMessage =
	| { type: 'resize'; cols: number; rows: number }
	| { type: 'input'; data: string };

function send(ws: WebSocket, msg: object): void {
	if (ws.readyState === WebSocket.OPEN) {
		ws.send(JSON.stringify(msg));
	}
}

async function findShell(docker: Docker, containerId: string): Promise<string> {
	// Try bash first, fall back to sh
	for (const shell of ['/bin/bash', '/bin/sh', 'sh']) {
		try {
			const exec = await docker.getContainer(containerId).exec({
				Cmd: [shell, '-c', 'echo ok'],
				AttachStdout: true,
				AttachStderr: true,
			});
			const stream = await exec.start({ Detach: false });
			await new Promise<void>(resolve => {
				(stream as any).on('data', () => {});
				(stream as any).on('end', resolve);
				(stream as any).on('error', resolve);
				setTimeout(resolve, 1000);
			});
			const info = await exec.inspect();
			if (info.ExitCode === 0) return shell;
		} catch {
			continue;
		}
	}
	return '/bin/sh';
}

async function handleTerminal(ws: WebSocket, containerId: string, hostId: string, cols: number, rows: number): Promise<void> {
	let execInstance: Docker.Exec | null = null;
	let execStream: NodeJS.ReadWriteStream | null = null;

	try {
		const hosts = await loadHosts();
		const hostConfig = hosts.find(h => h.id === hostId) ?? hosts[0];
		const { docker, cleanup } = await getDockerForHostAsync(hostConfig);

		// Verify container is running
		const containerInfo = await docker.getContainer(containerId).inspect();
		if (!containerInfo.State.Running) {
			send(ws, { type: 'error', message: 'Container is not running' });
			ws.close();
			cleanup();
			return;
		}

		const shell = await findShell(docker, containerId);

		execInstance = await docker.getContainer(containerId).exec({
			Cmd: [shell],
			AttachStdin: true,
			AttachStdout: true,
			AttachStderr: true,
			Tty: true,
			Env: ['TERM=xterm-256color'],
		});

		execStream = await execInstance.start({
			Detach: false,
			Tty: true,
			hijack: true,
		}) as unknown as NodeJS.ReadWriteStream;

		// Notify client the terminal is ready
		send(ws, { type: 'ready', shell });

		// Set initial size
		try { await execInstance.resize({ w: cols, h: rows }); } catch { /* ignore */ }

		// PTY output → WebSocket
		(execStream as any).on('data', (chunk: Buffer) => {
			send(ws, { type: 'output', data: chunk.toString('base64') });
		});

		(execStream as any).on('end', async () => {
			try {
				const info = await execInstance!.inspect();
				send(ws, { type: 'exit', code: info.ExitCode ?? 0 });
			} catch {
				send(ws, { type: 'exit', code: 0 });
			}
			ws.close();
			cleanup();
		});

		(execStream as any).on('error', (err: Error) => {
			send(ws, { type: 'error', message: err.message });
			ws.close();
			cleanup();
		});

		// WebSocket input → PTY
		ws.on('message', (raw) => {
			try {
				const msg = JSON.parse(String(raw)) as TerminalMessage;
				if (msg.type === 'input' && execStream) {
					const buf = Buffer.from(msg.data, 'base64');
					(execStream as any).write(buf);
				} else if (msg.type === 'resize' && execInstance) {
					execInstance.resize({ w: msg.cols, h: msg.rows }).catch(() => {});
				}
			} catch { /* malformed message */ }
		});

		// Cleanup on disconnect
		ws.on('close', () => {
			try { (execStream as any)?.destroy?.(); } catch { /* ignore */ }
			cleanup();
		});

	} catch (err) {
		send(ws, { type: 'error', message: err instanceof Error ? err.message : String(err) });
		ws.close();
	}
}

export function createTerminalServer() {
	const wss = new WebSocketServer({ noServer: true });

	const handleUpgrade = (req: IncomingMessage, socket: Duplex, head: Buffer): boolean => {
		let url: URL;
		try {
			url = new URL(req.url ?? '/', 'http://localhost');
		} catch {
			return false;
		}

		if (url.pathname !== TERMINAL_PATH) return false;

		// Auth check
		const webReq = new Request(`http://localhost${req.url}`, {
			headers: Object.fromEntries(
				Object.entries(req.headers).map(([k, v]) => [k, Array.isArray(v) ? v.join(', ') : v ?? ''])
			),
		});
		if (process.env.HARBOR_PASSWORD_HASH && !isAuthenticated(webReq)) {
			socket.end('HTTP/1.1 401 Unauthorized\r\nConnection: close\r\n\r\n');
			return true;
		}

		const containerId = url.searchParams.get('containerId') ?? '';
		const hostId = url.searchParams.get('hostId') ?? 'local';
		const cols = parseInt(url.searchParams.get('cols') ?? '120', 10);
		const rows = parseInt(url.searchParams.get('rows') ?? '30', 10);

		if (!containerId) {
			socket.end('HTTP/1.1 400 Bad Request\r\nConnection: close\r\n\r\n');
			return true;
		}

		wss.handleUpgrade(req, socket, head, (ws) => {
			handleTerminal(ws, containerId, hostId, cols, rows);
		});

		return true;
	};

	return { handleUpgrade };
}
