# Showing your archive on your website

An exhibit, a walking tour, a story, an interview, a single item, a place, or a collection's map can appear inside a page of your own website. It is not a window onto another site. It takes your website's typeface, text size and colors, and it grows to the height it needs.

It always shows what is in the archive now. Change a caption in the archive and your page changes. Withdraw a photograph and it is gone from your page the next time anyone opens it.

## Before you start

A steward of the collection does this once.

1. In the Desk, open **Settings** and find **Showing this on other websites**.
2. Choose **Only the websites listed here** and write your website's address, such as `yourmuseum.org`.
3. Save. The change is written in the collection's history.

`yourmuseum.org` also covers `www.yourmuseum.org`. Any other address, such as `visit.yourmuseum.org`, goes on a line of its own. This is because on many services each such address belongs to someone different.

Until a website is on the list, nothing from the archive appears there.

The page you want to show must also be published and open to anyone. Drafts, and anything kept to a circle or to stewards, never leave the archive.

## Put it on your page

In the Desk, open the story or exhibit and find **Show this on your website**. For a tour, it is **Show this tour on your website**, at the end of the tour's page. Copy the two lines. They look like this:

```html
<script src="https://archive.example.org/embed/v1.js" async></script>
<storywell-embed src="https://archive.example.org/c/our-town/exhibits/the-strike"><a href="https://archive.example.org/c/our-town/exhibits/the-strike">Open this at Our Archive</a></storywell-embed>
```

Paste them into your page where the exhibit should appear. The address after `src=` is the ordinary address of the page, the one in your browser's address bar. To show something else, such as one interview, put that page's address in both places.

The link inside is what visitors see if the archive cannot be reached, so please keep it.

### What a walking tour looks like

First its picture, its title and two buttons: **Open the full tour**, and **Walk it with your phone** for a tour that is walked. Then the way from stop to stop, drawn as a map beside a list of the stops. Then every stop in order, with its number, its picture or its two pictures from then and now, its words, and its recording with the words that are said.

The map is drawn from the archive's own lines, so no map company is asked for anything. A place that is approximate is an area on it. A place that is hidden is in the list and not on the map. A picture to look around in is shown flat, with a link to the tour, where people can turn it.

### WordPress

1. Edit the page and add a **Custom HTML** block.
2. Press **Edit HTML**. Stay on the **HTML** tab and paste both lines there. Do not use the JavaScript tab. Older versions of WordPress have no button or tabs: paste into the block itself.
3. Press **Update** in that window, then **Publish** or **Save** the page.
4. Look at the page itself. While you are editing, WordPress shows only the link.

**Who can do this.** On a site you host yourself, an administrator or an editor. When anyone else pastes the lines, WordPress removes the script without saying so, and visitors see only a link to the archive. On a network of sites it does this to everyone but the network's own administrator. ([WordPress: roles and capabilities](https://wordpress.org/documentation/article/roles-and-capabilities/#unfiltered_html)) On WordPress.com, scripts need a paid plan with hosting features turned on. ([WordPress.com: Custom HTML block](https://wordpress.com/support/wordpress-editor/blocks/custom-html-block/))

**If you are an author.** There are two ways through.

- Ask an administrator or editor to paste the lines once and save them as a pattern: select the block, open its **Options** menu (the three dots), choose **Create pattern**, give it a name and leave **Synced** on. You can then add that pattern to your own posts, and the exhibit appears there in full. Do not detach the pattern, because WordPress would then remove the script when you save.
- Or paste the page's ordinary address on a line of its own. WordPress then asks the archive for a version in a frame. WordPress limits such a frame to 1,000 pixels tall, so longer pages scroll inside it, and it looks like the archive rather than like your website.

If your page already has a title, the exhibit's own title repeats it. Tick **Leave out the title and summary** in the Desk before you copy the lines.

### Squarespace

