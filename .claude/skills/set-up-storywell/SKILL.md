---
name: set-up-storywell
description: Set up a new Storywell archive for a person or an organization, on Cloudflare or on a server or computer of their own, with their own web address. Use when someone wants to install, deploy, host or start Storywell.
---

# Set up a Storywell archive

You do the typing. They own the accounts, make the decisions and claim the archive.

## 1. Ask, in one message

- Who is it for, and who should own it? If they are helping someone else, the accounts belong to the organization, opened with an address that outlives one person, such as `archive@theirmuseum.org`.
- Where should it run? Recommend Cloudflare unless they have a server or need the files to stay in the building. [docs/self-hosting.md](../../../docs/self-hosting.md) compares them.
- Which web address? A passkey belongs to one address, so this comes before claiming. Something like `archive.theirmuseum.org`.

Tell them what it will cost before you start: about $5 a month to Cloudflare, plus about $1.85 for each 100 GB past the first 10.

## 2a. On Cloudflare

1. Check `node --version`. It must be 22.18 or newer.
2. They open a Cloudflare account, turn on R2 under **Storage & databases** and choose the **Workers Paid** plan. You cannot do this for them, because it needs their card.
3. Find out whether their domain is on Cloudflare in the same account: `dig +short NS theirmuseum.org` shows names ending in `ns.cloudflare.com` if it is on Cloudflare at all. If it is not, go through the three choices under "Using your own web address" in [docs/for-organizations.md](../../../docs/for-organizations.md) with them. Do not change nameservers yourself. Buying a separate domain in Cloudflare is the safest choice when nobody is sure.
4. Run the setup. It opens a browser for them to sign in to Cloudflare the first time. Give it every answer, because it does not ask questions when a program runs it:

   ```bash
   npm install
   npm run setup -- --name theirmuseum-archive --domain archive.theirmuseum.org
   ```

   Leave out `--domain` to start with the free `workers.dev` address. If there are several Cloudflare accounts, set `CLOUDFLARE_ACCOUNT_ID` to the right one. If it stops, it says what to fix. It is safe to run again.
5. The settings are now in `wrangler.jsonc`. This folder is what publishes updates, so help them keep it: a private copy on their own GitHub account is best. Commit `wrangler.jsonc`. It holds no secrets.

The other way is the **Deploy to Cloudflare** button in the README, which they press themselves in a browser. It makes the GitHub copy for them. [docs/install.md](../../../docs/install.md) has each step.

## 2b. On a server or computer of their own

Follow [docs/self-hosting.md](../../../docs/self-hosting.md). With Docker it is one file, `deploy/compose.yaml`, and one line in `.env`. Passkeys need `https`, or `localhost` on the same computer. Ask who will install updates and look at it when it stops.

## 3. They claim it

Setup prints a link with a one-time key. Whoever opens it first owns the archive, so they should open it at once, and it should not be posted anywhere. They type their name, name the archive, and make a passkey with their face, fingerprint or phone lock. You cannot do this step.

If they are setting it up for someone else, they tick **I am setting this up for someone else**. "Handing over" in [docs/install.md](../../../docs/install.md) has the rest.

If they are bringing an archive back from a copy, they tick **I have a copy of an archive**.

## 4. Check it, and finish

```bash
npm run doctor -- --url https://archive.theirmuseum.org
```

Then go through these with them. An archive with one person and no copy is easy to lose.

- They printed the recovery code.
- They invited a second steward, under **People**.
- They opened **Safekeeping** and did the list there: a copy on a drive, the nightly second copy, the safe key, the accounts sheet.
- They know how updates arrive. A copy made by the button needs [one file added](../../../docs/install.md#turning-on-updates).

Finish by writing down for them, in a few lines: the address, which accounts exist and who holds them, what it costs, and what is still to do.
