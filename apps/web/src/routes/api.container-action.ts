import { apiError, json, readJsonBody, withApi } from '@/lib/api.server';
import { withDocker } from '@/lib/with-docker.server';
import { startContainer, stopContainer, restartContainer, removeContainer } from '@/lib/docker-host.server';

export const action = withApi(async ({ request }) => {
	const { id, action: act, hostId } = await readJsonBody<{ id?: string; action?: string; hostId?: string }>(request)
		.catch(() => ({ id: '', action: '', hostId: 'local' }));

	if (!id) return apiError(422, 'id is required');
	if (!act) return apiError(422, 'action is required');

	try {
		return await withDocker(hostId, async docker => {
			if (act === 'start') await startContainer(docker, id);
			else if (act === 'stop') await stopContainer(docker, id);
			else if (act === 'restart') await restartContainer(docker, id);
			else if (act === 'remove') await removeContainer(docker, id);
			else return apiError(422, `Unknown action: ${act}`);
			return json({ ok: true, action: act, id });
		});
	} catch (err) {
		return json({ ok: false, error: err instanceof Error ? err.message : String(err) }, { status: 500 });
	}
});
