# IndexGuard 商业化路线与产品形态矩阵（2026-12-31）

## 1. 当前基线

- 核心：`indexguard-lite.user.js` v1.5.0，单文件、本地优先、无账号。
- 规则：56 条普适规则、43 项可调阈值、G-DIR 准入预检、A–D 评分、HTML/Markdown/JSON 报告。
- 当前线上：GitHub Release / GreasyFork / GitHub Pages 已发 v1.4.0；v1.5.0（许可证底座）本地就绪待发布；OpenUserJS 仍为 v1.2.0，等 429 限流解除。
- 当前商业化状态：已有可选匿名统计（默认关闭）与**授权码底座**（Worker 许可证校验、套餐目录、脚本设置页激活）；**无在线自助结账、无云端工作台**。

## 2. 产品形态矩阵

| 形态 | 定位 | 当前状态 | 基础功能 |
|---|---|---|---|
| Community Userscript | 免费获客 / 单页快检 | v1.5.0 本地就绪（待发布） | 56 规则、43 阈值、报告、G-DIR、匿名统计可选、许可证激活 |
| Pro Chrome Extension | 付费主力 / 浏览器内工作流 | **基础壳已建立** | 复用同一核心，加载即注入，单页扫描完整可用 |
| Studio Desktop | 高阶本地版 / 站点级扫描入口 | **基础壳已建立** | 输入 URL → 审计窗口 → 自动注入核心，单页扫描可用 |
| Team Cloud | 团队协作 / 定时监控 / 批量任务 | 待建设 | 账号、项目、站点、批量报告、定时任务、团队 |
| Enterprise / API | 私有化与接口调用 | 待建设 | 私有部署、API Key、审计日志、SLA |

## 3. 分层与收费边界（假设，待真实用户验证）

| 层 | 内容 | 商业模式 |
|---|---|---|
| Free / Community | 单页本地体检、56 规则、43 阈值、基础报告 | 免费，承担获客与验证 |
| Pro | Chrome 扩展 / 桌面端、批量 URL、整站爬取、PDF 报告、历史快照对比 | 订阅或买断 |
| Team | 多项目、定时扫描、团队共享、告警、云端报告 | 按席位/站点订阅 |
| Enterprise | 私有部署、API、审计日志、定制规则包 | 年费/合同 |

原则：免费层保持完整可用，不把单页核心能力锁进付费；付费买的是**规模、自动化、协作、留存与交付格式**，不是“解除扫描次数限制”。

## 4. 里程碑

### M0 · Lite/MVP 收口（当前基线）
- 保持 v1.5.0 单页核心稳定
- 完成 OpenUserJS 渠道更新（限流解除后）
- 保持 56 规则 / 43 阈值 / 六页 UI / 三种报告不回归

### M1 · 多形态基础打通（本轮已落代码）
- Chrome MV3 扩展基础壳：`products/chrome-extension/`
- Electron 桌面基础壳：`products/desktop/`
- 单一核心构建脚本：`scripts/build-products.mjs`
- 三者共用 `indexguard-lite.user.js`，不维护两套规则

### M2 · 商业化底座（代码已落，v1.5.0）
- 统一授权码 / 套餐 / 功能开关：`IG1-XXXX-...` 授权码 + Pro / Team / Enterprise 套餐目录
- Cloudflare Worker：`/license/plans`、`/license/verify`、`/admin/license/issue`、`/admin/license/revoke`，D1 `licenses` 表仅存 key hash、plan、有效期与吊销状态
- 客户端：设置页许可证卡片、激活 / 更新 / 解除入口、本机持久化；当前只展示套餐身份，不锁免费单页功能
- 定价页 + 升级入口：`docs/index.html#pricing` 中英双语，标注 early access / planned，不自称已开放自助结账
- 匿名统计与商业化数据分开：许可证校验只发送授权码，不上报页面内容或匿名统计字段

### M3 · Pro 付费功能
- 批量 URL 扫描
- 站点级 sitemap/crawl
- 定时巡检与快照对比
- PDF 报告 / 品牌报告模板
- Chrome 扩展商店上架准备

### M4 · Team / Cloud
- 账号体系、项目与站点
- 云端报告库、成员权限、告警
- 任务队列与配额

### M5 · Enterprise / API
- API Key 与开放接口
- 私有化部署包
- 审计日志与合同交付

## 5. 当前批次落地结果

- `products/chrome-extension/`：MV3 基础壳，`npm run build:products` 从核心同步 `content.js` 与版本号。
- `products/desktop/`：Electron 基础壳，输入 URL 后打开审计窗口并自动注入核心脚本。
- `docs/index.html`：落地页已补产品矩阵、中英双语定价区与升级入口。
- 下一步优先级：**Pro 批量扫描 / 站点级功能 → Chrome 扩展与桌面壳授权透传 → v1.5.0 发布与 OpenUserJS 补发**。

## 6. 边界

- 当前桌面和扩展都是**基础壳**，不是最终商店包；授权码校验已在油猴核心落地，桌面/扩展壳随构建复用核心后具备同一设置入口，但尚未做独立商店打包。
- 规则仍保持普适，不引入特定站点规则。
- 不接入需要付费的第三方服务；商业化基础设施优先复用 Cloudflare Worker / D1 现有免费额度。
