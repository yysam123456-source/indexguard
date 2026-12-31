# IndexGuard 商业化路线与产品形态矩阵（2026-12-31）

## 1. 当前基线

- 核心：`indexguard-lite.user.js` v1.6.0，单文件、本地优先、无账号。
- 规则：56 条普适规则、43 项可调阈值、G-DIR 准入预检、A–D 评分、HTML/Markdown/JSON 报告。
- 油猴版商业化状态：许可证、套餐与授权校验代码保留在核心中，但通过 `LITE_COMMERCIAL_UI = false` **隐藏许可证卡片、套餐标签与升级入口**，当前对外保持纯免费工具形态。
- 当前线上：GitHub Release / GreasyFork / GitHub Pages 已发 v1.4.0；v1.6.0（隐藏商业化 UI + 核心 API）本地就绪待发布；OpenUserJS 仍为 v1.2.0，等 429 限流解除。
- 桌面端：`products/desktop` v0.2.0，M3 功能已完成并本地验收通过；**无在线自助结账、无云端工作台**。

## 2. 产品形态矩阵

| 形态 | 定位 | 当前状态 | 基础功能 |
|---|---|---|---|
| Community Userscript | 免费获客 / 单页快检 | v1.6.0 本地就绪（待发布） | 56 规则、43 阈值、报告、G-DIR、匿名统计可选；商业化入口隐藏 |
| Pro Chrome Extension | 付费主力 / 浏览器内工作流 | **基础壳已建立** | 复用同一核心，加载即注入，单页扫描完整可用；商店上架待做 |
| Studio Desktop | 高阶本地版 / 站点级扫描入口 | **M3 已完成，本地验收通过** | 单页审计 + 批量 URL、站点发现、站点级规则聚合、历史对比、定时巡检、HTML/MD/JSON/PDF 报告 |
| Team Cloud | 团队协作 / 定时监控 / 批量任务 | 待建设 | 账号、项目、站点、云端报告、团队共享与告警 |
| Enterprise / API | 私有化与接口调用 | 待建设 | 私有部署、API Key、审计日志、SLA |

## 3. 分层与收费边界（假设，待真实用户验证）

| 层 | 内容 | 商业模式 |
|---|---|---|
| Free / Community | 单页本地体检、56 规则、43 阈值、基础报告 | 免费，承担获客与验证 |
| Pro | 桌面端批量 URL、整站爬取、站点级规则、PDF 报告、历史快照对比、定时巡检；Chrome 扩展 | 订阅或买断 |
| Team | 多项目、定时扫描、团队共享、告警、云端报告 | 按席位/站点订阅 |
| Enterprise | 私有部署、API、审计日志、定制规则包 | 年费/合同 |

原则：免费层保持完整可用，不把单页核心能力锁进付费；付费买的是**规模、自动化、协作、留存与交付格式**，不是“解除扫描次数限制”。油猴版当前不展示任何商业化入口。

## 4. 里程碑

### M0 · Lite/MVP 收口（当前基线）
- 保持 v1.6.0 单页核心稳定
- 完成 OpenUserJS 渠道更新（限流解除后）
- 保持 56 规则 / 43 阈值 / 六页 UI / 三种报告不回归

### M1 · 多形态基础打通（已落代码）
- Chrome MV3 扩展基础壳：`products/chrome-extension/`
- Electron 桌面基础壳：`products/desktop/`
- 单一核心构建脚本：`scripts/build-products.mjs`
- 三者共用 `indexguard-lite.user.js`，不维护两套规则

### M2 · 商业化底座（代码已落，v1.6.0，对外隐藏）
- 统一授权码 / 套餐 / 功能开关：`IG1-XXXX-...` 授权码 + Pro / Team / Enterprise 套餐目录
- Cloudflare Worker：`/license/plans`、`/license/verify`、`/admin/license/issue`、`/admin/license/revoke`，D1 `licenses` 表仅存 key hash、plan、有效期与吊销状态
- 客户端：许可证卡片、激活 / 更新 / 解除入口、本机持久化（当前通过 `LITE_COMMERCIAL_UI = false` 对油猴版隐藏）
- 定价页 + 升级入口：`docs/index.html#pricing` 中英双语，标注 early access / planned，不自称已开放自助结账
- 匿名统计与商业化数据分开：许可证校验只发送授权码，不上报页面内容或匿名统计字段

