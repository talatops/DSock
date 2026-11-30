import { json, readJsonBody, withApi } from '@/lib/api.server';
import { sendWebhook } from '@/lib/webhook.server';

export const action = withApi(async ({ request }) => {
	const { url, type } = await readJsonBody<{ url?: string; type?: string }>(request).catch(() => ({ url: '', type: 'generic' }));

	if (!url) return json({ ok: false, error: 'url is required' }, { status: 422 });

	try {
		await sendWebhook(url, type ?? 'generic', {
			containerName: 'test-container',
			metric: 'cpu',
			value: 95.2,
			threshold: 80,
		});
		return json({ ok: true });
	} catch (err) {
		return json({ ok: false, error: err instanceof Error ? err.message : String(err) });
	}
});
