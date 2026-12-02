import { apiError, json, readJsonBody, withApi } from '@/lib/api.server';
import { withDocker } from '@/lib/with-docker.server';
import { inspectContainer } from '@/lib/docker-host.server';

export const action = withApi(async ({ request }) => {
	const { id, hostId } = await readJsonBody<{ id?: string; hostId?: string }>(request)
		.catch(() => ({ id: '', hostId: 'local' }));

	if (!id) return apiError(422, 'id is required');

	try {
		return await withDocker(hostId, async docker => {
			const data = await inspectContainer(docker, id);
			return json({ ok: true, data });
		});
	} catch (err) {
		return json({ ok: false, error: err instanceof Error ? err.message : String(err) }, { status: 500 });
	}
});
