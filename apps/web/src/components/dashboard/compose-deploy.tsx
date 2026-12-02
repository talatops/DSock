import { useRef, useState } from 'react';
import { Upload, Play, Square, Loader2, CheckCircle, AlertTriangle, ChevronDown, ChevronUp, FileText } from 'lucide-react';

type ParsedCompose = { services: string[]; networks: string[]; volumes: string[] };
type DeployStatus = 'idle' | 'parsing' | 'ready' | 'deploying' | 'done' | 'error';

const PLACEHOLDER = `version: '3.8'
services:
  web:
    image: nginx:alpine
    ports:
      - "8080:80"
    restart: unless-stopped
`;

export function ComposeDeploy({ hostId }: { hostId: string }) {
	const [yaml, setYaml] = useState('');
	const [status, setStatus] = useState<DeployStatus>('idle');
	const [parsed, setParsed] = useState<ParsedCompose | null>(null);
	const [lines, setLines] = useState<string[]>([]);
	const [exitCode, setExitCode] = useState<number | null>(null);
	const [error, setError] = useState('');
	const [action, setAction] = useState<'up' | 'down'>('up');
	const [showOutput, setShowOutput] = useState(true);
	const outputRef = useRef<HTMLDivElement>(null);
	const fileInputRef = useRef<HTMLInputElement>(null);

	const parseYaml = async (content: string) => {
		setStatus('parsing');
		setError('');
		try {
			const form = new FormData();
			form.append('yaml', content);
			form.append('action', 'parse');
			form.append('hostId', hostId);
			const res = await fetch('/api/compose-deploy', { method: 'POST', body: form }).then(r => r.json());
			if (res.ok) { setParsed(res); setStatus('ready'); }
			else { setError(res.error ?? 'Parse failed'); setStatus('error'); }
		} catch { setError('Network error'); setStatus('error'); }
	};

	const handleYamlChange = (content: string) => {
		setYaml(content);
		setStatus('idle');
		setParsed(null);
		setLines([]);
		setExitCode(null);
		if (content.trim().length > 10) {
			const t = setTimeout(() => parseYaml(content), 600);
			return () => clearTimeout(t);
		}
	};

	const handleFile = (e: React.ChangeEvent<HTMLInputElement>) => {
		const file = e.target.files?.[0];
		if (!file) return;
		const reader = new FileReader();
		reader.onload = ev => { const text = ev.target?.result as string; setYaml(text); parseYaml(text); };
		reader.readAsText(file);
	};

	const deploy = async () => {
		if (!yaml.trim()) return;
		setStatus('deploying');
		setLines([]);
		setExitCode(null);
		setError('');
		setShowOutput(true);

		const form = new FormData();
		form.append('yaml', yaml);
		form.append('action', action);
		form.append('hostId', hostId);

		try {
			const res = await fetch('/api/compose-deploy', { method: 'POST', body: form });
			if (!res.body) { setError('No response stream'); setStatus('error'); return; }

			const reader = res.body.getReader();
			const decoder = new TextDecoder();
			let buffer = '';

			while (true) {
				const { done, value } = await reader.read();
				if (done) break;
				buffer += decoder.decode(value, { stream: true });
				const parts = buffer.split('\n\n');
				buffer = parts.pop() ?? '';
				for (const part of parts) {
					const dataLine = part.split('\n').find(l => l.startsWith('data: '));
					if (!dataLine) continue;
					try {
						const msg = JSON.parse(dataLine.slice(6));
						if (msg.type === 'line') {
							setLines(prev => [...prev, msg.text]);
							setTimeout(() => outputRef.current?.scrollTo({ top: outputRef.current.scrollHeight }), 10);
						} else if (msg.type === 'done') {
							setExitCode(msg.code);
							setStatus(msg.code === 0 ? 'done' : 'error');
						} else if (msg.type === 'error') {
							setError(msg.message);
							setStatus('error');
						}
					} catch { /* ignore malformed */ }
				}
			}
		} catch (err) {
			setError(err instanceof Error ? err.message : 'Deploy failed');
			setStatus('error');
		}
	};

	const inp: React.CSSProperties = { padding: '7px 10px', background: '#fff', border: '1px solid #dce2d8', borderRadius: 5, color: '#3a4a38', fontSize: 13, width: '100%', boxSizing: 'border-box' };

	return (
		<div>
			<section className="panel" style={{ marginBottom: 16 }}>
				<div className="panel-heading">
					<div>
						<h2>Deploy Compose Stack</h2>
						<p style={{ fontSize: 11, color: '#8b9486', marginTop: 4 }}>
							Paste or upload a docker-compose.yml to deploy directly to the active host.
						</p>
					</div>
					<div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
						<input ref={fileInputRef} type="file" accept=".yml,.yaml" style={{ display: 'none' }} onChange={handleFile} />
						<button className="button" onClick={() => fileInputRef.current?.click()}>
							<Upload size={13} /> Upload file
						</button>
					</div>
				</div>

				<div style={{ padding: '0 20px 20px', display: 'flex', flexDirection: 'column', gap: 14 }}>
					{/* YAML editor */}
					<label style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
						<span style={{ fontSize: 10, fontWeight: 700, letterSpacing: '1.2px', color: '#7a8974', textTransform: 'uppercase' }}>
							docker-compose.yml
							{status === 'parsing' && <span style={{ marginLeft: 8, fontWeight: 400, color: '#8b9486' }}>parsing…</span>}
						</span>
						<textarea
							value={yaml}
							onChange={e => handleYamlChange(e.target.value)}
							placeholder={PLACEHOLDER}
							spellCheck={false}
							rows={16}
							style={{ ...inp, fontFamily: '"Cascadia Code","JetBrains Mono",monospace', fontSize: 12, lineHeight: 1.6, resize: 'vertical', background: '#f8faf5' }}
						/>
					</label>

					{/* Parsed preview */}
					{parsed && (
						<div style={{ background: '#f0f7e9', border: '1px solid #c8dcc0', borderRadius: 6, padding: '10px 14px', fontSize: 12 }}>
							<strong style={{ color: '#3e5035' }}>✓ Valid compose file</strong>
							<div style={{ marginTop: 6, display: 'flex', gap: 24, flexWrap: 'wrap', color: '#6a8560' }}>
								<span><strong style={{ color: '#3e5035' }}>{parsed.services.length}</strong> service{parsed.services.length !== 1 ? 's' : ''}: {parsed.services.join(', ')}</span>
								{parsed.networks.length > 0 && <span><strong style={{ color: '#3e5035' }}>{parsed.networks.length}</strong> network{parsed.networks.length !== 1 ? 's' : ''}</span>}
								{parsed.volumes.length > 0 && <span><strong style={{ color: '#3e5035' }}>{parsed.volumes.length}</strong> volume{parsed.volumes.length !== 1 ? 's' : ''}</span>}
							</div>
						</div>
					)}

					{error && status !== 'deploying' && (
						<div style={{ display: 'flex', alignItems: 'center', gap: 8, background: '#fdf4ee', border: '1px solid #e8c4a0', borderRadius: 5, padding: '8px 12px', fontSize: 12, color: '#8c4a28' }}>
							<AlertTriangle size={13} />{error}
						</div>
					)}

					{/* Action selector + deploy button */}
					<div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
						<select value={action} onChange={e => setAction(e.target.value as 'up' | 'down')}
							style={{ ...inp, width: 180 }}>
							<option value="up">docker compose up -d</option>
							<option value="down">docker compose down</option>
						</select>
						<button
							className={`button ${action === 'down' ? 'danger' : 'primary'}`}
							disabled={!yaml.trim() || status === 'deploying' || status === 'parsing'}
							onClick={deploy}
						>
							{status === 'deploying'
								? <><Loader2 size={13} className="animate-spin" /> Deploying…</>
								: action === 'down'
									? <><Square size={13} /> Bring down</>
									: <><Play size={13} /> Deploy</>
							}
						</button>
						{status === 'done' && exitCode === 0 && (
							<span style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: 12, color: '#4a7a56' }}>
								<CheckCircle size={14} /> Deployed successfully
							</span>
						)}
					</div>
				</div>
			</section>

			{/* Output panel */}
			{lines.length > 0 && (
				<section className="panel">
					<div className="panel-heading" style={{ cursor: 'pointer' }} onClick={() => setShowOutput(o => !o)}>
						<div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
							<FileText size={15} color="#6a8560" />
							<h2 style={{ margin: 0 }}>Output</h2>
							<span className="count">{lines.length} lines</span>
							{exitCode !== null && (
								<span style={{ fontSize: 11, color: exitCode === 0 ? '#4a7a56' : '#a05030' }}>
									exit {exitCode}
								</span>
							)}
						</div>
						{showOutput ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
					</div>
					{showOutput && (
						<div
							ref={outputRef}
							style={{ fontFamily: '"Cascadia Code","JetBrains Mono",monospace', fontSize: 11, lineHeight: 1.6, background: '#1a2a1e', color: '#b8ccb4', padding: '12px 16px', maxHeight: 400, overflowY: 'auto', whiteSpace: 'pre-wrap', wordBreak: 'break-all' }}
						>
							{lines.map((line, i) => (
								<div key={i} style={{ color: line.toLowerCase().includes('error') ? '#e06c75' : line.toLowerCase().includes('warn') ? '#e5c07b' : '#b8ccb4' }}>
									{line}
								</div>
							))}
							{status === 'deploying' && (
								<div style={{ color: '#6a9e78', display: 'flex', alignItems: 'center', gap: 6, marginTop: 4 }}>
									<Loader2 size={11} className="animate-spin" /> running…
								</div>
							)}
						</div>
					)}
				</section>
			)}
		</div>
	);
}
