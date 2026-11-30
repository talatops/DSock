import { Cpu, MemoryStick, ArrowUpRight, Loader2, Box } from 'lucide-react';
import { useLiveData } from './live-data';

function MiniBar({ value, warn }: { value: number; warn?: boolean }) {
	return (
		<div className="usage" style={{ width: 80, display: 'inline-block', verticalAlign: 'middle' }}>
			<i style={{ width: `${Math.min(value, 100)}%` }} className={warn ? 'warning' : ''} />
		</div>
	);
}

export function Metrics() {
	const { snapshots, connected, loading } = useLiveData();

	if (loading) {
		return (
			<section className="metric-grid">
				<article className="metric-card" style={{ gridColumn: '1 / -1', display: 'flex', alignItems: 'center', gap: 10, fontSize: 11, color: '#84917f' }}>
					<Loader2 size={16} className="animate-spin" /> Loading live metrics…
				</article>
			</section>
		);
	}

	if (!connected || snapshots.length === 0) {
		return (
			<section className="metric-grid">
				<article className="metric-card" style={{ gridColumn: '1 / -1' }}>
					<div className="metric-label"><span>Container metrics</span><Cpu size={17} /></div>
					<div className="metric-value" style={{ fontSize: 16, color: '#84917f' }}>
						{!connected ? 'Docker not connected' : 'No running containers'}
					</div>
				</article>
			</section>
		);
	}

	const totalCpu = snapshots.reduce((s, c) => s + c.cpuPercent, 0);
	const totalMemMb = snapshots.reduce((s, c) => s + c.memoryMb, 0);
	const totalLimitMb = snapshots.reduce((s, c) => s + c.memoryLimitMb, 0);
	const memPercent = totalLimitMb > 0 ? (totalMemMb / totalLimitMb) * 100 : 0;
	const topCpu = [...snapshots].sort((a, b) => b.cpuPercent - a.cpuPercent).slice(0, 4);
	const topMem = [...snapshots].sort((a, b) => b.memoryMb - a.memoryMb).slice(0, 4);

	return (
		<section className="metric-grid">
			<article className="metric-card">
				<div className="metric-label"><span>Total CPU (running containers)</span><Cpu size={17} /></div>
				<div className="metric-value">{totalCpu.toFixed(1)}<span>%</span></div>
				<div className="metric-bottom">
					<small>{snapshots.length} running container{snapshots.length !== 1 ? 's' : ''}</small>
					<div className="mini-bars" aria-hidden="true">
						{topCpu.map((c) => <i key={c.id} style={{ height: `${Math.min(c.cpuPercent, 100)}%` }} />)}
					</div>
				</div>
				<div className="metric-change"><ArrowUpRight size={12} />{topCpu[0]?.name ?? '—'} highest<span>live</span></div>
			</article>

			<article className="metric-card">
				<div className="metric-label"><span>Total memory (running containers)</span><MemoryStick size={17} /></div>
				<div className="metric-value">
					{totalMemMb >= 1024 ? (totalMemMb / 1024).toFixed(1) : totalMemMb}
					<span>{totalMemMb >= 1024 ? 'GB' : 'MB'}</span>
				</div>
				<div className="metric-bottom">
					<small>{memPercent.toFixed(1)}% of {totalLimitMb >= 1024 ? `${(totalLimitMb / 1024).toFixed(1)} GB` : `${totalLimitMb} MB`} limit</small>
					<div className="mini-bars" aria-hidden="true">
						{topMem.map((c) => <i key={c.id} style={{ height: `${Math.min((c.memoryMb / (c.memoryLimitMb || 1)) * 100, 100)}%` }} />)}
					</div>
				</div>
				<div className="metric-change"><ArrowUpRight size={12} />{topMem[0]?.name ?? '—'} highest<span>live</span></div>
			</article>

			<article className="metric-card" style={{ gridColumn: 'span 2' }}>
				<div className="metric-label"><span>Per-container CPU</span><Box size={17} /></div>
				<div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 8 }}>
					{snapshots.map((c) => (
						<div key={c.id} style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12 }}>
							<span style={{ width: 160, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', color: '#cdd9cb' }}>{c.name}</span>
							<MiniBar value={c.cpuPercent} warn={c.cpuPercent > 75} />
							<span style={{ width: 48, textAlign: 'right', color: c.cpuPercent > 75 ? '#c08a4e' : '#a5bfa7' }}>{c.cpuPercent.toFixed(1)}%</span>
							<span style={{ color: '#84917f', fontSize: 11 }}>{c.memoryMb >= 1024 ? `${(c.memoryMb / 1024).toFixed(1)} GB` : `${c.memoryMb} MB`}</span>
						</div>
					))}
				</div>
			</article>
		</section>
	);
}
