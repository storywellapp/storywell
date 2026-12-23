// The website's motion and its three small demonstrations. Without this file the
// page still reads from top to bottom, with every picture and word in place.
const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
const still = !matchMedia('(prefers-reduced-motion: no-preference) and (min-height: 480px)').matches; // or a phone on its side, too short for the box
const clamp = (n, low = 0, high = 1) => Math.min(high, Math.max(low, n));
const part = (p, from, to) => clamp((p - from) / (to - from));
const smooth = (t) => t * t * (3 - 2 * t);
const mix = (a, b, t) => a + (b - a) * t;

/* ---------- The box opens, and what was in it lands in the archive ---------- */

const stage = $('.stage');
const pin = $('.pin');
if (stage && pin && !still) {
	document.documentElement.classList.add('moving', 'ready');
	const flyers = $$('.flyer').map((el, i) => ({ el, i, slot: $(`[data-slot="${el.dataset.fly}"]`) }));
	const boxes = $$('.stage .box');
	const box = boxes[0];
	const lid = $('.box-lid');
	const hello = $('.hello');
	const win = $('.window');
	const landed = $('.landed');
	let size;
	const small = matchMedia('(max-width: 759px), (max-width: 1020px) and (orientation: portrait)');
	const pointer = { x: 0, y: 0, tx: 0, ty: 0 };
	const born = performance.now();

	const measure = () => {
		const w = pin.clientWidth;
		const h = pin.clientHeight;
		win.style.transform = 'none';
		for (const layer of boxes) layer.style.transform = 'none';
		const edge = pin.getBoundingClientRect();
		const mouth = box.getBoundingClientRect();
		const narrow = small.matches;
		size = { w, h, narrow, bx: mouth.left - edge.left + mouth.width * 0.5, by: mouth.top - edge.top + mouth.height * 0.42, bw: mouth.width };
		for (const f of flyers) {
			const [x, y, wide, turn] = (narrow && f.el.dataset.small ? f.el.dataset.small : f.el.dataset.at).split(' ').map(Number);
			f.off = !Number.isFinite(x);
			f.slot.classList.toggle('shown', f.off);
			f.x = (x / 100) * w;
			f.y = (y / 100) * h;
			f.w = narrow ? (wide / 100) * w : (wide / 100) * Math.min(w, h * 1.75);
			f.turn = turn;
			f.el.style.width = `${f.w}px`;
			f.h = f.w / Number(f.el.dataset.shape);
			const s = f.slot.getBoundingClientRect();
			f.sx = s.left - edge.left + s.width / 2;
			f.sy = s.top - edge.top + s.height / 2;
			f.ss = Math.min(s.width * 0.86, s.height * 0.86 * Number(f.el.dataset.shape)) / f.w;
		}
	};

	const spring = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : 1 - Math.pow(2, -9 * t) * Math.cos(t * 8.2));
	const draw = (now) => {
		const top = stage.getBoundingClientRect().top;
		const run = stage.offsetHeight - pin.clientHeight;
		// The page is let go at 0.5, the moment the archive is in place, and the last
		// things settle while it moves on.
		const p = clamp((-top / run) * 0.5, 0, 0.62);
		const t = (now - born) / 1000;
		pointer.x += (pointer.tx - pointer.x) * 0.06;
		pointer.y += (pointer.ty - pointer.y) * 0.06;

		const leave = smooth(part(p, 0.06, 0.4));
		hello.style.opacity = String(1 - smooth(part(p, 0.05, 0.24)));
		hello.style.transform = `translateY(${-leave * size.h * 0.5}px)`;
		hello.style.visibility = p > 0.26 ? 'hidden' : '';
		const hop = t < 0.5 ? 0 : Math.sin(clamp((t - 0.5) / 0.35) * Math.PI) * 0.035;
		const place = `translate(${pointer.x * 5}px, ${leave * size.h * 1.15 - hop * size.bw}px) scale(${1 - hop * 0.6}, ${1 + hop})`;
		for (const layer of boxes) layer.style.transform = place;
		const off = spring(clamp((t - 0.55) / 1.3));
		lid.style.transform = `translate(${off * 47}%, ${off * -4 - Math.sin(clamp((t - 0.55) / 0.7) * Math.PI) * 34}%) rotate(${off * 31}deg)`;

		// The archive arrives at the speed the page scrolls, so there is no stop in between.
		const come = part(p, 0.1, 0.5);
		const rise = smooth(come) + ((run * 0.8) / (size.h * 1.02)) * (come ** 3 - come ** 2);
		win.style.transform = `translateY(${(1 - rise) * size.h * 1.02}px)`;
		const title = smooth(part(p, 0.26, 0.46));
		landed.style.opacity = String(title);
		landed.style.transform = `translateY(${(1 - title) * 50}px)`;

		for (const f of flyers) {
			const out = spring(clamp((t - 0.7 - f.i * 0.055) / 1.5));
			const go = smooth(part(p, 0.1 + (f.i % 5) * 0.025, 0.52 + (f.i % 5) * 0.025));
			const depth = 1 + (f.i % 4) * 0.7;
			const bob = Math.sin(now / 1500 + f.i * 1.7) * 7 * (1 - go);
			const x = mix(mix(size.bx, f.x, out), f.sx, go) + pointer.x * 9 * depth * (1 - go);
			const lift = Math.sin(clamp(out) * Math.PI) * size.h * 0.05;
			const y = mix(mix(size.by, f.y, out) - lift, f.sy, go) + bob + pointer.y * 6 * depth * (1 - go) - Math.sin(go * Math.PI) * size.h * 0.06;
			const s = mix(mix(0.35, 1, clamp(out, 0, 1.2)), f.ss, go);
			const a = mix(mix(f.turn * 5 + 20, f.turn, out) + Math.sin(now / 1900 + f.i) * 1.3, 0, go);
			f.el.style.transform = `translate3d(${x - f.w / 2}px, ${y - f.h / 2}px, 0) rotate(${a}deg) scale(${s})`;
			// Things too many for a small screen stay in the box until the archive is on screen.
			f.el.style.opacity = f.off ? '0' : String(clamp((t - 0.62 - f.i * 0.055) * 9));
			// It casts a long shadow in the air and a short one when it lies down.
			f.el.style.setProperty('--up', (1 - go).toFixed(3));
		}
	};

	let seen = true;
	let queued = false;
	const loop = (now) => {
		queued = false;
		if (!seen || document.hidden) return;
		draw(now);
		queued = true;
		requestAnimationFrame(loop);
	};
	const wake = () => {
		if (!queued && seen) {
			queued = true;
			requestAnimationFrame(loop);
		}
	};
	new IntersectionObserver(([entry]) => {
		seen = entry.isIntersecting;
		wake();
	}).observe(stage);
	document.addEventListener('visibilitychange', wake);
	let width = innerWidth;
	addEventListener('resize', () => {
		// Phones resize the page whenever the address bar slides away. Only a new width counts there.
		if (innerWidth === width && innerWidth < 760) return;
		width = innerWidth;
		measure();
	});
	pin.addEventListener('pointermove', (event) => {
		if (event.pointerType === 'touch') return;
		pointer.tx = (event.clientX / innerWidth) * 2 - 1;
		pointer.ty = (event.clientY / innerHeight) * 2 - 1;
	});
	const begin = () => {
		measure();
		wake();
	};
	begin();
	document.fonts?.ready.then(measure);
	addEventListener('load', measure);
}

