# IndexGuard 全量产品方案 v2

> 版本：2027-01-01  
> 适用：IndexGuard Lite 油猴脚本 / Web 工作台 / Cloudflare Worker / 可选扩展与桌面端  
> 定位：从“单页体检脚本”升级为 **零下载优先的站点索引健康监测与基准数据平台**

---

## 0. 结论先行

### 0.1 产品一句话

**IndexGuard = 不用下载客户端的站点索引体检 + 持续监测 + 行业基准 + 修复闭环。**

用户只需粘贴一个 URL，就能在网页端拿到：能不能被索引、问题在哪、先修什么、修完有没有变好；需要真实浏览器运行指标或登录后页面时，再引导安装轻量油猴脚本，而不是强制下载桌面客户端。

### 0.2 核心判断

1. **只做单页体检是玩具**：用户来一次就结束，没有留存理由。
2. **强制下载桌面客户端会流失大量用户**：主链路必须放在 Web + 服务端 Worker，油猴脚本只做“真实浏览器增强”和“快捷入口”。
3. **真正的壁垒不是 56 条规则**：而是规则质量反馈、站点历史、行业基准、修复前后数据、持续监测关系。
4. **数据不是越多越好**：只采集结构化行为/测量元数据，不采集报告内容、页面正文、DOM、截图和登录态。
5. **商业化的核心不是卖开关**：免费给 Web 单页体检和有限站点扫描，付费卖全站扫描、持续监控、增量复扫、品牌报告、告警、团队与 API。

### 0.3 北极星指标

**每周完成有效体检并被查看/使用的独立站点数（Weekly Active Audited Sites, WAAS）**

辅助指标：
- 新用户首扫完成率（激活率）
- 7 日内复扫率 / 14 日内复扫率
- 每站点平均监测周期
- 规则反馈覆盖率与规则误报率
- 免费 → 付费转化率
- 付费用户月度留存（Logo Retention）
- 基准数据日增量（有效扫描摘要 + 反馈样本）

---

## 1. 现状与差距

### 1.1 现在已经有的

| 模块 | 现状 |
|---|---|
| 规则引擎 | 56 条普适规则、43 项可调阈值、G-DIR 准入预检、A–D 评分、HTML/MD/JSON/PDF 报告 |
| 油猴 Lite | v1.8.0：单页体检、批量 ≤10、同源静态站点 ≤50 页、历史、浏览器内定时、备份、导出；默认上传行为/摘要，无开关 |
| 服务端 | Cloudflare Worker + D1 v2：安装标识、行为事件、扫描摘要、报告导出元数据、反馈、每日基准、账号、项目/站点、任务队列、Worker 管理、管理员接口 |
| 发布 | GreasyFork / OpenUserJS / GitHub Release 已发布 v1.8.0；Chrome 扩展壳同步到 v1.8.0 |
| 桌面端 | Studio Desktop M3 本地能力已有，但未接默认上传，且不能作为主漏斗前置 |

### 1.2 为什么现在还是“玩具”

1. 用户完成一次扫描后，没有理由第二天回来。
2. 站点级扫描只有 50 页且依赖浏览器标签页，无法服务“我有一万页网站”的真实需求。
3. 只有“我自己的报告”，没有“行业基准对比”。
4. 反馈按钮有了，但规则质量闭环、误报治理、修复验证还没有形成系统。
5. 报告导出后没有持续跟踪，不知道修复项是否真的变好。
6. 没有付费闭环：没有 Web 端结账、用量计费、订阅管理、催续费。
7. 数据中心化不足：事件、扫描摘要、反馈、基准之间的关联维度还不够完整。
8. 客户端边界错误：如果把完整扫描绑在本地客户端上，会卡住绝大多数用户。

### 1.3 对标产品真正积累什么

| 对标 | 他们积累的核心数据 | 可借鉴到 IndexGuard |
|---|---|---|
| Speedtest / Fast.com | 每次测量事件、设备/网络分桶、时间序列、聚合基准、地区排名 | 每次扫描都是一条结构化测量事件；按页面类型/站点规模/行业/设备分桶形成基准 |
| Cloudflare Radar | 大规模网络观测、聚合趋势、公开数据报告 | 每月发布“索引健康报告”，用公开数据页做 SEO 和权威度 |
| CrUX / Web Vitals | 真实用户性能分布、P75、分设备 | 采集真实浏览器运行指标，按页面类型和行业给 P50/P75/P90 |
| Ahrefs / Semrush | URL 历史、变更追踪、问题趋势、排名/外链数据 | 站点快照时间线、修复前后对比、问题趋势、持续监测 |
| PostHog | 产品行为事件、漏斗、留存、实验、反馈 | 完整行为事件字典、漏斗分析、A/B 实验、功能使用率 |
| 独立工具站（SEO 体检类） | 首屏即用、无注册扫描、结果页分享、升级引导 | 零下载 Web 首扫、公开结果页、分享裂变、后置注册 |

---

## 2. 产品原则与边界

### 2.1 五条硬原则

1. **零下载优先**：核心扫描、站点扫描、报告、监控、基准全部可在 Web 完成；油猴是增强，不是前置。
2. **先给结果再要账号**：匿名可完成首次单页扫描并看到前 3 个关键修复建议；保存历史、监控、全站扫描时再登录。
3. **只传元数据**：行为事件、扫描摘要、报告导出元数据、反馈默认上传；报告正文、页面正文、DOM、截图、证据全文不上传。
4. **规则可解释**：每条问题必须有实测值、判定条件、当前阈值、修复建议、复测方法。
5. **数据用于用户价值**：收集的数据必须能回到“更好的基准、更准的规则、更好的修复建议、更顺的产品体验”，不做无目的埋点。

### 2.2 不做清单

- 不做需要用户先安装桌面客户端才能用的功能。
- 不存页面正文、完整 DOM、截图、完整报告内容、登录 Cookie。
- 不做黑帽 SEO、自动提交外链、自动刷索引。
- 不采集跨站个人浏览行为，不卖用户数据。
- 不把“关闭上传”做成付费点或隐藏开关。
- 不把用户 URL 做公开点名羞辱；公开基准只做匿名聚合。

---

## 3. 产品形态矩阵

