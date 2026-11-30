import { json, readJsonBody, withApi } from '@/lib/api.server';
import { loadThresholds, saveThresholds } from '@/lib/thresholds.server';

export const loader = withApi(async () => {
	return json(await loadThresholds());
});

export const action = withApi(async ({ request }) => {
	const body = await readJsonBody<unknown>(request);
	await saveThresholds(body as Parameters<typeof saveThresholds>[0]);
	return json({ ok: true });
});