/* ---------- Search ---------- */

const field = $('#ask');
if (field) {
	const cards = $$('.hit');
	const chips = $$('.try button');
	const count = $('#found');
	const show = (name) => {
		const hits = cards.filter((card) => name in JSON.parse(card.dataset.for));
		hits.sort((a, b) => JSON.parse(a.dataset.for)[name] - JSON.parse(b.dataset.for)[name]);
		for (const card of cards) card.hidden = !hits.includes(card);
		hits.forEach((card, i) => {
			card.style.order = String(i);
			card.style.setProperty('--n', String(i));
			card.classList.remove('drops');
			void card.offsetWidth;
			card.classList.add('drops');
			for (const mark of $$('mark', card)) mark.classList.toggle('on', mark.dataset.word === name);
		});
		for (const chip of chips) chip.setAttribute('aria-pressed', String(chip.dataset.name === name));
		if (count) count.textContent = `“${name}” turns up in ${hits.map((card) => card.dataset.what).join(', ').replace(/, ([^,]*)$/, ' and $1')}.`;
	};
	let typing = 0;
	const type = (name) => {
		clearInterval(typing);
		if (still) {
			field.textContent = name;
			return show(name);
		}
		let i = 0;
		field.textContent = '';
		typing = setInterval(() => {
			field.textContent = name.slice(0, ++i);
			if (i >= name.length) {
				clearInterval(typing);
				show(name);
			}
		}, 75);
	};
	for (const chip of chips) chip.addEventListener('click', () => type(chip.dataset.name));
	new IntersectionObserver((entries, watch) => {
		if (!entries.some((entry) => entry.isIntersecting)) return;
		watch.disconnect();
		type(chips[0].dataset.name);
	}, { threshold: 0.6 }).observe($('.askbar'));
	show(chips[0].dataset.name);
}

