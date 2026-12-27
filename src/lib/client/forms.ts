import { enhance as action, type SubmitFunction } from '$app/forms';
import { fromAction } from 'svelte/attachments';

type Answer = Record<string, unknown> | undefined;

/**
 * Sends a form without loading the page again: `<form method="POST" {@attach enhance()}>`.
 * SvelteKit's own `enhance` can be written like this from version 3.7 on. Then this file can go.
 */
export const enhance = <Success extends Answer, Failure extends Answer>(submit?: SubmitFunction<Success, Failure>) => fromAction((form: HTMLFormElement) => action(form, submit));
