/**
 * Reads the XML that libraries and archives exchange: Dublin Core, OAI-PMH,
 * MARCXML, EAD (2002 and EAD3) and what Omeka writes. Each becomes a table with
 * headings the importer already knows, so a person can check every choice.
 *
 * Dublin Core: https://www.dublincore.org/specifications/dublin-core/dcmi-terms/
 * OAI-PMH: https://www.openarchives.org/OAI/openarchivesprotocol.html
 * MARCXML: https://www.loc.gov/standards/marcxml/ and https://www.loc.gov/marc/bibliographic/
 * EAD: https://www.loc.gov/ead/
 */
import { addFact, fromFacts, htmlWords, spaced, type Facts, type Table } from './tables.ts';
import { attribute, element, elements, everyElement, wordsIn, type XmlNode } from './xml.ts';

export interface LibraryRead {
	from: string;
	tables: Table[];
	notes: string[];
}

const many = (n: number, one: string, more = `${one}s`) => `${n.toLocaleString('en-US')} ${n === 1 ? one : more}`;
const isAddress = (words: string) => /^https?:\/\/\S+$/i.test(words);

const isDublinCore = (node: XmlNode) => /purl\.org\/dc\/(elements|terms)/.test(node.space) || /^dc(terms)?$/.test(node.space);

/** The first number a record gives is its own. Web addresses go to their own box. */
function addNumbers(facts: Facts, numbers: string[]) {
	const plain = numbers.filter((number) => !isAddress(number));
	addFact(facts, 'Identifier', plain[0]);
	for (const other of plain.slice(1)) addFact(facts, 'Other numbers', other);
	addFact(facts, 'Web address', numbers.find(isAddress));
}

/** DSpace gives the moment a record arrived beside the date of the thing. The moment is only used when there is nothing else. */
function settleDates(facts: Facts) {
	const dates = facts.get('Date');
	if (!dates) return;
	const real = dates.filter((date) => !/T\d\d:\d\d/.test(date));
	facts.set('Date', [...new Set(real.length ? real : dates.map((date) => date.replace(/T\d\d:\d\d.*$/, '')))]);
}

function dublinCore(record: XmlNode): Facts {
	const facts: Facts = new Map();
	const numbers: string[] = [];
	for (const child of elements(record)) {
		// RDF can hold the words as an address in place of text.
		const words = wordsIn(child) || attribute(child, 'resource');
		if (child.name === 'identifier') numbers.push(words);
		else if (isDublinCore(child) || !elements(child).length) addFact(facts, spaced(child.name), words);
	}
	addNumbers(facts, numbers);
	settleDates(facts);
	return facts;
}

/** Relator words and the marks librarians put between parts are not part of a name. */
const trimMarks = (words: string) => words.replace(/\s*[/:;,=]\s*$/, '').replace(/(?<=[a-z]{3}|[\d)\]])\.$/, '').trim();

