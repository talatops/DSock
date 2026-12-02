import { useEffect, useState } from 'react';
import { X, Plus, Trash2, Play, Loader2, AlertTriangle, CheckCircle, ChevronDown, ChevronUp, Terminal } from 'lucide-react';

// ─── Types ────────────────────────────────────────────────────────────────────

type EnvPair   = { key: string; value: string };
type PortMap   = { host: string; container: string; protocol: 'tcp' | 'udp' };
type VolumeMap = { host: string; container: string; mode: 'rw' | 'ro' };

// ─── Shared styles ────────────────────────────────────────────────────────────

const inp: React.CSSProperties = {
	padding: '7px 10px', background: '#fff', border: '1px solid #dce2d8',
	borderRadius: 5, color: '#3a4a38', fontSize: 13, width: '100%', boxSizing: 'border-box',
};
const smInp: React.CSSProperties = { ...inp, fontSize: 12, padding: '5px 8px' };
const eye: React.CSSProperties = {
	fontSize: 10, letterSpacing: '1.2px', fontWeight: 700,
	color: '#7a8974', textTransform: 'uppercase', display: 'block', marginBottom: 5,
};
const row: React.CSSProperties = { display: 'flex', gap: 8, alignItems: 'center', marginBottom: 6 };

// ─── Collapsible section ──────────────────────────────────────────────────────

function Section({ title, badge, children, defaultOpen = true }: {
	title: string; badge?: number; children: React.ReactNode; defaultOpen?: boolean;
}) {
	const [open, setOpen] = useState(defaultOpen);
	return (
		<div style={{ borderBottom: '1px solid #eef1e9' }}>
			<button
				type="button"
				onClick={() => setOpen(o => !o)}
				style={{ display: 'flex', alignItems: 'center', gap: 8, width: '100%', padding: '12px 20px', background: 'none', border: 'none', cursor: 'pointer', textAlign: 'left' }}
			>
				{open ? <ChevronDown size={14} color="#8b9486" /> : <ChevronUp size={14} color="#8b9486" />}
				<span style={{ fontSize: 12, fontWeight: 700, color: '#3e5035' }}>{title}</span>
				{badge !== undefined && badge > 0 && (
					<span style={{ fontSize: 10, background: '#e0edd8', color: '#4a7a56', borderRadius: 4, padding: '1px 6px' }}>{badge}</span>
				)}
			</button>
			{open && <div style={{ padding: '0 20px 16px' }}>{children}</div>}
		</div>
	);
}

// ─── Main modal ───────────────────────────────────────────────────────────────

interface Props {
	hostId: string;
	onClose: () => void;
	onCreated: () => void;
}

