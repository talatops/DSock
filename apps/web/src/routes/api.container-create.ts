import { apiError, json, readJsonBody, withApi } from '@/lib/api.server';
import { withDocker } from '@/lib/with-docker.server';

type EnvPair   = { key: string; value: string };
type PortMap   = { host: string; container: string; protocol: 'tcp' | 'udp' };
type VolumeMap = { host: string; container: string; mode: 'rw' | 'ro' };

type CreateBody = {
	hostId?: string;
	image: string;
	name?: string;
	cmd?: string;
	env?: EnvPair[];
	ports?: PortMap[];
	volumes?: VolumeMap[];
	restartPolicy?: 'no' | 'always' | 'unless-stopped' | 'on-failure';
	network?: string;
	memoryMb?: number;    // 0 = unlimited
	cpuPercent?: number;  // 0 = unlimited; % of one core
};

const CPU_PERIOD = 100_000; // µs

export const action = withApi(async ({ request }) => {
	const body = await readJsonBody<CreateBody>(request);

	if (!body.image?.trim()) return apiError(422, 'image is required');

	try {
		return await withDocker(body.hostId, async docker => {
			// Build env array
			const envArr = (body.env ?? [])
				.filter(e => e.key.trim())
				.map(e => `${e.key.trim()}=${e.value}`);

			// Build port bindings
			const exposedPorts: Record<string, object> = {};
			const portBindings: Record<string, { HostIp: string; HostPort: string }[]> = {};
			for (const p of body.ports ?? []) {
				if (!p.container) continue;
				const key = `${p.container}/${p.protocol ?? 'tcp'}`;
				exposedPorts[key] = {};
				portBindings[key] = [{ HostIp: '', HostPort: p.host ?? '' }];
			}

			// Build volume bindings
			const binds = (body.volumes ?? [])
				.filter(v => v.host && v.container)
				.map(v => `${v.host}:${v.container}:${v.mode ?? 'rw'}`);

			// Resource limits
			const memoryBytes = body.memoryMb && body.memoryMb > 0
				? body.memoryMb * 1024 * 1024
				: 0;
			const cpuQuota = body.cpuPercent && body.cpuPercent > 0
				? Math.round((body.cpuPercent / 100) * CPU_PERIOD)
				: 0;

			// Parse cmd string into array
			const cmdArr = body.cmd?.trim()
				? body.cmd.trim().split(/\s+/)
				: undefined;

			const container = await docker.createContainer({
				Image: body.image.trim(),
				...(body.name?.trim() ? { name: body.name.trim() } : {}),
				...(cmdArr ? { Cmd: cmdArr } : {}),
				Env: envArr,
				ExposedPorts: exposedPorts,
				HostConfig: {
					PortBindings: portBindings,
					Binds: binds,
					RestartPolicy: { Name: body.restartPolicy ?? 'no', MaximumRetryCount: 0 },
					...(body.network ? { NetworkMode: body.network } : {}),
					...(memoryBytes > 0 ? { Memory: memoryBytes } : {}),
					...(cpuQuota > 0 ? { CpuPeriod: CPU_PERIOD, CpuQuota: cpuQuota } : {}),
				},
			});

			await container.start();
			return json({ ok: true, containerId: container.id });
		});
	} catch (err) {
		return json({ ok: false, error: err instanceof Error ? err.message : String(err) }, { status: 500 });
	}
});
