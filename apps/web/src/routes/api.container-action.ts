import { apiError, json, readJsonBody, withApi } from '@/lib/api.server';
import { startContainer, stopContainer, restartContainer, removeContainer } from '@/lib/docker.server';

type ActionBody = { id?: string; action?: string };

export const action = withApi(async ({ request }) => {
	const { id, action: act } = await readJsonBody<ActionBody>(request).catch(() => ({ id: '', action: '' }));

	if (!id) return apiError(422, 'id is required');
	if (!act) return apiError(422, 'action is required');

	try {
		if (act === 'start') await startContainer(id);
		else if (act === 'stop') await stopContainer(id);
		else if (act === 'restart') await restartContainer(id);
		else if (act === 'remove') await removeContainer(id);
		else return apiError(422, `Unknown action: ${act}`);

		return json({ ok: true, action: act, id });
	} catch (err) {
		return json({ ok: false, error: err instanceof Error ? err.message : String(err) }, { status: 500 });
	}
});
