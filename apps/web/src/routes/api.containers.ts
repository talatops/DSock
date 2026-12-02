import { json, readJsonBody, withApi } from '@/lib/api.server';
import { withDocker } from '@/lib/with-docker.server';
import { listContainers } from '@/lib/docker-host.server';

export const action = withApi(async ({ request }) => {
	const { all, hostId } = await readJsonBody<{ all?: boolean; hostId?: string }>(request)
		.catch(() => ({ all: true, hostId: 'local' }));
	try {
		return await withDocker(hostId, async docker => {
			const containers = await listContainers(docker, all ?? true);
			return json({ connected: true, containers });
		});
	} catch (err) {
		return json({ connected: false, error: err instanceof Error ? err.message : String(err), containers: [] });
	}
});
