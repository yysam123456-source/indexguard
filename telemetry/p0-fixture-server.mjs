// Local acceptance fixtures: site fixture (8797) + mock Google GSC API (8798).
// Use http://lvh.me:8797 as public-looking host that resolves to 127.0.0.1 (passes isPublicUrl, not a private literal).
import http from 'node:http';
const BASE = 'http://lvh.me:8797';
const webhooks = [];
let dynamicTitle = null; let dynamicNoindex = false; let dynamicStatus = 200;
const gscCalls = { token: 0, sites: 0, inspect: [] };
function page(title, desc, extra = '') {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${title}</title><meta name="description" content="${desc}"><link rel="canonical" href="${BASE}/"></head><body><h1>${title}</h1><p>${'Useful content for acceptance fixture. '.repeat(20)}</p>${extra}</body></html>`;
}
const spaShell = (title) => `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${title}</title><meta name="description" content="SPA fixture"></head><body><div id="root"></div><script type="module" src="/assets/app.js"></script></body></html>`;
const fixture = http.createServer((req, res) => {
  const u = new URL(req.url, BASE);
  const p = u.pathname;
  if (req.method === 'POST' && p === '/webhook') {
    let body = ''; req.on('data', (c) => body += c); req.on('end', () => { try { webhooks.push(JSON.parse(body)); } catch (e) { webhooks.push({ raw: body }); } res.writeHead(200, { 'content-type': 'application/json' }); res.end('{"ok":true}'); });
    return;
  }
  if (p === '/__webhook') { res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify(webhooks)); return; }
  if (p === '/__reset') { webhooks.length = 0; dynamicTitle = null; dynamicNoindex = false; dynamicStatus = 200; res.writeHead(200); res.end('ok'); return; }
  if (p === '/__set-title') { dynamicTitle = u.searchParams.get('t') || null; dynamicNoindex = u.searchParams.get('noindex') === '1'; dynamicStatus = Number(u.searchParams.get('status') || 200); res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify({ title: dynamicTitle, noindex: dynamicNoindex, status: dynamicStatus })); return; }
  if (p === '/robots.txt') { res.writeHead(200, { 'content-type': 'text/plain' }); res.end(`User-agent: *\nDisallow: /private\nSitemap: ${BASE}/sitemap.xml\n`); return; }
  if (p === '/sitemap.xml') {
    const urls = ['/', '/a', '/b', '/c', '/spa', '/private/blocked', '/image.png', '/a'];
    const xml = `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls.map((x) => `<url><loc>${BASE}${x}</loc></url>`).join('')}</urlset>`;
    res.writeHead(200, { 'content-type': 'application/xml' }); res.end(xml); return;
  }
  if (p === '/image.png') { res.writeHead(200, { 'content-type': 'image/png' }); res.end(Buffer.from([137,80,78,71,13,10,26,10])); return; }
  if (p === '/spa-shell' || p === '/spa' || p === '/spa-hydration-fail' || p === '/spa-csr') { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); res.end(spaShell(p === '/spa-hydration-fail' ? 'Hydration Fail SPA' : 'CSR App')); return; }
  if (p === '/assets/app.js') { res.writeHead(200, { 'content-type': 'application/javascript' }); res.end('window.__APP__=1;'); return; }
  if (p === '/a' || p === '/b' || p === '/c' || p === '/' || p === '/private/blocked') {
    const extra = (p === '/' ? '<a href="/a">A</a> <a href="/b">B</a>' : '') + (p === '/a' && dynamicNoindex ? '<meta name="robots" content="noindex">' : '');
    const title = p === '/a' && dynamicTitle ? dynamicTitle : ('Fixture ' + p);
    const st = p === '/a' && dynamicStatus !== 200 ? dynamicStatus : 200;
    res.writeHead(st, { 'content-type': 'text/html; charset=utf-8' }); res.end(page(title, 'Acceptance fixture page', extra)); return;
  }
  res.writeHead(404, { 'content-type': 'text/html' }); res.end('<title>404</title>not found');
});
// Mock Google OAuth / Search Console API for deterministic local acceptance.
const google = http.createServer((req, res) => {
  const u = new URL(req.url, 'http://127.0.0.1:8798');
  const send = (code, obj) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(obj)); };
  if (u.pathname === '/token' && req.method === 'POST') {
    gscCalls.token += 1;
    let body = ''; req.on('data', (c) => body += c); req.on('end', () => {
      const p = new URLSearchParams(body);
      if (p.get('grant_type') === 'refresh_token') return send(200, { access_token: 'gsc_access_refreshed', expires_in: 3600 });
      if (p.get('code') !== 'test-code') return send(400, { error: 'invalid_grant' });
      send(200, { access_token: 'gsc_access_1', refresh_token: 'gsc_refresh_1', expires_in: 3600, scope: 'https://www.googleapis.com/auth/webmasters.readonly' });
    });
    return;
  }
  if (u.pathname === '/webmasters/v3/sites' && req.method === 'GET') {
    gscCalls.sites += 1;
    return send(200, { siteEntry: [{ siteUrl: BASE + '/', permissionLevel: 'siteOwner' }, { siteUrl: 'http://gsc60.lvh.me:8795/', permissionLevel: 'siteOwner' }] });
  }
  if (u.pathname === '/v1/urlInspection/index:inspect' && req.method === 'POST') {
    let body = ''; req.on('data', (c) => body += c); req.on('end', () => {
      let data = {}; try { data = JSON.parse(body); } catch (e) {}
      const url = data.inspectionUrl || ''; gscCalls.inspect.push(url);
      if (url.includes('/quota-trigger')) return send(429, { error: { message: 'Quota exceeded' } });
      const fail = url.endsWith('/b');
      send(200, { inspectionResult: { indexStatusResult: {
        verdict: fail ? 'FAIL' : 'PASS', coverageState: fail ? 'Crawled - currently not indexed' : 'Submitted and indexed',
        robotsTxtState: 'ALLOWED', indexingState: 'INDEXING_ALLOWED', pageFetchState: 'SUCCESSFUL',
        lastCrawlTime: '2027-01-02T00:00:00Z', googleCanonical: url, userCanonical: url,
      } } });
    });
    return;
  }
  if (u.pathname === '/__calls') return send(200, gscCalls);
  send(404, { error: 'not_found' });
});
// Large fixture: 500 static pages behind a sitemap (for the P0 500-page + cancel/resume smoke).
const LARGE_BASE = 'http://large.lvh.me:8796';
const large = http.createServer((req, res) => {
  const u = new URL(req.url, LARGE_BASE);
  const p = u.pathname;
  if (p === '/robots.txt') { res.writeHead(200, { 'content-type': 'text/plain' }); res.end(`User-agent: *\nAllow: /\nSitemap: ${LARGE_BASE}/sitemap.xml\n`); return; }
  if (p === '/sitemap.xml') {
    const urls = [LARGE_BASE + '/']; for (let i = 1; i <= 499; i += 1) urls.push(LARGE_BASE + '/p/' + i);
    res.writeHead(200, { 'content-type': 'application/xml' }); res.end(`<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls.map((x) => `<url><loc>${x}</loc></url>`).join('')}</urlset>`); return;
  }
  if (p === '/' || /^\/p\/\d+$/.test(p)) {
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
    res.end(page('Large fixture ' + p, '500-page acceptance fixture'));
    return;
  }
  res.writeHead(404, { 'content-type': 'text/html' }); res.end('<title>404</title>not found');
});
fixture.listen(8797, '0.0.0.0', () => console.log('fixture on 8797'));
google.listen(8798, '127.0.0.1', () => console.log('gsc mock on 8798'));
large.listen(8796, '0.0.0.0', () => console.log('large fixture on 8796'));
// GSC 60-page fixture (siteUrl matches the mock Google site list).
const GSC60_BASE = 'http://gsc60.lvh.me:8795';
const gsc60 = http.createServer((req, res) => {
  const u = new URL(req.url, GSC60_BASE); const p = u.pathname;
  if (p === '/robots.txt') { res.writeHead(200, { 'content-type': 'text/plain' }); res.end(`User-agent: *\nAllow: /\nSitemap: ${GSC60_BASE}/sitemap.xml\n`); return; }
  if (p === '/sitemap.xml') { const urls = [GSC60_BASE + '/']; for (let i = 1; i <= 59; i += 1) urls.push(GSC60_BASE + '/p/' + i); res.writeHead(200, { 'content-type': 'application/xml' }); res.end(`<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls.map((x) => `<url><loc>${x}</loc></url>`).join('')}</urlset>`); return; }
  if (p === '/' || /^\/p\/\d+$/.test(p)) { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); res.end(page('GSC60 ' + p, 'GSC 60-page fixture')); return; }
  res.writeHead(404, { 'content-type': 'text/html' }); res.end('not found');
});
gsc60.listen(8795, '0.0.0.0', () => console.log('gsc60 fixture on 8795'));
