<p align="center"><a href="https://storywell.app"><img src="docs/images/banner.jpg" alt="Storywell. Turn boxes of history into an online archive." width="880"></a></p>

<p align="center"><a href="https://storywell.app">Website</a> · <a href="https://demo.storywell.app">Sample archive</a> · <a href="https://storywell.app/guides">Guides</a> · <a href="docs/for-organizations.md">Set it up</a> · <a href="CONTRIBUTING.md">Help out</a></p>

<p align="center"><a href="https://github.com/storywellapp/storywell/actions/workflows/ci.yml"><img src="https://github.com/storywellapp/storywell/actions/workflows/ci.yml/badge.svg?branch=main" alt="Automatic checks"></a> <a href="https://github.com/storywellapp/storywell/releases/latest"><img src="https://img.shields.io/github/v/release/storywellapp/storywell?label=version" alt="Newest version"></a> <a href="LICENSE"><img src="https://img.shields.io/badge/license-AGPL--3.0-blue" alt="License: AGPL-3.0"></a></p>

Storywell is an online archive that a museum, a community group, a family or an artist can run for themselves. It keeps photographs, papers, recordings and places together with what is known about them, makes them searchable, and leaves the decisions about who can see what with the people they belong to. You can turn them into exhibits, walking tours and rooms to walk through, and show them on your own website.

It runs in accounts that you own. The people who make it cannot see your archive or turn it off.

## Look at it first