/* ---------- The recorder ---------- */

const sound = $('#lena');
const deck = $('.deck');
if (sound && deck) {
	const lines = $$('.line').map((el) => ({ el, from: Number(el.dataset.from), to: Number(el.dataset.to), words: $$('i', el) }));
	const reels = $$('.reel');
	const roll = $('.lines');
	const bar = $('.tape-bar b');
	const clock = $('.clock');
	const press = $$('[data-press]');
	const lasts = Number(sound.dataset.lasts);
	sound.controls = false;
	deck.classList.add('ready');
	let frame = 0;
	let last = -1;
	const time = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
	const follow = () => {
		const at = sound.currentTime;
		const ms = at * 1000;
		if (bar) bar.style.width = `${(at / (sound.duration || lasts)) * 100}%`;
		if (clock) clock.textContent = time(at);
		const n = lines.findIndex((line) => ms < line.to + 350);
		lines.forEach((line, i) => {
			line.el.classList.toggle('now', i === n && (at > 0 || !sound.paused));
			line.el.classList.toggle('past', n === -1 || i < n);
			const done = ((ms - line.from) / (line.to - line.from)) * line.words.length;
			line.words.forEach((word, k) => word.classList.toggle('said', i < n || (i === n && k < done)));
		});
		if (n !== last && n >= 0) {
			last = n;
			const el = lines[n].el;
			roll.scrollTo({ top: el.offsetTop - roll.clientHeight * 0.32, behavior: still ? 'auto' : 'smooth' });
		}
		reels.forEach((reel, i) => reel.classList.toggle('on', i === Math.floor(at * 9) % reels.length));
		if (!sound.paused) frame = requestAnimationFrame(follow);
	};
	const state = () => {
		const on = !sound.paused && !sound.ended;
		deck.classList.toggle('playing', on);
		for (const button of press) if (button.dataset.press === 'play') button.setAttribute('aria-pressed', String(on));
		for (const label of $$('.playword')) label.textContent = on ? 'Pause' : 'Press play';
		cancelAnimationFrame(frame);
		follow();
	};
	const does = {
		play: () => (sound.paused ? sound.play() : sound.pause()),
		stop: () => {
			sound.pause();
			sound.currentTime = 0;
			last = -1;
		},
		back: () => (sound.currentTime = Math.max(0, sound.currentTime - 10)),
		ahead: () => (sound.currentTime = Math.min((sound.duration || lasts) - 0.1, sound.currentTime + 10))
	};
	for (const button of press) button.addEventListener('click', () => does[button.dataset.press]());
	for (const line of lines) line.el.addEventListener('click', () => {
		sound.currentTime = line.from / 1000;
		if (sound.paused) sound.play();
	});
	for (const name of ['play', 'pause', 'ended', 'seeked']) sound.addEventListener(name, state);
}

