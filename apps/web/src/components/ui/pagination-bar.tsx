import { ChevronLeft, ChevronRight } from 'lucide-react';

interface Props {
	page: number;
	total: number;
	pageSize: number;
	onChange: (p: number) => void;
}

export function PaginationBar({ page, total, pageSize, onChange }: Props) {
	const totalPages = Math.max(1, Math.ceil(total / pageSize));
	if (totalPages <= 1) return null;

	const start = (page - 1) * pageSize + 1;
	const end = Math.min(page * pageSize, total);

	return (
		<div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '10px 20px', borderTop: '1px solid #eef1e9', fontSize: 11, color: '#8b9486' }}>
			<span>{start}–{end} of {total}</span>
			<div style={{ display: 'flex', gap: 4 }}>
				<button
					onClick={() => onChange(page - 1)}
					disabled={page <= 1}
					style={{ display: 'flex', alignItems: 'center', padding: '4px 8px', border: '1px solid #dce2d8', borderRadius: 4, background: '#fff', cursor: page <= 1 ? 'not-allowed' : 'pointer', color: page <= 1 ? '#c0cbb8' : '#3a4a38', fontSize: 11 }}
				>
					<ChevronLeft size={13} /> Prev
				</button>
				{Array.from({ length: totalPages }, (_, i) => i + 1)
					.filter(p => p === 1 || p === totalPages || Math.abs(p - page) <= 1)
					.reduce<(number | '...')[]>((acc, p, i, arr) => {
						if (i > 0 && (p as number) - (arr[i - 1] as number) > 1) acc.push('...');
						acc.push(p);
						return acc;
					}, [])
					.map((p, i) =>
						p === '...' ? (
							<span key={`ellipsis-${i}`} style={{ padding: '4px 6px', color: '#8b9486' }}>…</span>
						) : (
							<button
								key={p}
								onClick={() => onChange(p as number)}
								style={{ padding: '4px 8px', border: '1px solid', borderColor: p === page ? '#33785c' : '#dce2d8', borderRadius: 4, background: p === page ? '#33785c' : '#fff', color: p === page ? '#fff' : '#3a4a38', cursor: 'pointer', fontSize: 11, fontWeight: p === page ? 700 : 400, minWidth: 28 }}
							>
								{p}
							</button>
						)
					)}
				<button
					onClick={() => onChange(page + 1)}
					disabled={page >= totalPages}
					style={{ display: 'flex', alignItems: 'center', padding: '4px 8px', border: '1px solid #dce2d8', borderRadius: 4, background: '#fff', cursor: page >= totalPages ? 'not-allowed' : 'pointer', color: page >= totalPages ? '#c0cbb8' : '#3a4a38', fontSize: 11 }}
				>
					Next <ChevronRight size={13} />
				</button>
			</div>
		</div>
	);
}
