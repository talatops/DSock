import { json, readJsonBody, withApi } from '@/lib/api.server';
import { checkPassword, makeSessionCookie, clearSessionCookie } from '@/lib/auth.server';

export const action = withApi(async ({ request }) => {
	const { password, action: act } = await readJsonBody<{ password?: string; action?: string }>(request)
		.catch(() => ({ password: '', action: 'login' }));

	if (act === 'logout') {
		return new Response(JSON.stringify({ ok: true }), {
			headers: {
				'Content-Type': 'application/json',
				'Set-Cookie': clearSessionCookie(),
			},
		});
	}

	if (!password) return json({ ok: false, error: 'Password is required' }, { status: 422 });

	const valid = await checkPassword(password);
	if (!valid) return json({ ok: false, error: 'Invalid password' }, { status: 401 });

	return new Response(JSON.stringify({ ok: true }), {
		headers: {
			'Content-Type': 'application/json',
			'Set-Cookie': makeSessionCookie(),
		},
	});
});
