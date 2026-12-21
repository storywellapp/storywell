# Storywell

A community archive that people own together.

Storywell keeps the records of a place or a people safe, makes them searchable, and leaves the decisions about what is shown with the community those records belong to. It holds documents, photographs and recordings, oral histories with their narrators' consent, stories told through the collection, and the places where it all happened, down to the QR code on a sign. It runs on your own Cloudflare account, so there is no server to patch. Cloudflare charges for the hosting: about $5 a month for most archives.

It was built with a real need in mind: a descendants' coalition receiving theses, articles, family papers and interviews about a place where people suffered, and wanting them kept safe and findable, with care for who sees what. It suits any community with a history worth keeping: a neighborhood, a congregation, a union, a family association, a tribe, a town.

**[How it works](docs/how-it-works.md)** follows one item from the moment it arrives to the day it is withdrawn, and explains the approach behind each step.

## What it does

**For visitors**

- A wall of objects, a list, and a timeline
- Search that reaches inside documents and recordings, and opens them at the page or the moment
- A name search that finds spellings and sound-alikes, because old records rarely agree
- Oral histories with a transcript that follows the voice, and links to any moment
- Stories: pages that lead readers through items, quotes and places
- Places on a drawn map, and walking tours with something to read or hear at each stop
- Findings: statements the archive makes, each tied to its evidence and marked with how sure the stewards are
- Several voices on one item: the scholar's description and the family's memory, side by side
- A way to add what you know, ask for access, suggest a correction, or ask for something to be removed

**For stewards**

- A guide in the Desk, a short list of first steps that checks itself, and a link from every page to the part of the guide that explains it
- Drop in files. Text in PDFs is read in your own browser, and each file is fingerprinted
- Record an interview in the browser, in four steps: what to tell the narrator, how they agreed, the recording, and saving. The recording is kept on the device as it goes, so a closed tab loses nothing
- Send the narrator a private link to listen, read the transcript, mark lines private, choose who may listen, close it until a year they choose, or withdraw it. Their choices are limits
- Transcripts from WebVTT, SRT or timed text. Private lines never leave the Desk, and a public copy with those parts silenced is what visitors hear
- Choose who can find a record and, separately, who can open its files, and close files until a date
- Four questions before anything is published, and a second steward to approve it
- Places shown exactly, roughly, or not at all. Graves and homes start hidden
- Walking tours, and QR markers for signs and plaques, with a sheet ready to print
- Deposit links, so a researcher can share their work with no account, agree to plain-language terms, and withdraw later
- Circles, so a family can see what the public cannot
- A history of everything that happens, sealed so that changes can be detected
- A safekeeping page that checks files for damage and shows how many copies exist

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
10. **No AI use without consent.** AI crawlers are turned away unless stewards decide otherwise.

[PRINCIPLES.md](PRINCIPLES.md) says what each one means and how the code keeps it.

## Install

You need a [Cloudflare](https://dash.cloudflare.com/sign-up) account. Plan on $5 a month for the Workers paid plan. The [install guide](docs/install.md) has the details.

**The easy way**

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/storywell-archive/storywell)

Choose a name, make up a setup key, and press Deploy. Then visit your new address, enter the key, and make a passkey. That is all. The database sets itself up, and updates itself when you upgrade.

**From a terminal**

```bash
git clone https://github.com/storywell-archive/storywell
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

Open <http://localhost:8833>, set up with the key from `.dev.vars`, then run `npm run seed` in another terminal for a fictional sample archive: a mill town that never existed, with documents, an interview spoken by synthetic voices, a story, five places and a walking tour.

## How it is built

- **SvelteKit** on **Cloudflare Workers**, so there is no server to patch
- **D1** for the catalog and full-text search
- **R2** for files, stored privately by their SHA-256 fingerprint
- **Passkeys** for sign-in. No passwords, and no email service to set up
- Maps drawn in the page from the places' own coordinates, so no map company sees who looks at what
- Very few dependencies, on purpose. Archives need to outlast their software

Standards it speaks: Dublin Core, RightsStatements.org, OAI-PMH 2.0, BagIt (RFC 8493), WebVTT. See [docs/architecture.md](docs/architecture.md).

## Leaving

```bash
npx storywell export --from https://your-archive --key YOUR-KEY --to ./my-archive
npx storywell verify ./my-archive
```

This writes every file, including original recordings, public copies and signed consent forms, the catalog as CSV and JSON, and the full history, in the BagIt format libraries use. It needs nothing from Storywell to be read.

## Documentation

- [How it works](docs/how-it-works.md): the life of an item, of an interview and of a place, and the approach behind them
- [A guide for stewards](docs/stewards-guide.md): the same guide the Desk shows
- [Principles](PRINCIPLES.md) and [Security](SECURITY.md)
- [Install](docs/install.md), [Architecture](docs/architecture.md), [Threat model](docs/threat-model.md), [Design](docs/design.md)

## What is not here yet

- Reading text from scanned images. Scans are stored and shown, and stewards can type or paste their text, but nothing recognizes it for you yet. Run [OCRmyPDF](https://ocrmypdf.readthedocs.io/) first if you can
- Transcribing recordings. Bring a transcript from a tool such as Whisper, then check it line by line
- Street maps under the drawn ones. These would come from a map file the archive hosts itself, so that visitors' requests still go nowhere else
- Importing a whole catalog from a spreadsheet
- Search by meaning, and AI help with cataloguing. Both will be opt-in
- IIIF, and a translated interface
- Email alerts. Stewards check the Queue

## Credit

Storywell stands on what others worked out. [Mukurtu](https://mukurtu.org/) showed that access should follow a community's own protocols, and that one item can hold many accounts. [Omeka](https://omeka.org/) showed that one pool of items can feed many sites, and how much can be done with Dublin Core. If you need Indigenous cultural protocols and Traditional Knowledge Labels, use Mukurtu: it was built with and for those communities. The interview steps follow the [Oral History Association's principles and best practices](https://oralhistory.org/principles-and-best-practices-revised-2018/). Thanks also to the [Community Archives Toolkit](https://community-archives.gitbook.io/toolkit) from Tacoma Public Library and the University of Washington, and to [Archives for Black Lives in Philadelphia](https://www2.archivists.org/standards/archives-for-black-lives-in-philadelphia-a4blip-anti-racist-description-resources) for their anti-racist description work.

## License

[AGPL-3.0](LICENSE). You can use and change Storywell freely. If you run a changed version for others, share your changes. Every Storywell site links to its source.
