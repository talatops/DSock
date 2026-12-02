import { useEffect, useState } from 'react';
import { Plus, Trash2, Power, Loader2, Clock, CheckCircle, AlertTriangle, X } from 'lucide-react';
import { useLiveData } from './live-data';

type ScheduleJob = {
	id: string;
	hostId: string;
	containerId: string;
	containerName: string;
	schedule: string;
	type: 'cron' | 'once';
	enabled: boolean;
	lastRun?: string;
	lastStatus?: 'ok' | 'error';
	lastError?: string;
	createdAt: string;
};

const inp: React.CSSProperties = { padding: '7px 10px', background: '#fff', border: '1px solid #dce2d8', borderRadius: 5, color: '#3a4a38', fontSize: 13, width: '100%', boxSizing: 'border-box' as const };
const eye: React.CSSProperties = { fontSize: 10, letterSpacing: '1.2px', fontWeight: 700, color: '#7a8974', textTransform: 'uppercase' as const, display: 'block', marginBottom: 5 };

const post = (url: string, body?: unknown) =>
	fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).then(r => r.json());

const CRON_PRESETS = [
	{ label: 'Every hour', value: '0 * * * *' },
	{ label: 'Every day at midnight', value: '0 0 * * *' },
	{ label: 'Every Sunday 2am', value: '0 2 * * 0' },
	{ label: 'Every 6 hours', value: '0 */6 * * *' },
	{ label: 'Custom…', value: '' },
];

