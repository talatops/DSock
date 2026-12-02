/**
 * Realtime dashboard data push over WebSocket.
 *
 * Room pattern: `dashboard:<hostId>`
 * The server ticks every 2 seconds, fetches fresh data for the host,
 * and pushes a `snapshot` message to all connected clients.
 *
 * Message types (server → client):
 *   { type: 'snapshot', data: <same shape as /api/host-data response> }
 *   { type: 'error', message: string }
 */
import { defineRealtimeChannels } from '@/lib/realtime.server';
import { loadHosts } from '@/lib/hosts.server';
import { withDockerMulti } from '@/lib/with-docker.server';
import {
	getSystemInfo, listContainers, getAllContainerStats,
	getDockerAlerts, listVolumes, listNetworks, listImages,
} from '@/lib/docker-host.server';

type DashboardState = {
	hostId: string;
	lastSnapshot: unknown;
};

function settled<T>(r: PromiseSettledResult<unknown>, fallback: T): T {
	return r.status === 'fulfilled' ? (r.value as T) : fallback;
}

async function fetchSnapshot(hostId: string): Promise<unknown> {
	const hosts = await loadHosts();
	const host = hosts.find(h => h.id === hostId) ?? hosts[0];

	const results = await withDockerMulti(hostId, [
		docker => getSystemInfo(docker),
		docker => listContainers(docker, true),
		docker => getAllContainerStats(docker),
		docker => getDockerAlerts(docker),
		docker => listVolumes(docker),
		docker => listNetworks(docker),
		docker => listImages(docker),
	]);

	const [sysR, containersR, metricsR, alertsR, volumesR, networksR, imagesR] = results;
	const sys = settled<any>(sysR, null);

	return {
		hostId: host.id,
		hostLabel: host.label,
		connected: sys?.docker?.connected ?? false,
		system: sys,
		containers: settled<unknown[]>(containersR, []),
		snapshots: settled<unknown[]>(metricsR, []),
		alerts: settled<{ connected: boolean; alerts: unknown[] }>(alertsR, { connected: false, alerts: [] }),
		volumes: settled<{ Volumes: unknown[] }>(volumesR, { Volumes: [] }),
		networks: settled<unknown[]>(networksR, []),
		images: settled<unknown[]>(imagesR, []),
	};
}

export const realtime = defineRealtimeChannels({
	// Channel: `dashboard`, room name: `<hostId>`
	// Client connects to /ws?room=dashboard:<hostId>
	dashboard: {
		createState: (room): DashboardState => ({
			hostId: room.id.split(':')[1] ?? 'local',
			lastSnapshot: null,
		}),

		onJoin: async (room, client) => {
			// Send the latest snapshot immediately on join
			try {
				const snapshot = await fetchSnapshot(room.state.hostId);
				room.state.lastSnapshot = snapshot;
				client.send({ type: 'snapshot', data: snapshot });
			} catch (err) {
				client.send({ type: 'error', message: err instanceof Error ? err.message : String(err) });
			}
		},

		tick: {
			hz: 0.5, // push every 2 seconds
			run: async (room) => {
				if (room.clients.size === 0) return;
				try {
					const snapshot = await fetchSnapshot(room.state.hostId);
					room.state.lastSnapshot = snapshot;
					room.broadcast({ type: 'snapshot', data: snapshot });
				} catch (err) {
					room.broadcast({ type: 'error', message: err instanceof Error ? err.message : String(err) });
				}
			},
		},

		limits: {
			maxClientsPerRoom: 10,
			maxMessagesPerSecond: 10,
		},
	},
});
