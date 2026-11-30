import { Server, ArrowUpRight, TriangleAlert, RotateCcw, CircleCheck, Loader2 } from 'lucide-react';
import { useLiveData } from './live-data';

function AlertIcon({ level }: { level: string }) {
	if (level === 'danger') return <RotateCcw size={17} />;
	if (level === 'warning') return <TriangleAlert size={17} />;
	return <CircleCheck size={17} />;
}

export function Activity({ mode = 'both' }: { mode?: string }) {
	const { system, alerts, alertsConnected, connected, loading } = useLiveData();

	if (loading) {
		return (
			<div className={mode === 'both' ? 'activity-grid' : ''}>
				<section className="panel" style={{ padding: 20, display: 'flex', alignItems: 'center', gap: 10, fontSize: 11, color: '#84917f' }}>
					<Loader2 size={16} className="animate-spin" /> Loading…
				</section>
			</div>
		);
	}

	const memUsedPercent =
		system && system.totalMemoryMb > 0
			? Math.round(((system.totalMemoryMb - system.freeMemoryMb) / system.totalMemoryMb) * 100)
			: null;

	return (
		<div className={mode === 'both' ? 'activity-grid' : ''}>
			{mode !== 'alerts' && (
				<section className="panel">
					<div className="panel-heading">
						<h2>Host health <span className="count">1</span></h2>
						<Server size={16} />
					</div>
					{connected ? (
						<div className="host-row">
							<span className="host-symbol"><Server size={19} /></span>
							<div className="host-name">
								<strong>{system?.hostname}</strong>
								<small>{system?.cpus} CPU cores · {system?.totalMemoryMb} MB RAM</small>
							</div>
							<div className="host-stats">
								<span>Load <b>{system?.loadavg?.[0]?.toFixed(2) ?? '—'}</b></span>
								<span>RAM <b>{memUsedPercent !== null ? `${memUsedPercent}%` : '—'}</b></span>
								<span>Docker <b>{system?.docker?.version ?? 'connected'}</b></span>
							</div>
							<span className="status healthy"><i />Online</span>
						</div>
					) : (
						<div className="detail-strip">Docker not connected on this host.</div>
					)}
					<div className="table-footer">
						Host OS metrics · live
						<span>Docker Engine {system?.docker?.version ?? 'not detected'}</span>
					</div>
				</section>
			)}

			{mode !== 'hosts' && (
				<section className="panel">
					<div className="panel-heading">
						<h2>Recent events</h2>
						<span className="quiet">{alerts.length} event{alerts.length !== 1 ? 's' : ''} <ArrowUpRight size={14} /></span>
					</div>
					{!alertsConnected ? (
						<div className="detail-strip">Docker not connected — cannot read container events.</div>
					) : alerts.length === 0 ? (
						<div className="host-row">
							<span className="event-icon success"><CircleCheck size={17} /></span>
							<div>
								<strong>All clear</strong>
								<p>No restarts, OOM kills, or health check failures detected.</p>
							</div>
						</div>
					) : (
						alerts.map((e) => (
							<div className="event-row" key={`${e.type}-${e.detail}`}>
								<span className={`event-icon ${e.level}`}><AlertIcon level={e.level} /></span>
								<div>
									<strong>{e.title}</strong>
									<p>{e.detail}</p>
								</div>
								<small>{e.time}</small>
							</div>
						))
					)}
					<div className="table-footer">Live alerts<span>Restart · OOM · Health</span></div>
				</section>
			)}
		</div>
	);
}
