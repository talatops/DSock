import { useState } from 'react';
import { Folder, FileText, ChevronRight, Download, ArrowLeft, Loader2, AlertTriangle, HardDrive, Eye, X, Copy, CheckCircle } from 'lucide-react';

type FileEntry = {
	name: string;
	path: string;
	type: 'file' | 'dir' | 'link';
	size: number;
	modified: string;
};

// Detect if a file is likely binary by extension
const BINARY_EXTENSIONS = new Set([
	'png','jpg','jpeg','gif','webp','svg','ico','bmp','tiff',
	'pdf','zip','tar','gz','bz2','xz','7z','rar',
	'db','sqlite','sqlite3','bin','exe','so','dll','dylib',
	'mp4','mp3','wav','ogg','avi','mkv','mov',
]);

function isBinary(name: string): boolean {
	const ext = name.split('.').pop()?.toLowerCase() ?? '';
	return BINARY_EXTENSIONS.has(ext);
}

function isImage(name: string): boolean {
	return ['png','jpg','jpeg','gif','webp','svg','ico','bmp'].includes(name.split('.').pop()?.toLowerCase() ?? '');
}

function fmt(bytes: number): string {
	if (bytes < 1024) return `${bytes} B`;
	if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
	return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

function detectLanguage(name: string): string {
	const ext = name.split('.').pop()?.toLowerCase() ?? '';
	const map: Record<string, string> = {
		js: 'javascript', ts: 'typescript', jsx: 'javascript', tsx: 'typescript',
		py: 'python', rb: 'ruby', go: 'go', rs: 'rust', java: 'java',
		sh: 'bash', bash: 'bash', zsh: 'bash',
		json: 'json', yaml: 'yaml', yml: 'yaml', toml: 'toml',
		html: 'html', css: 'css', scss: 'scss',
		sql: 'sql', md: 'markdown', txt: 'text',
		env: 'bash', conf: 'text', cfg: 'text', ini: 'ini',
		xml: 'xml', csv: 'text', log: 'text',
		dockerfile: 'dockerfile', makefile: 'makefile',
	};
	return map[ext] ?? 'text';
}

// ─── File viewer modal ────────────────────────────────────────────────────────

function FileViewerModal({
	fileName,
	content,
	loading,
	error,
	onClose,
	onDownload,
}: {
	fileName: string;
	content: string;
	loading: boolean;
	error: string;
	onClose: () => void;
	onDownload: () => void;
}) {
	const [copied, setCopied] = useState(false);

	const copy = async () => {
		await navigator.clipboard.writeText(content);
		setCopied(true);
		setTimeout(() => setCopied(false), 2000);
	};

	return (
		<div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', zIndex: 300, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24 }}>
			<div style={{ background: '#fff', border: '1px solid #dce4d6', borderRadius: 8, width: '100%', maxWidth: 860, maxHeight: '85vh', display: 'flex', flexDirection: 'column', boxShadow: '0 12px 48px rgba(0,0,0,0.18)' }}>
				{/* Header */}
				<div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '12px 16px', borderBottom: '1px solid #eef1e9', flexShrink: 0 }}>
					<FileText size={15} color="#6a8560" />
					<span style={{ fontWeight: 700, fontSize: 13, color: '#2a3a28', flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
						{fileName}
					</span>
					<div style={{ display: 'flex', gap: 6 }}>
						{!loading && !error && content && (
							<>
								<button className="button" style={{ padding: '4px 10px', fontSize: 11 }} onClick={copy}>
									{copied ? <><CheckCircle size={12} /> Copied</> : <><Copy size={12} /> Copy</>}
								</button>
								<button className="button" style={{ padding: '4px 10px', fontSize: 11 }} onClick={onDownload}>
									<Download size={12} /> Download
								</button>
							</>
						)}
						<button onClick={onClose} style={{ background: 'none', border: '1px solid #dce4d6', borderRadius: 5, cursor: 'pointer', color: '#6c7c68', padding: '4px 8px', display: 'flex', alignItems: 'center' }}>
							<X size={14} />
						</button>
					</div>
				</div>

				{/* Content */}
				<div style={{ flex: 1, overflow: 'auto', minHeight: 0 }}>
					{loading ? (
						<div style={{ padding: 32, display: 'flex', alignItems: 'center', gap: 10, color: '#8b9486' }}>
							<Loader2 size={16} className="animate-spin" /> Loading file…
						</div>
					) : error ? (
						<div style={{ padding: 20, display: 'flex', alignItems: 'center', gap: 8, color: '#8c4a28', fontSize: 13 }}>
							<AlertTriangle size={14} /> {error}
						</div>
					) : isImage(fileName) ? (
						<div style={{ padding: 20, display: 'flex', justifyContent: 'center' }}>
							<img
								src={`data:image/${fileName.split('.').pop()};base64,${btoa(content)}`}
								alt={fileName}
								style={{ maxWidth: '100%', maxHeight: 500, borderRadius: 4, border: '1px solid #eef1e9' }}
							/>
						</div>
					) : (
						<pre style={{
							margin: 0,
							padding: '14px 18px',
							fontFamily: '"Cascadia Code","JetBrains Mono","Fira Code",Menlo,monospace',
							fontSize: 12,
							lineHeight: 1.65,
							color: '#2a3a28',
							background: '#f8faf5',
							overflow: 'auto',
							whiteSpace: 'pre-wrap',
							wordBreak: 'break-all',
							minHeight: 200,
						}}>
							{content || <span style={{ color: '#8b9486' }}>(empty file)</span>}
						</pre>
					)}
				</div>

				{/* Footer */}
				{!loading && !error && (
					<div style={{ padding: '8px 16px', borderTop: '1px solid #eef1e9', fontSize: 11, color: '#8b9486', flexShrink: 0 }}>
						{content.split('\n').length} lines · {fmt(new Blob([content]).size)} · {detectLanguage(fileName)}
					</div>
				)}
			</div>
		</div>
	);
}

// ─── Main browser ─────────────────────────────────────────────────────────────

interface Props {
	volumeName: string;
	hostId: string;
	onClose: () => void;
}

export function VolumeBrowser({ volumeName, hostId, onClose }: Props) {
	const [entries, setEntries] = useState<FileEntry[]>([]);
	const [currentPath, setCurrentPath] = useState('/');
	const [loading, setLoading] = useState(false);
	const [error, setError] = useState('');
	const [loaded, setLoaded] = useState(false);

	// File viewer state
	const [viewingFile, setViewingFile] = useState<{ name: string; path: string } | null>(null);
	const [fileContent, setFileContent] = useState('');
	const [fileLoading, setFileLoading] = useState(false);
	const [fileError, setFileError] = useState('');

	// Download state
	const [downloading, setDownloading] = useState<string | null>(null);

	const browse = async (path = '/') => {
		setLoading(true);
		setError('');
		try {
			const res = await fetch('/api/volume-files', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ hostId, volumeName, path: path === '/' ? '' : path }),
			}).then(r => r.json());

			if (res.ok) {
				setEntries(res.entries ?? []);
				setCurrentPath(path);
				setLoaded(true);
			} else {
				setError(res.error ?? 'Failed to list files');
			}
		} catch {
			setError('Network error');
		} finally {
			setLoading(false);
		}
	};

	const viewFile = async (entry: FileEntry) => {
		if (isBinary(entry.name)) {
			// For binary files, trigger download directly
			downloadFile(entry.path, entry.name);
			return;
		}
		setViewingFile({ name: entry.name, path: entry.path });
		setFileContent('');
		setFileError('');
		setFileLoading(true);

		try {
			const res = await fetch('/api/volume-files', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ hostId, volumeName, action: 'download', filePath: entry.path }),
			});
			if (!res.ok) { setFileError('Failed to load file'); return; }
			const text = await res.text();
			setFileContent(text);
		} catch {
			setFileError('Failed to load file content');
		} finally {
			setFileLoading(false);
		}
	};

	const downloadFile = async (filePath: string, name: string) => {
		setDownloading(filePath);
		try {
			const res = await fetch('/api/volume-files', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ hostId, volumeName, action: 'download', filePath }),
			});
			if (!res.ok) { setError('Download failed'); return; }
			const blob = await res.blob();
			const url = URL.createObjectURL(blob);
			const a = document.createElement('a');
			a.href = url; a.download = name; a.click();
			URL.revokeObjectURL(url);
		} catch {
			setError('Download failed');
		} finally {
			setDownloading(null);
		}
	};

	const navigateUp = () => {
		if (currentPath === '/') return;
		const parts = currentPath.split('/').filter(Boolean);
		parts.pop();
		browse(parts.length === 0 ? '/' : '/' + parts.join('/'));
	};

	const breadcrumbs = currentPath === '/'
		? [{ label: volumeName, path: '/' }]
		: [
			{ label: volumeName, path: '/' },
			...currentPath.split('/').filter(Boolean).map((part, i, arr) => ({
				label: part,
				path: '/' + arr.slice(0, i + 1).join('/'),
			})),
		];

	return (
		<>
			{/* File viewer modal */}
			{viewingFile && (
				<FileViewerModal
					fileName={viewingFile.name}
					content={fileContent}
					loading={fileLoading}
					error={fileError}
					onClose={() => { setViewingFile(null); setFileContent(''); setFileError(''); }}
					onDownload={() => downloadFile(viewingFile.path, viewingFile.name)}
				/>
			)}

			<section className="panel">
				<div className="panel-heading">
					<div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
						<button className="button" onClick={onClose}><ArrowLeft size={13} /> Back</button>
						<HardDrive size={16} color="#6a8560" />
						<div>
							<h2 style={{ margin: 0 }}>Volume Browser</h2>
							<p style={{ fontSize: 11, color: '#8b9486', margin: '2px 0 0' }}>{volumeName}</p>
						</div>
					</div>
					{!loaded && (
						<button className="button primary" onClick={() => browse('/')} disabled={loading}>
							{loading ? <Loader2 size={13} className="animate-spin" /> : <Folder size={13} />}
							Browse files
						</button>
					)}
				</div>

				{error && (
					<div style={{ display: 'flex', alignItems: 'flex-start', gap: 8, padding: '10px 20px', background: '#fdf4ee', borderBottom: '1px solid #f0d8c0', fontSize: 12, color: '#8c4a28', whiteSpace: 'pre-line' }}>
						<AlertTriangle size={14} style={{ marginTop: 1, flexShrink: 0 }} />{error}
					</div>
				)}

				{loaded && (
					<>
						{/* Breadcrumb */}
						<div style={{ display: 'flex', alignItems: 'center', gap: 4, padding: '8px 20px', background: '#f8faf5', borderBottom: '1px solid #eef1e9', fontSize: 12, flexWrap: 'wrap' }}>
							{breadcrumbs.map((b, i) => (
								<span key={b.path} style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
									{i > 0 && <ChevronRight size={12} color="#c0cbb8" />}
									<button onClick={() => browse(b.path)}
										style={{ background: 'none', border: 'none', cursor: 'pointer', color: i === breadcrumbs.length - 1 ? '#3e5035' : '#6a8560', fontWeight: i === breadcrumbs.length - 1 ? 700 : 400, fontSize: 12, padding: '1px 3px', borderRadius: 3 }}>
										{b.label}
									</button>
								</span>
							))}
							{currentPath !== '/' && (
								<button onClick={navigateUp} style={{ marginLeft: 'auto', background: 'none', border: '1px solid #dce4d6', borderRadius: 4, cursor: 'pointer', color: '#6a8560', fontSize: 11, padding: '2px 8px' }}>
									↑ Up
								</button>
							)}
						</div>

						{loading ? (
							<div style={{ padding: 24, display: 'flex', alignItems: 'center', gap: 10, color: '#8b9486' }}>
								<Loader2 size={16} className="animate-spin" /> Loading…
							</div>
						) : entries.length === 0 ? (
							<p style={{ padding: '16px 20px', color: '#8b9486', fontSize: 13 }}>This directory is empty.</p>
						) : (
							<div className="table-scroll">
								<table>
									<thead>
										<tr><th>Name</th><th>Type</th><th>Size</th><th>Modified</th><th style={{ width: 120 }} /></tr>
									</thead>
									<tbody>
										{entries.map(e => (
											<tr key={e.path} style={{ cursor: e.type === 'dir' ? 'pointer' : 'default' }}>
												<td onClick={() => e.type === 'dir' ? browse(e.path) : viewFile(e)}>
													<span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
														{e.type === 'dir'
															? <Folder size={15} color="#c0a040" />
															: <FileText size={15} color="#6a8560" />
														}
														<span style={{ fontSize: 12, color: e.type === 'dir' ? '#8c6a28' : '#3e5035', fontWeight: e.type === 'dir' ? 600 : 400 }}>
															{e.name}
														</span>
													</span>
												</td>
												<td style={{ fontSize: 11, color: '#8b9486' }}>{e.type}</td>
												<td style={{ fontSize: 11, color: '#8b9486' }}>{e.type === 'file' ? fmt(e.size) : '—'}</td>
												<td style={{ fontSize: 11, color: '#8b9486' }}>{e.modified}</td>
												<td>
													{e.type === 'file' && (
														<div style={{ display: 'flex', gap: 4 }}>
															<button
																className="button"
																style={{ padding: '2px 8px', fontSize: 11 }}
																title={isBinary(e.name) ? 'Download (binary)' : 'View file'}
																onClick={() => viewFile(e)}
															>
																<Eye size={11} />
															</button>
															<button
																className="button"
																style={{ padding: '2px 8px', fontSize: 11 }}
																title="Download"
																disabled={downloading === e.path}
																onClick={() => downloadFile(e.path, e.name)}
															>
																{downloading === e.path
																	? <Loader2 size={11} className="animate-spin" />
																	: <Download size={11} />
																}
															</button>
														</div>
													)}
												</td>
											</tr>
										))}
									</tbody>
								</table>
							</div>
						)}

						<div className="table-footer">
							{entries.length} item{entries.length !== 1 ? 's' : ''}
							<span style={{ fontSize: 11, color: '#8b9486' }}>
								Click a file to view · 👁 view · ↓ download
							</span>
						</div>
					</>
				)}
			</section>
		</>
	);
}
