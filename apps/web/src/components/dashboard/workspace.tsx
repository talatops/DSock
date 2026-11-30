import { useState } from 'react';
import {
	Box,
	Server,
	Layers,
	HardDrive,
	Terminal,
	Bell,
	LayoutDashboard,
	Settings,
	CircleHelp,
	ChevronsUpDown,
	ArrowUpRight,
	Download,
	Menu,
	ChevronRight,
	X,
	GitBranch,
} from 'lucide-react';
import { Metrics } from '@/components/dashboard/metrics';
import { History } from '@/components/dashboard/history';
import { ContainerTable } from '@/components/dashboard/container-table';
import { Activity } from '@/components/dashboard/activity';
import { ResourceView } from '@/components/dashboard/resource-view';
import { SystemStatus } from '@/components/dashboard/system-status';
import { ContainerDetail } from '@/components/dashboard/container-detail';
import { ComposeView } from '@/components/dashboard/compose-view';
import { ThresholdSettings } from '@/components/dashboard/threshold-settings';
import { LiveDataProvider, useLiveData } from '@/components/dashboard/live-data';
import { navItems } from '@/data/monitor';

const icons = [LayoutDashboard, Box, GitBranch, Server, Layers, HardDrive, Terminal, Bell, Settings];

function WorkspaceInner() {
	const [view, setView] = useState('Overview');
	const [range, setRange] = useState('1h');
	const [menu, setMenu] = useState(false);
	const [detailId, setDetailId] = useState<string | null>(null);

	const { containers, alerts, thresholdAlerts, dismissThresholdAlert, connected } = useLiveData();
	const runningCount = containers.filter(c => c.State === 'running').length;
	const alertCount = alerts.length + thresholdAlerts.length;

	const openDetail = (id: string) => {
		setDetailId(id);
		setView('Containers');
	};

	const closeDetail = () => setDetailId(null);

	async function exportData() {
		if (!connected || !containers.length) { alert('No container data available to export.'); return; }
		const headers = 'id,name,image,state,status,restarts,created';
		const rows = containers.map(c => {
			const name = c.Names?.[0]?.replace(/^\//, '') ?? c.Id.slice(0, 12);
			return [c.Id.slice(0, 12), name, c.Image, c.State, c.Status, c.RestartCount ?? 0, c.Created]
				.map(v => `"${String(v).replace(/"/g, '""')}"`)
				.join(',');
		});
		const csv = [headers, ...rows].join('\n');
		const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
		const a = document.createElement('a'); a.href = url; a.download = 'harbor-containers.csv'; a.click();
		URL.revokeObjectURL(url);
	}

	return (
		<div className="workspace">
			<aside className={`sidebar ${menu ? 'open' : ''}`}>
				<a href="/" className="brand">
					<span className="brand-mark"><Layers size={24} /></span>
					harbor<span className="brand-dot">.</span>
				</a>
				<div className="nav-label">WORKSPACE</div>
				<nav>
					{navItems.map((item, i) => {
						const Icon = icons[i];
						return (
							<button
								className={view === item && !detailId ? 'active' : ''}
								key={item}
								onClick={() => { setView(item); setDetailId(null); setMenu(false); }}
							>
								<Icon size={18} />
								{item}
								{item === 'Containers' && runningCount > 0 && <span>{runningCount}</span>}
								{item === 'Alerts' && alertCount > 0 && <span className="alert-count">{alertCount}</span>}
							</button>
						);
					})}
				</nav>
				<div className="sidebar-bottom">
					<button onClick={() => alert('Open Help')}><CircleHelp size={17} />Help & documentation <ArrowUpRight size={13} /></button>
					<div className="profile">
						<span>JD</span>
						<div><strong>Infrastructure team</strong><small>Live workspace</small></div>
						<ChevronsUpDown size={14} />
					</div>
				</div>
			</aside>

			<div className="main-shell">
				<header className="topbar">
					<div>
						<button className="mobile-menu" aria-label="Toggle navigation" onClick={() => setMenu(!menu)}>
							<Menu size={20} />
						</button>
						<span>Workspace</span>
						<ChevronRight size={13} />
						<strong>{detailId ? 'Container detail' : view}</strong>
					</div>
					<div>
						<button className="notification-button" aria-label="View alerts" onClick={() => { setView('Alerts'); setDetailId(null); }}>
							<Bell size={18} />
							{alertCount > 0 && <i />}
						</button>
					</div>
				</header>

				<main>
					{/* Threshold alert banner */}
					{thresholdAlerts.length > 0 && (
						<div style={{ marginBottom: 12 }}>
							{thresholdAlerts.slice(0, 3).map(a => (
								<div key={a.id} style={{ display: 'flex', alignItems: 'center', gap: 10, background: '#2a1a0e', border: '1px solid #c08a4e', borderRadius: 6, padding: '8px 14px', marginBottom: 6, fontSize: 13 }}>
									<Bell size={14} color="#c08a4e" />
									<span>
										<strong>{a.containerName}</strong> — {a.metric.toUpperCase()} at <strong>{a.value}%</strong> (threshold: {a.threshold}%)
									</span>
									<span style={{ marginLeft: 'auto', color: '#84917f', fontSize: 11 }}>{new Date(a.time).toLocaleTimeString()}</span>
									<button onClick={() => dismissThresholdAlert(a.id)} style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#84917f', padding: 2 }}>
										<X size={14} />
									</button>
								</div>
							))}
						</div>
					)}

					{detailId ? (
						<ContainerDetail containerId={detailId} onBack={closeDetail} />
					) : (
						<>
							<div className="page-heading">
								<div>
									<div className="eyebrow">INFRASTRUCTURE MONITORING</div>
									<h1>{view === 'Overview' ? 'Your infrastructure, at a glance.' : view}</h1>
									<p>{view === 'Overview' ? 'Every container. Every host. One clear picture.' : `Explore ${view.toLowerCase()} across your infrastructure.`}</p>
								</div>
								{view !== 'Settings' && (
									<div className="heading-actions">
										<button className="button" onClick={exportData}><Download size={15} /> Export</button>
									</div>
								)}
							</div>

							{view === 'Overview' ? (
								<>
									<SystemStatus />
									<Metrics />
									<History range={range} setRange={setRange} />
									<ContainerTable onSelectContainer={openDetail} />
									<Activity />
								</>
							) : view === 'Containers' ? (
								<ContainerTable full onSelectContainer={openDetail} />
							) : view === 'Stacks' ? (
								<ComposeView onSelectContainer={openDetail} />
							) : view === 'Hosts' ? (
								<Activity mode="hosts" />
							) : view === 'Alerts' ? (
								<Activity mode="alerts" />
							) : view === 'Settings' ? (
								<ThresholdSettings />
							) : (
								<ResourceView key={view} view={view} />
							)}
						</>
					)}

					<footer>
						<span><Layers size={13} />harbor · Infrastructure, understood.</span>
						<span>Live workspace · 1s refresh</span>
					</footer>
				</main>
			</div>
		</div>
	);
}

export function Workspace() {
	return (
		<LiveDataProvider>
			<WorkspaceInner />
		</LiveDataProvider>
	);
}
