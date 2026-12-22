/**
 * Locks a small secret with this installation's setup key, which Cloudflare or
 * the server keeps apart from the database. Someone who gets a copy of the
 * database cannot open it.
 */
const text = new TextEncoder();

async function lock(env: Env, purpose: string): Promise<CryptoKey> {
	if (!env.SETUP_KEY) throw new Error('This installation has no setup key.');
	const base = await crypto.subtle.importKey('raw', text.encode(env.SETUP_KEY), 'HKDF', false, ['deriveKey']);
	return crypto.subtle.deriveKey({ name: 'HKDF', hash: 'SHA-256', salt: text.encode('storywell'), info: text.encode(purpose) }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}

const pack = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes));
const unpack = (value: string) => Uint8Array.from(atob(value), (letter) => letter.charCodeAt(0));

export async function closeBox(env: Env, purpose: string, secret: string): Promise<string> {
	const iv = crypto.getRandomValues(new Uint8Array(12));
	const closed = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await lock(env, purpose), text.encode(secret));
	return `${pack(iv)}.${pack(new Uint8Array(closed))}`;
}

/** Null when the setup key has changed since, or the box was tampered with. */
export async function openBox(env: Env, purpose: string, box: string): Promise<string | null> {
	try {
		const [iv, closed] = box.split('.').map(unpack);
		return new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, await lock(env, purpose), closed));
	} catch {
		return null;
	}
}
