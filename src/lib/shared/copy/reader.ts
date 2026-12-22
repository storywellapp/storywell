import type { Room } from './room.ts';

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
			item.links.length ? [el('h2', {}, 'Goes with'), el('ul', { class: 'plain' }, item.links.map(function (one) { var other = byNumber.get(one.number); return other ? el('li', {}, one.label + ': ', link(one.number, other.title)) : null; }))] : null,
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
		guide: function () {
			return [
				el('h1', {}, 'Guide to ' + room.collection.title),
				el('table', {}, el('tbody', {}, room.guide.parts.map(function (one) { return el('tr', {}, el('th', { scope: 'row' }, one[0]), el('td', {}, one[1])); }))),
				room.guide.series.map(function (one) { return [el('h2', {}, one.name), one.under ? el('p', { class: 'small' }, one.under) : null, text(one.about), numbers(one.items)]; })
			];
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

	var LINKS = [['', 'Items', true], ['guide', 'Guide', room.guide], ['exhibits', 'Exhibits', room.exhibits.length], ['stories', 'Stories', room.stories.length], ['tours', 'Tours', room.tours.length], ['places', 'Places', room.places.length], ['people', 'People', room.people.length], ['findings', 'Findings', room.findings.length], ['about', 'About this copy', true]].filter(function (one) { return one[2]; });
	var nav = document.querySelector('nav');
	document.querySelector('.top strong').append(el('a', { href: '#/' }, room.archive.name));

	function draw(first) {
		var path = decodeURIComponent(location.hash.replace(/^#\/?/, '')).split('/');
		var page = path[0] === 'item' ? itemPage(path.slice(1).join('/'))
			: path[1] && ['exhibits', 'stories', 'tours'].includes(path[0]) ? piecePage(path[0], path[1])
			: path[0] === 'exhibits' ? listPage('exhibits', 'Exhibits') : path[0] === 'stories' ? listPage('stories', 'Stories') : path[0] === 'tours' ? listPage('tours', 'Tours')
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

const escape = (value: string) => value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');

/** `data` is the way from this page to archive.js. */
export const readerPage = (title: string, data: string): string => `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escape(title)}</title>
<style>${STYLE}</style>
</head>
<body>
<header><div class="top"><strong></strong><nav aria-label="Main"></nav></div></header>
<main tabindex="-1"><noscript><p>This page needs JavaScript, which most browsers have turned on. You can also open the folders beside it: “files” holds every file, and “catalog” holds the descriptions as spreadsheets.</p></noscript></main>
<footer><p class="small">Kept with Storywell, free software for community archives. This page works without the internet.</p></footer>
<script src="${data}"></script>
<script>${SCRIPT}</script>
</body>
</html>
`;

/** archive.js: the data, in a script so that it loads from a folder as well as from a website. */
export const readerData = (room: Room): string => `window.STORYWELL = ${JSON.stringify(room).replaceAll('<', '\\u003c').replaceAll('\u2028', '\\u2028').replaceAll('\u2029', '\\u2029')};\n`;
