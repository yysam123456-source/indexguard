'use strict';

function normalizeUrl(raw) {
  let value = String(raw || '').trim();
  if (!value) throw new Error('请输入网址 / Enter a URL');
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(value) && !/^https?:\/\//i.test(value)) throw new Error('仅支持 http/https 网址');
  if (/^(javascript|data|mailto|tel|file):/i.test(value)) throw new Error('仅支持 http/https 网址');
  if (!/^https?:\/\//i.test(value)) value = `https://${value}`;
  const parsed = new URL(value);
  if (!/^https?:$/.test(parsed.protocol)) throw new Error('仅支持 http/https 网址');
  parsed.hash = '';
  return parsed.toString();
}

function decodeXml(value) {
  return String(value || '')
    .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"').replace(/&#39;/g, "'").trim();
}

async function fetchText(url, timeoutMs = 10000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: controller.signal, redirect: 'follow', headers: { 'user-agent': 'IndexGuard-Studio/0.2 (+https://github.com/yysam123456-source/indexguard)' } });
    const text = await res.text().catch(() => '');
    return { ok: res.ok, status: res.status, text, url: res.url || url };
  } finally {
    clearTimeout(timer);
  }
}

function extractLocs(xml) {
  const out = [];
  const re = /<loc>\s*([^<]+?)\s*<\/loc>/gi;
  let m;
  while ((m = re.exec(xml))) out.push(decodeXml(m[1]));
  return out;
}

function extractUrlEntries(xml) {
  const entries = [];
  const re = /<url>[\s\S]*?<\/url>/gi;
  let m;
  while ((m = re.exec(xml))) {
    const block = m[0];
    const loc = (block.match(/<loc>\s*([^<]+?)\s*<\/loc>/i) || [])[1];
    if (!loc) continue;
    const lastmod = (block.match(/<lastmod>\s*([^<]+?)\s*<\/lastmod>/i) || [])[1] || '';
    entries.push({ loc: decodeXml(loc), lastmod: decodeXml(lastmod) });
  }
  return entries;
}

function extractLinks(html, baseUrl) {
  const out = [];
  const re = /href\s*=\s*["']([^"'#]+)["']/gi;
  let m;
  while ((m = re.exec(String(html || '')))) {
    const raw = decodeXml(m[1]).trim();
    if (!raw || /^(javascript|mailto|tel|data):/i.test(raw)) continue;
    try {
      const u = new URL(raw, baseUrl);
      if (!/^https?:$/.test(u.protocol)) continue;
      u.hash = '';
      out.push(u.toString());
    } catch (e) {}
  }
  return [...new Set(out)];
}

async function discoverSiteUrls(startRaw, maxPages = 20) {
  const startUrl = normalizeUrl(startRaw);
  const start = new URL(startUrl);
  const origin = start.origin;
  const limit = Math.max(1, Math.min(50, Number.parseInt(maxPages, 10) || 20));
  const result = {
    startUrl, urls: [], depths: {}, source: 'links',
    robotsStatus: 0, sitemapStatus: 0, sitemapUrlCount: 0, sitemapLastmodCount: 0, notes: [],
  };

  let sitemapUrls = [];
  try {
    const robots = await fetchText(origin + '/robots.txt');
    result.robotsStatus = robots.status;
    if (robots.ok) {
      for (const line of robots.text.split(/\r?\n/)) {
        const m = line.match(/^\s*sitemap\s*:\s*(\S+)\s*$/i);
        if (m) sitemapUrls.push(decodeXml(m[1]));
      }
    }
  } catch (e) { result.notes.push('robots.txt 不可读'); }
  if (!sitemapUrls.length) sitemapUrls = [origin + '/sitemap.xml'];

  const visitedMaps = new Set();
  const sitemapEntries = [];
  async function readMap(mapUrl, depth) {
    if (depth > 2 || visitedMaps.size >= 6 || visitedMaps.has(mapUrl)) return;
    visitedMaps.add(mapUrl);
    try {
      const r = await fetchText(mapUrl);
      if (depth === 0) result.sitemapStatus = r.status;
      if (!r.ok) return;
      const isIndex = /<sitemapindex[\s>]/i.test(r.text);
      if (isIndex) {
        for (const child of extractLocs(r.text).slice(0, 6)) await readMap(new URL(child, mapUrl).toString(), depth + 1);
        return;
      }
      const entries = extractUrlEntries(r.text);
      for (const entry of entries) {
        try {
          const u = new URL(entry.loc, mapUrl);
          if (u.host !== start.host) continue;
          u.hash = '';
          sitemapEntries.push({ loc: u.toString(), lastmod: entry.lastmod });
        } catch (e) {}
      }
    } catch (e) {
      if (depth === 0) result.notes.push('sitemap 不可读');
    }
  }
  for (const sm of sitemapUrls.slice(0, 3)) await readMap(sm, 0);

  const sitemapUnique = [];
  const seenSm = new Set();
  for (const entry of sitemapEntries) {
    if (seenSm.has(entry.loc)) continue;
    seenSm.add(entry.loc);
    sitemapUnique.push(entry);
  }
  if (sitemapUnique.length) {
    result.sitemapUrlCount = sitemapUnique.length;
    result.sitemapLastmodCount = sitemapUnique.filter((e) => e.lastmod).length;
    const ordered = [startUrl, ...sitemapUnique.map((e) => e.loc)].filter((u, i, arr) => arr.indexOf(u) === i);
    result.urls = ordered.slice(0, limit);
    result.depths[startUrl] = 0;
    for (const u of result.urls) if (result.depths[u] === undefined) result.depths[u] = 1;
    result.source = 'sitemap';
    return result;
  }

  // Fallback: bounded same-host BFS from the start URL.
  const seen = new Set([startUrl]);
  const depths = { [startUrl]: 0 };
  const queue = [{ url: startUrl, depth: 0 }];
  while (queue.length && seen.size < limit) {
    const item = queue.shift();
    let html = '';
    try {
      const page = await fetchText(item.url);
      if (!page.ok) continue;
      html = page.text;
    } catch (e) { continue; }
    for (const link of extractLinks(html, item.url)) {
      let u;
      try { u = new URL(link); } catch (e) { continue; }
      if (u.host !== start.host) continue;
      const normalized = u.toString();
      if (seen.has(normalized) || seen.size >= limit) continue;
      const depth = item.depth + 1;
      if (depth > 6) continue;
      seen.add(normalized);
      depths[normalized] = depth;
      queue.push({ url: normalized, depth });
    }
  }
  result.urls = [...seen];
  result.depths = depths;
  result.source = 'links';
  return result;
}

module.exports = { normalizeUrl, discoverSiteUrls, extractLinks, extractLocs, extractUrlEntries, fetchText };
