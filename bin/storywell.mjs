#!/usr/bin/env node
// Copies a Storywell archive to your computer, and checks a copy. It is one file
// with no dependencies, so it keeps working long after the app has changed.
// Every archive hands out this file, at /storywell.mjs.
//
//   node storywell.mjs export --from https://archive.example --key KEY --to my-archive
//   node storywell.mjs verify my-archive
//
// Made from tools/storywell.ts by `npm run build:tool`. Change that instead.
import { createHash } from "node:crypto";
import { copyFileSync, createReadStream, createWriteStream } from "node:fs";
import { mkdir, readFile, rename, rm, rmdir, stat, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { Readable, Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
// src/lib/shared/copy/tables.ts
const own = (name) => `${name} WHERE ${name}.collection_id = ?1`;
const under = (name, column, parent) => `${name} JOIN ${parent} ON ${parent}.id = ${name}.${column} WHERE ${parent}.collection_id = ?1`;
const underFile = (name) => `${name} JOIN blob ON blob.sha256 = ${name}.sha256 JOIN file ON file.id = ${name}.file_id JOIN item ON item.id = file.item_id WHERE item.collection_id = ?1`;
own("circle"), own("agreement"), own("field"), own("import_batch"), own("deposit"), own("item"), under("item_circle", "item_id", "item"), under("item_subject", "item_id", "item"), under("item_field", "item_id", "item"), under("import_names", "item_id", "item"), under("item_link", "item_id", "item"), own("finding_aid"), own("series_note"), own("harvested"), underFile("access_copy"), underFile("rendition"), under("passage", "item_id", "item"), under("cue", "item_id", "item"), under("voice", "item_id", "item"), own("finding"), under("evidence", "finding_id", "finding"), own("person"), under("person_name", "person_id", "person"), under("mention", "person_id", "person"), own("place"), under("item_place", "place_id", "place"), own("story"), under("story_block", "story_id", "story"), own("tour"), under("tour_stop", "tour_id", "tour"), own("street_map"), under("tour_route", "tour_id", "tour"), own("old_map"), own("exhibit"), under("exhibit_block", "exhibit_id", "exhibit"), own("translation"), under("translation_part", "translation_id", "translation"), own("marker"), own("request"), own("permit"), own("used_in"), own("gathering"), under("contribution", "gathering_id", "gathering"), under("gathering_item", "gathering_id", "gathering"), under("gathering_note", "gathering_id", "gathering"), own("safekeeping_copy"), own("event"), own("earlier_event");
const rows = (copy, key) => Array.isArray(copy[key]) ? copy[key] : [];
/**
* Every stored file in a copy, in one list: the originals and small pictures,
* then the copies made for visitors and the web, then signed consent forms and letters of permission.
*/
function allFiles(copy) {
	const files = rows(copy, "files").filter((file) => file.id);
	const byId = new Map(files.map((file) => [file.id, file]));
	const extra = (row, role, name) => ({
		sha256: row.sha256,
		name,
		file_id: row.file_id,
		item_id: byId.get(row.file_id)?.item_id ?? null,
		mime: row.mime,
		size: row.size,
		role
	});
	return [
		...files,
		...rows(copy, "access_copies").map((row) => extra(row, "access_copy", String(row.name))),
		...rows(copy, "web_copies").map((row) => extra(row, "web_copy", `${String(byId.get(row.file_id)?.name ?? "picture").replace(/\.[a-z0-9]{1,5}$/i, "")}.${row.mime === "image/webp" ? "webp" : "jpg"}`)),
		...rows(copy, "interviews").filter((row) => row.consent_sha256).map((row) => ({
			sha256: row.consent_sha256,
			name: "consent",
			file_id: null,
			item_id: row.item_id,
			mime: row.consent_mime,
			size: row.consent_size,
			role: "consent"
		})),
		...rows(copy, "permissions").filter((row) => row.letter_sha256).map((row) => ({
			sha256: row.letter_sha256,
			name: `${row.owner}, ${row.letter_name || "letter"}`,
			file_id: null,
			item_id: null,
			mime: row.letter_mime,
			size: row.letter_size,
			role: "letter"
		}))
	];
}
// src/lib/shared/links.ts
const LINK_CHOICES = [
	{
		value: "with",
		label: "Goes with",
		kind: "with",
		back: false,
		dc: "dcterms:relation"
	},
	{
		value: "part",
		label: "Part of",
		kind: "part",
		back: false,
		dc: "dcterms:isPartOf"
	},
	{
		value: "whole",
		label: "Has part",
		kind: "part",
		back: true,
		dc: "dcterms:hasPart"
	},
	{
		value: "copy",
		label: "Another copy of",
		kind: "copy",
		back: false,
		dc: "dcterms:relation"
	},
	{
		value: "answers",
		label: "Answers",
		kind: "answers",
		back: false,
		dc: "dcterms:relation"
	},
	{
		value: "answered",
		label: "Answered by",
		kind: "answers",
		back: true,
		dc: "dcterms:relation"
	}
];
/** Neither side comes first when two things simply go together. */
const isMutual = (kind) => kind === "with" || kind === "copy";
const linkChoice = (kind, back) => LINK_CHOICES.find((choice) => choice.kind === kind && (isMutual(kind) || choice.back === back));
// src/lib/shared/vocab.ts
const KINDS = [
	["document", "Document"],
	["letter", "Letter"],
	["record", "Official record"],
	["report", "Report"],
	["newspaper", "Newspaper or clipping"],
	["book", "Book"],
	["article", "Article"],
	["thesis", "Thesis or paper"],
	["photograph", "Photograph"],
	["print", "Print or negative"],
	["contact-sheet", "Contact sheet"],
	["album", "Album or scrapbook"],
	["artwork", "Artwork"],
	["poster", "Poster or flyer"],
	["chart", "Chart or drawing"],
	["map", "Map"],
	["oral-history", "Oral history"],
	["audio", "Audio"],
	["music", "Music"],
	["video", "Video"],
	["object", "Object"],
	["sculpture", "Sculpture"],
	["textile", "Textile or clothing"],
	["other", "Other"]
];
const isKind = (value) => KINDS.some(([key]) => key === value);
const kindLabel = (kind) => KINDS.find(([value]) => value === kind)?.[1] ?? "Item";
const DCMI = {
	photograph: "StillImage",
	print: "StillImage",
	"contact-sheet": "StillImage",
	artwork: "StillImage",
	chart: "StillImage",
	poster: "StillImage",
	map: "StillImage",
	"oral-history": "Sound",
	audio: "Sound",
	music: "Sound",
	video: "MovingImage",
	object: "PhysicalObject",
	sculpture: "PhysicalObject",
	textile: "PhysicalObject"
};
/** The broad type that library catalogs share. Null when a kind could be more than one. */
const dcmiType$1 = (kind) => DCMI[kind] ?? (kind === "other" || kind === "album" || !isKind(kind) ? null : "Text");
/** The twelve standard statements from RightsStatements.org, for a collection that keeps something. */
const RIGHTS = [
	[
		"CNE",
		"Copyright not evaluated",
		"CNE"
	],
	[
		"UND",
		"Copyright undetermined",
		"UND"
	],
	[
		"NKC",
		"No known copyright",
		"NKC"
	],
	[
		"InC",
		"In copyright",
		"InC"
	],
	[
		"InC-EDU",
		"In copyright, educational use permitted",
		"InC-EDU"
	],
	[
		"InC-NC",
		"In copyright, non-commercial use permitted",
		"InC-NC"
	],
	[
		"InC-RUU",
		"In copyright, rights holder cannot be found",
		"InC-RUU"
	],
	[
		"InC-OW-EU",
		"In copyright, orphan work in the European Union",
		"InC-OW-EU"
	],
	[
		"NoC-US",
		"No copyright in the United States",
		"NoC-US"
	],
	[
		"NoC-NC",
		"No copyright, non-commercial use only",
		"NoC-NC"
	],
	[
		"NoC-CR",
		"No copyright, contractual restrictions",
		"NoC-CR"
	],
	[
		"NoC-OKLR",
		"No copyright, other legal restrictions",
		"NoC-OKLR"
	]
];
/**
* Creative Commons licenses. A statement says what the archive knows; a license
* is a promise, so only the person who owns the rights can give one.
*/
const LICENSES = [
	[
		"CC-BY",
		"CC BY 4.0: use it freely, with credit",
		"licenses/by/4.0/"
	],
	[
		"CC-BY-SA",
		"CC BY-SA 4.0: with credit, and share changes the same way",
		"licenses/by-sa/4.0/"
	],
	[
		"CC-BY-NC",
		"CC BY-NC 4.0: with credit, not for profit",
		"licenses/by-nc/4.0/"
	],
	[
		"CC-BY-NC-SA",
		"CC BY-NC-SA 4.0: with credit, not for profit, share changes the same way",
		"licenses/by-nc-sa/4.0/"
	],
	[
		"CC-BY-ND",
		"CC BY-ND 4.0: with credit, unchanged",
		"licenses/by-nd/4.0/"
	],
	[
		"CC-BY-NC-ND",
		"CC BY-NC-ND 4.0: with credit, unchanged, not for profit",
		"licenses/by-nc-nd/4.0/"
	],
	[
		"CC0",
		"CC0 1.0: given to everyone, no credit needed",
		"publicdomain/zero/1.0/"
	]
];
const rightsLabel = (code) => [...RIGHTS, ...LICENSES].find(([value]) => value === code)?.[1] ?? "Copyright not evaluated";
/** The address machines compare. Both sites publish theirs with http, and IIIF asks for exactly that. */
const rightsUri = (code) => {
	const license = LICENSES.find(([value]) => value === code);
	if (license) return `http://creativecommons.org/${license[2]}`;
	return `http://rightsstatements.org/vocab/${RIGHTS.some(([v]) => v === code) ? code : "CNE"}/1.0/`;
};
const ACCESS_LABEL = {
	public: "Anyone",
	circle: "Chosen circles",
	stewards: "Stewards only",
	none: "Not online"
};
const CERTAINTY = [
	[
		"established",
		"Established",
		"Several independent records agree."
	],
	[
		"likely",
		"Likely",
		"The evidence points this way, with gaps."
	],
	[
		"uncertain",
		"Uncertain",
		"A lead. Not yet supported well enough to rely on."
	],
	[
		"disputed",
		"Disputed",
		"Records or people disagree."
	]
];
const SUPPORT_LABEL = {
	supports: "Supports this",
	contradicts: "Contradicts this",
	context: "Gives context"
};
// src/lib/shared/copy/names.ts
/**
* Where each file goes in a copy. People open these folders in ten years on
* computers nobody has met yet, so every file keeps the name it arrived with, in
* a folder named after its item, and every name is safe on Windows, macOS and
* Linux.
*
*   files/HS-0001/Letter from Martha.tif
*   files/HS-0001/web copies/Letter from Martha.jpg
*/
const EXTENSIONS = {
	"application/pdf": "pdf",
	"image/jpeg": "jpg",
	"image/png": "png",
	"image/webp": "webp",
	"image/gif": "gif",
	"image/avif": "avif",
	"image/heic": "heic",
	"image/heif": "heif",
	"image/tiff": "tif",
	"audio/mpeg": "mp3",
	"audio/mp4": "m4a",
	"audio/x-m4a": "m4a",
	"audio/aac": "aac",
	"audio/flac": "flac",
	"audio/webm": "webm",
	"audio/ogg": "ogg",
	"audio/wav": "wav",
	"audio/x-wav": "wav",
	"video/mp4": "mp4",
	"video/webm": "webm",
	"video/quicktime": "mov",
	"model/gltf-binary": "glb",
	"text/plain": "txt"
};
const FOLDERS = {
	original: "",
	thumb: "small pictures/",
	web_copy: "web copies/",
	access_copy: "for visitors/",
	consent: "consent/",
	letter: "letters of permission/"
};
const ROLE_LABEL = {
	original: "The original",
	thumb: "Small picture",
	access_copy: "The copy visitors get",
	web_copy: "Web copy",
	consent: "Consent form"
};
/** Names Windows keeps for itself, with or without an ending. */
const RESERVED = /^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i;
/** One folder or file name that every system accepts. */
function safeName(value, longest = 120) {
	const plain = value.normalize("NFC").replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u2069\ufeff<>:"/\\|?*]/g, " ").replace(/\s+/g, " ").trim().replace(/^\.+/, "").replace(/[. ]+$/, "");
	const ending = /\.[a-z0-9]{1,8}$/i.exec(plain)?.[0] ?? "";
	const name = ([...plain.slice(0, plain.length - ending.length)].slice(0, longest - ending.length).join("").trim() || "file") + ending;
	return RESERVED.test(name) ? `_${name}` : name;
}
/** The name it arrived with, and an ending that opens it if it had none. */
function fileName(file) {
	const name = safeName(String(file.name ?? ""));
	const ending = EXTENSIONS[String(file.mime ?? "")];
	if (/\.[a-z0-9]{1,8}$/i.test(name) || !ending) return name;
	return `${name}.${ending}`;
}
const itemFolder = (item) => item ? safeName(String(item.accession ?? ""), 60) : "other";
/** Adds a `path` to every file, counted from the folder the copy's contents are in. Two files never share one. */
function withPaths(files, items) {
	const byId = new Map(items.map((item) => [item.id, item]));
	const used = /* @__PURE__ */ new Set();
	return files.map((file) => {
		const folder = `files/${file.role === "letter" ? "" : `${itemFolder(byId.get(file.item_id))}/`}${FOLDERS[String(file.role)] ?? "other files/"}`;
		const name = fileName(file);
		const ending = /\.[a-z0-9]{1,8}$/i.exec(name)?.[0] ?? "";
		let path = folder + name;
		for (let n = 2; used.has(path.toLowerCase()); n++) path = `${folder}${name.slice(0, name.length - ending.length)} (${n})${ending}`;
		used.add(path.toLowerCase());
		return {
			...file,
			path
		};
	});
}
// src/lib/shared/copy/texts.ts
function csv(columns, lines) {
	const cell = (value) => {
		const text = value === null || value === void 0 ? "" : String(value);
		return `"${(/^[=+\-@\t\r]/.test(text) ? `'${text}` : text).replaceAll("\"", "\"\"")}"`;
	};
	return `\ufeff${[columns, ...lines].map((line) => line.map(cell).join(",")).join("\r\n")}\r\n`;
}
const STATUS = {
	draft: "Draft",
	review: "Waiting for review",
	published: "Published",
	withdrawn: "Taken down",
	approved: "Published"
};
const statusLabel = (value) => STATUS[String(value)] ?? String(value ?? "");
const clock = (ms) => {
	const seconds = Math.floor(ms / 1e3);
	const hours = Math.floor(seconds / 3600);
	const rest = `${String(Math.floor(seconds % 3600 / 60)).padStart(hours ? 2 : 1, "0")}:${String(seconds % 60).padStart(2, "0")}`;
	return hours ? `${hours}:${rest}` : rest;
};
function group(list, column) {
	const out = /* @__PURE__ */ new Map();
	for (const row of list) {
		const key = String(row[column] ?? "");
		const found = out.get(key);
		if (found) found.push(row);
		else out.set(key, [row]);
	}
	return out;
}
const day$1 = (at) => typeof at === "number" ? new Date(at).toISOString().slice(0, 10) : "";
/** Machine-written words that nobody has read yet must say so wherever they go. */
const uncheckedLine = (file) => Boolean(file && file.text_source === "machine" && !file.text_checked_at);
const uncheckedPage = (page, file) => page.source === "machine" && !file?.text_checked_at;
/** The catalog as spreadsheets and plain text, which will open when nothing else here does. */
function catalogTexts(copy, files) {
	const items = rows(copy, "items");
	const byId = new Map(items.map((item) => [item.id, item]));
	const subjects = group(rows(copy, "subjects"), "item_id");
	const fields = rows(copy, "fields").toSorted((a, b) => Number(a.sort) - Number(b.sort));
	const values = group(rows(copy, "item_fields"), "item_id");
	const number = (id) => byId.get(id)?.accession ?? "";
	const everything = copy.scope === "everything";
	const out = [
		{
			path: "catalog/storywell-export.json",
			text: JSON.stringify(copy)
		},
		{
			path: "catalog/items.csv",
			text: csv([
				"Number",
				"Your number",
				"Title",
				"Title as first written",
				"Kind",
				"Date",
				"Made by",
				"Published by",
				"Place",
				"Language",
				"Series",
				"Subjects",
				"Summary",
				"Description",
				"Source",
				"Source link",
				"Rights",
				"Rights holder",
				"Rights note",
				"Read this first",
				...everything ? [
					"Status",
					"Who can see the record",
					"Who can open the files",
					"Closed until",
					"Added",
					"Last changed"
				] : [],
				...fields.map((field) => String(field.label))
			], items.map((item) => [
				item.accession,
				item.local_id,
				item.title,
				item.title_as_found,
				kindLabel(String(item.kind)),
				item.date_text,
				item.creator,
				item.publisher,
				item.place,
				item.language,
				item.series,
				(subjects.get(String(item.id)) ?? []).map((row) => row.subject).join("; "),
				item.summary,
				item.description,
				item.source,
				item.source_url,
				rightsLabel(String(item.rights)),
				item.rights_holder,
				item.rights_note,
				item.content_note,
				...everything ? [
					statusLabel(item.status),
					ACCESS_LABEL[String(item.record_access)],
					ACCESS_LABEL[String(item.file_access)],
					day$1(item.sealed_until),
					day$1(item.created_at),
					day$1(item.updated_at)
				] : [],
				...fields.map((field) => (values.get(String(item.id)) ?? []).find((row) => row.field_id === field.id)?.value ?? "")
			]))
		},
		{
			path: "catalog/files.csv",
			text: csv([
				"item",
				"title",
				"name",
				"what",
				"saved_as",
				"type",
				"bytes",
				"pages",
				"sha256"
			], files.map((file) => [
				number(file.item_id),
				byId.get(file.item_id)?.title,
				file.name,
				ROLE_LABEL[String(file.role)] ?? file.role,
				file.path,
				file.mime,
				file.size,
				file.pages,
				file.sha256
			]))
		}
	];
	const table = (path, columns, lines) => {
		if (lines.length) out.push({
			path,
			text: csv(columns, lines)
		});
	};
	const names = group(rows(copy, "names"), "person_id");
	table("catalog/people.csv", [
		"Name",
		"Other names",
		"Born",
		"Died",
		"About",
		"Named in",
		...everything ? [
			"Living",
			"Status",
			"Who can see it"
		] : []
	], rows(copy, "people").map((person) => [
		person.name,
		(names.get(String(person.id)) ?? []).map((row) => row.name).filter((name) => name !== person.name).join("; "),
		person.born,
		person.died,
		person.summary,
		[...new Set(rows(copy, "mentions").filter((row) => row.person_id === person.id).map((row) => number(row.item_id)))].join("; "),
		...everything ? [
			person.living ? "yes" : "no",
			statusLabel(person.status),
			ACCESS_LABEL[String(person.access)]
		] : []
	]));
	table("catalog/links.csv", [
		"Item",
		"Title",
		"How",
		"Other item",
		"Other title"
	], rows(copy, "links").map((link) => [
		number(link.item_id),
		byId.get(link.item_id)?.title,
		linkChoice(link.kind, false).label,
		number(link.other_id),
		byId.get(link.other_id)?.title
	]));
	const evidence = group(rows(copy, "evidence"), "finding_id");
	table("catalog/findings.csv", [
		"Finding",
		"How certain",
		"Note",
		"Evidence",
		...everything ? ["Status"] : []
	], rows(copy, "findings").map((finding) => [
		finding.statement,
		finding.certainty,
		finding.note,
		(evidence.get(String(finding.id)) ?? []).map((row) => `${row.support}: ${number(row.item_id)}${row.page ? `, page ${row.page}` : ""}${row.quote ? `, "${row.quote}"` : ""}`).join("\n"),
		...everything ? [statusLabel(finding.status)] : []
	]));
	table("catalog/places.csv", [
		"Place",
		"Latitude",
		"Longitude",
		"About",
		...everything ? ["How exact on the public map", "Status"] : []
	], rows(copy, "places").map((place) => [
		place.name,
		place.lat,
		place.lng,
		place.summary,
		...everything ? [place.precision, statusLabel(place.status)] : []
	]));
	table("catalog/own-fields.csv", [
		"item",
		"field",
		"visitors_can_see",
		"value"
	], rows(copy, "item_fields").map((row) => {
		const field = fields.find((one) => one.id === row.field_id);
		return [
			number(row.item_id),
			field?.label,
			field?.shown ? "yes" : "no",
			row.value
		];
	}));
	const history = [...rows(copy, "earlier_events"), ...rows(copy, "events")];
	if (history.length) {
		out.push({
			path: "catalog/history.jsonl",
			text: history.map((event) => JSON.stringify(event)).join("\n") + "\n"
		});
		table("catalog/history.csv", [
			"When",
			"Who",
			"What",
			"Detail"
		], history.map((event) => [
			typeof event.at === "number" ? new Date(event.at).toISOString() : "",
			event.actor_name,
			String(event.action).replace(".", ": ").replaceAll("_", " "),
			event.detail
		]));
	}
	const cues = group(rows(copy, "cues"), "item_id");
	const passages = group(rows(copy, "passages"), "item_id");
	const fileById = new Map(files.filter((file) => file.id).map((file) => [file.id, file]));
	const DRAFT = "Written by software. Nobody had checked it when this copy was made.\n\n";
	for (const item of items) {
		const said = cues.get(String(item.id)) ?? [];
		if (said.length) {
			const lines = said.toSorted((a, b) => Number(a.start_ms) - Number(b.start_ms)).map((cue) => {
				if (!cue.body && cue.restricted) return `[${clock(Number(cue.start_ms))}] (A part kept private)`;
				return `[${clock(Number(cue.start_ms))}]${cue.restricted ? " (private)" : ""} ${cue.speaker ? `${cue.speaker}: ` : ""}${cue.body}`;
			});
			const draft = said.some((cue) => uncheckedLine(fileById.get(cue.file_id)));
			out.push({
				path: `text/${item.accession} transcript.txt`,
				text: `${item.accession}. ${item.title}\n\n${draft ? DRAFT : ""}${lines.join("\n")}\n`
			});
		}
		const read = passages.get(String(item.id)) ?? [];
		if (read.length) {
			const several = new Set(read.map((row) => row.file_id)).size > 1;
			const pages = read.toSorted((a, b) => Number(fileById.get(a.file_id)?.sort ?? 0) - Number(fileById.get(b.file_id)?.sort ?? 0) || Number(a.page) - Number(b.page)).map((row) => {
				const file = fileById.get(row.file_id);
				return `--- ${several && file ? `${file.name}, ` : ""}page ${row.page} ---\n${row.body}`;
			});
			const draft = read.some((row) => uncheckedPage(row, fileById.get(row.file_id)));
			out.push({
				path: `text/${item.accession}.txt`,
				text: `${item.accession}. ${item.title}\n\n${draft ? DRAFT : ""}${pages.join("\n\n")}\n`
			});
		}
	}
	return out;
}
// src/lib/shared/copy/exhibits.ts
/**
* Each exhibit twice: as data with everything it names spelled out, for someone
* who wants to rebuild it, and as one plain page that opens in any browser and
* uses the files saved beside it.
*/
function exhibitTexts(copy, files) {
	const items = new Map(rows(copy, "items").map((item) => [item.id, item]));
	const places = new Map(rows(copy, "places").map((place) => [place.id, place]));
	const byItem = /* @__PURE__ */ new Map();
	for (const file of files) byItem.set(file.item_id, [...byItem.get(file.item_id) ?? [], file]);
	const fileOf = (item) => {
		const own = byItem.get(item.id) ?? [];
		const showable = (file) => /^(image\/(jpeg|png|webp|gif|avif)|audio\/|video\/)/.test(String(file.mime));
		const file = own.find((one) => one.role === "original" && showable(one)) ?? own.find((one) => one.role === "web_copy") ?? own.find((one) => one.role === "thumb") ?? own[0];
		return file ? {
			path: `../${file.path}`,
			mime: String(file.mime)
		} : null;
	};
	const used = /* @__PURE__ */ new Set();
	const sorted = (list) => list.toSorted((a, b) => Number(a.sort) - Number(b.sort));
	return rows(copy, "exhibits").flatMap((exhibit) => {
		const blocks = sorted(rows(copy, "exhibit_blocks").filter((block) => block.exhibit_id === exhibit.id)).map(({ id, exhibit_id: _exhibit, sort: _sort, ...block }) => ({
			...block,
			entries: sorted(rows(copy, "exhibit_entries").filter((entry) => entry.block_id === id)).map((entry) => {
				const item = items.get(entry.item_id);
				const place = places.get(entry.place_id);
				if (item) return {
					item: item.accession,
					title: item.title,
					caption: entry.caption,
					file: fileOf(item)
				};
				return {
					place: place?.name ?? null,
					lat: place?.lat ?? null,
					lng: place?.lng ?? null,
					caption: entry.caption
				};
			})
		}));
		const base = String(exhibit.slug).toLowerCase().replace(/[^a-z0-9-]/g, "").slice(0, 80) || "exhibit";
		let name = base;
		for (let n = 2; used.has(name); n++) name = `${base}-${n}`;
		used.add(name);
		const { title, subtitle, summary, credits, look, access, status, published_at } = exhibit;
		const cover = items.get(exhibit.cover_item_id)?.accession ?? null;
		return [{
			path: `exhibits/${name}.json`,
			text: JSON.stringify({
				title,
				subtitle,
				summary,
				credits,
				look,
				access,
				status,
				published_at,
				cover,
				blocks
			}, null, "	")
		}, {
			path: `exhibits/${name}.html`,
			text: page(exhibit, blocks)
		}];
	});
}
const html = (value) => String(value ?? "").replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll("\"", "&quot;");
const address = (path) => html(path.split("/").map(encodeURIComponent).join("/"));
const words = (text) => text ? `<p>${html(text)}</p>` : "";
function shown(entry) {
	if (!("item" in entry)) return `<li>${html(entry.place)}${entry.lat === null ? "" : ` (${html(entry.lat)}, ${html(entry.lng)})`}${entry.caption ? `. ${html(entry.caption)}` : ""}</li>`;
	const { file } = entry;
	const kind = file?.mime.slice(0, 5);
	return `<figure>${!file ? "" : file.mime.startsWith("image/") ? `<img src="${address(file.path)}" alt="${html(entry.title)}">` : kind === "audio" || kind === "video" ? `<${kind} controls src="${address(file.path)}"></${kind}>` : `<a href="${address(file.path)}">Open the file</a>`}<figcaption>${html(entry.item)}. ${html(entry.title)}${entry.caption ? `. ${html(entry.caption)}` : ""}</figcaption></figure>`;
}
function page(exhibit, blocks) {
	const body = blocks.map((block) => {
		const heading = block.kind === "section" ? `<h2>${html(block.title)}</h2>` : block.title ? `<h3>${html(block.title)}</h3>` : "";
		const text = block.kind === "quote" ? `<blockquote>${words(block.body)}<p>${html(block.attribution)}</p></blockquote>` : words(block.body);
		const from = block.start_s === null && block.end_s === null ? "" : `<p>From ${clock(Number(block.start_s ?? 0) * 1e3)}${block.end_s === null ? "" : ` to ${clock(Number(block.end_s) * 1e3)}`}</p>`;
		const list = block.entries.map(shown).join("\n");
		return [
			heading,
			text,
			from,
			block.kind === "map" ? `<ul>${list}</ul>` : list
		].filter(Boolean).join("\n");
	});
	return `<!doctype html>
<html lang="en">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width">
<title>${html(exhibit.title)}</title>
<style>body{max-width:44rem;margin:2rem auto;padding:0 1rem;font:1.1rem/1.6 Georgia,serif}p{white-space:pre-line}img,video{max-width:100%}audio{width:100%}figure{margin:2rem 0}figcaption{font-size:.9rem}</style>
<h1>${html(exhibit.title)}</h1>
${exhibit.subtitle ? `<p>${html(exhibit.subtitle)}</p>` : ""}
${words(exhibit.summary)}
${exhibit.status === "published" && exhibit.access === "public" ? "" : "<p><strong>This exhibit was not open to everyone when this copy was made.</strong></p>"}
${body.join("\n")}
${exhibit.credits ? `<h2>Credits</h2>${words(exhibit.credits)}` : ""}
</html>
`;
}
// src/lib/shared/color.ts
const parse = (hex) => [
	1,
	3,
	5
].map((at) => parseInt(hex.slice(at, at + 2), 16) / 255);
const print = (rgb) => `#${rgb.map((part) => Math.round(Math.min(1, Math.max(0, part)) * 255).toString(16).padStart(2, "0")).join("")}`;
const linear = (part) => part <= .04045 ? part / 12.92 : ((part + .055) / 1.055) ** 2.4;
const curved = (part) => part <= .0031308 ? part * 12.92 : 1.055 * part ** (1 / 2.4) - .055;
/** To OKLab, where a step looks the same size in every color, and back. */
function toLab(hex) {
	const [r, g, b] = parse(hex).map(linear);
	const l = Math.cbrt(.4122214708 * r + .5363325363 * g + .0514459929 * b);
	const m = Math.cbrt(.2119034982 * r + .6806995451 * g + .1073969566 * b);
	const s = Math.cbrt(.0883024619 * r + .2817188376 * g + .6299787005 * b);
	return [
		.2104542553 * l + .793617785 * m - .0040720468 * s,
		1.9779984951 * l - 2.428592205 * m + .4505937099 * s,
		.0259040371 * l + .7827717662 * m - .808675766 * s
	];
}
function fromLab([L, a, b]) {
	const l = (L + .3963377774 * a + .2158037573 * b) ** 3;
	const m = (L - .1055613458 * a - .0638541728 * b) ** 3;
	const s = (L - .0894841775 * a - 1.291485548 * b) ** 3;
	return print([
		4.0767416621 * l - 3.3077115913 * m + .2309699292 * s,
		-1.2684380046 * l + 2.6097574011 * m - .3413193965 * s,
		-.0041960863 * l - .7034186147 * m + 1.707614701 * s
	].map((part) => curved(Math.max(0, part))));
}
/** `share` of the first color, the rest of the second. */
function mix(one, other, share) {
	const [a, b] = [toLab(one), toLab(other)];
	return fromLab(a.map((part, at) => part * share + b[at] * (1 - share)));
}
function brightness(hex) {
	const [r, g, b] = parse(hex).map(linear);
	return .2126 * r + .7152 * g + .0722 * b;
}
function contrast(one, other) {
	const [a, b] = [brightness(one), brightness(other)];
	return (Math.max(a, b) + .05) / (Math.min(a, b) + .05);
}
/** The color itself where words in it can be read on this ground, or the nearest shade that can. */
function readable(hex, ground, least = 4.6) {
	const to = brightness(ground) > .2 ? "#000000" : "#ffffff";
	for (let share = 1; share > 0; share -= .04) {
		const shade = mix(hex, to, share);
		if (contrast(shade, ground) >= least) return shade;
	}
	return to;
}
/** What to write in on top of a color. White where white can be read, else a near-black. */
function writingOn(hex, dark = "#17161c") {
	const white = contrast("#ffffff", hex);
	return white >= 4.5 || white >= contrast(dark, hex) ? "#ffffff" : dark;
}
const isHex = (value) => typeof value === "string" && /^#[0-9a-fA-F]{6}$/.test(value);
/** The same strength of color, turned around the color wheel. */
function turned(hex, degrees) {
	const [L, a, b] = toLab(hex);
	const size = Math.max(.09, Math.hypot(a, b));
	const angle = Math.atan2(b, a) + degrees * Math.PI / 180;
	return fromLab([
		Math.min(.82, Math.max(.5, L)),
		size * Math.cos(angle),
		size * Math.sin(angle)
	]);
}
// src/lib/shared/looks.ts
/**
* How an archive looks: six complete looks to start from, and the few choices
* that can be changed in each. A look is only data. `lookStyle` turns the choice
* into the variables that `app.css` is written with, for light and for dark, and
* checks that words can be read in whatever color somebody picks.
*/
const FONTS = {
	parkinsans: {
		name: "Parkinsans",
		stack: "'Parkinsans', 'Instrument Sans', system-ui, sans-serif",
		file: "parkinsans-latin-wght-normal.woff2",
		weight: 700,
		track: "-0.035em",
		lead: 1.02,
		size: 1
	},
	familjen: {
		name: "Familjen Grotesk",
		stack: "'Familjen Grotesk', 'Instrument Sans', system-ui, sans-serif",
		file: "familjen-grotesk-latin-wght-normal.woff2",
		weight: 600,
		track: "-0.03em",
		lead: 1.04,
		size: 1.02
	},
	archivo: {
		name: "Archivo Wide",
		stack: "'Archivo', 'Instrument Sans', system-ui, sans-serif",
		file: "archivo-latin-wdth-normal.woff2",
		weight: 640,
		track: "-0.03em",
		lead: 1.04,
		size: .86
	},
	hanken: {
		name: "Hanken Grotesk",
		stack: "'Hanken Grotesk', 'Instrument Sans', system-ui, sans-serif",
		file: "hanken-grotesk-latin-wght-normal.woff2",
		weight: 600,
		track: "-0.03em",
		lead: 1.06,
		size: .96
	},
	shoulders: {
		name: "Big Shoulders",
		stack: "'Big Shoulders', Impact, 'Arial Narrow', sans-serif",
		file: "big-shoulders-latin-wght-normal.woff2",
		weight: 850,
		track: "-0.01em",
		lead: .92,
		size: 1.3
	},
	newsreader: {
		name: "Newsreader",
		stack: "'Newsreader', 'Iowan Old Style', Georgia, serif",
		file: "newsreader-latin-opsz-normal.woff2",
		weight: 500,
		track: "-0.022em",
		lead: 1.04,
		size: 1.06
	},
	baskerville: {
		name: "Libre Baskerville",
		stack: "'Libre Baskerville', Baskerville, Georgia, serif",
		file: "libre-baskerville-latin-wght-normal.woff2",
		weight: 500,
		track: "-0.03em",
		lead: 1.12,
		size: .86
	},
	caprasimo: {
		name: "Caprasimo",
		stack: "'Caprasimo', Georgia, serif",
		file: "caprasimo-latin-400-normal.woff2",
		weight: 400,
		track: "-0.01em",
		lead: 1.04,
		size: .98
	},
	instrument: {
		name: "Instrument Sans",
		stack: "'Instrument Sans', system-ui, sans-serif",
		file: "instrument-sans-latin-wght-normal.woff2",
		weight: 600,
		track: "-0.03em",
		lead: 1.06,
		size: .98
	},
	atkinson: {
		name: "Atkinson Hyperlegible",
		stack: "'Atkinson Hyperlegible Next', 'Instrument Sans', system-ui, sans-serif",
		file: "atkinson-hyperlegible-next-latin-wght-normal.woff2",
		weight: 700,
		track: "-0.02em",
		lead: 1.08,
		size: .96
	}
};
const TITLE_FONTS = [
	"parkinsans",
	"familjen",
	"hanken",
	"archivo",
	"shoulders",
	"newsreader",
	"baskerville",
	"caprasimo",
	"atkinson"
];
const TEXT_FONTS = [
	"instrument",
	"hanken",
	"atkinson",
	"newsreader",
	"baskerville"
];
const CORNERS = {
	square: [
		"0px",
		"0px",
		"0px"
	],
	soft: [
		"6px",
		"8px",
		"10px"
	],
	round: [
		"12px",
		"16px",
		"24px"
	]
};
const PICTURES = [
	"rows",
	"columns",
	"squares"
];
const TONES = [
	"auto",
	"light",
	"dark"
];
/** Four colors that go together. The first is the one used for buttons and links. */
const PALETTES = {
	persimmon: [
		"Persimmon",
		"#f0512a",
		"#7fb0f5",
		"#ffcf5c",
		"#27805f"
	],
	clay: [
		"Red clay",
		"#a63d2f",
		"#d9a441",
		"#7fa3a6",
		"#5b6b45"
	],
	river: [
		"River",
		"#0d6e84",
		"#f2a03d",
		"#a9d6d5",
		"#df6249"
	],
	sweetgrass: [
		"Sweetgrass",
		"#2c7a4b",
		"#efc04a",
		"#d8704a",
		"#a8cfae"
	],
	indigo: [
		"Indigo",
		"#3547c9",
		"#ff9b78",
		"#bcd0ff",
		"#f3c343"
	],
	magnolia: [
		"Magnolia",
		"#b1335a",
		"#f3b9bd",
		"#2f6d5e",
		"#eeb54b"
	],
	plum: [
		"Plum",
		"#6b3a8c",
		"#e7a13f",
		"#c9b2dd",
		"#3f8f86"
	],
	charcoal: [
		"Charcoal",
		"#2b2d31",
		"#b9b2a4",
		"#7d8590",
		"#cfc7b7"
	]
};
const LOOKS = {
	porch: {
		name: "Front porch",
		line: "Warm and friendly, with round corners. Good for families, churches and neighborhood groups.",
		title: "parkinsans",
		text: "instrument",
		corner: "round",
		pictures: "rows",
		tone: "auto",
		palette: "persimmon",
		band: .14,
		light: {
			ground: "#fffcf5",
			raised: "#ffffff",
			wash: "#f8f1e4",
			ink: "#17182b",
			ink2: "#474a60",
			ink3: "#686b80",
			rule: "#ebe3d3",
			rule2: "#cdc4b1"
		},
		dark: {
			ground: "#141525",
			raised: "#1d1f33",
			wash: "#232540",
			ink: "#f7f3ea",
			ink2: "#c5c4d2",
			ink3: "#9a9bb0",
			rule: "#2c2e4a",
			rule2: "#484b6d"
		}
	},
	gallery: {
		name: "Gallery",
		line: "White walls and plain type, so the pictures stand out. Good for museums and mixed collections.",
		title: "familjen",
		text: "instrument",
		corner: "soft",
		pictures: "rows",
		tone: "auto",
		palette: "indigo",
		band: .08,
		light: {
			ground: "#ffffff",
			raised: "#ffffff",
			wash: "#f4f4f2",
			ink: "#121315",
			ink2: "#4a4d52",
			ink3: "#6b6e74",
			rule: "#e6e6e3",
			rule2: "#c6c7c5"
		},
		dark: {
			ground: "#0f1011",
			raised: "#191a1c",
			wash: "#1e2022",
			ink: "#f4f4f1",
			ink2: "#bfc0c0",
			ink3: "#94969a",
			rule: "#292b2e",
			rule2: "#44474b"
		}
	},
	night: {
		name: "Night",
		line: "Dark, wide and cinematic. Good for photographs, film and music.",
		title: "archivo",
		text: "hanken",
		corner: "soft",
		pictures: "rows",
		tone: "dark",
		palette: "persimmon",
		band: .12,
		light: {
			ground: "#f4f2ed",
			raised: "#ffffff",
			wash: "#e9e6df",
			ink: "#131316",
			ink2: "#45454b",
			ink3: "#66666d",
			rule: "#dcd8ce",
			rule2: "#bdb8ac"
		},
		dark: {
			ground: "#0c0c0f",
			raised: "#17171c",
			wash: "#1d1d23",
			ink: "#f5f2ec",
			ink2: "#c0bdb8",
			ink3: "#918f8d",
			rule: "#27272e",
			rule2: "#44444d"
		}
	},
	reading: {
		name: "Reading room",
		line: "Cream paper and a book typeface. Good for letters, minutes and other documents.",
		title: "newsreader",
		text: "newsreader",
		corner: "square",
		pictures: "columns",
		tone: "light",
		palette: "sweetgrass",
		band: .12,
		light: {
			ground: "#f7f1e5",
			raised: "#fffbf2",
			wash: "#ece3d1",
			ink: "#211b15",
			ink2: "#54493d",
			ink3: "#716353",
			rule: "#ddd1ba",
			rule2: "#bfb096"
		},
		dark: {
			ground: "#1a1613",
			raised: "#25201b",
			wash: "#2b2520",
			ink: "#f3ebdd",
			ink2: "#cbbfae",
			ink3: "#a0937f",
			rule: "#372f27",
			rule2: "#574b3e"
		}
	},
	poster: {
		name: "Poster",
		line: "Big type and strong color, like a handbill. Good for movements, music and local history.",
		title: "shoulders",
		text: "instrument",
		corner: "square",
		pictures: "squares",
		tone: "light",
		palette: "clay",
		band: 1,
		light: {
			ground: "#fbf4e4",
			raised: "#fffdf6",
			wash: "#f1e6cd",
			ink: "#15120e",
			ink2: "#473f34",
			ink3: "#6a5f4e",
			rule: "#15120e",
			rule2: "#15120e"
		},
		dark: {
			ground: "#14110d",
			raised: "#1f1b15",
			wash: "#29231b",
			ink: "#fbf4e4",
			ink2: "#d2c7b1",
			ink3: "#a59a84",
			rule: "#4b4335",
			rule2: "#6b604d"
		}
	},
	studio: {
		name: "Studio",
		line: "Large pictures, small type and few words. Good for one artist or photographer.",
		title: "hanken",
		text: "hanken",
		corner: "square",
		pictures: "columns",
		tone: "light",
		palette: "charcoal",
		band: .05,
		light: {
			ground: "#f1f1ef",
			raised: "#ffffff",
			wash: "#e6e6e3",
			ink: "#1a1b1c",
			ink2: "#505254",
			ink3: "#5f6164",
			rule: "#dadad6",
			rule2: "#b9bab7"
		},
		dark: {
			ground: "#141516",
			raised: "#1e1f21",
			wash: "#242628",
			ink: "#efefec",
			ink2: "#b9babb",
			ink3: "#8f9194",
			rule: "#2c2e30",
			rule2: "#484a4d"
		}
	}
};
const DEFAULT_LOOK = "porch";
const has = (object, key) => typeof key === "string" && Object.hasOwn(object, key);
/** Keeps only what is known, so a setting from a newer or an edited copy cannot put anything else into a page. */
function readLook(value) {
	let raw = {};
	try {
		raw = (typeof value === "string" ? JSON.parse(value) : value) ?? {};
	} catch {}
	const chosen = { look: has(LOOKS, raw.look) ? raw.look : DEFAULT_LOOK };
	if (isHex(raw.accent)) chosen.accent = raw.accent.toLowerCase();
	else if (has(PALETTES, raw.palette)) chosen.palette = raw.palette;
	if (TONES.includes(raw.tone)) chosen.tone = raw.tone;
	if (TITLE_FONTS.includes(raw.title)) chosen.title = raw.title;
	if (TEXT_FONTS.includes(raw.text)) chosen.text = raw.text;
	if (has(CORNERS, raw.corner)) chosen.corner = raw.corner;
	if (PICTURES.includes(raw.pictures)) chosen.pictures = raw.pictures;
	return chosen;
}
/** The look with every choice filled in. */
function wholeLook(chosen) {
	const look = LOOKS[chosen.look];
	const own = chosen.accent;
	const colors = own ? [
		own,
		turned(own, 150),
		turned(own, 60),
		turned(own, 250)
	] : PALETTES[chosen.palette ?? look.palette].slice(1);
	return {
		key: chosen.look,
		...look,
		tone: chosen.tone ?? look.tone,
		title: chosen.title ?? look.title,
		text: chosen.text ?? look.text,
		corner: chosen.corner ?? look.corner,
		pictures: chosen.pictures ?? look.pictures,
		accent: colors[0],
		colors
	};
}
/** The variables for one page, as the value of a style attribute. Every part of it comes from this file or has been checked to be a plain color. */
/** These have no Vietnamese letters. A page in Vietnamese is set in the closest one that has, so that no word is made of two typefaces. */
const VIETNAMESE = {
	instrument: "hanken",
	atkinson: "hanken",
	parkinsans: "familjen",
	caprasimo: "familjen",
	baskerville: "newsreader"
};
const inLanguage = (font, lang) => lang === "vi" && VIETNAMESE[font] || font;
/** `lang` is the language of the page. A letter with marks above and below it needs more room between lines, and letters that are not Latin need no squeezing. */
function lookStyle(chosen, lang = "en") {
	const look = wholeLook(chosen);
	const out = [];
	const put = (name, value) => out.push(`--${name}:${value}`);
	const [accent, second, third, fourth] = look.colors;
	put("accent", accent);
	put("on-accent", writingOn(accent));
	[
		second,
		third,
		fourth
	].forEach((color, at) => (put(`c${at + 2}`, color), put(`on-c${at + 2}`, writingOn(color))));
	for (const [letter, shades] of [["l", look.light], ["d", look.dark]]) {
		put(`${letter}-ground`, shades.ground);
		put(`${letter}-raised`, shades.raised);
		put(`${letter}-wash`, shades.wash);
		put(`${letter}-ink`, shades.ink);
		put(`${letter}-ink-2`, shades.ink2);
		put(`${letter}-ink-3`, shades.ink3);
		put(`${letter}-rule`, shades.rule);
		put(`${letter}-rule-2`, shades.rule2);
		put(`${letter}-accent-text`, readable(accent, shades.ground));
		const band = mix(accent, shades.ground, look.band);
		put(`${letter}-band`, band);
		put(`${letter}-on-band`, look.band === 1 ? writingOn(accent) : shades.ink);
		put(`${letter}-band-link`, look.band === 1 ? writingOn(accent) : readable(accent, band));
		look.colors.forEach((color, at) => put(`${letter}-tile-${at + 1}`, mix(color, shades.ground, letter === "l" ? .26 : .34)));
	}
	const others = [
		"am",
		"ko",
		"zh-Hans"
	].includes(lang);
	const title = FONTS[inLanguage(look.title, lang)];
	put("title", title.stack);
	put("title-weight", others ? 700 : title.weight);
	put("title-track", others ? "0em" : title.track);
	put("title-lead", others ? 1.24 : lang === "vi" ? Math.max(title.lead, 1.16) : title.lead);
	put("title-size", others ? .92 : title.size);
	put("title-width", look.title === "archivo" ? "118%" : "100%");
	const text = inLanguage(look.text, lang);
	put("read", FONTS[text].stack);
	put("sans", FONTS[inLanguage(text === "newsreader" || text === "baskerville" ? "instrument" : text, lang)].stack);
	CORNERS[look.corner].forEach((size, at) => put([
		"r",
		"r-2",
		"r-3"
	][at], size));
	return `${out.join(";")};`.replaceAll("\"", "'");
}
/** The typeface files worth asking for before the page is read. */
const lookFonts = (chosen, lang = "en") => {
	const { title, text } = wholeLook(chosen);
	return [...new Set([title, text].map((font) => FONTS[inLanguage(font, lang)].file))];
};
// src/lib/shared/copy/look.ts
/** Copies made before there were looks have one color and nothing else. */
const lookOf = (copy) => readLook(copy.site.look ?? { accent: copy.site.accent });
function base64(bytes) {
	let out = "";
	for (let i = 0; i < bytes.length; i += 32768) out += String.fromCharCode(...bytes.subarray(i, i + 32768));
	return btoa(out);
}
/** The archive's one or two typefaces. A copy without them is still whole: the page then uses the computer's own. */
async function readFonts(copy, get) {
	const look = wholeLook(lookOf(copy));
	const wanted = lookFonts(lookOf(copy));
	return (await Promise.all(wanted.map(async (file) => {
		const key = [
			look.title,
			look.text,
			"instrument"
		].find((one) => FONTS[one].file === file);
		const bytes = await Promise.resolve().then(() => get(`/fonts/${file}`)).then(async (response) => new Uint8Array(response.ok ? await response.arrayBuffer() : [])).catch(() => /* @__PURE__ */ new Uint8Array(0));
		return bytes.length > 4 && String.fromCharCode(...bytes.subarray(0, 4)) === "wOF2" ? [{
			family: FONTS[key].stack.split(",")[0].replaceAll("'", ""),
			data: base64(bytes)
		}] : [];
	}))).flat();
}
/** look.css, which stands beside archive.js. */
function lookCss(copy, fonts) {
	const look = lookOf(copy);
	const { tone } = wholeLook(look);
	const names = [
		"ground",
		"raised",
		"wash",
		"ink",
		"ink-2",
		"ink-3",
		"rule",
		"rule-2",
		"accent-text",
		"band",
		"on-band",
		"tile-1",
		"tile-2",
		"tile-3",
		"tile-4"
	];
	const from = (letter) => names.map((name) => `--${name}:var(--${letter}-${name})`).join(";");
	const light = `:root{${from("l")};color-scheme:light}`;
	const dark = `:root{${from("d")};color-scheme:dark}`;
	return [
		"/* The colors and typefaces of the archive. The typefaces are free to use and to copy, under the SIL Open Font License: https://openfontlicense.org */",
		`:root{${lookStyle(look)}}`,
		tone === "dark" ? dark : light,
		tone === "auto" ? `@media (prefers-color-scheme:dark){${dark}}` : "",
		...fonts.map(({ family, data }) => `@font-face{font-family:'${family}';font-weight:100 900;font-stretch:62% 125%;src:url(data:font/woff2;base64,${data}) format('woff2')}`)
	].filter(Boolean).join("\n");
}
// src/lib/shared/copy/reader.ts
/**
* The page a person opens to read a copy. It needs no internet, no server and
* no program besides a browser, because it may be opened long after Storywell is
* gone. It draws everything as text, never as HTML, so nothing in an archive can
* run in it.
*
* Plain script on purpose: whoever inherits a copy should be able to read this too.
*/
const STYLE = String.raw`
*{box-sizing:border-box}
html{scroll-padding-top:5rem;-webkit-text-size-adjust:100%}
body{margin:0;background:var(--ground);color:var(--ink);font:1.06rem/1.6 var(--read);overflow-wrap:break-word}
a{color:inherit;text-decoration-color:var(--accent-text);text-decoration-thickness:1.5px;text-underline-offset:.2em}
a:hover{text-decoration-thickness:3px}
:focus-visible{outline:3px solid var(--accent-text);outline-offset:3px;border-radius:4px}
h1,h2,h3,.top strong{font-family:var(--title);font-weight:var(--title-weight);letter-spacing:var(--title-track);font-stretch:var(--title-width);text-wrap:balance}
h1{font-size:calc(clamp(2.3rem,6vw,4.6rem)*var(--title-size));line-height:var(--title-lead);margin:0 0 1rem;max-width:18ch}
h2{font-size:calc(clamp(1.6rem,3vw,2.3rem)*var(--title-size));line-height:1.12;margin:3.25rem 0 1rem}
h3{font-size:calc(1.35rem*var(--title-size));line-height:1.2;margin:2rem 0 .5rem}
p,.text{max-width:42rem;margin:0 0 1rem;overflow-wrap:anywhere}
.text{white-space:pre-line}
.lead{font-size:clamp(1.15rem,1.7vw,1.4rem);line-height:1.45}
.small,.label{font:500 .95rem/1.5 var(--sans);color:var(--ink-3)}
header,main,footer>div{max-width:82rem;margin:0 auto;padding-inline:clamp(1.1rem,4vw,3rem)}
.bar{position:sticky;top:0;z-index:4;background:color-mix(in srgb,var(--ground) 92%,transparent);backdrop-filter:blur(12px)}
.top{display:flex;flex-wrap:wrap;align-items:center;gap:.2rem 1.5rem;min-height:4.4rem;padding-block:.5rem}
.top strong{font-size:calc(1.25rem*var(--title-size));margin-right:auto}
.top strong a{text-decoration:none}
nav{display:flex;gap:.15rem;overflow-x:auto;scrollbar-width:none;max-width:100%;font:500 1rem/1.3 var(--sans)}
nav a{display:flex;align-items:center;flex:none;min-height:2.75rem;padding:0 .85rem;text-decoration:none;border-radius:var(--r)}
nav a:hover,nav a[aria-current]{background:var(--wash)}
nav a[aria-current]{font-weight:650}
main{padding-block:1rem 5rem;min-height:70vh}
main:focus{outline:none}
.closed{display:inline-block;font:500 .95rem/1.4 var(--sans);background:var(--band);color:var(--on-band);border-radius:var(--r);padding:.4rem .9rem;margin:.25rem 0 1.25rem}
.open{display:grid;gap:clamp(1.5rem,4vw,3.5rem);align-items:center;padding:clamp(1.5rem,4.5vw,4rem);margin-bottom:2.5rem;background:var(--band);color:var(--on-band);border-radius:var(--r-3)}
.open .text{max-width:36rem}
.open .small{color:inherit}
.mosaic{display:grid;grid-template-columns:repeat(3,1fr);grid-auto-rows:clamp(5rem,9.5vw,8.5rem);gap:.5rem}
.mosaic a{display:block;overflow:hidden;border-radius:var(--r-2)}
.mosaic a:first-child{grid-area:span 2/span 2}
.mosaic img{width:100%;height:100%;object-fit:cover;object-position:50% 25%;transition:transform .6s cubic-bezier(.2,.8,.2,1)}
.mosaic a:hover img,.grid a:hover img,.ways a:hover img{transform:scale(1.045)}
form{display:flex;flex-wrap:wrap;gap:.6rem;margin:1rem 0;font:1rem var(--sans)}
input{flex:1 1 18rem;min-height:3.6rem;padding:0 1.2rem;font:500 1.15rem var(--sans);color:inherit;background:var(--raised);border:2px solid var(--ink);border-radius:var(--r-2)}
button,.btn{display:inline-flex;align-items:center;gap:.5rem;min-height:3rem;padding:.4rem 1.3rem;font:600 1rem/1.25 var(--sans);color:var(--on-accent);background:var(--accent);border:0;border-radius:var(--r);text-decoration:none;cursor:pointer;transition:transform .2s}
button:hover,.btn:hover{transform:translateY(-2px)}
.kinds{display:flex;flex-wrap:wrap;gap:.5rem;margin:0 0 1rem;padding:0;list-style:none}
.kinds button{min-height:2.75rem;padding:.2rem 1.05rem;font-weight:500;color:var(--ink);background:var(--raised);border:1px solid var(--rule-2);border-radius:99px}
.kinds button[aria-pressed=true]{color:var(--ground);background:var(--ink);border-color:var(--ink)}
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(15.5rem,45%),1fr));gap:1.75rem 1.1rem;list-style:none;padding:0;margin:1.5rem 0 2.5rem}
.grid a,.ways a{text-decoration:none;display:block}
.frame{display:grid;place-items:center;aspect-ratio:4/3;background:var(--tile-1);margin-bottom:.7rem;overflow:hidden;text-align:center;border-radius:var(--r-2)}
.grid li:nth-child(4n+2) .frame{background:var(--tile-2)}.grid li:nth-child(4n+3) .frame{background:var(--tile-3)}.grid li:nth-child(4n) .frame{background:var(--tile-4)}
.frame .small{color:var(--ink);padding:1rem}
.frame img{width:100%;height:100%;object-fit:cover;object-position:50% 22%;transition:transform .6s cubic-bezier(.2,.8,.2,1)}
.grid b{font:600 1.08rem/1.35 var(--sans);display:block}
.grid a:hover b,.ways a:hover b{text-decoration:underline;text-decoration-color:var(--accent-text);text-underline-offset:.2em}
.ways{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(20rem,100%),1fr));gap:1.1rem;list-style:none;padding:0;margin:1.25rem 0 2.5rem}
.ways a{display:grid;grid-template-rows:auto 1fr;height:100%;overflow:hidden;background:var(--tile-1);border-radius:var(--r-3)}
.ways li:nth-child(4n+2) a{background:var(--tile-2)}.ways li:nth-child(4n+3) a{background:var(--tile-3)}.ways li:nth-child(4n) a{background:var(--tile-4)}
.ways .frame{aspect-ratio:16/9;margin:0;border-radius:0}
.ways .in{display:grid;align-content:start;gap:.4rem;padding:1.4rem 1.5rem 1.6rem}
.ways b{font:var(--title-weight) calc(1.55rem*var(--title-size))/1.15 var(--title);letter-spacing:var(--title-track)}
.ways .small{color:inherit}
.item{display:grid;gap:1.75rem clamp(1.75rem,4vw,3.5rem);align-items:start}
.item h1{font-size:calc(clamp(2rem,4vw,3.4rem)*var(--title-size))}
figure{margin:0 0 1.5rem}
figure img,figure video{max-width:100%;max-height:84vh;display:block;background:var(--wash);border-radius:var(--r-2)}
figure button.look{display:block;min-height:0;padding:0;background:none;border-radius:var(--r-2);cursor:zoom-in}
figure button.look:hover{transform:none}
figure audio{width:100%;display:block;accent-color:var(--accent-text)}
.sound{position:sticky;top:5rem;z-index:3;padding:1rem;background:var(--band);border-radius:var(--r-3)}
.sound.here{position:static;max-width:42rem}
.sound figcaption{color:var(--on-band)}
figcaption{font:500 .92rem/1.5 var(--sans);color:var(--ink-3);margin-top:.6rem}
iframe{width:100%;height:84vh;border:1px solid var(--rule);border-radius:var(--r-2);background:#fff}
table{border-collapse:collapse;width:100%;margin:1rem 0 1.5rem;font-size:1rem}
th,td{text-align:left;vertical-align:top;padding:.65rem 1rem .65rem 0;border-top:1px solid var(--rule);overflow-wrap:anywhere}
th{font:600 .95rem/1.7 var(--sans);width:10.5rem}
td{white-space:pre-line}
.card{padding:clamp(1.25rem,2.6vw,2rem);background:var(--raised);border:1px solid var(--rule);border-radius:var(--r-3)}
.card table{margin:0}.card tr:first-child>*{border-top:0}
.lines{list-style:none;padding:0;max-width:50rem}
.lines li{display:grid;grid-template-columns:4.2rem minmax(0,1fr);gap:.2rem .6rem;padding:.65rem .8rem;border-radius:var(--r-2);transition:background .25s}
.lines li.now{background:var(--tile-2)}
.lines b{display:block;font:600 .95rem/1.4 var(--sans)}
.lines .hidden{color:var(--ink-3);font-style:italic}
button.at{align-self:start;min-height:1.9rem;padding:0;font-weight:600;color:var(--accent-text);background:none;font-variant-numeric:tabular-nums}
.said{margin:3rem 0;padding:clamp(1.75rem,5vw,4rem);color:var(--on-c2);background:var(--c2);border-radius:var(--r-3)}
.said p:first-child{max-width:24ch;margin:0;font:var(--title-weight) calc(clamp(1.7rem,4.2vw,3.3rem)*var(--title-size))/1.12 var(--title);letter-spacing:var(--title-track)}
.said .small{margin:1.2rem 0 0;color:inherit}
.plain{list-style:none;padding:0;display:grid;grid-template-columns:repeat(auto-fill,minmax(min(21rem,100%),1fr));gap:1rem}
.plain>li{padding:1.3rem 1.4rem;background:var(--raised);border:1px solid var(--rule);border-radius:var(--r-2)}
.plain>li>*:last-child{margin-bottom:0}
.plain>li>b{font:600 1.15rem/1.35 var(--sans)}
.steps{counter-reset:s}
.map{display:block;width:100%;max-height:34rem;margin:1rem 0 1.5rem;background:var(--wash);border-radius:var(--r-3)}
.map line{stroke:var(--rule)}.map circle{fill:var(--accent)}.map text{font:600 11px var(--sans);fill:var(--on-accent);text-anchor:middle}
.next{display:grid;grid-template-columns:1fr 1fr;gap:1rem;margin-top:3.5rem}
.next a{display:grid;gap:.2rem;padding:1.2rem 1.4rem;font-weight:600;background:var(--wash);border-radius:var(--r-2);text-decoration:none}
.next a:last-child{grid-column:2;text-align:right}
dialog{width:100vw;height:100dvh;max-width:none;max-height:none;margin:0;padding:0;border:0;background:#0b0b10f5}
dialog img{width:100%;height:100%;object-fit:contain;cursor:zoom-out}
dialog button{position:fixed;top:1rem;right:1rem}
footer{background:var(--band);color:var(--on-band)}
footer>div{padding-block:2rem}
footer .small{margin:0;color:inherit}
@media (min-width:60rem){.open.pictured{grid-template-columns:minmax(0,1.1fr) minmax(0,1fr)}.item.two{grid-template-columns:minmax(0,1.45fr) minmax(0,1fr)}}
@media (max-width:40rem){th,td{display:block;border:0;padding:0}th{padding-top:.7rem;border-top:1px solid var(--rule);width:auto}.top{padding-top:.8rem}main{padding-top:.5rem}.open{padding:1.75rem 1.4rem}}
@media (prefers-reduced-motion:no-preference){main>*{animation:come .5s cubic-bezier(.2,.8,.2,1) both}main>*:nth-child(2){animation-delay:.06s}@keyframes come{from{opacity:0;transform:translateY(14px)}}}
@media (prefers-reduced-motion:reduce){*{transition:none!important}}
@media print{.bar,form,.kinds,.next,footer button{display:none}main>*{animation:none}}
`;
const SCRIPT = String.raw`
(function () {
	var room = window.STORYWELL;
	var main = document.querySelector('main');
	if (!room) {
		main.textContent = 'The file archive.js is missing. It belongs in the folder "reading room". The files and the catalog are still here to open by themselves.';
		return;
	}
	var byNumber = new Map(room.items.map(function (item) { return [item.number, item]; }));

	/** Builds one element. Anything given as text stays text. */
	function el(tag, attributes) {
		var node = document.createElement(tag);
		for (var key in attributes || {}) {
			var value = attributes[key];
			if (value === null || value === undefined || value === false) continue;
			if (key === 'onclick' || key === 'oninput' || key === 'onsubmit') node[key] = value;
			else node.setAttribute(key, value === true ? '' : value);
		}
		for (var i = 2; i < arguments.length; i++) add(node, arguments[i]);
		return node;
	}
	function add(node, child) {
		if (Array.isArray(child)) child.forEach(function (one) { add(node, one); });
		else if (child !== null && child !== undefined && child !== false && child !== '') node.append(child);
	}
	/** An address for a file in this copy. Every part is written so that spaces and accents work. */
	function to(path) { return path.split('/').map(encodeURIComponent).join('/'); }
	function size(bytes) {
		if (bytes < 1000) return bytes + ' bytes';
		var units = ['KB', 'MB', 'GB', 'TB'];
		var n = bytes;
		var unit = -1;
		do { n /= 1000; unit++; } while (n >= 1000 && unit < 3);
		return (n < 10 ? n.toFixed(1) : Math.round(n)) + ' ' + units[unit];
	}
	function link(number, words) { return el('a', { href: '#/item/' + encodeURIComponent(number) }, words || number); }
	function closed(words) { return words ? el('p', { class: 'closed' }, words) : null; }
	/** Words with the few marks a steward may have typed: [a link](https://…), **strong** and *leaning*. */
	function inline(words) {
		var out = [], last = 0, found, marks = /\[([^\]\n]+)\]\(([^)\s]+)\)|\*\*([^*\n]+)\*\*|\*([^*\n]+)\*/g;
		while ((found = marks.exec(words))) {
			out.push(words.slice(last, found.index));
			if (found[1]) out.push(/^https?:\/\//i.test(found[2]) ? el('a', { href: found[2], rel: 'noreferrer' }, found[1]) : found[1]);
			else out.push(el(found[3] ? 'strong' : 'em', {}, found[3] || found[4]));
			last = found.index + found[0].length;
		}
		return out.concat(words.slice(last));
	}
	function text(words) { return words ? el('p', { class: 'text' }, inline(words)) : null; }
	/** The first picture among some items that can be shown without a note first. */
	function pictureOf(numbers) {
		for (var i = 0; i < numbers.length; i++) {
			var item = byNumber.get(numbers[i]);
			if (item && item.thumb && !item.warning) return item.thumb;
		}
		return null;
	}
	function inside(piece) {
		return piece.parts.flatMap(function (one) { return one.kind === 'items' ? one.items.map(function (item) { return item.number; }) : one.item ? [one.item] : []; });
	}
	/** Exhibits, stories and tours as cards with a picture. */
	function ways(kinds) {
		return el('ul', { class: 'ways' }, kinds.flatMap(function (kind) {
			return room[kind[0]].map(function (piece, at) {
				var picture = pictureOf(inside(piece));
				return el('li', {}, el('a', { href: '#/' + kind[0] + '/' + at }, picture ? el('span', { class: 'frame' }, el('img', { src: to(picture), alt: '', loading: 'lazy' })) : null,
					el('span', { class: 'in' }, el('span', { class: 'small' }, [kind[1], piece.under].filter(Boolean).join(' · ')), el('b', {}, piece.title), piece.summary ? el('span', {}, piece.summary) : null, piece.closed ? el('span', { class: 'small' }, piece.closed) : null)));
			});
		}));
	}
	/** Where things are, drawn from their coordinates alone. */
	function map(places) {
		var spots = places.map(function (place, i) { var at = (place.at || '').split(',').map(Number); return { n: i + 1, name: place.name, y: at[0], x: at[1] }; }).filter(function (spot) { return isFinite(spot.x) && isFinite(spot.y); });
		if (spots.length < 2) return null;
		var xs = spots.map(function (s) { return s.x; }), ys = spots.map(function (s) { return s.y; });
		var left = Math.min.apply(null, xs), right = Math.max.apply(null, xs), low = Math.min.apply(null, ys), high = Math.max.apply(null, ys);
		var k = Math.cos((low + high) / 2 * Math.PI / 180);
		var wide = Math.max((right - left) * k, 1e-6), tall = Math.max(high - low, 1e-6);
		var scale = Math.min(840 / wide, 400 / tall);
		var ns = 'http://www.w3.org/2000/svg';
		function draw(tag, attributes, words) { var node = document.createElementNS(ns, tag); for (var key in attributes) node.setAttribute(key, attributes[key]); if (words) node.textContent = words; return node; }
		var svg = draw('svg', { viewBox: '0 0 1000 520', class: 'map', role: 'img', 'aria-label': 'Where the ' + spots.length + ' places are, from north at the top to south' });
		for (var g = 1; g < 10; g++) svg.append(draw('line', { x1: g * 100, x2: g * 100, y1: 0, y2: 520 }));
		for (g = 1; g < 6; g++) svg.append(draw('line', { x1: 0, x2: 1000, y1: g * 87, y2: g * 87 }));
		spots.forEach(function (spot) {
			var x = 500 + (spot.x - (left + right) / 2) * k * scale, y = 260 - (spot.y - (low + high) / 2) * scale;
			var one = draw('g', {}); one.append(draw('title', {}, spot.n + '. ' + spot.name), draw('circle', { cx: x, cy: y, r: 13 }), draw('text', { x: x, y: y + 4 }, String(spot.n))); svg.append(one);
		});
		return svg;
	}
	function many(count, one, more) { return count + ' ' + (count === 1 ? one : more); }

	function card(item, caption) {
		var picture = item.thumb && !item.warning ? el('img', { src: to(item.thumb), alt: '', loading: 'lazy' }) : el('span', { class: 'small' }, item.warning ? 'Read a note before looking' : item.kind);
		return el('li', {}, el('a', { href: '#/item/' + encodeURIComponent(item.number) }, el('span', { class: 'frame' }, picture), el('b', {}, item.title), el('span', { class: 'small' }, [item.number, item.date].filter(Boolean).join(' · '))), caption ? el('span', { class: 'small' }, caption) : null);
	}
	function cards(list) {
		return el('ul', { class: 'grid' }, list.map(function (one) {
			var item = byNumber.get(one.number);
			return item ? card(item, one.caption) : null;
		}));
	}

	function words(item) {
		if (!item.words) {
			item.words = [item.number, item.title, item.kind, item.date, item.summary, item.description]
				.concat(item.facts.map(function (fact) { return fact[1]; }), item.lines.map(function (line) { return line.who + ' ' + line.text; }), item.pages.map(function (page) { return page.text; }))
				.join('\n').toLowerCase();
		}
		return item.words;
	}

	var asked = { q: '', kind: '', shown: 60 };
	function itemsPage() {
		var kinds = Array.from(new Set(room.items.map(function (item) { return item.kind; }))).sort();
		var results = el('div', {});
		var status = el('p', { class: 'small', role: 'status' });
		function draw() {
			var parts = asked.q.toLowerCase().split(/\s+/).filter(Boolean);
			var found = room.items.filter(function (item) {
				return (!asked.kind || item.kind === asked.kind) && parts.every(function (part) { return words(item).includes(part); });
			});
			status.textContent = parts.length || asked.kind ? many(found.length, 'item matches', 'items match') : many(found.length, 'item', 'items');
			results.replaceChildren(cards(found.slice(0, asked.shown).map(function (item) { return { number: item.number }; })));
			if (found.length > asked.shown) results.append(el('button', { type: 'button', onclick: function () { asked.shown += 120; draw(); } }, 'Show more'));
		}
		var search = el('input', { type: 'search', 'aria-label': 'Search everything in this copy', placeholder: 'Search titles, descriptions, transcripts and pages', value: asked.q, oninput: function (event) { asked.q = event.target.value; asked.shown = 60; draw(); } });
		var choose = el('ul', { class: 'kinds', 'aria-label': 'Kind of item' }, [''].concat(kinds).map(function (kind) {
			return el('li', {}, el('button', { type: 'button', 'aria-pressed': String(kind === asked.kind), onclick: function (event) {
				asked.kind = kind; asked.shown = 60;
				choose.querySelectorAll('button').forEach(function (one) { one.setAttribute('aria-pressed', String(one === event.currentTarget)); });
				draw();
			} }, kind || 'Everything'));
		}));
		draw();
		var pictured = room.items.filter(function (item) { return item.thumb && !item.warning; });
		// Spread over the whole collection, not only its beginning.
		var some = pictured.length < 3 ? [] : [0, 1, 2, 3, 4, 5].map(function (i) { return pictured[Math.floor(i * pictured.length / 6)]; }).filter(function (item, i, all) { return all.indexOf(item) === i; });
		if (some.length > 3 && some.length < 6) some = some.slice(0, 3);
		return [
			el('section', { class: some.length ? 'open pictured' : 'open' },
				el('div', {}, el('h1', {}, room.collection.title), room.collection.summary ? el('p', { class: 'text lead' }, room.collection.summary) : null, el('p', { class: 'small' }, 'A copy made on ' + madeOn() + '.')),
				some.length ? el('div', { class: 'mosaic' }, some.map(function (item) { return el('a', { href: '#/item/' + encodeURIComponent(item.number) }, el('img', { src: to(item.thumb), alt: item.alt || item.title })); })) : null),
			room.exhibits.length + room.stories.length + room.gatherings.length + room.tours.length ? ways([['exhibits', 'Exhibit'], ['tours', 'Walking tour'], ['stories', 'Story'], ['gatherings', 'Gathering']]) : null,
			el('section', {}, el('form', { role: 'search', onsubmit: function (event) { event.preventDefault(); } }, search), kinds.length > 1 ? choose : null, status, results)
		];
	}

	function madeOn() { return new Date(room.made).toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' }); }
	/** One picture as large as the window. */
	function enlarge(source, alt) {
		var dialog = el('dialog', { 'aria-label': alt || 'Picture' }, el('img', { src: source, alt: alt, onclick: function () { dialog.close(); } }), el('button', { type: 'button', onclick: function () { dialog.close(); } }, 'Close'));
		dialog.addEventListener('close', function () { dialog.remove(); });
		document.body.append(dialog);
		dialog.showModal();
	}

	function shownFile(item, file) {
		var open = el('a', { href: to(file.path) }, 'Open the file');
		var caption = el('figcaption', {}, [file.what, file.name, size(file.size)].join(' · '), '. ', open);
		if (file.kind === 'image' && file.show) return el('figure', {}, el('button', { type: 'button', class: 'look', title: 'See it larger', onclick: function () { enlarge(to(file.show), item.alt); } }, el('img', { src: to(file.show), alt: item.alt || item.title, loading: 'lazy' })), caption);
		if (file.kind === 'audio' || file.kind === 'video') return el('figure', { class: file.kind === 'audio' ? 'sound' : null }, el(file.kind, { controls: true, preload: 'metadata', src: to(file.path) }), caption);
		if (file.kind === 'pdf') return el('figure', {}, el('iframe', { src: to(file.path), title: file.name, loading: 'lazy' }), caption);
		return el('figure', {}, caption);
	}

	function itemPage(number) {
		var at = room.items.findIndex(function (item) { return item.number === number; });
		var item = room.items[at];
		if (!item) return missing();
		var files = el('div', {});
		function show() { files.replaceChildren.apply(files, item.files.map(function (file) { return shownFile(item, file); })); }
		if (item.warning) {
			files.append(el('p', { class: 'text' }, item.warning), el('button', { type: 'button', onclick: show }, 'Show it'));
		} else show();
		var lines = item.lines.length
			? [el('h2', {}, 'What was said'), item.draft ? closed('Written by software. Nobody had checked it when this copy was made.') : null, el('ol', { class: 'lines' }, item.lines.map(function (line) {
				if (line.hidden && !line.text) return el('li', { class: 'hidden' }, el('span', {}, line.time), el('span', {}, 'A part kept private'));
				return el('li', {}, el('button', { type: 'button', class: 'at', onclick: function () {
					var player = files.querySelector('audio, video');
					if (player) { player.currentTime = line.at; player.play(); }
				} }, line.time), el('span', {}, line.who ? el('b', {}, line.who) : null, line.hidden ? el('span', { class: 'small' }, '(kept private) ') : null, line.text));
			}))]
			: null;
		var pages = item.pages.length
			? [el('h2', {}, 'What it says'), item.draft && !item.lines.length ? closed('Read by software. Nobody had checked it when this copy was made.') : null, item.pages.map(function (page) { return [el('h3', {}, page.label), text(page.text)]; })]
			: null;
		if (item.lines.length) {
			// The line being spoken is marked while a recording plays.
			files.addEventListener('timeupdate', function (event) {
				var time = event.target.currentTime, now = -1;
				item.lines.forEach(function (line, i) { if (line.at <= time + 0.15) now = i; });
				main.querySelectorAll('.lines li').forEach(function (one, i) { one.classList.toggle('now', i === now); });
			}, true);
		}
		var before = room.items[at - 1];
		var after = room.items[at + 1];
		var facts = el('div', { class: 'card' }, el('table', {}, el('tbody', {}, item.facts.map(function (fact) { return el('tr', {}, el('th', { scope: 'row' }, fact[0]), el('td', {}, fact[1])); }))));
		var said = [text(item.description), lines, pages];
		return [
			el('div', {}, el('p', { class: 'label' }, item.kind), el('h1', {}, item.title), closed(item.closed), item.summary ? el('p', { class: 'text lead' }, item.summary) : null),
			el('div', { class: 'item two' }, el('div', {}, files, said), facts),
			item.links.length ? el('section', {}, el('h2', {}, 'Goes with'), el('ul', { class: 'plain' }, item.links.map(function (one) { var other = byNumber.get(one.number); return other ? el('li', {}, el('p', { class: 'small' }, one.label), link(one.number, other.title)) : null; }))) : null,
			before || after ? el('p', { class: 'next' }, before ? el('a', { href: '#/item/' + encodeURIComponent(before.number) }, el('span', { class: 'small' }, 'Before'), before.title) : null, after ? el('a', { href: '#/item/' + encodeURIComponent(after.number) }, el('span', { class: 'small' }, 'Next'), after.title) : null) : null
		];
	}

	function part(one) {
		if (one.kind === 'heading') return el('h2', {}, one.text);
		if (one.kind === 'text') return text(one.text);
		if (one.kind === 'quote') return el('blockquote', { class: 'said' }, el('p', {}, one.text), el('p', { class: 'small' }, [one.by, one.item && byNumber.has(one.item) ? link(one.item) : null].filter(Boolean).flatMap(function (thing, i) { return i ? [', ', thing] : [thing]; })));
		if (one.kind === 'sound') {
			var item = byNumber.get(one.item);
			var played = item && !item.warning ? item.files.filter(function (file) { return file.kind === 'audio' || file.kind === 'video'; }) : [];
			// The copy made for visitors, when there is one: private parts are silent in it.
			var file = played.find(function (file) { return file.what === 'The copy visitors get'; }) || played[0];
			var stretch = one.from === null && one.to === null ? '' : '#t=' + (one.from || 0) + (one.to === null ? '' : ',' + one.to);
			return [one.title ? el('h3', {}, one.title) : null, text(one.text), file
				? el('figure', { class: file.kind === 'audio' ? 'sound here' : null }, el(file.kind, { controls: true, preload: 'metadata', src: to(file.path) + stretch, 'aria-label': item.title }), el('figcaption', {}, one.caption ? [one.caption, '. '] : null, link(item.number, item.title)))
				: item ? cards([{ number: item.number, caption: one.caption }]) : null];
		}
		if (one.kind === 'items') return [one.title ? el('h3', {}, one.title) : null, text(one.text), cards(one.items)];
		return [one.title ? el('h3', {}, one.title) : null, text(one.text), map(one.places), one.places.length ? el('ul', { class: 'plain' }, one.places.map(function (place, i) { return el('li', {}, el('b', {}, (one.places.length > 1 ? (i + 1) + '. ' : '') + place.name), place.at ? el('span', { class: 'small' }, ' (' + place.at + ')') : null, place.caption ? el('p', {}, place.caption) : null); })) : null];
	}
	function piecePage(kind, at) {
		var piece = room[kind][Number(at)];
		if (!piece) return missing();
		var picture = pictureOf(inside(piece));
		return [el('section', { class: picture ? 'open pictured' : 'open' }, el('div', {}, piece.under ? el('p', { class: 'small' }, piece.under) : null, el('h1', {}, piece.title), closed(piece.closed), piece.summary ? el('p', { class: 'text lead' }, piece.summary) : null), picture ? el('figure', {}, el('img', { src: to(picture), alt: '' })) : null), el('div', {}, kind === 'tours' ? map(piece.parts.flatMap(function (one) { return one.kind === 'places' ? one.places : []; })) : null, piece.parts.map(part)), piece.credits ? [el('h2', {}, 'Credits'), text(piece.credits)] : null];
	}
	function listPage(kind, title) {
		return [el('h1', {}, title), ways([[kind, '']])];
	}
	function numbers(list) { return list.length ? el('p', { class: 'small' }, list.flatMap(function (number, i) { return i ? [', ', link(number)] : [link(number)]; })) : null; }

	var PAGES = {
		people: function () {
			return [el('h1', {}, 'People'), el('ul', { class: 'plain' }, room.people.map(function (person) { return el('li', {}, el('b', {}, person.name), person.years ? el('span', { class: 'small' }, ' ' + person.years) : null, person.others ? el('p', { class: 'small' }, 'Also written: ' + person.others) : null, text(person.about), numbers(person.items)); }))];
		},
		places: function () {
			return [el('h1', {}, 'Places'), map(room.places), el('ul', { class: 'plain' }, room.places.map(function (place, i) { return el('li', {}, el('b', {}, (i + 1) + '. ' + place.name), place.at ? el('span', { class: 'small' }, ' ' + place.at) : null, text(place.about), numbers(place.items)); }))];
		},
		findings: function () {
			return [el('h1', {}, 'Findings'), el('ul', { class: 'plain' }, room.findings.map(function (finding) { return el('li', {}, el('p', { class: 'text' }, finding.statement), el('p', { class: 'small' }, finding.certainty), text(finding.note), finding.evidence.map(function (one) { return el('p', { class: 'small' }, one.how + ': ', byNumber.has(one.item) ? link(one.item) : one.item, one.quote ? '. “' + one.quote + '”' : null); })); }))];
		},
		guide: function () {
			return [
				el('h1', {}, 'Guide to ' + room.collection.title),
				el('table', {}, el('tbody', {}, room.guide.parts.map(function (one) { return el('tr', {}, el('th', { scope: 'row' }, one[0]), el('td', {}, one[1])); }))),
				room.guide.series.map(function (one) { return [el('h2', {}, one.name), one.under ? el('p', { class: 'small' }, one.under) : null, text(one.about), numbers(one.items)]; })
			];
		},
		about: function () {
			var day = madeOn();
			return [
				el('h1', {}, 'About this copy'),
				text(room.everything
					? 'This is a complete copy of “' + room.collection.title + '”, made on ' + day + ' from ' + room.archive.name + ' (' + room.archive.address + '). It includes things that were not open to everyone, so keep it somewhere safe.'
					: 'This is what any visitor could see of “' + room.collection.title + '” on ' + day + ', from ' + room.archive.name + ' (' + room.archive.address + ').'),
				el('h2', {}, 'What is in the folder'),
				el('ul', {}, el('li', {}, 'files: every file with the name it arrived with, in a folder for each item.'), el('li', {}, 'catalog: everything that was written about them, as spreadsheets that open in Excel, Numbers or Google Sheets.'), el('li', {}, 'text: transcripts and the words on each page, as plain text.')),
				room.everything ? [
					el('h2', {}, 'If this archive is now yours to look after'),
					el('ol', {},
						el('li', {}, 'Make a second copy of this whole folder today, on another drive. Nothing in it needs a password or a program.'),
						el('li', {}, 'To check that no file has changed or gone missing, open Safekeeping in any Storywell archive and choose “Check a copy”. Any tool that reads BagIt, the Library of Congress format this folder follows, can do it too.'),
						el('li', {}, 'To put it back online, set up a new Storywell archive (free, from storywell.app) and choose “Bring in a copy” in its settings. It comes back with its catalog, exhibits and settings for who can see what.')),
					room.accounts.length ? [el('h3', {}, 'Who held which account when this copy was made'), el('table', {}, el('tbody', {}, room.accounts.map(function (one) { return el('tr', {}, el('th', { scope: 'row' }, one[0]), el('td', {}, one[1])); })))] : null,
					room.team.length ? [el('h3', {}, 'Who looked after it'), el('ul', {}, room.team.map(function (one) { return el('li', {}, one); }))] : null
				] : null,
				room.collection.about.length ? [el('h2', {}, 'About the collection'), room.collection.about.map(function (one) { return [el('h3', {}, one[0]), text(one[1])]; })] : null
			];
		}
	};
	function missing() { return [el('h1', {}, 'That is not in this copy'), el('p', {}, el('a', { href: '#/' }, 'See everything'))]; }

	var LINKS = [['', 'Items', true], ['guide', 'Guide', room.guide], ['exhibits', 'Exhibits', room.exhibits.length], ['stories', 'Stories', room.stories.length], ['gatherings', 'Gatherings', room.gatherings.length], ['tours', 'Tours', room.tours.length], ['places', 'Places', room.places.length], ['people', 'People', room.people.length], ['findings', 'Findings', room.findings.length], ['about', 'About this copy', true]].filter(function (one) { return one[2]; });
	var nav = document.querySelector('nav');
	document.querySelector('.top strong').append(el('a', { href: '#/' }, room.archive.name));

	function draw(first) {
		var path = decodeURIComponent(location.hash.replace(/^#\/?/, '')).split('/');
		var page = path[0] === 'item' ? itemPage(path.slice(1).join('/'))
			: path[1] && ['exhibits', 'stories', 'gatherings', 'tours'].includes(path[0]) ? piecePage(path[0], path[1])
			: path[0] === 'exhibits' ? listPage('exhibits', 'Exhibits') : path[0] === 'stories' ? listPage('stories', 'Stories') : path[0] === 'gatherings' ? listPage('gatherings', 'Gatherings') : path[0] === 'tours' ? listPage('tours', 'Tours')
			: path[0] === 'guide' && !room.guide ? missing() : PAGES[path[0]] ? PAGES[path[0]]() : path[0] ? missing() : itemsPage();
		main.replaceChildren();
		add(main, page);
		nav.replaceChildren.apply(nav, LINKS.map(function (one) { return el('a', { href: '#/' + one[0], 'aria-current': (path[0] === 'item' ? '' : path[0]) === one[0] ? 'page' : null }, one[1]); }));
		var heading = main.querySelector('h1');
		document.title = (heading ? heading.textContent + ' · ' : '') + room.archive.name;
		if (first !== true) { window.scrollTo(0, 0); main.focus(); }
	}
	window.addEventListener('hashchange', draw);
	draw(true);
})();
`;
const escape = (value) => value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll("\"", "&quot;");
/** `folder` is the way from this page to the folder that holds archive.js and look.css. */
const readerPage = (title, folder) => `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escape(title)}</title>
<link rel="stylesheet" href="${folder}look.css">
<style>${STYLE}</style>
</head>
<body>
<div class="bar"><header class="top"><strong></strong><nav aria-label="Main"></nav></header></div>
<main tabindex="-1"><noscript><p>This page needs JavaScript, which most browsers have turned on. You can also open the folders beside it: “files” holds every file, and “catalog” holds the descriptions as spreadsheets.</p></noscript></main>
<footer><div><p class="small">Kept with Storywell, free software for community archives. This page works without the internet.</p></div></footer>
<script src="${folder}archive.js"><\/script>
<script>${SCRIPT}<\/script>
</body>
</html>
`;
/** archive.js: the data, in a script so that it loads from a folder as well as from a website. */
const readerData = (room) => `window.STORYWELL = ${JSON.stringify(room).replaceAll("<", "\\u003c").replaceAll("\u2028", "\\u2028").replaceAll("\u2029", "\\u2029")};\n`;
// src/lib/shared/finding-aid.js
/**
* The parts of a guide to a collection, which archivists call a finding aid.
* Ten of them are what the American standard, DACS, asks of every one. The rest
* help when there is something to say. Plain JavaScript, because the program
* that keeps a private copy reads the same list.
*
* @typedef {object} GuidePart
* @property {string} key The column it is kept in.
* @property {string} label
* @property {string} help One line, with an example.
* @property {boolean} required One of the ten.
* @property {number} rows How tall the box is. 1 is a single line.
* @property {number} limit
* @property {string} group
*/
const LINE = 300;
const LONG = 12e3;
/** @type {readonly GuidePart[]} */
const GUIDE_PARTS = [
	{
		key: "title",
		label: "Title",
		help: "For example Moss family papers. Left empty, it is the name of the collection.",
		required: true,
		rows: 1,
		limit: LINE,
		group: "The ten parts every guide needs"
	},
	{
		key: "reference_code",
		label: "Reference number",
		help: "The number people quote to ask for this collection, for example MSS 1010.",
		required: true,
		rows: 1,
		limit: 100,
		group: "The ten parts every guide needs"
	},
	{
		key: "repository",
		label: "Who keeps it",
		help: "The organization or person, for example Harbor Street Coalition.",
		required: true,
		rows: 1,
		limit: LINE,
		group: "The ten parts every guide needs"
	},
	{
		key: "dates",
		label: "Dates",
		help: "The first and last years of the material, for example 1893-1947. If nobody knows, write undated.",
		required: true,
		rows: 1,
		limit: 120,
		group: "The ten parts every guide needs"
	},
	{
		key: "extent",
		label: "How much there is",
		help: "Start with a number, for example 48 photographs, or 2.5 linear feet.",
		required: true,
		rows: 1,
		limit: LINE,
		group: "The ten parts every guide needs"
	},
	{
		key: "creator",
		label: "Who made or gathered it",
		help: "The person, family or group whose papers these are, for example Moss family.",
		required: true,
		rows: 1,
		limit: LINE,
		group: "The ten parts every guide needs"
	},
	{
		key: "scope",
		label: "What is in it",
		help: "What kinds of things there are, what they are about, and what is missing.",
		required: true,
		rows: 6,
		limit: LONG,
		group: "The ten parts every guide needs"
	},
	{
		key: "access",
		label: "Who may see it",
		help: "For example open to anyone, except letters that name living people.",
		required: true,
		rows: 2,
		limit: LONG,
		group: "The ten parts every guide needs"
	},
	{
		key: "languages",
		label: "Languages",
		help: "The languages the material is in, for example English, with some letters in Yoruba.",
		required: true,
		rows: 1,
		limit: LINE,
		group: "The ten parts every guide needs"
	},
	{
		key: "description_rights",
		label: "Who may reuse this guide",
		help: "The guide’s own words, not the collection. For example anyone may copy and share this guide (CC0).",
		required: true,
		rows: 1,
		limit: 1e3,
		group: "The ten parts every guide needs"
	},
	{
		key: "repository_place",
		label: "Where it is kept",
		help: "A city, or a full address if visitors may come. Leave out any address that should stay private.",
		required: false,
		rows: 1,
		limit: LINE,
		group: "About the collection"
	},
	{
		key: "abstract",
		label: "In one or two sentences",
		help: "What someone reads first. Left empty, it is the summary of the collection.",
		required: false,
		rows: 2,
		limit: 1e3,
		group: "About the collection"
	},
	{
		key: "history",
		label: "History of the person or group",
		help: "Who they were, where and when, and what they did.",
		required: false,
		rows: 5,
		limit: LONG,
		group: "About the collection"
	},
	{
		key: "arrangement",
		label: "How it is arranged",
		help: "For example in four series, by year. Say if you kept the order it came in.",
		required: false,
		rows: 2,
		limit: LONG,
		group: "About the collection"
	},
	{
		key: "custody",
		label: "Who had it before",
		help: "Where it was kept, and by whom, before it came here.",
		required: false,
		rows: 2,
		limit: LONG,
		group: "How it came here"
	},
	{
		key: "received",
		label: "How it was received",
		help: "For example given by the family in 1994. Name a giver only if they agreed.",
		required: false,
		rows: 2,
		limit: LONG,
		group: "How it came here"
	},
	{
		key: "appraisal",
		label: "What was kept and what was not",
		help: "For example duplicate receipts were returned to the family.",
		required: false,
		rows: 2,
		limit: LONG,
		group: "How it came here"
	},
	{
		key: "accruals",
		label: "Whether more is expected",
		help: "For example interviews are added each spring.",
		required: false,
		rows: 1,
		limit: 1e3,
		group: "How it came here"
	},
	{
		key: "use_terms",
		label: "Copying and using it",
		help: "Who holds the rights, and how to ask.",
		required: false,
		rows: 2,
		limit: LONG,
		group: "Using it"
	},
	{
		key: "equipment",
		label: "Equipment needed",
		help: "For example a cassette player, or a reader for large maps.",
		required: false,
		rows: 1,
		limit: 1e3,
		group: "Using it"
	},
	{
		key: "cite",
		label: "How to cite it",
		help: "The words you would like people to use, for example Moss family papers, Harbor Street Archive.",
		required: false,
		rows: 2,
		limit: 1e3,
		group: "Using it"
	},
	{
		key: "originals",
		label: "Where the originals are",
		help: "If what you have are copies.",
		required: false,
		rows: 2,
		limit: LONG,
		group: "Other places to look"
	},
	{
		key: "copies",
		label: "Where there are other copies",
		help: "For example on microfilm at the county library.",
		required: false,
		rows: 2,
		limit: LONG,
		group: "Other places to look"
	},
	{
		key: "related",
		label: "Related collections",
		help: "Things here or elsewhere that belong beside it.",
		required: false,
		rows: 3,
		limit: LONG,
		group: "Other places to look"
	},
	{
		key: "publications",
		label: "Books and articles about it",
		help: "Anything that uses or pictures this material.",
		required: false,
		rows: 3,
		limit: LONG,
		group: "Other places to look"
	},
	{
		key: "processing",
		label: "Who wrote this guide",
		help: "Names and dates, and anything you changed, for example old captions kept in the title as found.",
		required: false,
		rows: 2,
		limit: LONG,
		group: "About this guide"
	}
];
/**
* What a part says when nobody has written it, taken from what Storywell already knows.
* @param {{ title: string, prefix: string, summary?: string }} collection
* @param {string} archive
* @returns {Record<string, string>}
*/
const guideDefaults = (collection, archive) => ({
	title: collection.title,
	reference_code: collection.prefix,
	repository: archive,
	abstract: collection.summary ?? ""
});
/**
* The required parts that have no words and nothing to stand in for them.
* @param {Record<string, unknown> | null | undefined} guide
* @param {Record<string, string>} defaults
* @returns {GuidePart[]}
*/
const missingParts = (guide, defaults) => GUIDE_PARTS.filter((part) => part.required && !guide?.[part.key] && !defaults[part.key]);
// src/lib/shared/series.ts
/**
* The address of a series is made from its name, so an artist can link to a body
* of work. "Auburn Avenue, 1978-1984" and "Auburn Avenue 1978–1984" share one
* address, so small differences in typing do not split a series in two.
*/
function seriesSlug(name) {
	return name.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/['’]/g, "").replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "") || name.trim().toLowerCase();
}
// src/lib/i18n/languages.ts
/** Dates and numbers are written the way the language's readers in the United States meet them. */
const LOCALES = {
	en: "en-US",
	es: "es-US",
	pt: "pt-BR",
	ht: "en-US"
};
const localeOf = (lang) => LOCALES[lang] ?? lang;
const base = (code) => code.toLowerCase().split("-")[0];
/** `lang` for words the archive wrote itself, on a page in another language. Nothing when they are the same. */
const ownLang = (own, page) => {
	const code = (own ?? "").trim();
	return /^[a-z]{2,3}(-[a-z0-9]{2,8})*$/i.test(code) && base(code) !== base(page) ? code : void 0;
};
// src/lib/i18n/say.ts
/** How the two English forms of a counted sentence are written as one key. */
const pluralKey = (one, many) => `${one} | ${many}`;
const fill = (sentence, values = {}) => sentence.replace(/\{(\w+)\}/g, (whole, name) => name in values ? String(values[name] ?? "") : whole);
/** Cuts a sentence at its tags. This comes before the values go in, so a title with a < in it stays a title. */
function cut(sentence) {
	const pieces = [];
	let from = 0;
	for (const found of sentence.matchAll(/<(\w+)>(.*?)<\/\1>/gs)) {
		if (found.index > from) pieces.push({
			tag: null,
			text: sentence.slice(from, found.index)
		});
		pieces.push({
			tag: found[1],
			text: found[2]
		});
		from = found.index + found[0].length;
	}
	if (from < sentence.length) pieces.push({
		tag: null,
		text: sentence.slice(from)
	});
	return pieces;
}
/** Browsers put nothing at all between short things in these two languages. */
const BETWEEN = {
	ko: ", ",
	"zh-Hans": "、"
};
/** `words` is the language's file, and `own` holds what this archive has put in its place. */
function makeTranslator(lang = "en", words = {}, own = {}, read = true, archive = "en") {
	const locale = localeOf(lang);
	const find = (key) => Object.hasOwn(own, key) ? own[key] : Object.hasOwn(words, key) ? words[key] : void 0;
	const sentence = (english) => {
		const found = find(english);
		return typeof found === "string" && found ? found : english;
	};
	const number = (value, options) => value.toLocaleString(locale, options);
	const t = ((english, values) => fill(sentence(english), values));
	t.n = (count, one, many, values) => {
		const found = find(pluralKey(one, many));
		const form = typeof found === "string" ? found : found && (found[new Intl.PluralRules(locale).select(count)] || found.other);
		return fill(form || (count === 1 ? one : many), {
			n: number(count),
			...values
		});
	};
	t.pieces = (english, values) => cut(sentence(english)).map((piece) => ({
		...piece,
		text: fill(piece.text, values)
	}));
	t.list = (things) => BETWEEN[lang] ? things.join(BETWEEN[lang]) : new Intl.ListFormat(locale, {
		type: "unit",
		style: "short"
	}).format(things);
	t.number = number;
	t.own = (_words, language) => ownLang(language || archive, lang);
	t.lang = lang;
	t.unread = lang !== "en" && !read;
	return t;
}
makeTranslator();
// src/lib/shared/basis.ts
const BASES = [
	{
		key: "ours",
		title: "It is ours, or it was given to us",
		hint: "You made it, or its owner gave it to you with the right to show it.",
		visitors: "",
		note: "Who gave it, when, and where the agreement is."
	},
	{
		key: "permission",
		title: "The owner said yes",
		hint: "It belongs to somebody else, and you asked. The files open and close with the permission you choose here.",
		visitors: "The archive shows this with permission from its owner.",
		note: "Anything the next steward needs to know."
	},
	{
		key: "free",
		title: "Nobody needs to be asked",
		hint: "Its copyright has ended, there never was any, or it has a license that lets anyone show it.",
		visitors: "",
		note: "How you know: the year it was published, or the page where the library says so."
	},
	{
		key: "exception",
		title: "The law allows this use",
		hint: "Such as fair use in the United States. You decided this for a reason, and the reason belongs in the note.",
		visitors: "The archive does not own this. It shows it here, in this context, under an exception in copyright law such as fair use.",
		note: "Why it is needed here, why no more is shown than needed, and why it does not take the place of buying it."
	},
	{
		key: "unknown",
		title: "We looked, and could not find the owner",
		hint: "You searched and wrote down where. If the owner turns up, they can tell you from the item’s page.",
		visitors: "The archive looked for the owner of this and did not find one. If it is yours, or you know whose it is, please tell the archive.",
		note: "Where you looked, whom you asked, and when."
	},
	{
		key: "elsewhere",
		title: "We only point to it",
		hint: "There is no copy here. The record says what it is and links to the place that has it.",
		visitors: "",
		note: ""
	}
];
const basisChoice = (key) => BASES.find((choice) => choice.key === key) ?? null;
// src/lib/shared/gatherings.ts
/**
* What a group does together now, and what people take away from it. A page for a
* meeting holds its pictures and recordings, and short notes of five kinds that
* can be found again later beside the others like them.
*/
const GATHERING_KINDS = [
	["meeting", "Meeting"],
	["study", "Study session"],
	["class", "Class or workshop"],
	["action", "Action or rally"],
	["outreach", "Outreach"],
	["work", "Work day"],
	["event", "Event"],
	["visit", "Visit or trip"],
	["other", "Gathering"]
];
const gatheringLabel = (key) => GATHERING_KINDS.find(([value]) => value === key)?.[1] ?? "Gathering";
const NOTE_KINDS = [
	{
		key: "learned",
		title: "What we learned",
		ask: "What did you learn, or hear for the first time?",
		hint: "One thing to a note, in plain words, so that it makes sense to someone who was not there."
	},
	{
		key: "hope",
		title: "What we hope for",
		ask: "What do you hope comes of this?",
		hint: "What people want for themselves, for the group or for the place."
	},
	{
		key: "question",
		title: "What we are asking",
		ask: "What do you still want to know?",
		hint: "A question nobody could answer yet. When there is an answer, write it under the question."
	},
	{
		key: "next",
		title: "Next steps",
		ask: "What should happen next?",
		hint: "What will be done. Who does it, and by when, are shown to the group only."
	},
	{
		key: "plan",
		title: "How we are going about it",
		ask: "What is working, and what would you do another way?",
		hint: "Your strategy, and why you chose it. It is for the group unless you say otherwise."
	}
];
// src/lib/shared/describe.ts
/** Facts about an item in the forms other systems expect. Anything uncertain is left out, never guessed. */
const MONTHS = [
	"january",
	"february",
	"march",
	"april",
	"may",
	"june",
	"july",
	"august",
	"september",
	"october",
	"november",
	"december"
];
const monthNumber = (word) => {
	const clean = word.toLowerCase().replace(/\.$/, "");
	const index = MONTHS.findIndex((month) => month === clean || clean.length >= 3 && month.slice(0, 3) === clean || clean === "sept" && month === "september");
	return index === -1 ? null : index + 1;
};
function day(year, month, date) {
	const stamp = new Date(Date.UTC(2e3, 0, 1));
	stamp.setUTCFullYear(Number(year), month - 1, date);
	if (stamp.getUTCMonth() !== month - 1 || stamp.getUTCDate() !== date) return null;
	return `${year}-${String(month).padStart(2, "0")}-${String(date).padStart(2, "0")}`;
}
/**
* The date as YYYY, YYYY-MM, YYYY-MM-DD or YYYY/YYYY, or null when the written
* date says anything less exact, such as "about 1890" or "1890s".
*/
function exactDate(text) {
	const value = text.trim();
	if (/^\d{4}$/.test(value)) return value;
	let match = value.match(/^(\d{4})-(\d{2})(?:-(\d{2}))?$/);
	if (match) {
		const month = Number(match[2]);
		if (match[3]) return day(match[1], month, Number(match[3]));
		if (month < 1 || month > 12 || month === Number(match[1]) % 100 + 1) return null;
		return value;
	}
	match = value.match(/^(\d{4})\s*(?:-|–|\/|to)\s*(\d{4})$/);
	if (match) return Number(match[1]) < Number(match[2]) ? `${match[1]}/${match[2]}` : null;
	match = value.match(/^([A-Za-z]+\.?),?\s+(\d{4})$/);
	if (match) {
		const month = monthNumber(match[1]);
		return month ? `${match[2]}-${String(month).padStart(2, "0")}` : null;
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
/**
* The DCMI type, which DPLA and state libraries sort by. An oral history may
* be a recording or a transcript, so its open files decide.
*/
function dcmiType(kind, mimes) {
	const known = kind === "oral-history" ? null : dcmiType$1(kind);
	if (known) return known;
	if (mimes.some((mime) => mime.startsWith("video/"))) return "MovingImage";
	if (mimes.some((mime) => mime.startsWith("audio/"))) return "Sound";
	if (mimes.some((mime) => mime.startsWith("image/"))) return kind === "oral-history" ? null : "StillImage";
	if (mimes.some((mime) => mime === "application/pdf" || mime.startsWith("text/"))) return "Text";
	return null;
}
// src/lib/shared/dublin-core.js
/**
* One item in Dublin Core, the short list of words that libraries share, as
* columns of a spreadsheet: https://www.dublincore.org/specifications/dublin-core/dcmi-terms/.
* The headings are the ones Omeka S matches by itself. A column with several
* values has " | " between them, which its importer can split on.
*
* Plain JavaScript with plain rows coming in, so that the website and the
* private copy use the same one. Whoever calls it chooses what may be shown.
*
* @typedef {object} DcRow A row of the item table.
* @property {string} accession
* @property {string} title
* @property {string} [title_as_found]
* @property {string} [creator]
* @property {string} [publisher]
* @property {string} [summary]
* @property {string} [description]
* @property {string} [date_text]
* @property {string} [language]
* @property {string} [place]
* @property {string} [source]
* @property {string} [series]
* @property {string} [local_id]
* @property {string} [rights]
* @property {string} [rights_holder]
* @property {string} [rights_note]
*
* @typedef {object} DcExtras
* @property {string} [url] The item's own page.
* @property {string} [collection]
* @property {string} [type] A DCMI type, such as StillImage.
* @property {string} [kind] The kind of thing in plain words.
* @property {string[]} [subjects]
* @property {string[]} [formats] Kinds of file, such as image/jpeg.
* @property {{ label: string, value: string, standard?: string }[]} [facts] The collection's own fields.
* @property {{ dc: string, url: string }[]} [links] Other items it belongs with.
*/
/**
* The Dublin Core word for each standard field. Fields that never leave the archive have none.
* @type {Readonly<Record<string, string>>}
*/
const FIELD_TERMS = {
	medium: "dcterms:medium",
	dimensions: "dcterms:extent",
	extent: "dcterms:extent",
	inscription: "dcterms:description",
	culture_or_period: "dcterms:temporal",
	place_made: "dcterms:spatial",
	years_covered: "dcterms:temporal",
	contributors: "dcterms:contributor",
	other_numbers: "dcterms:identifier",
	provenance: "dcterms:provenance",
	credit_line: "dcterms:provenance",
	holding_institution: "dcterms:provenance",
	holder_number: "dcterms:identifier",
	related_items: "dcterms:relation",
	published_in: "dcterms:isReferencedBy",
	access_note: "dcterms:accessRights",
	cite_as: "dcterms:bibliographicCitation",
	description_note: "dcterms:description",
	scanned_from: "dcterms:source",
	running_time: "dcterms:extent",
	recorded_on: "dcterms:medium",
	edition: "dcterms:description",
	signature: "dcterms:description",
	exhibited: "dcterms:description",
	project: "dcterms:isPartOf",
	funder: "dcterms:contributor",
	narrator_background: "dcterms:description"
};
/** In these columns the words need their label, or nobody could tell a signature from an edition. */
const NEEDS_LABEL = /* @__PURE__ */ new Set(["dcterms:description", "dcterms:provenance"]);
/** Every column, always in this order. */
const DC_COLUMNS = [
	"dcterms:identifier",
	"dcterms:title",
	"dcterms:alternative",
	"dcterms:creator",
	"dcterms:contributor",
	"dcterms:created",
	"dcterms:temporal",
	"dcterms:type",
	"dcterms:format",
	"dcterms:medium",
	"dcterms:extent",
	"dcterms:abstract",
	"dcterms:description",
	"dcterms:subject",
	"dcterms:spatial",
	"dcterms:language",
	"dcterms:publisher",
	"dcterms:source",
	"dcterms:provenance",
	"dcterms:isPartOf",
	"dcterms:hasPart",
	"dcterms:relation",
	"dcterms:isReferencedBy",
	"dcterms:rights",
	"dcterms:license",
	"dcterms:rightsHolder",
	"dcterms:accessRights",
	"dcterms:bibliographicCitation"
];
/**
* The address of a rights statement or a license, from the code Storywell keeps.
* @param {string | undefined} code
*/
function rightsAddress(code) {
	if (code === "CC0") return "http://creativecommons.org/publicdomain/zero/1.0/";
	if (code?.startsWith("CC-")) return `http://creativecommons.org/licenses/${code.slice(3).toLowerCase()}/4.0/`;
	return `http://rightsstatements.org/vocab/${code || "CNE"}/1.0/`;
}
/**
* One item as a row: a value for each heading that has one.
* @param {DcRow} row
* @param {DcExtras} [extras]
* @returns {Record<string, string>}
*/
function toDublinCore(row, extras = {}) {
	/** @type {Map<string, string[]>} */
	const terms = /* @__PURE__ */ new Map();
	/** @param {string} term @param {(string | null | undefined)[]} values */
	const add = (term, ...values) => {
		for (const value of values) {
			const clean = (value ?? "").replaceAll("|", "/").trim();
			const list = terms.get(term) ?? [];
			if (clean && !list.includes(clean)) terms.set(term, [...list, clean]);
		}
	};
	const licensed = row.rights?.startsWith("CC") ?? false;
	add("dcterms:identifier", extras.url, row.accession, row.local_id);
	add("dcterms:title", row.title);
	add("dcterms:alternative", row.title_as_found);
	add("dcterms:creator", row.creator);
	add("dcterms:created", row.date_text);
	add("dcterms:type", extras.type, extras.kind);
	add("dcterms:format", ...extras.formats ?? []);
	add("dcterms:abstract", row.summary);
	add("dcterms:description", row.description === row.summary ? "" : row.description);
	add("dcterms:subject", ...extras.subjects ?? []);
	add("dcterms:spatial", row.place);
	add("dcterms:language", row.language);
	add("dcterms:publisher", row.publisher);
	add("dcterms:source", row.source);
	add("dcterms:isPartOf", extras.collection, row.series);
	add("dcterms:rights", rightsAddress(row.rights), row.rights_note);
	if (licensed) add("dcterms:license", rightsAddress(row.rights));
	add("dcterms:rightsHolder", row.rights_holder);
	for (const { dc, url } of extras.links ?? []) add(dc, url);
	for (const { label, value, standard } of extras.facts ?? []) {
		const term = FIELD_TERMS[standard ?? ""] ?? "dcterms:description";
		add(term, value && NEEDS_LABEL.has(term) ? `${label}: ${value}` : value);
	}
	return Object.fromEntries([...terms].map(([term, values]) => [term, values.join(" | ")]));
}
/** @param {string} value */
const cell = (value) => {
	return `"${(/^[=+\-@\t\r]/.test(value) ? `'${value}` : value).replaceAll("\"", "\"\"")}"`;
};
/**
* Rows from toDublinCore as one CSV file. A column nobody uses is left out.
* @param {Record<string, string>[]} rows
*/
function dublinCoreCsv(rows) {
	const columns = DC_COLUMNS.filter((column) => column === "dcterms:title" || rows.some((row) => row[column]));
	return [columns.join(","), ...rows.map((row) => columns.map((column) => cell(row[column] ?? "")).join(","))].join("\r\n") + "\r\n";
}
// src/lib/shared/ead.js
/**
* Writes a guide to a collection as EAD 2002, the file that archives' own
* programs exchange: https://www.loc.gov/ead/. Plain JavaScript with nothing
* but plain rows coming in, so that the website and the private copy use the
* same one. It holds no rules about who may see what: whoever calls it chooses
* the rows.
*
* ArchivesSpace turns a file away when the collection has no title, number,
* date, amount, level or language. Its rules, read in December 2026, are in
* backend/app/converters/ead_converter.rb. Anything missing here gets an
* honest stand-in, such as "undated", and never a guess.
*
* @typedef {object} EadItem
* @property {string} number
* @property {string} title
* @property {string} [date]
* @property {string} [creator]
* @property {string} [extent] How much there is, such as "3 pages".
* @property {string} [dimensions]
* @property {string} [medium]
* @property {string} [language]
* @property {string} [description]
* @property {string} [access]
* @property {string} [use]
* @property {string} [container] Where it is kept. Only for a private copy.
* @property {string[]} [subjects]
* @property {string} [url]
*
* @typedef {object} EadSeries
* @property {string} name
* @property {string} [description]
* @property {string} [dates]
* @property {string} [extent]
* @property {EadItem[]} items
*
* @typedef {object} EadGuide
* @property {Record<string, unknown>} guide A row of finding_aid. Every part may be missing.
* @property {{ title: string, prefix: string, summary?: string, usual_language?: string }} collection
* @property {string} archive
* @property {string} [url] The guide's own address.
* @property {string} made The day this file was made, such as 2026-12-22.
* @property {EadSeries[]} series
* @property {EadItem[]} items Items in no series.
*/
/** @param {unknown} value */
const escapeXml = (value) => String(value ?? "").replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, "").replace(/[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/g, "").replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll("\"", "&quot;");
/** Codes from ISO 639-2, by the English name and by the shorter code the item page uses. */
const LANGUAGES = Object.fromEntries("eng English en,spa Spanish es,fre French fr,ger German de,por Portuguese pt,ita Italian it,yor Yoruba yo,ibo Igbo ig,hau Hausa ha,swa Swahili sw,amh Amharic am,ara Arabic ar,chi Chinese zh,kor Korean ko,jpn Japanese ja,vie Vietnamese vi,hat Haitian ht,gul Gullah gul,chr Cherokee chr,mus Muscogee mus,mus Creek mus,lat Latin la,heb Hebrew he,yid Yiddish yi,rus Russian ru,hin Hindi hi,dut Dutch nl,pol Polish pl,gre Greek el,twi Twi tw,wol Wolof wo".split(",").flatMap((line) => {
	const [code, name, short] = line.split(" ");
	return [
		[name.toLowerCase(), code],
		[short, code],
		[code, code]
	];
}));
/**
* "English, with some Yoruba" with each language it knows marked. Words it does
* not know are kept, and called undetermined.
* @param {string} words
*/
function languages(words) {
	let found = false;
	const marked = words.split(/([\p{L}]+)/u).map((part) => {
		const code = part.length > 3 || part === words.trim() ? LANGUAGES[part.toLowerCase()] : void 0;
		if (!code) return escapeXml(part);
		found = true;
		return `<language langcode="${code}">${escapeXml(part)}</language>`;
	}).join("");
	return found ? marked : `<language langcode="und">${escapeXml(words || "Language not stated")}</language>`;
}
/**
* The machine's form of a date, or nothing when the words say less than that.
* @param {string} words
*/
function normalDate(words) {
	const text = words.trim();
	if (/^\d{4}(-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01]))?$/.test(text)) return `${text}/${text}`;
	const range = text.match(/^(\d{4})\s*(?:-|–|\/|to)\s*(\d{4})$/);
	return range && Number(range[1]) <= Number(range[2]) ? `${range[1]}/${range[2]}` : null;
}
/** @param {string} words */
const unitdate = (words) => {
	const normal = normalDate(words);
	return `<unitdate${normal ? ` type="inclusive" normal="${normal}"` : ""}>${escapeXml(words || "undated")}</unitdate>`;
};
/** @param {string} text */
const paragraphs = (text) => text.split(/\n\s*\n/).map((part) => part.trim()).filter(Boolean).map((part) => `<p>${escapeXml(part)}</p>`).join("");
/**
* @param {string} tag
* @param {string} head
* @param {unknown} text
*/
const note = (tag, head, text) => String(text ?? "").trim() ? [`<${tag}><head>${escapeXml(head)}</head>${paragraphs(String(text))}</${tag}>`] : [];
/** ArchivesSpace reads "48 photographs" as an amount and refuses words with no number. @param {string | undefined} words */
const isAmount = (words) => /^[0-9.]+\s+\S/.test(words ?? "");
/** The part of the guide each EAD element holds, in the order a reader meets them. */
const NOTES = [
	["bioghist", "history"],
	["scopecontent", "scope"],
	["arrangement", "arrangement"],
	["accessrestrict", "access"],
	["userestrict", "use_terms"],
	["phystech", "equipment"],
	["custodhist", "custody"],
	["acqinfo", "received"],
	["appraisal", "appraisal"],
	["accruals", "accruals"],
	["originalsloc", "originals"],
	["altformavail", "copies"],
	["relatedmaterial", "related"],
	["bibliography", "publications"],
	["prefercite", "cite"],
	["processinfo", "processing"]
];
const labelOf = (key) => GUIDE_PARTS.find((part) => part.key === key)?.label ?? key;
/**
* @param {EadItem} item
* @param {string} tag
*/
function component(item, tag) {
	const amount = [
		item.extent ? `<extent>${escapeXml(item.extent)}</extent>` : "",
		item.dimensions ? `<dimensions>${escapeXml(item.dimensions)}</dimensions>` : "",
		item.medium ? `<physfacet>${escapeXml(item.medium)}</physfacet>` : ""
	].join("");
	return [
		`<${tag} level="item">`,
		"<did>",
		`<unitid>${escapeXml(item.number)}</unitid>`,
		`<unittitle>${escapeXml(item.title)}</unittitle>`,
		unitdate(item.date ?? ""),
		...item.creator ? [`<origination label="Creator">${escapeXml(item.creator)}</origination>`] : [],
		...amount ? [`<physdesc>${amount}</physdesc>`] : [],
		...item.language ? [`<langmaterial>${languages(item.language)}</langmaterial>`] : [],
		...item.container ? [`<physloc>${escapeXml(item.container)}</physloc>`] : [],
		...item.url ? [`<dao xlink:type="simple" xlink:href="${escapeXml(item.url)}" xlink:title="${escapeXml(item.title)}" xlink:show="new" xlink:actuate="onRequest"/>`] : [],
		"</did>",
		...note("scopecontent", "Description", item.description),
		...note("accessrestrict", "Who may see it", item.access),
		...note("userestrict", "Rights", item.use),
		...item.subjects?.length ? [`<controlaccess>${item.subjects.map((subject) => `<subject>${escapeXml(subject)}</subject>`).join("")}</controlaccess>`] : [],
		`</${tag}>`
	];
}
/**
* The whole file.
* @param {EadGuide} input
* @returns {string}
*/
function buildEad({ guide, collection, archive, url, made, series, items }) {
	const defaults = guideDefaults(collection, archive);
	/** @param {string} key */
	const part = (key) => String(guide[key] || defaults[key] || "").trim();
	const count = items.length + series.reduce((sum, one) => sum + one.items.length, 0);
	const extent = part("extent");
	const wrap = {
		person: "persname",
		family: "famname",
		group: "corpname"
	}[String(guide.creator_kind ?? "")];
	const creator = escapeXml(part("creator"));
	const own = languages(collection.usual_language || "");
	return `<?xml version="1.0" encoding="UTF-8"?>\n${[
		"<ead xmlns=\"urn:isbn:1-931666-22-9\" xmlns:xlink=\"http://www.w3.org/1999/xlink\" xmlns:xsi=\"http://www.w3.org/2001/XMLSchema-instance\" xsi:schemaLocation=\"urn:isbn:1-931666-22-9 http://www.loc.gov/ead/ead.xsd\">",
		"<eadheader countryencoding=\"iso3166-1\" dateencoding=\"iso8601\" langencoding=\"iso639-2b\" repositoryencoding=\"iso15511\" scriptencoding=\"iso15924\">",
		`<eadid${url ? ` url="${escapeXml(url)}"` : ""}>${escapeXml(part("reference_code"))}</eadid>`,
		"<filedesc>",
		`<titlestmt><titleproper>Guide to ${escapeXml(part("title"))}</titleproper></titlestmt>`,
		"<publicationstmt>",
		`<publisher>${escapeXml(part("repository"))}</publisher>`,
		...part("repository_place") ? [`<address>${part("repository_place").split(/\n/).map((line) => `<addressline>${escapeXml(line)}</addressline>`).join("")}</address>`] : [],
		`<date normal="${escapeXml(made)}">${escapeXml(made)}</date>`,
		...part("description_rights") ? [`<p>${escapeXml(part("description_rights"))}</p>`] : [],
		"</publicationstmt>",
		"</filedesc>",
		"<profiledesc>",
		`<creation>Made by Storywell on <date normal="${escapeXml(made)}">${escapeXml(made)}</date></creation>`,
		`<langusage>${own}</langusage>`,
		...missingParts(guide, defaults).length === 0 ? ["<descrules>Describing Archives: A Content Standard</descrules>"] : [],
		"</profiledesc>",
		"</eadheader>",
		"<archdesc level=\"collection\">",
		"<did>",
		`<unittitle>${escapeXml(part("title"))}</unittitle>`,
		`<unitid>${escapeXml(part("reference_code"))}</unitid>`,
		`<repository><corpname>${escapeXml(part("repository"))}</corpname>${part("repository_place") ? `<address>${part("repository_place").split(/\n/).map((line) => `<addressline>${escapeXml(line)}</addressline>`).join("")}</address>` : ""}</repository>`,
		unitdate(part("dates")),
		...extent ? [`<physdesc>${isAmount(extent) ? `<extent>${escapeXml(extent)}</extent>` : escapeXml(extent)}</physdesc>`] : [],
		...isAmount(extent) ? [] : [`<physdesc><extent>${count} items described online</extent></physdesc>`],
		...creator ? [`<origination label="Creator">${wrap ? `<${wrap}>${creator}</${wrap}>` : creator}</origination>`] : [],
		`<langmaterial>${languages(part("languages"))}</langmaterial>`,
		...part("abstract") ? [`<abstract>${escapeXml(part("abstract"))}</abstract>`] : [],
		"</did>",
		...NOTES.flatMap(([tag, key]) => note(tag, labelOf(key), part(key))),
		...count + series.length > 0 ? [
			"<dsc type=\"combined\">",
			...series.flatMap((one) => [
				"<c01 level=\"series\">",
				"<did>",
				`<unittitle>${escapeXml(one.name)}</unittitle>`,
				unitdate(one.dates ?? ""),
				...one.extent ? [`<physdesc>${isAmount(one.extent) ? `<extent>${escapeXml(one.extent)}</extent>` : escapeXml(one.extent)}</physdesc>`] : [],
				"</did>",
				...note("scopecontent", "What is in it", one.description),
				...one.items.flatMap((item) => component(item, "c02")),
				"</c01>"
			]),
			...items.flatMap((item) => component(item, "c01")),
			"</dsc>"
		] : [],
		"</archdesc>",
		"</ead>"
	].join("\n")}\n`;
}
// src/lib/shared/copy/standards.ts
const say$1 = (value) => value === null || value === void 0 ? "" : String(value);
/** The links of each item, read from its own side. */
function linksOf(copy) {
	const items = new Map(rows(copy, "items").map((item) => [item.id, item]));
	const out = /* @__PURE__ */ new Map();
	for (const link of rows(copy, "links")) for (const [here, there, back] of [[
		link.item_id,
		link.other_id,
		false
	], [
		link.other_id,
		link.item_id,
		true
	]]) {
		const other = items.get(there);
		if (!other || !items.has(here)) continue;
		const { label, dc } = linkChoice(link.kind, back);
		out.set(say$1(here), [...out.get(say$1(here)) ?? [], {
			label,
			dc,
			other
		}]);
	}
	return out;
}
/**
* The same catalog in the two forms other archives read: Dublin Core, one row
* for each item, and the guide as EAD. A field the stewards keep private is in
* neither, because these are the files most likely to be passed on.
*/
function standardTexts(copy) {
	const everything = copy.scope === "everything";
	const items = rows(copy, "items").filter((item) => item.status !== "withdrawn");
	const subjects = group(rows(copy, "subjects"), "item_id");
	const fields = new Map(rows(copy, "fields").filter((field) => field.shown).map((field) => [field.id, field]));
	const values = group(rows(copy, "item_fields"), "item_id");
	const files = group(allFiles(copy).filter((file) => file.role === "original"), "item_id");
	const links = linksOf(copy);
	const address = say$1(copy.site?.address);
	const title = say$1(copy.collection.title);
	/** Says who may see a thing that is not open to everyone, so that it is not passed on by mistake. */
	const kept = (item) => {
		if (!everything) return "";
		if (item.status !== "published") return "Not published";
		return item.record_access === "public" ? "" : `Seen by: ${say$1(ACCESS_LABEL[say$1(item.record_access)]).toLowerCase()}`;
	};
	const facts = (id) => (values.get(id) ?? []).flatMap((row) => {
		const field = fields.get(row.field_id);
		return field ? [{
			label: say$1(field.label),
			value: say$1(row.value),
			standard: say$1(field.standard)
		}] : [];
	});
	const out = [];
	if (items.length) out.push({
		path: "catalog/dublin-core.csv",
		text: dublinCoreCsv(items.map((item) => {
			const id = say$1(item.id);
			const formats = [...new Set((files.get(id) ?? []).map((file) => say$1(file.mime)))];
			return toDublinCore(item, {
				url: `${address}/i/${item.accession}`,
				collection: title,
				type: dcmiType(say$1(item.kind), formats) ?? void 0,
				kind: kindLabel(say$1(item.kind)),
				subjects: (subjects.get(id) ?? []).map((row) => say$1(row.subject)),
				formats,
				facts: [...facts(id), ...kept(item) ? [{
					label: "Access",
					value: kept(item),
					standard: "access_note"
				}] : []],
				links: (links.get(id) ?? []).map((link) => ({
					dc: link.dc,
					url: `${address}/i/${link.other.accession}`
				}))
			});
		}))
	});
	const guide = rows(copy, "guides")[0];
	if (guide) {
		const plain = (item) => {
			const own = Object.fromEntries(facts(say$1(item.id)).filter((fact) => fact.standard).map((fact) => [fact.standard, fact.value]));
			return {
				number: say$1(item.local_id) || say$1(item.accession),
				title: say$1(item.title),
				date: exactDate(say$1(item.date_text))?.replace("/", "-") ?? say$1(item.date_text),
				creator: say$1(item.creator),
				extent: own.extent,
				dimensions: own.dimensions,
				medium: own.medium,
				language: say$1(item.language),
				description: say$1(item.summary),
				access: [own.access_note, kept(item)].filter(Boolean).join(". "),
				use: [rightsLabel(say$1(item.rights)), say$1(item.rights_note)].filter(Boolean).join(". "),
				url: `${address}/i/${item.accession}`
			};
		};
		const series = new Map(rows(copy, "series_notes").map((note) => [say$1(note.slug), {
			name: say$1(note.name),
			description: say$1(note.description),
			dates: say$1(note.dates),
			extent: say$1(note.extent),
			items: []
		}]));
		const loose = [];
		for (const item of items) if (!item.series) loose.push(item);
		else {
			const slug = seriesSlug(say$1(item.series));
			if (!series.has(slug)) series.set(slug, {
				name: say$1(item.series),
				description: "",
				dates: "",
				extent: "",
				items: []
			});
			series.get(slug).items.push(item);
		}
		out.push({
			path: "catalog/guide-ead.xml",
			text: buildEad({
				guide,
				collection: {
					title,
					prefix: say$1(copy.collection.prefix),
					summary: say$1(copy.collection.summary),
					usual_language: say$1(copy.collection.usual_language)
				},
				archive: say$1(copy.site?.name),
				url: `${address}/c/${copy.collection.slug}/guide`,
				made: copy.exported_at.slice(0, 10),
				series: [...series.values()].map((one) => ({
					...one,
					items: one.items.map(plain)
				})),
				items: loose.map(plain)
			})
		});
	}
	return out;
}
// src/lib/shared/copy/room.ts
const say = (value) => value === null || value === void 0 ? "" : String(value);
/** Pictures every browser shows. TIFF and HEIC are not among them. */
const SHOWN = /^image\/(jpeg|png|webp|gif|avif)$/;
const kindOf = (mime) => mime.startsWith("image/") ? "image" : mime.startsWith("audio/") ? "audio" : mime.startsWith("video/") ? "video" : mime === "application/pdf" ? "pdf" : "file";
const closedTo = (row) => {
	const standing = row.status === "published" || row.status === "approved" ? "" : `${statusLabel(row.status)}. `;
	const access = say(row.record_access ?? row.access ?? "public");
	return `${standing}${access === "public" ? "" : `Seen by: ${ACCESS_LABEL[access]?.toLowerCase()}.`}`.trim();
};
const point = (place) => place.lat === null || place.lat === void 0 ? "" : `${place.lat}, ${place.lng}`;
const NOTE_FOR = {
	group: "For the group only.",
	stewards: "For stewards only."
};
/** A note with what came of it. Who does it, and for whom it is, are only in a complete copy. */
const noteText = (note) => [
	say(note.body) + (note.said_by ? ` (${note.said_by})` : ""),
	note.outcome ? `${note.kind === "question" ? "Answer" : "What came of it"}: ${note.outcome}` : "",
	[
		note.who ? `Who: ${note.who}.` : "",
		note.due_on ? `By: ${note.due_on}.` : "",
		note.settled_at && !note.outcome ? "Done." : "",
		NOTE_FOR[say(note.access)] ?? "",
		note.status && note.status !== "kept" ? "Nobody had approved it yet." : ""
	].filter(Boolean).join(" ")
].filter(Boolean).join("\n");
/** `base` is the way from the page to the folder that `path` counts from. */
function roomFrom(copy, files, base) {
	const everything = copy.scope === "everything";
	const items = rows(copy, "items");
	const itemById = new Map(items.map((item) => [item.id, item]));
	const number = (id) => say(itemById.get(id)?.accession);
	const placeById = new Map(rows(copy, "places").map((place) => [place.id, place]));
	const subjects = group(rows(copy, "subjects"), "item_id");
	const fields = new Map(rows(copy, "fields").map((field) => [field.id, field]));
	const values = group(rows(copy, "item_fields"), "item_id");
	const cues = group(rows(copy, "cues"), "item_id");
	const passages = group(rows(copy, "passages"), "item_id");
	const interviews = group(rows(copy, "interviews"), "item_id");
	const filesOf = group(files, "item_id");
	const people = new Map(rows(copy, "people").map((person) => [person.id, person]));
	const mentions = group(rows(copy, "mentions"), "item_id");
	const links = linksOf(copy);
	const entries = group(rows(copy, "exhibit_entries"), "block_id");
	const permissions = new Map(rows(copy, "permissions").map((one) => [one.id, one]));
	const brought = group(rows(copy, "gathering_items"), "gathering_id");
	const said = group(rows(copy, "gathering_notes"), "gathering_id");
	const roomItem = (item) => {
		const id = say(item.id);
		const held = filesOf.get(id) ?? [];
		const web = new Map(held.filter((file) => file.role === "web_copy").map((file) => [file.file_id, file]));
		const originals = held.filter((file) => file.role === "original").toSorted((a, b) => Number(a.sort) - Number(b.sort));
		const thumb = held.find((file) => file.role === "thumb") ?? originals.find((file) => SHOWN.test(say(file.mime)));
		const interview = interviews.get(id)?.[0];
		const fileById = new Map(held.filter((file) => file.id).map((file) => [file.id, file]));
		const said = (cues.get(id) ?? []).toSorted((a, b) => Number(a.start_ms) - Number(b.start_ms));
		const read = (passages.get(id) ?? []).toSorted((a, b) => Number(fileById.get(a.file_id)?.sort ?? 0) - Number(fileById.get(b.file_id)?.sort ?? 0) || Number(a.page) - Number(b.page));
		const facts = [
			["Number", say(item.accession)],
			["Your number", say(item.local_id)],
			["Date", say(item.date_text)],
			["Made by", say(item.creator)],
			["Published by", say(item.publisher)],
			["Spoken by", say(interview?.narrator)],
			["Interviewed by", say(interview?.interviewer)],
			["Recorded", [say(interview?.recorded_on), say(interview?.recorded_where)].filter(Boolean).join(", ")],
			["Place", say(item.place)],
			["Series", say(item.series)],
			["Language", say(item.language)],
			["Title as first written", say(item.title_as_found)],
			["Subjects", (subjects.get(id) ?? []).map((row) => row.subject).join("; ")],
			["People named", [...new Set((mentions.get(id) ?? []).map((row) => say(people.get(row.person_id)?.name)))].filter(Boolean).join("; ")],
			...(values.get(id) ?? []).map((row) => {
				const field = fields.get(row.field_id);
				return [`${say(field?.label)}${everything && field && !field.shown ? " (kept private)" : ""}`, say(row.value)];
			}),
			["Source", [say(item.source), say(item.source_url)].filter(Boolean).join(" ")],
			["Rights", `${rightsLabel(say(item.rights))}. ${rightsUri(say(item.rights))}`],
			["Rights holder", say(item.rights_holder)],
			["About the rights", say(item.rights_note)],
			["Credit it asks for", say(item.credit_line)],
			["Why it may be here", [basisChoice(say(item.basis))?.title, say(item.basis_note)].filter(Boolean).join(". ")],
			["With permission from", say(permissions.get(item.permission_id)?.owner)],
			["Taken down", say(item.tombstone)]
		];
		return {
			number: say(item.accession),
			title: say(item.title),
			kind: kindLabel(say(item.kind)),
			date: say(item.date_text),
			summary: say(item.summary),
			description: say(item.description),
			warning: say(item.content_note),
			alt: say(item.alt_text) || say(item.title),
			closed: everything ? [
				closedTo(item),
				item.file_access !== item.record_access ? `Files: ${ACCESS_LABEL[say(item.file_access)]?.toLowerCase()}.` : "",
				Number(item.sealed_until) > Date.parse(copy.exported_at) ? `Files closed until ${new Date(Number(item.sealed_until)).toISOString().slice(0, 10)}.` : ""
			].filter(Boolean).join(" ") : "",
			facts: facts.filter(([, value]) => value !== ""),
			links: (links.get(id) ?? []).map((link) => ({
				label: link.label,
				number: say(link.other.accession)
			})),
			files: [...originals.map((file) => {
				const mime = say(file.mime);
				const other = web.get(file.id);
				return {
					path: base + file.path,
					show: SHOWN.test(mime) || !mime.startsWith("image/") ? base + file.path : other ? base + other.path : null,
					name: say(file.name),
					what: say(ROLE_LABEL.original),
					kind: kindOf(mime),
					size: Number(file.size)
				};
			}), ...held.filter((file) => file.role === "access_copy" || file.role === "consent").map((file) => ({
				path: base + file.path,
				show: base + file.path,
				name: say(file.name),
				what: ROLE_LABEL[say(file.role)],
				kind: kindOf(say(file.mime)),
				size: Number(file.size)
			}))],
			thumb: thumb ? base + thumb.path : null,
			lines: said.map((cue) => ({
				at: Number(cue.start_ms) / 1e3,
				time: clock(Number(cue.start_ms)),
				who: say(cue.speaker),
				text: say(cue.body),
				hidden: Boolean(cue.restricted)
			})),
			pages: read.map((row) => {
				const file = fileById.get(row.file_id);
				return {
					label: `${originals.length > 1 && file ? `${say(file.name)}, ` : ""}page ${row.page}`,
					text: say(row.body)
				};
			}),
			draft: said.some((cue) => uncheckedLine(fileById.get(cue.file_id))) || read.some((row) => uncheckedPage(row, fileById.get(row.file_id)))
		};
	};
	const piece = (row, parts) => ({
		title: say(row.title),
		under: say(row.subtitle ?? row.length_note),
		summary: say(row.summary),
		closed: everything ? closedTo(row) : "",
		credits: say(row.credits),
		parts
	});
	const sorted = (key, column, id) => rows(copy, key).filter((row) => row[column] === id).toSorted((a, b) => Number(a.sort) - Number(b.sort));
	const placed = (id, caption) => {
		const place = placeById.get(id);
		return place ? [{
			name: say(place.name),
			at: point(place),
			caption
		}] : [];
	};
	const listed = (id, caption) => number(id) ? [{
		number: number(id),
		caption
	}] : [];
	const collection = copy.collection;
	const guide = rows(copy, "guides")[0];
	const defaults = guideDefaults({
		title: say(collection.title),
		prefix: say(collection.prefix),
		summary: say(collection.summary)
	}, say(copy.site?.name));
	const notes = new Map(rows(copy, "series_notes").map((note) => [say(note.slug), note]));
	const inSeries = group(items.filter((item) => item.series).map((item) => ({
		...item,
		slug: seriesSlug(say(item.series))
	})), "slug");
	const second = (value) => value === null || value === void 0 ? null : Number(value);
	const part = (item, from, to) => ({
		item: number(item),
		from: second(from),
		to: second(to)
	});
	return {
		guide: guide ? {
			parts: GUIDE_PARTS.map((part) => [part.label, say(guide[part.key]) || (defaults[part.key] ?? "")]).filter(([, value]) => value),
			series: [.../* @__PURE__ */ new Set([...notes.keys(), ...inSeries.keys()])].sort().map((slug) => {
				const note = notes.get(slug);
				const list = inSeries.get(slug) ?? [];
				return {
					name: say(note?.name) || say(list[0]?.series),
					under: [say(note?.dates), say(note?.extent)].filter(Boolean).join(". "),
					about: say(note?.description),
					items: list.map((item) => say(item.accession))
				};
			})
		} : null,
		everything,
		made: copy.exported_at,
		archive: {
			name: say(copy.site?.name),
			address: say(copy.site?.address),
			accent: /^#[0-9a-f]{6}$/i.test(say(copy.site?.accent)) ? copy.site.accent : "#a63d2f"
		},
		collection: {
			title: say(collection.title),
			summary: say(collection.summary),
			about: [
				["What this is", say(collection.statement)],
				["A note on language", say(collection.language_note)],
				["Who the stewards answer to", say(collection.answers_to)],
				["What it collects", say(collection.collects)],
				["What it does not collect", say(collection.declines)],
				["How the stewards decide", say(collection.decides)],
				["Contact", say(copy.site?.contact)]
			].filter(([, value]) => value)
		},
		team: everything ? copy.team.map((person) => `${person.name}, ${person.role}`) : [],
		accounts: everything ? (copy.accounts ?? []).map((one) => [one.label, one.value]) : [],
		items: items.map(roomItem).toSorted((a, b) => a.number.localeCompare(b.number, "en", { numeric: true })),
		exhibits: rows(copy, "exhibits").map((exhibit) => piece(exhibit, sorted("exhibit_blocks", "exhibit_id", exhibit.id).flatMap((block) => {
			const inside = (entries.get(say(block.id)) ?? []).toSorted((a, b) => Number(a.sort) - Number(b.sort));
			const title = say(block.title);
			const from = block.start_s === null || block.start_s === void 0 ? "" : `From ${clock(Number(block.start_s) * 1e3)}${block.end_s === null ? "" : ` to ${clock(Number(block.end_s) * 1e3)}`}. `;
			if (block.kind === "quote") return [{
				kind: "quote",
				text: say(block.body),
				by: say(block.attribution),
				item: number(inside[0]?.item_id)
			}];
			if (block.kind === "map") return [{
				kind: "places",
				title,
				text: say(block.body),
				places: inside.flatMap((one) => placed(one.place_id, say(one.caption)))
			}];
			if (block.kind === "recording" && number(inside[0]?.item_id)) return [{
				kind: "sound",
				title,
				text: say(block.body),
				...part(inside[0]?.item_id, block.start_s, block.end_s),
				caption: say(inside[0]?.caption)
			}];
			const head = block.kind === "section" && title ? [{
				kind: "heading",
				text: title
			}] : [];
			const text = from + say(block.body);
			const list = inside.flatMap((one) => listed(one.item_id, say(one.caption)));
			if (list.length) return [...head, {
				kind: "items",
				title: head.length ? "" : title,
				text,
				items: list
			}];
			return [
				...head,
				...!head.length && title ? [{
					kind: "heading",
					text: title
				}] : [],
				...text ? [{
					kind: "text",
					text
				}] : []
			];
		}))),
		stories: rows(copy, "stories").map((story) => piece(story, sorted("story_blocks", "story_id", story.id).flatMap((block) => {
			if (block.kind === "heading" || block.kind === "text") return [{
				kind: block.kind,
				text: say(block.body)
			}];
			if (block.kind === "quote") return [{
				kind: "quote",
				text: say(block.body),
				by: say(block.attribution),
				item: number(block.item_id)
			}];
			if (block.kind === "item") return [{
				kind: "items",
				title: "",
				text: "",
				items: listed(block.item_id, say(block.caption))
			}];
			return [{
				kind: "places",
				title: "",
				text: "",
				places: placed(block.place_id, say(block.caption))
			}];
		}))),
		gatherings: rows(copy, "gatherings").toSorted((a, b) => Number(b.date_sort ?? 0) - Number(a.date_sort ?? 0)).map((gathering) => {
			const pictures = (brought.get(say(gathering.id)) ?? []).toSorted((a, b) => Number(a.sort) - Number(b.sort)).flatMap((row) => listed(row.item_id, ""));
			const notes = (said.get(say(gathering.id)) ?? []).toSorted((a, b) => Number(a.sort) - Number(b.sort));
			const under = [
				gatheringLabel(say(gathering.kind)),
				say(gathering.date_text),
				say(gathering.place),
				gathering.people_count === null || gathering.people_count === void 0 ? "" : `${gathering.people_count} people`
			];
			return piece({
				...gathering,
				subtitle: under.filter(Boolean).join(" · ")
			}, [
				...gathering.body ? [{
					kind: "text",
					text: say(gathering.body)
				}] : [],
				...pictures.length ? [{
					kind: "items",
					title: "",
					text: "",
					items: pictures
				}] : [],
				...NOTE_KINDS.flatMap((kind) => {
					const these = notes.filter((note) => note.kind === kind.key);
					return these.length ? [{
						kind: "heading",
						text: kind.title
					}, ...these.map((note) => ({
						kind: "text",
						text: noteText(note)
					}))] : [];
				})
			]);
		}),
		tours: rows(copy, "tours").map((tour) => piece(tour, sorted("tour_stops", "tour_id", tour.id).flatMap((stop, index) => {
			const place = placeById.get(stop.place_id);
			const heading = say(stop.title) || say(place?.name);
			const pictures = rows(copy, "tour_pictures").filter((row) => row.stop_id === stop.id).toSorted((a, b) => Number(a.sort) - Number(b.sort));
			const shown = [...listed(stop.item_id, ""), ...pictures.flatMap((row) => listed(row.item_id, say(row.caption)))];
			return [
				{
					kind: "heading",
					text: `${index + 1}. ${heading}`
				},
				...number(stop.voice_item_id) ? [{
					kind: "sound",
					title: "",
					text: "",
					...part(stop.voice_item_id, stop.voice_start_s, stop.voice_end_s),
					caption: ""
				}] : [],
				...[
					stop.landmark,
					stop.body,
					stop.sources,
					stop.onward
				].filter(Boolean).map((text) => ({
					kind: "text",
					text: say(text)
				})),
				...shown.length ? [{
					kind: "items",
					title: "",
					text: "",
					items: shown
				}] : [],
				{
					kind: "places",
					title: "",
					text: "",
					places: placed(stop.place_id, "")
				}
			];
		}))),
		places: rows(copy, "places").map((place) => ({
			name: say(place.name),
			about: say(place.summary),
			at: point(place),
			items: rows(copy, "item_places").filter((row) => row.place_id === place.id).map((row) => number(row.item_id)).filter(Boolean)
		})),
		people: rows(copy, "people").map((person) => ({
			name: say(person.name),
			others: rows(copy, "names").filter((row) => row.person_id === person.id && row.name !== person.name).map((row) => row.name).join("; "),
			years: [say(person.born), say(person.died)].filter(Boolean).join(" to "),
			about: say(person.summary),
			items: [...new Set(rows(copy, "mentions").filter((row) => row.person_id === person.id).map((row) => number(row.item_id)))].filter(Boolean)
		})).toSorted((a, b) => a.name.localeCompare(b.name)),
		findings: rows(copy, "findings").map((finding) => ({
			statement: say(finding.statement),
			certainty: CERTAINTY.find(([key]) => key === finding.certainty)?.[1] ?? say(finding.certainty),
			note: say(finding.note),
			evidence: rows(copy, "evidence").filter((row) => row.finding_id === finding.id).map((row) => ({
				item: number(row.item_id),
				how: SUPPORT_LABEL[say(row.support)] ?? "",
				quote: say(row.quote)
			}))
		}))
	};
}
// src/lib/shared/copy/bag.ts
function planFiles(copy) {
	const top = copy.scope === "public" ? "" : "data/";
	return withPaths(allFiles(copy), rows(copy, "items")).map((file) => ({
		...file,
		path: top + file.path
	}));
}
function planTexts(copy, files, fonts = []) {
	const top = copy.scope === "public" ? "" : "data/";
	const inside = files.map((file) => ({
		...file,
		path: file.path.slice(top.length)
	}));
	const title = String(copy.collection.title ?? "Archive");
	const room = roomFrom(copy, inside, top);
	return [
		{
			path: copy.scope === "public" ? "index.html" : "START-HERE.html",
			text: readerPage(title, `${top}reading%20room/`)
		},
		{
			path: `${top}reading room/look.css`,
			text: lookCss(copy, fonts)
		},
		{
			path: `${top}reading room/archive.js`,
			text: readerData(room)
		},
		...[
			...catalogTexts(copy, inside),
			...standardTexts(copy),
			...exhibitTexts(copy, inside)
		].map((one) => ({
			path: top + one.path,
			text: one.text
		})),
		{
			path: "READ-ME.txt",
			text: readMe(copy)
		}
	];
}
function readMe(copy) {
	const title = String(copy.collection.title ?? "an archive");
	const day = copy.exported_at.slice(0, 10);
	const from = `${copy.site.name} (${copy.site.address})`;
	if (copy.scope === "public") return `${title.toUpperCase()}

This folder is a small website. It holds what any visitor could see of
"${title}" on ${day}, from ${from}.

Open index.html to read it. To put it online, upload the whole folder to
any web host. It needs no database, no program and no account with us.

If an older one is there already, delete that one first. Otherwise things
that were closed since would still be on the web.
`;
	return `${title.toUpperCase()}

This folder is a complete copy of "${title}",
made on ${day} from ${from}.

TO READ IT
Open START-HERE.html. It opens in any web browser and does not need the
internet.

WHAT IS HERE
data/files     every photograph, recording and document, with the name it
               arrived with, in a folder for each item
data/catalog   everything written about them, as spreadsheets
data/text      transcripts and page text, as plain text

For another archive: data/catalog/dublin-core.csv is the catalog in Dublin
Core, and guide-ead.xml, when it is there, is the guide to the collection
in EAD. ArchivesSpace, Omeka and most library systems read one or both.

KEEP IT PRIVATE
It includes things that were not open to everyone. Keep it where only the
people who look after this archive can reach it.

TO CHECK IT
The files named manifest-sha256.txt and tagmanifest-sha256.txt hold a
fingerprint for every file here. Any tool that reads BagIt can compare
them. Or, with Node.js installed and storywell.mjs beside this folder:
    node storywell.mjs verify "THE NAME OF THIS FOLDER"

TO PUT IT BACK ONLINE
Set up a new Storywell archive (free, from https://storywell.app). In its
settings, choose "Bring in a copy" and pick this folder.
`;
}
/** BagIt writes these three characters as codes, because a name could hold a line break. */
const encodePath = (path) => path.replaceAll("%", "%25").replaceAll("\r", "%0D").replaceAll("\n", "%0A");
const decodePath = (path) => path.replace(/%0A/gi, "\n").replace(/%0D/gi, "\r").replaceAll("%25", "%");
/**
* The list a copy for visitors keeps of its own files, so that the next one made
* in the same folder takes out whatever has been closed since. The folder goes
* on the web, and a file nobody lists there can still be opened.
*/
const VISITOR_LIST = "list-of-files.txt";
const visitorList = (entries) => fingerprintLines(entries);
/** Why a copy of this kind cannot go into a folder that has the other kind, or null. */
const wrongFolder = (scope, has) => scope === "public" && has.bag ? "That folder holds a complete copy, with private things in it. Choose another place for the copy that visitors may see." : scope !== "public" && has.visitorList ? "That folder holds a copy for visitors, which may be on the web. Choose another place for the complete copy." : null;
const fingerprintLines = (list) => list.map((one) => `${one.sha256}  ${encodePath(one.path)}`).sort((a, b) => a.slice(66) < b.slice(66) ? -1 : 1).join("\n") + "\n";
/** The files that make the folder a bag. `hash` gives the SHA-256 of some text. */
async function seal(copy, entries, hash, made = /* @__PURE__ */ new Date()) {
	const lines = fingerprintLines;
	const payload = entries.filter((one) => one.path.startsWith("data/"));
	const tags = entries.filter((one) => !one.path.startsWith("data/"));
	const bytes = payload.reduce((sum, one) => sum + one.size, 0);
	const texts = [
		{
			path: "bagit.txt",
			text: "BagIt-Version: 1.0\nTag-File-Character-Encoding: UTF-8\n"
		},
		{
			path: "bag-info.txt",
			text: [
				`Source-Organization: ${oneLine(copy.collection.title ?? copy.site.name)}`,
				`External-Identifier: ${oneLine(copy.site.address)}`,
				`Bagging-Date: ${made.toISOString().slice(0, 10)}`,
				`Payload-Oxum: ${bytes}.${payload.length}`,
				"Bag-Software-Agent: Storywell",
				`Internal-Sender-Description: Full copy. ${rows(copy, "items").length} items. Includes restricted material.`
			].join("\n") + "\n"
		},
		{
			path: "manifest-sha256.txt",
			text: lines(payload)
		}
	];
	const sealed = [...tags, ...await Promise.all(texts.map(async (one) => ({
		path: one.path,
		sha256: await hash(one.text)
	})))];
	return [...texts, {
		path: "tagmanifest-sha256.txt",
		text: lines(sealed)
	}];
}
const oneLine = (value) => String(value ?? "").replace(/[\r\n]+/g, " ");
/** Reads a list of fingerprints. A path that would leave the folder is refused. */
function readManifest(text) {
	return text.split(/\r?\n/).filter(Boolean).map((line) => {
		const [, sha256 = "", path = ""] = /^([0-9a-f]{64})\s+\*?(.+)$/i.exec(line) ?? [];
		const plain = decodePath(path);
		return {
			path: plain,
			sha256: sha256.toLowerCase(),
			safe: Boolean(sha256) && safePath(plain)
		};
	});
}
const safePath = (path) => path !== "" && !/^([/\\]|[a-z]:)/i.test(path) && !path.split(/[/\\]/).some((part) => part === ".." || part === "." || part === "");
/** Files from an earlier copy in the same folder that the archive no longer has. */
const leftOver = (before, now) => {
	const kept = new Set(now.map((file) => file.path));
	return before.filter((one) => one.path.startsWith("data/files/") && !kept.has(one.path));
};
// src/lib/shared/copy/fetch.ts
/** Asks an archive for a copy, list by list. `get` reads one address and gives back what it says. */
async function readCopy(get, scope, onList) {
	if (scope === "public") for (;;) {
		const answer = await get("/api/export/public");
		if (!("waiting" in answer)) return answer;
	}
	const { lists, ...copy } = await get("/api/export/start");
	for (const list of lists) {
		onList?.(list);
		const rows = [];
		for (let after = -1; after !== null;) {
			const page = await get(`/api/export/part?list=${list}&after=${after}`);
			rows.push(...page.rows);
			after = page.next;
		}
		copy[list] = rows;
	}
	return copy;
}
// tools/storywell.ts
const USAGE = `node storywell.mjs export --from URL --key KEY --to FOLDER
node storywell.mjs export --from URL --key KEY --to FOLDER --public yes
node storywell.mjs verify FOLDER`;
function args(list) {
	const options = {};
	for (let i = 0; i < list.length; i++) if (list[i].startsWith("--")) options[list[i].slice(2)] = list[++i] ?? "";
	return options;
}
async function hashFile(path) {
	const hash = createHash("sha256");
	await pipeline(createReadStream(path), hash);
	return hash.digest("hex");
}
const hashText = (text) => createHash("sha256").update(text).digest("hex");
const sizeOf = async (path) => (await stat(path).catch(() => null))?.size ?? null;
async function exportArchive({ from, key, to, public: open }) {
	if (!from || !key || !to) {
		console.error(`Usage: ${USAGE}`);
		process.exit(2);
	}
	const scope = open ? "public" : "everything";
	const origin = from.replace(/\/$/, "");
	const headers = { Authorization: `Bearer ${key}` };
	const get = async (path) => {
		const response = await fetch(origin + path, { headers });
		if (!response.ok) throw new Error(`The archive said no (${response.status}). The key may have expired.`);
		return response.json();
	};
	console.log(`Reading the catalog from ${origin}`);
	const copy = await readCopy(get, scope);
	const files = planFiles(copy);
	const listed = (name) => readFile(join(to, name), "utf8").catch(() => null);
	const lists = {
		bag: await listed("manifest-sha256.txt"),
		visitors: await listed(VISITOR_LIST)
	};
	const wrong = wrongFolder(scope, {
		bag: lists.bag !== null,
		visitorList: lists.visitors !== null
	});
	if (wrong) throw new Error(wrong);
	const before = readManifest((scope === "public" ? lists.visitors : lists.bag) ?? "").filter((one) => one.safe);
	if (scope === "public") {
		await mkdir(to, { recursive: true });
		await writeFile(join(to, VISITOR_LIST), visitorList([...before, ...files.filter((file) => safePath(file.path)).map((file) => ({
			path: file.path,
			sha256: String(file.sha256)
		}))]));
	}
	const known = new Map(before.map((one) => [one.path, one.sha256]));
	const have = /* @__PURE__ */ new Map();
	const entries = [];
	let fetched = 0;
	for (const [index, file] of files.entries()) {
		const sha256 = String(file.sha256);
		if (!/^[0-9a-f]{64}$/.test(sha256)) throw new Error("The archive sent a file name that is not a fingerprint.");
		if (!safePath(file.path)) throw new Error("The archive sent a file name that would leave the folder.");
		const path = join(to, file.path);
		await mkdir(dirname(path), { recursive: true });
		const size = await sizeOf(path);
		if (size === null || size !== Number(file.size) || await hashFile(path) !== sha256) {
			const old = join(to, "data", "files", sha256.slice(0, 2), `${sha256}.${EXTENSIONS[String(file.mime)] ?? /\.([a-z0-9]{1,8})$/i.exec(String(file.name))?.[1].toLowerCase() ?? "bin"}`);
			const same = have.get(sha256);
			if (same) copyFileSync(same, path);
			else if (await sizeOf(old) === Number(file.size) && await hashFile(old) === sha256) await rename(old, path);
			else {
				await download(`${origin}/api/export/file/${sha256}`, headers, path, sha256);
				fetched++;
			}
		}
		have.set(sha256, path);
		entries.push({
			path: file.path,
			sha256,
			size: Number(file.size)
		});
		process.stdout.write(`\r${index + 1} of ${files.length} files checked`);
	}
	if (files.length) process.stdout.write("\n");
	const texts = planTexts(copy, files, await readFonts(copy, (path) => fetch(new URL(path, from))));
	const gone = [];
	for (const one of scope === "everything" ? leftOver(before, files) : []) {
		const size = await sizeOf(join(to, one.path));
		if (size !== null) gone.push({
			...one,
			size
		});
	}
	if (gone.length) {
		texts.push({
			path: "data/catalog/left-over-files.csv",
			text: csv(["file", "sha256"], gone.map((one) => [one.path, one.sha256]))
		});
		entries.push(...gone);
	}
	for (const one of texts) {
		await mkdir(dirname(join(to, one.path)), { recursive: true });
		await writeFile(join(to, one.path), one.text);
		entries.push({
			path: one.path,
			sha256: hashText(one.text),
			size: Buffer.byteLength(one.text)
		});
	}
	if (scope === "everything") {
		for (const [path] of known) if (!path.startsWith("data/files/") && !entries.some((one) => one.path === path)) await rm(join(to, path), { force: true });
		for (const one of await seal(copy, entries, hashText)) await writeFile(join(to, one.path), one.text);
	}
	let removed = 0;
	if (scope === "public") {
		for (const one of before) {
			if (one.path === "list-of-files.txt" || entries.some((entry) => entry.path === one.path) || await sizeOf(join(to, one.path)) === null) continue;
			await rm(join(to, one.path));
			await rmdir(dirname(join(to, one.path))).catch(() => {});
			removed++;
		}
		await writeFile(join(to, VISITOR_LIST), visitorList(entries));
	}
	console.log(`Saved ${copy.items.length} items and ${files.length} files to ${to}. ${fetched} files were new. Every file matched its fingerprint.`);
	if (gone.length) console.log(`${gone.length} files here are no longer in the archive. They were left alone, and are listed in data/catalog/left-over-files.csv.`);
	if (removed) console.log(`${removed} files were taken out, because visitors can no longer see them or they are no longer needed.`);
	if (scope === "public") console.log(`Open ${join(to, "index.html")} to see it, or upload the folder to any web host. If an older one is there, delete that one first.`);
	else console.log(`Open ${join(to, "START-HERE.html")} to read it. This copy includes restricted material. Keep it somewhere safe.`);
}
async function download(url, headers, path, sha256) {
	const result = await fetch(url, { headers });
	if (!result.ok || !result.body) throw new Error(`Could not fetch ${sha256} (${result.status}).`);
	const hash = createHash("sha256");
	const temporary = `${path}.part`;
	await pipeline(Readable.fromWeb(result.body), new Transform({ transform(chunk, _encoding, callback) {
		hash.update(chunk);
		callback(null, chunk);
	} }), createWriteStream(temporary));
	if (hash.digest("hex") !== sha256) {
		await rm(temporary);
		throw new Error(`File ${sha256} arrived damaged. Run the export again.`);
	}
	await rename(temporary, path);
}
async function verifyArchive(folder) {
	if (!folder) {
		console.error("Usage: node storywell.mjs verify FOLDER");
		process.exit(2);
	}
	let failures = 0;
	let checked = 0;
	for (const name of ["manifest-sha256.txt", "tagmanifest-sha256.txt"]) for (const one of readManifest(await readFile(join(folder, name), "utf8"))) {
		if (!one.safe) {
			failures++;
			console.error(`REFUSED ${one.path}`);
			continue;
		}
		const actual = await hashFile(join(folder, one.path)).catch(() => null);
		checked++;
		if (actual !== one.sha256) {
			failures++;
			console.error(`${actual ? "CHANGED" : "MISSING"} ${one.path}`);
		}
	}
	if (failures) {
		console.error(`${failures} of ${checked} files failed.`);
		process.exit(1);
	}
	console.log(`All ${checked} files are intact.`);
}
const [command, ...rest] = process.argv.slice(2);
const actions = {
	export: () => exportArchive(args(rest)),
	verify: () => verifyArchive(rest[0])
};
if (!Object.hasOwn(actions, command ?? "")) {
	console.log(USAGE);
	process.exit(command ? 2 : 0);
}
actions[command]().catch((error) => {
	console.error(error.message);
	process.exit(1);
});
export {};
