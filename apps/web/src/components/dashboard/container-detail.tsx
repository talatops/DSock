import { useEffect, useRef, useState } from 'react';
import {
	ArrowLeft, Play, Square, RotateCcw, Trash2,
	Loader2, Terminal as TerminalIcon, Network, HardDrive, Server, AlertTriangle,
	SlidersHorizontal, Save, CheckCircle,
} from 'lucide-react';

type InspectData = {
	Id: string;
	Name: string;
	State: { Status: string; Running: boolean; StartedAt: string; FinishedAt: string };
	Config: { Image: string; Env: string[] | null; Labels: Record<string, string> };
	HostConfig: { RestartPolicy: { Name: string }; NetworkMode: string; PortBindings?: Record<string, { HostIp: string; HostPort: string }[]>; Memory?: number; CpuQuota?: number; CpuPeriod?: number; CpuShares?: number };
	NetworkSettings: { Networks: Record<string, { IPAddress: string; Gateway: string }> };
	Mounts: { Type: string; Source: string; Destination: string; Mode: string }[];
	Created: string;
	Platform: string;
};

const SENSITIVE = /password|secret|key|token|auth|credential/i;

function maskEnv(env: string): string {
	const eq = env.indexOf('=');
	if (eq === -1) return env;
	const k = env.slice(0, eq);
	const v = env.slice(eq + 1);
	return SENSITIVE.test(k) ? `${k}=****` : `${k}=${v}`;
}

function statusClass(s: string) {
	if (s === 'running') return 'healthy';
	if (s === 'exited' || s === 'dead') return 'stopped';
	return 'warning';
}

const post = (url: string, body: unknown) =>
	fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).then(r => r.json());

type Action = 'start' | 'stop' | 'restart' | 'remove';

function ConfirmDialog({ action, name, onConfirm, onCancel }: {
	action: Action; name: string; onConfirm: () => void; onCancel: () => void;
}) {
	const labels: Record<Action, string> = { start: 'Start', stop: 'Stop', restart: 'Restart', remove: 'Remove' };
	const danger = action === 'remove' || action === 'stop';
	return (
		<div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.45)', zIndex: 100, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
			<div style={{ background: '#fff', border: '1px solid #dce4d6', borderRadius: 8, padding: 28, maxWidth: 420, width: '90%', boxShadow: '0 8px 32px rgba(0,0,0,0.12)' }}>
				<div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 10 }}>
					<AlertTriangle size={20} color={danger ? '#b06030' : '#33785c'} />
					<strong style={{ fontSize: 15, color: '#2a3a28' }}>{labels[action]} container?</strong>
				</div>
				<p style={{ color: '#6c7c68', fontSize: 13, marginBottom: 22, lineHeight: 1.6 }}>
					{action === 'remove'
						? `This will permanently remove "${name}". This cannot be undone.`
						: `This will ${action} "${name}".`}
				</p>
				<div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
					<button className="button" onClick={onCancel}>Cancel</button>
					<button className={`button ${danger ? 'danger' : 'primary'}`} onClick={onConfirm}>{labels[action]}</button>
				</div>
			</div>
		</div>
	);
}

