import { useState, useEffect, useCallback } from 'react';
import { Search, Terminal, Layers, HardDrive, Loader2, RefreshCw } from 'lucide-react';

const post = (url: string, body?: unknown) =>
	fetch(url, {
		method: 'POST',
		headers: { 'Content-Type': 'application/json' },
		body: body ? JSON.stringify(body) : undefined,
	}).then((r) => r.json());

function formatBytes(bytes: number): string {
	if (bytes <= 0) return '0 B';
	if (bytes < 1024) return `${bytes} B`;
	if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
	if (bytes < 1024 * 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
	return `${(bytes / 1024 / 1024 / 1024).toFixed(2)} GB`;
}

// ─── Images ─────────────────────────────────────────────────────────────────

type DockerImage = {
	Id: string;
	RepoTags: string[] | null;
	Size: number;
	Created: number;
	Containers?: number;
};

function ImagesView() {
	const [images, setImages] = useState<DockerImage[]>([]);
	const [connected, setConnected] = useState<boolean | null>(null);
	const [loading, setLoading] = useState(true);
	const [query, setQuery] = useState('');

	const load = useCallback(async () => {
		setLoading(true);
		try {
			const data = await post('/api/images');
			setConnected(data.connected);
			setImages(data.connected ? data.images : []);
		} catch {
			setConnected(false);
		} finally {
			setLoading(false);
		}
	}, []);

	useEffect(() => { load(); }, [load]);

	const rows = images.filter((img) => {
		const tags = img.RepoTags?.join(' ') ?? img.Id;
		return tags.toLowerCase().includes(query.toLowerCase());
	});

	if (loading) return <Loader2 size={16} className="animate-spin" style={{ margin: 24, color: '#84917f' }} />;

	return (
		<section className="panel">
			<div className="panel-heading">
				<h2>Images <span className="count">{rows.length}</span></h2>
				<div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
					<Layers size={18} />
					<button className="refresh-label" onClick={load}><RefreshCw size={13} /> Refresh</button>
				</div>
			</div>
			{!connected ? (
				<div className="detail-strip">Docker not connected — cannot list images.</div>
			) : (
				<>
					<label className="search log-search">
						<Search size={16} />
						<input
							aria-label="Search images"
							placeholder="Search by tag or ID..."
							value={query}
							onChange={(e) => setQuery(e.target.value)}
						/>
					</label>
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
								{rows.map((img) => {
									const tag = img.RepoTags?.[0] ?? '<none>';
									const age = Math.floor((Date.now() / 1000) - img.Created);
									const days = Math.floor(age / 86400);
									return (
										<tr key={img.Id}>
											<td><strong>{tag}</strong></td>
											<td style={{ fontFamily: 'monospace', fontSize: 11 }}>{img.Id.replace('sha256:', '').slice(0, 12)}</td>
											<td>{formatBytes(img.Size)}</td>
											<td>{days}d ago</td>
										</tr>
									);
								})}
							</tbody>
						</table>
						{rows.length === 0 && <p className="empty">No images found.</p>}
					</div>
					<div className="table-footer">
						{rows.length} image{rows.length !== 1 ? 's' : ''}
						<span><i className="green-dot" /> Live · Docker connected</span>
					</div>
				</>
			)}
		</section>
	);
}

// ─── Volumes ─────────────────────────────────────────────────────────────────

type DockerVolume = {
	Name: string;
	Driver: string;
	Mountpoint: string;
	UsageData?: { Size: number; RefCount: number };
};

function VolumesView() {
	const [volumes, setVolumes] = useState<DockerVolume[]>([]);
	const [connected, setConnected] = useState<boolean | null>(null);
	const [loading, setLoading] = useState(true);

	const load = useCallback(async () => {
		setLoading(true);
		try {
			const data = await post('/api/volumes');
			setConnected(data.connected);
			setVolumes(data.connected ? (data.volumes?.Volumes ?? []) : []);
		} catch {
			setConnected(false);
		} finally {
			setLoading(false);
		}
	}, []);

	useEffect(() => { load(); }, [load]);

	if (loading) return <Loader2 size={16} className="animate-spin" style={{ margin: 24, color: '#84917f' }} />;

	return (
		<section className="panel">
			<div className="panel-heading">
				<h2>Volumes <span className="count">{volumes.length}</span></h2>
				<div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
					<HardDrive size={18} />
					<button className="refresh-label" onClick={load}><RefreshCw size={13} /> Refresh</button>
				</div>
			</div>
			{!connected ? (
				<div className="detail-strip">Docker not connected — cannot list volumes.</div>
			) : (
				<>
					<div className="table-scroll">
						<table>
							<thead>
								<tr>
									<th>Name</th>
									<th>Driver</th>
									<th>Mount point</th>
									<th>Containers</th>
								</tr>
							</thead>
							<tbody>
								{volumes.map((v) => (
									<tr key={v.Name}>
										<td><strong>{v.Name}</strong></td>
										<td>{v.Driver}</td>
										<td style={{ fontFamily: 'monospace', fontSize: 11, maxWidth: 240, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
											{v.Mountpoint}
										</td>
										<td>{v.UsageData?.RefCount ?? '—'}</td>
									</tr>
								))}
							</tbody>
						</table>
						{volumes.length === 0 && <p className="empty">No volumes found.</p>}
					</div>
					<div className="table-footer">
						{volumes.length} volume{volumes.length !== 1 ? 's' : ''}
						<span><i className="green-dot" /> Live · Docker connected</span>
					</div>
				</>
			)}
		</section>
	);
}

// ─── Logs ─────────────────────────────────────────────────────────────────────

type LiveContainer = { Id: string; Names: string[]; State: string };

function LogsView() {
	const [containers, setContainers] = useState<LiveContainer[]>([]);
	const [selectedId, setSelectedId] = useState('');
	const [logs, setLogs] = useState('');
	const [logsLoading, setLogsLoading] = useState(false);
	const [query, setQuery] = useState('');
	const [connected, setConnected] = useState<boolean | null>(null);
	const [loading, setLoading] = useState(true);

	useEffect(() => {
		(async () => {
			try {
				const data = await post('/api/containers', { all: true });
				setConnected(data.connected);
				setContainers(data.connected ? data.containers : []);
			} catch {
				setConnected(false);
			} finally {
				setLoading(false);
			}
		})();
	}, []);

	const fetchLogs = async (id: string) => {
		setSelectedId(id);
		setLogsLoading(true);
		setLogs('');
		try {
			const data = await post('/api/docker-logs', { id, tail: 200 });
			setLogs(data.logs ?? data.error ?? 'No output.');
		} catch {
			setLogs('Could not fetch logs.');
		} finally {
			setLogsLoading(false);
		}
	};

	const filteredLines = logs
		.split('\n')
		.filter((l) => !query || l.toLowerCase().includes(query.toLowerCase()));

	if (loading) return <Loader2 size={16} className="animate-spin" style={{ margin: 24, color: '#84917f' }} />;

	return (
		<section className="panel">
			<div className="panel-heading">
				<div>
					<h2>Container logs</h2>
					<p>Last 200 lines per container · UTC · live</p>
				</div>
				<Terminal size={18} />
			</div>
			{!connected ? (
				<div className="detail-strip">Docker not connected — cannot stream logs.</div>
			) : (
				<>
					<div style={{ display: 'flex', gap: 8, marginBottom: 10, flexWrap: 'wrap' }}>
						{containers.map((c) => {
							const name = c.Names?.[0]?.replace(/^\//, '') ?? c.Id.slice(0, 12);
							return (
								<button
									key={c.Id}
									style={{
										padding: '4px 10px',
										borderRadius: 4,
										fontSize: 12,
										background: selectedId === c.Id ? '#1e3a28' : '#151f17',
										color: selectedId === c.Id ? '#a5d6b0' : '#84917f',
										border: `1px solid ${selectedId === c.Id ? '#33785c' : '#2a3a2d'}`,
										cursor: 'pointer',
									}}
									onClick={() => fetchLogs(c.Id)}
								>
									{name}
									<span style={{ marginLeft: 4, opacity: 0.6 }}>({c.State})</span>
								</button>
							);
						})}
					</div>
					{selectedId && (
						<>
							<label className="search log-search">
								<Search size={16} />
								<input
									aria-label="Filter logs"
									placeholder="Filter log output..."
									value={query}
									onChange={(e) => setQuery(e.target.value)}
								/>
							</label>
							<div className="log-output">
								{logsLoading ? (
									<div style={{ padding: 12, color: '#84917f', fontSize: 12 }}>Loading…</div>
								) : filteredLines.length === 0 ? (
									<p>No matching log lines.</p>
								) : (
									filteredLines.map((line, i) => <div key={i}><span>{line}</span></div>)
								)}
							</div>
						</>
					)}
					{!selectedId && (
						<div className="detail-strip">Select a container above to view its logs.</div>
					)}
				</>
			)}
		</section>
	);
}

// ─── Router ───────────────────────────────────────────────────────────────────

export function ResourceView({ view }: { view: string }) {
	if (view === 'Images') return <ImagesView />;
	if (view === 'Volumes') return <VolumesView />;
	if (view === 'Logs') return <LogsView />;
	return <div className="detail-strip">View "{view}" is not implemented.</div>;
}
