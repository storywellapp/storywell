# Storywell

A digital archive that a community, a museum or one person can run for themselves.

Storywell keeps photographs, documents, recordings and places together with what is known about them. It makes them searchable, leaves the decisions about what is shown with the people they belong to, and turns them into exhibits you can show on your own website. It runs on your own Cloudflare account, so there is no server to look after. Cloudflare charges for the hosting: about $5 a month for most archives.

It began with a descendants' coalition receiving theses, articles, family papers and interviews about a place where people suffered. They wanted those kept safe and findable, with care for who sees what.

**[How it works](docs/how-it-works.md)** follows one item from the moment it arrives to the day it is withdrawn, and explains the approach behind each step.

## Who it is for

When you make a collection you say which of these you are, and Storywell sets itself up to match. You can change every setting later.

- **A community or a family** looking after its own history, with several people deciding together
- **A museum, library or historical society** that already has a catalog and a website, and wants to bring in the first and show exhibits on the second
- **An oral history project**, recording people and giving them a say over their own interviews
- **An artist or photographer** keeping a body of work, with editions, dimensions and rights

## What it does

**Bringing things in**

- Drop in scans, photographs, documents, recordings and video. Each file is fingerprinted, so any change to it can be detected
- Bring a catalog from a spreadsheet, match its columns, check it, and undo it if it went wrong
- Several scans can be the pages of one record, in order
- Text in PDFs is read in your own browser. So is printed text in scans, and a steward checks it before anyone else sees it
- Record an interview in the browser, in four steps: what to tell the narrator, how they agreed, the recording, and saving. The recording is kept on the device as it goes, so a closed tab loses nothing
- Transcripts from WebVTT, SRT or timed text. If you allow it, a computer can write the first draft for you to correct
- Places on a map, shown exactly, roughly, or not at all. Graves and homes start hidden
- Deposit links, so a researcher can share their work with no account, agree to plain-language terms, and withdraw later

**Looking after them**

- Choose who can find a record and, separately, who can open its files, and close files until a date
- Four questions before anything is published, and a second steward to approve it
- Send a narrator a private link to listen, read the transcript, mark lines private, choose who may listen, or withdraw. Their choices are limits
- Private lines never leave the Desk, and a public copy with those parts silenced is what visitors hear
- Circles, so a family can see what the public cannot
- Your own fields, for what your records need and the standard ones lack
- A history of everything that happens, sealed so that changes can be detected
- A safekeeping page that checks files for damage and shows how many copies exist

**Showing them**

- Exhibits: photographs, scans, recordings, quotes, places and your own words, arranged on one page
- Show an exhibit on your own website. It sits in the page as part of it, in your typeface and your colors, and follows every change you make here
- A wall of objects, a list, a timeline, and search that opens documents at the page and recordings at the moment
- Zoom into a scan, and open it in any viewer that reads IIIF, the standard museums and libraries use to share images
- Oral histories with a transcript that follows the voice
- Stories, walking tours, and QR markers for signs and plaques
- Findings: statements the archive makes, each tied to its evidence and marked with how sure the stewards are
- A way for visitors to add what they know, ask for access, suggest a correction, or ask for something to be removed

## What it promises

1. **Your community makes the decisions.** The person who runs the software gets no special view. Each collection writes down who its stewards answer to.
2. **Everything starts private.** Everything starts hidden, including where a place is.
3. **People who give material set the terms.** What a depositor or a narrator agrees to is enforced, and they can withdraw.
4. **Two stewards to publish, one to take down.** Hiding something takes one, so that protecting someone never has to wait.
5. **Claims come with their evidence.** Every finding links to its evidence. Doubts stay visible.
6. **Respectful description.** Stewards can warn readers and describe things respectfully, while keeping original wording for accuracy.
7. **Files are checked for damage.** Files are checked for damage and kept in open formats.
8. **You can take everything with you.** A full copy, in a standard format, any time.
9. **No tracking.** No analytics, no third-party scripts, no map tiles from elsewhere, no record of who reads what or who scans a sign.
10. **No AI use without consent.** AI crawlers are turned away unless stewards decide otherwise. Draft transcripts are off until a steward turns them on.

[PRINCIPLES.md](PRINCIPLES.md) says what each one means and how the code keeps it.

## Install

Setting this up for a museum, a community group or a project? Start with **[Setting up Storywell for an organization](docs/for-organizations.md)**. It goes step by step in plain words, with the time and cost of each part, and covers having someone else do it for you.

