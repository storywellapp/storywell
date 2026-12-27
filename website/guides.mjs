// The guides on the website are the files in docs/, so there is one copy of each.
// This turns their Markdown into pages, with links that stay on the website.

import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { inline, plain, slug } from '../src/lib/shared/markdown.ts';
import { SOURCE_URL } from '../src/lib/shared/product.ts';

const DOCS = join(dirname(fileURLToPath(import.meta.url)), '..', 'docs');
const esc = (value) => String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');

/** Heading of the group, then file name and one line on what it is for. */
const GROUPS = [
	['Set it up', [
		['for-organizations', 'Who should hold the accounts, each step, and what it costs. Start here.'],
		['install', 'The same steps in short form, with the technical details.'],
		['self-hosting', 'On a server or a computer of your own, without Cloudflare.'],
		['with-an-ai-helper', 'Messages to paste into Claude Code, Codex or a similar tool.']
	]],
	['Use it', [
		['stewards-guide', 'Everything in the Desk, from the first photograph to a published exhibit.'],
		['importing', 'From a spreadsheet, PastPerfect or another program, with the scans.'],
		['material-you-do-not-own', 'Permission, copyright in short, and what to do when somebody asks to use yours.'],
		['helpers', 'Reading handwriting and drafting descriptions, and how to check them.'],
		['embedding', 'In WordPress, Squarespace, Wix and others.']
	]],
	['Look after it', [
		['never-lose-it', 'Copies, keys on paper, and what to do when the person who set it up has gone.'],
		['standards', 'Dublin Core, EAD, IIIF, OAI-PMH, BagIt and rights statements.'],
		['how-it-works', 'The life of an item, an interview and a place, and why it works this way.']
	]]
];

