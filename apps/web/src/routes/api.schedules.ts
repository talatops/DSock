import { json, readJsonBody, withApi } from '@/lib/api.server';
import { loadSchedules, saveSchedules, scheduleJob, stopJob, type ScheduleJob } from '@/lib/scheduler.server';
import { randomUUID } from 'node:crypto';
import cron from 'node-cron';

export const loader = withApi(async () => {
	return json({ schedules: await loadSchedules() });
});

export const action = withApi(async ({ request }) => {
	const body = await readJsonBody<{
		action: string;
		job?: Omit<ScheduleJob, 'id' | 'createdAt'>;
		id?: string;
	}>(request);

	if (body.action === 'list') {
		return json({ schedules: await loadSchedules() });
	}

	if (body.action === 'add' && body.job) {
		const { job } = body;
		if (job.type === 'cron' && !cron.validate(job.schedule)) {
			return json({ ok: false, error: 'Invalid cron expression' }, { status: 422 });
		}
		const newJob: ScheduleJob = { ...job, id: randomUUID(), createdAt: new Date().toISOString() };
		const jobs = await loadSchedules();
		jobs.push(newJob);
		await saveSchedules(jobs);
		scheduleJob(newJob);
		return json({ ok: true, schedules: jobs });
	}

	if (body.action === 'toggle' && body.id) {
		const jobs = await loadSchedules();
		const job = jobs.find(j => j.id === body.id);
		if (!job) return json({ ok: false, error: 'Not found' }, { status: 404 });
		job.enabled = !job.enabled;
		await saveSchedules(jobs);
		if (job.enabled) scheduleJob(job);
		else stopJob(job.id);
		return json({ ok: true, schedules: jobs });
	}

	if (body.action === 'remove' && body.id) {
		stopJob(body.id);
		const jobs = (await loadSchedules()).filter(j => j.id !== body.id);
		await saveSchedules(jobs);
		return json({ ok: true, schedules: jobs });
	}

	return json({ ok: false, error: 'Unknown action' }, { status: 422 });
});