| 形态 | 角色 | 是否必需 | 负责什么 | 关键限制 |
|---|---|---|---|---|
| **Web 工作台** | 主入口 / 转化主阵地 | 必需 | 粘贴 URL 扫描、站点扫描、报告、历史、监控、账户、付费、公开基准 | 无法直接读取登录后页面与真实浏览器运行指标 |
| **Cloudflare Worker + 服务端** | 大脑 / 扫描执行 / 数据平台 | 必需 | 公共页面抓取、站点发现、队列调度、渲染、报告、聚合基准、定时监控、通知、计费 | 需要处理限流/SSRF/成本/站点反爬 |
| **油猴 Lite** | 零下载增强入口 | 强烈建议 | 当前页真实浏览器指标、登录后页面、即时体检、问题反馈、Web 联动 | 需浏览器安装脚本；不承担万页抓取 |
| **Chrome 扩展** | 油猴的商店化替代 | 可选 | 同一核心，面向不愿装油猴的用户 | 上架审核与权限说明 |
| **Studio Desktop** | 高阶本地版 | 可选，非主漏斗 | 超大规模本地渲染、登录窗口、断点续扫、离线批处理 | 不作为注册/付费前置；不强迫下载 |

**结论**：新用户默认从 Web 开始；安装油猴 = “让结果更准”的增强动作，不是“使用产品”的前提。

---

## 4. 功能全景与优先级

标记说明：P0 = 首个完整版本必须做；P1 = 形成留存/商业化；P2 = 规模化运营。

### 4.1 扫描与规则能力

| ID | 功能 | 端 | 优先级 | 说明 / 验收 |
|---|---|---|---|---|
| F-01 | 单页索引体检（56 规则 + G-DIR） | Web / Worker / 油猴 | P0 | Worker 抓公开页面，输出评分、问题、通过、未测、修复建议 |
| F-02 | 真实浏览器运行指标 | 油猴 | P0 | FPS、长任务、LCP/CLS/INP、console/page errors、WebGL/WebGPU、首帧、hydration；Web 端显示“安装油猴获取真实运行数据” |
| F-03 | 页面类型识别 | Worker / 油猴 | P0 | website / landing / game / tool；识别置信度与理由 |
| F-04 | 规则解释卡 | Web / 油猴 | P0 | 实测值、判定条件、当前阈值、修复建议、复测方法 |
| F-05 | 阈值自定义与重算 | Web / 油猴 | P0 | 43 项阈值，修改后不重扫就地重算；云端保存用户配置 |
| F-06 | 站点级 5 条规则 | Worker / 油猴 | P0 | 孤儿页、点击深度、重复标题、薄页占比、sitemap lastmod |
| F-07 | 站点发现 | Worker | P0 | robots.txt、sitemap、sitemapindex、同源链接 BFS |
| F-08 | 全站扫描（500 / 10k / 50k 分级） | Worker | P0/P1 | 服务端队列 + 分片结果；支持暂停/继续/取消/失败重试 |
| F-09 | 增量扫描 | Worker | P1 | 对比上次快照，只扫新增/变化/上次有问题页面 |
| F-10 | 子域名与路径过滤 | Worker | P1 | include/exclude 通配、忽略参数、lastmod 过滤 |
| F-11 | 登录后页面扫描 | 油猴（可选扩展） | P1 | 用户在自己的浏览器里发起，只上传摘要，不上传 Cookie/正文 |
| F-12 | JS 渲染页面 | Worker（Browser Rendering 按量） | P1 | 静态抓取失败或识别为 SPA 时走渲染；成本上限与降级策略 |
| F-13 | 修复前后对比 | Web / Worker | P0 | 同 URL 两次扫描对比 fixed / added / score delta |
| F-14 | 问题优先级排序 | Worker / Web | P0 | 按影响 × 严重度 × 修复成本排序，给出“先修这 3 个” |
| F-15 | 规则版本升级复扫 | Worker | P1 | 规则库版本变化后提示“规则已更新，是否复扫” |

### 4.2 Web 工作台（零下载主链路）

| ID | 功能 | 优先级 | 说明 / 验收 |
|---|---|---|---|
| W-01 | 首屏即扫 | P0 | 首页输入框粘贴 URL 直接扫描，不登录也能看结果 |
| W-02 | 结果页 | P0 | 总分、等级、G-DIR 结论、Top 3 修复、问题列表、通过/未测 |
| W-03 | 进度与等待体验 | P0 | 步骤进度、耗时预估、可离开页面稍后查看 |
| W-04 | 匿名结果保存 | P0 | 首次扫描生成匿名 session，登录后认领 |
| W-05 | 站点扫描创建器 | P0 | 输入根域名，自动发现 sitemap/链接，展示预计页数 |
| W-06 | 站点扫描进度页 | P0 | 已扫/总数/失败/跳过/预计剩余；暂停、继续、取消 |
| W-07 | 账号体系 | P0 | 邮箱验证码或密码；支持认领匿名 installation |
| W-08 | 项目 / 站点管理 | P0 | 一个项目多个站点，站点列表显示最近评分与趋势 |
| W-09 | 历史与趋势 | P0 | 站点分数曲线、问题趋势、修复记录 |
| W-10 | 报告中心 | P0 | 在线报告、HTML/PDF/Markdown 导出；导出元数据上报 |
| W-11 | 公开分享页 | P1 | 生成只读结果页，可分享；不暴露敏感页面正文 |
| W-12 | 定时监控 | P1 | 每日/每周/自定义；服务端执行，邮件通知 |
| W-13 | 告警 | P1 | 分数下降、新增 P0、证书到期、sitemap 失效、5xx |
| W-14 | 修复验证 | P1 | “我已修复”后自动安排复扫，反馈修复结果 |
| W-15 | 付费与订阅 | P1 | 套餐页、Stripe/Paddle 结账、Portal、发票、授权码兼容 |
| W-16 | 团队 / 工作区 | P2 | 成员、角色、共享报告、席位计费 |
| W-17 | API 控制台 | P2 | API Key、用量、Webhook |
| W-18 | 公开基准中心 | P1 | 按页面类型/行业/规模查看聚合基准与规则命中率 |

### 4.3 油猴 Lite 功能

