import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, Play, Square, RotateCcw, Trash2, Loader2, Terminal, Network, HardDrive, Server, AlertTriangle } from 'lucide-react';

type InspectData = {
	Id: string;
	Name: string;
	State: { Status: string; Running: boolean; StartedAt: string; FinishedAt: string };
	Config: { Image: string; Env: string[] | null; Labels: Record<string, string> };
	HostConfig: { RestartPolicy: { Name: string }; NetworkMode: string };
	NetworkSettings: { Networks: Record<string, { IPAddress: string; Gateway: string }> };
	Mounts: { Type: string; Source: string; Destination: string; Mode: string }[];
	Created: string;
	Platform: string;
	HostConfig2?: { PortBindings?: Record<string, { HostIp: string; HostPort: string }[]> };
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

function ConfirmDialog({ action, name, onConfirm, onCancel }: { action: Action; name: string; onConfirm: () => void; onCancel: () => void }) {
	const labels: Record<Action, string> = { start: 'Start', stop: 'Stop', restart: 'Restart', remove: 'Remove' };
	const danger = action === 'remove' || action === 'stop';
	return (
		<div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.6)', zIndex: 100, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
			<div style={{ background: '#161e18', border: '1px solid #2a3a2d', borderRadius: 8, padding: 28, maxWidth: 400, width: '90%' }}>
				<div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 12 }}>
					<AlertTriangle size={20} color={danger ? '#c08a4e' : '#33785c'} />
					<strong style={{ fontSize: 16 }}>{labels[action]} container?</strong>
				</div>
				<p style={{ color: '#84917f', fontSize: 13, marginBottom: 20 }}>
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

