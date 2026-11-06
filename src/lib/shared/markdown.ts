/**
 * A small Markdown reader for the guide and for stories. It returns plain data,
 * which components render as text, so no HTML in the source can ever reach a page.
 */
export type Inline =
	| { t: 'text'; v: string }
	| { t: 'em'; c: Inline[] }
	| { t: 'strong'; c: Inline[] }
	| { t: 'code'; v: string }
	| { t: 'link'; href: string | null; c: Inline[] };

export type Block =
	| { type: 'heading'; level: 2 | 3 | 4; id: string; c: Inline[] }
	| { type: 'title'; c: Inline[] }
	| { type: 'paragraph'; c: Inline[] }
	| { type: 'list'; ordered: boolean; items: Inline[][] }
	| { type: 'quote'; c: Inline[] }
	| { type: 'code'; v: string }
	| { type: 'table'; head: Inline[][]; rows: Inline[][][] }
	| { type: 'rule' };

export function slug(text: string): string {
	return text
		.normalize('NFD')
		.replace(/\p{M}/gu, '')
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, '-')
		.replace(/^-|-$/g, '');
}

/** Only web, mail and same-site addresses. Anything else keeps its words and loses its link. */
export function safeHref(href: string): string | null {
	const value = href.trim();
	// Browsers treat a backslash like a slash, so "/\evil.example" would leave the site.
	if (/[\\\s\u0000-\u001f]/.test(value)) return null;
	if (/^(https?:\/\/|mailto:)/i.test(value)) return value;
	if (/^(\/(?!\/)|#|\.\/)/.test(value)) return value;
	return null;
}

/** Curly quotes and apostrophes, as a typesetter would set them. */
export function typeset(text: string): string {
	return text
		.replace(/(^|[\s([{\u2014-])"/g, '$1\u201c')
		.replace(/"/g, '\u201d')
		.replace(/(^|[\s([{\u2014-])'/g, '$1\u2018')
		.replace(/'/g, '\u2019');
}

export function plain(nodes: Inline[]): string {
	return nodes.map((node) => ('v' in node ? node.v : plain(node.c))).join('');
}

export function inline(source: string): Inline[] {
	const out: Inline[] = [];
	let buffer = '';
	const flush = () => {
		if (buffer) out.push({ t: 'text', v: typeset(buffer) });
		buffer = '';
	};
	let i = 0;
	while (i < source.length) {
		const rest = source.slice(i);
		let match: RegExpMatchArray | null;
		if ((match = rest.match(/^`([^`]+)`/))) {
			flush();
			out.push({ t: 'code', v: match[1] });
		} else if ((match = rest.match(/^\*\*(.+?)\*\*/))) {
			flush();
			out.push({ t: 'strong', c: inline(match[1]) });
		} else if ((match = rest.match(/^\*(?!\s)(.+?)\*/))) {
			flush();
			out.push({ t: 'em', c: inline(match[1]) });
		} else if ((match = rest.match(/^\[([^\]]+)\]\(([^)\s]+)\)/))) {
			flush();
			out.push({ t: 'link', href: safeHref(match[2]), c: inline(match[1]) });
		} else if ((match = rest.match(/^\\([\\`*[\]()#-])/))) {
			buffer += match[1];
		} else {
			buffer += source[i];
			i += 1;
			continue;
		}
		i += match[0].length;
	}
	flush();
	return out;
}

export function renderMarkdown(source: string): Block[] {
	const lines = source.replace(/\r/g, '').split('\n');
	const blocks: Block[] = [];
	const seen = new Map<string, number>();
	let i = 0;
	const unique = (text: string) => {
		const base = slug(text) || 'section';
		const count = seen.get(base) ?? 0;
		seen.set(base, count + 1);
		return count ? `${base}-${count + 1}` : base;
	};

	while (i < lines.length) {
		const line = lines[i];
		if (!line.trim()) {
			i += 1;
			continue;
		}
		let match: RegExpMatchArray | null;
		if (line.startsWith('```')) {
			const body: string[] = [];
			i += 1;
			while (i < lines.length && !lines[i].startsWith('```')) body.push(lines[i++]);
			i += 1;
			blocks.push({ type: 'code', v: body.join('\n') });
		} else if ((match = line.match(/^(#{1,4})\s+(.+)$/))) {
			const text = match[2].trim();
			if (match[1].length === 1) blocks.push({ type: 'title', c: inline(text) });
			else blocks.push({ type: 'heading', level: match[1].length as 2 | 3 | 4, id: unique(text), c: inline(text) });
			i += 1;
		} else if (line.startsWith('|') && /^\|[\s:|-]+\|?\s*$/.test(lines[i + 1] ?? '')) {
			const cells = (row: string) =>
				row
					.trim()
					.replace(/^\||\|$/g, '')
					.split('|')
					.map((cell) => inline(cell.trim()));
			const head = cells(line);
			const rows: Inline[][][] = [];
			i += 2;
			while (i < lines.length && lines[i].startsWith('|')) rows.push(cells(lines[i++]));
			blocks.push({ type: 'table', head, rows });
		} else if (/^(-{3,}|\*{3,})\s*$/.test(line)) {
			blocks.push({ type: 'rule' });
			i += 1;
		} else if (line.startsWith('>')) {
			const body: string[] = [];
			while (i < lines.length && lines[i].startsWith('>')) body.push(lines[i++].replace(/^>\s?/, ''));
			blocks.push({ type: 'quote', c: inline(body.join(' ')) });
		} else if (/^\s*([-*]|\d+\.)\s+/.test(line)) {
			const ordered = /^\s*\d+\./.test(line);
			const items: string[] = [];
			while (i < lines.length && lines[i].trim()) {
				const item = lines[i].match(/^\s*([-*]|\d+\.)\s+(.*)$/);
				if (item) items.push(item[2]);
				else if (items.length) items[items.length - 1] += ` ${lines[i].trim()}`;
				i += 1;
			}
			blocks.push({ type: 'list', ordered, items: items.map(inline) });
		} else {
			const body: string[] = [];
			while (i < lines.length && lines[i].trim() && !/^(#{1,4}\s|>|```|\s*([-*]|\d+\.)\s+)/.test(lines[i])) body.push(lines[i++].trim());
			blocks.push({ type: 'paragraph', c: inline(body.join(' ')) });
		}
	}
	return blocks;
}

/** Splits a document into its sections, one per second-level heading. */
export function sections(blocks: Block[]): { id: string; title: string; blocks: Block[] }[] {
	const out: { id: string; title: string; blocks: Block[] }[] = [];
	for (const block of blocks) {
		if (block.type === 'heading' && block.level === 2) out.push({ id: block.id, title: plain(block.c), blocks: [] });
		else if (out.length && block.type !== 'title') out[out.length - 1].blocks.push(block);
	}
	return out;
}
