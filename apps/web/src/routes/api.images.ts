import { json, readJsonBody, withApi } from '@/lib/api.server';
import { withDocker } from '@/lib/with-docker.server';
import { listImages } from '@/lib/docker-host.server';

export const action = withApi(async ({ request }) => {
	const { hostId } = await readJsonBody<{ hostId?: string }>(request).catch(() => ({ hostId: 'local' }));
	try {
		return await withDocker(hostId, async docker => {
			const images = await listImages(docker);
			return json({ connected: true, images });
		});
	} catch (err) {
		return json({ connected: false, error: err instanceof Error ? err.message : String(err), images: [] });
	}
});
