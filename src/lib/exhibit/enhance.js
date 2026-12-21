// @ts-check
/**
 * What an exhibit can do beyond being read: look closely at a picture, play a
 * recording with its transcript, find the way around. Everything here is added to
 * a page that already works without it, and taken away again by the function that
 * enhance() returns.
 *
 * No imports and no outside requests, so it can be served as it is to other
 * websites. Words from the archive are only ever copied as text or as nodes that
 * are already on the page, never read as HTML.
 */

/** @typedef {() => void} Undo */

const PLAY = 'M7 4.5v15l13-7.5z';
const PAUSE = 'M6 5h4.2v14H6zM13.8 5H18v14h-4.2z';
const SVG = 'http://www.w3.org/2000/svg';
/** Said on the document when a recording starts, so that any other one stops, in any exhibit on the page. */
const STARTED = 'storywell:recording-started';

/**
 * @param {Element | ShadowRoot | Document} root an exhibit, or anything that holds exhibits
 * @returns {Undo}
 */
export function enhance(root) {
	/** @type {Undo[]} */
	const undo = [];
	const inside = /** @type {HTMLElement[]} */ ([...root.querySelectorAll('.sw-exhibit')]);
	if (root instanceof HTMLElement && root.matches('.sw-exhibit')) inside.unshift(root);
	for (const exhibit of inside) {
		if (exhibit.dataset.swReady !== undefined) continue;
		exhibit.dataset.swReady = '';
		undo.push(() => delete exhibit.dataset.swReady);
		for (const part of [shapes, rooms, strips, recordings, places, viewer]) part(exhibit, undo);
	}
	return () => {
		while (undo.length) undo.pop()?.();
	};
}

/**
 * @template {keyof HTMLElementTagNameMap} K
 * @param {K} tag
 * @param {string} [name]
 * @param {string} [text]
 * @returns {HTMLElementTagNameMap[K]}
 */
function make(tag, name = '', text = '') {
	const node = document.createElement(tag);
	if (name) node.className = name;
	if (text) node.textContent = text;
	if (node instanceof HTMLButtonElement) node.type = 'button';
	return node;
}

/**
 * @param {EventTarget} target
 * @param {string} type
 * @param {(event: any) => void} run
 * @param {Undo[]} undo
 * @param {AddEventListenerOptions} [options]
 */
function on(target, type, run, undo, options) {
	target.addEventListener(type, run, options);
	undo.push(() => target.removeEventListener(type, run, options));
}

/**
 * @param {HTMLElement} node
 * @param {Undo[]} undo
 */
const remove = (node, undo) => undo.push(() => node.remove());

/** @param {number} seconds */
function clock(seconds) {
	const total = Math.max(0, Math.floor(seconds));
	const two = (/** @type {number} */ n) => String(n).padStart(2, '0');
	const minutes = Math.floor(total / 60) % 60;
	return total >= 3600 ? `${Math.floor(total / 3600)}:${two(minutes)}:${two(total % 60)}` : `${minutes}:${two(total % 60)}`;
}

/** @param {number} value @param {number} low @param {number} high */
const within = (value, low, high) => Math.min(high, Math.max(low, value));

/**
 * Some websites refuse style attributes in HTML. Setting the same values from
 * here is allowed, so pictures keep their shapes there too.
 * @param {HTMLElement} exhibit
 */
function shapes(exhibit) {
	for (const node of /** @type {NodeListOf<HTMLElement>} */ (exhibit.querySelectorAll('[data-share], [data-sum]'))) {
		for (const name of ['share', 'shape', 'sum']) {
			const value = node.dataset[name];
			if (value && !node.style.getPropertyValue(`--sw-${name}`)) node.style.setProperty(`--sw-${name}`, value);
		}
	}
}

/**
 * The first solid color behind the exhibit, for the one strip that covers what is under it.
 * @param {Element} from
 */
function behind(from) {
	/** @type {Element | null} */
	let node = from;
	while (node) {
		const style = getComputedStyle(node);
		if (style.backgroundImage !== 'none') return '';
		if (!/^(transparent|rgba\(.*, 0\)|.*\/ 0\))$/.test(style.backgroundColor)) return style.backgroundColor;
		/** @type {Node | null} */
		const up = node.parentElement ?? /** @type {ShadowRoot} */ (node.getRootNode()).host ?? null;
		node = /** @type {Element | null} */ (up);
	}
	return 'Canvas';
}

