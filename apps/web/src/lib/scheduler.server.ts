/**
 * Container restart scheduler.
 * Jobs stored in schedules.json at the monorepo root.
 * Uses node-cron for cron expressions, or a one-shot ISO timestamp.
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import cron from 'node-cron';
import { loadHosts, getDockerForHost } from './hosts.server';
import { restartContainer } from './docker-host.server';

const appDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const FILE = path.join(appDir, 'schedules.json');

export type ScheduleJob = {
	id: string;
	hostId: string;
	containerId: string;
	containerName: string;
	/** cron expression OR ISO date string for one-shot */
	schedule: string;
	type: 'cron' | 'once';
	enabled: boolean;
	lastRun?: string;
	lastStatus?: 'ok' | 'error';
	lastError?: string;
	createdAt: string;
};

export async function loadSchedules(): Promise<ScheduleJob[]> {
	try {
		const raw = await fs.readFile(FILE, 'utf8');
		return JSON.parse(raw) as ScheduleJob[];
	} catch {
		return [];
	}
}

export async function saveSchedules(jobs: ScheduleJob[]): Promise<void> {
	await fs.writeFile(FILE, JSON.stringify(jobs, null, 2), 'utf8');
}

// Active cron tasks
const tasks = new Map<string, cron.ScheduledTask>();

async function runJob(job: ScheduleJob): Promise<void> {
	const hosts = await loadHosts();
	const hostConfig = hosts.find(h => h.id === job.hostId);
	if (!hostConfig) throw new Error(`Host ${job.hostId} not found`);
	const docker = getDockerForHost(hostConfig);
	await restartContainer(docker, job.containerId);
}

async function executeJob(jobId: string): Promise<void> {
	const jobs = await loadSchedules();
	const job = jobs.find(j => j.id === jobId);
	if (!job || !job.enabled) return;

	try {
		await runJob(job);
		job.lastRun = new Date().toISOString();
		job.lastStatus = 'ok';
		delete job.lastError;
	} catch (err) {
		job.lastRun = new Date().toISOString();
		job.lastStatus = 'error';
		job.lastError = err instanceof Error ? err.message : String(err);
	}

	// Disable one-shot after firing
	if (job.type === 'once') job.enabled = false;

	await saveSchedules(jobs);
}

export function startScheduler(): void {
	loadSchedules().then(jobs => {
		for (const job of jobs) {
			if (!job.enabled) continue;
			scheduleJob(job);
		}
	}).catch(() => {});
}

export function scheduleJob(job: ScheduleJob): void {
	stopJob(job.id);

	if (!job.enabled) return;

	if (job.type === 'cron') {
		if (!cron.validate(job.schedule)) return;
		const task = cron.schedule(job.schedule, () => executeJob(job.id), { timezone: 'UTC' });
		tasks.set(job.id, task);
	} else {
		// One-shot: schedule via setTimeout
		const fireAt = new Date(job.schedule).getTime();
		const delay = fireAt - Date.now();
		if (delay <= 0) return; // already past
		const timer = setTimeout(() => executeJob(job.id), delay);
		// Wrap in a fake task for consistency
		tasks.set(job.id, { stop: () => clearTimeout(timer) } as any);
	}
}

export function stopJob(id: string): void {
	const task = tasks.get(id);
	if (task) { task.stop(); tasks.delete(id); }
}

export function stopAllJobs(): void {
	for (const task of tasks.values()) task.stop();
	tasks.clear();
}
