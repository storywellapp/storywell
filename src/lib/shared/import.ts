/**
 * Turns a spreadsheet into draft items: which column goes where, what looks
 * wrong, and what each item will hold. The browser works all of this out, so
 * nothing is sent until the person has seen it. The server checks it again.
 */
import { cleanCell, type Sheet } from './csv.ts';
import { dateSort } from './dates.ts';
import { STANDARD_FIELDS, standardField } from './standard-fields.ts';
import { KINDS, LICENSES, RIGHTS } from './vocab.ts';

/** The most rows one sheet may bring in. Its file names are kept with the import, in one database value. */
export const MOST_ROWS = 25_000;
/** How many fields of its own a collection may have, beside the standard ones, and how long each value may be. Settings and the item page use the same limits. */
export const MOST_FIELDS = 40;
export const FIELD_LIMIT = 10_000;
export const MOST_SUBJECTS = 30;

/** Item columns a sheet can fill, with the same limits as the form on the item page. */
export const LIMITS = {
	local_id: 100,
	title: 300,
	title_as_found: 300,
	kind: 40,
	date_text: 120,
	creator: 300,
	summary: 500,
	description: 20000,
	series: 300,
	place: 300,
	publisher: 300,
	language: 20,
	source: 500,
	source_url: 800,
	rights: 20,
	rights_holder: 300,
	rights_note: 1000,
	content_note: 2000,
	alt_text: 1000
} as const;
export type ItemColumn = keyof typeof LIMITS;

export const TARGETS: [string, string][] = [
	['title', 'Title'],
	['local_id', 'Your object number'],
	['date_text', 'Date'],
	['kind', 'Kind of thing'],
	['creator', 'Made by'],
	['summary', 'Summary, one or two sentences'],
	['description', 'Description'],
	['subjects', 'Subjects'],
	['place', 'Place it is about'],
	['series', 'Series, album or box'],
	['title_as_found', 'Title as first written'],
	['publisher', 'Publisher'],
	['language', 'Language'],
	['source', 'Where it came from'],
	['source_url', 'Web address of the source'],
	['rights', 'Rights'],
	['rights_holder', 'Rights holder'],
	['rights_note', 'Rights note'],
	['content_note', 'Note before viewing'],
	['alt_text', 'What the picture shows, for people who cannot see it'],
	['file', 'File names'],
	['accession', 'Storywell’s own number']
];
export const targetLabel = (key: string) => TARGETS.find(([value]) => value === key)?.[1] ?? key;

/** These can take several columns. The words are joined, with a blank line for long text. */
const JOIN: Record<string, string> = {
	description: '\n\n',
	content_note: '\n\n',
	rights_note: '\n\n',
	summary: ' ',
	date_text: '-',
	local_id: '-',
	subjects: ';',
	file: ';',
	creator: '; ',
	place: ', ',
	source: '; '
};

export interface OwnField {
	id: string;
	label: string;
	shown: number;
	/** The standard field it is, or nothing for one the collection made up. */
	standard?: string;
}

export interface Column {
	heading: string;
	samples: string[];
	/** How many rows have something in this column. */
	filled: number;
	/** An item column, `field:<id>`, `new`, or `skip`. */
	target: string;
	newLabel: string;
	newShown: boolean;
	why: string;
	/** A standard field these words belong in, which the collection has not switched on yet. */
	standard: string;
	/** Whether to switch it on, instead of making a new field with the name on the sheet. */
	useStandard: boolean;
}

