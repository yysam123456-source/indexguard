import fs from 'node:fs';
import path from 'node:path';
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const html = fs.readFileSync(path.join(root, 'web/index.html'), 'utf8');
const out = `// AUTO-GENERATED from web/index.html by scripts/build-web.mjs\nexport const WEB_HTML = ${JSON.stringify(html)};\n`;
fs.writeFileSync(path.join(root, 'telemetry/src/web-app.mjs'), out);
console.log('wrote telemetry/src/web-app.mjs', out.length, 'bytes');
