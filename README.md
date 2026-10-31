# Storywell

A community archive that people own together.

Storywell keeps the records of a place or a people safe, makes them searchable, and leaves the decisions about what is shown with the community those records belong to. It runs on your own Cloudflare account, costs about $5 a month, and leaves no server to patch.

It was built with a real need in mind: a descendants' coalition receiving theses, articles and family papers about a place where people suffered, and wanting them kept safe and findable, with care for who sees what. It suits any community with a history worth keeping: a neighborhood, a congregation, a union, a family association, a tribe, a town.

## What it does

**For visitors**

- A wall of objects, a list, and a timeline
- Search that reaches inside documents and shows the passage, and the page it is on
- A name search that finds spellings and sound-alikes, because old records rarely agree
- Findings: statements the archive makes, each tied to its evidence and marked with how sure the stewards are
- Several voices on one item: the scholar's description and the family's memory, side by side
- A way to add what you know, ask for access, suggest a correction, or ask for something to be removed

**For stewards**

- Drop in files. Text in PDFs is read in your own browser, and each file is fingerprinted
- Choose who can find a record and, separately, who can open its files
- Four questions before anything is published, and a second steward to approve it
- Deposit links, so a researcher can share their work with no account, agree to plain-language terms, and withdraw later
- Circles, so a family can see what the public cannot
- A history of everything that happens, sealed so that changes can be detected
- A safekeeping page that checks files for damage and shows how many copies exist

## What it promises

1. **The community decides.** The person who runs the software gets no special view.
2. **Private until someone says otherwise.** Everything starts hidden.
3. **Ask first.** What a depositor agrees to is enforced, and they can withdraw.
4. **Two people, not one.** Publishing takes two stewards. Hiding takes one.
5. **Show your work.** Every finding links to its evidence. Doubts stay visible.
6. **Words can do harm.** Stewards can warn readers and describe things respectfully, while keeping original wording for accuracy.
7. **Keep it for the long term.** Files are checked for damage and kept in open formats.
8. **Free to leave.** A full copy, in a standard format, any time.
9. **No tracking.** No analytics, no third-party scripts, no record of who reads what.
10. **AI only by consent.** AI crawlers are turned away unless stewards decide otherwise.

[PRINCIPLES.md](PRINCIPLES.md) says what each one means and how the code keeps it.

## Install

You need a [Cloudflare](https://dash.cloudflare.com/sign-up) account. Plan on $5 a month for the Workers paid plan. The [install guide](docs/install.md) has the details.

**The easy way**

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/storywell-archive/storywell)

Choose a name, make up a setup key, and press Deploy. Then visit your new address, enter the key, and make a passkey. That is all. The database sets itself up.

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

Open <http://localhost:8833>, set up with the key from `.dev.vars`, then run `npm run seed` in another terminal for a fictional sample archive.

## How it is built

- **SvelteKit** on **Cloudflare Workers**, so there is no server to patch
- **D1** for the catalogue and full-text search
- **R2** for files, stored privately by their SHA-256 fingerprint
- **Passkeys** for sign-in. No passwords, and no email service to set up
- Very few dependencies, on purpose. Archives need to outlast their software

Standards it speaks: Dublin Core, RightsStatements.org, OAI-PMH 2.0, BagIt (RFC 8493). See [docs/architecture.md](docs/architecture.md).

## Leaving

```bash
npx storywell export --from https://your-archive --key YOUR-KEY --to ./my-archive
npx storywell verify ./my-archive
```

This writes every file, the catalogue as CSV and JSON, and the full history, in the BagIt format libraries use. It needs nothing from Storywell to be read.

## What is not here yet

Being plain about the gaps:

- Reading text from scanned images. Scans are stored and shown, and stewards can type or paste their text, but nothing recognizes it for you yet. Run [OCRmyPDF](https://ocrmypdf.readthedocs.io/) first if you can
- Importing a whole catalogue from a spreadsheet
- Search by meaning, and AI help with cataloguing. Both will be opt-in
- Maps, IIIF, and a translated interface
- Email alerts. Stewards check the Queue

## Credit

Storywell stands on what others worked out. [Mukurtu](https://mukurtu.org/) showed that access should follow a community's own protocols, and that one item can hold many accounts. [Omeka](https://omeka.org/) showed that one pool of items can feed many sites, and how much can be done with Dublin Core. If you need Indigenous cultural protocols and Traditional Knowledge Labels, use Mukurtu: it was built with and for those communities. Thanks also to the [Community Archives Toolkit](https://community-archives.gitbook.io/toolkit) from Tacoma Public Library and the University of Washington, and to [Archives for Black Lives in Philadelphia](https://www2.archivists.org/standards/archives-for-black-lives-in-philadelphia-a4blip-anti-racist-description-resources) for their anti-racist description work.

## License

[AGPL-3.0](LICENSE). You can use and change Storywell freely. If you run a changed version for others, share your changes. Every Storywell site links to its source.