const read = (name) => readFileSync(join(DOCS, `${name}.md`), 'utf8');
const present = GROUPS.map(([heading, list]) => [heading, list.filter(([name]) => existsSync(join(DOCS, `${name}.md`)))]);
export const GUIDES = present.flatMap(([, list]) => list.map(([name, line]) => ({ name, line, title: plain(inline(/^# (.+)$/m.exec(read(name))[1])) })));
const names = new Set(GUIDES.map((guide) => guide.name));

/** A link in docs/ points to a neighbor. Here it points to a page of the website, or to GitHub. */
function address(href) {
	if (/^(https?:|mailto:|#)/.test(href)) return href;
	const [path, part] = href.split('#');
	const name = /^(?:\.\/)?([\w-]+)\.md$/.exec(path)?.[1];
	const to = names.has(name) ? `/guides/${name}` : `${SOURCE_URL}/blob/main/${path.startsWith('../') ? path.slice(3) : `docs/${path}`}`;
	return part ? `${to}#${part}` : to;
}

const words = (nodes) =>
	nodes
		.map((node) => {
			if (node.t === 'text') return esc(node.v);
			if (node.t === 'code') return `<code>${esc(node.v)}</code>`;
			if (node.t === 'em') return `<em>${words(node.c)}</em>`;
			if (node.t === 'strong') return `<strong>${words(node.c)}</strong>`;
			return node.href ? `<a href="${esc(node.href)}">${words(node.c)}</a>` : words(node.c);
		})
		.join('');
const line = (text) => words(inline(text));

const ITEM = /^(\s*)([-*]|\d+\.)\s+(.*)$/;
function blocks(lines, heads) {
	let html = '';
	let i = 0;
	while (i < lines.length) {
		const now = lines[i];
		let found;
		if (!now.trim()) i++;
		else if (now.trimStart().startsWith('```')) {
			const inset = now.length - now.trimStart().length;
			const body = [];
			for (i++; i < lines.length && !lines[i].trimStart().startsWith('```'); i++) body.push(lines[i].slice(inset));
			i++;
			html += `<pre tabindex="0"><code>${esc(body.join('\n'))}</code></pre>`;
		} else if ((found = /^(#{1,4})\s+(.+)$/.exec(now))) {
			const id = slug(plain(inline(found[2])));
			const level = found[1].length;
			if (level === 2) heads.push([id, line(found[2])]);
			html += `<h${level}${level > 1 ? ` id="${id}"` : ''}>${line(found[2])}</h${level}>`;
			i++;
		} else if (now.startsWith('|') && /^\|[\s:|-]+$/.test(lines[i + 1] ?? '')) {
			const cells = (row) => row.trim().replace(/^\||\|$/g, '').split('|').map((cell) => line(cell.trim()));
			const head = cells(now);
			let rows = '';
			for (i += 2; i < lines.length && lines[i].startsWith('|'); i++) rows += `<tr>${cells(lines[i]).map((cell) => `<td>${cell}</td>`).join('')}</tr>`;
			html += `<div class="table" tabindex="0"><table>${head.some(Boolean) ? `<thead><tr>${head.map((cell) => (cell ? `<th>${cell}</th>` : '<td></td>')).join('')}</tr></thead>` : ''}<tbody>${rows}</tbody></table></div>`;
		} else if (now.startsWith('>')) {
			const body = [];
			while (i < lines.length && lines[i].startsWith('>')) body.push(lines[i++].replace(/^>\s?/, ''));
			html += `<blockquote>${blocks(body, [])}</blockquote>`;
		} else if ((found = ITEM.exec(now))) {
			const inset = found[1].length;
			const ordered = /\d/.test(found[2]);
			const start = ordered ? parseInt(found[2], 10) : 1;
			const items = [];
			// An item goes on through the lines set further in than its mark.
			while (i < lines.length) {
				const next = ITEM.exec(lines[i]);
				if (next && next[1].length === inset && /\d/.test(next[2]) === ordered) items.push([next[3]]);
				else if (!lines[i].trim() || lines[i].search(/\S/) > inset) items.at(-1).push(lines[i]);
				else break;
				i++;
			}
			const inside = (parts) => {
				const depth = Math.min(...parts.slice(1).filter((part) => part.trim()).map((part) => part.search(/\S/)), 99);
				const rest = parts.slice(1).map((part) => part.slice(Math.min(depth, part.length)));
				let own = parts[0];
				while (rest.length && rest[0].trim() && !ITEM.test(rest[0]) && !rest[0].startsWith('```')) own += ` ${rest.shift().trim()}`;
				return `<li>${line(own)}${rest.some((part) => part.trim()) ? blocks(rest, []) : ''}</li>`;
			};
			html += ordered ? `<ol${start > 1 ? ` start="${start}"` : ''}>${items.map(inside).join('')}</ol>` : `<ul>${items.map(inside).join('')}</ul>`;
		} else {
			const body = [];
			while (i < lines.length && lines[i].trim() && !/^(#{1,4}\s|>|```|\|)/.test(lines[i]) && !(body.length && ITEM.test(lines[i]))) body.push(lines[i++].trim());
			html += `<p>${line(body.join(' '))}</p>`;
		}
	}
	return html;
}

/** Pictures in the guides are for GitHub. Links are put right before the words are read. */
function page(name) {
	const source = read(name).replace(/^!\[.*$/gm, '').replace(/\]\(([^)\s]+)\)/g, (_, href) => `](${address(href)})`);
	const heads = [];
	return { html: blocks(source.split('\n'), heads), heads };
}

const aside = (current) => `<nav class="shelfmarks" aria-label="Guides"><p><a href="/guides">All guides</a></p>${present.map(([heading, list]) => `<h2>${heading}</h2><ul>${list.map(([name]) => `<li><a href="/guides/${name}"${name === current ? ' aria-current="page"' : ''}>${esc(GUIDES.find((guide) => guide.name === name).title)}</a></li>`).join('')}</ul>`).join('')}</nav>`;

export function guidePage({ name }) {
	const { html, heads } = page(name);
	const contents = heads.length > 3 ? `<details class="contents"${heads.length < 14 ? ' open' : ''}><summary>On this page</summary><ul>${heads.map(([id, text]) => `<li><a href="#${id}">${text}</a></li>`).join('')}</ul></details>` : '';
	return `<div class="in guide">${aside(name)}<article>${html.replace('</h1>', `</h1>${contents}`)}<p class="source">This guide is a file in the program, so you can suggest a change. <a href="${SOURCE_URL}/blob/main/docs/${name}.md">See it on GitHub</a>.</p></article></div>`;
}

export const guidesIndex = () => `<div class="in guide-index"><h1>Guides</h1><p class="lead">How to set up, use and look after an archive, in plain words. If something is not clear, that is our mistake: <a href="mailto:hello@storywell.app">tell us</a>.</p>
<div class="groups">${present.map(([heading, list]) => `<section><h2>${heading}</h2><ul>${list.map(([name, says]) => `<li><a href="/guides/${name}">${esc(GUIDES.find((guide) => guide.name === name).title)}</a><p>${says}</p></li>`).join('')}</ul></section>`).join('')}</div>
<p class="source">If you write software: <a href="${SOURCE_URL}/blob/main/docs/architecture.md">how the program is built</a>, <a href="${SOURCE_URL}/blob/main/docs/threat-model.md">what it protects against</a>, <a href="${SOURCE_URL}/blob/main/CONTRIBUTING.md">how to help</a>, and <a href="${SOURCE_URL}">all of the code</a>.</p></div>`;
