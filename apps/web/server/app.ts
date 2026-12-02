import { createRequestHandler } from '@react-router/express';
import express from 'express';
import type { Request, Response, NextFunction } from 'express';
import { createRealtimeServer } from '@/lib/realtime.server';
import { realtime as realtimeDefinition } from '@/realtime/handler.server';
import { isAuthenticated } from '@/lib/auth.server';
import { startScheduler } from '@/lib/scheduler.server';
import { createTerminalServer, TERMINAL_PATH } from '@/lib/terminal.server';

export const app = express();
app.disable('x-powered-by');

// ── Auth middleware ──────────────────────────────────────────────────────────
const PUBLIC_API_PATHS = new Set(['/api/login', '/api/health']);
const STATIC_PREFIXES = ['/assets/', '/favicon.'];

app.use((req: Request, res: Response, next: NextFunction) => {
	if (!process.env.HARBOR_PASSWORD_HASH) return next();
	const path = req.path;
	if (!path.startsWith('/api/')) return next();
	if (PUBLIC_API_PATHS.has(path)) return next();
	if (STATIC_PREFIXES.some(p => path.startsWith(p))) return next();

	const protocol = req.protocol ?? 'http';
	const host = req.headers.host ?? 'localhost';
	const webRequest = new Request(`${protocol}://${host}${req.url}`, {
		headers: Object.fromEntries(
			Object.entries(req.headers).map(([k, v]) => [k, Array.isArray(v) ? v.join(', ') : v ?? ''])
		),
	});

	if (!isAuthenticated(webRequest)) {
		res.status(401).json({ error: 'Unauthorized' });
		return;
	}
	next();
});

// ── Silence Chrome DevTools probe ───────────────────────────────────────────
app.get('/.well-known/appspecific/com.chrome.devtools.json', (_req, res) => {
	res.status(404).end();
});

// ── React Router ─────────────────────────────────────────────────────────────
app.use(
	createRequestHandler({
		build: () => import('virtual:react-router/server-build'),
		mode: process.env.NODE_ENV,
	}),
);

// ── Realtime + Terminal WebSocket servers ────────────────────────────────────
export const realtime = createRealtimeServer({ definition: realtimeDefinition });
const terminalServer = createTerminalServer();

export function handleUpgrade(upgrade: { request: import('node:http').IncomingMessage; socket: import('node:stream').Duplex; head: Buffer }): boolean {
	// Try terminal first
	if (terminalServer.handleUpgrade(upgrade.request, upgrade.socket, upgrade.head)) return true;
	// Fall through to realtime WebSocket
	return realtime.handleUpgrade(upgrade);
}

// ── Scheduler ────────────────────────────────────────────────────────────────
startScheduler();
