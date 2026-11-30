import { Area, AreaChart, CartesianGrid, XAxis, YAxis, Tooltip } from 'recharts';
import { ChartContainer } from '@/components/ui/chart';
import { Loader2 } from 'lucide-react';
import { useLiveData } from './live-data';

export function History({ range, setRange }: { range: string; setRange: (r: string) => void }) {
	const { history, connected, loading } = useLiveData();

	const windowMs: Record<string, number> = {
		'1h': 60 * 60 * 1000,
		'24h': 24 * 60 * 60 * 1000,
		'7d': 7 * 24 * 60 * 60 * 1000,
	};
	const cutoff = Date.now() - (windowMs[range] ?? windowMs['1h']);
	const visible = history.filter((p) => p.time >= cutoff);

	if (loading) {
		return (
			<section className="panel history">
				<div className="panel-heading">
					<div><h2>Resource history</h2><p>Aggregate utilization across all containers</p></div>
				</div>
				<div style={{ padding: 24, display: 'flex', alignItems: 'center', gap: 10, fontSize: 11, color: '#84917f' }}>
					<Loader2 size={16} className="animate-spin" /> Fetching first data point…
				</div>
			</section>
		);
	}

	if (!connected) {
		return (
			<section className="panel history">
				<div className="panel-heading">
					<div><h2>Resource history</h2><p>Aggregate utilization across all containers</p></div>
				</div>
				<div className="detail-strip">Docker not connected — resource history unavailable.</div>
			</section>
		);
	}

	return (
		<section className="panel history">
			<div className="panel-heading">
				<div>
					<h2>Resource history</h2>
					<p>Aggregate CPU and memory across all running containers · updates every second</p>
				</div>
				<div className="segmented">
					{['1h', '24h', '7d'].map((r) => (
						<button key={r} className={range === r ? 'selected' : ''} onClick={() => setRange(r)}>{r}</button>
					))}
				</div>
			</div>
			<div className="chart-legend">
				<span><i />CPU utilization</span>
				<span><i />Memory usage</span>
				<small>Live · UTC · utilization (%)</small>
			</div>
			{visible.length < 2 ? (
				<div style={{ padding: '12px 0', fontSize: 12, color: '#84917f' }}>
					Collecting data… chart appears after the second data point.
				</div>
			) : (
				<ChartContainer
					config={{ cpu: { label: 'CPU', color: '#33785c' }, memory: { label: 'Memory', color: '#a5bfa7' } }}
					className="resource-chart"
				>
					<AreaChart data={visible} margin={{ left: -20, right: 12, top: 15, bottom: 0 }}>
						<CartesianGrid vertical={false} strokeDasharray="3 4" />
						<XAxis
							dataKey="time"
							type="number"
							domain={['dataMin', 'dataMax']}
							tickFormatter={(t) => new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'UTC' }).format(t)}
							tickLine={false}
							axisLine={false}
							minTickGap={50}
						/>
						<YAxis domain={[0, 100]} tickFormatter={(v) => `${v}%`} tickLine={false} axisLine={false} />
						<Tooltip
							labelFormatter={(t) => new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'UTC' }).format(Number(t)) + ' UTC'}
							formatter={(v, name) => [`${v}%`, name === 'cpu' ? 'CPU' : 'Memory']}
						/>
						<Area dataKey="memory" stroke="#9cb6a0" fill="#d9e6d9" fillOpacity={0.45} strokeWidth={2} isAnimationActive={false} />
						<Area dataKey="cpu" stroke="#33785c" fill="#b2d4bd" fillOpacity={0.4} strokeWidth={2} isAnimationActive={false} />
					</AreaChart>
				</ChartContainer>
			)}
		</section>
	);
}
