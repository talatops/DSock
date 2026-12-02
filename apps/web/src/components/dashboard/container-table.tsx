import { Search, Box, ChevronDown, Loader2, Play, Square, RotateCcw, Trash2, ExternalLink, AlertTriangle, Terminal } from 'lucide-react';
import { useState } from 'react';
import { useLiveData, type LiveContainer } from './live-data';
import { PaginationBar } from '@/components/ui/pagination-bar';

const PAGE_SIZE = 10;
function statusClass(state: string) {
	if (state === 'running') return 'healthy';
	if (state === 'exited' || state === 'dead') return 'stopped';
	return 'warning';
}

function statusLabel(state: string, status: string) {
	if (state === 'running') return 'Running';
	if (state === 'exited') return 'Stopped';
	if (state === 'paused') return 'Paused';
	if (state === 'restarting') return 'Restarting';
	return status || state;
}

function formatCreated(ts?: number) {
	if (!ts) return '—';
	const diff = Math.floor(Date.now() / 1000 - ts);
	const d = Math.floor(diff / 86400);
	const h = Math.floor((diff % 86400) / 3600);
	const m = Math.floor((diff % 3600) / 60);
	if (d > 0) return `${d}d ${h}h`;
	if (h > 0) return `${h}h ${m}m`;
	return `${m}m`;
}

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
					{action === 'remove' ? `Permanently remove "${name}"? This cannot be undone.` : `This will ${action} "${name}".`}
				</p>
				<div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
					<button className="button" onClick={onCancel}>Cancel</button>
					<button className={`button ${danger ? 'danger' : 'primary'}`} onClick={onConfirm}>{labels[action]}</button>
				</div>
			</div>
		</div>
	);
}

const post = (url: string, body?: unknown) =>
	fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined }).then(r => r.json());