function marc(record: XmlNode): Facts {
	const facts: Facts = new Map();
	const fields = elements(record, 'datafield');
	const of = (...tags: string[]) => fields.filter((field) => tags.includes(attribute(field, 'tag')));
	const parts = (field: XmlNode, codes: string) =>
		elements(field, 'subfield')
			.filter((part) => codes.includes(attribute(part, 'code')) && attribute(part, 'code'))
			.map((part) => wordsIn(part));
	const control = (tag: string) => wordsIn(elements(record, 'controlfield').find((field) => attribute(field, 'tag') === tag) ?? record, new Set(['datafield', 'leader', 'controlfield']));
	const add = (heading: string, tags: string[], codes: string, glue = ' ') => {
		for (const field of of(...tags)) addFact(facts, heading, trimMarks(parts(field, codes).join(glue)));
	};

	const own = [...of('099', '090').map((field) => parts(field, 'ab').join(' ')), ...of('852').map((field) => parts(field, 'hi').join(' ')), ...of('050').map((field) => parts(field, 'ab').join(' '))].filter(Boolean);
	addNumbers(facts, [...new Set([...own, control('001'), ...of('024').map((field) => parts(field, 'a').join(' '))].filter(Boolean))]);
	add('Title', ['245'], 'abnpk');
	add('Other titles', ['246', '240'], 'abnp');
	add('Creator', ['100', '110', '111'], 'abcdq');
	add('Contributor', ['700', '710', '711'], 'abcdqt');
	for (const field of of('264', '260')) {
		addFact(facts, 'Place created', trimMarks(parts(field, 'a').join(' ')));
		addFact(facts, 'Publisher', trimMarks(parts(field, 'b').join(' ')));
		addFact(facts, 'Date', trimMarks(parts(field, 'c').join(' ')));
	}
	// Records for unpublished things often give the date with the title.
	if (!facts.has('Date')) for (const field of of('245')) addFact(facts, 'Date', parts(field, 'fg').map(trimMarks).join(', '));
	const fixed = elements(record, 'controlfield').find((field) => attribute(field, 'tag') === '008');
	const code = fixed ? fixed.children.join('') : '';
	if (!facts.has('Date') && /^\d{4}$/.test(code.slice(7, 11))) addFact(facts, 'Date', code.slice(7, 11));
	add('Extent', ['300'], 'ab');
	add('Dimensions', ['300'], 'c');
	add('Medium', ['340'], 'ac', ', ');
	add('Description', ['520'], 'ab');
	add('Contents', ['505'], 'atrg');
	add('Notes', ['500', '501', '504', '508', '511', '518', '545', '546', '580', '585'], 'ab');
	add('Edition', ['250'], 'ab');
	add('Series', ['490', '830', '773'], 'atvg');
	for (const field of of('600', '610', '611', '630', '648', '650', '651', '653')) {
		// Some records have the marks of the parts typed into the words: "Communism |z United States".
		const main = trimMarks(parts(field, 'abcdnpqt').join(' ')).replace(/\s*[|‡][vxyz]\s*/g, '--');
		addFact(facts, 'Subjects', [main, ...parts(field, 'vxyz').map(trimMarks)].filter(Boolean).join('--').replaceAll(';', ','));
	}
	add('Type', ['655'], 'a');
	const language = of('041').flatMap((field) => parts(field, 'a'))[0] ?? code.slice(35, 38);
	if (/^[a-z]{3}$/.test(language) && !['und', 'zxx', 'mul'].includes(language)) addFact(facts, 'Language', language);
	add('Access restrictions', ['506'], 'abc');
	add('Rights', ['540', '542'], 'abdfu');
	add('Citation', ['524'], 'a');
	add('Source of acquisition', ['541'], 'acd');
	add('Provenance', ['561'], 'a');
	add('Repository', ['852'], 'ab');
	add('Shelf location', ['852'], 'c');
	for (const field of of('856')) addFact(facts, 'Web address', parts(field, 'u')[0]);
	return facts;
}

/** Names and subjects have MARC records of their own, which describe no thing at all. */
const isAuthority = (record: XmlNode) => wordsIn(element(record, 'leader') ?? { ...record, children: [] })[6] === 'z';

function marcList(records: XmlNode[], from: string, notes: string[]): LibraryRead {
	const things = records.filter((record) => !isAuthority(record));
	const names = records.length - things.length;
	if (things.length === 0) throw new Error('This file holds a library’s list of names or subjects, and not the things themselves. Export the catalog records, which some programs call bibliographic records, and choose that file.');
	return { from, tables: [fromFacts('Records', things.map(marc))], notes: names ? [...notes, `${many(names, 'record was', 'records were')} left out, because ${names === 1 ? 'it is' : 'they are'} about a name or a subject and not a thing.`] : notes };
}

/**
 * MARC as library programs pass it on, in files that end in .mrc. Each record
 * starts with its length and a list of where its fields are:
 * https://www.loc.gov/marc/specifications/specrecstruc.html
 */
