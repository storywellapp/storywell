/**
 * How the map looks, as a function of eight colors. Everything else is mixed
 * from them, so the map belongs to the archive it is in. It is drawn for the
 * Protomaps layout, version 4: https://docs.protomaps.com/basemaps/layers
 */
import type { ExpressionSpecification, FilterSpecification, GeoJSONSourceSpecification, LayerSpecification, StyleSpecification } from 'maplibre-gl';
import type { Spot } from '../shared/route.ts';

export const COLOR_NAMES = ['ground', 'water', 'park', 'street', 'building', 'ink', 'label', 'accent'] as const;
export type MapColors = Record<(typeof COLOR_NAMES)[number], string>;
type RGB = [number, number, number];

/** Reads a color the way a browser reports it, including what color-mix gives. */
export function readColor(text: string): RGB | null {
	const hex = /^#([0-9a-f]{6})$/i.exec(text)?.[1];
	if (hex) return [0, 2, 4].map((at) => parseInt(hex.slice(at, at + 2), 16)) as RGB;
	const found = /^(rgba?|oklab|oklch|color)\(([^)]*)\)$/.exec(text.trim());
	if (!found) return null;
	const [, kind, inside] = found;
	const values = inside.replace(/^srgb\s+/, '').split(/[\s,/]+/).filter(Boolean).map((part) => (part === 'none' ? 0 : part.endsWith('%') ? parseFloat(part) / 100 : parseFloat(part)));
	const [a, b, c] = values;
	if (values.length < 3 || [a, b, c].some(Number.isNaN) || (kind === 'color' && !inside.startsWith('srgb '))) return null;
	const byte = (value: number) => Math.round(Math.max(0, Math.min(1, value)) * 255);
	if (kind.startsWith('rgb')) return [a, b, c].map((value) => byte(value / 255)) as RGB;
	if (kind === 'color') return [a, b, c].map(byte) as RGB;
	const [x, y] = kind === 'oklch' ? [b * Math.cos((c * Math.PI) / 180), b * Math.sin((c * Math.PI) / 180)] : [b, c];
	const [l, m, s] = [a + 0.3963377774 * x + 0.2158037573 * y, a - 0.1055613458 * x - 0.0638541728 * y, a - 0.0894841775 * x - 1.291485548 * y].map((value) => value ** 3);
	return [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s].map((value) =>
		byte(value <= 0.0031308 ? 12.92 * value : 1.055 * value ** (1 / 2.4) - 0.055)
	) as RGB;
}

const toHex = (rgb: RGB) => `#${rgb.map((value) => Math.round(value).toString(16).padStart(2, '0')).join('')}`;
const rgb = (color: string): RGB => readColor(color) ?? [128, 128, 128];
/** So much of the second color in the first. */
export const mix = (a: string, b: string, share: number): string => {
	const [from, to] = [rgb(a), rgb(b)];
	return toHex(from.map((value, i) => value + (to[i] - value) * share) as RGB);
};
export const see = (color: string, opacity: number): string => `rgba(${rgb(color).join(',')},${opacity})`;
export const isDark = (color: string): boolean => {
	const [r, g, b] = rgb(color);
	return 0.299 * r + 0.587 * g + 0.114 * b < 110;
};

type E = ExpressionSpecification;
/** Grows smoothly with each step closer. Pairs of zoom and size. */
const grow = (...stops: [number, number][]): E => ['interpolate', ['exponential', 1.7], ['zoom'], ...stops.flat()] as unknown as E;
const step = (...stops: [number, number][]): E => ['interpolate', ['linear'], ['zoom'], ...stops.flat()] as unknown as E;
const kind = (...kinds: string[]): FilterSpecification => ['in', ['get', 'kind'], ['literal', kinds]] as FilterSpecification;
const both = (...parts: unknown[]): FilterSpecification => ['all', ...parts] as FilterSpecification;
const detail = (...kinds: string[]): E => ['in', ['coalesce', ['get', 'kind_detail'], ''], ['literal', kinds]] as unknown as E;

