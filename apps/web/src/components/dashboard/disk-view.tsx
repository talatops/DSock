import { useEffect, useState } from 'react';
import { HardDrive, Trash2, Loader2, AlertTriangle, RefreshCw, CheckCircle } from 'lucide-react';

type DiskUsage = {
	images: { count: number; active: number; reclaimable: number; totalBytes: number };
	containers: { count: number; active: number; reclaimable: number; totalBytes: number };
	volumes: { count: number; reclaimable: number; totalBytes: number };
	buildCache: { count: number; reclaimable: number; totalBytes: number };
};

type PruneOptions = {
	containers: boolean;
	images: boolean;
	volumes: boolean;
	networks: boolean;
	buildCache: boolean;
};

function fmt(bytes: number): string {
	if (bytes <= 0) return '0 B';
	if (bytes < 1024) return `${bytes} B`;
	if (bytes < 1024 ** 2) return `${(bytes / 1024).toFixed(1)} KB`;
	if (bytes < 1024 ** 3) return `${(bytes / 1024 ** 2).toFixed(1)} MB`;
	return `${(bytes / 1024 ** 3).toFixed(2)} GB`;
}

const post = (url: string, body?: unknown) =>
	fetch(url, {
		method: 'POST',
		headers: { 'Content-Type': 'application/json' },
		body: JSON.stringify(body),
	}).then(r => r.json());

function UsageBar({ used, total }: { used: number; total: number }) {
	const pct = total > 0 ? Math.min((used / total) * 100, 100) : 0;
	const color = pct > 80 ? '#c07040' : pct > 60 ? '#c0a040' : '#6a9e78';
	return (
		<div style={{ height: 5, background: '#edf1e8', borderRadius: 3, overflow: 'hidden', marginTop: 6 }}>
			<div style={{ height: '100%', width: `${pct}%`, background: color, borderRadius: 3, transition: 'width .4s' }} />
		</div>
	);
}