export function packedMarc(bytes: Uint8Array): LibraryRead | null {
	const letters = (from: number, to: number) => String.fromCharCode(...bytes.subarray(from, to));
	if (!/^\d{5}[a-z ][a-z ]/.test(letters(0, 7)) || !/^\d{5}.{3}4500$/.test(letters(12, 24)) || bytes[Number(letters(0, 5)) - 1] !== 0x1d) return null;
	const node = (name: string, attributes: Record<string, string>, children: (XmlNode | string)[]): XmlNode => ({ name, space: '', attributes, children });
	const records: XmlNode[] = [];
	let old = false;
	for (let at = 0; at + 24 < bytes.length; ) {
		const length = Number(letters(at, at + 5));
		if (!(length > 24) || records.length >= 1_000_000) break;
		const base = at + Number(letters(at + 12, at + 17));
		// Records that are not marked as Unicode may be in the letters libraries used before it.
		const unicode = bytes[at + 9] === 0x61;
		const read = (from: number, to: number) => {
			const part = bytes.subarray(from, to);
			if (!unicode && part.some((byte) => byte > 127)) old = true;
			return new TextDecoder().decode(part);
		};
		const children: XmlNode[] = [node('leader', {}, [letters(at, at + 24)])];
		for (let entry = at + 24; entry + 12 <= base && bytes[entry] !== 0x1e; entry += 12) {
			const tag = letters(entry, entry + 3);
			const start = base + Number(letters(entry + 7, entry + 12));
			const words = read(start, start + Number(letters(entry + 3, entry + 7)) - 1);
			if (tag < '010') children.push(node('controlfield', { tag }, [words]));
			else children.push(node('datafield', { tag }, words.split('\x1f').slice(1).map((part) => node('subfield', { code: part[0] ?? '' }, [part.slice(1)]))));
		}
		records.push(node('record', {}, children));
		at += length;
	}
	return marcList(records, 'marc', old ? ['Some accents in this file are written the old library way and may look wrong. If they do, export the records as MARCXML.'] : []);
}

/** What Omeka gives when ?output=omeka-xml is added to an address: https://omeka.org/classic/docs/Technical/Output_Formats/ */
function omekaXml(item: XmlNode): Facts {
	const facts: Facts = new Map();
	const setsIn = (node: XmlNode | undefined) => (node ? elements(node, 'elementSet') : []);
	const sets = [...setsIn(element(item, 'elementSetContainer')), ...elements(item, 'itemType')];
	for (const set of sets) {
		for (const one of elements(element(set, 'elementContainer') ?? set, 'element')) {
			const name = element(one, 'name');
			for (const text of elements(element(one, 'elementTextContainer') ?? one, 'elementText')) {
				const words = wordsIn(element(text, 'text') ?? text);
				if (name) addFact(facts, wordsIn(name), /<\w+[\s>]/.test(words) ? htmlWords(words) : words);
			}
		}
	}
	for (const tag of elements(element(item, 'tagContainer') ?? item, 'tag')) addFact(facts, 'Tags', wordsIn(element(tag, 'name') ?? tag));
	for (const file of elements(element(item, 'fileContainer') ?? item, 'file')) addFact(facts, 'File names', wordsIn(element(file, 'src') ?? file).split('/').pop());
	const kind = element(item, 'itemType');
	if (kind && !facts.has('Type')) addFact(facts, 'Type', wordsIn(element(kind, 'name') ?? kind));
	if (!facts.has('Identifier')) addFact(facts, 'Omeka number', attribute(item, 'itemId'));
	return facts;
}

const COMPONENT = /^c(0[1-9]|1[0-2])?$/;
const GROUPS = new Set(['series', 'subseries', 'recordgrp', 'subgrp', 'fonds', 'subfonds', 'collection', 'class']);
const isComponent = (node: XmlNode) => COMPONENT.test(node.name);
const NO_HEAD = new Set(['head']);

