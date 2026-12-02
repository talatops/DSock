import { json, readJsonBody, withApi } from '@/lib/api.server';
import { withDocker } from '@/lib/with-docker.server';
import { getDiskUsage, pruneSystem } from '@/lib/docker-host.server';

export const action = withApi(async ({ request }) => {
	const { hostId, action: act, options } = await readJsonBody<{
		hostId?: string;
		action?: string;
		options?: { containers?: boolean; images?: boolean; volumes?: boolean; networks?: boolean; buildCache?: boolean };
	}>(request).catch(() => ({ hostId: 'local', action: 'df', options: undefined }));

	try {
		return await withDocker(hostId, async docker => {
			if (act === 'prune') {
				const result = await pruneSystem(docker, options ?? {});
				return json({ ok: true, result });
			}
			const usage = await getDiskUsage(docker);
			return json({ ok: true, usage });
		});
	} catch (err) {
		return json({ ok: false, error: err instanceof Error ? err.message : String(err) });
	}
});