| ID | 功能 | 优先级 | 说明 |
|---|---|---|---|
| U-01 | 当前页一键体检 | P0 | 保留现有 |
| U-02 | 真实运行指标采集 | P0 | 当前页 FPS/长任务/CWV/错误/渲染能力 |
| U-03 | 默认上传元数据 | P0 | v1.8.0 已做，继续补全所有事件 |
| U-04 | 问题反馈 | P0 | 误报/忽略/已修复 + 可选备注 |
| U-05 | Web 联动 | P0 | “在 Web 查看完整报告 / 扫描整个站点 / 保存到账户” |
| U-06 | 账号认领 | P0 | 生成安装 token，Web 登录后自动关联 |
| U-07 | 首次安装引导 | P0 | 3 步说明：按钮在哪、能做什么、数据怎么用 |
| U-08 | 本地定时迁移云端 | P1 | 浏览器内定时任务可一键升级为服务端定时 |
| U-09 | 分享摘要 | P1 | 复制问题摘要/分享 Web 报告链接 |
| U-10 | 页面类型切换 | P0 | website/landing/game/tool |
| U-11 | 批量/站点入口收敛 | P1 | 大任务引导 Web/Worker 执行，油猴只保留 ≤10 页演示 |
| U-12 | 轻量版本更新提示 | P1 | 可关闭；不打断扫描 |
| U-13 | 隐私说明常驻入口 | P0 | 设置页明确列出“上传/不上传” |

### 4.4 基准数据与公开内容

| ID | 功能 | 优先级 | 说明 |
|---|---|---|---|
| B-01 | 每日基准聚合 | P0 | 按 page_type、size_bucket、score_band、rule、trigger 聚合 |
| B-02 | 行业/垂直分类 | P1 | 通过站点类型识别 + 可选用户标注，避免仅靠域名 |
| B-03 | 规则命中率榜 | P1 | 每个规则在总体与各分桶的命中率、误报率 |
| B-04 | 分数分布基准 | P1 | P25/P50/P75/P90、平均问题数、平均耗时 |
| B-05 | 公开基准页 | P1 | “你的站点在同类中处于什么位置” |
| B-06 | 月度 Index Health Report | P2 | 可下载、可引用、可投稿到社区 |
| B-07 | 修复案例库 | P2 | 典型问题 → 修复 → 复测结果（脱敏聚合） |
| B-08 | 内部规则质量看板 | P0 | 规则命中量、误报率、修复率、用户忽略率 |

---

## 5. 数据维度设计

### 5.1 数据边界

**默认上传（无开关）**：
1. 行为事件
2. 扫描摘要
3. 报告导出元数据
4. 问题反馈
5. 服务端扫描任务摘要与错误分类
6. 商业行为事件（只到“点击/发起/成功/失败”级别，不存支付敏感信息）

**绝不上传/存储**：
- 报告正文（HTML/MD/JSON/PDF 内容）
- 页面正文、完整 DOM、截图、证据全文、页面源码
- 登录 Cookie、Authorization、用户密码、支付卡号
- 页面表单内容、用户隐私数据

**URL 处理**：
- 存储 `origin + path`，去除 query、hash；
- 对 query 只保留“参数数量”与“是否含 utm/gclid”布尔；
- 可选 `path_hash` 用于去重与历史关联；
- 不存页面标题、meta 正文、正文文本。

### 5.2 统一身份与上下文维度

每条事件、每次扫描、每条反馈都带以下公共字段：

| 字段 | 说明 |
|---|---|
| `schema_version` | 事件/数据契约版本，如 `indexguard.event.v2` |
| `event_id` | 事件唯一 ID |
| `ts` / `client_ts` | 服务端/客户端时间（ISO） |
| `session_id` | 浏览器会话 ID（匿名） |
| `installation_id` | 安装/匿名主体 ID |
| `user_id` | 登录账号 ID（可空） |
| `plan` | free / pro / team / enterprise |
| `client_type` | userscript / web / extension / desktop / worker_api |
| `client_version` | 客户端版本，如 1.8.1 |
| `rules_version` | 规则库版本 |
| `thresholds_hash` | 阈值配置指纹（不传具体敏感值时可只传 hash） |
| `locale` | zh-CN / en 等 |
| `country` | 服务端从 CF 请求头推导（只存国家码） |
| `timezone` | 时区字符串 |
| `platform` | macOS / Windows / iOS 等 |
| `device_type` | desktop / mobile / tablet |
| `source` | 入口来源：homepage / userscript / share / email / seo / api |

### 5.3 行为事件字典

#### A. 生命周期与激活

| 事件 | 关键属性 |
|---|---|
| `client.installed` | client_type, version |
| `client.activated` | 首次打开面板/完成首扫的时间 |
| `client.heartbeat` | version, plan, rules_version |
| `client.updated` | from_version → to_version |
| `panel.opened` / `panel.closed` | view, tab, page_type |
| `onboarding.step_viewed` / `onboarding.completed` | step |
| `web.session_started` | source, referrer_host |
| `web.scan_started` | source, mode |

#### B. 扫描主漏斗

| 事件 | 关键属性 |
|---|---|
| `scan.started` | kind, trigger, source, page_type |
| `scan.completed` | score, grade, verdict, issues_count, passed_count, unmeasured_count, duration_bucket, pages_count |
| `scan.failed` | error_category, http_status_bucket, retryable |
| `scan.cancelled` | kind, progress_pages |
| `scan.retried` | reason, attempt |
| `scan.rescanned` | previous_scan_id, interval_bucket |
| `scan.queued` | queue_depth_bucket, plan |
| `scan.rate_limited` | scope: user/host/ip |
| `scan.limit_hit` | limit_type, plan |

#### C. 结果页交互（修复意愿信号）

| 事件 | 关键属性 |
|---|---|
| `result.viewed` | view, score_band |
| `issue.expanded` | rule_id, severity, index |
| `issue.fix_copied` | rule_id |
| `issue.fix_link_clicked` | rule_id, target_type |
| `issue.feedback_submitted` | rule_id, verdict, has_note |
| `issue.search_used` | query_length_bucket |
| `issue.filter_changed` | severity, sort, page_type |
| `tab.switched` | view, tab |
| `passed.viewed` / `unmeasured.viewed` | count |
| `fix_plan.created` | issue_count, format |
| `fix_plan.shared` | channel |
| `result.score_explained_clicked` | score_band |

