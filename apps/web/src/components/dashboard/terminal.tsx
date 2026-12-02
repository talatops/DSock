import { useEffect, useRef, useState, useCallback } from 'react';
import { X, Maximize2, Minimize2, Terminal as TerminalIcon, Loader2, AlertTriangle, GripHorizontal } from 'lucide-react';

// Browser-compatible base64 — no Node Buffer needed in the browser
function toBase64(str: string): string {
	return btoa(unescape(encodeURIComponent(str)));
}

function fromBase64(b64: string): Uint8Array {
	const binary = atob(b64);
	const bytes = new Uint8Array(binary.length);
	for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
	return bytes;
}

type TerminalStatus = 'connecting' | 'ready' | 'disconnected' | 'error';

interface Props {
	containerId: string;
	containerName: string;
	hostId: string;
	onClose: () => void;
}

const DEFAULT_W = 760;
const DEFAULT_H = 480;
const TITLE_H = 34; // px — title bar height

export function ContainerTerminal({ containerId, containerName, hostId, onClose }: Props) {
	const termRef = useRef<HTMLDivElement>(null);
	const xtermRef = useRef<import('@xterm/xterm').Terminal | null>(null);
	const fitAddonRef = useRef<import('@xterm/addon-fit').FitAddon | null>(null);
	const wsRef = useRef<WebSocket | null>(null);
	const rafRef = useRef<number>(0);

	const [status, setStatus] = useState<TerminalStatus>('connecting');
	const [errorMsg, setErrorMsg] = useState('');
	const [fullscreen, setFullscreen] = useState(false);
	const [shell, setShell] = useState('');

	// Drag — null means default bottom-right anchor
	const [pos, setPos] = useState<{ x: number; y: number } | null>(null);
	const dragRef = useRef<{ startX: number; startY: number; origX: number; origY: number } | null>(null);

	// ── Fit helper — waits for layout then fits + scrolls to bottom ────────
	const fit = useCallback(() => {
		cancelAnimationFrame(rafRef.current);
		// First rAF: layout is in progress
		rafRef.current = requestAnimationFrame(() => {
			// Second rAF: layout is committed, safe to measure
			rafRef.current = requestAnimationFrame(() => {
				const addon = fitAddonRef.current;
				const term = xtermRef.current;
				if (!addon || !term) return;
				try {
					addon.fit();
					// Scroll to the very last line after resize
					term.scrollToBottom();
				} catch { /* ignore */ }
			});
		});
	}, []);

	// ── Drag ──────────────────────────────────────────────────────────────
	const onMouseDown = useCallback((e: React.MouseEvent) => {
		if (fullscreen) return;
		e.preventDefault();
		const el = (e.currentTarget as HTMLElement).closest('[data-terminal]') as HTMLElement;
		const rect = el.getBoundingClientRect();
		const start = { startX: e.clientX, startY: e.clientY, origX: rect.left, origY: rect.top };
		dragRef.current = start;

		const onMove = (ev: MouseEvent) => {
			if (!dragRef.current) return;
			setPos({
				x: Math.max(0, Math.min(window.innerWidth - DEFAULT_W, dragRef.current.origX + ev.clientX - dragRef.current.startX)),
				y: Math.max(0, Math.min(window.innerHeight - DEFAULT_H, dragRef.current.origY + ev.clientY - dragRef.current.startY)),
			});
		};
		const onUp = () => {
			dragRef.current = null;
			window.removeEventListener('mousemove', onMove);
			window.removeEventListener('mouseup', onUp);
		};
		window.addEventListener('mousemove', onMove);
		window.addEventListener('mouseup', onUp);
	}, [fullscreen]);

	// ── xterm + WebSocket init ─────────────────────────────────────────────
	useEffect(() => {
		if (!termRef.current) return;
		let mounted = true;

		Promise.all([
			import('@xterm/xterm'),
			import('@xterm/addon-fit'),
			import('@xterm/addon-web-links'),
		]).then(([{ Terminal }, { FitAddon }, { WebLinksAddon }]) => {
			if (!mounted || !termRef.current) return;

			const term = new Terminal({
				cursorBlink: true,
				fontSize: 13,
				fontFamily: '"Cascadia Code","JetBrains Mono","Fira Code",Menlo,monospace',
				theme: {
					background: '#0d1410', foreground: '#c8d8c4',
					cursor: '#a5d6a7',    cursorAccent: '#0d1410',
					black: '#1a2a1e',   red: '#e06c75',   green: '#98c379',  yellow: '#e5c07b',
					blue: '#61afef',    magenta: '#c678dd', cyan: '#56b6c2', white: '#abb2bf',
					brightBlack: '#5c6370', brightRed: '#e06c75', brightGreen: '#98c379',
					brightYellow: '#e5c07b', brightBlue: '#61afef', brightMagenta: '#c678dd',
					brightCyan: '#56b6c2', brightWhite: '#ffffff',
				},
				scrollback: 5000,
				convertEol: true,
			});

			const fitAddon = new FitAddon();
			term.loadAddon(fitAddon);
			term.loadAddon(new WebLinksAddon());
			term.open(termRef.current!);

			xtermRef.current = term;
			fitAddonRef.current = fitAddon;

			// Initial fit after the panel has painted
			requestAnimationFrame(() => requestAnimationFrame(() => {
				try { fitAddon.fit(); } catch { /* ignore */ }
			}));

			const wsUrl = new URL('/terminal', window.location.href);
			wsUrl.protocol = wsUrl.protocol.replace('http', 'ws');
			wsUrl.searchParams.set('containerId', containerId);
			wsUrl.searchParams.set('hostId', hostId);
			wsUrl.searchParams.set('cols', String(term.cols || 120));
			wsUrl.searchParams.set('rows', String(term.rows || 30));

			const ws = new WebSocket(wsUrl.toString());
			wsRef.current = ws;

			ws.onopen = () => term.writeln('\x1b[32mConnecting to container…\x1b[0m');

			ws.onmessage = (event) => {
				try {
					const msg = JSON.parse(event.data as string);
					if (msg.type === 'ready') {
						setStatus('ready');
						setShell(msg.shell ?? '');
						term.clear();
					} else if (msg.type === 'output') {
						term.write(fromBase64(msg.data));
					} else if (msg.type === 'exit') {
						setStatus('disconnected');
						term.writeln(`\r\n\x1b[33mProcess exited (code ${msg.code})\x1b[0m`);
					} else if (msg.type === 'error') {
						setStatus('error');
						setErrorMsg(msg.message);
						term.writeln(`\r\n\x1b[31mError: ${msg.message}\x1b[0m`);
					}
				} catch { /* ignore malformed */ }
			};

			ws.onerror = () => { setStatus('error'); setErrorMsg('WebSocket connection failed'); };
			ws.onclose = () => { if (mounted) setStatus('disconnected'); };

			term.onData((data) => {
				if (ws.readyState === WebSocket.OPEN) {
					ws.send(JSON.stringify({ type: 'input', data: toBase64(data) }));
				}
			});

			term.onResize(({ cols, rows }) => {
				if (ws.readyState === WebSocket.OPEN) {
					ws.send(JSON.stringify({ type: 'resize', cols, rows }));
				}
			});
		});

		return () => {
			mounted = false;
			cancelAnimationFrame(rafRef.current);
			wsRef.current?.close();
			xtermRef.current?.dispose();
		};
	}, [containerId, hostId]);

	// Refit on window resize
	useEffect(() => {
		window.addEventListener('resize', fit);
		return () => window.removeEventListener('resize', fit);
	}, [fit]);

	// Refit when fullscreen toggles — this is the key fix
	const prevFullscreen = useRef(fullscreen);
	useEffect(() => {
		if (prevFullscreen.current === fullscreen) return;
		prevFullscreen.current = fullscreen;
		// Run fit after the CSS transition completes
		fit();
	}, [fullscreen, fit]);

	// ── Status indicator ──────────────────────────────────────────────────
	const statusDot: Record<TerminalStatus, { color: string; label: string }> = {
		connecting:   { color: '#c0a040', label: 'Connecting…' },
		ready:        { color: '#4a9860', label: shell || 'Connected' },
		disconnected: { color: '#8b9486', label: 'Disconnected' },
		error:        { color: '#a05030', label: errorMsg || 'Error' },
	};
	const st = statusDot[status];

	// ── Panel position ────────────────────────────────────────────────────
	const panelStyle: React.CSSProperties = fullscreen
		? { position: 'fixed', inset: 0, width: '100vw', height: '100vh', borderRadius: 0 }
		: pos
			? { position: 'fixed', left: pos.x, top: pos.y, width: DEFAULT_W, height: DEFAULT_H, borderRadius: 8 }
			: { position: 'fixed', bottom: 0, right: 24, width: DEFAULT_W, height: DEFAULT_H, borderRadius: '8px 8px 0 0' };

	return (
		<div
			data-terminal
			style={{
				...panelStyle,
				background: '#0d1410',
				border: '1px solid #2a3a2d',
				boxShadow: '0 -4px 32px rgba(0,0,0,0.5)',
				display: 'flex',
				flexDirection: 'column',
				zIndex: 200,
				overflow: 'hidden',
				// Smooth transition only for the size/position change, not for dragging
				transition: pos !== null && !fullscreen ? 'none' : 'all 0.15s ease',
			}}
		>
			{/* Title bar / drag handle */}
			<div
				onMouseDown={onMouseDown}
				style={{
					display: 'flex',
					alignItems: 'center',
					gap: 8,
					padding: '0 12px',
					height: TITLE_H,
					minHeight: TITLE_H,
					background: '#141e16',
					borderBottom: '1px solid #1e2e20',
					flexShrink: 0,
					cursor: fullscreen ? 'default' : 'grab',
					userSelect: 'none',
				}}
			>
				<GripHorizontal size={13} color="#3a5040" style={{ flexShrink: 0 }} />
				<TerminalIcon size={13} color="#6a9e78" style={{ flexShrink: 0 }} />
				<span style={{ fontSize: 12, fontWeight: 600, color: '#c8d8c4', flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
					{containerName}
				</span>

				{/* Status */}
				<span style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: 11, color: st.color, flexShrink: 0 }}>
					{status === 'connecting'
						? <Loader2 size={11} className="animate-spin" />
						: <span style={{ width: 7, height: 7, borderRadius: '50%', background: st.color, display: 'inline-block' }} />
					}
					{st.label}
				</span>

				<button
					title={fullscreen ? 'Exit fullscreen' : 'Fullscreen'}
					onClick={(e) => { e.stopPropagation(); setFullscreen(f => !f); }}
					style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#6a8068', padding: '3px 5px', borderRadius: 3, lineHeight: 1 }}
				>
					{fullscreen ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
				</button>
				<button
					title="Close terminal"
					onClick={(e) => { e.stopPropagation(); onClose(); }}
					style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#6a8068', padding: '3px 5px', borderRadius: 3, lineHeight: 1 }}
				>
					<X size={14} />
				</button>
			</div>

			{/* Error banner */}
			{status === 'error' && (
				<div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '5px 12px', background: '#2a1a0e', borderBottom: '1px solid #3a2010', fontSize: 11, color: '#c08060', flexShrink: 0 }}>
					<AlertTriangle size={13} />{errorMsg}
				</div>
			)}

			{/* xterm container — takes all remaining height */}
			<div
				ref={termRef}
				style={{ flex: 1, minHeight: 0, overflow: 'hidden', padding: '2px 4px' }}
				onClick={() => xtermRef.current?.focus()}
			/>
		</div>
	);
}
