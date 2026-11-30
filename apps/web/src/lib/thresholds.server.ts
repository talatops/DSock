import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const appDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const FILE = path.join(appDir, 'thresholds.json');

export type ContainerThreshold = { cpu?: number; memory?: number };

export type Thresholds = {
	defaults: { cpu: number; memory: number };
	containers: Record<string, ContainerThreshold>;
	webhookUrl?: string;
	webhookType?: 'slack' | 'discord' | 'generic';
};

const DEFAULT: Thresholds = {
	defaults: { cpu: 80, memory: 85 },
	containers: {},
	webhookUrl: '',
	webhookType: 'generic',
};

export async function loadThresholds(): Promise<Thresholds> {
	try {
		const raw = await fs.readFile(FILE, 'utf8');
		return { ...DEFAULT, ...JSON.parse(raw) };
	} catch {
		return { ...DEFAULT };
	}
}

export async function saveThresholds(data: Thresholds): Promise<void> {
	await fs.writeFile(FILE, JSON.stringify(data, null, 2), 'utf8');
}

export async function getThreshold(containerId: string, metric: 'cpu' | 'memory'): Promise<number> {
	const t = await loadThresholds();
	return t.containers[containerId]?.[metric] ?? t.defaults[metric];
}
