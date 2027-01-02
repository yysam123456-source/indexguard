#!/usr/bin/env node
// Minimal IndexGuard MCP server (stdio, JSON-RPC lines).
// Configure in Claude/Cursor MCP settings:
//   command: node, args: ["/abs/path/scripts/indexguard-mcp.mjs"], env: { "INDEXGUARD_API_KEY": "ig_..." }
import readline from 'node:readline';
const base = (process.env.INDEXGUARD_BASE_URL || 'https://indexguard.craftisle.com').replace(/\/+$/, '');
const key = process.env.INDEXGUARD_API_KEY || '';
async function api(path, method = 'GET', body) {
  if (!key) throw new Error('INDEXGUARD_API_KEY is required');
  const res = await fetch(base + path, { method, headers: { authorization: 'Bearer ' + key, ...(body ? { 'content-type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const data = await res.json().catch(() => null);
  if (!res.ok || !data || data.ok === false) throw new Error((data && (data.error || data.message)) || `HTTP ${res.status}`);
  return data;
}
const tools = [
  { name: 'indexguard_scan', description: 'Audit one page for indexability, SEO, accessibility, performance and GEO issues. Returns score, grade and issue list.', inputSchema: { type: 'object', properties: { url: { type: 'string' }, pageType: { type: 'string', enum: ['website', 'landing', 'game', 'tool'] } }, required: ['url'] } },
  { name: 'indexguard_site_scan', description: 'Create a queue-backed site scan (free cap 500 pages). Returns a site scan id; poll indexguard_get_report or pass wait=true.', inputSchema: { type: 'object', properties: { url: { type: 'string' }, wait: { type: 'boolean' } }, required: ['url'] } },
  { name: 'indexguard_get_report', description: 'Get a page scan or site scan report by id.', inputSchema: { type: 'object', properties: { id: { type: 'string' }, kind: { type: 'string', enum: ['page', 'site'] } }, required: ['id'] } },
  { name: 'indexguard_alerts', description: 'List recent monitor alerts for the account.', inputSchema: { type: 'object', properties: { limit: { type: 'number' } } } },
];
async function callTool(name, args) {
  args = args || {};
  if (name === 'indexguard_scan') return await api('/v1/web/scan', 'POST', { url: args.url, pageType: args.pageType || 'website' });
  if (name === 'indexguard_site_scan') {
    let d = await api('/v1/web/site-scans', 'POST', { url: args.url });
    let scan = d.siteScan;
    if (args.wait) {
      for (let i = 0; i < 180; i++) {
        if (['done', 'partial', 'failed', 'cancelled'].includes(scan.status)) break;
        await new Promise((r) => setTimeout(r, 2000));
        try { const st = await api(`/v1/web/site-scans/${encodeURIComponent(scan.id)}/step`, 'POST', {}); if (st.siteScan) scan = st.siteScan; } catch (e) {}
        const cur = await api(`/v1/web/site-scans/${encodeURIComponent(scan.id)}`); scan = cur.siteScan || scan;
      }
      return { ok: true, siteScan: scan };
    }
    return d;
  }
  if (name === 'indexguard_get_report') {
    if (args.kind === 'site' || String(args.id || '').startsWith('ss_')) return await api(`/v1/web/site-scans/${encodeURIComponent(args.id)}`);
    return await api(`/v1/web/scans/${encodeURIComponent(args.id)}`);
  }
  if (name === 'indexguard_alerts') return await api(`/v1/web/alerts?limit=${encodeURIComponent(args.limit || 20)}`);
  throw new Error('unknown_tool: ' + name);
}
function send(msg) { process.stdout.write(JSON.stringify(msg) + '\n'); }
const rl = readline.createInterface({ input: process.stdin });
rl.on('line', async (line) => {
  if (!line.trim()) return;
  let msg; try { msg = JSON.parse(line); } catch (e) { return; }
  const { id, method, params } = msg;
  if (id === undefined || id === null) return; // notification
  try {
    if (method === 'initialize') {
      send({ jsonrpc: '2.0', id, result: { protocolVersion: (params && params.protocolVersion) || '2024-11-05', capabilities: { tools: {} }, serverInfo: { name: 'indexguard', version: '1.9.1' } } });
    } else if (method === 'tools/list') {
      send({ jsonrpc: '2.0', id, result: { tools } });
    } else if (method === 'tools/call') {
      try { const out = await callTool(params.name, params.arguments); send({ jsonrpc: '2.0', id, result: { content: [{ type: 'text', text: JSON.stringify(out) }] } }); }
      catch (e) { send({ jsonrpc: '2.0', id, result: { isError: true, content: [{ type: 'text', text: String(e.message || e) }] } }); }
    } else if (method === 'ping') {
      send({ jsonrpc: '2.0', id, result: {} });
    } else {
      send({ jsonrpc: '2.0', id, error: { code: -32601, message: 'Method not found' } });
    }
  } catch (e) {
    send({ jsonrpc: '2.0', id, error: { code: -32603, message: String(e.message || e) } });
  }
});