const simple = (text: string) =>
	text
		.normalize('NFD')
		.replace(/[\u0300-\u036f]/g, '')
		.toLowerCase()
		.replace(/&/g, ' and ')
		.replace(/#/g, ' number ')
		.replace(/[^a-z0-9]+/g, ' ')
		.trim();

/** Headings seen in exports from PastPerfect, Artwork Archive, CatalogIt, ArchivesSpace, CONTENTdm, Airtable, TMS, Omeka and hand-made sheets. */
const ALIASES: Record<string, string> = {};
const alias = (target: string, headings: string) => {
	for (const heading of headings.split(',')) ALIASES[simple(heading)] = target;
};
alias('accession', 'storywell number,storywell accession');
alias(
	'local_id',
	'object id,object number,object no,objectid,accession,accession no,accession number,accession num,acc no,accession id,catalog number,catalogue number,catalog no,catalogue no,catalog id,identifier,inventory number,inventory no,item number,item no,item id,number,no,id,call number,local id,reference number,reference code,ref no,dc identifier,entry id,museum number,unique id,your object number,your number,omeka number,entry object id,invno,objectnumber,inventorynumber,accessionnumber,component unique identifier,accession id 1,accessno,piece id,accessionnum,resource identifier,digital identifier,main reference number,id number,o id'
);
alias('title', 'title,item title,object title,name,object name title,name title,title name,title or name,dc title,caption title,work title,title of work,piece name,piece title,artwork title,accession title,entry title,primary title,o title');
alias('title_as_found', 'title as found,title as first written,original title,inscribed title,former title,title on item');
alias('kind', 'type,item type,what it is,what is it,object type,resource type,kind,kind of thing,object name,format,genre,category,classification,dc type,record type,material type,objname,entry type,piece type,artwork type title,radgeneralmaterialdesignation');
alias(
	'date_text',
	'date,dates,date created,created,date made,made on,date of creation,creation date,date text,display date,displaydate,object date,year,year made,date original,dc date,made created,circa,production date,year range from,year range to,year from,year to,date from,date to,begin date,end date,start date,earliest date,latest date,earlydate,latedate,date expression,date 1 expression,issued,date issued,date s made,date s created,dated,date display,display dates,primary date,event dates,date begin,date end,object begin date,object end date'
);
alias(
	'creator',
	'creator,artist,maker,narrator,interviewee,author,photographer,made by,who made it,artist maker,artist creator,creator maker,creator artist photographer,artist name,created by,photographer studio,dc creator,manufacturer,artist or maker,creator name,artists,makers,creators,artist display name,artist title,primary maker name,event actors,contributor author,creators description'
);
alias('description', 'description,full description,physical description,object description,item description,details,notes,dc description,scope and content,scope content,narrative,web description,label text,abstract,descrip,accession content description,scopecontent,scope and contents');
alias('summary', 'summary,short description,brief description,caption');
alias('subjects', 'subject,subjects,subject headings,keywords,tags,topics,search terms,subject terms,dc subject,lcsh,sterms,search term,classification terms,subject access points,subject titles');
alias('place', 'place,places,place made,geographic location,geographic area,geography,place of origin,origin,place depicted,coverage,spatial coverage,town,city,site,place it is about,location depicted,location of photograph,dc coverage,spatial,county,location shown,primary place,place access points,site location,site name');
alias('series', 'series,series title,album,collection,collection name,sub collection,subcollection,record group,body of work,portfolio,series album or box,album or box,folder title,collections,ispartof,is part of');
alias('publisher', 'publisher,published by,dc publisher');
alias('language', 'language,languages,dc language');
alias('source', 'source,where it came from,acquisition source,dc source');
alias('source_url', 'url,link,web address,source url,website,web link,web address of the source,item uri,reference url,identifier uri,is shown at,link resource');
alias('rights', 'rights,rights statement,copyright,copyright status,usage rights,dc rights,license,licence,rights status,creative commons,cc license,reuse license');
alias('rights_holder', 'rights holder,rightsholder,copyright holder,copyright owner,rights owner');
alias('rights_note', 'rights note,rights notes,copyright notes,restrictions,use restrictions,reproduction rights');
alias('content_note', 'content note,content warning,content advisory,note before viewing,sensitivity note');
alias('alt_text', 'alt text,alternative text,image description,what the picture shows,what the picture shows for people who cannot see it,visual description');
alias('file', 'file,files,file name,filename,file names,filenames,image,images,image file,image files,image name,image filename,photo,photos,scan,scans,media,media file,attachments,attachment,digital file,multimedia,image path,file path,imagefile,piece image filename or url,piece image filename,image url,primary image url,primary image,image urls,additional image urls,media filename,contentdm file name,archival file,original filename,original file name,media filenames,imagefile1,digital object uri,digital object path,file version file uri 1');

// The questions people write at the top of a sheet they made themselves.
alias('date_text', 'when,when taken,when it was taken,when was it taken,when made,when it was made,when was it made,date taken,taken on,about when,approximate date,approx date');
alias('creator', 'who took it,who took the picture,who took the photo,who took the photograph,taken by,who wrote it,written by,who drew it,who painted it,who recorded it');
alias('description', 'about it,what we know,what we know about it,the story,story behind it');
alias('place', 'where,where taken,where it was taken,where was it taken,where made,where it was made,where was it made');

for (const [key, label] of TARGETS) ALIASES[simple(label)] = key;
/** The headings Storywell writes itself. A field of the collection's own with one of these names is marked in the download. */
const RESERVED = new Set([...TARGETS.map(([, label]) => simple(label)), 'storywell number', 'object number']);

/** PastPerfect's codes, and other headings in capitals, as names that people would give a field. */
const CODES: Record<string, string> = { EARLYDATE: 'Earliest date', LATEDATE: 'Latest date', OBJECTID: 'Object number', HOMELOC: 'Where it is kept' };
const readable = (heading: string) => {
	const words = heading.replace(/_+/g, ' ').trim().slice(0, 80);
	return CODES[words] ?? (/^[A-Z][A-Z ]{5,}$/.test(words) ? words[0] + words.slice(1).toLowerCase() : words);
};

/** Which standard field a heading belongs to. */
const STANDARD: Record<string, string> = {};
for (const field of STANDARD_FIELDS) for (const heading of [field.label, ...field.headings]) STANDARD[simple(heading)] ??= field.key;

/**
 * The words of a heading, without the marks other programs put around them:
 * "Title (either or Date is *REQUIRED*)" from ArchivesSpace, "Date(1) expression".
 */
const written = (heading: string) =>
	simple(heading.replace(/ \(\d+\)$/, '').replace(/^(\w+:\w+)\/\d+\/@value$/, '$1').replace(/\[[a-z]{2}(_[a-z]{2})?\]$/i, '').replace(/ \(your own field\)$/i, '').replace(/\([^)]*\brequired\b[^)]*\)|\*required\*|\(\d+\)/gi, ' '));

/** Omeka writes "Dublin Core:Title" or "dcterms:title". What follows is an ordinary heading, except "format", which there means a file type. */
const PREFIX = /^((dcterms|dublin core|dc)\s+(?!format$)|(item type metadata|digital object|source resource)\s+)/;
const lookUp = (table: Record<string, string>, name: string): string | undefined => table[name] ?? table[name.replace(PREFIX, '')];

/** "scopeAndContent" and "AccessionNumber" are words run together. They are taken apart when the whole says nothing. */
const headingName = (heading: string): string => {
	const whole = written(heading);
	if (lookUp(ALIASES, whole) || lookUp(STANDARD, whole) || LEAVE_OUT.has(whole)) return whole;
	return written(heading.replace(/([a-z\d])([A-Z])/g, '$1 $2').replace(/([A-Z])([A-Z][a-z])/g, '$1 $2'));
};

/** Words that say "State" is about the row and not about a place. */
const ROW_STATE = /^(active|inactive|draft|new|open|closed|done|complete|completed|pending|published|unpublished|private|public|\d+)$/i;

/** Bookkeeping that other programs add. Offered as something to leave out. */
const LEAVE_OUT = new Set(
	'record id,recordid,sys id,sysid,guid,uuid,created at,updated at,last modified,modified,modified by,updated by,updated,last updated,cataloged by,catalogued by,catalog date,cataloged on,date cataloged,date catalogued,entered by,date entered,flag,row,row number,state,who can see it,who can open the files,files in storywell,description level,level of description,hierarchical relationship,catby,catdate,updatedby,publish,featured,digital object publish,o is public,o owner,o created,o modified,o resource template,o thumbnail,o media,api model,api link,timestamp,sort title,title sort,contentdm number,contentdm file path,date modified,record status,audit user,uniqueid'
		.split(',')
		.map(simple)
);