/**
 * A list of the exhibit's parts that stays at the top while you read.
 * @param {HTMLElement} exhibit
 * @param {Undo[]} undo
 */
function rooms(exhibit, undo) {
	const list = exhibit.querySelector('.sw-rooms ol');
	const sections = /** @type {HTMLElement[]} */ ([...exhibit.querySelectorAll('.sw-room')]);
	if (!list || sections.length < 2) return;
	const shadow = exhibit.getRootNode() instanceof ShadowRoot;

	/** @param {MouseEvent} event */
	const go = (event) => {
		const link = /** @type {HTMLElement} */ (event.target).closest?.('a[href^="#"]');
		const id = link?.getAttribute('href')?.slice(1);
		const room = id && sections.find((section) => section.id === id);
		if (!room || event.metaKey || event.ctrlKey || event.shiftKey) return;
		bar.open = false;
		// A page cannot follow a link into another website's exhibit by itself.
		if (shadow) event.preventDefault();
		if (shadow) room.scrollIntoView();
		const title = /** @type {HTMLElement | null} */ (room.querySelector('.sw-room-title'));
		title?.setAttribute('tabindex', '-1');
		title?.focus({ preventScroll: true });
	};
	on(exhibit, 'click', go, undo);

	const holder = make('div', 'sw-where');
	const bar = make('details');
	const summary = make('summary');
	const title = make('span', 'sw-where-title');
	const count = make('span', 'sw-where-count');
	const copy = /** @type {HTMLElement} */ (list.cloneNode(true));
	const links = [...copy.querySelectorAll('a')];
	summary.append(title, count);
	bar.append(summary, copy);
	holder.append(bar);
	exhibit.querySelector('.sw-opening')?.after(holder);
	remove(holder, undo);

	let now = -2;
	const look = () => {
		const line = innerHeight * 0.4;
		const end = exhibit.getBoundingClientRect().bottom;
		let at = -1;
		sections.forEach((section, index) => {
			if (section.getBoundingClientRect().top < line) at = index;
		});
		if (end < line) at = -1;
		if (at === now) return;
		now = at;
		holder.classList.toggle('sw-on', at >= 0);
		if (at < 0) return void (bar.open = false);
		title.textContent = links[at]?.textContent ?? '';
		count.textContent = `Part ${at + 1} of ${sections.length}`;
		links.forEach((link, index) => (index === at ? link.setAttribute('aria-current', 'true') : link.removeAttribute('aria-current')));
	};
	const color = behind(exhibit);
	if (!color) return void holder.remove();
	holder.style.setProperty('--_behind', color);
	const watch = new IntersectionObserver(look, { rootMargin: '0px 0px -60% 0px', threshold: [0, 0.01] });
	sections.forEach((section) => watch.observe(section));
	undo.push(() => watch.disconnect());
	on(bar, 'keydown', (event) => {
		if (event.key !== 'Escape' || !bar.open) return;
		bar.open = false;
		summary.focus();
	}, undo);
}

/**
 * Buttons for a row of pictures that runs off the side.
 * @param {HTMLElement} exhibit
 * @param {Undo[]} undo
 */
function strips(exhibit, undo) {
	for (const strip of /** @type {NodeListOf<HTMLElement>} */ (exhibit.querySelectorAll('.sw-strip'))) {
		const figures = /** @type {HTMLElement[]} */ ([...strip.children].filter((node) => node.matches('.sw-figure')));
		const tools = make('div', 'sw-strip-tools');
		const back = make('button', 'sw-button', 'Previous');
		const next = make('button', 'sw-button', 'Next');
		tools.append(back, next);
		strip.after(tools);
		remove(tools, undo);
		const left = () => parseFloat(getComputedStyle(strip).scrollPaddingLeft) || 0;
		const offset = (/** @type {HTMLElement} */ figure) => figure.getBoundingClientRect().left - strip.getBoundingClientRect().left - left();
		const look = () => {
			const room = strip.scrollWidth - strip.clientWidth;
			tools.hidden = room < 4;
			back.disabled = strip.scrollLeft < 4;
			next.disabled = strip.scrollLeft > room - 4;
		};
		const move = (/** @type {1 | -1} */ way) => {
			const target = way > 0 ? figures.find((figure) => offset(figure) > 8) : figures.findLast((figure) => offset(figure) < -8);
			if (!target) return;
			const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
			strip.scrollBy({ left: offset(target), behavior: calm ? 'auto' : 'smooth' });
		};
		on(back, 'click', () => move(-1), undo);
		on(next, 'click', () => move(1), undo);
		on(strip, 'scroll', look, undo, { passive: true });
		const watch = new ResizeObserver(look);
		watch.observe(strip);
		undo.push(() => watch.disconnect());
	}
}

