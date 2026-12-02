import { useState, useEffect } from 'react';
import {
	Box, Server, Layers, HardDrive, Terminal as TerminalIcon, Bell,
	LayoutDashboard, Settings, CircleHelp, ChevronsUpDown,
		ArrowUpRight, Plus, Download, Menu, ChevronRight, X,
	GitBranch, Clock, LogOut, Database,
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
import { DiskView } from '@/components/dashboard/disk-view';
import { SchedulerView } from '@/components/dashboard/scheduler-view';
import { HostManager } from '@/components/dashboard/host-manager';
import { ContainerTerminal } from '@/components/dashboard/terminal';
import { ContainerCreateModal } from '@/components/dashboard/container-create';
import { LiveDataProvider, useLiveData, useLiveActions } from '@/components/dashboard/live-data';
import { navItems } from '@/data/monitor';

const icons = [
	LayoutDashboard, Box, GitBranch, Server,
	Layers, HardDrive, TerminalIcon, Database,
	Bell, Clock, Settings,
];

type HostConfig = { id: string; label: string };

function HostSwitcher() {
	const { activeHostId } = useLiveData();
	const { setActiveHostId } = useLiveActions();
	const [hosts, setHosts] = useState<HostConfig[]>([{ id: 'local', label: 'Local' }]);
	const [open, setOpen] = useState(false);

	useEffect(() => {
		fetch('/api/hosts').then(r => r.json()).then(d => { if (d.hosts?.length) setHosts(d.hosts); }).catch(() => {});
	}, []);

	const active = hosts.find(h => h.id === activeHostId) ?? hosts[0];

	return (
		<div style={{ position: 'relative', marginBottom: 20 }}>
			<button
				onClick={() => setOpen(o => !o)}
				style={{ display: 'flex', alignItems: 'center', gap: 10, border: '1px solid #3b4c40', borderRadius: 7, padding: '10px 11px', textAlign: 'left', width: '100%', background: 'none', color: '#b7c6bb' }}
			>
				<Server size={16} color="#7dcf9e" />
				<span>
					<strong style={{ display: 'block', color: '#e4ece5', fontSize: 12 }}>{active?.label ?? activeHostId}</strong>
					<small style={{ fontSize: 9, color: '#98aa9f' }}>Active host</small>
				</span>
				<ChevronsUpDown size={14} style={{ marginLeft: 'auto' }} />
			</button>
			{open && (
				<div style={{ position: 'absolute', top: '100%', left: 0, right: 0, background: '#1e3028', border: '1px solid #3b4c40', borderRadius: 7, zIndex: 30, marginTop: 4, overflow: 'hidden' }}>
					{hosts.map(h => (
						<button key={h.id} onClick={() => { setActiveHostId(h.id); setOpen(false); }}
							style={{ display: 'block', width: '100%', padding: '10px 14px', textAlign: 'left', background: h.id === activeHostId ? '#2c4234' : 'none', color: h.id === activeHostId ? '#a5d6b0' : '#b7c6bb', fontSize: 12, border: 'none', cursor: 'pointer' }}>
							{h.label}
						</button>
					))}
				</div>
			)}
		</div>
	);
}

function WorkspaceInner() {
	const [view, setView] = useState('Overview');
	const [range, setRange] = useState('1h');
	const [menu, setMenu] = useState(false);
	const [detailId, setDetailId] = useState<string | null>(null);
	const [terminal, setTerminal] = useState<{ containerId: string; containerName: string } | null>(null);
	const [showCreate, setShowCreate] = useState(false);

	const { containers, alerts, thresholdAlerts, connected, activeHostId, activeHostLabel } = useLiveData();
	const data = useLiveData();
	const { setActiveHostId, dismissThresholdAlert } = useLiveActions();

	// Reset detail view when host changes
	useEffect(() => { setDetailId(null); }, [activeHostId]);
	const runningCount = containers.filter(c => c.State === 'running').length;
	const alertCount = alerts.length + thresholdAlerts.length;

	const openDetail = (id: string) => { setDetailId(id); setView('Containers'); };
	const closeDetail = () => setDetailId(null);
	const openTerminal = (containerId: string, containerName: string) => setTerminal({ containerId, containerName });
	const closeTerminal = () => setTerminal(null);

	const logout = async () => {
		await fetch('/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'logout' }) });
		window.location.reload();
	};

	async function exportData() {
		if (!connected || !containers.length) { alert('No container data available to export.'); return; }
		const headers = 'id,name,image,state,status,restarts,created';
		const rows = containers.map(c => {
			const name = c.Names?.[0]?.replace(/^\//, '') ?? c.Id.slice(0, 12);
			return [c.Id.slice(0, 12), name, c.Image, c.State, c.Status, c.RestartCount ?? 0, c.Created].map(v => `"${String(v).replace(/"/g, '""')}"`).join(',');
		});
		const url = URL.createObjectURL(new Blob([[headers, ...rows].join('\n')], { type: 'text/csv;charset=utf-8' }));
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

				<HostSwitcher />

				<div className="nav-label">WORKSPACE</div>
				<nav>
					{navItems.map((item, i) => {
						const Icon = icons[i];
						return (
							<button className={view === item && !detailId ? 'active' : ''} key={item}
								onClick={() => { setView(item); setDetailId(null); setMenu(false); }}>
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
					<button onClick={logout}><LogOut size={17} />Sign out</button>
					<div className="profile">
						<span>JD</span>
						<div><strong>Infrastructure team</strong><small>{activeHostLabel}</small></div>
						<ChevronsUpDown size={14} />
					</div>
				</div>
			</aside>

			<div className="main-shell">
				<header className="topbar">
					<div>
						<button className="mobile-menu" aria-label="Toggle navigation" onClick={() => setMenu(!menu)}><Menu size={20} /></button>
						<span>Workspace</span><ChevronRight size={13} />
						<strong>{detailId ? 'Container detail' : view}</strong>
					</div>
					<div>
						<button className="notification-button" aria-label="View alerts" onClick={() => { setView('Alerts'); setDetailId(null); }}>
							<Bell size={18} />{alertCount > 0 && <i />}
						</button>
					</div>
				</header>

				<main>
					{thresholdAlerts.length > 0 && (
						<div style={{ marginBottom: 16 }}>
							{thresholdAlerts.slice(0, 3).map(a => (
								<div key={a.id} style={{ display: 'flex', alignItems: 'center', gap: 10, background: '#fdf4ee', border: '1px solid #e8c4a0', borderRadius: 6, padding: '10px 16px', marginBottom: 8, fontSize: 12, color: '#5a3a20' }}>
									<Bell size={14} color="#b06030" />
									<span><strong>{a.containerName}</strong> — {a.metric.toUpperCase()} at <strong>{a.value}%</strong> (threshold: {a.threshold}%)</span>
									<span style={{ marginLeft: 'auto', color: '#a08060', fontSize: 11 }}>{new Date(a.time).toLocaleTimeString()}</span>
									<button onClick={() => dismissThresholdAlert(a.id)} style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#a08060', padding: 2 }}><X size={14} /></button>
								</div>
							))}
						</div>
					)}

					{detailId ? (
						<ContainerDetail containerId={detailId} onBack={closeDetail} hostId={activeHostId} onOpenTerminal={openTerminal} />
					) : (
						<>
							<div className="page-heading">
								<div>
									<div className="eyebrow">INFRASTRUCTURE MONITORING · {activeHostLabel}</div>
									<h1>{view === 'Overview' ? 'Your infrastructure, at a glance.' : view}</h1>
									<p>{view === 'Overview' ? 'Every container. Every host. One clear picture.' : `Explore ${view.toLowerCase()} across your infrastructure.`}</p>
								</div>
								{!['Settings', 'Schedules', 'Disk'].includes(view) && (
									<div className="heading-actions">
										{view === 'Containers' && (
											<button className="button primary" onClick={() => setShowCreate(true)}>
												<Plus size={15} /> New container
											</button>
										)}
										<button className="button" onClick={exportData}><Download size={15} /> Export</button>
									</div>
								)}
							</div>

							{view === 'Overview' ? (<><SystemStatus /><Metrics /><History range={range} setRange={setRange} /><ContainerTable onSelectContainer={openDetail} onOpenTerminal={openTerminal} /><Activity /></>)
								: view === 'Containers' ? <ContainerTable full onSelectContainer={openDetail} onOpenTerminal={openTerminal} />
								: view === 'Stacks' ? <ComposeView onSelectContainer={openDetail} />
								: view === 'Hosts' ? (
									<section className="panel">
										<div className="panel-heading"><h2>Managed hosts</h2></div>
										<HostManager />
									</section>
								)
								: view === 'Disk' ? <DiskView hostId={activeHostId} />
								: view === 'Schedules' ? <SchedulerView />
								: view === 'Alerts' ? <Activity mode="alerts" />
								: view === 'Settings' ? <ThresholdSettings />
								: <ResourceView key={view} view={view} />
							}
						</>
					)}

					<footer>
						<span><Layers size={13} />harbor · Infrastructure, understood.</span>
						<span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
							<span style={{ width: 6, height: 6, borderRadius: '50%', background: data.transport === 'ws' ? '#4a9860' : data.transport === 'http' ? '#c0a040' : '#8b9486', display: 'inline-block' }} />
							Live · {activeHostLabel} · {data.transport === 'ws' ? 'WebSocket push' : data.transport === 'http' ? 'HTTP polling' : 'connecting'}
						</span>
					</footer>
				</main>
			</div>

			{/* Terminal overlay */}
			{terminal && (
				<ContainerTerminal
					containerId={terminal.containerId}
					containerName={terminal.containerName}
					hostId={activeHostId}
					onClose={closeTerminal}
				/>
			)}

			{/* Container creation wizard */}
			{showCreate && (
				<ContainerCreateModal
					hostId={activeHostId}
					onClose={() => setShowCreate(false)}
					onCreated={() => { /* live data polls — nothing else needed */ }}
				/>
			)}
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