export function ContainerCreateModal({ hostId, onClose, onCreated }: Props) {
	// Basic
	const [image, setImage] = useState('');
	const [name, setName] = useState('');
	const [cmd, setCmd] = useState('');

	// Env
	const [env, setEnv] = useState<EnvPair[]>([{ key: '', value: '' }]);

	// Ports
	const [ports, setPorts] = useState<PortMap[]>([{ host: '', container: '', protocol: 'tcp' }]);

	// Volumes
	const [volumes, setVolumes] = useState<VolumeMap[]>([{ host: '', container: '', mode: 'rw' }]);

	// Advanced
	const [restartPolicy, setRestartPolicy] = useState<'no' | 'always' | 'unless-stopped' | 'on-failure'>('unless-stopped');
	const [network, setNetwork] = useState('');
	const [networks, setNetworks] = useState<string[]>([]);
	const [memoryMb, setMemoryMb] = useState(0);
	const [cpuPercent, setCpuPercent] = useState(0);

	// State
	const [creating, setCreating] = useState(false);
	const [error, setError] = useState('');
	const [success, setSuccess] = useState('');

	// Load networks for dropdown
	useEffect(() => {
		fetch('/api/networks', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ hostId }) })
			.then(r => r.json())
			.then(d => { if (d.connected) setNetworks((d.networks as any[]).map(n => n.Name).sort()); })
			.catch(() => {});
	}, [hostId]);

	// ── Env helpers ──────────────────────────────────────────────────────
	const addEnv = () => setEnv(e => [...e, { key: '', value: '' }]);
	const setEnvRow = (i: number, field: 'key' | 'value', v: string) =>
		setEnv(e => e.map((r, j) => j === i ? { ...r, [field]: v } : r));
	const removeEnv = (i: number) => setEnv(e => e.filter((_, j) => j !== i));

	// Quick-paste "KEY=VALUE" into the key field
	const handleEnvKeyPaste = (i: number, raw: string) => {
		if (raw.includes('=')) {
			const eq = raw.indexOf('=');
			setEnv(e => e.map((r, j) => j === i ? { key: raw.slice(0, eq), value: raw.slice(eq + 1) } : r));
		}
	};

	// ── Port helpers ──────────────────────────────────────────────────────
	const addPort = () => setPorts(p => [...p, { host: '', container: '', protocol: 'tcp' }]);
	const setPortRow = (i: number, field: keyof PortMap, v: string) =>
		setPorts(p => p.map((r, j) => j === i ? { ...r, [field]: v } : r));
	const removePort = (i: number) => setPorts(p => p.filter((_, j) => j !== i));

	// ── Volume helpers ────────────────────────────────────────────────────
	const addVolume = () => setVolumes(v => [...v, { host: '', container: '', mode: 'rw' }]);
	const setVolumeRow = (i: number, field: keyof VolumeMap, v: string) =>
		setVolumes(vs => vs.map((r, j) => j === i ? { ...r, [field]: v } : r));
	const removeVolume = (i: number) => setVolumes(v => v.filter((_, j) => j !== i));

	// ── Docker run preview ────────────────────────────────────────────────
	const preview = [
		'docker run -d',
		name ? `  --name ${name}` : '',
		`  --restart ${restartPolicy}`,
		network ? `  --network ${network}` : '',
		memoryMb > 0 ? `  -m ${memoryMb}m` : '',
		cpuPercent > 0 ? `  --cpus ${(cpuPercent / 100).toFixed(2)}` : '',
		...env.filter(e => e.key).map(e => `  -e ${e.key}=${e.value}`),
		...ports.filter(p => p.container).map(p => `  -p ${p.host ? p.host + ':' : ''}${p.container}/${p.protocol}`),
		...volumes.filter(v => v.host && v.container).map(v => `  -v ${v.host}:${v.container}:${v.mode}`),
		cmd ? `  --entrypoint ${cmd}` : '',
		`  ${image || '<image>'}`,
	].filter(Boolean).join(' \\\n').trim();

	// ── Create ────────────────────────────────────────────────────────────
	const create = async () => {
		if (!image.trim()) { setError('Image name is required'); return; }
		setCreating(true); setError(''); setSuccess('');
		try {
			const res = await fetch('/api/container-create', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({
					hostId, image: image.trim(),
					name: name.trim() || undefined,
					cmd: cmd.trim() || undefined,
					env: env.filter(e => e.key.trim()),
					ports: ports.filter(p => p.container.trim()),
					volumes: volumes.filter(v => v.host.trim() && v.container.trim()),
					restartPolicy, network: network || undefined,
					memoryMb: memoryMb || undefined,
					cpuPercent: cpuPercent || undefined,
				}),
			}).then(r => r.json());

			if (res.ok) {
				setSuccess(`Container started (${res.containerId?.slice(0, 12) ?? 'created'})`);
				setTimeout(() => { onCreated(); onClose(); }, 1200);
			} else {
				setError(res.error ?? 'Create failed');
			}
		} catch {
			setError('Network error');
		} finally {
			setCreating(false);
		}
	};

	const filledEnv     = env.filter(e => e.key).length;
	const filledPorts   = ports.filter(p => p.container).length;
	const filledVolumes = volumes.filter(v => v.host && v.container).length;

	return (
		<div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.45)', zIndex: 300, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20 }}>
			<div style={{ background: '#fff', borderRadius: 10, width: '100%', maxWidth: 720, maxHeight: '92vh', display: 'flex', flexDirection: 'column', boxShadow: '0 12px 48px rgba(0,0,0,0.2)', overflow: 'hidden' }}>

				{/* Header */}
				<div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '14px 20px', borderBottom: '1px solid #eef1e9', flexShrink: 0 }}>
					<div style={{ width: 32, height: 32, background: '#edf5e7', border: '1px solid #c8dcc0', borderRadius: 7, display: 'grid', placeItems: 'center', color: '#4a7a56' }}>
						<Play size={15} />
					</div>
					<div style={{ flex: 1 }}>
						<h2 style={{ margin: 0, fontSize: 15, color: '#2a3a28' }}>New container</h2>
						<p style={{ margin: 0, fontSize: 11, color: '#8b9486' }}>Create and start a container on <strong>{hostId}</strong></p>
					</div>
					<button onClick={onClose} style={{ background: 'none', border: '1px solid #dce4d6', borderRadius: 5, cursor: 'pointer', color: '#6c7c68', padding: '5px 8px' }}>
						<X size={14} />
					</button>
				</div>

				{/* Scrollable body */}
				<div style={{ flex: 1, overflowY: 'auto', minHeight: 0 }}>

					{/* ── Basic ── */}
					<Section title="Basic" defaultOpen>
						<div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: 12, marginBottom: 12 }}>
							<label>
								<span style={eye}>Image <span style={{ color: '#e06c75' }}>*</span></span>
								<input style={inp} value={image} onChange={e => setImage(e.target.value)}
									placeholder="nginx:alpine  /  postgres:16  /  my-registry/app:latest"
									autoFocus />
							</label>
							<label>
								<span style={eye}>Container name (optional)</span>
								<input style={inp} value={name} onChange={e => setName(e.target.value)} placeholder="my-app" />
							</label>
						</div>
						<label>
							<span style={eye}>Command override (optional)</span>
							<input style={inp} value={cmd} onChange={e => setCmd(e.target.value)} placeholder="node server.js" />
						</label>
					</Section>

					{/* ── Environment ── */}
					<Section title="Environment variables" badge={filledEnv} defaultOpen={false}>
						{env.map((e, i) => (
							<div key={i} style={row}>
								<input style={{ ...smInp, flex: 1 }} placeholder="KEY"
									value={e.key}
									onChange={ev => setEnvRow(i, 'key', ev.target.value)}
									onPaste={ev => handleEnvKeyPaste(i, ev.clipboardData.getData('text'))} />
								<span style={{ color: '#c0cbb8', flexShrink: 0 }}>=</span>
								<input style={{ ...smInp, flex: 2 }} placeholder="value"
									value={e.value}
									onChange={ev => setEnvRow(i, 'value', ev.target.value)} />
								<button type="button" onClick={() => removeEnv(i)}
									style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#c0aa96', padding: 4, flexShrink: 0 }}>
									<Trash2 size={13} />
								</button>
							</div>
						))}
						<button type="button" className="button" style={{ fontSize: 11, padding: '4px 10px', marginTop: 4 }} onClick={addEnv}>
							<Plus size={12} /> Add variable
						</button>
						<p style={{ fontSize: 11, color: '#a0aa96', margin: '8px 0 0' }}>
							Tip: paste <code>KEY=VALUE</code> into the KEY field to auto-split.
						</p>
					</Section>

					{/* ── Ports ── */}
					<Section title="Port mappings" badge={filledPorts} defaultOpen={false}>
						<div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 80px 32px', gap: 6, marginBottom: 6 }}>
							<span style={{ ...eye, margin: 0 }}>Host port</span>
							<span style={{ ...eye, margin: 0 }}>Container port</span>
							<span style={{ ...eye, margin: 0 }}>Protocol</span>
							<span />
						</div>
						{ports.map((p, i) => (
							<div key={i} style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 80px 32px', gap: 6, marginBottom: 6, alignItems: 'center' }}>
								<input style={smInp} placeholder="8080" value={p.host} onChange={e => setPortRow(i, 'host', e.target.value)} />
								<input style={smInp} placeholder="80" value={p.container} onChange={e => setPortRow(i, 'container', e.target.value)} />
								<select style={{ ...smInp, width: '100%' }} value={p.protocol} onChange={e => setPortRow(i, 'protocol', e.target.value as 'tcp' | 'udp')}>
									<option value="tcp">TCP</option>
									<option value="udp">UDP</option>
								</select>
								<button type="button" onClick={() => removePort(i)}
									style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#c0aa96' }}>
									<Trash2 size={13} />
								</button>
							</div>
						))}
						<button type="button" className="button" style={{ fontSize: 11, padding: '4px 10px', marginTop: 4 }} onClick={addPort}>
							<Plus size={12} /> Add port
						</button>
					</Section>

					{/* ── Volumes ── */}
					<Section title="Volume mounts" badge={filledVolumes} defaultOpen={false}>
						<div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 60px 32px', gap: 6, marginBottom: 6 }}>
							<span style={{ ...eye, margin: 0 }}>Host path</span>
							<span style={{ ...eye, margin: 0 }}>Container path</span>
							<span style={{ ...eye, margin: 0 }}>Mode</span>
							<span />
						</div>
						{volumes.map((v, i) => (
							<div key={i} style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 60px 32px', gap: 6, marginBottom: 6, alignItems: 'center' }}>
								<input style={smInp} placeholder="/host/data" value={v.host} onChange={e => setVolumeRow(i, 'host', e.target.value)} />
								<input style={smInp} placeholder="/app/data" value={v.container} onChange={e => setVolumeRow(i, 'container', e.target.value)} />
								<select style={{ ...smInp, width: '100%' }} value={v.mode} onChange={e => setVolumeRow(i, 'mode', e.target.value as 'rw' | 'ro')}>
									<option value="rw">rw</option>
									<option value="ro">ro</option>
								</select>
								<button type="button" onClick={() => removeVolume(i)}
									style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#c0aa96' }}>
									<Trash2 size={13} />
								</button>
							</div>
						))}
						<button type="button" className="button" style={{ fontSize: 11, padding: '4px 10px', marginTop: 4 }} onClick={addVolume}>
							<Plus size={12} /> Add mount
						</button>
					</Section>

					{/* ── Advanced ── */}
					<Section title="Advanced" defaultOpen={false}>
						<div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginBottom: 12 }}>
							<label>
								<span style={eye}>Restart policy</span>
								<select style={inp} value={restartPolicy} onChange={e => setRestartPolicy(e.target.value as typeof restartPolicy)}>
									<option value="no">no</option>
									<option value="always">always</option>
									<option value="unless-stopped">unless-stopped</option>
									<option value="on-failure">on-failure</option>
								</select>
							</label>
							<label>
								<span style={eye}>Network</span>
								<select style={inp} value={network} onChange={e => setNetwork(e.target.value)}>
									<option value="">default (bridge)</option>
									{networks.map(n => <option key={n} value={n}>{n}</option>)}
								</select>
							</label>
						</div>
						<div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
							<label>
								<span style={eye}>Memory limit (MB, 0 = unlimited)</span>
								<input type="number" min={0} style={inp} value={memoryMb} onChange={e => setMemoryMb(Number(e.target.value))} />
							</label>
							<label>
								<span style={eye}>CPU limit (% of one core, 0 = unlimited)</span>
								<input type="number" min={0} max={800} style={inp} value={cpuPercent} onChange={e => setCpuPercent(Number(e.target.value))} />
							</label>
						</div>
					</Section>

					{/* ── Preview ── */}
					<Section title="docker run preview" defaultOpen={false}>
						<pre style={{ margin: 0, background: '#f8faf5', border: '1px solid #e4ead8', borderRadius: 6, padding: '12px 14px', fontFamily: '"Cascadia Code","JetBrains Mono",monospace', fontSize: 11, lineHeight: 1.7, color: '#2a3a28', overflowX: 'auto', whiteSpace: 'pre-wrap', wordBreak: 'break-all' }}>
							{preview}
						</pre>
					</Section>
				</div>

				{/* Footer */}
				<div style={{ padding: '12px 20px', borderTop: '1px solid #eef1e9', flexShrink: 0, display: 'flex', gap: 10, alignItems: 'center', background: '#fafcf7' }}>
					<button type="button" className="button primary" disabled={creating || !image.trim()} onClick={create} style={{ minWidth: 130 }}>
						{creating
							? <><Loader2 size={14} className="animate-spin" /> Creating…</>
							: <><Play size={14} /> Create & start</>
						}
					</button>
					<button type="button" className="button" onClick={onClose}>Cancel</button>
					{error && (
						<span style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, color: '#a05030' }}>
							<AlertTriangle size={13} />{error}
						</span>
					)}
					{success && (
						<span style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, color: '#4a7a56' }}>
							<CheckCircle size={13} />{success}
						</span>
					)}
				</div>
			</div>
		</div>
	);
}
