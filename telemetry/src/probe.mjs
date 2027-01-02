// Server-side static probe for IndexGuard Web / site scans.
// Uses only fetch() + pure JS parsers (no headless browser dependency). Static HTTP/DOM/SEO/rules
// signals are measured; runtime-only (WebGPU/FPS/first-frame/console) metrics are left absent so
// the rule engine marks them not_measured instead of inventing results.
import { RULES_DOC, THRESHOLDS_DOC, evaluate } from './engine.mjs';
import { RULES_VERSION } from './engine.mjs';

const TEMP_FREE_HOSTS = ['vercel.app', 'netlify.app', 'github.io', 'pages.dev', 'web.app', 'firebaseapp.com', 'surge.sh', 'tiiny.host', '000webhostapp.com', 'herokuapp.com', 'onrender.com', 'glitch.me', 'replit.app', 'trycloudflare.com', 'ngrok-free.app', 'ngrok.app', 'fly.dev', 'workers.dev', 'gitlab.io', 'now.sh'];
const CJK_RE = /[\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uac00-\ud7af\uf900-\ufaff]/g;
function isPrivateHost(host) {
  const h = String(host || '').toLowerCase();
  if (!h) return true;
  if (h === 'localhost' || h.endsWith('.localhost') || h === 'localhost.localdomain' || h.endsWith('.local') || h.endsWith('.internal') || h.endsWith('.home.arpa')) return true;
  if (h.startsWith('[') && h.endsWith(']')) {
    const v6 = h.slice(1, -1);
    if (v6 === '::1' || v6 === '::' || /^f[cd]/i.test(v6) || /^fe80/i.test(v6) || /^::ffff:/i.test(v6)) return true;
    return false;
  }
  if (/^\d{1,3}(?:\.\d{1,3}){3}$/.test(h)) {
    const p = h.split('.').map(Number);
    if (p.some((n) => n > 255)) return true;
    const [a, b, c] = p;
    if (a === 0 || a === 10 || a === 127 || a >= 224) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a === 192 && b === 0 && c === 0) return true;
    if (a === 198 && (b === 18 || b === 19)) return true;
    if (a === 198 && b === 51 && c === 100) return true;
    if (a === 203 && b === 0 && c === 113) return true;
    return false;
  }
  if (!h.includes('.')) return true;
  return false;
}

export function normalizeHttpUrl(raw, base) {
  try {
    let s = String(raw || '').trim();
    if (!s) return '';
    if (!/^https?:\/\//i.test(s)) {
      if (/^[a-z0-9.-]+\.[a-z]{2,}(\/|$)/i.test(s)) s = 'https://' + s; else return '';
    }
    const u = new URL(s, base || undefined);
    if (!/^https?:$/.test(u.protocol)) return '';
    u.hash = '';
    return u.href;
  } catch (e) { return ''; }
}

export function isPublicUrl(raw) {
  let u;
  try { u = new URL(String(raw)); } catch (e) { return { ok: false, reason: 'invalid_url' }; }
  if (!/^https?:$/.test(u.protocol)) return { ok: false, reason: 'unsupported_scheme' };
  const host = u.hostname.toLowerCase();
  if (!host || isPrivateHost(host)) return { ok: false, reason: 'private_host' };
  if (!/^[a-z0-9.-]+$/.test(host) && !host.startsWith('[')) return { ok: false, reason: 'invalid_host' };
  return { ok: true, url: u };
}

