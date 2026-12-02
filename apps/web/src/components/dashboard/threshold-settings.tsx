import { useEffect, useState } from 'react';
import { Save, Bell, Loader2, CheckCircle, AlertTriangle, Send, Mail, Wifi, Server, Box } from 'lucide-react';

type SmtpConfig = {
	host: string; port: number; secure: boolean;
	user: string; password: string; from: string; to: string;
};

type Thresholds = {
	system: { cpuLoad: number; memoryUsed: number };
	containers: { totalCpu: number; totalMemory: number };
	webhookUrl?: string;
	webhookType?: 'slack' | 'discord' | 'generic';
	smtp?: SmtpConfig;
};

const DEFAULT_SMTP: SmtpConfig = { host: '', port: 587, secure: false, user: '', password: '', from: '', to: '' };

const inp: React.CSSProperties = {
	padding: '7px 10px', background: '#fff', border: '1px solid #dce2d8',
	borderRadius: 5, color: '#3a4a38', fontSize: 13, outline: 'none', width: '100%',
};

const lbl: React.CSSProperties = { display: 'flex', flexDirection: 'column', gap: 5 };

const eye: React.CSSProperties = {
	fontSize: 10, letterSpacing: '1.2px', fontWeight: 700,
	color: '#7a8974', textTransform: 'uppercase',
};

const grid2: React.CSSProperties = { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 };

const post = (url: string, body?: unknown) =>
	fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined }).then(r => r.json());

function Msg({ text, okWord = 'success' }: { text: string; okWord?: string }) {
	if (!text) return null;
	const ok = text.toLowerCase().includes(okWord.toLowerCase());
	return (
		<span style={{ fontSize: 12, display: 'flex', alignItems: 'center', gap: 6, color: ok ? '#4a7a56' : '#a05030' }}>
			{ok ? <CheckCircle size={13} /> : <AlertTriangle size={13} />}{text}
		</span>
	);
}

function ThresholdCard({
	icon, title, description, fields,
}: {
	icon: React.ReactNode;
	title: string;
	description: string;
	fields: { label: string; hint: string; value: number; onChange: (v: number) => void }[];
}) {
	return (
		<section className="panel" style={{ marginBottom: 16 }}>
			<div className="panel-heading">
				<div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
					<span style={{ width: 36, height: 36, background: '#f2f5ed', border: '1px solid #e4ead8', borderRadius: 7, display: 'grid', placeItems: 'center', color: '#6a8560' }}>
						{icon}
					</span>
					<div>
						<h2 style={{ margin: 0 }}>{title}</h2>
						<p style={{ fontSize: 11, color: '#8b9486', margin: '3px 0 0' }}>{description}</p>
					</div>
				</div>
				<Bell size={16} color="#b0bba8" />
			</div>
			<div style={{ display: 'grid', gridTemplateColumns: `repeat(${fields.length}, 1fr)`, gap: 24, padding: '8px 20px 22px' }}>
				{fields.map(f => (
					<div key={f.label}>
						<label style={lbl}>
							<span style={eye}>{f.label}</span>
							<div style={{ position: 'relative' }}>
								<input
									type="number" min={1} max={100}
									value={f.value}
									onChange={e => f.onChange(Number(e.target.value))}
									style={{ ...inp, paddingRight: 32 }}
								/>
								<span style={{ position: 'absolute', right: 10, top: '50%', transform: 'translateY(-50%)', fontSize: 12, color: '#8b9486', pointerEvents: 'none' }}>%</span>
							</div>
							<span style={{ fontSize: 11, color: '#a0aa96' }}>{f.hint}</span>
						</label>
						<div style={{ marginTop: 10, height: 4, background: '#edf1e8', borderRadius: 2, overflow: 'hidden' }}>
							<div style={{ height: '100%', width: `${Math.min(f.value, 100)}%`, background: f.value >= 90 ? '#c07040' : f.value >= 70 ? '#c0a040' : '#6a9e78', borderRadius: 2, transition: 'width .3s' }} />
						</div>
					</div>
				))}
			</div>
		</section>
	);
}

