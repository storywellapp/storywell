/** Facts about an item in the forms other systems expect. Anything uncertain is left out, never guessed. */

const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
const monthNumber = (word: string) => {
	const clean = word.toLowerCase().replace(/\.$/, '');
	const index = MONTHS.findIndex((month) => month === clean || (clean.length >= 3 && month.slice(0, 3) === clean) || (clean === 'sept' && month === 'september'));
	return index === -1 ? null : index + 1;
};

function day(year: string, month: number, date: number): string | null {
	const stamp = new Date(Date.UTC(2000, 0, 1));
	stamp.setUTCFullYear(Number(year), month - 1, date);
	if (stamp.getUTCMonth() !== month - 1 || stamp.getUTCDate() !== date) return null;
	return `${year}-${String(month).padStart(2, '0')}-${String(date).padStart(2, '0')}`;
}

/**
 * The date as YYYY, YYYY-MM, YYYY-MM-DD or YYYY/YYYY, or null when the written
 * date says anything less exact, such as "about 1890" or "1890s".
 */
export function exactDate(text: string): string | null {
	const value = text.trim();
	if (/^\d{4}$/.test(value)) return value;
	let match = value.match(/^(\d{4})-(\d{2})(?:-(\d{2}))?$/);
	if (match) {
		const month = Number(match[2]);
		if (match[3]) return day(match[1], month, Number(match[3]));
		// "1901-02" could be a month or two years, so it says nothing certain.
		if (month < 1 || month > 12 || month === (Number(match[1]) % 100) + 1) return null;
		return value;
	}
	match = value.match(/^(\d{4})\s*(?:-|–|\/|to)\s*(\d{4})$/);
	if (match) return Number(match[1]) < Number(match[2]) ? `${match[1]}/${match[2]}` : null;
	match = value.match(/^([A-Za-z]+\.?),?\s+(\d{4})$/);
	if (match) {
		const month = monthNumber(match[1]);
		return month ? `${match[2]}-${String(month).padStart(2, '0')}` : null;
	}
	match = value.match(/^([A-Za-z]+\.?)\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})$/);
	if (match) {
		const month = monthNumber(match[1]);
		return month ? day(match[3], month, Number(match[2])) : null;
	}
	match = value.match(/^(\d{1,2})(?:st|nd|rd|th)?\s+([A-Za-z]+\.?),?\s+(\d{4})$/);
	if (match) {
		const month = monthNumber(match[2]);
		return month ? day(match[3], month, Number(match[1])) : null;
	}
	return null;
}

const TYPE_OF_KIND: Record<string, string> = {
	document: 'Text',
	thesis: 'Text',
	article: 'Text',
	book: 'Text',
	letter: 'Text',
	report: 'Text',
	record: 'Text',
	photograph: 'StillImage',
	map: 'StillImage',
	audio: 'Sound',
	video: 'MovingImage',
	object: 'PhysicalObject'
};

/**
 * The DCMI type, which DPLA and state libraries sort by. An oral history may
 * be a recording or a transcript, so its open files decide.
 */
export function dcmiType(kind: string, mimes: string[]): string | null {
	if (TYPE_OF_KIND[kind]) return TYPE_OF_KIND[kind];
	if (mimes.some((mime) => mime.startsWith('video/'))) return 'MovingImage';
	if (mimes.some((mime) => mime.startsWith('audio/'))) return 'Sound';
	if (mimes.some((mime) => mime.startsWith('image/'))) return kind === 'oral-history' ? null : 'StillImage';
	if (mimes.some((mime) => mime === 'application/pdf' || mime.startsWith('text/'))) return 'Text';
	return null;
}
