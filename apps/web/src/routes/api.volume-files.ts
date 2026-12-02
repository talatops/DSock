/**
 * Volume file browser.
 *
 * Uses busybox/alpine to list files inside a Docker volume.
 * Compatible with busybox find (no -printf needed).
 */
import { json, readJsonBody, withApi } from '@/lib/api.server';
import { withDocker } from '@/lib/with-docker.server';

type FileEntry = {
	name: string;
	path: string;
	type: 'file' | 'dir' | 'link';
	size: number;
	modified: string;
};

async function getOrPullImage(docker: import('dockerode').default): Promise<string> {
	const localImages = await docker.listImages();
	const localTags = new Set(localImages.flatMap((i: any) => i.RepoTags ?? []));

	// Prefer already-pulled images
	for (const img of ['busybox:latest', 'alpine:latest', 'alpine:3']) {
		if (localTags.has(img)) return img;
	}

	// Pull busybox — smallest image ~1.4MB
	await new Promise<void>((resolve, reject) => {
		docker.pull('busybox:latest', (err: Error | null, stream: any) => {
			if (err) return reject(err);
			docker.modem.followProgress(stream, (err: Error | null) => {
				if (err) reject(err); else resolve();
			});
		});
	});
	return 'busybox:latest';
}

async function runContainer(
	docker: import('dockerode').default,
	image: string,
	volumeName: string,
	cmd: string[],
): Promise<string> {
	const container = await docker.createContainer({
		Image: image,
		Cmd: cmd,
		HostConfig: {
			Binds: [`${volumeName}:/data:ro`],
			AutoRemove: false,
		},
		NetworkDisabled: true,
	});

	try {
		await container.start();
		await container.wait();

		const logStream = await container.logs({ stdout: true, stderr: false, follow: false });
		const buffer = Buffer.isBuffer(logStream) ? logStream : Buffer.from(String(logStream));

		// Demux Docker multiplexed stream
		const chunks: string[] = [];
		let offset = 0;
		while (offset + 8 <= buffer.length) {
			const frameSize = buffer.readUInt32BE(offset + 4);
			if (offset + 8 + frameSize > buffer.length) break;
			chunks.push(buffer.subarray(offset + 8, offset + 8 + frameSize).toString('utf8'));
			offset += 8 + frameSize;
		}
		return chunks.length > 0 ? chunks.join('') : buffer.toString('utf8');
	} finally {
		await container.remove({ force: true }).catch(() => {});
	}
}

/**
 * Uses a shell script compatible with busybox sh:
 *   find <path> -maxdepth 1 | while read f; do
 *     type=$([ -d "$f" ] && echo d || [ -L "$f" ] && echo l || echo f)
 *     size=$(stat -c%s "$f" 2>/dev/null || echo 0)
 *     mtime=$(stat -c%y "$f" 2>/dev/null | cut -c1-16 || echo "unknown")
 *     echo "$type|$size|$mtime|$f"
 *   done
 */
function buildListScript(basePath: string, maxDepth: number): string {
	return `
find "${basePath}" -maxdepth ${maxDepth} | while IFS= read -r f; do
  [ "$f" = "${basePath}" ] && continue
  if [ -d "$f" ]; then t=d
  elif [ -L "$f" ]; then t=l
  else t=f; fi
  size=$(stat -c%s "$f" 2>/dev/null || echo 0)
  mtime=$(stat -c%y "$f" 2>/dev/null | cut -c1-16 2>/dev/null || echo "unknown")
  echo "$t|$size|$mtime|$f"
done
`.trim();
}

function parseOutput(output: string): FileEntry[] {
	const entries: FileEntry[] = [];
	for (const line of output.split('\n')) {
		const trimmed = line.trim();
		if (!trimmed) continue;
		// format: type|size|mtime|/data/path
		const firstPipe = trimmed.indexOf('|');
		const secondPipe = trimmed.indexOf('|', firstPipe + 1);
		const thirdPipe = trimmed.indexOf('|', secondPipe + 1);
		if (firstPipe < 0 || secondPipe < 0 || thirdPipe < 0) continue;

		const typeChar = trimmed.slice(0, firstPipe);
		const size = parseInt(trimmed.slice(firstPipe + 1, secondPipe)) || 0;
		const modified = trimmed.slice(secondPipe + 1, thirdPipe).trim();
		const fullPath = trimmed.slice(thirdPipe + 1);
		const relativePath = fullPath.replace(/^\/data\/?/, '') || '/';
		if (!relativePath || relativePath === '/') continue;

		entries.push({
			name: relativePath.split('/').filter(Boolean).pop() ?? relativePath,
			path: relativePath,
			type: typeChar === 'd' ? 'dir' : typeChar === 'l' ? 'link' : 'file',
			size,
			modified,
		});
	}
	return entries.sort((a, b) => {
		if (a.type === 'dir' && b.type !== 'dir') return -1;
		if (a.type !== 'dir' && b.type === 'dir') return 1;
		return a.name.localeCompare(b.name);
	});
}

export const action = withApi(async ({ request }) => {
	const body = await readJsonBody<{
		hostId?: string;
		volumeName?: string;
		path?: string;
		action?: 'list' | 'download';
		filePath?: string;
	}>(request);

	if (!body.volumeName) {
		return json({ ok: false, error: 'volumeName is required' }, { status: 422 });
	}

	const basePath = body.path ? `/data/${body.path.replace(/^\/+/, '')}` : '/data';
	const maxDepth = body.path ? 1 : 2;

	try {
		return await withDocker(body.hostId, async docker => {
			const image = await getOrPullImage(docker);

			if (body.action === 'download' && body.filePath) {
				const filePath = `/data/${body.filePath.replace(/^\/+/, '')}`;
				const content = await runContainer(docker, image, body.volumeName!, ['cat', filePath]);
				const filename = body.filePath.split('/').pop() || 'file';
				return new Response(content, {
					headers: {
						'Content-Type': 'application/octet-stream',
						'Content-Disposition': `attachment; filename="${filename}"`,
						'Cache-Control': 'no-store',
					},
				});
			}

			// List files using shell script
			const script = buildListScript(basePath, maxDepth);
			const output = await runContainer(docker, image, body.volumeName!, ['sh', '-c', script]);
			const entries = parseOutput(output);
			return json({ ok: true, entries, path: body.path || '/' });
		});
	} catch (err) {
		return json({
			ok: false,
			error: err instanceof Error ? err.message : String(err),
		});
	}
});
