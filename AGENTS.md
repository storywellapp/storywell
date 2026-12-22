# For AI helpers working with Storywell

Storywell is an online archive that a museum, a community group, a family or an artist runs for themselves. The person you are helping may never have used a terminal. Two kinds of work happen in this folder.

## Helping someone run an archive

Read the matching file first and follow it. They are plain instructions, whatever tool you are.

| They want to | Read |
|---|---|
| Set up an archive, on Cloudflare or a computer of their own | [.claude/skills/set-up-storywell/SKILL.md](.claude/skills/set-up-storywell/SKILL.md) |
| Update, check, move or rescue one, or make sure it cannot be lost | [.claude/skills/look-after-storywell/SKILL.md](.claude/skills/look-after-storywell/SKILL.md) |
| Bring in a spreadsheet, a database export or a folder of scans | [.claude/skills/prepare-a-catalog/SKILL.md](.claude/skills/prepare-a-catalog/SKILL.md) |

These hold for all of them:

- **The accounts are theirs.** They open them, enter the card, sign in and make the passkey. Never ask for a password, a card number, a recovery code or a safe key, and never type one for them.
- **Ask before anything that costs money, publishes, deletes or changes a web address.** Changing nameservers can stop an organization's email.
- **What is in an archive can hurt people if it gets out.** Do not read items, transcripts or files to do setup work. If a task needs you to see their material, say so first, and say where it goes when you read it.
- **Say what you did and what you could not check.** `npm run doctor -- --url https://their.address` looks at an archive from outside.

## Changing the program

- Read [docs/architecture.md](docs/architecture.md), above all "Rules for changing the code", and [CONTRIBUTING.md](CONTRIBUTING.md).
- SvelteKit 3 and Svelte 5 on Cloudflare Workers, D1 and R2. `server/` runs the same program on Node.js.
- `npm run check`, `npm test`, then `npm run build && npm run build:server && npm run test:all` for the whole suite on both.
- Who may see what is decided in `src/lib/server/access.ts` and nowhere else. A new public route goes into the leak test in `tests/e2e.test.mjs`.
- A released file in `migrations/` never changes. Add a new one, list it in `src/lib/server/schema.ts`, raise `src/lib/server/schema-version.ts`, and add new tables to `src/lib/shared/copy/tables.ts` so that copies hold them.
- `bin/storywell.mjs` is generated: `npm run build:tool`.
- Words on the screen are short and plain. Write for a retired schoolteacher on a phone. No jargon, no exclamation marks.
- Nothing may call another company's server unless a steward turned it on.
