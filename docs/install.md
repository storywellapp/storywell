# Installing Storywell

Storywell runs on your own Cloudflare account. Nobody else holds your records, and nobody can turn your archive off.

## The easy way

1. Sign up for a free [Cloudflare](https://dash.cloudflare.com/sign-up) account and a free [GitHub](https://github.com/signup) account.
2. Press the Deploy to Cloudflare button in the [README](../README.md).
3. Choose a name, and make up a long setup key.
4. Wait a few minutes, then visit the address Cloudflare gives you.
5. Enter the setup key, your name, and the name of your archive, and make a passkey.
6. Print your recovery code and keep it away from your devices.

GitHub now holds your own copy of the code, and Cloudflare will publish any change you make to it.

## From a terminal

You need [Node.js](https://nodejs.org/) 22.18 or newer.

```bash
git clone https://github.com/storywell-archive/storywell
cd storywell
npm install
npm run setup
```

This signs you in to Cloudflare, creates your database and file storage, publishes the site, and prints a one-time link to claim it.

## After setup

**Invite a second steward straight away.** Go to Desk, then People. Publishing takes two people, and a collection with one steward depends on one device. If you are setting up a collection for a community, make it under Settings without ticking the steward box, and send its first steward the link. You will then have no view inside it.

**Add a second passkey** from your account page, on another device.

**Read the [stewards' guide](stewards-guide.md).**

## Your own domain

In the Cloudflare dashboard, open your Worker, then Settings, then Domains & Routes, and add your domain. If you later change the address, passkeys made on the old one stop working, because a passkey belongs to one site. So choose your domain early, and make new sign-in links for your stewards if you must move.

If you use a custom domain alongside the workers.dev address, set `PUBLIC_ORIGIN` to your main address in the Worker's variables.

## What it costs

Cloudflare's prices change, so check [Workers](https://developers.cloudflare.com/workers/platform/pricing/), [D1](https://developers.cloudflare.com/d1/platform/pricing/) and [R2](https://developers.cloudflare.com/r2/pricing/). As of October 2026:

| Size of archive | Likely cost |
|---|---|
| Under 10 GB of files | $5 a month for the Workers paid plan |
| Each 100 GB of files past the first 10 | About $1.35 a month more |

Cloudflare's free plan allows 10 ms of computing time per request. On a test archive, 75% of requests used under 4 ms, but the slowest 1% took about 33 ms, which looks like passkey sign-in. So browsing should fit, and signing in may not. Use the paid plan for an archive you care about.

## Upgrading

If you used the button, your code lives in your own GitHub repository. Merge new versions of Storywell into it, and Cloudflare publishes them. From a terminal, pull the new version and run `npx wrangler deploy`.

The database upgrades itself on the first visit after an upgrade. Export a copy first, as you would before any change.

## If you lose access

- **Lost a device, have your recovery code:** use the link on the sign-in page.
- **A steward lost their device:** another steward can make them a new sign-in link in People.
- **Everyone is locked out:** whoever holds the Cloudflare account can run this in a copy of the code, and it prints a one-day link. This is one reason that account matters so much.

```bash
npm run recover -- --url https://your-archive.example
```