/**
 * One control for a recording: play, where you are, and its transcript. It plays
 * only the part the curator chose.
 * @param {HTMLElement} exhibit
 * @param {Undo[]} undo
 */
function recordings(exhibit, undo) {
	for (const player of /** @type {NodeListOf<HTMLElement>} */ (exhibit.querySelectorAll('.sw-player'))) {
		const media = /** @type {HTMLMediaElement | null} */ (player.querySelector('.sw-media'));
		if (!media) continue;
		const start = Number(player.dataset.start) || 0;
		const until = Number(player.dataset.end) || 0;
		const name = player.dataset.name || 'the recording';
		const list = /** @type {HTMLElement | null} */ (player.querySelector('.sw-lines'));
		const lines = /** @type {HTMLElement[]} */ ([...player.querySelectorAll('.sw-line')]).map((node) => ({
			node,
			at: Number(node.dataset.at),
			until: Number(node.dataset.until),
			mark: make('span', 'sw-breath')
		}));
		const end = () => until || (Number.isFinite(media.duration) && media.duration) || lines.at(-1)?.until || start + 1;

		const deck = make('div', 'sw-deck');
		const play = make('button', 'sw-play');
		const icon = document.createElementNS(SVG, 'svg');
		const shape = document.createElementNS(SVG, 'path');
		icon.setAttribute('viewBox', '0 0 24 24');
		icon.setAttribute('aria-hidden', 'true');
		icon.append(shape);
		play.append(icon);
		const track = make('div', 'sw-track');
		const fill = make('span', 'sw-fill');
		const seek = make('input', 'sw-seek');
		seek.type = 'range';
		seek.min = '0';
		seek.step = '0.1';
		seek.setAttribute('aria-label', `Position in ${name}`);
		if (lines.length < 400) track.append(...lines.map((line) => line.mark));
		track.append(fill, seek);
		const foot = make('div', 'sw-deck-foot');
		const time = make('span');
		const buttons = make('span');
		const again = make('button', 'sw-quiet', 'Back 10 seconds');
		buttons.append(again);
		foot.append(time, buttons);
		deck.append(play, track, foot);
		if (media instanceof HTMLVideoElement && media.requestFullscreen) {
			const full = make('button', 'sw-quiet', 'Fill the screen');
			on(full, 'click', () => void media.requestFullscreen().catch(() => {}), undo);
			buttons.append(full);
		}
		media.after(deck);
		media.removeAttribute('controls');
		player.classList.add('sw-ready');
		undo.push(() => {
			media.pause();
			media.setAttribute('controls', '');
			player.classList.remove('sw-ready', 'sw-started');
			deck.remove();
		});

		let lit = -1;
		let scrolled = 0;
		const measure = () => {
			const long = end() - start;
			seek.max = String(long);
			for (const { mark, at, until: stop } of lines) {
				mark.style.left = `${within(((at - start) / long) * 100, 0, 100)}%`;
				mark.style.width = `${within(((stop - at) / long) * 100, 0, 100)}%`;
			}
			show();
		};
		const show = () => {
			const long = end() - start;
			const now = within(media.currentTime - start, 0, long);
			const words = `${clock(now)} of ${clock(long)}`;
			seek.value = String(now);
			seek.setAttribute('aria-valuetext', words);
			fill.style.width = `${(now / long) * 100}%`;
			time.textContent = words;
			shape.setAttribute('d', media.paused ? PLAY : PAUSE);
			play.setAttribute('aria-label', media.paused ? `Play ${name}` : 'Pause');
			const at = lines.findLastIndex((line) => line.at <= media.currentTime + 0.05);
			lines.forEach((line) => line.mark.classList.toggle('sw-past', line.at < media.currentTime - 0.05));
			if (at === lit || !player.classList.contains('sw-started')) return;
			lines[lit]?.node.classList.remove('sw-lit');
			lines[lit]?.node.removeAttribute('aria-current');
			lit = at;
			const row = lines[at]?.node;
			if (!row || !list) return;
			row.classList.add('sw-lit');
			row.setAttribute('aria-current', 'true');
			// Follow the voice inside a long transcript, unless the reader is looking elsewhere in it.
			const hidden = row.offsetTop < list.scrollTop || row.offsetTop + row.offsetHeight > list.scrollTop + list.clientHeight;
			if (hidden && Date.now() - scrolled > 4000) list.scrollTop = row.offsetTop - list.clientHeight / 3;
		};
		const begin = () => {
			if (media.currentTime < start - 0.3 || media.currentTime >= end() - 0.15) media.currentTime = start;
			player.classList.add('sw-started');
			media.play().catch(() => show());
		};
		const to = (/** @type {number} */ seconds) => {
			media.currentTime = within(seconds, start, end() - 0.2);
			player.classList.add('sw-started');
			show();
		};
		on(play, 'click', () => (media.paused ? begin() : media.pause()), undo);
		on(seek, 'input', () => to(start + Number(seek.value)), undo);
		on(again, 'click', () => to(media.currentTime - 10), undo);
		if (media instanceof HTMLVideoElement) on(media, 'click', () => play.click(), undo);
		on(media, 'loadedmetadata', measure, undo);
		on(media, 'durationchange', measure, undo);
		on(media, 'seeked', show, undo);
		on(media, 'pause', show, undo);
		on(media, 'play', () => {
			document.dispatchEvent(new CustomEvent(STARTED, { detail: media }));
			player.classList.add('sw-started');
			show();
		}, undo);
		on(media, 'timeupdate', () => {
			if (until && media.currentTime >= until && !media.paused) {
				media.pause();
				media.currentTime = until;
			}
			show();
		}, undo);
		on(document, STARTED, (event) => {
			if (event.detail !== media) media.pause();
		}, undo);

		if (list) on(list, 'wheel', () => (scrolled = Date.now()), undo, { passive: true });
		if (list) on(list, 'touchmove', () => (scrolled = Date.now()), undo, { passive: true });
		for (const { node, at } of lines) {
			const stamp = node.querySelector('.sw-at');
			if (stamp) {
				const button = make('button', 'sw-at', stamp.textContent ?? '');
				button.setAttribute('aria-label', `Play from ${stamp.textContent}`);
				stamp.replaceWith(button);
				undo.push(() => button.replaceWith(stamp));
			}
			on(node, 'click', () => {
				if (String(getSelection() ?? '')) return;
				to(at);
				begin();
			}, undo);
			undo.push(() => node.classList.remove('sw-lit'));
		}
		measure();
	}
}