### M3 · Pro 付费功能（桌面端已完成，本地验收通过）
- [x] 批量 URL 扫描（串行队列，单次上限 50 URL）
- [x] 站点级 sitemap / robots 发现与同站链接 BFS 回退
- [x] 站点级规则聚合（R-SEO-021 ~ R-SEO-025，普适规则）
- [x] 站点级 5 项阈值可手填覆盖、留空用默认、非法值明确报错、恢复默认与本地持久化
- [x] 历史快照对比（`history.json` 生成 delta：fixed / added / score 变化）
- [x] 定时巡检（5–10080 分钟间隔，本地应用内常驻调度，立即运行、自动 tick、任务删除、重启恢复）
- [x] HTML / Markdown / JSON / PDF 报告导出（默认目录 `userData/reports`，可用 `INDEXGUARD_REPORT_DIR` 覆盖）
- [x] 桌面端界面与 IPC 全量验收（`npm run accept` 24/24 通过；`smoke` / `smoke:batch` / `smoke:ui` 同步通过）
- [ ] 品牌报告模板
- [ ] Chrome 扩展商店上架准备
- [ ] 授权 UI 在桌面端重新开放（待商业模式确认）

### M4 · Team / Cloud
- 账号体系、项目与站点
- 云端报告库、成员权限、告警
- 任务队列与配额

### M5 · Enterprise / API
- API Key 与开放接口
- 私有化部署包
- 审计日志与合同交付

## 5. 当前批次落地结果

- `indexguard-lite.user.js` v1.6.0：隐藏商业化 UI，保留授权底座代码；新增 `window.__INDEXGUARD_LITE__` 全局 API（`scan` / `evaluateSite` / `getState` / `openPanel` / `closePanel`）供桌面端与扩展复用。
- `products/desktop/` v0.2.0：新增 `lib/site-crawler.js`、`lib/batch.js`、`lib/scheduler.js`，以及批量 / 站点 / 导出 / 定时巡检 UI 和 IPC；站点级 5 项阈值可配置；新增 `full-acceptance.js`（`npm run accept` 24/24 通过），覆盖核心 API、5 条站点规则逐一命中与阈值覆盖、URL 规范化、sitemap/sitemapindex/BFS、批量去重与部分失败、历史 fixed/added、4 种报告导出、UI 全链路、定时立即运行/自动 tick/删除/重启恢复；`smoke`、`smoke:batch`、`smoke:ui` 全部通过。
- `products/chrome-extension/`：MV3 基础壳，`npm run build:products` 从核心同步 `content.js` 与版本号（当前 1.6.0）。
- `docs/index.html`：落地页已补产品矩阵、中英双语定价区，文案已同步油猴商业化入口隐藏与桌面端 M3 状态。
- 下一步优先级：**v1.6.0 发布与 OpenUserJS 补发 → Chrome 扩展商店上架准备 → 品牌报告模板 → 真实用户付费验证**。

## 6. 边界

- 桌面端定时巡检为本地应用内常驻调度：应用窗口打开期间生效，退出后不执行；云端定时任务尚在 M4 规划中。
- Chrome 扩展当前是基础壳，不是最终商店包；尚未提交商店审核。
- 授权码校验已在油猴核心落地并保留，桌面/扩展随构建复用核心后具备同一底层能力，但当前对外 UI 隐藏，尚未做独立商店打包。
- 规则仍保持普适，不引入特定站点规则；无通用标准的阈值均做成可配置项并给默认值。
- 不接入需要付费的第三方服务；商业化基础设施优先复用 Cloudflare Worker / D1 现有免费额度。
