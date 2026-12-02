export type Container = {
	name: string; image: string; host: string; status: string;
	cpu: number; memory: number; network: string; uptime: string; restarts: number;
};

export const navItems = [
	'Overview', 'Containers', 'Stacks', 'Hosts',
	'Images', 'Volumes', 'Logs', 'Disk',
	'Alerts', 'Schedules', 'Settings',
];
