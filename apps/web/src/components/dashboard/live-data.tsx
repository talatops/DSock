/**
 * Live dashboard data via WebSocket push with HTTP polling fallback.
 *
 * Primary: connects to /ws?room=dashboard:<hostId>
 *   Server pushes a full snapshot every 2 seconds.
 *
 * Fallback: if WebSocket is unavailable (SSH hosts, network issues)
 *   falls back to HTTP POST /api/host-data every 3 seconds.
 *
 * Both paths produce identical data shapes and feed the same context.
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';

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
	transport: 'ws' | 'http' | 'connecting';
	setActiveHostId: (id: string) => void;
	dismissThresholdAlert: (id: string) => void;
};

const defaultCounts: ResourceCounts = { containers: null, images: null, volumes: null, networks: null };
const noop = () => {};

const defaultLiveData: LiveData = {
	connected: false, system: null, counts: defaultCounts,
	containers: [], snapshots: [], alerts: [], alertsConnected: false,
	thresholdAlerts: [], history: [], loading: true,
	lastUpdated: null, tick: 0, activeHostId: 'local', activeHostLabel: 'Local',
	transport: 'connecting',
	setActiveHostId: noop, dismissThresholdAlert: noop,
};

// ─── Context ──────────────────────────────────────────────────────────────────

const LiveDataContext = createContext<LiveData>(defaultLiveData);

type LiveActions = {
	setActiveHostId: (id: string) => void;
	dismissThresholdAlert: (id: string) => void;
};
const LiveActionsContext = createContext<LiveActions>({ setActiveHostId: noop, dismissThresholdAlert: noop });

export function useLiveData(): LiveData { return useContext(LiveDataContext); }
export function useLiveActions(): LiveActions { return useContext(LiveActionsContext); }

// ─── Constants ────────────────────────────────────────────────────────────────

const MAX_HISTORY = 3600;
// How long to wait for WS before falling back to HTTP
const WS_CONNECT_TIMEOUT_MS = 5_000;
// HTTP fallback poll interval
const HTTP_POLL_MS = 3_000;
// Reconnect delay after WS drops
const WS_RECONNECT_MS = 2_000;

// ─── Helpers ──────────────────────────────────────────────────────────────────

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
	smtp?: { host: string; port: number; secure: boolean; user: string; password: string; from: string; to: string };
};

function fireNotifications(t: Thresholds, alert: ThresholdAlert): void {
	if (t.webhookUrl) {
		fetch('/api/webhook-test', {
			method: 'POST', headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ url: t.webhookUrl, type: t.webhookType ?? 'generic', containerName: alert.containerName, metric: alert.metric, value: alert.value, threshold: alert.threshold }),
		}).catch(() => {});
	}
	if (t.smtp?.host && t.smtp?.to) {
		fetch('/api/email-test', {
			method: 'POST', headers: { 'Content-Type': 'application/json' },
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
	const thresholdsRef = useRef<Thresholds>({ system: { cpuLoad: 80, memoryUsed: 85 }, containers: { totalCpu: 80, totalMemory: 85 } });
	const thresholdAlertsRef = useRef<ThresholdAlert[]>([]);
	const transportRef = useRef<'ws' | 'http' | 'connecting'>('connecting');

	const setActiveHostId = useCallback((id: string) => {
		setActiveHostIdState(id);
		firingRef.current = new Set();
	}, []);

	const dismissThresholdAlert = useCallback((id: string) => {
		thresholdAlertsRef.current = thresholdAlertsRef.current.filter(a => a.id !== id);
		setData(prev => ({ ...prev, thresholdAlerts: [...thresholdAlertsRef.current] }));
	}, []);

	const actions = useMemo(() => ({ setActiveHostId, dismissThresholdAlert }), [setActiveHostId, dismissThresholdAlert]);

	// Load thresholds periodically
	useEffect(() => {
		const load = () => fetch('/api/thresholds').then(r => r.json()).then(d => { thresholdsRef.current = d; }).catch(() => {});
		load();
		const t = setInterval(load, 30_000);
		return () => clearInterval(t);
	}, []);

	// Process a snapshot (identical for both WS and HTTP paths)
	const processSnapshot = useCallback((result: any, transport: 'ws' | 'http') => {
		if (!result) return;

		const snaps: ContainerMetricSnapshot[] = result.snapshots ?? [];
		const totalCpu = snaps.reduce((s, c) => s + c.cpuPercent, 0);
		const totalMem = snaps.reduce((s, c) => s + c.memoryMb, 0);
		const totalLimit = snaps.reduce((s, c) => s + c.memoryLimitMb, 0);
		const memPercent = totalLimit > 0 ? (totalMem / totalLimit) * 100 : 0;

		// Accumulate history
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
		transportRef.current = transport;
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
			transport,
			setActiveHostId,
			dismissThresholdAlert,
		});
	}, [activeHostId, setActiveHostId, dismissThresholdAlert]);

	// Main data fetching effect — WebSocket with HTTP fallback
	useEffect(() => {
		let cancelled = false;
		let ws: WebSocket | null = null;
		let httpTimer: ReturnType<typeof setTimeout> | null = null;
		let wsReconnectTimer: ReturnType<typeof setTimeout> | null = null;
		let wsTimeoutTimer: ReturnType<typeof setTimeout> | null = null;
		let usingHttp = false;

		const clearTimers = () => {
			if (httpTimer) { clearTimeout(httpTimer); httpTimer = null; }
			if (wsReconnectTimer) { clearTimeout(wsReconnectTimer); wsReconnectTimer = null; }
			if (wsTimeoutTimer) { clearTimeout(wsTimeoutTimer); wsTimeoutTimer = null; }
		};

		// ── HTTP fallback ────────────────────────────────────────────────
		const startHttpPolling = () => {
			if (cancelled) return;
			usingHttp = true;

			const poll = async () => {
				if (cancelled) return;
				const result = await post('/api/host-data', { hostId: activeHostId });
				if (cancelled) return;
				processSnapshot(result, 'http');
				httpTimer = setTimeout(poll, HTTP_POLL_MS);
			};
			poll();
		};

		// ── WebSocket push ───────────────────────────────────────────────
		const connectWs = () => {
			if (cancelled) return;

			// Sanitise hostId for the room parameter
			const safeHostId = activeHostId.replace(/[^A-Za-z0-9_.-]/g, '-').slice(0, 64);
			const wsUrl = new URL('/ws', window.location.href);
			wsUrl.protocol = wsUrl.protocol.replace('http', 'ws');
			wsUrl.searchParams.set('room', `dashboard:${safeHostId}`);

			try {
				ws = new WebSocket(wsUrl.toString());
			} catch {
				startHttpPolling();
				return;
			}

			// If WS doesn't connect within timeout, fall back to HTTP
			wsTimeoutTimer = setTimeout(() => {
				if (!usingHttp && ws?.readyState !== WebSocket.OPEN) {
					ws?.close();
					startHttpPolling();
				}
			}, WS_CONNECT_TIMEOUT_MS);

			ws.onopen = () => {
				if (cancelled) { ws?.close(); return; }
				if (wsTimeoutTimer) { clearTimeout(wsTimeoutTimer); wsTimeoutTimer = null; }
				usingHttp = false;
				// Stop HTTP polling if it was running
				if (httpTimer) { clearTimeout(httpTimer); httpTimer = null; }
			};

			ws.onmessage = (event) => {
				if (cancelled) return;
				try {
					const msg = JSON.parse(event.data as string);
					if (msg.type === 'snapshot') processSnapshot(msg.data, 'ws');
				} catch { /* ignore malformed */ }
			};

			ws.onclose = () => {
				if (cancelled) return;
				// Reconnect with backoff
				wsReconnectTimer = setTimeout(() => { if (!cancelled) connectWs(); }, WS_RECONNECT_MS);
			};

			ws.onerror = () => {
				// Let onclose handle reconnection; fall back to HTTP if first attempt
				if (!usingHttp && tickRef.current === 0) startHttpPolling();
			};
		};

		connectWs();

		return () => {
			cancelled = true;
			clearTimers();
			ws?.close();
		};
	}, [activeHostId, processSnapshot]);

	return (
		<LiveActionsContext.Provider value={actions}>
			<LiveDataContext.Provider value={data}>
				{children}
			</LiveDataContext.Provider>
		</LiveActionsContext.Provider>
	);
}
