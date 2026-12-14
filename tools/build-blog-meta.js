#!/usr/bin/env node
// Regenerates feed.xml, sitemap.xml, robots.txt, posts/series.js, one page per
// post under blog/, and the crawlable post list in blog.html (+ blog/index.html)
// from the blog manifest and each post's front matter. Run from the repo root after adding or editing a
// post:  node tools/build-blog-meta.js
'use strict';
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const SITE = 'https://fastaiagent.net';
const TITLE = 'FastAIAgent Blog';
const DESC = 'Notes from the harness: replay, guardrails, evaluation, and what it takes to operate agents in production.';

// Static pages, with a rough priority for the sitemap.
const PAGES = [
  ['/', '1.0'], ['/enterprise.html', '0.9'], ['/pricing.html', '0.8'],
  ['/docs.html', '0.8'], ['/blog.html', '0.7'], ['/about.html', '0.6'],
];

const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;')
  .replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');

function loadManifest() {
  const src = fs.readFileSync(path.join(ROOT, 'posts/index.js'), 'utf8');
  const m = src.match(/\[([\s\S]*?)\]/);
  if (!m) throw new Error('could not parse posts/index.js');
  return JSON.parse(m[0].replace(/,(\s*\])/, '$1'));
}

function frontMatter(md) {
  const meta = {};
  const m = md.match(/^---\s*\n([\s\S]*?)\n---\s*\n?/);
  if (m) m[1].split('\n').forEach(line => {
    const i = line.indexOf(':');
    if (i > 0) meta[line.slice(0, i).trim()] = line.slice(i + 1).trim().replace(/^["']|["']$/g, '');
  });
  return { meta, body: m ? md.slice(m[0].length) : md };
}

const posts = loadManifest().map(slug => {
  const file = path.join(ROOT, 'posts', slug + '.md');
  if (!fs.existsSync(file)) throw new Error('manifest lists a missing post: ' + slug);
  const { meta, body } = frontMatter(fs.readFileSync(file, 'utf8'));
  if (!meta.title) throw new Error('post has no title: ' + slug);
  const date = new Date(meta.date + ' 12:00:00 UTC'); // midday UTC so no timezone shifts the day
  if (isNaN(date)) throw new Error(`post has an unparseable date (${meta.date}): ` + slug);
  // Optional `updated:` — a post revised after publication. Feeds dateModified
  // and the sitemap's lastmod, which is how a crawler learns to come back.
  const updated = meta.updated ? new Date(meta.updated + ' 12:00:00 UTC') : date;
  if (isNaN(updated)) throw new Error(`post has an unparseable updated date (${meta.updated}): ` + slug);
  return { slug, meta, body, date, updated, url: `${SITE}/blog/${slug}/` };
});

// The manifest drives display order on the blog index, and nothing else
// enforces it. A post inserted in the wrong place is invisible to every other
// check, so fail loudly here.
for (let i = 1; i < posts.length; i++) {
  if (posts[i].date > posts[i - 1].date) {
    throw new Error(
      `posts/index.js is not newest-first: "${posts[i].slug}" (${posts[i].meta.date}) ` +
      `comes after "${posts[i - 1].slug}" (${posts[i - 1].meta.date})`);
  }
}

// --- topics ---------------------------------------------------------------
// A topic page collects every post with the same `tag:` at one address, so the
// site has a page about "AI agent evaluation" as a subject rather than thirty
// pages each about one incident. Only tags listed here get a page, and only
// once they have three posts — a page listing one post is a worse copy of it.
// `name` is the heading on the page; keep it the phrase people type. `title` is
// what a search result shows: the phrase, then what the posts under it cover.
// It must not repeat a post's own search title, or the two compete.
const TOPICS = {
  Evaluation: { slug: 'evaluation', name: 'AI agent evaluation',
    title: 'AI Agent Evaluation: Evals, LLM Judges and Release Gates',
    intro: 'How to test an AI agent before a change ships and keep testing it afterwards: datasets and scorers, release gates, LLM judges and how to check them, human review, and online evaluation of live traffic.' },
  Guardrails: { slug: 'guardrails', name: 'AI agent guardrails',
    title: 'AI Agent and LLM Guardrails: Guides and Demos',
    intro: 'Guardrails that stop an agent\'s action instead of logging it afterwards: checks on input, tool calls and output, authored once on the control plane and enforced where the agent runs.' },
  Compliance: { slug: 'compliance', name: 'AI agent compliance and the EU AI Act',
    title: 'EU AI Act Compliance for AI Agents: Evidence and Audits',
    intro: 'What it takes to show an auditor that an AI control actually operated: EU AI Act obligations tied to the agents in production, and evidence produced by the system rather than attested in a meeting.' },
  'Agent Replay': { slug: 'agent-replay', name: 'Agent Replay',
    title: 'Agent Replay: Fork, Fix and Rerun a Failing AI Agent Trace',
    intro: 'Agent Replay loads the recorded trace of an AI agent run, forks it at the failing step, changes one thing — the prompt, the retriever — and reruns it. These posts use it to find a bug, compare prompt versions, and turn the failure into a regression test.' },
  'AI Evals': { slug: 'ai-evals-tutorial', name: 'AI Evals Tutorial',
    title: 'AI Evals Tutorial: Evaluate AI Agents in Python Step by Step',
    intro: 'A hands-on AI evals tutorial in four parts, built on the open-source FastAIAgent SDK: write a first eval for an AI agent, add an LLM judge and check it against human labels, score tool calls and retrieval, then run the suite in CI. Every part is code you can run.' },
  Observability: { slug: 'observability', name: 'AI agent observability and tracing',
    title: 'AI Agent Observability: Tracing, Debugging and Costs',
    intro: 'What an AI agent actually did on a run: every model call, tool call, retrieval and guardrail verdict as a trace, kept on your own machine or on the control plane, for agents built with the SDK or with LangChain, LangGraph and CrewAI.' },
  HITL: { slug: 'human-in-the-loop', name: 'Human-in-the-loop for AI agents',
    title: 'Human-in-the-Loop for AI Agents: Approvals and Review',
    intro: 'Keeping a person in command of an AI agent: approvals that can wait hours or days and still resume, a review queue for the answers a judge cannot settle, and what happens to the run in between.' },
  Prompts: { slug: 'prompts', name: 'Prompt versioning and optimization',
    title: 'Prompt Versioning and Optimization for AI Agents',
    intro: 'Prompts as something you version, test and improve with evidence: a gate that catches a bad prompt change before it ships, and loops that write a better prompt from human labels and failed evals.' },
  Architecture: { slug: 'agent-architecture', name: 'AI agent architecture',
    title: 'AI Agent Architecture: Harness, Memory and Transactions',
    intro: 'How to build an AI agent that holds up in production: where the model should decide and where code should, what a harness adds to a framework, and what memory and transactions need before you can trust them.' },
  'Online Evaluation': { slug: 'online-evaluation', name: 'Online evaluation for AI agents',
    title: 'Online Evaluation for AI Agents in Production',
    intro: 'Online evaluation scores what an AI agent actually did in production: policies sample live traffic and run scorers on a schedule, a person reviews the answers a judge cannot settle, and each failure found becomes a test.' },
  Production: { slug: 'ai-agents-in-production', name: 'AI agents in production',
    title: 'Deploy AI Agents to Production: Guides and Checklist',
    intro: 'How to take an AI agent from a demo to production in Python: what production-ready means, tracing and guardrails, human approval and crash recovery, evals as a release gate, and serving the agent as an API with its cost tracked per request.' },
};
// A post has one `tag:` — the label on its card — and may list more topics in
// `topics:` (comma-separated), so a post about replaying a prompt regression
// can sit under Prompts and still appear on the Agent Replay page.
posts.forEach(p => {
  p.topics = [p.meta.tag, ...(p.meta.topics || '').split(',')].map(x => (x || '').trim()).filter(Boolean);
  (p.meta.topics || '').split(',').map(x => x.trim()).filter(Boolean).forEach(x => {
    if (!TOPICS[x]) throw new Error(`post lists an unknown topic "${x}" (${p.slug}); known: ${Object.keys(TOPICS).join(', ')}`);
  });
});
const topics = Object.entries(TOPICS)
  .map(([tag, t]) => ({ tag, ...t, posts: posts.filter(p => p.topics.includes(tag)),
                        href: `/blog/topic/${t.slug}/`, url: `${SITE}/blog/topic/${t.slug}/` }))
  .filter(t => t.posts.length >= 3);
// A topic made of one series (the AI Evals Tutorial) reads in part order, part 1
// first; every other topic stays newest-first. blog.html applies the same rule.
topics.forEach(t => {
  const series = t.posts[0].meta.series;
  if (series && t.posts.every(p => p.meta.series === series))
    t.posts.sort((x, y) => Number(x.meta.part) - Number(y.meta.part));
});
const topicOf = p => topics.find(t => t.tag === p.meta.tag);
const topicsOf = p => topics.filter(t => p.topics.includes(t.tag));

// --- related posts --------------------------------------------------------
// Half the posts linked to no other post, so a reader (and a crawler) arriving
// on one had nowhere to go but the index. Each post gets three "Keep reading"
// links: same topic first, then the closest by shared vocabulary, newest
// winning ties. Series neighbours are skipped — the prev/next links cover them.
const STOP = new Set(('about after again agent agents their there these those which while where would could should ' +
  'every still never being before because without actually really other first today thing things').split(' '));
const vocab = p => new Set((p.meta.title + ' ' + (p.meta.summary || '')).toLowerCase()
  .split(/[^a-z0-9]+/).filter(w => w.length >= 5 && !STOP.has(w)));
posts.forEach(p => { p.vocab = vocab(p); });
posts.forEach((p, idx) => {
  const neighbour = q => p.meta.series && q.meta.series === p.meta.series &&
    Math.abs(Number(q.meta.part) - Number(p.meta.part)) === 1;
  p.related = posts
    .map((q, j) => ({ q, j, score: (q.topics.some(x => p.topics.includes(x)) ? 10 : 0) +
      [...q.vocab].filter(w => p.vocab.has(w)).length }))
    .filter(x => x.q !== p && !neighbour(x.q))
    .sort((a, b) => b.score - a.score || a.j - b.j)   // manifest order is newest-first
    .slice(0, 3)
    .map(x => ({ slug: x.q.slug, title: x.q.meta.title, tag: x.q.meta.tag || '' }));
});

// --- per-post HTML pages --------------------------------------------------
// Every post URL served the same shell, with title and body injected by JS.
// Crawlers that don't run JS (LinkedIn, Slack, X) saw nothing, so every share
// rendered a blank card. These pages carry real metadata and a pre-rendered
// body; the interactive app still takes over in a browser.
const esc2 = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;')
  .replace(/>/g, '&gt;').replace(/"/g, '&quot;');

// The site's own markdown.js, so the pre-rendered copy and the reading time are
// exactly what the browser produces.
const MD = (() => {
  const win = {};
  new Function('window', fs.readFileSync(path.join(ROOT, 'markdown.js'), 'utf8')).call(win, win);
  return win.FA_MD;
})();
const renderMarkdown = body => MD.render(body);

// Pixel size of a JPEG, PNG or WebP, read from the file header. Written into the
// page as width/height so the browser holds the space before the image arrives.
function imageSize(file) {
  const b = fs.readFileSync(file);
  if (b[0] === 0x89 && b.toString('latin1', 1, 4) === 'PNG') return [b.readUInt32BE(16), b.readUInt32BE(20)];
  if (b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP') {
    const kind = b.toString('latin1', 12, 16);
    if (kind === 'VP8 ') return [b.readUInt16LE(26) & 0x3fff, b.readUInt16LE(28) & 0x3fff];
    if (kind === 'VP8L') { const n = b.readUInt32LE(21); return [(n & 0x3fff) + 1, ((n >> 14) & 0x3fff) + 1]; }
    if (kind === 'VP8X') return [b.readUIntLE(24, 3) + 1, b.readUIntLE(27, 3) + 1];
  }
  if (b[0] === 0xff && b[1] === 0xd8) {
    for (let i = 2; i + 9 < b.length;) {
      if (b[i] !== 0xff) { i++; continue; }
      const m = b[i + 1];
      // SOF0..SOF15 carry the frame size; C4, C8 and CC are tables, not frames.
      if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) return [b.readUInt16BE(i + 7), b.readUInt16BE(i + 5)];
      i += 2 + b.readUInt16BE(i + 2);
    }
  }
  throw new Error('could not read the image size of ' + file);
}
// What the page shows for a cover: a .webp beside the JPEG when there is one
// (a quarter of the bytes), else the cover itself. The JPEG stays the share
// image either way, because social scrapers are pickier about formats.
function shown(cover) {
  if (!cover) return null;
  const rel = cover.replace(/^\./, '');
  const webp = rel.replace(/\.(jpe?g|png)$/i, '.webp');
  // The Mac's file system ignores letter case and GitHub Pages does not, so
  // compare against the names actually in the folder.
  const there = f => fs.existsSync(path.dirname(path.join(ROOT, f))) &&
    fs.readdirSync(path.dirname(path.join(ROOT, f))).includes(path.basename(f));
  const src = webp !== rel && there(webp) ? webp : rel;
  if (!there(src)) throw new Error('cover not found (check the letter case too): ' + cover);
  const [w, h] = imageSize(path.join(ROOT, src));
  return { src, w, h };
}
// Length of an MP4 in whole seconds, from its movie header (moov > mvhd). Video
// results want a duration, and the build has no ffprobe to ask.
function mp4Seconds(file) {
  const fd = fs.openSync(file, 'r');
  try {
    const size = fs.fstatSync(fd).size, head = Buffer.alloc(16);
    const find = (type, from, to) => {
      for (let pos = from; pos + 8 <= to;) {
        fs.readSync(fd, head, 0, 16, pos);
        let len = head.readUInt32BE(0), hdr = 8;
        if (len === 1) { len = Number(head.readBigUInt64BE(8)); hdr = 16; }
        else if (len === 0) len = to - pos;
        if (len < hdr) break;
        if (head.toString('latin1', 4, 8) === type) return [pos + hdr, pos + len];
        pos += len;
      }
      return null;
    };
    const moov = find('moov', 0, size);
    const mvhd = moov && find('mvhd', moov[0], moov[1]);
    if (!mvhd) throw new Error('no movie header in ' + file);
    const b = Buffer.alloc(32);
    fs.readSync(fd, b, 0, 32, mvhd[0]);
    const v1 = b[0] === 1;                         // version 1 stores 64-bit times
    const scale = b.readUInt32BE(v1 ? 20 : 12);
    const ticks = v1 ? Number(b.readBigUInt64BE(24)) : b.readUInt32BE(16);
    if (!scale || !ticks) throw new Error('no duration in ' + file);
    return Math.round(ticks / scale);
  } finally { fs.closeSync(fd); }
}
const isoDuration = s => 'PT' + (s >= 60 ? Math.floor(s / 60) + 'M' : '') + (s % 60) + 'S';

// Structured data: tells a search engine this is an article (headline, author,
// dates, image), where it sits in the site, and — for a post built around a
// demo — that there is a video, which is what makes it eligible for a video
// result. Everything here restates what is visibly on the page.
const ORG = { '@type': 'Organization', name: 'FastAIAgent', url: SITE + '/',
              logo: { '@type': 'ImageObject', url: SITE + '/assets/logo-dark.svg' } };
// A post in a series points at the series; when the series has its own topic
// page (the AI Evals Tutorial does) that page is the series' URL.
function seriesOf(p) {
  if (!p.meta.series) return [];
  const hub = topics.find(t => t.posts.length && t.posts.every(q => q.meta.series === p.meta.series));
  return [{ '@type': 'CreativeWorkSeries', name: p.meta.series, url: hub ? hub.url : undefined }];
}
// Questions are `### ` headings under `## Questions and answers`; the answer is
// the text up to the next heading, with markdown marks removed.
const FAQ_HEADING = 'Questions and answers';
function faq(body) {
  const lines = body.replace(/```[\s\S]*?```/g, '').split('\n');
  const start = lines.findIndex(l => l.trim() === '## ' + FAQ_HEADING);
  if (start < 0) return [];
  const out = [];
  // The section ends at the next `## ` heading or at a `---` rule.
  for (let i = start + 1; i < lines.length && !/^(##\s|---\s*$)/.test(lines[i]); i++) {
    const h = lines[i].match(/^###\s+(.*)$/);
    if (h) out.push({ q: h[1].trim(), a: [] });
    else if (out.length && lines[i].trim()) out[out.length - 1].a.push(lines[i].trim());
  }
  const plain = t => t.replace(/\[([^\]]+)\]\([^)]*\)/g, '$1').replace(/[`*]/g, '').replace(/\s+/g, ' ').trim();
  out.forEach(x => { x.q = plain(x.q); x.a = plain(x.a.join(' ')); });
  if (out.some(x => !x.a)) throw new Error('a question under "' + FAQ_HEADING + '" has no answer');
  return out;
}
function jsonLd(p, desc, img) {
  const { meta, body } = p;
  const graph = [{
    '@type': 'BlogPosting',
    '@id': p.url + '#article',
    mainEntityOfPage: p.url,
    headline: meta.title,
    description: desc,
    image: [img],
    datePublished: p.date.toISOString(),
    dateModified: p.updated.toISOString(),
    author: meta.author ? { '@type': 'Person', name: meta.author }
                        : { '@type': 'Organization', name: 'FastAIFoundry' },
    publisher: ORG,
    articleSection: meta.tag || undefined,
    wordCount: body.replace(/```[\s\S]*?```/g, '').split(/\s+/).filter(Boolean).length,
    // `keywords:` in the front matter — the phrases the post is meant to be found for.
    keywords: meta.keywords ? meta.keywords.split(',').map(x => x.trim()).filter(Boolean).join(', ') : undefined,
    isPartOf: [{ '@type': 'Blog', name: TITLE, url: SITE + '/blog.html' }].concat(seriesOf(p)),
    position: meta.series && meta.part ? Number(meta.part) : undefined,
  }, {
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'FastAIAgent', item: SITE + '/' },
      { '@type': 'ListItem', position: 2, name: 'Blog', item: SITE + '/blog.html' },
      { '@type': 'ListItem', position: 3, name: meta.title, item: p.url },
    ],
  }];
  // A "## Questions and answers" section becomes FAQPage data: the same
  // questions and answers that are visible on the page, nothing added.
  const qa = faq(body);
  if (qa.length) graph.push({
    '@type': 'FAQPage',
    '@id': p.url + '#faq',
    mainEntity: qa.map(x => ({ '@type': 'Question', name: x.q,
      acceptedAnswer: { '@type': 'Answer', text: x.a } })),
  });
  // ![alt](/posts/videos/x.mp4#portrait "caption") — the poster sits beside it as x.jpg.
  const v = body.match(/!\[([^\]]*)\]\((\/posts\/videos\/[^)\s#]+\.(?:mp4|webm))[^)\s]*(?:\s+"([^"]*)")?\)/);
  if (v) graph.push({
    '@type': 'VideoObject',
    name: v[1] || meta.title,
    description: v[3] || desc,
    thumbnailUrl: [SITE + v[2].replace(/\.(mp4|webm)$/, '.jpg')],
    contentUrl: SITE + v[2],
    uploadDate: p.date.toISOString(),
    duration: /\.mp4$/.test(v[2]) ? isoDuration(mp4Seconds(path.join(ROOT, v[2]))) : undefined,
  });
  // "<" never appears raw, so no value can close the script element early.
  return JSON.stringify({ '@context': 'https://schema.org', '@graph': graph }).replace(/</g, '\\u003c');
}

// A search result shows about 60 characters of a title and cuts the rest. The
// brand goes on the end only when it fits; Google shows the site name beside the
// result anyway. post.html applies the same rule when it sets document.title.
function searchTitle(t, brand = ' — FastAIAgent') {
  if ((t + brand).length <= 60) return t + brand;
  return (t + ' — FastAIAgent').length <= 60 ? t + ' — FastAIAgent' : t;
}

const shell = fs.readFileSync(path.join(ROOT, 'post.html'), 'utf8');
const FIRST_SCRIPT = '<script src="./assets/vendor/react.production.min.js"></script>';
if (shell.split(FIRST_SCRIPT).length !== 2) throw new Error('post.html no longer loads React from assets/vendor/ as its first script');

posts.forEach(p => {
  p.minutes = MD.minutes(p.meta, p.body);          // the front matter's value, else words / 220
  p.shown = shown(p.meta.cover);
});

posts.forEach(p => {
  const { meta, body } = p;
  // `seo_title:` overrides only what a search result shows. The headline on the
  // page and the share card keep the author's own title.
  const title = searchTitle(meta.seo_title || meta.title);
  const desc = (meta.summary || '').replace(/\s+/g, ' ').trim();
  // `seo_description:` is the snippet under a search result. Google cuts it near
  // 160 characters, and `summary` (the card blurb and the share-card text) is
  // usually longer and written as a hook, so a post can give search its own.
  const sdesc = (meta.seo_description || desc).replace(/\s+/g, ' ').trim();
  if (meta.seo_description && sdesc.length > 160) throw new Error(`seo_description is ${sdesc.length} characters, over 160: ` + p.slug);
  const img = meta.cover ? SITE + meta.cover.replace(/^\./, '') : `${SITE}/assets/social-default.jpg`;  // SVG is not rendered by social scrapers
  // The image above the article, when the post shows one (`hero: false` keeps
  // the cover for the card and the share preview only).
  const hero = meta.hero !== 'false' ? p.shown : null;

  const head = [
    `<title>${esc2(title)}</title>`,
    `<meta name="description" content="${esc2(sdesc)}">`,
    `<link rel="canonical" href="${p.url}">`,
    `<meta property="og:type" content="article">`,
    `<meta property="og:title" content="${esc2(meta.title)}">`,
    `<meta property="og:description" content="${esc2(desc)}">`,
    `<meta property="og:url" content="${p.url}">`,
    `<meta property="og:image" content="${esc2(img)}">`,
    `<meta property="og:site_name" content="FastAIAgent">`,
    `<meta property="article:published_time" content="${p.date.toISOString()}">`,
    meta.author ? `<meta property="article:author" content="${esc2(meta.author)}">` : '',
    meta.tag ? `<meta property="article:tag" content="${esc2(meta.tag)}">` : '',
    `<meta name="twitter:card" content="summary_large_image">`,
    `<meta name="twitter:title" content="${esc2(meta.title)}">`,
    `<meta name="twitter:description" content="${esc2(desc)}">`,
    `<meta name="twitter:image" content="${esc2(img)}">`,
    `<meta property="og:image:alt" content="${esc2(meta.title)}">`,
    p.updated > p.date ? `<meta property="article:modified_time" content="${p.updated.toISOString()}">` : '',
    `<script type="application/ld+json">${jsonLd(p, sdesc, img)}</script>`,
    // The cover is the largest thing on the first screen and the page only asks
    // for it once its script has run; this starts the download with the page.
    hero ? `<link rel="preload" as="image" href="${esc2(hero.src)}" fetchpriority="high">` : '',
  ].filter(Boolean).join('\n');
  // What post.html needs to draw the header — title, summary, date, cover —
  // before the article's markdown has arrived. Without it the page first drew an
  // empty frame, then pushed everything down when the post loaded.
  const first = { slug: p.slug, title: meta.title, seo_title: meta.seo_title, summary: desc, tag: meta.tag,
    topics: meta.topics, date: meta.date, minutes: p.minutes, author: meta.author || 'FastAIFoundry team',
    kind: meta.kind, series: meta.series, part: meta.part, cover: meta.cover, hero: meta.hero,
    heroSrc: hero ? hero.src : undefined, heroW: hero ? hero.w : undefined, heroH: hero ? hero.h : undefined };

  // Pre-rendered article, hidden as soon as we know scripting is on, so a
  // browser never shows it twice. Identical content either way.
  const pre = `<div id="prerender">
<article>
<h1>${esc2(meta.title)}</h1>
<p>${esc2(desc)}</p>
<p>${esc2(meta.date)} · ${esc2(meta.author || '')}${meta.tag ? ' · ' + (topicOf(p) ? `<a href="${topicOf(p).href}">${esc2(meta.tag)}</a>` : esc2(meta.tag)) : ''}</p>
${hero ? `<img src="${esc2(hero.src)}" alt="${esc2(meta.title)}" width="${hero.w}" height="${hero.h}">` : ''}
<div data-post-body>
${renderMarkdown(body)}
</div>
</article>
<nav>
<h2>Keep reading</h2>
<ul>
${p.related.map(r => `<li><a href="/blog/${r.slug}/">${esc2(r.title)}</a></li>`).join('\n')}
</ul>
<p>${topicsOf(p).map(t => `More on <a href="${t.href}">${esc2(t.name)}</a>`).concat('<a href="/blog.html">All posts</a>').join(' · ')}</p>
</nav>
</div>`;

  let html = shell
    // The runtime resolves components as "./nav.dc.html" (COMPONENT_DIR = "."),
    // which from /blog/<slug>/ would look one level deep and 404. A base of /
    // makes every relative URL resolve from the site root.
    .replace('<meta charset="utf-8">', '<meta charset="utf-8">\n<base href="/">')
    // The post's own tags go in ahead of the first script the shell loads, so
    // the title and share tags are the first things in the head.
    // (Replacements are functions: given a string, replace() would expand a
    // "$&" or "$'" in a title, summary or code sample as a pattern.)
    .replace(FIRST_SCRIPT, () =>
      `<script>window.FA_POST_SLUG=${JSON.stringify(p.slug)};window.FA_POST_META=${JSON.stringify(first).replace(/</g, '\\u003c')}</script>\n${head}\n<style>.js #prerender{display:none}</style>\n<script>document.documentElement.className+=' js'</script>\n${FIRST_SCRIPT}`)
    .replace('<script>window.FA_DEFER_PAGEVIEW=1</script>', '<script>window.FA_DEFER_PAGEVIEW=1</script>')
    .replace('<body>', () => '<body>\n' + pre)
    // the shell's own relative refs must resolve from /blog/<slug>/
    .replace(/(src|href)="\.\//g, '$1="/')
    // the shell's placeholder title would otherwise sit in the document twice
    .replace('<title>Blog — FastAIAgent</title>', '');

  const dir = path.join(ROOT, 'blog', p.slug);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'index.html'), html);
});
console.log(`blog/*.html  ${posts.length} per-post pages`);

// --- posts/series.js ------------------------------------------------------
// Series membership, so post.html can render "Part N of M" and prev/next
// links without fetching every post's front matter.
const series = {};
posts.forEach(p => {
  if (!p.meta.series) return;
  (series[p.meta.series] = series[p.meta.series] || []).push(p);
});

Object.entries(series).forEach(([name, list]) => {
  list.forEach(p => {
    if (!p.meta.part) throw new Error(`post is in a series but has no part: ${p.slug}`);
  });
  list.sort((a, b) => Number(a.meta.part) - Number(b.meta.part));
  // Part order must match date order, or the reading order contradicts itself.
  const byDate = list.slice().sort((a, b) => a.date - b.date);
  list.forEach((p, i) => {
    if (Number(p.meta.part) !== i + 1)
      throw new Error(`series "${name}" parts are not 1..n — got ${p.meta.part} at position ${i + 1} (${p.slug})`);
    if (byDate[i].slug !== p.slug)
      throw new Error(`series "${name}" part order does not match date order at part ${i + 1}: ${p.slug} vs ${byDate[i].slug}`);
  });
});

fs.writeFileSync(path.join(ROOT, 'posts/series.js'),
  '// Generated by tools/build-blog-meta.js — do not edit by hand.\n' +
  'window.FA_SERIES = ' + JSON.stringify(
    Object.fromEntries(Object.entries(series).map(([name, list]) => [
      // A series still being published can declare its full length with `parts:`,
      // so part 1 of a planned three reads "Part 1 of 3", not "of 1".
      name, list.map(p => ({ slug: p.slug, title: p.meta.title, part: Number(p.meta.part),
                             of: Math.max(list.length, ...list.map(q => Number(q.meta.parts) || 0)) })),
    ])), null, 2) + ';\n' +
  'window.FA_RELATED = ' + JSON.stringify(
    Object.fromEntries(posts.map(p => [p.slug, p.related])), null, 2) + ';\n' +
  'window.FA_TOPICS = ' + JSON.stringify(
    Object.fromEntries(topics.map(t => [t.tag, { slug: t.slug, name: t.name, count: t.posts.length }])), null, 2) + ';\n');

// --- posts/meta.js --------------------------------------------------------
// What a blog card shows, for every post, in manifest order. blog.html used to
// download all the posts' markdown just to read their front matter — one
// request per post, growing with every post published.
fs.writeFileSync(path.join(ROOT, 'posts/meta.js'),
  '// Generated by tools/build-blog-meta.js — do not edit by hand.\n' +
  'window.FA_POSTS = ' + JSON.stringify(posts.map(p => ({
    slug: p.slug, title: p.meta.title, date: p.meta.date, tag: p.meta.tag, topics: p.meta.topics,
    summary: (p.meta.summary || '').replace(/\s+/g, ' ').trim(), minutes: p.minutes,
    cover: p.shown ? p.shown.src : undefined, kind: p.meta.kind, series: p.meta.series, part: p.meta.part,
  })), null, 1) + ';\n');

// --- blog index -----------------------------------------------------------
// blog.html builds its cards in the browser, so a crawler that does not run
// scripts found a page with no links to any post. The same list is written
// into blog.html as plain links (hidden once scripting is detected, exactly
// like the per-post copy). /blog/ — the parent of every post URL — used to be
// a 404; it now serves the same page, with its canonical pointing at blog.html.
const START = '<!-- posts:start — generated by tools/build-blog-meta.js, do not edit -->';
const END = '<!-- posts:end -->';
const indexPath = path.join(ROOT, 'blog.html');
let index = fs.readFileSync(indexPath, 'utf8');
const a = index.indexOf(START), b = index.indexOf(END);
if (a < 0 || b < a) throw new Error('blog.html has lost its posts:start / posts:end markers');
const li = p => `<li><a href="/blog/${p.slug}/">${esc2(p.meta.title)}</a> — ${esc2(p.meta.date)}${p.meta.tag ? ' · ' + esc2(p.meta.tag) : ''}<br>${esc2((p.meta.summary || '').replace(/\s+/g, ' ').trim())}</li>`;
const listing = (heading, intro, list, links) => START + `
<div id="prerender">
<h1>${esc2(heading)}</h1>
<p>${esc2(intro)}</p>
<p>${links}</p>
<ul>
${list.map(li).join('\n')}
</ul>
</div>
`;
index = index.slice(0, a) + listing(TITLE, DESC, posts,
  'Topics: ' + topics.map(t => `<a href="${t.href}">${esc2(t.name)}</a>`).join(' · ')) + index.slice(b);
fs.writeFileSync(indexPath, index);
const rebase = html => html
  .replace('<meta charset="utf-8">', '<meta charset="utf-8">\n<base href="/">')
  .replace(/(src|href)="\.\//g, '$1="/');
fs.writeFileSync(path.join(ROOT, 'blog', 'index.html'), rebase(index));

// Topic pages are blog.html with a different head, heading and post list.
// FA_TOPIC tells the page's own script which posts to show, the same way
// FA_POST_SLUG tells post.html which article it is.
const H1 = '>Notes from the harness.</h1>';
const LEDE = '>Replay, guardrails, evaluation, and what it takes to operate agents in production.</p>';
const HEAD = /<title>[\s\S]*?(?=<style>\.js #prerender)/;
[H1, LEDE].forEach(x => { if (index.split(x).length !== 2) throw new Error('blog.html no longer contains exactly one: ' + x); });
if (!HEAD.test(index)) throw new Error('blog.html head block not found (title … prerender style)');
topics.forEach(t => {
  const title = searchTitle(t.title || t.name.charAt(0).toUpperCase() + t.name.slice(1), ' — FastAIAgent Blog');
  const ld = JSON.stringify({ '@context': 'https://schema.org', '@graph': [
    { '@type': 'CollectionPage', name: title, url: t.url, description: t.intro,
      isPartOf: { '@type': 'Blog', name: TITLE, url: SITE + '/blog.html' },
      hasPart: t.posts.map(p => ({ '@type': 'BlogPosting', headline: p.meta.title, url: p.url })) },
    { '@type': 'BreadcrumbList', itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'FastAIAgent', item: SITE + '/' },
      { '@type': 'ListItem', position: 2, name: 'Blog', item: SITE + '/blog.html' },
      { '@type': 'ListItem', position: 3, name: t.name, item: t.url } ] },
  ] }).replace(/</g, '\\u003c');
  const head = [
    `<title>${esc2(title)}</title>`,
    `<meta name="description" content="${esc2(t.intro)}">`,
    `<link rel="canonical" href="${t.url}">`,
    `<meta property="og:type" content="website">`,
    `<meta property="og:title" content="${esc2(title)}">`,
    `<meta property="og:description" content="${esc2(t.intro)}">`,
    `<meta property="og:url" content="${t.url}">`,
    `<meta property="og:image" content="${SITE}/assets/social-default.jpg">`,
    `<meta property="og:site_name" content="FastAIAgent">`,
    `<meta name="twitter:card" content="summary_large_image">`,
    `<meta name="twitter:title" content="${esc2(title)}">`,
    `<meta name="twitter:description" content="${esc2(t.intro)}">`,
    `<meta name="twitter:image" content="${SITE}/assets/social-default.jpg">`,
    `<script type="application/ld+json">${ld}</script>`,
    `<script>window.FA_TOPIC=${JSON.stringify(t.tag)}</script>`,
  ].join('\n') + '\n';
  const a2 = index.indexOf(START), b2 = index.indexOf(END);
  const page = (index.slice(0, a2) + listing(t.name, t.intro, t.posts,
      '<a href="/blog.html">All posts</a>') + index.slice(b2))
    .replace(HEAD, () => head)
    .replace(H1, () => '>' + esc2(t.name.charAt(0).toUpperCase() + t.name.slice(1)) + '.</h1>')
    .replace(LEDE, () => '>' + esc2(t.intro) + '</p>');
  const dir = path.join(ROOT, 'blog', 'topic', t.slug);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'index.html'), rebase(page));
});
console.log(`blog/topic/  ${topics.map(t => `${t.slug} (${t.posts.length})`).join(', ')}`);
console.log(`blog.html    ${posts.length} crawlable links, also served at /blog/`);

