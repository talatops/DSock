import { apiError, json, readJsonBody, withApi } from '@/lib/api.server';
import { withDocker } from '@/lib/with-docker.server';
import { getContainerLogs } from '@/lib/docker-host.server';

export const action = withApi(async ({ request }) => {
	const { id, tail, hostId } = await readJsonBody<{ id?: string; tail?: number; hostId?: string }>(request)
		.catch(() => ({ id: '', tail: 200, hostId: 'local' }));

	if (!id) return apiError(422, 'id is required');

	try {
		return await withDocker(hostId, async docker => {
			const logs = await getContainerLogs(docker, id, tail ?? 200);
			return json({ connected: true, logs });
		});
	} catch (err) {
		return json({ connected: false, error: err instanceof Error ? err.message : String(err), logs: '' });
	}
});
