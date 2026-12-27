# Setting up Storywell for an organization

This is for the person who runs a museum, a descendants' group, an oral history project or a studio. You do not need to be technical, though one or two steps are easier with the person who looks after your website beside you. The [install guide](install.md) has the same steps in short form, with the technical details.

## What you end up with, and who controls it

You get your own archive at your own web address. This page describes the way we recommend, on Cloudflare. If you have your own server, or files that must stay in the building, read [Running Storywell without Cloudflare](self-hosting.md) as well. Three things hold it up, and all three belong to you:

- **A Cloudflare account.** Cloudflare is the company whose computers run the archive and store your files and catalog. You pay Cloudflare directly.
- **A copy of Storywell's code on GitHub.** GitHub is a website where software is kept. Your copy is what Cloudflare publishes, and new versions arrive there.
- **Your web address**, such as `archive.yourmuseum.org`.

The people who make Storywell have no login, no key and no view of any of this. They cannot see your records, and they cannot turn your archive off. For the same reason, they cannot get you back in if you lose your accounts, so the section on keeping it safe matters.

Whoever can sign in to your Cloudflare account can reach the stored files directly, going around Storywell's own rules about who sees what. Treat that login like the key to the building.

## Who needs to be involved

- **The account owner.** Someone with the authority to hold the Cloudflare account and its payment card for the organization. Use an address the organization controls, such as `archive@yourmuseum.org`, so that the account outlives any one person's job.
- **Two stewards.** Stewards describe the material and decide what is shown. Publishing takes two of them. The account owner can be one.
- **The person who edits your website.** They are needed once for the web address, and again if you want to show exhibits on your existing site.

## Step by step

The times are our estimates for someone doing this for the first time. Prices were checked in December 2026.

