import { apiError, json, readJsonBody, withApi } from '@/lib/api.server';
import { inspectContainer } from '@/lib/docker.server';

export const action = withApi(async ({ request }) => {
	const { id } = await readJsonBody<{ id?: string }>(request).catch(() => ({ id: '' }));

	if (!id) return apiError(422, 'id is required');

	try {
		const data = await inspectContainer(id);
		return json({ ok: true, data });
	} catch (err) {
		return json({ ok: false, error: err instanceof Error ? err.message : String(err) }, { status: 500 });
	}
});
