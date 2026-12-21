// PLACEHOLDER. feat/view builds the real behaviour, with the same export.

/** @param {HTMLElement | ShadowRoot} root */
export function enhance(root) {
	for (const line of root.querySelectorAll('.sw-line')) {
		line.addEventListener('click', () => {
			const player = /** @type {HTMLMediaElement | null} */ (line.closest('.sw-block')?.querySelector('audio, video'));
			if (!player) return;
			player.currentTime = Number(/** @type {HTMLElement} */ (line).dataset.at);
			void player.play();
		});
	}
}
