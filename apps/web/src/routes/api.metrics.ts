import { json, withApi } from '@/lib/api.server';
import { getAllContainerStats } from '@/lib/docker.server';

// public-route: aggregated CPU/memory snapshot across all running containers
export const action = withApi(async () => {
	try {
		const snapshots = await getAllContainerStats();
		return json({ connected: true, snapshots });
	} catch (err) {
		return json({ connected: false, error: err instanceof Error ? err.message : String(err), snapshots: [] });
	}
});