const GREEN = ['park', 'garden', 'golf_course', 'nature_reserve', 'national_park', 'recreation_ground', 'village_green', 'dog_park', 'zoo', 'playground', 'cemetery', 'protected_area'];
const WILD = ['wood', 'forest', 'scrub', 'grassland', 'meadow', 'grass', 'orchard', 'wetland', 'farmland'];
/** Places people steer by. The rest is left out: a map of a walk is not a list of shops. */
const KNOWN = ['park', 'cemetery', 'school', 'university', 'college', 'library', 'museum', 'place_of_worship', 'station', 'townhall', 'hospital', 'stadium', 'courthouse', 'theatre', 'nature_reserve'];

const WIDTHS = {
	highway: [[6, 0.4], [10, 1.4], [13, 3.4], [16, 15], [18, 44], [20, 150]],
	major: [[8, 0.3], [11, 1], [13, 2.6], [16, 13], [18, 38], [20, 130]],
	minor: [[12, 0.3], [14, 1.6], [16, 8.5], [18, 27], [20, 95]],
	lane: [[14, 0.3], [16, 3.6], [18, 13], [20, 46]]
} as const;
type Road = keyof typeof WIDTHS;
const wide = (road: Road, more = 0): E => grow(...WIDTHS[road].map(([zoom, size]) => [zoom, size + (more ? Math.min(more, 0.4 + size * 0.5) : 0)] as [number, number]));

export interface Looks {
	colors: MapColors;
	/** Where the squares are, with {z}, {x} and {y}. */
	tiles: string;
	deepest: number;
	/** Where the letters are, with {fontstack} and {range}. */
	glyphs: string;
	tilt: boolean;
	route: Spot[] | null;
	/** How much of the route has been drawn, and how much has been walked, from 0 to 1. */
	drawn: number;
	walked: number;
	areas: { lng: number; lat: number; meters: number }[];
	you: { lng: number; lat: number; accuracy: number } | null;
	overlay: { src: string; corners: [Spot, Spot, Spot, Spot]; opacity: number } | null;
}

/** Pixels that one meter takes up at zoom 0, at this latitude. */
const pixel = (lat: number) => 512 / (40075016.686 * Math.cos((lat * Math.PI) / 180));
/** A circle that keeps its size on the ground. */
const onGround: E = ['interpolate', ['exponential', 2], ['zoom'], 0, ['get', 'r'], 22, ['*', ['get', 'r'], 2 ** 22]] as unknown as E;
type Data = Exclude<GeoJSONSourceSpecification['data'], string>;
const collection = (features: unknown[]) => ({ type: 'FeatureCollection', features }) as unknown as Data;
export const circles = (spots: { lng: number; lat: number; meters: number }[]): Data =>
	collection(spots.map(({ lng, lat, meters }) => ({ type: 'Feature', properties: { r: meters * pixel(lat) }, geometry: { type: 'Point', coordinates: [lng, lat] } })));
export const lineOf = (route: Spot[] | null): Data => collection(route && route.length > 1 ? [{ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: route } }] : []);

/** The route's colors along its length: walked, still to walk, and not drawn yet. */
export function along(walked: string, ahead: string, drawn: number, done: number): E {
	const clear = 'rgba(0,0,0,0)';
	const hold = (value: number) => Math.max(0, Math.min(1, value));
	const [end, at] = [hold(drawn), Math.min(hold(done), hold(drawn))];
	const out: unknown[] = ['step', ['line-progress'], at > 0 ? walked : end > 0 ? ahead : clear];
	if (at > 0 && at < end) out.push(at, ahead);
	if (end > 0 && end < 1) out.push(end, clear);
	// A step needs at least one stop.
	if (out.length === 3) out.push(1, out[2]);
	return out as unknown as E;
}

export function routeColors(colors: MapColors, drawn: number, walked: number): { line: E; casing: E } {
	const casing = isDark(colors.ground) ? mix(colors.ground, '#000000', 0.45) : '#ffffff';
	return { line: along(colors.accent, mix(colors.accent, colors.ground, 0.42), drawn, walked), casing: along(casing, casing, drawn, 0) };
}

