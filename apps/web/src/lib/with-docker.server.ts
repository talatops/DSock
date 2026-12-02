import { loadHosts, getDockerForHostAsync, type HostConfig } from './hosts.server';
import Docker from 'dockerode';

export async function withDocker<T>(
	hostId: string | undefined,
	fn: (docker: Docker, host: HostConfig) => Promise<T>,
): Promise<T> {
	const hosts = await loadHosts();
	const host = hosts.find(h => h.id === (hostId ?? 'local')) ?? hosts[0];
	const { docker } = await getDockerForHostAsync(host);
	return fn(docker, host);
}

/**
 * Runs multiple Docker operations.
 * SSH: uses a single Docker instance backed by a queued SSH agent —
 *      requests are serialised automatically inside the agent.
 * Local/TCP: runs in parallel since there's no SSH overhead.
 */
export async function withDockerMulti(
	hostId: string | undefined,
	operations: Array<(docker: Docker) => Promise<unknown>>,
): Promise<PromiseSettledResult<unknown>[]> {
	const hosts = await loadHosts();
	const host = hosts.find(h => h.id === (hostId ?? 'local')) ?? hosts[0];
	const { docker } = await getDockerForHostAsync(host);

	if (host.type === 'ssh') {
		// SSH agent serialises internally — run sequentially to avoid overloading
		const results: PromiseSettledResult<unknown>[] = [];
		for (const op of operations) {
			try {
				results.push({ status: 'fulfilled', value: await op(docker) });
			} catch (err) {
				results.push({ status: 'rejected', reason: err });
			}
		}
		return results;
	}

	// Local / TCP: parallel
	return Promise.allSettled(operations.map(op => op(docker)));
}
