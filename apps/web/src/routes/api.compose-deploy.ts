/**
 * Docker Compose deploy via SSE.
 *
 * POST /api/compose-deploy
 *   Body: multipart/form-data with fields:
 *     - yaml: the docker-compose.yml content (text)
 *     - hostId: (optional) host to deploy to
 *     - action: 'up' | 'down' | 'parse'
 *
 * Streams output lines as SSE:
 *   data: { type: 'line', text: '...' }
 *   data: { type: 'done', code: 0 }
 *   data: { type: 'error', message: '...' }
 *
 * 'parse' action returns the parsed services without deploying.
 */
import { readFormData, withApi, json } from '@/lib/api.server';
import { loadHosts } from '@/lib/hosts.server';
import { spawn } from 'node:child_process';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import yaml from 'js-yaml';

function parseComposeYaml(content: string): { services: string[]; networks: string[]; volumes: string[] } {
	try {
		const doc = yaml.load(content) as any;
		return {
			services: Object.keys(doc?.services ?? {}),
			networks: Object.keys(doc?.networks ?? {}),
			volumes: Object.keys(doc?.volumes ?? {}),
		};
	} catch {
		return { services: [], networks: [], volumes: [] };
	}
}

export const action = withApi(async ({ request }) => {
	const form = await readFormData(request);
	const yamlContent = form.get('yaml') as string;
	const hostId = (form.get('hostId') as string) || 'local';
	const action = (form.get('action') as string) || 'up';

	if (!yamlContent) {
		return json({ ok: false, error: 'yaml is required' }, { status: 422 });
	}

	// Parse-only: return service list without deploying
	if (action === 'parse') {
		const parsed = parseComposeYaml(yamlContent);
		return json({ ok: true, ...parsed });
	}

	// For non-local hosts, docker compose over SSH is complex — only support local for now
	const hosts = await loadHosts();
	const host = hosts.find(h => h.id === hostId) ?? hosts[0];
	if (host.type !== 'local') {
		return json({ ok: false, error: 'Compose deploy is currently only supported for local hosts. SSH/TCP host support coming soon.' }, { status: 422 });
	}

	// Write compose file to a temp directory
	let tmpDir = '';
	try {
		tmpDir = await mkdtemp(join(tmpdir(), 'harbor-compose-'));
		await writeFile(join(tmpDir, 'docker-compose.yml'), yamlContent, 'utf8');
	} catch (err) {
		return json({ ok: false, error: `Failed to write compose file: ${err instanceof Error ? err.message : String(err)}` }, { status: 500 });
	}

	const composeArgs = action === 'down'
		? ['compose', '-f', join(tmpDir, 'docker-compose.yml'), 'down']
		: ['compose', '-f', join(tmpDir, 'docker-compose.yml'), 'up', '-d', '--remove-orphans'];

	// Stream output via SSE
	const stream = new ReadableStream({
		start(controller) {
			const enc = (obj: unknown) => `data: ${JSON.stringify(obj)}\n\n`;

			const child = spawn('docker', composeArgs, {
				cwd: tmpDir,
				env: { ...process.env, DOCKER_BUILDKIT: '1' },
			});

			child.stdout.on('data', (chunk: Buffer) => {
				for (const line of chunk.toString().split('\n')) {
					if (line.trim()) controller.enqueue(enc({ type: 'line', text: line }));
				}
			});

			child.stderr.on('data', (chunk: Buffer) => {
				for (const line of chunk.toString().split('\n')) {
					if (line.trim()) controller.enqueue(enc({ type: 'line', text: line }));
				}
			});

			child.on('close', async (code) => {
				controller.enqueue(enc({ type: 'done', code: code ?? 0 }));
				controller.close();
				// Clean up temp dir
				try { await rm(tmpDir, { recursive: true }); } catch { /* ignore */ }
			});

			child.on('error', async (err) => {
				controller.enqueue(enc({ type: 'error', message: err.message }));
				controller.close();
				try { await rm(tmpDir, { recursive: true }); } catch { /* ignore */ }
			});

			// Abort on client disconnect
			request.signal?.addEventListener('abort', () => {
				child.kill();
				controller.close();
				rm(tmpDir, { recursive: true }).catch(() => {});
			});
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
});
