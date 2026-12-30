#!/usr/bin/env bash
set -euo pipefail
TOKEN_FILE="${INDEXGUARD_TELEMETRY_TOKEN_FILE:-$HOME/.indexguard-telemetry-token}"
ENDPOINT="${INDEXGUARD_TELEMETRY_STATS_URL:-https://indexguard-telemetry.yysam123456.workers.dev/stats}"
if [ ! -f "$TOKEN_FILE" ]; then
  echo "Token file not found: $TOKEN_FILE" >&2
  exit 1
fi
JSON=$(curl -sS -H "Authorization: Bearer $(cat "$TOKEN_FILE")" "$ENDPOINT")
if [ "${1:-}" = "--raw" ]; then
  printf '%s\n' "$JSON"
  exit 0
fi
STATS_JSON="$JSON" python3 - <<'PY'
import os, json
d = json.loads(os.environ.get('STATS_JSON', '{}'))
if not d.get('ok'):
    print(json.dumps(d, ensure_ascii=False, indent=2))
    raise SystemExit(1)
print('IndexGuard telemetry —', d.get('generatedAt'))
print('\nTotals:')
for k, v in sorted((d.get('totals') or {}).items()):
    print(f'  {k}: {v}')
print('\nDaily (recent):')
rows = d.get('daily') or []
print('  day        scans  ok  fail  opt_in  exports')
for r in rows[:14]:
    print(f"  {r['day']}  {r['scans']:>5}  {r['scan_ok']:>2}  {r['scan_fail']:>4}  {r['opt_ins']:>6}  {r['exports']:>7}")
print('\nTop triggered rules:')
for r in (d.get('topRules') or [])[:20]:
    print(f"  {r['rule_id']}: {r['n']}")
print('\nBreakdown:')
for metric, vals in sorted((d.get('breakdown') or {}).items()):
    print('  ' + metric + ': ' + ', '.join(f"{x['value']}={x['n']}" for x in vals))
PY
