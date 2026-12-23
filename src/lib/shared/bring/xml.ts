/**
 * Reads XML and web pages one tag at a time, in a time that grows only with the
 * length of the file. Files come from strangers, so nothing a file declares is
 * believed: it cannot define words that grow (entities), fetch anything, or nest
 * without end. Anything past the limits stops with a sentence for the person.
 */

const LONGEST = 200 * 1024 * 1024;
const LONGEST_TAG = 256 * 1024;
const MOST_PARTS = 3_000_000;
const DEEPEST = 200;

export interface Handler {
	/** `inside` is the tag's own text, for `attributesOf`. `empty` is true for <this/>, which is never closed separately. */
	open(name: string, inside: string, empty: boolean): void;
	close(name: string): void;
	text(words: string): void;
}

const NAMED: Record<string, string> = Object.assign(Object.create(null), {
	amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: '\u00a0', copy: '©', reg: '®', trade: '™', hellip: '…', mdash: '—', ndash: '–', lsquo: '‘', rsquo: '’', ldquo: '“', rdquo: '”',
	bull: '•', middot: '·', deg: '°', frac12: '½', frac14: '¼', frac34: '¾', times: '×', pound: '£', euro: '€', cent: '¢', sect: '§', laquo: '«', raquo: '»',
	aacute: 'á', agrave: 'à', acirc: 'â', auml: 'ä', aring: 'å', atilde: 'ã', aelig: 'æ', ccedil: 'ç', eacute: 'é', egrave: 'è', ecirc: 'ê', euml: 'ë', iacute: 'í', igrave: 'ì', icirc: 'î', iuml: 'ï',
	ntilde: 'ñ', oacute: 'ó', ograve: 'ò', ocirc: 'ô', ouml: 'ö', otilde: 'õ', oslash: 'ø', uacute: 'ú', ugrave: 'ù', ucirc: 'û', uuml: 'ü', szlig: 'ß', Eacute: 'É', Ouml: 'Ö', Uuml: 'Ü', Auml: 'Ä', Ntilde: 'Ñ', Ccedil: 'Ç'
});

/** Turns &amp; and &#233; into letters. A name the file made up itself is left as it is written. */
export const decodeWords = (text: string): string =>
	text.includes('&')
		? text.replace(/&(#x[0-9a-f]{1,6}|#\d{1,7}|[a-z][a-z0-9]{1,30});/gi, (whole, code: string) => {
				if (code[0] !== '#') return NAMED[code] ?? whole;
				const point = code[1].toLowerCase() === 'x' ? parseInt(code.slice(2), 16) : Number(code.slice(1));
				return point > 0 && point <= 0x10ffff && !(point >= 0xd800 && point <= 0xdfff) ? String.fromCodePoint(point) : '';
			})
		: text;

export const localName = (name: string) => name.slice(name.indexOf(':') + 1);

const isSpace = (code: number) => code === 32 || code === 9 || code === 10 || code === 13;
const isLetter = (code: number) => (code >= 65 && code <= 90) || (code >= 97 && code <= 122) || code === 95 || code > 127;

/** Where a tag ends, minding that a quoted value may hold the sign for it. */
function tagEnd(text: string, from: number): number {
	let quote = 0;
	for (let at = from; at < text.length; at++) {
		if (at - from > LONGEST_TAG) throw new Error('A part of this file is far longer than it should be, so it was not read.');
		const code = text.charCodeAt(at);
		if (quote) {
			if (code === quote) quote = 0;
		} else if (code === 34 || code === 39) quote = code;
		else if (code === 62) return at;
	}
	return -1;
}

/** Steps over a declaration, with everything a file tries to declare inside it. */
function pastDeclaration(text: string, from: number): number {
	let deep = 0;
	let quote = '';
	for (let at = from + 2; at < text.length; at++) {
		const letter = text[at];
		if (quote) {
			if (letter === quote) quote = '';
		} else if (deep && letter === '<' && text.startsWith('<!--', at)) {
			const stop = text.indexOf('-->', at + 4);
			if (stop === -1) return text.length;
			at = stop + 2;
		} else if (letter === '"' || letter === "'") quote = letter;
		else if (letter === '[') deep++;
		else if (letter === ']') deep--;
		else if (letter === '>' && deep <= 0) return at + 1;
	}
	return text.length;
}