export function ThresholdSettings() {
	const [thresholds, setThresholds] = useState<Thresholds>({
		system: { cpuLoad: 80, memoryUsed: 85 },
		containers: { totalCpu: 80, totalMemory: 85 },
		webhookUrl: '', webhookType: 'generic', smtp: { ...DEFAULT_SMTP },
	});
	const [loading, setLoading] = useState(true);
	const [saving, setSaving] = useState(false);
	const [saveMsg, setSaveMsg] = useState('');
	const [webhookMsg, setWebhookMsg] = useState('');
	const [webhookTesting, setWebhookTesting] = useState(false);
	const [smtpVerifyMsg, setSmtpVerifyMsg] = useState('');
	const [smtpVerifying, setSmtpVerifying] = useState(false);
	const [smtpSendMsg, setSmtpSendMsg] = useState('');
	const [smtpSending, setSmtpSending] = useState(false);

	useEffect(() => {
		fetch('/api/thresholds').then(r => r.json()).then(d => {
			setThresholds({ ...d, smtp: { ...DEFAULT_SMTP, ...(d.smtp ?? {}) } });
			setLoading(false);
		}).catch(() => setLoading(false));
	}, []);

	const save = async () => {
		setSaving(true); setSaveMsg('');
		try { await post('/api/thresholds', thresholds); setSaveMsg('Settings saved.'); }
		catch { setSaveMsg('Save failed.'); }
		finally { setSaving(false); }
	};

	const testWebhook = async () => {
		setWebhookTesting(true); setWebhookMsg('');
		try {
			const res = await post('/api/webhook-test', { url: thresholds.webhookUrl, type: thresholds.webhookType });
			setWebhookMsg(res.ok ? 'Test sent successfully.' : `Error: ${res.error}`);
		} catch { setWebhookMsg('Network error.'); }
		finally { setWebhookTesting(false); }
	};

	const verifySmtp = async () => {
		setSmtpVerifying(true); setSmtpVerifyMsg('');
		try {
			const res = await post('/api/email-test', { smtp: thresholds.smtp, mode: 'verify' });
			setSmtpVerifyMsg(res.ok ? 'Connection verified successfully.' : `Error: ${res.error}`);
		} catch { setSmtpVerifyMsg('Network error.'); }
		finally { setSmtpVerifying(false); }
	};

	const sendTest = async () => {
		setSmtpSending(true); setSmtpSendMsg('');
		try {
			const res = await post('/api/email-test', { smtp: thresholds.smtp, mode: 'send' });
			setSmtpSendMsg(res.ok ? res.message : `Error: ${res.error}`);
		} catch { setSmtpSendMsg('Network error.'); }
		finally { setSmtpSending(false); }
	};

	const setSys = (k: keyof Thresholds['system'], v: number) =>
		setThresholds(t => ({ ...t, system: { ...t.system, [k]: v } }));

	const setCtr = (k: keyof Thresholds['containers'], v: number) =>
		setThresholds(t => ({ ...t, containers: { ...t.containers, [k]: v } }));

	const setSmtp = (k: keyof SmtpConfig, v: string | number | boolean) =>
		setThresholds(t => ({ ...t, smtp: { ...(t.smtp ?? DEFAULT_SMTP), [k]: v } }));

	const smtp = thresholds.smtp ?? DEFAULT_SMTP;

	if (loading) return (
		<div style={{ padding: 32, display: 'flex', alignItems: 'center', gap: 10, color: '#8b9486' }}>
			<Loader2 size={18} className="animate-spin" /> Loading settings…
		</div>
	);

	return (
		<div>
			{/* ── System alert ─────────────────────────────────── */}
			<ThresholdCard
				icon={<Server size={18} />}
				title="System alert"
				description="Triggers when the host operating system exceeds these thresholds."
				fields={[
					{
						label: 'CPU load alert',
						hint: 'Host 1-min load average as % of cores',
						value: thresholds.system.cpuLoad,
						onChange: v => setSys('cpuLoad', v),
					},
					{
						label: 'Memory used alert',
						hint: 'Host RAM used %',
						value: thresholds.system.memoryUsed,
						onChange: v => setSys('memoryUsed', v),
					},
				]}
			/>

			{/* ── Container fleet alert ────────────────────────── */}
			<ThresholdCard
				icon={<Box size={18} />}
				title="Docker containers alert"
				description="Triggers when the aggregate across all running containers exceeds these thresholds."
				fields={[
					{
						label: 'Total CPU alert',
						hint: 'Sum of CPU % across all running containers',
						value: thresholds.containers.totalCpu,
						onChange: v => setCtr('totalCpu', v),
					},
					{
						label: 'Total memory alert',
						hint: 'Aggregate memory used % of all container limits',
						value: thresholds.containers.totalMemory,
						onChange: v => setCtr('totalMemory', v),
					},
				]}
			/>

			{/* ── Webhook ──────────────────────────────────────── */}
			<section className="panel" style={{ marginBottom: 16 }}>
				<div className="panel-heading">
					<div>
						<h2>Webhook notifications</h2>
						<p style={{ fontSize: 11, color: '#8b9486', marginTop: 4 }}>Sent once when a threshold is first crossed.</p>
					</div>
					<Send size={18} color="#b0bba8" />
				</div>
				<div style={{ display: 'flex', flexDirection: 'column', gap: 16, padding: '4px 20px 20px' }}>
					<div style={grid2}>
						<label style={lbl}>
							<span style={eye}>Webhook URL</span>
							<input type="url"
								placeholder="https://hooks.slack.com/... or https://discord.com/api/webhooks/..."
								value={thresholds.webhookUrl ?? ''}
								onChange={e => setThresholds(t => ({ ...t, webhookUrl: e.target.value }))}
								style={inp} />
						</label>
						<label style={lbl}>
							<span style={eye}>Webhook type</span>
							<select value={thresholds.webhookType ?? 'generic'}
								onChange={e => setThresholds(t => ({ ...t, webhookType: e.target.value as Thresholds['webhookType'] }))}
								style={inp}>
								<option value="slack">Slack</option>
								<option value="discord">Discord</option>
								<option value="generic">Generic JSON</option>
							</select>
						</label>
					</div>
					<div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
						<button className="button" disabled={webhookTesting || !thresholds.webhookUrl} onClick={testWebhook}>
							<Send size={13} /> {webhookTesting ? 'Sending…' : 'Send test'}
						</button>
						<Msg text={webhookMsg} okWord="success" />
					</div>
				</div>
			</section>

			{/* ── SMTP ─────────────────────────────────────────── */}
			<section className="panel" style={{ marginBottom: 20 }}>
				<div className="panel-heading">
					<div>
						<h2>Email notifications (SMTP)</h2>
						<p style={{ fontSize: 11, color: '#8b9486', marginTop: 4 }}>
							Sends an alert email when a threshold is first crossed. Works with Gmail, Outlook, SendGrid, Mailgun, or any SMTP server.
						</p>
					</div>
					<Mail size={18} color="#b0bba8" />
				</div>
				<div style={{ display: 'flex', flexDirection: 'column', gap: 16, padding: '4px 20px 20px' }}>
					<div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr 1fr', gap: 16, alignItems: 'end' }}>
						<label style={lbl}>
							<span style={eye}>SMTP host</span>
							<input type="text" placeholder="smtp.gmail.com"
								value={smtp.host} onChange={e => setSmtp('host', e.target.value)} style={inp} />
						</label>
						<label style={lbl}>
							<span style={eye}>Port</span>
							<input type="number" min={1} max={65535}
								value={smtp.port} onChange={e => setSmtp('port', Number(e.target.value))} style={inp} />
						</label>
						<label style={{ ...lbl, flexDirection: 'row', alignItems: 'center', gap: 8, paddingBottom: 2 }}>
							<input type="checkbox" checked={smtp.secure}
								onChange={e => setSmtp('secure', e.target.checked)}
								style={{ width: 15, height: 15, accentColor: '#33785c', flexShrink: 0 }} />
							<span style={{ fontSize: 12, color: '#3a4a38' }}>SSL / TLS (port 465)</span>
						</label>
					</div>
					<div style={grid2}>
						<label style={lbl}>
							<span style={eye}>Username</span>
							<input type="text" placeholder="you@gmail.com"
								value={smtp.user} onChange={e => setSmtp('user', e.target.value)} style={inp} />
						</label>
						<label style={lbl}>
							<span style={eye}>Password / App password</span>
							<input type="password" placeholder="••••••••••••"
								value={smtp.password} onChange={e => setSmtp('password', e.target.value)} style={inp} />
						</label>
					</div>
					<div style={grid2}>
						<label style={lbl}>
							<span style={eye}>From address</span>
							<input type="email" placeholder="harbor@yourdomain.com"
								value={smtp.from} onChange={e => setSmtp('from', e.target.value)} style={inp} />
						</label>
						<label style={lbl}>
							<span style={eye}>Alert recipient (to)</span>
							<input type="email" placeholder="ops-team@yourdomain.com"
								value={smtp.to} onChange={e => setSmtp('to', e.target.value)} style={inp} />
						</label>
					</div>
					<div style={{ background: '#f5f8f0', border: '1px solid #e0e8d8', borderRadius: 6, padding: '10px 14px', fontSize: 11, color: '#657362', lineHeight: 1.8 }}>
						<strong style={{ color: '#3e5035' }}>Common providers</strong>
						<div style={{ display: 'grid', gridTemplateColumns: 'repeat(3,1fr)', gap: '0 24px', marginTop: 5 }}>
							<span><strong>Gmail</strong> — smtp.gmail.com · 587 · use App Password</span>
							<span><strong>Outlook</strong> — smtp.office365.com · 587</span>
							<span><strong>SendGrid</strong> — smtp.sendgrid.net · 587 · user: apikey</span>
							<span><strong>Mailgun</strong> — smtp.mailgun.org · 587</span>
							<span><strong>Brevo</strong> — smtp-relay.brevo.com · 587</span>
							<span><strong>Custom</strong> — any host · 587 STARTTLS or 465 SSL</span>
						</div>
					</div>
					<div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
						<button className="button" disabled={smtpVerifying || !smtp.host} onClick={verifySmtp}>
							<Wifi size={13} /> {smtpVerifying ? 'Verifying…' : 'Verify connection'}
						</button>
						<button className="button primary" disabled={smtpSending || !smtp.host || !smtp.to || !smtp.from} onClick={sendTest}>
							<Mail size={13} /> {smtpSending ? 'Sending…' : 'Send test email'}
						</button>
						<Msg text={smtpVerifyMsg} okWord="verified" />
						<Msg text={smtpSendMsg} okWord="sent" />
					</div>
				</div>
			</section>

			{/* ── Save ─────────────────────────────────────────── */}
			<div style={{ display: 'flex', gap: 12, alignItems: 'center', paddingBottom: 32 }}>
				<button className="button primary" disabled={saving} onClick={save}>
					<Save size={14} /> {saving ? 'Saving…' : 'Save all settings'}
				</button>
				<Msg text={saveMsg} okWord="saved" />
			</div>
		</div>
	);
}