#### D. 阈值与配置

| 事件 | 关键属性 |
|---|---|
| `threshold.changed` | key, is_default, total_overrides |
| `threshold.reset` | key 或 all, count |
| `threshold.imported` / `threshold.exported` | count |
| `threshold.invalid` | key, error_type |
| `config.saved` | keys_count |

#### E. 批量 / 站点 / 全站

| 事件 | 关键属性 |
|---|---|
| `batch.started` | urls_count, source |
| `batch.progress` | done_count, failed_count |
| `batch.completed` | ok, failed, total, duration_bucket |
| `batch.cancelled` | done_count |
| `site.discovery_started` | start_url, max_pages, discovery_mode |
| `site.discovery_completed` | pages_found, source: sitemap/links/sitemapindex, has_sitemap |
| `site.started` | pages_planned, max_pages, crawl_depth_max |
| `site.progress` | pages_done, pages_ok, pages_failed, pages_skipped |
| `site.completed` | pages_count, ok, failed, skipped, avg_score, duration_bucket |
| `site.failed` | error_category, pages_done |
| `site.paused` / `site.resumed` / `site.cancelled` | pages_done |
| `site.retry_failed` | failed_count |
| `site.incremental_started` | changed_count, skipped_count |
| `site.limit_hit` | max_pages, plan |

#### F. 历史 / 对比 / 分享

| 事件 | 关键属性 |
|---|---|
| `history.opened` | entries_count |
| `history.compare_viewed` | score_delta_band, fixed_count, added_count |
| `history.exported` | entries_count, size_bucket |
| `history.cleared` | entries_count |
| `share.created` | object_type: scan/site/report |
| `share.viewed` | object_type, viewer_source |
| `report.exported` | format, size_bucket, pages_count, scan_kind |

#### G. 定时 / 监控 / 通知

| 事件 | 关键属性 |
|---|---|
| `schedule.created` | interval_minutes, scope: single/site |
| `schedule.updated` / `schedule.deleted` | interval_minutes |
| `schedule.toggled` | enabled |
| `schedule.triggered` | source: cron/manual, schedule_kind |
| `schedule.run_completed` | score_delta_band, issues_delta, duration_bucket |
| `schedule.run_failed` | error_category |
| `notification.sent` | channel: email/browser/webhook, type |
| `notification.clicked` | type |
| `alert.triggered` | alert_type, severity |
| `alert.acknowledged` | alert_type |

#### H. 账号 / 商业转化

| 事件 | 关键属性 |
|---|---|
| `auth.register_started` / `auth.registered` | source |
| `auth.login` / `auth.logout` | method |
| `installation.claimed` | linked_scans_count |
| `plan.pricing_viewed` | source |
| `plan.upgrade_clicked` | from_plan, target_plan, feature_gate |
| `checkout.started` | plan, billing_cycle |
| `checkout.completed` | plan, billing_cycle |
| `checkout.failed` | error_code |
| `subscription.cancelled` | reason_code, tenure_bucket |
| `license.activated` | plan, source |
| `feature.gate_hit` | feature, plan |
| `api.key_created` | scope_count |

#### I. 反馈 / 质量 / 错误

| 事件 | 关键属性 |
|---|---|
| `feedback.submitted` | 服务端自动写：rule_id, verdict |
| `csat.submitted` | score 1–5, context |
| `nps.submitted` | score 0–10 |
| `client_error` | code, where, version |
| `api_error` | endpoint, status, retryable |
| `worker_job.failed` | stage, error_category, attempts |
| `render.fallback` | reason: timeout/blocked/js_required |

### 5.4 扫描摘要 Schema（`scans` 目标字段）

现有基础上补齐以下维度：

**基础**：`id, user_id, installation_id, project_id, site_id, kind, trigger_source, source, url(origin+path), host, path_hash, status, created_at, started_at, finished_at, duration_ms, error_category`

**结果**：`score, grade, verdict, page_type, lang, is_spa, http_status, ttfb_ms, dom_nodes_bucket, transfer_bytes_bucket, request_count_bucket, third_party_count_bucket`

**规则**：`rules_version, thresholds_hash, custom_threshold_count, issues_count, passed_count, unmeasured_count, severity_json, top_rules_json, rules_evaluated_count`

**站点**：`pages_count, pages_ok, pages_failed, pages_skipped, size_bucket, crawl_depth_max, sitemap_used, sitemap_urls_bucket, discovery_source, incremental, changed_pages, retry_count, rate_limited`

**设备/环境**：`device_type, viewport_bucket, browser_family, os_family, platform, country, locale, client_type, client_version`

**运行指标（仅油猴/真实浏览器）**：`fps_bucket, long_task_count_bucket, lcp_ms, cls, inp_ms, page_errors_count, console_errors_count, webgl2, webgpu, first_frame_ms, hydration_shell, audio_suspended`

**基准标记**：`benchmark_eligible`（满足最小样本和完整性才进公开聚合）

### 5.5 反馈数据 Schema

`feedback`：`id, user_id, installation_id, scan_id, rule_id, verdict(fixed/false_positive/ignored/helpful/not_helpful), note(≤500), host, page_type, severity, meta_json, created_at`

补充字段建议：
- `source`: userscript/web/desktop
- `rules_version`
- `issue_signature`: 规则 + 指标指纹（不含 URL）
- `resolved_by_rescan`: 后续复扫确认修复则回写
- `time_to_fix_bucket`
- `country`, `locale`, `plan`

### 5.6 基准聚合维度与指标

**维度**：
- `page_type`：website / landing / game / tool / unknown
- `size_bucket`：1 / 2-10 / 11-50 / 51-200 / 201-1000 / 1000+
- `industry`：P1 增加（由用户标注优先，规则识别补充）
- `language`：zh / en / other
- `device_type`：desktop / mobile / tablet
- `country`：国家码（仅聚合，不展示小样本）
- `score_band`：0-49 / 50-64 / 65-79 / 80-100
- `trigger`：manual / schedule / site / batch / api
- `rules_version`
- `day / week / month`

