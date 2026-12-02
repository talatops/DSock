import { useState, useEffect } from 'react';
import { Layers, Lock, Eye, EyeOff, Loader2, AlertTriangle } from 'lucide-react';

export function LoginPage({ onLogin }: { onLogin: () => void }) {
	const [password, setPassword] = useState('');
	const [show, setShow] = useState(false);
	const [loading, setLoading] = useState(false);
	const [error, setError] = useState('');

	const submit = async (e: React.FormEvent) => {
		e.preventDefault();
		setLoading(true); setError('');
		try {
			const res = await fetch('/api/login', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ password, action: 'login' }),
			}).then(r => r.json());
			if (res.ok) onLogin();
			else setError(res.error ?? 'Invalid password');
		} catch {
			setError('Network error. Please try again.');
		} finally {
			setLoading(false);
		}
	};

	return (
		<div style={{ minHeight: '100dvh', display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#f4f7f1' }}>
			<div style={{ width: '100%', maxWidth: 380, padding: 24 }}>
				<div style={{ background: '#fff', border: '1px solid #dce4d6', borderRadius: 10, padding: 36, boxShadow: '0 4px 0 #e4ead8' }}>
					<div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 28 }}>
						<span style={{ background: '#1e3328', color: '#7dcf9e', width: 36, height: 36, display: 'grid', placeItems: 'center', borderRadius: 7, fontSize: 20, fontWeight: 800 }}>
							<Layers size={20} />
						</span>
						<span style={{ fontSize: 22, fontWeight: 800, letterSpacing: '-1px', color: '#1e3328' }}>
							harbor<span style={{ color: '#4a9868' }}>.</span>
						</span>
					</div>

					<h1 style={{ fontSize: 17, fontWeight: 700, color: '#2a3a28', margin: '0 0 4px' }}>Sign in</h1>
					<p style={{ fontSize: 12, color: '#8b9486', margin: '0 0 24px' }}>Enter your admin password to access the dashboard.</p>

					<form onSubmit={submit}>
						<label style={{ display: 'flex', flexDirection: 'column', gap: 5, marginBottom: 16 }}>
							<span style={{ fontSize: 10, fontWeight: 700, letterSpacing: '1.2px', color: '#7a8974', textTransform: 'uppercase' }}>
								Password
							</span>
							<div style={{ position: 'relative' }}>
								<input
									type={show ? 'text' : 'password'}
									value={password}
									onChange={e => setPassword(e.target.value)}
									placeholder="Enter admin password"
									autoFocus
									style={{ width: '100%', padding: '9px 40px 9px 12px', border: '1px solid #dce2d8', borderRadius: 5, fontSize: 13, color: '#3a4a38', background: '#fff', outline: 'none', boxSizing: 'border-box' }}
								/>
								<button type="button" onClick={() => setShow(s => !s)}
									style={{ position: 'absolute', right: 10, top: '50%', transform: 'translateY(-50%)', background: 'none', border: 'none', cursor: 'pointer', color: '#8b9486', padding: 2 }}>
									{show ? <EyeOff size={15} /> : <Eye size={15} />}
								</button>
							</div>
						</label>

						{error && (
							<div style={{ display: 'flex', alignItems: 'center', gap: 7, background: '#fdf4ee', border: '1px solid #e8c4a0', borderRadius: 5, padding: '8px 12px', marginBottom: 14, fontSize: 12, color: '#8c4a28' }}>
								<AlertTriangle size={13} />{error}
							</div>
						)}

						<button type="submit" disabled={loading || !password}
							style={{ width: '100%', padding: '10px 0', background: '#1e3328', color: '#fff', border: 'none', borderRadius: 5, fontSize: 13, fontWeight: 700, cursor: loading ? 'not-allowed' : 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, opacity: !password ? 0.6 : 1 }}>
							{loading ? <Loader2 size={15} className="animate-spin" /> : <Lock size={15} />}
							{loading ? 'Signing in…' : 'Sign in'}
						</button>
					</form>

					<p style={{ fontSize: 11, color: '#a0aa96', textAlign: 'center', marginTop: 20, lineHeight: 1.6 }}>
						Set <code style={{ background: '#f2f5ed', padding: '1px 5px', borderRadius: 3 }}>HARBOR_PASSWORD_HASH</code> in <code style={{ background: '#f2f5ed', padding: '1px 5px', borderRadius: 3 }}>.env</code> to enable auth.
					</p>
				</div>
			</div>
		</div>
	);
}
