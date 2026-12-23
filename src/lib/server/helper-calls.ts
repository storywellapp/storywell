import type { Answers, Questions } from '../shared/decisions.ts';
import { SERVICES } from '../shared/helpers.ts';
import { NUMBERS, toBytes } from '../shared/meaning.ts';

/**
 * The one place that sends a picture or a text to a model that reads. A model in
 * the organization's own Cloudflare account, a service it has a key for, or a
 * program on its own computer.
 * Only the instruction and the picture or text go out, and only text comes back.
 *
 * Checked in December 2026:
 * - Workers AI: https://developers.cloudflare.com/workers-ai/models/
 * - Anthropic: https://platform.claude.com/docs/en/api/messages
 * - The OpenAI format: https://developers.openai.com/api/docs/guides/images-vision
 * - Picking an answer: https://developers.cloudflare.com/workers-ai/models/clef-flash/
 *   and https://github.com/ggml-org/llama.cpp/blob/master/tools/server/README.md
 */
export const CLOUDFLARE_MODEL = '@cf/thinkingmachines/inkling-2-small';
export const CLOUDFLARE_SECOND = '@cf/deepseek-ai/deepseek-v4.1-flash-1214';
/** Picks answers and writes nothing. */
export const CLOUDFLARE_DECIDER = '@cf/cloudflare/clef-flash';

const PATIENCE = 120_000;
const LONGEST_ANSWER = 1024 * 1024;

export type Trouble = 'missing' | 'used_up' | 'busy' | 'key' | 'address' | 'model' | 'declined' | 'short' | 'strange' | 'room';

export class HelpError extends Error {
	trouble: Trouble;
	constructor(trouble: Trouble, cause?: unknown) {
		super(trouble, { cause });
		this.trouble = trouble;
	}
	/** The service did the work, so it counts, even though the answer is no use. */
	get counts() {
		return ['declined', 'short', 'strange'].includes(this.trouble);
	}
}

export interface Ask {
	words: string;
	/** A JPEG. */
	picture?: Uint8Array;
	/** The JSON schema of the answer, when it is not plain text. */
	shape?: object;
	/** The longest answer there may be, in tokens, where the usual is too short. */
	room?: number;
}

export interface Service {
	company: string;
	address: string;
	model: string;
	key: string;
}

const base64 = (bytes: Uint8Array) => Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength).toString('base64');
const dataUrl = (picture: Uint8Array) => `data:image/jpeg;base64,${base64(picture)}`;
const jsonShape = (shape: object) => ({ response_format: { type: 'json_schema', json_schema: { name: 'found', strict: true, schema: shape } } });

interface Chat {
	choices?: { finish_reason?: string; message?: { content?: unknown; refusal?: unknown } }[];
}

function fromChat(answer: Chat): string {
	const choice = answer?.choices?.[0];
	const words = choice?.message?.content;
	if (choice?.message?.refusal || choice?.finish_reason === 'content_filter') throw new HelpError('declined');
	if (choice?.finish_reason === 'length') throw new HelpError('short');
	if (typeof words !== 'string' || !words.trim() || (choice?.finish_reason && choice.finish_reason !== 'stop')) throw new HelpError('strange');
	return words;
}

/** Runs a model in the organization's own Cloudflare account. */
async function runCloudflare(env: Env, model: string, input: Record<string, unknown>): Promise<unknown> {
	if (!env.AI) throw new HelpError('missing');
	try {
		return await (env.AI as unknown as { run(model: string, input: object): Promise<unknown> }).run(model, input);
	} catch (error) {
		const words = String((error as Error)?.message ?? error);
		if (/run remotely/i.test(words)) throw new HelpError('missing', error);
		if (/neuron|4006|daily free/i.test(words)) throw new HelpError('used_up', error);
		throw new HelpError('busy', error);
	}
}

export async function askCloudflare(env: Env, model: string, ask: Ask): Promise<string> {
	return fromChat(
		(await runCloudflare(env, model, {
			messages: [{ role: 'user', content: ask.picture ? [{ type: 'text', text: ask.words }, { type: 'image_url', image_url: { url: dataUrl(ask.picture) } }] : ask.words }],
			max_completion_tokens: ask.room ?? 3000,
			temperature: 0,
			chat_template_kwargs: { enable_thinking: false },
			...(ask.shape ? jsonShape(ask.shape) : {})
		})) as Chat
	);
}

