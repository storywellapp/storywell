import type { Copy, Row } from './tables.ts';

/** Asks an archive for a copy, list by list. `get` reads one address and gives back what it says. */
export async function readCopy(get: <T>(path: string) => Promise<T>, scope: Copy['scope'], onList?: (list: string) => void): Promise<Copy> {
	if (scope === 'public') {
		for (;;) {
			// The archive looks inside new files first, some at a time.
			const answer = await get<Copy | { waiting: number }>('/api/export/public');
			if (!('waiting' in answer)) return answer as Copy;
		}
	}
	const { lists, ...copy } = await get<Copy & { lists: string[] }>('/api/export/start');
	for (const list of lists) {
		onList?.(list);
		const rows: Row[] = [];
		for (let after: number | null = -1; after !== null; ) {
			const page: { rows: Row[]; next: number | null } = await get(`/api/export/part?list=${list}&after=${after}`);
			rows.push(...page.rows);
			after = page.next;
		}
		copy[list] = rows;
	}
	return copy as Copy;
}
