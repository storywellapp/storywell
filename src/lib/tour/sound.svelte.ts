/** A tenth of a second of silence, as a sound file. */
function silence(): Blob {
	const samples = 800;
	const view = new DataView(new ArrayBuffer(44 + samples * 2));
	const write = (at: number, text: string) => [...text].forEach((letter, i) => view.setUint8(at + i, letter.charCodeAt(0)));
	write(0, 'RIFF');
	view.setUint32(4, 36 + samples * 2, true);
	write(8, 'WAVEfmt ');
	view.setUint32(16, 16, true);
	view.setUint16(20, 1, true);
	view.setUint16(22, 1, true);
	view.setUint32(24, 8000, true);
	view.setUint32(28, 16000, true);
	view.setUint16(32, 2, true);
	view.setUint16(34, 16, true);
	write(36, 'data');
	view.setUint32(40, samples * 2, true);
	return new Blob([view], { type: 'audio/wav' });
}

/**
 * The one player for a whole walk. A phone lets a page start a sound without a
 * tap only on a player that has already been started by one, so there is a single
 * player, it is started with silence when Start is pressed, and every stop uses it.
 */
export class Sound {
	#element: HTMLAudioElement | null = null;
	#frame = 0;
	playing = $state(false);
	/** Where it is in the recording, in seconds. */
	seconds = $state(0);
	start = $state(0);
	end = $state<number | null>(null);
	length = $state<number | null>(null);
	/** It has reached the end of its part. */
	done = $state(false);
	trouble = $state(false);
	url = $state('');

	/** Call this while handling a tap. */
	unlock() {
		if (this.#element) return;
		const element = (this.#element = new Audio());
		element.preload = 'auto';
		const quiet = URL.createObjectURL(silence());
		element.src = quiet;
		element.play().then(
			() => !this.url && element.pause(),
			() => {}
		);
		element.onplay = () => {
			if (!this.url) return;
			this.playing = true;
			this.trouble = false;
			this.#watch();
		};
		element.onpause = () => (this.playing = false);
		element.ontimeupdate = () => this.#look();
		element.onended = () => this.url && ((this.done = true), (this.playing = false));
		element.onerror = () => this.url && ((this.trouble = true), (this.playing = false));
		element.onloadedmetadata = () => {
			if (!this.url) return;
			this.length = Number.isFinite(element.duration) ? element.duration : null;
			if (Math.abs(element.currentTime - this.seconds) > 0.3) element.currentTime = this.seconds;
		};
	}

	/** Puts a recording, or part of one, in the player without starting it. */
	put(url: string, start: number, end: number | null) {
		const element = this.#element;
		if (!element) return;
		element.pause();
		[this.start, this.end, this.seconds, this.done, this.trouble, this.playing] = [start, end, start, false, false, false];
		if (this.url !== url) {
			this.url = url;
			this.length = null;
			element.src = url;
		}
		element.currentTime = start;
	}

	clear() {
		this.#element?.pause();
		this.playing = false;
	}

	async play() {
		if (!this.#element || !this.url) return;
		if (this.done) this.seek(this.start);
		try {
			await this.#element.play();
		} catch (problem) {
			// The phone wants a tap first. The button is there for it.
			if ((problem as DOMException).name !== 'NotAllowedError' && (problem as DOMException).name !== 'AbortError') this.trouble = true;
		}
	}

	pause = () => this.#element?.pause();
	toggle = () => (this.playing ? this.pause() : this.play());

	seek(seconds: number) {
		if (!this.#element) return;
		this.done = false;
		this.seconds = Math.max(this.start, Math.min(seconds, (this.end ?? this.length ?? seconds) - 0.05));
		this.#element.currentTime = this.seconds;
	}

	stop() {
		cancelAnimationFrame(this.#frame);
		this.#element?.pause();
		this.#element?.removeAttribute('src');
		this.#element = null;
	}

	/** Smoothly while the page is in view. When it is not, `timeupdate` still ends the part on time. */
	#watch() {
		cancelAnimationFrame(this.#frame);
		const step = () => {
			this.#look();
			if (this.playing) this.#frame = requestAnimationFrame(step);
		};
		this.#frame = requestAnimationFrame(step);
	}

	#look() {
		const element = this.#element;
		if (!element || !this.url || element.readyState < 1) return;
		if (this.playing) this.seconds = element.currentTime;
		if (this.end !== null && element.currentTime >= this.end && !this.done) {
			this.done = true;
			element.pause();
			this.seconds = this.end;
		}
	}
}
