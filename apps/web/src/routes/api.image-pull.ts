import { loadHosts, getDockerForHostAsync } from '@/lib/hosts.server';
import { isAuthenticated } from '@/lib/auth.server';

export async function loader({ request }: { request: Request }) {
	// Auth check
	if (process.env.HARBOR_PASSWORD_HASH && !isAuthenticated(request)) {
		return new Response('Unauthorized', { status: 401 });
	}

	const url   = new URL(request.url);
	const image  = url.searchParams.get('image')?.trim();
	const hostId = url.searchParams.get('hostId') ?? 'local';

	if (!image) return new Response('image is required', { status: 422 });

	const hosts = await loadHosts();
	const host  = hosts.find(h => h.id === hostId) ?? hosts[0];
	const { docker, cleanup } = await getDockerForHostAsync(host);

	const enc = (obj: unknown) => `data: ${JSON.stringify(obj)}\n\n`;

	const stream = new ReadableStream({
		async start(controller) {
			try {
				await new Promise<void>((resolve, reject) => {
					docker.pull(image, (err: Error | null, pullStream: any) => {
						if (err) return reject(err);

						docker.modem.followProgress(
							pullStream,
							// onFinished
							(finishErr: Error | null) => {
								if (finishErr) {
									controller.enqueue(enc({ type: 'error', message: finishErr.message }));
								} else {
									controller.enqueue(enc({ type: 'done' }));
								}
								controller.close();
								resolve();
							},
							// onProgress
							(event: any) => {
								controller.enqueue(enc({
									type: 'layer',
									id: event.id ?? '',
									status: event.status ?? '',
									progress: event.progress ?? '',
									progressDetail: event.progressDetail ?? {},
								}));
							},
						);
					});
				});
			} catch (err) {
				controller.enqueue(enc({ type: 'error', message: err instanceof Error ? err.message : String(err) }));
				controller.close();
			} finally {
				cleanup();
			}
		},
		cancel() { cleanup(); },
	});

	return new Response(stream, {
		headers: {
			'Content-Type': 'text/event-stream',
			'Cache-Control': 'no-cache',
			'Connection': 'keep-alive',
			'X-Accel-Buffering': 'no',
		},
	});
}
