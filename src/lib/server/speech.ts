import type { Heard } from '../shared/draft.ts';

/**
 * The one place that sends sound to speech recognition. It runs in the
 * organization's own Cloudflare account, on Workers AI.
 *
 * Checked in December 2026:
 * - Model, input and price: https://developers.cloudflare.com/workers-ai/models/whisper-large-v3-turbo/
 * - What Cloudflare keeps: https://developers.cloudflare.com/workers-ai/platform/data-usage/
 *   "Cloudflare does not retain inputs or outputs after they are no longer needed to
 *   process the request" and "does not use Customer Content processed by Workers AI
 *   to train AI models."
 */
export const SPEECH_MODEL = '@cf/openai/whisper-large-v3-turbo';

export type SpeechProblem = 'missing' | 'used_up' | 'busy';

export class SpeechError extends Error {
	problem: SpeechProblem;
	constructor(problem: SpeechProblem, cause?: unknown) {
		super(problem, { cause });
		this.problem = problem;
	}
}

/** Writes down one short piece of sound. `wav` is 16 kHz mono. */
export async function hear(env: Env, wav: ArrayBuffer, language: string | null): Promise<Heard> {
	if (!env.AI) throw new SpeechError('missing');
	try {
		return (await env.AI.run(SPEECH_MODEL, {
			audio: Buffer.from(wav).toString('base64'),
			task: 'transcribe',
			// Both keep the model from inventing words during a silence.
			vad_filter: true,
			condition_on_previous_text: false,
			...(language ? { language } : {})
		})) as Heard;
	} catch (error) {
		const words = String((error as Error)?.message ?? error);
		if (/run remotely/i.test(words)) throw new SpeechError('missing', error);
		if (/neuron|4006|daily free/i.test(words)) throw new SpeechError('used_up', error);
		throw new SpeechError('busy', error);
	}
}
