/**
 * Host-aware Docker operations.
 * All functions accept a Docker instance so they work with any host.
 */
import Docker from 'dockerode';
import os from 'node:os';

export type ContainerMetricSnapshot = {
	id: string;
	name: string;
	cpuPercent: number;
	memoryMb: number;
	memoryLimitMb: number;
};

export type ComposeGroup = {
	project: string;
	containers: Docker.ContainerInfo[];
	health: 'healthy' | 'degraded' | 'stopped';
};

export type DiskUsage = {
	images: { count: number; active: number; reclaimable: number; totalBytes: number };
	containers: { count: number; active: number; reclaimable: number; totalBytes: number };
	volumes: { count: number; reclaimable: number; totalBytes: number };
	buildCache: { count: number; reclaimable: number; totalBytes: number };
};

function errMsg(err: unknown): string {
	return err instanceof Error ? err.message : String(err);
}

async function streamToBuffer(stream: unknown): Promise<Buffer> {
	if (Buffer.isBuffer(stream)) return stream;
	if (typeof stream !== 'object' || stream === null || typeof (stream as AsyncIterable<unknown>)[Symbol.asyncIterator] !== 'function') {
		return Buffer.from(String(stream));
	}
	const chunks: Buffer[] = [];
	for await (const chunk of stream as AsyncIterable<unknown>) {
		chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk as Uint8Array));
	}
	return Buffer.concat(chunks);
}

function demux(buffer: Buffer): string {
	const out: string[] = [];
	let offset = 0;
	while (offset + 8 <= buffer.length) {
		const length = buffer.readUInt32BE(offset + 4);
		if (offset + 8 + length > buffer.length) break;
		offset += 8;
		out.push(buffer.subarray(offset, offset + length).toString('utf8'));
		offset += length;
	}
	return out.length ? out.join('') : buffer.toString('utf8');
}

export async function getDockerStatus(docker: Docker) {
	try {
		const version = await docker.version();
		return { connected: true, version: version.Version, apiVersion: version.ApiVersion };
	} catch (err) {
		return { connected: false, error: errMsg(err) };
	}
}

