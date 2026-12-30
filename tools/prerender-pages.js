#!/usr/bin/env node
// Writes a plain-HTML copy of each top-level page into that page, between the
// prerender:start / prerender:end markers. Run from the repo root after
// editing index, enterprise, pricing, docs or about (or nav / footer):
//
//   node tools/prerender-pages.js
//
// Why: these pages are rendered in the browser, and much of their text lives
// in the page's script as data (pricing tiers, the FAQ, every feature card).
// A crawler that does not run scripts — most AI crawlers, some search and
// social ones — received a template full of {{ placeholders }} and none of
// it. The copy is what a browser renders, reduced to headings, text, links
// and images. It is hidden as soon as scripting is detected, exactly like the
// per-post copy, so a reader never sees it twice.
//
// Needs Chrome. Set CHROME to its path if it is not in the default place.
// `--check` only reports pages whose copy is older than their source.
'use strict';
const fs = require('fs');
const path = require('path');
const http = require('http');
const crypto = require('crypto');
const { execFile } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const PAGES = ['index.html', 'enterprise.html', 'pricing.html', 'docs.html', 'about.html'];
const SHARED = ['nav.dc.html', 'footer.dc.html'];   // rendered into every page
const CHROME = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const START = /<!-- prerender:start[^>]*-->/;
const END = '<!-- prerender:end -->';
const HIDE = `<style>.js #prerender{display:none}</style>\n<script>document.documentElement.className+=' js'</script>\n`;

const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8');

// The page without its generated copy — what a person actually edits.
function source(html) {
  const a = html.search(START), b = html.indexOf(END);
  return a < 0 || b < a ? html : html.slice(0, a) + html.slice(b + END.length + 1);
}
// Changes when the page, the nav or the footer changes; stored in the marker
// so a stale copy can be detected without rendering anything.
function fingerprint(html) {
  return crypto.createHash('sha1').update(source(html) + SHARED.map(read).join('')).digest('hex').slice(0, 12);
}
function stale(file) {
  const m = read(file).match(/<!-- prerender:start[^>]*\bsrc=([0-9a-f]+)/);
  return !m || m[1] !== fingerprint(read(file));
}
module.exports = { PAGES, stale, source };
if (require.main !== module) return;

if (process.argv.includes('--check')) {
  const old = PAGES.filter(stale);
  old.forEach(f => console.log(`stale: ${f} — run: node tools/prerender-pages.js`));
  process.exit(old.length ? 1 : 0);
}

// Rendered DOM → headings, text, links and images, nothing else.
const KEEP = new Set(['h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'p', 'ul', 'ol', 'li', 'strong', 'em', 'code', 'pre',
  'nav', 'section', 'footer', 'article', 'blockquote', 'div', 'br', 'table', 'thead', 'tbody', 'tr', 'th', 'td']);
function simplify(dom) {
  const a = dom.indexOf('<div id="dc-root">');
  if (a < 0) throw new Error('page did not mount: no #dc-root in the rendered DOM');
  // A page with its own logic has a script after the root; a static one (about) does not.
  let b = dom.indexOf('<script type="text/x-dc"', a);
  if (b < 0) b = dom.indexOf('</body>', a);
  let h = dom.slice(a, b)
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<(script|style|svg|button|template)\b[\s\S]*?<\/\1>/g, ' ');
  h = h.replace(/<(\/?)([a-zA-Z][a-zA-Z0-9-]*)\b([^>]*)>/g, (_, close, tag, attrs) => {
    tag = tag.toLowerCase();
    const attr = n => (attrs.match(new RegExp('\\b' + n + '="([^"]*)"')) || [])[1];
    if (tag === 'a') {
      if (close) return '</a>';
      const href = attr('href');
      return href ? `<a href="${href}">` : '<a>';
    }
    if (tag === 'img') {
      const alt = attr('alt'), src = attr('src');
      return alt && src ? `<img src="${src}" alt="${alt}" loading="lazy">` : ' ';   // decorative images carry no meaning here
    }
    return KEEP.has(tag) ? `<${close}${tag}>` : ' ';
  });
  let prev;
  do {                                              // drop wrappers left empty by the pass above
    prev = h;
    h = h.replace(/<(div|section|nav|p|li|ul|ol|a|strong|em|code)>\s*<\/\1>/g, ' ');
  } while (h !== prev);
  h = h.replace(/[ \t\r\n]+/g, ' ').replace(/> </g, '><').replace(/<\/(div|section|nav|footer|p|h[1-6]|ul|ol|li|table|tr)>/g, '</$1>\n').trim();
  if (/\{\{|\}\}/.test(h.replace(/<(code|pre)>[\s\S]*?<\/\1>/g, ''))) throw new Error('unrendered {{ placeholder }} in the rendered page');
  return h;
}