**指标**：
- 扫描数、成功数、失败率、平均/中位耗时
- 分数：avg、P25、P50、P75、P90
- 问题数：avg、median、P90
- 规则命中率、规则误报率、规则修复率
- 站点级：平均页数、失败率、sitemap 使用率
- 运行指标（有样本时）：LCP/CLS/INP 的 P50/P75、FPS 达标率
- 反馈：helpful 比例、false_positive 比例、ignored 比例

**最小样本规则**：公开页默认 `n >= 20` 才展示，内部看板可看原始；任何分桶不得反推出单站点。

### 5.7 商业与增长数据

- 渠道：source / referrer_host / UTM（只存 host + campaign 名，不存完整 query）
- 激活：首次扫描完成、首次查看结果、首次反馈、首次站点扫描
- 留存：W1/W2/W4 复扫、监控开启率、报告导出率
- 转化：定价页 → 升级点击 → 结账开始 → 支付成功 → 激活授权
- 流失：取消原因、到期未续费、功能未使用原因（可选问卷）
- 推荐：分享页创建、分享页访问、带来源注册

### 5.8 埋点治理

- 事件命名：`domain.action`，全小写，不允许临时事件名。
- 每个事件必须登记在 `telemetry/event-schema.json`（或事件字典文件），含 owner、触发时机、属性白名单、最大长度。
- 客户端只允许发白名单属性；服务端再次清洗。
- 新增事件必须先更新契约和 smoke 测试。
- 所有事件带 `schema_version`，破坏性变更升版本号。
- 禁止在属性中放：完整 URL query、页面文本、错误堆栈中的路径参数、邮箱、授权码。

---

## 6. 服务端 / Worker 架构方案

### 6.1 总体架构

```
用户浏览器（Web / 油猴 / 扩展）
        │ HTTPS / JSON
        ▼
Cloudflare Worker API（API Gateway + Auth + License + Telemetry）
        │
        ├── D1：账号、安装、项目、站点、扫描摘要、反馈、订阅、任务元数据
        ├── Queues：站点扫描任务 / 渲染任务 / 通知任务 / 聚合任务
        ├── R2：大规模扫描结果分片（JSONL）、报告生成中间文件、临时 HTML（TTL）
        ├── Durable Objects：主机级限流桶 / 爬取会话状态 / 断点续扫锁
        ├── Browser Rendering（按量）：SPA/JS 渲染扫描
        ├── Analytics Engine（可选）：高基数行为事件流
        └── Cron Triggers：定时扫描、每日基准、清理、邮件摘要、到期提醒
```

### 6.2 零下载扫描主链路

1. 用户在 Web 输入 URL。
2. `POST /v1/scans/web` 创建扫描任务，立即返回 `scanId`。
3. Worker 执行静态抓取：DNS/HTTP/TLS、headers、robots、sitemap、HTML 解析、内链抽取。
4. 如页面需要 JS 渲染或运行时指标缺失：返回“部分结果”，提示可安装油猴获取真实运行指标；不阻断基础结果。
5. 结果写入 D1 扫描摘要；页面进度通过 `GET /v1/scans/:id/progress` 返回。
6. 结果页展示 Top 3 修复、全部问题、通过/未测、G-DIR。
7. 用户登录后可保存、创建站点、开启定时监控。

### 6.3 全站扫描任务模型

**任务分片**：
- 创建任务时先发现 URL：robots → sitemap → sitemapindex → 同源链接 BFS。
- URL 去重、规范化（去 query/hash、参数排序、filters）。
- 按 50–100 URL 分片投递到 Queue。
- 每片 Worker：抓取、评估、写 R2 `site/{jobId}/{shard}.jsonl`，更新 D1 计数。
- 汇总 Worker：合并 topRules、avgScore、失败清单、生成摘要。
- 支持：暂停（停止消费）、继续（重投未完成分片）、取消（标记终态）、仅重试失败页。

**限额策略**：
- 免费：单页无限（限频率），站点 ≤ 50 页，无定时监控
- Pro：站点 ≤ 10,000 页/次，定时监控 5 站点，保留 12 个月历史
- Team：50,000 页/次，50 站点，团队共享、告警、API
- 超过限额：明确提示当前套餐上限 + 升级入口，不静默失败

**公平性**：
- 每用户并发队列上限（如 2 个任务）
- 每主机并发与频率限制（Durable Object token bucket）
- 大任务排队优先级低于交互式单页扫描
- 失败重试指数退避，超过 3 次标失败并记录 error_category

### 6.4 抓取与渲染策略

- 静态抓取为默认：成本低、快、适合大多数站点。
- 渲染兜底：识别 SPA/空壳/JS 依赖时启用 Browser Rendering（限制超时、并发、每日预算）。
- 渲染结果只提取结构化指标与问题证据摘要，不保存完整页面快照；临时 HTML 存 R2，TTL 24 小时自动清除。
- 遵守 robots.txt；不绕过登录、不提交 POST 表单、不绕过付费墙。
- SSRF 防护：禁止内网 IP、localhost、云元数据地址、file://、非 http(s) 协议；重定向逐跳校验。
- 响应大小上限（如 5MB）、超时（如 20s）、最大重定向次数、最大页面数。
- 对 429/503 做退避与限速，不重试风暴。

### 6.5 数据存储分层

| 存储 | 放什么 | 保留 |
|---|---|---|
| D1 | 账号、项目、站点、扫描摘要、反馈、任务元数据、订阅 | 长期（按套餐） |
| R2 | 全站扫描分片 JSONL、临时渲染 HTML、导出中间文件 | 扫描结果按套餐保留；临时 HTML 24h |
| Analytics Engine（建议） | 高频行为事件流、漏斗查询 | 按平台保留，定期归档 |
| Benchmarks | 每日聚合指标 | 永久（匿名聚合） |
| 本地浏览器 | 油猴历史/阈值/设置 | 用户自控，可清空/导出 |

### 6.6 定时任务（Cron）

- 每分钟：调度到期的定时监控扫描、处理重试队列
- 每小时：清理临时 HTML、超时任务、失败租约
- 每日：重建昨日基准、发送日/周摘要邮件、到期提醒
- 每周：周报、规则质量报告、异常站点趋势
- 每月：月度 Index Health Report 数据快照

### 6.7 通知与邮件