export async function getSystemInfo(docker: Docker) {
	// Get Docker's own info — this comes from the remote host, not the local OS
	let dockerStatus: { connected: boolean; version?: string; apiVersion?: string; error?: string };
	let dockerInfo: any = null;

	try {
		const [version, info] = await Promise.all([docker.version(), docker.info()]);
		dockerStatus = { connected: true, version: version.Version, apiVersion: version.ApiVersion };
		dockerInfo = info;
	} catch (err) {
		dockerStatus = { connected: false, error: errMsg(err) };
	}

	// Use Docker info for remote host OS details when available
	if (dockerInfo) {
		return {
			platform: dockerInfo.OSType ?? os.platform(),
			osType: dockerInfo.OperatingSystem ?? os.type(),
			osRelease: dockerInfo.KernelVersion ?? os.release(),
			hostname: dockerInfo.Name ?? os.hostname(),
			arch: dockerInfo.Architecture ?? os.arch(),
			cpus: dockerInfo.NCPU ?? os.cpus().length,
			totalMemoryMb: dockerInfo.MemTotal ? Math.round(dockerInfo.MemTotal / 1024 / 1024) : Math.round(os.totalmem() / 1024 / 1024),
			freeMemoryMb: Math.round(os.freemem() / 1024 / 1024), // local fallback
			loadavg: os.loadavg(),
			uptime: os.uptime(),
			docker: dockerStatus,
		};
	}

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

export async function listContainers(docker: Docker, all = true) {
	return docker.listContainers({ all });
}

export async function listImages(docker: Docker) {
	return docker.listImages();
}

export async function listVolumes(docker: Docker) {
	return docker.listVolumes();
}

export async function listNetworks(docker: Docker) {
	return docker.listNetworks();
}

export async function getContainerLogs(docker: Docker, id: string, tail = 200): Promise<string> {
	const stream = await docker.getContainer(id).logs({ stdout: true, stderr: true, tail, timestamps: true });
	const buffer = await streamToBuffer(stream);
	return demux(buffer);
}

export async function getAllContainerStats(docker: Docker): Promise<ContainerMetricSnapshot[]> {
	const containers = await docker.listContainers({ all: false });
	const results = await Promise.allSettled(
		containers.map(async c => {
			const stats = await docker.getContainer(c.Id).stats({ stream: false }) as any;
			const name = c.Names?.[0]?.replace(/^\//, '') ?? c.Id.slice(0, 12);
			const cpuDelta = stats.cpu_stats.cpu_usage.total_usage - stats.precpu_stats.cpu_usage.total_usage;
			const systemDelta = stats.cpu_stats.system_cpu_usage - stats.precpu_stats.system_cpu_usage;
			const numCpus = stats.cpu_stats.online_cpus ?? stats.cpu_stats.cpu_usage.percpu_usage?.length ?? 1;
			const cpuPercent = systemDelta > 0 ? (cpuDelta / systemDelta) * numCpus * 100 : 0;
			return {
				id: c.Id,
				name,
				cpuPercent: Math.round(cpuPercent * 10) / 10,
				memoryMb: Math.round(stats.memory_stats.usage / 1024 / 1024),
				memoryLimitMb: Math.round(stats.memory_stats.limit / 1024 / 1024),
			} satisfies ContainerMetricSnapshot;
		}),
	);
	return results
		.filter((r): r is PromiseFulfilledResult<ContainerMetricSnapshot> => r.status === 'fulfilled')
		.map(r => r.value);
}

export async function startContainer(docker: Docker, id: string) { await docker.getContainer(id).start(); }
export async function stopContainer(docker: Docker, id: string) { await docker.getContainer(id).stop(); }
export async function restartContainer(docker: Docker, id: string) { await docker.getContainer(id).restart(); }
export async function removeContainer(docker: Docker, id: string) { await docker.getContainer(id).remove({ force: true }); }
export async function inspectContainer(docker: Docker, id: string) { return docker.getContainer(id).inspect(); }

export async function updateContainerResources(docker: Docker, id: string, opts: { cpuQuota?: number; memory?: number }): Promise<void> {
	await docker.getContainer(id).update(opts as any);
}

export async function getDockerAlerts(docker: Docker) {
	try {
		const containers = await docker.listContainers({ all: true });
		const alerts = [];
		for (const c of containers) {
			const name = c.Names?.[0]?.replace(/^\//, '') ?? c.Id.slice(0, 12);
			const status = c.Status ?? '';
			const restartCount = (c as any).RestartCount ?? 0;
			if (restartCount > 0) alerts.push({ level: 'danger' as const, title: 'Container restarted', detail: `${name} · ${restartCount} restart(s)`, time: 'recent', type: 'Restart' });
			if (status.toLowerCase().includes('oom')) alerts.push({ level: 'danger' as const, title: 'OOM killed', detail: `${name} · ${status}`, time: 'recent', type: 'OOM' });
			if (status.toLowerCase().includes('unhealthy')) alerts.push({ level: 'warning' as const, title: 'Health check failing', detail: `${name} · ${status}`, time: 'recent', type: 'Health' });
			if (c.State === 'exited' || c.State === 'dead') alerts.push({ level: 'warning' as const, title: 'Container stopped', detail: `${name} · state: ${c.State}`, time: 'recent', type: 'State' });
		}
		return { connected: true, alerts };
	} catch (err) {
		return { connected: false, alerts: [] };
	}
}

export async function listContainersByCompose(docker: Docker) {
	const containers = await docker.listContainers({ all: true });
	const map = new Map<string, Docker.ContainerInfo[]>();
	const standalone: Docker.ContainerInfo[] = [];
	for (const c of containers) {
		const project = (c.Labels as Record<string, string>)?.['com.docker.compose.project'];
		if (project) { const g = map.get(project) ?? []; g.push(c); map.set(project, g); }
		else standalone.push(c);
	}
	const groups: ComposeGroup[] = [];
	for (const [project, ctrs] of map.entries()) {
		const running = ctrs.filter(c => c.State === 'running').length;
		groups.push({ project, containers: ctrs, health: running === ctrs.length ? 'healthy' : running === 0 ? 'stopped' : 'degraded' });
	}
	return { groups, standalone };
}

export async function getDiskUsage(docker: Docker): Promise<DiskUsage> {
	const df = await (docker as any).df() as any;
	const sumSize = (arr: any[]) => arr?.reduce((s: number, x: any) => s + (x.Size ?? 0), 0) ?? 0;
	const sumReclaimable = (arr: any[]) => arr?.reduce((s: number, x: any) => s + (x.SharedSize === -1 ? 0 : (x.ReclaimableSize ?? 0)), 0) ?? 0;
	return {
		images: { count: df.Images?.length ?? 0, active: df.Images?.filter((i: any) => i.Containers > 0).length ?? 0, totalBytes: sumSize(df.Images), reclaimable: df.Images?.filter((i: any) => i.Containers === 0).reduce((s: number, i: any) => s + i.Size, 0) ?? 0 },
		containers: { count: df.Containers?.length ?? 0, active: df.Containers?.filter((c: any) => c.State === 'running').length ?? 0, totalBytes: df.Containers?.reduce((s: number, c: any) => s + (c.SizeRw ?? 0), 0) ?? 0, reclaimable: df.Containers?.filter((c: any) => c.State !== 'running').reduce((s: number, c: any) => s + (c.SizeRw ?? 0), 0) ?? 0 },
		volumes: { count: df.Volumes?.length ?? 0, totalBytes: sumSize(df.Volumes), reclaimable: sumReclaimable(df.Volumes) },
		buildCache: { count: df.BuildCache?.length ?? 0, totalBytes: sumSize(df.BuildCache), reclaimable: sumSize(df.BuildCache?.filter((b: any) => !b.InUse)) },
	};
}

export async function pruneSystem(docker: Docker, options: {
	containers?: boolean;
	images?: boolean;
	volumes?: boolean;
	networks?: boolean;
	buildCache?: boolean;
} = {}) {
	// Default: prune everything including build cache
	const all = Object.keys(options).length === 0;
	const results: Record<string, unknown> = {};

	if (all || options.containers) {
		results.containers = await docker.pruneContainers().catch(e => ({ error: e.message }));
	}
	if (all || options.images) {
		results.images = await docker.pruneImages({ filters: { dangling: ['false'] } }).catch(e => ({ error: e.message }));
	}
	if (all || options.volumes) {
		results.volumes = await docker.pruneVolumes().catch(e => ({ error: e.message }));
	}
	if (all || options.networks) {
		results.networks = await docker.pruneNetworks().catch(e => ({ error: e.message }));
	}
	if (all || options.buildCache) {
		// pruneBuilder clears the build cache — equivalent to docker builder prune -af
		results.buildCache = await (docker as any).pruneBuilder({ all: true }).catch((e: Error) => ({ error: e.message }));
	}

	return results;
}

/** Containers missing a meaningful restart policy */
export async function getNoRestartPolicyContainers(docker: Docker) {
	const containers = await docker.listContainers({ all: true });
	const bad = [];
	for (const c of containers) {
		if (c.State !== 'running') continue;
		const policy = (c as any).HostConfig?.RestartPolicy?.Name ?? '';
		if (!policy || policy === 'no') {
			bad.push({ id: c.Id, name: c.Names?.[0]?.replace(/^\//, '') ?? c.Id.slice(0, 12), image: c.Image });
		}
	}
	return bad;
}
