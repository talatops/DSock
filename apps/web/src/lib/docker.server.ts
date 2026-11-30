import Docker from 'dockerode';
import os from 'node:os';

export type DockerStatus = {
	connected: boolean;
	version?: string;
	apiVersion?: string;
	error?: string;
};

export type SystemInfo = {
	platform: string;
	osType: string;
	osRelease: string;
	hostname: string;
	arch: string;
	cpus: number;
	totalMemoryMb: number;
	freeMemoryMb: number;
	loadavg: number[];
	uptime: number;
	docker: DockerStatus;
};

export type DockerAlert = {
	level: 'warning' | 'danger' | 'success';
	title: string;
	detail: string;
	time: string;
	type: string;
};

const errMsg = (err: unknown): string => (err instanceof Error ? err.message : String(err));

let dockerInstance: Docker | null = null;

/**
 * dockerode auto-detects the Docker engine socket on Linux
 * (`/var/run/docker.sock`), the named pipe on Windows
 * (`//./pipe/docker_engine`), and the `DOCKER_HOST` env var. We keep a single
 * lazy instance; every call below fails gracefully when Docker is absent.
 */
function getDocker(): Docker {
	if (!dockerInstance) {
		dockerInstance = new Docker();
	}
	return dockerInstance;
}

export async function getDockerStatus(): Promise<DockerStatus> {
	try {
		const version = await getDocker().version();
		return { connected: true, version: version.Version, apiVersion: version.ApiVersion };
	} catch (err) {
		return { connected: false, error: errMsg(err) };
	}
}

export async function getSystemInfo(): Promise<SystemInfo> {
	const dockerStatus = await getDockerStatus();
	return {
		platform: os.platform(),
		osType: os.type(),
		osRelease: os.release(),
		hostname: os.hostname(),
		arch: os.arch(),
		cpus: os.cpus().length,
		totalMemoryMb: Math.round(os.totalmem() / 1024 / 1024),
		freeMemoryMb: Math.round(os.freemem() / 1024 / 1024),
		loadavg: os.loadavg(),
		uptime: os.uptime(),
		docker: dockerStatus,
	};
}

export async function listContainers(all = true) {
	return getDocker().listContainers({ all });
}

export async function listImages() {
	return getDocker().listImages();
}

export async function listVolumes() {
	return getDocker().listVolumes();
}

export async function listNetworks() {
	return getDocker().listNetworks();
}

async function streamToBuffer(stream: unknown): Promise<Buffer> {
	if (Buffer.isBuffer(stream)) {
		return stream;
	}

	if (typeof stream !== 'object' || stream === null || typeof (stream as AsyncIterable<unknown>)[Symbol.asyncIterator] !== 'function') {
		return Buffer.from(String(stream));
	}

	const chunks: Buffer[] = [];

	for await (const chunk of stream as AsyncIterable<unknown>) {
		chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk as Uint8Array));
	}

	return Buffer.concat(chunks);
}

/** Docker multiplexes stdout/stderr into 8-byte-framed chunks; demux when present. */
function demux(buffer: Buffer): string {
	const out: string[] = [];
	let offset = 0;

	while (offset + 8 <= buffer.length) {
		const length = buffer.readUInt32BE(offset + 4);

		if (offset + 8 + length > buffer.length) {
			break;
		}

		offset += 8;
		out.push(buffer.subarray(offset, offset + length).toString('utf8'));
		offset += length;
	}

	return out.length ? out.join('') : buffer.toString('utf8');
}

export async function getContainerLogs(id: string, tail = 200): Promise<string> {
	const container = getDocker().getContainer(id);
	const stream = await container.logs({ stdout: true, stderr: true, tail, timestamps: true });
	const buffer = await streamToBuffer(stream);
	return demux(buffer);
}

export async function getContainerStats(id: string) {
	const container = getDocker().getContainer(id);
	return container.stats({ stream: false });
}

export type ContainerMetricSnapshot = {
	id: string;
	name: string;
	cpuPercent: number;
	memoryMb: number;
	memoryLimitMb: number;
};

/**
 * Fetches one-shot stats for every running container and returns normalised
 * CPU % and memory figures. Containers that fail to report are skipped.
 */