- 邮件服务：Resend / Postmark / Cloudflare Email（选低成本可靠方案）
- 模板：首扫结果、站点扫描完成、每周健康摘要、新增 P0 告警、配额提醒、续费提醒
- 退订：事务邮件与营销邮件分开；营销邮件必须可退订
- 客户端通知：浏览器通知（油猴）、Webhook（Team）、Slack（P2）

### 6.8 计费与授权

- 支付：Stripe / Paddle（看目标市场；优先支持国内可用的 Paddle 或 Stripe）
- 结账：Web 端套餐页 → Checkout → Webhook 更新订阅 → 自动授权
- 兼容现有 `IG1-...` 授权码体系，桌面端与油猴可继续激活
- 用量计费：站点页数、监控站点数、团队席位；超量前提醒
- 退款/取消/降级：自助 Portal；降级后保留只读数据与导出窗口

---

## 7. 客户端分工

### 7.1 Web 客户端

- 负责展示、账户、站点管理、报告、监控、付费、分享、基准页。
- 不依赖本地算力做核心扫描；大任务全部提交服务端。
- 进度页可关闭，完成后邮件/站内通知。
- 响应式：桌面优先，移动端可查看结果与监控状态。

### 7.2 油猴 Lite

- 作为“真实浏览器探针”和“快捷入口”：
  - 当前页真实运行指标（Web 端拿不到的）
  - 登录后页面按用户主动操作体检
  - 结果页联动 Web：保存、查看完整报告、升级站点扫描
  - 问题反馈闭环
  - 首次引导与隐私说明
- 不再承担万页扫描、服务端定时、团队协作等重能力。
- 本地仍保留单页/小批量/50 页演示能力，作为离线兜底，但界面明确推荐大任务走 Web/云端。

### 7.3 Chrome 扩展

- 复用油猴核心；主要解决“不想装油猴”的用户。
- 权限只申请必要站点访问 + storage；避免过多权限导致商店审核/用户流失。
- P1 再上架，不阻塞主链路。

### 7.4 Studio Desktop

- 定位为 Pro/Enterprise 可选高级工具：离线批处理、登录态渲染、超大站点本地执行、私有部署配合。
- 不放在注册/首次扫描前；只在 Web 端提供“需要本地渲染？了解 Desktop”次级入口。

---

## 8. 用户体验（UX）方案

### 8.1 首次用户路径（零下载）

1. 落地首页：一句话价值 + URL 输入框 + 示例站点。
2. 点击扫描：显示步骤（连接 → 抓取 → 分析 → 生成修复清单），15–30 秒内出首屏结果。
3. 首屏结果：
   - 分数 + 等级 + G-DIR 结论
   - **先修这 3 个**（含影响、修复动作、复测方法）
   - 完整问题列表（可展开）
   - “真实浏览器运行指标未测 → 安装油猴补测”提示
4. 次级动作：保存结果（注册/验证码登录）、扫描整个站点、开启监控、导出报告。
5. 站点扫描：输入根域名 → 预估页数 → 创建任务 → 可离开页面 → 完成后邮件通知。
6. 登录后：自动认领匿名结果，进入站点列表。

### 8.2 结果页信息架构

- 顶部：URL、扫描时间、分数、等级、HTTP 状态、G-DIR。
- 第一屏：Top 3 修复建议（按影响 × 严重度 × 成本排序）。
- 标签：问题 / 通过 / 未测 / 阈值 / 报告 / 历史对比。
- 每条问题：实测值、判定条件、当前阈值、修复建议、复测方法、反馈按钮。
- 报告页：导出 HTML/MD/JSON/PDF、分享链接、复制修复清单。
- 站点报告：总分、页面总数、Top 跨页问题、失败页、sitemap 信息。

### 8.3 大任务体验

- 创建前透明展示：预计页数、上限、预计耗时、消耗配额。
- 进度：已发现 / 已扫描 / 成功 / 失败 / 跳过、实时速度、ETA。
- 可暂停/继续/取消/仅重试失败；关闭页面任务继续。
- 完成后邮件 + 站内提醒；结果永久保存在站点历史（按套餐）。

### 8.4 付费墙位置

- 免费：单页不限次（限频率）、站点 ≤ 50 页、历史 7 天/基础报告。
- 付费触发点：
  - 站点扫描超过 50 页
  - 开启定时监控 / 告警
  - 导出品牌 PDF / 白标报告
  - 查看 30 天以上历史与趋势
  - 团队共享 / API
- 触发时展示“当前 50/50 页 · 升级可扫 10,000 页”的具体对比，不打断已有结果。

### 8.5 可访问性与国际化

- 全站中英双语，中文站全中文，英文站全英文；不做中英混排。
- 移动端可查看报告与监控状态；创建大任务建议桌面。
- 键盘可操作、对比度达标、错误提示可读。
- 邮件模板同样双语。

---

## 9. 长期运营方案

### 9.1 数据运营（壁垒）

1. **基准数据**：每日聚合，月度发布；按页面类型、规模、行业、语言、设备。
2. **规则质量运营**：每周看规则命中量、误报率、忽略率、修复率；误报高或样本少的规则降级/重写/下架。
3. **基准驱动的产品体验**：结果页展示“同类站点 P50/P75 对比”；站点历史展示趋势。
4. **公开数据页**：`/benchmarks`、`/benchmarks/website`、`/benchmarks/ecommerce` 等；可被引用和搜索收录。
5. **数据伦理**：只展示 n≥20 的聚合；不展示单站点 URL；提供数据说明页。

### 9.2 内容与 SEO

- 规则百科：每条规则一个页面（是什么、如何检测、如何修复、示例）。
- 修复指南：按问题类型和平台（WordPress/Next.js/静态站/Shopify 等）。
- 案例研究：真实修复前后（脱敏、经用户同意）。
- 月度 Index Health Report：趋势、行业对比、最常见问题。
- 免费工具页：单页体检、robots 检查、sitemap 检查、G-DIR 预检 → 引导注册/升级。

### 9.3 用户生命周期运营