/** Details that museums keep to themselves. They become fields only stewards see. */
const PRIVATE = /\b(people|persons?|sitters?|names?|donor|address|phone|email|e mail|value|valuation|price|cost|apprais\w*|insur\w*|purchase\w*|location|shelf|box|bin|cabinet|drawer|room|storage|condition|loan|lender|tenant|contact|deaccession\w*|legal|vendor|seller|staff)\b/;

/** Whether a heading names something that museums keep to themselves. */
export const isPrivateHeading = (heading: string): boolean => PRIVATE.test(headingName(heading));

/** Vague headings give way when a plainer one for the same thing is on the sheet. */
const WEAK = new Set(
	'id,no,number,entry id,unique id,omeka number,item id,identifier,name,type,format,genre,category,classification,material type,notes,details,abstract,physical description,item description,object description,narrative,label text,web description,caption,collection,collection name,folder title,created,circa,created by,narrator,interviewee,accessno,record id'
		.split(',')
		.map(simple)
);
const RANGE = /\b(from|to|begin|end|start|earliest|latest|earlydate|latedate)\b/;

/** Several columns may be joined into these. Every other target takes the first column that fits. */
const SHARED = new Set(['subjects', 'file', 'place']);

/** What a value is when it is only about the file: "image/jpeg". */
const FILE_TYPE = /^[a-z]+\/[a-z0-9.+-]+$/i;
/** What other programs write about a record and not about the thing: "@context", "dcterms:title/0/property_id". */
const ABOUT_THE_RECORD = /^@(context|id|type)\b|^o:(created|modified)\b| @id$|\/(type|property_id|property_label|is_public|@id|@type\/\d+|o:id)$/;
/** Headings that say plainly that this is the number written on the thing. */
const SURE_NUMBER = /\b(object|accession|inventory|catalog|catalogue|museum|your)\b.*\b(number|no|num)\b|^(objectnumber|accessionnumber|accessionnum|inventorynumber|invno|storywell)/;

/**
 * The column with an organization's own numbers. A database often has two: the
 * number written on the thing, and one the program counts with. The first is
 * different for every row, and is seldom only digits.
 */
function numberColumn(sheet: Sheet, columns: Column[], names: string[], targets: (string | undefined)[]): number {
	let best = -1;
	let most = -Infinity;
	const fullest = Math.max(0, ...columns.map((column, index) => (targets[index] === 'local_id' ? column.filled : 0)));
	columns.forEach((column, index) => {
		if (targets[index] !== 'local_id' || column.filled === 0 || column.filled < fullest / 2) return;
		const values = sheet.rows.map((row) => cleanCell(row.cells[index] ?? '')).filter(Boolean);
		const score = (new Set(values).size >= values.length * 0.95 ? 4 : 0) + (SURE_NUMBER.test(names[index]) ? 1 : 0) + (WEAK.has(names[index]) ? 0 : 1) + (values.every((value) => /^\d+$/.test(value)) ? 0 : 1);
		if (score > most) [best, most] = [index, score];
	});
	return best;
}

/** Whether two columns hold the same words, or one of them is empty where they differ. */
const repeats = (sheet: Sheet, column: number, other: number) => sheet.rows.every((row) => !(row.cells[column] ?? '').trim() || cleanCell(row.cells[column]) === cleanCell(row.cells[other] ?? ''));