/** Reads a whole file. `page` is for web pages, where some parts hold programs and not words. */
export function scanTags(text: string, handler: Handler, page = false): void {
	if (text.length > LONGEST) throw new Error('This file is too large to read here. Export it in smaller parts.');
	let at = 0;
	let parts = 0;
	while (at < text.length) {
		let tag = text.indexOf('<', at);
		// "Less than" in the middle of words is not a tag.
		while (tag !== -1 && !isLetter(text.charCodeAt(tag + 1)) && !'/!?'.includes(text[tag + 1] ?? ' ')) tag = text.indexOf('<', tag + 1);
		if (tag === -1) {
			handler.text(decodeWords(text.slice(at)));
			return;
		}
		if (tag > at) handler.text(decodeWords(text.slice(at, tag)));
		if (++parts > MOST_PARTS * 2) throw new Error('This file holds more than can be read at once. Export it in smaller parts.');
		const next = text[tag + 1];
		if (next === '!') {
			if (text.startsWith('<!--', tag)) {
				const stop = text.indexOf('-->', tag + 4);
				at = stop === -1 ? text.length : stop + 3;
			} else if (text.startsWith('<![CDATA[', tag)) {
				const stop = text.indexOf(']]>', tag + 9);
				handler.text(text.slice(tag + 9, stop === -1 ? text.length : stop));
				at = stop === -1 ? text.length : stop + 3;
			} else at = pastDeclaration(text, tag);
			continue;
		}
		if (next === '?') {
			const stop = text.indexOf('>', tag);
			at = stop === -1 ? text.length : stop + 1;
			continue;
		}
		const closing = next === '/';
		const from = tag + (closing ? 2 : 1);
		const stop = tagEnd(text, from);
		if (stop === -1) return;
		let to = from;
		while (to < stop && !isSpace(text.charCodeAt(to)) && text[to] !== '/') to++;
		const name = page ? text.slice(from, to).toLowerCase() : text.slice(from, to);
		at = stop + 1;
		if (closing) {
			handler.close(name);
			continue;
		}
		const empty = text[stop - 1] === '/';
		handler.open(name, text.slice(to, empty ? stop - 1 : stop), empty);
		if (page && !empty && (name === 'script' || name === 'style')) {
			const end = new RegExp(`</${name}`, 'gi');
			end.lastIndex = at;
			const found = end.exec(text);
			at = found ? found.index : text.length;
		}
	}
}

/** The values inside a tag, by name. */
export function attributesOf(inside: string): Record<string, string> {
	const found: Record<string, string> = Object.create(null);
	let at = 0;
	while (at < inside.length) {
		while (at < inside.length && (isSpace(inside.charCodeAt(at)) || inside[at] === '/')) at++;
		const from = at;
		while (at < inside.length && inside[at] !== '=' && !isSpace(inside.charCodeAt(at))) at++;
		const name = inside.slice(from, at);
		while (at < inside.length && isSpace(inside.charCodeAt(at))) at++;
		if (inside[at] !== '=') {
			if (name) found[name] ??= '';
			else at++;
			continue;
		}
		at++;
		while (at < inside.length && isSpace(inside.charCodeAt(at))) at++;
		const quote = inside[at];
		let value: string;
		if (quote === '"' || quote === "'") {
			const stop = inside.indexOf(quote, at + 1);
			value = inside.slice(at + 1, stop === -1 ? inside.length : stop);
			at = stop === -1 ? inside.length : stop + 1;
		} else {
			const start = at;
			while (at < inside.length && !isSpace(inside.charCodeAt(at))) at++;
			value = inside.slice(start, at);
		}
		if (name) found[name] ??= decodeWords(value);
	}
	return found;
}

