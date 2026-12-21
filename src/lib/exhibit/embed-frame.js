// @ts-nocheck This is sent to browsers as it stands. tests/e2e/embed.test.mjs and real host pages check it.
// Runs in the framed version only. Tells the page around it how tall it is,
// and nothing else, both in Storywell's own words and in those WordPress uses.

/* global enhance */
{
	const stage = document.querySelector('.sw-embed');
	// WordPress puts a word in the address so it can tell its frames apart.
	const secret = location.hash.match(/secret=([a-zA-Z0-9]+)/)?.[1];
	let last = 0;

	const tell = (again) => {
		const height = Math.ceil(stage.getBoundingClientRect().height);
		if (parent === window || (height === last && !again)) return;
		last = height;
		parent.postMessage({ type: 'storywell:height', height }, '*');
		if (secret) parent.postMessage({ message: 'height', value: height, secret }, '*');
	};

	enhance(stage);
	new ResizeObserver(() => tell(false)).observe(stage);
	tell(true);
	addEventListener('message', (event) => {
		if (event.data?.message === 'ready') tell(true);
	});

	// Links leave the frame, so the archive opens as a page of its own.
	for (const link of stage.querySelectorAll('a[href]:not([href^="#"])')) {
		link.target = '_blank';
		link.rel = 'noopener';
	}
	if (secret) {
		// WordPress frames may not open anything. They may ask the page to go there.
		stage.addEventListener('click', (event) => {
			const link = event.target.closest?.('a[href]:not([href^="#"])');
			if (!link) return;
			event.preventDefault();
			parent.postMessage({ message: 'link', value: link.href, secret }, '*');
		});
	}
}
