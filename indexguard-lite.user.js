// ==UserScript==
// @name         IndexGuard Lite · 页面索引体检
// @namespace    https://indexguard.app/
// @version      1.2.0
// @description  在任意网页右下角一键体检：标题/描述/H1/Canonical/Robots/Sitemap/结构化数据/混合内容等 56 条普适规则，给出 A–D 评分与问题清单。Lite 口径：不含低配矩阵、首帧真测与批量站点级规则。
// @author       IndexGuard
// @match        *://*/*
// @grant        none
// @run-at       document-idle
// @noframes
// @license      MIT
// @homepageURL  https://tcnhnahz8w8j.doubao.link/app/app_17mxbyp5w2s
// @supportURL   https://tcnhnahz8w8j.doubao.link/app/app_17mxbyp5w2s
// ==/UserScript==
(function () {
'use strict';
const __RULES__ = {"schema":"indexguard.rules/v1","rulesVersion":"1.1.0","generatedBy":"tools/build-rules.mjs","counts":{"total":56,"single":51,"batch":5,"byTier":{"T0":33,"T1":7,"T2":11,"batch":5},"coverage":{"T0":"33/56","T1":"40/56","T2":"51/56","batch":"56/56"}},"scoring":{"dimensions":{"runtime":{"weight":45,"layers":["L2"]},"perfNet":{"weight":20,"layers":["L1","L3"]},"indexable":{"weight":25,"layers":["L5","L7"]},"stability":{"weight":10,"layers":["L6"]}},"gradeBands":{"A":80,"B":65,"C":50,"D":0}},"rules":[{"id":"R-NET-001","layer":"L1","minTier":"T0","scope":"single","name":"HTTP 非 2xx","when":"http.status < 200 || http.status >= 300","severity":"P0","impact":10,"effort":1,"fixTemplateId":"T-DEPLOY-FIX","appliesTo":"all","status":"verified","verify":"复测 status 在 200–299"},{"id":"R-NET-002","layer":"L1","minTier":"T0","scope":"single","name":"软 404 命中（返回 200 但内容是错误页）","when":"content.soft404 == true","severity":"P0","impact":9,"effort":2,"fixTemplateId":"T-DEPLOY-FIX","appliesTo":"all","status":"pilot","verify":"复测 soft404 == false"},{"id":"R-NET-003","layer":"L1","minTier":"T0","scope":"single","name":"重定向超过阈值跳","when":"http.redirectHops > T['net.redirectMaxHops']","severity":"P1","impact":5,"effort":2,"fixTemplateId":"T-REDIRECT","appliesTo":"all","status":"verified","verify":"复测 redirectHops <= T[redirectMaxHops]"},{"id":"R-NET-004","layer":"L1","minTier":"T0","scope":"single","name":"TTFB 超阈","when":"http.ttfbMs > T['net.ttfbMs']","severity":"P2","impact":5,"effort":1,"fixTemplateId":"T-CDN","appliesTo":"all","status":"verified","verify":"复测 ttfbMs <= T[ttfbMs]"},{"id":"R-NET-005","layer":"L1","minTier":"T0","scope":"single","name":"单个静态文件超过体积阈值","when":"http.singleFileMaxMB > T['net.singleFileMaxMB']","severity":"P2","impact":4,"effort":2,"fixTemplateId":"T-SPLIT","appliesTo":"all","status":"verified","verify":"复测 singleFileMaxMB <= T[singleFileMaxMB]"},{"id":"R-NET-006","layer":"L1","minTier":"T0","scope":"single","name":"零素材工具页出现外部请求","when":"meta.pageType == 'tool' && http.externalRequests > T['net.externalRequestsMax']","severity":"P2","impact":4,"effort":2,"fixTemplateId":"T-INLINE","appliesTo":["tool"],"status":"verified","verify":"复测 externalRequests <= T[externalRequestsMax]"},{"id":"R-NET-007","layer":"L1","minTier":"T0","scope":"single","name":"TLS 证书剩余天数不足","when":"http.tlsExpiryDays < T['net.tlsExpiryDays']","severity":"P1","impact":6,"effort":1,"fixTemplateId":"T-TLS","appliesTo":"all","status":"verified","verify":"复测 tlsExpiryDays >= T[tlsExpiryDays]"},{"id":"R-RUN-001","layer":"L2","minTier":"T2","scope":"single","name":"WebGPU 不可用且无 WebGL2 回退","when":"runtime.webgpuAvailable == false && runtime.webgl2Available == false","severity":"P0","impact":10,"effort":3,"fixTemplateId":"T-WEBGL-FALLBACK","appliesTo":["game"],"status":"verified","verify":"复测 webgpuAvailable 或 webgl2Available 为真"},{"id":"R-RUN-002","layer":"L2","minTier":"T1","scope":"single","name":"无 canvas 元素或尺寸为 0","when":"runtime.canvasCount == 0 || runtime.canvasVisible == false","severity":"P0","impact":10,"effort":2,"fixTemplateId":"T-CANVAS","appliesTo":["game","tool"],"status":"verified","verify":"复测 canvasCount > 0 且 canvasVisible == true"},{"id":"R-RUN-003","layer":"L2","minTier":"T2","scope":"single","name":"首帧空白","when":"runtime.firstFrameBlank == true","severity":"P0","impact":10,"effort":4,"fixTemplateId":"T-FIRST-FRAME","appliesTo":"all","status":"verified","verify":"复测 firstFrameBlank == false"},{"id":"R-RUN-004","layer":"L2","minTier":"T2","scope":"single","name":"首帧超过失败阈值","when":"runtime.firstFrameMs > T['run.firstFrameFailMs'] && runtime.firstFrameBlank == false","severity":"P1","impact":7,"effort":3,"fixTemplateId":"T-DYNAMIC-RESOLUTION","appliesTo":"all","status":"verified","verify":"复测 firstFrameMs <= T[firstFrameWarnMs]"},{"id":"R-RUN-005","layer":"L2","minTier":"T2","scope":"single","name":"首帧处于警告区间","when":"runtime.firstFrameMs > T['run.firstFrameWarnMs'] && runtime.firstFrameMs <= T['run.firstFrameFailMs'] && runtime.firstFrameBlank == false","severity":"P2","impact":4,"effort":2,"fixTemplateId":"T-PREWARM","appliesTo":"all","status":"verified","verify":"复测 firstFrameMs <= T[firstFrameWarnMs]"},{"id":"R-RUN-006","layer":"L2","minTier":"T1","scope":"single","name":"存在未捕获页面错误","when":"runtime.pageErrors > T['run.pageErrorMax']","severity":"P0","impact":9,"effort":2,"fixTemplateId":"T-ERROR-TRACE","appliesTo":"all","status":"verified","verify":"复测 pageErrors <= T[pageErrorMax]"},{"id":"R-RUN-007","layer":"L2","minTier":"T1","scope":"single","name":"控制台错误数超阈","when":"runtime.consoleErrors >= T['run.consoleErrorMax']","severity":"P1","impact":6,"effort":2,"fixTemplateId":"T-ERROR-TRACE","appliesTo":"all","status":"verified","verify":"复测 consoleErrors < T[consoleErrorMax]"},{"id":"R-RUN-008","layer":"L2","minTier":"T1","scope":"single","name":"页面崩溃或无响应","when":"runtime.crashed == true || runtime.interactiveMs > T['net.timeoutMs']","severity":"P0","impact":10,"effort":3,"fixTemplateId":"T-RECOVER","appliesTo":"all","status":"verified","verify":"复测 crashed == false 且 interactiveMs <= T[timeoutMs]"},{"id":"R-PERF-001","layer":"L3","minTier":"T2","scope":"single","name":"桌面档帧率低于下限","when":"perf.fpsDesktop < T['run.fpsDesktopMin']","severity":"P2","impact":5,"effort":3,"fixTemplateId":"T-DYNAMIC-RESOLUTION","appliesTo":["game"],"status":"verified","verify":"复测 fpsDesktop >= T[fpsDesktopMin]"},{"id":"R-PERF-002","layer":"L3","minTier":"T2","scope":"single","name":"低配档帧率低于下限","when":"perf.fpsLowTier < T['run.fpsLowTierMin']","severity":"P1","impact":8,"effort":4,"fixTemplateId":"T-LOW-TIER","appliesTo":["game"],"status":"verified","verify":"复测 fpsLowTier >= T[fpsLowTierMin]"},{"id":"R-PERF-003","layer":"L3","minTier":"T2","scope":"single","name":"长任务次数超阈","when":"perf.longTasks >= T['run.longTaskCountMax']","severity":"P2","impact":4,"effort":2,"fixTemplateId":"T-WORKER","appliesTo":"all","status":"verified","verify":"复测 longTasks < T[longTaskCountMax]"},{"id":"R-PERF-004","layer":"L3","minTier":"T2","scope":"single","name":"无加载期预热","when":"runtime.loadingPreheat == false","severity":"P3","impact":2,"effort":1,"fixTemplateId":"T-PREWARM","appliesTo":["game"],"status":"verified","verify":"复测 loadingPreheat == true"},{"id":"R-PERF-005","layer":"L3","minTier":"T0","scope":"single","name":"静态资源无 s-maxage","when":"T['perf.requireSMaxAge'] == true && perf.assetSMaxAgeSec < T['perf.cacheMinSMaxAgeSec']","severity":"P2","impact":4,"effort":2,"fixTemplateId":"T-CACHE-HEADERS","appliesTo":"all","status":"verified","verify":"两次采样后复测 assetSMaxAgeSec >= T[cacheMinSMaxAgeSec]"},{"id":"R-PERF-006","layer":"L3","minTier":"T0","scope":"single","name":"未启用 gzip/brotli 压缩","when":"T['perf.requireCompression'] == true && perf.assetsCompressed == false","severity":"P3","impact":2,"effort":1,"fixTemplateId":"T-COMPRESS","appliesTo":"all","status":"verified","verify":"复测 assetsCompressed == true"},{"id":"R-CMP-001","layer":"L4","minTier":"T1","scope":"single","name":"无画质降级路径","when":"perf.hasDowngradePath == false","severity":"P1","impact":7,"effort":3,"fixTemplateId":"T-TIER-SYSTEM","appliesTo":["game"],"status":"verified","verify":"复测 hasDowngradePath == true"},{"id":"R-CMP-002","layer":"L4","minTier":"T2","scope":"single","name":"禁用 WebGPU 后白屏","when":"perf.webgpuDegradedBlank == true","severity":"P0","impact":10,"effort":4,"fixTemplateId":"T-WEBGL-FALLBACK","appliesTo":["game"],"status":"verified","verify":"复测 webgpuDegradedBlank == false"},{"id":"R-CMP-003","layer":"L4","minTier":"T2","scope":"single","name":"低配注入后不降档直接崩溃","when":"perf.lowTierCrashes == true","severity":"P1","impact":8,"effort":4,"fixTemplateId":"T-RECOVER","appliesTo":["game"],"status":"verified","verify":"复测 lowTierCrashes == false"},{"id":"R-CMP-004","layer":"L4","minTier":"T1","scope":"single","name":"触屏无响应","when":"runtime.touchResponds == false","severity":"P1","impact":6,"effort":3,"fixTemplateId":"T-TOUCH","appliesTo":["game","tool"],"status":"verified","verify":"复测 touchResponds == true"},{"id":"R-CMP-005","layer":"L4","minTier":"T2","scope":"single","name":"强制横竖屏切换异常","when":"runtime.orientationOk == false","severity":"P2","impact":4,"effort":3,"fixTemplateId":"T-ORIENTATION","appliesTo":["game","tool"],"status":"verified","verify":"复测 orientationOk == true"},{"id":"R-CMP-007","layer":"L4","minTier":"T1","scope":"single","name":"AudioContext 处于 suspended","when":"runtime.audioContextSuspended == true","severity":"P2","impact":3,"effort":2,"fixTemplateId":"T-AUDIO-SESSION","appliesTo":"all","status":"verified","verify":"用户手势后复测 audioContextSuspended == false"},{"id":"R-SEO-001","layer":"L5","minTier":"T0","scope":"single","name":"缺少 JSON-LD 结构化数据","when":"content.jsonLdCount == 0","severity":"P2","impact":4,"effort":2,"fixTemplateId":"T-JSONLD","appliesTo":"all","status":"verified","verify":"复测 jsonLdCount > 0"},{"id":"R-SEO-002","layer":"L5","minTier":"T0","scope":"single","name":"JSON-LD 语法错误","when":"content.jsonLdParseErrors > 0","severity":"P1","impact":6,"effort":2,"fixTemplateId":"T-JSONLD","appliesTo":"all","status":"verified","verify":"复测 jsonLdParseErrors == 0"},{"id":"R-SEO-003","layer":"L5","minTier":"T0","scope":"single","name":"hydration 前后 DOM 空壳","when":"content.hydrationShell == true","severity":"P1","impact":6,"effort":3,"fixTemplateId":"T-SSG","appliesTo":"all","status":"pilot","verify":"复测 hydrationShell == false"},{"id":"R-SEO-004","layer":"L5","minTier":"T0","scope":"single","name":"缺少 title 或 description","when":"(content.titleLenLatin + content.titleLenCjk) == 0 || content.descriptionLen == 0","severity":"P2","impact":5,"effort":1,"fixTemplateId":"T-META","appliesTo":"all","status":"verified","verify":"复测 title 与 description 均非空"},{"id":"R-SEO-005","layer":"L5","minTier":"T0","scope":"single","name":"缺少 canonical","when":"content.canonicalPresent == false","severity":"P3","impact":3,"effort":1,"fixTemplateId":"T-META","appliesTo":"all","status":"verified","verify":"复测 canonicalPresent == true"},{"id":"R-SEO-006","layer":"L5","minTier":"T0","scope":"single","name":"robots.txt 或 sitemap 取不到","when":"seo.robotsStatus >= 400 || seo.sitemapStatus >= 400","severity":"P2","impact":5,"effort":2,"fixTemplateId":"T-SITEMAP","appliesTo":"all","status":"verified","verify":"复测 robotsStatus 与 sitemapStatus 均为 200"},{"id":"R-SEO-007","layer":"L5","minTier":"T0","scope":"single","name":"动态 chunk 404","when":"content.dynamicChunk404 > 0","severity":"P1","impact":7,"effort":3,"fixTemplateId":"T-CHECK-CF","appliesTo":"all","status":"verified","verify":"复测 dynamicChunk404 == 0"},{"id":"R-STB-001","layer":"L6","minTier":"T0","scope":"single","name":"复扫连续 2 次失败","when":"stability.consecutiveFailures >= 2","severity":"P0","impact":10,"effort":1,"fixTemplateId":"T-DEPLOY-FIX","appliesTo":"all","status":"verified","verify":"复测 consecutiveFailures == 0"},{"id":"R-STB-002","layer":"L6","minTier":"T0","scope":"single","name":"使用临时免费托管域特征","when":"stability.tempFreeHost == true","severity":"P2","impact":3,"effort":2,"fixTemplateId":"T-STABLE-HOST","appliesTo":"all","status":"verified","verify":"迁到自有域名后复测 tempFreeHost == false"},{"id":"R-STB-003","layer":"L6","minTier":"T0","scope":"single","name":"标题与域名精确撞名","when":"stability.titleDomainCollision == true","severity":"P2","impact":2,"effort":1,"fixTemplateId":"T-NAMING","appliesTo":"all","status":"verified","verify":"调整标题后复测 titleDomainCollision == false"},{"id":"R-SEC-001","layer":"L7","minTier":"T0","scope":"single","name":"HTTPS 页面混合加载 HTTP 资源","when":"content.mixedContent > 0","severity":"P1","impact":7,"effort":1,"fixTemplateId":"T-MIXED-CONTENT","appliesTo":"all","status":"verified","verify":"复测 mixedContent == 0"},{"id":"R-SEO-008","layer":"L5","minTier":"T0","scope":"single","name":"页面被 noindex","when":"content.noindex == true","severity":"P0","impact":10,"effort":1,"fixTemplateId":"T-META","appliesTo":"all","status":"verified","verify":"移除 noindex 后复测 noindex == false"},{"id":"R-SEO-009","layer":"L5","minTier":"T0","scope":"single","name":"H1 数量不等于期望值","when":"content.h1Count != T['seo.h1Expected']","severity":"P2","impact":4,"effort":1,"fixTemplateId":"T-META","appliesTo":["website","landing"],"status":"verified","verify":"复测 h1Count == T[h1Expected]"},{"id":"R-SEO-010","layer":"L5","minTier":"T0","scope":"single","name":"title 超长（按语言阈值）","when":"(meta.lang == 'cjk' && content.titleLenCjk > T['seo.titleMaxLenCJK']) || (meta.lang != 'cjk' && content.titleLenLatin > T['seo.titleMaxLenLatin'])","severity":"P3","impact":3,"effort":1,"fixTemplateId":"T-META","appliesTo":"all","status":"verified","verify":"复测 title 长度不超阈"},{"id":"R-SEO-011","layer":"L5","minTier":"T0","scope":"single","name":"description 超长","when":"content.descriptionLen > T['seo.descMaxLen']","severity":"P3","impact":2,"effort":1,"fixTemplateId":"T-META","appliesTo":"all","status":"verified","verify":"复测 descriptionLen <= T[descMaxLen]"},{"id":"R-SEO-012","layer":"L5","minTier":"T0","scope":"single","name":"图片缺 alt 比例过高","when":"content.imagesTotal >= T['seo.altMinImages'] && (content.imagesMissingAlt / content.imagesTotal) > T['seo.altMissingShare']","severity":"P3","impact":3,"effort":2,"fixTemplateId":"T-ALT","appliesTo":"all","status":"verified","verify":"补 alt 后复测比例 <= T[altMissingShare]"},{"id":"R-SEO-013","layer":"L5","minTier":"T0","scope":"single","name":"薄页（正文词数低于阈值）","when":"(meta.lang == 'cjk' && content.wordsCjk < T['seo.thinWordsCJK']) || (meta.lang != 'cjk' && content.wordsLatin < T['seo.thinWordsLatin'])","severity":"P2","impact":5,"effort":3,"fixTemplateId":"T-CONTENT","appliesTo":["website","landing"],"status":"verified","verify":"补正文后复测词数 >= 阈值"},{"id":"R-SEO-014","layer":"L5","minTier":"T0","scope":"single","name":"canonical 指向他址","when":"content.canonicalPresent == true && content.canonicalSelf == false && (T['seo.canonicalOffMode'] == 'non-self' || (T['seo.canonicalOffMode'] == 'cross-origin' && content.canonicalSameOrigin == false))","severity":"P1","impact":7,"effort":1,"fixTemplateId":"T-META","appliesTo":"all","status":"verified","verify":"改回自指后复测 canonicalSelf == true"},{"id":"R-SEO-015","layer":"L5","minTier":"T0","scope":"single","name":"robots.txt 全站封锁（仅认 User-agent: * 组）","when":"seo.robotsDisallowAll == true","severity":"P0","impact":10,"effort":1,"fixTemplateId":"T-SITEMAP","appliesTo":"all","status":"verified","verify":"放开 robots 后复测 robotsDisallowAll == false"},{"id":"R-SEO-016","layer":"L5","minTier":"T0","scope":"single","name":"robots.txt 挡住了 sitemap 里的 URL","when":"seo.sitemapDisallowed > 0","severity":"P0","impact":9,"effort":2,"fixTemplateId":"T-SITEMAP","appliesTo":"all","status":"verified","verify":"放开 Disallow 后复测 sitemapDisallowed == 0"},{"id":"R-SEO-017","layer":"L5","minTier":"T0","scope":"single","name":"sitemap 是 sitemapindex 且未展开","when":"seo.sitemapStatus == 200 && seo.sitemapIsIndex == true && seo.sitemapExpanded == false","severity":"P2","impact":4,"effort":2,"fixTemplateId":"T-SITEMAP","appliesTo":"all","status":"verified","verify":"展开子 sitemap 后复测 sitemapExpanded == true"},{"id":"R-SEO-018","layer":"L5","minTier":"T0","scope":"single","name":"sitemap 含跨站 URL","when":"seo.sitemapCrossHost > 0","severity":"P2","impact":4,"effort":1,"fixTemplateId":"T-SITEMAP","appliesTo":"all","status":"verified","verify":"剔除跨站 URL 后复测 sitemapCrossHost == 0"},{"id":"R-SEO-019","layer":"L5","minTier":"T0","scope":"single","name":"sitemap 列了 3xx 跳转 URL","when":"seo.sitemap3xx > 0","severity":"P2","impact":3,"effort":2,"fixTemplateId":"T-SITEMAP","appliesTo":"all","status":"verified","verify":"改用终点 URL 后复测 sitemap3xx == 0"},{"id":"R-SEO-020","layer":"L5","minTier":"T0","scope":"single","name":"sitemap 抽样到死链","when":"seo.sitemapSampled > 0 && seo.sitemapDead > T['seo.sitemapDeadTolerance']","severity":"P1","impact":6,"effort":2,"fixTemplateId":"T-SITEMAP","appliesTo":"all","status":"verified","verify":"清理 sitemap 死链后复测 sitemapDead <= T[sitemapDeadTolerance]"},{"id":"R-SEO-021","layer":"L5","minTier":"batch","scope":"batch","name":"sitemap 无 lastmod","when":"seo.sitemapUrlCount > T['seo.sitemapMinUrlsForLastmod'] && seo.sitemapLastmodCount == 0","severity":"P3","impact":3,"effort":2,"fixTemplateId":"T-SITEMAP","appliesTo":"all","status":"verified","verify":"补 lastmod 后复测 sitemapLastmodCount > 0"},{"id":"R-SEO-022","layer":"L6","minTier":"batch","scope":"batch","name":"孤儿页占比过高","when":"site.orphanShare > T['seo.orphanShareMax']","severity":"P2","impact":5,"effort":3,"fixTemplateId":"T-LINKGRAPH","appliesTo":"all","status":"verified","verify":"补站内链后复测 orphanShare <= T[orphanShareMax]"},{"id":"R-SEO-023","layer":"L6","minTier":"batch","scope":"batch","name":"点击深度超过阈值","when":"site.maxDepth > T['seo.crawlDepthMax']","severity":"P2","impact":4,"effort":3,"fixTemplateId":"T-LINKGRAPH","appliesTo":"all","status":"verified","verify":"缩短入口路径后复测 maxDepth <= T[crawlDepthMax]"},{"id":"R-SEO-024","layer":"L5","minTier":"batch","scope":"batch","name":"站内重复标题","when":"site.maxDupTitlePages >= T['seo.dupTitleMinCount']","severity":"P2","impact":4,"effort":2,"fixTemplateId":"T-META","appliesTo":"all","status":"verified","verify":"去重标题后复测 maxDupTitlePages < T[dupTitleMinCount]"},{"id":"R-SEO-025","layer":"L5","minTier":"batch","scope":"batch","name":"站点薄页占比过高","when":"site.thinShare > T['seo.thinShareMax']","severity":"P2","impact":5,"effort":3,"fixTemplateId":"T-CONTENT","appliesTo":"all","status":"verified","verify":"补正文后复测 thinShare <= T[thinShareMax]"}],"gdir":[{"id":"G-DIR-00a","name":"主链接不可用（404/5xx/非预期码）","minTier":"T0","when":"http.status != 200 && http.status != 403 && http.status != 405 && http.status != 429","onTrue":"reject","note":"404/5xx 判拒"},{"id":"G-DIR-00b","name":"主链接需人工确认（403/405/429）","minTier":"T0","when":"http.status == 403 || http.status == 405 || http.status == 429","onTrue":"review","note":"429 限流等不算死链"},{"id":"G-DIR-01a","name":"直链判定：首屏 canvas 占比不足","minTier":"T1","when":"gdir.canvasRatio < T['gdir.canvasRatioMin']","onTrue":"review","note":"启发式，标置信度低"},{"id":"G-DIR-01b","name":"直链判定：命中门户页/菜单/商店页特征","minTier":"T1","when":"gdir.isPortalPage == true","onTrue":"review","note":"启发式"},{"id":"G-DIR-02","name":"iframe 不可嵌入","minTier":"T0","when":"gdir.iframeEmbeddable == false","onTrue":"reject","note":"X-Frame-Options DENY/SAMEORIGIN 或 frame-ancestors 自限"},{"id":"G-DIR-03","name":"未全站 HTTPS / 含混合内容","minTier":"T0","when":"gdir.allHttps == false","onTrue":"reject","note":""},{"id":"G-DIR-04","name":"零门槛门禁：登录墙/付费墙/年龄门","minTier":"T1","when":"gdir.loginGate == true","onTrue":"reject","note":"DOM 特征 + 首帧交互探测"},{"id":"G-DIR-05","name":"触屏不可用","minTier":"T1","when":"gdir.touchReady == false","onTrue":"review","note":"启发式"},{"id":"G-DIR-06","name":"英文可玩（弱信号）","minTier":"T0","when":"gdir.englishCopy == false","onTrue":"review","note":"标「需人工确认」"},{"id":"G-DIR-07","name":"完成度/复访/版权/合规","minTier":"manual","when":null,"onTrue":"manual","note":"不机测，报告显式列「无法机测，需人工复核」"}],"pageTypes":["website","landing","game","tool"],"forbiddenPatterns":["craftisle","game.craftisle","craftTrack","hreflang_missing_hosts","SEEDS","HOSTS","bucket"]};
const __THRESHOLDS__ = {"schema":"indexguard.thresholds/v1","rulesVersion":"1.1.0","notes":"所有阈值默认给值、用户可手填；grade=standard 表示有公开标准，empirical 表示经验值/惯例。min/max 为硬校验范围。已锁决策：gdir 全量开放；longTaskMs 默认 200（50 为标准定义）；canonicalOffMode 默认 cross-origin；thin 默认 150/300；h1 对 game/tool 页面类型豁免（见 rules.json appliesTo）。","items":{"net.redirectMaxHops":{"default":3,"min":1,"max":10,"unit":"hops","grade":"empirical","label":"重定向上限跳数","note":"无官方上限，通行 3 跳内"},"net.ttfbMs":{"default":1500,"min":200,"max":5000,"unit":"ms","grade":"standard","label":"TTFB 判定线","note":"web.dev: good ≤800ms / poor >1800ms；判定线取中间 1500ms"},"net.singleFileMaxMB":{"default":3,"min":0.5,"max":20,"unit":"MB","grade":"empirical","label":"单文件体积上限","note":"首屏资源经验线"},"net.externalRequestsMax":{"default":0,"min":0,"max":50,"unit":"count","grade":"empirical","label":"外部请求上限（仅零素材工具页）","note":"仅 pageType=tool 生效"},"net.tlsExpiryDays":{"default":14,"min":1,"max":90,"unit":"days","grade":"empirical","label":"TLS 剩余天数下限","note":""},"net.timeoutMs":{"default":45000,"min":15000,"max":120000,"unit":"ms","grade":"empirical","label":"单页扫描超时","note":"结构参数"},"run.firstFrameFailMs":{"default":8000,"min":1000,"max":30000,"unit":"ms","grade":"empirical","label":"首帧失败线","note":""},"run.firstFrameWarnMs":{"default":5000,"min":500,"max":15000,"unit":"ms","grade":"empirical","label":"首帧警告线","note":""},"run.consoleErrorMax":{"default":3,"min":1,"max":50,"unit":"count","grade":"empirical","label":"console error 上限","note":""},"run.pageErrorMax":{"default":0,"min":0,"max":10,"unit":"count","grade":"empirical","label":"未捕获页面错误上限","note":"0 = 有错即报"},"run.fpsDesktopMin":{"default":30,"min":15,"max":60,"unit":"fps","grade":"empirical","label":"桌面档帧率下限","note":""},"run.fpsLowTierMin":{"default":15,"min":5,"max":60,"unit":"fps","grade":"empirical","label":"低配档帧率下限","note":""},"run.longTaskMs":{"default":200,"min":50,"max":1000,"unit":"ms","grade":"standard","label":"长任务判定线","note":"标准定义 >50ms；判定线取 200ms（已锁决策 D2）"},"run.longTaskCountMax":{"default":3,"min":1,"max":30,"unit":"count","grade":"empirical","label":"长任务次数上限","note":""},"perf.requireSMaxAge":{"default":true,"type":"boolean","grade":"empirical","label":"是否检查 s-maxage","note":""},"perf.cacheMinSMaxAgeSec":{"default":3600,"min":60,"max":86400,"unit":"s","grade":"empirical","label":"s-maxage 最低秒数","note":""},"perf.lcpMs":{"default":2500,"min":1000,"max":6000,"unit":"ms","grade":"standard","label":"LCP 上限","note":"web.dev Core Web Vitals"},"perf.clsMax":{"default":0.1,"min":0.01,"max":0.5,"unit":"score","grade":"standard","label":"CLS 上限","note":"web.dev Core Web Vitals"},"perf.requireCompression":{"default":true,"type":"boolean","grade":"empirical","label":"是否检查压缩","note":""},"seo.titleMaxLenLatin":{"default":60,"min":30,"max":120,"unit":"char","grade":"empirical","label":"title 上限（拉丁）","note":""},"seo.titleMaxLenCJK":{"default":30,"min":15,"max":60,"unit":"char","grade":"empirical","label":"title 上限（CJK）","note":""},"seo.descMaxLen":{"default":160,"min":70,"max":320,"unit":"char","grade":"empirical","label":"description 上限","note":""},"seo.h1Expected":{"default":1,"min":0,"max":3,"unit":"count","grade":"empirical","label":"期望 H1 数量","note":"game/tool 页面类型豁免"},"seo.thinWordsLatin":{"default":150,"min":50,"max":1000,"unit":"words","grade":"empirical","label":"薄页词数（拉丁）","note":"已锁决策 D4"},"seo.thinWordsCJK":{"default":300,"min":100,"max":2000,"unit":"chars","grade":"empirical","label":"薄页字数（CJK）","note":"已锁决策 D4"},"seo.altMissingShare":{"default":0.5,"min":0.1,"max":1,"unit":"ratio","grade":"empirical","label":"缺 alt 图片占比阈值","note":""},"seo.altMinImages":{"default":3,"min":1,"max":20,"unit":"count","grade":"empirical","label":"触发检查的最少图片数","note":""},"seo.canonicalOffMode":{"default":"cross-origin","enum":["cross-origin","non-self","off"],"grade":"empirical","label":"canonical 他指判定口径","note":"已锁决策 D3"},"seo.sitemapSampleSize":{"default":12,"min":3,"max":50,"unit":"count","grade":"empirical","label":"sitemap 抽样条数","note":""},"seo.sitemapDeadTolerance":{"default":0,"min":0,"max":5,"unit":"count","grade":"empirical","label":"sitemap 抽样死链容忍数","note":""},"seo.sitemapMinUrlsForLastmod":{"default":50,"min":1,"max":1000,"unit":"count","grade":"empirical","label":"检查 lastmod 的最少 URL 数","note":""},"seo.crawlDepthMax":{"default":3,"min":1,"max":6,"unit":"depth","grade":"empirical","label":"最大点击深度","note":""},"seo.orphanShareMax":{"default":0.1,"min":0,"max":1,"unit":"ratio","grade":"empirical","label":"孤儿页占比上限","note":""},"seo.dupTitleMinCount":{"default":2,"min":2,"max":10,"unit":"count","grade":"empirical","label":"重复标题最少页数","note":""},"seo.thinShareMax":{"default":0.1,"min":0,"max":1,"unit":"ratio","grade":"empirical","label":"薄页占比上限","note":""},"gdir.canvasRatioMin":{"default":0.4,"min":0,"max":1,"unit":"ratio","grade":"empirical","label":"首屏 canvas 占比下限","note":"已锁决策 D1：全量开放"},"gdir.firstInteractionMs":{"default":5000,"min":1000,"max":15000,"unit":"ms","grade":"empirical","label":"首屏可交互时限","note":""},"scan.batchMax":{"default":50,"min":1,"max":500,"unit":"count","grade":"empirical","label":"批量队列上限","note":"计划值：Free/Pro 50 · Studio 200 · Team 500"},"scan.lowTierCpuThrottle":{"default":4,"min":1,"max":20,"unit":"x","grade":"empirical","label":"低配 CPU 降速倍数","note":""},"scan.lowTierNetwork":{"default":"Slow 4G","enum":["Slow 4G","Fast 4G","3G"],"grade":"empirical","label":"低配网络档","note":"","type":"string"},"scan.desktopViewport":{"default":"1280x900","min":640,"max":4096,"grade":"empirical","label":"桌面视口","note":"","type":"string"},"scan.mobileViewport":{"default":"390x844","min":640,"max":4096,"grade":"empirical","label":"移动视口","note":"","type":"string"},"scan.freeDailyLimit":{"default":10,"min":1,"max":100,"unit":"count","grade":"empirical","label":"免费版每日扫描次数","note":"远端可调"}}};
// ---- engine/src/thresholds.js ----
// 阈值配置：默认值 + 用户覆盖（手填）校验 + 指纹 + 差异清单
function fnv1a(str) {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, '0');
}
function buildThresholds(thresholdsDoc, overrides = {}) {
  const items = thresholdsDoc.items;
  const values = {};
  const errors = [];
  const clean = {};
  for (const [key, item] of Object.entries(items)) {
    values[key] = item.default;
  }
  for (const [key, raw] of Object.entries(overrides || {})) {
    const item = items[key];
    if (!item) { errors.push({ key, msg: 'unknown threshold key' }); continue; }
    let v = raw;
    if (item.type === 'boolean') {
      if (typeof v !== 'boolean') { errors.push({ key, msg: 'must be boolean' }); continue; }
      clean[key] = v; values[key] = v; continue;
    }
    if (item.enum) {
      if (!item.enum.includes(v)) { errors.push({ key, msg: `must be one of ${item.enum.join('|')}` }); continue; }
      clean[key] = v; values[key] = v; continue;
    }
    if (typeof v === 'string' && v.trim() !== '' && !Number.isNaN(Number(v))) v = Number(v);
    if (typeof v !== 'number' || Number.isNaN(v)) { errors.push({ key, msg: 'must be number' }); continue; }
    if (item.min !== undefined && v < item.min) { errors.push({ key, msg: `below min ${item.min}` }); continue; }
    if (item.max !== undefined && v > item.max) { errors.push({ key, msg: `above max ${item.max}` }); continue; }
    clean[key] = v; values[key] = v;
  }
  const sorted = Object.keys(clean).sort();
  const canonical = JSON.stringify(sorted.map((k) => [k, clean[k]]));
  const diff = sorted
    .filter((k) => clean[k] !== items[k].default)
    .map((k) => ({ key: k, def: items[k].default, used: clean[k], label: items[k].label }));
  return {
    values, overrides: clean, errors, diff,
    isDefault: diff.length === 0,
    hash: fnv1a(canonical || 'default'),
  };
}
function defaultValues(thresholdsDoc) {
  const v = {};
  for (const [k, item] of Object.entries(thresholdsDoc.items)) v[k] = item.default;
  return v;
}

// ---- engine/src/expr.js ----
// 轻量表达式求值器：不依赖 eval / new Function（MV3 CSP 禁 eval）
// 语法：数字、字符串、布尔、括号、一元 ! -、算术 + - * /、比较 == != > >= < <=、逻辑 && ||
// 路径：a.b.c 从 metrics 根取值；T['key'] 从阈值表取值。解析期同时收集引用路径用于「未测」判定。

class ExprError extends Error {}

function tokenize(src) {
  const tokens = [];
  let i = 0;
  const isDigit = (c) => c >= '0' && c <= '9';
  const isIdent = (c) => /[A-Za-z_$]/.test(c);
  const isIdentPart = (c) => /[A-Za-z0-9_$.]/.test(c);
  while (i < src.length) {
    const c = src[i];
    if (c === ' ' || c === '\t' || c === '\n' || c === '\r') { i++; continue; }
    if (isDigit(c)) {
      let j = i; while (j < src.length && (isDigit(src[j]) || src[j] === '.')) j++;
      tokens.push({ t: 'num', v: Number(src.slice(i, j)) }); i = j; continue;
    }
    if (c === "'" || c === '"') {
      const q = c; let j = i + 1; let s = '';
      while (j < src.length && src[j] !== q) { s += src[j]; j++; }
      if (j >= src.length) throw new ExprError('unterminated string');
      tokens.push({ t: 'str', v: s }); i = j + 1; continue;
    }
    if (isIdent(c)) {
      let j = i; while (j < src.length && isIdentPart(src[j])) j++;
      tokens.push({ t: 'ident', v: src.slice(i, j) }); i = j; continue;
    }
    const two = src.slice(i, i + 2);
    if (['&&', '||', '==', '!=', '>=', '<='].includes(two)) { tokens.push({ t: 'op', v: two }); i += 2; continue; }
    if ('+-*/()[]<>!'.includes(c)) { tokens.push({ t: 'op', v: c }); i++; continue; }
    throw new ExprError(`unexpected char: ${c} at ${i}`);
  }
  tokens.push({ t: 'eof' });
  return tokens;
}
function parseExpr(src) {
  const tokens = tokenize(src);
  let p = 0;
  const refs = new Set();
  const peek = () => tokens[p];
  const eat = (v) => {
    const tok = tokens[p];
    if (v !== undefined && (tok.t !== 'op' || tok.v !== v)) throw new ExprError(`expected ${v}, got ${JSON.stringify(tok)}`);
    p++; return tok;
  };
  const accepted = (v) => peek().t === 'op' && peek().v === v;

  function parseOr() {
    let left = parseAnd();
    while (accepted('||')) { eat('||'); left = { k: 'bin', op: '||', l: left, r: parseAnd() }; }
    return left;
  }
  function parseAnd() {
    let left = parseCmp();
    while (accepted('&&')) { eat('&&'); left = { k: 'bin', op: '&&', l: left, r: parseCmp() }; }
    return left;
  }
  function parseCmp() {
    let left = parseAdd();
    while (peek().t === 'op' && ['==', '!=', '>', '>=', '<', '<='].includes(peek().v)) {
      const op = eat().v; left = { k: 'bin', op, l: left, r: parseAdd() };
    }
    return left;
  }
  function parseAdd() {
    let left = parseMul();
    while (peek().t === 'op' && (peek().v === '+' || peek().v === '-')) {
      const op = eat().v; left = { k: 'bin', op, l: left, r: parseMul() };
    }
    return left;
  }
  function parseMul() {
    let left = parseUnary();
    while (peek().t === 'op' && (peek().v === '*' || peek().v === '/')) {
      const op = eat().v; left = { k: 'bin', op, l: left, r: parseUnary() };
    }
    return left;
  }
  function parseUnary() {
    if (accepted('!')) { eat('!'); return { k: 'not', e: parseUnary() }; }
    if (accepted('-')) { eat('-'); return { k: 'neg', e: parseUnary() }; }
    return parsePrimary();
  }
  function parsePrimary() {
    const t = peek();
    if (t.t === 'num') { eat(); return { k: 'num', v: t.v }; }
    if (t.t === 'str') { eat(); return { k: 'str', v: t.v }; }
    if (t.t === 'op' && t.v === '(') { eat('('); const e = parseOr(); eat(')'); return e; }
    if (t.t === 'ident') {
      eat();
      if (t.v === 'true') return { k: 'bool', v: true };
      if (t.v === 'false') return { k: 'bool', v: false };
      if (t.v === 'T') {
        eat('['); const key = peek();
        if (key.t !== 'str') throw new ExprError('T[...] requires string key');
        eat(); eat(']');
        refs.add(`T:${key.v}`);
        return { k: 'th', key: key.v };
      }
      refs.add(t.v);
      return { k: 'path', p: t.v };
    }
    throw new ExprError(`unexpected token ${JSON.stringify(t)}`);
  }

  const ast = parseOr();
  if (peek().t !== 'eof') throw new ExprError(`trailing token ${JSON.stringify(peek())}`);
  return { ast, refs: [...refs] };
}

function getPath(root, p) {
  const parts = p.split('.');
  let cur = root;
  for (const part of parts) {
    if (cur === null || cur === undefined) return undefined;
    cur = cur[part];
  }
  return cur;
}
function evalAst(ast, metrics, thresholds) {
  switch (ast.k) {
    case 'num': case 'str': case 'bool': return ast.v;
    case 'path': {
      const v = getPath(metrics, ast.p);
      if (v === undefined) throw new ExprError(`MISSING:${ast.p}`);
      return v;
    }
    case 'th': {
      if (!(ast.key in thresholds)) throw new ExprError(`MISSING_T:${ast.key}`);
      return thresholds[ast.key];
    }
    case 'not': return !evalAst(ast.e, metrics, thresholds);
    case 'neg': return -evalAst(ast.e, metrics, thresholds);
    case 'bin': {
      const { op, l, r } = ast;
      if (op === '&&') { const lv = evalAst(l, metrics, thresholds); return lv ? !!evalAst(r, metrics, thresholds) : false; }
      if (op === '||') { const lv = evalAst(l, metrics, thresholds); return lv ? true : !!evalAst(r, metrics, thresholds); }
      const a = evalAst(l, metrics, thresholds);
      const b = evalAst(r, metrics, thresholds);
      switch (op) {
        case '==': return a === b;
        case '!=': return a !== b;
        case '>': return a > b;
        case '>=': return a >= b;
        case '<': return a < b;
        case '<=': return a <= b;
        case '+': return a + b;
        case '-': return a - b;
        case '*': return a * b;
        case '/': return a / b;
        default: throw new ExprError(`unknown op ${op}`);
      }
    }
    default: throw new ExprError(`bad ast ${ast.k}`);
  }
}
function missingRefs(refs, metrics, thresholds) {
  const missing = [];
  for (const r of refs) {
    if (r.startsWith('T:')) { if (!(r.slice(2) in thresholds)) missing.push(r); continue; }
    if (getPath(metrics, r) === undefined) missing.push(r);
  }
  return missing;
}


// ---- engine/src/evaluate.js ----
// 确定性规则引擎：evaluate(metrics, rulesDoc, thresholds, options)
// 纯函数：同 metrics + 同 thresholds → 逐字段一致输出；改阈值只重算、不重扫。


const TIER_ORDER = { T0: 0, T1: 1, T2: 2 };

const astCache = new Map();
function compiled(rule) {
  if (!astCache.has(rule.when)) astCache.set(rule.when, parseExpr(rule.when));
  return astCache.get(rule.when);
}

function appliesToPage(rule, pageType) {
  return rule.appliesTo === 'all' || (Array.isArray(rule.appliesTo) && rule.appliesTo.includes(pageType));
}

function tierOk(minTier, deviceTier) {
  if (minTier === 'batch' || minTier === 'manual') return true;
  return TIER_ORDER[deviceTier] >= TIER_ORDER[minTier];
}

function applyOneRule(rule, metrics, thresholds) {
  const { ast, refs } = compiled(rule);
  const miss = missingRefs(refs, metrics, thresholds.values);
  if (miss.length) return { status: 'not_measured', missing: miss };
  try {
    const v = evalAst(ast, metrics, thresholds.values);
    return { status: v ? 'fail' : 'pass' };
  } catch (e) {
    if (e instanceof ExprError) return { status: 'not_measured', missing: [String(e.message)] };
    throw e;
  }
}

function scoreWith(metrics, rules, pageType, mode, deviceTier, thresholds, scoring) {
  const dims = scoring.dimensions;
  const layerToDim = {};
  for (const [dim, d] of Object.entries(dims)) for (const layer of d.layers) layerToDim[layer] = dim;

  const acc = {};
  for (const dim of Object.keys(dims)) acc[dim] = { weight: dims[dim].weight, impactAll: 0, impactFail: 0 };

  const results = new Map();
  for (const rule of rules) {
    if (rule.scope === 'batch' && mode !== 'batch') { results.set(rule.id, { status: 'not_applicable', why: 'scope' }); continue; }
    if (!appliesToPage(rule, pageType)) { results.set(rule.id, { status: 'not_applicable', why: 'pageType' }); continue; }
    if (rule.minTier !== 'batch' && !tierOk(rule.minTier, deviceTier)) { results.set(rule.id, { status: 'not_measured', why: `needs ${rule.minTier}` }); continue; }
    const r = applyOneRule(rule, metrics, thresholds);
    results.set(rule.id, r);
    if (r.status === 'not_measured') continue;
    if (rule.status === 'pilot') continue; // 试点规则只警告，不计分
    const dim = layerToDim[rule.layer];
    if (!dim) continue;
    acc[dim].impactAll += rule.impact;
    if (r.status === 'fail') acc[dim].impactFail += rule.impact;
  }

  // 有证据的维度才计入（维度下零条已评估规则 → 该维度权重不计入分母，避免"无证据也给满分"）
  let got = 0;
  let max = 0;
  const byDimension = {};
  for (const [dim, a] of Object.entries(acc)) {
    if (a.impactAll === 0) { byDimension[dim] = null; continue; }
    const ok = 1 - a.impactFail / a.impactAll;
    byDimension[dim] = Math.round(a.weight * ok * 10) / 10;
    got += a.weight * ok;
    max += a.weight;
  }
  const total = max === 0 ? 0 : Math.round((100 * got / max) * 10) / 10;
  const bands = scoring.gradeBands;
  const grade = total >= bands.A ? 'A' : total >= bands.B ? 'B' : total >= bands.C ? 'C' : 'D';
  return { total, byDimension, grade };
}

function evaluateGdir(gdir, metrics, thresholds, deviceTier) {
  const checks = [];
  let hasReject = false;
  let hasPending = false;
  for (const g of gdir) {
    if (!g.when) {
      // 不可机测项：显式列出供人工复核，但不阻断 ADMIT（不是失败，也不当通过）
      checks.push({ id: g.id, name: g.name, status: 'manual', note: g.note });
      continue;
    }
    if (g.minTier !== 'manual' && !tierOk(g.minTier, deviceTier)) {
      checks.push({ id: g.id, name: g.name, status: 'needs_tier', note: `需 ${g.minTier} 档` });
      hasPending = true;
      continue;
    }
    const { ast, refs } = compiled(g);
    const miss = missingRefs(refs, metrics, thresholds.values);
    if (miss.length) {
      checks.push({ id: g.id, name: g.name, status: 'unmeasured', note: `缺指标 ${miss.join(',')}` });
      hasPending = true;
      continue;
    }
    const hit = Boolean(evalAst(ast, metrics, thresholds.values));
    if (hit) {
      checks.push({ id: g.id, name: g.name, status: g.onTrue, note: g.note });
      if (g.onTrue === 'reject') hasReject = true; else hasPending = true;
    } else {
      checks.push({ id: g.id, name: g.name, status: 'pass', note: g.note });
    }
  }
  const verdict = hasReject ? 'REJECT' : hasPending ? 'REVIEW' : 'ADMIT';
  return { verdict, checks };
}
function evaluate(metrics, rulesDoc, thresholdsDoc, options = {}) {
  const mode = options.mode || 'single'; // 'single' | 'batch'
  const deviceTier = options.deviceTier || (metrics.meta && metrics.meta.tier) || 'T2';
  const thresholds = options.thresholds || buildThresholds(thresholdsDoc, options.overrides || {});
  if (thresholds.errors && thresholds.errors.length) {
    throw new Error('Invalid thresholds: ' + JSON.stringify(thresholds.errors));
  }
  const pageType = (metrics.meta && metrics.meta.pageType) || 'website';
  const rules = rulesDoc.rules;

  const issues = [];
  const notMeasured = [];
  const notApplicable = [];
  let evaluated = 0;

  for (const rule of rules) {
    const r = applyOneRuleCached(rule, metrics, thresholds, pageType, mode, deviceTier);
    if (r.status === 'not_applicable') { notApplicable.push({ ruleId: rule.id, why: r.why }); continue; }
    if (r.status === 'not_measured') { notMeasured.push({ ruleId: rule.id, missing: r.missing, why: r.why }); continue; }
    evaluated += 1;
    if (r.status === 'fail') {
      issues.push({
        ruleId: rule.id,
        name: rule.name,
        layer: rule.layer,
        minTier: rule.minTier,
        severity: rule.severity,
        impact: rule.impact,
        effort: rule.effort,
        fixTemplateId: rule.fixTemplateId,
        pilot: rule.status === 'pilot',
        verify: rule.verify,
        when: rule.when,
      });
    }
  }

  // 评分（自定义口径）
  const score = scoreWith(metrics, rules, pageType, mode, deviceTier, thresholds, rulesDoc.scoring);
  // 默认口径（永远保留，独立计算）
  const defThresholds = { values: defaultValues(thresholdsDoc), diff: [], isDefault: true, hash: 'default' };
  const scoreDef = scoreWith(metrics, rules, pageType, mode, deviceTier, defThresholds, rulesDoc.scoring);

  const vetoed = issues.some((i) => i.severity === 'P0' && !i.pilot);
  const grade = vetoed ? 'D' : score.grade;
  const gradeDefault = scoreDef.grade;
  const vetoedDefault = (() => {
    // 默认口径下是否也有 P0 失败
    let v = false;
    for (const rule of rules) {
      if (rule.scope === 'batch' && mode !== 'batch') continue;
      if (!appliesToPage(rule, pageType)) continue;
      if (rule.minTier !== 'batch' && !tierOk(rule.minTier, deviceTier)) continue;
      if (rule.status === 'pilot') continue;
      const r = applyOneRule(rule, metrics, defThresholds);
      if (r.status === 'fail' && rule.severity === 'P0') { v = true; break; }
    }
    return v;
  })();

  const admission = evaluateGdir(rulesDoc.gdir, metrics, thresholds, deviceTier);

  return {
    schema: 'indexguard.report/v1',
    rulesVersion: rulesDoc.rulesVersion,
    meta: {
      url: metrics.meta && metrics.meta.url,
      finalUrl: metrics.meta && metrics.meta.finalUrl,
      pageType,
      lang: metrics.meta && metrics.meta.lang,
      mode,
      deviceTier,
      scannedAt: metrics.meta && metrics.meta.scannedAt,
    },
    thresholdsHash: thresholds.hash,
    isDefaultThresholds: thresholds.isDefault,
    thresholdDiff: thresholds.diff,
    issues,
    notMeasured,
    notApplicableCount: notApplicable.length,
    counts: { totalRules: rules.length, evaluated, failed: issues.length, passed: evaluated - issues.length, notMeasured: notMeasured.length, notApplicable: notApplicable.length },
    coveragePct: Math.round((evaluated / rules.length) * 100),
    score: score.total,
    byDimension: score.byDimension,
    grade,
    scoreDefault: scoreDef.total,
    byDimensionDefault: scoreDef.byDimension,
    gradeDefault: vetoedDefault ? 'D' : gradeDefault,
    vetoed,
    admission,
  };
}

function applyOneRuleCached(rule, metrics, thresholds, pageType, mode, deviceTier) {
  if (rule.scope === 'batch' && mode !== 'batch') return { status: 'not_applicable', why: 'scope' };
  if (!appliesToPage(rule, pageType)) return { status: 'not_applicable', why: 'pageType' };
  if (rule.minTier !== 'batch' && !tierOk(rule.minTier, deviceTier)) return { status: 'not_measured', why: `needs ${rule.minTier}` };
  return applyOneRule(rule, metrics, thresholds);
}
function recompute(metrics, rulesDoc, thresholdsDoc, options = {}) {
  return evaluate(metrics, rulesDoc, thresholdsDoc, options);
}

// ---- extension/probe/parsers.js ----
// 纯函数解析器（无 DOM / 无浏览器 API）——sidepanel 与 Node 测试共用
function isCjkLang(langCode) {
  const l = String(langCode || '').toLowerCase();
  return l.startsWith('zh') || l.startsWith('ja') || l.startsWith('ko');
}

const CJK_RE = /[\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uac00-\ud7af\uf900-\ufaff]/g;
function countCjk(str) {
  const m = String(str || '').match(CJK_RE);
  return m ? m.length : 0;
}

// 语言无关计数：CJK 按字计，拉丁按词计（Intl.Segmenter 可用时用它，否则退化到正则）
function countWords(text) {
  const s = String(text || '');
  const cjk = countCjk(s);
  let latin = 0;
  try {
    if (typeof Intl !== 'undefined' && Intl.Segmenter) {
      const seg = new Intl.Segmenter('und', { granularity: 'word' });
      for (const part of seg.segment(s)) {
        if (part.isWordLike && countCjk(part.segment) === 0) latin += 1;
      }
    } else {
      const m = s.match(/[A-Za-z0-9À-ÿ][A-Za-z0-9À-ÿ'_-]*/g);
      latin = m ? m.length : 0;
    }
  } catch (e) {
    const m = s.match(/[A-Za-z0-9À-ÿ]+/g);
    latin = m ? m.length : 0;
  }
  return { cjk, latin };
}
function titleLengths(title) {
  const cjk = countCjk(title);
  const total = String(title || '').length;
  return { cjk, latin: Math.max(0, total - cjk) };
}

// robots.txt 解析：只认 User-agent: * 组判全站封锁；Sitemap 声明全局收集
function parseRobots(text) {
  const lines = String(text || '').split(/\r?\n/);
  const groups = [];
  const sitemaps = [];
  let cur = null;
  let expectingUa = false;
  for (const raw of lines) {
    const line = raw.replace(/#.*$/, '').trim();
    if (!line) continue;
    const idx = line.indexOf(':');
    if (idx < 0) continue;
    const key = line.slice(0, idx).trim().toLowerCase();
    const val = line.slice(idx + 1).trim();
    if (key === 'user-agent') {
      if (!cur || !expectingUa) { cur = { uas: [], rules: [] }; groups.push(cur); expectingUa = true; }
      cur.uas.push(val.toLowerCase());
      continue;
    }
    expectingUa = false;
    if (key === 'sitemap') { sitemaps.push(val); continue; }
    if (key === 'disallow' || key === 'allow') {
      if (cur) cur.rules.push({ type: key, path: val });
    }
  }
  const star = groups.find((g) => g.uas.includes('*'));
  let disallowAll = false;
  if (star) {
    const dis = star.rules.filter((r) => r.type === 'disallow' && r.path === '/');
    const allow = star.rules.filter((r) => r.type === 'allow' && r.path !== '');
    disallowAll = dis.length > 0 && allow.length === 0;
  }
  return { groups, sitemaps, disallowAll };
}

function robotPathMatch(pattern, path) {
  if (!pattern) return false;
  let re = '';
  for (const ch of pattern) {
    if (ch === '*') re += '.*';
    else if (ch === '$') re += '$';
    else re += ch.replace(/[.+?^${}()|[\]\\]/g, '\\$&');
  }
  return new RegExp('^' + re).test(path);
}
function isDisallowedByRobots(robots, urlObj) {
  const star = robots.groups.find((g) => g.uas.includes('*'));
  if (!star) return false;
  const path = urlObj.pathname + urlObj.search;
  const hits = star.rules.filter((r) => r.type === 'disallow' && r.path && robotPathMatch(r.path, path));
  const allows = star.rules.filter((r) => r.type === 'allow' && r.path && robotPathMatch(r.path, path));
  if (!hits.length) return false;
  const longest = (list) => Math.max(...list.map((r) => r.path.length));
  return longest(hits) >= (allows.length ? longest(allows) : -1);
}

// sitemap / sitemapindex 解析
function parseSitemap(xml) {
  const text = String(xml || '');
  const isIndex = /<sitemapindex[\s>]/i.test(text);
  const locs = [...text.matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/gi)].map((m) => m[1].replace(/&amp;/g, '&'));
  if (isIndex) return { isIndex: true, sitemaps: locs, urls: [] };
  const urls = [];
  const blocks = text.match(/<url>[\s\S]*?<\/url>/gi) || [];
  for (const b of blocks) {
    const loc = (b.match(/<loc>\s*([^<\s]+)\s*<\/loc>/i) || [])[1];
    const lastmod = (b.match(/<lastmod>\s*([^<\s]+)\s*<\/lastmod>/i) || [])[1] || null;
    if (loc) urls.push({ loc: loc.replace(/&amp;/g, '&'), lastmod });
  }
  return { isIndex: false, sitemaps: [], urls };
}
function parseCacheControl(header) {
  const m = String(header || '').match(/s-maxage\s*=\s*(\d+)/i);
  return m ? Number(m[1]) : null;
}
function isCompressed(encoding) {
  return /gzip|br|deflate|zstd/i.test(String(encoding || ''));
}

// iframe 可嵌入性：X-Frame-Options 非 DENY/SAMEORIGIN，且 CSP frame-ancestors 不含 'self'/'none'
function isIframeEmbeddable(headers) {
  const h = (k) => String(headers[k] || '');
  const xfo = h('x-frame-options').toLowerCase();
  if (xfo.includes('deny') || xfo.includes('sameorigin')) return false;
  const csp = h('content-security-policy').toLowerCase();
  const fa = csp.match(/frame-ancestors([^;]*)/);
  if (fa) {
    const v = fa[1];
    if (/(^|\s)('none'|'self')(\s|$)/.test(v)) return false;
  }
  return true;
}
function isNoindexHeader(headers) {
  return /noindex/i.test(String(headers['x-robots-tag'] || ''));
}

// 状态码分类（借 linkcheck 的成熟口径）
function classifyStatus(code) {
  if (code >= 200 && code < 300) return 'alive';
  if ([403, 405, 429].includes(code)) return 'review';
  if (code >= 500) return 'dead';
  if (code === 404 || code === 410) return 'dead';
  if (code >= 300 && code < 400) return 'redirect';
  return 'dead';
}
function sameOrigin(a, b) {
  try { return new URL(a).origin === new URL(b).origin; } catch (e) { return false; }
}
function hostOf(u) {
  try { return new URL(u).host; } catch (e) { return ''; }
}
function normalizeTitle(t) {
  return String(t || '').trim().toLowerCase().replace(/\s+/g, ' ');
}
// 主机名启发式（与 CLI 共用）：临时免费托管主机 / 标题与域名撞词
const TEMP_FREE_HOSTS = ['vercel.app', 'netlify.app', 'github.io', 'pages.dev', 'web.app', 'firebaseapp.com', 'surge.sh', 'tiiny.host', '000webhostapp.com', 'herokuapp.com', 'onrender.com', 'glitch.me', 'replit.app', 'trycloudflare.com', 'ngrok-free.app', 'ngrok.app', 'fly.dev', 'workers.dev', 'gitlab.io', 'now.sh'];
function hostHeuristics(url, titleText) {
  let host = '';
  try { host = new URL(url).hostname.toLowerCase(); } catch (e) {}
  const loopback = !host || host === 'localhost' || host === '127.0.0.1' || host === '::1' || /^10\.|^192\.168\.|^172\.(1[6-9]|2\d|3[01])\./.test(host);
  if (loopback) return { tempFreeHost: false, titleDomainCollision: false };
  const tempFreeHost = TEMP_FREE_HOSTS.some((x) => host === x || host.endsWith('.' + x));
  const norm = (x) => String(x || '').toLowerCase().replace(/[\s\-_.|·—–]+/g, '');
  const t = norm(titleText);
  const labels = host.split('.').filter(Boolean);
  const candidates = new Set([norm(host), norm(labels[labels.length - 2] || '')]);
  const titleDomainCollision = Boolean(t) && [...candidates].some((c) => c && c === t);
  return { tempFreeHost, titleDomainCollision };
}


// ---- extension/probe/page.probes.js ----
// 注入目标页的探针函数（executeScript.func 序列化执行 → 函数体内不得引用外部闭包）
// mainProbe → world:'MAIN'（需要页面环境的 navigator.gpu / WebGL / performance / rAF / canvas 尺寸）
function mainProbe() {
  return (async () => {
    const out = {};
    try {
      const canvases = Array.from(document.querySelectorAll('canvas'));
      out.canvasCount = canvases.length;
      let maxRatio = 0;
      let visible = false;
      const vw = window.innerWidth || 1;
      const vh = window.innerHeight || 1;
      for (const c of canvases) {
        const r = c.getBoundingClientRect();
        if (r.width > 0 && r.height > 0) {
          visible = true;
          const ratio = (Math.min(r.width, vw) * Math.min(r.height, vh)) / (vw * vh);
          if (ratio > maxRatio) maxRatio = ratio;
        }
      }
      out.canvasVisible = visible;
      out.canvasRatio = Math.round(Math.min(1, maxRatio) * 1000) / 1000;

      // WebGL2 回退可用性
      try {
        const cv = document.createElement('canvas');
        out.webgl2Available = !!(cv.getContext('webgl2') || cv.getContext('webgl'));
      } catch (e) {
        out.webgl2Available = false;
      }
      // WebGPU 可用性（探测 API 是否存在 + 是否真拿到 adapter）
      try {
        if (navigator.gpu && typeof navigator.gpu.requestAdapter === 'function') {
          const adapter = await navigator.gpu.requestAdapter();
          out.webgpuAvailable = !!adapter;
        } else {
          out.webgpuAvailable = false;
        }
      } catch (e) {
        out.webgpuAvailable = false;
      }

      // 帧率：测 800ms 内的 rAF 次数
      try {
        const t0 = performance.now();
        let frames = 0;
        await new Promise((resolve) => {
          const tick = () => {
            frames += 1;
            if (performance.now() - t0 >= 800) resolve();
            else requestAnimationFrame(tick);
          };
          requestAnimationFrame(tick);
          setTimeout(resolve, 1200);
        });
        const dt = performance.now() - t0;
        out.fpsDesktop = dt > 0 ? Math.round((frames / dt) * 1000) : undefined;
      } catch (e) {
        out.fpsDesktop = undefined;
      }

      // 首帧：用 first-contentful-paint 近似；真正首帧像素判定需 captureVisibleTab 采样（T2）
      const paints = performance.getEntriesByType ? performance.getEntriesByType('paint') : [];
      const fcp = paints.find((p) => p.name === 'first-contentful-paint');
      out.firstFrameMs = fcp ? Math.round(fcp.startTime) : undefined;

      const nav = performance.getEntriesByType ? performance.getEntriesByType('navigation')[0] : null;
      if (nav) {
        out.interactiveMs = Math.round(nav.domInteractive || 0);
      }
      // 静态资源：最大单文件 / 外部请求 / 404 动态 chunk / 混合内容
      try {
        const res = performance.getEntriesByType('resource') || [];
        let maxBytes = 0;
        let external = 0;
        let bad = 0;
        let mixed = 0;
        const pageOrigin = location.origin;
        for (const r of res) {
          const size = r.transferSize || r.encodedBodySize || 0;
          if (size > maxBytes) maxBytes = size;
          try {
            const u = new URL(r.name);
            if (u.origin !== pageOrigin) external += 1;
            if (location.protocol === 'https:' && u.protocol === 'http:') mixed += 1;
          } catch (e) {}
          // 只把 JS/CSS 类动态 chunk 的失败算进来（favicon / 图片 404 不算，避免误报 R-SEO-007）
          if (r.responseStatus && r.responseStatus >= 400) {
            const clean = String(r.name).split('?')[0];
            if (/\.(m?js|css)$/i.test(clean) || r.initiatorType === 'script') bad += 1;
          }
        }
        out.singleFileMaxMB = res.length ? Math.round((maxBytes / 1024 / 1024) * 100) / 100 : undefined;
        out.externalRequests = external;
        out.dynamicChunk404 = bad;
        out.resourceMixedContent = mixed;
      } catch (e) {}
    } catch (e) {
      out._error = String(e && e.message ? e.message : e);
    }
    return out;
  })();
}

// domProbe → world:'ISOLATED'（DOM 读取即可）
function domProbe() {
  const out = {};
  const CJK_RE = /[\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uac00-\ud7af\uf900-\ufaff]/g;
  const countCjk = (s) => (String(s || '').match(CJK_RE) || []).length;

  const langAttr = String(document.documentElement.getAttribute('lang') || '').toLowerCase();
  out.langCode = langAttr;
  const isCjk = langAttr.startsWith('zh') || langAttr.startsWith('ja') || langAttr.startsWith('ko');
  out.lang = isCjk ? 'cjk' : 'latin';

  const title = document.title || '';
  const tc = countCjk(title);
  out.titleLenCjk = tc;
  out.titleLenLatin = Math.max(0, title.length - tc);
  out.titleText = title.slice(0, 200);

  const md = document.querySelector('meta[name="description"]');
  out.descriptionLen = md ? String(md.getAttribute('content') || '').length : 0;

  out.h1Count = document.querySelectorAll('h1').length;

  const canon = document.querySelector('link[rel="canonical"]');
  out.canonicalPresent = !!canon;
  if (canon) {
    const href = canon.getAttribute('href') || '';
    try {
      const abs = new URL(href, location.href).href;
      const strip = (u) => u.replace(/#.*$/, '').replace(/\/$/, '');
      out.canonicalSelf = strip(abs) === strip(location.href);
      out.canonicalSameOrigin = new URL(abs).origin === location.origin;
    } catch (e) {
      out.canonicalSelf = false;
      out.canonicalSameOrigin = false;
    }
  } else {
    out.canonicalSelf = false;
    out.canonicalSameOrigin = false;
  }

  const robots = document.querySelector('meta[name="robots"]');
  out.noindex = robots ? /noindex/i.test(robots.getAttribute('content') || '') : false;

  const imgs = Array.from(document.querySelectorAll('img'));
  out.imagesTotal = imgs.length;
  out.imagesMissingAlt = imgs.filter((i) => !i.hasAttribute('alt') || String(i.getAttribute('alt') || '').trim() === '').length;

  // JSON-LD
  const ld = Array.from(document.querySelectorAll('script[type="application/ld+json"]'));
  out.jsonLdCount = ld.length;
  let bad = 0;
  for (const s of ld) {
    try {
      const txt = (s.textContent || '').trim();
      if (!txt) { bad += 1; continue; }
      JSON.parse(txt);
    } catch (e) { bad += 1; }
  }
  out.jsonLdParseErrors = bad;

  // 词数（语言无关）
  try {
    const bodyText = document.body ? document.body.innerText || '' : '';
    const cjk = countCjk(bodyText);
    let latin = 0;
    try {
      if (typeof Intl !== 'undefined' && Intl.Segmenter) {
        const seg = new Intl.Segmenter('und', { granularity: 'word' });
        for (const p of seg.segment(bodyText)) {
          if (p.isWordLike && countCjk(p.segment) === 0) latin += 1;
        }
      } else {
        latin = (bodyText.match(/[A-Za-z0-9][A-Za-z0-9'_-]*/g) || []).length;
      }
    } catch (e) {
      latin = (bodyText.match(/[A-Za-z0-9]+/g) || []).length;
    }
    out.wordsCjk = cjk;
    out.wordsLatin = latin;
  } catch (e) {}

  // 混合内容（DOM 属性层面）
  let mixed = 0;
  if (location.protocol === 'https:') {
    for (const el of document.querySelectorAll('img[src^="http:"],script[src^="http:"],link[href^="http:"],iframe[src^="http:"],audio[src^="http:"],video[src^="http:"],source[src^="http:"]')) {
      mixed += 1;
    }
  }
  out.domMixedContent = mixed;

  // 软 404 / hydration 空壳 / 加载预热（与 CLI extraProbe 同口径）
  try {
    const bodyText = document.body ? String(document.body.innerText || '') : '';
    const head = bodyText.slice(0, 600);
    const softRe = /(404\s*not\s*found|not\s+found|page\s+not\s+found|页面不存在|页面未找到|找不到(该)?页面|无法找到(该)?页面)/i;
    out.soft404 = softRe.test(title) || (head.length < 600 && softRe.test(head)) || /(^|\D)404(\D|$)/.test(title);
    const compactLen = bodyText.replace(/\s+/g, '').length;
    out.hydrationShell = compactLen < 20 && !!document.querySelector('script[src]');
    const pre = document.querySelectorAll('link[rel="preload"],link[rel="prefetch"],link[rel="preconnect"],link[rel="dns-prefetch"]').length;
    const loaders = document.querySelectorAll('[class*="load" i],[id*="load" i],[class*="spin" i],[class*="skel" i],[class*="preloader" i]').length;
    out.loadingPreheat = pre + loaders > 0;
  } catch (e) {}
  // 重定向跳数（Navigation Timing；跨域链可能被浏览器归零，故 0 仅在最终 URL 与扫描 URL 一致时采信）
  try {
    const nav = performance.getEntriesByType ? performance.getEntriesByType('navigation')[0] : null;
    if (nav && typeof nav.redirectCount === 'number') out.navRedirectCount = nav.redirectCount;
  } catch (e) {}

  // G-DIR 启发式
  out.gdirLoginGate = document.querySelectorAll('input[type="password"]').length > 0;
  const vp = document.querySelector('meta[name="viewport"]');
  out.gdirTouchReady = !!vp && /width\s*=\s*device-width/i.test(String(vp.getAttribute('content') || ''));
  const langEn = langAttr.startsWith('en');
  const enWords = countCjk(document.body ? document.body.innerText || '' : '') === 0;
  out.gdirEnglishCopy = langEn || (out.wordsLatin > 30 && enWords);

  return out;
}

// ---- userscript/src/lite-runtime.js ----
// ---- Lite 运行时（油猴沙箱内执行，DOM 隔离在 Shadow DOM 里）----

function liteHeadersObj(h) {
  const o = {};
  if (!h) return o;
  if (typeof h.forEach === 'function') { h.forEach((v, k) => { o[String(k).toLowerCase()] = v; }); return o; }
  for (const k of Object.keys(h)) o[k.toLowerCase()] = h[k];
  return o;
}

function liteAbsUrl(u, base) { try { return new URL(u, base).href; } catch (e) { return ''; } }

// 站点级检查（robots + sitemap + 抽样死链），与扩展端 scanner.collectSiteChecks 同口径
async function liteCollectSiteChecks(url, sampleSize) {
  const u = new URL(url);
  const origin = u.origin;
  const out = {};
  let robotsText = '';
  let robotsStatus = 0;
  try {
    const r = await fetch(origin + '/robots.txt', { credentials: 'omit', cache: 'no-store' });
    robotsStatus = r.status;
    if (r.ok) robotsText = await r.text();
  } catch (e) { robotsStatus = 0; }
  const robots = parseRobots(robotsText);
  out.robotsStatus = robotsStatus;
  out.robotsDisallowAll = robots.disallowAll;

  const sitemapUrl = robots.sitemaps[0] || origin + '/sitemap.xml';
  let sitemapStatus = 0; let isIndex = false; let expanded = true; let urls = [];
  try {
    const r = await fetch(sitemapUrl, { credentials: 'omit', cache: 'no-store' });
    sitemapStatus = r.status;
    if (r.ok) {
      const parsed = parseSitemap(await r.text());
      isIndex = parsed.isIndex;
      if (parsed.isIndex) {
        expanded = false; urls = [];
        for (const c of parsed.sitemaps.slice(0, 3)) {
          try {
            const cr = await fetch(c, { credentials: 'omit', cache: 'no-store' });
            if (cr.ok) { const p2 = parseSitemap(await cr.text()); urls = urls.concat(p2.urls); expanded = true; }
          } catch (e) {}
        }
      } else urls = parsed.urls;
    }
  } catch (e) { sitemapStatus = 0; }

  out.sitemapStatus = sitemapStatus;
  out.sitemapIsIndex = isIndex;
  out.sitemapExpanded = expanded;
  out.sitemapUrlCount = urls.length;
  out.sitemapLastmodCount = urls.filter((x) => x.lastmod).length;
  out.sitemapCrossHost = urls.filter((x) => hostOf(x.loc) !== u.host).length;

  const sample = urls.slice(0, Math.max(0, sampleSize));
  let dead = 0; let three = 0; let disallowed = 0;
  const queue = sample.slice();
  const worker = async () => {
    while (queue.length) {
      const item = queue.shift();
      try {
        const lu = new URL(item.loc);
        if (lu.host !== u.host) continue;
        if (isDisallowedByRobots(robots, lu)) disallowed += 1;
        const r = await fetch(item.loc, { method: 'HEAD', credentials: 'omit', cache: 'no-store' });
        const cls = classifyStatus(r.status);
        if (cls === 'dead') dead += 1; else if (r.redirected || r.url !== item.loc) three += 1;
      } catch (e) { dead += 1; }
    }
  };
  await Promise.all([worker(), worker(), worker()]);
  out.sitemapSampled = sample.length;
  out.sitemapDead = dead;
  out.sitemap3xx = three;
  out.sitemapDisallowed = disallowed;
  return out;
}

async function liteScan(pageType) {
  const url = location.href;
  const main = await mainProbe();
  const dom = domProbe();

  let docStatus = 0; let headers = {}; let ttfbMs; let finalUrl = url; let compression = ''; let firstAsset;
  const t0 = performance.now();
  try {
    const res = await fetch(url, { credentials: 'omit', cache: 'no-store', redirect: 'follow' });
    ttfbMs = Math.round(performance.now() - t0);
    docStatus = res.status;
    headers = liteHeadersObj(res.headers);
    finalUrl = res.url || url;
    compression = headers['content-encoding'] || '';
    const html = await res.text().catch(() => '');
    firstAsset = (html.match(/<script[^>]+src=["']([^"']+)["']/i) || [])[1] || (html.match(/<link[^>]+rel=["']stylesheet["'][^>]+href=["']([^"']+)["']/i) || [])[1];
  } catch (e) { docStatus = 0; }

  let assetSMaxAgeSec;
  const assetsCompressed = compression ? isCompressed(compression) : undefined;
  if (firstAsset) {
    try {
      const abs = liteAbsUrl(firstAsset, finalUrl);
      if (abs && new URL(abs).host === new URL(finalUrl).host) {
        const r = await fetch(abs, { method: 'HEAD', credentials: 'omit', cache: 'no-store' });
        const ah = liteHeadersObj(r.headers);
        const sm = parseCacheControl(ah['cache-control']);
        if (sm != null) assetSMaxAgeSec = sm;
      }
    } catch (e) {}
  }

  let site = {};
  try { site = await liteCollectSiteChecks(finalUrl || url, 8); } catch (e) { site = {}; }

  const mixed = (Number(dom.domMixedContent) || 0) + (Number(main.resourceMixedContent) || 0);
  const isHttps = String(finalUrl || url).startsWith('https:');

  return {
    meta: {
      url, finalUrl, pageType,
      lang: dom.lang || 'latin',
      tier: 'T2',
      scannedAt: new Date().toISOString(),
      note: 'IndexGuard Lite（油猴）：单页基础探针，缺失指标留 undefined → 引擎记 notMeasured',
      channel: 'userscript-lite',
    },
    http: {
      status: docStatus || undefined,
      ttfbMs,
      singleFileMaxMB: main.singleFileMaxMB,
      externalRequests: main.externalRequests,
    },
    content: {
      titleLenLatin: dom.titleLenLatin,
      titleLenCjk: dom.titleLenCjk,
      descriptionLen: dom.descriptionLen,
      h1Count: dom.h1Count,
      canonicalPresent: dom.canonicalPresent,
      canonicalSelf: dom.canonicalSelf,
      canonicalSameOrigin: dom.canonicalSameOrigin,
      noindex: Boolean(dom.noindex) || isNoindexHeader(headers),
      imagesTotal: dom.imagesTotal,
      imagesMissingAlt: dom.imagesMissingAlt,
      wordsLatin: dom.wordsLatin,
      wordsCjk: dom.wordsCjk,
      jsonLdCount: dom.jsonLdCount,
      jsonLdParseErrors: dom.jsonLdParseErrors,
      dynamicChunk404: main.dynamicChunk404,
      mixedContent: mixed,
    },
    runtime: {
      canvasCount: main.canvasCount,
      canvasVisible: main.canvasVisible,
      webgpuAvailable: main.webgpuAvailable,
      webgl2Available: main.webgl2Available,
      firstFrameMs: main.firstFrameMs,
      interactiveMs: main.interactiveMs,
    },
    perf: { fpsDesktop: main.fpsDesktop, assetSMaxAgeSec, assetsCompressed },
    seo: site,
    gdir: {
      canvasRatio: main.canvasRatio,
      isPortalPage: undefined,
      iframeEmbeddable: docStatus ? isIframeEmbeddable(headers) : undefined,
      allHttps: isHttps ? mixed === 0 : false,
      loginGate: dom.gdirLoginGate,
      touchReady: dom.gdirTouchReady,
      englishCopy: dom.gdirEnglishCopy,
    },
  };
}

// ---------- UI（Shadow DOM，不影响宿主页样式） ----------
const LITE_CSS = `
:host{all:initial}
.ig-bubble{position:fixed;right:18px;bottom:18px;z-index:2147483646;width:46px;height:46px;border-radius:50%;border:none;cursor:pointer;
  background:linear-gradient(135deg,#2563eb,#0ea5e9);color:#fff;font:700 14px/1 system-ui,-apple-system,"PingFang SC",sans-serif;box-shadow:0 6px 18px rgba(0,0,0,.28)}
.ig-bubble:hover{transform:scale(1.06)}
.ig-panel{position:fixed;right:18px;bottom:74px;z-index:2147483647;width:372px;max-width:calc(100vw - 24px);max-height:78vh;overflow:auto;box-sizing:border-box;
  background:#0f172a;color:#e2e8f0;border:1px solid #334155;border-radius:14px;padding:14px 16px;font:13px/1.55 system-ui,-apple-system,"PingFang SC",sans-serif;box-shadow:0 16px 44px rgba(0,0,0,.45)}
.ig-panel h3{margin:0 0 2px;font-size:15px;color:#fff;display:flex;align-items:center;justify-content:space-between}
.ig-close{cursor:pointer;background:none;border:none;color:#94a3b8;font-size:18px;line-height:1}
.ig-sub{color:#94a3b8;font-size:11.5px;margin-bottom:10px}
.ig-head{display:flex;gap:12px;align-items:center;margin-bottom:10px}
.ig-score{font:800 36px/1 system-ui,sans-serif;color:#fff;min-width:74px;text-align:center}
.ig-grade{display:inline-block;padding:1px 8px;border-radius:6px;font-weight:700;margin-left:6px}
.ig-g-A{background:#065f46;color:#a7f3d0}.ig-g-B{background:#1e3a8a;color:#bfdbfe}.ig-g-C{background:#78350f;color:#fde68a}.ig-g-D{background:#7f1d1d;color:#fecaca}
.ig-verdict{font-size:12px;color:#cbd5e1;padding:2px 8px;border-radius:6px;display:inline-block;margin-top:4px;background:#1e293b}
.ig-row{display:flex;align-items:center;gap:8px;margin-bottom:6px}
.ig-row label{color:#94a3b8;font-size:12px}
.ig-row select{background:#1e293b;color:#e2e8f0;border:1px solid #475569;border-radius:6px;padding:2px 6px;font-size:12px}
.ig-issues{list-style:none;padding:0;margin:8px 0 6px;display:flex;flex-direction:column;gap:5px}
.ig-issues li{background:#1e293b;border-radius:8px;padding:6px 8px;display:flex;gap:6px;align-items:flex-start}
.ig-sev{font-size:10.5px;padding:0 5px;border-radius:4px;font-weight:700;white-space:nowrap;margin-top:1px}
.ig-sev-P0{background:#7f1d1d;color:#fecaca}.ig-sev-P1{background:#78350f;color:#fde68a}.ig-sev-P2{background:#334155;color:#cbd5e1}
.ig-id{color:#94a3b8;font:11px ui-monospace,monospace;white-space:nowrap}
.ig-pilot{font-size:10px;color:#fcd34d;margin-left:4px}
.ig-muted{color:#94a3b8;font-size:12px}
.ig-details{margin-top:6px;border-top:1px dashed #334155;padding-top:6px}
.ig-details summary{cursor:pointer;color:#94a3b8;font-size:12px}
.ig-actions{display:flex;gap:8px;margin-top:10px}
.ig-btn{flex:1;padding:6px 8px;border-radius:8px;border:1px solid #475569;background:#1e293b;color:#e2e8f0;cursor:pointer;font-size:12px}
.ig-btn:hover{background:#334155}
.ig-ok{color:#a7f3d0;font-size:12.5px;margin:6px 0}
.ig-banner{background:#1e3a8a;color:#dbeafe;font-size:11.5px;padding:4px 8px;border-radius:6px;margin-bottom:8px}
`;

function liteEsc(s) { return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }

function liteBoot() {
  if (window.top !== window) return;
  if (document.getElementById('indexguard-lite-host')) return;
  const host = document.createElement('div');
  host.id = 'indexguard-lite-host';
  (document.body || document.documentElement).appendChild(host);
  const sr = host.attachShadow({ mode: 'open' });
  sr.innerHTML = `<style>${LITE_CSS}</style><button class="ig-bubble" title="IndexGuard Lite · 页面索引体检">IG</button>`;
  let panel = null; let lastReport = null; let busy = false;

  const bubble = sr.querySelector('.ig-bubble');
  bubble.addEventListener('click', () => { if (panel) { panel.remove(); panel = null; return; } openPanel(); });

  function openPanel() {
    panel = document.createElement('div');
    panel.className = 'ig-panel';
    panel.innerHTML = `<h3>IndexGuard Lite<button class="ig-close" title="关闭">×</button></h3>
      <div class="ig-sub">单页快检 · 规则库 ${(__RULES__.rulesVersion || 'v2.4')} · 阈值默认口径</div>
      <div class="ig-body"><div class="ig-muted">点击「开始扫描」检查当前页面。</div></div>`;
    sr.appendChild(panel);
    panel.querySelector('.ig-close').addEventListener('click', () => { panel.remove(); panel = null; });
    const body = panel.querySelector('.ig-body');
    body.innerHTML = `<div class="ig-row"><label>页面类型</label><select class="ig-pageType">
        <option value="website">website 通用站点</option>
        <option value="landing">landing 落地页</option>
        <option value="tool">tool 在线工具</option>
        <option value="game">game 游戏</option></select>
      </div><div class="ig-actions"><button class="ig-btn ig-run">开始扫描</button></div>`;
    body.querySelector('.ig-run').addEventListener('click', () => runScan(panel));
  }

  async function runScan(panelEl) {
    if (busy) return;
    busy = true;
    const body = panelEl.querySelector('.ig-body');
    const pageType = panelEl.querySelector('.ig-pageType') ? panelEl.querySelector('.ig-pageType').value : 'website';
    body.innerHTML = `<div class="ig-muted">扫描中：页面探针 → 文档头 → robots/sitemap …</div>`;
    let report = null; let err = null;
    try {
      const metrics = await liteScan(pageType);
      report = evaluate(metrics, __RULES__, __THRESHOLDS__, { mode: 'single', deviceTier: 'T2' });
    } catch (e) { err = e && e.message ? e.message : String(e); }
    busy = false;
    if (!panelEl.isConnected) return;
    if (err) { body.innerHTML = `<div class="ig-ok" style="color:#fecaca">扫描失败：${liteEsc(err)}</div>`; return; }
    lastReport = report;
    render(panelEl, report);
  }

  function render(panelEl, r) {
    const body = panelEl.querySelector('.ig-body');
    const gc = `ig-g-${r.grade}`;
    const issuesHtml = r.issues.length
      ? `<ul class="ig-issues">${r.issues.map((i) => `<li><span class="ig-sev ig-sev-${liteEsc(i.severity)}">${liteEsc(i.severity)}</span><div><span class="ig-id">${liteEsc(i.ruleId)}</span> ${liteEsc(i.name)}${i.pilot ? '<span class="ig-pilot">试点·只警告</span>' : ''}</div></li>`).join('')}</ul>`
      : `<div class="ig-ok">✓ 已评估规则全部通过，无问题项</div>`;
    const nm = r.notMeasured || [];
    const nmHtml = nm.length
      ? `<details class="ig-details"><summary>未测 ${nm.length} 条（Lite 口径不含：低配矩阵 / 首帧真测 / 站点级批量等）</summary><div class="ig-muted" style="margin-top:4px">${nm.map((x) => `${liteEsc(x.ruleId)}${x.why ? '（' + liteEsc(x.why) + '）' : ''}`).join('、')}</div></details>`
      : '';
    const byDim = r.byDimension ? Object.entries(r.byDimension).filter(([, v]) => v != null).map(([k, v]) => `${k} ${v}`).join(' · ') : '';
    body.innerHTML = `
      <div class="ig-banner">Lite 口径：单页基础探针 ${r.counts.evaluated}/${r.counts.totalRules} 条已评估（覆盖 ${r.coveragePct}%）；低配矩阵/首帧真测/批量站点级需桌面版</div>
      <div class="ig-head"><div class="ig-score">${r.score}</div><div>
        <span class="ig-grade ${gc}">${r.grade} 级</span>
        <div class="ig-verdict">门户准入 G-DIR：${liteEsc(r.admission.verdict)}${r.vetoed ? ' · P0 一票否决' : ''}</div>
        <div class="ig-muted" style="margin-top:4px">${byDim}</div></div></div>
      <div class="ig-muted">问题 ${r.issues.length} 条 · 通过 ${r.counts.passed} 条 · 未测 ${r.counts.notMeasured} 条</div>
      ${issuesHtml}${nmHtml}
      <div class="ig-actions"><button class="ig-btn ig-rescan">重新扫描</button><button class="ig-btn ig-copy">复制 JSON</button></div>
      <div class="ig-muted" style="margin-top:8px;font-size:11px">要测首帧/低配掉帧/批量站点审计？用 Chrome 扩展完整版或桌面版。</div>`;
    body.querySelector('.ig-rescan').addEventListener('click', () => runScan(panelEl));
    body.querySelector('.ig-copy').addEventListener('click', async () => {
      const txt = JSON.stringify(lastReport, null, 2);
      try { await navigator.clipboard.writeText(txt); body.querySelector('.ig-copy').textContent = '已复制'; }
      catch (e) { body.querySelector('.ig-copy').textContent = '复制失败'; }
    });
  }
}

liteBoot();
})();