| | Step | Time | Cost |
|---|---|---|---|
| 1 | **Decide.** Name the owner and two stewards. Choose the web address. | One meeting | |
| 2 | **Open the accounts.** Sign up at [Cloudflare](https://dash.cloudflare.com/sign-up) and [GitHub](https://github.com/signup) with the organization's address. Turn on two-step sign-in for both. | 30 minutes | Both are free to open |
| 3 | **Turn on file storage and the paid plan.** In Cloudflare, open Storage & databases, then R2, and complete the checkout. Then open Workers & Pages and choose the Workers Paid plan. | 15 minutes | Cloudflare charges [$5 a month](https://developers.cloudflare.com/workers/platform/pricing/) for the plan. [Storage](https://developers.cloudflare.com/r2/pricing/) is free up to 10 GB, then about $1.85 a month for each 100 GB |
| 4 | **Press the Deploy to Cloudflare button** in the [README](../README.md). Connect GitHub when asked. If the form does not come back afterwards, press the button again. Choose a short name, make up a long setup key and write it down. | 15 minutes, some of it waiting | |
| 5 | **Connect your web address.** See the next section. | 15 minutes to an hour, then up to a day of waiting | Free if you already own the domain |
| 6 | **Claim the archive.** Go to your new address with `/setup` on the end. If it says “Page not found”, wait a minute and reload. Enter the setup key, your name and the archive's name, and make a passkey (your fingerprint, face or device PIN). Print the recovery code. | 10 minutes | |
| 7 | **Invite the second steward**, and add a second passkey for yourself on another device. | 15 minutes | |
| 8 | **Turn on updates.** Do this once, following [the install guide](install.md#upgrading). | 10 minutes | |
| 9 | **Add and publish the first item.** Drop in a file, describe it, answer the questions about care, and ask the second steward to approve it. | 30 minutes | |

Plan on half a day of attention spread over two days. A museum with 100 GB of files would pay Cloudflare about $7 a month, and one with 500 GB about $14.

Whoever does step 6 becomes the archive's owner in Storywell. There is one owner at a time, who looks after the settings and makes new collections. Owning the archive does not let anyone see inside a collection. The owner can hand it to another steward at any time: in the Desk, open **People** and look for **Make someone else the owner**. Do this before the owner leaves.

We looked for a discount for nonprofits and did not find one that covers the $5. If your work puts you at risk of being attacked online, [Project Galileo](https://www.cloudflare.com/galileo/) gives free protection to groups in human rights, civil society, journalism and democracy, and you can ask what it would cover for you.

## Using your own web address

Settle this before anyone makes a passkey. A passkey belongs to one web address, so moving later means every steward has to sign in afresh.

To use an address, Cloudflare has to be the service that answers for the whole domain, the `yourmuseum.org` part. Ask your website person which of these fits:

1. **Your domain is already on Cloudflare**, in the same account. Open your Worker, then Settings, then Domains & Routes, and add `archive.yourmuseum.org`. This takes five minutes.
2. **Your domain is managed elsewhere, and you can move that part.** You add the domain to Cloudflare's free plan and change two settings, called nameservers, at the company where you bought it. Your website and email stay with the companies that run them now. The risk is in the copying: Cloudflare looks up your existing records but [does not promise to find all of them](https://developers.cloudflare.com/dns/zone-setups/full-setup/setup/), and a missed one can stop your email. Have your website person compare the lists first. Allow up to 24 hours.
3. **Nobody is sure who manages the domain, or you would rather not touch it.** Buy a separate domain for the archive inside Cloudflare, such as `yourmuseumarchive.org`, and link to it from your website. Cloudflare sells domains [at the price it pays](https://developers.cloudflare.com/registrar/), charged yearly and shown before you buy. Nothing about your current website changes.

You may be told that only the `archive.` part can be handed to Cloudflare. Cloudflare allows that [only on its Enterprise plan](https://developers.cloudflare.com/dns/zone-setups/subdomain-setup/). Keeping your domain's records elsewhere and pointing one address at Cloudflare [needs the Business plan](https://developers.cloudflare.com/dns/zone-setups/partial-setup/), which Cloudflare lists at [$200 a month or more](https://www.cloudflare.com/plans/). For most organizations, choice 3 is the better answer.

Every archive also gets a free address ending in `workers.dev`. It is fine for trying things out. Cloudflare [recommends your own address](https://developers.cloudflare.com/workers/configuration/routing/workers-dev/) for anything that matters.

## Inviting stewards

In the Desk, open **People** and make a link for each person. Send it by text or email. They open it, enter their name and make a passkey, with no password to invent. Stewards look after everything in a collection. Contributors can add drafts and cannot publish.

Before you publish, fill in **How it is run** under Settings: who the stewards answer to, what you collect, and how you decide. The [stewards' guide](stewards-guide.md) covers the daily work.

## Bringing in an existing catalog

In the Desk, open **Items**, then **Bring in a catalog**. It begins by asking what you have now, and shows the steps for that.

| What you have | What to do first | What comes across |
|---|---|---|
| **PastPerfect, CatalogIt, Artwork Archive, Omeka, ArchivesSpace, CONTENTdm, TMS or eMuseum, FileMaker, Access or Airtable** | Save the list from that program. Storywell shows which menus to use, and says when the maker has to help | The records, and the pictures if you add the folder they are kept in |
| **Excel or Google Sheets** | Nothing for Excel. From Google Sheets, download the sheet as Excel | Every sheet in the file, with your own headings |
| **A table in Word, or a web page** | Save the file as it is, or copy the table and paste it | The table |
| **A folder of scans and no list** | Nothing | One draft for each picture. The front and back of a photograph go together. Titles, captions and dates typed into the pictures are used |
| **A list on paper, or in somebody's head** | Download a sample sheet: one is for a museum, one for a family or community group, and one for an artist | What you type in |
| **Library files**, such as MARC, Dublin Core or EAD | Nothing | The records |

Then it goes like this:

1. **Choose the file.** A spreadsheet, a CSV file and most exports can be used as they are. Nothing has to be converted first.
2. **Check the columns.** Most of them already have a suggestion, such as *Object Name* for the kind of thing. Each column shows three of your own values, and the first three records show how they will look. A column with no place of its own can become a field of yours. Columns such as donor, price and storage place are suggested as fields that only stewards see.
3. **Read what it found.** It lists rows without a title, dates it cannot place on a timeline, and numbers that are used twice. You can fix the sheet and choose it again.
4. **Bring them in.** Everything arrives as a private draft, so nothing is shown by accident.
5. **Add the folder of scans.** Each picture goes to its record by the file name in your list, or by your own object number. You see the matches first, and you can type a number for the ones left over.

**Do twenty rows first**, look at them with your second steward, and then do the rest. One button removes every draft from an import that nobody has worked on since, so a first try costs nothing. A list can have 25,000 rows. Allow several days for a large collection: the computer's part takes minutes, and deciding what may be public takes longer.

Most picture files work as they are, including TIFF from a scanner and HEIC from an iPhone. Visitors get a smaller copy, and the original stays as it was. A few kinds, such as Photoshop files, raw files from a camera and old film formats, need a copy made with a free program. [Bringing in a catalog](importing.md) has the list, and the steps for each program with its menus.

Keep using your present catalog for loans, insurance and shelf locations. Storywell is for keeping and sharing the material itself.

## Showing exhibits on your existing website

An exhibit you make in Storywell can appear inside a page of the website you already have, looking like part of that page. You copy a short piece of code from Storywell, and your website person pastes it in once. Later changes to the exhibit appear by themselves. Only published material can be shown this way. [Showing exhibits on your website](embedding.md) explains how, for the common website builders.

## Keeping it safe

Archives are lost when the one person with the password leaves, when the credit card that pays for the account expires, or when a company closes. Set aside an hour in the first week, open **Safekeeping** in the Desk, and do the list at the top:

- **Two stewards who can sign in**, each with a second passkey or a recovery code on paper.
- **A copy on a drive.** Press **Save it to a folder or a drive**. Keep the drive away from the building. It includes private material, so guard it as you would the originals. Do it again twice a year, into the same folder.
- **A second copy every night**, at another company, in an account your organization opens. It costs a few dollars a month for 500 GB or less.
- **The safe key**, a code that you print on paper and lock away with whatever else you could not afford to lose. If everyone who could sign in has gone, the person who has that paper can use the code to get in.
- **The accounts sheet.** It says who holds the Cloudflare account, the GitHub account and the domain, who pays, and when each is renewed.

Two more things live outside Storywell:

- **Have a second person on the Cloudflare account.** In Cloudflare, open Manage Account, then Members, and [invite them](https://developers.cloudflare.com/fundamentals/manage-members/manage/) as a Super Administrator. Do the same on GitHub by adding them to your copy under Settings, then Collaborators.
- **Check the payment card** when it is renewed. If Cloudflare cannot charge you, the archive could stop.

**If the person who set it up leaves,** another steward can remove their role under **People**. If they made the safe key, that ends it, so make and print a new one. Then change the password and recovery details on the Cloudflare and GitHub accounts, and remove them as a member. If they were also the archive's owner in Storywell, have them make someone else the owner before they go. If they have already gone, [Never losing your archive](never-lose-it.md#if-the-person-who-set-it-up-has-gone) says what to do, case by case.

## Upgrading

Once a month, your copy on GitHub looks for a new version of Storywell. When there is one, it writes you a page, called a pull request, which says in plain words what is new and what to do. Make a safekeeping copy, press **Merge**, and Cloudflare publishes the new version in about five minutes. Nothing changes until you press it.

The button leaves the monthly check out of a new copy, which is why step 8 above matters. Put a reminder in your calendar twice a year as well, to open your copy on GitHub and see whether anything is waiting. An archive that is never upgraded keeps working, and it also keeps any security problem that later versions have fixed.

## Four ways to have it set up

**Do it yourself.** This suits you if someone in the group has set up a website before. It takes about half a day.

**Do it with an AI helper.** Tools such as Claude Code or Codex can do the technical steps on your computer while you open the accounts and decide. [Here are messages to start with.](with-an-ai-helper.md) This suits you if you are comfortable installing a program.

**Have someone you trust do it in your accounts, then hand it over.** This suits most museums. The accounts are opened in your organization's name with your card. The helper is invited in and does steps 3 to 5 and 8. Then either you do step 6 yourself, or the helper does it, ticks **I am setting this up for someone else**, sends you an invitation, and makes you the owner once you have joined. Both ways, the helper is not made a steward and has no view inside through Storywell. When you are the owner, remove the helper from both accounts. Until you do, they could still reach the files, or the owner's place, through Cloudflare. The [install guide](install.md#handing-over) has a checklist for the helper. Agree on their fee beforehand: Storywell itself costs nothing.

**Share one installation between several groups.** A library, a university or a coalition runs one Storywell, and each group has its own collection with its own stewards. This suits small groups that trust the host and do not want accounts of their own. Stewards of one collection cannot see into another, and the host gets no view inside through Storywell. The host does hold the Cloudflare account, pays the bill, and could reach the stored files directly. Write down what happens if the host stops.

## Leaving

You can leave at any time and take everything with you. The safekeeping copy holds every file, the catalog as spreadsheets, and the full history, in a standard form that libraries use (called BagIt). It opens in any browser without Storywell, and another Storywell can be made from it, on Cloudflare or anywhere else. When you have checked your copy, delete the Worker, its database and its storage in Cloudflare, and cancel the paid plan there.

## What differs, by kind of group

| | Small community group | Museum | Oral history project | Individual artist |
|---|---|---|---|---|
| **Who sets it up** | A trusted helper, or a shared installation | A helper in the museum's accounts, with the website person | The project's technical partner, or the host institution | Yourself |
| **Account owner** | An address two people can open | A museum address, with the director as second person | The institution that will still exist after the grant ends | You, with one person who could step in |
| **Web address** | A new domain bought in Cloudflare | `archive.` on the museum's domain, if it can move | A new domain, or a page on the host's site | Your own domain |
| **Stewards** | Two or three from the group | Collections staff, and someone from the community | The interviewer, and someone the narrators trust | You alone. Turn off the two-person rule in Settings |
| **First job** | Write down who the stewards answer to | Import the catalog | Adjust the consent agreement, then record one test interview | Choose twenty works and describe them well |
| **Space to expect** | Under 10 GB | 100 scans of 100 MB take 10 GB | About 1 GB for each hour of high-quality sound | 1,000 full-size photographs of 50 MB take 50 GB |
| **Cloudflare's monthly charge** | $5 | $7 to $15 for 100 to 500 GB | $5 to $7 for up to 100 hours | About $6 |

**A group whose work is going on now,** such as an organizing group, a tenants' union, a study circle or an outreach program, sets it up like a small community group and chooses "What our group is doing now" when Storywell asks what it is keeping. Three more things to settle first:

- **What you will not keep.** Agree on it before the first photograph. Names of people who did not ask to be named, and anything that could be used against someone, are better left out than locked away. Read [Keeping people safe](stewards-guide.md#keeping-people-safe) together.
- **Who holds the account.** It can be ordered to hand over what is in it. An account in the name of an organization with a lawyer is better than one person's.
- **Who the group is.** Make it a circle, and put each member in it. Another organization gets a guest link, and no account.

An oral history project should budget for the years after the grant. Five years of the paid plan is $300, and it is worth asking the funder whether that can be paid in advance to the institution that will hold the account.