// --- feed.xml -------------------------------------------------------------
const items = posts.map(p => `    <item>
      <title>${esc(p.meta.title)}</title>
      <link>${esc(p.url)}</link>
      <guid isPermaLink="true">${esc(p.url)}</guid>
      <pubDate>${p.date.toUTCString()}</pubDate>
      <description>${esc(p.meta.summary || '')}</description>${p.meta.tag ? `
      <category>${esc(p.meta.tag)}</category>` : ''}${p.meta.author ? `
      <dc:creator>${esc(p.meta.author)}</dc:creator>` : ''}
    </item>`).join('\n');

fs.writeFileSync(path.join(ROOT, 'feed.xml'), `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom" xmlns:dc="http://purl.org/dc/elements/1.1/">
  <channel>
    <title>${esc(TITLE)}</title>
    <link>${SITE}/blog.html</link>
    <description>${esc(DESC)}</description>
    <language>en</language>
    <atom:link href="${SITE}/feed.xml" rel="self" type="application/rss+xml"/>
    <lastBuildDate>${(posts[0] ? posts[0].date : new Date()).toUTCString()}</lastBuildDate>
${items}
  </channel>
</rss>
`);

// --- sitemap.xml ----------------------------------------------------------
// The static pages change too, and a sitemap that dates only the posts never
// tells a crawler to come back for them. A page's date is the day its file
// last changed: the day of its last commit, or today when it differs from the
// committed one — the build runs before the commit and both go out together.
// The generated crawler copy is left out of that comparison: re-rendering it
// rewrites the clock on the home page's ticker, which is not a change.
// Never the file's modification time: a fresh clone stamps every file today,
// and a search engine stops trusting dates that move for no reason.
const pre = require('./prerender-pages.js');
function pageDate(file) {
  const git = (...args) => require('child_process').execFileSync('git', args,
    { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 << 20, stdio: ['ignore', 'pipe', 'ignore'] });
  const day = d => [d.getFullYear(), d.getMonth() + 1, d.getDate()].map(n => String(n).padStart(2, '0')).join('-');
  try {
    git('rev-parse', '--git-dir');
  } catch (e) {
    return null;                                   // not a git checkout: no date is better than a guess
  }
  let committed = null;
  try { committed = git('show', 'HEAD:' + file); } catch (e) {}          // a page not committed yet
  if (committed === null || pre.source(committed) !== pre.source(fs.readFileSync(path.join(ROOT, file), 'utf8'))) return day(new Date());
  return git('log', '-1', '--format=%cI', '--', file).trim().slice(0, 10) || null;
}
const urls = [
  ...PAGES.map(([p, pri]) => {
    const mod = pageDate(p === '/' ? 'index.html' : p.slice(1));
    return `  <url>
    <loc>${SITE}${p}</loc>${mod ? `
    <lastmod>${mod}</lastmod>` : ''}
    <changefreq>weekly</changefreq>
    <priority>${pri}</priority>
  </url>`;
  }),
  ...topics.map(t => `  <url>
    <loc>${esc(t.url)}</loc>
    <lastmod>${new Date(Math.max(...t.posts.map(p => p.updated))).toISOString().slice(0, 10)}</lastmod>
    <changefreq>weekly</changefreq>
    <priority>0.7</priority>
  </url>`),
  ...posts.map(p => `  <url>
    <loc>${esc(p.url)}</loc>
    <lastmod>${p.updated.toISOString().slice(0, 10)}</lastmod>
    <changefreq>monthly</changefreq>
    <priority>0.7</priority>
  </url>`),
].join('\n');

fs.writeFileSync(path.join(ROOT, 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls}
</urlset>
`);

// --- robots.txt -----------------------------------------------------------
fs.writeFileSync(path.join(ROOT, 'robots.txt'),
  `User-agent: *\nAllow: /\n\nSitemap: ${SITE}/sitemap.xml\n`);

// The main pages carry a pre-rendered copy too, written by a separate tool
// because it needs Chrome. Nothing else notices when one goes stale.
pre.PAGES.filter(pre.stale).forEach(f =>
  console.warn(`WARNING      ${f} changed since its crawler copy was made — run: node tools/prerender-pages.js`));

console.log(`feed.xml     ${posts.length} posts`);
console.log(`sitemap.xml  ${PAGES.length + topics.length + posts.length} urls`);
console.log('robots.txt   written');
Object.entries(series).forEach(([name, list]) =>
  console.log(`series.js    ${list.length} parts — ${name}`));
