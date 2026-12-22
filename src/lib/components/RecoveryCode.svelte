<script lang="ts">
	let { code, next = '/desk' }: { code: string; next?: string } = $props();
	let saved = $state(false);
</script>

<h2>Keep this recovery code</h2>
<p class="muted">
	If you lose your phone or computer, this code is the way back in. It is shown once. Print it or keep it
	somewhere safe, away from your devices.
</p>
<p class="code">{code}</p>
<label class="check">
	<input type="checkbox" bind:checked={saved} />
	<span>I have put this somewhere safe</span>
</label>
<!-- A fresh page, because this one still thinks nobody is signed in and the archive has no name. -->
<p><a class="btn" class:off={!saved} href={saved ? next : undefined} aria-disabled={!saved} data-sveltekit-reload>Continue</a></p>

<style>
	.code {
		font-family: var(--mono);
		font-size: clamp(1rem, 3.6vw, 1.3rem);
		letter-spacing: 0.02em;
		padding: 1rem;
		background: var(--wash);
		max-width: none;
		overflow-wrap: anywhere;
	}
	.off {
		opacity: 0.45;
		pointer-events: none;
	}
</style>
