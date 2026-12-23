/// <reference types="@cloudflare/workers-types" />
import type { Viewer } from '#lib/server/access.ts';
import type { Translate } from '#lib/i18n/say.ts';
import type { Speech } from '#lib/server/speech-of-page.ts';
import type { Site } from '#lib/server/site.ts';

declare global {
	namespace App {
		interface Locals {
			env: Env;
			db: D1Database;
			site: Site;
			viewer: Viewer;
			/** The language of this answer. Never kept outside the request, because one copy of the program answers many people. */
			t: Translate;
			/** What the page needs to say the same words in the browser. */
			speech: Speech;
			sessionHash: string | null;
			sessionVerifiedAt: number | null;
		}
	}

	interface Env {
		DB: D1Database;
		FILES: R2Bucket;
		ASSETS: Fetcher;
		/** Speech recognition. Missing when an installation has taken it out. */
		AI?: { run(model: string, input: Record<string, unknown>): Promise<unknown> };
		/** Search by meaning on a computer of one's own. See server/meaning.mjs. */
		MEANING?: {
			state(): { ready: boolean; got: number; of: number; problem: string };
			/** Brings the model in, if it is not here yet. Comes back at once. */
			fetch(): void;
			read(words: string[]): Promise<ArrayLike<number>[]>;
			forget(): Promise<void>;
		};
		/** Cloudflare's own way to send email. Missing on a computer of its own, or when an installation has taken it out. */
		EMAIL?: { send(message: { to: string; from: string | { email: string; name: string }; subject: string; text: string; html: string }): Promise<unknown> };
		SETUP_KEY?: string;
		PUBLIC_ORIGIN?: string;
		DEMO_MODE?: string;
		/** '1' when Storywell runs on a computer of its own. See server/run.mjs. */
		SELF_HOSTED?: string;
		/** Another Overpass server to ask for streets, for an installation that runs its own. */
		OVERPASS_URL?: string;
		/** Another map of the world to copy from, as the address of a PMTiles file in the Protomaps layout. */
		BASEMAP_URL?: string;
		RL_STRICT?: RateLimit;
		RL_GENERAL?: RateLimit;
	}

	interface RateLimit {
		limit(options: { key: string }): Promise<{ success: boolean }>;
	}
}

export {};