function ead(root: XmlNode): LibraryRead {
	const list: Facts[] = [];
	const series = new Set<string>();
	let described = 0;
	let closed = 0;
	let internal = 0;
	const notes = (node: XmlNode, ...names: string[]) => elements(node).filter((child) => names.includes(child.name)).map((child) => wordsIn(child, NO_HEAD));
	const titleOf = (did: XmlNode | undefined) => (did ? elements(did, 'unittitle').map((title) => wordsIn(title, new Set(['unitdate']))).filter(Boolean).join('; ') : '').replace(/[,\s]+$/, '');
	const datesOf = (did: XmlNode | undefined) => {
		if (!did) return [];
		const dates = [...everyElement(did)].filter((node) => ['unitdate', 'unitdatestructured'].includes(node.name));
		return dates.map((date) => {
			const range = [...everyElement(date)].filter((node) => ['fromdate', 'todate', 'datesingle'].includes(node.name)).map((node) => wordsIn(node));
			return range.length ? [...new Set(range)].filter(Boolean).join('-') : wordsIn(date);
		});
	};

	const visit = (node: XmlNode, path: string[], folder: string) => {
		const did = element(node, 'did');
		const title = titleOf(did);
		const inside = elements(node).filter(isComponent);
		const level = attribute(node, 'level').toLowerCase();
		if (GROUPS.has(level) && inside.length > 0) {
			series.add([...path, title].join(' / '));
			if (notes(node, 'scopecontent').length) described++;
			for (const child of inside) visit(child, title ? [...path, title] : path, '');
			return;
		}
		if (list.length > 1_000_000) throw new Error('This file holds more than can be read at once. Export it in smaller parts.');
		const facts: Facts = new Map();
		const dates = datesOf(did);
		const date = [...new Set(dates)].join(', ');
		addFact(facts, 'Title', title || date);
		addFact(facts, 'Identifier', did && elements(did, 'unitid').map((one) => wordsIn(one)).find(Boolean));
		addFact(facts, 'Date', date);
		addFact(facts, 'Series', path.join(' / '));
		addFact(facts, 'Part of the folder', folder);
		if (did) {
			for (const one of elements(did, 'origination')) for (const name of elements(one).length ? elements(one) : [one]) addFact(facts, 'Creator', wordsIn(name).replaceAll('\n', ', '));
			for (const one of elements(did)) {
				if (/^physdesc(set|structured)?$/.test(one.name)) for (const part of one.name === 'physdescset' ? elements(one) : [one]) addFact(facts, 'Extent', (elements(part).length ? elements(part).map((piece) => wordsIn(piece)).join(' ') || wordsIn(part) : wordsIn(part)).replaceAll('\n', ' '));
				if (one.name === 'abstract') addFact(facts, 'Description', wordsIn(one));
				if (one.name === 'langmaterial') addFact(facts, 'Language', wordsIn(one).replaceAll('\n', ' ').replace(/\.$/, ''));
				if (one.name === 'physloc') addFact(facts, 'Shelf location', wordsIn(one));
			}
			const boxes = elements(did, 'container').map((one) => [attribute(one, 'type') || attribute(one, 'localtype'), wordsIn(one)].filter(Boolean).join(' '));
			addFact(facts, 'Shelf location', boxes.map((box) => box.replace(/^\w/, (letter) => letter.toUpperCase())).join(', '));
		}
		for (const words of notes(node, 'scopecontent', 'bioghist', 'odd', 'note', 'arrangement')) addFact(facts, 'Description', words);
		for (const words of notes(node, 'accessrestrict')) addFact(facts, 'Access restrictions', words);
		for (const words of notes(node, 'userestrict')) addFact(facts, 'Rights note', words);
		for (const words of notes(node, 'custodhist')) addFact(facts, 'Provenance', words);
		for (const words of notes(node, 'acqinfo')) addFact(facts, 'Source of acquisition', words);
		for (const words of notes(node, 'altformavail', 'originalsloc')) addFact(facts, 'Location of originals', words);
		for (const access of elements(node, 'controlaccess')) {
			for (const term of everyElement(access)) {
				if (['subject', 'persname', 'corpname', 'famname', 'geogname', 'title', 'function', 'occupation'].includes(term.name)) addFact(facts, 'Subjects', wordsIn(term).replace(/\n/g, '--').replaceAll(';', ','));
				if (term.name === 'genreform') addFact(facts, 'Type', wordsIn(term));
			}
		}
		if (did) for (const one of everyElement(did)) if (one.name === 'dao' || one.name === 'daoloc') addDigital(facts, attribute(one, 'href'));
		for (const one of [...elements(node, 'dao'), ...elements(node, 'daogrp').flatMap((group) => elements(group, 'daoloc'))]) addDigital(facts, attribute(one, 'href'));
		if (facts.has('Access restrictions')) closed++;
		if (attribute(node, 'audience') === 'internal') internal++;
		list.push(facts);
		for (const child of inside) visit(child, path, [folder, title || date].filter(Boolean).join(' / '));
	};
	const addDigital = (facts: Facts, href: string) => {
		if (isAddress(href)) addFact(facts, 'Web address', href);
		else if (/\.[a-z0-9]{2,5}$/i.test(href)) addFact(facts, 'File names', href.split(/[\\/]/).pop());
	};

	const about = [...everyElement(root)].find((node) => node.name === 'archdesc');
	for (const dsc of about ? elements(about, 'dsc') : []) for (const child of elements(dsc).filter(isComponent)) visit(child, [], '');
	if (list.length === 0) throw new Error('This finding aid describes the collection as a whole and lists nothing inside it, so there is nothing to bring in. In ArchivesSpace, check that the boxes and folders are published, or tick “Include unpublished” when you export.');
	const said: string[] = [];
	if (series.size) said.push(`${many(series.size, 'series', 'series')} became the Series of what ${series.size === 1 ? 'it holds' : 'they hold'}.`);
	if (described) said.push(`What is written about ${described === 1 ? 'one series' : `${described} series`} as a whole does not come in, so keep this file.`);
	if (closed) said.push(`${many(closed, 'thing has', 'things have')} a restriction on access. Read those before you publish anything.`);
	if (internal) said.push(`${many(internal, 'thing is', 'things are')} marked as internal, which means not for the public.`);
	return { from: 'ead', tables: [fromFacts('Finding aid', list)], notes: said };
}