function LiveLogViewer({ containerId, hostId }: { containerId: string; hostId: string }) {
	const [lines, setLines] = useState<string[]>([]);
	const [status, setStatus] = useState<'connecting' | 'live' | 'ended' | 'error'>('connecting');
	const bottomRef = useRef<HTMLDivElement>(null);

	useEffect(() => {
		setLines([]);
		setStatus('connecting');
		const es = new EventSource(`/api/logs-stream?id=${encodeURIComponent(containerId)}&hostId=${encodeURIComponent(hostId)}&tail=200`);

		es.onopen = () => setStatus('live');
		es.onmessage = (e) => {
			try {
				const line = JSON.parse(e.data) as string;
				setLines(prev => [...prev.slice(-2000), line]);
			} catch { /* skip */ }
		};
		es.addEventListener('done', () => { setStatus('ended'); es.close(); });
		es.onerror = () => { setStatus('error'); es.close(); };

		return () => { es.close(); };
	}, [containerId]);

	useEffect(() => {
		bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
	}, [lines]);

	const dotColor: Record<string, string> = {
		connecting: '#a0aa96', live: '#4a9860', ended: '#a0aa96', error: '#b06030',
	};

	return (
		<div style={{ padding: '16px 20px' }}>
			<div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 10 }}>
				<TerminalIcon size={15} color="#657362" />
				<span style={{ fontSize: 12, fontWeight: 700, color: '#3e5035' }}>Live logs</span>
				<span style={{ fontSize: 11, color: dotColor[status], marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: 5 }}>
					<span style={{ display: 'inline-block', width: 7, height: 7, borderRadius: '50%', background: dotColor[status] }} />
					{status}
				</span>
			</div>
			<div style={{ fontFamily: 'monospace', fontSize: 11, lineHeight: 1.6, background: '#1a2a1e', color: '#b8ccb4', padding: '12px 14px', borderRadius: 6, height: 300, overflowY: 'auto', whiteSpace: 'pre-wrap', wordBreak: 'break-all' }}>
				{lines.length === 0 && status === 'connecting' && <span style={{ color: '#6a8068' }}>Connecting…</span>}
				{lines.map((l, i) => <div key={i}>{l}</div>)}
				<div ref={bottomRef} />
			</div>
		</div>
	);
}

// ─── Resource limits ──────────────────────────────────────────────────────────

const CPU_PERIOD = 100000; // 100ms in µs — Docker's default period