/**
 * A place on the map and its entry in the list light up together.
 * @param {HTMLElement} exhibit
 * @param {Undo[]} undo
 */
function places(exhibit, undo) {
	for (const map of exhibit.querySelectorAll('.sw-places-body')) {
		const all = [...map.querySelectorAll('[data-place]')];
		const id = (/** @type {Element} */ node) => node.getAttribute('data-place');
		const light = (/** @type {Element | null} */ chosen) => all.forEach((node) => node.classList.toggle('sw-on', chosen !== null && id(node) === id(chosen)));
		for (const node of all) {
			on(node, 'pointerenter', () => light(node), undo);
			on(node, 'pointerleave', () => light(null), undo);
			on(node, 'focusin', () => light(node), undo);
			on(node, 'focusout', () => light(null), undo);
			if (!node.matches('.sw-spot')) continue;
			on(node, 'click', (event) => {
				if (event.metaKey || event.ctrlKey || event.shiftKey) return;
				event.preventDefault();
				const entry = all.find((other) => other !== node && id(other) === id(node));
				entry?.scrollIntoView({ block: 'nearest' });
				/** @type {HTMLElement | null | undefined} */ (entry?.querySelector('a'))?.focus({ preventScroll: true });
			}, undo);
		}
		undo.push(() => light(null));
	}
}

/**
 * Looking closely at a picture, with its label beside it, and moving to the next
 * one on the same wall.
 * @param {HTMLElement} exhibit
 * @param {Undo[]} undo
 */
