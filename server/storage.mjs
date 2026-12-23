// Gives the app the same file storage interface it has on Cloudflare (R2), on
// top of an ordinary folder. Each file is written beside its final place,
// checked, and then moved, so a power cut never leaves half a file behind.

import { createHash, randomUUID } from 'node:crypto';
import { createReadStream, createWriteStream } from 'node:fs';
import { mkdir, open, readdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises';
import { dirname, join, sep } from 'node:path';
import { Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';

const toStream = (body) => {
	if (body === null || body === undefined) return Readable.from([]);
	if (body instanceof ReadableStream) return Readable.fromWeb(body);
	if (typeof body === 'string') return Readable.from([Buffer.from(body)]);
	if (body instanceof ArrayBuffer) return Readable.from([Buffer.from(body)]);
	if (ArrayBuffer.isView(body)) return Readable.from([Buffer.from(body.buffer, body.byteOffset, body.byteLength)]);
	if (body instanceof Blob) return Readable.fromWeb(body.stream());
	throw new TypeError('That cannot be stored.');
};

export function openStorage(root) {
	const incoming = join(root, 'incoming');

	/** Keys come from the app, and are checked here all the same. */
	const pathOf = (key) => {
		if (!/^[a-z0-9_-]+(\/[A-Za-z0-9_.-]+)*$/i.test(key) || key.split('/').includes('..')) throw new Error('That is not a file name.');
		return join(root, ...key.split('/'));
	};
	const typeOf = (key) => `${pathOf(key)}.type`;

	async function save(key, body, options = {}) {
		await mkdir(incoming, { recursive: true });
		const temporary = join(incoming, randomUUID());
		const hash = createHash('sha256');
		let size = 0;
		try {
			await pipeline(
				toStream(body),
				new Transform({
					transform(chunk, _encoding, done) {
						hash.update(chunk);
						size += chunk.length;
						done(null, chunk);
					}
				}),
				createWriteStream(temporary, { flush: true })
			);
			const found = hash.digest('hex');
			if (options.sha256 && options.sha256 !== found) throw new Error('The file does not match its fingerprint.');
			const path = pathOf(key);
			await mkdir(dirname(path), { recursive: true });
			if (options.httpMetadata?.contentType) await writeFile(typeOf(key), options.httpMetadata.contentType);
			await rename(temporary, path);
			return { key, size };
		} catch (error) {
			await rm(temporary, { force: true });
			throw error;
		}
	}

	async function head(key) {
		const found = await stat(pathOf(key)).catch(() => null);
		if (!found?.isFile()) return null;
		const contentType = await readFile(typeOf(key), 'utf8').catch(() => undefined);
		return { key, size: found.size, uploaded: found.mtime, httpMetadata: { contentType } };
	}

	async function get(key, { range } = {}) {
		const found = await head(key);
		if (!found) return null;
		const start = range?.offset ?? 0;
		const length = Math.max(0, Math.min(range?.length ?? found.size - start, found.size - start));
		let body;
		const read = async () => {
			const file = await open(pathOf(key));
			try {
				const bytes = Buffer.alloc(length);
				let filled = 0;
				while (filled < length) {
					const { bytesRead } = await file.read(bytes, filled, length - filled, start + filled);
					if (!bytesRead) break;
					filled += bytesRead;
				}
				return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + filled);
			} finally {
				await file.close();
			}
		};
		return {
			...found,
			get body() {
				if (!body) {
					const stream = length ? createReadStream(pathOf(key), { start, end: start + length - 1 }) : Readable.from([]);
					body = Readable.toWeb(stream);
				}
				return body;
			},
			arrayBuffer: read,
			text: async () => Buffer.from(await read()).toString('utf8'),
			json: async () => JSON.parse(Buffer.from(await read()).toString('utf8'))
		};
	}

	async function remove(keys) {
		for (const key of [keys].flat()) {
			await rm(pathOf(key), { force: true });
			await rm(typeOf(key), { force: true });
		}
	}

	/** A large file arrives in parts, which wait in a folder of their own. */
	function multipart(key, uploadId) {
		if (!/^[0-9a-f-]{36}$/.test(uploadId)) throw new Error('That is not an upload.');
		const folder = join(root, 'parts', uploadId);
		return {
			key,
			uploadId,
			async uploadPart(partNumber, body) {
				await mkdir(folder, { recursive: true });
				const path = join(folder, String(Number(partNumber)));
				await pipeline(toStream(body), createWriteStream(`${path}.new`, { flush: true }));
				await rename(`${path}.new`, path);
				return { partNumber, etag: String((await stat(path)).size) };
			},
			async complete(parts) {
				const files = [...parts].sort((a, b) => a.partNumber - b.partNumber).map((part) => join(folder, String(Number(part.partNumber))));
				async function* joined() {
					for (const file of files) yield* createReadStream(file);
				}
				const contentType = await readFile(join(folder, 'type'), 'utf8').catch(() => undefined);
				const done = await save(key, Readable.toWeb(Readable.from(joined())), { httpMetadata: { contentType } });
				await rm(folder, { recursive: true, force: true });
				return done;
			},
			abort: () => rm(folder, { recursive: true, force: true })
		};
	}

	return {
		put: save,
		head,
		get,
		delete: remove,
		async createMultipartUpload(key, options = {}) {
			const uploadId = randomUUID();
			await mkdir(join(root, 'parts', uploadId), { recursive: true });
			if (options.httpMetadata?.contentType) await writeFile(join(root, 'parts', uploadId, 'type'), options.httpMetadata.contentType);
			return multipart(key, uploadId);
		},
		resumeMultipartUpload: multipart,
		async list({ prefix = '', cursor, limit = 1000 } = {}) {
			const folder = pathOf(prefix.replace(/\/[^/]*$/, '') || 'blobs');
			const names = (await readdir(folder, { recursive: true, withFileTypes: true }).catch(() => []))
				.filter((entry) => entry.isFile() && !entry.name.endsWith('.type'))
				.map((entry) => join(entry.parentPath, entry.name).slice(root.length + 1).split(sep).join('/'))
				.filter((key) => key.startsWith(prefix) && (!cursor || key > cursor))
				.sort();
			const page = names.slice(0, limit);
			const objects = await Promise.all(page.map(async (key) => ({ key, size: (await stat(pathOf(key))).size })));
			return { objects, truncated: names.length > limit, cursor: page.at(-1) };
		}
	};
}