/** Guesses where each column goes. Anything it does not know becomes a private field, so nothing is lost by accident. */
export function guessColumns(sheet: Sheet, own: OwnField[]): Column[] {
	const taken = new Set<string>();
	const ownByName = new Map(own.map((field) => [simple(field.label), field]));
	const columns = sheet.headings.map((heading, index): Column => {
		const values = sheet.rows.map((row) => cleanCell(row.cells[index] ?? '')).filter(Boolean);
		return {
			heading,
			samples: [...new Set(values)].slice(0, 3),
			filled: values.length,
			target: '',
			newLabel: readable(heading),
			newShown: false,
			why: '',
			standard: '',
			useStandard: false
		};
	});
	const names = columns.map((column) => headingName(column.heading));
	// CONTENTdm ends every list with the day each record was made there, which is not the date of the thing.
	const madeInProgram = names.includes('contentdm number') ? names.findLastIndex((name, index) => name === 'date created' && names[index + 1] === 'date modified') : -1;
	const valuesOf = (index: number) => sheet.rows.map((row) => cleanCell(row.cells[index] ?? '')).filter(Boolean);
	const targets = names.map((name, index) => {
		if (ABOUT_THE_RECORD.test(columns[index].heading) || index === madeInProgram) return undefined;
		const target = lookUp(ALIASES, name);
		// In most catalogs a format is a kind of thing. In others it is a size, or the type of a file.
		if (target === 'kind' && /\bformat$/.test(name)) {
			const values = [...new Set(valuesOf(index))];
			if (values.filter((value) => matchKind(value).kind).length < values.length / 2) return undefined;
		}
		// "Media" and "Photo" can hold the name of a file, or words such as "Cassette Tape" and "Yes".
		if (target === 'file' && !/file|path|ur[il]/.test(name)) {
			const values = valuesOf(index);
			if (values.filter(namesFile).length < values.length / 2) return undefined;
		}
		return target;
	});
	const numbers = numberColumn(sheet, columns, names, targets);
	const someonesAddress = names.some((name, index) => columns[index].filled > 0 && /^(address( line)?( ?\d)?|street( address)?|mailing address|zip( code)?|zipcode|postcode|postal code|phone\w*|telephone|email|e mail)$/.test(name));
	// ArchivesSpace keeps one number in up to four boxes.
	const inParts = names.some((name, index) => name === 'accession id 2' && columns[index].filled > 0);
	// The number Omeka gave is only there for items that have no other, so the two make one column.
	const omekaNumber = names.indexOf('omeka number');
	const fillsIn = (index: number) => omekaNumber !== -1 && numbers !== -1 && index !== numbers && targets[index] === 'local_id' && [index, numbers].includes(omekaNumber) && !sheet.rows.some((row) => (row.cells[index] ?? '').trim() && (row.cells[numbers] ?? '').trim());
	const switchedOn = new Map(own.filter((field) => field.standard).map((field) => [field.standard!, field]));
	// A second column for the same box, such as "Call number" beside "Object ID", is better off in the standard field it names.
	const plainerElsewhere = (known: string, index: number) =>
		targets.some((other, i) => i !== index && other === known && columns[i].filled > 0 && !lookUp(STANDARD, names[i]));

	columns.forEach((column, index) => {
		const name = names[index];
		if (column.filled === 0) {
			column.target = 'skip';
			column.why = 'This column is empty.';
			return;
		}
		const mine = ownByName.get(name);
		const marked = / \(your own field\)$/i.test(column.heading);
		if (mine && (marked || !RESERVED.has(name))) {
			column.target = `field:${mine.id}`;
			ownByName.delete(name);
			return;
		}
		if (ABOUT_THE_RECORD.test(column.heading) || valuesOf(index).every((value) => FILE_TYPE.test(value))) {
			column.target = 'skip';
			column.why = 'This is about the record or the file, and not about the thing.';
			return;
		}
		// Programs that work on lists often add a column that only counts the rows.
		if (/^(column [a-z]+|unnamed \d+|index)$/.test(name) && sheet.rows.length > 2 && sheet.rows.every((row, i, all) => /^\d+$/.test(row.cells[index] ?? '') && (i === 0 || Number(row.cells[index]) === Number(all[i - 1].cells[index]) + 1))) {
			column.target = 'skip';
			column.why = 'This only counts the rows.';
			return;
		}
		if ((inParts && /^accession id [1-4]$/.test(name)) || fillsIn(index)) {
			column.target = 'local_id';
			taken.add('local_id');
			return;
		}
		const fits = lookUp(STANDARD, name);
		const on = fits && switchedOn.get(fits);
		if (on) {
			column.target = `field:${on.id}`;
			return;
		}
		if (index === numbers) {
			column.target = 'local_id';
			taken.add('local_id');
			return;
		}
		// The town of a person who gave something is part of their address, and not the place a thing is about.
		if (someonesAddress && /^(city|town|state|county|country|province|region|website|web address|url|link)$/.test(name)) {
			column.target = 'new';
			column.why = 'This looks like part of a person’s address, so only stewards will see it.';
			return;
		}
		if (targets[index] === 'summary' && numbers !== -1 && repeats(sheet, index, numbers)) {
			column.target = 'skip';
			column.why = `This repeats “${columns[numbers].heading}”.`;
			return;
		}
		if (name === 'state' && !column.samples.every((sample) => ROW_STATE.test(sample))) {
			column.target = 'place';
			taken.add('place');
			return;
		}
		// The number another catalog gave a record is worth keeping when the sheet has no better one.
		if ((name === 'record id' || name === 'recordid') && !targets.some((other, i) => other === 'local_id' && columns[i].filled > 0)) {
			column.target = 'local_id';
			taken.add('local_id');
			return;
		}
		if (LEAVE_OUT.has(name) || index === madeInProgram) {
			column.target = 'skip';
			column.why = 'This looks like bookkeeping from another program.';
			return;
		}
		const known = targets[index];
		const range = known === 'date_text' && RANGE.test(name);
		const plainer = known && (WEAK.has(name) || range) && names.some((other, i) => i !== index && columns[i].filled > 0 && targets[i] === known && !WEAK.has(other) && !RANGE.test(other));
		const second = known === 'local_id' && index !== numbers;
		if (known && !plainer && !second && !(fits && plainerElsewhere(known, index)) && (range || SHARED.has(known) || !taken.has(known))) {
			column.target = known;
			taken.add(known);
			if (known === 'source') column.why = 'If this names a donor or a seller, choose a field that only stewards see.';
			return;
		}
		const first = known && taken.has(known) ? columns.findIndex((other) => other.target === known) : -1;
		if (!fits && first !== -1 && first < index && repeats(sheet, index, first)) {
			column.target = 'skip';
			column.why = `This repeats “${columns[first].heading}”.`;
			return;
		}
		column.target = 'new';
		if (fits) {
			column.standard = fits;
			column.useStandard = true;
		}
		if (PRIVATE.test(name)) column.why = 'This can hold details that should stay with the stewards, such as names, prices or where a thing is kept.';
		else if (known && !fits) column.why = `Another column already goes to “${targetLabel(known)}”.`;
	});

	// With no title column, an object name or a caption is the next best thing. A description is not: it can run to pages.
	// An empty title column says that nobody gave titles, and then the object name and number make one: "Cup, 2003.2.3".
	if (!taken.has('title') && !targets.includes('title')) {
		// A caption that is only the number again says nothing.
		const says = (index: number) => valuesOf(index).filter((value) => /\p{L}{3}/u.test(value)).length >= sheet.rows.length / 2;
		const index = names.findIndex((name, i) => ['object name', 'objname', 'caption', 'summary'].includes(name) && columns[i].target !== 'skip' && says(i));
		if (index !== -1) {
			columns[index].target = 'title';
			columns[index].why = 'There is no title column, so this one is used for titles. Please check it.';
		}
	}
	return columns;
}

/** What a person chose for the columns of an earlier list from the same program. */
export interface LastTime {
	columns: Pick<Column, 'heading' | 'target' | 'newLabel' | 'newShown' | 'standard' | 'useStandard'>[];
	choices?: Partial<Choices>;
}

