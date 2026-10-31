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

## People who should be consulted

Features that touch how communities are represented, or how sensitive material is handled, need input from people who do that work. Open an issue before building, and say who you have talked to.

## Security problems

Follow [SECURITY.md](SECURITY.md). Please do not open a public issue.