// ---------------------------------------------------------- search by meaning

/** Checked in December 2026: https://developers.cloudflare.com/workers-ai/models/embeddinggemma-2/ */
export const MEANING_MODEL = '@cf/google/embeddinggemma-2';

/** Texts or pictures in, and for each of them 256 small numbers out. */
export async function readMeaning(env: Env, ask: { words: string[] } | { pictures: { mime: string; bytes: Uint8Array }[] }): Promise<Int8Array[]> {
	const count = 'words' in ask ? ask.words.length : ask.pictures.length;
	let lists: ArrayLike<number>[];
	if (env.MEANING) {
		if (!('words' in ask)) throw new HelpError('model');
		lists = await env.MEANING.read(ask.words).catch((error) => {
			throw new HelpError('busy', error);
		});
	} else {
		const answer = (await runCloudflare(env, MEANING_MODEL, {
			...('words' in ask
				? { input: ask.words }
				: { messages: ask.pictures.map(({ mime, bytes }) => [{ role: 'user', content: [{ type: 'image_url', image_url: { url: `data:${mime};base64,${base64(bytes)}` } }] }]) }),
			dimensions: NUMBERS,
			encoding_format: 'base64'
		})) as { data?: { embedding?: unknown }[] };
		lists = (answer?.data ?? []).map(({ embedding }) => (typeof embedding === 'string' ? new Float32Array(Uint8Array.from(Buffer.from(embedding, 'base64')).buffer) : ((embedding ?? []) as number[])));
	}
	try {
		if (lists.length !== count) throw new Error('Some answers are missing.');
		return lists.map(toBytes);
	} catch (error) {
		throw new HelpError('strange', error);
	}
}

/** Reads an answer to its end, and gives up on one that does not end. */
async function wholeAnswer(response: Response): Promise<string> {
	const reader = response.body?.getReader();
	const letters = new TextDecoder();
	let text = '';
	let size = 0;
	for (;;) {
		const part = await reader?.read();
		if (!part || part.done) return text + letters.decode();
		size += part.value.byteLength;
		if (size > LONGEST_ANSWER) {
			await reader?.cancel();
			throw new HelpError('strange');
		}
		text += letters.decode(part.value, { stream: true });
	}
}

/** These older models refuse to be told how hard to think. */
const NO_EFFORT = /claude-(3|haiku-4|sonnet-4-[25]|sonnet-4-0|opus-4-[01])/;

function anthropicRequest(service: Service, ask: Ask) {
	const picture = ask.picture && { type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: base64(ask.picture) } };
	const settings = {
		...(NO_EFFORT.test(service.model) ? {} : { effort: 'low' }),
		...(ask.shape ? { format: { type: 'json_schema', schema: ask.shape } } : {})
	};
	return {
		url: `${service.address}/messages`,
		headers: { 'x-api-key': service.key, 'anthropic-version': '2026-10-21' },
		body: {
			model: service.model,
			max_tokens: 8000,
			messages: [{ role: 'user', content: [...(picture ? [picture] : []), { type: 'text', text: ask.words }] }],
			...(Object.keys(settings).length ? { output_config: settings } : {})
		}
	};
}

function fromAnthropic(answer: { stop_reason?: string; content?: { type: string; text?: string }[] }): string {
	if (answer.stop_reason === 'refusal') throw new HelpError('declined');
	if (answer.stop_reason === 'max_tokens') throw new HelpError('short');
	const words = Array.isArray(answer.content) ? answer.content.filter((part) => part?.type === 'text').map((part) => part.text ?? '').join('') : '';
	if (answer.stop_reason !== 'end_turn' || !words.trim()) throw new HelpError('strange');
	return words;
}

function openRequest(service: Service, ask: Ask) {
	const openai = service.company === 'openai';
	const picture = ask.picture && { type: 'image_url', image_url: { url: dataUrl(ask.picture), ...(openai ? { detail: 'high' } : {}) } };
	return {
		url: `${service.address}/chat/completions`,
		headers: { ...(service.key ? { Authorization: `Bearer ${service.key}` } : {}) },
		body: {
			model: service.model,
			// The older name is the one that programs on a computer of your own know.
			[service.company === 'other' ? 'max_tokens' : 'max_completion_tokens']: 8000,
			messages: [{ role: 'user', content: picture ? [{ type: 'text', text: ask.words }, picture] : ask.words }],
			...(ask.shape ? jsonShape(ask.shape) : {})
		}
	};
}

