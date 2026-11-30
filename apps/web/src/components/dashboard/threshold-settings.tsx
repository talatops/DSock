import { useEffect, useState } from 'react';
import { Save, Bell, Loader2, CheckCircle, AlertTriangle, Send } from 'lucide-react';
import { useLiveData } from './live-data';

type Thresholds = {
	defaults: { cpu: number; memory: number };
	containers: Record<string, { cpu?: number; memory?: number }>;
	webhookUrl?: string;
	webhookType?: 'slack' | 'discord' | 'generic';
};

const post = (url: string, body?: unknown) =>
	fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined }).then(r => r.json());

export function ThresholdSettings() {
	const { containers } = useLiveData();
	const [thresholds, setThresholds] = useState<Thresholds>({ defaults: { cpu: 80, memory: 85 }, containers: {} });
	const [loading, setLoading] = useState(true);
	const [saving, setSaving] = useState(false);
	const [msg, setMsg] = useState('');
	const [testMsg, setTestMsg] = useState('');
	const [testing, setTesting] = useState(false);

	useEffect(() => {
		fetch('/api/thresholds').then(r => r.json()).then(d => { setThresholds(d); setLoading(false); }).catch(() => setLoading(false));
	}, []);

	const save = async () => {
		setSaving(true);
		setMsg('');
		try {
			await post('/api/thresholds', thresholds);
			setMsg('Thresholds saved.');
		} catch {
			setMsg('Save failed.');
		} finally {
			setSaving(false);
		}
	};

	const testWebhook = async () => {
		setTesting(true);
		setTestMsg('');
		try {
			const res = await post('/api/webhook-test', { url: thresholds.webhookUrl, type: thresholds.webhookType });
			setTestMsg(res.ok ? 'Test sent successfully.' : `Error: ${res.error}`);
		} catch {
			setTestMsg('Network error.');
		} finally {
			setTesting(false);
		}
	};

	const setDefault = (metric: 'cpu' | 'memory', val: number) =>
		setThresholds(t => ({ ...t, defaults: { ...t.defaults, [metric]: val } }));

	const setPerContainer = (id: string, metric: 'cpu' | 'memory', val: number | undefined) =>
		setThresholds(t => ({
			...t,
			containers: {
				...t.containers,
				[id]: { ...t.containers[id], [metric]: val },
			},
		}));

	if (loading) return (
		<div style={{ padding: 32, display: 'flex', alignItems: 'center', gap: 10, color: '#84917f' }}>
			<Loader2 size={18} className="animate-spin" /> Loading thresholds…
		</div>
	);

	return (
		<div>
			{/* Defaults */}
			<section className="panel" style={{ marginBottom: 16 }}>
				<div className="panel-heading">
					<div><h2>Default thresholds</h2><p style={{ fontSize: 12, color: '#84917f', margin: '2px 0 0' }}>Applied to any container without a per-container override.</p></div>
					<Bell size={18} />
				</div>
				<div style={{ display: 'flex', gap: 24, flexWrap: 'wrap', padding: '8px 0' }}>
					{(['cpu', 'memory'] as const).map(m => (
						<label key={m} style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 13 }}>
							<span style={{ color: '#84917f', textTransform: 'uppercase', fontSize: 11 }}>{m} alert threshold (%)</span>
							<input
								type="number"
								min={1}
								max={100}
								value={thresholds.defaults[m]}
								onChange={e => setDefault(m, Number(e.target.value))}
								style={{ width: 90, padding: '6px 10px', background: '#161e18', border: '1px solid #2a3a2d', borderRadius: 4, color: '#cdd9cb', fontSize: 14 }}
							/>
						</label>
					))}
				</div>
			</section>

			{/* Per-container overrides */}
			<section className="panel" style={{ marginBottom: 16 }}>
				<div className="panel-heading">
					<h2>Per-container overrides</h2>
					<span className="quiet">Leave blank to use default</span>
				</div>
				<div className="table-scroll">
					<table>
						<thead>
							<tr><th>Container</th><th>CPU % alert</th><th>Memory % alert</th></tr>
						</thead>
						<tbody>
							{containers.map(c => {
								const name = c.Names?.[0]?.replace(/^\//, '') ?? c.Id.slice(0, 12);
								const override = thresholds.containers[c.Id] ?? {};
								return (
									<tr key={c.Id}>
										<td><strong>{name}</strong><br /><small style={{ color: '#84917f' }}>{c.Image}</small></td>
										<td>
											<input
												type="number"
												min={1}
												max={100}
												placeholder={String(thresholds.defaults.cpu)}
												value={override.cpu ?? ''}
												onChange={e => setPerContainer(c.Id, 'cpu', e.target.value === '' ? undefined : Number(e.target.value))}
												style={{ width: 80, padding: '4px 8px', background: '#161e18', border: '1px solid #2a3a2d', borderRadius: 4, color: '#cdd9cb', fontSize: 13 }}
											/>
										</td>
										<td>
											<input
												type="number"
												min={1}
												max={100}
												placeholder={String(thresholds.defaults.memory)}
												value={override.memory ?? ''}
												onChange={e => setPerContainer(c.Id, 'memory', e.target.value === '' ? undefined : Number(e.target.value))}
												style={{ width: 80, padding: '4px 8px', background: '#161e18', border: '1px solid #2a3a2d', borderRadius: 4, color: '#cdd9cb', fontSize: 13 }}
											/>
										</td>
									</tr>
								);
							})}
						</tbody>
					</table>
				</div>
			</section>

			{/* Webhook */}
			<section className="panel" style={{ marginBottom: 16 }}>
				<div className="panel-heading">
					<div><h2>Webhook notifications</h2><p style={{ fontSize: 12, color: '#84917f', margin: '2px 0 0' }}>Sent when a threshold is crossed.</p></div>
					<Send size={18} />
				</div>
				<div style={{ display: 'flex', flexDirection: 'column', gap: 12, padding: '8px 0' }}>
					<label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 13 }}>
						<span style={{ color: '#84917f', fontSize: 11 }}>WEBHOOK URL</span>
						<input
							type="url"
							placeholder="https://hooks.slack.com/... or https://discord.com/api/webhooks/..."
							value={thresholds.webhookUrl ?? ''}
							onChange={e => setThresholds(t => ({ ...t, webhookUrl: e.target.value }))}
							style={{ width: '100%', maxWidth: 520, padding: '7px 10px', background: '#161e18', border: '1px solid #2a3a2d', borderRadius: 4, color: '#cdd9cb', fontSize: 13 }}
						/>
					</label>
					<label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 13 }}>
						<span style={{ color: '#84917f', fontSize: 11 }}>WEBHOOK TYPE</span>
						<select
							value={thresholds.webhookType ?? 'generic'}
							onChange={e => setThresholds(t => ({ ...t, webhookType: e.target.value as Thresholds['webhookType'] }))}
							style={{ width: 180, padding: '6px 10px', background: '#161e18', border: '1px solid #2a3a2d', borderRadius: 4, color: '#cdd9cb', fontSize: 13 }}
						>
							<option value="slack">Slack</option>
							<option value="discord">Discord</option>
							<option value="generic">Generic JSON</option>
						</select>
					</label>
					<div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
						<button className="button" disabled={testing || !thresholds.webhookUrl} onClick={testWebhook}>
							<Send size={13} /> {testing ? 'Sending…' : 'Send test'}
						</button>
						{testMsg && <span style={{ fontSize: 12, color: testMsg.includes('success') ? '#33785c' : '#c08a4e' }}>{testMsg}</span>}
					</div>
				</div>
			</section>

			{/* Save */}
			<div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
				<button className="button primary" disabled={saving} onClick={save}>
					<Save size={14} /> {saving ? 'Saving…' : 'Save all thresholds'}
				</button>
				{msg && (
					<span style={{ fontSize: 13, display: 'flex', alignItems: 'center', gap: 6, color: msg.includes('saved') ? '#33785c' : '#c08a4e' }}>
						{msg.includes('saved') ? <CheckCircle size={14} /> : <AlertTriangle size={14} />}{msg}
					</span>
				)}
			</div>
		</div>
	);
}
