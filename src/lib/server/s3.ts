import { sha256Hex } from './db.ts';

/**
 * The few calls a second home needs, in the S3 language that Backblaze, Wasabi,
 * Amazon, a Synology in the office and many others speak. Each request is signed
 * with the fingerprint of what it carries, so the storage company itself refuses
 * a file that did not arrive whole.
 */
export interface Store {
	endpoint: string;
	region: string;
	bucket: string;
	keyId: string;
	secret: string;
}

const EMPTY = 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855';
const text = new TextEncoder();
const hex = (bytes: ArrayBuffer) => [...new Uint8Array(bytes)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
const strict = (value: string) => encodeURIComponent(value).replace(/[!'()*]/g, (letter) => `%${letter.charCodeAt(0).toString(16).toUpperCase()}`);

async function sign(key: BufferSource, value: string): Promise<ArrayBuffer> {
	const imported = await crypto.subtle.importKey('raw', key, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
	return crypto.subtle.sign('HMAC', imported, text.encode(value));
}

/** Amazon's signature, version 4. The bucket goes in the path, which every one of these services accepts. */
export async function signed(store: Store, method: string, key: string, options: { sha256?: string; query?: Record<string, string>; headers?: Record<string, string>; now?: Date } = {}) {
	const now = options.now ?? new Date();
	const stamp = now.toISOString().replace(/[-:]|\.\d+/g, '');
	const day = stamp.slice(0, 8);
	const base = new URL(store.endpoint);
	const path = `${base.pathname.replace(/\/$/, '')}/${[store.bucket, ...key.split('/')].filter(Boolean).map(strict).join('/')}`;
	const query = Object.entries(options.query ?? {})
		.map(([name, value]) => `${strict(name)}=${strict(value)}`)
		.sort()
		.join('&');
	const sent: Record<string, string> = { ...options.headers, host: base.host, 'x-amz-content-sha256': options.sha256 ?? EMPTY, 'x-amz-date': stamp };
	const names = Object.keys(sent).map((name) => name.toLowerCase()).sort();
	const lower = Object.fromEntries(Object.entries(sent).map(([name, value]) => [name.toLowerCase(), value.trim()]));
	const canonical = [method, path, query, ...names.map((name) => `${name}:${lower[name]}`), '', names.join(';'), lower['x-amz-content-sha256']].join('\n');
	const scope = `${day}/${store.region}/s3/aws4_request`;
	let signing: ArrayBuffer = await sign(text.encode(`AWS4${store.secret}`), day);
	for (const part of [store.region, 's3', 'aws4_request']) signing = await sign(signing, part);
	const signature = hex(await sign(signing, ['AWS4-HMAC-SHA256', stamp, scope, await sha256Hex(canonical)].join('\n')));
	const { host: _host, ...headers } = lower;
	return {
		url: `${base.origin}${path}${query ? `?${query}` : ''}`,
		headers: { ...headers, authorization: `AWS4-HMAC-SHA256 Credential=${store.keyId}/${scope}, SignedHeaders=${names.join(';')}, Signature=${signature}` }
	};
}

export class StoreProblem extends Error {}
/** Cloudflare lets one run ask only so many questions. The rest waits for the next run. */
export class EnoughForNow extends Error {}

/** What the storage company said, in words for a person. */
async function explain(response: Response, doing: string): Promise<StoreProblem> {
	const body = (await response.text().catch(() => '')).slice(0, 2000);
	const code = /<Code>([^<]{1,80})<\/Code>/.exec(body)?.[1] ?? '';
	if (['InvalidAccessKeyId', 'SignatureDoesNotMatch', 'InvalidSignature'].includes(code)) return new StoreProblem('The storage company did not recognize the key. Check the key ID and the secret, and that nothing was cut off when they were copied.');
	if (code === 'NoSuchBucket') return new StoreProblem('There is no bucket with that name in this account, or it is in another region.');
	if (code === 'AccessDenied' || response.status === 403) return new StoreProblem('The key is right, and it is not allowed to do this. It needs to read, write and delete in this bucket.');
	if (['PermanentRedirect', 'AuthorizationHeaderMalformed', 'IllegalLocationConstraintException'].includes(code) || response.status === 301) return new StoreProblem('The bucket is in another region. Copy the address and the region from the bucket’s own page.');
	return new StoreProblem(`The storage company answered ${response.status}${code ? ` (${code})` : ''} while ${doing}.`);
}

async function call(store: Store, method: string, key: string, doing: string, options: Parameters<typeof signed>[3] & { body?: BodyInit; length?: number } = {}): Promise<Response> {
	const { url, headers } = await signed(store, method, key, options);
	try {
		return await fetch(url, {
			method,
			headers: options.length === undefined ? headers : { ...headers, 'content-length': String(options.length) },
			body: options.body,
			redirect: 'manual',
			...(options.body instanceof ReadableStream ? { duplex: 'half' } : {})
		} as RequestInit);
	} catch (problem) {
		if (/too many subrequests/i.test(String(problem))) throw new EnoughForNow();
		throw new StoreProblem(`The storage company could not be reached while ${doing}. Check the address.`);
	}
}

export async function putObject(store: Store, key: string, body: ReadableStream | string, about: { sha256: string; size: number; mime: string }): Promise<void> {
	// Workers send a stream in unknown pieces unless its length is fixed first, and S3 wants the length.
	const fixed = typeof body !== 'string' && typeof FixedLengthStream === 'function' ? body.pipeThrough(new FixedLengthStream(about.size)) : body;
	const response = await call(store, 'PUT', key, 'a file was being saved', { sha256: about.sha256, headers: { 'content-type': about.mime }, body: fixed, length: about.size });
	if (!response.ok) throw await explain(response, 'saving a file');
	await response.body?.cancel();
}

export async function getObject(store: Store, key: string): Promise<ReadableStream | null> {
	const response = await call(store, 'GET', key, 'a file was being read back');
	if (response.status === 404) return null;
	if (!response.ok) throw await explain(response, 'reading a file back');
	return response.body;
}

export async function removeObject(store: Store, key: string): Promise<void> {
	const response = await call(store, 'DELETE', key, 'an old file was being removed');
	if (!response.ok && response.status !== 404) throw await explain(response, 'removing an old file');
	await response.body?.cancel();
}

/** Writes a small file, reads it back and removes it, so that a wrong key is found out at once. */
export async function tryStore(store: Store, folder: string): Promise<void> {
	const words = `Storywell checked that it can keep a copy here on ${new Date().toISOString()}.\n`;
	const key = `${folder}storywell-check.txt`;
	await putObject(store, key, words, { sha256: await sha256Hex(words), size: text.encode(words).length, mime: 'text/plain' });
	const back = await getObject(store, key);
	if (!back || (await new Response(back).text()) !== words) throw new StoreProblem('A file was saved there and came back different. Do not rely on this storage.');
	await removeObject(store, key);
}
