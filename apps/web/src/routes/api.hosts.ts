import { json, readJsonBody, withApi } from '@/lib/api.server';
import { loadHosts, saveHosts, pingHost, type HostConfig } from '@/lib/hosts.server';

export const loader = withApi(async () => {
	const hosts = await loadHosts();
	return json({ hosts });
});

export const action = withApi(async ({ request }) => {
	const body = await readJsonBody<{ action: string; host?: HostConfig; id?: string }>(request);

	if (body.action === 'list') {
		const hosts = await loadHosts();
		return json({ hosts });
	}

	if (body.action === 'add' && body.host) {
		const hosts = await loadHosts();
		if (hosts.find(h => h.id === body.host!.id)) {
			return json({ ok: false, error: 'Host ID already exists' }, { status: 422 });
		}
		hosts.push(body.host);
		await saveHosts(hosts);
		return json({ ok: true, hosts });
	}

	if (body.action === 'update' && body.host) {
		const hosts = await loadHosts();
		const idx = hosts.findIndex(h => h.id === body.host!.id);
		if (idx === -1) return json({ ok: false, error: 'Host not found' }, { status: 404 });
		hosts[idx] = body.host;
		await saveHosts(hosts);
		return json({ ok: true, hosts });
	}

	if (body.action === 'remove' && body.id) {
		const hosts = await loadHosts();
		const filtered = hosts.filter(h => h.id !== body.id);
		await saveHosts(filtered);
		return json({ ok: true, hosts: filtered });
	}

	if (body.action === 'ping' && body.host) {
		const result = await pingHost(body.host);
		return json(result);
	}

	return json({ ok: false, error: 'Unknown action' }, { status: 422 });
});
