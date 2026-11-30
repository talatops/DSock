import { json, withApi } from '@/lib/api.server';
import { getSystemInfo } from '@/lib/docker.server';

// public-route: returns host OS metadata and Docker engine connection status (infrastructure metadata, no personal data)
export const action = withApi(async () => {
	return json(await getSystemInfo());
});
