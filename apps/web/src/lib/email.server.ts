import nodemailer from 'nodemailer';
import type { SmtpConfig } from './thresholds.server';

export type EmailAlert = {
	containerName: string;
	metric: 'cpu' | 'memory';
	value: number;
	threshold: number;
};

export async function sendAlertEmail(smtp: SmtpConfig, alert: EmailAlert): Promise<void> {
	if (!smtp.host || !smtp.to || !smtp.from) {
		throw new Error('SMTP host, from, and to are required');
	}

	const transporter = nodemailer.createTransport({
		host: smtp.host,
		port: smtp.port ?? 587,
		secure: smtp.secure ?? false,
		...(smtp.user && smtp.password
			? { auth: { user: smtp.user, pass: smtp.password } }
			: {}),
	});

	const metricLabel = alert.metric === 'cpu' ? 'CPU' : 'Memory';
	const subject = `🚨 Harbor Alert — ${alert.containerName} ${metricLabel} at ${alert.value.toFixed(1)}%`;

	const html = `
		<div style="font-family:sans-serif;max-width:560px;margin:0 auto;padding:24px;background:#f8faf5;border-radius:8px;border:1px solid #dce4d6">
			<div style="display:flex;align-items:center;gap:10px;margin-bottom:20px">
				<span style="font-size:22px">🚨</span>
				<h1 style="margin:0;font-size:18px;color:#2a3a28">Harbor Infrastructure Alert</h1>
			</div>
			<div style="background:#fff;border:1px solid #e4ece0;border-radius:6px;padding:18px;margin-bottom:16px">
				<table style="width:100%;border-collapse:collapse;font-size:13px">
					<tr><td style="padding:6px 0;color:#657362;width:140px">Container</td><td style="color:#2a3a28;font-weight:600">${alert.containerName}</td></tr>
					<tr><td style="padding:6px 0;color:#657362">Metric</td><td style="color:#2a3a28">${metricLabel}</td></tr>
					<tr><td style="padding:6px 0;color:#657362">Current value</td><td style="color:#a05030;font-weight:700;font-size:16px">${alert.value.toFixed(1)}%</td></tr>
					<tr><td style="padding:6px 0;color:#657362">Threshold</td><td style="color:#2a3a28">${alert.threshold}%</td></tr>
					<tr><td style="padding:6px 0;color:#657362">Time</td><td style="color:#2a3a28">${new Date().toUTCString()}</td></tr>
				</table>
			</div>
			<p style="font-size:12px;color:#8b9486;margin:0">
				Sent by <strong>Harbor</strong> · Docker Infrastructure Monitoring
			</p>
		</div>
	`;

	const text = `Harbor Alert\n\nContainer: ${alert.containerName}\nMetric: ${metricLabel}\nValue: ${alert.value.toFixed(1)}%\nThreshold: ${alert.threshold}%\nTime: ${new Date().toUTCString()}`;

	await transporter.sendMail({
		from: smtp.from,
		to: smtp.to,
		subject,
		text,
		html,
	});
}

export async function testSmtpConnection(smtp: SmtpConfig): Promise<void> {
	if (!smtp.host) throw new Error('SMTP host is required');

	const transporter = nodemailer.createTransport({
		host: smtp.host,
		port: smtp.port ?? 587,
		secure: smtp.secure ?? false,
		...(smtp.user && smtp.password
			? { auth: { user: smtp.user, pass: smtp.password } }
			: {}),
	});

	await transporter.verify();
}