function LiveLogViewer({ containerId }: { containerId: string }) {
	const [lines, setLines] = useState<string[]>([]);
	const [status, setStatus] = useState<'connecting' | 'live' | 'ended' | 'error'>('connecting');
	const bottomRef = useRef<HTMLDivElement>(null);
	const esRef = useRef<EventSource | null>(null);

	useEffect(() => {
		setLines([]);
		setStatus('connecting');
		const es = new EventSource(`/api/logs-stream?id=${encodeURIComponent(containerId)}&tail=200`);
		esRef.current = es;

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

	const statusColor: Record<string, string> = { connecting: '#84917f', live: '#33785c', ended: '#84917f', error: '#c08a4e' };

	return (
		<div>
			<div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
				<Terminal size={15} />
				<span style={{ fontSize: 12, fontWeight: 600 }}>Live logs</span>
				<span style={{ fontSize: 11, color: statusColor[status], marginLeft: 'auto' }}>
					<i style={{ display: 'inline-block', width: 7, height: 7, borderRadius: '50%', background: statusColor[status], marginRight: 4 }} />
					{status}
				</span>
			</div>
			<div style={{ fontFamily: 'monospace', fontSize: 11, background: '#0d1410', color: '#a5bfa7', padding: '10px 12px', borderRadius: 6, height: 280, overflowY: 'auto', whiteSpace: 'pre-wrap', wordBreak: 'break-all' }}>
				{lines.length === 0 && status === 'connecting' && <span style={{ color: '#84917f' }}>Connecting…</span>}
				{lines.map((l, i) => <div key={i}>{l}</div>)}
				<div ref={bottomRef} />
			</div>
		</div>
	);
}

export function ContainerDetail({ containerId, onBack }: { containerId: string; onBack: () => void }) {
	const [data, setData] = useState<InspectData | null>(null);
	const [loading, setLoading] = useState(true);
	const [error, setError] = useState('');
	const [confirm, setConfirm] = useState<Action | null>(null);
	const [actionMsg, setActionMsg] = useState('');
	const [acting, setActing] = useState(false);

	const load = async () => {
		setLoading(true);
		try {
			const res = await post('/api/container-inspect', { id: containerId });
			if (res.ok) setData(res.data);
			else setError(res.error ?? 'Inspect failed');
		} catch { setError('Network error'); }
		finally { setLoading(false); }
	};

	useEffect(() => { load(); }, [containerId]);

	const runAction = async (act: Action) => {
		setActing(true);
		setActionMsg('');
		try {
			const res = await post('/api/container-action', { id: containerId, action: act });
			setActionMsg(res.ok ? `${act} succeeded.` : `Error: ${res.error}`);
			if (act === 'remove') { onBack(); return; }
			await load();
		} catch { setActionMsg('Network error'); }
		finally { setActing(false); setConfirm(null); }
	};

	const name = data?.Name?.replace(/^\//, '') ?? containerId.slice(0, 12);
	const portBindings = (data as any)?.HostConfig?.PortBindings ?? {};

	if (loading) return (
		<div style={{ padding: 32, display: 'flex', alignItems: 'center', gap: 10, color: '#84917f' }}>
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
			{confirm && <ConfirmDialog action={confirm} name={name} onConfirm={() => runAction(confirm)} onCancel={() => setConfirm(null)} />}

			<div className="panel" style={{ marginBottom: 16 }}>
				<div className="panel-heading">
					<div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
						<button className="button" onClick={onBack}><ArrowLeft size={14} /> Back</button>
						<strong style={{ fontSize: 18 }}>{name}</strong>
						<span className={`status ${statusClass(state)}`}><i />{state}</span>
					</div>
					<div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
						{!running && <button className="button primary" disabled={acting} onClick={() => runAction('start')}><Play size={13} /> Start</button>}
						{running && <button className="button" disabled={acting} onClick={() => setConfirm('stop')}><Square size={13} /> Stop</button>}
						<button className="button" disabled={acting} onClick={() => setConfirm('restart')}><RotateCcw size={13} /> Restart</button>
						<button className="button danger" disabled={acting} onClick={() => setConfirm('remove')}><Trash2 size={13} /> Remove</button>
					</div>
				</div>
				{actionMsg && <div className="detail-strip" style={{ marginTop: 8 }}>{actionMsg}</div>}
			</div>

			<div className="metric-grid" style={{ marginBottom: 16 }}>
				{[
					{ label: 'Image', value: data?.Config?.Image ?? '—' },
					{ label: 'Platform', value: data?.Platform ?? '—' },
					{ label: 'Created', value: data?.Created ? new Date(data.Created).toLocaleString() : '—' },
					{ label: 'Restart policy', value: data?.HostConfig?.RestartPolicy?.Name ?? '—' },
				].map(t => (
					<article className="metric-card" key={t.label}>
						<div className="metric-label"><span>{t.label}</span></div>
						<div style={{ fontSize: 13, color: '#cdd9cb', marginTop: 6, wordBreak: 'break-all' }}>{t.value}</div>
					</article>
				))}
			</div>

			<div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16, marginBottom: 16 }}>
				{/* Ports */}
				<section className="panel">
					<div className="panel-heading"><h2>Port bindings</h2><Network size={16} /></div>
					{Object.keys(portBindings).length === 0 ? (
						<p style={{ color: '#84917f', fontSize: 12, padding: '8px 0' }}>No ports exposed.</p>
					) : (
						<div className="table-scroll">
							<table>
								<thead><tr><th>Container</th><th>Host</th></tr></thead>
								<tbody>
									{Object.entries(portBindings).map(([container, bindings]) =>
										(bindings as { HostIp: string; HostPort: string }[]).map((b, i) => (
											<tr key={`${container}-${i}`}>
												<td><code style={{ fontSize: 12 }}>{container}</code></td>
												<td><code style={{ fontSize: 12 }}>{b.HostIp}:{b.HostPort}</code></td>
											</tr>
										))
									)}
								</tbody>
							</table>
						</div>
					)}
				</section>

				{/* Networks */}
				<section className="panel">
					<div className="panel-heading"><h2>Networks</h2><Server size={16} /></div>
					<div className="table-scroll">
						<table>
							<thead><tr><th>Network</th><th>IP</th><th>Gateway</th></tr></thead>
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

			<div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16, marginBottom: 16 }}>
				{/* Volumes */}
				<section className="panel">
					<div className="panel-heading"><h2>Volume mounts</h2><HardDrive size={16} /></div>
					{(data?.Mounts ?? []).length === 0 ? (
						<p style={{ color: '#84917f', fontSize: 12, padding: '8px 0' }}>No mounts.</p>
					) : (
						<div className="table-scroll">
							<table>
								<thead><tr><th>Source</th><th>Destination</th><th>Mode</th></tr></thead>
								<tbody>
									{(data?.Mounts ?? []).map((m, i) => (
										<tr key={i}>
											<td style={{ fontSize: 11, fontFamily: 'monospace', maxWidth: 150, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{m.Source}</td>
											<td style={{ fontSize: 11, fontFamily: 'monospace' }}>{m.Destination}</td>
											<td>{m.Mode || 'rw'}</td>
										</tr>
									))}
								</tbody>
							</table>
						</div>
					)}
				</section>

				{/* Environment */}
				<section className="panel">
					<div className="panel-heading"><h2>Environment variables</h2></div>
					<div style={{ maxHeight: 200, overflowY: 'auto' }}>
						{(data?.Config?.Env ?? []).length === 0 ? (
							<p style={{ color: '#84917f', fontSize: 12, padding: '8px 0' }}>No env vars.</p>
						) : (
							<table style={{ width: '100%', fontSize: 11, fontFamily: 'monospace' }}>
								<tbody>
									{(data?.Config?.Env ?? []).map((e, i) => {
										const masked = maskEnv(e);
										const eq = masked.indexOf('=');
										return (
											<tr key={i} style={{ borderBottom: '1px solid #1e2e20' }}>
												<td style={{ padding: '3px 0', color: '#84917f', whiteSpace: 'nowrap', paddingRight: 8 }}>{masked.slice(0, eq)}</td>
												<td style={{ padding: '3px 0', color: '#cdd9cb', wordBreak: 'break-all' }}>{masked.slice(eq + 1)}</td>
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
			<section className="panel">
				<LiveLogViewer containerId={containerId} />
			</section>
		</div>
	);
}
