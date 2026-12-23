<script lang="ts" module>
	import type { MapSource } from '#lib/server/basemap.ts';
	import type { Spot } from '#lib/shared/route.ts';

	export interface MapPoint {
		id: string;
		lat: number;
		lng: number;
		approximate: boolean;
		name: string;
		n?: number;
		href?: string;
		/** The address of a small picture. */
		thumb?: string | null;
		kind?: string;
	}
	export interface MapOverlay {
		src: string;
		/** Top left, top right, bottom right, bottom left. */
		corners: [Spot, Spot, Spot, Spot];
		opacity: number;
	}
	/** One of the old maps a visitor can lay over the streets. The server's OldMap fits. */
	export interface MapLayer extends MapOverlay {
		id: string;
		title: string;
		date: string;
		/** Something to read before looking. */
		note?: string;
	}
	export type Padding = number | { top?: number; right?: number; bottom?: number; left?: number };
	export interface FlyOptions {
		zoom?: number;
		bearing?: number;
		pitch?: number;
		/** In milliseconds. Leave it out for one that suits the distance. */
		duration?: number;
	}
</script>

<script lang="ts">
	/**
	 * Today's streets, to move around in. Everything it shows comes from this
	 * archive. Until it is ready, and wherever it cannot run (no map fetched, no
	 * JavaScript, no WebGL, on paper), the drawn map stands in its place.
	 */
	import { onMount, tick, untrack } from 'svelte';
	import type { Map as GLMap } from 'maplibre-gl';
	import PlaceMap from '#lib/components/PlaceMap.svelte';
	import type { Streets } from '#lib/shared/streets.ts';
	import { headingAt, measure, spotAt, turn } from '#lib/shared/route.ts';
	import { arrange, type Group } from './arrange.ts';
	import { circles, COLOR_NAMES, isDark, lineOf, mapStyle, readColor, routeColors, type Looks, type MapColors } from './style.ts';
	import { translator } from '#lib/i18n/context.ts';

	const t = translator();

	let {
		points,
		route = null,
		walked = 0,
		you = null,
		current = null,
		source = null,
		overlay = null,
		overlays = [],
		tilt = false,
		padding = 0,
		height = 460,
		label = t('Map'),
		streets = null,
		inPage = true,
		whole = false,
		names = true,
		controls = true,
		paper = false,
		onselect,
		onready,
		onplain
	}: {
		points: MapPoint[];
		/** The way, as longitude and latitude. */
		route?: Spot[] | null;
		/** How much of the route is drawn strong, from 0 to 1. */
		walked?: number;
		you?: { lat: number; lng: number; accuracy: number } | null;
		current?: string | null;
		source?: MapSource | string | null;
		/** One old map, held by the page. For a visitor's own choice, give `overlays`. */
		overlay?: MapOverlay | null;
		/** Old maps to choose from. The map then has its own slider between then and now. */
		overlays?: MapLayer[];
		/** Buildings stand up, and the map leans back. */
		tilt?: boolean;
		/** Room to leave for something that covers part of the map. */
		padding?: Padding;
		/** Pixels, or any CSS length. */
		height?: number | string;
		label?: string;
		/** For the drawn map that stands in when this one cannot run. */
		streets?: Streets | null;
		/** True when the page around it scrolls: one finger and the wheel then move the page. */
		inPage?: boolean;
		/** Load the whole map at once, so that it goes on working without a signal. */
		whole?: boolean;
		/** Write the names of places beside their pins where there is room. */
		names?: boolean;
		controls?: boolean;
		/** It will be printed. The browser then keeps the picture of the map for the printer. */
		paper?: boolean;
		onselect?: (id: string) => void;
		/** The MapLibre map itself, for the Desk's editors. */
		onready?: (map: GLMap) => void;
		/** Told when the drawn map stands in because this one cannot run, and when it runs again. */
		onplain?: (plain: boolean) => void;
	} = $props();

	/** Rounding to two decimal places leaves a point within about 600 meters. */
	const APPROX_METERS = 600;
	const SPACE = 56;

	let frame = $state.raw<HTMLDivElement>()!;
	let holder = $state.raw<HTMLDivElement>()!;
	let pinLayer = $state.raw<HTMLDivElement>()!;
	let probes = $state.raw<HTMLSpanElement>()!;
	let map = $state.raw<GLMap | null>(null);
	let engine: typeof import('./engine.ts');
	let live = $state(false);
	/** This browser cannot draw the streets, or has stopped, or they did not come. */
	let plain = $state(false);
	let space = $state(0);
	let full = $state(false);
	let turned = $state(false);
	let groups = $state.raw<Group[]>([]);
	let zoomNow = $state(0);
	let still = false;
	/** How much of the route has been drawn so far, for the moment it first appears. */
	let drawn = 0;
	let gone = false;

	/** Which old map is on, and how much of it shows. Null until the visitor touches the slider. */
	let chosen = $state<string | null>(null);
	let sheer = $state<number | null>(null);
	const layer = $derived(overlays.find(({ id }) => id === chosen) ?? overlays[0] ?? null);
	const strength = $derived(sheer ?? (layer?.note ? 0 : (layer?.opacity ?? 0)));
	const top = $derived(overlay ?? (layer && { src: layer.src, corners: layer.corners, opacity: strength }));

	const link = $derived(typeof source === 'string' ? { url: source, box: null, deepest: 15 } : source);
	const tall = $derived(typeof height === 'number' ? `${height}px` : height);
	const byId = $derived(new Map(points.map((point) => [point.id, point])));
	const exact = $derived(points.filter((point) => !point.approximate));
	const areas = $derived(points.filter((point) => point.approximate).map(({ lat, lng }) => ({ lat, lng, meters: APPROX_METERS })));
	const line = $derived(route && route.length > 1 ? route : null);
	const steps = $derived(line ? measure(line) : []);
	const pad = $derived.by(() => {
		const all = typeof padding === 'number' ? { top: padding, right: padding, bottom: padding, left: padding } : padding;
		return { top: all.top ?? 0, right: all.right ?? 0, bottom: all.bottom ?? 0, left: all.left ?? 0 };
	});
	const lean = $derived(tilt ? 52 : 0);

	function colors(): MapColors {
		const read = (el: Element) => readColor(getComputedStyle(el).color) ?? [128, 128, 128];
		return Object.fromEntries(COLOR_NAMES.map((name, i) => [name, `#${read(probes.children[i]).map((value) => value.toString(16).padStart(2, '0')).join('')}`])) as MapColors;
	}
	const looks = (): Looks => ({
		colors: colors(),
		tiles: engine.tilesOf(link!.url, whole),
		deepest: link!.deepest,
		glyphs: `${location.origin}/glyphs/{fontstack}/{range}.pbf`,
		tilt,
		route: line,
		drawn,
		walked,
		areas,
		you,
		overlay: top
	});

	/** The corner points of what there is to see: exact places when there are some, and the route. */
	function bounds(): [Spot, Spot] {
		const spots: Spot[] = [...(exact.length ? exact : points).map(({ lng, lat }): Spot => [lng, lat]), ...(line ?? [])];
		if (!spots.length && link?.box) return [[link.box[1], link.box[0]], [link.box[3], link.box[2]]];
		if (!spots.length && you) spots.push([you.lng, you.lat]);
		const reach = exact.length || line ? 0.0004 : (APPROX_METERS * 1.3) / 111320;
		const k = Math.cos(((spots[0]?.[1] ?? 0) * Math.PI) / 180);
		return [
			[Math.min(...spots.map(([lng]) => lng)) - reach / k, Math.min(...spots.map(([, lat]) => lat)) - reach],
			[Math.max(...spots.map(([lng]) => lng)) + reach / k, Math.max(...spots.map(([, lat]) => lat)) + reach]
		];
	}
	const room = () => Math.min(SPACE, holder.clientWidth / 6, holder.clientHeight / 6);
	const nearest = () => (exact.length > 1 || line ? 17 : 15.7);

	/** Shows every place and the whole route. */
	export function fit(options: { duration?: number } = {}) {
		if (!map) return;
		pause();
		map.fitBounds(bounds(), { padding: room(), maxZoom: nearest(), bearing: 0, pitch: lean, ...(still ? { duration: 0 } : { duration: options.duration ?? 1100 }), essential: true });
	}

	/** Goes to one place. */
	export function fly(id: string, options: FlyOptions = {}) {
		const point = byId.get(id);
		if (!map || !point) return;
		pause();
		const to = { center: [point.lng, point.lat] as Spot, zoom: options.zoom ?? (point.approximate ? 13.6 : 16.9), bearing: options.bearing ?? map.getBearing(), pitch: options.pitch ?? lean };
		if (still) map.jumpTo(to);
		else map.flyTo({ ...to, curve: 1.3, speed: 0.9, maxDuration: 3200, ...(options.duration === undefined ? {} : { duration: options.duration }), essential: true });
	}

	/** Shows some spots together. `gently` leaves somebody alone who has just moved the map. */
	export function span(spots: { lat: number; lng: number }[], options: { bearing?: number; duration?: number; gently?: boolean } = {}) {
		if (!map || !spots.length || (options.gently && performance.now() - touched < 9000)) return;
		pause();
		const [lngs, lats] = [spots.map((spot) => spot.lng), spots.map((spot) => spot.lat)];
		map.fitBounds(
			[
				[Math.min(...lngs), Math.min(...lats)],
				[Math.max(...lngs), Math.max(...lats)]
			],
			{ padding: room() * 1.25, maxZoom: 17.4, bearing: options.bearing ?? map.getBearing(), pitch: lean, duration: still ? 0 : (options.duration ?? 1100), essential: true }
		);
	}

	// Following the route. Each call says where to be; the camera gets there softly,
	// and turns as the street turns.
	let aim = 0;
	let at = -1;
	let ticking = 0;
	let before = 0;
	let touched = 0;
	function pause() {
		cancelAnimationFrame(ticking);
		ticking = 0;
		at = -1;
	}
	/** Moves along the route, from 0 at its start to 1 at its end. Call it as often as you like. */
	export function follow(progress: number, options: { zoom?: number; pitch?: number } = {}) {
		// Somebody who has just moved the map themselves is left alone for a while.
		if (!map || !line || performance.now() - touched < 4000) return;
		aim = Math.max(0, Math.min(1, progress)) * steps.at(-1)!;
		const zoom = options.zoom ?? 17;
		const pitch = options.pitch ?? 56;
		if (still) {
			map.jumpTo({ center: spotAt(line, steps, aim), zoom, pitch: 0, bearing: 0 });
			return;
		}
		if (at < 0) at = aim;
		if (ticking) return;
		map.stop();
		before = performance.now();
		const tick = (now: number) => {
			if (!map || !line) return;
			const passed = Math.min(100, now - before) / 1000;
			before = now;
			const near = (speed: number) => 1 - Math.exp(-passed * speed);
			at += (aim - at) * near(5);
			const [lng, lat] = spotAt(line, steps, at);
			const center = map.getCenter();
			const swing = turn(map.getBearing(), headingAt(line, steps, at));
			map.jumpTo({
				center: [center.lng + (lng - center.lng) * near(6), center.lat + (lat - center.lat) * near(6)],
				bearing: map.getBearing() + swing * near(1.8),
				zoom: map.getZoom() + (zoom - map.getZoom()) * near(2.2),
				pitch: map.getPitch() + (pitch - map.getPitch()) * near(2)
			});
			const there = Math.abs(aim - at) < 0.3 && Math.abs(swing) < 0.4 && Math.abs(map.getZoom() - zoom) < 0.01 && Math.abs(map.getPitch() - pitch) < 0.3;
			ticking = there ? 0 : requestAnimationFrame(tick);
		};
		ticking = requestAnimationFrame(tick);
	}

	/** The points can change a moment before the pins are gathered again. */
	const standing = $derived(groups.filter((group) => group.ids.every((id) => byId.has(id))));

	const pinOf = (id: string) => pinLayer?.children[standing.findIndex((group) => group.ids.includes(id))]?.querySelector<HTMLElement>('.pin');
	/** Puts the keyboard on a place's pin. The answer is whether there is one in sight. */
	export function focusOn(id: string): boolean {
		const pin = live ? pinOf(id) : null;
		pin?.focus({ preventScroll: true });
		return Boolean(pin) && document.activeElement === pin;
	}

	/** Works out which pins stand together. Only the zoom matters, so moving sideways never reshuffles them. */
	function regroup() {
		if (!map) return;
		zoomNow = map.getZoom();
		const scale = (512 * 2 ** zoomNow) / 360;
		const flat = (lat: number) => (Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360)) * 180) / Math.PI;
		const found = arrange(points.map(({ id, name, lat, lng, n }) => ({ id, name, n, x: lng * scale, y: -flat(lat) * scale })), { current, reach: points.some((point) => point.thumb) ? 44 : 36, open: zoomNow >= 18.4, names });
		groups = found.map((group) => ({ ...group, x: group.x / scale, y: (2 * Math.atan(Math.exp((-group.y / scale) * (Math.PI / 180))) - Math.PI / 2) * (180 / Math.PI) }));
	}
	/** Puts each pin over its spot. Runs with every frame the map moves, so it touches nothing but a transform. */
	function settle() {
		if (!map || !pinLayer) return;
		const { clientWidth: w, clientHeight: h } = holder;
		for (const el of pinLayer.children as HTMLCollectionOf<HTMLElement>) {
			const { x, y } = map.project([Number(el.dataset.lng), Number(el.dataset.lat)]);
			const near = x > -80 && y > -80 && x < w + 80 && y < h + 80;
			el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
			el.toggleAttribute('data-off', !near);
		}
	}

	/** Finds room for each name: on its own side of the pin, else on the other, else not until the pin is pointed at. A name never covers a pin or another name. */
	function tidy() {
		settle();
		if (!map) return;
		const edge = holder.clientWidth;
		type Box = [left: number, top: number, right: number, bottom: number];
		const pins = [...(pinLayer.children as HTMLCollectionOf<HTMLElement>)].filter((el) => el.dataset.lng).map((el) => {
			const { x, y } = map!.project([Number(el.dataset.lng), Number(el.dataset.lat)]);
			const pin = el.querySelector<HTMLElement>('.pin');
			const half = (pin?.offsetWidth ?? 20) / 2;
			const name = el.querySelector<HTMLElement>('.name');
			return { x, y, half, name, first: el.classList.contains('top') };
		});
		const taken: Box[] = pins.map(({ x, y }) => [x - 14, y - 14, x + 14, y + 14]);
		const free = (box: Box, but: number) => box[0] > 0 && box[2] < edge && taken.every((other, i) => i === but || box[0] >= other[2] || box[2] <= other[0] || box[1] >= other[3] || box[3] <= other[1]);
		for (const [i, { x, y, half, name }] of [...pins.entries()].sort(([, p], [, q]) => Number(q.first) - Number(p.first))) {
			if (!name || name.classList.contains('hush')) continue;
			const wide = name.scrollWidth + 6;
			const sides = { right: [x + half, y - 15, x + half + wide, y + 15], left: [x - half - wide, y - 15, x - half, y + 15] } as Record<string, Box>;
			const wants = name.classList.contains('left') ? 'left' : 'right';
			const side = [wants, wants === 'left' ? 'right' : 'left'].find((one) => free(sides[one], i)) ?? (pins[i].first ? wants : 'none');
			name.dataset.side = side;
			if (side !== 'none') taken.push(sides[side]);
		}
	}

	function choose(group: Group, event: MouseEvent) {
		if (group.ids.length > 1) {
			event.preventDefault();
			const spots = group.ids.map((id) => byId.get(id)!);
			pause();
			// The pin that was pressed comes apart, so the keyboard goes on from the first place in it.
			map?.once('moveend', async () => {
				await tick();
				if (document.activeElement === document.body) focusOn(group.ids[0]);
			});
			map?.fitBounds(
				[
					[Math.min(...spots.map((p) => p.lng)), Math.min(...spots.map((p) => p.lat))],
					[Math.max(...spots.map((p) => p.lng)), Math.max(...spots.map((p) => p.lat))]
				],
				{ padding: room() * 1.6, maxZoom: 18.6, duration: still ? 0 : 800, essential: true, bearing: map.getBearing(), pitch: map.getPitch() }
			);
			return;
		}
		if (onselect) {
			event.preventDefault();
			onselect(group.ids[0]);
		}
	}
	const say = (group: Group) => {
		const spots = group.ids.map((id) => byId.get(id)!);
		const one = ({ n, name, approximate }: MapPoint) => `${n === undefined ? '' : `${n}. `}${approximate ? t('{name}, approximate', { name }) : name}`;
		return spots.length > 1 ? t('{group}: {places}. Come closer', { group: spots.length === Number(group.text) ? t.n(spots.length, '{n} place', '{n} places') : group.text, places: spots.map(one).join('; ') }) : one(spots[0]);
	};

	onMount(() => {
		const motion = matchMedia('(prefers-reduced-motion: reduce)');
		const scheme = matchMedia('(prefers-color-scheme: dark)');
		const calm = () => (still = motion.matches);
		calm();
		motion.addEventListener('change', calm);
		const recolor = () => map?.setStyle(mapStyle(looks()), { diff: true });
		scheme.addEventListener('change', recolor);
		// Streets that did not come are asked for again when the signal is back.
		const again = () => plain && !map && link && begin();
		addEventListener('online', again);
		return () => {
			gone = true;
			removeEventListener('online', again);
			motion.removeEventListener('change', calm);
			scheme.removeEventListener('change', recolor);
			pause();
			map?.remove();
		};
	});

	// A map may arrive while the page is open, or be taken away, or be replaced.
	let shown = '';
	$effect(() => {
		const url = link?.url ?? '';
		untrack(() => {
			if (url === shown) return;
			shown = url;
			if (map && url) return void map.setStyle(mapStyle(looks()), { diff: true });
			live = false;
			map?.remove();
			map = null;
			if (url) void begin();
		});
	});

	$effect(() => onplain?.(plain));

	async function begin() {
		const url = link!.url;
		try {
			if (!document.createElement('canvas').getContext('webgl2')) throw new Error('No WebGL');
			engine = await import('./engine.ts');
			if (whole) await engine.gather(url);
			if (gone || map || url !== link?.url) return;
			make();
			plain = false;
		} catch {
			// The drawn map stands in, and says so.
			if (!gone && !map) plain = true;
		}
	}

	function make() {
		const { maplibre } = engine;
		const box = link!.box;
		const wide = box ? Math.max(0.25, (box[2] - box[0]) * 4) : 0;
		const made = new maplibre.Map({
			container: holder,
			style: mapStyle(looks()),
			attributionControl: false,
			maplibreLogo: false,
			canvasContextAttributes: { preserveDrawingBuffer: paper },
			...(paper ? { pixelRatio: 2 } : {}),
			cooperativeGestures: inPage,
			bounds: bounds(),
			fitBoundsOptions: { padding: room(), maxZoom: nearest(), pitch: lean },
			pitch: lean,
			maxPitch: 70,
			maxZoom: 20,
			...(box ? { maxBounds: [[Math.max(-180, box[1] - wide), Math.max(-85, box[0] - wide)], [Math.min(180, box[3] + wide), Math.min(85, box[2] + wide)]] as [Spot, Spot] } : {}),
			// Only this archive is ever asked.
			transformRequest: (url) => ({ url: url.startsWith('archive:') || url.startsWith('blob:') || new URL(url, location.href).origin === location.origin ? url : 'data:,' }),
			locale: {
				// The frame around it has the name.
				'Map.Title': t('{label}. The arrow keys move it', { label: t('Map') }),
				'CooperativeGesturesHandler.WindowsHelpText': t('Hold Ctrl and scroll to come closer'),
				'CooperativeGesturesHandler.MacHelpText': t('Hold ⌘ and scroll to come closer'),
				'CooperativeGesturesHandler.MobileHelpText': t('Use two fingers to move the map')
			}
		});
		made.setPadding(pad);
		made.keyboard.enable();
		map = made;
		made.getCanvasContainer().appendChild(pinLayer);
		made.on('zoom', () => Math.abs(made.getZoom() - zoomNow) > 0.12 && regroup());
		made.on('zoomend', regroup);
		made.on('moveend', tidy);
		made.on('resize', tidy);
		made.on('render', settle);
		made.on('move', () => (turned = Math.abs(made.getBearing()) > 1 || Math.abs(made.getPitch() - lean) > 3));
		for (const by of ['dragstart', 'wheel', 'touchstart', 'rotatestart', 'pitchstart'] as const) {
			made.on(by, (event: { originalEvent?: Event }) => {
				if (!event.originalEvent) return;
				touched = performance.now();
				pause();
			});
		}
		made.on('error', ({ error }) => console.warn(error?.message ?? error));
		// A phone short of memory takes the drawing away, and may give it back.
		made.on('webglcontextlost', () => {
			live = full = false;
			plain = true;
		});
		made.on('webglcontextrestored', () => {
			made.once('idle', () => {
				plain = false;
				live = true;
			});
		});
		made.once('load', () => {
			if (gone) return;
			live = true;
			regroup();
			draw();
			onready?.(made);
		});
	}

	/** The route draws itself once, when it first appears. */
	function draw() {
		if (!line || still) {
			drawn = 1;
			return paintRoute();
		}
		const start = performance.now();
		const long = Math.min(2400, 900 + steps.at(-1)! * 0.6);
		const next = (now: number) => {
			if (gone) return;
			const t = Math.max(0, Math.min(1, (now - start) / long));
			drawn = t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2;
			paintRoute();
			if (t < 1) requestAnimationFrame(next);
		};
		requestAnimationFrame(next);
	}
	function paintRoute() {
		if (!map?.getLayer('route')) return;
		const { line: strong, casing } = routeColors(colors(), drawn, walked);
		map.setPaintProperty('route', 'line-gradient', strong);
		map.setPaintProperty('route-edge', 'line-gradient', casing);
	}

	const data = (name: string, value: unknown) => (map?.getSource(name) as { setData(value: unknown): void } | undefined)?.setData(value);
	// Each thing that changes touches only its own part of the map.
	$effect(() => {
		void [line];
		if (live) untrack(() => data('route', lineOf(line)));
	});
	$effect(() => {
		void walked;
		if (live) untrack(paintRoute);
	});
	$effect(() => {
		void areas;
		if (live) untrack(() => data('areas', circles(areas)));
	});
	$effect(() => {
		void you;
		if (live) untrack(() => (data('you', circles(you ? [{ ...you, meters: you.accuracy }] : [])), requestAnimationFrame(settle)));
	});
	$effect(() => {
		void [points, current, names];
		if (live) untrack(regroup);
	});
	$effect(() => {
		void groups;
		if (live) untrack(tidy);
	});
	$effect(() => {
		void pad;
		if (live) untrack(() => map!.easeTo({ padding: pad, duration: still ? 0 : 500, essential: true }));
	});
	let leant = false;
	$effect(() => {
		void tilt;
		if (!live) return;
		untrack(() => {
			if (!leant && !tilt) return void (leant = true);
			leant = true;
			map!.setStyle(mapStyle(looks()), { diff: true });
			map!.easeTo({ pitch: lean, duration: still ? 0 : 900, essential: true });
		});
	});
	let laid = '';
	$effect(() => {
		const now = top ? `${top.src} ${top.corners}` : '';
		const opacity = top?.opacity ?? 0;
		if (!live) return;
		untrack(() => {
			const old = map!.getSource('old') as { setCoordinates(corners: unknown): void } | undefined;
			if (old && top && laid.split(' ')[0] === top.src) {
				if (laid !== now) old.setCoordinates(top.corners);
				map!.setPaintProperty('old', 'raster-opacity', opacity);
			} else if (Boolean(top) !== Boolean(old) || laid !== now) map!.setStyle(mapStyle(looks()), { diff: true });
			laid = now;
		});
	});
	$effect(() => {
		if (!live) return;
		if (inPage && !full) map!.cooperativeGestures.enable();
		else map!.cooperativeGestures.disable();
		document.documentElement.style.overflow = full ? 'hidden' : '';
		requestAnimationFrame(() => map?.resize());
		return () => (document.documentElement.style.overflow = '');
	});
	/** The large map covers the page, so the keyboard stays in it. */
	function keys(event: KeyboardEvent) {
		if (!full) return;
		if (event.key === 'Escape') full = false;
		if (event.key !== 'Tab') return;
		const stops = [...frame.querySelectorAll<HTMLElement>('a, button, input, select, canvas')].filter((el) => el.tabIndex >= 0 && el.checkVisibility({ visibilityProperty: true }));
		const at = stops.indexOf(document.activeElement as HTMLElement);
		if (at >= 0 && at !== (event.shiftKey ? 0 : stops.length - 1)) return;
		event.preventDefault();
		stops.at(event.shiftKey ? -1 : 0)?.focus();
	}
	const percent = (part: number) => new Intl.NumberFormat(t.lang, { style: 'percent' }).format(part);
	const closer = (by: number) => {
		pause();
		map?.easeTo({ zoom: map.getZoom() + by, duration: still ? 0 : 350, essential: true });
	};
