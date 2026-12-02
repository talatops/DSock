/**
 * Single shared poller for all dashboard data.
 * Fetches every POLL_MS and distributes results via context.
 * All dashboard components read from here — no individual fetches.
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';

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
	activeHostId: string;
	activeHostLabel: string;
	setActiveHostId: (id: string) => void;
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
	activeHostId: 'local',
	activeHostLabel: 'Local',
	setActiveHostId: noop,
	dismissThresholdAlert: noop,
};

// ─── Context ──────────────────────────────────────────────────────────────────

const LiveDataContext = createContext<LiveData>(defaultLiveData);

// Stable actions context — never changes reference, always callable
type LiveActions = {
	setActiveHostId: (id: string) => void;
	dismissThresholdAlert: (id: string) => void;
};
const LiveActionsContext = createContext<LiveActions>({
	setActiveHostId: noop,
	dismissThresholdAlert: noop,
});

export function useLiveData(): LiveData {
	return useContext(LiveDataContext);
}

export function useLiveActions(): LiveActions {
	return useContext(LiveActionsContext);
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
	system: { cpuLoad: number; memoryUsed: number };
	containers: { totalCpu: number; totalMemory: number };
	webhookUrl?: string;
	webhookType?: string;
	smtp?: {
		host: string; port: number; secure: boolean;
		user: string; password: string; from: string; to: string;
	};
};

function fireNotifications(t: Thresholds, alert: ThresholdAlert): void {
	if (t.webhookUrl) {
		fetch('/api/webhook-test', {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ url: t.webhookUrl, type: t.webhookType ?? 'generic', containerName: alert.containerName, metric: alert.metric, value: alert.value, threshold: alert.threshold }),
		}).catch(() => {});
	}
	if (t.smtp?.host && t.smtp?.to) {
		fetch('/api/email-test', {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ smtp: t.smtp, mode: 'send', containerName: alert.containerName, metric: alert.metric, value: alert.value, threshold: alert.threshold }),
		}).catch(() => {});
	}
}

// ─── Provider ─────────────────────────────────────────────────────────────────

export function LiveDataProvider({ children }: { children: React.ReactNode }) {
	const [data, setData] = useState<LiveData>(defaultLiveData);
	const [activeHostId, setActiveHostIdState] = useState('local');
	const historyRef = useRef<Map<string, HistoryPoint[]>>(new Map());
	const tickRef = useRef(0);
	const firingRef = useRef<Set<string>>(new Set());
	const thresholdsRef = useRef<Thresholds>({
		system: { cpuLoad: 80, memoryUsed: 85 },
		containers: { totalCpu: 80, totalMemory: 85 },
	});
	const thresholdAlertsRef = useRef<ThresholdAlert[]>([]);

	// Stable callbacks — defined with useCallback so references never change
	const setActiveHostId = useCallback((id: string) => {
		setActiveHostIdState(id);
		firingRef.current = new Set();
	}, []);

	const dismissThresholdAlert = useCallback((id: string) => {
		thresholdAlertsRef.current = thresholdAlertsRef.current.filter(a => a.id !== id);
		setData(prev => ({ ...prev, thresholdAlerts: [...thresholdAlertsRef.current] }));
	}, []);

	// Stable actions object — referentially stable across renders
	const actions = useMemo(() => ({ setActiveHostId, dismissThresholdAlert }), [setActiveHostId, dismissThresholdAlert]);

	useEffect(() => {
		const load = () => {
			fetch('/api/thresholds').then(r => r.json()).then(d => { thresholdsRef.current = d; }).catch(() => {});
		};
		load();
		const t = setInterval(load, 30_000);
		return () => clearInterval(t);
	}, []);

	useEffect(() => {
		let cancelled = false;
		let timer: ReturnType<typeof setTimeout>;

		const poll = async () => {
			if (cancelled) return;

			// Single request returns all data for the active host
			const result = await post('/api/host-data', { hostId: activeHostId }).catch(() => null);
			if (cancelled || !result) {
				timer = setTimeout(poll, POLL_MS);
				return;
			}

			const snaps: ContainerMetricSnapshot[] = result.snapshots ?? [];
			const totalCpu = snaps.reduce((s, c) => s + c.cpuPercent, 0);
			const totalMem = snaps.reduce((s, c) => s + c.memoryMb, 0);
			const totalLimit = snaps.reduce((s, c) => s + c.memoryLimitMb, 0);
			const memPercent = totalLimit > 0 ? (totalMem / totalLimit) * 100 : 0;

			// History per host
			const hostHistory = historyRef.current.get(activeHostId) ?? [];
			hostHistory.push({ time: Date.now(), cpu: Math.round(totalCpu * 10) / 10, memory: Math.round(memPercent * 10) / 10 });
			if (hostHistory.length > MAX_HISTORY) hostHistory.shift();
			historyRef.current.set(activeHostId, hostHistory);

			// Threshold detection
			const t = thresholdsRef.current;
			const nowFiring = new Set<string>();
			const sysData = result.system;

			if (sysData) {
				const cpus = sysData.cpus ?? 1;
				const loadPercent = ((sysData.loadavg?.[0] ?? 0) / cpus) * 100;
				const memUsedPercent = sysData.totalMemoryMb > 0 ? ((sysData.totalMemoryMb - sysData.freeMemoryMb) / sysData.totalMemoryMb) * 100 : 0;
				for (const check of [
					{ key: 'system:cpu', label: 'Host system', metric: 'cpu' as const, val: loadPercent, threshold: t.system.cpuLoad },
					{ key: 'system:memory', label: 'Host system', metric: 'memory' as const, val: memUsedPercent, threshold: t.system.memoryUsed },
				]) {
					if (check.val >= check.threshold) {
						nowFiring.add(check.key);
						if (!firingRef.current.has(check.key)) {
							const alert: ThresholdAlert = { id: `${check.key}:${Date.now()}`, containerId: 'system', containerName: check.label, metric: check.metric, value: Math.round(check.val * 10) / 10, threshold: check.threshold, time: Date.now() };
							thresholdAlertsRef.current = [alert, ...thresholdAlertsRef.current].slice(0, 50);
							fireNotifications(t, alert);
						}
					}
				}
			}

			for (const check of [
				{ key: 'containers:cpu', label: 'Docker containers', metric: 'cpu' as const, val: totalCpu, threshold: t.containers.totalCpu },
				{ key: 'containers:memory', label: 'Docker containers', metric: 'memory' as const, val: memPercent, threshold: t.containers.totalMemory },
			]) {
				if (check.val >= check.threshold) {
					nowFiring.add(check.key);
					if (!firingRef.current.has(check.key)) {
						const alert: ThresholdAlert = { id: `${check.key}:${Date.now()}`, containerId: 'containers', containerName: check.label, metric: check.metric, value: Math.round(check.val * 10) / 10, threshold: check.threshold, time: Date.now() };
						thresholdAlertsRef.current = [alert, ...thresholdAlertsRef.current].slice(0, 50);
						fireNotifications(t, alert);
					}
				}
			}
			firingRef.current = nowFiring;

			tickRef.current += 1;

			setData({
				connected: result.connected ?? false,
				system: sysData ?? null,
				counts: {
					containers: result.containers?.length ?? null,
					images: result.images?.length ?? null,
					volumes: result.volumes?.Volumes?.length ?? null,
					networks: result.networks?.length ?? null,
				},
				containers: result.containers ?? [],
				snapshots: snaps,
				alerts: result.alerts?.alerts ?? [],
				alertsConnected: result.alerts?.connected ?? false,
				thresholdAlerts: [...thresholdAlertsRef.current],
				history: [...(historyRef.current.get(activeHostId) ?? [])],
				loading: false,
				lastUpdated: Date.now(),
				tick: tickRef.current,
				activeHostId,
				activeHostLabel: result.hostLabel ?? activeHostId,
				setActiveHostId,
				dismissThresholdAlert,
			});

			timer = setTimeout(poll, POLL_MS);
		};

		poll();
		return () => { cancelled = true; clearTimeout(timer); };
	}, [activeHostId]);

	return (
		<LiveActionsContext.Provider value={actions}>
			<LiveDataContext.Provider value={data}>
				{children}
			</LiveDataContext.Provider>
		</LiveActionsContext.Provider>
	);
}
