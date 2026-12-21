# Contributing

Thank you. Storywell exists for communities with few resources, so we favor simple, tested code over clever code.

## Getting started

```bash
npm install
cp .dev.vars.example .dev.vars
npm run dev
```

Before opening a pull request:

```bash
npm run check
npm test
npm run test:e2e
```

## What we ask

- Read [PRINCIPLES.md](PRINCIPLES.md) and the rules in [docs/architecture.md](docs/architecture.md).
- Keep access decisions in `src/lib/server/access.ts`. A change there needs tests.
- Add any new public route to the leak test in `tests/e2e.test.mjs`.
- Write interface text in plain language. Would a retired schoolteacher understand it on a phone?
- Think twice before adding a dependency.

## Making a release

Archives are offered the newest tag that looks like `v1.2.3`, so a release is a tag.

1. Raise the version in `package.json`.
2. Add a section to [CHANGELOG.md](CHANGELOG.md). The people who look after archives read it when they decide whether to upgrade, so write it for them.
3. Commit, then `git tag v1.2.3` and push the tag.

The Deploy to Cloudflare button copies the newest commit on `main`, whether or not it is tagged. Only merge what you would be glad for a museum to install today. Try not to change `.github/workflows/update.yml`, because every archive would have to replace its copy by hand.

## People who should be consulted

Features that touch how communities are represented, or how sensitive material is handled, need input from people who do that work. Open an issue before building, and say who you have talked to.

## Security problems

Follow [SECURITY.md](SECURITY.md). Please do not open a public issue.
