# Helping with Storywell

Thank you. Storywell exists for communities with few resources, so every bit of help counts, and most of it is not code.

## Without writing code

- **Tell us where you got stuck.** Set it up, or add ten things, and write down each place where you had to guess. That is the most useful report there is. [Open an issue](https://github.com/storywellapp/storywell/issues/new/choose), or write to [hello@storywell.app](mailto:hello@storywell.app).
- **Tell us about your work.** If you keep an archive, or record interviews, or care for a collection, say what you do that Storywell does not help with.
- **Fix the words.** The guides are the files in [docs](docs). Press the pencil on GitHub and suggest a change.
- **Try it with a screen reader, a slow phone or old hands,** and say what was hard.

Please keep names, addresses and anything private out of issues. They are public.

## With code

You need Node.js 22.18 or newer.

```bash
npm install
cp .dev.vars.example .dev.vars
npm run dev
```

It runs at <http://localhost:8833>. `npm run seed` in another terminal fills it with a sample.

1. For anything bigger than a small fix, open an issue first and say what you have in mind.
2. Fork, make a branch, and keep one change to one pull request.
3. Before you open it, run:

   ```bash
   npm run check
   npm test
   npm run build && npm run build:server && npm run test:all
   ```

   The last line runs everything, on Cloudflare's runtime and on Node.js, in about half a minute. `node scripts/test-e2e.mjs tours` runs one file.
4. Open the pull request. GitHub runs the same checks and builds the container. We try to answer within a week.

### What we ask

- Read [PRINCIPLES.md](PRINCIPLES.md) and the rules in [docs/architecture.md](docs/architecture.md).
- Keep access decisions in `src/lib/server/access.ts`. A change there needs tests.
- Add any new public route to the leak test in `tests/e2e.test.mjs`.
- A change to the database is a new file in `migrations/`. Copies must hold it: see `src/lib/shared/copy/tables.ts`.
- Write interface text in plain language. Would a retired schoolteacher understand it on a phone?
- Think twice before adding a dependency.
- If an AI wrote part of it, that is fine. Read it, test it, and answer for it as your own.

`good first issue` marks work that suits a first visit.

## People who should be consulted

Features that touch how communities are represented, or how sensitive material is handled, need input from people who do that work. Open an issue before building, and say who you have talked to.

## Making a release

Archives are offered the newest tag that looks like `v1.2.3`, so a release is a tag.

1. Raise the version in `package.json` and `package-lock.json` (`npm version --no-git-tag-version 1.2.3`).
2. Add a section to [CHANGELOG.md](CHANGELOG.md). The people who look after archives read it when they decide whether to upgrade, so write it for them.
3. Merge to `main`, wait for the checks, then `git tag v1.2.3` and push the tag. GitHub packs the server, builds the container, and starts a draft release with both.
4. Paste the section from the changelog into the draft, and publish it.

The Deploy to Cloudflare button copies the newest commit on `main`, whether or not it is tagged. Only merge what you would be glad for a museum to install today. Try not to change `.github/workflows/update.yml`, because every archive would have to replace its copy by hand. A migration that has been released never changes.

## Security problems, and how we treat each other

Follow [SECURITY.md](SECURITY.md) for security problems, and do not open a public issue. [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md) applies everywhere here.
