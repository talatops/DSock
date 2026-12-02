import { json, readJsonBody, withApi } from '@/lib/api.server';
import { loadHosts, getDockerForHost } from '@/lib/hosts.server';
import { updateContainerResources } from '@/lib/docker-host.server';

export const action = withApi(async ({ request }) => {
	const { hostId, id, cpuQuota, memory } = await readJsonBody<{
		hostId?: string;
		id?: string;
		cpuQuota?: number;  // in microseconds (100000 = 10% of 1 core per 100ms period)
		memory?: number;    // bytes
	}>(request);

	if (!id) return json({ ok: false, error: 'id is required' }, { status: 422 });

	const hosts = await loadHosts();
	const hostConfig = hosts.find(h => h.id === (hostId ?? 'local')) ?? hosts[0];
	if (!hostConfig) return json({ ok: false, error: 'Host not found' }, { status: 404 });

	const docker = getDockerForHost(hostConfig);

	try {
		await updateContainerResources(docker, id, { cpuQuota, memory });
		return json({ ok: true });
	} catch (err) {
		return json({ ok: false, error: err instanceof Error ? err.message : String(err) });
	}
});
