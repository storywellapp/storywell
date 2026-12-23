<script lang="ts">
	import { onDestroy } from 'svelte';
	import { forget, pickFormat, Session } from '#lib/client/recorder.ts';
	import { formatTime } from '#lib/shared/transcript.ts';

	let { label, onrecorded }: { label: string; onrecorded: (blob: Blob, mime: string, sessionId: string) => void } = $props();

	type Phase = 'idle' | 'ready' | 'recording' | 'paused' | 'stopped';
	let phase = $state<Phase>('idle');
	let problem = $state('');
	let video = $state(false);
	let devices = $state<MediaDeviceInfo[]>([]);
	let deviceId = $state('');
	let elapsed = $state(0);
	let stored = $state(true);
	let preview = $state<string | null>(null);
	let canvas = $state<HTMLCanvasElement>();
	let camera = $state<HTMLVideoElement>();

	let stream: MediaStream | null = null;
	let session: Session | null = null;
	let audio: AudioContext | null = null;
	let frame = 0;
	let ticker: ReturnType<typeof setInterval> | null = null;
	let startedAt = 0;
	let banked = 0;
	let result: { blob: Blob; mime: string; id: string } | null = null;
	const history: number[] = [];

	async function connect() {
		problem = '';
		release();
		try {
			stream = await navigator.mediaDevices.getUserMedia({
				audio: deviceId ? { deviceId: { exact: deviceId }, echoCancellation: false, noiseSuppression: false } : { echoCancellation: false, noiseSuppression: false },
				video: video ? { width: { ideal: 1280 }, height: { ideal: 720 } } : false
			});
		} catch (error) {
			const name = (error as DOMException).name;
			problem =
				name === 'NotAllowedError'
					? 'The browser was not allowed to use the microphone. Allow it in the address bar, then try again.'
					: name === 'NotFoundError'
						? 'No microphone was found. Plug one in, or upload a recording instead.'
						: 'The microphone could not be started. Upload a recording instead, or try another browser.';
			return;
		}
		devices = (await navigator.mediaDevices.enumerateDevices()).filter((device) => device.kind === 'audioinput');
		deviceId ||= stream.getAudioTracks()[0]?.getSettings().deviceId ?? '';
		phase = 'ready';
		listen(stream);
		if (video) queueMicrotask(() => camera && stream && (camera.srcObject = stream));
	}

	function listen(source: MediaStream) {
		audio = new AudioContext();
		const analyser = audio.createAnalyser();
		analyser.fftSize = 1024;
		audio.createMediaStreamSource(source).connect(analyser);
		const data = new Float32Array(analyser.fftSize);
		let last = 0;
		const draw = (now: number) => {
			frame = requestAnimationFrame(draw);
			if (now - last < 50) return;
			last = now;
			analyser.getFloatTimeDomainData(data);
			let sum = 0;
			for (const value of data) sum += value * value;
			const level = Math.min(1, Math.sqrt(sum / data.length) * 4.5);
			history.push(level);
			if (history.length > 400) history.shift();
			paint();
		};
		frame = requestAnimationFrame(draw);
	}

	function paint() {
		if (!canvas) return;
		const ratio = devicePixelRatio || 1;
		const width = canvas.clientWidth;
		const height = canvas.clientHeight;
		if (canvas.width !== width * ratio) {
			canvas.width = width * ratio;
			canvas.height = height * ratio;
		}
		const context = canvas.getContext('2d')!;
		context.setTransform(ratio, 0, 0, ratio, 0, 0);
		context.clearRect(0, 0, width, height);
		const style = getComputedStyle(canvas);
		context.fillStyle =
			phase === 'recording' ? style.getPropertyValue('--accent-text').trim() || '#a63d2f' : style.getPropertyValue('--ink-3').trim() || '#686c71';
		const step = 4;
		const count = Math.floor(width / step);
		const shown = history.slice(-count);
		const offset = width - shown.length * step;
		shown.forEach((level, index) => {
			const h = Math.max(1.5, level * (height - 4));
			context.globalAlpha = 0.35 + 0.65 * (index / shown.length);
			context.fillRect(offset + index * step, (height - h) / 2, 2, h);
		});
		context.globalAlpha = 1;
	}

	function tick() {
		elapsed = banked + (Date.now() - startedAt);
	}

	async function start() {
		if (!stream) return;
		const format = pickFormat(video);
		if (!format) {
			problem = 'This browser cannot record. Upload a recording instead.';
			return;
		}
		session = new Session(stream, format, label || 'Interview');
		await session.start();
		stored = session.stored;
		startedAt = Date.now();
		banked = 0;
		elapsed = 0;
		ticker = setInterval(() => {
			tick();
			stored = session?.stored ?? true;
		}, 250);
		phase = 'recording';
	}

	function pause() {
		session?.pause();
		banked += Date.now() - startedAt;
		phase = 'paused';
	}

	function resume() {
		session?.resume();
		startedAt = Date.now();
		phase = 'recording';
	}

	async function stop() {
		if (!session) return;
		if (phase === 'recording') banked += Date.now() - startedAt;
		elapsed = banked;
		if (ticker) clearInterval(ticker);
		const blob = await session.stop();
		const format = pickFormat(video)!;
		result = { blob, mime: format.mime, id: session.id };
		preview = URL.createObjectURL(blob);
		phase = 'stopped';
		release();
	}

	async function again() {
		if (result) await forget(result.id);
		if (preview) URL.revokeObjectURL(preview);
		preview = null;
		result = null;
		history.length = 0;
		await connect();
	}

	function use() {
		if (result) onrecorded(result.blob, result.mime, result.id);
	}

	function release() {
		cancelAnimationFrame(frame);
		audio?.close().catch(() => {});
		audio = null;
		stream?.getTracks().forEach((track) => track.stop());
		stream = null;
	}

	function warn(event: BeforeUnloadEvent) {
		if (phase === 'recording' || phase === 'paused') event.preventDefault();
	}

	onDestroy(() => {
		if (ticker) clearInterval(ticker);
		release();
		if (preview) URL.revokeObjectURL(preview);
	});
