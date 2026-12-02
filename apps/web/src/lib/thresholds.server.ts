import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const appDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const FILE = path.join(appDir, 'thresholds.json');

export type SmtpConfig = {
	host: string;
	port: number;
	secure: boolean;
	user: string;
	password: string;
	from: string;
	to: string;
};

export type Thresholds = {
	/** Alert thresholds for the host operating system */
	system: {
		cpuLoad: number;    // 1-minute load average as % of CPU cores, e.g. 80 = 80%
		memoryUsed: number; // host memory used %, e.g. 85
	};
	/** Alert thresholds applied to the Docker container fleet as a whole */
	containers: {
		totalCpu: number;    // sum of all container CPU %, e.g. 80
		totalMemory: number; // aggregate memory used % across all containers, e.g. 85
	};
	webhookUrl?: string;
	webhookType?: 'slack' | 'discord' | 'generic';
	smtp?: SmtpConfig;
};

const DEFAULT: Thresholds = {
	system: { cpuLoad: 80, memoryUsed: 85 },
	containers: { totalCpu: 80, totalMemory: 85 },
	webhookUrl: '',
	webhookType: 'generic',
	smtp: { host: '', port: 587, secure: false, user: '', password: '', from: '', to: '' },
};

export async function loadThresholds(): Promise<Thresholds> {
	try {
		const raw = await fs.readFile(FILE, 'utf8');
		const saved = JSON.parse(raw);
		return {
			system: { ...DEFAULT.system, ...saved.system },
			containers: { ...DEFAULT.containers, ...saved.containers },
			webhookUrl: saved.webhookUrl ?? DEFAULT.webhookUrl,
			webhookType: saved.webhookType ?? DEFAULT.webhookType,
			smtp: { ...DEFAULT.smtp, ...(saved.smtp ?? {}) },
		};
	} catch {
		return { ...DEFAULT };
	}
}

export async function saveThresholds(data: Thresholds): Promise<void> {
	await fs.writeFile(FILE, JSON.stringify(data, null, 2), 'utf8');
}
