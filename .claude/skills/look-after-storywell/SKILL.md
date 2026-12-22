---
name: look-after-storywell
description: Update, check, back up, move or rescue an existing Storywell archive, including when the person who set it up has left or nobody can sign in. Use for upgrades, backups, exports, recovery, moving hosts, or when an archive is down.
---

# Look after a Storywell archive

Start by looking. It changes nothing:

```bash
npm run doctor -- --url https://archive.theirmuseum.org
```

## Update it

1. Have a steward make a copy first: **Safekeeping**, then **Save it to a folder or a drive**.
2. Read them what is new, from `CHANGELOG.md` in the new version.
3. Then, depending on where it runs:
   - **Cloudflare, with a copy on GitHub:** open **Actions**, run **Look for a new Storywell**, and let them press **Merge** on the pull request.
   - **Cloudflare, from this folder:** `npm run update`, then `npm install && npm run build && npm run deploy`.
   - **Docker:** `docker compose pull && docker compose up -d`.
   - **Without Docker:** stop it, replace the program's folder, start it. Leave the data folder alone.
4. Run the doctor again, and have them sign in and open one item.

The database changes itself on the first visit. If something goes wrong, read "If an upgrade goes wrong" in [docs/install.md](../../../docs/install.md) before you roll anything back.

## Make sure it cannot be lost

Read [docs/never-lose-it.md](../../../docs/never-lose-it.md) and go through "This week, in about an hour" with them. They press the buttons, because a copy holds private material.

To make copies by a schedule on a computer that is always on, a steward makes an export key in **Safekeeping**, and then:

```bash
curl -O https://archive.theirmuseum.org/storywell.mjs
node storywell.mjs export --from https://archive.theirmuseum.org --key THE-KEY --to /path/to/copy
node storywell.mjs verify /path/to/copy
```

Run it again into the same folder and only what is new is copied. The key opens everything in that collection, so keep it out of scripts that others can read, and out of chat.

## Someone has left, or nobody can sign in

Go through "If the person who set it up has gone" in [docs/never-lose-it.md](../../../docs/never-lose-it.md) in order, and stop at the first line that fits. Before you make a sign-in link for the owner's place, be sure that the person asking has the right to it. Ask who else is responsible for the archive and suggest telling them. The archive's history records that it was used.

- **Cloudflare:** `npm run recover -- --url https://archive.theirmuseum.org`, in a folder with the archive's own `wrangler.jsonc`, signed in to its account.
- **Their own server:** `node storywell-server.mjs recover --data THE-DATA-FOLDER`.

## Move it

1. Make a full copy of each collection and check it.
2. Set up the new archive with the set-up-storywell skill. Do not claim it as a new one: choose **I have a copy of an archive**.
3. Compare the two: the number of items and files, one exhibit, one interview, one closed item seen signed out.
4. Move the web address last. Keep the old archive until the new one has been in use for a month, and let them delete it themselves.

## It is down

Work from the outside in: the web address (was the domain renewed?), the certificate, then the account (did a payment fail?), then the last change (what was published, and when?). A copy with `START-HERE.html` opens without any of these, so they can keep working from it while you look.