export async function getAllContainerStats(): Promise<ContainerMetricSnapshot[]> {
	const containers = await getDocker().listContainers({ all: false }); // running only

	const results = await Promise.allSettled(
		containers.map(async (c) => {
			const stats = await getDocker().getContainer(c.Id).stats({ stream: false }) as any;
			const name = c.Names?.[0]?.replace(/^\//, '') ?? c.Id.slice(0, 12);

			// CPU delta calculation per Docker docs
			const cpuDelta = stats.cpu_stats.cpu_usage.total_usage - stats.precpu_stats.cpu_usage.total_usage;
			const systemDelta = stats.cpu_stats.system_cpu_usage - stats.precpu_stats.system_cpu_usage;
			const numCpus = stats.cpu_stats.online_cpus ?? stats.cpu_stats.cpu_usage.percpu_usage?.length ?? 1;
			const cpuPercent = systemDelta > 0 ? (cpuDelta / systemDelta) * numCpus * 100 : 0;

			const memoryMb = stats.memory_stats.usage / 1024 / 1024;
			const memoryLimitMb = stats.memory_stats.limit / 1024 / 1024;

			return {
				id: c.Id,
				name,
				cpuPercent: Math.round(cpuPercent * 10) / 10,
				memoryMb: Math.round(memoryMb),
				memoryLimitMb: Math.round(memoryLimitMb),
			} satisfies ContainerMetricSnapshot;
		}),
	);

	return results
		.filter((r): r is PromiseFulfilledResult<ContainerMetricSnapshot> => r.status === 'fulfilled')
		.map((r) => r.value);
}

export async function startContainer(id: string): Promise<void> {
	await getDocker().getContainer(id).start();
}

export async function stopContainer(id: string): Promise<void> {
	await getDocker().getContainer(id).stop();
}

export async function restartContainer(id: string): Promise<void> {
	await getDocker().getContainer(id).restart();
}

export async function removeContainer(id: string): Promise<void> {
	await getDocker().getContainer(id).remove({ force: true });
}

export async function inspectContainer(id: string) {
	return getDocker().getContainer(id).inspect();
}

/** Groups containers by their `com.docker.compose.project` label. */
export type ComposeGroup = {
	project: string;
	containers: Docker.ContainerInfo[];
	health: 'healthy' | 'degraded' | 'stopped';
};

export async function listContainersByCompose(): Promise<{ groups: ComposeGroup[]; standalone: Docker.ContainerInfo[] }> {
	const containers = await getDocker().listContainers({ all: true });
	const map = new Map<string, Docker.ContainerInfo[]>();
	const standalone: Docker.ContainerInfo[] = [];

	for (const c of containers) {
		const project = (c.Labels as Record<string, string>)?.['com.docker.compose.project'];
		if (project) {
			const group = map.get(project) ?? [];
			group.push(c);
			map.set(project, group);
		} else {
			standalone.push(c);
		}
	}

	const groups: ComposeGroup[] = [];
	for (const [project, ctrs] of map.entries()) {
		const running = ctrs.filter((c) => c.State === 'running').length;
		const health: ComposeGroup['health'] =
			running === ctrs.length ? 'healthy' : running === 0 ? 'stopped' : 'degraded';
		groups.push({ project, containers: ctrs, health });
	}

	return { groups, standalone };
}

/** Derive alerts from current container states (restarts, OOM, health, exits). */
export async function getDockerAlerts(): Promise<{ connected: boolean; alerts: DockerAlert[] }> {
	try {
		const containers = await getDocker().listContainers({ all: true });
		const alerts: DockerAlert[] = [];

		for (const c of containers) {
			const name = c.Names?.[0]?.replace(/^\//, '') ?? c.Id.slice(0, 12);
			const status = c.Status ?? '';

			const restartCount = (c as { RestartCount?: number }).RestartCount ?? 0;
			if (restartCount > 0) {
				alerts.push({
					level: 'danger',
					title: 'Container restarted',
					detail: `${name} · ${restartCount} restart(s) · state: ${c.State}`,
					time: 'recent',
					type: 'Restart',
				});
			}

			if (status.toLowerCase().includes('oom') || status.toLowerCase().includes('out of memory')) {
				alerts.push({
					level: 'danger',
					title: 'OOM killed',
					detail: `${name} · ${status}`,
					time: 'recent',
					type: 'OOM',
				});
			}

			if (status.toLowerCase().includes('unhealthy')) {
				alerts.push({
					level: 'warning',
					title: 'Health check failing',
					detail: `${name} · ${status}`,
					time: 'recent',
					type: 'Health',
				});
			}

			if (c.State === 'exited' || c.State === 'dead') {
				alerts.push({
					level: 'warning',
					title: 'Container stopped',
					detail: `${name} · state: ${c.State}`,
					time: 'recent',
					type: 'State',
				});
			}
		}

		return { connected: true, alerts };
	} catch (err) {
		return { connected: false, alerts: [] };
	}
}
