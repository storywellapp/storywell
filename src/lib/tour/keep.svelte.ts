import { SvelteMap } from 'svelte/reactivity';

export interface Wanted {
	url: string;
	bytes: number;
}

/**
 * Loads everything a walk needs and holds it while the page stays open, so the
 * stops still work where the signal does not. `offline.ts` puts the same files
 * away, so that the page can be opened again.
 */
export class Keep {
	held = new SvelteMap<string, string>();
	files = new Map<string, Blob>();
	wanted: Wanted[] = [];
	total = $state(0);
	got = $state(0);
	failed = $state(0);
	state = $state<'idle' | 'loading' | 'ready' | 'short'>('idle');

	/** The copy on this page if there is one, or the address to ask for it. */
	src = (url: string) => this.held.get(url) ?? url;

	async load(wanted: Wanted[]) {
		this.wanted = wanted;
		const left = wanted.filter(({ url }) => !this.held.has(url));
		this.total = wanted.reduce((sum, { bytes }) => sum + bytes, 0);
		this.got = this.total - left.reduce((sum, { bytes }) => sum + bytes, 0);
		this.failed = 0;
		this.state = 'loading';
		// Three at a time, so the first stop does not wait behind the last.
		const queue = [...left];
		await Promise.all(
			Array.from({ length: 3 }, async () => {
				for (let next = queue.shift(); next; next = queue.shift()) await this.#one(next);
			})
		);
		this.state = this.failed ? 'short' : 'ready';
	}

	again = () => this.load(this.wanted);

	async #one({ url }: Wanted) {
		let seen = 0;
		try {
			const response = await fetch(url);
			if (!response.ok || !response.body) throw new Error();
			const parts: BlobPart[] = [];
			const reader = response.body.getReader();
			for (let step = await reader.read(); !step.done; step = await reader.read()) {
				parts.push(step.value as BlobPart);
				seen += step.value.byteLength;
				this.got += step.value.byteLength;
			}
			const file = new Blob(parts, { type: response.headers.get('content-type') ?? '' });
			this.files.set(url, file);
			this.held.set(url, URL.createObjectURL(file));
		} catch {
			this.got -= seen;
			this.failed++;
		}
	}

	letGo() {
		for (const url of this.held.values()) URL.revokeObjectURL(url);
		this.held.clear();
		this.files.clear();
	}
}
