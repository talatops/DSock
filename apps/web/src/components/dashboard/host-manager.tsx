import { useEffect, useState } from 'react';
import { Plus, Trash2, Wifi, CheckCircle, AlertTriangle, Loader2, Server, Edit2, X, Save, Eye, EyeOff } from 'lucide-react';

export type HostConfig = {
	id: string;
	label: string;
	type: 'local' | 'tcp' | 'ssh';
	host?: string;
	port?: number;
	tls?: boolean;
	sshHost?: string;
	sshPassword?: string;
	sshPort?: number;
};

type PingResult = { ok: boolean; version?: string; error?: string };

const post = (url: string, body?: unknown) =>
	fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).then(r => r.json());

const inp: React.CSSProperties = {
	padding: '7px 10px', background: '#fff', border: '1px solid #dce2d8',
	borderRadius: 5, color: '#3a4a38', fontSize: 13, width: '100%', boxSizing: 'border-box' as const,
};
const eye: React.CSSProperties = {
	fontSize: 10, letterSpacing: '1.2px', fontWeight: 700,
	color: '#7a8974', textTransform: 'uppercase' as const, display: 'block', marginBottom: 5,
};

function slugify(s: string): string {
	return s.toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}

function HostForm({ initial, onSave, onCancel }: {
	initial?: HostConfig;
	onSave: (h: HostConfig) => void;
	onCancel: () => void;
}) {
	const [form, setForm] = useState<HostConfig>(
		initial ?? { id: '', label: '', type: 'local', sshPort: 22 }
	);
	const [pinging, setPinging] = useState(false);
	const [ping, setPing] = useState<PingResult | null>(null);
	const [showPass, setShowPass] = useState(false);
	const [idManual, setIdManual] = useState(!!initial);

	const setField = (k: keyof HostConfig, v: string | number | boolean) =>
		setForm(f => ({ ...f, [k]: v }));

	const handleLabelChange = (label: string) => {
		setForm(f => ({
			...f,
			label,
			// Auto-generate ID from label unless user manually edited it
			...(!idManual ? { id: slugify(label) } : {}),
		}));
	};

	const testConnection = async () => {
		if (!validateForm()) return;
		setPinging(true); setPing(null);
		const res = await post('/api/hosts', { action: 'ping', host: form })
			.catch(() => ({ ok: false, error: 'Network error' }));
		setPing(res);
		setPinging(false);
	};

	const validateForm = (): boolean => {
		if (!form.id || !form.label) { setPing({ ok: false, error: 'ID and label are required' }); return false; }
		if (/\s/.test(form.id)) { setPing({ ok: false, error: 'Host ID cannot contain spaces' }); return false; }
		if (form.type === 'ssh' && !form.sshHost) { setPing({ ok: false, error: 'SSH target (user@host) is required' }); return false; }
		if (form.type === 'tcp' && !form.host) { setPing({ ok: false, error: 'Host/IP is required for TCP' }); return false; }
		return true;
	};

	const handleSave = () => {
		if (!validateForm()) return;
		onSave(form);
	};

	return (
		<div style={{ background: '#f8faf5', border: '1px solid #dce4d6', borderRadius: 7, padding: 20, marginBottom: 12 }}>

			{/* Label + ID */}
			<div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14, marginBottom: 14 }}>
				<label>
					<span style={eye}>Display label</span>
					<input style={inp} value={form.label}
						onChange={e => handleLabelChange(e.target.value)}
						placeholder="Kali Linux Server" />
				</label>
				<label>
					<span style={eye}>Host ID <span style={{ fontWeight: 400, textTransform: 'none', color: '#a0aa96' }}>(auto-generated, no spaces)</span></span>
					<input style={inp} value={form.id}
						onChange={e => { setIdManual(true); setField('id', e.target.value); }}
						placeholder="kali-linux-server"
						disabled={!!initial} />
				</label>
			</div>

			{/* Connection type */}
			<label style={{ marginBottom: 14, display: 'block' }}>
				<span style={eye}>Connection type</span>
				<select style={inp} value={form.type}
					onChange={e => setField('type', e.target.value as HostConfig['type'])}>
					<option value="local">Local (Unix socket / Windows pipe)</option>
					<option value="tcp">TCP (remote Docker daemon on port 2375/2376)</option>
					<option value="ssh">SSH (password or key-based)</option>
				</select>
			</label>

			{/* TCP fields */}
			{form.type === 'tcp' && (
				<div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr 1fr', gap: 14, marginBottom: 14 }}>
					<label>
						<span style={eye}>Host / IP</span>
						<input style={inp} value={form.host ?? ''}
							onChange={e => setField('host', e.target.value)}
							placeholder="192.168.1.10" />
					</label>
					<label>
						<span style={eye}>Port</span>
						<input type="number" style={inp} value={form.port ?? 2375}
							onChange={e => setField('port', Number(e.target.value))} />
					</label>
					<label style={{ display: 'flex', alignItems: 'center', gap: 8, paddingTop: 20 }}>
						<input type="checkbox" checked={form.tls ?? false}
							onChange={e => setField('tls', e.target.checked)}
							style={{ accentColor: '#33785c', width: 15, height: 15 }} />
						<span style={{ fontSize: 12 }}>TLS</span>
					</label>
				</div>
			)}

			{/* SSH fields */}
			{form.type === 'ssh' && (
				<div style={{ display: 'flex', flexDirection: 'column', gap: 14, marginBottom: 14 }}>
					<div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: 14 }}>
						<label>
							<span style={eye}>SSH target (user@host)</span>
							<input style={inp} value={form.sshHost ?? ''}
								onChange={e => setField('sshHost', e.target.value)}
								placeholder="kali@192.168.200.50" />
						</label>
						<label>
							<span style={eye}>SSH port</span>
							<input type="number" style={inp} value={form.sshPort ?? 22}
								onChange={e => setField('sshPort', Number(e.target.value))} />
						</label>
					</div>
					<label>
						<span style={eye}>Password <span style={{ fontWeight: 400, textTransform: 'none', color: '#a0aa96' }}>(leave blank to use SSH key / agent)</span></span>
						<div style={{ position: 'relative' }}>
							<input
								type={showPass ? 'text' : 'password'}
								style={{ ...inp, paddingRight: 36 }}
								value={form.sshPassword ?? ''}
								onChange={e => setField('sshPassword', e.target.value)}
								placeholder="••••••••  or leave blank for key auth"
							/>
							<button type="button" onClick={() => setShowPass(s => !s)}
								style={{ position: 'absolute', right: 10, top: '50%', transform: 'translateY(-50%)', background: 'none', border: 'none', cursor: 'pointer', color: '#8b9486', padding: 2 }}>
								{showPass ? <EyeOff size={14} /> : <Eye size={14} />}
							</button>
						</div>
					</label>
					<div style={{ background: '#f0f7e9', border: '1px solid #d4e8c8', borderRadius: 5, padding: '8px 12px', fontSize: 11, color: '#4a6a40', lineHeight: 1.7 }}>
						<strong>Requirements on the remote host:</strong><br />
						• Docker must be installed and running<br />
						• The SSH user must be in the <code style={{ background: '#e4f0dc', padding: '0 4px', borderRadius: 2 }}>docker</code> group, or have sudo access<br />
						• SSH must be enabled and reachable on port {form.sshPort ?? 22}
					</div>
				</div>
			)}

			{/* Actions */}
			<div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
				<button className="button" disabled={pinging} onClick={testConnection}>
					<Wifi size={13} /> {pinging ? 'Testing…' : 'Test connection'}
				</button>
				<button className="button primary" disabled={!form.id || !form.label} onClick={handleSave}>
					<Save size={13} /> {initial ? 'Update host' : 'Add host'}
				</button>
				<button className="button" onClick={onCancel}><X size={13} /> Cancel</button>
				{ping && (
					<span style={{ fontSize: 12, display: 'flex', alignItems: 'center', gap: 5, color: ping.ok ? '#4a7a56' : '#a05030' }}>
						{ping.ok ? <CheckCircle size={13} /> : <AlertTriangle size={13} />}
						{ping.ok ? `Connected · Docker ${ping.version}` : ping.error}
					</span>
				)}
			</div>
		</div>
	);
}