/* ---------- Who sees what, and one exhibit on three websites ---------- */

for (const group of $$('[data-choose]')) {
	const target = $(group.dataset.choose);
	const buttons = $$('button', group);
	const pick = (button) => {
		target.dataset.state = button.dataset.value;
		for (const other of buttons) other.setAttribute('aria-pressed', String(other === button));
		const said = $(`${group.dataset.choose} [role="status"]`);
		if (said) said.textContent = button.dataset.says;
	};
	for (const button of buttons) button.addEventListener('click', () => pick(button));
}

/* ---------- A damaged file, and the number that gives it away ---------- */

const proof = $('.proof');
if (proof && crypto.subtle) {
	const picture = $('img', proof);
	const number = $('.number', proof);
	const says = $('.says', proof);
	const button = $('button', proof);
	const address = picture.src;
	const first = number.innerHTML;
	const mine = number.textContent.replace(/\s/g, '');
	button.hidden = false;
	button.addEventListener('click', async () => {
		if (proof.dataset.state === 'damaged') {
			proof.dataset.state = 'sound';
			picture.src = address;
			number.innerHTML = first;
			says.textContent = 'The good copy is back, and the numbers match again:';
			button.textContent = 'Damage the file';
			return;
		}
		const bytes = new Uint8Array(await (await fetch(address)).arrayBuffer());
		// One character of the file, about two thirds of the way in.
		const at = Math.floor(bytes.length * 0.62);
		bytes[at] = bytes[at] ^ 0x5a;
		const sum = [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))].map((n) => n.toString(16).padStart(2, '0')).join('');
		const old = URL.createObjectURL(new Blob([bytes], { type: 'image/jpeg' }));
		picture.addEventListener('load', () => URL.revokeObjectURL(old), { once: true });
		picture.src = old;
		number.innerHTML = [...sum].map((digit, i) => (i % 8 ? '' : `${i ? '</span> ' : ''}<span>`) + (digit === mine[i] ? digit : `<b>${digit}</b>`)).join('') + '</span>';
		proof.dataset.state = 'damaged';
		says.textContent = `We changed 1 of its ${bytes.length.toLocaleString('en-US')} bytes. The picture looks the same, but the number doesn’t match, so Storywell tells your team:`;
		button.textContent = 'Put the good copy back';
	});
}

/* ---------- The film of the rooms: it plays while it is in view, and stops when asked ---------- */

const film = $('.film');
if (film) {
	const [video, button] = [$('video', film), $('[data-film]', film)];
	let wanted = !still;
	const tell = () => (button.textContent = video.paused ? 'Play' : 'Pause');
	for (const change of ['play', 'pause']) video.addEventListener(change, tell);
	button.addEventListener('click', () => {
		wanted = video.paused;
		wanted ? video.play().catch(tell) : video.pause();
	});
	new IntersectionObserver(([entry]) => {
		if (entry.isIntersecting && wanted) video.play().catch(tell);
		else if (!entry.isIntersecting) video.pause();
	}, { threshold: 0.35 }).observe(video);
}

/* ---------- Copying the message for an AI helper ---------- */

for (const button of $$('[data-copy]')) {
	if (!navigator.clipboard) continue;
	button.hidden = false;
	const label = button.textContent;
	button.addEventListener('click', async () => {
		await navigator.clipboard.writeText($(button.dataset.copy).textContent.trim());
		button.textContent = 'Copied';
		setTimeout(() => (button.textContent = label), 2000);
	});
}

/* ---------- Things arrive as they come into view ---------- */

if (!still) {
	const watch = new IntersectionObserver((entries) => {
		for (const entry of entries) if (entry.isIntersecting) {
			entry.target.classList.add('here');
			watch.unobserve(entry.target);
		}
	}, { threshold: 0.18, rootMargin: '0px 0px -6% 0px' });
	for (const el of $$('[data-come]')) watch.observe(el);
}
