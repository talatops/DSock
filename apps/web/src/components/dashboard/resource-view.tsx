import { useState, useEffect, useCallback } from 'react';
import { Search, Terminal, Layers, HardDrive, Loader2, RefreshCw, Filter } from 'lucide-react';
import { useLiveData } from './live-data';
import { PaginationBar } from '@/components/ui/pagination-bar';

const PAGE_SIZE = 10;

const post = (url: string, body?: unknown) =>
	fetch(url, {
		method: 'POST',
		headers: { 'Content-Type': 'application/json' },
		body: body ? JSON.stringify(body) : undefined,
	}).then(r => r.json());

function fmt(bytes: number): string {
	if (bytes <= 0) return '0 B';
	if (bytes < 1024) return `${bytes} B`;
	if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
	if (bytes < 1024 * 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
	return `${(bytes / 1024 / 1024 / 1024).toFixed(2)} GB`;
}

// ─── Images ──────────────────────────────────────────────────────────────────

type DockerImage = { Id: string; RepoTags: string[] | null; Size: number; Created: number };

function ImagesView({ hostId }: { hostId: string }) {
	const [images, setImages] = useState<DockerImage[]>([]);
	const [connected, setConnected] = useState<boolean | null>(null);
	const [loading, setLoading] = useState(true);
	const [query, setQuery] = useState('');
	const [page, setPage] = useState(1);

	const load = useCallback(async () => {
		setLoading(true);
		try {
			const data = await post('/api/images', { hostId });
			setConnected(data.connected);
			setImages(data.connected ? data.images : []);
			setPage(1);
		} catch { setConnected(false); }
		finally { setLoading(false); }
	}, [hostId]);

	useEffect(() => { load(); }, [load]);

	const filtered = images.filter(img =>
		(img.RepoTags?.join(' ') ?? img.Id).toLowerCase().includes(query.toLowerCase())
	);
	const paginated = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

	if (loading) return (
		<section className="panel">
			<div style={{ padding: 24, display: 'flex', alignItems: 'center', gap: 10, color: '#8b9486' }}>
				<Loader2 size={16} className="animate-spin" /> Loading images…
			</div>
		</section>
	);

	return (
		<section className="panel">
			<div className="panel-heading">
				<div>
					<h2>Images</h2>
					<p style={{ fontSize: 11, color: '#8b9486', marginTop: 3 }}>
						{connected ? `${images.length} image${images.length !== 1 ? 's' : ''} on ${hostId}` : 'Not connected'}
					</p>
				</div>
				<div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
					<Layers size={18} color="#8b9486" />
					<button className="refresh-label" onClick={load}><RefreshCw size={13} /> Refresh</button>
				</div>
			</div>

			{!connected ? (
				<div className="detail-strip">Docker not connected — cannot list images.</div>
			) : (
				<>
					<div className="table-toolbar">
						<label className="search">
							<Search size={16} />
							<input
								placeholder="Search by tag or ID…"
								value={query}
								onChange={e => { setQuery(e.target.value); setPage(1); }}
							/>
						</label>
					</div>
					<div className="table-scroll">
						<table>
							<thead>
								<tr>
									<th>Repository : Tag</th>
									<th>Image ID</th>
									<th>Size</th>
									<th>Created</th>
								</tr>
							</thead>
							<tbody>
								{paginated.map(img => {
									const tag = img.RepoTags?.[0] ?? '<none>';
									const days = Math.floor((Date.now() / 1000 - img.Created) / 86400);
									return (
										<tr key={img.Id}>
											<td><strong>{tag}</strong>{img.RepoTags && img.RepoTags.length > 1 && <small style={{ color: '#8b9486', marginLeft: 6 }}>+{img.RepoTags.length - 1} more</small>}</td>
											<td style={{ fontFamily: 'monospace', fontSize: 11 }}>{img.Id.replace('sha256:', '').slice(0, 12)}</td>
											<td>{fmt(img.Size)}</td>
											<td>{days}d ago</td>
										</tr>
									);
								})}
							</tbody>
						</table>
						{filtered.length === 0 && <p className="empty">No images match your search.</p>}
					</div>
					<PaginationBar page={page} total={filtered.length} pageSize={PAGE_SIZE} onChange={setPage} />
					<div className="table-footer">
						{filtered.length} image{filtered.length !== 1 ? 's' : ''}
						<span><i className="green-dot" /> Live · Docker connected</span>
					</div>
				</>
			)}
		</section>
	);
}

// ─── Volumes ─────────────────────────────────────────────────────────────────

type DockerVolume = {
	Name: string; Driver: string; Mountpoint: string;
	UsageData?: { Size: number; RefCount: number };
};

function VolumesView({ hostId }: { hostId: string }) {
	const [volumes, setVolumes] = useState<DockerVolume[]>([]);
	const [connected, setConnected] = useState<boolean | null>(null);
	const [loading, setLoading] = useState(true);
	const [query, setQuery] = useState('');
	const [page, setPage] = useState(1);

	const load = useCallback(async () => {
		setLoading(true);
		try {
			const data = await post('/api/volumes', { hostId });
			setConnected(data.connected);
			setVolumes(data.connected ? (data.volumes?.Volumes ?? []) : []);
			setPage(1);
		} catch { setConnected(false); }
		finally { setLoading(false); }
	}, [hostId]);

	useEffect(() => { load(); }, [load]);

	const filtered = volumes.filter(v => v.Name.toLowerCase().includes(query.toLowerCase()));
	const paginated = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

	if (loading) return (
		<section className="panel">
			<div style={{ padding: 24, display: 'flex', alignItems: 'center', gap: 10, color: '#8b9486' }}>
				<Loader2 size={16} className="animate-spin" /> Loading volumes…
			</div>
		</section>
	);

	return (
		<section className="panel">
			<div className="panel-heading">
				<div>
					<h2>Volumes</h2>
					<p style={{ fontSize: 11, color: '#8b9486', marginTop: 3 }}>
						{connected ? `${volumes.length} volume${volumes.length !== 1 ? 's' : ''} on ${hostId}` : 'Not connected'}
					</p>
				</div>
				<div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
					<HardDrive size={18} color="#8b9486" />
					<button className="refresh-label" onClick={load}><RefreshCw size={13} /> Refresh</button>
				</div>
			</div>

			{!connected ? (
				<div className="detail-strip">Docker not connected — cannot list volumes.</div>
			) : (
				<>
					<div className="table-toolbar">
						<label className="search">
							<Search size={16} />
							<input
								placeholder="Search by name…"
								value={query}
								onChange={e => { setQuery(e.target.value); setPage(1); }}
							/>
						</label>
					</div>
					<div className="table-scroll">
						<table>
							<thead>
								<tr><th>Name</th><th>Driver</th><th>Mount point</th><th>Containers</th></tr>
							</thead>
							<tbody>
								{paginated.map(v => (
									<tr key={v.Name}>
										<td><strong>{v.Name}</strong></td>
										<td><span className="status"><i />{v.Driver}</span></td>
										<td style={{ fontFamily: 'monospace', fontSize: 10, maxWidth: 260, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{v.Mountpoint}</td>
										<td>{v.UsageData?.RefCount ?? '—'}</td>
									</tr>
								))}
							</tbody>
						</table>
						{filtered.length === 0 && <p className="empty">No volumes found.</p>}
					</div>
					<PaginationBar page={page} total={filtered.length} pageSize={PAGE_SIZE} onChange={setPage} />
					<div className="table-footer">
						{filtered.length} volume{filtered.length !== 1 ? 's' : ''}
						<span><i className="green-dot" /> Live · Docker connected</span>
					</div>
				</>
			)}
		</section>
	);
}

// ─── Logs ─────────────────────────────────────────────────────────────────────

type LiveContainer = { Id: string; Names: string[]; State: string };

function LogsView({ hostId }: { hostId: string }) {
	const [containers, setContainers] = useState<LiveContainer[]>([]);
	const [selectedId, setSelectedId] = useState('');
	const [logs, setLogs] = useState('');
	const [logsLoading, setLogsLoading] = useState(false);
	const [query, setQuery] = useState('');
	const [connected, setConnected] = useState<boolean | null>(null);
	const [loading, setLoading] = useState(true);
	const [containerPage, setContainerPage] = useState(1);
	const CONTAINER_PAGE = 8;

	useEffect(() => {
		setSelectedId(''); setLogs(''); setContainerPage(1);
		(async () => {
			setLoading(true);
			try {
				const data = await post('/api/containers', { all: true, hostId });
				setConnected(data.connected);
				setContainers(data.connected ? data.containers : []);
			} catch { setConnected(false); }
			finally { setLoading(false); }
		})();
	}, [hostId]);

	const fetchLogs = async (id: string) => {
		setSelectedId(id); setLogsLoading(true); setLogs(''); setQuery('');
		try {
			const data = await post('/api/docker-logs', { id, tail: 200, hostId });
			setLogs(data.logs ?? data.error ?? 'No output.');
		} catch { setLogs('Could not fetch logs.'); }
		finally { setLogsLoading(false); }
	};

	const filteredLines = logs.split('\n').filter(l => !query || l.toLowerCase().includes(query.toLowerCase()));
	const paginatedContainers = containers.slice((containerPage - 1) * CONTAINER_PAGE, containerPage * CONTAINER_PAGE);

	if (loading) return (
		<section className="panel">
			<div style={{ padding: 24, display: 'flex', alignItems: 'center', gap: 10, color: '#8b9486' }}>
				<Loader2 size={16} className="animate-spin" /> Loading containers…
			</div>
		</section>
	);

	const selectedContainer = containers.find(c => c.Id === selectedId);
	const selectedName = selectedContainer?.Names?.[0]?.replace(/^\//, '') ?? selectedId.slice(0, 12);

	return (
		<div>
			{/* Container selector */}
			<section className="panel" style={{ marginBottom: 16 }}>
				<div className="panel-heading">
					<div>
						<h2>Select container</h2>
						<p style={{ fontSize: 11, color: '#8b9486', marginTop: 3 }}>{containers.length} container{containers.length !== 1 ? 's' : ''} · click one to stream its logs</p>
					</div>
					<Terminal size={18} color="#8b9486" />
				</div>
				{!connected ? (
					<div className="detail-strip">Docker not connected — cannot list containers.</div>
				) : (
					<>
						<div className="table-scroll">
							<table>
								<thead>
									<tr><th>Container</th><th>Image</th><th>State</th><th /></tr>
								</thead>
								<tbody>
									{paginatedContainers.map(c => {
										const name = c.Names?.[0]?.replace(/^\//, '') ?? c.Id.slice(0, 12);
										const active = selectedId === c.Id;
										return (
											<tr key={c.Id} style={{ background: active ? '#f0f7e9' : undefined, cursor: 'pointer' }} onClick={() => fetchLogs(c.Id)}>
												<td><strong style={{ color: active ? '#3e6a44' : '#3e5035' }}>{name}</strong></td>
												<td style={{ fontSize: 11, color: '#8b9486' }}>{(c as any).Image}</td>
												<td>
													<span className={`status ${c.State === 'running' ? 'healthy' : c.State === 'exited' ? 'stopped' : 'warning'}`}>
														<i />{c.State}
													</span>
												</td>
												<td style={{ fontSize: 11, color: active ? '#3e6a44' : '#8b9486' }}>
													{active ? '▶ viewing' : 'View logs'}
												</td>
											</tr>
										);
									})}
								</tbody>
							</table>
						</div>
						<PaginationBar page={containerPage} total={containers.length} pageSize={CONTAINER_PAGE} onChange={setContainerPage} />
					</>
				)}
			</section>

			{/* Log viewer */}
			{selectedId && (
				<section className="panel">
					<div className="panel-heading">
						<div>
							<h2>{selectedName}</h2>
							<p style={{ fontSize: 11, color: '#8b9486', marginTop: 3 }}>Last 200 lines · UTC</p>
						</div>
						<button className="refresh-label" onClick={() => fetchLogs(selectedId)}>
							<RefreshCw size={13} /> Reload
						</button>
					</div>
					<div style={{ padding: '0 20px 10px' }}>
						<label className="search" style={{ width: '100%', maxWidth: 400 }}>
							<Search size={16} />
							<input
								placeholder="Filter log output…"
								value={query}
								onChange={e => setQuery(e.target.value)}
							/>
						</label>
					</div>
					<div className="log-output" style={{ margin: '0 20px 20px', borderRadius: 6 }}>
						{logsLoading ? (
							<div style={{ padding: 12, color: '#6a8068', fontSize: 12, display: 'flex', alignItems: 'center', gap: 8 }}>
								<Loader2 size={13} className="animate-spin" /> Loading logs…
							</div>
						) : filteredLines.length === 0 ? (
							<p style={{ padding: 12, color: '#6a8068' }}>No matching log lines.</p>
						) : (
							filteredLines.map((line, i) => <div key={i}><span>{line}</span></div>)
						)}
					</div>
				</section>
			)}
		</div>
	);
}

// ─── Router ───────────────────────────────────────────────────────────────────

export function ResourceView({ view }: { view: string }) {
	const { activeHostId } = useLiveData();
	if (view === 'Images') return <ImagesView hostId={activeHostId} />;
	if (view === 'Volumes') return <VolumesView hostId={activeHostId} />;
	if (view === 'Logs') return <LogsView hostId={activeHostId} />;
	return <div className="detail-strip">View "{view}" is not implemented.</div>;
}
