import { json, readJsonBody, withApi } from '@/lib/api.server';
import { withDocker } from '@/lib/with-docker.server';
import { listContainersByCompose } from '@/lib/docker-host.server';

export const action = withApi(async ({ request }) => {
	const { hostId } = await readJsonBody<{ hostId?: string }>(request).catch(() => ({ hostId: 'local' }));
	try {
		return await withDocker(hostId, async docker => {
			const result = await listContainersByCompose(docker);
			return json({ connected: true, ...result });
		});
	} catch (err) {
		return json({ connected: false, error: err instanceof Error ? err.message : String(err), groups: [], standalone: [] });
	}
});