export function SchedulerView() {
	const { containers } = useLiveData();
	const [jobs, setJobs] = useState<ScheduleJob[]>([]);
	const [loading, setLoading] = useState(true);
	const [adding, setAdding] = useState(false);
	const [msg, setMsg] = useState('');

	// Form state
	const [fContainerId, setFContainerId] = useState('');
	const [fType, setFType] = useState<'cron' | 'once'>('cron');
	const [fPreset, setFPreset] = useState('0 * * * *');
	const [fCustomCron, setFCustomCron] = useState('');
	const [fOnceDate, setFOnceDate] = useState('');

	const load = async () => {
		setLoading(true);
		const res = await fetch('/api/schedules').then(r => r.json()).catch(() => ({ schedules: [] }));
		setJobs(res.schedules ?? []);
		setLoading(false);
	};

	useEffect(() => { load(); }, []);

	const addJob = async () => {
		const schedule = fType === 'cron' ? (fPreset || fCustomCron) : fOnceDate;
		if (!fContainerId || !schedule) { setMsg('Select a container and schedule.'); return; }
		const container = containers.find(c => c.Id === fContainerId);
		const res = await post('/api/schedules', {
			action: 'add',
			job: {
				hostId: 'local',
				containerId: fContainerId,
				containerName: container?.Names?.[0]?.replace(/^\//, '') ?? fContainerId.slice(0, 12),
				schedule,
				type: fType,
				enabled: true,
			},
		});
		if (res.ok) { setJobs(res.schedules); setAdding(false); setMsg('Schedule added.'); }
		else setMsg(`Error: ${res.error}`);
	};

	const toggle = async (id: string) => {
		const res = await post('/api/schedules', { action: 'toggle', id });
		if (res.ok) setJobs(res.schedules);
	};

	const remove = async (id: string) => {
		const res = await post('/api/schedules', { action: 'remove', id });
		if (res.ok) setJobs(res.schedules);
	};

	if (loading) return <div style={{ padding: 32, display: 'flex', alignItems: 'center', gap: 10, color: '#8b9486' }}><Loader2 size={18} className="animate-spin" /> Loading schedules…</div>;

	return (
		<div>
			<section className="panel" style={{ marginBottom: 16 }}>
				<div className="panel-heading">
					<div><h2>Scheduled restarts</h2><p style={{ fontSize: 11, color: '#8b9486', marginTop: 4 }}>Restart containers automatically on a cron schedule or at a specific time.</p></div>
					<button className="button primary" onClick={() => setAdding(a => !a)}>
						{adding ? <><X size={13} /> Cancel</> : <><Plus size={13} /> Add schedule</>}
					</button>
				</div>

				{adding && (
					<div style={{ background: '#f8faf5', borderTop: '1px solid #eef1e9', padding: 20, display: 'flex', flexDirection: 'column', gap: 14 }}>
						<div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }}>
							<label>
								<span style={eye}>Container</span>
								<select style={inp} value={fContainerId} onChange={e => setFContainerId(e.target.value)}>
									<option value="">— select container —</option>
									{containers.map(c => {
										const name = c.Names?.[0]?.replace(/^\//, '') ?? c.Id.slice(0, 12);
										return <option key={c.Id} value={c.Id}>{name}</option>;
									})}
								</select>
							</label>
							<label>
								<span style={eye}>Schedule type</span>
								<select style={inp} value={fType} onChange={e => setFType(e.target.value as 'cron' | 'once')}>
									<option value="cron">Recurring (cron)</option>
									<option value="once">One-shot (specific time)</option>
								</select>
							</label>
						</div>

						{fType === 'cron' && (
							<div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }}>
								<label>
									<span style={eye}>Preset</span>
									<select style={inp} value={fPreset} onChange={e => setFPreset(e.target.value)}>
										{CRON_PRESETS.map(p => <option key={p.value} value={p.value}>{p.label}</option>)}
									</select>
								</label>
								{fPreset === '' && (
									<label>
										<span style={eye}>Custom cron expression (UTC)</span>
										<input style={inp} value={fCustomCron} onChange={e => setFCustomCron(e.target.value)} placeholder="0 3 * * *" />
									</label>
								)}
								<div style={{ background: '#f2f5ed', border: '1px solid #e0e8d8', borderRadius: 5, padding: '8px 12px', fontSize: 11, color: '#657362', alignSelf: 'end' }}>
									<strong>Format:</strong> minute hour day month weekday · all UTC<br />
									<code style={{ fontSize: 11 }}>{fPreset || fCustomCron || '—'}</code>
								</div>
							</div>
						)}

						{fType === 'once' && (
							<label>
								<span style={eye}>Run at (UTC)</span>
								<input type="datetime-local" style={inp} value={fOnceDate} onChange={e => setFOnceDate(new Date(e.target.value).toISOString())} />
							</label>
						)}

						<div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
							<button className="button primary" onClick={addJob}><Clock size={13} /> Save schedule</button>
							{msg && <span style={{ fontSize: 12, color: msg.startsWith('Error') ? '#a05030' : '#4a7a56' }}>{msg}</span>}
						</div>
					</div>
				)}

				{jobs.length === 0 ? (
					<div className="detail-strip">No schedules configured. Add one to automatically restart containers.</div>
				) : (
					<div className="table-scroll">
						<table>
							<thead>
								<tr><th>Container</th><th>Schedule</th><th>Type</th><th>Last run</th><th>Status</th><th>Enabled</th><th /></tr>
							</thead>
							<tbody>
								{jobs.map(j => (
									<tr key={j.id}>
										<td><strong>{j.containerName}</strong></td>
										<td><code style={{ fontSize: 11, background: '#f2f5ed', padding: '2px 6px', borderRadius: 3 }}>{j.schedule}</code></td>
										<td><span className={`status ${j.type === 'cron' ? 'healthy' : 'warning'}`}><i />{j.type}</span></td>
										<td style={{ fontSize: 11, color: '#8b9486' }}>{j.lastRun ? new Date(j.lastRun).toLocaleString() : '—'}</td>
										<td>
											{j.lastStatus === 'ok' && <span style={{ color: '#4a7a56', fontSize: 11, display: 'flex', alignItems: 'center', gap: 4 }}><CheckCircle size={12} /> ok</span>}
											{j.lastStatus === 'error' && <span style={{ color: '#a05030', fontSize: 11, display: 'flex', alignItems: 'center', gap: 4 }} title={j.lastError}><AlertTriangle size={12} /> error</span>}
											{!j.lastStatus && <span style={{ color: '#8b9486', fontSize: 11 }}>—</span>}
										</td>
										<td>
											<button title={j.enabled ? 'Disable' : 'Enable'} onClick={() => toggle(j.id)}
												style={{ background: 'none', border: 'none', cursor: 'pointer', color: j.enabled ? '#4a7a56' : '#c0bab4', padding: 0 }}>
												<Power size={16} />
											</button>
										</td>
										<td>
											<button className="button danger" style={{ padding: '2px 8px' }} onClick={() => remove(j.id)}><Trash2 size={12} /></button>
										</td>
									</tr>
								))}
							</tbody>
						</table>
					</div>
				)}
			</section>
		</div>
	);
}
