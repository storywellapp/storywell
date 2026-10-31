<script lang="ts">
	import type { PageProps } from './$types';
	let { data }: PageProps = $props();

	const principles = [
		['The community decides', 'The people closest to these records decide how they are kept and shown. Stewards answer to them, and the person who runs the software gets no special view.'],
		['Private until someone says otherwise', 'Everything starts hidden. Nothing becomes public by accident or by default.'],
		['Ask first', 'People who give material say how it can be used, and those choices are kept with it. They can change their minds at any time.'],
		['Publishing takes two people', 'A second steward must approve anything before it goes live. Hiding something takes only one, so that protecting someone never has to wait.'],
		['Show your work', 'Every finding links to its evidence and says how sure the stewards are. Doubts stay visible.'],
		['Words can do harm', 'Old records carry the language of their time. Stewards can warn readers, describe things in respectful terms, and keep the original wording for accuracy.'],
		['Keep it for the long term', 'Files are stored by their fingerprint and checked for damage. They stay in plain, open formats that outlast any software.'],
		['Free to leave', 'Stewards can take a full copy of everything at any time, in a standard format, with no permission needed.'],
		['No tracking', 'There are no analytics, advertising or third-party scripts here. We do not keep a record of who visits or what they read.'],
		['AI only by consent', 'Nothing here is used to train AI models, and AI crawlers are turned away unless the stewards decide otherwise.']
	];
</script>

<svelte:head><title>How this archive works · {data.site.name}</title></svelte:head>

<div class="page">
	<header>
		<h1>How this archive works</h1>
		<p class="lede">{data.site.name} runs on Storywell, which is built around ten promises.</p>
	</header>

	<ol class="plain">
		{#each principles as [title, text], index}
			<li class="ledger">
				<div class="margin number">{String(index + 1).padStart(2, '0')}</div>
				<div class="body">
					<h2>{title}</h2>
					<p class="muted">{text}</p>
				</div>
			</li>
		{/each}
	</ol>

	<section class="ledger privacy">
		<div class="margin label">Your privacy</div>
		<div class="body">
			<p>You can read everything public without an account. Cookies are used only to keep stewards and circle members signed in.</p>
			<p>If you send a question, your contact details go only to the stewards and are deleted 30 days after they reply.</p>
			<p>To ask for something to be corrected or removed, use the link on any item, or <a href="/ask?kind=removal">write to the stewards</a>.</p>
		</div>
	</section>
</div>

<style>
	header {
		padding-block: 3rem 2.5rem;
	}
	.lede {
		margin-top: 1rem;
	}
	h2 {
		font-size: 1.55rem;
		margin-bottom: 0.3rem;
	}
	li .body {
		padding-bottom: 1.25rem;
	}
	li p {
		margin-bottom: 0;
	}
	.privacy {
		margin-top: 2rem;
	}
</style>