export function mapStyle(looks: Looks): StyleSpecification {
	const { colors, tilt } = looks;
	const { ground, water, park, street, building, ink, label, accent } = colors;
	const dark = isDark(ground);
	const casing = dark ? mix(ground, '#000000', 0.35) : mix(ground, ink, 0.15);
	const highway = dark ? mix(street, ground, 0.3) : mix(mix(street, ground, 0.35), accent, 0.07);
	const halo = see(ground, 0.92);
	const water2 = mix(water, ink, dark ? 0.45 : 0.55);
	const park2 = mix(park, ink, dark ? 0.5 : 0.55);
	const source = 'streets';
	const not = (one: unknown) => ['!', one];
	const tunnel = ['has', 'is_tunnel'];
	const small = detail('service', 'track');

	const roadFilter: Record<Road, FilterSpecification> = {
		highway: both(kind('highway'), not(tunnel)),
		major: both(kind('major_road'), not(tunnel)),
		minor: both(kind('minor_road'), not(small), not(tunnel)),
		lane: both(kind('minor_road'), small, not(tunnel))
	};
	const roads = (['lane', 'minor', 'major', 'highway'] as const).map((road) => ({ road, filter: roadFilter[road], minzoom: WIDTHS[road][0][0] }));
	const line = { 'line-cap': 'round', 'line-join': 'round' } as const;

	const layers: LayerSpecification[] = [
		{ id: 'ground', type: 'background', paint: { 'background-color': ground } },
		{ id: 'wild', type: 'fill', source, 'source-layer': 'landuse', filter: kind(...WILD), paint: { 'fill-color': mix(ground, park, 0.55), 'fill-opacity': step([9, 0.4], [14, 0.9]) } },
		{ id: 'park', type: 'fill', source, 'source-layer': 'landuse', filter: kind(...GREEN), paint: { 'fill-color': park } },
		{ id: 'yard', type: 'fill', source, 'source-layer': 'landuse', minzoom: 13, filter: kind('school', 'university', 'college', 'hospital', 'kindergarten'), paint: { 'fill-color': mix(ground, accent, dark ? 0.07 : 0.045) } },
		{ id: 'pitch', type: 'fill', source, 'source-layer': 'landuse', minzoom: 14, filter: kind('pitch'), paint: { 'fill-color': mix(park, ink, 0.05) } },
		{ id: 'square', type: 'fill', source, 'source-layer': 'landuse', minzoom: 14, filter: kind('pedestrian', 'platform', 'pier'), paint: { 'fill-color': mix(ground, street, 0.6) } },
		{ id: 'runway', type: 'fill', source, 'source-layer': 'landuse', minzoom: 10, filter: kind('runway', 'taxiway'), paint: { 'fill-color': mix(ground, street, 0.7) } },
		{ id: 'water', type: 'fill', source, 'source-layer': 'water', filter: ['==', ['geometry-type'], 'Polygon'], paint: { 'fill-color': water, 'fill-outline-color': mix(water, ink, 0.1) } },
		{ id: 'river', type: 'line', source, 'source-layer': 'water', minzoom: 9, filter: both(['==', ['geometry-type'], 'LineString'], detail('river', 'canal', 'stream')), layout: line, paint: { 'line-color': water, 'line-width': ['interpolate', ['exponential', 1.7], ['zoom'], 9, ['match', ['get', 'kind_detail'], 'stream', 0, 0.8], 14, ['match', ['get', 'kind_detail'], 'stream', 1, 3], 18, ['match', ['get', 'kind_detail'], 'stream', 7, 24]] as unknown as E } },
		{ id: 'under', type: 'line', source, 'source-layer': 'roads', minzoom: 12, filter: both(kind('highway', 'major_road', 'minor_road'), tunnel), layout: line, paint: { 'line-color': mix(ground, casing, 0.5), 'line-width': wide('minor'), 'line-dasharray': [1.2, 1.6] } },
		{ id: 'path', type: 'line', source, 'source-layer': 'roads', minzoom: 14, filter: both(kind('path'), not(detail('sidewalk', 'crossing', 'corridor'))), layout: { 'line-join': 'round' }, paint: { 'line-color': dark ? mix(ground, ink, 0.26) : mix(ground, ink, 0.24), 'line-width': grow([14, 0.6], [16, 1.3], [18, 2.6], [20, 6]), 'line-dasharray': [2.4, 1.6] } },
		// A soft edge under every road first, and then the roads, so that crossings run into each other.
		...roads.map(({ road, filter, minzoom }): LayerSpecification => ({ id: `${road}-edge`, type: 'line', source, 'source-layer': 'roads', minzoom, filter, layout: line, paint: { 'line-color': casing, 'line-width': wide(road, 1.7), 'line-opacity': step([minzoom, 0], [minzoom + 1.5, 1]) } })),
		...roads.map(({ road, filter, minzoom }): LayerSpecification => ({ id: road, type: 'line', source, 'source-layer': 'roads', minzoom, filter, layout: line, paint: { 'line-color': road === 'highway' ? highway : street, 'line-width': wide(road) } })),
		{ id: 'rail', type: 'line', source, 'source-layer': 'roads', minzoom: 11, filter: both(kind('rail'), not(tunnel), not(detail('subway'))), paint: { 'line-color': mix(ground, ink, 0.24), 'line-width': grow([11, 0.5], [15, 1.1], [18, 2.4]) } },
		{ id: 'sleepers', type: 'line', source, 'source-layer': 'roads', minzoom: 14.5, filter: both(kind('rail'), not(tunnel), not(detail('subway'))), paint: { 'line-color': mix(ground, ink, 0.24), 'line-width': grow([14.5, 3], [18, 9]), 'line-dasharray': [0.25, 1.9] } },
		{ id: 'border', type: 'line', source, 'source-layer': 'boundaries', maxzoom: 11, filter: ['<=', ['coalesce', ['get', 'kind_detail'], 9], 4] as FilterSpecification, paint: { 'line-color': mix(ground, ink, 0.28), 'line-width': 0.8, 'line-dasharray': [3, 2] } }
	];

	if (looks.overlay) layers.push({ id: 'old', type: 'raster', source: 'old', paint: { 'raster-opacity': looks.overlay.opacity, 'raster-fade-duration': 0, 'raster-resampling': 'linear' } });

	// Buildings lie flat, or stand up when the map is tilted.
	const height: E = ['max', ['coalesce', ['get', 'height'], 6], 3];
	const base: E = ['coalesce', ['get', 'min_height'], 0];
	if (tilt)
		layers.push({
			id: 'buildings',
			type: 'fill-extrusion',
			source,
			'source-layer': 'buildings',
			minzoom: 13,
			filter: kind('building', 'building_part'),
			paint: {
				// Taller is a little lighter, so that a tower stands out from the roofs around it.
				'fill-extrusion-color': ['interpolate', ['linear'], height, 0, mix(building, ground, 0.25), 40, dark ? mix(building, '#ffffff', 0.05) : mix(building, ground, 0.5), 160, dark ? mix(building, '#ffffff', 0.12) : mix(ground, '#ffffff', 0.4)],
				'fill-extrusion-height': ['interpolate', ['linear'], ['zoom'], 13.5, 0, 15, height],
				'fill-extrusion-base': ['interpolate', ['linear'], ['zoom'], 13.5, 0, 15, base],
				'fill-extrusion-opacity': looks.overlay ? 0.35 : 0.93,
				'fill-extrusion-vertical-gradient': true
			}
		});
	else if (!looks.overlay)
		layers.push(
			// The same shapes again, a little down and to the right, as a shadow.
			{ id: 'shade', type: 'fill', source, 'source-layer': 'buildings', minzoom: 15, filter: kind('building'), paint: { 'fill-color': dark ? '#000000' : ink, 'fill-opacity': step([15, 0], [16, dark ? 0.3 : 0.07]), 'fill-translate': ['interpolate', ['exponential', 1.7], ['zoom'], 15, ['literal', [0.4, 0.8]], 18, ['literal', [2.4, 4]]] as unknown as E, 'fill-antialias': false } },
			{ id: 'buildings', type: 'fill', source, 'source-layer': 'buildings', minzoom: 13, filter: kind('building'), paint: { 'fill-color': building, 'fill-opacity': step([13, 0], [14.5, 1]), 'fill-outline-color': mix(building, ink, dark ? 0.12 : 0.13) } }
		);

	const { line: routeLine, casing: routeCasing } = routeColors(colors, looks.drawn, looks.walked);
	layers.push(
		{ id: 'areas-soft', type: 'circle', source: 'areas', paint: { 'circle-radius': onGround, 'circle-color': accent, 'circle-opacity': 0.13, 'circle-blur': 0.55, 'circle-pitch-alignment': 'map' } },
		{ id: 'areas', type: 'circle', source: 'areas', paint: { 'circle-radius': onGround, 'circle-color': accent, 'circle-opacity': 0.09, 'circle-blur': 0.12, 'circle-pitch-alignment': 'map' } },
		{ id: 'route-edge', type: 'line', source: 'route', layout: line, paint: { 'line-width': grow([11, 5], [14, 8], [16, 11], [18, 17], [20, 30]), 'line-gradient': routeCasing } },
		{ id: 'route', type: 'line', source: 'route', layout: line, paint: { 'line-width': grow([11, 2.5], [14, 4.4], [16, 6.4], [18, 10], [20, 18]), 'line-gradient': routeLine } },
		{ id: 'you', type: 'circle', source: 'you', paint: { 'circle-radius': onGround, 'circle-color': '#2f6fd6', 'circle-opacity': 0.14, 'circle-stroke-color': '#2f6fd6', 'circle-stroke-width': 1, 'circle-stroke-opacity': 0.35, 'circle-pitch-alignment': 'map' } }
	);

	const name: E = ['get', 'name'];
	const road = (id: string, filter: FilterSpecification, minzoom: number, size: E, color: string, font = 'regular'): LayerSpecification => ({
		id,
		type: 'symbol',
		source,
		'source-layer': 'roads',
		minzoom,
		filter: both(['has', 'name'], filter),
		layout: { 'symbol-placement': 'line', 'symbol-spacing': 420, 'text-field': name, 'text-font': [font], 'text-size': size, 'text-letter-spacing': 0.015, 'text-max-angle': 28, 'text-padding': 6, 'text-pitch-alignment': 'map', 'text-rotation-alignment': 'map' },
		paint: { 'text-color': color, 'text-halo-color': halo, 'text-halo-width': 1.6 }
	});
	const quiet = mix(label, ground, 0.12);
	layers.push(
		road('name-lane', roadFilter.lane, 17, step([17, 10], [19, 12]), quiet),
		road('name-path', both(kind('path'), not(detail('sidewalk', 'crossing'))), 16.5, step([16, 10], [19, 12]), quiet, 'italic'),
		road('name-highway', kind('highway'), 13, step([13, 10], [17, 12.5]), quiet),
		{ id: 'name-river', type: 'symbol', source, 'source-layer': 'water', minzoom: 12, filter: both(['has', 'name'], ['==', ['geometry-type'], 'LineString']), layout: { 'symbol-placement': 'line', 'symbol-spacing': 500, 'text-field': name, 'text-font': ['italic'], 'text-size': step([12, 11], [17, 14]), 'text-letter-spacing': 0.06 }, paint: { 'text-color': water2, 'text-halo-color': halo, 'text-halo-width': 1.4 } },
		{ id: 'name-lake', type: 'symbol', source, 'source-layer': 'water', filter: both(['has', 'name'], ['!=', ['geometry-type'], 'LineString']), layout: { 'text-field': name, 'text-font': ['italic'], 'text-size': step([3, 11], [15, 13]), 'text-max-width': 7, 'text-letter-spacing': 0.06 }, paint: { 'text-color': water2, 'text-halo-color': see(water, 0.8), 'text-halo-width': 1.2 } },
		{
			id: 'name-known',
			type: 'symbol',
			source,
			'source-layer': 'pois',
			minzoom: 15,
			filter: both(['has', 'name'], kind(...KNOWN), ['any', ['>=', ['zoom'], 16.8], kind('park', 'cemetery', 'university', 'nature_reserve', 'stadium', 'station', 'museum')]),
			layout: { 'text-field': name, 'text-font': ['match', ['get', 'kind'], ['park', 'cemetery', 'garden', 'nature_reserve'], ['literal', ['italic']], ['literal', ['regular']]] as unknown as E, 'text-size': step([15, 10.5], [18, 12.5]), 'text-max-width': 8, 'text-line-height': 1.15, 'text-padding': 22, 'symbol-sort-key': ['coalesce', ['get', 'min_zoom'], 20] },
			paint: { 'text-color': ['match', ['get', 'kind'], ['park', 'cemetery', 'garden', 'nature_reserve'], park2, mix(label, ground, 0.2)], 'text-halo-color': halo, 'text-halo-width': 1.4, 'text-opacity': step([15, 0], [15.5, 1]) }
		},
		road('name-minor', roadFilter.minor, 15, step([15, 10], [17, 12], [19, 14]), quiet),
		road('name-major', kind('major_road'), 13, step([13, 10.5], [16, 12.5], [19, 15]), label),
		{ id: 'name-quarter', type: 'symbol', source, 'source-layer': 'places', minzoom: 12, maxzoom: 17, filter: kind('neighbourhood', 'macrohood'), layout: { 'text-field': name, 'text-font': ['medium'], 'text-transform': 'uppercase', 'text-size': step([12, 9.5], [16, 12.5]), 'text-letter-spacing': 0.16, 'text-max-width': 7, 'text-line-height': 1.3, 'text-padding': 18 }, paint: { 'text-color': mix(label, accent, 0.35), 'text-halo-color': halo, 'text-halo-width': 1.6, 'text-opacity': step([15.5, 0.95], [17, 0]) } },
		{ id: 'name-town', type: 'symbol', source, 'source-layer': 'places', maxzoom: 15, filter: kind('locality'), layout: { 'text-field': name, 'text-font': ['medium'], 'text-size': ['interpolate', ['linear'], ['zoom'], 3, ['interpolate', ['linear'], ['coalesce', ['get', 'population_rank'], 1], 1, 8, 14, 13], 12, ['interpolate', ['linear'], ['coalesce', ['get', 'population_rank'], 1], 1, 12, 14, 22]] as unknown as E, 'text-max-width': 8, 'symbol-sort-key': ['-', 0, ['coalesce', ['get', 'population_rank'], 0]] }, paint: { 'text-color': ink, 'text-halo-color': halo, 'text-halo-width': 1.8, 'text-opacity': step([13, 1], [15, 0]) } },
		{ id: 'name-land', type: 'symbol', source, 'source-layer': 'places', maxzoom: 7, filter: kind('country', 'region'), layout: { 'text-field': name, 'text-font': ['medium'], 'text-transform': 'uppercase', 'text-size': step([2, 9], [7, 13]), 'text-letter-spacing': 0.14, 'text-max-width': 7 }, paint: { 'text-color': quiet, 'text-halo-color': halo, 'text-halo-width': 1.4 } }
	);

	return {
		version: 8,
		glyphs: looks.glyphs,
		// Far off, a tilted map fades into the ground instead of ending in a line.
		sky: { 'sky-color': mix(ground, water, 0.35), 'horizon-color': ground, 'fog-color': ground, 'sky-horizon-blend': 0.8, 'horizon-fog-blend': 0.7, 'fog-ground-blend': 0.55, 'atmosphere-blend': 0 },
		light: { anchor: 'viewport', color: dark ? '#e6ebf5' : '#fffbf4', intensity: dark ? 0.24 : 0.17, position: [1.3, 215, 32] },
		transition: { duration: 0, delay: 0 },
		sources: {
			// `sparse` fills a square that was not kept from the one further out.
			[source]: { type: 'vector', tiles: [looks.tiles], minzoom: 0, maxzoom: looks.deepest, sparse: true } as StyleSpecification['sources'][string],
			areas: { type: 'geojson', data: circles(looks.areas) },
			route: { type: 'geojson', lineMetrics: true, tolerance: 0.1, data: lineOf(looks.route) },
			you: { type: 'geojson', data: circles(looks.you ? [{ ...looks.you, meters: looks.you.accuracy }] : []) },
			...(looks.overlay ? { old: { type: 'image', url: looks.overlay.src, coordinates: looks.overlay.corners } } : {})
		},
		layers
	};
}
