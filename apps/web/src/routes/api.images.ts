import { json, withApi } from '@/lib/api.server';
import { listImages } from '@/lib/docker.server';

// public-route: lists Docker images detected on the host (infrastructure metadata)
export const action = withApi(async () => {
	try {
		const images = await listImages();
		return json({ connected: true, images });
	} catch (err) {
		return json({ connected: false, error: err instanceof Error ? err.message : String(err), images: [] });
	}
});
