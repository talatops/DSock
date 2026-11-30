import { json, withApi } from '@/lib/api.server';
import { listNetworks } from '@/lib/docker.server';

// public-route: lists Docker networks detected on the host (infrastructure metadata)
export const action = withApi(async () => {
	try {
		const networks = await listNetworks();
		return json({ connected: true, networks });
	} catch (err) {
		return json({ connected: false, error: err instanceof Error ? err.message : String(err), networks: [] });
	}
});
