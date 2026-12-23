import { PMTiles, type Source } from 'pmtiles';

/** A whole map file, held in memory. */
export class Held implements Source {
	readonly whole: Promise<ArrayBuffer>;
	readonly url: string;
	constructor(url: string) {
		this.url = url;
		this.whole = fetch(url).then((response) => {
			if (!response.ok) throw new Error(`The map did not come: ${response.status}`);
			return response.arrayBuffer();
		});
	}
	getKey = () => `held:${this.url}`;
	getBytes = async (offset: number, length: number) => ({ data: (await this.whole).slice(offset, offset + length) });
}

export const holdMap = (url: string) => new PMTiles(new Held(url));
