/**
 * Says when a picture could not be loaded, even if that happened before the
 * page's own code was running. An `onerror` in the markup would be stopped by
 * the page's security policy.
 */
export const failed = (tell: () => void) => (image: HTMLImageElement) => {
	if (image.complete && image.currentSrc && !image.naturalWidth) tell();
	image.addEventListener('error', tell);
	return () => image.removeEventListener('error', tell);
};
