/**
 * The player at the bottom of the window. A recording that is playing when
 * someone leaves its page moves here and does not stop.
 */
export interface Playing {
	title: string;
	/** Who is speaking, or the line being played. */
	line: string;
	/** The page it came from. */
	href: string;
	/** Seconds at which to stop, for a short part. */
	end?: number;
}

class Dock {
	now = $state<Playing | null>(null);
	playing = $state(false);
	seconds = $state(0);
	length = $state(0);
	#media: HTMLMediaElement | null = null;
	#holder: HTMLElement | null = null;
	#off = new AbortController();

	/** The hidden place in the page that a player is kept in while the pages change. */
	hold(node: HTMLElement) {
		this.#holder = node;
	}

	#watch(media: HTMLMediaElement) {
		this.#off.abort();
		this.#off = new AbortController();
		const { signal } = this.#off;
		const look = () => {
			this.seconds = media.currentTime;
			this.length = Number.isFinite(media.duration) ? media.duration : 0;
			if (this.now?.end && media.currentTime >= this.now.end) media.pause();
		};
		media.addEventListener('timeupdate', look, { signal });
		media.addEventListener('loadedmetadata', look, { signal });
		media.addEventListener('play', () => (this.playing = true), { signal });
		media.addEventListener('pause', () => (this.playing = false), { signal });
		media.addEventListener('ended', () => (this.playing = false), { signal });
		this.playing = !media.paused;
		look();
	}

	/** Takes over a player from a page that is closing. */
	adopt(media: HTMLMediaElement, what: Playing) {
		if (!this.#holder) return;
		this.close();
		this.#media = media;
		this.now = what;
		this.#holder.appendChild(media);
		this.#watch(media);
	}

	/** Gives the player back to the page it came from, at the same second. */
	returned(href: string): { at: number; playing: boolean } | null {
		if (!this.now || !this.#media || this.now.href !== href) return null;
		const was = { at: this.#media.currentTime, playing: this.playing };
		this.close();
		return was;
	}

	/** Plays a part of a recording. Call this while handling a press. */
	play(src: string, at: number, what: Playing) {
		const same = this.#media?.src === new URL(src, location.href).href;
		if (!same) {
			this.close();
			this.#media = new Audio();
			this.#media.preload = 'auto';
			this.#media.src = src;
			this.#watch(this.#media);
		}
		this.now = what;
		const media = this.#media!;
		const start = () => (media.currentTime = at);
		if (media.readyState >= 1) start();
		else media.addEventListener('loadedmetadata', start, { once: true });
		media.play().catch(() => {});
	}

	toggle() {
		const media = this.#media;
		if (!media) return;
		if (!media.paused) return media.pause();
		// Pressing play again after a short part has ended goes on with the recording.
		if (this.now?.end && media.currentTime >= this.now.end) this.now = { ...this.now, end: undefined };
		media.play().catch(() => {});
	}

	seek(seconds: number) {
		if (!this.#media) return;
		if (this.now?.end && seconds > this.now.end) this.now = { ...this.now, end: undefined };
		this.#media.currentTime = Math.max(0, seconds);
		this.seconds = this.#media.currentTime;
	}

	pause() {
		this.#media?.pause();
	}

	close() {
		this.#off.abort();
		this.#media?.pause();
		this.#media?.remove();
		this.#media = null;
		this.now = null;
		this.playing = false;
		this.seconds = 0;
		this.length = 0;
	}
}

export const dock = new Dock();