</script>

<svelte:window onkeydown={keys} />

{#if link}
	<div class="frame" class:live class:full class:paper style:--tall={tall} bind:this={frame} role={full ? 'dialog' : 'region'} aria-modal={full ? 'true' : undefined} aria-label={label}>
		<div class="drawn" style:padding-top="{plain ? pad.top : 0}px" style:padding-left="{plain && pad.left ? pad.left + 40 : 0}px">
			<div class="sketch" bind:clientHeight={space}><PlaceMap points={points.map((point) => ({ ...point }))} route={Boolean(route)} {you} {current} {streets} height={space || (typeof height === 'number' ? height : 460)} full={plain} {label} /></div>
			{#if plain}<p class="instead">{t('The street map cannot be shown here. This is a simple drawing instead.')}</p>{/if}
		</div>
		<div class="holder" bind:this={holder}></div>
		<div class="pins" bind:this={pinLayer}>
			{#each standing as group (group.key)}
				{@const point = byId.get(group.ids[0])}
				{#if point}
					<div class="at" data-lng={group.x} data-lat={group.y} class:top={group.ids.includes(current ?? '')}>
						<svelte:element
							this={group.ids.length === 1 && point.href ? 'a' : 'button'}
							href={group.ids.length === 1 ? point.href : undefined}
							type={group.ids.length === 1 && point.href ? undefined : 'button'}
							role={group.ids.length === 1 && point.href ? undefined : 'button'}
							class="pin"
							class:many={group.ids.length > 1}
							class:area={group.ids.length === 1 && point.approximate}
							class:pictured={group.ids.length === 1 && point.thumb && !point.approximate}
							class:current={point.id === current}
							aria-label={say(group)}
							aria-current={point.id === current ? 'true' : undefined}
							onclick={(event: MouseEvent) => choose(group, event)}
						>
							{#if group.ids.length === 1 && point.thumb && !point.approximate}
								<span class="face"><img src={point.thumb} alt="" loading="lazy" />{#if group.text}<b lang={t.own(group.text)}>{group.text}</b>{/if}</span>
							{:else if group.ids.length === 1 && point.approximate}
								<span class="face">{group.text || '≈'}</span>
							{:else}
								<span lang={t.own(group.text)} class="face" class:dot={!group.text}>{group.text}</span>
							{/if}
							{#if group.ids.length === 1}<span class="name {group.side ?? 'right'}" class:hush={!group.side} aria-hidden="true">{point.name}</span>{/if}
						</svelte:element>
					</div>
				{/if}
			{/each}
			{#if you}<div class="at top" data-lng={you.lng} data-lat={you.lat}><span class="you" role="img" aria-label={t('You are here')}></span></div>{/if}
		</div>
		{#if live && controls}
			<div class="tools">
				<button type="button" onclick={() => (full = !full)} aria-label={full ? t('Close the large map') : t('Make the map large')} title={full ? t('Close') : t('Large map')}>
					<svg viewBox="0 0 20 20" aria-hidden="true"><path d={full ? 'M5 5l10 10M15 5L5 15' : 'M4 8V4h4M12 4h4v4M16 12v4h-4M8 16H4v-4'} /></svg>
				</button>
				<div class="pair">
					<button type="button" onclick={() => closer(1)} aria-label={t('Closer')} title={t('Closer')}><svg viewBox="0 0 20 20" aria-hidden="true"><path d="M10 4.5v11M4.5 10h11" /></svg></button>
					<button type="button" onclick={() => closer(-1)} aria-label={t('Further away')} title={t('Further away')}><svg viewBox="0 0 20 20" aria-hidden="true"><path d="M4.5 10h11" /></svg></button>
				</div>
				<button type="button" onclick={() => fit()} aria-label={t('Show everything')} title={t('Show everything')} class:lit={turned}><svg viewBox="0 0 20 20" aria-hidden="true"><path d="M10 3.5l4 12-4-2.6-4 2.6z" /></svg></button>
			</div>
		{/if}
		{#if live && layer && !overlay}
			<div class="then">
				{#if overlays.length > 1}
					<select aria-label={t('Which old map')} value={layer.id} onchange={(event) => ((chosen = event.currentTarget.value), (sheer = null))}>{#each overlays as one (one.id)}<option value={one.id}>{one.date ? `${one.date}, ` : ''}{one.title}</option>{/each}</select>
				{:else}<span lang={t.own(layer.title)} class="title">{layer.title}</span>{/if}
				{#if layer.note}<span class="note">{layer.note}</span>{/if}
				<label><span>{t('Today')}</span><input type="range" min="0" max="1" step="0.01" value={strength} aria-valuetext={percent(strength)} oninput={(event) => (sheer = Number(event.currentTarget.value))} aria-label={t('From today’s streets to the old map')} /><span>{layer.date || t('Then')}</span></label>
			</div>
		{/if}
		{#if live}<a class="credit" href="https://www.openstreetmap.org/copyright" rel="noreferrer noopener" target="_blank">{t('© OpenStreetMap')}</a>{/if}
		<span class="probes" bind:this={probes} hidden>{#each COLOR_NAMES as name (name)}<i class={name}></i>{/each}</span>
	</div>
{:else if typeof height === 'string'}
	<div class="room" style:height bind:clientHeight={space}><PlaceMap points={points.map((point) => ({ ...point }))} route={Boolean(route)} {you} {current} {streets} height={space || 460} full {label} /></div>
{:else}
	<PlaceMap points={points.map((point) => ({ ...point }))} route={Boolean(route)} {you} {current} {streets} {height} {label} />
{/if}

<style>
	.frame {
		position: relative;
		width: 100%;
		height: min(var(--tall), 82svh);
		overflow: hidden;
		border-radius: 10px;
		background: var(--map-ground, color-mix(in srgb, var(--ground) 45%, #e8e0d0));
		font-family: var(--sans);
		isolation: isolate;
	}
	.frame.full {
		position: fixed;
		inset: 0;
		z-index: 1000;
		height: 100dvh;
		border-radius: 0;
	}
	/* A hairline inside the edge, so that the map sits in the page and does not float on it. */
	.frame::after {
		content: '';
		position: absolute;
		inset: 0;
		border-radius: inherit;
		box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--ink) 11%, transparent);
		pointer-events: none;
	}
	.drawn {
		position: absolute;
		inset: 0;
		display: grid;
		grid-template-rows: minmax(0, 1fr) auto;
		box-sizing: border-box;
	}
	.sketch {
		display: grid;
		align-content: center;
		min-height: 0;
		overflow: hidden;
	}
	.sketch :global(.wrap) {
		position: relative;
	}
	/* Drawn as high as the frame, so what is written under it goes on it. */
	.sketch :global(.credit) {
		position: absolute;
		right: 0.5rem;
		bottom: 0.4rem;
		margin: 0;
		background: color-mix(in srgb, var(--raised) 78%, transparent);
	}
	.instead {
		max-width: none;
		margin: 0;
		padding: 0.6rem 0.9rem calc(0.6rem + var(--map-foot, 0px));
		color: var(--ink);
		background: var(--raised);
		font-size: 0.92rem;
		line-height: 1.4;
	}
	.live .drawn {
		display: none;
	}
	.holder {
		position: absolute;
		inset: 0;
		opacity: 0;
		visibility: hidden;
		transition: opacity 0.6s var(--ease);
	}
	.live .holder {
		visibility: visible;
		opacity: 1;
	}

	/* The eight colors. An archive, or a page, can set any of the --map- names. */
	.probes .ground { color: var(--map-ground, color-mix(in srgb, var(--ground) 45%, #e8e0d0)); }
	.probes .water { color: var(--map-water, color-mix(in srgb, var(--ground) 26%, #a5c8d8)); }
	.probes .park { color: var(--map-park, color-mix(in srgb, var(--ground) 30%, #c3d6ac)); }
	.probes .street { color: var(--map-street, #ffffff); }
	.probes .building { color: var(--map-building, color-mix(in srgb, var(--ground) 22%, #dbd0bc)); }
	.probes .ink { color: var(--map-ink, var(--ink)); }
	.probes .label { color: var(--map-label, color-mix(in srgb, var(--ink) 66%, var(--ground))); }
	.probes .accent { color: var(--map-accent, var(--accent-text)); }
	@media (prefers-color-scheme: dark) {
		.frame { background: var(--map-ground, color-mix(in srgb, var(--ground) 45%, #2a323c)); }
		.probes .ground { color: var(--map-ground, color-mix(in srgb, var(--ground) 45%, #2a323c)); }
		.probes .water { color: var(--map-water, #1b4256); }
		.probes .park { color: var(--map-park, color-mix(in srgb, var(--ground) 34%, #2f5340)); }
		.probes .street { color: var(--map-street, color-mix(in srgb, var(--ground) 52%, #7f8894)); }
		.probes .building { color: var(--map-building, color-mix(in srgb, var(--ground) 52%, #596270)); }
		.probes .label { color: var(--map-label, color-mix(in srgb, var(--ink) 78%, var(--ground))); }
	}

	.pins {
		position: absolute;
		inset: 0;
		z-index: 2;
		pointer-events: none;
		visibility: hidden;
	}
	.live .pins {
		visibility: visible;
	}
	.at {
		position: absolute;
		top: 0;
		left: 0;
		width: 0;
		height: 0;
		will-change: transform;
	}
	.at:hover,
	.at:focus-within {
		z-index: 3;
	}
	.at.top {
		z-index: 2;
	}
	.at:global([data-off]) {
		visibility: hidden;
	}
	.pin {
		position: absolute;
		display: grid;
		place-items: center;
		width: 44px;
		height: 44px;
		margin: -22px 0 0 -22px;
		padding: 0;
		border: 0;
		border-radius: 50%;
		background: none;
		color: inherit;
		font: inherit;
		text-decoration: none;
		cursor: pointer;
		pointer-events: auto;
		animation: land 0.45s var(--ease) backwards;
	}
	@keyframes land {
		from {
			opacity: 0;
			scale: 0.5;
		}
	}
	.pin:focus-visible {
		outline: 3px solid var(--ink);
		outline-offset: -3px;
	}
	.face {
		position: relative;
		display: grid;
		place-items: center;
		min-width: 30px;
		height: 30px;
		padding: 0 0.3rem;
		border: 2.5px solid var(--raised);
		border-radius: 999px;
		background: var(--accent-text);
		color: var(--raised);
		font-size: 0.86rem;
		font-weight: 650;
		font-variant-numeric: tabular-nums;
		line-height: 1;
		white-space: nowrap;
		box-shadow: 0 1px 2px rgb(20 22 26 / 22%), 0 4px 12px rgb(20 22 26 / 18%);
		transition: scale 0.25s var(--ease), background 0.25s;
	}
	.face.dot {
		min-width: 18px;
		width: 18px;
		height: 18px;
		padding: 0;
		border-width: 3px;
	}
	.pin:hover .face,
	.pin:focus-visible .face {
		scale: 1.12;
	}
	.current .face {
		scale: 1.28;
		background: var(--ink);
	}
	.many .face {
		background: var(--raised);
		color: var(--accent-text);
		border-color: var(--accent-text);
	}
	.pictured .face {
		width: 44px;
		height: 44px;
		padding: 0;
	}
	.pictured img {
		width: 100%;
		height: 100%;
		border-radius: 50%;
		object-fit: cover;
	}
	.pictured b {
		position: absolute;
		right: -7px;
		top: -7px;
		display: grid;
		place-items: center;
		min-width: 21px;
		height: 21px;
		border: 2px solid var(--raised);
		border-radius: 999px;
		background: var(--accent-text);
		font-size: 0.72rem;
		font-weight: 650;
	}
	.current b {
		background: var(--ink);
	}
	/* An area has no pin: only its number or a wavy "about", in the middle of the shading. */
	.area .face {
		border-color: transparent;
		background: none;
		box-shadow: none;
		color: var(--accent-text);
		font-size: 1.05rem;
	}
	.name {
		position: absolute;
		top: 50%;
		max-width: min(15rem, 52vw);
		overflow: hidden;
		padding: 0.2rem 0.55rem;
		border-radius: 6px;
		background: color-mix(in srgb, var(--raised) 94%, transparent);
		color: var(--ink);
		font-size: 0.84rem;
		font-weight: 550;
		line-height: 1.3;
		text-overflow: ellipsis;
		white-space: nowrap;
		translate: 0 -50%;
		box-shadow: 0 1px 2px rgb(20 22 26 / 14%), 0 2px 8px rgb(20 22 26 / 10%);
		transition: opacity 0.2s;
	}
	.name.right,
	.name:global([data-side='right']) {
		right: auto;
		left: calc(100% - 4px);
	}
	.name.left:not(:global([data-side='right'])),
	.name:global([data-side='left']) {
		left: auto;
		right: calc(100% - 4px);
	}
	.pictured .name:global([data-side='right']) {
		left: calc(100% + 6px);
	}
	.pictured .name:global([data-side='left']) {
		right: calc(100% + 6px);
	}
	.name:is(.hush, :global([data-side='none'])) {
		opacity: 0;
		pointer-events: none;
	}
	.pin:hover .name:is(.hush, :global([data-side='none'])),
	.pin:focus-visible .name:is(.hush, :global([data-side='none'])) {
		opacity: 1;
	}
	.you {
		position: absolute;
		width: 20px;
		height: 20px;
		margin: -10px 0 0 -10px;
		border: 3.5px solid #fff;
		border-radius: 50%;
		background: #2f6fd6;
		box-shadow: 0 1px 3px rgb(20 22 26 / 35%), 0 3px 10px rgb(47 111 214 / 40%);
	}
	.you::after {
		content: '';
		position: absolute;
		inset: -3px;
		border-radius: 50%;
		background: #2f6fd6;
		opacity: 0;
		animation: pulse 2.6s ease-out infinite;
		z-index: -1;
	}
	@keyframes pulse {
		from { opacity: 0.45; scale: 1; }
		to { opacity: 0; scale: 2.8; }
	}

	.tools {
		position: absolute;
		top: 0.75rem;
		right: 0.75rem;
		z-index: 4;
		display: grid;
		gap: 0.5rem;
	}
	.tools button {
		display: grid;
		place-items: center;
		width: 44px;
		height: 44px;
		padding: 0;
		border: 0;
		border-radius: 10px;
		background: color-mix(in srgb, var(--raised) 92%, transparent);
		color: var(--ink-2);
		cursor: pointer;
		box-shadow: 0 1px 2px rgb(20 22 26 / 14%), 0 4px 14px rgb(20 22 26 / 10%);
		backdrop-filter: blur(8px);
	}
	.tools button:hover {
		color: var(--accent-text);
		background: var(--raised);
	}
	.pair {
		display: grid;
	}
	.pair button:first-child {
		border-radius: 10px 10px 0 0;
	}
	.pair button:last-child {
		border-radius: 0 0 10px 10px;
		border-top: 1px solid var(--rule);
	}
	.tools svg {
		width: 20px;
		height: 20px;
		fill: none;
		stroke: currentColor;
		stroke-width: 1.6;
		stroke-linecap: round;
		stroke-linejoin: round;
	}
	.tools .lit {
		color: var(--accent-text);
	}
	.then {
		position: absolute;
		left: 0.75rem;
		bottom: 0.75rem;
		z-index: 4;
		display: grid;
		gap: 0.15rem;
		width: min(19rem, calc(100% - 1.5rem));
		padding: 0.55rem 0.8rem 0.5rem;
		border-radius: 10px;
		background: color-mix(in srgb, var(--raised) 94%, transparent);
		color: var(--ink);
		font-size: 0.82rem;
		box-shadow: 0 1px 2px rgb(20 22 26 / 14%), 0 4px 14px rgb(20 22 26 / 10%);
		backdrop-filter: blur(8px);
	}
	.then .title {
		overflow: hidden;
		font-weight: 600;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.then .note {
		color: var(--ink-2);
	}
	.then select {
		min-height: 44px;
		width: 100%;
		font-size: 0.85rem;
	}
	.then label {
		display: flex;
		align-items: center;
		gap: 0.6rem;
		margin: 0;
		color: var(--ink-2);
		font-size: 0.78rem;
		font-weight: 400;
		white-space: nowrap;
	}
	.then input {
		flex: 1;
		min-width: 0;
		height: 32px;
		margin: 0;
		padding: 0;
		border-radius: 6px;
		accent-color: var(--accent-text);
	}
	/* On a phone the slider takes the foot of the map, and the credit moves above it. */
	@media (max-width: 40rem) {
		.then ~ .credit {
			top: 0.5rem;
			right: auto;
			bottom: auto;
			left: 0.5rem;
		}
	}
	.credit {
		position: absolute;
		right: 0.5rem;
		bottom: 0.4rem;
		z-index: 4;
		padding: 0.1rem 0.45rem;
		border-radius: 5px;
		background: color-mix(in srgb, var(--raised) 78%, transparent);
		color: var(--ink-2);
		font-size: 0.7rem;
		text-decoration: none;
	}
	.credit:hover {
		text-decoration: underline;
	}

	/* The few rules MapLibre needs for itself. */
	.holder:global(.maplibregl-map) {
		position: absolute;
		overflow: hidden;
		-webkit-tap-highlight-color: transparent;
	}
	.holder :global(.maplibregl-canary) {
		background-color: salmon;
	}
	.holder :global(.maplibregl-canvas) {
		position: absolute;
		top: 0;
		left: 0;
	}
	.holder :global(.maplibregl-canvas:focus-visible) {
		outline: 3px solid var(--accent-text);
		outline-offset: -3px;
	}
	.holder :global(.maplibregl-canvas-container.maplibregl-interactive) {
		cursor: grab;
		user-select: none;
	}
	.holder :global(.maplibregl-canvas-container.maplibregl-interactive:active) {
		cursor: grabbing;
	}
	.holder :global(.maplibregl-canvas-container.maplibregl-touch-zoom-rotate),
	.holder :global(.maplibregl-canvas-container.maplibregl-touch-zoom-rotate .maplibregl-canvas) {
		touch-action: pan-x pan-y;
	}
	.holder :global(.maplibregl-canvas-container.maplibregl-touch-drag-pan),
	.holder :global(.maplibregl-canvas-container.maplibregl-touch-drag-pan .maplibregl-canvas) {
		touch-action: pinch-zoom;
	}
	.holder :global(.maplibregl-canvas-container.maplibregl-touch-zoom-rotate.maplibregl-touch-drag-pan),
	.holder :global(.maplibregl-canvas-container.maplibregl-touch-zoom-rotate.maplibregl-touch-drag-pan .maplibregl-canvas) {
		touch-action: none;
	}
	.holder :global(.maplibregl-canvas-container.maplibregl-touch-drag-pan.maplibregl-cooperative-gestures),
	.holder :global(.maplibregl-canvas-container.maplibregl-touch-drag-pan.maplibregl-cooperative-gestures .maplibregl-canvas) {
		touch-action: pan-x pan-y;
	}
	.holder :global(.maplibregl-control-container) {
		display: none;
	}
	.holder :global(.maplibregl-cooperative-gesture-screen) {
		position: absolute;
		left: 50%;
		bottom: 1rem;
		z-index: 5;
		max-width: 90%;
		padding: 0.5rem 0.9rem;
		border-radius: 999px;
		background: color-mix(in srgb, var(--ink) 88%, transparent);
		color: var(--ground);
		font-size: 0.86rem;
		text-align: center;
		translate: -50% 0;
		opacity: 0;
		pointer-events: none;
		transition: opacity 0.5s 0.9s;
	}
	.holder :global(.maplibregl-cooperative-gesture-screen.maplibregl-show) {
		opacity: 1;
		transition: opacity 0.1s;
	}
	.holder :global(.maplibregl-cooperative-gesture-screen .maplibregl-mobile-message) {
		display: none;
	}
	@media (hover: none), (width <= 480px) {
		.holder :global(.maplibregl-cooperative-gesture-screen .maplibregl-desktop-message) {
			display: none;
		}
		.holder :global(.maplibregl-cooperative-gesture-screen .maplibregl-mobile-message) {
			display: block;
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.pin,
		.you::after {
			animation: none;
		}
		.holder,
		.face {
			transition: none;
		}
	}
	@media print {
		.frame {
			height: auto;
		}
		.live .drawn {
			position: static;
			display: block;
		}
		.holder,
		.pins,
		.tools,
		.then,
		.credit {
			display: none;
		}
		/* A map made for printing prints as it stands. */
		.live.paper {
			height: var(--tall);
			break-inside: avoid;
			print-color-adjust: exact;
			-webkit-print-color-adjust: exact;
		}
		.live.paper .drawn {
			display: none;
		}
		.live.paper .holder,
		.live.paper .pins,
		.live.paper .credit {
			display: block;
		}
	}
	.room {
		overflow: hidden;
	}
	.room :global(.map) {
		border: 0;
		border-radius: 0;
	}
</style>
