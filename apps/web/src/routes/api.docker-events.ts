import { json, withApi } from '@/lib/api.server';
import { getDockerAlerts } from '@/lib/docker.server';

// public-route: derived alerts from current Docker container states (infrastructure metadata)
export const action = withApi(async () => {
	return json(await getDockerAlerts());
});
