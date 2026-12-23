import { WorkerEntrypoint } from 'cloudflare:workers';
import { run } from './answer.mjs';

/** The stand-in as Cloudflare would offer it. The self-hosted server loads answer.mjs itself. */
export default class Speech extends WorkerEntrypoint {
	run(model, input) {
		return run(model, input);
	}

	fetch() {
		return new Response('The test speech stand-in is running.');
	}
}
