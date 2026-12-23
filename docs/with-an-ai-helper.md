# Having an AI set it up with you

Tools such as Claude Code, Codex, Cursor and Gemini CLI can work in a folder on your computer and type commands for you. They are good at the technical parts of Storywell: setting it up, updating it, and getting an old catalog ready. This repository has instructions written for them, in [AGENTS.md](../AGENTS.md), so you can start with a short message.

**What it does:** checks your computer, runs the setup, connects the web address, finds out why something does not work.

**What you do:** open the accounts, enter the card, sign in, decide who sees what, and make the passkey. It should never ask for a password, a card number or your recovery code. If it does, say no.

It is a separate company's product, and it reads what is in the folder it works in. Do not keep private material from your archive there unless you mean it to be read.

## To begin

Install one of those tools and [Node.js](https://nodejs.org/). Open the tool in an empty folder and paste one of these.

**Set up a new archive**

> Download https://github.com/storywellapp/storywell into this folder and read its AGENTS.md. Then help me set up a Storywell archive for [our museum / our family / my studio]. I am not technical. Ask me what you need to know, tell me what it will cost, and explain each step before you do it.

**Set it up for a client or a friend**

> Download https://github.com/storywellapp/storywell into this folder and read its AGENTS.md. I am setting up Storywell for [name of the organization], in their accounts, and will hand it over. Make a checklist of what they must do themselves and what we do, and then take me through it.

**Run it on our own server**

> Download https://github.com/storywellapp/storywell into this folder and read docs/self-hosting.md. Help me run Storywell on [a server we rent / a computer in our office] at [archive.yourmuseum.org]. Tell me what I will have to look after myself.

**Find out what we have, after someone left**

> Read AGENTS.md in https://github.com/storywellapp/storywell. The person who set up our Storywell archive at [address] has left. Help me find out which accounts it depends on, who can still sign in, and what we should do first so that we do not lose anything.

**Update it**

> In this folder is our copy of Storywell. Read its AGENTS.md. Tell me what is new, remind me to make a copy first, and then help me update it.

**Get our old catalog ready**

> Read AGENTS.md in https://github.com/storywellapp/storywell. In this folder is an export from [PastPerfect / Excel / Access] and a folder of scans. Get them ready to bring into Storywell. Work on copies, do not change any facts, and list everything you were not sure about.

## Afterwards

Look at the result yourself. `npm run doctor -- --url https://your.address` checks an archive from outside and changes nothing. In the Desk, **Safekeeping** shows what is safe and what is not yet.