export function ContainerTable({ full = false, onSelectContainer, onOpenTerminal }: {
	full?: boolean;
	onSelectContainer?: (id: string) => void;
	onOpenTerminal?: (id: string, name: string) => void;
}) {
	const { containers, connected, loading, lastUpdated, activeHostId } = useLiveData();
	const [query, setQuery] = useState('');
	const [statusFilter, setStatusFilter] = useState('All statuses');
	const [sortByRestarts, setSortByRestarts] = useState(false);
	const [page, setPage] = useState(1);
	const [confirm, setConfirm] = useState<{ action: Action; container: LiveContainer } | null>(null);
	const [acting, setActing] = useState<Record<string, boolean>>({});
	const [actionMsgs, setActionMsgs] = useState<Record<string, string>>({});

	const runAction = async (c: LiveContainer, action: Action) => {
		const name = c.Names?.[0]?.replace(/^\//, '') ?? c.Id.slice(0, 12);
		setActing(prev => ({ ...prev, [c.Id]: true }));
		setActionMsgs(prev => ({ ...prev, [c.Id]: '' }));
		try {
			const res = await post('/api/container-action', { id: c.Id, action, hostId: activeHostId });
			setActionMsgs(prev => ({ ...prev, [c.Id]: res.ok ? `${action} succeeded` : `Error: ${res.error}` }));
		} catch {
			setActionMsgs(prev => ({ ...prev, [c.Id]: 'Network error' }));
		} finally {
			setActing(prev => ({ ...prev, [c.Id]: false }));
			setConfirm(null);
		}
	};

	const rows = containers
		.filter(c => {
			const name = c.Names?.[0]?.replace(/^\//, '') ?? '';
			const matchQuery = name.toLowerCase().includes(query.toLowerCase()) || c.Image.toLowerCase().includes(query.toLowerCase());
			const matchStatus =
				statusFilter === 'All statuses' ||
				(statusFilter === 'Running' && c.State === 'running') ||
				(statusFilter === 'Stopped' && (c.State === 'exited' || c.State === 'dead')) ||
				(statusFilter === 'Other' && c.State !== 'running' && c.State !== 'exited' && c.State !== 'dead');
			return matchQuery && matchStatus;
		})
		.sort((a, b) => sortByRestarts ? (b.RestartCount ?? 0) - (a.RestartCount ?? 0) : 0);

	const paginated = rows.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

	const runningCount = containers.filter(c => c.State === 'running').length;
	const stoppedCount = containers.filter(c => c.State === 'exited' || c.State === 'dead').length;

	if (loading) return (
		<section className="panel container-panel">
			<div className="panel-heading"><h2>Containers</h2></div>
			<div style={{ padding: 24, display: 'flex', alignItems: 'center', gap: 10, fontSize: 11, color: '#84917f' }}>
				<Loader2 size={16} className="animate-spin" /> Loading containers…
			</div>
		</section>
	);

	if (!connected) return (
		<section className="panel container-panel">
			<div className="panel-heading"><h2>Containers</h2></div>
			<div className="detail-strip">Docker is not connected — cannot list containers.</div>
		</section>
	);

	return (
		<section className="panel container-panel">
			{confirm && (
				<ConfirmDialog
					action={confirm.action}
					name={confirm.container.Names?.[0]?.replace(/^\//, '') ?? confirm.container.Id.slice(0, 12)}
					onConfirm={() => runAction(confirm.container, confirm.action)}
					onCancel={() => setConfirm(null)}
				/>
			)}

			<div className="panel-heading">
				<div className="inline-heading">
					<h2>Containers</h2>
					<span className="count">{rows.length}</span>
					<span className="quiet">{runningCount} running · {stoppedCount} stopped</span>
				</div>
				{lastUpdated && (
					<span className="quiet" style={{ fontSize: 11 }}>
						<i className="green-dot" /> Live · {new Date(lastUpdated).toLocaleTimeString()}
					</span>
				)}
			</div>

			<div className="table-toolbar">
				<label className="search">
					<Search size={16} />
					<input aria-label="Search containers" placeholder="Search containers..." value={query} onChange={e => setQuery(e.target.value)} />
					<kbd>⌘ K</kbd>
				</label>
				<select aria-label="Container status" value={statusFilter} onChange={e => { setStatusFilter(e.target.value); setPage(1); }}>
					{['All statuses', 'Running', 'Stopped', 'Other'].map(s => <option key={s}>{s}</option>)}
				</select>
			</div>

			<div className="table-scroll">
				<table>
					<thead>
						<tr>
							<th>Container</th>
							<th>Status</th>
							<th><button onClick={() => setSortByRestarts(s => !s)}>Restarts <ChevronDown size={12} /></button></th>
							<th>Created</th>
							<th>Actions</th>
							<th />
						</tr>
					</thead>
					<tbody>
					{paginated.map(c => {
							const name = c.Names?.[0]?.replace(/^\//, '') ?? c.Id.slice(0, 12);
							const isActing = acting[c.Id] ?? false;
							const msg = actionMsgs[c.Id];
							return (
								<>
									<tr key={c.Id}>
										<td>
											<button className="container-name" onClick={() => onSelectContainer?.(c.Id)}>
												<span className="box-icon"><Box size={16} /></span>
												<span><strong>{name}</strong><small>{c.Image}</small></span>
											</button>
										</td>
										<td><span className={`status ${statusClass(c.State)}`}><i />{statusLabel(c.State, c.Status)}</span></td>
										<td className={c.RestartCount && c.RestartCount > 0 ? 'restart' : ''}>{c.RestartCount ?? 0}</td>
										<td>{formatCreated(c.Created)}</td>
										<td>
											<div style={{ display: 'flex', gap: 4 }}>
												{c.State !== 'running' && (
													<button title="Start" disabled={isActing} className="button" style={{ padding: '2px 8px', fontSize: 11 }} onClick={() => runAction(c, 'start')}>
														<Play size={11} />
													</button>
												)}
												{c.State === 'running' && (
													<button title="Stop" disabled={isActing} className="button" style={{ padding: '2px 8px', fontSize: 11 }} onClick={() => setConfirm({ action: 'stop', container: c })}>
														<Square size={11} />
													</button>
												)}
												<button title="Restart" disabled={isActing} className="button" style={{ padding: '2px 8px', fontSize: 11 }} onClick={() => setConfirm({ action: 'restart', container: c })}>
													<RotateCcw size={11} />
												</button>
												<button title="Remove" disabled={isActing} className="button danger" style={{ padding: '2px 8px', fontSize: 11 }} onClick={() => setConfirm({ action: 'remove', container: c })}>
													<Trash2 size={11} />
												</button>
											</div>
										</td>
										<td>
										<div style={{ display: 'flex', gap: 4 }}>
											{onSelectContainer && (
												<button title="View details" aria-label={`Details for ${name}`} onClick={() => onSelectContainer(c.Id)}>
													<ExternalLink size={13} />
												</button>
											)}
											{onOpenTerminal && c.State === 'running' && (
												<button title="Open terminal" aria-label={`Terminal for ${name}`}
													style={{ color: '#4a9860' }}
													onClick={() => onOpenTerminal(c.Id, name)}>
													<Terminal size={13} />
												</button>
											)}
										</div>
									</td>
									</tr>
									{msg && (
										<tr key={`${c.Id}-msg`}>
											<td colSpan={6} style={{ fontSize: 11, color: msg.includes('Error') ? '#c08a4e' : '#33785c', paddingTop: 0, paddingBottom: 6 }}>
												{msg}
											</td>
										</tr>
									)}
								</>
							);
						})}
					</tbody>
				</table>
				{rows.length === 0 && <p className="empty">No containers match your filters.</p>}
			</div>
			<PaginationBar page={page} total={rows.length} pageSize={PAGE_SIZE} onChange={setPage} />
			<div className="table-footer">
				Showing {rows.length} of {containers.length} containers
				<span><i className="green-dot" /> Live · Docker connected</span>
			</div>
		</section>
	);
}
