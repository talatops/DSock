/**
 * Single shared poller for all dashboard data.
 * Fetches every POLL_MS and distributes results via context.
 * All dashboard components read from here — no individual fetches.
 */
import { createContext, useContext, useEffect, useRef, useState } from 'react';

export const POLL_MS = 1_000;

// ─── Types ────────────────────────────────────────────────────────────────────

export type DockerStatus = {
	connected: boolean;
	version?: string;
	apiVersion?: string;
	error?: string;
};

export type SystemInfo = {
	platform: string;
	osType: string;
	osRelease: string;
	hostname: string;
	arch: string;
	cpus: number;
	totalMemoryMb: number;
	freeMemoryMb: number;
	loadavg: number[];
	uptime: number;
	docker: DockerStatus;
};

export type ContainerMetricSnapshot = {
	id: string;
	name: string;
	cpuPercent: number;
	memoryMb: number;
	memoryLimitMb: number;
};

export type LiveContainer = {
	Id: string;
	Names: string[];
	Image: string;
	State: string;
	Status: string;
	Labels?: Record<string, string>;
	HostConfig?: { NetworkMode?: string };
	RestartCount?: number;
	Created?: number;
};

export type DockerAlert = {
	level: 'warning' | 'danger' | 'success';
	title: string;
	detail: string;
	time: string;
	type: string;
};

export type ThresholdAlert = {
	id: string;
	containerId: string;
	containerName: string;
	metric: 'cpu' | 'memory';
	value: number;
	threshold: number;
	time: number;
};

export type ResourceCounts = {
	containers: number | null;
	images: number | null;
	volumes: number | null;
	networks: number | null;
};

export type HistoryPoint = { time: number; cpu: number; memory: number };

export type LiveData = {
	connected: boolean;
	system: SystemInfo | null;
	counts: ResourceCounts;
	containers: LiveContainer[];
	snapshots: ContainerMetricSnapshot[];
	alerts: DockerAlert[];
	alertsConnected: boolean;
	thresholdAlerts: ThresholdAlert[];
	history: HistoryPoint[];
	loading: boolean;
	lastUpdated: number | null;
	tick: number;
	dismissThresholdAlert: (id: string) => void;
};

const defaultCounts: ResourceCounts = { containers: null, images: null, volumes: null, networks: null };

const noop = () => {};

const defaultLiveData: LiveData = {
	connected: false,
	system: null,
	counts: defaultCounts,
	containers: [],
	snapshots: [],
	alerts: [],
	alertsConnected: false,
	thresholdAlerts: [],
	history: [],
	loading: true,
	lastUpdated: null,
	tick: 0,
	dismissThresholdAlert: noop,
};

// ─── Context ──────────────────────────────────────────────────────────────────

const LiveDataContext = createContext<LiveData>(defaultLiveData);