/** Puts the columns where they went last time. Headings that were not there last time keep the guess. */
export function asLastTime(columns: Column[], last: LastTime, own: OwnField[]): { columns: Column[]; same: number } {
	const before = new Map(last.columns.map((column) => [simple(column.heading), column]));
	const targets = new Set(TARGETS.map(([key]) => key));
	let same = 0;
	const next = columns.map((column): Column => {
		const was = before.get(simple(column.heading));
		if (!was || column.filled === 0) return column;
		if (was.target === 'new') {
			// The field made last time is one the collection has now.
			const label = was.useStandard ? standardField(was.standard)?.label : was.newLabel;
			const mine = own.find((field) => (was.useStandard && field.standard === was.standard) || simple(field.label) === simple(label || was.heading));
			same++;
			return mine ? { ...column, target: `field:${mine.id}`, why: '' } : { ...column, target: 'new', newLabel: was.newLabel, newShown: was.newShown === true, standard: was.standard, useStandard: was.useStandard, why: '' };
		}
		if (was.target === 'skip' || targets.has(was.target) || own.some((field) => `field:${field.id}` === was.target)) {
			same++;
			return { ...column, target: was.target, why: '' };
		}
		return column;
	});
	return { columns: next, same };
}

/** The answers that hold for any list from the same program. What to do with items already here is asked each time. */
export const choicesFrom = (last: LastTime): Choices => {
	const { rights = {}, kinds = {}, defaultKind, keepKindWords, noTitle, repeated } = last.choices ?? {};
	return {
		...structuredClone(DEFAULT_CHOICES),
		rights: { ...rights },
		kinds: { ...kinds },
		...(KINDS.some(([kind]) => kind === defaultKind) && { defaultKind }),
		...(keepKindWords !== undefined && { keepKindWords }),
		...(noTitle && { noTitle }),
		...(repeated && { repeated })
	};
};

/** The name of the field that a column marked `new` will fill. */
export const newFieldLabel = (column: Column): string =>
	(column.useStandard && standardField(column.standard)?.label) || (column.newLabel.trim() || column.heading).slice(0, 80).trim();

/** The official names on RightsStatements.org, which differ a little from the shorter ones Storywell shows. */
const OFFICIAL: Record<string, string> = {
	'in copyright educational use permitted': 'InC-EDU',
	'in copyright non commercial use permitted': 'InC-NC',
	'in copyright rights holder s unlocatable or unidentifiable': 'InC-RUU',
	'in copyright eu orphan work': 'InC-OW-EU',
	'no copyright united states': 'NoC-US',
	'no copyright non commercial use only': 'NoC-NC',
	'no copyright contractual restrictions': 'NoC-CR',
	'no copyright other known legal restrictions': 'NoC-OKLR'
};

/** A Creative Commons license, from its address or its short name, such as "CC BY-NC 4.0". */
function matchLicense(words: string): string | null {
	const address = words.match(/creativecommons\.org\/(licenses|publicdomain)\/([a-z-]+)/i);
	const short = simple(words.replace(/creative commons/i, 'cc')).replace(/ (\d|\d \d)( international)?$/, '');
	const name = address ? (address[1].toLowerCase() === 'publicdomain' ? (address[2].toLowerCase() === 'zero' ? 'cc0' : '') : `cc ${simple(address[2])}`) : short === 'cc zero' ? 'cc0' : short;
	return LICENSES.find(([code]) => simple(code) === name)?.[0] ?? null;
}

/** Only an exact statement is taken as one. "Public domain" is a judgment, so a person makes it. */
export function matchRights(words: string): string | null {
	const uri = words.match(/rightsstatements\.org\/(?:vocab|page)\/([A-Za-z-]+)/)?.[1];
	const text = simple(uri ?? words);
	const license = matchLicense(words);
	if (license) return license;
	return RIGHTS.find(([code, label]) => simple(code) === text || simple(label) === text)?.[0] ?? OFFICIAL[text] ?? null;
}

/** The first kind in each list that this version of Storywell has. */
const KIND_WORDS: [RegExp, string[]][] = [
	[/\b(oral histor\w*|interviews?)\b/, ['oral-history']],
	[/\b(contact sheets?|proof sheets?)\b/, ['contact-sheet', 'photograph']],
	[/\b(negatives?|photographic negatives?)\b/, ['print', 'photograph']],
	[/\b(albums?|scrapbooks?)\b/, ['album', 'book']],
	[/\b(photo\w*|slides?|daguerreotypes?|tintypes?|ambrotypes?|cabinet cards?|cartes? de visite|snapshots?)\b/, ['photograph']],
	[/\b(letters?|correspondence|telegrams?|postcards?)\b/, ['letter']],
	[/\b(maps?|plans?|plats?|atlas(es)?)\b/, ['map']],
	[/\b(thes[ei]s|dissertations?)\b/, ['thesis']],
	[/\b(clippings?|newspapers?)\b/, ['newspaper', 'article']],
	[/\b(articles?|magazines?)\b/, ['article']],
	[/\b(posters?|flyers?|broadsides?)\b/, ['poster', 'document']],
	[/\b(books?|pamphlets?|yearbooks?)\b/, ['book']],
	[/\breports?\b/, ['report']],
	[/\b(sheet music|music)\b/, ['music', 'audio']],
	[/\b(audio|sound|cassettes?|reel to reel|phonograph)\b/, ['audio']],
	[/\b(video\w*|films?|vhs|moving images?|motion pictures?)\b/, ['video']],
	[/\b(certificates?|deeds?|census|ledgers?|minutes|permits?)\b/, ['record']],
	[/\b(sculptur\w*|statues?|statuettes?|carvings?|busts?|assemblages?)\b/, ['sculpture', 'object']],
	[/\b(paintings?|drawings?|lithographs?|etchings?|artworks?|engravings?)\b/, ['artwork', 'object']],
	[/\b(textiles?|quilts?|clothing|dress(es)?|uniforms?|hats?|shoes?|costumes?)\b/, ['textile', 'object']],
	[/\b(documents?|manuscripts?|papers?|programs?|text)\b/, ['document']],
	[/\b(still images?)\b/, ['photograph']],
	[/\b(objects?|artifacts?|artefacts?|tools?|furniture|chairs?|tables?|jewelry|ceramics?|pottery|baskets?|masks?)\b/, ['object']]
];