export function DiskView({ hostId }: { hostId: string }) {
	const [usage, setUsage] = useState<DiskUsage | null>(null);
	const [loading, setLoading] = useState(true);
	const [error, setError] = useState('');
	const [pruning, setPruning] = useState(false);
	const [pruneMsg, setPruneMsg] = useState('');
	const [showPruneDialog, setShowPruneDialog] = useState(false);
	const [pruneOpts, setPruneOpts] = useState<PruneOptions>({
		containers: true,
		images: true,
		volumes: false, // off by default — destructive
		networks: true,
		buildCache: true,
	});

	const load = async () => {
		setLoading(true);
		setError('');
		const res = await post('/api/disk', { hostId, action: 'df' }).catch(() => null);
		if (res?.ok) setUsage(res.usage);
		else setError(res?.error ?? 'Failed to load disk usage');
		setLoading(false);
	};

	useEffect(() => { load(); }, [hostId]);

	const prune = async () => {
		setPruning(true);
		setPruneMsg('');
		setShowPruneDialog(false);
		const res = await post('/api/disk', { hostId, action: 'prune', options: pruneOpts }).catch(() => null);
		setPruning(false);
		if (res?.ok) {
			const freed = res.result ? summarisePruneResult(res.result) : '';
			setPruneMsg(`Prune complete.${freed ? ` ${freed}` : ''}`);
			await load();
		} else {
			setPruneMsg(`Error: ${res?.error ?? 'Unknown error'}`);
		}
	};

	const total = usage
		? usage.images.totalBytes + usage.containers.totalBytes + usage.volumes.totalBytes + usage.buildCache.totalBytes
		: 0;

	const reclaimable = usage
		? usage.images.reclaimable + usage.containers.reclaimable + usage.volumes.reclaimable + usage.buildCache.reclaimable
		: 0;

	if (loading) return (
		<div style={{ padding: 32, display: 'flex', alignItems: 'center', gap: 10, color: '#8b9486' }}>
			<Loader2 size={18} className="animate-spin" /> Loading disk usage…
		</div>
	);

	if (error) return (
		<div className="panel"><div className="detail-strip"><AlertTriangle size={14} /> {error}</div></div>
	);

	const sections = [
		{
			label: 'Images', icon: '🗂',
			count: usage!.images.count,
			total: usage!.images.totalBytes,
			reclaimable: usage!.images.reclaimable,
			hint: `${usage!.images.count - usage!.images.active} unused`,
			warn: usage!.images.reclaimable > 0,
		},
		{
			label: 'Containers', icon: '📦',
			count: usage!.containers.count,
			total: usage!.containers.totalBytes,
			reclaimable: usage!.containers.reclaimable,
			hint: `${usage!.containers.active} running`,
			warn: usage!.containers.reclaimable > 0,
		},
		{
			label: 'Volumes', icon: '💾',
			count: usage!.volumes.count,
			total: usage!.volumes.totalBytes,
			reclaimable: usage!.volumes.reclaimable,
			hint: 'local volumes',
			warn: usage!.volumes.reclaimable > 0,
		},
		{
			label: 'Build cache', icon: '⚙️',
			count: usage!.buildCache.count,
			total: usage!.buildCache.totalBytes,
			reclaimable: usage!.buildCache.reclaimable,
			hint: 'build layers',
			warn: usage!.buildCache.reclaimable > 0,
		},
	];

	return (
		<div>
			{/* Summary cards */}
			<div className="metric-grid" style={{ marginBottom: 16 }}>
				<article className="metric-card" style={{ gridColumn: 'span 2' }}>
					<div className="metric-label"><span>Total Docker disk usage</span><HardDrive size={17} /></div>
					<div className="metric-value">{fmt(total)}</div>
					<div className="metric-bottom">
						<small style={{ color: reclaimable > 0 ? '#a05030' : '#4a7a56' }}>
							{fmt(reclaimable)} reclaimable
						</small>
					</div>
					<UsageBar used={total - reclaimable} total={total} />
				</article>

				<article className="metric-card" style={{ gridColumn: 'span 2' }}>
					<div className="metric-label"><span>Reclaimable space</span><Trash2 size={17} /></div>
					<div className="metric-value" style={{ color: reclaimable > 0 ? '#a05030' : '#4a7a56' }}>
						{fmt(reclaimable)}
					</div>
					<div className="metric-bottom">
						<small>freed by running selective prune</small>
					</div>
					<div style={{ marginTop: 12, display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
						<button
							className="button danger"
							disabled={pruning || reclaimable === 0}
							onClick={() => setShowPruneDialog(true)}
						>
							<Trash2 size={13} /> {pruning ? 'Pruning…' : 'Prune unused data'}
						</button>
						{pruneMsg && (
							<span style={{ fontSize: 12, display: 'flex', alignItems: 'center', gap: 5, color: pruneMsg.startsWith('Error') ? '#a05030' : '#4a7a56' }}>
								{pruneMsg.startsWith('Error') ? <AlertTriangle size={13} /> : <CheckCircle size={13} />}
								{pruneMsg}
							</span>
						)}
					</div>
				</article>
			</div>

			{/* Prune options dialog */}
			{showPruneDialog && (
				<div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.45)', zIndex: 100, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
					<div style={{ background: '#fff', border: '1px solid #dce4d6', borderRadius: 8, padding: 28, maxWidth: 460, width: '90%', boxShadow: '0 8px 32px rgba(0,0,0,0.12)' }}>
						<div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 16 }}>
							<Trash2 size={18} color="#b06030" />
							<strong style={{ fontSize: 15, color: '#2a3a28' }}>Select what to prune</strong>
						</div>
						<p style={{ fontSize: 12, color: '#6c7c68', marginBottom: 18, lineHeight: 1.6 }}>
							Only unused resources are removed. Running containers and their images are never touched.
						</p>

						{([
							{ key: 'containers', label: 'Stopped containers', size: usage!.containers.reclaimable, safe: true },
							{ key: 'images', label: 'Unused images (dangling + unreferenced)', size: usage!.images.reclaimable, safe: true },
							{ key: 'networks', label: 'Unused networks', size: 0, safe: true },
							{ key: 'buildCache', label: 'Build cache', size: usage!.buildCache.reclaimable, safe: true, highlight: true },
							{ key: 'volumes', label: 'Unused volumes', size: usage!.volumes.reclaimable, safe: false },
						] as const).map(opt => (
							<label key={opt.key} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '8px 0', borderBottom: '1px solid #eef1e9', cursor: 'pointer' }}>
								<input
									type="checkbox"
									checked={pruneOpts[opt.key]}
									onChange={e => setPruneOpts(o => ({ ...o, [opt.key]: e.target.checked }))}
									style={{ width: 15, height: 15, accentColor: '#33785c', flexShrink: 0 }}
								/>
								<span style={{ flex: 1 }}>
									<span style={{ fontSize: 13, color: '#2a3a28', fontWeight: opt.highlight ? 700 : 400 }}>{opt.label}</span>
									{!opt.safe && <span style={{ fontSize: 10, color: '#a05030', marginLeft: 6, background: '#fdf4ee', padding: '1px 6px', borderRadius: 3 }}>⚠ permanent data loss</span>}
									{opt.highlight && <span style={{ fontSize: 10, color: '#3e6a44', marginLeft: 6, background: '#edf5e7', padding: '1px 6px', borderRadius: 3 }}>largest savings</span>}
								</span>
								{opt.size > 0 && (
									<span style={{ fontSize: 12, color: '#a05030', fontWeight: 600 }}>{fmt(opt.size)}</span>
								)}
							</label>
						))}

						<div style={{ display: 'flex', gap: 10, marginTop: 20, justifyContent: 'flex-end' }}>
							<button className="button" onClick={() => setShowPruneDialog(false)}>Cancel</button>
							<button className="button danger" onClick={prune}>
								<Trash2 size={13} /> Prune selected
							</button>
						</div>
					</div>
				</div>
			)}

			{/* Breakdown table */}
			<section className="panel">
				<div className="panel-heading">
					<h2>Breakdown</h2>
					<button className="refresh-label" onClick={load}><RefreshCw size={13} /> Refresh</button>
				</div>
				<div className="table-scroll">
					<table>
						<thead>
							<tr><th>Category</th><th>Count</th><th>Total size</th><th>Reclaimable</th><th>Details</th></tr>
						</thead>
						<tbody>
							{sections.map(s => (
								<tr key={s.label}>
									<td><strong>{s.icon} {s.label}</strong></td>
									<td>{s.count}</td>
									<td><strong>{fmt(s.total)}</strong></td>
									<td style={{ color: s.reclaimable > 0 ? '#a05030' : '#4a7a56', fontWeight: s.reclaimable > 0 ? 600 : 400 }}>
										{fmt(s.reclaimable)}
									</td>
									<td style={{ color: '#8b9486', fontSize: 11 }}>{s.hint}</td>
								</tr>
							))}
						</tbody>
					</table>
				</div>
			</section>
		</div>
	);
}

function summarisePruneResult(result: Record<string, unknown>): string {
	const parts: string[] = [];
	const bc = result.buildCache as any;
	if (bc && !bc.error && bc.SpaceReclaimed > 0) parts.push(`${fmt(bc.SpaceReclaimed)} build cache freed`);
	const img = result.images as any;
	if (img && !img.error && img.SpaceReclaimed > 0) parts.push(`${fmt(img.SpaceReclaimed)} images freed`);
	const ctr = result.containers as any;
	if (ctr && !ctr.error && ctr.SpaceReclaimed > 0) parts.push(`${fmt(ctr.SpaceReclaimed)} containers freed`);
	return parts.join(' · ');
}
