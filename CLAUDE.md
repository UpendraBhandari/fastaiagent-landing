# fastaiagent.net — working notes

Static marketing site + blog for FastAIAgent. No build system, no dependencies.
GitHub Pages serves this branch as-is. README.md documents the file layout and
how to write a post; this file is the stuff that is not obvious from the code
and that cost debugging rounds to learn.

## Non-negotiables

**Run `node tools/build-blog-meta.js` before every push that touches `posts/`.**
It regenerates `feed.xml`, `sitemap.xml`, `robots.txt`, `posts/series.js`,
`posts/meta.js` (what every blog card shows), one HTML page per post under `blog/`, and the crawlable post list inside
`blog.html` (between the `posts:start` / `posts:end` markers) plus its copy at
`blog/index.html`. These are committed files, not generated
on request — Pages serves the repo as-is. A post added without this step is
invisible to feed readers, search engines, and link previews.

**Verify rendering in a real browser, not by reading the HTML.** The site is
client-rendered by `support.js` (a framework called DC); asset paths can all
look correct while the page fails to mount. Headless Chrome is available:

```bash
CHROME="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
"$CHROME" --headless --disable-gpu --virtual-time-budget=8000 \
  --dump-dom "https://fastaiagent.net/blog/<slug>/" > /tmp/r.html
# then check: does #dc-root exist, is there body text, any "not found"?
```

