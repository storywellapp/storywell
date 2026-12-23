/** Lowercase, no accents, no punctuation. */
export function normalizeName(name: string): string {
	return name
		.normalize('NFD')
		.replace(/\p{M}/gu, '')
		.toLowerCase()
		.replace(/[^a-z\s'-]/g, ' ')
		.replace(/['-]/g, '')
		.replace(/\s+/g, ' ')
		.trim();
}

const CODES: Record<string, string> = {
	b: '1', f: '1', p: '1', v: '1',
	c: '2', g: '2', j: '2', k: '2', q: '2', s: '2', x: '2', z: '2',
	d: '3', t: '3',
	l: '4',
	m: '5', n: '5',
	r: '6'
};

/** American Soundex, the system the US census used to index names by sound. */
export function soundex(word: string): string {
	const letters = word.toLowerCase().replace(/[^a-z]/g, '');
	if (!letters) return '';
	let code = letters[0].toUpperCase();
	let previous = CODES[letters[0]] ?? '';
	for (const letter of letters.slice(1)) {
		const digit = CODES[letter];
		if (digit && digit !== previous) code += digit;
		// H and W do not separate letters with the same code. Vowels do.
		if (letter !== 'h' && letter !== 'w') previous = digit ?? '';
		if (code.length === 4) break;
	}
	return code.padEnd(4, '0');
}

export function phonetic(name: string): string {
	return normalizeName(name).split(' ').filter(Boolean).map(soundex).join(' ');
}

/** Edit distance, for catching misread letters such as Hester and Hoster. */
export function editDistance(a: string, b: string): number {
	const row = Array.from({ length: b.length + 1 }, (_, i) => i);
	for (let i = 1; i <= a.length; i++) {
		let previous = row[0];
		row[0] = i;
		for (let j = 1; j <= b.length; j++) {
			const current = row[j];
			row[j] = Math.min(row[j] + 1, row[j - 1] + 1, previous + (a[i - 1] === b[j - 1] ? 0 : 1));
			previous = current;
		}
	}
	return row[b.length];
}

export type NameMatch = 'exact' | 'spelling' | 'sound' | null;

/** How a searched name relates to a recorded one. Every query word must match. */
export function matchName(query: string, recorded: string): NameMatch {
	const wanted = normalizeName(query).split(' ').filter(Boolean);
	const found = normalizeName(recorded).split(' ').filter(Boolean);
	if (wanted.length === 0) return null;
	let weakest: NameMatch = 'exact';
	for (const word of wanted) {
		let best: NameMatch = null;
		for (const candidate of found) {
			if (candidate === word) {
				best = 'exact';
				break;
			}
			const close = word.length >= 4 && editDistance(word, candidate) <= (word.length >= 7 ? 2 : 1);
			if (close) best = 'spelling';
			else if (best === null && word.length >= 3 && soundex(word) === soundex(candidate)) best = 'sound';
		}
		if (best === null) return null;
		if (best === 'sound' || (best === 'spelling' && weakest === 'exact')) weakest = best;
	}
	return weakest;
}

/**
 * The part of a name to look it up under in a list: what is before a comma, or else the last word,
 * leaving out Jr., Sr. and the like. The name itself is always shown as it is written.
 */
export function listedUnder(name: string): string {
	const clean = name.trim();
	const comma = clean.replace(/,\s*(jr|sr|ii|iii|iv|m\.?d|ph\.?d)\.?$/i, '').indexOf(',');
	if (comma > 0) return clean;
	const words = clean.replace(/[,\s]+(jr|sr|ii|iii|iv|m\.?d|ph\.?d)\.?$/i, '').split(/\s+/);
	return words.length < 2 ? clean : `${words.at(-1)} ${words.slice(0, -1).join(' ')}`;
}