The [sample archive](https://demo.storywell.app) holds four collections.

- **Sweet Auburn**, the Black business street of Atlanta, with a [walking tour](https://demo.storywell.app/c/sweet-auburn/tours/sweet-auburn-walk) over a map from 1911. The photographs and documents are real.
- **The South Side of Chicago in 1973**, in photographs by John H. White.
- **Atlanta at Paris, 1900**, the photographs and charts that W. E. B. Du Bois showed at the world's fair, from the Library of Congress.
- **Harbor Street**, a mill town that we made up, with an interview you can listen to and an exhibit you can walk through.

<img src="docs/images/looks.jpg" alt="The home page of six archives, each in a different look: Front porch, Gallery, Night, Reading room, Poster and Studio." width="880">

## Set it up

If you run an organization, start with **[Setting up Storywell for an organization](docs/for-organizations.md)**. It covers who should hold the accounts, each step, how long it takes and what it costs.

| Where it runs | Good for | Cost | How |
|---|---|---|---|
| **Cloudflare** (recommended) | Most groups. There is no server to look after | About $5 a month | The button below, or `npm run setup` |
| **A server of your own** | Groups with someone who looks after servers | About $5 to $10 a month | [One file, with Docker](docs/self-hosting.md) |
| **A computer in your building** | Files that must stay with you, or trying it out | None | [One command](docs/self-hosting.md#on-a-computer-in-your-building) |

You can move from one to another later.

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/storywellapp/storywell)

The button opens a form at Cloudflare. You need a Cloudflare account with file storage (R2) turned on, and a GitHub account. The [install guide](docs/install.md) says what each box on the form means, and how to [turn on updates](docs/install.md#upgrading) afterwards.

From a terminal, with your own web address:

```bash
git clone https://github.com/storywellapp/storywell && cd storywell
npm install
npm run setup -- --name our-archive --domain archive.yourmuseum.org
```

**Prefer to have an AI do the technical parts?** This repository has instructions written for Claude Code, Codex, Cursor and similar tools, in [AGENTS.md](AGENTS.md). [Here are messages to start with.](docs/with-an-ai-helper.md)

## What it does

**Bringing things in**

- Scans, photographs, documents, recordings and video. The original file is kept exactly as it came
- A catalog from PastPerfect, CatalogIt, Artwork Archive, Excel, Google Sheets, Airtable, FileMaker, Omeka, ArchivesSpace, CONTENTdm or TMS, matched with its scans, with [steps for each](docs/importing.md). An import can be undone
- A folder of pictures with no list, or a list on paper
- Interviews recorded in the browser. The person interviewed hears it first, and can keep parts private
- Links for people to give you their own material, with no account

**Keeping a record of work happening now**

- A page for each meeting, class, study session, action or work day, with its pictures and recordings, and what people learned, hope, ask, plan and will do next
- A link or a code that lets the people who were there send photographs, a voice message or a few words from a phone, with no account. They choose who may see it, and can take it back
- Each note for everyone, for the group, or for stewards. A way in for another organization that ends by itself. A report for a funder that holds only what is public. [How it works](docs/stewards-guide.md#work-happening-now)
- Places and names taken out of files before they are sent, and solid covers for faces

**Describing them**

- The fields archives and museums use, and any of your own, each private or public
- Reading printed pages, and first drafts of handwritten ones, transcripts and descriptions. Software writes a draft, and a person checks it before anyone else sees it. [What it can and cannot read](docs/helpers.md)
- Series, links between items, names, places, and a guide to the whole collection
- Dublin Core, EAD, IIIF, OAI-PMH, RightsStatements.org and Creative Commons. [Standards](docs/standards.md)

**Deciding who sees them**

- The public, a family or another circle, or only the team, separately for a record and its files
- Why a thing that is not yours may be here: permission with its conditions and its end date, free to use, an exception in the law, or a record that points to who has it. [Material you do not own](docs/material-you-do-not-own.md)
- Two people to publish, one to take down. Closing dates. A history that shows if anyone altered it

**Showing them**

- Six looks to start from. Change the colors, the typefaces, and what the home page shows. [How to change it](docs/stewards-guide.md#how-the-archive-looks)
- Exhibits of pictures, recordings, quotes, places and your own words, on your website or here
- [Rooms](docs/stewards-guide.md#a-room-to-walk-through) that visitors walk through in 3D, and objects they can turn around
- Walking tours on a map, along the streets, with voices, pictures of then and now, and old maps laid over today's streets. They follow the visitor's location, or signs with a code, and keep working when the signal drops
- Search that opens the page of a document or the second of a recording, and, if you turn it on, search by meaning
- Pages for visitors in Spanish, French, Haitian Creole, Portuguese, Vietnamese, Korean, Chinese and Amharic, and translations of your own words

**Letting people use them**

- Every item can be cited, linked to and downloaded for Zotero, EndNote or LaTeX, and says what may be done with it
- A form for asking to use something. The answer is a page with its own address, the credit to print and any conditions
- A list of where things from your archive were used

**Keeping them safe**

- Every file is read again on a schedule and compared with its fingerprint from the day it arrived
- Full copies on a drive, which open in any browser without the internet and without Storywell
- A second copy at another company, every night
- A key on paper, so that the archive survives the person who set it up. [Never losing your archive](docs/never-lose-it.md)

## What it promises

1. **Your community makes the decisions.** The person who runs the software gets no special view.
2. **Everything starts private,** including where a place is.
3. **People who give material set the terms,** and can withdraw.
4. **Two stewards to publish, one to take down.**
5. **Claims come with their evidence.** Doubts stay visible.
6. **Respectful description.** The original wording is kept, and readers are warned.
7. **Files are checked for damage** and kept in open formats.
8. **You can take everything with you,** any time.
9. **No tracking.** No analytics, no third-party scripts, no record of who reads what.
10. **No AI without consent.** Storywell works fully without it. Every helper is off until a steward turns it on, none needs an account with an AI company, and AI crawlers are turned away unless you decide otherwise.

[PRINCIPLES.md](PRINCIPLES.md) says what each one means and how the code keeps it.

## Try it on your computer

```bash
npm install
cp .dev.vars.example .dev.vars
npm run dev
```

Open <http://localhost:8833/setup> and use the key from `.dev.vars`. `npm run seed`, in another terminal, fills in the made-up sample collection, and `node scripts/seed-atlanta.mjs`, `node scripts/seed-auburn.mjs` and `node scripts/seed-chicago.mjs` three made of real records. Add `--remove` (`npm run seed -- --remove`) to take one out again.

## How it is built

SvelteKit on Cloudflare Workers, with D1 for the catalog and R2 for the files, or the same program on Node.js with SQLite and a folder. Sign-in is by passkey. There are few dependencies, on purpose: archives need to outlast their software. Every change runs the whole test suite on both. [Architecture](docs/architecture.md) · [Threat model](docs/threat-model.md) · [Design](docs/design.md)

## Guides

| | |
|---|---|
| Set it up | [For an organization](docs/for-organizations.md) · [Install](docs/install.md) · [Your own server or computer](docs/self-hosting.md) · [With an AI helper](docs/with-an-ai-helper.md) |
| Use it | [Stewards' guide](docs/stewards-guide.md) · [Bringing in a catalog](docs/importing.md) · [Material you do not own](docs/material-you-do-not-own.md) · [Which AI is used, and when](docs/helpers.md) · [On your own website](docs/embedding.md) |
| Look after it | [Never losing your archive](docs/never-lose-it.md) · [Standards](docs/standards.md) · [How it works](docs/how-it-works.md) |

## What is not here yet

- The Desk, where stewards work, in languages other than English. The visitors' pages were translated by software, and nobody who speaks the languages has checked them yet. [You can help](src/lib/i18n/README.md)
- Loans, insurance and conservation records. Keep using your present system for those

## Helping, and asking

Reports, ideas and pull requests are welcome, and you do not need to write code to help. [CONTRIBUTING.md](CONTRIBUTING.md) says how. Write to [hello@storywell.app](mailto:hello@storywell.app) with any question. For a security problem, write to [security@storywell.app](mailto:security@storywell.app) and not in public.

## Credit

Storywell is a project of [Wilder Idea LLC](https://wilderidea.com) in Atlanta. It began with the need for a place to gather papers and interviews about the [Chattahoochee Brick Company](https://www.georgiaencyclopedia.org/articles/business-economy/chattahoochee-brick-company/), where leased convicts, most of them Black, were forced to work.

It stands on what others worked out. [Mukurtu](https://mukurtu.org/) showed that access should follow a community's own protocols, and that one item can hold many accounts. If your protocols depend on kinship, gender or season, or you want Traditional Knowledge Labels, look at Mukurtu as well: it was built with and for Indigenous communities. [Omeka](https://omeka.org/) showed that one pool of items can feed many sites. The interview steps follow the [Oral History Association's principles and best practices](https://oralhistory.org/principles-and-best-practices-revised-2018/). Thanks also to the [Community Archives Toolkit](https://community-archives.gitbook.io/toolkit) from Tacoma Public Library and the University of Washington, and to [Archives for Black Lives in Philadelphia](https://www2.archivists.org/standards/archives-for-black-lives-in-philadelphia-a4blip-anti-racist-description-resources) for their anti-racist description work.

## License

[AGPL-3.0](LICENSE). You can use and change Storywell freely. If you run a changed version for others, share your changes. Every Storywell site links to its source.