export function countCjk(s) { const m = String(s || '').match(CJK_RE); return m ? m.length : 0; }
function countLatinWords(s) {
  const text = String(s || '');
  try {
    if (typeof Intl !== 'undefined' && Intl.Segmenter) {
      const seg = new Intl.Segmenter('und', { granularity: 'word' });
      let n = 0;
      for (const part of seg.segment(text)) if (part.isWordLike && countCjk(part.segment) === 0) n += 1;
      return n;
    }
  } catch (e) {}
  const m = text.replace(CJK_RE, ' ').match(/[A-Za-z0-9À-ÿ][A-Za-z0-9À-ÿ'_-]*/g);
  return m ? m.length : 0;
}

function attr(tag, name) {
  const m = String(tag).match(new RegExp('\\b' + name + '\\s*=\\s*(?:"([^"]*)"|\'([^\']*)\'|([^\\s>]+))', 'i'));
  return m ? (m[1] ?? m[2] ?? m[3] ?? '') : '';
}
function decodeEntities(s) {
  return String(s || '').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&nbsp;/g, ' ').replace(/&#(\d+);/g, (_, n) => { try { return String.fromCodePoint(Number(n)); } catch (e) { return ''; } }).replace(/&#x([0-9a-f]+);/gi, (_, n) => { try { return String.fromCodePoint(parseInt(n, 16)); } catch (e) { return ''; } });
}

export function parseRobots(text) {
  const lines = String(text || '').split(/\r?\n/);
  const groups = []; const sitemaps = []; let cur = null; let expectingUa = false;
  for (const raw of lines) {
    const line = raw.replace(/#.*$/, '').trim(); if (!line) continue;
    const idx = line.indexOf(':'); if (idx < 0) continue;
    const key = line.slice(0, idx).trim().toLowerCase(); const val = line.slice(idx + 1).trim();
    if (key === 'user-agent') { if (!cur || !expectingUa) { cur = { uas: [], rules: [] }; groups.push(cur); expectingUa = true; } cur.uas.push(val.toLowerCase()); continue; }
    expectingUa = false;
    if (key === 'sitemap') { if (val) sitemaps.push(val); continue; }
    if (key === 'disallow' || key === 'allow') { if (cur) cur.rules.push({ type: key, path: val }); }
  }
  const star = groups.find((g) => g.uas.includes('*')) || null;
  const disallowAll = !!(star && star.rules.some((r) => r.type === 'disallow' && r.path === '/'));
  return { groups, sitemaps, star, disallowAll };
}
function robotsPathMatch(pattern, path) {
  if (!pattern) return false;
  if (pattern === '/') return true;
  let p = pattern.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*');
  if (pattern.endsWith('$')) p = p.replace(/\\\$$/, '$'); else p += '.*';
  try { return new RegExp('^' + p).test(path); } catch (e) { return path.startsWith(pattern); }
}
export function isDisallowedByRobots(robots, url) {
  if (!robots || !robots.star) return false;
  let path = '/'; try { const u = new URL(url); path = u.pathname + (u.search || ''); } catch (e) {}
  let best = null;
  for (const r of robots.star.rules) {
    if (!r.path) continue;
    if (robotsPathMatch(r.path, path)) { if (!best || r.path.length > best.path.length) best = r; }
  }
  return !!(best && best.type === 'disallow');
}

export function parseSitemap(xml) {
  const s = String(xml || '');
  const isIndex = /<sitemapindex[\s>]/i.test(s);
  const urls = []; const sitemaps = [];
  const locRe = /<loc>\s*(?:<!\[CDATA\[)?([\s\S]*?)(?:\]\]>)?\s*<\/loc>/gi;
  let m;
  while ((m = locRe.exec(s))) {
    const val = decodeEntities(m[1].trim());
    if (!val) continue;
    const tail = s.slice(m.index + m[0].length, m.index + m[0].length + 600);
    const lastmodM = tail.match(/<lastmod>\s*([^<]+)\s*<\/lastmod>/i);
    const entry = { loc: val, lastmod: lastmodM ? lastmodM[1].trim() : '' };
    if (isIndex) sitemaps.push(entry); else urls.push(entry);
  }
  return { isIndex, urls, sitemaps };
}

export async function fetchWithTimeout(url, opts = {}, timeoutMs = 20000) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => { try { ctrl.abort(); } catch (e) {} }, timeoutMs);
  try {
    return await fetch(url, { ...opts, signal: ctrl.signal, headers: { 'user-agent': 'IndexGuardBot/1.0 (+https://indexguard-telemetry.yysam123456.workers.dev)', accept: 'text/html,application/xhtml+xml,application/xml,text/xml,*/*;q=0.8', ...(opts.headers || {}) } });
  } finally { clearTimeout(timer); }
}

export async function fetchDocument(rawUrl, opts = {}) {
  const maxTimeout = Math.min(Math.max(Number(opts.timeoutMs) || 20000, 3000), 30000);
  let current = normalizeHttpUrl(rawUrl);
  if (!current) return { error: 'invalid_url' };
  const initialHost = new URL(current).hostname.toLowerCase();
  const started = Date.now();
  let redirectHops = 0; let last = null; let redirectHistory = [];
  for (let hop = 0; hop <= 6; hop++) {
    const check = isPublicUrl(current);
    if (!check.ok) return { error: check.reason };
    let res;
    try { res = await fetchWithTimeout(current, { method: 'GET', redirect: 'manual' }, maxTimeout); }
    catch (e) { return { error: 'fetch_failed', message: String(e && e.message || e).slice(0, 200), url: current }; }
    last = res;
    if (res.status >= 300 && res.status < 400 && res.headers.get('location')) {
      redirectHops += 1;
      let next;
      try { next = new URL(res.headers.get('location'), current).href; } catch (e) { next = ''; }
      if (!next) break;
      redirectHistory.push({ from: current, to: next, status: res.status });
      current = next;
      if (redirectHops > 6) break;
      continue;
    }
    break;
  }
  if (!last) return { error: 'fetch_failed', url: current };
  const ttfbMs = Date.now() - started;
  const headers = {}; try { last.headers.forEach((v, k) => { headers[k.toLowerCase()] = v; }); } catch (e) {}
  const contentType = headers['content-type'] || '';
  let html = '';
  let bytes = 0;
  if (/text|html|xml|json/i.test(contentType) || !contentType) {
    try { const text = await last.text(); html = text; bytes = new TextEncoder().encode(text).length; } catch (e) {}
  }
  if (!bytes && headers['content-length']) bytes = Number(headers['content-length']) || 0;
  return {
    url: normalizeHttpUrl(rawUrl), finalUrl: current, status: last.status, ok: last.ok,
    headers, contentType, html, bytes, ttfbMs, redirectHops, redirectHistory,
    initialHost, finalHost: (() => { try { return new URL(current).hostname.toLowerCase(); } catch (e) { return initialHost; } })(),
  };
}

export function extractHtml(html, finalUrl) {
  const s = String(html || '');
  const titleRaw = (s.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [])[1] || '';
  const title = decodeEntities(titleRaw.replace(/\s+/g, ' ').trim());
  const metas = s.match(/<meta\b[^>]*>/gi) || [];
  let description = ''; let robots = ''; let viewport = '';
  for (const tag of metas) {
    const name = attr(tag, 'name').toLowerCase(); const prop = attr(tag, 'property').toLowerCase();
    const content = decodeEntities(attr(tag, 'content'));
    if (name === 'description' && !description) description = content;
    if (name === 'robots' || name === 'googlebot') robots += ' ' + content.toLowerCase();
    if (name === 'viewport' && !viewport) viewport = content;
    if (prop === 'og:description' && !description) description = content;
  }
  const links = s.match(/<link\b[^>]*>/gi) || [];
  let canonical = '';
  for (const tag of links) if (attr(tag, 'rel').toLowerCase().split(/\s+/).includes('canonical')) { canonical = decodeEntities(attr(tag, 'href')); break; }
  const h1Count = (s.match(/<h1\b[^>]*>/gi) || []).length;
  const imgs = s.match(/<img\b[^>]*>/gi) || [];
  const imagesTotal = imgs.length;
  let imagesMissingAlt = 0;
  for (const tag of imgs) { const a = attr(tag, 'alt'); if (!a || !a.trim()) imagesMissingAlt += 1; }
  const jsonLdBlocks = [...s.matchAll(/<script\b[^>]*type\s*=\s*["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)].map((m) => m[1].trim());
  let jsonLdParseErrors = 0;
  for (const block of jsonLdBlocks) { try { JSON.parse(block); } catch (e) { jsonLdParseErrors += 1; } }
  // resource references for mixed content + external request count
  const resourceTags = s.match(/<(?:script|link|img|iframe|video|audio|source)\b[^>]*>/gi) || [];
  let mixedContent = 0; let externalRequests = 0;
  const origin = (() => { try { return new URL(finalUrl).origin; } catch (e) { return ''; } })();
  for (const tag of resourceTags) {
    const raw = attr(tag, 'src') || attr(tag, 'href') || attr(tag, 'data-src');
    if (!raw || raw.startsWith('data:') || raw.startsWith('#') || raw.startsWith('javascript:')) continue;
    let abs = ''; try { abs = new URL(raw, finalUrl).href; } catch (e) {}
    if (!abs) continue;
    if (raw.startsWith('http://') && finalUrl.startsWith('https://')) mixedContent += 1;
    if (origin && !abs.startsWith(origin + '/') && abs !== origin) externalRequests += 1;
  }
  // visible text
  const bodyMatch = s.match(/<body\b[^>]*>([\s\S]*?)<\/body>/i);
  const body = bodyMatch ? bodyMatch[1] : s;
  const stripped = decodeEntities(body.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, ' ').replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, ' ').replace(/<noscript\b[^>]*>[\s\S]*?<\/noscript>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim());
  const wordsCjk = countCjk(stripped); const wordsLatin = countLatinWords(stripped);
  const langAttr = attr((s.match(/<html\b[^>]*>/i) || [''])[0], 'lang');
  // hydration shell heuristic: empty root node + very little text + script present
  const hasAppRoot = /<div[^>]+id\s*=\s*["'](?:root|app|__next|__nuxt)["'][^>]*>\s*<\/div>/i.test(s);
  const hydrationShell = hasAppRoot && stripped.length < 120 && /<script\b/i.test(s);
  // SPA / client-rendered shell detection (static only; never claims rendered).
  const mountRoot = /<(?:div|main|section)[^>]+id\s*=\s*["'](?:root|app|__next|__nuxt|svelte)["']/i.test(s);
  const scriptTags = s.match(/<script\b[^>]*>/gi) || [];
  const moduleScripts = scriptTags.filter((t) => /\btype\s*=\s*["']module["']/i.test(t)).length;
  const nextData = /__NEXT_DATA__|__NUXT__|__SVELTEKIT|data-reactroot/i.test(s);
  let spaScore = 0;
  if (mountRoot) spaScore += 0.35;
  if (scriptTags.length > 0) spaScore += 0.25;
  if (moduleScripts > 0) spaScore += 0.1;
  if (nextData) spaScore += 0.1;
  if (stripped.length < 120) spaScore += 0.25;
  else if (stripped.length < 300) spaScore += 0.15;
  else if (stripped.length < 600) spaScore += 0.05;
  if (h1Count === 0 && mountRoot) spaScore += 0.05;
  const spaConfidence = Math.min(0.99, Math.round(spaScore * 100) / 100);
  const spa = {
    likely: spaConfidence >= 0.55,
    confidence: spaConfidence,
    signals: { mountRoot, scriptCount: scriptTags.length, moduleScripts, nextData, staticTextLen: stripped.length, h1Count },
  };
  const soft404 = /^\s*(404|not found|page not found|页面不存在|找不到页面|404\s*错误)/i.test(title + ' ' + stripped.slice(0, 160)) || (title.length === 0 && /404|not found/i.test(stripped.slice(0, 200)) && stripped.length < 500);
  const canonicalAbs = canonical ? (() => { try { return new URL(canonical, finalUrl).href; } catch (e) { return canonical; } })() : '';
  const canonicalSelf = canonicalAbs ? canonicalAbs.replace(/\/$/, '') === String(finalUrl).split('#')[0].replace(/\/$/, '') : false;
  const canonicalSameOrigin = canonicalAbs ? (() => { try { return new URL(canonicalAbs).origin === new URL(finalUrl).origin; } catch (e) { return false; } })() : false;
  const internalLinks = new Set();
  const hrefs = [...s.matchAll(/<a\b[^>]*href\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/gi)].map((m) => decodeEntities(m[1] ?? m[2] ?? m[3] ?? ''));
  for (const href of hrefs) {
    if (!href || href.startsWith('#') || href.startsWith('mailto:') || href.startsWith('tel:') || href.startsWith('javascript:')) continue;
    try { const u = new URL(href, finalUrl); if (!/^https?:$/.test(u.protocol)) continue; u.hash = ''; if (origin && u.origin === origin) internalLinks.add(u.href); } catch (e) {}
  }
  // ---- 2027-01-02 additions (absorbed from Lighthouse / unlighthouse / seo-audit-skill / siteone-crawler) ----
  const stripUrl = (u) => String(u || '').split('#')[0].replace(/\/$/, '');
  const hreflangs = [];
  for (const tag of links) {
    const rel = attr(tag, 'rel').toLowerCase().split(/\s+/);
    if (!rel.includes('alternate')) continue;
    const hl = attr(tag, 'hreflang').trim().toLowerCase();
    if (!hl) continue;
    const href = attr(tag, 'href');
    let abs = ''; try { abs = href ? new URL(decodeEntities(href), finalUrl).href : ''; } catch (e) {}
    hreflangs.push({ hl, abs });
  }
  const HL_RE = /^(x-default|[a-z]{2,3}(-[a-z0-9]{2,8})*)$/;
  let hreflangInvalid = 0;
  for (const h of hreflangs) if (!h.abs || !HL_RE.test(h.hl)) hreflangInvalid += 1;
  const hreflangSelf = hreflangs.some((h) => stripUrl(h.abs) === stripUrl(finalUrl));
  let jsonLdSchemaIssues = 0;
  for (const block of jsonLdBlocks) {
    let parsed = null;
    try { parsed = JSON.parse(block); } catch (e) { continue; }
    const items = Array.isArray(parsed) ? parsed : (parsed && Array.isArray(parsed['@graph']) ? parsed['@graph'] : [parsed]);
    for (const it of items) {
      if (!it || typeof it !== 'object') { jsonLdSchemaIssues += 1; continue; }
      const ctx = it['@context'] || (parsed && !Array.isArray(parsed) ? parsed['@context'] : null);
      if (!ctx || typeof ctx !== 'string' || !/schema\.org/i.test(ctx)) jsonLdSchemaIssues += 1;
      if (!it['@type']) jsonLdSchemaIssues += 1;
    }
  }
  let imagesUnsized = 0;
  for (const tag of imgs) { const w = attr(tag, 'width'); const h = attr(tag, 'height'); if (!w || !h) imagesUnsized += 1; }
  const metaRefresh = metas.some((tag) => /http-equiv\s*=\s*["']?refresh/i.test(tag));
  const htmlTag = (s.match(/<html\b[^>]*>/i) || [''])[0];
  const langEmpty = !attr(htmlTag, 'lang').trim();
  const headHtml = (s.match(/<head\b[^>]*>([\s\S]*?)<\/head>/i) || ['', ''])[1] || '';
  const headScriptTags = headHtml.match(/<script\b[^>]*\bsrc\s*=[^>]*>/gi) || [];
  const blockingScripts = headScriptTags.filter((t) => !/\b(async|defer)\b/i.test(t) && !/type\s*=\s*["']module["']/i.test(t)).length;
  const blockingCss = (headHtml.match(/<link\b[^>]*rel\s*=\s*["']?stylesheet/i) || []).length;
  const headBlockingAssets = blockingScripts + blockingCss;
  return {
    hreflangCount: hreflangs.length, hreflangInvalid, hreflangSelf,
    jsonLdSchemaIssues, imagesUnsized, metaRefresh, langEmpty, headBlockingAssets,
    title, description, robots, viewport, canonical: canonicalAbs, canonicalSelf, canonicalSameOrigin,
    h1Count, imagesTotal, imagesMissingAlt, jsonLdCount: jsonLdBlocks.length, jsonLdParseErrors,
    mixedContent, externalRequests, wordsCjk, wordsLatin, langAttr, hydrationShell, soft404,
    stripped, internalLinks: [...internalLinks], hasAppRoot, spa,
  };
}

function titleLengths(title) { const cjk = countCjk(title); const total = String(title || '').length; return { cjk, latin: Math.max(0, total - cjk) }; }

function parseCacheControl(h) {
  const out = {}; String(h || '').split(',').forEach((part) => { const i = part.indexOf('='); if (i > 0) out[part.slice(0, i).trim().toLowerCase()] = part.slice(i + 1).trim().replace(/^"|"$/g, ''); });
  const nums = String(h || '').match(/(?:^|,)\s*(s-maxage|max-age)\s*=\s*(\d+)/gi) || [];
  for (const x of nums) { const m = x.match(/(s-maxage|max-age)\s*=\s*(\d+)/i); if (m) out[m[1].toLowerCase()] = m[2]; }
  return out;
}
function isIframeEmbeddable(headers) {
  const xfo = String(headers['x-frame-options'] || '').toLowerCase();
  if (xfo.includes('deny')) return false;
  const csp = String(headers['content-security-policy'] || '').toLowerCase();
  const m = csp.match(/frame-ancestors\s+([^;]+)/);
  if (m) { const v = m[1].trim(); if (v === "'none'" || v === "'self'") return false; }
  return true;
}

export async function probeUrl(rawUrl, options = {}) {
  const pageType = ['website', 'landing', 'game', 'tool'].includes(options.pageType) ? options.pageType : 'website';
  const doc = await fetchDocument(rawUrl, options);
  if (doc.error) return { ok: false, error: doc.error, message: doc.message || '', url: doc.url || rawUrl };
  const finalUrl = doc.finalUrl;
  const origin = (() => { try { return new URL(finalUrl).origin; } catch (e) { return ''; } })();
  const htmlInfo = extractHtml(doc.html, finalUrl);
  const docUrlObj = (() => { try { return new URL(finalUrl); } catch (e) { return null; } })();
  const path = docUrlObj ? docUrlObj.pathname + docUrlObj.search : '/';
  const headers = doc.headers || {};
  const cache = parseCacheControl(headers['cache-control'] || '');
  const sMaxAge = Number(cache['s-maxage'] ?? cache['max-age'] ?? 0) || 0;
  // 压缩判定：Cloudflare Workers 的 fetch 会自动解压并移除 content-encoding 头，此时观测不到编码方式，
  // 不能默认判为「未压缩」（否则几乎所有站点都会误报 R-PERF-006）。只在确有证据时给 true/false，其余留 undefined（未测）。
  const ceHeader = String(headers['content-encoding'] || '').toLowerCase();
  let compressed;
  if (ceHeader) compressed = /gzip|br|deflate|zstd/.test(ceHeader);
  else if (headers['content-length'] && doc.bytes > 0) compressed = doc.bytes < Number(headers['content-length']) * 0.95;
  const xRobots = String(headers['x-robots-tag'] || '').toLowerCase();
  const noindex = /noindex/.test(htmlInfo.robots) || /noindex/.test(xRobots);

  // robots + sitemap (single-page probes keep network use bounded). Site scans pass cached siteMeta.
  let robots = { groups: [], sitemaps: [], star: null, disallowAll: false };
  let robotsStatus = 0;
  let sitemapStatus = 0; let sitemapInfo = { isIndex: false, urls: [], sitemaps: [] }; let sitemapUrl = '';
  let sitemapCrossHost = 0; let sitemapDisallowed = 0; let sitemapLastmodCount = 0;
  let sitemapSampled = 0; let sitemapDead = 0; let sitemap3xx = 0;
  let sitemapIsIndex = false; let sitemapExpanded = true; let sitemapUrlCount = 0;
  let probedSitemapLocs = [];
  if (options.siteMeta) {
    const sm = options.siteMeta;
    robotsStatus = sm.robotsStatus ?? 0;
    sitemapStatus = sm.sitemapStatus ?? 0;
    sitemapCrossHost = sm.sitemapCrossHost ?? 0;
    sitemapDisallowed = sm.sitemapDisallowed ?? 0;
    sitemapLastmodCount = sm.sitemapLastmodCount ?? 0;
    sitemapSampled = sm.sitemapSampled ?? 0; sitemapDead = sm.sitemapDead ?? 0; sitemap3xx = sm.sitemap3xx ?? 0;
    sitemapIsIndex = !!sm.sitemapIsIndex; sitemapExpanded = sm.sitemapExpanded !== false;
    sitemapUrlCount = sm.sitemapUrlCount ?? 0;
  } else {
    if (origin) {
      try { const r = await fetchWithTimeout(origin + '/robots.txt', { method: 'GET', redirect: 'follow' }, Math.min(Number(options.timeoutMs) || 12000, 12000)); robotsStatus = r.status; if (r.ok) robots = parseRobots(await r.text()); } catch (e) { robotsStatus = 0; }
    }
    const sitemapCandidates = [...(robots.sitemaps || []).map((s) => { try { return new URL(s, origin).href; } catch (e) { return ''; } }).filter(Boolean), origin + '/sitemap.xml'];
    for (const cand of sitemapCandidates) {
      try { const u = new URL(cand); if (u.origin !== origin) continue; } catch (e) { continue; }
      try {
        const r = await fetchWithTimeout(cand, { method: 'GET', redirect: 'follow' }, Math.min(Number(options.timeoutMs) || 12000, 12000));
        sitemapStatus = r.status; sitemapUrl = cand;
        if (r.ok) { const txt = await r.text(); sitemapInfo = parseSitemap(txt); break; }
      } catch (e) { sitemapStatus = 0; }
    }
    const allLocs = sitemapInfo.isIndex ? sitemapInfo.sitemaps.map((x) => x.loc) : sitemapInfo.urls.map((x) => x.loc);
    for (const loc of allLocs) { try { if (new URL(loc, origin).hostname !== new URL(finalUrl).hostname) sitemapCrossHost += 1; } catch (e) {} }
    sitemapDisallowed = allLocs.filter((loc) => isDisallowedByRobots(robots, loc)).length;
    const allUrls = sitemapInfo.urls || [];
    probedSitemapLocs = allUrls.map((x) => x.loc);
    sitemapLastmodCount = allUrls.filter((x) => x.lastmod).length;
    sitemapIsIndex = sitemapInfo.isIndex; sitemapExpanded = !sitemapInfo.isIndex; sitemapUrlCount = allUrls.length;
    if (options.sampleSitemap && allUrls.length) {
      const sample = allUrls.slice(0, Math.max(1, Math.min(Number(options.sampleSize) || 5, 8)));
      for (const entry of sample) {
        const loc = normalizeHttpUrl(entry.loc, finalUrl); if (!loc || !isPublicUrl(loc).ok) continue;
        sitemapSampled += 1;
        try {
          const r = await fetchWithTimeout(loc, { method: 'GET', redirect: 'manual' }, 8000);
          if (r.status >= 300 && r.status < 400) sitemap3xx += 1;
          if (r.status >= 400) sitemapDead += 1;
          try { if (r.body) await r.body.cancel(); } catch (e) {}
        } catch (e) { sitemapDead += 1; }
      }
    }
  }

  // ---- 2027-01-02 additions: GEO signals + sitemap membership + sampled internal broken links ----
  const stripU = (u) => String(u || '').split('#')[0].split('?')[0].replace(/\/$/, '');
  let inSitemap;
  if (!options.siteMeta && probedSitemapLocs.length) {
    const target = stripU(finalUrl);
    inSitemap = probedSitemapLocs.some((loc) => { try { return stripU(new URL(loc, finalUrl).href) === target; } catch (e) { return false; } });
  }
  const AI_BOTS = ['gptbot', 'claudebot', 'google-extended', 'perplexitybot', 'ccbot', 'bytespider', 'applebot-extended', 'oai-searchbot'];
  let aiBotsBlocked = 0;
  for (const g of (robots.groups || [])) {
    const hits = g.uas.filter((ua) => AI_BOTS.includes(ua));
    if (hits.length && g.rules.some((r) => r.type === 'disallow' && r.path === '/')) aiBotsBlocked += hits.length;
  }
  let llmsChecked = false; let llmsStatus = 0;
  let brokenInternalLinks;
  if (!options.siteMeta && origin) {
    llmsChecked = true;
    try { const r = await fetchWithTimeout(origin + '/llms.txt', { method: 'GET', redirect: 'follow' }, 8000); llmsStatus = r.status; try { if (r.body) await r.body.cancel(); } catch (e) {} } catch (e) { llmsStatus = 0; }
    const candidates = (htmlInfo.internalLinks || []).filter((u) => stripU(u) !== stripU(finalUrl)).slice(0, 5);
    if (candidates.length) {
      brokenInternalLinks = 0;
      const results = await Promise.all(candidates.map(async (loc) => {
        if (!isPublicUrl(loc).ok) return 200;
        try { const r = await fetchWithTimeout(loc, { method: 'HEAD', redirect: 'follow' }, 5000); try { if (r.body) await r.body.cancel(); } catch (e) {} return r.status; } catch (e) { return 0; }
      }));
      for (const st of results) if (st === 404 || st === 410 || st >= 500) brokenInternalLinks += 1;
    }
  }
  const tLengths = titleLengths(htmlInfo.title);
  const langL = String(htmlInfo.langAttr || '').toLowerCase();
  const isCjk = (langL.startsWith('zh') || langL.startsWith('ja') || langL.startsWith('ko')) || countCjk(htmlInfo.title + htmlInfo.description + htmlInfo.stripped.slice(0, 3000)) > Math.max(20, (htmlInfo.title + htmlInfo.description + htmlInfo.stripped.slice(0, 3000)).length * 0.15);
  const lang = isCjk ? 'cjk' : 'latin';
  const host = new URL(finalUrl).hostname.toLowerCase();
  const tempFreeHost = TEMP_FREE_HOSTS.some((suffix) => host === suffix || host.endsWith('.' + suffix));
  const normalizedTitle = htmlInfo.title.toLowerCase().replace(/[\s\-_|·—–]+/g, '');
  const normalizedHost = host.replace(/^www\./, '').split('.')[0].replace(/[\s\-_]/g, '');
  const titleDomainCollision = !!normalizedTitle && !!normalizedHost && normalizedTitle === normalizedHost;
  const singleFileMaxMB = Math.round(((doc.bytes || 0) / 1048576) * 100) / 100;
  const mixedContent = htmlInfo.mixedContent;
  const allHttps = finalUrl.startsWith('https://') && mixedContent === 0;
  const loginGate = /<input[^>]+type\s*=\s*["']password["']/i.test(doc.html) || /(sign in to continue|log in to continue|请先登录|登录后查看|付费后查看|subscribe to read)/i.test(htmlInfo.stripped.slice(0, 3000));
  const englishCopy = /[A-Za-z]/.test(htmlInfo.stripped.slice(0, 5000));

  const metrics = {
    meta: { url: normalizeHttpUrl(rawUrl), finalUrl, pageType, lang, scannedAt: new Date().toISOString(), tier: 'T0', engine: 'server-static', renderMode: htmlInfo.spa.likely ? 'unrendered' : 'static', spa: htmlInfo.spa },
    http: {
      status: doc.status, redirectHops: doc.redirectHops, ttfbMs: doc.ttfbMs,
      singleFileMaxMB, externalRequests: htmlInfo.externalRequests,
    },
    content: {
      soft404: htmlInfo.soft404,
      titleLenCjk: tLengths.cjk, titleLenLatin: tLengths.latin, descriptionLen: htmlInfo.description.length,
      canonicalPresent: !!htmlInfo.canonical, canonicalSelf: htmlInfo.canonicalSelf, canonicalSameOrigin: htmlInfo.canonicalSameOrigin,
      noindex, h1Count: htmlInfo.h1Count,
      jsonLdCount: htmlInfo.jsonLdCount, jsonLdParseErrors: htmlInfo.jsonLdParseErrors,
      hydrationShell: htmlInfo.hydrationShell, mixedContent,
      imagesTotal: htmlInfo.imagesTotal, imagesMissingAlt: htmlInfo.imagesMissingAlt,
      wordsCjk: htmlInfo.wordsCjk, wordsLatin: htmlInfo.wordsLatin,
      hreflangCount: htmlInfo.hreflangCount, hreflangInvalid: htmlInfo.hreflangInvalid, hreflangSelf: htmlInfo.hreflangSelf,
      jsonLdSchemaIssues: htmlInfo.jsonLdSchemaIssues, imagesUnsized: htmlInfo.imagesUnsized,
      metaRefresh: htmlInfo.metaRefresh, langEmpty: htmlInfo.langEmpty, headBlockingAssets: htmlInfo.headBlockingAssets,
      inSitemap, brokenInternalLinks,
    },
    geo: { llmsChecked, llmsStatus, aiBotsBlocked },
    seo: {
      robotsStatus, sitemapStatus, robotsDisallowAll: options.siteMeta ? !!options.siteMeta.robotsDisallowAll : robots.disallowAll,
      sitemapDisallowed, sitemapIsIndex, sitemapExpanded,
      sitemapCrossHost, sitemap3xx, sitemapSampled, sitemapDead,
      sitemapUrlCount, sitemapLastmodCount,
    },
    stability: { consecutiveFailures: options.consecutiveFailures || 0, tempFreeHost, titleDomainCollision },
    perf: { assetSMaxAgeSec: sMaxAge, assetsCompressed: compressed },
    gdir: { isPortalPage: !!options.isPortalPage, iframeEmbeddable: isIframeEmbeddable(headers), allHttps, loginGate, englishCopy },
  };

  const report = evaluate(metrics, RULES_DOC, THRESHOLDS_DOC, { mode: 'single', deviceTier: 'T0', overrides: options.overrides || {} });
  // Add non-rule summary info (not sent to rule engine)
  const extra = {
    title: htmlInfo.title,
    description: htmlInfo.description,
    robots: htmlInfo.robots || '',
    noindex: /noindex/i.test(htmlInfo.robots || '') || /noindex/i.test(headers['x-robots-tag'] || ''),
    lang: htmlInfo.langAttr || '',
    h1Count: htmlInfo.h1Count,
    descriptionLen: htmlInfo.description.length,
    canonical: htmlInfo.canonical,
    sitemapUrl,
    robotsSitemaps: robots.sitemaps.length,
    htmlBytes: doc.bytes,
    internalLinks: htmlInfo.internalLinks,
    finalHost: host,
    initialHost: doc.initialHost,
    redirectHistory: doc.redirectHistory,
    headers: { 'content-type': doc.contentType, 'content-encoding': headers['content-encoding'] || '', 'cache-control': headers['cache-control'] || '', 'x-frame-options': headers['x-frame-options'] || '' },
    render: {
      mode: htmlInfo.spa.likely ? 'unrendered' : 'static',
      spa: htmlInfo.spa,
      note: htmlInfo.spa.likely ? '疑似 SPA/客户端渲染空壳：本次只做静态检查，未执行 JS，不代表页面最终渲染结果。' : '本次只做静态检查，未执行 JS。',
    },
  };
  return { ok: true, url: metrics.meta.url, finalUrl, status: doc.status, metrics, report, extra };
}

// ---------- site discovery helpers ----------
export async function discoverSiteUrls(startUrl, options = {}) {
  const start = normalizeHttpUrl(startUrl);
  if (!start) return { error: 'invalid_url', urls: [] };
  const startObj = new URL(start);
  const baseHost = startObj.hostname.toLowerCase();
  const includeSubs = !!options.includeSubdomains;
  const maxPages = Math.max(1, Math.min(Number(options.maxPages) || 50, 50000));
  const maxDepth = Math.max(0, Math.min(Number(options.maxDepth ?? 3), 10));
  const mode = ['auto', 'sitemap', 'crawl'].includes(options.mode) ? options.mode : 'auto';
  const skipQuery = options.skipQuery !== false;
  const includePatterns = (options.include || []).filter(Boolean).map(String);
  const excludePatterns = (options.exclude || []).filter(Boolean).map(String);
  const urls = []; const seen = new Set(); const stats = { sitemapUrlCount: 0, sitemapLastmodCount: 0, sitemapFiles: 0, source: 'crawl', truncated: false };
  function hostAllowed(host) { host = host.toLowerCase(); return includeSubs ? (host === baseHost || host.endsWith('.' + baseHost)) : host === baseHost; }
  function wildcardMatch(pattern, value) {
    const re = new RegExp('^' + String(pattern).replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*') + '$');
    return re.test(value);
  }
  function allowed(u) {
    if (!u || !/^https?:$/.test(u.protocol)) return false;
    if (!hostAllowed(u.hostname)) return false;
    if (skipQuery && u.search) return false;
    if (u.pathname.match(/\.(?:jpg|jpeg|png|gif|svg|webp|ico|pdf|zip|rar|7z|mp4|mp3|avi|mov|css|js|json|xml|txt|woff2?|ttf|eot)$/i)) return false;
    const path = u.pathname + u.search;
    if (includePatterns.length && !includePatterns.some((p) => wildcardMatch(p, path))) return false;
    if (excludePatterns.length && excludePatterns.some((p) => wildcardMatch(p, path))) return false;
    return true;
  }
  function add(raw, depth) {
    let u; try { u = new URL(raw, start); } catch (e) { return false; }
    u.hash = ''; const loc = u.href;
    if (!allowed(u)) return false;
    if (seen.has(loc)) return false;
    if (urls.length >= maxPages) { stats.truncated = true; return false; }
    seen.add(loc); urls.push({ loc, depth, from: 'discover' }); return true;
  }
  add(start, 0);
  // robots.txt
  let robots = { groups: [], sitemaps: [], star: null, disallowAll: false };
  let robotsStatus = 0;
  try {
    const r = await fetchWithTimeout(startObj.origin + '/robots.txt', { method: 'GET', redirect: 'follow' }, 10000);
    robotsStatus = r.status;
    if (r.ok) robots = parseRobots(await r.text());
  } catch (e) {}
  let sitemapStatus = 0; let sitemapIsIndex = false; let sitemapUrlCount = 0;
  // sitemap discovery (sitemapindex depth <= 2)
  const sitemapStats = { total: 0, withLastmod: 0, files: 0, crossHost: 0, disallowed: 0 };
  if (mode !== 'crawl') {
    const candidates = [...(robots.sitemaps || []).map((s) => { try { return new URL(s, startObj.origin).href; } catch (e) { return ''; } }).filter(Boolean), startObj.origin + '/sitemap.xml'];
    const visitedSm = new Set(); const queue = candidates.map((loc) => ({ loc, depth: 0 }));
    while (queue.length && sitemapStats.files < 8 && urls.length < maxPages) {
      const item = queue.shift(); if (!item || visitedSm.has(item.loc) || item.depth > 2) continue; visitedSm.add(item.loc);
      let u; try { u = new URL(item.loc); } catch (e) { continue; }
      if (!isPublicUrl(u.href).ok || (u.hostname !== startObj.hostname && !includeSubs)) continue;
      try {
        const r = await fetchWithTimeout(u.href, { method: 'GET', redirect: 'follow' }, 12000);
        if (sitemapStatus === 0) sitemapStatus = r.status;
        if (!r.ok) continue;
        sitemapStats.files += 1;
        const parsed = parseSitemap(await r.text());
        if (parsed.isIndex) { sitemapIsIndex = true; for (const sm of parsed.sitemaps) { let child; try { child = new URL(sm.loc, u.href).href; } catch (e) { continue; } if (!visitedSm.has(child)) queue.push({ loc: child, depth: item.depth + 1 }); } }
        else {
          sitemapUrlCount += parsed.urls.length;
          for (const entry of parsed.urls) {
            let eu; try { eu = new URL(entry.loc, u.href); } catch (e) { continue; }
            sitemapStats.total += 1;
            if (entry.lastmod) sitemapStats.withLastmod += 1;
            if (eu.hostname !== baseHost) sitemapStats.crossHost += 1;
            if (isDisallowedByRobots(robots, eu.href)) sitemapStats.disallowed += 1;
            add(eu.href, 1);
          }
        }
      } catch (e) {}
      if (urls.length >= maxPages) { stats.truncated = true; break; }
    }
    if (urls.length > 1 || mode === 'sitemap') stats.source = 'sitemap';
    stats.sitemapFiles = sitemapStats.files;
  }
  // Discover via same-host links (BFS) when crawl mode, or no sitemap found, or still room and depth requested
  const needCrawl = mode === 'crawl' || (mode === 'auto' && urls.length < Math.min(maxPages, 200));
  if (needCrawl && maxDepth > 0 && urls.length < maxPages) {
    // BFS layers: fetch each discovered page up to budget and collect links; bounded by maxPages and maxDepth
    let cursor = 0;
    while (cursor < urls.length && urls.length < maxPages) {
      const item = urls[cursor++];
      if (item.depth >= maxDepth) continue;
      // Skip sitemap entries for crawling links? crawl them at depth 1 too if budget allows (they may expose more)
      let doc;
      try { doc = await fetchDocument(item.loc, { timeoutMs: 12000 }); } catch (e) { doc = null; }
      if (!doc || doc.error || !/html/i.test(doc.contentType || '')) continue;
      const info = extractHtml(doc.html, doc.finalUrl || item.loc);
      for (const link of info.internalLinks) {
        add(link, Math.min(item.depth + 1, maxDepth));
        if (urls.length >= maxPages) { stats.truncated = true; break; }
      }
    }
  }
  stats.sitemapUrlCount = sitemapStats.total; stats.sitemapLastmodCount = sitemapStats.withLastmod;
  stats.sitemapCrossHost = sitemapStats.crossHost; stats.sitemapDisallowed = sitemapStats.disallowed;
  stats.robotsDisallowAll = robots.disallowAll;
  const siteMeta = {
    robotsStatus, sitemapStatus, robotsDisallowAll: robots.disallowAll,
    sitemapDisallowed: sitemapStats.disallowed, sitemapIsIndex,
    sitemapExpanded: !sitemapIsIndex, sitemapCrossHost: sitemapStats.crossHost,
    sitemap3xx: 0, sitemapSampled: 0, sitemapDead: 0,
    sitemapUrlCount: sitemapStats.total || sitemapUrlCount, sitemapLastmodCount: sitemapStats.withLastmod,
  };
  return { urls, stats, siteMeta, truncated: stats.truncated, maxPages };
}

export { RULES_DOC, THRESHOLDS_DOC, RULES_VERSION };
