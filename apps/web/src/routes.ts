import { type RouteConfig, index, route } from '@react-router/dev/routes';

export default [
	index('routes/home.tsx'),
	route('sitemap.xml', 'routes/sitemap.xml.ts'),
	route('robots.txt', 'routes/robots.txt.ts'),
	route('api/health', 'routes/api.health.ts'),
	route('api/system', 'routes/api.system.ts'),
	route('api/containers', 'routes/api.containers.ts'),
	route('api/container-action', 'routes/api.container-action.ts'),
	route('api/container-inspect', 'routes/api.container-inspect.ts'),
	route('api/volumes', 'routes/api.volumes.ts'),
	route('api/networks', 'routes/api.networks.ts'),
	route('api/images', 'routes/api.images.ts'),
	route('api/docker-logs', 'routes/api.docker-logs.ts'),
	route('api/docker-events', 'routes/api.docker-events.ts'),
	route('api/metrics', 'routes/api.metrics.ts'),
	route('api/stacks', 'routes/api.stacks.ts'),
	route('api/thresholds', 'routes/api.thresholds.ts'),
	route('api/webhook-test', 'routes/api.webhook-test.ts'),
	route('api/logs-stream', 'routes/api.logs-stream.ts'),
	route('api/*', 'routes/api.$.ts'),
] satisfies RouteConfig;
