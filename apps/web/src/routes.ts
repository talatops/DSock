import { type RouteConfig, index, route } from '@react-router/dev/routes';

export default [
	index('routes/home.tsx'),
	route('sitemap.xml', 'routes/sitemap.xml.ts'),
	route('robots.txt', 'routes/robots.txt.ts'),
	// auth
	route('api/login', 'routes/api.login.ts'),
	// health (public)
	route('api/health', 'routes/api.health.ts'),
	// system / docker (single host legacy — kept for backward compat)
	route('api/system', 'routes/api.system.ts'),
	route('api/containers', 'routes/api.containers.ts'),
	route('api/container-action', 'routes/api.container-action.ts'),
	route('api/container-create', 'routes/api.container-create.ts'),
	route('api/container-inspect', 'routes/api.container-inspect.ts'),
	route('api/volumes', 'routes/api.volumes.ts'),
	route('api/networks', 'routes/api.networks.ts'),
	route('api/images', 'routes/api.images.ts'),
	route('api/docker-logs', 'routes/api.docker-logs.ts'),
	route('api/docker-events', 'routes/api.docker-events.ts'),
	route('api/metrics', 'routes/api.metrics.ts'),
	route('api/stacks', 'routes/api.stacks.ts'),
	// multi-host
	route('api/hosts', 'routes/api.hosts.ts'),
	route('api/host-data', 'routes/api.host-data.ts'),
	// new features
	route('api/disk', 'routes/api.disk.ts'),
	route('api/schedules', 'routes/api.schedules.ts'),
	route('api/resource-limits', 'routes/api.resource-limits.ts'),
	// notifications
	route('api/thresholds', 'routes/api.thresholds.ts'),
	route('api/webhook-test', 'routes/api.webhook-test.ts'),
	route('api/email-test', 'routes/api.email-test.ts'),
	// streaming
	route('api/logs-stream', 'routes/api.logs-stream.ts'),
	route('api/image-pull', 'routes/api.image-pull.ts'),
	route('api/volume-files', 'routes/api.volume-files.ts'),
	route('api/compose-deploy', 'routes/api.compose-deploy.ts'),
	// catch-all
	route('api/*', 'routes/api.$.ts'),
] satisfies RouteConfig;