| 阶段 | 动作 |
|---|---|
| 激活 | 首扫完成邮件：结果摘要 + Top 3 修复 + 保存/监控引导 |
| 养成 | 7 日复扫提醒（仅对已保存站点）、每周健康摘要 |
| 留存 | 定时监控、趋势、修复验证、告警 |
| 转化 | 配额触发 + 功能价值展示 + 限时/年付方案（不骚扰） |
| 防流失 | 到期前提醒、取消原因调研、降级保留数据 |
| 召回 | 30/60 天未登录：规则更新 + 新基准 + 重新体检邀请 |

### 9.4 社区与渠道

- GitHub Issues / Discussions 作为反馈与更新日志主阵地。
- GreasyFork / OpenUserJS / Chrome Web Store / awesome lists / 独立开发者目录继续分发。
- 海外站点为主，中文站为辅；所有发布页中英双语。
- 合作：SEO 工具观察站、独立开发者 newsletter、建站平台插件/指南。

### 9.5 发布与规则更新节奏

- 客户端：每次只步进 `0.0.1`（见第 10 节），小步快跑，可回滚。
- 规则库：独立版本号 `rulesVersion`，每周可发；每次规则变更跑全量回归样本，发布变更说明。
- 服务端：灰度发布，Worker 版本可回滚；D1 迁移向前兼容。
- 公开 changelog：每次发布写清新增事件/功能/修复。

---

## 10. 油猴版本步进计划（0.0.1 步进）

> 现网 `1.8.0` 起，后续每次发布严格 `+0.0.1`：`1.8.1 → 1.8.2 → …`。不跳版本，不做无验收发布。每个版本必须：`node --check`、产品壳同步、本地/真实 Worker 联调、发布页同步。

| 版本 | 目标 | 主要改动 | 验收 |
|---|---|---|---|
| 1.8.1 | 采集补全 | 面板/视图/阈值/历史/定时/备份/导出/反馈事件全覆盖；导出只发元数据；问题卡片反馈按钮 | mock + live Worker 队列清空；事件到达基准 |
| 1.8.2 | 首次引导与隐私透明 | 3 步安装引导；设置页隐私说明卡；版本更新提示 | 新用户 10 秒内知道点哪里；隐私文案中英一致 |
| 1.8.3 | Web 联动 | “在 Web 打开完整报告/扫描整站/保存”按钮；URL 传参安全处理 | 从油猴点击跳 Web 结果正确；来源事件可追踪 |
| 1.8.4 | 安装认领 | 生成安装 token / 深链，Web 登录后自动认领历史扫描 | 认领后 `/v1/me/overview` 数量正确 |
| 1.8.5 | 反馈闭环增强 | 备注输入、CSAT 小调查、误报/忽略/已修复同步到 Web 结果页 | 反馈在 Web 可见；重复提交幂等 |
| 1.8.6 | 本机定时迁移云端 | 本地定时任务一键升级为服务端定时（需登录） | 迁移后关页面仍执行；本地任务不重复 |
| 1.8.7 | 分享摘要 | 复制问题摘要/分享 Web 报告链接；分享事件埋点 | 分享链接可打开且不泄露内容 |
| 1.8.8 | 真实运行指标补全 | LCP/CLS/INP、FPS、长任务、控制台错误完整采集与摘要上报 | 指标进入扫描摘要；基准可聚合 |
| 1.8.9 | UX 细节与可访问性 | 间距/换行/空态/错误态/键盘操作统一；窄屏适配 | 截图走查无贴边/溢出/文字截断 |
| 1.8.10 | 稳定性与限流 | 队列重试、离线缓存、401 自动恢复、请求预算 | 断网/500/401 场景队列不丢 |
| 1.8.11 | 规则更新提示 | 规则库变更后提示复扫；增量事件 | 旧扫描可对比新规则 |
| 1.8.12 | 商业化入口（免费版收敛） | 仅保留 Web 升级导流，不在油猴展示套餐/授权入口 | 免费版无付费干扰；数据事件可转化归因 |

> 若后续需要批量发布，仍保持每个 commit/版本只推进一个 0.0.1；GreasyFork/OpenUserJS 通过 GitHub 同步，发布页中英双语同步更新。

---

## 11. 路线图与阶段验收

### Phase 0：补全与稳定（1 周）

目标：把当前 v2 数据采集真正闭环，不再“做一半”。

- 油猴到 1.8.1：事件全覆盖、反馈、导出元数据、隐私说明。
- 服务端：事件字典、扫描摘要字段核查、基准聚合测试、管理员看板。
- 文档：产品方案、数据字典、事件字典、API 文档。
- 验收：真实用户路径（安装→单页→反馈→导出→历史）全链路数据可查；所有事件在 `/admin` 可见。

### Phase 1：零下载 Web 主链路（2–3 周）

目标：不用下客户端也能完整使用。

- Web 首页即时扫描（Worker 抓取 + 规则引擎复用）。
- 结果页、Top 3 修复、G-DIR、通过/未测、反馈。
- 匿名 session → 登录认领。
- 单页报告在线查看 + HTML/PDF 导出（服务端生成）。
- 站点扫描 MVP：≤500 页，队列+分片+进度+暂停/继续。
- 验收：新用户 3 步内完成扫描；50 页/500 页任务可完成；关闭页面后任务继续；邮件通知。

### Phase 2：留存与数据壁垒（2–4 周）

目标：让用户有理由每周回来。

- 站点/项目、历史趋势、修复前后对比。
- 定时监控（每日/每周）、告警、邮件摘要。
- 全站扫描 10,000 页、sitemapindex、增量扫描、失败重试。
- 公开基准页 v1（page_type/size/score/rule 命中率）。
- 规则质量看板 + 反馈驱动规则迭代。
- 验收：30 天留存样本、监控站点数、基准样本量、规则误报率下降。

### Phase 3：商业化与规模化（4–8 周）

目标：收入闭环和团队能力。

- 付费套餐、Stripe/Paddle 结账、授权/订阅管理、配额。
- 品牌报告、白标、团队工作区、成员权限、共享报告。
- Webhook/Slack、API Key、用量页。
- 月度 Index Health Report、SEO 规则百科、修复指南。
- 验收：免费→付费转化可归因；支付 → 授权 → 功能开通全自动；团队席位可用。

---

## 12. 验收标准与指标看板

### 12.1 功能验收（DoD）