export function useLiveData(): LiveData {
	return useContext(LiveDataContext);
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

const MAX_HISTORY = 3600;

const post = (url: string, body?: unknown): Promise<any> =>
	fetch(url, {
		method: 'POST',
		headers: { 'Content-Type': 'application/json' },
		body: body ? JSON.stringify(body) : undefined,
	}).then(r => r.json()).catch(() => null);

type Thresholds = {
	defaults: { cpu: number; memory: number };
	containers: Record<string, { cpu?: number; memory?: number }>;
	webhookUrl?: string;
	webhookType?: string;
};

function getThreshold(t: Thresholds, containerId: string, metric: 'cpu' | 'memory'): number {
	return t.containers[containerId]?.[metric] ?? t.defaults[metric];
}

// ─── Provider ─────────────────────────────────────────────────────────────────

export function LiveDataProvider({ children }: { children: React.ReactNode }) {
	const [data, setData] = useState<LiveData>(defaultLiveData);
	const historyRef = useRef<HistoryPoint[]>([]);
	const tickRef = useRef(0);
	// Track which container+metric combos are currently over threshold to avoid re-firing every second
	const firingRef = useRef<Set<string>>(new Set());
	const thresholdsRef = useRef<Thresholds>({ defaults: { cpu: 80, memory: 85 }, containers: {} });
	const thresholdAlertsRef = useRef<ThresholdAlert[]>([]);

	// Load thresholds once on mount, then every 30s
	useEffect(() => {
		const loadThresholds = () => {
			fetch('/api/thresholds').then(r => r.json()).then(d => { thresholdsRef.current = d; }).catch(() => {});
		};
		loadThresholds();
		const t = setInterval(loadThresholds, 30_000);
		return () => clearInterval(t);
	}, []);

	const dismissThresholdAlert = (id: string) => {
		thresholdAlertsRef.current = thresholdAlertsRef.current.filter(a => a.id !== id);
		setData(prev => ({ ...prev, thresholdAlerts: [...thresholdAlertsRef.current] }));
	};

	useEffect(() => {
		let cancelled = false;
		let timer: ReturnType<typeof setTimeout>;

		const poll = async () => {
			if (cancelled) return;

			const [sysData, containerData, metricsData, alertsData, volumesData, networksData, imagesData] =
				await Promise.all([
					post('/api/system'),
					post('/api/containers', { all: true }),
					post('/api/metrics'),
					post('/api/docker-events'),
					post('/api/volumes'),
					post('/api/networks'),
					post('/api/images'),
				]);

			if (cancelled) return;

			// Accumulate history
			if (metricsData?.connected && metricsData.snapshots?.length) {
				const snaps: ContainerMetricSnapshot[] = metricsData.snapshots;
				const totalCpu = snaps.reduce((s, c) => s + c.cpuPercent, 0);
				const totalMem = snaps.reduce((s, c) => s + c.memoryMb, 0);
				const totalLimit = snaps.reduce((s, c) => s + c.memoryLimitMb, 0);
				const memPercent = totalLimit > 0 ? (totalMem / totalLimit) * 100 : 0;
				historyRef.current = [
					...historyRef.current,
					{ time: Date.now(), cpu: Math.round(totalCpu * 10) / 10, memory: Math.round(memPercent * 10) / 10 },
				].slice(-MAX_HISTORY);

				// Threshold crossing detection
				const t = thresholdsRef.current;
				const nowFiring = new Set<string>();

				for (const snap of snaps) {
					for (const metric of ['cpu', 'memory'] as const) {
						const val = metric === 'cpu' ? snap.cpuPercent : (snap.memoryMb / (snap.memoryLimitMb || 1)) * 100;
						const threshold = getThreshold(t, snap.id, metric);
						const key = `${snap.id}:${metric}`;

						if (val >= threshold) {
							nowFiring.add(key);
							// Only fire once per crossing (not every second)
							if (!firingRef.current.has(key)) {
								const alert: ThresholdAlert = {
									id: `${key}:${Date.now()}`,
									containerId: snap.id,
									containerName: snap.name,
									metric,
									value: Math.round(val * 10) / 10,
									threshold,
									time: Date.now(),
								};
								thresholdAlertsRef.current = [alert, ...thresholdAlertsRef.current].slice(0, 50);

								// Fire webhook (best-effort, non-blocking)
								if (t.webhookUrl) {
									fetch('/api/webhook-test', {
										method: 'POST',
										headers: { 'Content-Type': 'application/json' },
										body: JSON.stringify({
											url: t.webhookUrl,
											type: t.webhookType ?? 'generic',
											containerName: snap.name,
											metric,
											value: val,
											threshold,
										}),
									}).catch(() => {});
								}
							}
						}
					}
				}

				firingRef.current = nowFiring;
			}

			tickRef.current += 1;

			setData({
				connected: sysData?.docker?.connected ?? false,
				system: sysData ?? null,
				counts: {
					containers: containerData?.connected ? (containerData.containers?.length ?? 0) : null,
					images: imagesData?.connected ? (imagesData.images?.length ?? 0) : null,
					volumes: volumesData?.connected ? (volumesData.volumes?.Volumes?.length ?? 0) : null,
					networks: networksData?.connected ? (networksData.networks?.length ?? 0) : null,
				},
				containers: containerData?.connected ? (containerData.containers ?? []) : [],
				snapshots: metricsData?.connected ? (metricsData.snapshots ?? []) : [],
				alerts: alertsData?.alerts ?? [],
				alertsConnected: alertsData?.connected ?? false,
				thresholdAlerts: [...thresholdAlertsRef.current],
				history: [...historyRef.current],
				loading: false,
				lastUpdated: Date.now(),
				tick: tickRef.current,
				dismissThresholdAlert,
			});

			timer = setTimeout(poll, POLL_MS);
		};

		poll();
		return () => { cancelled = true; clearTimeout(timer); };
	}, []);

	return <LiveDataContext.Provider value={data}>{children}</LiveDataContext.Provider>;
}