function viewer(exhibit, undo) {
	const pictures = /** @type {HTMLAnchorElement[]} */ ([...exhibit.querySelectorAll('.sw-picture')]);
	if (!pictures.length || !('showModal' in HTMLDialogElement.prototype)) return;

	const dialog = make('dialog', 'sw-viewer');
	const frame = make('div', 'sw-viewer-in');
	const stage = make('div', 'sw-stage');
	const label = make('div', 'sw-viewer-label');
	const tools = make('div', 'sw-viewer-tools');
	const back = make('button', 'sw-button', 'Previous');
	const count = make('span', 'sw-count');
	const next = make('button', 'sw-button', 'Next');
	const less = make('button', 'sw-button', '\u2212');
	const more = make('button', 'sw-button', '+');
	const shut = make('button', 'sw-button sw-shut', 'Close');
	dialog.setAttribute('aria-label', 'Look closely at a picture');
	less.setAttribute('aria-label', 'Smaller');
	more.setAttribute('aria-label', 'Larger');
	count.setAttribute('aria-live', 'polite');
	tools.append(back, count, next, less, more, shut);
	frame.append(tools, stage, label);
	dialog.append(frame);
	exhibit.append(dialog);
	remove(dialog, undo);

	/** @type {HTMLAnchorElement[]} */
	let set = [];
	let at = 0;
	/** @type {HTMLImageElement | null} */
	let image = null;
	/** @type {HTMLAnchorElement | null} */
	let opener = null;
	let scale = 1;
	let x = 0;
	let y = 0;

	const place = () => {
		if (!image) return;
		// The picture may be moved until its own edge reaches the edge of the window, no further.
		const { clientWidth: w, clientHeight: h } = image;
		const fit = Math.min(w / (image.naturalWidth || w), h / (image.naturalHeight || h));
		const spareX = Math.max(0, ((image.naturalWidth || w) * fit * scale - stage.clientWidth) / 2);
		const spareY = Math.max(0, ((image.naturalHeight || h) * fit * scale - stage.clientHeight) / 2);
		x = within(x, -spareX, spareX);
		y = within(y, -spareY, spareY);
		image.style.transform = `translate(${x}px, ${y}px) scale(${scale})`;
		stage.classList.toggle('sw-near', scale > 1);
		less.disabled = scale <= 1;
		more.disabled = scale >= 8;
	};
	/** Grows or shrinks around one point, measured from the middle of the stage. */
	const zoom = (/** @type {number} */ to, px = 0, py = 0) => {
		const wanted = within(to, 1, 8);
		x = px - (px - x) * (wanted / scale);
		y = py - (py - y) * (wanted / scale);
		scale = wanted;
		place();
	};
	const point = (/** @type {{ clientX: number, clientY: number }} */ event) => {
		const box = stage.getBoundingClientRect();
		return [event.clientX - box.left - box.width / 2, event.clientY - box.top - box.height / 2];
	};

	const show = () => {
		const link = set[at];
		const original = link.querySelector('img');
		const covered = /** @type {HTMLDetailsElement | null} */ (link.closest('.sw-noted'));
		scale = 1;
		x = y = 0;
		image = null;
		stage.replaceChildren();
		if (original && covered && !covered.open) {
			const warned = make('div', 'sw-warned');
			const reveal = make('button', 'sw-button', 'Show the picture');
			reveal.onclick = () => {
				covered.open = true;
				show();
				shut.focus();
			};
			warned.append(make('p', '', covered.querySelector('.sw-note-words')?.textContent ?? ''), reveal);
			stage.append(warned);
		} else if (original) {
			image = make('img');
			image.crossOrigin = original.crossOrigin;
			image.alt = original.alt;
			image.draggable = false;
			image.onload = place;
			image.src = original.src;
			stage.append(image);
		}
		const words = link.closest('figure')?.querySelector('.sw-label')?.cloneNode(true);
		if (words instanceof Element) words.querySelectorAll('[id]').forEach((node) => node.removeAttribute('id'));
		label.replaceChildren(...(words ? [words] : []));
		label.scrollTop = 0;
		count.textContent = `${at + 1} of ${set.length}`;
		for (const node of [back, count, next]) node.hidden = set.length < 2;
		back.disabled = at === 0;
		next.disabled = at === set.length - 1;
		less.disabled = true;
		more.disabled = !image;
	};
	const step = (/** @type {number} */ by) => {
		if (!set[at + by]) return;
		at += by;
		show();
	};

	for (const link of pictures) {
		link.setAttribute('aria-haspopup', 'dialog');
		undo.push(() => link.removeAttribute('aria-haspopup'));
		on(link, 'click', (event) => {
			if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
			event.preventDefault();
			set = /** @type {HTMLAnchorElement[]} */ ([...(link.closest('[data-set]') ?? link).querySelectorAll('.sw-picture')]);
			if (!set.includes(link)) set = [link];
			at = set.indexOf(link);
			opener = link;
			dialog.showModal();
			show();
			shut.focus();
		}, undo);
	}

	on(back, 'click', () => step(-1), undo);
	on(next, 'click', () => step(1), undo);
	on(less, 'click', () => zoom(scale / 1.6), undo);
	on(more, 'click', () => zoom(scale * 1.6), undo);
	on(shut, 'click', () => dialog.close(), undo);
	on(dialog, 'close', () => {
		stage.replaceChildren();
		// Back to the picture last looked at, which may not be the one first opened.
		const target = set[at]?.offsetParent ? set[at] : opener;
		target?.focus();
	}, undo);
	on(dialog, 'keydown', (event) => {
		const near = scale > 1;
		const move = /** @type {Record<string, () => void>} */ ({
			ArrowLeft: () => (near ? ((x += 80), place()) : step(-1)),
			ArrowRight: () => (near ? ((x -= 80), place()) : step(1)),
			ArrowUp: () => near && ((y += 80), place()),
			ArrowDown: () => near && ((y -= 80), place()),
			'+': () => zoom(scale * 1.6),
			'=': () => zoom(scale * 1.6),
			'-': () => zoom(scale / 1.6),
			'0': () => zoom(1)
		})[event.key];
		if (!move || event.metaKey || event.ctrlKey || event.altKey) return;
		if (event.key.startsWith('Arrow') && !near && /Up|Down/.test(event.key)) return;
		event.preventDefault();
		move();
	}, undo);
	on(window, 'resize', place, undo);
	on(stage, 'wheel', (event) => {
		event.preventDefault();
		const [px, py] = point(event);
		zoom(scale * Math.exp(-event.deltaY * (event.deltaMode ? 0.05 : event.ctrlKey ? 0.012 : 0.0025)), px, py);
	}, undo, { passive: false });

	/** @type {Map<number, PointerEvent>} */
	const down = new Map();
	let tapped = 0;
	let far = false;
	/** @type {PointerEvent | null} */
	let first = null;
	const spread = () => {
		const [a, b] = [...down.values()];
		return { size: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY), mid: point({ clientX: (a.clientX + b.clientX) / 2, clientY: (a.clientY + b.clientY) / 2 }) };
	};
	on(stage, 'pointerdown', (event) => {
		if (!image || event.button > 0) return;
		stage.setPointerCapture(event.pointerId);
		if (!down.size) {
			first = event;
			far = false;
		}
		down.set(event.pointerId, event);
	}, undo);
	on(stage, 'pointermove', (event) => {
		const last = down.get(event.pointerId);
		if (!last || !first) return;
		if (down.size === 2) {
			const before = spread();
			down.set(event.pointerId, event);
			const after = spread();
			x += after.mid[0] - before.mid[0];
			y += after.mid[1] - before.mid[1];
			zoom(scale * (after.size / (before.size || 1)), after.mid[0], after.mid[1]);
			far = true;
			return;
		}
		down.set(event.pointerId, event);
		if (Math.hypot(event.clientX - first.clientX, event.clientY - first.clientY) > 8) far = true;
		if (scale > 1) {
			x += event.clientX - last.clientX;
			y += event.clientY - last.clientY;
			place();
		}
	}, undo);
	/** @param {PointerEvent} event */
	const up = (event) => {
		if (!down.delete(event.pointerId) || down.size || !first || event.type === 'pointercancel') return;
		const dx = event.clientX - first.clientX;
		const dy = event.clientY - first.clientY;
		if (far) {
			if (scale === 1 && event.pointerType !== 'mouse' && Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) step(dx < 0 ? 1 : -1);
			return;
		}
		// A mouse zooms with one click. A finger needs two, as on any phone.
		const twice = event.timeStamp - tapped < 350;
		tapped = event.timeStamp;
		if (event.pointerType !== 'mouse' && !twice) return;
		tapped = 0;
		const [px, py] = point(event);
		zoom(scale > 1 ? 1 : 2.6, px, py);
	};
	on(stage, 'pointerup', up, undo);
	on(stage, 'pointercancel', up, undo);
}
