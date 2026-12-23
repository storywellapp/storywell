/**
 * MapLibre GL JS (BSD, static/licenses/maplibre.txt), fetched only when a map is
 * on the page, and taught to read the archive's own map file.
 */
import * as maplibre from 'maplibre-gl';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
import { PMTiles } from 'pmtiles';
import { Held, holdMap } from './held.ts';

export { maplibre };

const open = new Map<string, PMTiles>();
let ready = false;
/** The map's worker, brought here by the page. Safari does not look in the kept copy of a walk when a worker asks for its own program. */
let brought = '';

function start() {
	if (ready) return;
	ready = true;
	maplibre.setWorkerUrl(brought || new URL(workerUrl, location.href).href);
	maplibre.addProtocol('archive', async ({ url }, stop) => {
		const [, key, z, x, y] = /^archive:\/\/(.+)\/(\d+)\/(\d+)\/(\d+)$/.exec(url) ?? [];
		const tile = await open.get(key)?.getZxy(Number(z), Number(x), Number(y), stop.signal);
		// Not kept: the map then uses the square further out.
		if (!tile) throw new maplibre.AJAXError(404, 'Not kept', url, new Blob());
		return { data: tile.data };
	});
}

const named = (url: string, whole: boolean) => `${whole ? 'held' : 'asked'}${new URL(url, location.href).pathname}`;

/** Brings a whole map file here first. It fails when the file does not come, and may be asked for again. */
export async function gather(url: string): Promise<void> {
	const key = named(url, true);
	if (open.has(key)) return;
	const held = new Held(new URL(url, location.href).href);
	const [program] = await Promise.all([fetch(workerUrl), held.whole]);
	if (program.ok) brought ||= URL.createObjectURL(new Blob([await program.blob()], { type: 'text/javascript' }));
	open.set(key, new PMTiles(held));
}

/** Gets a map file ready, all of it for a walk where the signal comes and goes, and gives back the address its squares are asked for at. */
export function tilesOf(url: string, whole: boolean): string {
	start();
	const key = named(url, whole);
	if (!open.has(key)) {
		const from = new URL(url, location.href).href;
		open.set(key, whole ? holdMap(from) : new PMTiles(from));
	}
	return `archive://${key}/{z}/{x}/{y}`;
}