export function matchKind(words: string): { kind: string | null; exact: boolean } {
	const text = simple(words.replace(/([a-z])([A-Z])/g, '$1 $2'));
	const exact = KINDS.find(([key, label]) => simple(key) === text || simple(label) === text || `${simple(label)}s` === text);
	if (exact) return { kind: exact[0], exact: true };
	const candidates = KIND_WORDS.find(([pattern]) => pattern.test(text))?.[1] ?? [];
	return { kind: candidates.find((kind) => KINDS.some(([key]) => key === kind)) ?? null, exact: false };
}

const LANGUAGES: Record<string, string> = {
	english: 'en', eng: 'en', spanish: 'es', spa: 'es', french: 'fr', fre: 'fr', fra: 'fr', german: 'de', ger: 'de', deu: 'de', portuguese: 'pt', italian: 'it',
	yoruba: 'yo', igbo: 'ig', hausa: 'ha', swahili: 'sw', amharic: 'am', arabic: 'ar', chinese: 'zh', korean: 'ko', japanese: 'ja', vietnamese: 'vi',
	'haitian creole': 'ht', gullah: 'gul', cherokee: 'chr', latin: 'la', hebrew: 'he', yiddish: 'yi', russian: 'ru', hindi: 'hi'
};

/** A language as the short code catalogs use, when its name is one we know. Otherwise the words as they are. */
export const languageCode = (words: string): string => LANGUAGES[simple(words)] ?? words;

export interface Choices {
	noTitle: 'stand-in' | 'leave-out';
	repeated: 'all' | 'first';
	existing: 'skip' | 'fill';
	/** Filling a published item's empty boxes sends it back for review, so it leaves public view until then. */
	fillPublished: boolean;
	rights: Record<string, string>;
	kinds: Record<string, string>;
	defaultKind: string;
	keepKindWords: boolean;
}

export const DEFAULT_CHOICES: Choices = {
	noTitle: 'stand-in',
	repeated: 'all',
	existing: 'skip',
	fillPublished: false,
	rights: {},
	kinds: {},
	defaultKind: 'object',
	keepKindWords: true
};

export interface Existing {
	id: string;
	accession: string;
	local_id: string;
	title: string;
	status: string;
}

export interface PlanRow {
	n: number;
	values: Partial<Record<ItemColumn, string>>;
	subjects: string[];
	/** Values for own fields, by the position of their column. */
	fields: Record<number, string>;
	files: string[];
	/** Set when this row is about something already in the collection. */
	existing: Existing | null;
}

export interface Plan {
	add: PlanRow[];
	fill: PlanRow[];
	leftOut: { n: number; name: string; why: string }[];
	noTitle: number[];
	badDates: { text: string; rows: number }[];
	noDate: number;
	rights: { text: string; rows: number; code: string | null }[];
	kinds: { text: string; rows: number; kind: string | null }[];
	repeated: { number: string; rows: number[] }[];
	existing: Existing[];
	long: { n: number; heading: string; length: number; limit: number; moved: boolean }[];
	noNumber: number;
	oralHistories: number;
}

