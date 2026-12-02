import { json, readJsonBody, withApi } from '@/lib/api.server';
import { loadHosts } from '@/lib/hosts.server';
import { withDockerMulti } from '@/lib/with-docker.server';
import {
	getSystemInfo, listContainers, listImages, listVolumes,
	listNetworks, getAllContainerStats, getDockerAlerts,
} from '@/lib/docker-host.server';

function settled<T>(r: PromiseSettledResult<unknown>, fallback: T): T {
	return r.status === 'fulfilled' ? (r.value as T) : fallback;
}

export const action = withApi(async ({ request }) => {
	const { hostId } = await readJsonBody<{ hostId?: string }>(request)
		.catch(() => ({ hostId: 'local' }));

	try {
		const hosts = await loadHosts();
		const host = hosts.find(h => h.id === (hostId ?? 'local')) ?? hosts[0];

		const results = await withDockerMulti(hostId, [
			docker => getSystemInfo(docker),
			docker => listContainers(docker, true),
			docker => getAllContainerStats(docker),
			docker => getDockerAlerts(docker),
			docker => listVolumes(docker),
			docker => listNetworks(docker),
			docker => listImages(docker),
		]);

		const [sysR, containersR, metricsR, alertsR, volumesR, networksR, imagesR] = results;

		const sys = settled<ReturnType<typeof getSystemInfo> extends Promise<infer T> ? T : never>(sysR, null as any);

		return json({
			hostId: host.id,
			hostLabel: host.label,
			connected: (sys as any)?.docker?.connected ?? false,
			system: sys,
			containers: settled<unknown[]>(containersR, []),
			snapshots: settled<unknown[]>(metricsR, []),
			alerts: settled<{ connected: boolean; alerts: unknown[] }>(alertsR, { connected: false, alerts: [] }),
			volumes: settled<{ Volumes: unknown[] }>(volumesR, { Volumes: [] }),
			networks: settled<unknown[]>(networksR, []),
			images: settled<unknown[]>(imagesR, []),
		});
	} catch (err) {
		return json({ connected: false, error: err instanceof Error ? err.message : String(err) });
	}
});