// A section labelled "Questions" (pricing has one) is also emitted as FAQPage
// data: each <h3> is a question and the <p> after it the answer — the text the
// page shows, nothing added. It is written inside the generated block, so it is
// rebuilt with the copy and can never disagree with it. The home page's "Who it
// is for" section is read the same way: each persona's heading is the question
// that reader types into a search box, and the line under it answers it. So is
// its "Head to head" section: each card's heading is "FastAIAgent vs <framework>:
// what is the difference?" and the paragraph under it the answer. A page may have
// several such sections; each one runs to the end of its own <section>.
const FAQ_LABELS = [/<div>Questions<\/div>/, /<div> ?\/\d+ Who it is for /, /<div> ?\/\d+ Head to head /];
function faq(copy, url) {
  const starts = FAQ_LABELS.map(re => copy.search(re)).filter(i => i >= 0).sort((x, y) => x - y);
  if (!starts.length) return '';
  const text = h => h.replace(/<[^>]+>/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'").replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
  const qa = [];
  for (const a of starts) {
    const b = copy.indexOf('</section>', a);
    const found = [...copy.slice(a, b < 0 ? copy.length : b).matchAll(/<h3>([\s\S]*?)<\/h3>\s*<p>([\s\S]*?)<\/p>/g)]
      .map(m => ({ '@type': 'Question', name: text(m[1]), acceptedAnswer: { '@type': 'Answer', text: text(m[2]) } }));
    if (!found.length) throw new Error('a section of questions with no <h3> question / <p> answer pairs: ' + url);
    qa.push(...found);
  }
  return '<script type="application/ld+json">' + JSON.stringify({ '@context': 'https://schema.org', '@type': 'FAQPage',
    '@id': url + '#faq', mainEntity: qa }).replace(/</g, '\\u003c') + '</script>\n';
}

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml',
  '.jpg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.md': 'text/markdown', '.xml': 'application/xml' };
const server = http.createServer((req, res) => {
  let p = decodeURIComponent(req.url.split('?')[0]);
  if (p.endsWith('/')) p += 'index.html';
  const file = path.join(ROOT, p);
  if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream' });
  fs.createReadStream(file).pipe(res);
});

const render = url => new Promise((resolve, reject) =>
  // Async on purpose: a synchronous call would block the event loop that has
  // to serve the page Chrome is asking for.
  execFile(CHROME, ['--headless', '--disable-gpu', '--virtual-time-budget=8000', '--dump-dom', url],
    { maxBuffer: 64 << 20 }, (err, stdout) => err ? reject(err) : resolve(stdout)));

server.listen(0, '127.0.0.1', async () => {
  const base = `http://127.0.0.1:${server.address().port}/`;
  try {
    for (const file of PAGES) {
      let html = source(read(file));
      const copy = simplify(await render(base + file));
      if (!html.includes(HIDE)) {
        if (!html.includes('<script src="./support.js"></script>')) throw new Error(file + ': support.js tag not found');
        html = html.replace('<script src="./support.js"></script>', HIDE + '<script src="./support.js"></script>');
      }
      if (html.split('<body>\n').length !== 2) throw new Error(file + ': expected exactly one <body>');
      // The fingerprint is taken with the hide block in place and the copy absent.
      const block = `<!-- prerender:start — generated by tools/prerender-pages.js, do not edit. src=${fingerprint(html)} -->\n` +
        `<div id="prerender">\n${copy}\n</div>\n${faq(copy, 'https://fastaiagent.net/' + (file === 'index.html' ? '' : file))}${END}\n`;
      fs.writeFileSync(path.join(ROOT, file), html.replace('<body>\n', () => '<body>\n' + block));
      console.log(`${file.padEnd(16)} ${copy.replace(/<[^>]+>/g, ' ').split(/\s+/).filter(Boolean).length} words pre-rendered`);
    }
  } catch (e) {
    console.error('prerender failed: ' + e.message);
    process.exitCode = 1;
  } finally {
    server.close();
  }
});