export interface XmlNode {
	/** Without its prefix: "title" for <dc:title>. */
	name: string;
	/** The address that says which vocabulary the name is from, or the prefix when the file does not say. */
	space: string;
	attributes: Record<string, string>;
	children: (XmlNode | string)[];
}

/** The whole file as a tree. Refuses one that is cut short or badly made, so that half a catalog is never taken for a whole one. */
export function parseXml(text: string): XmlNode {
	const top: XmlNode = { name: '', space: '', attributes: {}, children: [] };
	const stack: { node: XmlNode; written: string; spaces: Record<string, string> }[] = [{ node: top, written: '', spaces: Object.create(null) }];
	let nodes = 0;
	const damaged = () => new Error('This XML file is damaged or was cut short. Export it again, and choose the new file.');
	scanTags(text, {
		open(written, inside, empty) {
			if (++nodes > MOST_PARTS) throw new Error('This file holds more than can be read at once. Export it in smaller parts.');
			if (stack.length > DEEPEST) throw new Error('The parts of this file are nested too deeply to be a catalog.');
			const parent = stack[stack.length - 1];
			const attributes = attributesOf(inside);
			let spaces = parent.spaces;
			if (inside.includes('xmlns')) {
				spaces = Object.create(spaces);
				for (const key in attributes) {
					if (key === 'xmlns') spaces[''] = attributes[key];
					else if (key.startsWith('xmlns:')) spaces[key.slice(6)] = attributes[key];
				}
			}
			const colon = written.indexOf(':');
			const prefix = colon === -1 ? '' : written.slice(0, colon);
			const node: XmlNode = { name: written.slice(colon + 1), space: spaces[prefix] ?? prefix, attributes, children: [] };
			parent.node.children.push(node);
			if (!empty) stack.push({ node, written, spaces });
		},
		close(written) {
			if (stack.length < 2 || stack[stack.length - 1].written !== written) throw damaged();
			stack.pop();
		},
		text(words) {
			if (words) stack[stack.length - 1].node.children.push(words);
		}
	});
	const root = top.children.find((child): child is XmlNode => typeof child !== 'string');
	if (!root || stack.length !== 1) throw damaged();
	return root;
}

export const elements = (node: XmlNode, name?: string): XmlNode[] => node.children.filter((child): child is XmlNode => typeof child !== 'string' && (!name || child.name === name));
export const element = (node: XmlNode | undefined, name: string): XmlNode | undefined => node && elements(node, name)[0];

/** An attribute by its own name, whatever prefix the file gives it. */
export function attribute(node: XmlNode, name: string): string {
	if (node.attributes[name] !== undefined) return node.attributes[name];
	for (const key in node.attributes) if (localName(key) === name) return node.attributes[key];
	return '';
}

const PARAGRAPHS = new Set(['p', 'head', 'item', 'lb', 'br', 'chronitem', 'note', 'div', 'part']);

/** Everything written inside, with a new line for each paragraph. */
export function wordsIn(node: XmlNode, skip?: Set<string>): string {
	const parts: string[] = [];
	const walk = (one: XmlNode) => {
		for (const child of one.children) {
			if (typeof child === 'string') parts.push(child.replace(/\s+/g, ' '));
			else if (!skip?.has(child.name)) {
				const own = PARAGRAPHS.has(child.name);
				if (own) parts.push('\n');
				walk(child);
				if (own) parts.push('\n');
			}
		}
	};
	walk(node);
	return tidyLines(parts.join(''));
}

export const tidyLines = (text: string) =>
	text
		.split('\n')
		.map((line) => line.replace(/[ \t\r\u00a0]+/g, ' ').trim())
		.filter(Boolean)
		.join('\n');

/** Every element in the file, outermost first, without going past the depth the reader allows. */
export function* everyElement(node: XmlNode): Generator<XmlNode> {
	yield node;
	for (const child of node.children) if (typeof child !== 'string') yield* everyElement(child);
}
