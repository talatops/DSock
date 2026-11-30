import { apiError, json, readJsonBody, withApi } from '@/lib/api.server';
import { getContainerLogs } from '@/lib/docker.server';

// public-route: returns logs for a single detected container (infrastructure metadata)
export const action = withApi(async ({ request }) => {
	const { id, tail } = await readJsonBody<{ id?: string; tail?: number }>(request).catch(() => ({ id: '', tail: 200 }));

	if (!id) {
		return apiError(422, 'id is required');
	}

	try {
		const logs = await getContainerLogs(id, tail ?? 200);
		return json({ connected: true, logs });
	} catch (err) {
		return json({ connected: false, error: err instanceof Error ? err.message : String(err), logs: '' });
	}
});