function ResourceLimitsPanel({ containerId, hostId, data, onUpdated }: {
	containerId: string;
	hostId: string;
	data: InspectData;
	onUpdated: () => void;
}) {
	const memoryLimitMb = Math.round((data.HostConfig?.Memory ?? 0) / 1024 / 1024);
	const cpuQuota = data.HostConfig?.CpuQuota ?? 0;
	const cpuPeriod = data.HostConfig?.CpuPeriod ?? CPU_PERIOD;
	const cpuPercent = cpuPeriod > 0 ? Math.round((cpuQuota / cpuPeriod) * 100) : 0;

	const [memInput, setMemInput] = useState<number>(memoryLimitMb);
	const [cpuInput, setCpuInput] = useState<number>(cpuPercent);
	const [applying, setApplying] = useState(false);
	const [msg, setMsg] = useState('');
	const [msgOk, setMsgOk] = useState(true);

	// Re-sync inputs when fresh inspect data arrives
	const syncKey = `${memoryLimitMb}:${cpuPercent}:${containerId}`;
	const [lastSync, setLastSync] = useState(syncKey);
	useEffect(() => {
		if (syncKey !== lastSync) {
			setLastSync(syncKey);
			setMemInput(memoryLimitMb);
			setCpuInput(cpuPercent);
			setMsg(''); 
		}
	}, [syncKey, lastSync, memoryLimitMb, cpuPercent]);

	const apply = async () => {
		setApplying(true); setMsg('');
		try {
			const memoryBytes = memInput > 0 ? Math.round(memInput * 1024 * 1024) : 0;
			const cpuQuotaMicros = cpuInput > 0 ? Math.round((cpuInput / 100) * CPU_PERIOD) : 0;
			const res = await post('/api/resource-limits', { id: containerId, hostId, memory: memoryBytes, cpuQuota: cpuQuotaMicros });
			if (res.ok) {
				setMsgOk(true);
				setMsg('Limits applied. Reloading…');
				onUpdated();
			} else {
				setMsgOk(false);
				setMsg(`Error: ${res.error ?? 'update failed'}`);
			}
		} catch {
			setMsgOk(false);
			setMsg('Network error.');
		} finally {
			setApplying(false);
		}
	};

	const inp: React.CSSProperties = {
		padding: '7px 10px', background: '#fff', border: '1px solid #dce2d8',
		borderRadius: 5, color: '#3a4a38', fontSize: 13, outline: 'none', width: '100%',
	};
	const lbl: React.CSSProperties = { display: 'flex', flexDirection: 'column', gap: 5 };
	const eye: React.CSSProperties = { fontSize: 10, letterSpacing: '1.2px', fontWeight: 700, color: '#7a8974', textTransform: 'uppercase' };

	return (
		<section className="panel" style={{ marginBottom: 16 }}>
			<div className="panel-heading">
				<div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
					<span style={{ width: 36, height: 36, background: '#f2f5ed', border: '1px solid #e4ead8', borderRadius: 7, display: 'grid', placeItems: 'center', color: '#6a8560' }}>
						<SlidersHorizontal size={16} />
					</span>
					<div>
						<h2 style={{ margin: 0 }}>Resource limits</h2>
						<p style={{ fontSize: 11, color: '#8b9486', margin: '3px 0 0' }}>
							Current — memory: <strong>{memoryLimitMb > 0 ? `${memoryLimitMb} MB` : 'unlimited'}</strong> · CPU: <strong>{cpuPercent > 0 ? `${cpuPercent}% of one core` : 'unlimited'}</strong>
						</p>
					</div>
				</div>
			</div>
			<div style={{ display: 'flex', flexDirection: 'column', gap: 16, padding: '4px 20px 20px' }}>
				<div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
					<label style={lbl}>
						<span style={eye}>Memory limit (MB)</span>
						<input type="number" min={0} value={memInput} onChange={e => setMemInput(Number(e.target.value))} style={inp} />
						<span style={{ fontSize: 11, color: '#a0aa96' }}>0 = unlimited · currently {memoryLimitMb > 0 ? `${memoryLimitMb} MB` : 'unlimited'}</span>
					</label>
					<label style={lbl}>
						<span style={eye}>CPU limit (% of one core)</span>
						<input type="number" min={0} max={800} value={cpuInput} onChange={e => setCpuInput(Number(e.target.value))} style={inp} />
						<span style={{ fontSize: 11, color: '#a0aa96' }}>0 = unlimited · up to 800% on multi-core hosts · currently {cpuPercent > 0 ? `${cpuPercent}%` : 'unlimited'}</span>
					</label>
				</div>
				<div style={{ background: '#f5f8f0', border: '1px solid #e0e8d8', borderRadius: 6, padding: '10px 14px', fontSize: 11, color: '#657362', lineHeight: 1.7 }}>
					Applied via <code>docker update</code> on the running container — no recreation needed.
					Quota: <code>{cpuInput > 0 ? `${Math.round((cpuInput / 100) * CPU_PERIOD)}µs / ${CPU_PERIOD}µs period` : 'unlimited'}</code> ·
					Memory: <code>{memInput > 0 ? `${(memInput / 1024).toFixed(1)} GB` : 'unlimited'}</code>.
				</div>
				<div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
					<button className="button primary" disabled={applying} onClick={apply}>
						{applying ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
						{applying ? 'Applying…' : 'Apply limits'}
					</button>
					{msg && (
						<span style={{ fontSize: 12, display: 'flex', alignItems: 'center', gap: 6, color: msgOk ? '#4a7a56' : '#a05030' }}>
							{msgOk ? <CheckCircle size={13} /> : <AlertTriangle size={13} />}{msg}
						</span>
					)}
				</div>
			</div>
		</section>
	);
}

export function ContainerDetail({ containerId, onBack, hostId, onOpenTerminal }: {
	containerId: string;
	onBack: () => void;
	hostId: string;
	onOpenTerminal?: (id: string, name: string) => void;
}) {
	const [data, setData] = useState<InspectData | null>(null);
	const [loading, setLoading] = useState(true);
	const [error, setError] = useState('');
	const [confirm, setConfirm] = useState<Action | null>(null);
	const [actionMsg, setActionMsg] = useState('');
	const [acting, setActing] = useState(false);

	const load = async () => {
		setLoading(true);
		try {
			const res = await post('/api/container-inspect', { id: containerId, hostId });
			if (res.ok) setData(res.data);
			else setError(res.error ?? 'Inspect failed');
		} catch { setError('Network error'); }
		finally { setLoading(false); }
	};

	useEffect(() => { load(); }, [containerId]);

	const runAction = async (act: Action) => {
		setActing(true); setActionMsg('');
		try {
			const res = await post('/api/container-action', { id: containerId, action: act, hostId });
			setActionMsg(res.ok ? `${act} succeeded.` : `Error: ${res.error}`);
			if (act === 'remove') { onBack(); return; }
			await load();
		} catch { setActionMsg('Network error.'); }
		finally { setActing(false); setConfirm(null); }
	};

	const name = data?.Name?.replace(/^\//, '') ?? containerId.slice(0, 12);
	const portBindings = data?.HostConfig?.PortBindings ?? {};

	if (loading) return (
		<div style={{ padding: 32, display: 'flex', alignItems: 'center', gap: 10, color: '#8b9486' }}>
			<Loader2 size={18} className="animate-spin" /> Loading container details…
		</div>
	);

	if (error) return (
		<div className="panel" style={{ padding: 24 }}>
			<button className="button" onClick={onBack} style={{ marginBottom: 16 }}><ArrowLeft size={14} /> Back</button>
			<div className="detail-strip">{error}</div>
		</div>
	);

	const state = data?.State?.Status ?? 'unknown';
	const running = data?.State?.Running ?? false;

	return (
		<div>
			{confirm && (
				<ConfirmDialog
					action={confirm}
					name={name}
					onConfirm={() => runAction(confirm)}
					onCancel={() => setConfirm(null)}
				/>
			)}

			{/* Header */}
			<div className="panel" style={{ marginBottom: 16 }}>
				<div className="panel-heading">
					<div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
						<button className="button" onClick={onBack}><ArrowLeft size={14} /> Back</button>
						<strong style={{ fontSize: 16, color: '#2a3a28' }}>{name}</strong>
						<span className={`status ${statusClass(state)}`}><i />{state}</span>
					</div>
					<div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
						{!running && (
							<button className="button primary" disabled={acting} onClick={() => runAction('start')}>
								<Play size={13} /> Start
							</button>
						)}
						{running && (
							<button className="button" disabled={acting} onClick={() => setConfirm('stop')}>
								<Square size={13} /> Stop
							</button>
						)}
						<button className="button" disabled={acting} onClick={() => setConfirm('restart')}>
							<RotateCcw size={13} /> Restart
						</button>
						<button className="button danger" disabled={acting} onClick={() => setConfirm('remove')}>
							<Trash2 size={13} /> Remove
						</button>
						{running && onOpenTerminal && (
							<button className="button primary" onClick={() => onOpenTerminal(containerId, name)}>
								<TerminalIcon size={13} /> Terminal
							</button>
						)}
					</div>
				</div>
				{actionMsg && (
					<div className="detail-strip" style={{ background: actionMsg.startsWith('Error') ? '#fdf4ee' : '#f0f7e9', color: actionMsg.startsWith('Error') ? '#8c4a28' : '#3e6a44' }}>
						{actionMsg}
					</div>
				)}
			</div>

			{/* Info tiles */}
			<div className="metric-grid" style={{ marginBottom: 16 }}>
				{[
					{ label: 'Image', value: data?.Config?.Image ?? '—' },
					{ label: 'Platform', value: data?.Platform ?? '—' },
					{ label: 'Created', value: data?.Created ? new Date(data.Created).toLocaleString() : '—' },
					{ label: 'Restart policy', value: data?.HostConfig?.RestartPolicy?.Name ?? '—' },
				].map(t => (
					<article className="metric-card" key={t.label}>
						<div className="metric-label"><span>{t.label}</span></div>
						<div style={{ fontSize: 12, color: '#3e5035', marginTop: 8, wordBreak: 'break-all', lineHeight: 1.5 }}>{t.value}</div>
					</article>
				))}
			</div>

			{/* Resource limits */}
			{data && (
				<ResourceLimitsPanel
					containerId={containerId}
					hostId={hostId}
					data={data}
					onUpdated={load}
				/>
			)}

			{/* Ports + Networks */}
			<div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16, marginBottom: 16 }}>
				<section className="panel">
					<div className="panel-heading"><h2>Port bindings</h2><Network size={16} color="#8b9486" /></div>
					{Object.keys(portBindings).length === 0 ? (
						<p style={{ color: '#8b9486', fontSize: 12, padding: '8px 20px 16px' }}>No ports exposed.</p>
					) : (
						<div className="table-scroll">
							<table>
								<thead><tr><th>Container port</th><th>Host binding</th></tr></thead>
								<tbody>
									{Object.entries(portBindings).map(([container, bindings]) =>
										(bindings as { HostIp: string; HostPort: string }[]).map((b, i) => (
											<tr key={`${container}-${i}`}>
												<td><code style={{ fontSize: 11, background: '#f2f5ed', padding: '2px 6px', borderRadius: 3 }}>{container}</code></td>
												<td><code style={{ fontSize: 11, background: '#f2f5ed', padding: '2px 6px', borderRadius: 3 }}>{b.HostIp}:{b.HostPort}</code></td>
											</tr>
										))
									)}
								</tbody>
							</table>
						</div>
					)}
				</section>

				<section className="panel">
					<div className="panel-heading"><h2>Networks</h2><Server size={16} color="#8b9486" /></div>
					<div className="table-scroll">
						<table>
							<thead><tr><th>Network</th><th>IP address</th><th>Gateway</th></tr></thead>
							<tbody>
								{Object.entries(data?.NetworkSettings?.Networks ?? {}).map(([net, cfg]) => (
									<tr key={net}>
										<td>{net}</td>
										<td><code style={{ fontSize: 11 }}>{cfg.IPAddress || '—'}</code></td>
										<td><code style={{ fontSize: 11 }}>{cfg.Gateway || '—'}</code></td>
									</tr>
								))}
							</tbody>
						</table>
					</div>
				</section>
			</div>

			{/* Volumes + Env */}
			<div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16, marginBottom: 16 }}>
				<section className="panel">
					<div className="panel-heading"><h2>Volume mounts</h2><HardDrive size={16} color="#8b9486" /></div>
					{(data?.Mounts ?? []).length === 0 ? (
						<p style={{ color: '#8b9486', fontSize: 12, padding: '8px 20px 16px' }}>No mounts.</p>
					) : (
						<div className="table-scroll">
							<table>
								<thead><tr><th>Source</th><th>Destination</th><th>Mode</th></tr></thead>
								<tbody>
									{(data?.Mounts ?? []).map((m, i) => (
										<tr key={i}>
											<td style={{ fontSize: 10, fontFamily: 'monospace', maxWidth: 160, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{m.Source}</td>
											<td style={{ fontSize: 10, fontFamily: 'monospace' }}>{m.Destination}</td>
											<td>{m.Mode || 'rw'}</td>
										</tr>
									))}
								</tbody>
							</table>
						</div>
					)}
				</section>

				<section className="panel">
					<div className="panel-heading"><h2>Environment variables</h2></div>
					<div style={{ maxHeight: 220, overflowY: 'auto', padding: '0 20px 12px' }}>
						{(data?.Config?.Env ?? []).length === 0 ? (
							<p style={{ color: '#8b9486', fontSize: 12, paddingTop: 8 }}>No environment variables.</p>
						) : (
							<table style={{ width: '100%', fontSize: 11, fontFamily: 'monospace', borderCollapse: 'collapse' }}>
								<tbody>
									{(data?.Config?.Env ?? []).map((e, i) => {
										const masked = maskEnv(e);
										const eq = masked.indexOf('=');
										return (
											<tr key={i} style={{ borderBottom: '1px solid #eef1e9' }}>
												<td style={{ padding: '5px 8px 5px 0', color: '#6c7c68', whiteSpace: 'nowrap', fontWeight: 600 }}>
													{masked.slice(0, eq)}
												</td>
												<td style={{ padding: '5px 0', color: '#3e5035', wordBreak: 'break-all' }}>
													{masked.slice(eq + 1)}
												</td>
											</tr>
										);
									})}
								</tbody>
							</table>
						)}
					</div>
				</section>
			</div>

			{/* Live logs */}
			<section className="panel" style={{ marginBottom: 24 }}>
				<div className="panel-heading" style={{ paddingBottom: 0 }}>
					<h2>Live logs</h2>
				</div>
				<LiveLogViewer containerId={containerId} hostId={hostId} />
			</section>
		</div>
	);
}
