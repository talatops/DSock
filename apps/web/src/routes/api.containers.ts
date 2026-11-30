import { json, readJsonBody, withApi } from '@/lib/api.server';
import { listContainers } from '@/lib/docker.server';

// public-route: lists Docker containers detected on the host (infrastructure metadata)
export const action = withApi(async ({ request }) => {
	const { all } = await readJsonBody<{ all?: boolean }>(request).catch(() => ({ all: true }));

	try {
		const containers = await listContainers(all ?? true);
		return json({ connected: true, containers });
	} catch (err) {
		return json({ connected: false, error: err instanceof Error ? err.message : String(err), containers: [] });
	}
});
