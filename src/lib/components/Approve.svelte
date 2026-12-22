<script lang="ts">
	/**
	 * The second steward's button. It says which version was on the page, so a change
	 * they have not seen is never published by it. It is sent as an ordinary form, so
	 * the whole page comes back fresh: if something did change, the new words are in
	 * front of them.
	 */
	let { revision, disabled = false }: { revision: number; disabled?: boolean } = $props();
</script>

<form method="POST" action="?/approve">
	<input type="hidden" name="seen" value={revision} />
	<button class="btn" {disabled}>Approve and publish</button>
</form>
