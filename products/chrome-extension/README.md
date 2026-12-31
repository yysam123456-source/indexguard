# IndexGuard Lite · Chrome / Edge 扩展形态

这是 IndexGuard Lite 的 Chromium MV3 扩展外壳，复用与油猴版完全相同的本地规则引擎和界面：**56 条普适规则 / 43 项可调阈值 / 证据与修复建议 / G-DIR 准入预检 / HTML·Markdown·JSON 报告**。

## 安装（开发者模式）

1. 在仓库根目录执行 `npm run build:products`（同步 `indexguard-lite.user.js` 到 `content.js`）
2. 打开 Chrome / Edge 的 `chrome://extensions` 或 `edge://extensions`
3. 开启「开发者模式」→「加载已解压的扩展程序」→ 选择本目录 `products/chrome-extension`
4. 打开任意网页，点击右下角 IndexGuard 浮标开始扫描

当前离线包默认只做单页本地体检，不包含批量扫描、云端账号或收费能力。

## Install (unpacked, developer mode)

1. From the repo root run `npm run build:products` to sync the canonical userscript into `content.js`
2. Open `chrome://extensions` or `edge://extensions`
3. Enable Developer mode → Load unpacked → select `products/chrome-extension`
4. Open any page and click the IndexGuard bubble at the bottom-right

Privacy: all probes run locally in the content script; no page content is uploaded. Optional anonymous usage stats remain off by default in the Settings tab.
