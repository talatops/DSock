import Docker from 'dockerode';

// SSE streaming route — must be a loader (GET), cannot use withApi since we stream.
export async function loader({ request }: { request: Request }) {
	const url = new URL(request.url);
	const id = url.searchParams.get('id');
	const tail = parseInt(url.searchParams.get('tail') ?? '200', 10);

	if (!id) {
		return new Response('id is required', { status: 422 });
	}

	const docker = new Docker();
	const container = docker.getContainer(id);

	const stream = new ReadableStream({
		async start(controller) {
			const enc = (line: string) => `data: ${JSON.stringify(line)}\n\n`;

			try {
				const logStream = await container.logs({
					stdout: true,
					stderr: true,
					follow: true,
					tail,
					timestamps: true,
				}) as NodeJS.ReadableStream;

				// Docker multiplexed stream demux
				let buf = Buffer.alloc(0);

				logStream.on('data', (chunk: Buffer) => {
					buf = Buffer.concat([buf, chunk]);
					// Parse all complete frames
					while (buf.length >= 8) {
						const frameSize = buf.readUInt32BE(4);
						if (buf.length < 8 + frameSize) break;
						const text = buf.subarray(8, 8 + frameSize).toString('utf8');
						buf = buf.subarray(8 + frameSize);
						for (const line of text.split('\n')) {
							if (line.trim()) controller.enqueue(enc(line));
						}
					}
				});

				logStream.on('end', () => {
					controller.enqueue('event: done\ndata: stream ended\n\n');
					controller.close();
				});

				logStream.on('error', (err: Error) => {
					controller.enqueue(enc(`[stream error] ${err.message}`));
					controller.close();
				});

				// Abort when client disconnects
				request.signal?.addEventListener('abort', () => {
					(logStream as any).destroy?.();
					controller.close();
				});
			} catch (err) {
				controller.enqueue(enc(`[error] ${err instanceof Error ? err.message : String(err)}`));
				controller.close();
			}
		},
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