/** An address as the name at its end: https://example.org/pictures/moss%20house.jpg?size=large is "moss house.jpg". */
const plainName = (address: string) => {
	const name = address.replace(/[?#].*$/, '');
	try {
		return decodeURIComponent(name);
	} catch {
		return name;
	}
};

/** File names in one cell. Airtable writes each as "house.jpg (https://...)", and others give only the address. */
const splitNames = (text: string) =>
	text
		.replace(/\s*\(https?:\/\/[^\s()]*\)\s*,?/gi, ';')
		.replace(/https?:\/\/[^\s;|,]+/gi, plainName)
		.split(/\s*[;|\n]\s*|,\s*(?=[^,;|]+\.[a-z0-9]{2,5}\s*(?:,|$))/i)
		.map((name) => name.split(/[\\/]/).pop()?.trim() ?? '')
		.filter(Boolean);

/** "house.jpg", "IMG_0412" and web addresses, but not "Cassette Tape", "8mm" or "Yes". */
const namesFile = (text: string) => /https?:\/\//i.test(text) || splitNames(text).some((name) => /\.[a-z0-9]{2,5}$/i.test(name) || /^\S*\d{3}\S*$/.test(name));

/** Only the letters and digits, to see whether two boxes say the same. */
const bare = (text: string) => text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');

const tally = <T extends { rows: number }>(map: Map<string, T>, key: string, make: () => T) => {
	const entry = map.get(key) ?? make();
	entry.rows++;
	map.set(key, entry);
};

const same = (text: string) => text.trim().toLowerCase();

/** Works out every row. Pure, so the same sheet and the same answers always give the same plan. */
export function buildPlan(sheet: Sheet, columns: Column[], choices: Choices, known: Existing[]): Plan {
	const plan: Plan = {
		add: [], fill: [], leftOut: [], noTitle: [], badDates: [], noDate: 0, rights: [], kinds: [], repeated: [], existing: [], long: [], noNumber: 0, oralHistories: 0
	};
	const badDates = new Map<string, { text: string; rows: number }>();
	const rights = new Map<string, Plan['rights'][number]>();
	const kinds = new Map<string, Plan['kinds'][number]>();
	const byNumber = new Map(known.filter((item) => item.local_id).map((item) => [same(item.local_id), item]));
	const byAccession = new Map(known.map((item) => [same(item.accession), item]));
	const numbers = new Map<string, { number: string; rows: PlanRow[] }>();
	const met = new Set<string>();
	const seenExisting = new Set<string>();
	const hasKind = columns.some((column) => column.target === 'kind');
	// Airtable and Omeka write "Houses,Porches". Commas stay inside a subject only where people typed them, as in "Moss, Ada".
	const tight = new Set(
		columns.flatMap((column, index) => {
			if (column.target !== 'subjects') return [];
			const cells = sheet.rows.map((row) => row.cells[index] ?? '');
			return cells.some((cell) => cell.includes(',')) && !cells.some((cell) => /,(\s|\d|$)/.test(cell)) ? [index] : [];
		})
	);

	const together = columns.flatMap((column, index) => (column.newLabel === TOGETHER && (column.target === 'new' || column.target.startsWith('field:')) ? [index] : []));

	for (const row of sheet.rows) {
		const gathered: Record<string, string[]> = {};
		const line: PlanRow = { n: row.n, values: {}, subjects: [], fields: {}, files: [], existing: null };
		const extra: string[] = [];
		columns.forEach((column, index) => {
			if (column.target === 'skip') return;
			const value = cleanCell(row.cells[index] ?? '');
			if (!value) return;
			if (column.target === 'new' || column.target.startsWith('field:')) {
				if (value.length > FIELD_LIMIT) plan.long.push({ n: row.n, heading: column.heading, length: value.length, limit: FIELD_LIMIT, moved: false });
				line.fields[index] = value.slice(0, FIELD_LIMIT);
				return;
			}
			(gathered[column.target] ??= []).push(tight.has(index) ? value.replaceAll(',', ';') : value);
		});
		const joined = (target: string) => [...new Set(gathered[target] ?? [])].join(JOIN[target] ?? '; ');

		if (together.length) {
			const length = together.reduce((sum, index) => sum + (line.fields[index] ? columns[index].heading.length + line.fields[index].length + 4 : 0), 0);
			if (length > FIELD_LIMIT) plan.long.push({ n: row.n, heading: TOGETHER, length, limit: FIELD_LIMIT, moved: false });
		}
		const kindWords = joined('kind');
		const subjects = joined('subjects')
			.split(/[;|\n]/)
			.map((subject) => subject.replace(/\s+/g, ' ').trim())
			.filter(Boolean);
		line.files = row.files ?? splitNames((gathered.file ?? []).join(';'));

		const number = joined('local_id');
		const accession = joined('accession');
		line.existing = byAccession.get(same(accession)) ?? byNumber.get(same(number)) ?? null;

		// A word such as "Quilt" is worth more than the kind it falls under, so it is kept as a subject.
		let kind = choices.defaultKind;
		if (kindWords) {
			const match = matchKind(kindWords);
			kind = match.exact ? match.kind! : (choices.kinds[kindWords] ?? match.kind ?? choices.defaultKind);
			if (!match.exact) {
				tally(kinds, kindWords, () => ({ text: kindWords, rows: 0, kind: match.kind }));
				if (choices.keepKindWords && kindWords.length <= 200) subjects.push(...kindWords.split(/\s*[;|]\s*/).filter(Boolean));
			}
		}
		if (kindWords || !line.existing) line.values.kind = kind;

		for (const target of Object.keys(LIMITS) as ItemColumn[]) {
			if (['kind', 'rights', 'title', 'description'].includes(target)) continue;
			let value = joined(target);
			if (!value) continue;
			// A caption that is only the number again says nothing.
			if (target === 'summary' && bare(value) && [number, accession].some((one) => bare(one) === bare(value))) continue;
			if (target === 'language') value = value.split(/\s*[;|]\s*/).map(languageCode).join(', ');
			if (target === 'source_url' && !/^https?:\/\/\S+$/.test(value)) {
				// A library record often has several. The first has a box, and the others are kept in the description.
				const [address, ...others] = value.split(/[;|]?\s+/).filter((words) => /^https?:\/\/\S+$/.test(words));
				if (!address || value.split(/\s+/).length !== others.length + 1) {
					extra.push(`Web address: ${value}`);
					continue;
				}
				extra.push(...others.map((other) => `Web address: ${other}`));
				value = address;
			}
			if (value.length > LIMITS[target]) {
				const heading = columns.find((column) => column.target === target)?.heading ?? targetLabel(target);
				plan.long.push({ n: row.n, heading, length: value.length, limit: LIMITS[target], moved: true });
				extra.push(`${heading}: ${value}`);
				value = value.slice(0, LIMITS[target] - 1).trimEnd() + '…';
			}
			line.values[target] = value;
		}

		const rightsWords = joined('rights');
		if (rightsWords) {
			const exact = matchRights(rightsWords);
			const code = exact ?? choices.rights[rightsWords] ?? null;
			if (!exact) {
				tally(rights, rightsWords, () => ({ text: rightsWords, rows: 0, code }));
				const note = [line.values.rights_note, rightsWords].filter(Boolean).join('\n\n');
				if (note.length <= LIMITS.rights_note) line.values.rights_note = note;
				else extra.push(`Rights: ${rightsWords}`);
			}
			if (code) line.values.rights = code;
		}

		let title = joined('title').replace(/\s+/g, ' ');
		if (title.length > LIMITS.title) {
			plan.long.push({ n: row.n, heading: 'Title', length: title.length, limit: LIMITS.title, moved: true });
			extra.unshift(title);
			title = title.slice(0, LIMITS.title - 1).trimEnd() + '…';
		}
		if (!title && !line.existing) {
			plan.noTitle.push(row.n);
			if (choices.noTitle === 'leave-out') {
				plan.leftOut.push({ n: row.n, name: number, why: 'It has no title.' });
				continue;
			}
			title = [kindWords.length <= 100 && kindWords ? kindWords : 'Untitled', number].filter(Boolean).join(', ').slice(0, LIMITS.title);
		}
		if (title) line.values.title = title;

		// Anything cut short, or that has no box, is kept whole at the end of the description.
		const description = [joined('description'), ...extra].filter(Boolean).join('\n\n');
		if (description.length > LIMITS.description) {
			plan.long.push({ n: row.n, heading: 'Description', length: description.length, limit: LIMITS.description, moved: false });
		}
		if (description) line.values.description = description.slice(0, LIMITS.description);

		const clean = [...new Set(subjects)];
		if (clean.length > MOST_SUBJECTS) plan.long.push({ n: row.n, heading: 'Subjects', length: clean.length, limit: MOST_SUBJECTS, moved: false });
		line.subjects = clean.slice(0, MOST_SUBJECTS).map((subject) => subject.slice(0, 200));

		if (number) {
			const group = numbers.get(same(number)) ?? { number, rows: [] };
			group.rows.push(line);
			numbers.set(same(number), group);
			if (choices.repeated === 'first' && met.has(same(number))) {
				// The extra row may only be there to name another scan, so its files go with the first.
				for (const name of line.files) if (!group.rows[0].files.includes(name)) group.rows[0].files.push(name);
				plan.leftOut.push({ n: row.n, name: number, why: `Row ${group.rows[0].n} has the same number.` });
				continue;
			}
			met.add(same(number));
		}

		if (line.existing) {
			if (!seenExisting.has(line.existing.id)) plan.existing.push(line.existing);
			const again = seenExisting.has(line.existing.id);
			seenExisting.add(line.existing.id);
			if (choices.existing === 'skip' || again || line.existing.status === 'withdrawn') {
				plan.leftOut.push({
					n: row.n,
					name: number || accession,
					why:
						line.existing.status === 'withdrawn'
							? `${line.existing.accession} was withdrawn, so it is left alone.`
							: again
								? `An earlier row already fills ${line.existing.accession}.`
								: `It is already here as ${line.existing.accession}.`
				});
				continue;
			}
			plan.fill.push(line);
		} else {
			if (!number) plan.noNumber++;
			if (line.values.kind === 'oral-history') plan.oralHistories++;
			plan.add.push(line);
		}
		const date = line.values.date_text;
		if (!date) plan.noDate++;
		else if (dateSort(date) === null) tally(badDates, date, () => ({ text: date, rows: 0 }));
	}

	const most = <T extends { rows: number }>(map: Map<string, T>) => [...map.values()].sort((a, b) => b.rows - a.rows);
	plan.badDates = most(badDates);
	plan.rights = most(rights);
	plan.kinds = hasKind ? most(kinds) : [];
	plan.repeated = [...numbers.values()].filter((group) => group.rows.length > 1).map((group) => ({ number: group.number, rows: group.rows.map((row) => row.n) }));
	return plan;
}

export interface SentRow {
	n: number;
	id: string;
	values: Partial<Record<ItemColumn, string>>;
	subjects: string[];
	fields: Record<string, string>;
	files: string[];
}

export const MOST_PER_REQUEST = 100;
const REQUEST_SIZE = 400_000;

/** The same row of the same import always gets the same id, so sending it twice cannot make a double. */
export function rowId(importId: string, n: number): string {
	return importId.slice(0, 16) + n.toString(32).replace(/[a-v]/g, (letter) => '0123456789abcdefghjkmnpqrstvwxyz'[parseInt(letter, 32)]).padStart(6, '0');
}

/** Groups rows so that one request stays well inside what the server and database accept. */
export function inBatches(rows: SentRow[]): SentRow[][] {
	const batches: SentRow[][] = [];
	let size = Infinity;
	for (const row of rows) {
		const length = JSON.stringify(row).length;
		if (size + length > REQUEST_SIZE || batches[batches.length - 1].length >= MOST_PER_REQUEST) {
			batches.push([]);
			size = 0;
		}
		batches[batches.length - 1].push(row);
		size += length;
	}
	return batches;
}

/**
 * `fieldIds` gives the field for each column position. Two columns for one field
 * are joined. With `headings`, each part says which column it came from, so that
 * "Edition: Number" and "Edition: Total Pieces" stay clear in one box.
 */
/** The one field that takes what is left when a list has more columns than a collection can have fields. */
export const TOGETHER = 'Other details';
/** With this many fields of its own from one list, a person can still find their way in them. */
const APART = 20;

/**
 * PastPerfect and ArchivesSpace give a hundred columns and more, and a collection
 * can have 40 fields of its own. The columns with the most in them get a field
 * each. The others go into one field, for stewards only, each under its heading.
 */
export function keepTogether(columns: Column[], own: (OwnField & { standard?: string })[]): Column[] {
	const alone = columns.filter((column) => column.target === 'new' && !column.useStandard && newFieldLabel(column) !== TOGETHER);
	const mine = own.filter((field) => !field.standard);
	const there = mine.find((field) => field.label === TOGETHER);
	const all = new Set([...mine.map((field) => field.label.toLowerCase()), ...alone.map((column) => newFieldLabel(column).toLowerCase())]);
	const room = MOST_FIELDS - mine.length - (there ? 0 : 1);
	if (all.size <= MOST_FIELDS || room < 0) return columns;
	const most = new Set([...alone].sort((a, b) => b.filled - a.filled).slice(0, Math.min(room, APART)));
	return columns.map((column) =>
		alone.includes(column) && !most.has(column)
			? { ...column, target: there ? `field:${there.id}` : 'new', newLabel: TOGETHER, newShown: false, why: `This goes into one field with others, under its own heading. A collection can have ${MOST_FIELDS} fields of its own.` }
			: column
	);
}

export function toSent(rows: PlanRow[], importId: string, fieldIds: Record<number, string>, headings: string[] = []): SentRow[] {
	const shared = new Set(Object.values(fieldIds).filter((id, index, all) => all.indexOf(id) !== index));
	return rows.map((row) => {
		const fields: Record<string, string> = {};
		for (const [index, words] of Object.entries(row.fields)) {
			const id = fieldIds[Number(index)];
			const value = headings.length && shared.has(id) ? `${headings[Number(index)]}: ${words}` : words;
			if (id) fields[id] = (fields[id] && fields[id] !== value ? `${fields[id]}; ${value}` : value).slice(0, FIELD_LIMIT);
		}
		return { n: row.n, id: row.existing?.id ?? rowId(importId, row.n), values: row.values, subjects: row.subjects, fields, files: row.files };
	});
}

export const fieldKey = (label: string) => simple(label).replace(/ /g, '_').slice(0, 40) || 'field';
