<script lang="ts">
	import Icon from './Icon.svelte';
	import { translator } from '#lib/i18n/context.ts';

	const t = translator();

	let { title, url }: { title: string; url: string } = $props();
	let copied = $state(false);

	/** Opens the phone's own list of ways to send something, or copies the link where there is none. */
	async function share() {
		if (navigator.share && matchMedia('(pointer: coarse)').matches) {
			await navigator.share({ title, url }).catch(() => {});
			return;
		}
		try {
			await navigator.clipboard.writeText(url);
			copied = true;
			setTimeout(() => (copied = false), 2200);
		} catch {
			prompt(t('Copy this link'), url);
		}
	}
</script>

<button class="btn quiet" type="button" onclick={share}><Icon name={copied ? 'check' : 'share'} size={18} /> <span aria-live="polite">{copied ? t('Link copied') : t('Share')}</span></button>
