import type { SubmitFunction } from '$app/forms';
import { usePasskey } from './passkey.ts';

/**
 * For `use:enhance`. Asks for a passkey touch, then lets the form send once.
 * This must run inside enhance: a separate submit handler would race it and
 * send the form twice.
 */
export function confirmFirst(
	onProblem: (message: string) => void,
	needed: (form: FormData) => boolean = () => true
): SubmitFunction {
	return async ({ formData, cancel }) => {
		onProblem('');
		if (!needed(formData)) return;
		try {
			await usePasskey('confirm');
		} catch (error) {
			onProblem((error as Error).message);
			cancel();
		}
	};
}