This was learned the hard way — per-post pages shipped broken ("Post not
found") after every path was verified by hand but the page was never rendered.

**Live is production.** Pages serves the `site_v2` branch, which is also the
default branch. Every push goes straight to fastaiagent.net. There is no
staging. For a local preview: `python3 -m http.server 8787` and browse
`http://127.0.0.1:8787/`.

## Pushing

The repo is `UpendraBhandari/fastaiagent-landing` but `gh` usually has
`fastaifoundry` as the active account, which has write access but is not the
owner. Pushes fail with 403 unless you switch first, and it is polite to switch
back:

```bash
gh auth switch --hostname github.com --user UpendraBhandari && git push
gh auth switch --hostname github.com --user fastaifoundry
```

A branch ruleset protects `main` and `site_v2` (PR + code-owner approval, no
force-push, no deletion). The owner has an admin bypass, which is why direct
pushes work. Wait for the Pages build before verifying:

```bash
gh api repos/UpendraBhandari/fastaiagent-landing/pages/builds --jq '.[0]|"\(.status) \(.commit[0:7])"'
```

## Publishing a post from LinkedIn

The author's LinkedIn articles and posts are the source. **Do not ask them to
paste the text** — the full body is in the page HTML. WebFetch returns only a
summary and discards the original, which is misleading.

```bash
curl -fsSL -A "<a browser UA>" "<linkedin url>" -o page.html
python3 ~/fastaiagent-landing-source-assets/extract.py page.html
```

`extract.py` lives outside the repo, alongside `originals/` (every source
image and video at the resolution LinkedIn served) and `extracted-text/`. It
emits markdown with `@@IMAGE n <url>@@` markers in position.

Gotchas it already handles, each found by diffing against text the author had
supplied by hand:

- LinkedIn injects "Recommended by LinkedIn" chrome *between* article blocks
- a naive chrome filter silently eats the closing paragraph
- splitting text on blank lines tears apart code blocks that contain them
- one link may be split across two anchors with the tail auto-linked to a bogus
  host (`http://scorers.py` nearly shipped as a live link)
- image URLs need their signed query string; larger size variants return 403
- LinkedIn only serves 640×400 thumbnails to a logged-out fetch

Conversions that are always applied:

- **Unicode math-bold → real `**bold**`.** LinkedIn's fake bold (`𝗖𝗜𝗦𝗢`) is
  different characters from `CISO`: screen readers mangle it, site search and
  Google do not match it as the word.
- **Strip trailing hashtags** and "check fastaiagent.net" pointers — the post
  was written to point *at* this site from elsewhere.
- **Resolve `lnkd.in` shortlinks** to their real targets rather than shipping
  opaque redirects that can be retargeted later.
- No tables, no nested lists, no raw HTML — `markdown.js` supports none of them.
- **A key message is `==text==`.** `markdown.js` turns it into `<strong class="key">`,
  which `post.html` draws bold and underlined (there is no other underline). No
  space just inside the marks, no `=` in the text, and only a handful per post,
  or nothing stands out. Keep it out of the `## Questions and answers` section:
  the answers are also written out as plain text for search.

## Front matter

`title`, `date` (`Sep 12, 2026`, display only), `tag` (topic), `summary`
(the card blurb *and* the og:description — it is the first thing a reader
sees), `author`, `minutes`, `cover`. Optional: `kind: video` for a ▶ Video
badge; `series` + `part` to join a series (the Agent Debugging Manifesto, The
Evaluation Series), plus `parts: 3` while a series is still being published so
part 1 reads "Part 1 of 3" rather than "of 1"; and `hero: false` to keep the
cover for the blog card and link preview but not show it above the post — use it
when the cover would duplicate the post's first image or video.

Search-only fields: `seo_title` replaces the `<title>` a search result shows
while the headline and share card keep `title` — use it when the title is a
hook with no searchable words in it ("Everyone in the room said yes."); and
`updated` (same format as `date`) when a post is revised, which sets
dateModified and the sitemap's lastmod.

`seo_description` (160 characters at most, the build rejects more) is the
snippet under a search result; without it the snippet is `summary`, which is
usually longer than Google shows and written as a hook. `summary` stays the card
blurb and the share-card text either way. `keywords` (comma-separated) goes into
the post's structured data.

A section headed exactly `## Questions and answers`, with each question as a
`### ` heading and its answer in the paragraph below, is also emitted as
FAQPage structured data. Write the questions the way people type them into a
search box, and answer in two or three sentences taken from the post. The
section ends at the next `## ` heading or at a `---` rule; put a rule before a
closing footer line so it does not become part of the last answer.

A title of the form `<series>, Part N: <headline>` is one line for search and
share cards; on the page the part before the colon is set as a small lead above
the headline, and blog cards show the headline only.

A search title gets ` — FastAIAgent` appended only when the result still fits
in 60 characters, which is about what a search result shows.

A post with no cover gets the busy default share image. `tools/share-card.html`
renders a 1200x630 title card instead (the command is in its first lines); set
it as `cover:` with `hero: false`.

Manifest order in `posts/index.js` is display order, and must be newest-first.
The build fails loudly if it is not — this silently drifted twice before the
guard existed.

## Video posts

Video goes in `posts/videos/` as `<name>.mp4` with a `<name>.jpg` poster
beside it; `markdown.js` derives the poster path from the video path, so the
basenames must match. Reference it exactly like an image.

Self-host, never embed LinkedIn's player: an embed loads their tracking into
the page and shows a login wall to some visitors. Pull the poster as a frame
from the video with ffmpeg rather than using LinkedIn's thumbnail, which has a
play-button overlay burned in. Re-encode large files (`-vf scale=1280:-2 -crf
24 -movflags +faststart`).

**Portrait cut for phones.** A 1440-wide screen recording shrinks to about a
quarter size on a phone held upright, so table text is unreadable. A video can
ship a second, 4:5 cut as `<name>-portrait.mp4` + `<name>-portrait.jpg`;
reference it as `<name>.mp4#portrait` and `markdown.js` picks it on a narrow
portrait screen. Desktop and the pre-rendered copy keep the wide cut. The demo
videos are not hand-edited: they come from Playwright recorders in
`fastaiagent-enterprise/files_claude/articles/video/<topic>/` (gitignored),
and `guardrails-portrait/` is the portrait variant — app filmed at 600×750,
browser scale factor 1.8 so frames come out 1080×1350, cards re-flowed. Setting
Playwright's `device_scale_factor` does **not** work for this: video is
captured in CSS pixels and only ever scaled down.

## Analytics

`analytics.js` holds the measurement ID once and is loaded from the native
`<head>` of every page. Pageviews are sent **manually** (`send_page_view:
false`) because `post.html` only knows the article title after its markdown
loads — an automatic pageview reported every article under the placeholder
title. Pages that resolve their title late set `window.FA_DEFER_PAGEVIEW`
before loading the script and call `FA_ANALYTICS.pageView()` when ready.

Only the live site reports: `analytics.js` loads Google's library when the
hostname is fastaiagent.net, so a local preview or a test run on 127.0.0.1
sends nothing (one test round had counted about 800 local page loads).

Self-hosted video emits GA4's standard `video_start` / `video_progress` /
`video_complete`. Media events do not bubble, so the listeners are registered
in the **capture phase** at document level; that also covers players the app
renders after load. The hidden pre-render copy is excluded so it cannot report
phantom plays.

## Why posts live at `/blog/<slug>/`

Every post URL used to serve byte-identical HTML whose only metadata was
`<title>Blog — FastAIAgent</title>`. Crawlers that do not run JavaScript
(LinkedIn, Slack, X) saw an empty shell, so every share rendered a blank card.

The build now writes one page per post with real title, description,
canonical, Open Graph and Twitter tags, plus the article body pre-rendered
with the site's own `markdown.js`. The pre-rendered copy is hidden as soon as
scripting is detected, so a browser never shows it twice — identical content
either way, nothing cloaked.

Two things this depends on, both easy to break:

- Generated pages carry `<base href="/">` as the **first** element in `<head>`.
  The runtime resolves components as `./nav.dc.html` (`COMPONENT_DIR = "."`),
  which from `/blog/<slug>/` would 404 and the app would never mount.
- Post asset paths are root-absolute (`/posts/...`), so a post renders the same
  at either URL. `post.html?slug=` still works for links already shared.

Posts with no `cover` fall back to `assets/social-default.jpg`, never an SVG —
social scrapers will not render SVG.

## Verify after publishing

```bash
curl -fsS -o /dev/null -w "%{http_code}\n" https://fastaiagent.net/blog/<slug>/
curl -fsS https://fastaiagent.net/feed.xml | xmllint --xpath 'count(//item)' -
# then render it, per "Non-negotiables" above
```

LinkedIn caches preview cards for about a week. If a URL was shared before its
OG tags existed, clear it once at linkedin.com/post-inspector.

## Page speed and layout shift

Measured on a simulated phone (slow 4G, 4x slower CPU), these are what moved
the numbers. Each was a real regression before it was a rule.

- **An `<img src>` in a page template downloads before the page can render.**
  The template inside `<x-dc>` is not shown until `support.js` runs, but the
  browser's preload scanner reads it as plain HTML and starts every image at
  once. Seven screenshots on enterprise.html pushed first paint from about 1.5s
  to 3s. Every template image below the first screen gets `loading="lazy"`,
  `decoding="async"` and its real `width` / `height`.
- **React is served from `assets/vendor/`**, by two `<script>` tags placed before
  `support.js` in every page head. Left alone, `support.js` fetches React from
  unpkg after it has run: a second host, found late, and the whole site is
  blank when unpkg is down. The two files are byte-for-byte the unpkg ones
  (their sha384 equals the `REACT_SRI` / `REACT_DOM_SRI` constants in
  `support.js`). If the tags are missing the runtime falls back to unpkg by
  itself. If `support.js` is ever replaced with one built for another React
  version, replace both files to match.
- **The nav's placeholder must be the nav's real height.** The nav is fetched
  after the page mounts and wraps to two, three or four rows on a narrow
  screen (61 / 107 / 147 / 183px). A fixed 64px placeholder made every page
  jump down on a phone. Each page head sets `--nav-h` per width and the
  placeholder uses it (`hint-size="100%,var(--nav-h)"`). After changing the
  nav's links or buttons run `node tools/nav-heights.mjs` and paste the rule it
  prints into every page head (index, enterprise, pricing, docs, about, blog,
  post, 404).
- **Never give a template image a placeholder for its address.** The browser
  reads `<img src="{{ x }}">` as plain HTML before the page mounts and requests
  the placeholder itself — a 404 and a console error on every load. Build the
  image in `renderVals` with `React.createElement` and put `{{ hero }}` in the
  template (the post hero, the blog cards and the enterprise enlarged view all
  do). The same goes for SVG coordinates: the home page's loop builds its
  spokes and dot that way. A clean console is the point — any error is then a
  real one.
- **The theme is set in each page's native head**, before the first paint: the
  visitor's stored choice, else the device's light or dark setting.
  `nav.dc.html` applies the same rule when it mounts; change them together. In
  `<helmet>` it ran late and a light-mode visitor saw the page dark first. The
  favicon link is in the native head for the same reason (the browser asked
  for `/favicon.ico` before the helmet was applied).
- **An image near the top of a post says its size.** `![alt](/posts/images/x.webp#800x450 "caption")`
  — `markdown.js` turns the `#800x450` into `width` / `height`, so the space is
  held while the image loads and the text below does not jump. It is the size
  the image is drawn at; the file can hold twice the pixels. Screenshots far
  down a post work without it.
- **What sits below an article waits for the article.** `post.html` holds the
  series links, "Keep reading" and the "Try it" box until the markdown has
  arrived, so they are never drawn under the header and pushed down. If the
  markdown cannot be fetched, the page shows the copy the build already wrote
  into it (`[data-post-body]` inside `#prerender`).
- **Anything that changes by itself must keep its height.** The home page's
  stack panel showed one layer at a time and auto-advances every three
  seconds; on a phone each layer's text is a different height, so the whole
  page below it moved every three seconds. All nine panels are now drawn in
  one grid cell with only the current one visible, so the box is as tall as
  the tallest. The loop's ticker header is one row at every width for the
  same reason. Check with the page left idle, not only while it loads.
  The four personas under the hero ("Who it is for") follow the same rule, and
  their ring is the clock: a CSS animation on the lit icon whose end moves to
  the next persona (`WHO_MS`). Pausing the animation pauses the loop: while
  the section is off screen, while the pointer is moving over it, while it
  holds keyboard focus. Choosing a persona or an arrow holds it until Play.
  The head to head ("FastAIAgent vs the frameworks") is the same again, with
  the line under the lit chip as its clock (`VS_MS`) and one difference: it
  turns only while its chips are on screen. A card is two screens long on a
  phone, so further down the reader is in the rows; and the whole block is
  over four screens on a small phone, so "a third of it in view" never
  happens and a loop that waited for that never started. The previous / next
  buttons under the card are for phones only (on a wide screen they repeated
  the chips) and hold all seven names in one cell: a name that wraps made the
  bar, and the page, taller for that one framework.
- **The `rise` fade-in starts at opacity .01, not 0** (`theme.css`). Chrome
  does not count text drawn at opacity 0 as painted, and reported the page's
  largest paint only at a later repaint — up to a second after the header was
  on screen.
- **The footer must never start on screen.** `post.html`'s article and
  `blog.html`'s list have `min-height:100vh`; without it the footer was drawn
  under an empty frame and thrown down the page when the content arrived.
- **A post page knows its header before its markdown loads.** The build writes
  `window.FA_POST_META` (title, summary, date, cover and its pixel size) into
  each generated page and preloads the cover, so the first render already has
  the headline. The article text follows.
- **The blog index reads `posts/meta.js`**, not the posts. It used to fetch
  every post's markdown to read the front matter — one request per post. The
  file is loaded in the native head (with `posts/series.js`) so the cards are
  in the first render; the old per-post fetch remains only as a fallback.

To measure: Chrome's Lighthouse, or PageSpeed Insights on the live URL. The
numbers that matter are LCP (under 2.5s) and CLS (under 0.1).

## Search engines

What a crawler needs is in the **native `<head>`** of each page, not in
`<helmet>`: title, description, canonical, Open Graph. `<helmet>` is moved into
the head by `support.js`, so anything left there is invisible to a crawler that
does not run scripts — every top-level page shipped that way, with no canonical
and no share card. Adding a page means writing that block by hand; copy it from
`about.html`.

- Canonicals are the `.html` addresses (`/pricing.html`), and the home page is
  `/`. Pages also answers at `/pricing` and `/index.html`; the canonical is
  what keeps those from counting as separate pages. Link to home as `./`.
- Posts carry JSON-LD (`BlogPosting`, `BreadcrumbList`, and `VideoObject` when
  the body has a self-hosted video) generated by the build.
- "Keep reading" on each post is `window.FA_RELATED` in `posts/series.js`:
  same `tag` first, then shared vocabulary. Consistent tags make it better.
- `post.html?slug=` redirects to `/blog/<slug>/` so one article has one URL.
- **Topic pages** (`/blog/topic/<slug>/`) are generated for the tags listed in
  `TOPICS` at the top of the build script, once a tag has three posts. They are
  `blog.html` with a different head and `window.FA_TOPIC` set. A post joins one
  by using that exact `tag:`, and can join more with `topics: Agent Replay,
  Evaluation` — `tag` is the one label on its card, `topics` is membership. The
  build rejects a topic name it does not know. A new topic needs an entry in
  `TOPICS` (slug, the phrase people search for, a two-line intro).
- **Main pages carry a crawler copy.** Half of what index, pricing, enterprise,
  docs and about show lives in their scripts as data, so a crawler that does
  not run scripts (most AI crawlers) saw `{{ placeholders }}`. After editing
  one of them, or nav / footer, run `node tools/prerender-pages.js` — it
  renders each page in headless Chrome and writes the result between the
  `prerender:start` / `prerender:end` markers. The blog build prints a WARNING
  when a copy is older than its page.
- **The sitemap dates the main pages too.** The blog build gives each one a
  `lastmod`: the day of the file's last commit, or today when the page differs
  from the committed one. The crawler copy is left out of that comparison, so
  re-rendering it (which rewrites the clock in the home page's ticker) does not
  move a date. After editing a main page run the prerender tool, then
  `node tools/build-blog-meta.js`, and commit `sitemap.xml` with the page;
  skipped, the date only catches up the next time a post is published.
- **Screenshots are WebP** (`quality=86`, a fifth of the PNG size). Covers stay
  JPEG: they are the share-card image and scrapers are pickier. A `.webp` with
  the same name beside a cover is what the page itself shows (the build looks
  for it); without one the JPEG is shown. Make it with
  `python3 -c "from PIL import Image; Image.open('x.jpg').convert('RGB').save('x.webp','WEBP',quality=86,method=6)"`.
- **Main pages have hand-written structured data** in their head (`WebPage` or
  `AboutPage`, `BreadcrumbList`); it repeats the page's own title and
  description, so change them together. The pricing FAQ is different: a section
  labelled `Questions`, each question an `<h3>` with its answer in the `<p>`
  after it, is written out as `FAQPage` data by `tools/prerender-pages.js`
  inside the generated block, so it always matches what the page shows. The
  home page's "Who it is for" section is read the same way: each persona's
  `<h3>` is the question that reader types into a search box and the `<p>`
  after it the answer, so keep the answer one sentence that names FastAIAgent.
  A page can have several such sections (`FAQ_LABELS` in the tool names them);
  the home page's head to head is the second, one question for each framework.
- **The home page's personas are data** (`WHO` in the script of `index.html`):
  the question, the answer, what it replaces and three articles for each. The
  product is two editions, the SDK and Enterprise (which includes governance
  and is optional); governance is never drawn as a third product. The crawler
  copy drops every `<button>`, so the persona icons are not in it: what a
  crawler must read goes in the block beside them. The counter and the
  Auto / Paused reading are drawn from a `data-t` attribute to stay out of it.
- **The home page's head to head is data too** (`VS` and `VS_NEEDS`): seven
  frameworks, six rows each. Every line about a framework is what its vendor's
  own documentation says, with the link, as read on `VS_CHECKED`. Read the page
  again before changing a line and never fill one from a review site; a point
  the documentation does not settle is left out, not held against them. The
  rows are chosen so guardrails and evaluation come first: both are part of the
  SDK itself, which is the claim. The six points under the cards (model,
  memory, runtime, humans, governance, deployment) are what the "Open vs.
  closed" table used to say; that section was replaced by this one.
- **A placeholder is its own `<span>`.** Text, `{{ x }}`, text inside a flex
  container becomes three flex items with the gap between them; pass the whole
  sentence as one value. A `span` selector matches those spans as well, so
  style by class. A value of `null` draws nothing; `undefined` logs a warning.
- A main page's `<title>` (60 characters) and `<meta name="description">` (160)
  are what a search result shows. `og:` and `twitter:` are the share card and
  may be longer; they do not have to match.
- `404.html` is what Pages serves for a missing URL. It needs `<base href="/">`
  for the same reason the post pages do.
