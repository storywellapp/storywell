<script lang="ts">
	/**
	 * A whole sentence that has links or bold words in it.
	 *
	 *   <T of="Read <a>the rules</a> first.">{#snippet a(words)}<a href="/rules">{words}</a>{/snippet}</T>
	 *
	 * With `both`, the English stands under the translation until a person in the
	 * archive has said they read it. Every sentence about consent or rights has it.
	 */
	import type { Snippet } from 'svelte';
	import { translator } from './context.ts';
	import { english, type Piece, type Values } from './say.ts';

	let { of, values, both = false, ...tags }: { of: string; values?: Values; both?: boolean; [tag: string]: Snippet<[string]> | string | boolean | Values | undefined } = $props();
	const t = translator();
	const inside = (tag: string | null) => (tag ? (tags[tag] as Snippet<[string]> | undefined) : undefined);
</script>

{#snippet line(pieces: Piece[])}{#each pieces as piece, i (i)}{const tag = $derived(inside(piece.tag))}{#if tag}{@render tag(piece.text)}{:else}{piece.text}{/if}{/each}{/snippet}

{#if both && t.unread}<span>{@render line(t.pieces(of, values))}<span class="in-english" lang="en">{@render line(english.pieces(of, values))}</span></span>{:else}{@render line(t.pieces(of, values))}{/if}

<style>
	.in-english {
		display: block;
		margin-top: 0.2em;
		font-size: 0.92em;
		font-weight: 400;
		font-style: italic;
		opacity: 0.85;
	}
</style>