/** Null when the file is none of these. */
export function readLibraryXml(root: XmlNode): LibraryRead | null {
	if (root.name === 'ead') return ead(root);
	const notes: string[] = [];
	let from = '';
	let scope: XmlNode[] = [root];
	if (root.name === 'OAI-PMH') {
		from = 'oai';
		const problem = element(root, 'error');
		if (problem) throw new Error(`This file holds only a message from the other website: “${wordsIn(problem).slice(0, 200)}”. Open the address again, and save the page when it shows records.`);
		const records = [...everyElement(root)].filter((node) => node.name === 'record' && element(node, 'header'));
		const gone = records.filter((record) => attribute(element(record, 'header')!, 'status') === 'deleted');
		if (gone.length) notes.push(`${many(gone.length, 'record was', 'records were')} left out because the other website has removed ${gone.length === 1 ? 'it' : 'them'}.`);
		scope = records.filter((record) => !gone.includes(record)).flatMap((record) => elements(record, 'metadata'));
		const more = [...everyElement(root)].find((node) => node.name === 'resumptionToken');
		if (more && wordsIn(more)) {
			const total = Number(attribute(more, 'completeListSize'));
			notes.push(`This file is only the first part of the list${total > records.length ? `, which has ${total.toLocaleString('en-US')} records` : ''}. The other website gives the rest a page at a time, and each page is a file of its own.`);
		}
		const guides = scope.flatMap((part) => elements(part, 'ead'));
		if (guides.length) return { ...ead(guides[0]), from: 'oai' };
	}
	const books: XmlNode[] = [];
	const omeka: XmlNode[] = [];
	const cores: XmlNode[] = [];
	const walk = (node: XmlNode) => {
		const children = elements(node);
		if (children.some((child) => child.name === 'datafield')) books.push(node);
		else if (node.name === 'item' && (children.some((child) => child.name === 'elementSetContainer') || node.attributes.itemId !== undefined)) omeka.push(node);
		else if (children.some((child) => isDublinCore(child) && !elements(child).some(isDublinCore))) cores.push(node);
		else children.forEach(walk);
	};
	scope.forEach(walk);
	if (books.length) return marcList(books, from || 'marc', notes);
	if (omeka.length) return { from: 'omeka', tables: [fromFacts('Items', omeka.map(omekaXml))], notes };
	if (cores.length) return { from: from || 'dublin-core', tables: [fromFacts('Records', cores.map(dublinCore))], notes };
	if (from) throw new Error('This file is from a library feed, but not in a form that can be read here. Open the address again with metadataPrefix=oai_dc in it, and save that.');
	return null;
}