Edit the page, add a **Code** block, choose HTML, and paste the lines. Squarespace runs scripts in code blocks on its Core plan and above. ([Squarespace: code blocks](https://support.squarespace.com/hc/en-us/articles/206543167-Code-blocks))

You may see a note instead of the exhibit while you are signed in and editing. Look at the page in a private window to see what visitors see.

Some older Squarespace sites, on version 7.0, change pages without loading them afresh. There, visitors who arrive from another page of yours may see only the link until they reload. Turn off **Enable Ajax loading** in **Site Styles**. If your template does not let you, put the first of the two lines, the one that starts with `<script`, under **Code Injection** in the **Header** box, so that every page has it. ([Squarespace: Ajax loading](https://support.squarespace.com/hc/en-us/articles/115000253288-Ajax-loading-in-version-7-0))

### Wix

1. Choose **Add Elements**, then **Embed Code**, then **Custom Element**.
2. Under **Choose Source**, choose **Server URL** and enter `https://archive.example.org/embed/v1.js`.
3. For **Tag Name**, enter `storywell-embed`.
4. Choose **Set Attributes**, add one named `src`, and give it the address of the page you want to show.
5. Drag the element as wide as you want the exhibit to be. On the phone version of your page, stretch it to the full width there too.

It uses the typeface, size and color of your site's own **Paragraph 2** and **Heading 2**, and the page grows as tall as the exhibit. Look at the published page to judge it, because Wix shows custom elements in a frame while you edit.

Do not use Wix's **Embed HTML** for these lines. It keeps them in a frame of a fixed height, on an address that is not your website's, so the archive will not answer unless any website may show the collection.

Wix asks for a Premium plan, your own domain, and no Wix ads. Wix also says attributes are not open to every account yet. If you do not see that choice, use the [frame](#if-your-website-builder-does-not-allow-scripts). ([Wix: adding a custom element](https://support.wix.com/en/article/wix-editor-adding-a-custom-element-to-your-site))

### Shopify

In the theme editor, open the page, add a **Custom Liquid** section or block, paste the lines, and save. Not every theme has one. ([Shopify: sections and blocks](https://help.shopify.com/en/manual/online-store/themes/theme-structure/sections-and-blocks))

### Google Sites

Google Sites keeps pasted code in a frame of its own, on an address that is not your website's. So do not paste the two lines. Use the [frame's address](#if-your-website-builder-does-not-allow-scripts) instead.

1. In the archive, under **Settings**, **Showing this on other websites**, choose **Any website**. Google Sites refuses a page that names the websites it may appear on, whichever ones it names. If any website is too wide for your collection, add a button on your site that links to the archive.
2. In Google Sites, choose **Insert**, then **Embed**, then **By URL**, and enter the frame's address.
3. If Google says it "can't embed due to provider site permissions", it may be remembering an earlier try. Add `&look=light` to the end of the address and enter it again.
4. Choose **Insert**, and drag the lower edge to make it as tall as you like. Longer exhibits scroll inside it.

It keeps the archive's own look. ([Google: embed in Sites](https://support.google.com/sites/answer/90569))

### If your website builder does not allow scripts

Use this address anywhere that takes a page to embed, or an iframe:

```html
<iframe src="https://archive.example.org/embed/frame?path=/c/our-town/exhibits/the-strike" title="The strike, from Our Archive" style="width:100%;height:900px;border:0" allowfullscreen></iframe>
```

It shows the same things, with the archive's look instead of yours. You choose its height. To choose its ground, add `&look=light`, `&look=paper` or `&look=dark` to the end of the address.

## If it does not appear

Visitors see a plain link when something is wrong. The reason is written for you in the browser's console. In most browsers, right-click the page, choose **Inspect**, then **Console**, and look for a line that starts with "Storywell".

- **"was not shown."** The page is not published for everyone, or your website is not on the list in Settings. The message names the address to add. The archive does not say which of the two it is, so that nobody can use it to find out what is kept private.
- **"in a sealed frame."** Your website builder puts what you paste in a frame that hides which website it is on. Use the [frame](#if-your-website-builder-does-not-allow-scripts) instead.
- **"did not answer."** The archive cannot be reached, or your website's security policy does not allow it. See [below](#content-security-policy).

## What is sent about your visitors

- Your page asks the archive for the exhibit, its pictures and its recordings. As with any website, the archive's host receives the visitor's network address in order to answer.
- The archive is told which website is asking, such as `https://yourmuseum.org`. It is not told which page.
- No cookie is set or read, and nothing is stored in the browser beyond the ordinary copies browsers keep of pictures.
- There are no analytics, no fonts from elsewhere, and no requests to anyone but the archive. Storywell keeps no log of requests unless whoever runs the archive turns that on.
- Someone signed in to the archive sees the same thing on your website as everyone else.

## For developers

### Attributes

Everything but `src` is optional.

| Attribute | What it does |
| --- | --- |
| `src` | The full address of a public page: an exhibit, tour, story, item, interview, place, or a collection's places. For an interview, `?t=90` starts at 90 seconds. |
| `look` | `light`, `paper` or `dark` gives the exhibit its own ground. Leave it out to use your page's colors. |
| `accent` | The color of marks and links under the pointer. Any CSS color, including `var(--brand)`. Without it, the color of your own links is used. |
| `font` | The typeface for reading. Without it, your page's typeface at that point. |
| `heading-font` | The typeface for titles and quotations. Without it, that of the first heading on your page. |
| `width` | `full` reaches both edges of the window, even from inside a text column. If something around it would cut it off, it stays in the column. |
| `intro` | `off` leaves out the title and summary, for a page that has its own. |
| `heading-level` | The level of the exhibit's title, from 1 to 5. Without it, one below the heading before it on your page. |

Attributes can be changed with a script at any time. Several elements can stand on one page, and including the script twice does no harm. Each one loads as it comes near the screen.

### Styles

The exhibit is in a shadow root, so your styles and its styles do not touch. These custom properties reach in. Set them on `storywell-embed`:

```css
storywell-embed {
	--sw-heading-font: 'Brand Serif', serif;
	--sw-accent: #0b6b63;
	--sw-gap: 3rem;
	margin-block: 4rem;
}
```

| Property | |
| --- | --- |
| `--sw-font`, `--sw-heading-font`, `--sw-label-font` | Typefaces |
| `--sw-size` | Size of the reading text |
| `--sw-title-size`, `--sw-heading-weight`, `--sw-heading-ink` | Largest size of the exhibit's title, and the weight and color of titles |
| `--sw-ink`, `--sw-ground`, `--sw-accent`, `--sw-rule` | Text, background, marks, hairlines |
| `--sw-measure`, `--sw-width`, `--sw-gap`, `--sw-gutter` | Line length, widest size, space between things, space at the edges |
| `--sw-top` | Height of a header that stays at the top of your page |
| `--sw-room` | Space held while the exhibit loads |

### Events

`storywell:shown` fires on the element with `detail.title` and `detail.url`. `storywell:failed` fires with `detail.reason`. Both bubble.

### Content Security Policy

If your website sends a Content-Security-Policy, add the archive to these:

```
script-src https://archive.example.org;
connect-src https://archive.example.org;
img-src https://archive.example.org;
media-src https://archive.example.org;
```

Nothing else is needed. You do not have to allow `unsafe-inline` or `unsafe-eval`. For the framed version, add only `frame-src https://archive.example.org`.

### Plain data, to build your own page

```
GET https://archive.example.org/embed/v1/show?format=json&path=/c/our-town/exhibits/the-strike
```

The answer has the exhibit's title, summary, credits and blocks in order, with a full address for every item, picture, recording and caption file. A tour has its stops as blocks of the kind `section`, each followed by what is at that stop, and `tour` holds the way between them. The fields are described in [`src/lib/exhibit/types.ts`](../src/lib/exhibit/types.ts).

- The website has to be on the collection's list, which is checked from the `Origin` header a browser sends. From a server, send that header yourself: `Origin: https://yourmuseum.org`.
- Pictures and recordings are checked the same way, so they need `crossorigin="anonymous"`: `<img src="…" crossorigin="anonymous" alt="…">`.
- Show each item's `credit`, and its `content_note` before the picture.
- Please ask again on each visit, or often. An `ETag` makes that cheap. If you keep copies, something that was withdrawn stays on your page, and removing it becomes your responsibility.

### What the archive answers

| Address | |
| --- | --- |
| `/embed/v1.js` | The script. Kept by browsers for an hour. |
| `/embed/v1/show?path=` | One page, ready to show, or as data with `format=json`. |
| `/embed/v1/file/[id]` | Pictures, sound, film, and `captions.vtt`. Parts of a file can be asked for with `Range`. |
| `/embed/frame?path=` | The bare page for a frame. Takes `look`, `accent` and `intro`. It sends `{ type: "storywell:height", height }` to the page around it. |
| `/embed/oembed?url=` | oEmbed, for pasting an address into WordPress and others. |

Everything is answered as for a visitor who is not signed in. A page that is private, missing, or asked for by a website not on the list gets the same 404.
