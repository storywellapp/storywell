type Param = string | number | null | ArrayBuffer;

export function stmt(db: D1Database, sql: string, params: Param[] = []) {
	return db.prepare(sql).bind(...params);
}

export async function all<T>(db: D1Database, sql: string, params: Param[] = []): Promise<T[]> {
	const { results } = await stmt(db, sql, params).all<T>();
	return results;
}

export async function one<T>(db: D1Database, sql: string, params: Param[] = []): Promise<T | null> {
	return (await stmt(db, sql, params).first<T>()) ?? null;
}

export async function run(db: D1Database, sql: string, params: Param[] = []) {
	return stmt(db, sql, params).run();
}

const ALPHABET = '0123456789abcdefghjkmnpqrstvwxyz';

/** Sortable id: 10 characters of time, then 12 of randomness. */
export function newId(): string {
	let time = Date.now();
	let head = '';
	for (let i = 0; i < 10; i++) {
		head = ALPHABET[time % 32] + head;
		time = Math.floor(time / 32);
	}
	const bytes = crypto.getRandomValues(new Uint8Array(12));
	let tail = '';
	for (const byte of bytes) tail += ALPHABET[byte % 32];
	return head + tail;
}

export function randomToken(bytes = 32): string {
	const raw = crypto.getRandomValues(new Uint8Array(bytes));
	return btoa(String.fromCharCode(...raw))
		.replaceAll('+', '-')
		.replaceAll('/', '_')
		.replaceAll('=', '');
}

export async function sha256Hex(input: string | ArrayBuffer | Uint8Array): Promise<string> {
	const data = typeof input === 'string' ? new TextEncoder().encode(input) : input;
	const digest = await crypto.subtle.digest('SHA-256', data as BufferSource);
	return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** Builds `?, ?, ?`. An empty list matches nothing rather than erroring. */
export function placeholders(values: unknown[]): string {
	return values.length === 0 ? 'NULL' : values.map(() => '?').join(', ');
}