/** A redirect is not followed, because the key or the text would go along. */
async function post(url: string, headers: Record<string, string>, body: object, fetcher: typeof fetch): Promise<{ response: Response; text: string }> {
	try {
		const response = await fetcher(url, {
			method: 'POST',
			headers: { 'Content-Type': 'application/json', ...headers },
			body: JSON.stringify(body),
			redirect: 'manual',
			signal: AbortSignal.timeout(PATIENCE)
		});
		return { response, text: await wholeAnswer(response) };
	} catch (error) {
		throw error instanceof HelpError ? error : new HelpError('busy', error);
	}
}

/**
 * Nothing from a refusal is passed on, because some services repeat part of the
 * key in it.
 */
export async function askService(service: Service, ask: Ask, fetcher: typeof fetch = fetch): Promise<string> {
	const anthropic = service.company === 'anthropic';
	const { url, headers, body } = anthropic ? anthropicRequest(service, ask) : openRequest(service, ask);
	const { response, text } = await post(url, headers as Record<string, string>, body, fetcher);
	if (!response.ok) {
		if (/credit|quota|billing/i.test(text) && response.status < 500) throw new HelpError('used_up');
		// Google answers 400 to a wrong key, and Anthropic to one that belongs to no workspace.
		if ([401, 403].includes(response.status) || (response.status === 400 && /valid api key|api key not valid|not scoped to a workspace/i.test(text))) throw new HelpError('key');
		if (response.status === 0 || (response.status >= 300 && response.status < 400) || response.status === 405) throw new HelpError('address');
		throw new HelpError([400, 404, 413, 415, 422].includes(response.status) ? 'model' : 'busy');
	}
	let answer: unknown;
	try {
		answer = JSON.parse(text);
	} catch {
		throw new HelpError('strange');
	}
	if (!answer || typeof answer !== 'object') throw new HelpError('strange');
	return anthropic ? fromAnthropic(answer) : fromChat(answer);
}

/** A picture of the word HARBOR, to find out whether a model can see. */
const TRY_PICTURE =
	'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';

/** Asks the model to read one word. True when it could. */
export async function tryService(service: Service, fetcher: typeof fetch = fetch): Promise<boolean> {
	const picture = Uint8Array.from(atob(TRY_PICTURE), (letter) => letter.charCodeAt(0));
	const words = await askService(service, { words: 'Write down the one word in this picture. Answer with that word only.', picture }, fetcher);
	return /harbor/i.test(words);
}

export const knownAddress = (company: string) => SERVICES.find((one) => one.key === company)?.address ?? '';

export interface Decided {
	model: string;
	answers: Answers;
}

function fromDecider(answer: unknown, model: string): Decided {
	const { answers, model: named } = (answer ?? {}) as { answers?: unknown; model?: unknown };
	if (!answers || typeof answers !== 'object') throw new HelpError('strange');
	return { model: model || (typeof named === 'string' ? named.slice(0, 120) : ''), answers: answers as Answers };
}

export async function decideCloudflare(env: Env, ask: Questions): Promise<Decided> {
	return fromDecider(await runCloudflare(env, CLOUDFLARE_DECIDER, { model: 'clef-flash', ...ask }), CLOUDFLARE_DECIDER);
}

/** Asks llama.cpp on a computer of the organization's own. The address was checked when it was saved. */
export async function decideOwn(address: string, ask: Questions, fetcher: typeof fetch = fetch): Promise<Decided> {
	const { response, text } = await post(`${address}/v1/systemone`, {}, ask, fetcher);
	if (!response.ok) {
		if (response.status === 0 || (response.status >= 300 && response.status < 400)) throw new HelpError('address');
		// It reads each question whole, so it has to be started with room for the longest.
		if (/too large|batch size|context size/i.test(text)) throw new HelpError('room');
		// 503 is how it answers while it is still starting.
		throw new HelpError([400, 404, 405, 501].includes(response.status) ? 'model' : 'busy');
	}
	let answer: unknown;
	try {
		answer = JSON.parse(text);
	} catch {
		throw new HelpError('strange');
	}
	return fromDecider(answer, '');
}
