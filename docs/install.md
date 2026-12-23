# Installing Storywell

This page puts Storywell on your own Cloudflare account, from your own copy of the code on GitHub. Its makers have no access to either. To run it on a server or a computer of your own instead, read [Running Storywell without Cloudflare](self-hosting.md).

You can do every step yourself, or have [an AI helper](with-an-ai-helper.md) do the technical ones with you.

If you run a museum, a community group or a project, read [Setting up Storywell for an organization](for-organizations.md) first. It explains who should hold the accounts, how long each step takes, and what it costs. This page has the details.

## The easy way

1. Open a [Cloudflare](https://dash.cloudflare.com/sign-up) account and a [GitHub](https://github.com/signup) account, with an address your organization controls.
2. In Cloudflare, open Storage & databases, then R2, and [complete the checkout](https://developers.cloudflare.com/r2/get-started/). R2 is where your files are kept, and the next step fails without it. Then, under Workers & Pages, choose the Workers Paid plan.
3. Press the Deploy to Cloudflare button in the [README](../README.md).
   - The first time, choose **New GitHub connection** and follow it. If Cloudflare then shows you a different page, press the button again: the form comes back with your GitHub account in it.
   - Choose a project name. It becomes part of your address. The database and the storage can keep the names they are given.
   - Tick **Create private Git repository**. The copy holds the program, never your files, and GitHub's monthly check for updates is not paused in a private copy.
   - Make up a long setup key, write it down, and press **Deploy**.
4. Wait a minute or two, until every step on the page has a green tick. Cloudflare makes your copy of the code on GitHub, creates the database and the storage, and publishes every later change you make to that copy.
5. If you want your own web address, [connect it now](#your-own-web-address), before the next step.
6. Go to your address with `/setup` on the end. If it says “Page not found”, wait a minute and reload: a new address takes a little while to be ready everywhere. Enter the setup key and your name, say what you are keeping, name your archive and its first collection, and make a passkey.
7. Print your recovery code and keep it away from your devices.
8. [Turn on updates](#turning-on-updates).

## From a terminal

You need [Node.js](https://nodejs.org/) 22.18 or newer, and R2 turned on as in step 2 above.

```bash
git clone https://github.com/storywellapp/storywell
cd storywell
npm install
npm run setup -- --domain archive.yourmuseum.org
```

Leave out `--domain` and its address if you do not have one on Cloudflare yet. The archive then starts at a free address.

This signs you in to Cloudflare, asks which account to use if you have several, creates the database and storage, publishes the site, and prints a one-time link to claim it. If it stops, it says what to fix, and you can run it again. It saves the name, the account and the address in `wrangler.jsonc`, so keep that folder.

To see whether everything is in order, then or later:

```bash
npm run doctor -- --url https://archive.yourmuseum.org
```

It looks at the archive from outside, changes nothing, and says what to fix.

## After setup

**Open Safekeeping** in the Desk and follow the list there. With it done, no one person, company or computer can take the archive with it. [Never losing your archive](never-lose-it.md) explains each part.

**Invite a second steward straight away.** Go to Desk, then People. Publishing takes two people unless you chose to publish alone, and a collection with one steward depends on one device.

**Add a second passkey** from your account page, on another device.

**Add a public contact.** Under Settings, in The whole archive, write an email address. Libraries that collect your records use it to reach you.

**Decide about draft transcripts.** They are off until a steward turns them on in Settings, and nothing is sent to speech recognition before that. If you never want them, you can delete the `ai` line from `wrangler.jsonc`.

**Read the [stewards' guide](stewards-guide.md).** To bring in a catalog, read [Bringing in a catalog](importing.md). To show exhibits on your website, read [Showing your archive on your website](embedding.md).

## Your own web address

The domain has to be [active on Cloudflare](https://developers.cloudflare.com/workers/configuration/routing/custom-domains/), in the same account. [Setting up Storywell for an organization](for-organizations.md#using-your-own-web-address) explains the choices when it is managed somewhere else.

If you set it up from a terminal with `--domain`, this is done. Otherwise:

1. Open your Worker, then Settings, then Domains & Routes, then Add, then Custom Domain. The address must not already have a CNAME record.
2. In the same Settings, under Variables and Secrets, add a variable called `PUBLIC_ORIGIN` with your address, such as `https://archive.example.org`. Sign-in then always uses that address, even if someone arrives at the workers.dev one.

A passkey belongs to one address. If you move later, everyone needs a new sign-in link, so choose early.

## Handing over

This is for someone setting up Storywell for a client or a friend.

1. **Work in their accounts.** Have them open both accounts with their own address and card, and [invite you to Cloudflare](https://developers.cloudflare.com/fundamentals/manage-members/manage/) as a member. The button puts the copy in whichever GitHub account is signed in, so use theirs, together with them.
2. **Do steps 2 to 5 and step 8 above.** Settle the web address now, because every passkey belongs to it.
3. **Claim it, in one of two ways.**
   - **They claim it.** Send them the address and the setup key by two different routes, and stay with them while they do step 6. The key stops working once the archive is claimed. They are the owner from the start.
   - **You claim it, and hand it over.** At `/setup`, tick **I am setting this up for someone else**. You become the owner with no view inside the first collection, and you get an invitation to send to its first steward. When they have joined, open **People** in the Desk, choose them under **Make someone else the owner**, and confirm with your passkey. You stop being the owner at once, and any unused invitations you made for collections you are not a steward of stop working.
4. **Have them print their recovery code**, and look at the passkeys listed on their account page. Each one should be a device they know.
5. **Have them invite the second steward**, and make a first [safekeeping copy](stewards-guide.md#keeping-it-safe). An archive set up for someone else starts with two people needed to publish. Someone who works alone can change that in Settings.
6. **Have them remove you** from Cloudflare under Members and from GitHub, and change any password you have seen. Until they do, you could still make a sign-in link for the owner's place from the Cloudflare account.

If you claimed it without ticking the box, you are a steward too. Once another steward has joined, press **Leave** next to your own name under People.

**If you host one Storywell for several groups,** you claim it and are its owner. Under Settings, make a collection for each group and leave the steward box empty. You get a link to send to its first steward, and you have no view inside. If the link expires, make a new one in the same place.

## What it costs

Cloudflare charges you directly. Prices change, so check [Workers](https://developers.cloudflare.com/workers/platform/pricing/), [D1](https://developers.cloudflare.com/d1/platform/pricing/) and [R2](https://developers.cloudflare.com/r2/pricing/). In December 2026:

| Size of archive | Likely cost |
|---|---|
| Under 10 GB of files | $5 a month for the Workers Paid plan |
| Each 100 GB of files past the first 10 | About $1.85 a month more |
| Draft transcripts, if you turn them on | About 3 cents for each hour of sound, with around three and a half hours free each day |

Cloudflare's free plan allows 10 ms of computing time per request. On a test archive, 75% of requests used under 4 ms, but the slowest 1% took about 33 ms, which looks like passkey sign-in. So browsing should fit, and signing in may not. Use the paid plan for an archive you care about.

GitHub's free plan is enough. The monthly check for updates uses about a minute of its computers.

## Upgrading

Once updates are turned on, your copy looks for a new version of Storywell on the third of each month. When it finds one, it opens a pull request: a page that says what is new and offers a **Merge** button. Make a safekeeping copy, press it, and Cloudflare publishes the new version. Your archive's name, database, storage, web address and settings stay as they are, and the database updates itself on the first visit.

### Turning on updates

The button cannot include the file that does the checking, so you add it once.

1. Open your copy on GitHub. Choose **Add file**, then **Create new file**.
2. For the name, type `.github/workflows/update.yml`.
3. Paste in everything in the box below, and press **Commit changes**.
4. Open **Settings**, then **Actions**, then **General**. At the bottom, tick **Allow GitHub Actions to create and approve pull requests**, and press **Save**. If your copy belongs to a GitHub organization, the box may be grey. An owner has to tick the same box in the organization's own settings first, also under **Actions**, then **General**. GitHub [turns this off in new copies](https://docs.github.com/en/repositories/managing-your-repositorys-settings-and-features/enabling-features-for-your-repository/managing-github-actions-settings-for-a-repository#preventing-github-actions-from-creating-or-approving-pull-requests).
5. Open **Actions**, choose **Look for a new Storywell**, and press **Run workflow**. After a minute it should say that you have the newest version.

```yaml
# Once a month, looks for a new version of Storywell and offers it to you as a
# pull request. Nothing on your archive changes until you merge it.
name: Look for a new Storywell
on:
  workflow_dispatch:
  schedule:
    - cron: '23 14 3 * *'
permissions:
  contents: write
  pull-requests: write
concurrency: storywell-update
jobs:
  update:
    # Does nothing in Storywell's own repository.
    if: github.repository != 'storywellapp/storywell'
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v7
      - run: node scripts/update.mjs
        env:
          GH_TOKEN: ${{ github.token }}
```

To check at any other time, do step 5 again. If your copy is public, GitHub [pauses monthly checks](https://docs.github.com/en/actions/how-tos/manage-workflow-runs/disable-and-enable-workflows) after 60 days in which nothing happens in it. It shows a button to turn them back on. Private copies are not paused.

If you changed the code yourself, your changes are kept wherever the new version did not touch the same lines. The pull request lists any file where it had to choose.

### From a terminal

In the folder you set up from:

```bash
npm run update
npm install && npm run build && npm run deploy
```

### If an upgrade goes wrong

In Cloudflare, open your Worker, then Deployments, and [roll back](https://developers.cloudflare.com/workers/versions-and-deployments/rollbacks/) to the version before. That puts back the program and leaves the database as it is. If the notes said the database changed, the older program may not understand it, so get help first. Cloudflare can also [return the database](https://developers.cloudflare.com/d1/reference/time-travel/) to any minute in the last 30 days on the paid plan, which loses anything entered since.

## If you lose access

- **Lost a device, have your recovery code:** use the link on the sign-in page.
- **A steward lost their device:** another steward can make them a new sign-in link in People.
- **You have the archive's safe key:** choose **Get back in** on the sign-in page and type it. You become a steward after three days, unless a steward who is still there says no.
- **Everyone is locked out, or the owner has left:** someone who can sign in to the Cloudflare account can make a one-day link for the owner's place. They need Node.js and a download of your own copy from GitHub. This is one reason that account matters so much. An owner who knows they are leaving can choose the next one under People first.

```bash
npm install
npx wrangler login
npm run recover -- --url https://your-archive.example
```
