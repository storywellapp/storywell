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
import { mkdir, readFile, rename, rm, stat, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { Readable, Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
// src/lib/shared/copy/tables.ts
const own = (name) => `${name} WHERE ${name}.collection_id = ?1`;
const under = (name, column, parent) => `${name} JOIN ${parent} ON ${parent}.id = ${name}.${column} WHERE ${parent}.collection_id = ?1`;
const underFile = (name) => `${name} JOIN blob ON blob.sha256 = ${name}.sha256 JOIN file ON file.id = ${name}.file_id JOIN item ON item.id = file.item_id WHERE item.collection_id = ?1`;
own("circle"), own("agreement"), own("field"), own("import_batch"), own("deposit"), own("item"), under("item_circle", "item_id", "item"), under("item_subject", "item_id", "item"), under("item_field", "item_id", "item"), own("harvested"), underFile("access_copy"), underFile("rendition"), under("passage", "item_id", "item"), under("cue", "item_id", "item"), under("voice", "item_id", "item"), own("finding"), under("evidence", "finding_id", "finding"), own("person"), under("person_name", "person_id", "person"), under("mention", "person_id", "person"), own("place"), under("item_place", "place_id", "place"), own("story"), under("story_block", "story_id", "story"), own("tour"), under("tour_stop", "tour_id", "tour"), own("exhibit"), under("exhibit_block", "exhibit_id", "exhibit"), own("marker"), own("request"), own("safekeeping_copy"), own("event"), own("earlier_event");
const rows = (copy, key) => Array.isArray(copy[key]) ? copy[key] : [];
/**
* Every stored file in a copy, in one list: the originals and small pictures,
* then the copies made for visitors and the web, then signed consent forms.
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
		}))
	];
}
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
	["textile", "Textile or clothing"],
	["other", "Other"]
];
const kindLabel = (kind) => KINDS.find(([value]) => value === kind)?.[1] ?? "Item";
/** Standard labels from RightsStatements.org. */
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
const rightsLabel = (code) => RIGHTS.find(([value]) => value === code)?.[1] ?? "Copyright not evaluated";
const rightsUri = (code) => `http://rightsstatements.org/vocab/${RIGHTS.some(([v]) => v === code) ? code : "CNE"}/1.0/`;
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
	consent: "consent/"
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
		const folder = `files/${itemFolder(byId.get(file.item_id))}/${FOLDERS[String(file.role)] ?? "other files/"}`;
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
const day = (at) => typeof at === "number" ? new Date(at).toISOString().slice(0, 10) : "";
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
					day(item.sealed_until),
					day(item.created_at),
					day(item.updated_at)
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
:root{--paper:#faf7f0;--ink:#1f1b16;--soft:#5d554a;--line:#d9d1c1;--wash:#f0eadd;color-scheme:light}
@media (prefers-color-scheme:dark){:root{--paper:#1b1814;--ink:#f1ebdf;--soft:#b5ab9b;--line:#423b31;--wash:#28231d;color-scheme:dark}}
*{box-sizing:border-box}
body{margin:0;background:var(--paper);color:var(--ink);font:1.05rem/1.6 Georgia,"Iowan Old Style","Times New Roman",serif}
a{color:inherit;text-underline-offset:.18em;text-decoration-thickness:1px}
a:hover{text-decoration-thickness:2px}
:focus-visible{outline:3px solid var(--accent);outline-offset:2px}
header,main,footer{max-width:72rem;margin:0 auto;padding:0 1.25rem}
header{padding-top:1.5rem}
.top{display:flex;flex-wrap:wrap;gap:.25rem 1.5rem;align-items:baseline;border-bottom:1px solid var(--line);padding-bottom:.9rem}
.top strong{font-size:1.25rem;font-weight:400;margin-right:auto}
.top strong a{text-decoration:none}
nav{display:flex;flex-wrap:wrap;gap:.25rem 1.1rem;font:1rem/1.6 system-ui,sans-serif}
nav a{text-decoration:none;padding:.35rem 0}
nav a[aria-current]{box-shadow:0 2px 0 var(--accent)}
main{padding-top:2rem;padding-bottom:4rem;min-height:60vh}
main:focus{outline:none}
h1{font-weight:400;font-size:clamp(1.9rem,5vw,3rem);line-height:1.15;margin:0 0 .5rem;text-wrap:balance}
h2{font-weight:400;font-size:1.6rem;line-height:1.25;margin:2.5rem 0 .75rem}
h3{font-weight:600;font-size:1.1rem;margin:1.75rem 0 .4rem}
p,.text{max-width:42rem;margin:0 0 1rem;overflow-wrap:anywhere}
.text{white-space:pre-line}
.small,.label{font:.9rem/1.5 system-ui,sans-serif;color:var(--soft)}
.closed{display:inline-block;font:.85rem/1.4 system-ui,sans-serif;background:var(--wash);border-left:3px solid var(--accent);padding:.25rem .6rem;margin:.25rem 0 1rem}
form{display:flex;flex-wrap:wrap;gap:.6rem;margin:1.25rem 0;font:1rem system-ui,sans-serif}
input,select{font:inherit;color:inherit;background:var(--paper);border:1px solid var(--soft);border-radius:3px;padding:.55rem .7rem;min-height:2.75rem}
input{flex:1 1 18rem;max-width:32rem}
button{font:1rem system-ui,sans-serif;color:var(--paper);background:var(--ink);border:0;border-radius:3px;padding:.6rem 1rem;min-height:2.75rem;cursor:pointer}
button.at{background:none;color:inherit;text-decoration:underline;padding:0 .75rem 0 0;min-height:0;font-variant-numeric:tabular-nums}
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(13rem,45%),1fr));gap:1.5rem 1.25rem;list-style:none;padding:0;margin:1.5rem 0}
.grid a{text-decoration:none;display:block}
.grid .frame{display:grid;place-items:center;aspect-ratio:4/3;background:var(--wash);margin-bottom:.5rem;overflow:hidden;text-align:center;padding:.5rem}
.grid img{max-width:100%;max-height:100%;width:100%;height:100%;object-fit:contain}
.grid b{font-weight:400;display:block;line-height:1.35}
figure{margin:0 0 1.5rem}
figure img,figure video{max-width:100%;max-height:85vh;display:block;background:var(--wash)}
figure audio{width:100%;max-width:42rem;display:block}
figcaption{font:.9rem/1.5 system-ui,sans-serif;color:var(--soft);margin-top:.4rem}
iframe{width:100%;height:80vh;border:1px solid var(--line)}
table{border-collapse:collapse;max-width:52rem;width:100%;margin:1rem 0 2rem;font-size:1rem}
th,td{text-align:left;vertical-align:top;padding:.5rem 1rem .5rem 0;border-top:1px solid var(--line);overflow-wrap:anywhere}
th{font:.9rem/1.7 system-ui,sans-serif;color:var(--soft);width:12rem}
td{white-space:pre-line}
.lines{list-style:none;padding:0;max-width:46rem}
.lines li{margin:0 0 .7rem;padding-left:4.5rem;text-indent:-4.5rem}
.lines .hidden{color:var(--soft);font-style:italic}
blockquote{margin:1.5rem 0;padding-left:1.25rem;border-left:3px solid var(--accent);font-size:1.25rem;max-width:42rem}
.plain{list-style:none;padding:0;max-width:52rem}
.plain>li{border-top:1px solid var(--line);padding:1rem 0}
footer{border-top:1px solid var(--line);padding-top:1rem;padding-bottom:3rem}
@media print{nav,form,footer button{display:none}}
@media (max-width:40rem){th,td{display:block;border:0;padding:0}th{padding-top:.7rem;border-top:1px solid var(--line);width:auto}}
`;
const SCRIPT = String.raw`
(function () {
	var room = window.STORYWELL;
	var main = document.querySelector('main');
	if (!room) {
		main.textContent = 'The file archive.js is missing. It belongs in the folder "reading room". The files and the catalog are still here to open by themselves.';
		return;
	}
	document.documentElement.style.setProperty('--accent', room.archive.accent);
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
	function text(words) { return words ? el('p', { class: 'text' }, words) : null; }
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
		var choose = el('select', { 'aria-label': 'Kind of item', oninput: function (event) { asked.kind = event.target.value; asked.shown = 60; draw(); } }, el('option', { value: '' }, 'Every kind'), kinds.map(function (kind) { return el('option', { value: kind, selected: kind === asked.kind }, kind); }));
		draw();
		return [el('h1', {}, room.collection.title), text(room.collection.summary), el('form', { role: 'search', onsubmit: function (event) { event.preventDefault(); } }, search, kinds.length > 1 ? choose : null), status, results];
	}

	function shownFile(item, file) {
		var open = el('a', { href: to(file.path) }, 'Open the file');
		var caption = el('figcaption', {}, [file.what, file.name, size(file.size)].join(' · '), '. ', open);
		if (file.kind === 'image' && file.show) return el('figure', {}, el('img', { src: to(file.show), alt: item.alt, loading: 'lazy' }), caption);
		if (file.kind === 'audio' || file.kind === 'video') return el('figure', {}, el(file.kind, { controls: true, preload: 'metadata', src: to(file.path) }), caption);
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
				if (line.hidden && !line.text) return el('li', { class: 'hidden' }, line.time + '  A part kept private');
				return el('li', {}, el('button', { type: 'button', class: 'at', onclick: function () {
					var player = files.querySelector('audio, video');
					if (player) { player.currentTime = line.at; player.play(); }
				} }, line.time), line.hidden ? el('span', { class: 'small' }, '(kept private) ') : null, line.who ? el('b', {}, line.who + ': ') : null, line.text);
			}))]
			: null;
		var pages = item.pages.length
			? [el('h2', {}, 'What it says'), item.draft && !item.lines.length ? closed('Read by software. Nobody had checked it when this copy was made.') : null, item.pages.map(function (page) { return [el('h3', {}, page.label), text(page.text)]; })]
			: null;
		var before = room.items[at - 1];
		var after = room.items[at + 1];
		return [
			el('p', { class: 'label' }, item.kind), el('h1', {}, item.title), closed(item.closed), text(item.summary), files, text(item.description),
			el('table', {}, el('tbody', {}, item.facts.map(function (fact) { return el('tr', {}, el('th', { scope: 'row' }, fact[0]), el('td', {}, fact[1])); }))),
			lines, pages,
			el('p', { class: 'small' }, before ? ['Before: ', link(before.number, before.title), '. '] : null, after ? ['Next: ', link(after.number, after.title)] : null)
		];
	}

	function part(one) {
		if (one.kind === 'heading') return el('h2', {}, one.text);
		if (one.kind === 'text') return text(one.text);
		if (one.kind === 'quote') return el('blockquote', {}, one.text, el('p', { class: 'small' }, [one.by, one.item && byNumber.has(one.item) ? link(one.item) : null].filter(Boolean).flatMap(function (thing, i) { return i ? [', ', thing] : [thing]; })));
		if (one.kind === 'items') return [one.title ? el('h3', {}, one.title) : null, text(one.text), cards(one.items)];
		return [one.title ? el('h3', {}, one.title) : null, text(one.text), one.places.length ? el('ul', { class: 'plain' }, one.places.map(function (place) { return el('li', {}, place.name, place.at ? el('span', { class: 'small' }, ' (' + place.at + ')') : null, place.caption ? '. ' + place.caption : null); })) : null];
	}
	function piecePage(kind, at) {
		var piece = room[kind][Number(at)];
		if (!piece) return missing();
		return [el('h1', {}, piece.title), piece.under ? el('p', { class: 'label' }, piece.under) : null, closed(piece.closed), text(piece.summary), piece.parts.map(part), piece.credits ? [el('h2', {}, 'Credits'), text(piece.credits)] : null];
	}
	function listPage(kind, title) {
		return [el('h1', {}, title), el('ul', { class: 'plain' }, room[kind].map(function (piece, at) { return el('li', {}, el('a', { href: '#/' + kind + '/' + at }, piece.title), piece.under ? el('span', { class: 'small' }, ' ' + piece.under) : null, text(piece.summary), closed(piece.closed)); }))];
	}
	function numbers(list) { return list.length ? el('p', { class: 'small' }, list.flatMap(function (number, i) { return i ? [', ', link(number)] : [link(number)]; })) : null; }

	var PAGES = {
		people: function () {
			return [el('h1', {}, 'People'), el('ul', { class: 'plain' }, room.people.map(function (person) { return el('li', {}, el('b', {}, person.name), person.years ? el('span', { class: 'small' }, ' ' + person.years) : null, person.others ? el('p', { class: 'small' }, 'Also written: ' + person.others) : null, text(person.about), numbers(person.items)); }))];
		},
		places: function () {
			return [el('h1', {}, 'Places'), el('ul', { class: 'plain' }, room.places.map(function (place) { return el('li', {}, el('b', {}, place.name), place.at ? el('span', { class: 'small' }, ' ' + place.at) : null, text(place.about), numbers(place.items)); }))];
		},
		findings: function () {
			return [el('h1', {}, 'Findings'), el('ul', { class: 'plain' }, room.findings.map(function (finding) { return el('li', {}, el('p', { class: 'text' }, finding.statement), el('p', { class: 'small' }, finding.certainty), text(finding.note), finding.evidence.map(function (one) { return el('p', { class: 'small' }, one.how + ': ', byNumber.has(one.item) ? link(one.item) : one.item, one.quote ? '. “' + one.quote + '”' : null); })); }))];
		},
		about: function () {
			var day = new Date(room.made).toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' });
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

	var LINKS = [['', 'Items', true], ['exhibits', 'Exhibits', room.exhibits.length], ['stories', 'Stories', room.stories.length], ['tours', 'Tours', room.tours.length], ['places', 'Places', room.places.length], ['people', 'People', room.people.length], ['findings', 'Findings', room.findings.length], ['about', 'About this copy', true]].filter(function (one) { return one[2]; });
	var nav = document.querySelector('nav');
	document.querySelector('.top strong').append(el('a', { href: '#/' }, room.archive.name));

	function draw(first) {
		var path = decodeURIComponent(location.hash.replace(/^#\/?/, '')).split('/');
		var page = path[0] === 'item' ? itemPage(path.slice(1).join('/'))
			: path[1] && ['exhibits', 'stories', 'tours'].includes(path[0]) ? piecePage(path[0], path[1])
			: path[0] === 'exhibits' ? listPage('exhibits', 'Exhibits') : path[0] === 'stories' ? listPage('stories', 'Stories') : path[0] === 'tours' ? listPage('tours', 'Tours')
			: PAGES[path[0]] ? PAGES[path[0]]() : path[0] ? missing() : itemsPage();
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
/** `data` is the way from this page to archive.js. */
const readerPage = (title, data) => `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'self' 'unsafe-inline' file:; style-src 'unsafe-inline'; img-src 'self' file: data:; media-src 'self' file:; frame-src 'self' file:; base-uri 'none'; form-action 'none'">
<title>${escape(title)}</title>
<style>${STYLE}</style>
</head>
<body>
<header><div class="top"><strong></strong><nav aria-label="Main"></nav></div></header>
<main tabindex="-1"><noscript><p>This page needs JavaScript, which most browsers have turned on. You can also open the folders beside it: “files” holds every file, and “catalog” holds the descriptions as spreadsheets.</p></noscript></main>
<footer><p class="small">Kept with Storywell, free software for community archives. This page works without the internet.</p></footer>
<script src="${data}"><\/script>
<script>${SCRIPT}<\/script>
</body>
</html>
`;
/** archive.js: the data, in a script so that it loads from a folder as well as from a website. */
const readerData = (room) => `window.STORYWELL = ${JSON.stringify(room).replaceAll("<", "\\u003c").replaceAll("\u2028", "\\u2028").replaceAll("\u2029", "\\u2029")};\n`;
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
	const entries = group(rows(copy, "exhibit_entries"), "block_id");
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
	return {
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
		tours: rows(copy, "tours").map((tour) => piece(tour, sorted("tour_stops", "tour_id", tour.id).flatMap((stop, index) => {
			const place = placeById.get(stop.place_id);
			const heading = say(stop.title) || say(place?.name);
			const pictures = rows(copy, "tour_pictures").filter((row) => row.stop_id === stop.id).toSorted((a, b) => Number(a.sort) - Number(b.sort));
			const shown = [
				...listed(stop.item_id, ""),
				...listed(stop.voice_item_id, ""),
				...pictures.flatMap((row) => listed(row.item_id, say(row.caption)))
			];
			return [
				{
					kind: "heading",
					text: `${index + 1}. ${heading}`
				},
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
function planTexts(copy, files) {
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
			text: readerPage(title, `${top}reading%20room/archive.js`)
		},
		{
			path: `${top}reading room/archive.js`,
			text: readerData(room)
		},
		...[...catalogTexts(copy, inside), ...exhibitTexts(copy, inside)].map((one) => ({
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
/** The files that make the folder a bag. `hash` gives the SHA-256 of some text. */
async function seal(copy, entries, hash, made = /* @__PURE__ */ new Date()) {
	const lines = (list) => list.map((one) => `${one.sha256}  ${encodePath(one.path)}`).sort((a, b) => a.slice(66) < b.slice(66) ? -1 : 1).join("\n") + "\n";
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
	if (scope === "public") return get("/api/export/public");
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
	const before = readManifest(await readFile(join(to, "manifest-sha256.txt"), "utf8").catch(() => "")).filter((one) => one.safe);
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
	const texts = planTexts(copy, files);
	const gone = [];
	for (const one of leftOver(before, files)) {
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
	console.log(`Saved ${copy.items.length} items and ${files.length} files to ${to}. ${fetched} files were new. Every file matched its fingerprint.`);
	if (gone.length) console.log(`${gone.length} files here are no longer in the archive. They were left alone, and are listed in data/catalog/left-over-files.csv.`);
	if (scope === "public") console.log(`Open ${join(to, "index.html")} to see it, or upload the folder to any web host.`);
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
