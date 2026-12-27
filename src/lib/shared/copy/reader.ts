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

const escape = (value: string) => value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');

/** `folder` is the way from this page to the folder that holds archive.js and look.css. */
export const readerPage = (title: string, folder: string): string => `<!doctype html>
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
<script src="${folder}archive.js"></script>
<script>${SCRIPT}</script>
</body>
</html>
`;

/** archive.js: the data, in a script so that it loads from a folder as well as from a website. */
export const readerData = (room: Room): string => `window.STORYWELL = ${JSON.stringify(room).replaceAll('<', '\\u003c').replaceAll('\u2028', '\\u2028').replaceAll('\u2029', '\\u2029')};\n`;
