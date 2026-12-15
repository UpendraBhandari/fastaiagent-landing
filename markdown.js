// Minimal Markdown → HTML for blog posts. Supports front matter, headings, paragraphs,
// bold/italic, links, images and videos (with captions), inline code, fenced code,
// blockquotes, lists, hr.
(function () {
  const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  function inline(s) {
    s = esc(s);
    s = s.replace(/`([^`]+)`/g, (_, c) => '<code>' + c + '</code>');
    s = s.replace(/!\[([^\]]*)\]\(([^)\s]+)(?:\s+(?:"|&quot;)(.*?)(?:"|&quot;))?\)/g, (_, alt, src, title) => {
      // Caption only from an explicit title. Alt text is for screen readers and is
      // never shown, so it can't surface as a caption the author didn't write.
      const cap = title ? '<figcaption>' + title + '</figcaption>' : '';
      // A video source renders as a player. Poster is the same path with a
      // .jpg extension, so a still is shown before playback and in previews.
      if (/\.(mp4|webm)(#portrait)?$/i.test(src)) {
        // `#portrait` on the path says a <name>-portrait.mp4 cut (and .jpg poster) exists.
        // Chosen once at render time on a phone held upright; the build's pre-render has
        // no matchMedia and keeps the wide cut.
        const portrait = /#portrait$/i.test(src);
        src = src.replace(/#portrait$/i, '');
        if (portrait && typeof matchMedia === 'function' &&
            matchMedia('(max-width: 640px) and (orientation: portrait)').matches)
          src = src.replace(/\.(mp4|webm)$/i, '-portrait.$1');
        const poster = src.replace(/\.(mp4|webm)$/i, '.jpg');
        return '<figure><video controls playsinline preload="metadata" poster="' + poster +
               '"><source src="' + src + '" type="video/' + (/\.webm$/i.test(src) ? 'webm' : 'mp4') +
               '">' + alt + '</video>' + cap + '</figure>';
      }
      // `#800x450` on the path is the size the image is drawn at (the file can hold
      // twice the pixels). With it the browser keeps the space while the image loads,
      // so the text below does not jump.
      const size = /#(\d+)x(\d+)$/.exec(src);
      if (size) src = src.slice(0, size.index);
      const dims = size ? ' width="' + size[1] + '" height="' + size[2] + '"' : '';
      return '<figure><img src="' + src + '" alt="' + alt + '"' + dims + ' loading="lazy">' + cap + '</figure>';
    });
    // ==text== marks a key message: bold and underlined (strong.key in post.html).
    // It runs before the link rule, so a link inside the marked text still works.
    s = s.replace(/==(\S(?:[^=\n]*\S)?)==/g, '<strong class="key">$1</strong>');
    s = s.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_, t, u) => {
      const ext = /^https?:\/\//.test(u) ? ' target="_blank" rel="noopener"' : '';
      return '<a href="' + u + '"' + ext + '>' + t + '</a>';
    });
    s = s.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
    s = s.replace(/(^|[^*])\*([^*\n]+)\*/g, '$1<em>$2</em>');
    return s;
  }
  function parseFrontMatter(md) {
    const meta = {};
    let body = md;
    const m = md.match(/^---\s*\n([\s\S]*?)\n---\s*\n?/);
    if (m) {
      body = md.slice(m[0].length);
      m[1].split('\n').forEach(line => {
        const i = line.indexOf(':');
        if (i > 0) meta[line.slice(0, i).trim()] = line.slice(i + 1).trim().replace(/^["']|["']$/g, '');
      });
    }
    return { meta, body };
  }
  function render(md) {
    const lines = md.replace(/\r\n?/g, '\n').split('\n');
    const out = [];
    let i = 0;
    while (i < lines.length) {
      let l = lines[i];
      if (/^```/.test(l)) {
        const lang = l.slice(3).trim();
        const buf = [];
        i++;
        while (i < lines.length && !/^```/.test(lines[i])) buf.push(lines[i++]);
        i++;
        out.push('<pre><code' + (lang ? ' class="lang-' + esc(lang) + '"' : '') + '>' + esc(buf.join('\n')) + '</code></pre>');
        continue;
      }
      if (/^\s*$/.test(l)) { i++; continue; }
      if (/^(-{3,}|\*{3,})\s*$/.test(l)) { out.push('<hr>'); i++; continue; }
      const h = l.match(/^(#{1,4})\s+(.*)$/);
      if (h) { const n = h[1].length + 1; out.push('<h' + n + '>' + inline(h[2]) + '</h' + n + '>'); i++; continue; }
      if (/^>\s?/.test(l)) {
        const buf = [];
        while (i < lines.length && /^>\s?/.test(lines[i])) buf.push(lines[i++].replace(/^>\s?/, ''));
        out.push('<blockquote>' + inline(buf.join(' ')) + '</blockquote>');
        continue;
      }
      if (/^\s*[-*]\s+/.test(l) || /^\s*\d+\.\s+/.test(l)) {
        const ordered = /^\s*\d+\.\s+/.test(l);
        const re = ordered ? /^\s*\d+\.\s+/ : /^\s*[-*]\s+/;
        const items = [];
        while (i < lines.length && re.test(lines[i])) items.push('<li>' + inline(lines[i++].replace(re, '')) + '</li>');
        out.push((ordered ? '<ol>' : '<ul>') + items.join('') + (ordered ? '</ol>' : '</ul>'));
        continue;
      }
      if (/^!\[[^\]]*\]\([^)]+\)\s*$/.test(l)) { out.push(inline(l)); i++; continue; }
      const buf = [];
      while (i < lines.length && !/^\s*$/.test(lines[i]) && !/^(#{1,4}\s|```|>\s?|\s*[-*]\s+|\s*\d+\.\s+)/.test(lines[i])) buf.push(lines[i++]);
      out.push('<p>' + inline(buf.join(' ')) + '</p>');
    }
    return out.join('\n');
  }
  function words(md) { return md.replace(/```[\s\S]*?```/g, '').split(/\s+/).filter(Boolean).length; }
  async function load(slug) {
    const r = await fetch('/posts/' + encodeURIComponent(slug) + '.md', { cache: 'no-cache' });
    if (!r.ok) throw new Error('post not found: ' + slug);
    const { meta, body } = parseFrontMatter(await r.text());
    meta.slug = slug;
    meta.minutes = minutes(meta, body);
    return { meta, body, html: render(body) };
  }
  // Reading time: the front matter's `minutes`, else 220 words a minute. The
  // build calls this too, so a card and its post never disagree.
  function minutes(meta, body) { return meta.minutes || Math.max(1, Math.round(words(body) / 220)); }
  window.FA_MD = { render, parseFrontMatter, load, minutes };
})();
