import { createRequestHandler } from '@react-router/express';
import express from 'express';
import type { Request, Response, NextFunction } from 'express';
import { createRealtimeServer } from '@/lib/realtime.server';
import { realtime as realtimeDefinition } from '@/realtime/handler.server';
import { isAuthenticated } from '@/lib/auth.server';
import { startScheduler } from '@/lib/scheduler.server';

export const app = express();

app.disable('x-powered-by');

// ── Auth middleware ─────────────────────────────────────────────────────────
// Only blocks /api/* routes. Page routes are handled by React Router's loader.
const PUBLIC_API_PATHS = new Set(['/api/login', '/api/health']);
const STATIC_PREFIXES = ['/assets/', '/favicon.'];

app.use((req: Request, res: Response, next: NextFunction) => {
	// Skip auth if no password is configured (dev mode)
	if (!process.env.HARBOR_PASSWORD_HASH) return next();

	const path = req.path;

	// Only enforce auth on /api/* routes, never on page routes
	if (!path.startsWith('/api/')) return next();

	// Always allow public API paths and static assets
	if (PUBLIC_API_PATHS.has(path)) return next();
	if (STATIC_PREFIXES.some(p => path.startsWith(p))) return next();

	// Convert express request to web Request for auth check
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

// ── React Router ────────────────────────────────────────────────────────────
app.use(
	createRequestHandler({
		build: () => import('virtual:react-router/server-build'),
		mode: process.env.NODE_ENV,
	}),
);

// ── Realtime ────────────────────────────────────────────────────────────────
export const realtime = createRealtimeServer({ definition: realtimeDefinition });

// ── Scheduler ───────────────────────────────────────────────────────────────
startScheduler();
