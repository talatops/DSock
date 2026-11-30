import { json, withApi } from '@/lib/api.server';
import { listVolumes } from '@/lib/docker.server';

// public-route: lists Docker volumes detected on the host (infrastructure metadata)
export const action = withApi(async () => {
	try {
		const volumes = await listVolumes();
		return json({ connected: true, volumes });
	} catch (err) {
		return json({ connected: false, error: err instanceof Error ? err.message : String(err), volumes: { Volumes: [] } });
	}
});
