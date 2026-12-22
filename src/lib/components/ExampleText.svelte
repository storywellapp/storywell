<script lang="ts">
	/** An example beside a box. It goes in the box only if someone asks, and it cannot be saved with its blanks still in it. */
	let { text, target }: { text: string; target: string } = $props();
	const parts = $derived(text.split(/(\[[^\]]+\])/));

	function use() {
		const box = document.getElementById(target) as HTMLTextAreaElement | null;
		if (!box) return;
		const before = box.value.trim();
		box.value = before ? `${before}\n\n${text}` : text;
		box.focus();
		const blank = /\[[^\]]+\]/.exec(box.value);
		if (blank) box.setSelectionRange(blank.index, blank.index + blank[0].length);
	}
</script>

<details>
	<summary>See an example</summary>
	<p>{#each parts as part}{#if part.startsWith('[')}<span class="blank">{part}</span>{:else}{part}{/if}{/each}</p>
	<button type="button" class="link-btn" onclick={use}>Put this in the box so I can change it</button>
	<p class="note">The words in square brackets are for you to fill in. The page will not save until you have.</p>
</details>

<style>
	details {
		font-size: 0.93rem;
	}
	summary {
		display: inline-flex;
		align-items: center;
		min-height: 2.25rem;
		cursor: pointer;
		color: var(--ink-2);
		text-decoration: underline;
		text-decoration-color: var(--rule-2);
		text-underline-offset: 0.18em;
	}
	p {
		margin: 0 0 0.4rem;
		padding-left: 0.9rem;
		border-left: 1px solid var(--rule-2);
		font-family: var(--serif);
		font-size: 1.08rem;
	}
	.blank {
		color: var(--accent-text);
	}
	button {
		min-height: 2.75rem;
	}
	.note {
		margin: 0;
		padding: 0;
		border: 0;
		font-family: var(--sans);
		font-size: 0.875rem;
		color: var(--ink-3);
	}
</style>
