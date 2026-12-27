<script lang="ts">
	import { onDestroy } from 'svelte';
	import { pickFormat } from '#lib/client/recorder.ts';
	import { formatTime } from '#lib/shared/transcript.ts';
	import { translator } from '#lib/i18n/context.ts';

	const t = translator();

	/** Records a voice on the page, for someone who would rather speak than write. It stays in the page until it is sent. */
	let { onrecorded }: { onrecorded: (file: File) => void } = $props();

	/** Ten minutes. Anything longer is an interview. */
	const LONGEST = 10 * 60 * 1000;
	let recorder: MediaRecorder | null = null;
	let stream: MediaStream | null = null;
	let timer: ReturnType<typeof setInterval> | null = null;
	let on = $state(false);
	let elapsed = $state(0);
	let problem = $state('');

	async function start() {
		problem = '';
		const format = pickFormat(false);
		if (!format || !navigator.mediaDevices) return void (problem = t('This browser cannot record. You can add a recording from your phone instead.'));
		try {
			stream = await navigator.mediaDevices.getUserMedia({ audio: true });
		} catch {
			return void (problem = t('The microphone is off for this page. Allow it in your browser, and try again.'));
		}
		const parts: Blob[] = [];
		recorder = new MediaRecorder(stream, { mimeType: format.mime });
		recorder.ondataavailable = (event) => event.data.size && parts.push(event.data);
		recorder.onstop = () => {
			const type = format.mime.split(';')[0];
			if (parts.length) onrecorded(new File(parts, `voice.${type.includes('mp4') ? 'm4a' : 'webm'}`, { type }));
			off();
		};
		recorder.start(1000);
		const from = Date.now();
		on = true;
		elapsed = 0;
		timer = setInterval(() => {
			elapsed = Date.now() - from;
			if (elapsed >= LONGEST) stop();
		}, 250);
	}
	const stop = () => recorder?.state === 'recording' && recorder.stop();
	function off() {
		if (timer) clearInterval(timer);
		stream?.getTracks().forEach((track) => track.stop());
		stream = recorder = timer = null;
		on = false;
	}
	onDestroy(() => {
		if (recorder) recorder.onstop = null;
		off();
	});
</script>

<div class="voice">
	{#if on}
		<button type="button" class="btn" onclick={stop}><span class="dot" aria-hidden="true"></span>{t('Stop recording')} <span class="time">{formatTime(elapsed)}</span></button>
	{:else}
		<button type="button" class="btn quiet" onclick={start}>{t('Record your voice')}</button>
	{/if}
	{#if problem}<p class="notice" role="alert">{problem}</p>{/if}
</div>

<style>
	.voice {
		display: grid;
		justify-items: start;
		gap: 0.75rem;
	}
	.dot {
		display: inline-block;
		width: 0.75rem;
		height: 0.75rem;
		margin-right: 0.6rem;
		background: #e5322d;
		border-radius: 50%;
		animation: beat 1.4s ease-in-out infinite;
	}
	.time {
		margin-left: 0.6rem;
		font-variant-numeric: tabular-nums;
	}
	@keyframes beat {
		50% {
			opacity: 0.35;
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.dot {
			animation: none;
		}
	}
</style>
