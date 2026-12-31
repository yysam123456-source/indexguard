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

function parseRobots(text) {
  const sitemaps = [];
  const disallow = [];
  const allow = [];
  let block = { agents: [], disallow: [], allow: [] };
  const blocks = [];
  const flush = () => { if (block.agents.length || block.disallow.length || block.allow.length) blocks.push(block); block = { agents: [], disallow: [], allow: [] }; };
  for (const rawLine of String(text || '').split(/\r?\n/)) {
    const line = rawLine.replace(/#.*$/, '').trim();
    if (!line) continue;
    const m = line.match(/^([a-z-]+)\s*:\s*(.*)$/i);
    if (!m) continue;
    const key = m[1].toLowerCase();
    const value = m[2].trim();
    if (key === 'user-agent') {
      if (block.disallow.length || block.allow.length) flush();
      block.agents.push(value.toLowerCase());
    } else if (key === 'disallow') {
      if (value) block.disallow.push(value);
    } else if (key === 'allow') {
      if (value) block.allow.push(value);
    } else if (key === 'sitemap') {
      if (value) sitemaps.push(decodeXml(value));
    }
  }
  flush();
  for (const b of blocks) {
    const applies = b.agents.some((a) => a === '*' || a.includes('indexguard'));
    if (!applies) continue;
    disallow.push(...b.disallow);
    allow.push(...b.allow);
  }
  return { sitemaps, disallow, allow };
}

function ruleMatches(pathname, rule) {
  if (!rule) return false;
  const anchored = rule.endsWith('$');
  const core = anchored ? rule.slice(0, -1) : rule;
  const regex = new RegExp('^' + core.split('*').map((part) => part.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('.*') + (anchored ? '$' : ''));
  return regex.test(pathname);
}

function isDisallowed(url, rules) {
  if (!rules || (!rules.disallow.length && !rules.allow.length)) return false;
  let pathname;
  try { pathname = new URL(url).pathname + new URL(url).search; } catch (e) { return false; }
  let matched = '';
  for (const rule of rules.disallow) if (ruleMatches(pathname, rule) && rule.length > matched.length) matched = rule;
  if (!matched) return false;
  let allowed = '';
  for (const rule of rules.allow) if (ruleMatches(pathname, rule) && rule.length >= matched.length && rule.length >= allowed.length) allowed = rule;
  return !allowed;
}

async function extractRenderedLinks(url) {
  let BrowserWindow;
  try { ({ BrowserWindow } = require('electron')); } catch (e) { return []; }
  if (!BrowserWindow) return [];
  const win = new BrowserWindow({ show: false, width: 1024, height: 768, webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true } });
  try {
    await Promise.race([
      win.loadURL(url),
      new Promise((_, reject) => setTimeout(() => reject(new Error('render timeout')), 7000)),
    ]);
    await new Promise((r) => setTimeout(r, 350));
    const links = await win.webContents.executeJavaScript(`Array.from(document.querySelectorAll('a[href]')).map((a) => a.href)`, true);
    return Array.isArray(links) ? links : [];
  } catch (e) {
    return [];
  } finally {
    if (!win.isDestroyed()) win.destroy();
  }
}



const TRACKING_PARAM_RE = /^(utm_[a-z0-9_]+|gclid|dclid|fbclid|msclkid|yclid|igshid|mc_cid|mc_eid|_ga|spm)$/i;
const MULTI_LABEL_SUFFIXES = new Set(['com.cn', 'net.cn', 'org.cn', 'gov.cn', 'edu.cn', 'co.uk', 'org.uk', 'ac.uk', 'co.jp', 'ne.jp', 'or.jp', 'com.au', 'net.au', 'org.au', 'co.kr', 'com.hk', 'com.tw', 'com.sg', 'com.my', 'co.nz', 'com.br', 'com.mx', 'co.in']);

function registrableDomain(host) {
  const h = String(host || '').toLowerCase().replace(/\.$/, '');
  if (!h || h === 'localhost' || /^\d{1,3}(\.\d{1,3}){3}$/.test(h) || h.includes(':')) return h;
  const parts = h.split('.');
  if (parts.length <= 2) return h;
  const last2 = parts.slice(-2).join('.');
  if (MULTI_LABEL_SUFFIXES.has(last2) && parts.length >= 3) return parts.slice(-3).join('.');
  return last2;
}

function isHostAllowed(host, startHost, includeSubdomains) {
  const h = String(host || '').toLowerCase();
  const base = String(startHost || '').toLowerCase();
  if (h === base) return true;
  if (!includeSubdomains) return false;
  if (!base || base === 'localhost' || /^\d{1,3}(\.\d{1,3}){3}$/.test(base) || base.includes(':') || h.includes(':')) return false;
  if (h.endsWith(`.${base}`)) return true;
  return registrableDomain(h) === registrableDomain(base);
}

function canonicalizeCrawlUrl(rawUrl, options = {}) {
  let u;
  try { u = new URL(rawUrl); } catch (e) { return rawUrl; }
  u.hash = '';
  if (options && options.dedupeParams === false) return u.toString();
  const kept = [];
  for (const [key, value] of u.searchParams.entries()) {
    if (TRACKING_PARAM_RE.test(key)) continue;
    kept.push([key, value]);
  }
  kept.sort((a, b) => a[0] === b[0] ? String(a[1]).localeCompare(String(b[1])) : a[0].localeCompare(b[0]));
  u.search = '';
  for (const [key, value] of kept) u.searchParams.append(key, value);
  return u.toString();
}

function parsePatternList(value) {
  if (Array.isArray(value)) return value.map((x) => String(x || '').trim()).filter(Boolean);
  return String(value == null ? '' : value).split(/[\n,]+/).map((x) => x.trim()).filter(Boolean);
}

function wildcardMatch(text, pattern) {
  const core = String(pattern).split('*').map((part) => part.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('.*');
  return new RegExp(`^${core}$`).test(text);
}

function urlMatchesFilters(rawUrl, options = {}) {
  let u;
  try { u = new URL(rawUrl); } catch (e) { return false; }
  const include = parsePatternList(options.includePatterns);
  const exclude = parsePatternList(options.excludePatterns);
  if (options.skipQuery && u.search) return false;
  const target = u.pathname + u.search;
  const full = u.toString();
  const test = (rawPattern) => {
    let pattern = String(rawPattern || '').trim();
    if (!pattern) return false;
    if (/^https?:\/\//i.test(pattern)) {
      if (!pattern.includes('*')) return full === pattern || full.startsWith(pattern.endsWith('/') ? pattern : `${pattern}/`);
      return wildcardMatch(full, pattern);
    }
    if (!pattern.startsWith('/')) pattern = `/${pattern}`;
    if (!pattern.includes('*')) {
      const prefix = pattern.endsWith('/') ? pattern : `${pattern}/`;
      return target === pattern || target.startsWith(prefix);
    }
    return wildcardMatch(target, pattern);
  };
  if (exclude.some(test)) return false;
  if (include.length && !include.some(test)) return false;
  return true;
}

function normalizeFilters(options = {}) {
  const lastmodDays = Math.max(0, Math.min(3650, Number.parseInt(options.lastmodDays, 10) || 0));
  return {
    includePatterns: parsePatternList(options.includePatterns),
    excludePatterns: parsePatternList(options.excludePatterns),
    skipQuery: !!options.skipQuery,
    lastmodDays,
    dedupeParams: options.dedupeParams !== false,
    includeSubdomains: !!options.includeSubdomains,
    changeMode: ['off', 'changed', 'issues'].includes(options.changeMode) ? options.changeMode : 'off',
  };
}

function pushLink(out, raw, baseUrl) {
  const value = decodeXml(String(raw || '')).trim();
  if (!value || /^(javascript|mailto|tel|data):/i.test(value)) return;
  try {
    const u = new URL(value, baseUrl);
    if (!/^https?:$/.test(u.protocol)) return;
    u.hash = '';
    out.push(u.toString());
  } catch (e) {}
}

function extractLinks(html, baseUrl) {
  const out = [];
  const text = String(html || '');
  const re = /href\s*=\s*["']([^"'#]+)["']/gi;
  let m;
  while ((m = re.exec(text))) pushLink(out, m[1], baseUrl);
  // GET 表单 action 也作为可抓取入口；不自动提交 POST 表单，避免触发写操作。
  const formRe = /<form\b[^>]*>/gi;
  while ((m = formRe.exec(text))) {
    const tag = m[0];
    const methodMatch = tag.match(/\bmethod\s*=\s*["']?([a-z]+)/i);
    const method = methodMatch ? methodMatch[1].toLowerCase() : 'get';
    if (method !== 'get') continue;
    const actionMatch = tag.match(/\baction\s*=\s*["']([^"']+)["']/i);
    if (actionMatch) pushLink(out, actionMatch[1], baseUrl);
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
    robotsStatus: 0, sitemapStatus: 0, sitemapUrlCount: 0, sitemapLastmodCount: 0, disallowedSkipped: 0, notes: [],
  };
  let robotsRules = { disallow: [], allow: [] };

  let sitemapUrls = [];
  try {
    const robots = await fetchText(origin + '/robots.txt');
    result.robotsStatus = robots.status;
    if (robots.ok) {
      const parsed = parseRobots(robots.text);
      sitemapUrls = parsed.sitemaps;
      robotsRules = { disallow: parsed.disallow, allow: parsed.allow };
    }
  } catch (e) { result.notes.push('robots.txt 不可读'); }
  result.robotsRules = robotsRules;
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
          if (isDisallowed(u.toString(), robotsRules)) { result.disallowedSkipped += 1; continue; }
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
    let rawLinks = extractLinks(html, item.url);
    if (!rawLinks.length) {
      const rendered = await extractRenderedLinks(item.url);
      rawLinks = extractLinks(rendered.map((u) => `<a href="${u}"></a>`).join(''), item.url);
      if (rawLinks.length) result.notes.push('rendered fallback used');
    }
    for (const link of rawLinks) {
      let u;
      try { u = new URL(link); } catch (e) { continue; }
      if (u.host !== start.host) continue;
      if (isDisallowed(u.toString(), robotsRules)) { result.disallowedSkipped += 1; continue; }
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

async function discoverFullSiteUrls(startRaw, options = {}) {
  const startUrl = normalizeUrl(startRaw);
  const start = new URL(startUrl);
  const origin = start.origin;
  const limit = Math.max(1, Math.min(50000, Number.parseInt(options.maxUrls, 10) || 10000));
  const mode = ['auto', 'sitemap', 'links'].includes(options.mode) ? options.mode : 'auto';
  const filters = normalizeFilters(options);
  const onProgress = typeof options.onProgress === 'function' ? options.onProgress : () => {};
  const result = {
    startUrl, urls: [], source: mode === 'links' ? 'links' : (mode === 'sitemap' ? 'sitemap' : 'links'),
    seedOnly: mode !== 'sitemap', mode,
    robotsStatus: 0, sitemapStatus: 0, sitemapUrlCount: 0, sitemapLastmodCount: 0,
    disallowedSkipped: 0, sitemapFilesRead: 0, truncated: false, notes: [],
    filteredOut: 0, lastmodFilteredOut: 0, sitemapRawCount: 0, filters,
    robotsRules: { disallow: [], allow: [] },
  };
  let robotsRules = { disallow: [], allow: [] };
  let sitemapUrls = [];
  try {
    onProgress({ phase: 'full-discover', message: '正在读取 robots.txt 与 sitemap 列表…' });
    const robots = await fetchText(origin + '/robots.txt');
    result.robotsStatus = robots.status;
    if (robots.ok) {
      const parsed = parseRobots(robots.text);
      sitemapUrls = parsed.sitemaps;
      robotsRules = { disallow: parsed.disallow, allow: parsed.allow };
    }
  } catch (e) { result.notes.push('robots.txt 不可读'); }
  result.robotsRules = robotsRules;

  if (mode === 'links') {
    result.urls = [startUrl];
    result.source = 'links';
    result.seedOnly = true;
    result.notes.push('同站链接模式：从起始页按链接持续扩展');
    return result;
  }

  if (!sitemapUrls.length) sitemapUrls = [origin + '/sitemap.xml'];

  const visitedMaps = new Set();
  const entries = [];
  const seenLocs = new Set();
  const seenRaw = new Set();
  const maxMaps = Math.max(1, Math.min(500, Number.parseInt(options.maxMaps, 10) || 200));
  const maxDepth = Math.max(0, Math.min(5, Number.parseInt(options.maxDepth, 10) || 3));
  const cutoff = filters.lastmodDays > 0 ? Date.now() - filters.lastmodDays * 86400000 : 0;

  async function readMap(mapUrl, depth) {
    if (depth > maxDepth || visitedMaps.size >= maxMaps || visitedMaps.has(mapUrl)) return;
    visitedMaps.add(mapUrl);
    result.sitemapFilesRead += 1;
    try {
      onProgress({ phase: 'full-discover', message: `正在读取 sitemap（已读 ${result.sitemapFilesRead} 个，已发现 ${entries.length} 个 URL）…` });
      const r = await fetchText(mapUrl, 20000);
      if (depth === 0) result.sitemapStatus = r.status;
      if (!r.ok) return;
      const isIndex = /<sitemapindex[\s>]/i.test(r.text);
      if (isIndex) {
        for (const child of extractLocs(r.text).slice(0, 100)) {
          await readMap(new URL(child, mapUrl).toString(), depth + 1);
          if (entries.length >= limit) { result.truncated = true; break; }
        }
        return;
      }
      const list = extractUrlEntries(r.text);
      for (const entry of list) {
        if (entries.length >= limit) { result.truncated = true; break; }
        try {
          const u = new URL(entry.loc, mapUrl);
          if (!isHostAllowed(u.host, start.host, filters.includeSubdomains)) continue;
          u.hash = '';
          const key = filters.dedupeParams === false ? u.toString() : canonicalizeCrawlUrl(u.toString(), filters);
          if (isDisallowed(key, robotsRules)) { result.disallowedSkipped += 1; continue; }
          if (seenRaw.has(key)) continue;
          seenRaw.add(key);
          result.sitemapRawCount += 1;
          if (!urlMatchesFilters(key, filters)) { result.filteredOut += 1; continue; }
          if (cutoff) {
            const ts = entry.lastmod ? Date.parse(entry.lastmod) : NaN;
            if (!Number.isFinite(ts) || ts < cutoff) { result.lastmodFilteredOut += 1; continue; }
          }
          seenLocs.add(key);
          entries.push({ loc: key, lastmod: entry.lastmod });
        } catch (e) {}
      }
    } catch (e) {
      if (depth === 0) result.notes.push('sitemap 不可读');
    }
  }
  for (const sm of sitemapUrls.slice(0, 20)) {
    await readMap(sm, 0);
    if (entries.length >= limit) { result.truncated = true; break; }
  }

  if (entries.length) {
    const ordered = [startUrl, ...entries.map((e) => e.loc)].filter((u, i, arr) => arr.indexOf(u) === i);
    result.urls = ordered.slice(0, limit);
    result.source = 'sitemap';
    result.seedOnly = false;
    result.sitemapUrlCount = entries.length;
    result.sitemapLastmodCount = entries.filter((e) => e.lastmod).length;
    if (ordered.length > limit) result.truncated = true;
    return result;
  }

  if (mode === 'sitemap' || result.sitemapRawCount > 0) {
    result.source = 'sitemap';
    result.seedOnly = false;
    result.urls = [];
    result.notes.push(result.sitemapRawCount > 0
      ? `sitemap 中的 ${result.sitemapRawCount} 个 URL 被筛选条件全部过滤`
      : '未发现可用 sitemap URL');
    return result;
  }

  // No sitemap: start from the home URL and let the job expand same-host links as pages are scanned.
  result.urls = [startUrl];
  result.source = 'links';
  result.seedOnly = true;
  result.notes.push('未发现 sitemap，按同站链接持续扩展');
  return result;
}

module.exports = { normalizeUrl, discoverSiteUrls, discoverFullSiteUrls, extractLinks, extractLocs, extractUrlEntries, fetchText, parseRobots, isDisallowed, parsePatternList, urlMatchesFilters, normalizeFilters, canonicalizeCrawlUrl, isHostAllowed, registrableDomain };
