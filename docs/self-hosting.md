# Running Storywell without Cloudflare

Storywell is the same program wherever it runs. The makers recommend Cloudflare because nobody has to look after a server there. You can also run it on a server you rent, a server your university or library already has, or a computer in your office. You can move from one to another later, and take everything with you.

## Which one suits you

| | Cloudflare | A server | A computer in your building |
|---|---|---|---|
| **Good for** | Most groups | Groups with someone who looks after servers | Work that should stay in the building, or trying it out |
| **Who fixes it at night** | Cloudflare | You | You |
| **Cost** | About $5 a month | About $5 to $10 a month for a small one, or nothing if you have one | The computer and its electricity |
| **Can the public visit?** | Yes | Yes | Only if you set up a way in, below |
| **Automatic draft transcripts** | Yes, if you turn them on | No | No |
| **Where the files are** | In your Cloudflare account | In one folder | In one folder |

Everything else works the same way in all three, including [copies](never-lose-it.md), exhibits on your own website, and tours.

One rule holds everywhere: sign-in uses passkeys, and browsers allow those only at an address that starts with `https`, or at `localhost` on the computer itself. The steps below take care of it.

## On a server, with Docker

You need a server with [Docker](https://docs.docker.com/engine/install/), and a web address such as `archive.yourmuseum.org` that points to it. If the server is behind a firewall, open ports 80 and 443.

```bash
mkdir archive && cd archive
curl -O https://raw.githubusercontent.com/storywellapp/storywell/main/deploy/compose.yaml
echo "ARCHIVE_ADDRESS=archive.yourmuseum.org" > .env
mkdir storywell-data
docker compose up -d
docker compose logs storywell
```

The last line shows a link that claims the archive. Open it, name your archive, and make a passkey. Do not share the link: whoever opens it first becomes the owner.

This starts two programs. One is Storywell. The other is [Caddy](https://caddyserver.com/), which gets a certificate for your address and renews it by itself.

If the log says that the folder cannot be written to, your user on the server is not number 1000. Run `sudo chown 1000:1000 storywell-data` and start it again.

**To update**, in the same folder:

```bash
docker compose pull && docker compose up -d
```

Storywell keeps a copy of its catalog in `storywell-data/snapshots` before a new version starts.

## On a server, without Docker

You need [Node.js](https://nodejs.org/) 22.18 or newer. Download `storywell-server.zip` from the [newest release](https://github.com/storywellapp/storywell/releases/latest) and unpack it.

```bash
node storywell-server.mjs --data /srv/storywell/data --origin https://archive.yourmuseum.org
```

Put a web server such as Caddy or nginx in front of it for `https`, and set `TRUST_PROXY=1` so that Storywell knows who is asking. With Caddy that is one line: `caddy reverse-proxy --from archive.yourmuseum.org --to localhost:8833`. The file [`deploy/storywell.service`](../deploy/storywell.service) starts it when a Linux server starts.

**To update**, stop it, replace the program's folder with the new one, and start it. Leave the data folder where it is.

## On a computer in your building

Unpack `storywell-server.zip` as above, open a terminal in that folder, and run:

```bash
node storywell-server.mjs --data ~/storywell-data
```

It prints a link. Open it on the same computer. That is a working archive that nobody else can reach.

**To let your own people in**, without opening it to the public, the simplest way we know is [Tailscale](https://tailscale.com/kb/1312/serve), which gives the computer a private `https` address that only your group's devices can open. Run `tailscale serve --bg 8833`, note the address it prints, and start Storywell with `--origin` and that address.

**To let the public in** without changing your router, use a [Cloudflare Tunnel](https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/) or put a small server in front. Think about what happens when the building loses power. A tidier way is to keep the working archive in the building and put its [copy for visitors](never-lose-it.md#a-copy-for-visitors) on any web host.

Choose the address before anyone makes a passkey. A passkey belongs to one address.

## What is in the data folder

| | |
|---|---|
| `archive.db` | The catalog, the history and the settings, in one SQLite file |
| `files` | Every photograph, document and recording, named by its fingerprint |
| `snapshots` | The catalog from each of the last seven nights, and from before each update |
| `setup-key.txt` | The key that claims a new archive. It does nothing once somebody has |

Whoever can open this folder can read everything in it, private or not. Turn on disk encryption, and keep the computer where only trusted people can reach it.

To copy the folder by hand, stop Storywell first. Better, use **Make a copy** in Safekeeping while it runs: that copy is checked, has the files under their own names, and can be opened without Storywell.

## Settings

Each can be given as an option or as an environment variable.

| Option | Variable | What it is | If you leave it out |
|---|---|---|---|
| `--data` | `STORYWELL_DATA` | The data folder | `storywell-data`, here |
| `--port` | `PORT` | The port | 8833 |
| `--host` | `HOST` | Who may connect. `0.0.0.0` means other computers too | This computer only |
| `--origin` | `PUBLIC_ORIGIN` | The address people type | `http://localhost` and the port |
| | `TRUST_PROXY` | `1` when a web server in front passes visitors on | Off |
| | `SETUP_KEY` | The key that claims a new archive | Made for you |

## Moving from one place to another

In the old archive, open **Safekeeping** and make a copy of each collection. Set up the new one, and on its first page choose **I have a copy of an archive**. Items keep their numbers and links, their rules about who can see what, and their history. People make a new passkey, because the address is new.

## If everyone is locked out

On the server, in the folder with the program:

```bash
node storywell-server.mjs recover --data /srv/storywell/data --origin https://archive.yourmuseum.org
```

With Docker: `docker compose exec storywell node /storywell/storywell-server.mjs recover`. It prints a link that works once, for a day, and puts whoever opens it in the owner's place.

## Search by meaning

If the owner turns on [search by meaning](helpers.md#search-by-meaning), the software for it is kept in `models/meaning` in the data folder. It is 222 MB, and it is the only thing there that you do not need to back up: it can be fetched again. It needs about 1 GB of memory while it works, and gives it back after ten quiet minutes. Turning it off deletes the folder.