每个功能必须同时满足：
1. Web / API / 油猴（如涉及）全链路可用。
2. 失败/空态/限流/无权限状态明确。
3. 关键行为事件到达服务端并可查询。
4. 邮件/通知/报告导出实际打开验证。
5. 中英双语一致（中文站全中文、英文站全英文）。
6. 端到端 smoke 或验收脚本通过。

### 12.2 数据验收

- 事件字典覆盖率 100%：代码中出现的所有事件名在字典中登记。
- 扫描摘要字段完整率 ≥ 95%（除历史数据）。
- 基准聚合可重建、可回溯、样本门槛生效。
- 任何上报 payload 不含报告正文/页面正文/DOM/截图/Cookie。
- 管理员看板可看到：事件量、漏斗、扫描量、反馈、规则命中、基准样本。

### 12.3 业务指标

| 指标 | 目标（Phase 2） | 目标（Phase 3） |
|---|---|---|
| 首扫完成率 | ≥ 60% | ≥ 70% |
| 7 日复扫率 | ≥ 15% | ≥ 25% |
| 站点扫描任务完成率 | ≥ 85% | ≥ 92% |
| 免费→付费转化 | — | ≥ 2–4% |
| 监控站点月留存 | — | ≥ 60% |
| 规则误报率 | 有基线 | 下降 30%+ |
| 基准样本覆盖 | 5 个分桶 | 15+ 分桶 |

---

## 13. 主要风险与应对

| 风险 | 影响 | 应对 |
|---|---|---|
| 用户不装油猴，真实运行指标缺失 | 运行层规则无法测 | Web 先给基础结果；油猴只做增强；结果页明确“补测真实运行指标” |
| Worker 抓取被反爬/限流 | 站点扫描失败 | robots 遵守、退避、每主机限速、User-Agent 标识、失败原因分类 |
| JS 渲染成本高 | 成本失控 | 默认静态，渲染兜底；按套餐限额；缓存；超时截断 |
| 大量大站点任务挤占队列 | 付费用户体验差 | 队列优先级、每用户并发上限、交互式扫描优先 |
| 数据隐私质疑 | 信任受损 | 最小化采集、公开数据说明、无正文上传、可导出/删除 |
| 规则误报 | 用户流失 | 反馈闭环、每周规则质量复盘、pilot 规则只警告 |
| 只做工具无留存 | 增长停滞 | 监控、周报、基准对比、修复验证；不靠单次工具 |
| 付费墙太早 | 激活率低 | 匿名首扫免费、核心结果免费、后置付费 |

---

## 14. 附录

### 14.1 关键 API（增补）

- `POST /v1/scans/web`：创建 Web 单页扫描（无需登录，可匿名）
- `GET /v1/scans/:id`：扫描摘要
- `GET /v1/scans/:id/progress`：进度
- `POST /v1/jobs/site`：创建站点/全站扫描任务
- `GET /v1/jobs/:id` / `POST /v1/jobs/:id/pause|resume|cancel|retry-failed`
- `POST /v1/monitors` / `GET /v1/monitors` / `PATCH` / `DELETE`
- `POST /v1/feedback`（已有）
- `GET /v1/benchmarks`（已有）
- `POST /v1/share` / `GET /v1/share/:id`
- `POST /v1/auth/magic-link` 或邮箱验证码（按最终认证方案）
- `POST /v1/billing/checkout` / `POST /v1/billing/webhook`
- `GET /admin/overview`、`GET /admin/funnel`、`GET /admin/rules-quality`

### 14.2 服务端目录建议

```
telemetry/
  schema.sql
  src/index.mjs
  src/scan-worker/        # 页面抓取与规则评估
  src/site-crawler/       # 站点发现/分片/汇总
  src/benchmarks/         # 每日聚合
  src/billing/            # 订阅与授权
  src/notifications/      # 邮件/告警
  event-schema.json       # 事件字典契约
  smoke.mjs
```

### 14.3 油猴数据契约

- 所有上报走统一队列 `liteQueuePush`；
- `scan` / `event` / `report` / `feedback` 四类 payload；
- 响应 401 清安装并重新注册；5xx/网络失败退避重试；不阻塞 UI；
- 任何新增功能必须同步事件埋点与隐私文案。

---

**最终方向：Web 负责“不用下载就能用”，Worker 负责“把重活接走”，油猴负责“真实浏览器增强与反馈”，数据负责“基准、留存和长期壁垒”。先按 Phase 0 → Phase 1 做闭环，再进入 Phase 2/3 规模化。**

---

## 落地状态（2027-01-01 核销）

- **服务端**：Cloudflare Worker + D1（`indexguard-telemetry.yysam123456.workers.dev`，D1 `indexguard-telemetry`）已部署，含 Web 工作台 API、整站扫描状态机与分片入库（实测 sitemap 1796 页发现/取消；支持 10k 分片路径，上限 50k 受 D1 查询与 Worker 时长约束）、云端监控 cron、团队、计费底座（plans/me/checkout/redeem/签名 Stripe webhook）、公开基准/统计、安装认领；SSRF 防护覆盖 IPv4 私网/回环/保留、IPv6、localhost/.local/.internal。
- **Web 工作台**：`/` `/app` `/site` `/history` `/monitors` `/pricing` `/benchmarks` `/team` `/account` `/share/*` 双语 SPA 已上线，零下载；与油猴联动（`?url=&autoscan=1`、站点/监控预填、安装认领）。
- **油猴**：`indexguard-lite.user.js` v1.8.12（1.8.1–1.8.12 步进见提交记录），商业化 UI 保持隐藏，与 Web Pro/Team 形成差异；Chrome 扩展壳同步 1.8.12。
- **验收**：本地 `smoke.mjs` + `web-smoke.mjs` 62 + 67 断言全过；生产 62 + 64 断言全过（Stripe 未配置跳过 4 条签名 webhook）；油猴 Electron `npm run accept:lite` 16/16。
- **边界/待配置**：Stripe 真实支付密钥未配置（checkout 返回 503 `billing_not_configured`，可用授权码兑换）；团队仅成员/API 层，尚未全面接入既有 projects/sites 权限；邮件服务商未选（监控 webhook 已可用）；服务端静态探针无法采集运行期指标（LCP/CLS/长任务等标为未测，由油猴实测）。
