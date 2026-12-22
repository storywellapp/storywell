/** Keeps a text box as tall as what is written in it. */
export function grow(node: HTMLTextAreaElement) {
	const fit = () => {
		node.style.height = 'auto';
		node.style.height = `${node.scrollHeight + 2}px`;
	};
	requestAnimationFrame(fit);
	node.addEventListener('input', fit);
	return { destroy: () => node.removeEventListener('input', fit) };
}