export function HostManager() {
	const [hosts, setHosts] = useState<HostConfig[]>([]);
	const [loading, setLoading] = useState(true);
	const [adding, setAdding] = useState(false);
	const [editing, setEditing] = useState<string | null>(null);
	const [msg, setMsg] = useState('');

	const load = async () => {
		setLoading(true);
		const res = await fetch('/api/hosts').then(r => r.json()).catch(() => ({ hosts: [] }));
		setHosts(res.hosts ?? []);
		setLoading(false);
	};

	useEffect(() => { load(); }, []);

	const save = async (host: HostConfig, action: 'add' | 'update') => {
		const res = await post('/api/hosts', { action, host });
		if (res.ok) {
			setHosts(res.hosts);
			setAdding(false);
			setEditing(null);
			setMsg(`Host ${action === 'add' ? 'added' : 'updated'}.`);
		} else {
			setMsg(`Error: ${res.error}`);
		}
	};

	const remove = async (id: string) => {
		if (id === 'local') { setMsg('Cannot remove the local host.'); return; }
		const res = await post('/api/hosts', { action: 'remove', id });
		if (res.ok) { setHosts(res.hosts); setMsg('Host removed.'); }
	};

	if (loading) return (
		<div style={{ padding: 24, display: 'flex', alignItems: 'center', gap: 10, color: '#8b9486' }}>
			<Loader2 size={16} className="animate-spin" /> Loading hosts…
		</div>
	);

	return (
		<div>
			{hosts.map(h => editing === h.id ? (
				<HostForm key={h.id} initial={h}
					onSave={uh => save(uh, 'update')}
					onCancel={() => setEditing(null)} />
			) : (
				<div key={h.id} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '14px 20px', borderBottom: '1px solid #eef1e9' }}>
					<span style={{ width: 32, height: 32, background: '#f2f5ed', border: '1px solid #e4ead8', borderRadius: 6, display: 'grid', placeItems: 'center', color: '#6a8560' }}>
						<Server size={16} />
					</span>
					<div style={{ flex: 1 }}>
						<strong style={{ fontSize: 13, color: '#2a3a28' }}>{h.label}</strong>
						<div style={{ fontSize: 11, color: '#8b9486', marginTop: 2 }}>
							{h.type === 'local' && 'Local socket'}
							{h.type === 'tcp' && `TCP · ${h.host}:${h.port ?? 2375}${h.tls ? ' · TLS' : ''}`}
							{h.type === 'ssh' && `SSH · ${h.sshHost} · port ${h.sshPort ?? 22}${h.sshPassword ? ' · password auth' : ' · key auth'}`}
							<span style={{ marginLeft: 8, fontFamily: 'monospace', background: '#f2f5ed', padding: '1px 5px', borderRadius: 3 }}>{h.id}</span>
						</div>
					</div>
					<button className="button" style={{ padding: '4px 10px' }} onClick={() => setEditing(h.id)}>
						<Edit2 size={12} />
					</button>
					{h.id !== 'local' && (
						<button className="button danger" style={{ padding: '4px 10px' }} onClick={() => remove(h.id)}>
							<Trash2 size={12} />
						</button>
					)}
				</div>
			))}

			{adding && (
				<HostForm
					onSave={h => save(h, 'add')}
					onCancel={() => setAdding(false)}
				/>
			)}

			<div style={{ padding: '14px 20px', display: 'flex', gap: 12, alignItems: 'center' }}>
				{!adding && (
					<button className="button primary" onClick={() => setAdding(true)}>
						<Plus size={14} /> Add host
					</button>
				)}
				{msg && (
					<span style={{ fontSize: 12, color: msg.startsWith('Error') ? '#a05030' : '#4a7a56' }}>
						{msg}
					</span>
				)}
			</div>
		</div>
	);
}
