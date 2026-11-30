import { json, withApi } from '@/lib/api.server';
import { listContainersByCompose } from '@/lib/docker.server';

export const action = withApi(async () => {
	try {
		const result = await listContainersByCompose();
		return json({ connected: true, ...result });
	} catch (err) {
		return json({ connected: false, error: err instanceof Error ? err.message : String(err), groups: [], standalone: [] });
	}
});
