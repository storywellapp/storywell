import { one, randomToken, run } from './db.ts';

/** Seals words with a key this installation makes for itself the first time, one for each purpose. */
async function sealKey(db: D1Database, name: string): Promise<CryptoKey> {
	const read = () => one<{ value: string }>(db, 'SELECT value FROM setting WHERE key = ?', [name]);
	let row = await read();
	if (!row) {
		await run(db, 'INSERT INTO setting (key, value) VALUES (?, ?) ON CONFLICT(key) DO NOTHING', [name, randomToken()]);
		row = await read();
	}
	return crypto.subtle.importKey('raw', new TextEncoder().encode(row!.value), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
}

const hex = (bytes: ArrayBuffer) => [...new Uint8Array(bytes)].map((byte) => byte.toString(16).padStart(2, '0')).join('');

export const seal = async (db: D1Database, name: string, words: string): Promise<string> => hex(await crypto.subtle.sign('HMAC', await sealKey(db, name), new TextEncoder().encode(words)));

export async function sealHolds(db: D1Database, name: string, words: string, mark: string): Promise<boolean> {
	if (!/^[0-9a-f]{64}$/.test(mark)) return false;
	return crypto.subtle.verify('HMAC', await sealKey(db, name), Uint8Array.from(mark.match(/../g)!, (pair) => parseInt(pair, 16)), new TextEncoder().encode(words));
}
