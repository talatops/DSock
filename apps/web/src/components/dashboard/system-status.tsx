import { Server, Box, HardDrive, Network as NetIcon, Layers, Cpu, MemoryStick, Loader2 } from 'lucide-react';
import { useLiveData } from './live-data';

function osLabel(osType: string, platform: string): string {
	if (osType === 'Windows_NT') return 'Windows';
	if (osType === 'Darwin') return 'macOS';
	return osType || platform;
}

function formatUptime(sec?: number): string {
	if (!sec) return '—';
	const d = Math.floor(sec / 86400);
	const h = Math.floor((sec % 86400) / 3600);
	const m = Math.floor((sec % 3600) / 60);
	return `${d}d ${h}h ${m}m`;
}

function Tile({ icon, label, value, detail }: { icon: React.ReactNode; label: string; value: string; detail: string }) {
	return (
		<article className="metric-card">
			<div className="metric-label"><span>{label}</span>{icon}</div>
			<div className="metric-value" style={{ fontSize: 22 }}>{value}</div>
			<div className="metric-bottom"><small>{detail}</small></div>
		</article>
	);
}

export function SystemStatus() {
	const { system, counts, connected, loading } = useLiveData();

	if (loading) {
		return (
			<section className="panel" style={{ padding: 20, display: 'flex', alignItems: 'center', gap: 10, fontSize: 11, color: '#84917f' }}>
				<Loader2 size={16} className="animate-spin" />
				Detecting host and Docker engine…
			</section>
		);
	}

	return (
		<section className="panel" style={{ marginBottom: 20 }}>
			<div className="panel-heading">
				<div>
					<h2>Detected environment</h2>
					<p>Live detection from the server · operating system and Docker engine</p>
				</div>
				{connected ? (
					<span className="status"><i />Docker {system?.docker?.version ?? 'connected'}</span>
				) : (
					<span className="status stopped"><i />Docker not detected</span>
				)}
			</div>
			<div className="metric-grid" style={{ marginBottom: 0 }}>
				<Tile icon={<Server size={17} />} label="Operating system" value={osLabel(system?.osType ?? '', system?.platform ?? '')} detail={`${system?.osType ?? '—'} · ${system?.arch ?? '—'}`} />
				<Tile icon={<Server size={17} />} label="Hostname" value={system?.hostname ?? '—'} detail={`uptime ${formatUptime(system?.uptime)}`} />
				<Tile icon={<Cpu size={17} />} label="CPU cores" value={String(system?.cpus ?? '—')} detail={`load ${system?.loadavg?.[0]?.toFixed(2) ?? '—'}`} />
				<Tile icon={<MemoryStick size={17} />} label="Memory" value={`${system?.totalMemoryMb ?? '—'} MB`} detail={`${system?.freeMemoryMb ?? '—'} MB free`} />
			</div>
			{connected ? (
				<div className="metric-grid" style={{ marginTop: 14, marginBottom: 0 }}>
					<Tile icon={<Box size={17} />} label="Containers" value={String(counts.containers ?? 0)} detail="detected live" />
					<Tile icon={<Layers size={17} />} label="Images" value={String(counts.images ?? 0)} detail="detected live" />
					<Tile icon={<HardDrive size={17} />} label="Volumes" value={String(counts.volumes ?? 0)} detail="detected live" />
					<Tile icon={<NetIcon size={17} />} label="Networks" value={String(counts.networks ?? 0)} detail="detected live" />
				</div>
			) : (
				<div className="detail-strip">
					Docker engine was not detected.
					{system?.docker?.error ? <span style={{ marginLeft: 8, color: '#a07b5e' }}>{system.docker.error}</span> : null}
				</div>
			)}
		</section>
	);
}
