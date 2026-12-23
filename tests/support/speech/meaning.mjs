// Stands in for the model behind search by meaning. A text's numbers say which of
// a few subjects its words belong to, so a test can ask about one with words that
// are not in the record. A word in capitals is a subject of its own, so a test can
// see whether a secret word was read. It is never deployed.

const SUBJECTS = [
	['laundry', 'washing', 'ironers', 'linen', 'starch'],
	['strike', 'walkout', 'picket', 'union'],
	['flood', 'river', 'high water', 'inundation'],
	['kitchen', 'cooking', 'supper', 'fed everyone']
];

function spread(seed) {
	let state = [...seed].reduce((sum, letter) => (Math.imul(sum, 31) + letter.charCodeAt(0)) | 0, 7) || 1;
	return Array.from({ length: 256 }, () => {
		state ^= state << 13;
		state ^= state >>> 17;
		state ^= state << 5;
		return (state >>> 0) / 2 ** 31 - 1;
	});
}

export function numbersOf(text) {
	const words = text.replace(/^(title|task): /, '');
	const found = [...SUBJECTS.flatMap((list, i) => (list.some((word) => words.toLowerCase().includes(word)) ? [`subject ${i}`] : [])), ...new Set(words.match(/\b[A-Z]{8,}\b/g) ?? [])];
	const out = spread('everything').map((n) => n * 0.6);
	for (const subject of found) spread(subject).forEach((n, i) => (out[i] += n));
	return Float32Array.from(out);
}

/** The way Workers AI documents its answer. */
export function embed(input) {
	if (input.dimensions !== 256 || input.encoding_format !== 'base64') throw new Error('5006: dimensions or encoding_format');
	const texts = input.input ?? input.messages.map(([{ content }]) => {
		if (!content[0].image_url.url.startsWith('data:image/')) throw new Error('5006: a picture is missing');
		return 'a picture of a flood';
	});
	return { object: 'list', data: texts.map((text, index) => ({ index, object: 'embedding', embedding: Buffer.from(numbersOf(text).buffer).toString('base64') })) };
}

// The same, in the shape of server/meaning.mjs.
export const state = () => ({ ready: true, got: 1, of: 1, problem: '' });
export const fetch = () => {};
export const read = async (words) => words.map(numbersOf);
export const forget = async () => {};
