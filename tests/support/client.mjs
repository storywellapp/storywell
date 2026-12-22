// A small HTTP client that keeps cookies, so a test can act as one person.

import { Passkey } from './authenticator.mjs';

export const ORIGIN = process.env.STORYWELL_URL ?? 'http://localhost:8833';

/**
 * A test that runs a database command holds everything up while it waits, and on
 * a busy computer the server closes the idle connection meanwhile. Try once more.
 */
export async function fetch(...args) {
	try {
		return await globalThis.fetch(...args);
	} catch (error) {
		if (!['ECONNRESET', 'EPIPE', 'UND_ERR_SOCKET'].includes(error.cause?.code)) throw error;
		return globalThis.fetch(...args);
	}
}

export class Person {
	constructor(name) {
		this.name = name;
		this.cookies = new Map();
		this.passkey = new Passkey(ORIGIN);
	}

	headers(extra = {}) {
		const cookie = [...this.cookies].map(([key, value]) => `${key}=${value}`).join('; ');
		// sql() stops this process for a while, and a connection kept open over that is reset by the server.
		return { connection: 'close', ...(cookie ? { cookie } : {}), ...extra };
	}

	keep(response) {
		for (const line of response.headers.getSetCookie?.() ?? []) {
			const [pair] = line.split(';');
			const index = pair.indexOf('=');
			this.cookies.set(pair.slice(0, index), pair.slice(index + 1));
		}
		return response;
	}

	async get(path, headers = {}) {
		return this.keep(await fetch(ORIGIN + path, { headers: this.headers(headers), redirect: 'manual' }));
	}

	async text(path) {
		const response = await this.get(path);
		return { status: response.status, body: await response.text(), response };
	}

	async json(path, body) {
		const response = this.keep(
			await fetch(ORIGIN + path, {
				method: 'POST',
				headers: this.headers({ 'content-type': 'application/json', origin: ORIGIN }),
				body: JSON.stringify(body),
				redirect: 'manual'
			})
		);
		const data = await response.json().catch(() => ({}));
		return { status: response.status, data };
	}

	/** Submits a SvelteKit form action as a browser form would. */
	async form(path, fields = {}) {
		const body = new URLSearchParams();
		for (const [key, value] of Object.entries(fields)) {
			for (const part of Array.isArray(value) ? value : [value]) body.append(key, part);
		}
		const response = this.keep(
			await fetch(ORIGIN + path, {
				method: 'POST',
				headers: this.headers({
					'content-type': 'application/x-www-form-urlencoded',
					origin: ORIGIN,
					'x-sveltekit-action': 'true',
					accept: 'application/json'
				}),
				body,
				redirect: 'manual'
			})
		);
		const text = await response.text();
		let result = {};
		try {
			result = JSON.parse(text);
		} catch {
			result = { raw: text };
		}
		// SvelteKit encodes action results with devalue.
		if (typeof result.data === 'string') {
			try {
				result.value = decode(JSON.parse(result.data));
			} catch {
				result.value = null;
			}
		}
		return { status: response.status, type: result.type, value: result.value, result };
	}

	/** Opens a page in the Desk and presses its approve button, which names the version that was on the page. */
	async approve(page) {
		const { body } = await this.text(page);
		return this.form(`${page}?/approve`, { seen: body.match(/name="seen" value="(\d+)"/)?.[1] ?? '' });
	}

	async setup(archive, collection, more = {}) {
		const fields = { key: process.env.SETUP_KEY ?? 'local-setup-key', name: this.name, archive, collection, ...more };
		const first = await this.json('/auth/setup', { ...fields, step: 'options' });
		if (first.status !== 200) return first;
		return this.json('/auth/setup', {
			...fields,
			step: 'verify',
			challengeId: first.data.challengeId,
			response: this.passkey.register(first.data.options)
		});
	}

	async join(token) {
		const first = await this.json('/auth/join', { step: 'options', token, name: this.name });
		if (first.status !== 200) return first;
		return this.json('/auth/join', {
			step: 'verify',
			token,
			name: this.name,
			challengeId: first.data.challengeId,
			response: this.passkey.register(first.data.options)
		});
	}

	async signIn(purpose = 'signin') {
		const first = await this.json('/auth/signin', { step: 'options', purpose });
		if (first.status !== 200) return first;
		return this.json('/auth/signin', {
			step: 'verify',
			purpose,
			challengeId: first.data.challengeId,
			response: this.passkey.authenticate(first.data.options)
		});
	}
}

/** Decodes SvelteKit's devalue format for simple values. */
function decode(table) {
	const seen = new Map();
	const read = (index) => {
		if (index === -1) return undefined;
		if (index === -2) return null;
		if (index === -3) return NaN;
		if (seen.has(index)) return seen.get(index);
		const value = table[index];
		if (Array.isArray(value)) {
			const list = [];
			seen.set(index, list);
			for (const entry of value) list.push(read(entry));
			return list;
		}
		if (value && typeof value === 'object') {
			const object = {};
			seen.set(index, object);
			for (const [key, entry] of Object.entries(value)) object[key] = read(entry);
			return object;
		}
		seen.set(index, value);
		return value;
	};
	return read(0);
}

export const anonymous = () => new Person('Visitor');
