// @ts-nocheck This is sent to browsers as it stands. tests/e2e/embed.test.mjs and real host pages check it.
// The <storywell-embed> element. /embed/v1.js sends this file together with
// enhance.js and embed.css as one plain script, so there is no import here.
//
// It sets no cookie, stores nothing, and tells the archive only which website
// it is on, never which page.

/* global enhance, EMBED_CSS */

(() => {
	const NAME = 'storywell-embed';
	const LOOKS = ['light', 'paper', 'dark'];
	const RELOAD = ['src', 'look', 'intro', 'heading-level'];
	const RESTYLE = ['accent', 'font', 'heading-font', 'width'];
	/** How light a color is, from 0 to 1, or null if it is written in a way this does not read. */
	const lightness = (color) => {
		const parts = /^rgb\((\d+), (\d+), (\d+)\)$/.exec(color);
		if (!parts) return null;
		const [r, g, b] = parts.slice(1).map((part) => (part / 255 <= 0.04045 ? part / 3294.6 : ((part / 255 + 0.055) / 1.055) ** 2.4));
		return 0.2126 * r + 0.7152 * g + 0.0722 * b;
	};
	// The blue a browser gives links that a website never styled.
	const PLAIN_LINK = ['rgb(0, 0, 238)', 'rgb(158, 158, 255)', '-webkit-link'];

	if (!window.customElements || customElements.get(NAME)) return;

	const once = new Set();
	/** Speaks to whoever looks after the website, once for each problem. */
	const say = (words) => {
		if (once.has(words)) return;
		once.add(words);
		console.warn(`Storywell: ${words}`);
	};

	class StorywellEmbed extends HTMLElement {
		static get observedAttributes() {
			return [...RELOAD, ...RESTYLE];
		}

		constructor() {
			super();
			this.root = this.attachShadow({ mode: 'open' });
			this.internals = this.attachInternals ? this.attachInternals() : null;
			this.stage = document.createElement('div');
			this.stage.className = 'sw-embed';
			this.stage.setAttribute('part', 'exhibit');
			// The ordinary link inside the element shows until the exhibit is ready,
			// and stays if it never is.
			this.link = document.createElement('slot');
			this.stage.append(this.link);
			this.style_(EMBED_CSS);
			this.root.append(this.stage);
			this.root.addEventListener('click', (event) => this.jump(event));
			this.turn = 0;
			this.shown = false;
			this.waited = false;
		}

		connectedCallback() {
			this.dress();
			this.watch();
			if (!this.shown) this.wait();
		}

		disconnectedCallback() {
			this.near?.disconnect();
			this.sizes?.disconnect();
			this.themes?.disconnect();
			this.dark?.removeEventListener('change', this.redress);
			this.asking?.abort();
		}

		attributeChangedCallback(name, before, after) {
			if (before === after || !this.isConnected) return;
			if (RELOAD.includes(name)) this.load();
			else this.dress();
		}

		/** Styles made this way are allowed by a strict content security policy. */
		style_(...sheets) {
			try {
				this.root.adoptedStyleSheets = sheets.map((text) => {
					const sheet = new CSSStyleSheet();
					sheet.replaceSync(text);
					return sheet;
				});
			} catch {
				for (const old of this.root.querySelectorAll('style')) old.remove();
				const tag = document.createElement('style');
				tag.textContent = sheets.join('\n');
				this.root.prepend(tag);
			}
		}

		state(name) {
			this.stage.dataset.state = name;
			if (this.internals) this.internals.ariaBusy = String(name === 'waiting');
		}

		/** Asks for the exhibit only when a reader is about to reach it. */
		wait() {
			this.state('waiting');
			if (!('IntersectionObserver' in window)) return void this.load();
			this.near?.disconnect();
			this.near = new IntersectionObserver(
				(entries) => {
					if (!entries.some((entry) => entry.isIntersecting)) return;
					this.near.disconnect();
					this.load();
				},
				{ rootMargin: '900px 0px' }
			);
			this.near.observe(this);
		}

		async load() {
			const turn = ++this.turn;
			this.asking?.abort();
			const asking = (this.asking = new AbortController());
			const src = this.getAttribute('src');
			if (src === null && !this.waited) {
				// Some website builders, Wix among them, add the element first and its address a moment later.
				this.waited = true;
				return void setTimeout(() => this.isConnected && !this.hasAttribute('src') && this.load(), 3000);
			}
			let address;
			try {
				address = new URL(src ?? '', document.baseURI);
				if (!src || !/^https?:$/.test(address.protocol)) throw new Error();
			} catch {
				return this.fail(`the src of <${NAME}> needs to be the full address of a page in the archive, such as https://archive.example.org/i/HS-0001.`);
			}
			if (!this.shown) this.state('waiting');

			const ask = new URL('/embed/v1/show', address.origin);
			ask.searchParams.set('path', address.pathname + address.search);
			ask.searchParams.set('heading', String(this.headingLevel()));
			const look = this.getAttribute('look');
			if (LOOKS.includes(look)) ask.searchParams.set('look', look);
			const slow = setTimeout(() => asking.abort(), 25000);
			let answer;
			try {
				const response = await fetch(ask, { credentials: 'omit', referrerPolicy: 'no-referrer', signal: asking.signal });
				if (turn !== this.turn) return;
				if (response.status === 404 && window.origin === 'null') {
					return this.fail(
						`${address.href} was not shown. Your website builder puts pasted lines in a sealed frame, so the archive cannot tell which website is asking. Use the archive’s address for a frame instead, ${address.origin}/embed/frame?path=${encodeURIComponent(address.pathname)}`
					);
				}
				if (response.status === 404) {
					return this.fail(
						`${address.href} was not shown. Either it is not published for everyone, or ${location.host || 'this website'} still needs to be added in the archive, under Desk, Settings, “Showing this on other websites”.`
					);
				}
				if (!response.ok) throw new Error();
				answer = await response.json();
			} catch {
				if (turn !== this.turn || !this.isConnected) return;
				return this.fail(
					`${address.origin} did not answer, so a plain link is shown. If the archive is running, this website’s Content-Security-Policy may need to allow ${address.origin} under connect-src, img-src and media-src.`
				);
			} finally {
				clearTimeout(slow);
			}
			if (turn === this.turn) this.show(answer);
		}

		show(answer) {
			const hadFocus = this.contains(document.activeElement) || this.root.activeElement !== null;
			this.plain();
			const page = document.createElement('template');
			page.innerHTML = answer.html;
			this.style_(answer.css, EMBED_CSS);
			this.stage.replaceChildren(page.content);
			// Out of sight but still on the page, so that dress() can read the color the website gives a link.
			this.link.hidden = true;
			this.root.append(this.link);
			for (const part of this.stage.querySelectorAll('[data-sw-style]')) {
				part.style.cssText = part.getAttribute('data-sw-style');
				part.removeAttribute('data-sw-style');
			}
			this.shown = true;
			this.site = answer.accent;
			this.stage.dataset.intro = this.getAttribute('intro') === 'off' ? 'off' : 'on';
			this.state('shown');
			this.dress();
			this.name(answer.title);
			try {
				this.undo = enhance(this.stage);
			} catch (error) {
				// It can still be read without its extras.
				console.error(error);
			}
			this.outward();
			if (hadFocus) {
				this.stage.tabIndex = -1;
				this.stage.focus({ preventScroll: true });
			}
			this.dispatchEvent(new CustomEvent('storywell:shown', { bubbles: true, detail: { title: answer.title, url: answer.url } }));
		}

		fail(words) {
			say(words);
			this.plain();
			this.shown = false;
			this.style_(EMBED_CSS);
			this.link.hidden = false;
			this.stage.replaceChildren(this.link);
			if (!this.textContent.trim() && this.getAttribute('src')) {
				const link = document.createElement('a');
				link.href = this.getAttribute('src');
				link.textContent = 'Open this in the archive';
				this.stage.append(link);
			}
			this.outward();
			this.state('failed');
			this.dispatchEvent(new CustomEvent('storywell:failed', { bubbles: true, detail: { reason: words } }));
		}

		/** Some builders keep pasted lines in a frame. The archive will not open inside one, so links leave it. */
		outward() {
			if (window.parent === window) return;
			for (const link of [...this.querySelectorAll('a[href]'), ...this.stage.querySelectorAll('a[href]:not([href^="#"])')]) {
				link.setAttribute('target', '_blank');
				link.setAttribute('rel', 'noopener');
			}
		}

		/** Lets go of whatever enhance() was holding, before its markup goes. */
		plain() {
			if (typeof this.undo === 'function') this.undo();
			this.undo = null;
		}

		/** A named region, so someone using a screen reader can find it and skip past it. */
		name(title) {
			if (this.internals && 'ariaLabel' in this.internals) {
				this.internals.role = 'region';
				this.internals.ariaLabel = title;
			} else {
				if (!this.hasAttribute('role')) this.setAttribute('role', 'region');
				if (!this.hasAttribute('aria-label')) this.setAttribute('aria-label', title);
			}
		}

		/** One level below the heading before it, so the page keeps a sensible outline. */
		headingLevel() {
			const asked = Number(this.getAttribute('heading-level'));
			let level = 2;
			if (asked >= 1 && asked <= 5) level = asked;
			else {
				for (const heading of document.querySelectorAll('h1, h2, h3, h4')) {
					if (heading.compareDocumentPosition(this) & Node.DOCUMENT_POSITION_FOLLOWING) level = Number(heading.tagName[1]) + 1;
				}
				level = Math.min(Math.max(level, 2), 4);
			}
			return this.getAttribute('intro') === 'off' ? Math.max(1, level - 1) : level;
		}

		/** Takes what it can from the page: its heading font and link colour. The rest is inherited. */
		dress() {
			const set = (name, value) => (value ? this.stage.style.setProperty(name, value) : this.stage.style.removeProperty(name));
			const own = getComputedStyle(this);
			// A site can also set any of these itself, in its stylesheet, on storywell-embed.
			const theirs = (name) => own.getPropertyValue(name).trim();

			set('--sw-font', this.getAttribute('font'));

			// Not the website's own banner. Many themes also put a page's title in a header, inside the article.
			const heading = [...document.querySelectorAll('h1, h2, h3')].find((h) => {
				const part = h.closest('header, nav, footer');
				return h.textContent.trim() && (!part || (part.tagName === 'HEADER' && part.closest('main, article')));
			});
			const type = heading ? getComputedStyle(heading) : null;
			set('--sw-heading-font', this.getAttribute('heading-font') || theirs('--sw-heading-font') || (this.getAttribute('font') ? '' : type?.fontFamily));

			// On the page's own ground the exhibit is one part of the page, so its title is no larger than the page's.
			const alone = LOOKS.includes(this.getAttribute('look')) || this.getAttribute('width') === 'full';
			const above = heading && heading.compareDocumentPosition(this) & Node.DOCUMENT_POSITION_FOLLOWING;
			set('--sw-title-size', theirs('--sw-title-size') || (above && !alone ? type.fontSize : ''));
			set('--sw-heading-weight', theirs('--sw-heading-weight') || (alone ? '' : type?.fontWeight));
			// A heading in white over a photograph would vanish on the page below it, so both must suit the same ground.
			const [title, words] = [type && lightness(type.color), lightness(own.color)];
			const suits = title !== null && words !== null && (words < 0.18 ? title <= 0.3 : title >= 0.2);
			set('--sw-heading-ink', theirs('--sw-heading-ink') || (suits && !alone ? type.color : ''));
			// Words on a filled button stand on the page's own text color.
			set('--_opposite', LOOKS.includes(this.getAttribute('look')) ? '' : words !== null && words > 0.4 ? '#000' : '#fff');

			let link = '';
			const sample = this.querySelector('a') ?? document.querySelector('main a, article a, p a');
			if (sample) link = getComputedStyle(sample).color;
			// A link colour chosen for the page may not be readable on another ground.
			if (PLAIN_LINK.includes(link) || link === own.color || LOOKS.includes(this.getAttribute('look'))) link = '';
			set('--sw-accent', this.getAttribute('accent') || theirs('--sw-accent') || link || this.site);

			this.spread();
		}

		/** width="full" reaches both edges of the window, unless something around it would cut it off. */
		spread() {
			const clear = () => ['width', 'max-width', 'margin-left', 'margin-right'].forEach((name) => this.style.removeProperty(name));
			if (this.getAttribute('width') !== 'full') {
				if (this.wide) clear();
				this.wide = false;
				return;
			}
			const window_ = document.documentElement.clientWidth;
			const parent = this.parentElement;
			if (!parent) return;
			for (let part = parent; part && part !== document.body; part = part.parentElement) {
				if (getComputedStyle(part).overflowX !== 'visible' && part.clientWidth < window_) return clear();
			}
			const box = parent.getBoundingClientRect();
			const style = getComputedStyle(parent);
			const px = (value) => parseFloat(value) || 0;
			this.wide = true;
			this.style.setProperty('width', `${window_}px`, 'important');
			this.style.setProperty('max-width', 'none', 'important');
			if (style.direction === 'rtl') this.style.setProperty('margin-right', `${-(window_ - box.right + px(style.borderRightWidth) + px(style.paddingRight))}px`, 'important');
			else this.style.setProperty('margin-left', `${-(box.left + px(style.borderLeftWidth) + px(style.paddingLeft))}px`, 'important');
		}

		watch() {
			this.redress = () => {
				cancelAnimationFrame(this.frame);
				this.frame = requestAnimationFrame(() => this.isConnected && this.dress());
			};
			if ('ResizeObserver' in window) {
				this.sizes = new ResizeObserver(() => this.wide && this.redress());
				this.sizes.observe(document.documentElement);
			}
			// Follows a website that switches between light and dark.
			this.dark = matchMedia('(prefers-color-scheme: dark)');
			this.dark.addEventListener?.('change', this.redress);
			this.themes = new MutationObserver(this.redress);
			for (const part of [document.documentElement, document.body]) {
				if (part) this.themes.observe(part, { attributes: true, attributeFilter: ['class', 'style', 'data-theme', 'data-color-scheme'] });
			}
		}

		/** Links to a room in the same exhibit, or to a stop, from the list or from the drawn map. The browser cannot follow these inside an element. */
		jump(event) {
			const link = event.composedPath().find((part) => part.localName === 'a');
			const href = link?.getAttribute('href');
			if (!href?.startsWith('#') || href.length < 2 || event.defaultPrevented) return;
			const target = this.root.getElementById(decodeURIComponent(href.slice(1)));
			if (!target) return;
			event.preventDefault();
			target.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
			if (!target.hasAttribute('tabindex')) target.tabIndex = -1;
			target.focus({ preventScroll: true });
		}
	}

	customElements.define(NAME, StorywellEmbed);

	// A page that uses the framed version and can also load this script gets a
	// frame as tall as what is in it.
	addEventListener('message', (event) => {
		const { data } = event;
		if (data?.type !== 'storywell:height' || !(data.height > 0)) return;
		for (const frame of document.querySelectorAll('iframe')) {
			if (frame.contentWindow !== event.source || !/\/embed\/frame\?/.test(frame.src)) continue;
			if (event.origin !== 'null' && event.origin !== new URL(frame.src).origin) continue;
			frame.style.height = `${Math.min(Math.ceil(data.height), 60000)}px`;
		}
	});
})();