</script>

<svelte:window onbeforeunload={warn} />

<div class="recorder" data-phase={phase}>
	{#if phase === 'idle'}
		<label class="check"><input type="checkbox" bind:checked={video} /> <span>Record video too</span></label>
		<button class="btn" type="button" onclick={connect}>Turn on the microphone</button>
		<p class="muted small">The browser will ask for permission. Nothing is sent until you save.</p>
	{:else}
		{#if video && phase !== 'stopped'}
			<!-- svelte-ignore a11y_media_has_caption -->
			<video class="camera" bind:this={camera} autoplay muted playsinline></video>
		{/if}

		{#if phase !== 'stopped'}
			<div class="meter">
				<canvas bind:this={canvas} aria-hidden="true"></canvas>
				<span class="clock number" aria-live="off">{formatTime(elapsed, elapsed >= 3600000)}</span>
				{#if phase === 'recording'}<span class="live"><span class="dot"></span>Recording</span>{:else if phase === 'paused'}<span class="live paused">Paused</span>{/if}
			</div>
		{/if}

		{#if phase === 'ready'}
			{#if devices.length > 1}
				<div class="field">
					<label for="mic">Microphone</label>
					<select id="mic" bind:value={deviceId} onchange={connect}>
						{#each devices as device, n (device.deviceId)}<option value={device.deviceId}>{device.label || `Microphone ${n + 1}`}</option>{/each}
					</select>
				</div>
			{/if}
			<p class="muted small">Say a few words and watch the line move. Speak at the distance the narrator will sit.</p>
			<div class="row">
				<button class="btn record" type="button" onclick={start}><span class="dot"></span>Start recording</button>
			</div>
		{:else if phase === 'recording' || phase === 'paused'}
			<div class="row">
				{#if phase === 'recording'}
					<button class="btn quiet" type="button" onclick={pause}>Pause</button>
				{:else}
					<button class="btn quiet" type="button" onclick={resume}>Resume</button>
				{/if}
				<button class="btn" type="button" onclick={stop}>Stop</button>
			</div>
			<p class="muted small">
				{#if stored}Kept on this device as you record, so it can be recovered if the page closes.
				{:else}This browser cannot keep a copy as you go. Keep this page open until you save.{/if}
			</p>
		{:else if phase === 'stopped' && preview}
			{#if video}
				<!-- svelte-ignore a11y_media_has_caption -->
				<video class="camera" src={preview} controls playsinline></video>
			{:else}
				<audio src={preview} controls></audio>
			{/if}
			<p class="muted small">{formatTime(elapsed, elapsed >= 3600000)} recorded. Listen to a little of it before you go on.</p>
			<div class="row">
				<button class="btn" type="button" onclick={use}>Use this recording</button>
				<button class="btn quiet" type="button" onclick={again}>Record again</button>
			</div>
		{/if}
	{/if}
	{#if problem}<p class="notice" role="alert">{problem}</p>{/if}
</div>

<style>
	.recorder {
		display: grid;
		gap: 0.85rem;
		justify-items: start;
	}
	.recorder > :global(*) {
		margin: 0;
	}
	.meter {
		position: relative;
		width: 100%;
		height: 6.5rem;
		background: var(--raised);
		border: 1px solid var(--rule);
		border-radius: var(--r);
		overflow: hidden;
	}
	canvas {
		position: absolute;
		inset: 0.75rem 1rem 1.6rem;
		width: calc(100% - 2rem);
		height: calc(100% - 2.35rem);
	}
	.clock {
		position: absolute;
		left: 1rem;
		bottom: 0.45rem;
		font-size: 0.85rem;
		color: var(--ink-2);
	}
	.live {
		position: absolute;
		right: 1rem;
		bottom: 0.45rem;
		display: flex;
		align-items: center;
		gap: 0.4rem;
		font-size: 0.8rem;
		color: var(--accent-text);
	}
	.live.paused {
		color: var(--ink-3);
	}
	.dot {
		width: 0.55rem;
		height: 0.55rem;
		border-radius: 50%;
		background: currentColor;
	}
	.live .dot {
		animation: pulse 1.4s ease-in-out infinite;
	}
	.record .dot {
		display: inline-block;
		margin-right: 0.5rem;
		background: #e5484d;
	}
	.camera {
		width: 100%;
		max-height: 22rem;
		background: #000;
		border-radius: var(--r);
	}
	audio {
		width: 100%;
	}
	select {
		max-width: 24rem;
	}
	@keyframes pulse {
		50% {
			opacity: 0.25;
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.live .dot {
			animation: none;
		}
	}
</style>
