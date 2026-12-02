import { useEffect, useState } from 'react';
import { ChevronDown, ChevronRight, RotateCcw, Box, Loader2, Layers, Plus } from 'lucide-react';
import { useLiveData } from './live-data';
import { PaginationBar } from '@/components/ui/pagination-bar';
import { ComposeDeploy } from '@/components/dashboard/compose-deploy';

const PAGE_SIZE = 5;

type ContainerInfo = {
	Id: string; Names: string[]; Image: string;
	State: string; Status: string; RestartCount?: number;
};

type ComposeGroup = {
	project: string; containers: ContainerInfo[];
	health: 'healthy' | 'degraded' | 'stopped';
};

type StacksData = { connected: boolean; groups: ComposeGroup[]; standalone: ContainerInfo[]; error?: string };

const post = (url: string, body?: unknown) =>
	fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined }).then(r => r.json());

function healthBadge(health: string) {
	const cls = health === 'healthy' ? 'healthy' : health === 'degraded' ? 'warning' : 'stopped';
	const label = health === 'healthy' ? 'Healthy' : health === 'degraded' ? 'Degraded' : 'Stopped';
	return <span className={`status ${cls}`}><i />{label}</span>;
}

function statusClass(state: string) {
	if (state === 'running') return 'healthy';
	if (state === 'exited' || state === 'dead') return 'stopped';
	return 'warning';
}

function MiniContainerTable({ containers, onSelect }: { containers: ContainerInfo[]; onSelect: (id: string) => void }) {
	return (
		<div className="table-scroll" style={{ marginTop: 8 }}>
			<table>
				<thead>
					<tr><th>Name</th><th>Image</th><th>State</th><th>Restarts</th></tr>
				</thead>
				<tbody>
					{containers.map(c => {
						const name = c.Names?.[0]?.replace(/^\//, '') ?? c.Id.slice(0, 12);
						return (
							<tr key={c.Id} style={{ cursor: 'pointer' }} onClick={() => onSelect(c.Id)}>
								<td><span style={{ display: 'flex', alignItems: 'center', gap: 6 }}><Box size={13} /><strong>{name}</strong></span></td>
								<td style={{ fontSize: 11, color: '#84917f' }}>{c.Image}</td>
								<td><span className={`status ${statusClass(c.State)}`}><i />{c.State}</span></td>
								<td className={c.RestartCount && c.RestartCount > 0 ? 'restart' : ''}>{c.RestartCount ?? 0}</td>
							</tr>
						);
					})}
				</tbody>
			</table>
		</div>
	);
}

function StackCard({ group, onSelect, hostId }: { group: ComposeGroup; onSelect: (id: string) => void; hostId: string }) {
	const [open, setOpen] = useState(true);
	const [restarting, setRestarting] = useState(false);
	const [msg, setMsg] = useState('');

	const restartStack = async () => {
		setRestarting(true);
		setMsg('');
		let errors = 0;
		for (const c of group.containers) {
			const res = await post('/api/container-action', { id: c.Id, action: 'restart', hostId });
			if (!res.ok) errors++;
		}
		setMsg(errors === 0 ? 'Stack restarted.' : `${errors} container(s) failed to restart.`);
		setRestarting(false);
	};

	const running = group.containers.filter(c => c.State === 'running').length;

	return (
		<section className="panel" style={{ marginBottom: 14 }}>
			<div className="panel-heading" style={{ cursor: 'pointer' }} onClick={() => setOpen(o => !o)}>
				<div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
					{open ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
					<Layers size={16} />
					<strong style={{ fontSize: 15 }}>{group.project}</strong>
					<span className="count">{group.containers.length}</span>
					<span className="quiet">{running} running</span>
					{healthBadge(group.health)}
				</div>
				<button
					className="button"
					disabled={restarting}
					onClick={e => { e.stopPropagation(); restartStack(); }}
					style={{ fontSize: 12 }}
				>
					<RotateCcw size={13} /> {restarting ? 'Restarting…' : 'Restart stack'}
				</button>
			</div>
			{msg && <div className="detail-strip" style={{ marginTop: 4 }}>{msg}</div>}
			{open && <MiniContainerTable containers={group.containers} onSelect={onSelect} />}
		</section>
	);
}

export function ComposeView({ onSelectContainer }: { onSelectContainer: (id: string) => void }) {
	const { activeHostId } = useLiveData();
	const [data, setData] = useState<StacksData | null>(null);
	const [loading, setLoading] = useState(true);
	const [page, setPage] = useState(1);
	const [showDeploy, setShowDeploy] = useState(false);

	const load = async () => {
		setLoading(true);
		try {
			const res = await post('/api/stacks', { hostId: activeHostId });
			setData(res);
		} catch {
			setData({ connected: false, groups: [], standalone: [], error: 'Network error' });
		} finally {
			setLoading(false);
		}
	};

	useEffect(() => { load(); }, [activeHostId]);

	if (loading) return (
		<div style={{ padding: 32, display: 'flex', alignItems: 'center', gap: 10, color: '#84917f' }}>
			<Loader2 size={18} className="animate-spin" /> Loading stacks…
		</div>
	);

	if (!data?.connected) return (
		<div className="panel"><div className="detail-strip">Docker not connected — cannot list stacks. {data?.error}</div></div>
	);

	return (
		<div>
			<div className="page-heading" style={{ marginBottom: 16 }}>
				<div>
					<h2 style={{ margin: 0 }}>Docker Compose Stacks</h2>
					<p style={{ color: '#84917f', fontSize: 13, margin: '4px 0 0' }}>
						{data.groups.length} stack{data.groups.length !== 1 ? 's' : ''} · {data.standalone.length} standalone container{data.standalone.length !== 1 ? 's' : ''}
					</p>
				</div>
				<div style={{ display: 'flex', gap: 8 }}>
					<button className="button primary" onClick={() => setShowDeploy(d => !d)}>
						<Plus size={13} /> {showDeploy ? 'Hide deploy' : 'Deploy stack'}
					</button>
					<button className="button" onClick={load}><RotateCcw size={13} /> Refresh</button>
				</div>
			</div>

			{showDeploy && <ComposeDeploy hostId={activeHostId} />}

			{data.groups.map(g => (
				<StackCard key={g.project} group={g} onSelect={onSelectContainer} hostId={activeHostId} />
			))}
			<PaginationBar page={page} total={data.groups.length} pageSize={PAGE_SIZE} onChange={setPage} />

			{data.standalone.length > 0 && (
				<section className="panel">
					<div className="panel-heading">
						<div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
							<Box size={16} />
							<strong>Standalone containers</strong>
							<span className="count">{data.standalone.length}</span>
						</div>
					</div>
					<MiniContainerTable containers={data.standalone} onSelect={onSelectContainer} />
				</section>
			)}
		</div>
	);
}
