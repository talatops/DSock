import { json, readJsonBody, withApi } from '@/lib/api.server';
import { withDocker } from '@/lib/with-docker.server';
import { listVolumes } from '@/lib/docker-host.server';

export const action = withApi(async ({ request }) => {
	const { hostId } = await readJsonBody<{ hostId?: string }>(request).catch(() => ({ hostId: 'local' }));
	try {
		return await withDocker(hostId, async docker => {
			const volumes = await listVolumes(docker);
			return json({ connected: true, volumes });
		});
	} catch (err) {
		return json({ connected: false, error: err instanceof Error ? err.message : String(err), volumes: { Volumes: [] } });
	}
});
