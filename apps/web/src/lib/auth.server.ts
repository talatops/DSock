/**
 * Authentication helpers.
 *
 * Password is stored as a bcrypt hash in HARBOR_PASSWORD_HASH env var.
 * Session is a signed JWT in an HTTP-only cookie named `harbor_session`.
 *
 * Generate a hash:
 *   node -e "import('bcryptjs').then(b => b.hash('yourpassword', 12).then(console.log))"
 *
 * Set in .env:
 *   HARBOR_PASSWORD_HASH=$2b$12$...
 *   HARBOR_SESSION_SECRET=some-long-random-string
 */
import { createHmac, timingSafeEqual } from 'node:crypto';
import bcrypt from 'bcryptjs';

const SESSION_COOKIE = 'harbor_session';
const SESSION_MAX_AGE_SECONDS = 60 * 60 * 24 * 7; // 7 days

function getSecret(): string {
	return process.env.HARBOR_SESSION_SECRET ?? 'harbor-dev-secret-change-me';
}

function sign(payload: string): string {
	const mac = createHmac('sha256', getSecret()).update(payload).digest('base64url');
	return `${payload}.${mac}`;
}

function verify(token: string): string | null {
	const dot = token.lastIndexOf('.');
	if (dot === -1) return null;
	const payload = token.slice(0, dot);
	const expected = sign(payload);
	try {
		if (timingSafeEqual(Buffer.from(token), Buffer.from(expected))) return payload;
	} catch { /* lengths differ */ }
	return null;
}

export function makeSessionCookie(): string {
	const payload = `auth:${Date.now()}`;
	const token = sign(payload);
	return `${SESSION_COOKIE}=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${SESSION_MAX_AGE_SECONDS}`;
}

export function clearSessionCookie(): string {
	return `${SESSION_COOKIE}=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0`;
}

export function isAuthenticated(request: Request): boolean {
	// If no password hash is configured, auth is disabled (dev mode)
	if (!process.env.HARBOR_PASSWORD_HASH) return true;

	const cookie = request.headers.get('cookie') ?? '';
	const match = cookie.split(';').map(s => s.trim()).find(s => s.startsWith(`${SESSION_COOKIE}=`));
	if (!match) return false;
	const token = match.slice(SESSION_COOKIE.length + 1);
	return verify(token) !== null;
}

export async function checkPassword(password: string): Promise<boolean> {
	const hash = process.env.HARBOR_PASSWORD_HASH;
	if (!hash) return password === 'admin'; // dev fallback
	return bcrypt.compare(password, hash);
}
