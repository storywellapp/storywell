import { embed } from './meaning.mjs';
import { chat, decide } from './reader.mjs';

/**
 * Answers env.AI.run() the way Workers AI documents its answer for Whisper.
 * What it "hears" depends on the sound: the first sample picks the behaviour, so
 * a test can ask for silence, a failure or words. It is never deployed.
 */
export async function run(model, input) {
	if (model === '@cf/thinkingmachines/inkling-2-small') return chat('first', input);
	if (model === '@cf/deepseek-ai/deepseek-v4.1-flash-1214') return chat('second', input);
	if (model === '@cf/cloudflare/clef-flash') return decide(input);
	if (model === '@cf/google/embeddinggemma-2') return embed(input);
	if (model !== '@cf/openai/whisper-large-v3-turbo') throw new Error(`No such model: ${model}`);
	if (typeof input.audio !== 'string') throw new Error('audio must be base64');
	const bytes = Uint8Array.from(atob(input.audio), (c) => c.charCodeAt(0));
	const view = new DataView(bytes.buffer);
	const seconds = (bytes.length - 44) / 32000;
	const sign = view.getInt16(44, true);
	if (sign === 111) throw new Error('4006: you have used up your daily free allocation of 10,000 neurons');
	if (sign === 222) throw new Error('3040: Capacity temporarily exceeded');
	if (sign === 333) await new Promise((resolve) => setTimeout(resolve, 1500));
	const say = (text, start, end) => {
		const words = text.split(' ');
		const each = (end - start) / words.length;
		return { start, end, text: ` ${text}`, avg_logprob: -0.2, no_speech_prob: 0.01, words: words.map((word, i) => ({ word: ` ${word}`, start: start + i * each, end: start + (i + 1) * each })) };
	};
	return {
		transcription_info: { language: input.language ?? 'en', duration: seconds },
		text: 'We lived on MACHINEWORD Row. It was cold.',
		segments: [say('We lived on MACHINEWORD Row.', 0, 4), say(`It was cold for ${Math.round(seconds)} winters.`, seconds / 2, seconds / 2 + 4)]
	};
}
