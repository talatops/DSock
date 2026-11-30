export type WebhookAlert = {
	containerName: string;
	metric: 'cpu' | 'memory';
	value: number;
	threshold: number;
};

export async function sendWebhook(url: string, type: string, alert: WebhookAlert): Promise<void> {
	if (!url) return;

	const text = `🚨 Harbor Alert: ${alert.containerName} — ${alert.metric.toUpperCase()} at ${alert.value.toFixed(1)}% (threshold: ${alert.threshold}%)`;

	let body: unknown;
	if (type === 'slack') body = { text };
	else if (type === 'discord') body = { content: text };
	else body = { alert: { ...alert, message: text, timestamp: new Date().toISOString() } };

	await fetch(url, {
		method: 'POST',
		headers: { 'Content-Type': 'application/json' },
		body: JSON.stringify(body),
	});
}
