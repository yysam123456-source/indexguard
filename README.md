# IndexGuard Lite · 页面索引体检

> 在任意网页右下角一键体检：**56 条普适规则 · 43 项可调阈值 · A–D 评分 · 门户准入预检（G-DIR）**，全程在浏览器本地完成，不上传页面内容。

[![GreasyFork](https://img.shields.io/badge/GreasyFork-IndexGuard%20Lite-ff6b35)](https://greasyfork.org/en/scripts/613776)
[![OpenUserJS](https://img.shields.io/badge/OpenUserJS-IndexGuard%20Lite-1f6feb)](https://openuserjs.org/scripts/IndexGuard/IndexGuard_Lite_·_页面索引体检)
[![Version](https://img.shields.io/badge/version-1.3.0-blue)](https://github.com/yysam123456-source/indexguard)
[![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)](https://github.com/yysam123456-source/indexguard)
[![Userscript](https://img.shields.io/badge/userscript-Tampermonkey%20%2F%20ScriptCat-orange)](https://greasyfork.org/en/scripts/613776)
[![Launched on Fazier](https://fazier.com/api/v1//public/badges/launch_badges.svg?badge_type=launched&theme=light)](https://fazier.com/)

## 安装

1. 先装一个用户脚本管理器：Tampermonkey（篡改猴）、Violentmonkey 或 ScriptCat（脚本猫）。
2. 打开任一安装链接，在安装页点「安装」：

| 通道 | 链接 |
|---|---|
| **GreasyFork（最大脚本商店）** | https://update.greasyfork.org/scripts/613776/IndexGuard%20Lite%20%C2%B7%20%E9%A1%B5%E9%9D%A2%E7%B4%A2%E5%BC%95%E4%BD%93%E6%A3%80.user.js |
| GreasyFork 脚本页 | https://greasyfork.org/zh-CN/scripts/613776-indexguard-lite-%E9%A1%B5%E9%9D%A2%E7%B4%A2%E5%BC%95%E4%BD%93%E6%A3%80 |
| **OpenUserJS（备用）** | https://openuserjs.org/install/IndexGuard/IndexGuard_Lite_%C2%B7_%E9%A1%B5%E9%9D%A2%E7%B4%A2%E5%BC%95%E4%BD%93%E6%A3%80.user.js |
| OpenUserJS 脚本页 | https://openuserjs.org/scripts/IndexGuard/IndexGuard_Lite_·_页面索引体检 |
| jsDelivr 备用 | https://cdn.jsdelivr.net/gh/yysam123456-source/indexguard@main/indexguard-lite.user.js |
| GitHub 源码 | https://github.com/yysam123456-source/indexguard/blob/main/indexguard-lite.user.js |

3. 打开任意网页 → 点右下角 IndexGuard 浮标 → 「开始扫描」。

## 给谁用

- **独立开发者 / 建站者 / vibe-coder**：用 AI 或模板生成的页面，上线前 30 秒自查有没有低级硬伤。
- **站长 / 内容运营**：URL 是否会被索引、标题描述是否规范、robots / sitemap 有没有写反。
- **前端 / 外包建站**：交付给甲方前过一遍清单，不用打开 DevTools 逐项翻。
- **SEO / 增长**：把「感觉有问题」变成有规则编号、有严重级别、有证据的问题列表。
- **目录站 / 聚合站审核员**：投稿收录前做一次快速体检（G-DIR 三态：ADMIT / REVIEW / REJECT）。

## 能查出什么（56 条普适规则）

- **索引基础**：HTTP 状态与跳转、canonical 是否自指、robots meta、标题与描述长度（按语言阈值）、H1、图片 alt
- **站点级**：robots.txt 是否 Disallow 全站、是否挡住 sitemap 里的 URL、sitemap 跨站 / 3xx / 死链 / lastmod、robots 与 sitemap 状态
- **结构化数据**：JSON-LD 是否存在、是否可解析、关键字段是否齐全
- **内容质量**：薄页（正文词数）、站内重复标题、标题与域名撞名、点击深度
- **性能与安全**：TTFB、压缩、缓存头、单文件体积、混合内容（HTTPS 下引用 http 资源）
- **门户准入（G-DIR）**：10 条准入项，输出 ADMIT / REVIEW / REJECT，人工项显式标注「需人工复核」

### 可核验的报告，而不是只有结论

每条问题都包含：**实测值、判定条件、当前阈值、修复建议、复测方法**；面板分为「问题 / 通过 / 未测 / 阈值 / 报告」五页，G-DIR 准入逐项可见。支持导出 HTML、Markdown、JSON 报告，并对同一 URL 做前后两次扫描对比。

> Lite 口径：单页快检，本地运行，不包含批量站点扫描等重型能力。

## 43 项阈值可调

所有阈值默认给出值，也可以在面板里手填覆盖、单项或全部恢复默认、导入导出配置。改完阈值会按新口径**就地重算**，不需要重新扫描；配置仅保存在本机浏览器。有公开标准的项会标明 `grade=standard`，经验值标明可调。

## 隐私

- 所有探针在当前浏览器标签页内运行，页面内容与报告只在本地内存处理，不上传服务器。
- 无账号、无登录、无埋点；扫描结果可导出 HTML / Markdown / JSON 报告，阈值配置和上次扫描摘要仅保存在本机浏览器。

## 关于 IndexGuard

IndexGuard 是一套「网站上架前体检 / 普适性索引监控」规则引擎，规则全部为通用判据，可配置阈值，不绑定任何特定站点。Lite 版本聚焦**单页、本地、无账号、无上传**：把规则证据、阈值调节和可读报告直接交给用户，不在检查流程里放升级提示或跨产品推销。

- 项目主页 / 反馈：https://tcnhnahz8w8j.doubao.link/app/app_17mxbyp5w2s

## English

**IndexGuard Lite** is a userscript that runs a 56-rule, on-page index & technical SEO check on any web page: title/meta/H1/canonical/robots, sitemap & dead-link sampling, JSON-LD, mixed content, TTFB/caching, and a directory-submission admission verdict (ADMIT / REVIEW / REJECT). 43 thresholds are editable; every finding shows measured values, the rule condition, a fix checklist and a verification step. Export HTML, Markdown or JSON reports. Everything runs locally in your browser — no account, no upload, no tracking. Install via GreasyFork or OpenUserJS with Tampermonkey, Violentmonkey or ScriptCat.

- GreasyFork: https://greasyfork.org/en/scripts/613776
- OpenUserJS: https://openuserjs.org/scripts/IndexGuard/IndexGuard_Lite_·_页面索引体检

## License

MIT
