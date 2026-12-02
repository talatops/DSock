import { json, readJsonBody, withApi } from '@/lib/api.server';
import { sendAlertEmail, testSmtpConnection } from '@/lib/email.server';
import type { SmtpConfig } from '@/lib/thresholds.server';

type Body = { smtp?: SmtpConfig; mode?: 'verify' | 'send' };

export const action = withApi(async ({ request }) => {
	const { smtp, mode } = await readJsonBody<Body>(request).catch(() => ({ smtp: undefined, mode: 'verify' as const }));

	if (!smtp) return json({ ok: false, error: 'smtp config is required' }, { status: 422 });

	try {
		if (mode === 'verify') {
			await testSmtpConnection(smtp);
			return json({ ok: true, message: 'SMTP connection verified successfully.' });
		}

		await sendAlertEmail(smtp, {
			containerName: 'test-container',
			metric: 'cpu',
			value: 95.2,
			threshold: 80,
		});
		return json({ ok: true, message: `Test email sent to ${smtp.to}` });
	} catch (err) {
		return json({ ok: false, error: err instanceof Error ? err.message : String(err) });
	}
});
