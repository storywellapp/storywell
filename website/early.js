// Runs before the page is drawn, so the box starts closed rather than snapping shut.
// If the rest of the script never arrives, the page goes back to its plain, complete form.
if (matchMedia('(prefers-reduced-motion: no-preference) and (min-height: 480px)').matches && 'IntersectionObserver' in window) {
	document.documentElement.classList.add('moving');
	setTimeout(() => {
		if (!document.documentElement.classList.contains('ready')) document.documentElement.classList.remove('moving');
	}, 5000);
}