You need a [Cloudflare](https://dash.cloudflare.com/sign-up) account with file storage (R2) turned on. Plan on $5 a month for the Workers paid plan. The [install guide](docs/install.md) has the details.

**The easy way**

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/storywellapp/storywell)

Connect your GitHub account, choose a name, make up a setup key, and press Deploy. If the form is gone after you connect GitHub, press the button again. Then visit your new address, enter the key, and make a passkey. The database sets itself up. Then [turn on updates](docs/install.md#upgrading), once, so that new versions are offered to your copy.

**From a terminal**

```bash
git clone https://github.com/storywellapp/storywell
cd storywell
npm install
npm run setup
```

The [install guide](docs/install.md) covers custom domains, upgrades and costs.

## Try it on your computer

```bash
npm install
cp .dev.vars.example .dev.vars
npm run dev
```

Open <http://localhost:8833>, set up with the key from `.dev.vars`, then run `npm run seed` in another terminal for a fictional sample archive: a mill town that never existed, with documents, an interview spoken by synthetic voices, a story, an exhibit, five places and a walking tour. `node scripts/seed-atlanta.mjs` adds a second sample made of real records: charts and photographs from Atlanta that W. E. B. Du Bois showed in Paris in 1900, held by the Library of Congress.

## How it is built

- **SvelteKit** on **Cloudflare Workers**, so there is no server to patch
- **D1** for the catalog and full-text search
- **R2** for files, stored privately by their SHA-256 fingerprint
- **Passkeys** for sign-in. No passwords, and no email service to set up
- Maps drawn in the page from the places' own coordinates, so no map company sees who looks at what
- Very few dependencies, on purpose. Archives need to outlast their software

Standards it speaks: Dublin Core, RightsStatements.org, OAI-PMH 2.0, IIIF, BagIt (RFC 8493), WebVTT. See [docs/architecture.md](docs/architecture.md).

## Leaving

Every archive hands out the tool that copies it, a single file with no dependencies. **Safekeeping** in the Desk gives you the key.

```bash
curl -O https://your-archive/storywell.mjs
node storywell.mjs export --from https://your-archive --key YOUR-KEY --to my-archive
node storywell.mjs verify my-archive
```

This writes every file, including original recordings, public copies and signed consent forms, the catalog as CSV and JSON, and the full history, in the BagIt format libraries use. It needs nothing from Storywell to be read.

## Documentation

- [Setting up for an organization](docs/for-organizations.md): who needs to be involved, each step, and what it costs
- [Showing exhibits on your website](docs/embedding.md): the two lines to paste, and where they go in WordPress, Squarespace and others
- [How it works](docs/how-it-works.md): the life of an item, of an interview and of a place, and the approach behind them
- [A guide for stewards](docs/stewards-guide.md): the same guide the Desk shows
- [Principles](PRINCIPLES.md) and [Security](SECURITY.md)
- [Install](docs/install.md), [Architecture](docs/architecture.md), [Threat model](docs/threat-model.md), [Design](docs/design.md)

## What is not here yet

- Reading handwriting. Printed words in a scan are read for you, and letters and ledgers still have to be typed
- Street maps under the drawn ones. These would come from a map file the archive hosts itself, so that visitors' requests still go nowhere else
- Loading a full copy from one Storywell into another
- Search by meaning. It will be opt-in
- Screens in languages other than English
- Email alerts. Stewards check the Queue
- Walking tours on another website. Exhibits, stories, places and single items can be shown there

## Questions

Write to [hello@storywell.app](mailto:hello@storywell.app), or open an issue here. For a security problem, write to [security@storywell.app](mailto:security@storywell.app) and not in public.

## Credit

Storywell stands on what others worked out. [Mukurtu](https://mukurtu.org/) showed that access should follow a community's own protocols, and that one item can hold many accounts. [Omeka](https://omeka.org/) showed that one pool of items can feed many sites, and how much can be done with Dublin Core. If you need Indigenous cultural protocols and Traditional Knowledge Labels, use Mukurtu: it was built with and for those communities. The interview steps follow the [Oral History Association's principles and best practices](https://oralhistory.org/principles-and-best-practices-revised-2018/). Thanks also to the [Community Archives Toolkit](https://community-archives.gitbook.io/toolkit) from Tacoma Public Library and the University of Washington, and to [Archives for Black Lives in Philadelphia](https://www2.archivists.org/standards/archives-for-black-lives-in-philadelphia-a4blip-anti-racist-description-resources) for their anti-racist description work.

## License

[AGPL-3.0](LICENSE). You can use and change Storywell freely. If you run a changed version for others, share your changes. Every Storywell site links to its source.
