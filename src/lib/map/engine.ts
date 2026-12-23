/**
 * MapLibre GL JS (BSD, static/licenses/maplibre.txt), fetched only when a map is
 * on the page, and taught to read the archive's own map file.
 */
import * as maplibre from 'maplibre-gl';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
import { FetchSource, PMTiles, type Source } from 'pmtiles';

export { maplibre };

/** The whole file, held in memory, for a walk where the signal comes and goes. */
class Held implements Source {
	#whole: Promise<ArrayBuffer>;
	constructor(private url: string) {
		this.#whole = fetch(url).then((response) => {
			if (!response.ok) throw new maplibre.AJAXError(response.status, response.statusText, url, new Blob());
			return response.arrayBuffer();
		});
	}
	getKey = () => `held:${this.url}`;
	getBytes = async (offset: number, length: number) => ({ data: (await this.#whole).slice(offset, offset + length) });
}

const open = new Map<string, PMTiles>();
let ready = false;

function start() {
	if (ready) return;
	ready = true;
	maplibre.setWorkerUrl(new URL(workerUrl, location.href).href);
	maplibre.addProtocol('archive', async ({ url }, stop) => {
		const [, key, z, x, y] = /^archive:\/\/(.+)\/(\d+)\/(\d+)\/(\d+)$/.exec(url) ?? [];
		const tile = await open.get(key)?.getZxy(Number(z), Number(x), Number(y), stop.signal);
		// Not kept: the map then uses the square further out.
		if (!tile) throw new maplibre.AJAXError(404, 'Not kept', url, new Blob());
		return { data: tile.data };
	});
}

/** Gets a map file ready, and gives back the address its squares are asked for at. */
export function tilesOf(url: string, whole: boolean): string {
	start();
	const key = `${whole ? 'held' : 'asked'}${new URL(url, location.href).pathname}`;
	if (!open.has(key)) {
		const from = new URL(url, location.href).href;
		open.set(key, new PMTiles(whole ? new Held(from) : new FetchSource(from)));
	}
	return `archive://${key}/{z}/{x}/{y}`;
}
