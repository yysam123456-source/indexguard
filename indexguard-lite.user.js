// ==UserScript==
// @name         IndexGuard Lite · 页面索引体检
// @namespace    https://indexguard.app/
// @version      1.9.1
// @description  页面不收录、打开白屏、投稿总被拒？两分钟查清原因并告诉你怎么修：7 层 66 条页面质量规则 + 10 项 G-DIR 目录准入，逐条给实测值、阈值、修复步骤与复测方法；免费单页全开，另含批量/站点/历史/定时/报告。 | Page not indexed, blank or rejected? Find out why in 2 minutes and how to fix it: 7 layers, 66 checks + 10 G-DIR admission checks with evidence, thresholds, fixes and re-tests.
// @author       IndexGuard
// @match        *://*/*
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_openInTab
// @grant        GM_notification
// @run-at       document-idle
// @noframes
// @license      MIT
// @homepageURL  https://yysam123456-source.github.io/indexguard/
// @supportURL   https://github.com/yysam123456-source/indexguard/issues
// ==/UserScript==
// IndexGuard Lite free workbench: 66 universal rules, 46 editable thresholds; batch <= 10 URLs, same-origin site scan <= 50 pages, history 30 URLs x 10 snapshots, 3 in-browser schedules (>= 60 min).
(function () {
'use strict';
const __RULES__ = {"schema":"indexguard.rules/v1","rulesVersion":"1.2.0","generatedBy":"tools/build-rules.mjs","counts":{"total":66,"single":61,"batch":5,"byTier":{"T0":43,"T1":7,"T2":11,"batch":5},"coverage":{"T0":"43/66","T1":"50/66","T2":"61/66","batch":"66/66"}},"scoring":{"dimensions":{"runtime":{"weight":45,"layers":["L2"]},"perfNet":{"weight":20,"layers":["L1","L3"]},"indexable":{"weight":25,"layers":["L5","L7"]},"stability":{"weight":10,"layers":["L6"]}},"gradeBands":{"A":90,"B":75,"C":60,"D":0}},"rules":[{"id":"R-NET-001","layer":"L1","minTier":"T0","scope":"single","name":"HTTP 非 2xx","when":"http.status < 200 || http.status >= 300","severity":"P0","impact":10,"effort":1,"fixTemplateId":"T-DEPLOY-FIX","appliesTo":"all","status":"verified","verify":"复测 status 在 200–299"},{"id":"R-NET-002","layer":"L1","minTier":"T0","scope":"single","name":"软 404 命中（返回 200 但内容是错误页）","when":"content.soft404 == true","severity":"P0","impact":9,"effort":2,"fixTemplateId":"T-DEPLOY-FIX","appliesTo":"all","status":"pilot","verify":"复测 soft404 == false"},{"id":"R-NET-003","layer":"L1","minTier":"T0","scope":"single","name":"重定向超过阈值跳","when":"http.redirectHops > T['net.redirectMaxHops']","severity":"P1","impact":5,"effort":2,"fixTemplateId":"T-REDIRECT","appliesTo":"all","status":"verified","verify":"复测 redirectHops <= T[redirectMaxHops]"},{"id":"R-NET-004","layer":"L1","minTier":"T0","scope":"single","name":"TTFB 超阈","when":"http.ttfbMs > T['net.ttfbMs']","severity":"P2","impact":5,"effort":1,"fixTemplateId":"T-CDN","appliesTo":"all","status":"verified","verify":"复测 ttfbMs <= T[ttfbMs]"},{"id":"R-NET-005","layer":"L1","minTier":"T0","scope":"single","name":"单个静态文件超过体积阈值","when":"http.singleFileMaxMB > T['net.singleFileMaxMB']","severity":"P2","impact":4,"effort":2,"fixTemplateId":"T-SPLIT","appliesTo":"all","status":"verified","verify":"复测 singleFileMaxMB <= T[singleFileMaxMB]"},{"id":"R-NET-006","layer":"L1","minTier":"T0","scope":"single","name":"零素材工具页出现外部请求","when":"meta.pageType == 'tool' && http.externalRequests > T['net.externalRequestsMax']","severity":"P2","impact":4,"effort":2,"fixTemplateId":"T-INLINE","appliesTo":["tool"],"status":"verified","verify":"复测 externalRequests <= T[externalRequestsMax]"},{"id":"R-NET-007","layer":"L1","minTier":"T0","scope":"single","name":"TLS 证书剩余天数不足","when":"http.tlsExpiryDays < T['net.tlsExpiryDays']","severity":"P1","impact":6,"effort":1,"fixTemplateId":"T-TLS","appliesTo":"all","status":"verified","verify":"复测 tlsExpiryDays >= T[tlsExpiryDays]"},{"id":"R-RUN-001","layer":"L2","minTier":"T2","scope":"single","name":"WebGPU 不可用且无 WebGL2 回退","when":"runtime.webgpuAvailable == false && runtime.webgl2Available == false","severity":"P0","impact":10,"effort":3,"fixTemplateId":"T-WEBGL-FALLBACK","appliesTo":["game"],"status":"verified","verify":"复测 webgpuAvailable 或 webgl2Available 为真"},{"id":"R-RUN-002","layer":"L2","minTier":"T1","scope":"single","name":"无 canvas 元素或尺寸为 0","when":"(meta.pageType == 'game' && (runtime.canvasCount == 0 || runtime.canvasVisible == false)) || (runtime.canvasCount > 0 && runtime.canvasVisible == false)","severity":"P0","impact":10,"effort":2,"fixTemplateId":"T-CANVAS","appliesTo":["game","tool"],"status":"verified","verify":"复测 canvasCount > 0 且 canvasVisible == true"},{"id":"R-RUN-003","layer":"L2","minTier":"T2","scope":"single","name":"首帧空白","when":"runtime.firstFrameBlank == true","severity":"P0","impact":10,"effort":4,"fixTemplateId":"T-FIRST-FRAME","appliesTo":"all","status":"verified","verify":"复测 firstFrameBlank == false"},{"id":"R-RUN-004","layer":"L2","minTier":"T2","scope":"single","name":"首帧超过失败阈值","when":"runtime.firstFrameMs > T['run.firstFrameFailMs'] && runtime.firstFrameBlank == false","severity":"P1","impact":7,"effort":3,"fixTemplateId":"T-DYNAMIC-RESOLUTION","appliesTo":"all","status":"verified","verify":"复测 firstFrameMs <= T[firstFrameWarnMs]"},{"id":"R-RUN-005","layer":"L2","minTier":"T2","scope":"single","name":"首帧处于警告区间","when":"runtime.firstFrameMs > T['run.firstFrameWarnMs'] && runtime.firstFrameMs <= T['run.firstFrameFailMs'] && runtime.firstFrameBlank == false","severity":"P2","impact":4,"effort":2,"fixTemplateId":"T-PREWARM","appliesTo":"all","status":"verified","verify":"复测 firstFrameMs <= T[firstFrameWarnMs]"},{"id":"R-RUN-006","layer":"L2","minTier":"T1","scope":"single","name":"存在未捕获页面错误","when":"runtime.pageErrors > T['run.pageErrorMax']","severity":"P0","impact":9,"effort":2,"fixTemplateId":"T-ERROR-TRACE","appliesTo":"all","status":"verified","verify":"复测 pageErrors <= T[pageErrorMax]"},{"id":"R-RUN-007","layer":"L2","minTier":"T1","scope":"single","name":"控制台错误数超阈","when":"runtime.consoleErrors >= T['run.consoleErrorMax']","severity":"P1","impact":6,"effort":2,"fixTemplateId":"T-ERROR-TRACE","appliesTo":"all","status":"verified","verify":"复测 consoleErrors < T[consoleErrorMax]"},{"id":"R-RUN-008","layer":"L2","minTier":"T1","scope":"single","name":"页面崩溃或无响应","when":"runtime.crashed == true || runtime.interactiveMs > T['net.timeoutMs']","severity":"P0","impact":10,"effort":3,"fixTemplateId":"T-RECOVER","appliesTo":"all","status":"verified","verify":"复测 crashed == false 且 interactiveMs <= T[timeoutMs]"},{"id":"R-PERF-001","layer":"L3","minTier":"T2","scope":"single","name":"桌面档帧率低于下限","when":"perf.fpsDesktop < T['run.fpsDesktopMin']","severity":"P2","impact":5,"effort":3,"fixTemplateId":"T-DYNAMIC-RESOLUTION","appliesTo":["game"],"status":"verified","verify":"复测 fpsDesktop >= T[fpsDesktopMin]"},{"id":"R-PERF-002","layer":"L3","minTier":"T2","scope":"single","name":"低配档帧率低于下限","when":"perf.fpsLowTier < T['run.fpsLowTierMin']","severity":"P1","impact":8,"effort":4,"fixTemplateId":"T-LOW-TIER","appliesTo":["game"],"status":"verified","verify":"复测 fpsLowTier >= T[fpsLowTierMin]"},{"id":"R-PERF-003","layer":"L3","minTier":"T2","scope":"single","name":"长任务次数超阈","when":"perf.longTasks >= T['run.longTaskCountMax']","severity":"P2","impact":4,"effort":2,"fixTemplateId":"T-WORKER","appliesTo":"all","status":"verified","verify":"复测 longTasks < T[longTaskCountMax]"},{"id":"R-PERF-004","layer":"L3","minTier":"T2","scope":"single","name":"无加载期预热","when":"runtime.loadingPreheat == false","severity":"P3","impact":2,"effort":1,"fixTemplateId":"T-PREWARM","appliesTo":["game"],"status":"verified","verify":"复测 loadingPreheat == true"},{"id":"R-PERF-005","layer":"L3","minTier":"T0","scope":"single","name":"HTML 文档缺 CDN 缓存（s-maxage 过低或缺失）","when":"T['perf.requireSMaxAge'] == true && perf.assetSMaxAgeSec < T['perf.cacheMinSMaxAgeSec']","severity":"P3","impact":2,"effort":2,"fixTemplateId":"T-CACHE-HEADERS","appliesTo":"all","status":"verified","verify":"两次采样后复测 assetSMaxAgeSec >= T[cacheMinSMaxAgeSec]"},{"id":"R-PERF-006","layer":"L3","minTier":"T0","scope":"single","name":"未启用 gzip/brotli 压缩","when":"T['perf.requireCompression'] == true && perf.assetsCompressed == false","severity":"P3","impact":2,"effort":1,"fixTemplateId":"T-COMPRESS","appliesTo":"all","status":"verified","verify":"复测 assetsCompressed == true"},{"id":"R-CMP-001","layer":"L4","minTier":"T1","scope":"single","name":"无画质降级路径","when":"perf.hasDowngradePath == false","severity":"P1","impact":7,"effort":3,"fixTemplateId":"T-TIER-SYSTEM","appliesTo":["game"],"status":"verified","verify":"复测 hasDowngradePath == true"},{"id":"R-CMP-002","layer":"L4","minTier":"T2","scope":"single","name":"禁用 WebGPU 后白屏","when":"perf.webgpuDegradedBlank == true","severity":"P0","impact":10,"effort":4,"fixTemplateId":"T-WEBGL-FALLBACK","appliesTo":["game"],"status":"verified","verify":"复测 webgpuDegradedBlank == false"},{"id":"R-CMP-003","layer":"L4","minTier":"T2","scope":"single","name":"低配注入后不降档直接崩溃","when":"perf.lowTierCrashes == true","severity":"P1","impact":8,"effort":4,"fixTemplateId":"T-RECOVER","appliesTo":["game"],"status":"verified","verify":"复测 lowTierCrashes == false"},{"id":"R-CMP-004","layer":"L4","minTier":"T1","scope":"single","name":"触屏无响应","when":"runtime.touchResponds == false","severity":"P1","impact":6,"effort":3,"fixTemplateId":"T-TOUCH","appliesTo":["game","tool"],"status":"verified","verify":"复测 touchResponds == true"},{"id":"R-CMP-005","layer":"L4","minTier":"T2","scope":"single","name":"强制横竖屏切换异常","when":"runtime.orientationOk == false","severity":"P2","impact":4,"effort":3,"fixTemplateId":"T-ORIENTATION","appliesTo":["game","tool"],"status":"verified","verify":"复测 orientationOk == true"},{"id":"R-CMP-007","layer":"L4","minTier":"T1","scope":"single","name":"AudioContext 处于 suspended","when":"runtime.audioContextSuspended == true","severity":"P2","impact":3,"effort":2,"fixTemplateId":"T-AUDIO-SESSION","appliesTo":"all","status":"verified","verify":"用户手势后复测 audioContextSuspended == false"},{"id":"R-SEO-001","layer":"L5","minTier":"T0","scope":"single","name":"缺少 JSON-LD 结构化数据","when":"content.jsonLdCount == 0","severity":"P2","impact":4,"effort":2,"fixTemplateId":"T-JSONLD","appliesTo":"all","status":"verified","verify":"复测 jsonLdCount > 0"},{"id":"R-SEO-002","layer":"L5","minTier":"T0","scope":"single","name":"JSON-LD 语法错误","when":"content.jsonLdParseErrors > 0","severity":"P1","impact":6,"effort":2,"fixTemplateId":"T-JSONLD","appliesTo":"all","status":"verified","verify":"复测 jsonLdParseErrors == 0"},{"id":"R-SEO-003","layer":"L5","minTier":"T0","scope":"single","name":"hydration 前后 DOM 空壳","when":"content.hydrationShell == true","severity":"P1","impact":6,"effort":3,"fixTemplateId":"T-SSG","appliesTo":"all","status":"pilot","verify":"复测 hydrationShell == false"},{"id":"R-SEO-004","layer":"L5","minTier":"T0","scope":"single","name":"缺少 title 或 description","when":"(content.titleLenLatin + content.titleLenCjk) == 0 || content.descriptionLen == 0","severity":"P2","impact":5,"effort":1,"fixTemplateId":"T-META","appliesTo":"all","status":"verified","verify":"复测 title 与 description 均非空"},{"id":"R-SEO-005","layer":"L5","minTier":"T0","scope":"single","name":"缺少 canonical","when":"content.canonicalPresent == false","severity":"P3","impact":3,"effort":1,"fixTemplateId":"T-META","appliesTo":"all","status":"verified","verify":"复测 canonicalPresent == true"},{"id":"R-SEO-006","layer":"L5","minTier":"T0","scope":"single","name":"robots.txt 或 sitemap 取不到","when":"seo.robotsStatus >= 400 || seo.sitemapStatus >= 400","severity":"P2","impact":5,"effort":2,"fixTemplateId":"T-SITEMAP","appliesTo":"all","status":"verified","verify":"复测 robotsStatus 与 sitemapStatus 均为 200"},{"id":"R-SEO-007","layer":"L5","minTier":"T0","scope":"single","name":"动态 chunk 404","when":"content.dynamicChunk404 > 0","severity":"P1","impact":7,"effort":3,"fixTemplateId":"T-CHECK-CF","appliesTo":"all","status":"verified","verify":"复测 dynamicChunk404 == 0"},{"id":"R-STB-001","layer":"L6","minTier":"T0","scope":"single","name":"复扫连续 2 次失败","when":"stability.consecutiveFailures >= 2","severity":"P0","impact":10,"effort":1,"fixTemplateId":"T-DEPLOY-FIX","appliesTo":"all","status":"verified","verify":"复测 consecutiveFailures == 0"},{"id":"R-STB-002","layer":"L6","minTier":"T0","scope":"single","name":"使用临时免费托管域特征","when":"stability.tempFreeHost == true","severity":"P2","impact":3,"effort":2,"fixTemplateId":"T-STABLE-HOST","appliesTo":"all","status":"verified","verify":"迁到自有域名后复测 tempFreeHost == false"},{"id":"R-STB-003","layer":"L6","minTier":"T0","scope":"single","name":"标题与域名精确撞名","when":"stability.titleDomainCollision == true","severity":"P2","impact":2,"effort":1,"fixTemplateId":"T-NAMING","appliesTo":"all","status":"verified","verify":"调整标题后复测 titleDomainCollision == false"},{"id":"R-SEC-001","layer":"L7","minTier":"T0","scope":"single","name":"HTTPS 页面混合加载 HTTP 资源","when":"content.mixedContent > 0","severity":"P1","impact":7,"effort":1,"fixTemplateId":"T-MIXED-CONTENT","appliesTo":"all","status":"verified","verify":"复测 mixedContent == 0"},{"id":"R-SEO-008","layer":"L5","minTier":"T0","scope":"single","name":"页面被 noindex","when":"content.noindex == true","severity":"P0","impact":10,"effort":1,"fixTemplateId":"T-META","appliesTo":"all","status":"verified","verify":"移除 noindex 后复测 noindex == false"},{"id":"R-SEO-009","layer":"L5","minTier":"T0","scope":"single","name":"H1 数量不等于期望值","when":"content.h1Count != T['seo.h1Expected']","severity":"P2","impact":4,"effort":1,"fixTemplateId":"T-META","appliesTo":["website","landing"],"status":"verified","verify":"复测 h1Count == T[h1Expected]"},{"id":"R-SEO-010","layer":"L5","minTier":"T0","scope":"single","name":"title 超长（按语言阈值）","when":"(meta.lang == 'cjk' && content.titleLenCjk > T['seo.titleMaxLenCJK']) || (meta.lang != 'cjk' && content.titleLenLatin > T['seo.titleMaxLenLatin'])","severity":"P3","impact":3,"effort":1,"fixTemplateId":"T-META","appliesTo":"all","status":"verified","verify":"复测 title 长度不超阈"},{"id":"R-SEO-011","layer":"L5","minTier":"T0","scope":"single","name":"description 超长","when":"content.descriptionLen > T['seo.descMaxLen']","severity":"P3","impact":2,"effort":1,"fixTemplateId":"T-META","appliesTo":"all","status":"verified","verify":"复测 descriptionLen <= T[descMaxLen]"},{"id":"R-SEO-012","layer":"L5","minTier":"T0","scope":"single","name":"图片缺 alt 比例过高","when":"content.imagesTotal >= T['seo.altMinImages'] && (content.imagesMissingAlt / content.imagesTotal) > T['seo.altMissingShare']","severity":"P3","impact":3,"effort":2,"fixTemplateId":"T-ALT","appliesTo":"all","status":"verified","verify":"补 alt 后复测比例 <= T[altMissingShare]"},{"id":"R-SEO-013","layer":"L5","minTier":"T0","scope":"single","name":"薄页（正文词数低于阈值）","when":"(meta.lang == 'cjk' && content.wordsCjk < T['seo.thinWordsCJK']) || (meta.lang != 'cjk' && content.wordsLatin < T['seo.thinWordsLatin'])","severity":"P2","impact":5,"effort":3,"fixTemplateId":"T-CONTENT","appliesTo":["website","landing"],"status":"verified","verify":"补正文后复测词数 >= 阈值"},{"id":"R-SEO-014","layer":"L5","minTier":"T0","scope":"single","name":"canonical 指向他址","when":"content.canonicalPresent == true && content.canonicalSelf == false && (T['seo.canonicalOffMode'] == 'non-self' || (T['seo.canonicalOffMode'] == 'cross-origin' && content.canonicalSameOrigin == false))","severity":"P1","impact":7,"effort":1,"fixTemplateId":"T-META","appliesTo":"all","status":"verified","verify":"改回自指后复测 canonicalSelf == true"},{"id":"R-SEO-015","layer":"L5","minTier":"T0","scope":"single","name":"robots.txt 全站封锁（仅认 User-agent: * 组）","when":"seo.robotsDisallowAll == true","severity":"P0","impact":10,"effort":1,"fixTemplateId":"T-SITEMAP","appliesTo":"all","status":"verified","verify":"放开 robots 后复测 robotsDisallowAll == false"},{"id":"R-SEO-016","layer":"L5","minTier":"T0","scope":"single","name":"robots.txt 挡住了 sitemap 里的 URL","when":"seo.sitemapDisallowed > 0","severity":"P0","impact":9,"effort":2,"fixTemplateId":"T-SITEMAP","appliesTo":"all","status":"verified","verify":"放开 Disallow 后复测 sitemapDisallowed == 0"},{"id":"R-SEO-017","layer":"L5","minTier":"T0","scope":"single","name":"sitemap 是 sitemapindex 且未展开","when":"seo.sitemapStatus == 200 && seo.sitemapIsIndex == true && seo.sitemapExpanded == false","severity":"P2","impact":4,"effort":2,"fixTemplateId":"T-SITEMAP","appliesTo":"all","status":"verified","verify":"展开子 sitemap 后复测 sitemapExpanded == true"},{"id":"R-SEO-018","layer":"L5","minTier":"T0","scope":"single","name":"sitemap 含跨站 URL","when":"seo.sitemapCrossHost > 0","severity":"P2","impact":4,"effort":1,"fixTemplateId":"T-SITEMAP","appliesTo":"all","status":"verified","verify":"剔除跨站 URL 后复测 sitemapCrossHost == 0"},{"id":"R-SEO-019","layer":"L5","minTier":"T0","scope":"single","name":"sitemap 列了 3xx 跳转 URL","when":"seo.sitemap3xx > 0","severity":"P2","impact":3,"effort":2,"fixTemplateId":"T-SITEMAP","appliesTo":"all","status":"verified","verify":"改用终点 URL 后复测 sitemap3xx == 0"},{"id":"R-SEO-020","layer":"L5","minTier":"T0","scope":"single","name":"sitemap 抽样到死链","when":"seo.sitemapSampled > 0 && seo.sitemapDead > T['seo.sitemapDeadTolerance']","severity":"P1","impact":6,"effort":2,"fixTemplateId":"T-SITEMAP","appliesTo":"all","status":"verified","verify":"清理 sitemap 死链后复测 sitemapDead <= T[sitemapDeadTolerance]"},{"id":"R-SEO-021","layer":"L5","minTier":"batch","scope":"batch","name":"sitemap 无 lastmod","when":"seo.sitemapUrlCount > T['seo.sitemapMinUrlsForLastmod'] && seo.sitemapLastmodCount == 0","severity":"P3","impact":3,"effort":2,"fixTemplateId":"T-SITEMAP","appliesTo":"all","status":"verified","verify":"补 lastmod 后复测 sitemapLastmodCount > 0"},{"id":"R-SEO-022","layer":"L6","minTier":"batch","scope":"batch","name":"孤儿页占比过高","when":"site.orphanShare > T['seo.orphanShareMax']","severity":"P2","impact":5,"effort":3,"fixTemplateId":"T-LINKGRAPH","appliesTo":"all","status":"verified","verify":"补站内链后复测 orphanShare <= T[orphanShareMax]"},{"id":"R-SEO-023","layer":"L6","minTier":"batch","scope":"batch","name":"点击深度超过阈值","when":"site.maxDepth > T['seo.crawlDepthMax']","severity":"P2","impact":4,"effort":3,"fixTemplateId":"T-LINKGRAPH","appliesTo":"all","status":"verified","verify":"缩短入口路径后复测 maxDepth <= T[crawlDepthMax]"},{"id":"R-SEO-024","layer":"L5","minTier":"batch","scope":"batch","name":"站内重复标题","when":"site.maxDupTitlePages >= T['seo.dupTitleMinCount']","severity":"P2","impact":4,"effort":2,"fixTemplateId":"T-META","appliesTo":"all","status":"verified","verify":"去重标题后复测 maxDupTitlePages < T[dupTitleMinCount]"},{"id":"R-SEO-025","layer":"L5","minTier":"batch","scope":"batch","name":"站点薄页占比过高","when":"site.thinShare > T['seo.thinShareMax']","severity":"P2","impact":5,"effort":3,"fixTemplateId":"T-CONTENT","appliesTo":"all","status":"verified","verify":"补正文后复测 thinShare <= T[thinShareMax]"},{"id":"R-SEO-026","layer":"L5","minTier":"T0","scope":"single","name":"hreflang 标注非法或缺少自引用","when":"content.hreflangInvalid > 0 || (content.hreflangCount > 0 && content.hreflangSelf == false)","severity":"P2","impact":4,"effort":2,"fixTemplateId":"T-HREFLANG","appliesTo":"all","status":"verified","verify":"修正 hreflang 语言码与目标 URL，并保留一条指向自身的 hreflang 后复测"},{"id":"R-SEO-027","layer":"L5","minTier":"T0","scope":"single","name":"JSON-LD 结构缺 @context 或 @type","when":"content.jsonLdSchemaIssues > 0","severity":"P2","impact":4,"effort":2,"fixTemplateId":"T-JSONLD","appliesTo":"all","status":"verified","verify":"补全 @context=https://schema.org 与 @type 后复测"},{"id":"R-SEO-028","layer":"L5","minTier":"T0","scope":"single","name":"内容图片缺 width/height（CLS 风险）","when":"content.imagesTotal >= T['seo.unsizedMinImages'] && content.imagesUnsized > 0 && (content.imagesUnsized / content.imagesTotal) > T['seo.unsizedShare']","severity":"P3","impact":2,"effort":1,"fixTemplateId":"T-IMG-SIZE","appliesTo":"all","status":"verified","verify":"为图片补 width/height 或 aspect-ratio 后复测"},{"id":"R-SEO-029","layer":"L5","minTier":"T0","scope":"single","name":"页面 URL 不在 sitemap 中","when":"content.inSitemap == false && seo.sitemapUrlCount > 0","severity":"P2","impact":5,"effort":1,"fixTemplateId":"T-SITEMAP","appliesTo":"all","status":"verified","verify":"把该 URL 加入 sitemap 后复测"},{"id":"R-SEO-030","layer":"L5","minTier":"T0","scope":"single","name":"用 meta refresh 做跳转","when":"content.metaRefresh == true","severity":"P2","impact":4,"effort":1,"fixTemplateId":"T-REDIRECT","appliesTo":"all","status":"verified","verify":"改为 301 服务端跳转后复测"},{"id":"R-SEO-031","layer":"L5","minTier":"T0","scope":"single","name":"html 标签缺 lang 属性","when":"content.langEmpty == true","severity":"P3","impact":2,"effort":1,"fixTemplateId":"T-HTML-LANG","appliesTo":"all","status":"verified","verify":"在 <html> 上声明 lang 后复测"},{"id":"R-SEO-032","layer":"L5","minTier":"T0","scope":"single","name":"抽样内链出现死链（404/410/5xx）","when":"content.brokenInternalLinks > 0","severity":"P1","impact":6,"effort":2,"fixTemplateId":"T-BROKEN-LINK","appliesTo":"all","status":"verified","verify":"修复或移除死链后复测 brokenInternalLinks == 0"},{"id":"R-PERF-007","layer":"L3","minTier":"T0","scope":"single","name":"head 同步阻塞资源过多","when":"content.headBlockingAssets > T['perf.headBlockingMax']","severity":"P3","impact":3,"effort":2,"fixTemplateId":"T-SPLIT","appliesTo":"all","status":"verified","verify":"给非关键脚本加 async/defer、内联关键 CSS 后复测"},{"id":"R-GEO-001","layer":"L5","minTier":"T0","scope":"single","name":"缺少 /llms.txt（AI 搜索抓取入口）","when":"geo.llmsChecked == true && geo.llmsStatus >= 400","severity":"P3","impact":2,"effort":1,"fixTemplateId":"T-GEO-LLMS","appliesTo":"all","status":"verified","verify":"发布 /llms.txt（返回 200 text/plain）后复测"},{"id":"R-GEO-002","layer":"L5","minTier":"T0","scope":"single","name":"robots.txt 整站封禁 2 个以上主流 AI 爬虫","when":"geo.aiBotsBlocked >= 2","severity":"P3","impact":2,"effort":1,"fixTemplateId":"T-GEO-ROBOTS","appliesTo":"all","status":"verified","verify":"按需放开 AI 爬虫 User-agent 组后复测"}],"gdir":[{"id":"G-DIR-00a","name":"主链接不可用（404/5xx/非预期码）","minTier":"T0","when":"http.status != 200 && http.status != 403 && http.status != 405 && http.status != 429","onTrue":"reject","note":"404/5xx 判拒"},{"id":"G-DIR-00b","name":"主链接需人工确认（403/405/429）","minTier":"T0","when":"http.status == 403 || http.status == 405 || http.status == 429","onTrue":"review","note":"429 限流等不算死链"},{"id":"G-DIR-01a","name":"直链判定：首屏 canvas 占比不足","minTier":"T1","when":"gdir.canvasRatio < T['gdir.canvasRatioMin']","onTrue":"review","note":"启发式，标置信度低"},{"id":"G-DIR-01b","name":"直链判定：命中门户页/菜单/商店页特征","minTier":"T1","when":"gdir.isPortalPage == true","onTrue":"review","note":"启发式"},{"id":"G-DIR-02","name":"iframe 不可嵌入","minTier":"T0","when":"gdir.iframeEmbeddable == false","onTrue":"review","note":"X-Frame-Options DENY/SAMEORIGIN 或 frame-ancestors 自限"},{"id":"G-DIR-03","name":"未全站 HTTPS / 含混合内容","minTier":"T0","when":"gdir.allHttps == false","onTrue":"reject","note":""},{"id":"G-DIR-04","name":"零门槛门禁：登录墙/付费墙/年龄门","minTier":"T1","when":"gdir.loginGate == true","onTrue":"reject","note":"DOM 特征 + 首帧交互探测"},{"id":"G-DIR-05","name":"触屏不可用","minTier":"T1","when":"gdir.touchReady == false","onTrue":"review","note":"启发式"},{"id":"G-DIR-06","name":"英文可玩（弱信号）","minTier":"T0","when":"gdir.englishCopy == false","onTrue":"review","note":"标「需人工确认」"},{"id":"G-DIR-07","name":"完成度/复访/版权/合规","minTier":"manual","when":null,"onTrue":"manual","note":"不机测，报告显式列「无法机测，需人工复核」"}],"pageTypes":["website","landing","game","tool"],"forbiddenPatterns":["craftisle","game.craftisle","craftTrack","hreflang_missing_hosts","SEEDS","HOSTS","bucket"]};
const __THRESHOLDS__ = {"schema":"indexguard.thresholds/v1","rulesVersion":"1.2.0","notes":"所有阈值默认给值、用户可手填；grade=standard 表示有公开标准，empirical 表示经验值/惯例。min/max 为硬校验范围。已锁决策：gdir 全量开放；longTaskMs 默认 200（50 为标准定义）；canonicalOffMode 默认 cross-origin；thin 默认 150/300；h1 对 game/tool 页面类型豁免（见 rules.json appliesTo）。","items":{"net.redirectMaxHops":{"default":3,"min":1,"max":10,"unit":"hops","grade":"empirical","label":"重定向上限跳数","note":"无官方上限，通行 3 跳内"},"net.ttfbMs":{"default":1500,"min":200,"max":5000,"unit":"ms","grade":"standard","label":"TTFB 判定线","note":"web.dev: good ≤800ms / poor >1800ms；判定线取中间 1500ms"},"net.singleFileMaxMB":{"default":3,"min":0.5,"max":20,"unit":"MB","grade":"empirical","label":"单文件体积上限","note":"首屏资源经验线"},"net.externalRequestsMax":{"default":0,"min":0,"max":50,"unit":"count","grade":"empirical","label":"外部请求上限（仅零素材工具页）","note":"仅 pageType=tool 生效"},"net.tlsExpiryDays":{"default":14,"min":1,"max":90,"unit":"days","grade":"empirical","label":"TLS 剩余天数下限","note":""},"net.timeoutMs":{"default":45000,"min":15000,"max":120000,"unit":"ms","grade":"empirical","label":"单页扫描超时","note":"结构参数"},"run.firstFrameFailMs":{"default":8000,"min":1000,"max":30000,"unit":"ms","grade":"empirical","label":"首帧失败线","note":""},"run.firstFrameWarnMs":{"default":5000,"min":500,"max":15000,"unit":"ms","grade":"empirical","label":"首帧警告线","note":""},"run.consoleErrorMax":{"default":3,"min":1,"max":50,"unit":"count","grade":"empirical","label":"console error 上限","note":""},"run.pageErrorMax":{"default":0,"min":0,"max":10,"unit":"count","grade":"empirical","label":"未捕获页面错误上限","note":"0 = 有错即报"},"run.fpsDesktopMin":{"default":30,"min":15,"max":60,"unit":"fps","grade":"empirical","label":"桌面档帧率下限","note":""},"run.fpsLowTierMin":{"default":15,"min":5,"max":60,"unit":"fps","grade":"empirical","label":"低配档帧率下限","note":""},"run.longTaskMs":{"default":200,"min":50,"max":1000,"unit":"ms","grade":"standard","label":"长任务判定线","note":"标准定义 >50ms；判定线取 200ms（已锁决策 D2）"},"run.longTaskCountMax":{"default":3,"min":1,"max":30,"unit":"count","grade":"empirical","label":"长任务次数上限","note":""},"perf.requireSMaxAge":{"default":true,"type":"boolean","grade":"empirical","label":"是否检查 HTML 文档 CDN 缓存","note":""},"perf.cacheMinSMaxAgeSec":{"default":600,"min":60,"max":86400,"unit":"s","grade":"empirical","label":"s-maxage 最低秒数（HTML 文档 CDN 缓存）","note":"2027-01-02 校准：3600s 对绝大多数站点过严（Cloudflare Pages 默认 max-age=0 或 s-maxage=1800），改为 600s 且降为 P3 提示；规则名改为与实测口径一致（测的是 HTML 文档响应头，不是静态资源）"},"perf.lcpMs":{"default":2500,"min":1000,"max":6000,"unit":"ms","grade":"standard","label":"LCP 上限","note":"web.dev Core Web Vitals"},"perf.clsMax":{"default":0.1,"min":0.01,"max":0.5,"unit":"score","grade":"standard","label":"CLS 上限","note":"web.dev Core Web Vitals"},"perf.requireCompression":{"default":true,"type":"boolean","grade":"empirical","label":"是否检查压缩","note":""},"seo.titleMaxLenLatin":{"default":60,"min":30,"max":120,"unit":"char","grade":"empirical","label":"title 上限（拉丁）","note":""},"seo.titleMaxLenCJK":{"default":30,"min":15,"max":60,"unit":"char","grade":"empirical","label":"title 上限（CJK）","note":""},"seo.descMaxLen":{"default":160,"min":70,"max":320,"unit":"char","grade":"empirical","label":"description 上限","note":""},"seo.h1Expected":{"default":1,"min":0,"max":3,"unit":"count","grade":"empirical","label":"期望 H1 数量","note":"game/tool 页面类型豁免"},"seo.thinWordsLatin":{"default":150,"min":50,"max":1000,"unit":"words","grade":"empirical","label":"薄页词数（拉丁）","note":"已锁决策 D4"},"seo.thinWordsCJK":{"default":300,"min":100,"max":2000,"unit":"chars","grade":"empirical","label":"薄页字数（CJK）","note":"已锁决策 D4"},"seo.altMissingShare":{"default":0.5,"min":0.1,"max":1,"unit":"ratio","grade":"empirical","label":"缺 alt 图片占比阈值","note":""},"seo.altMinImages":{"default":3,"min":1,"max":20,"unit":"count","grade":"empirical","label":"触发检查的最少图片数","note":""},"seo.canonicalOffMode":{"default":"cross-origin","enum":["cross-origin","non-self","off"],"grade":"empirical","label":"canonical 他指判定口径","note":"已锁决策 D3"},"seo.sitemapSampleSize":{"default":12,"min":3,"max":50,"unit":"count","grade":"empirical","label":"sitemap 抽样条数","note":""},"seo.sitemapDeadTolerance":{"default":0,"min":0,"max":5,"unit":"count","grade":"empirical","label":"sitemap 抽样死链容忍数","note":""},"seo.sitemapMinUrlsForLastmod":{"default":50,"min":1,"max":1000,"unit":"count","grade":"empirical","label":"检查 lastmod 的最少 URL 数","note":""},"seo.crawlDepthMax":{"default":3,"min":1,"max":6,"unit":"depth","grade":"empirical","label":"最大点击深度","note":""},"seo.orphanShareMax":{"default":0.1,"min":0,"max":1,"unit":"ratio","grade":"empirical","label":"孤儿页占比上限","note":""},"seo.dupTitleMinCount":{"default":2,"min":2,"max":10,"unit":"count","grade":"empirical","label":"重复标题最少页数","note":""},"seo.thinShareMax":{"default":0.1,"min":0,"max":1,"unit":"ratio","grade":"empirical","label":"薄页占比上限","note":""},"gdir.canvasRatioMin":{"default":0.4,"min":0,"max":1,"unit":"ratio","grade":"empirical","label":"首屏 canvas 占比下限","note":"已锁决策 D1：全量开放"},"gdir.firstInteractionMs":{"default":5000,"min":1000,"max":15000,"unit":"ms","grade":"empirical","label":"首屏可交互时限","note":""},"scan.batchMax":{"default":50,"min":1,"max":500,"unit":"count","grade":"empirical","label":"批量队列上限（预设）","note":"Lite 单页不使用此参数"},"scan.lowTierCpuThrottle":{"default":4,"min":1,"max":20,"unit":"x","grade":"empirical","label":"低配 CPU 降速倍数","note":""},"scan.lowTierNetwork":{"default":"Slow 4G","enum":["Slow 4G","Fast 4G","3G"],"grade":"empirical","label":"低配网络档","note":"","type":"string"},"scan.desktopViewport":{"default":"1280x900","min":640,"max":4096,"grade":"empirical","label":"桌面视口","note":"","type":"string"},"scan.mobileViewport":{"default":"390x844","min":640,"max":4096,"grade":"empirical","label":"移动视口","note":"","type":"string"},"scan.freeDailyLimit":{"default":10,"min":1,"max":100,"unit":"count","grade":"empirical","label":"每日扫描次数上限（预设）","note":"Lite 本地运行，不启用远端限额"},"seo.unsizedMinImages":{"default":3,"min":1,"max":20,"unit":"count","grade":"empirical","label":"检查 width/height 的最少图片数","note":"Lighthouse unsized-images 对应检查"},"seo.unsizedShare":{"default":0.5,"min":0.1,"max":1,"unit":"ratio","grade":"empirical","label":"缺尺寸图片占比阈值","note":""},"perf.headBlockingMax":{"default":4,"min":1,"max":30,"unit":"count","grade":"empirical","label":"head 同步阻塞脚本/样式上限","note":"同步 <script src> 与 <link rel=stylesheet> 计数"}}};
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
  const passed = [];
  const notMeasured = [];
  const notApplicable = [];
  let evaluated = 0;

  for (const rule of rules) {
    const r = applyOneRuleCached(rule, metrics, thresholds, pageType, mode, deviceTier);
    if (r.status === 'not_applicable') { notApplicable.push({ ruleId: rule.id, name: rule.name, why: r.why }); continue; }
    if (r.status === 'not_measured') { notMeasured.push({ ruleId: rule.id, name: rule.name, layer: rule.layer, missing: r.missing, why: r.why }); continue; }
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
        evidence: liteEvidence(rule, metrics, thresholds, thresholdsDoc),
      });
    } else if (r.status === 'pass') {
      passed.push({
        ruleId: rule.id,
        name: rule.name,
        layer: rule.layer,
        severity: rule.severity,
        pilot: rule.status === 'pilot',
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
    passed,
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
    let __lcp = 0, __cls = 0, __longTasks = 0, __consoleErrors = 0, __pageErrors = 0;
    const __onErr = () => { __pageErrors += 1; };
    try { window.addEventListener('error', __onErr, true); window.addEventListener('unhandledrejection', __onErr, true); } catch (e) {}
    let __origConsoleError = null;
    try { __origConsoleError = console.error; console.error = function () { __consoleErrors += 1; return __origConsoleError && __origConsoleError.apply(console, arguments); }; } catch (e) {}
    try { new PerformanceObserver((list) => { for (const e of list.getEntries()) if (e && e.startTime > __lcp) __lcp = e.startTime; }).observe({ type: 'largest-contentful-paint', buffered: true }); } catch (e) {}
    try { new PerformanceObserver((list) => { for (const e of list.getEntries()) if (e && !e.hadRecentInput) __cls += Number(e.value) || 0; }).observe({ type: 'layout-shift', buffered: true }); } catch (e) {}
    try { new PerformanceObserver((list) => { __longTasks += list.getEntries().length; }).observe({ type: 'longtask', buffered: true }); } catch (e) {}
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
      out.lcpMs = __lcp > 0 ? Math.round(__lcp) : undefined;
      out.cls = Math.round(__cls * 1000) / 1000;
      out.longTasks = __longTasks;
      out.consoleErrors = __consoleErrors;
      out.pageErrors = __pageErrors;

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
    try { window.removeEventListener('error', __onErr, true); window.removeEventListener('unhandledrejection', __onErr, true); } catch (e) {}
    try { if (__origConsoleError) console.error = __origConsoleError; } catch (e) {}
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

  // 2027-01-02 新增指标（hreflang / JSON-LD 结构 / 图片尺寸 / meta refresh / lang / head 阻塞资源）
  try {
    const hls = Array.from(document.querySelectorAll('link[rel~="alternate"][hreflang]'));
    const HL_RE = /^(x-default|[a-z]{2,3}(-[a-z0-9]{2,8})*)$/;
    let hlBad = 0; let hlSelf = false;
    const stripH = (u) => String(u || '').replace(/#.*$/, '').replace(/\/$/, '');
    for (const l of hls) {
      const hl = String(l.getAttribute('hreflang') || '').trim().toLowerCase();
      const href = l.getAttribute('href') || '';
      let abs = '';
      try { abs = href ? new URL(href, location.href).href : ''; } catch (e) {}
      if (!abs || !HL_RE.test(hl)) hlBad += 1;
      if (abs && stripH(abs) === stripH(location.href)) hlSelf = true;
    }
    out.hreflangCount = hls.length; out.hreflangInvalid = hlBad; out.hreflangSelf = hlSelf;
    let schemaIssues = 0;
    for (const s of ld) {
      let parsed = null;
      try { parsed = JSON.parse((s.textContent || '').trim()); } catch (e) { continue; }
      const items = Array.isArray(parsed) ? parsed : (parsed && Array.isArray(parsed['@graph']) ? parsed['@graph'] : [parsed]);
      for (const it of items) {
        if (!it || typeof it !== 'object') { schemaIssues += 1; continue; }
        const ctx = it['@context'] || (parsed && !Array.isArray(parsed) ? parsed['@context'] : null);
        if (!ctx || typeof ctx !== 'string' || !/schema\.org/i.test(ctx)) schemaIssues += 1;
        if (!it['@type']) schemaIssues += 1;
      }
    }
    out.jsonLdSchemaIssues = schemaIssues;
    out.imagesUnsized = imgs.filter((i) => !i.getAttribute('width') || !i.getAttribute('height')).length;
    out.metaRefresh = !!document.querySelector('meta[http-equiv="refresh" i]');
    out.langEmpty = !String(document.documentElement.getAttribute('lang') || '').trim();
    const hs = Array.from(document.querySelectorAll('head script[src]')).filter((x) => !x.hasAttribute('async') && !x.hasAttribute('defer') && String(x.getAttribute('type') || '').toLowerCase() !== 'module').length;
    const hc = document.querySelectorAll('head link[rel~="stylesheet"]').length;
    out.headBlockingAssets = hs + hc;
  } catch (e) {}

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
  // 门户页/目录/商店特征：站内链接数量 + 导航/收录/商店等关键词（启发式，低置信度）
  try {
    const links = document.querySelectorAll('a[href]').length;
    const sample = (title + ' ' + (document.querySelector('meta[name="description"]')?.getAttribute('content') || '') + ' ' + (document.body ? String(document.body.innerText || '').slice(0, 3000) : '')).toLowerCase();
    const portalRe = /(directory|listing|submit (a )?(tool|site|product)|browse (tools|sites|apps)|marketplace|app store|store|pricing|sign in|log in|add listing|submit website|目录|导航站|收录|提交工具|提交网址|商城|商店|登录)/i;
    out.gdirIsPortalPage = links >= 8 && portalRe.test(sample);
  } catch (e) { out.gdirIsPortalPage = false; }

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
async function liteCollectSiteChecks(url, sampleSize, options) {
  options = options || {};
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
  if (options.withContext) return { checks: out, urls, robots, origin, host: u.host };
  return out;
}

async function liteScan(pageType, scanUrl) {
  const url = scanUrl || location.href;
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
      redirectHops: (finalUrl === url && typeof dom.navRedirectCount === 'number') ? dom.navRedirectCount : undefined,
      ttfbMs,
      singleFileMaxMB: main.singleFileMaxMB,
      externalRequests: main.externalRequests,
    },
    content: {
      titleLenLatin: dom.titleLenLatin,
      titleLenCjk: dom.titleLenCjk,
      descriptionLen: dom.descriptionLen,
      titleText: dom.titleText || '',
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
      hydrationShell: dom.hydrationShell,
      dynamicChunk404: main.dynamicChunk404,
      mixedContent: mixed,
      soft404: dom.soft404,
      hreflangCount: dom.hreflangCount, hreflangInvalid: dom.hreflangInvalid, hreflangSelf: dom.hreflangSelf,
      jsonLdSchemaIssues: dom.jsonLdSchemaIssues, imagesUnsized: dom.imagesUnsized,
      metaRefresh: dom.metaRefresh, langEmpty: dom.langEmpty, headBlockingAssets: dom.headBlockingAssets,
    },
    runtime: {
      canvasCount: main.canvasCount,
      canvasVisible: main.canvasVisible,
      webgpuAvailable: main.webgpuAvailable,
      webgl2Available: main.webgl2Available,
      firstFrameMs: main.firstFrameMs,
      interactiveMs: main.interactiveMs,
      consoleErrors: main.consoleErrors,
      pageErrors: main.pageErrors,
      loadingPreheat: dom.loadingPreheat,
    },
    perf: { fpsDesktop: main.fpsDesktop, lcpMs: main.lcpMs, cls: main.cls, longTasks: main.longTasks, assetSMaxAgeSec, assetsCompressed },
    seo: site,
    stability: hostHeuristics(finalUrl || url, dom.titleText || ''),
    gdir: {
      canvasRatio: main.canvasRatio,
      isPortalPage: dom.gdirIsPortalPage,
      iframeEmbeddable: docStatus ? isIframeEmbeddable(headers) : undefined,
      allHttps: isHttps ? mixed === 0 : false,
      loginGate: dom.gdirLoginGate,
      touchReady: dom.gdirTouchReady,
      englishCopy: dom.gdirEnglishCopy,
    },
  };
}

// ---------- Lite 报告层（v1.3） ----------
const LITE_VERSION = '1.9.1';
const LITE_COMMERCIAL_UI = false; // 油猴版暂不展示商业化授权入口，保留能力供桌面/扩展启用
const LITE_API_BASE = 'https://indexguard.craftisle.com';
const LITE_API_FALLBACK = 'https://indexguard-telemetry.yysam123456.workers.dev';
let liteFallbackNotified = false;
const LITE_TELEMETRY_ENDPOINT = LITE_API_BASE + '/v1/ingest/events';
const LITE_LICENSE_VERIFY_ENDPOINT = LITE_API_BASE + '/license/verify';
const LITE_PRICING_URL = LITE_API_BASE + '/pricing';
const LITE_PLAN_LABELS = { free: 'Community', pro: 'Pro', team: 'Team', enterprise: 'Enterprise' };
const LITE_STORE_KEYS = {
  overrides: 'indexguard.lite.overrides.v1',
  history: 'indexguard.lite.history.v2',
  historyLegacy: 'indexguard.lite.history.v1',
  installation: 'indexguard.lite.installation.v1',
  pending: 'indexguard.lite.pending.v1',
  license: 'indexguard.lite.license.v1',
  batch: 'indexguard.lite.batch.v1',
  site: 'indexguard.lite.site.v1',
  schedules: 'indexguard.lite.schedules.v1',
  scheduleLock: 'indexguard.lite.schedule.lock.v1',
  onboarded: 'indexguard.lite.onboarded.v1',
  lastVersion: 'indexguard.lite.lastVersion.v1',
  lastRules: 'indexguard.lite.lastRules.v1',
};
// 免费轻量工作台边界（与桌面付费版的规模/渲染级能力区分）
const LITE_BATCH_MAX = 10;
const LITE_BATCH_TIMEOUT_MS = 75000;
const LITE_SITE_MAX_PAGES = 50;
const LITE_HISTORY_URLS = 30;
const LITE_HISTORY_SNAPSHOTS = 10;
const LITE_SCHEDULES_MAX = 3;
const LITE_SCHEDULE_MIN_MINUTES = 60;
const LITE_SCHEDULE_TICK_MS = 60000;

const LITE_FIELD_LABELS = {
  'http.status': 'HTTP 状态码',
  'http.ttfbMs': 'TTFB（ms）',
  'http.singleFileMaxMB': '最大单文件体积（MB）',
  'http.externalRequests': '外部请求数',
  'http.redirectHops': '重定向跳数',
  'http.tlsExpiryDays': 'TLS 证书剩余天数',
  'content.titleLenLatin': 'title 拉丁字符数',
  'content.titleLenCjk': 'title 中文字符数',
  'content.descriptionLen': 'description 长度',
  'content.h1Count': 'H1 数量',
  'content.canonicalPresent': 'canonical 是否存在',
  'content.canonicalSelf': 'canonical 是否自指',
  'content.canonicalSameOrigin': 'canonical 是否同源',
  'content.noindex': 'noindex',
  'content.imagesTotal': '图片总数',
  'content.imagesMissingAlt': '缺 alt 图片数',
  'content.wordsLatin': '正文词数（拉丁）',
  'content.wordsCjk': '正文字数（中文）',
  'content.jsonLdCount': 'JSON-LD 数量',
  'content.jsonLdParseErrors': 'JSON-LD 解析错误数',
  'content.hreflangCount': 'hreflang 条数',
  'content.hreflangInvalid': 'hreflang 非法条数',
  'content.hreflangSelf': 'hreflang 含自引用',
  'content.jsonLdSchemaIssues': 'JSON-LD 结构问题数',
  'content.imagesUnsized': '缺 width/height 图片数',
  'content.metaRefresh': 'meta refresh 跳转',
  'content.langEmpty': 'html 缺 lang',
  'content.headBlockingAssets': 'head 同步阻塞资源数',
  'content.inSitemap': '页面在 sitemap 中',
  'content.brokenInternalLinks': '抽样内链死链数',
  'geo.llmsChecked': '已检查 llms.txt',
  'geo.llmsStatus': 'llms.txt HTTP 状态',
  'geo.aiBotsBlocked': '被整站封禁的 AI 爬虫数',
  'content.dynamicChunk404': '动态 chunk 404 数',
  'content.mixedContent': '混合内容数',
  'content.soft404': '软 404',
  'content.hydrationShell': 'hydration 前 DOM 空壳',
  'runtime.canvasCount': 'canvas 数量',
  'runtime.canvasVisible': 'canvas 可见',
  'runtime.webgpuAvailable': 'WebGPU 可用',
  'runtime.webgl2Available': 'WebGL2 可用',
  'runtime.firstFrameMs': '首帧耗时（ms）',
  'runtime.firstFrameBlank': '首帧空白',
  'runtime.interactiveMs': '可交互耗时（ms）',
  'runtime.consoleErrors': 'console error 数',
  'runtime.pageErrors': '未捕获页面错误数',
  'runtime.crashed': '页面崩溃/无响应',
  'runtime.orientationOk': '横竖屏切换正常',
  'runtime.audioContextSuspended': 'AudioContext 挂起',
  'runtime.touchResponds': '触屏响应',
  'runtime.loadingPreheat': '加载期预热',
  'perf.fpsDesktop': '桌面帧率（FPS）',
  'perf.fpsLowTier': '低配帧率（FPS）',
  'perf.assetSMaxAgeSec': '静态资源 s-maxage（s）',
  'perf.assetsCompressed': '资源已压缩',
  'perf.hasDowngradePath': '存在画质降级路径',
  'perf.longTasks': '长任务次数',
  'perf.webgpuDegradedBlank': '禁用 WebGPU 后白屏',
  'perf.lowTierCrashes': '低配注入后崩溃',
  'seo.robotsStatus': 'robots.txt 状态码',
  'seo.sitemapStatus': 'sitemap 状态码',
  'seo.robotsDisallowAll': 'robots 全站封锁',
  'seo.sitemapIsIndex': 'sitemap 为索引文件',
  'seo.sitemapExpanded': 'sitemap 已展开',
  'seo.sitemapUrlCount': 'sitemap URL 数',
  'seo.sitemapLastmodCount': 'sitemap 含 lastmod 数',
  'seo.sitemapCrossHost': 'sitemap 跨站 URL 数',
  'seo.sitemapSampled': 'sitemap 抽样数',
  'seo.sitemapDead': 'sitemap 抽样死链数',
  'seo.sitemap3xx': 'sitemap 中 3xx URL 数',
  'seo.sitemapDisallowed': 'robots 拦截的 sitemap URL 数',
  'gdir.canvasRatio': '首屏 canvas 占比',
  'gdir.isPortalPage': '命中门户页特征',
  'gdir.iframeEmbeddable': '可 iframe 嵌入',
  'gdir.allHttps': '全站 HTTPS 且无混合内容',
  'gdir.loginGate': '命中登录墙/付费墙/年龄门',
  'gdir.touchReady': '触屏可用',
  'gdir.englishCopy': '英文文案（弱信号）',
  'meta.lang': '页面语言',
  'meta.pageType': '页面类型',
  'stability.consecutiveFailures': '连续扫描失败次数',
  'stability.tempFreeHost': '临时免费托管域',
  'stability.titleDomainCollision': '标题与域名精确撞名',
};

const LITE_FIX_TEMPLATES = {
  'T-HREFLANG': ['为多语言/多地区页面补齐 hreflang，语言码用 ISO 639-1（如 en、zh-Hans、x-default）。', '每组 hreflang 互相引用且包含指向当前页自身的一条，目标 URL 必须可访问。', '修改后复测 hreflangInvalid == 0 且 hreflangSelf == true。'],
  'T-IMG-SIZE': ['为内容图片补 width/height 属性或在 CSS 中声明 aspect-ratio，避免加载后布局跳动。', '响应式图片同时提供 srcset 与 sizes。', '修改后复测缺尺寸图片占比下降。'],
  'T-BROKEN-LINK': ['打开扫描证据里的内链地址，修正拼写或更新已改版的链接。', '已下线的页面做 301 到最相关的现存页面，不要留 404。', '修改后复测 sampled broken links == 0。'],
  'T-HTML-LANG': ['在 <html> 标签上声明页面主语言，例如 <html lang="en"> 或 <html lang="zh-CN">。', '多语言站点每个语言版本声明各自的 lang。', '修改后复测 langEmpty == false。'],
  'T-GEO-LLMS': ['在站点根目录发布 /llms.txt（纯文本 Markdown，列出核心页面与简介）。', '同时在 robots.txt 里允许主流 AI 爬虫访问它。', '发布后访问 https://你的域名/llms.txt 确认返回 200。'],
  'T-GEO-ROBOTS': ['检查 robots.txt 里 GPTBot / ClaudeBot / Google-Extended / PerplexityBot 等 User-agent 组。', '如果想被 AI 搜索引用，不要把整站 Disallow: / 写进这些组。', '修改后复测 aiBotsBlocked 下降。'],
  'T-DEPLOY-FIX': ['检查部署环境与发布记录，确认主链接返回 200。', '如源站异常先回滚或修复部署，再重新发布。', '重新部署后复测状态码与首屏内容。'],
  'T-REDIRECT': ['把站内入口、分享链接和 sitemap 改成最终 URL。', '减少不必要的跳转链，确保一次跳转内到达终点。'],
  'T-CDN': ['为页面接入 CDN 或边缘缓存，优先缓存 HTML 和静态资源。', '检查源站响应时间，必要时优化后端或数据库查询。'],
  'T-SPLIT': ['拆分首屏 JS/CSS，把非关键资源改为延迟加载。', '压缩并移除未使用代码，让单个静态文件低于阈值。'],
  'T-INLINE': ['零素材工具页避免加载第三方外部脚本和样式。', '把必要代码内联或自托管，减少外部请求。'],
  'T-TLS': ['检查 TLS 证书有效期并开启自动续期。', '续期后确认证书链完整、剩余天数高于阈值。'],
  'T-WEBGL-FALLBACK': ['检测到 WebGPU 不可用时回退到 WebGL2 或 2D 渲染。', '无 GPU 环境提供静态/低特效回退页面。'],
  'T-CANVAS': ['确认主交互脚本已执行并创建可见 canvas。', '检查 canvas 尺寸与 CSS，确保没有被隐藏或压成 0 高。'],
  'T-FIRST-FRAME': ['首屏先输出可见内容，避免长时间白屏。', '延迟非首屏脚本、字体和重资源，优先渲染首屏。'],
  'T-DYNAMIC-RESOLUTION': ['根据设备能力与实时帧率动态降低分辨率或特效。', '提供高/中/低档位，并默认使用保守档。'],
  'T-PREWARM': ['在加载阶段预热关键资源、字体和着色器。', '把重初始化移出首屏关键路径，减少首次交互阻塞。'],
  'T-ERROR-TRACE': ['打开控制台定位未捕获错误与脚本异常。', '修复异常后复测错误数，必要时增加全局兜底捕获。'],
  'T-RECOVER': ['增加页面超时或崩溃后的恢复与重试机制。', '检查长任务与死循环，避免页面无响应。'],
  'T-LOW-TIER': ['提供低配档或关闭高开销特效的降级模式。', '在低配设备上默认启用降级并复测帧率。'],
  'T-WORKER': ['把长任务拆分为小块或移入 Web Worker。', '降低主线程阻塞，复测长任务次数。'],
  'T-CACHE-HEADERS': ['为静态资源配置 Cache-Control: s-maxage。', '确认 CDN 生效并返回预期的缓存头。'],
  'T-COMPRESS': ['在服务器或 CDN 开启 gzip/brotli 压缩。', '确认响应头包含 Content-Encoding，复测静态资源体积。'],
  'T-TIER-SYSTEM': ['建立高/中/低设备档位与特效开关。', '默认使用保守档，并在运行时检测降级条件。'],
  'T-TOUCH': ['检查触屏事件绑定和可点击区域大小。', '在手机或触屏模拟环境验证点击、滑动和输入。'],
  'T-ORIENTATION': ['监听横竖屏变化并重新布局、重绘。', '验证旋转后没有错位、遮挡或画布尺寸异常。'],
  'T-AUDIO-SESSION': ['在用户首次手势后调用 resume() 恢复 AudioContext。', '确认音频会话不再停留在 suspended 状态。'],
  'T-JSONLD': ['添加或修正 JSON-LD 结构化数据。', '用 JSON 校验工具确认语法有效，并复测解析错误为 0。'],
  'T-SSG': ['使用预渲染、静态生成或服务端渲染首屏内容。', '确保 hydration 前页面已包含可索引的正文与标题。'],
  'T-META': ['补齐或修正 title、description、canonical、H1 和 noindex。', '确保标题/描述长度合理、每个页面唯一，canonical 指向期望 URL。', '修改后重新扫描确认对应指标恢复正常。'],
  'T-SITEMAP': ['检查 robots.txt 与 sitemap 均可公开访问并返回 200。', '清理死链、跨站 URL、3xx 跳转以及被 robots 拦截的 sitemap URL。', '重新提交 sitemap 并复测。'],
  'T-CHECK-CF': ['检查构建产物与部署配置，定位返回 404 的动态 chunk。', '修复后确认构建文件完整，复测 chunk 404 为 0。'],
  'T-STABLE-HOST': ['迁移到自有域名或稳定托管服务。', '更新 canonical、sitemap 和站内链接后复测。'],
  'T-NAMING': ['调整页面标题，使其与域名语义一致。', '避免标题与域名精确撞名或产生误导。'],
  'T-MIXED-CONTENT': ['把 HTTP 资源全部改为 HTTPS 或同源可信任地址。', '复测混合内容数为 0。'],
  'T-ALT': ['给内容图片补充有意义的 alt 描述。', '装饰图片使用空 alt，复测缺 alt 比例。'],
  'T-CONTENT': ['给薄页补充有价值正文，或合并到更完整的页面。', '复测正文词数与薄页占比。'],
  'T-LINKGRAPH': ['增加站内入口与相关链接，降低点击深度。', '检查孤儿页并从主导航或内容页链接到它们。'],
};

function liteEvidence(rule, metrics, thresholds, thresholdsDoc) {
  let refs = [];
  try { refs = compiled(rule).refs || []; } catch (e) { refs = []; }
  const metricItems = [];
  const thresholdItems = [];
  for (const ref of refs) {
    if (ref.startsWith('T:')) {
      const key = ref.slice(2);
      const meta = (thresholdsDoc && thresholdsDoc.items && thresholdsDoc.items[key]) || {};
      thresholdItems.push({
        key,
        label: meta.label || key,
        used: thresholds.values[key],
        def: meta.default,
        unit: meta.unit || '',
        grade: meta.grade || '',
        note: meta.note || '',
      });
    } else {
      let v;
      try { v = getPath(metrics, ref); } catch (e) { v = undefined; }
      metricItems.push({ path: ref, value: v });
    }
  }
  const fix = LITE_FIX_TEMPLATES[rule.fixTemplateId] || [];
  return { metrics: metricItems, thresholds: thresholdItems, fix };
}

function liteStoreGet(key, fallback) {
  try {
    if (typeof GM_getValue === 'function') {
      const v = GM_getValue(key, null);
      if (v != null) {
        if (typeof v === 'string') { try { return JSON.parse(v); } catch (e) { return v; } }
        return v;
      }
    }
  } catch (e) {}
  try {
    const raw = localStorage.getItem(key);
    return raw == null ? fallback : JSON.parse(raw);
  } catch (e) { return fallback; }
}

function liteStoreSet(key, value) {
  try {
    if (typeof GM_setValue === 'function') { GM_setValue(key, value); return; }
  } catch (e) {}
  try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) {}
}

function liteLoadOverrides() {
  const raw = liteStoreGet(LITE_STORE_KEYS.overrides, {});
  const built = buildThresholds(__THRESHOLDS__, raw && typeof raw === 'object' ? raw : {});
  return built.overrides || {};
}

function liteSaveOverrides(overrides) {
  liteStoreSet(LITE_STORE_KEYS.overrides, overrides || {});
}

// ---------- 轻量工作台（v1.7）：批量 / 站点 / 多快照历史 / 浏览器内定时 ----------
function liteNowIso() { return new Date().toISOString(); }

function liteCleanUrl(url, base) {
  try {
    const u = new URL(String(url || ''), base || location.href);
    u.hash = '';
    return u.href;
  } catch (e) { return String(url || '').trim(); }
}

function liteParseRouteMarker(hash) {
  const h = String(hash || '');
  let m = h.match(/^#ig-batch=([^:]+):(\d+)$/);
  if (m) return { kind: 'batch', id: decodeURIComponent(m[1]), index: Number(m[2]) };
  m = h.match(/^#ig-sched=(.+)$/);
  if (m) return { kind: 'sched', id: decodeURIComponent(m[1]) };
  return null;
}

function liteNormalizeHttpUrl(raw, base) {
  try {
    let s = String(raw || '').trim();
    if (!s) return '';
    if (!/^https?:\/\//i.test(s)) {
      if (/^[a-z0-9.-]+\.[a-z]{2,}(\/|$)/i.test(s)) s = 'https://' + s;
      else return '';
    }
    const u = new URL(s, base || location.href);
    if (!/^https?:$/.test(u.protocol)) return '';
    u.hash = '';
    return u.href;
  } catch (e) { return ''; }
}

function liteParseBatchUrls(text) {
  const lines = String(text || '').split(/\r?\n/).map((x) => x.trim()).filter(Boolean);
  const urls = [];
  const invalid = [];
  const seen = new Set();
  for (const line of lines) {
    const href = liteNormalizeHttpUrl(line);
    if (!href) { invalid.push(line); continue; }
    if (!seen.has(href)) { seen.add(href); urls.push(href); }
  }
  return { urls, invalid, overLimit: Math.max(0, urls.length - LITE_BATCH_MAX) };
}

function liteLoadHistory() {
  let raw = liteStoreGet(LITE_STORE_KEYS.history, null);
  if (!raw) raw = liteStoreGet(LITE_STORE_KEYS.historyLegacy, null);
  const out = {};
  if (!raw || typeof raw !== 'object') return out;
  for (const [url, val] of Object.entries(raw)) {
    let arr = [];
    if (Array.isArray(val)) arr = val;
    else if (val && typeof val === 'object' && typeof val.score === 'number') arr = [val];
    arr = arr.filter((x) => x && typeof x === 'object' && typeof x.score === 'number')
      .sort((a, b) => String(a.scannedAt || '').localeCompare(String(b.scannedAt || '')))
      .slice(-LITE_HISTORY_SNAPSHOTS);
    if (arr.length) out[url] = arr;
  }
  return out;
}

function liteSaveHistoryMap(hist) { liteStoreSet(LITE_STORE_KEYS.history, hist || {}); }

function liteSnapshotOf(r) {
  const c = r.counts || {};
  return {
    score: r.score,
    grade: r.grade,
    verdict: r.admission && r.admission.verdict,
    issueIds: (r.issues || []).map((i) => i.ruleId),
    issues: (r.issues || []).length,
    passed: c.passed || 0,
    notMeasured: c.notMeasured || 0,
    evaluated: c.evaluated || 0,
    scannedAt: (r.meta && r.meta.scannedAt) || liteNowIso(),
  };
}

function liteHistoryPush(url, report) {
  const key = liteCleanUrl(url || (report && report.meta && report.meta.url) || '');
  if (!key) return liteLoadHistory();
  const hist = liteLoadHistory();
  const arr = Array.isArray(hist[key]) ? hist[key].slice() : [];
  arr.push(liteSnapshotOf(report));
  hist[key] = arr.slice(-LITE_HISTORY_SNAPSHOTS);
  const entries = Object.entries(hist).sort((a, b) => {
    const ta = String((a[1][a[1].length - 1] || {}).scannedAt || '');
    const tb = String((b[1][b[1].length - 1] || {}).scannedAt || '');
    return tb.localeCompare(ta);
  }).slice(0, LITE_HISTORY_URLS);
  const next = {};
  for (const [k, v] of entries) next[k] = v;
  liteSaveHistoryMap(next);
  return next;
}

function liteLatestSnapshot(url) {
  const hist = liteLoadHistory();
  const arr = hist[liteCleanUrl(url)] || hist[url] || [];
  return arr.length ? arr[arr.length - 1] : null;
}

// 兼容旧调用：只写入并保留新快照格式
function liteSaveHistory(url, r) { liteHistoryPush(url, r); }

function liteWorkerBadge(text) {
  try {
    let el = document.getElementById('indexguard-lite-worker');
    if (!el) {
      el = document.createElement('div');
      el.id = 'indexguard-lite-worker';
      el.style.cssText = 'position:fixed;right:16px;bottom:16px;z-index:2147483647;background:#0b1220;color:#dbeafe;border:1px solid #2563eb;border-radius:9px;padding:8px 11px;font:12px/1.4 system-ui,-apple-system,"PingFang SC",sans-serif;box-shadow:0 8px 24px rgba(0,0,0,.35);max-width:360px';
      (document.body || document.documentElement).appendChild(el);
    }
    el.textContent = 'IndexGuard · ' + text;
  } catch (e) {}
}

function liteOpenWorkerTab(url) {
  try {
    if (typeof GM_openInTab === 'function') {
      GM_openInTab(url, { active: false, insert: true, setParent: true });
      return { ok: true };
    }
    const w = window.open(url, '_blank');
    if (!w) return { ok: false, error: '浏览器拦截了新标签页，请允许本站弹窗后重试' };
    return { ok: true, tab: w };
  } catch (e) {
    return { ok: false, error: String((e && e.message) || e || '打开标签页失败') };
  }
}

// ---------- 批量 URL（≤10，顺序标签页扫描） ----------
function liteLoadBatchJob() {
  const j = liteStoreGet(LITE_STORE_KEYS.batch, null);
  return j && j.schema === 'indexguard.lite.batch/v1' ? j : null;
}

function liteSaveBatchJob(job) {
  job.updatedAt = liteNowIso();
  liteStoreSet(LITE_STORE_KEYS.batch, job);
  return job;
}

function liteBatchMarker(id, idx) { return '#ig-batch=' + encodeURIComponent(id) + ':' + idx; }

function liteStartBatch(text, pageType) {
  const parsed = liteParseBatchUrls(text);
  if (!parsed.urls.length) return { ok: false, error: parsed.invalid.length ? '没有合法 URL（需 http/https）' : '请先粘贴至少一个 URL' };
  if (parsed.invalid.length) return { ok: false, error: '有 ' + parsed.invalid.length + ' 行不是合法 URL：' + parsed.invalid.slice(0, 2).join('、') };
  if (parsed.urls.length > LITE_BATCH_MAX) return { ok: false, error: `免费轻量版单次最多 ${LITE_BATCH_MAX} 个 URL，当前 ${parsed.urls.length} 个；更多请分批或使用桌面端` };
  const running = liteLoadBatchJob();
  if (running && running.status === 'running') return { ok: false, error: '已有批量任务正在运行，请等待完成或先取消' };
  const job = {
    schema: 'indexguard.lite.batch/v1',
    id: 'b' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
    status: 'running',
    pageType: pageType || 'website',
    urls: parsed.urls,
    total: parsed.urls.length,
    index: 0,
    results: new Array(parsed.urls.length).fill(null),
    startedAt: liteNowIso(), updatedAt: liteNowIso(), lastProgressAt: Date.now(), finishedAt: null,
  };
  liteSaveBatchJob(job);
  liteTrackEvent('batch.started', { kind: 'batch', total: job.urls.length, pageType: job.pageType || 'website' });
  const opened = liteOpenWorkerTab(job.urls[0] + liteBatchMarker(job.id, 0));
  if (!opened.ok) {
    job.status = 'error'; job.error = opened.error; job.finishedAt = liteNowIso();
    liteSaveBatchJob(job);
    return { ok: false, error: opened.error, job };
  }
  return { ok: true, job };
}

function liteCancelBatch() {
  const job = liteLoadBatchJob();
  if (!job) return null;
  if (job.status === 'running') { job.status = 'cancelled'; job.finishedAt = liteNowIso(); liteSaveBatchJob(job); liteTrackEvent('batch.cancelled', { kind: 'batch', total: job.urls.length }); }
  return job;
}

function liteBatchTick(state) {
  const job = liteLoadBatchJob();
  if (!job) return;
  if (job.status === 'running' && Number.isFinite(Number(job.index)) && job.index < job.urls.length && !job.results[job.index]) {
    const last = Number(job.lastProgressAt) || Date.parse(job.startedAt || '') || Date.now();
    if (Date.now() - last > LITE_BATCH_TIMEOUT_MS) {
      const failedUrl = job.urls[job.index];
      job.results[job.index] = { url: failedUrl, ok: false, error: '页面加载超时（>' + Math.round(LITE_BATCH_TIMEOUT_MS / 1000) + ' 秒）', scannedAt: liteNowIso() };
      job.index = job.index + 1;
      job.lastProgressAt = Date.now();
      if (job.index >= job.urls.length) { job.status = 'done'; job.finishedAt = liteNowIso(); }
      liteSaveBatchJob(job);
      if (job.status === 'running') liteOpenWorkerTab(job.urls[job.index] + liteBatchMarker(job.id, job.index));
    }
  }
  const json = JSON.stringify(job);
  if (json !== state.batchJobJson) {
    state.batchJobJson = json; state.batchJob = job;
    if (state.panel && state.view === 'batch') render();
  }
}

function liteCompactReport(report) {
  if (!report) return null;
  return {
    score: report.score, grade: report.grade,
    issues: (report.issues || []).map((i) => ({ ruleId: i.ruleId, name: i.name, severity: i.severity, layer: i.layer, impact: i.impact })),
    issueCount: (report.issues || []).length,
    passed: (report.counts && report.counts.passed) || 0,
    notMeasured: (report.counts && report.counts.notMeasured) || 0,
    evaluated: (report.counts && report.counts.evaluated) || 0,
    totalRules: (report.counts && report.counts.totalRules) || 0,
    verdict: report.admission && report.admission.verdict,
    scannedAt: report.meta && report.meta.scannedAt,
  };
}

async function liteRunBatchWorker(route) {
  const job0 = liteLoadBatchJob();
  if (!job0 || job0.id !== route.id || job0.status !== 'running' || Number(job0.index) !== route.index) {
    liteWorkerBadge('批量任务已结束或被取消，可关闭标签页');
    setTimeout(() => { try { window.close(); } catch (e) {} }, 800);
    return;
  }
  const url = job0.urls[route.index] || liteCleanUrl(location.href);
  let host = url;
  try { host = new URL(url).host; } catch (e) {}
  liteWorkerBadge(`批量扫描 ${route.index + 1}/${job0.urls.length} · ${host}`);
  const started = Date.now();
  let report = null; let err = null;
  try {
    const metrics = await liteScan(job0.pageType || 'website', url);
    report = evaluate(metrics, __RULES__, __THRESHOLDS__, { mode: 'single', deviceTier: 'T2', overrides: liteLoadOverrides() });
    if (report && report.meta) { report.meta.url = url; report.meta.finalUrl = liteCleanUrl(report.meta.finalUrl || url); }
  } catch (e) { err = (e && e.message) ? e.message : String(e); }
  const fresh = liteLoadBatchJob();
  if (!fresh || fresh.id !== route.id || fresh.status !== 'running' || Number(fresh.index) !== route.index) {
    liteWorkerBadge('批量任务已取消，可关闭标签页');
    setTimeout(() => { try { window.close(); } catch (e) {} }, 800);
    return;
  }
  fresh.results[route.index] = report
    ? Object.assign({ ok: true, url, finalUrl: liteCleanUrl(report.meta && report.meta.finalUrl || url), error: null }, liteCompactReport(report))
    : { ok: false, url, finalUrl: url, error: err || '扫描失败', scannedAt: liteNowIso() };
  fresh.index = Math.max(Number(fresh.index) || 0, route.index + 1);
  fresh.lastProgressAt = Date.now();
  if (report) liteHistoryPush(url, report);
  liteTrackScan(report, Date.now() - started, !!report, { kind: 'batch', trigger: 'batch', url, startedAt: new Date(started).toISOString(), errorCategory: report ? null : 'scan_failed' });
  if (fresh.index >= fresh.urls.length) {
    fresh.status = 'done'; fresh.finishedAt = liteNowIso();
    liteSaveBatchJob(fresh);
    const okCount = fresh.results.filter((x) => x && x.ok).length;
    liteTrackEvent('batch.completed', { kind: 'batch', total: fresh.urls.length, okCount, failedCount: fresh.urls.length - okCount, pageType: fresh.pageType || 'website' });
    liteWorkerBadge(`批量完成 ${okCount}/${fresh.urls.length}，可关闭标签页`);
    setTimeout(() => { try { window.close(); } catch (e) {} }, 1600);
    return;
  }
  liteSaveBatchJob(fresh);
  liteWorkerBadge(`下一页面 ${fresh.index + 1}/${fresh.urls.length}`);
  setTimeout(() => { location.replace(fresh.urls[fresh.index] + liteBatchMarker(fresh.id, fresh.index)); }, 280);
}

function liteAggregateTopIssues(reports, limit) {
  const map = new Map();
  for (const r of reports) {
    for (const i of ((r && r.issues) || [])) {
      const cur = map.get(i.ruleId) || { ruleId: i.ruleId, name: i.name, severity: i.severity, impact: i.impact || 0, count: 0 };
      cur.count += 1;
      if ((i.impact || 0) > cur.impact) cur.impact = i.impact || 0;
      map.set(i.ruleId, cur);
    }
  }
  return [...map.values()].sort((a, b) => (b.count - a.count) || (b.impact - a.impact)).slice(0, limit || 10);
}

// ---------- 站点级规则评估（单页 API 与静态站点扫描共用） ----------
function liteEvaluateSite(site, options) {
  site = site || {}; options = options || {};
  const batchIds = new Set(__RULES__.rules.filter((r) => r.scope === 'batch').map((r) => r.id));
  const metrics = {
    meta: { url: site.url || '', pageType: site.pageType || 'website', lang: site.lang || 'en', scannedAt: liteNowIso(), tier: 'T2' },
    http: {}, content: {}, runtime: {}, perf: {}, stability: {}, gdir: {},
    seo: site.seo && typeof site.seo === 'object' ? site.seo : {},
    site: site.site && typeof site.site === 'object' ? site.site : {},
  };
  const overrides = options && options.overrides && typeof options.overrides === 'object' ? options.overrides : {};
  const r = evaluate(metrics, __RULES__, __THRESHOLDS__, { mode: 'batch', deviceTier: 'T2', overrides });
  const issues = r.issues.filter((i) => batchIds.has(i.ruleId));
  const passed = r.passed.filter((i) => batchIds.has(i.ruleId));
  const notMeasured = r.notMeasured.filter((i) => batchIds.has(i.ruleId));
  return {
    mode: 'batch', issues, passed, notMeasured,
    evaluated: issues.length + passed.length, total: batchIds.size,
    thresholdsHash: r.thresholdsHash, isDefaultThresholds: r.isDefaultThresholds, thresholdDiff: r.thresholdDiff || [],
  };
}

// ---------- 同源轻量静态站点扫描（≤50 页，不执行 JS） ----------
function liteExtractPageLinks(doc, baseUrl) {
  const out = [];
  const seen = new Set();
  if (!doc || !doc.querySelectorAll) return out;
  for (const a of Array.from(doc.querySelectorAll('a[href]'))) {
    const raw = a.getAttribute('href');
    if (!raw || /^(javascript:|mailto:|tel:|#)/i.test(raw.trim())) continue;
    try {
      const u = new URL(raw, baseUrl);
      if (!/^https?:$/.test(u.protocol)) continue;
      u.hash = '';
      if (!seen.has(u.href)) { seen.add(u.href); out.push(u.href); }
    } catch (e) {}
  }
  return out;
}

function liteStaticMetrics(url, finalUrl, status, headers, html, elapsedMs, seoChecks) {
  let doc = null;
  try { doc = new DOMParser().parseFromString(String(html || ''), 'text/html'); } catch (e) { doc = null; }
  const base = finalUrl || url;
  const langAttr = doc && doc.documentElement ? String(doc.documentElement.getAttribute('lang') || '').toLowerCase() : '';
  const lang = isCjkLang(langAttr) ? 'cjk' : 'latin';
  const titleText = doc ? String(doc.title || '') : '';
  const tl = titleLengths(titleText);
  const md = doc ? doc.querySelector('meta[name="description"]') : null;
  const descriptionLen = md ? String(md.getAttribute('content') || '').length : 0;
  const h1Count = doc ? doc.querySelectorAll('h1').length : 0;
  const canon = doc ? doc.querySelector('link[rel="canonical"]') : null;
  let canonicalPresent = !!canon; let canonicalSelf = false; let canonicalSameOrigin = false;
  if (canon) {
    try {
      const abs = new URL(canon.getAttribute('href') || '', base).href;
      const strip = (x) => String(x).replace(/#.*$/, '').replace(/\/$/, '');
      canonicalSelf = strip(abs) === strip(base);
      canonicalSameOrigin = new URL(abs).origin === new URL(base).origin;
    } catch (e) {}
  }
  const robotsMeta = doc ? doc.querySelector('meta[name="robots"]') : null;
  const noindex = (robotsMeta ? /noindex/i.test(robotsMeta.getAttribute('content') || '') : false) || isNoindexHeader(headers || {});
  const imgs = doc ? Array.from(doc.querySelectorAll('img')) : [];
  const imagesTotal = imgs.length;
  const imagesMissingAlt = imgs.filter((i) => !i.hasAttribute('alt') || String(i.getAttribute('alt') || '').trim() === '').length;
  const ld = doc ? Array.from(doc.querySelectorAll('script[type="application/ld+json"]')) : [];
  let ldErrors = 0;
  for (const s of ld) {
    try { const t = String(s.textContent || '').trim(); if (!t) throw new Error('empty'); JSON.parse(t); } catch (e) { ldErrors += 1; }
  }
  // 2027-01-02 新增指标（静态 HTML 路径）
  let hreflangCount = 0; let hreflangInvalid = 0; let hreflangSelf = false;
  let jsonLdSchemaIssues = 0; let imagesUnsized = 0; let metaRefresh = false; let langEmpty = false; let headBlockingAssets = 0;
  try {
    if (doc) {
      const stripH = (x) => String(x || '').replace(/#.*$/, '').replace(/\/$/, '');
      const HL_RE = /^(x-default|[a-z]{2,3}(-[a-z0-9]{2,8})*)$/;
      const hls = Array.from(doc.querySelectorAll('link[rel~="alternate"][hreflang]'));
      hreflangCount = hls.length;
      for (const l of hls) {
        const hl = String(l.getAttribute('hreflang') || '').trim().toLowerCase();
        const href = l.getAttribute('href') || '';
        let abs = ''; try { abs = href ? new URL(href, base).href : ''; } catch (e) {}
        if (!abs || !HL_RE.test(hl)) hreflangInvalid += 1;
        if (abs && stripH(abs) === stripH(base)) hreflangSelf = true;
      }
      for (const s of ld) {
        let parsed = null;
        try { parsed = JSON.parse(String(s.textContent || '').trim()); } catch (e) { continue; }
        const items = Array.isArray(parsed) ? parsed : (parsed && Array.isArray(parsed['@graph']) ? parsed['@graph'] : [parsed]);
        for (const it of items) {
          if (!it || typeof it !== 'object') { jsonLdSchemaIssues += 1; continue; }
          const ctx = it['@context'] || (parsed && !Array.isArray(parsed) ? parsed['@context'] : null);
          if (!ctx || typeof ctx !== 'string' || !/schema\.org/i.test(ctx)) jsonLdSchemaIssues += 1;
          if (!it['@type']) jsonLdSchemaIssues += 1;
        }
      }
      imagesUnsized = imgs.filter((i) => !i.getAttribute('width') || !i.getAttribute('height')).length;
      metaRefresh = !!doc.querySelector('meta[http-equiv="refresh" i]');
      const htmlEl = doc.querySelector('html');
      langEmpty = !String((htmlEl && htmlEl.getAttribute('lang')) || langAttr || '').trim();
      const hs = Array.from(doc.querySelectorAll('head script[src]')).filter((x) => !x.hasAttribute('async') && !x.hasAttribute('defer') && String(x.getAttribute('type') || '').toLowerCase() !== 'module').length;
      const hc = doc.querySelectorAll('head link[rel~="stylesheet"]').length;
      headBlockingAssets = hs + hc;
    }
  } catch (e) {}
  let words = { cjk: 0, latin: 0 };
  try {
    if (doc && doc.body) {
      const clone = doc.body.cloneNode(true);
      for (const n of Array.from(clone.querySelectorAll('script,style,noscript,template,svg'))) { try { n.remove(); } catch (e) {} }
      words = countWords(clone.textContent || '');
    }
  } catch (e) {}
  let mixed = 0;
  if (String(base).startsWith('https:') && doc) {
    for (const el of Array.from(doc.querySelectorAll('[src],[href]'))) {
      for (const attr of ['src', 'href']) {
        const v = el.getAttribute && el.getAttribute(attr);
        if (v && /^http:\/\//i.test(String(v).trim())) mixed += 1;
      }
    }
  }
  const links = liteExtractPageLinks(doc, base);
  const metrics = {
    meta: { url: liteCleanUrl(url), finalUrl: liteCleanUrl(base), pageType: 'website', lang, tier: 'T2', scannedAt: liteNowIso(), channel: 'userscript-site-static', note: '静态 HTML 抓取，不执行 JS；运行时/性能/交互规则记为未测' },
    http: { status: status || undefined, redirectHops: (liteCleanUrl(url) !== liteCleanUrl(base)) ? 1 : 0, ttfbMs: Math.round(elapsedMs || 0) },
    content: {
      titleLenLatin: tl.latin, titleLenCjk: tl.cjk, titleText,
      descriptionLen, h1Count, canonicalPresent, canonicalSelf, canonicalSameOrigin, noindex,
      imagesTotal, imagesMissingAlt, wordsCjk: words.cjk, wordsLatin: words.latin,
      jsonLdCount: ld.length, jsonLdParseErrors: ldErrors, mixedContent: mixed,
      hreflangCount, hreflangInvalid, hreflangSelf, jsonLdSchemaIssues, imagesUnsized,
      metaRefresh, langEmpty, headBlockingAssets,
    },
    runtime: {}, perf: {},
    seo: seoChecks && typeof seoChecks === 'object' ? seoChecks : {},
    stability: hostHeuristics(base, titleText),
    gdir: {
      iframeEmbeddable: headers && Object.keys(headers).length ? isIframeEmbeddable(headers) : undefined,
      allHttps: String(base).startsWith('https:') ? mixed === 0 : false,
      loginGate: doc && doc.querySelector('input[type="password"]') ? true : undefined,
    },
  };
  return { metrics, links, titleText, doc, lang };
}

function liteComputeSiteMetricsFromPages(startUrl, pages, discovery, overrides) {
  const okPages = (pages || []).filter((p) => p && p.ok && p.metrics && p.report);
  const norm = (u) => liteCleanUrl(u);
  const pageUrls = new Set();
  for (const p of okPages) { pageUrls.add(norm(p.url)); if (p.finalUrl) pageUrls.add(norm(p.finalUrl)); }
  const inbound = new Map();
  const edges = new Map();
  for (const p of okPages) {
    const source = norm(p.finalUrl || p.url);
    const list = [];
    for (const raw of (p.links || [])) {
      const target = norm(raw);
      if (!pageUrls.has(target) || target === source) continue;
      list.push(target);
      inbound.set(target, (inbound.get(target) || 0) + 1);
    }
    edges.set(source, list);
  }
  const startNorm = norm(startUrl);
  let orphanCount = 0;
  for (const p of okPages) {
    const key = norm(p.finalUrl || p.url);
    if (key === startNorm || key === norm(p.url) && norm(p.url) === startNorm) continue;
    if (!inbound.get(key) && !inbound.get(norm(p.url))) orphanCount += 1;
  }
  const orphanShare = okPages.length ? Math.round((orphanCount / okPages.length) * 100) / 100 : 0;
  const depths = discovery && discovery.depths ? discovery.depths : {};
  let maxDepth = 0;
  for (const v of Object.values(depths)) maxDepth = Math.max(maxDepth, Number(v) || 0);
  const titleCounts = new Map();
  let thinCount = 0;
  const bt = buildThresholds(__THRESHOLDS__, overrides || {});
  const thinCjk = Number(bt.values['seo.thinWordsCJK']) || 300;
  const thinLatin = Number(bt.values['seo.thinWordsLatin']) || 150;
  for (const p of okPages) {
    const title = String((p.metrics && p.metrics.content && p.metrics.content.titleText) || '').trim().toLowerCase();
    if (title) titleCounts.set(title, (titleCounts.get(title) || 0) + 1);
    const lang = String((p.metrics.meta && p.metrics.meta.lang) || '').toLowerCase();
    const isCjk = /^(zh|ja|ko|cjk)/.test(lang) || lang === 'cjk';
    const wc = Number(p.metrics.content && p.metrics.content.wordsCjk) || 0;
    const wl = Number(p.metrics.content && p.metrics.content.wordsLatin) || 0;
    if ((isCjk && wc < thinCjk) || (!isCjk && wl < thinLatin)) thinCount += 1;
  }
  const maxDupTitlePages = titleCounts.size ? Math.max(...titleCounts.values()) : 0;
  const thinShare = okPages.length ? Math.round((thinCount / okPages.length) * 100) / 100 : 0;
  return {
    url: startUrl, pageType: 'website',
    seo: {
      sitemapUrlCount: Number(discovery && discovery.sitemapUrlCount) || 0,
      sitemapLastmodCount: Number(discovery && discovery.sitemapLastmodCount) || 0,
    },
    site: { orphanShare, maxDepth, maxDupTitlePages, thinShare },
  };
}

async function liteRunSiteScan(options, hooks) {
  options = options || {}; hooks = hooks || {};
  const startRaw = liteNormalizeHttpUrl(options.startUrl || (location.origin + '/'), location.href);
  if (!startRaw) throw new Error('起始 URL 不合法');
  const startU = new URL(startRaw);
  if (startU.origin !== location.origin) throw new Error('油猴轻量站点扫描仅支持当前页面同源站点（' + location.origin + '）；跨站、全网或渲染级大站请用桌面端');
  const startUrl = liteCleanUrl(startRaw);
  const maxPages = Math.max(1, Math.min(LITE_SITE_MAX_PAGES, Number.parseInt(options.maxPages, 10) || 30));
  const overrides = options.overrides && typeof options.overrides === 'object' ? options.overrides : liteLoadOverrides();
  const startedAt = Date.now();
  const shouldCancel = () => Boolean(hooks.shouldCancel && hooks.shouldCancel());
  const reportProgress = (p) => { try { if (hooks.onProgress) hooks.onProgress(p); } catch (e) {} };
  reportProgress({ phase: 'discover', done: 0, total: 0, message: '读取 robots / sitemap…' });
  const ctx = await liteCollectSiteChecks(startUrl, 8, { withContext: true });
  const seoChecks = ctx.checks;
  const robots = ctx.robots || parseRobots('');
  const host = startU.host;
  const sitemapLocs = [];
  const seenSitemap = new Set();
  for (const item of (ctx.urls || [])) {
    try {
      const u = new URL(item.loc, ctx.origin);
      if (u.host !== host) continue;
      u.hash = '';
      if (isDisallowedByRobots(robots, u)) continue;
      if (!seenSitemap.has(u.href)) { seenSitemap.add(u.href); sitemapLocs.push(u.href); }
    } catch (e) {}
    if (sitemapLocs.length >= 5000) break;
  }
  const useSitemap = sitemapLocs.length > 0;
  const source = useSitemap ? 'sitemap' : 'links';
  const queue = [];
  const seen = new Set();
  const depths = {};
  if (useSitemap) {
    queue.push({ url: startUrl, depth: 0 });
    seen.add(startUrl); depths[startUrl] = 0;
    for (const loc of sitemapLocs) {
      if (queue.length >= maxPages) break;
      const clean = liteCleanUrl(loc);
      if (!seen.has(clean)) { seen.add(clean); depths[clean] = 1; queue.push({ url: clean, depth: 1 }); }
    }
  } else {
    queue.push({ url: startUrl, depth: 0 });
    seen.add(startUrl); depths[startUrl] = 0;
  }
  const pages = []; const internal = [];
  let processed = 0; let skipped = 0; let failed = 0;
  const maxLinkDepth = 3;
  while (queue.length && processed + failed < maxPages) {
    if (shouldCancel()) break;
    const item = queue.shift();
    processed += 1;
    reportProgress({ phase: 'scan', done: processed + failed - 1, total: Math.min(maxPages, processed + failed - 1 + queue.length), url: item.url });
    let status = 0; let headers = {}; let html = ''; let finalUrl = item.url; let ok = false; let err = null;
    const t0 = performance.now();
    try {
      const res = await fetch(item.url, { credentials: 'same-origin', cache: 'no-store', redirect: 'follow' });
      const ms = performance.now() - t0;
      status = res.status; headers = liteHeadersObj(res.headers); finalUrl = liteCleanUrl(res.url || item.url);
      const ct = String(headers['content-type'] || '').toLowerCase();
      if (res.ok && (!ct || ct.includes('html') || ct.includes('xml') || ct.includes('text/'))) {
        html = await res.text();
        ok = true;
        const parsed = liteStaticMetrics(item.url, finalUrl, status, headers, html, ms, seoChecks);
        const report = evaluate(parsed.metrics, __RULES__, __THRESHOLDS__, { mode: 'single', deviceTier: 'T2', overrides });
        const page = { url: item.url, finalUrl, status, ok: true, error: null, depth: item.depth, metrics: parsed.metrics, links: parsed.links, report };
        pages.push(page); internal.push(page);
        if (!useSitemap && item.depth < maxLinkDepth) {
          for (const link of parsed.links) {
            if (seen.has(link)) continue;
            try {
              const lu = new URL(link);
              if (lu.host !== host) continue;
              if (isDisallowedByRobots(robots, lu)) continue;
              if (processed + failed + queue.length >= maxPages) break;
              seen.add(link); depths[link] = item.depth + 1;
              queue.push({ url: link, depth: item.depth + 1 });
            } catch (e) {}
          }
        }
      } else {
        skipped += 1;
        pages.push({ url: item.url, finalUrl, status, ok: false, skipped: true, error: '非 HTML 或 HTTP ' + status, depth: item.depth, links: [] });
      }
    } catch (e) {
      failed += 1; err = (e && e.message) ? e.message : String(e);
      pages.push({ url: item.url, finalUrl, status, ok: false, skipped: false, error: err, depth: item.depth, links: [] });
    }
    reportProgress({ phase: 'scan', done: processed, total: Math.min(maxPages, processed + queue.length), url: item.url });
    await new Promise((r) => setTimeout(r, 40));
  }
  const okPages = internal.filter((p) => p.ok);
  const discovery = {
    source, robotsStatus: seoChecks.robotsStatus, sitemapStatus: seoChecks.sitemapStatus,
    sitemapUrlCount: seoChecks.sitemapUrlCount || 0,
    sitemapLastmodCount: seoChecks.sitemapLastmodCount || 0,
    discovered: seen.size, scanned: pages.length, depths, maxDepth: maxLinkDepth,
  };
  const siteMetrics = liteComputeSiteMetricsFromPages(startUrl, internal, discovery, overrides);
  const siteEvaluation = liteEvaluateSite(siteMetrics, { overrides });
  const topIssues = liteAggregateTopIssues(okPages.map((p) => p.report), 12);
  const totalIssues = okPages.reduce((n, p) => n + p.report.issues.length, 0) + siteEvaluation.issues.length;
  const avgScore = okPages.length ? Math.round((okPages.reduce((n, p) => n + p.report.score, 0) / okPages.length) * 10) / 10 : null;
  const compactPages = pages.map((p) => {
    const r = p.report;
    return {
      url: p.url, finalUrl: p.finalUrl || p.url, status: p.status, ok: !!p.ok, skipped: !!p.skipped, error: p.error || null,
      depth: p.depth == null ? null : p.depth, title: String((p.metrics && p.metrics.content && p.metrics.content.titleText) || '').slice(0, 120),
      score: r ? r.score : null, grade: r ? r.grade : null, issues: r ? r.issues.length : null,
      p0: r ? r.issues.filter((i) => i.severity === 'P0').length : null,
      p1: r ? r.issues.filter((i) => i.severity === 'P1').length : null,
      evaluated: r && r.counts ? r.counts.evaluated : null, notMeasured: r && r.counts ? r.counts.notMeasured : null,
    };
  });
  const siteReport = {
    schema: 'indexguard.lite.site/v1',
    startUrl, origin: location.origin, scannedAt: liteNowIso(), durationMs: Date.now() - startedAt,
    source, maxPages, pages: compactPages,
    pageCount: pages.length, okCount: okPages.length, failedCount: failed, skippedCount: skipped,
    avgScore, totalIssues, topIssues,
    siteMetrics, siteEvaluation,
    discovery: { source, robotsStatus: discovery.robotsStatus, sitemapStatus: discovery.sitemapStatus, sitemapUrlCount: discovery.sitemapUrlCount, sitemapLastmodCount: discovery.sitemapLastmodCount, discovered: seen.size, maxDepth: siteMetrics.site.maxDepth },
    thresholdOverrides: overrides,
    cancelled: shouldCancel(),
    limitations: [
      '同源静态抓取：仅抓取当前页面同源站点，最多 50 页；不执行 JavaScript（SPA/懒加载页面内容可能为空或偏少）。',
      '运行时、帧率、控制台错误、首帧、交互与 G-DIR 布局类规则在站点扫描中记为未测；需要逐页浏览器渲染请用单页体检或桌面端。',
      '每站最多 50 页，不支持子域名、断点续扫、失败重试、增量模式、渲染级全站抓取与后台/定时全站任务（这些属于桌面端高阶能力）。',
    ],
  };
  reportProgress({ phase: 'done', done: pages.length, total: pages.length, message: '完成' });
  return siteReport;
}

function liteLoadSiteReport() {
  const r = liteStoreGet(LITE_STORE_KEYS.site, null);
  return r && r.schema === 'indexguard.lite.site/v1' ? r : null;
}
function liteSaveSiteReport(r) { try { liteStoreSet(LITE_STORE_KEYS.site, r); } catch (e) {} }

// ---------- 浏览器内定时复检（最多 3 个，最短 60 分钟） ----------
function liteLoadSchedules() {
  const raw = liteStoreGet(LITE_STORE_KEYS.schedules, []);
  if (!Array.isArray(raw)) return [];
  return raw.filter((s) => s && typeof s === 'object' && s.id && s.url).slice(0, LITE_SCHEDULES_MAX);
}
function liteSaveSchedules(list) { liteStoreSet(LITE_STORE_KEYS.schedules, (Array.isArray(list) ? list : []).slice(0, LITE_SCHEDULES_MAX)); }
function liteScheduleId() { return 's' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }
function liteAddSchedule(url, intervalMinutes) {
  const href = liteNormalizeHttpUrl(url, location.href);
  if (!href) return { ok: false, error: 'URL 不合法（需 http/https）' };
  const minutes = Math.max(LITE_SCHEDULE_MIN_MINUTES, Math.min(10080, Math.round(Number(intervalMinutes) || LITE_SCHEDULE_MIN_MINUTES)));
  const list = liteLoadSchedules();
  const exists = list.find((s) => liteCleanUrl(s.url) === href);
  if (exists) {
    exists.intervalMinutes = minutes; exists.enabled = true; liteSaveSchedules(list);
    return { ok: true, schedule: exists, updated: true };
  }
  if (list.length >= LITE_SCHEDULES_MAX) return { ok: false, error: `浏览器内轻量定时最多 ${LITE_SCHEDULES_MAX} 个任务；更多/常驻后台请用桌面端` };
  const sched = { id: liteScheduleId(), url: href, intervalMinutes: minutes, enabled: true, createdAt: liteNowIso(), lastRunAt: liteNowIso(), lastTriggerAt: null, lastFinishedAt: null, lastResult: null };
  list.push(sched); liteSaveSchedules(list);
  return { ok: true, schedule: sched };
}
function liteUpdateSchedule(id, patch) {
  const list = liteLoadSchedules();
  const s = list.find((x) => x.id === id);
  if (!s) return null;
  Object.assign(s, patch || {});
  liteSaveSchedules(list);
  return s;
}
function liteDeleteSchedule(id) {
  const list = liteLoadSchedules().filter((x) => x.id !== id);
  liteSaveSchedules(list);
  return list;
}
function liteScheduleMarker(id) { return '#ig-sched=' + encodeURIComponent(id); }
function liteScheduleDue(list, nowMs) {
  for (const s of (list || [])) {
    if (s.enabled === false || !s.url) continue;
    const last = Date.parse(s.lastRunAt || s.createdAt || '') || 0;
    const interval = Math.max(LITE_SCHEDULE_MIN_MINUTES, Number(s.intervalMinutes) || LITE_SCHEDULE_MIN_MINUTES) * 60000;
    if (nowMs - last >= interval) return s;
  }
  return null;
}
function liteTriggerScheduleNow(id) {
  const s = liteUpdateSchedule(id, { lastRunAt: liteNowIso(), lastTriggerAt: liteNowIso(), enabled: true });
  if (!s) return { ok: false, error: '任务不存在' };
  const opened = liteOpenWorkerTab(s.url + liteScheduleMarker(s.id));
  if (!opened.ok) return { ok: false, error: opened.error };
  return { ok: true };
}
function liteScheduleTick() {
  try {
    const list = liteLoadSchedules();
    if (!list.length) return;
    const now = Date.now();
    const due = liteScheduleDue(list, now);
    if (!due) return;
    const lock = Number(liteStoreGet(LITE_STORE_KEYS.scheduleLock, 0)) || 0;
    if (lock && now - lock < 120000) return;
    liteStoreSet(LITE_STORE_KEYS.scheduleLock, now);
    due.lastRunAt = liteNowIso(); due.lastTriggerAt = due.lastRunAt;
    liteSaveSchedules(list);
    const opened = liteOpenWorkerTab(due.url + liteScheduleMarker(due.id));
    if (!opened.ok) { liteUpdateSchedule(due.id, { lastRunError: opened.error }); }
  } catch (e) {}
}
async function liteRunScheduledWorker(route) {
  const list = liteLoadSchedules();
  const sched = list.find((s) => s.id === route.id);
  if (!sched) {
    liteWorkerBadge('定时任务不存在或已删除');
    setTimeout(() => { try { window.close(); } catch (e) {} }, 800);
    return;
  }
  const url = liteCleanUrl(sched.url);
  let host = url; try { host = new URL(url).host; } catch (e) {}
  liteWorkerBadge('定时复检 · ' + host);
  let report = null; let err = null;
  try {
    const metrics = await liteScan('website', url);
    report = evaluate(metrics, __RULES__, __THRESHOLDS__, { mode: 'single', deviceTier: 'T2', overrides: liteLoadOverrides() });
    if (report && report.meta) { report.meta.url = url; report.meta.finalUrl = liteCleanUrl(report.meta.finalUrl || url); }
  } catch (e) { err = (e && e.message) ? e.message : String(e); }
  const latest = liteLoadSchedules();
  const target = latest.find((s) => s.id === route.id);
  if (target) {
    target.lastRunAt = liteNowIso(); target.lastFinishedAt = target.lastRunAt;
    target.lastResult = report
      ? { ok: true, score: report.score, grade: report.grade, issues: report.issues.length, scannedAt: target.lastFinishedAt }
      : { ok: false, error: err || '扫描失败', scannedAt: target.lastFinishedAt };
    delete target.lastRunError;
    liteSaveSchedules(latest);
  }
  if (report) liteHistoryPush(url, report);
  liteTrackScan(report, 0, !!report, { kind: 'single', trigger: 'schedule', url, errorCategory: report ? null : 'scan_failed' });
  try {
    if (typeof GM_notification === 'function') {
      GM_notification({
        title: 'IndexGuard 定时复检完成',
        text: url + (report ? ` · ${report.score} 分 ${report.grade} 级 · ${report.issues.length} 个问题` : ' · 扫描失败：' + (err || '未知错误')),
        timeout: 5000,
      });
    }
  } catch (e) {}
  liteWorkerBadge(report ? `定时完成 ${report.score} 分（${report.grade} 级）` : '定时扫描失败');
  setTimeout(() => { try { window.close(); } catch (e) {} }, 1600);
}

// ---------- 备份 / 打印 / 工作台报告 ----------
function liteExportBackup(overrides, pageType) {
  const payload = {
    schema: 'indexguard.lite.backup/v1', exportedAt: liteNowIso(), version: LITE_VERSION,
    pageType: pageType || 'website', overrides: overrides || {}, history: liteLoadHistory(), schedules: liteLoadSchedules(),
  };
  const stamp = liteNowIso().replace(/[:.]/g, '-');
  liteDownload('indexguard-lite-backup-' + stamp + '.json', JSON.stringify(payload, null, 2), 'application/json;charset=utf-8');
  return payload;
}
function liteImportBackupData(data) {
  if (!data || data.schema !== 'indexguard.lite.backup/v1') throw new Error('不是 IndexGuard Lite 备份文件（缺少 schema）');
  const bt = buildThresholds(__THRESHOLDS__, data.overrides && typeof data.overrides === 'object' ? data.overrides : {});
  if (bt.errors && bt.errors.length) throw new Error(bt.errors.map((x) => x.key + ': ' + x.msg).join('；'));
  liteSaveOverrides(bt.overrides || {});
  if (data.history && typeof data.history === 'object') liteSaveHistoryMap(liteNormalizeHistory(data.history));
  if (Array.isArray(data.schedules)) {
    const clean = data.schedules.filter((s) => s && s.id && liteNormalizeHttpUrl(s.url)).slice(0, LITE_SCHEDULES_MAX).map((s) => ({
      id: String(s.id), url: liteNormalizeHttpUrl(s.url), intervalMinutes: Math.max(LITE_SCHEDULE_MIN_MINUTES, Number(s.intervalMinutes) || 60),
      enabled: s.enabled !== false, createdAt: s.createdAt || liteNowIso(), lastRunAt: s.lastRunAt || liteNowIso(), lastTriggerAt: s.lastTriggerAt || null,
      lastFinishedAt: s.lastFinishedAt || null, lastResult: s.lastResult || null,
    }));
    liteSaveSchedules(clean);
  }
  return { overrides: bt.overrides || {}, history: liteLoadHistory(), schedules: liteLoadSchedules() };
}
function liteNormalizeHistory(raw) {
  const out = {};
  if (!raw || typeof raw !== 'object') return out;
  for (const [url, val] of Object.entries(raw)) {
    let arr = [];
    if (Array.isArray(val)) arr = val;
    else if (val && typeof val === 'object' && typeof val.score === 'number') arr = [val];
    arr = arr.filter((x) => x && typeof x === 'object' && typeof x.score === 'number').slice(-LITE_HISTORY_SNAPSHOTS);
    if (arr.length) out[liteCleanUrl(url) || url] = arr;
  }
  return out;
}
function liteOpenPrintWindow(html) {
  let w = null;
  try { w = window.open('', '_blank', 'width=920,height=760'); } catch (e) {}
  if (!w) return false;
  try {
    w.document.open(); w.document.write(html); w.document.close();
    try { w.focus(); } catch (e) {}
    setTimeout(() => { try { w.print(); } catch (e) {} }, 350);
    return true;
  } catch (e) { return false; }
}

const LITE_REPORT_CSS = 'body{font-family:system-ui,-apple-system,"PingFang SC",sans-serif;max-width:1000px;margin:32px auto;padding:0 20px;line-height:1.65;color:#111}h1{font-size:24px;margin:0 0 4px}h2{font-size:17px;margin-top:26px;border-bottom:1px solid #ddd;padding-bottom:5px}h3{font-size:15px;margin:0 0 8px}.muted{color:#64748b;font-size:12px}.meta{color:#475569;font-size:12px;margin-bottom:16px}.k{display:flex;gap:14px;flex-wrap:wrap;margin:8px 0}.k div{background:#f8fafc;border:1px solid #e2e8f0;border-radius:6px;padding:6px 10px;font-size:12px}table.t{border-collapse:collapse;width:100%;font-size:12px;margin:6px 0}table.t th,table.t td{border-bottom:1px solid #e2e8f0;text-align:left;padding:5px 6px;vertical-align:top;word-break:break-all}table.t th{color:#475569;font-weight:500;white-space:nowrap}code{background:#f1f5f9;padding:1px 4px;border-radius:3px;font-size:12px}.bad{color:#b91c1c}';

function liteBuildBatchHtml(job) {
  const rows = (job.urls || []).map((u, idx) => {
    const r = (job.results || [])[idx];
    const st = r ? (r.ok ? '完成' : '失败') : (job.status === 'running' && idx === job.index ? '扫描中' : '待扫描');
    const top = r && r.ok && r.issues && r.issues.length ? r.issues.slice(0, 4).map((i) => i.ruleId + ' ' + i.name).join('；') : (r && r.error ? r.error : '');
    return `<tr><td>${idx + 1}</td><td>${liteEsc(u)}</td><td>${liteEsc(st)}</td><td>${r && r.ok ? liteEsc(r.score + '（' + r.grade + '）') : '—'}</td><td>${r && r.ok ? r.issueCount : '—'}</td><td>${liteEsc(top)}</td></tr>`;
  }).join('');
  const ok = (job.results || []).filter((r) => r && r.ok).length;
  return `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>IndexGuard Lite 批量报告</title><style>${LITE_REPORT_CSS}</style></head><body>
<h1>IndexGuard Lite 批量 URL 体检报告</h1><div class="meta">任务 ${liteEsc(job.id)} · 状态 ${liteEsc(job.status)} · 开始 ${liteEsc(job.startedAt)} · 页面类型 ${liteEsc(job.pageType)}</div>
<div class="k"><div>完成：${ok}/${job.urls.length}</div><div>失败：${job.urls.length - ok}</div><div>规则库：66 条（单页口径）</div></div>
<table class="t"><tr><th>#</th><th>URL</th><th>状态</th><th>评分</th><th>问题数</th><th>主要问题 / 错误</th></tr>${rows}</table>
<p class="muted">由 IndexGuard Lite v${LITE_VERSION} 在浏览器本地生成；轻量版批量上限 ${LITE_BATCH_MAX} 个 URL，顺序标签页扫描并复用当前浏览器登录态。</p></body></html>`;
}
function liteBuildBatchMd(job) {
  const lines = ['# IndexGuard Lite 批量 URL 体检报告', '', `- 任务: ${job.id}`, `- 状态: ${job.status}`, `- 开始: ${job.startedAt}`, `- 页面类型: ${job.pageType}`, '', '| # | URL | 状态 | 评分 | 问题数 | 主要问题 / 错误 |', '|---|---|---|---|---|---|'];
  (job.urls || []).forEach((u, idx) => {
    const r = (job.results || [])[idx];
    const st = r ? (r.ok ? '完成' : '失败') : (job.status === 'running' && idx === job.index ? '扫描中' : '待扫描');
    const top = r && r.ok && r.issues ? r.issues.slice(0, 4).map((i) => i.ruleId + ' ' + i.name).join('；') : (r && r.error ? r.error : '');
    lines.push(`| ${idx + 1} | ${u} | ${st} | ${r && r.ok ? r.score + '（' + r.grade + '）' : '—'} | ${r && r.ok ? r.issueCount : '—'} | ${String(top).replace(/\|/g, '/')} |`);
  });
  lines.push('', '---', `由 IndexGuard Lite v${LITE_VERSION} 在浏览器本地生成；轻量版批量上限 ${LITE_BATCH_MAX} 个 URL。`);
  return lines.join('\n');
}

function liteBuildSiteHtml(sr) {
  const site = sr.siteEvaluation || {};
  const siteRows = [...(site.issues || []), ...(site.passed || [])].map((i) => `<tr><td>${liteEsc(i.ruleId)}</td><td>${liteEsc(i.name)}</td><td>${i.severity ? liteEsc(i.severity) : '通过'}</td></tr>`).join('');
  const topRows = (sr.topIssues || []).map((i) => `<tr><td>${liteEsc(i.ruleId)}</td><td>${liteEsc(i.name)}</td><td>${liteEsc(i.severity)}</td><td>${i.count}</td></tr>`).join('');
  const pageRows = (sr.pages || []).map((p, idx) => `<tr><td>${idx + 1}</td><td>${liteEsc(p.url)}</td><td>${liteEsc(p.ok ? p.status : (p.error || p.status || '失败'))}</td><td>${p.ok ? liteEsc(p.score + '（' + p.grade + '）') : '—'}</td><td>${p.ok ? p.issues : '—'}</td><td>${p.depth == null ? '—' : p.depth}</td></tr>`).join('');
  return `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>IndexGuard Lite 站点报告 - ${liteEsc(sr.startUrl)}</title><style>${LITE_REPORT_CSS}</style></head><body>
<h1>IndexGuard Lite 轻量站点扫描报告</h1><div class="meta">站点: ${liteEsc(sr.startUrl)}<br>扫描时间: ${liteEsc(sr.scannedAt)} · 发现来源: ${liteEsc(sr.source)} · 耗时 ${Math.round((sr.durationMs || 0) / 100) / 10}s</div>
<div class="k"><div>扫描页面：${sr.pageCount}（成功 ${sr.okCount} / 失败 ${sr.failedCount} / 跳过 ${sr.skippedCount}）</div><div>页面平均分：${sr.avgScore == null ? '—' : liteEsc(sr.avgScore)}</div><div>问题总数：${liteEsc(sr.totalIssues)}</div><div>站点级规则：${site.evaluated || 0}/${site.total || 5} 已评估</div></div>
<p class="muted">${liteEsc((sr.limitations || []).join(' '))}</p>
<h2>站点级规则（5 条）</h2><table class="t"><tr><th>规则</th><th>名称</th><th>结果</th></tr>${siteRows || '<tr><td colspan="3" class="muted">无</td></tr>'}</table>
<h2>跨页高频问题</h2><table class="t"><tr><th>规则</th><th>名称</th><th>严重</th><th>命中页数</th></tr>${topRows || '<tr><td colspan="4" class="muted">无</td></tr>'}</table>
<h2>页面明细</h2><table class="t"><tr><th>#</th><th>URL</th><th>状态</th><th>评分</th><th>问题数</th><th>深度</th></tr>${pageRows}</table>
<p class="muted">由 IndexGuard Lite v${LITE_VERSION} 在浏览器本地生成；同源静态抓取（不执行 JS，最多 ${LITE_SITE_MAX_PAGES} 页）。</p></body></html>`;
}
function liteBuildSiteMd(sr) {
  const site = sr.siteEvaluation || {};
  const lines = ['# IndexGuard Lite 轻量站点扫描报告', '', `- 站点: ${sr.startUrl}`, `- 扫描时间: ${sr.scannedAt}`, `- 发现来源: ${sr.source}`, `- 页面: ${sr.pageCount}（成功 ${sr.okCount} / 失败 ${sr.failedCount} / 跳过 ${sr.skippedCount}）`, `- 页面平均分: ${sr.avgScore == null ? '—' : sr.avgScore}`, `- 问题总数: ${sr.totalIssues}`, '', '## 站点级规则', '', '| 规则 | 名称 | 结果 |', '|---|---|---|'];
  for (const i of [...(site.issues || []), ...(site.passed || [])]) lines.push(`| ${i.ruleId} | ${i.name} | ${i.severity || '通过'} |`);
  lines.push('', '## 跨页高频问题', '', '| 规则 | 名称 | 严重 | 命中页数 |', '|---|---|---|---|');
  for (const i of (sr.topIssues || [])) lines.push(`| ${i.ruleId} | ${i.name} | ${i.severity} | ${i.count} |`);
  lines.push('', '## 页面明细', '', '| # | URL | 状态 | 评分 | 问题数 | 深度 |', '|---|---|---|---|---|---|');
  (sr.pages || []).forEach((p, idx) => lines.push(`| ${idx + 1} | ${p.url} | ${p.ok ? p.status : (p.error || p.status || '失败')} | ${p.ok ? p.score + '（' + p.grade + '）' : '—'} | ${p.ok ? p.issues : '—'} | ${p.depth == null ? '—' : p.depth} |`));
  lines.push('', '---', (sr.limitations || []).join(' '), `由 IndexGuard Lite v${LITE_VERSION} 在浏览器本地生成。`);
  return lines.join('\n');
}

// ---------- 默认上传：行为事件 + 扫描摘要 + 报告导出元数据（无开关；不上传报告内容） ----------
let liteSessionIdCache = '';
let liteInstallPromise = null;
let liteFlushInFlight = false;
let liteFlushTimer = null;
const LITE_QUEUE_MAX = 120;
let liteFlushBackoffMs = 0;

function liteSessionId() {
  if (!liteSessionIdCache) liteSessionIdCache = 'sess_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
  return liteSessionIdCache;
}

function liteLocale() {
  try { return String((navigator && (navigator.language || (navigator.languages && navigator.languages[0]))) || 'zh-CN').slice(0, 32); } catch (e) { return 'zh-CN'; }
}

function litePlatform() {
  try { return String((navigator && (navigator.userAgentData && navigator.userAgentData.platform)) || (navigator && navigator.platform) || 'unknown').slice(0, 80); } catch (e) { return 'unknown'; }
}

function liteTimezone() {
  try { return String(Intl.DateTimeFormat().resolvedOptions().timeZone || '').slice(0, 80); } catch (e) { return ''; }
}

function liteClientContext() {
  return {
    type: 'userscript',
    version: LITE_VERSION,
    rulesVersion: liteTelemetryRulesVersion(),
    locale: liteLocale(),
    platform: litePlatform(),
    timezone: liteTimezone(),
    userAgent: (navigator && navigator.userAgent ? String(navigator.userAgent).slice(0, 500) : ''),
    sessionId: liteSessionId(),
  };
}

function liteTelemetryRulesVersion() {
  return (__RULES__ && __RULES__.rulesVersion) || 'unknown';
}

function liteQueueLoad() {
  const raw = liteStoreGet(LITE_STORE_KEYS.pending, []);
  return Array.isArray(raw) ? raw.filter((x) => x && x.kind && x.body) : [];
}

function liteQueueSave(queue) {
  try { liteStoreSet(LITE_STORE_KEYS.pending, (Array.isArray(queue) ? queue : []).slice(-LITE_QUEUE_MAX)); } catch (e) {}
}

function liteScheduleFlush(delay) {
  if (liteFlushTimer) return;
  try {
    liteFlushTimer = setTimeout(() => { liteFlushTimer = null; liteFlushQueue(); }, delay == null ? 300 : delay);
  } catch (e) {}
}

function liteQueuePush(item) {
  if (!item || !item.kind || !item.body) return;
  const q = liteQueueLoad();
  q.push(item);
  liteQueueSave(q);
  liteScheduleFlush(250);
}

async function liteApiRequest(path, body, token, method) {
  const headers = { 'content-type': 'application/json' };
  if (token) headers.authorization = 'Bearer ' + token;
  const targets = [LITE_API_BASE, LITE_API_FALLBACK];
  for (let i = 0; i < targets.length; i += 1) {
    try {
      const resp = await fetch(targets[i] + path, {
        method: method || 'POST',
        headers,
        body: body === undefined ? undefined : JSON.stringify(body),
        credentials: 'omit',
        keepalive: true,
      });
      const ct = String(resp.headers && resp.headers.get ? (resp.headers.get('content-type') || '') : '');
      // Primary blocked by network/5xx/WAF challenge (non-JSON 403): retry once on the workers.dev fallback.
      if (i === 0 && (resp.status >= 500 || (resp.status === 403 && !ct.includes('json')))) continue;
      let data = {};
      try { data = await resp.json(); } catch (e) {}
      if (i > 0 && !liteFallbackNotified) {
        liteFallbackNotified = true;
        try { liteTrackEvent('endpoint_fallback', { from: 'primary', to: targets[i] }); } catch (e) {}
      }
      return { status: resp.status, ok: resp.ok, data };
    } catch (e) {
      if (i === 0) continue;
      return null;
    }
  }
  return null;
}

function liteClearInstallation() {
  try { liteStoreSet(LITE_STORE_KEYS.installation, null); } catch (e) {}
  liteInstallPromise = null;
}

async function liteEnsureInstallation() {
  const saved = liteStoreGet(LITE_STORE_KEYS.installation, null);
  if (saved && saved.installationId && saved.installToken) return saved;
  if (liteInstallPromise) return liteInstallPromise;
  liteInstallPromise = (async () => {
    try {
      const r = await liteApiRequest('/v1/installations/register', { client: liteClientContext() }, null);
      if (!r || !r.ok || !r.data || !r.data.installationId || !r.data.installToken) throw new Error('installation_register_failed');
      const inst = { installationId: r.data.installationId, installToken: r.data.installToken, createdAt: Date.now() };
      liteStoreSet(LITE_STORE_KEYS.installation, inst);
      liteTrackEvent('install.registered', { version: LITE_VERSION, retentionDays: r.data.retentionDays });
      return inst;
    } catch (e) {
      liteInstallPromise = null;
      return null;
    }
  })();
  return liteInstallPromise;
}

async function liteFlushQueue() {
  if (liteFlushInFlight) return;
  if (!liteQueueLoad().length) return;
  liteFlushInFlight = true;
  try {
    const inst = await liteEnsureInstallation();
    if (!inst) { liteFlushBackoffMs = Math.min(300000, Math.max(15000, liteFlushBackoffMs * 2 || 15000)); liteScheduleFlush(liteFlushBackoffMs); return; }
    for (let guard = 0; guard < 40; guard++) {
      const q = liteQueueLoad();
      if (!q.length) break;
      const item = q[0];
      if (item.kind === 'event') {
        let n = 0;
        while (n < q.length && q[n].kind === 'event' && n < 50) n++;
        const batch = q.slice(0, n).map((x) => x.body);
        const rest = q.slice(n);
        const r = await liteApiRequest('/v1/ingest/events', { context: liteClientContext(), events: batch }, inst.installToken);
        if (!r) { liteFlushBackoffMs = Math.min(300000, Math.max(15000, liteFlushBackoffMs * 2 || 15000)); liteScheduleFlush(liteFlushBackoffMs); return; }
        if (r.status === 401) { liteClearInstallation(); liteScheduleFlush(2000); return; }
        if (r.status === 429 || r.status >= 500) { liteFlushBackoffMs = Math.min(300000, Math.max(10000, liteFlushBackoffMs * 2 || 10000)); liteScheduleFlush(liteFlushBackoffMs); return; }
        if (r.status >= 400) { liteQueueSave(rest); continue; }
        liteFlushBackoffMs = 0;
        liteQueueSave(rest);
        continue;
      }
      const path = item.kind === 'scan' ? '/v1/ingest/scan' : (item.kind === 'report' ? '/v1/reports' : '/v1/feedback');
      const r = await liteApiRequest(path, item.body, inst.installToken);
      if (!r) { liteFlushBackoffMs = Math.min(300000, Math.max(15000, liteFlushBackoffMs * 2 || 15000)); liteScheduleFlush(liteFlushBackoffMs); return; }
      if (r.status === 401) { liteClearInstallation(); liteScheduleFlush(2000); return; }
      if (r.status === 429 || r.status >= 500) { liteFlushBackoffMs = Math.min(300000, Math.max(10000, liteFlushBackoffMs * 2 || 10000)); liteScheduleFlush(liteFlushBackoffMs); return; }
      liteFlushBackoffMs = 0;
      liteQueueSave(q.slice(1));
    }
  } finally {
    liteFlushInFlight = false;
    if (liteQueueLoad().length) liteScheduleFlush(1500);
  }
}

function liteTrackEvent(event, props) {
  if (!event) return;
  const body = Object.assign({
    event: String(event),
    sessionId: liteSessionId(),
    clientVersion: LITE_VERSION,
    rulesVersion: liteTelemetryRulesVersion(),
    locale: liteLocale(),
    ts: new Date().toISOString(),
  }, (props && typeof props === 'object') ? props : {});
  liteQueuePush({ kind: 'event', body });
}

function liteHostOf(url) {
  try { return new URL(String(url || ''), location.href).hostname.toLowerCase(); } catch (e) { return ''; }
}

function liteGradeFromScore(score) {
  const n = Number(score);
  if (!Number.isFinite(n)) return '';
  if (n >= 80) return 'A';
  if (n >= 65) return 'B';
  if (n >= 50) return 'C';
  return 'D';
}

function liteTrackScan(report, durationMs, ok, opts) {
  opts = opts || {};
  const r = ok ? report : null;
  const issues = r && Array.isArray(r.issues) ? r.issues : [];
  const severityCounts = { P0: 0, P1: 0, P2: 0, P3: 0, other: 0 };
  const topMap = {};
  for (const it of issues) {
    if (!it || !it.ruleId) continue;
    const sev = ['P0', 'P1', 'P2', 'P3'].includes(it.severity) ? it.severity : 'other';
    severityCounts[sev] = (severityCounts[sev] || 0) + 1;
    const cur = topMap[it.ruleId] || { ruleId: it.ruleId, severity: it.severity || 'other', count: 0 };
    if (sev !== 'other') cur.severity = sev;
    cur.count += 1;
    topMap[it.ruleId] = cur;
  }
  const topRules = Object.values(topMap).sort((a, b) => b.count - a.count).slice(0, 100);
  const url = (r && r.meta && (r.meta.finalUrl || r.meta.url)) || opts.url || location.href;
  const scanId = opts.scanId || ('scan_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8));
  const pageType = (r && r.meta && r.meta.pageType) || opts.pageType || 'website';
  const issuesCount = r && r.counts && r.counts.issues != null ? Number(r.counts.issues) : issues.length;
  const passedCount = r && r.counts && r.counts.passed != null ? Number(r.counts.passed) : (r && Array.isArray(r.passed) ? r.passed.length : 0);
  const unmeasuredCount = r && r.counts && r.counts.notMeasured != null ? Number(r.counts.notMeasured) : (r && Array.isArray(r.notMeasured) ? r.notMeasured.length : 0);
  const duration = Math.max(0, Math.round(Number(durationMs) || 0));
  const now = new Date().toISOString();
  const startedAt = opts.startedAt || new Date(Date.now() - duration).toISOString();
  const rawScore = r && r.score != null ? Number(r.score) : null;
  const body = {
    client: liteClientContext(),
    sessionId: liteSessionId(),
    scanId,
    scan: {
      id: scanId,
      kind: opts.kind || 'single',
      trigger: opts.trigger || 'manual',
      url: liteCleanUrl(url),
      host: liteHostOf(url),
      status: ok ? 'done' : 'failed',
      score: Number.isFinite(rawScore) ? rawScore : null,
      grade: r && r.grade ? r.grade : '',
      verdict: r && r.admission && r.admission.verdict ? r.admission.verdict : '',
      pageType,
      durationMs: duration,
      startedAt,
      finishedAt: now,
      timestamp: now,
      issuesCount,
      passedCount,
      unmeasuredCount,
      pagesCount: opts.pagesCount != null ? Number(opts.pagesCount) : 1,
      pagesOk: opts.pagesOk != null ? Number(opts.pagesOk) : (ok ? 1 : 0),
      pagesFailed: opts.pagesFailed != null ? Number(opts.pagesFailed) : (ok ? 0 : 1),
      pagesSkipped: opts.pagesSkipped != null ? Number(opts.pagesSkipped) : 0,
      severityCounts,
      topRules,
      errorCategory: ok ? null : (opts.errorCategory || 'scan_failed'),
      hasSitemap: typeof opts.hasSitemap === 'boolean' ? opts.hasSitemap : undefined,
      crawlDepthMax: opts.crawlDepthMax != null ? Number(opts.crawlDepthMax) : undefined,
    },
  };
  liteQueuePush({ kind: 'scan', body });
  liteTrackEvent(ok ? 'scan.completed' : 'scan.failed', {
    kind: body.scan.kind,
    trigger: body.scan.trigger,
    pageType,
    score: body.scan.score,
    grade: body.scan.grade,
    issuesCount,
    passedCount,
    unmeasuredCount,
    durationMs: duration,
    pagesCount: body.scan.pagesCount,
    errorCategory: body.scan.errorCategory,
    topRules: topRules.slice(0, 20).map((x) => x.ruleId),
  });
  return scanId;
}

function liteTrackSiteSummary(sr, startedAt, durationMs, ok) {
  const src = sr || {};
  const topRules = (Array.isArray(src.topIssues) ? src.topIssues : [])
    .filter((x) => x && x.ruleId)
    .map((x) => ({ ruleId: x.ruleId, severity: x.severity || 'other', count: Math.max(1, Number(x.count) || 1) }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 100);
  const severityCounts = { P0: 0, P1: 0, P2: 0, P3: 0, other: 0 };
  for (const r of topRules) {
    const sev = ['P0', 'P1', 'P2', 'P3'].includes(r.severity) ? r.severity : 'other';
    severityCounts[sev] = (severityCounts[sev] || 0) + r.count;
  }
  const pages = Array.isArray(src.pages) ? src.pages : [];
  const maxDepth = pages.reduce((m, p) => Math.max(m, Number(p.depth) || 0), 0);
  const url = src.startUrl || location.href;
  const scanId = 'scan_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  const duration = Math.max(0, Math.round(Number(durationMs) || 0));
  const now = new Date().toISOString();
  const score = Number.isFinite(Number(src.avgScore)) ? Number(src.avgScore) : null;
  const body = {
    client: liteClientContext(),
    sessionId: liteSessionId(),
    scanId,
    scan: {
      id: scanId,
      kind: 'site',
      trigger: 'site',
      url: liteCleanUrl(url),
      host: liteHostOf(url),
      status: ok ? 'done' : 'failed',
      score,
      grade: liteGradeFromScore(score),
      verdict: '',
      pageType: 'website',
      durationMs: duration,
      startedAt: startedAt || new Date(Date.now() - duration).toISOString(),
      finishedAt: now,
      timestamp: now,
      issuesCount: Math.max(0, Number(src.totalIssues) || 0),
      passedCount: 0,
      unmeasuredCount: 0,
      pagesCount: Math.max(0, Number(src.pageCount) || 0),
      pagesOk: Math.max(0, Number(src.okCount) || 0),
      pagesFailed: Math.max(0, Number(src.failedCount) || 0),
      pagesSkipped: Math.max(0, Number(src.skippedCount) || 0),
      severityCounts,
      topRules,
      errorCategory: ok ? null : 'site_scan_failed',
      hasSitemap: src.source ? /sitemap/i.test(String(src.source)) : undefined,
      crawlDepthMax: maxDepth,
    },
  };
  liteQueuePush({ kind: 'scan', body });
  liteTrackEvent(ok ? 'site.completed' : 'site.failed', {
    kind: 'site',
    pagesCount: body.scan.pagesCount,
    pagesOk: body.scan.pagesOk,
    pagesFailed: body.scan.pagesFailed,
    pagesSkipped: body.scan.pagesSkipped,
    issuesCount: body.scan.issuesCount,
    score: body.scan.score,
    durationMs: duration,
    topRules: topRules.slice(0, 20).map((x) => x.ruleId),
  });
  return scanId;
}

function liteTrackReportExport(format, info) {
  info = info || {};
  const body = {
    scanId: info.scanId || null,
    format: format || 'json',
    name: info.name || '',
    sizeBytes: Math.max(0, Math.round(Number(info.sizeBytes) || 0)),
    pagesCount: Math.max(0, Math.round(Number(info.pagesCount) || 0)),
    meta: Object.assign({ kind: info.kind || 'single' }, info.meta && typeof info.meta === 'object' ? info.meta : {}),
    sessionId: liteSessionId(),
  };
  liteQueuePush({ kind: 'report', body });
}

function liteSubmitFeedback(ruleId, verdict, scanId, extra) {
  const body = Object.assign({
    scanId: scanId || null,
    ruleId: ruleId || null,
    verdict: verdict,
    host: liteHostOf(location.href),
    pageType: 'website',
    sessionId: liteSessionId(),
  }, (extra && typeof extra === 'object') ? extra : {});
  body.note = String(body.note || '').slice(0, 500);
  liteQueuePush({ kind: 'feedback', body });
  liteTrackEvent('feedback.submitted', { ruleId: body.ruleId || '', verdict, hasNote: !!body.note });
}

// ---------- 商业授权基础能力（Free / Pro / Team / Enterprise） ----------
function liteDefaultLicense() {
  return {
    key: '',
    plan: 'free',
    planName: 'Community',
    label: '',
    expiresAt: null,
    features: ['single_page_scan', 'rules_66', 'thresholds_46', 'gdir', 'report_html', 'report_md', 'report_json', 'behavior_analytics'],
    limits: { batchUrls: 1, sites: 1, retentionDays: 7, teamMembers: 1 },
    verifiedAt: null,
  };
}

function litePlanLabel(plan) {
  return LITE_PLAN_LABELS[plan] || LITE_PLAN_LABELS.free;
}

function liteLoadLicense() {
  const raw = liteStoreGet(LITE_STORE_KEYS.license, null);
  if (!raw || typeof raw !== 'object' || !raw.key) return liteDefaultLicense();
  const plan = LITE_PLAN_LABELS[raw.plan] ? raw.plan : 'free';
  if (plan === 'free') return liteDefaultLicense();
  const expiresAt = raw.expiresAt || null;
  if (expiresAt && Date.parse(expiresAt) < Date.now()) {
    return { ...liteDefaultLicense(), key: raw.key, expired: true };
  }
  return {
    ...liteDefaultLicense(),
    ...raw,
    plan,
    planName: raw.planName || litePlanLabel(plan),
    features: Array.isArray(raw.features) ? raw.features : liteDefaultLicense().features,
    limits: raw.limits && typeof raw.limits === 'object' ? raw.limits : liteDefaultLicense().limits,
  };
}

function liteSaveLicense(license) {
  liteStoreSet(LITE_STORE_KEYS.license, license || liteDefaultLicense());
}

function liteLicenseErrorMessage(code) {
  const map = {
    invalid_key_format: '授权码格式不正确，请检查是否完整复制。',
    invalid_license: '授权码无效，请确认输入的是本站签发的授权码。',
    revoked: '该授权码已被吊销，请联系支持。',
    expired: '该授权码已过期，请续期或更换授权码。',
    invalid_json: '授权验证请求异常，请重试。',
  };
  return map[code] || '授权验证失败，请稍后重试。';
}

async function liteVerifyLicense(key) {
  const controller = typeof AbortController === 'function' ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), 12000) : null;
  try {
    const resp = await fetch(LITE_LICENSE_VERIFY_ENDPOINT, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ key, product: 'userscript', version: LITE_VERSION }),
      signal: controller ? controller.signal : undefined,
    });
    let data = {};
    try { data = await resp.json(); } catch (e) {}
    if (!resp.ok || !data || data.ok !== true) {
      const err = new Error(liteLicenseErrorMessage(data && data.error));
      err.code = (data && data.error) || 'verify_failed';
      throw err;
    }
    return data;
  } catch (e) {
    if (e && e.name === 'AbortError') throw new Error('授权验证超时，请检查网络后重试。');
    throw e instanceof Error ? e : new Error('授权验证失败，请稍后重试。');
  } finally {
    if (timer) clearTimeout(timer);
  }
}

function liteScoreBand(score) {
  const n = Number(score);
  if (!Number.isFinite(n)) return 'unknown';
  if (n >= 80) return '80-100';
  if (n >= 65) return '65-79';
  if (n >= 50) return '50-64';
  return '0-49';
}

function liteDurationBucket(ms) {
  const n = Number(ms);
  if (!Number.isFinite(n) || n < 0) return 'unknown';
  if (n < 1000) return '<1s';
  if (n < 3000) return '1-3s';
  if (n < 10000) return '3-10s';
  return '>10s';
}

function liteOverrideBucket(count) {
  const n = Number(count) || 0;
  if (n <= 0) return '0';
  if (n <= 3) return '1-3';
  if (n <= 10) return '4-10';
  return '>10';
}

function liteFmt(v) {
  if (v === undefined || v === null) return '未读取';
  if (v === true) return '是';
  if (v === false) return '否';
  if (typeof v === 'number') return Number.isInteger(v) ? String(v) : String(Math.round(v * 1000) / 1000);
  if (typeof v === 'object') return JSON.stringify(v);
  return String(v);
}

function liteFieldLabel(path) {
  if (LITE_FIELD_LABELS[path]) return LITE_FIELD_LABELS[path];
  if (path.startsWith('T:')) {
    const meta = __THRESHOLDS__.items[path.slice(2)];
    return meta ? meta.label : path;
  }
  return path;
}

// ---------- UI（Shadow DOM，不影响宿主页样式） ----------
const LITE_CSS = `
:host{all:initial}
.ig-bubble{position:fixed;right:18px;bottom:18px;z-index:2147483646;width:46px;height:46px;border-radius:50%;border:none;cursor:pointer;
  background:linear-gradient(135deg,#2563eb,#0ea5e9);color:#fff;font:700 14px/1 system-ui,-apple-system,"PingFang SC",sans-serif;box-shadow:0 6px 18px rgba(0,0,0,.28)}
.ig-bubble:hover{transform:scale(1.06)}
.ig-panel{position:fixed;right:18px;bottom:74px;z-index:2147483647;width:500px;max-width:calc(100vw - 24px);max-height:88vh;display:flex;flex-direction:column;box-sizing:border-box;
  background:#0b1220;color:#e2e8f0;border:1px solid #334155;border-radius:16px;font:13px/1.55 system-ui,-apple-system,"PingFang SC",sans-serif;box-shadow:0 18px 48px rgba(0,0,0,.5);overflow:hidden}
.ig-top{display:flex;align-items:flex-start;justify-content:space-between;gap:12px;padding:14px 16px 10px;border-bottom:1px solid #1e293b}
.ig-top h3{margin:0;font-size:15px;color:#fff;line-height:1.3}
.ig-ver{font-size:10px;font-weight:500;color:#93c5fd;background:#1e3a8a;border-radius:999px;padding:1px 6px;margin-left:4px;vertical-align:middle}
.ig-sub{color:#94a3b8;font-size:11px;margin-top:3px}
.ig-close{cursor:pointer;background:none;border:none;color:#94a3b8;font-size:20px;line-height:1;padding:0 2px}
.ig-close:hover{color:#fff}
.ig-scroll{overflow:auto;padding:12px 16px 14px;box-sizing:border-box}
.ig-start{padding:8px 0 4px}
.ig-lead{margin:0 0 10px;color:#cbd5e1;font-size:12.5px}
.ig-formrow{display:flex;align-items:center;gap:8px;margin:8px 0 10px}
.ig-formrow label{color:#94a3b8;font-size:12px;white-space:nowrap}
.ig-input,select.ig-input,input.ig-input{background:#111c2e;color:#e2e8f0;border:1px solid #475569;border-radius:7px;padding:5px 7px;font-size:12px;box-sizing:border-box}
.ig-primary{border:none;border-radius:9px;padding:9px 13px;background:linear-gradient(135deg,#2563eb,#0284c7);color:#fff;font-weight:700;cursor:pointer;font-size:13px}
.ig-primary:hover{filter:brightness(1.1)}
.ig-btn{border:1px solid #475569;border-radius:8px;background:#111c2e;color:#e2e8f0;padding:5px 8px;font-size:11.5px;cursor:pointer}
.ig-btn:hover{background:#1e293b}
.ig-btn.primary{border-color:#2563eb;background:#1d4ed8;color:#fff}
.ig-btn:disabled{opacity:.45;cursor:not-allowed}
.ig-hint{color:#64748b;font-size:11px;margin:8px 0 0}
.ig-summary{display:grid;grid-template-columns:auto 1fr;gap:12px;align-items:center;background:#111c2e;border:1px solid #263449;border-radius:12px;padding:11px 12px;margin-bottom:10px}
.ig-scorebox{text-align:center;min-width:78px}
.ig-score{font:800 38px/1 system-ui,sans-serif;color:#fff}
.ig-grade{display:inline-block;padding:1px 8px;border-radius:7px;font-weight:700;margin-top:3px;font-size:12px}
.ig-g-A{background:#065f46;color:#a7f3d0}.ig-g-B{background:#1e3a8a;color:#bfdbfe}.ig-g-C{background:#78350f;color:#fde68a}.ig-g-D{background:#7f1d1d;color:#fecaca}
.ig-sline{display:flex;flex-wrap:wrap;gap:6px;align-items:center;margin-bottom:4px}
.ig-verdict{font-size:11.5px;padding:2px 7px;border-radius:6px;display:inline-block;background:#1e293b;color:#cbd5e1}
.ig-v-ADMIT{background:#064e3b;color:#a7f3d0}.ig-v-REVIEW{background:#78350f;color:#fde68a}.ig-v-REJECT{background:#7f1d1d;color:#fecaca}
.ig-dims{display:flex;flex-wrap:wrap;gap:5px;margin:5px 0}
.ig-dim{font-size:10.5px;color:#cbd5e1;background:#1e293b;border-radius:5px;padding:1px 5px}
.ig-summary .ig-muted{font-size:11px}
.ig-tabs{display:flex;gap:4px;border-bottom:1px solid #1e293b;margin-bottom:10px;overflow:auto}
.ig-tab{border:none;background:none;color:#94a3b8;padding:7px 8px;font-size:12px;cursor:pointer;border-bottom:2px solid transparent;white-space:nowrap}
.ig-tab:hover{color:#e2e8f0}
.ig-tab.active{color:#93c5fd;border-bottom-color:#3b82f6;font-weight:700}
.ig-muted{color:#94a3b8;font-size:11.5px}
.ig-notice{background:#172554;border:1px solid #1d4ed8;border-radius:8px;padding:7px 9px;color:#dbeafe;font-size:11.5px;margin-bottom:10px}
.ig-filters{display:flex;flex-wrap:wrap;gap:5px;margin-bottom:8px}
.ig-chip{border:1px solid #334155;border-radius:999px;background:#111c2e;color:#cbd5e1;padding:3px 8px;font-size:11px;cursor:pointer}
.ig-chip.active{border-color:#3b82f6;background:#1d4ed8;color:#fff}
.ig-issue{background:#111c2e;border:1px solid #263449;border-radius:10px;margin-bottom:8px;padding:8px 10px}
.ig-issue summary{cursor:pointer;list-style:none;display:flex;gap:7px;align-items:flex-start}
.ig-issue summary::-webkit-details-marker{display:none}
.ig-issue summary:before{content:'▸';color:#64748b;font-size:11px;margin-top:2px}
.ig-issue[open] summary:before{content:'▾'}
.ig-issue-title{font-size:12.5px;color:#f1f5f9;font-weight:600}
.ig-sev{font-size:10px;padding:0 5px;border-radius:4px;font-weight:700;white-space:nowrap;margin-top:2px;flex:none}
.ig-sev-P0{background:#7f1d1d;color:#fecaca}.ig-sev-P1{background:#78350f;color:#fde68a}.ig-sev-P2{background:#334155;color:#cbd5e1}.ig-sev-P3{background:#1e293b;color:#94a3b8}
.ig-id{color:#93c5fd;font:10.5px ui-monospace,monospace;white-space:nowrap}
.ig-pilot{font-size:10px;color:#fcd34d;margin-left:4px}
.ig-issue-body{border-top:1px dashed #334155;margin-top:8px;padding-top:8px}
.ig-sec-title{font-size:11px;color:#93c5fd;font-weight:700;margin:8px 0 4px;letter-spacing:.02em}
.ig-sec-title:first-child{margin-top:0}
.ig-kv{margin:0;padding:0;list-style:none;display:flex;flex-direction:column;gap:3px}
.ig-kv li{font-size:11.5px;color:#cbd5e1}
.ig-kv code,.ig-code{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:10.5px;color:#bfdbfe;background:#0f172a;border-radius:4px;padding:1px 4px;word-break:break-all}
.ig-ev-table{width:100%;border-collapse:collapse;font-size:11px}
.ig-ev-table th,.ig-ev-table td{border-bottom:1px solid #1e293b;text-align:left;padding:3px 4px;vertical-align:top;color:#cbd5e1}
.ig-ev-table th{color:#94a3b8;font-weight:500}
.ig-fix{margin:0;padding-left:18px;color:#e2e8f0;font-size:11.5px;line-height:1.6}
.ig-verify{font-size:11.5px;color:#cbd5e1}
.ig-rowitem{background:#111c2e;border:1px solid #1e293b;border-radius:8px;padding:6px 8px;margin-bottom:5px;display:flex;gap:7px;align-items:flex-start;font-size:11.5px}
.ig-rowitem .ig-id{flex:none}
.ig-rowitem .ig-grow{flex:1;color:#cbd5e1}
.ig-th-toolbar{display:flex;flex-wrap:wrap;gap:6px;align-items:center;margin-bottom:8px}
.ig-search{flex:1;min-width:150px;background:#111c2e;color:#e2e8f0;border:1px solid #475569;border-radius:7px;padding:5px 7px;font-size:11.5px}
.ig-th-group{margin:10px 0 4px;font-size:11.5px;color:#93c5fd;font-weight:700}
.ig-th-item{background:#111c2e;border:1px solid #1e293b;border-radius:8px;padding:7px 8px;margin-bottom:6px}
.ig-th-item.hidden{display:none}
.ig-th-head{display:flex;gap:7px;align-items:center;justify-content:space-between;margin-bottom:3px}
.ig-th-label{font-size:11.5px;color:#e2e8f0;font-weight:600}
.ig-th-note{font-size:10.5px;color:#64748b;line-height:1.45}
.ig-th-controls{display:flex;gap:5px;align-items:center;margin-top:5px;flex-wrap:wrap}
.ig-th-controls input.ig-input,.ig-th-controls select.ig-input{max-width:110px;padding:3px 5px;font-size:11px}
.ig-tag{display:inline-block;font-size:10px;border-radius:4px;padding:0 4px;margin-left:4px;vertical-align:middle}
.ig-tag-std{background:#064e3b;color:#a7f3d0}.ig-tag-emp{background:#334155;color:#cbd5e1}.ig-tag-mod{background:#78350f;color:#fde68a}
.ig-error{background:#7f1d1d;color:#fecaca;border-radius:7px;padding:6px 8px;font-size:11.5px;margin-bottom:8px}
.ig-report-actions{display:flex;flex-direction:column;gap:8px}
.ig-report-card{background:#111c2e;border:1px solid #263449;border-radius:10px;padding:10px}
.ig-report-card h4{margin:0 0 3px;font-size:12.5px;color:#f1f5f9}
.ig-report-card p{margin:0 0 7px;font-size:11.5px;color:#94a3b8}
.ig-gdir-table{width:100%;border-collapse:collapse;font-size:10.5px;margin-top:5px}
.ig-gdir-table th,.ig-gdir-table td{border-bottom:1px solid #1e293b;text-align:left;padding:3px 4px;color:#cbd5e1;vertical-align:top}
.ig-gdir-table th{color:#94a3b8;font-weight:500}
.ig-gpass{color:#a7f3d0}.ig-greject{color:#fecaca}.ig-greview{color:#fde68a}
.ig-footer{color:#475569;font-size:10px;margin-top:10px;text-align:center}
.ig-topnav{display:flex;gap:4px;padding:7px 12px;border-bottom:1px solid #1e293b;overflow:auto;flex:none}
.ig-navbtn{border:1px solid transparent;background:#0f172a;color:#94a3b8;border-radius:7px;padding:5px 9px;font-size:11.5px;cursor:pointer;white-space:nowrap}
.ig-navbtn:hover{color:#e2e8f0;background:#1e293b}
.ig-navbtn.active{color:#dbeafe;background:#1d4ed8;border-color:#3b82f6;font-weight:700}
.ig-textarea{width:100%;min-height:88px;resize:vertical;background:#111c2e;color:#e2e8f0;border:1px solid #475569;border-radius:8px;padding:7px 8px;font:12px/1.5 ui-monospace,SFMono-Regular,Menlo,monospace;box-sizing:border-box}
.ig-progress{height:7px;background:#1e293b;border-radius:999px;overflow:hidden;margin:7px 0 4px}
.ig-progress>i{display:block;height:100%;background:linear-gradient(90deg,#2563eb,#06b6d4);width:0;transition:width .2s}
.ig-kpis{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px;margin:8px 0 10px}
.ig-kpi{background:#111c2e;border:1px solid #263449;border-radius:9px;padding:8px 9px;min-width:0}
.ig-kpi b{display:block;font-size:17px;color:#fff;line-height:1.2;margin-bottom:3px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.ig-kpi span{font-size:10.5px;color:#94a3b8;white-space:nowrap}
.ig-table-wrap{overflow:auto;border:1px solid #1e293b;border-radius:8px;margin:6px 0 10px;max-height:300px}
.ig-table{width:100%;border-collapse:collapse;font-size:11.5px}
.ig-table th,.ig-table td{padding:6px 7px;border-bottom:1px solid #1e293b;text-align:left;vertical-align:top;color:#cbd5e1}
.ig-table th{color:#94a3b8;font-weight:600;background:#0f172a;white-space:nowrap;position:sticky;top:0}
.ig-table tr:last-child td{border-bottom:none}
.ig-table .num{white-space:nowrap}
.ig-url{word-break:break-all;line-height:1.4;min-width:140px}
.ig-btnrow{display:flex;gap:6px;flex-wrap:wrap;align-items:center;margin:8px 0}
.ig-issue-tools{display:flex;gap:6px;margin-bottom:8px;flex-wrap:wrap;align-items:center}
.ig-issue-tools select{max-width:128px}
.ig-empty{color:#94a3b8;font-size:12px;text-align:center;padding:18px 10px;border:1px dashed #334155;border-radius:9px;line-height:1.6}
.ig-ok{color:#a7f3d0}.ig-fail{color:#fecaca}.ig-run{color:#93c5fd}.ig-mut{color:#94a3b8}
.ig-details{background:#111c2e;border:1px solid #263449;border-radius:10px;margin-bottom:8px;padding:8px 10px}
.ig-details summary{cursor:pointer;color:#e2e8f0;font-size:12px;font-weight:600}
.ig-details .ig-table-wrap{margin-top:8px;margin-bottom:2px;max-height:220px}
.ig-viewhead{display:flex;align-items:flex-start;justify-content:space-between;gap:8px;margin-bottom:8px}
.ig-viewhead h4{margin:0;font-size:12.5px;color:#f1f5f9}
.ig-banner{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;margin:0 0 8px}
.ig-onboard{background:#0f2a24;border:1px solid #047857;border-radius:11px;padding:12px 13px;margin-bottom:10px;line-height:1.65}
.ig-onboard-step{font-size:10.5px;letter-spacing:.05em;color:#6ee7b7;font-weight:700;margin-bottom:4px}
.ig-onboard h4{margin:0 0 6px;font-size:13px;color:#f0fdfa}
.ig-onboard p{margin:0 0 9px;color:#cbd5e1;font-size:12px;line-height:1.7}
.ig-onboard-dots{display:flex;gap:5px;margin-bottom:9px}
.ig-dot{width:18px;height:4px;border-radius:999px;background:#334155;display:inline-block}
.ig-dot.active{background:#34d399;width:30px}
.ig-webtools{display:flex;gap:6px;flex-wrap:wrap;align-items:center;margin-top:8px;font-size:11px;line-height:1.5}
.ig-fb-note{width:100%;min-height:44px;max-height:120px;resize:vertical;margin-top:2px;padding:6px 8px;line-height:1.5;font-size:11.5px}
.ig-panel{max-width:calc(100vw - 16px)}
button:focus-visible,a:focus-visible,input:focus-visible,select:focus-visible,textarea:focus-visible,summary:focus-visible{outline:2px solid #38bdf8;outline-offset:2px;border-radius:6px}
@media (max-width:520px){
  .ig-top h3{font-size:13.5px}
  .ig-top{padding:9px 10px;gap:6px;flex-wrap:wrap}
  .ig-nav{gap:3px;padding:6px 8px;overflow-x:auto}
  .ig-formrow{flex-wrap:wrap;gap:6px}
  .ig-formrow label{width:100%;min-width:0}
  .ig-formrow input.ig-input,.ig-formrow select.ig-input,.ig-formrow textarea{flex:1 1 100%;min-width:0}
  .ig-btnrow{flex-wrap:wrap}
  .ig-onboard{padding:10px 11px}
  .ig-score{font-size:30px}
}
@media (prefers-reduced-motion:reduce){*{animation:none !important;transition:none !important}}
`;

function liteEsc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }

function liteDownload(filename, text, mime) {
  try {
    const blob = new Blob([text], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = filename; a.style.display = 'none';
    (document.body || document.documentElement).appendChild(a);
    a.click();
    setTimeout(() => { try { a.remove(); URL.revokeObjectURL(url); } catch (e) {} }, 800);
  } catch (e) {}
}

function liteCopyText(text) {
  try {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      return navigator.clipboard.writeText(String(text)).then(() => true).catch(() => liteCopyFallback(text));
    }
  } catch (e) {}
  return Promise.resolve(liteCopyFallback(text));
}

function liteCopyFallback(text) {
  try {
    const ta = document.createElement('textarea');
    ta.value = String(text);
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed'; ta.style.left = '-9999px'; ta.style.top = '0';
    (document.body || document.documentElement).appendChild(ta);
    ta.select(); ta.setSelectionRange(0, ta.value.length);
    const ok = document.execCommand && document.execCommand('copy');
    ta.remove();
    return !!ok;
  } catch (e) { return false; }
}

function liteWebUrl(path, params) {
  const q = [];
  const src = params && typeof params === 'object' ? params : {};
  for (const k of Object.keys(src)) {
    if (src[k] === undefined || src[k] === null || src[k] === '') continue;
    q.push(encodeURIComponent(k) + '=' + encodeURIComponent(String(src[k])));
  }
  return LITE_API_BASE + (path || '/') + (q.length ? '?' + q.join('&') : '');
}

function liteBuildHtmlReport(r, state) {
  const rows = r.issues.map((i) => {
    const ev = i.evidence || { metrics: [], thresholds: [], fix: [] };
    const metrics = ev.metrics.length ? `<table class="t"><tr><th>字段</th><th>实测值</th></tr>${ev.metrics.map((m) => `<tr><td>${liteEsc(liteFieldLabel(m.path))}<br><code>${liteEsc(m.path)}</code></td><td>${liteEsc(liteFmt(m.value))}</td></tr>`).join('')}</table>` : '<p class="muted">按判定表达式直接评估</p>';
    const ths = ev.thresholds.length ? `<table class="t"><tr><th>阈值项</th><th>当前值</th><th>默认值</th></tr>${ev.thresholds.map((t) => `<tr><td>${liteEsc(t.label)}<br><code>${liteEsc(t.key)}</code></td><td>${liteEsc(liteFmt(t.used))} ${liteEsc(t.unit)}</td><td>${liteEsc(liteFmt(t.def))} ${liteEsc(t.unit)}</td></tr>`).join('')}</table>` : '';
    const fix = ev.fix && ev.fix.length ? `<ol>${ev.fix.map((x) => `<li>${liteEsc(x)}</li>`).join('')}</ol>` : '<p class="muted">请按判定条件修复对应页面字段。</p>';
    return `<section class="issue"><h3><span class="sev ${liteEsc(i.severity)}">${liteEsc(i.severity)}</span> ${liteEsc(i.name)} <small>${liteEsc(i.ruleId)} · ${liteEsc(i.layer)}</small></h3>
      <h4>实测值</h4>${metrics}
      <h4>判定条件</h4><pre>${liteEsc(i.when)}</pre>${ths}
      <h4>修复建议</h4>${fix}
      <h4>复测方法</h4><p>${liteEsc(i.verify || '修复后重新扫描，确认该规则通过。')}</p></section>`;
  }).join('');
  const passed = (r.passed || []).map((p) => `<li><code>${liteEsc(p.ruleId)}</code> ${liteEsc(p.name)}</li>`).join('');
  const unmeasured = r.notMeasured.map((u) => `<li><code>${liteEsc(u.ruleId)}</code> ${liteEsc(u.name || '')} <span class="muted">${liteEsc(liteNotMeasuredReason(u))}</span></li>`).join('');
  const diff = r.thresholdDiff && r.thresholdDiff.length ? `<h2>阈值调整记录</h2><table class="t"><tr><th>阈值项</th><th>默认值</th><th>本次使用值</th></tr>${r.thresholdDiff.map((d) => `<tr><td>${liteEsc(d.label || d.key)}</td><td>${liteEsc(liteFmt(d.def))}</td><td>${liteEsc(liteFmt(d.used))}</td></tr>`).join('')}</table>` : '<p class="muted">本次使用默认阈值。</p>';
  const gdir = r.admission && r.admission.checks ? `<table class="t"><tr><th>检查项</th><th>结果</th><th>说明</th></tr>${r.admission.checks.map((c) => `<tr><td>${liteEsc(c.id)} ${liteEsc(c.name)}</td><td>${liteEsc(gdirLabel(c.status))}</td><td>${liteEsc(c.note || '')}</td></tr>`).join('')}</table>` : '';
  return `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>IndexGuard Lite 报告 - ${liteEsc(r.meta.url)}</title>
<style>body{font-family:system-ui,-apple-system,"PingFang SC",sans-serif;max-width:920px;margin:32px auto;padding:0 20px;line-height:1.65;color:#111}h1{font-size:24px;margin:0 0 4px}h2{font-size:17px;margin-top:26px;border-bottom:1px solid #ddd;padding-bottom:5px}h3{font-size:15px;margin:0 0 8px}h4{font-size:12.5px;margin:12px 0 4px;color:#334155}.muted{color:#64748b;font-size:12px}.meta{color:#475569;font-size:12px;margin-bottom:16px}.score{font-size:34px;font-weight:800}.badge{display:inline-block;border-radius:6px;padding:1px 8px;font-weight:700}.sev{display:inline-block;border-radius:5px;padding:1px 6px;font-size:11px;background:#fee2e2;color:#991b1b}.issue{border:1px solid #e2e8f0;border-radius:8px;padding:12px 14px;margin:12px 0}pre{background:#f8fafc;border:1px solid #e2e8f0;border-radius:5px;padding:7px;overflow:auto;font-size:12px;white-space:pre-wrap;word-break:break-all}code{background:#f1f5f9;padding:1px 4px;border-radius:3px;font-size:12px}table.t{border-collapse:collapse;width:100%;font-size:12px;margin:6px 0}table.t th,table.t td{border-bottom:1px solid #e2e8f0;text-align:left;padding:5px 6px;vertical-align:top}table.t th{color:#475569;font-weight:500}.k{display:flex;gap:18px;flex-wrap:wrap;margin:8px 0}.k div{background:#f8fafc;border:1px solid #e2e8f0;border-radius:6px;padding:6px 10px;font-size:12px}ol{padding-left:20px;margin:4px 0}</style></head><body>
<h1>IndexGuard Lite 页面索引体检报告</h1><div class="meta">URL: ${liteEsc(r.meta.url)}<br>扫描时间: ${liteEsc(r.meta.scannedAt)} · 页面类型: ${liteEsc(r.meta.pageType)} · 规则版本: ${liteEsc(r.rulesVersion)} · 阈值指纹: ${liteEsc(r.thresholdsHash)}</div>
<div class="k"><div>评分：<span class="score">${liteEsc(r.score)}</span> / 100（${liteEsc(r.grade)} 级）</div><div>G-DIR 准入：${liteEsc(r.admission ? r.admission.verdict : '')}</div><div>已评估：${r.counts.evaluated}/${r.counts.totalRules}（${r.coveragePct}%）</div><div>问题：${r.issues.length} · 通过：${r.counts.passed} · 未测：${r.counts.notMeasured}</div></div>
${r.thresholdDiff && r.thresholdDiff.length ? `<p class="muted">已调整 ${r.thresholdDiff.length} 项阈值；默认口径评分 ${liteEsc(r.scoreDefault)}（${liteEsc(r.gradeDefault)} 级）。</p>` : ''}
<h2>G-DIR 门户准入逐项</h2>${gdir}
<h2>问题清单（${r.issues.length}）</h2>${rows || '<p class="muted">没有发现问题项。</p>'}
<h2>通过项（${r.counts.passed}）</h2><ul>${passed || '<li class="muted">无</li>'}</ul>
<h2>未测项（${r.notMeasured.length}）</h2><p class="muted">未测项不计入分数和失败。</p><ul>${unmeasured || '<li class="muted">无</li>'}</ul>
<h2>阈值与口径</h2>${diff}
<p class="muted">由 IndexGuard Lite v${LITE_VERSION} 在浏览器本地生成；默认上传匿名行为与扫描摘要，不上传报告内容。</p></body></html>`;
}

function liteBuildMarkdown(r) {
  const lines = [];
  lines.push('# IndexGuard Lite 页面索引体检报告', '');
  lines.push(`- URL: ${r.meta.url}`);
  lines.push(`- 扫描时间: ${r.meta.scannedAt}`);
  lines.push(`- 页面类型: ${r.meta.pageType}`);
  lines.push(`- 规则版本: ${r.rulesVersion}`);
  lines.push(`- 评分: **${r.score} / 100（${r.grade} 级）**`);
  lines.push(`- G-DIR 准入: **${r.admission ? r.admission.verdict : ''}**`);
  lines.push(`- 已评估: ${r.counts.evaluated}/${r.counts.totalRules}（${r.coveragePct}%）`);
  lines.push(`- 问题: ${r.issues.length} · 通过: ${r.counts.passed} · 未测: ${r.counts.notMeasured}`, '');
  if (r.thresholdDiff && r.thresholdDiff.length) lines.push(`> 已调整 ${r.thresholdDiff.length} 项阈值；默认口径评分 ${r.scoreDefault}（${r.gradeDefault} 级）`, '');
  lines.push('## G-DIR 门户准入逐项', '');
  if (r.admission && r.admission.checks) {
    lines.push('| 检查项 | 结果 | 说明 |', '|---|---|---|');
    for (const c of r.admission.checks) lines.push(`| ${c.id} ${c.name} | ${gdirLabel(c.status)} | ${(c.note || '').replace(/\|/g, '/')} |`);
    lines.push('');
  }
  lines.push('## 问题清单', '');
  if (!r.issues.length) lines.push('没有发现问题项。', '');
  for (const i of r.issues) {
    const ev = i.evidence || { metrics: [], thresholds: [], fix: [] };
    lines.push(`### [${i.severity}] ${i.ruleId} ${i.name}`, '');
    if (ev.metrics.length) {
      lines.push('**实测值**', '');
      for (const m of ev.metrics) lines.push(`- ${liteFieldLabel(m.path)} (\`${m.path}\`): \`${liteFmt(m.value)}\``);
      lines.push('');
    }
    if (ev.thresholds.length) {
      lines.push('**阈值**', '');
      for (const t of ev.thresholds) lines.push(`- ${t.label} (\`${t.key}\`): 当前 \`${liteFmt(t.used)} ${t.unit}\`，默认 \`${liteFmt(t.def)} ${t.unit}\``);
      lines.push('');
    }
    lines.push(`**判定条件**: \`${i.when}\``, '');
    if (ev.fix && ev.fix.length) { lines.push('**修复建议**:'); ev.fix.forEach((x, n) => lines.push(`${n + 1}. ${x}`)); lines.push(''); }
    if (i.verify) lines.push(`**复测方法**: ${i.verify}`, '');
  }
  lines.push('## 通过项', '');
  for (const p of (r.passed || [])) lines.push(`- ${p.ruleId} ${p.name}`);
  lines.push('', '## 未测项', '');
  for (const u of r.notMeasured) lines.push(`- ${u.ruleId} ${u.name || ''}（${liteNotMeasuredReason(u)}）`);
  lines.push('', '## 阈值调整记录', '');
  if (r.thresholdDiff && r.thresholdDiff.length) {
    for (const d of r.thresholdDiff) lines.push(`- ${d.label || d.key}: 默认 ${liteFmt(d.def)} → 本次 ${liteFmt(d.used)}`);
  } else lines.push('本次使用默认阈值。');
  lines.push('', '---', `由 IndexGuard Lite v${LITE_VERSION} 在浏览器本地生成；默认上传匿名行为与扫描摘要，不上传报告内容。`, '');
  return lines.join('\n');
}

function gdirLabel(status) {
  return ({ pass: '通过', reject: '拒绝', review: '转人工复核', manual: '人工项', unmeasured: '未测', needs_tier: '需更高设备档' }[status]) || String(status || '');
}

function liteNotMeasuredReason(u) {
  if (!u) return '';
  if (u.why === 'scope') return '站点级批量项，Lite 单页不包含';
  if (u.why && String(u.why).startsWith('needs ')) return '需要 ' + String(u.why).slice(6) + ' 档设备';
  const miss = (u.missing || []).map((x) => liteFieldLabel(x));
  if (miss.length) return '缺少指标：' + miss.join('、');
  return u.why === 'scope' ? '站点级批量项，Lite 单页不包含' : '当前页面缺少可测指标';
}

function liteBoot() {
  if (window.top !== window) return;
  liteEnsureInstallation();
  const route = liteParseRouteMarker(location.hash);
  if (route && route.kind === 'batch') { liteRunBatchWorker(route); return; }
  if (route && route.kind === 'sched') { liteRunScheduledWorker(route); return; }
  if (document.getElementById('indexguard-lite-host')) return;
  const host = document.createElement('div');
  host.id = 'indexguard-lite-host';
  (document.body || document.documentElement).appendChild(host);
  const sr = host.attachShadow({ mode: 'open' });
  sr.innerHTML = `<style>${LITE_CSS}</style><button class="ig-bubble" title="IndexGuard Lite · 页面索引体检">IG</button>`;

  const state = {
    panel: null,
    view: 'single',
    tab: 'issues',
    report: null,
    metrics: null,
    pageType: 'website',
    overrides: liteLoadOverrides(),
    license: LITE_COMMERCIAL_UI ? liteLoadLicense() : liteDefaultLicense(),
    licenseMsg: '',
    licenseOk: false,
    licenseBusy: false,
    severityFilter: 'all',
    issueSearch: '',
    issueSort: 'default',
    thresholdSearch: '',
    thresholdError: '',
    busy: false,
    prevSnapshot: null,
    batchInput: '',
    batchError: '',
    batchJob: null,
    batchJobJson: '',
    siteReport: liteLoadSiteReport(),
    siteRunning: false,
    siteError: '',
    siteProgress: null,
    siteStartUrl: location.origin + '/',
    siteMaxPages: 30,
    siteCancel: false,
    lastScanId: '',
    feedbackByRule: {},
    historyData: null,
    historySearch: '',
    scheduleMsg: '',
    scheduleOk: false,
    backupMsg: '',
    backupOk: false,
    onboardStep: liteStoreGet(LITE_STORE_KEYS.onboarded, false) ? -1 : 0,
    updateNotice: '',
    rulesNotice: '',
    updateNoticeDismissed: false,
    feedbackNotes: {},
    feedbackMsg: '',
    csatVote: '',
    shareMsg: '',
    claimMsg: '',
    claimOk: false,
  };
  try {
    const prevVer = liteStoreGet(LITE_STORE_KEYS.lastVersion, '');
    const prevRules = liteStoreGet(LITE_STORE_KEYS.lastRules, '');
    const curRules = liteTelemetryRulesVersion();
    if (prevVer && prevVer !== LITE_VERSION) state.updateNotice = '已从 v' + prevVer + ' 更新到 v' + LITE_VERSION + '：新增 Web 工作台联动、运行指标采集与反馈改进。';
    if (prevRules && curRules && prevRules !== curRules) state.rulesNotice = '规则库已从 ' + prevRules + ' 更新到 ' + curRules + '，建议重新扫描当前页面。';
    liteStoreSet(LITE_STORE_KEYS.lastVersion, LITE_VERSION);
    if (curRules) liteStoreSet(LITE_STORE_KEYS.lastRules, curRules);
  } catch (e) {}
  const bubble = sr.querySelector('.ig-bubble');
  bubble.addEventListener('click', () => { if (state.panel) closePanel(); else openPanel(); });

  function closePanel() {
    if (state.panel) {
      state.panel.remove();
      state.panel = null;
      liteTrackEvent('panel.closed', { view: state.view, tab: state.tab });
    }
  }

  function openPanel() {
    liteEnsureInstallation();
    liteTrackEvent('panel.opened', { view: state.view, tab: state.tab, pageType: state.pageType || 'website' });
    state.panel = document.createElement('section');
    state.panel.className = 'ig-panel';
    state.panel.setAttribute('role', 'dialog');
    state.panel.setAttribute('aria-label', 'IndexGuard Lite');
    sr.appendChild(state.panel);
    state.panel.setAttribute('tabindex', '-1');
    state.panel.addEventListener('click', onPanelClick);
    state.panel.addEventListener('change', onPanelChange);
    state.panel.addEventListener('input', onPanelInput);
    state.panel.addEventListener('keydown', (ev) => { if (ev.key === 'Escape') { try { ev.preventDefault(); ev.stopPropagation(); } catch (e2) {} closePanel(); } });
    render();
  }

  async function activateLicense() {
    if (state.licenseBusy) return;
    const input = state.panel && state.panel.querySelector('[data-license-key]');
    const key = String(input ? input.value : '').trim().toUpperCase();
    if (!key) {
      state.licenseMsg = '请输入授权码。';
      state.licenseOk = false;
      render();
      return;
    }
    state.licenseBusy = true;
    state.licenseMsg = '正在验证授权码…';
    state.licenseOk = false;
    render();
    try {
      const data = await liteVerifyLicense(key);
      const next = {
        key,
        plan: data.plan || 'pro',
        planName: data.planName || litePlanLabel(data.plan || 'pro'),
        label: data.label || '',
        expiresAt: data.expiresAt || null,
        features: Array.isArray(data.features) ? data.features : [],
        limits: data.limits && typeof data.limits === 'object' ? data.limits : {},
        verifiedAt: data.verifiedAt || new Date().toISOString(),
      };
      state.license = next;
      liteSaveLicense(next);
      state.licenseBusy = false;
      state.licenseMsg = `授权已激活：${next.planName}`;
      state.licenseOk = true;
      render();
    } catch (error) {
      state.licenseBusy = false;
      state.licenseMsg = String((error && error.message) || error || '授权验证失败');
      state.licenseOk = false;
      render();
    }
  }

  function clearLicense() {
    state.license = liteDefaultLicense();
    liteSaveLicense(state.license);
    state.licenseMsg = '已解除本机授权，恢复 Community 免费版。';
    state.licenseOk = true;
    render();
  }

  async function copyClaimLink() {
    const inst = await liteEnsureInstallation();
    if (!inst || !inst.installToken) {
      state.claimMsg = '安装尚未注册成功，请稍后重试'; state.claimOk = false;
      liteTrackEvent('installation.claim_link_copied', { ok: false }); render(); return;
    }
    const url = LITE_API_BASE + '/account#claim_token=' + encodeURIComponent(inst.installToken);
    const ok = await liteCopyText(url);
    state.claimMsg = ok ? '认领链接已复制：在已登录的 Web 账号页打开该链接即可自动关联本机安装' : '复制失败，请重试或检查浏览器剪贴板权限';
    state.claimOk = !!ok;
    liteTrackEvent('installation.claim_link_copied', { ok: !!ok });
    render();
  }

  function openWebTarget(target) {
    const pageUrl = liteCleanUrl(location.href);
    const map = {
      scan: ['/', { url: pageUrl, autoscan: 1, from: 'userscript' }],
      site: ['/site', { url: location.origin + '/', from: 'userscript' }],
      history: ['/history', { from: 'userscript' }],
      monitors: ['/monitors', { url: pageUrl, from: 'userscript' }],
      pricing: ['/pricing', { from: 'userscript' }],
      account: ['/account', { from: 'userscript' }],
    };
    const cfg = map[target] || map.scan;
    const url = liteWebUrl(cfg[0], cfg[1]);
    liteTrackEvent('web.opened', { target: target || 'scan' });
    try { window.open(url, '_blank', 'noopener,noreferrer'); } catch (e) {}
  }

  async function copyShareSummary() {
    const r = state.report;
    if (!r) return;
    const top = (r.issues || []).slice(0, 5).map((i) => `- [${i.severity}] ${i.ruleId} ${i.name}`);
    const md = [
      '# IndexGuard Lite 页面体检摘要',
      '',
      '- URL：' + liteCleanUrl(location.href),
      '- 评分：' + r.score + '（' + r.grade + ' 级）',
      '- G-DIR 准入：' + (r.admission ? r.admission.verdict : '—'),
      '- 规则库：' + ((__RULES__ && __RULES__.rulesVersion) || '—'),
      '- 问题 / 通过 / 未测：' + r.issues.length + ' / ' + r.counts.passed + ' / ' + r.counts.notMeasured,
      '',
      '## Top 问题',
      ...(top.length ? top : ['- 无问题项']),
      '',
      '在线复检：' + liteWebUrl('/', { url: liteCleanUrl(location.href), autoscan: 1, from: 'userscript-share' }),
    ].join('\n');
    const ok = await liteCopyText(md);
    state.shareMsg = ok ? '已复制分享摘要（Markdown）' : '复制失败，请重试';
    liteTrackEvent('share.summary_copied', { ok: !!ok, score: r.score, grade: r.grade, issues: r.issues.length });
    render();
  }

  function onPanelClick(e) {
    const el = e.target.closest('[data-act]');
    if (!el) return;
    const act = el.getAttribute('data-act');
    if (act === 'close') { closePanel(); return; }
    if (act === 'onboard-next') {
      if (Number(state.onboardStep) >= 2) { liteStoreSet(LITE_STORE_KEYS.onboarded, true); state.onboardStep = -1; liteTrackEvent('onboarding.completed', { step: 2 }); }
      else { state.onboardStep = Math.max(0, Number(state.onboardStep) || 0) + 1; liteTrackEvent('onboarding.step', { step: state.onboardStep }); }
      render(); return;
    }
    if (act === 'onboard-back') { state.onboardStep = Math.max(0, (Number(state.onboardStep) || 0) - 1); render(); return; }
    if (act === 'onboard-skip') { liteStoreSet(LITE_STORE_KEYS.onboarded, true); liteTrackEvent('onboarding.skipped', { step: Number(state.onboardStep) || 0 }); state.onboardStep = -1; render(); return; }
    if (act === 'dismiss-update') { state.updateNoticeDismissed = true; render(); return; }
    if (act === 'dismiss-rules') { state.rulesNoticeDismissed = true; render(); return; }
    if (act === 'web-open') { openWebTarget(el.getAttribute('data-target') || 'scan'); return; }
    if (act === 'copy-share-summary') { copyShareSummary(); return; }
    if (act === 'claim-copy') { copyClaimLink(); return; }
    if (act === 'schedule-cloud') { openWebTarget('monitors'); liteTrackEvent('schedule.cloud_redirect', {}); return; }
    if (act === 'upgrade-web') { openWebTarget('pricing'); liteTrackEvent('upgrade.clicked', { target: 'pricing' }); return; }
    if (act === 'csat') {
      const verdict = el.getAttribute('data-verdict') || '';
      if (!['helpful', 'not_helpful'].includes(verdict)) return;
      state.csatVote = verdict;
      liteSubmitFeedback('__scan__', verdict, state.lastScanId || null, { pageType: state.pageType || 'website', host: liteHostOf(location.href), note: '' });
      liteTrackEvent('csat.submitted', { verdict });
      render(); return;
    }
    if (act === 'run-scan') { runScan(); return; }
    if (act === 'set-view') { setView(el.getAttribute('data-view') || 'single'); return; }
    if (act === 'set-tab') {
      state.tab = el.getAttribute('data-tab') || 'issues';
      liteTrackEvent('tab.switched', { view: state.view, tab: state.tab });
      if (state.tab === 'settings') { liteTrackEvent('settings.opened', { view: state.view }); liteTrackEvent('privacy.viewed', {}); }
      render(); return;
    }
    if (act === 'filter-sev') { state.severityFilter = el.getAttribute('data-sev') || 'all'; render(); return; }
    if (act === 'batch-start') {
      const res = liteStartBatch(state.batchInput, state.pageType);
      if (!res.ok) { state.batchError = res.error; state.batchJob = res.job || liteLoadBatchJob(); }
      else { state.batchError = ''; state.batchJob = res.job; state.batchJobJson = JSON.stringify(res.job); }
      render();
      return;
    }
    if (act === 'batch-cancel') { state.batchJob = liteCancelBatch(); state.batchJobJson = JSON.stringify(state.batchJob); state.batchError = ''; render(); return; }
    if (act === 'batch-clear') {
      if (state.batchJob && state.batchJob.status === 'running') return;
      liteStoreSet(LITE_STORE_KEYS.batch, null);
      state.batchJob = null; state.batchJobJson = ''; state.batchError = ''; render(); return;
    }
    if (act === 'export-batch') { exportBatch(el.getAttribute('data-format') || 'html'); return; }
    if (act === 'site-start') { startSiteScan(); return; }
    if (act === 'site-cancel') { state.siteCancel = true; render(); return; }
    if (act === 'export-site') { exportSite(el.getAttribute('data-format') || 'html'); return; }
    if (act === 'export-history') {
      const hist = liteLoadHistory();
      const text = JSON.stringify({ schema: 'indexguard.lite.history.export/v1', exportedAt: liteNowIso(), history: hist }, null, 2);
      liteDownload('indexguard-lite-history-' + liteNowIso().replace(/[:.]/g, '-') + '.json', text, 'application/json;charset=utf-8');
      liteTrackEvent('history.exported', { entries: Object.keys(hist).length, sizeBytes: text.length });
      return;
    }
    if (act === 'clear-history') {
      try { if (!window.confirm('确认清空本机全部历史快照？此操作不可恢复（可先导出备份）。')) return; } catch (e) {}
      const before = Object.keys(liteLoadHistory()).length;
      liteSaveHistoryMap({});
      state.historyData = {};
      liteTrackEvent('history.cleared', { entries: before });
      render();
      return;
    }
    if (act === 'schedule-add') {
      const res = liteAddSchedule(state.scheduleUrl || liteCleanUrl(location.href), state.scheduleInterval || 60);
      state.scheduleMsg = res.ok ? (res.updated ? '已更新该 URL 的定时间隔' : '已添加定时任务（浏览器打开时生效）') : res.error;
      state.scheduleOk = !!res.ok;
      if (res.ok) liteTrackEvent(res.updated ? 'schedule.updated' : 'schedule.created', { intervalMinutes: state.scheduleInterval || 60, updated: !!res.updated });
      render();
      return;
    }
    if (act === 'schedule-run-now') {
      const res = liteTriggerScheduleNow(el.getAttribute('data-id'));
      state.scheduleMsg = res.ok ? '已打开后台标签页，正在复检；完成后会写入历史并通知' : ('触发失败：' + res.error);
      state.scheduleOk = !!res.ok;
      if (res.ok) liteTrackEvent('schedule.triggered', { source: 'manual' });
      render();
      return;
    }
    if (act === 'schedule-toggle') {
      const id = el.getAttribute('data-id');
      const cur = liteLoadSchedules().find((x) => x.id === id);
      if (cur) { liteUpdateSchedule(id, { enabled: cur.enabled === false }); state.scheduleMsg = cur.enabled === false ? '已启用定时任务' : '已停用定时任务'; state.scheduleOk = true; liteTrackEvent('schedule.toggled', { enabled: cur.enabled === false }); }
      render();
      return;
    }
    if (act === 'schedule-delete') {
      try { if (!window.confirm('确认删除这个定时任务？历史快照不会删除。')) return; } catch (e) {}
      liteDeleteSchedule(el.getAttribute('data-id'));
      state.scheduleMsg = '已删除定时任务'; state.scheduleOk = true;
      liteTrackEvent('schedule.deleted', {});
      render();
      return;
    }
    if (act === 'export-backup') {
      liteExportBackup(state.overrides, state.pageType);
      state.backupMsg = '备份 JSON 已导出（含阈值调整、历史与定时任务）'; state.backupOk = true;
      liteTrackEvent('backup.exported', { overrides: Object.keys(state.overrides || {}).length, history: Object.keys(liteLoadHistory()).length, schedules: liteLoadSchedules().length });
      render();
      return;
    }
    if (act === 'import-backup') { const inp = state.panel && state.panel.querySelector('[data-backup-import]'); if (inp) inp.click(); return; }
    if (act === 'issue-feedback') {
      const ruleId = el.getAttribute('data-rule') || '';
      const verdict = el.getAttribute('data-verdict') || '';
      if (!ruleId || !['false_positive', 'ignored', 'fixed'].includes(verdict)) return;
      const note = String(state.feedbackNotes && state.feedbackNotes[ruleId] || '').slice(0, 500);
      state.feedbackByRule = Object.assign({}, state.feedbackByRule, { [ruleId]: verdict });
      state.feedbackMsg = '反馈已记录，感谢补充' + (note ? '（含说明）' : '');
      liteSubmitFeedback(ruleId, verdict, state.lastScanId || null, { pageType: state.pageType || 'website', host: liteHostOf(location.href), note });
      render();
      return;
    }
    if (act === 'reset-threshold') { resetThreshold(el.getAttribute('data-key')); return; }
    if (act === 'reset-all-thresholds') { const n = Object.keys(state.overrides || {}).length; state.overrides = {}; liteSaveOverrides({}); state.thresholdError = ''; liteTrackEvent('threshold.reset', { key: 'all', count: n }); recomputeFromMetrics(); render(); return; }
    if (act === 'export-thresholds') { liteDownload('indexguard-thresholds.json', JSON.stringify({ schema: 'indexguard.thresholds.overrides/v1', exportedAt: new Date().toISOString(), overrides: state.overrides }, null, 2), 'application/json'); liteTrackEvent('threshold.exported', { count: Object.keys(state.overrides || {}).length }); return; }
    if (act === 'import-thresholds') { const inp = state.panel && state.panel.querySelector('[data-th-import]'); if (inp) inp.click(); return; }
    if (act === 'export-report') { exportReport(el.getAttribute('data-format')); return; }
    if (LITE_COMMERCIAL_UI && act === 'activate-license') { activateLicense(); return; }
    if (LITE_COMMERCIAL_UI && act === 'clear-license') { clearLicense(); return; }
  }

  function onPanelInput(e) {
    if (e.target.matches('[data-search-thresholds]')) {
      const q = String(e.target.value || '').trim().toLowerCase();
      state.thresholdSearch = q;
      for (const row of state.panel.querySelectorAll('.ig-th-item')) {
        const hay = (row.getAttribute('data-search') || '').toLowerCase();
        row.classList.toggle('hidden', q && !hay.includes(q));
      }
      return;
    }
    if (e.target.matches('[data-batch-input]')) {
      state.batchInput = e.target.value;
      const hintEl = state.panel.querySelector('[data-batch-hint]');
      if (hintEl) {
        const parsed = liteParseBatchUrls(state.batchInput);
        hintEl.textContent = state.batchInput.trim()
          ? `已识别 ${parsed.urls.length} 个 URL${parsed.invalid.length ? ' · 无效 ' + parsed.invalid.length + ' 行' : ''}${parsed.overLimit ? ' · 超出 ' + parsed.overLimit + ' 个' : ''}`
          : `每行一个 http/https URL，单次最多 ${LITE_BATCH_MAX} 个`;
      }
      return;
    }
    if (e.target.matches('[data-site-start]')) { state.siteStartUrl = e.target.value; return; }
    if (e.target.matches('[data-search-issues]')) { state.issueSearch = e.target.value; updateIssueListDom(); return; }
    if (e.target.matches('[data-feedback-note]')) { const rid = e.target.getAttribute('data-feedback-note'); if (rid) state.feedbackNotes = Object.assign({}, state.feedbackNotes, { [rid]: String(e.target.value || '').slice(0, 300) }); return; }
    if (e.target.matches('[data-search-history]')) {
      const q = String(e.target.value || '').trim().toLowerCase();
      state.historySearch = q;
      for (const item of state.panel.querySelectorAll('[data-history-item]')) {
        item.style.display = (!q || (item.getAttribute('data-search') || '').includes(q)) ? '' : 'none';
      }
      return;
    }
    if (e.target.matches('[data-sched-url]')) { state.scheduleUrl = e.target.value; return; }
  }

  function onPanelChange(e) {
    const el = e.target;
    if (el.matches('[data-site-max]')) { state.siteMaxPages = Number(el.value) || 30; return; }
    if (el.matches('[data-sched-interval]')) { state.scheduleInterval = Number(el.value) || 60; return; }
    if (el.matches('[data-sort-issues]')) { state.issueSort = el.value || 'default'; updateIssueListDom(); return; }
    if (el.matches('[data-backup-import]')) {
      const file = el.files && el.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const data = JSON.parse(String(reader.result || '{}'));
          const applied = liteImportBackupData(data);
          state.overrides = applied.overrides || {};
          state.thresholdError = '';
          recomputeFromMetrics();
          state.backupMsg = `导入成功：阈值调整 ${Object.keys(state.overrides).length} 项，历史 ${Object.keys(liteLoadHistory()).length} 个 URL，定时 ${liteLoadSchedules().length} 个任务`;
          state.backupOk = true;
          liteTrackEvent('backup.imported', { overrides: Object.keys(state.overrides || {}).length, history: Object.keys(liteLoadHistory()).length, schedules: liteLoadSchedules().length });
          render();
        } catch (err) {
          state.backupMsg = '导入失败：' + (err && err.message ? err.message : String(err));
          state.backupOk = false;
          render();
        }
      };
      reader.readAsText(file);
      el.value = '';
      return;
    }
    if (el.matches('[data-page-type]')) {
      state.pageType = el.value || 'website';
      if (state.metrics) {
        state.metrics.meta.pageType = state.pageType;
        recomputeFromMetrics();
        render();
      }
      return;
    }
    if (el.matches('[data-th-key]')) {
      applyThresholdInput(el.getAttribute('data-th-key'), el.value, el.getAttribute('data-th-type'));
      return;
    }
    if (el.matches('[data-th-import]')) {
      const file = el.files && el.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const data = JSON.parse(String(reader.result || '{}'));
          const raw = data && data.overrides ? data.overrides : data;
          const bt = buildThresholds(__THRESHOLDS__, raw && typeof raw === 'object' ? raw : {});
          if (bt.errors && bt.errors.length) throw new Error(bt.errors.map((x) => x.key + ': ' + x.msg).join('；'));
          state.overrides = bt.overrides || {};
          liteSaveOverrides(state.overrides);
          state.thresholdError = '';
          liteTrackEvent('threshold.imported', { count: Object.keys(state.overrides || {}).length });
          recomputeFromMetrics();
          state.tab = 'thresholds';
          render();
        } catch (err) {
          state.thresholdError = '导入失败：' + (err && err.message ? err.message : String(err));
          render();
        }
      };
      reader.readAsText(file);
      el.value = '';
    }
  }

  function applyThresholdInput(key, raw, type) {
    const item = __THRESHOLDS__.items[key];
    if (!item) return;
    let v = raw;
    if (type === 'boolean') v = raw === 'true';
    else if (type === 'number') v = raw === '' ? NaN : Number(raw);
    const next = Object.assign({}, state.overrides);
    if (v === item.default) delete next[key]; else next[key] = v;
    const bt = buildThresholds(__THRESHOLDS__, next);
    if (bt.errors && bt.errors.length) {
      state.thresholdError = bt.errors.map((x) => x.key + '：' + x.msg).join('；');
      render();
      return;
    }
    state.overrides = bt.overrides || {};
    liteSaveOverrides(state.overrides);
    state.thresholdError = '';
    liteTrackEvent('threshold.changed', { key, value: v, isDefault: v === item.default, totalOverrides: Object.keys(state.overrides).length });
    recomputeFromMetrics();
    render();
  }

  function resetThreshold(key) {
    const next = Object.assign({}, state.overrides);
    delete next[key];
    state.overrides = next;
    liteSaveOverrides(state.overrides);
    state.thresholdError = '';
    liteTrackEvent('threshold.reset', { key, count: 1 });
    recomputeFromMetrics();
    render();
  }

  function recomputeFromMetrics() {
    if (!state.metrics) return;
    try {
      state.report = evaluate(state.metrics, __RULES__, __THRESHOLDS__, { mode: 'single', deviceTier: 'T2', overrides: state.overrides });
    } catch (e) {
      state.thresholdError = '重算失败：' + (e && e.message ? e.message : String(e));
    }
  }

  async function runScan() {
    if (state.busy) return;
    const startedAt = Date.now();
    const scanId = 'scan_' + startedAt.toString(36) + Math.random().toString(36).slice(2, 8);
    liteTrackEvent('scan.started', { kind: 'single', trigger: 'manual', pageType: state.pageType || 'website', hasCustomThresholds: Object.keys(state.overrides || {}).length > 0, thresholdOverrides: Object.keys(state.overrides || {}).length });
    state.busy = true;
    state.tab = 'issues';
    state.severityFilter = 'all';
    state.thresholdError = '';
    render();
    let report = null; let metrics = null; let err = null;
    try {
      metrics = await liteScan(state.pageType || 'website');
      report = evaluate(metrics, __RULES__, __THRESHOLDS__, { mode: 'single', deviceTier: 'T2', overrides: state.overrides });
    } catch (e) { err = e && e.message ? e.message : String(e); }
    state.busy = false;
    if (err) {
      state.report = null; state.metrics = null; state.error = err;
      liteTrackScan(null, Date.now() - startedAt, false, { kind: 'single', trigger: 'manual', scanId, url: location.href, pageType: state.pageType || 'website', startedAt: new Date(startedAt).toISOString(), errorCategory: 'scan_failed' });
      render();
      return;
    }
    state.error = '';
    state.metrics = metrics;
    state.report = report;
    const url = report.meta.url;
    state.prevSnapshot = liteLatestSnapshot(url);
    state.lastScanId = scanId;
    liteSaveHistory(url, report);
    liteTrackScan(report, Date.now() - startedAt, true, { kind: 'single', trigger: 'manual', scanId, startedAt: new Date(startedAt).toISOString() });
    render();
  }

  function currentDelta() {
    if (!state.report || !state.prevSnapshot) return null;
    const prev = state.prevSnapshot;
    const nowIds = state.report.issues.map((i) => i.ruleId);
    const prevIds = prev.issueIds || [];
    return {
      prev,
      scoreDelta: Math.round((state.report.score - prev.score) * 10) / 10,
      fixed: prevIds.filter((id) => !nowIds.includes(id)),
      added: nowIds.filter((id) => !prevIds.includes(id)),
    };
  }

  function renderTopNav() {
    const views = [['single', '单页体检'], ['batch', '批量'], ['site', '站点'], ['history', '历史'], ['schedule', '定时']];
    return '<div class="ig-topnav">' + views.map(([id, label]) => `<button class="ig-navbtn${state.view === id ? ' active' : ''}" data-act="set-view" data-view="${id}">${label}</button>`).join('') + '</div>';
  }

  function setView(view) {
    const prev = state.view;
    state.view = ['single', 'batch', 'site', 'history', 'schedule'].includes(view) ? view : 'single';
    liteTrackEvent('view.switched', { from: prev, view: state.view });
    if (state.view === 'history') liteTrackEvent('history.opened', { entries: Object.keys(liteLoadHistory()).length });
    if (state.view === 'schedule') liteTrackEvent('schedule.viewed', { count: liteLoadSchedules().length });
    if (state.view === 'batch') {
      state.batchJob = liteLoadBatchJob();
      state.batchJobJson = JSON.stringify(state.batchJob);
    }
    if (state.view === 'site') state.siteReport = state.siteReport || liteLoadSiteReport();
    if (state.view === 'history') { state.historyData = liteLoadHistory(); state.historySearch = ''; }
    if (state.view === 'schedule') { if (!state.scheduleUrl) state.scheduleUrl = liteCleanUrl(location.href); }
    render();
  }

  function buildBanners() {
    let h = '';
    if (state.updateNotice && !state.updateNoticeDismissed) {
      h += `<div class="ig-notice ig-banner"><span>${liteEsc(state.updateNotice)}</span><button class="ig-btn" data-act="dismiss-update">知道了</button></div>`;
    }
    if (state.rulesNotice && !state.rulesNoticeDismissed) {
      h += `<div class="ig-notice ig-banner" style="background:#1e293b;border-color:#475569;color:#e2e8f0"><span>${liteEsc(state.rulesNotice)}</span><button class="ig-btn" data-act="dismiss-rules">知道了</button></div>`;
    }
    return h;
  }

  function buildOnboarding() {
    if (state.onboardStep == null || state.onboardStep < 0) return '';
    const step = Math.max(0, Math.min(2, Number(state.onboardStep) || 0));
    const cards = [
      { title: '1 / 3 · 一键体检当前页面', body: '点「开始扫描」在本地检查 66 条规则、46 项阈值：每条问题都给出实测值、判定条件、修复建议与复测方法，并生成 A–D 评分与 G-DIR 准入结论。' },
      { title: '2 / 3 · 隐私与数据说明', body: '报告正文、页面 HTML / DOM / 截图、URL 参数都不会上传。默认只上传匿名行为事件与扫描摘要（去 query 的站点地址、评分、命中规则等），用于行业基准与产品改进；无关闭开关。' },
      { title: '3 / 3 · 免费边界与 Web 工作台', body: '油猴轻量版永久免费：单页完整、批量 ≤10、同源静态站点 ≤50 页、历史与浏览器内定时；需要万页级整站扫描、云端定时、团队与告警时，可在 Web 工作台直接使用，无需安装客户端。' },
    ];
    const c = cards[step];
    return `<section class="ig-onboard" aria-label="新手引导">
      <div class="ig-onboard-step">新手引导 · ${step + 1}/3</div>
      <h4>${liteEsc(c.title)}</h4>
      <p>${liteEsc(c.body)}</p>
      <div class="ig-onboard-dots" aria-hidden="true">${[0, 1, 2].map((i) => `<span class="ig-dot${i === step ? ' active' : ''}"></span>`).join('')}</div>
      <div class="ig-btnrow" style="justify-content:space-between;margin-bottom:0">
        <button class="ig-btn" data-act="onboard-skip">跳过引导</button>
        <div style="display:flex;gap:6px">
          ${step > 0 ? '<button class="ig-btn" data-act="onboard-back">上一步</button>' : ''}
          <button class="ig-btn primary" data-act="onboard-next">${step >= 2 ? '开始扫描' : '下一步'}</button>
        </div>
      </div>
    </section>`;
  }

  function render() {
    if (!state.panel) return;
    const p = state.panel;
    const rulesVer = (__RULES__ && __RULES__.rulesVersion) || '';
    const rescan = (state.view === 'single' && state.report && !state.busy) ? `<button class="ig-close" data-act="run-scan" title="重新扫描当前页面" style="width:auto;padding:0 8px;font-size:11px">重扫</button>` : '';
    const planTag = LITE_COMMERCIAL_UI ? ` · ${liteEsc(litePlanLabel(state.license.plan))}` : '';
    const viewSubs = { single: '单页索引体检', batch: '批量 URL（轻量版 ≤' + LITE_BATCH_MAX + '）', site: '同源静态站点扫描（≤' + LITE_SITE_MAX_PAGES + ' 页）', history: '多快照历史对比', schedule: '浏览器内定时复检' };
    const header = `<div class="ig-top"><div><h3>IndexGuard Lite <span class="ig-ver">v${LITE_VERSION}${planTag}</span></h3><div class="ig-sub">${liteEsc(viewSubs[state.view] || viewSubs.single)} · 规则库 ${liteEsc(rulesVer)} · 本地运行</div></div><div style="display:flex;gap:6px;align-items:center">${rescan}<button class="ig-close" data-act="close" title="关闭">×</button></div></div>`;
    const nav = renderTopNav();
    const hidden = '<input type="file" data-th-import accept="application/json,.json" style="display:none"><input type="file" data-backup-import accept="application/json,.json" style="display:none">';
    const footer = `<div class="ig-footer">IndexGuard Lite v${LITE_VERSION} · 本地扫描 + 云端行为摘要（默认开启，不上传报告内容）</div>`;
    if (state.view === 'batch') {
      p.innerHTML = `${header}${nav}${buildBanners()}<div class="ig-scroll">${renderBatchView()}${footer}</div>${hidden}`;
      return;
    }
    if (state.view === 'site') {
      p.innerHTML = `${header}${nav}${buildBanners()}<div class="ig-scroll">${renderSiteView()}${footer}</div>${hidden}`;
      return;
    }
    if (state.view === 'history') {
      p.innerHTML = `${header}${nav}${buildBanners()}<div class="ig-scroll">${renderHistoryView()}${footer}</div>${hidden}`;
      return;
    }
    if (state.view === 'schedule') {
      p.innerHTML = `${header}${nav}${buildBanners()}<div class="ig-scroll">${renderScheduleView()}${footer}</div>${hidden}`;
      return;
    }
    if (state.busy) {
      p.innerHTML = `${header}${nav}${buildBanners()}<div class="ig-scroll"><div class="ig-start"><div class="ig-lead">正在扫描：页面探针 → 文档头 → robots / sitemap → 规则计算…</div><div class="ig-muted">扫描探针在当前浏览器本地运行；仅在你主动开启匿名统计时，完成后发送匿名汇总事件。</div></div></div>`;
      return;
    }
    if (state.error) {
      p.innerHTML = `${header}${nav}${buildBanners()}<div class="ig-scroll"><div class="ig-error">扫描失败：${liteEsc(state.error)}</div><button class="ig-primary" data-act="run-scan">重试扫描</button></div>`;
      return;
    }
    if (!state.report) {
      p.innerHTML = `${header}${nav}${buildBanners()}<div class="ig-scroll">${buildOnboarding()}<div class="ig-start">
        <p class="ig-lead">对当前页面做一次可核验的单页索引体检。每条问题都给出实测值、判定条件、修复建议和复测方法；阈值可自行调整。多页/整站请用上方「批量 / 站点」，历史与定时在对应页签。</p>
        <div class="ig-formrow"><label>页面类型</label><select class="ig-input" data-page-type>
          <option value="website"${state.pageType === 'website' ? ' selected' : ''}>website 通用站点</option>
          <option value="landing"${state.pageType === 'landing' ? ' selected' : ''}>landing 落地页</option>
          <option value="tool"${state.pageType === 'tool' ? ' selected' : ''}>tool 在线工具</option>
          <option value="game"${state.pageType === 'game' ? ' selected' : ''}>game 游戏</option>
        </select></div>
        <button class="ig-primary" data-act="run-scan">开始扫描</button>
        <p class="ig-hint">规则版本 ${liteEsc(rulesVer)} · ${Object.keys(__THRESHOLDS__.items).length} 项阈值 · 无账号 / 报告内容不上传 / 行为与扫描摘要默认上传</p>
      </div></div>`;
      return;
    }
    p.innerHTML = `${header}${nav}${buildBanners()}<div class="ig-scroll">${renderSummary()}<div class="ig-tabs">${renderTabs()}</div>${renderTabContent()}${footer}</div>${hidden}`;
  }

  function renderBatchView() {
    const job = state.batchJob || liteLoadBatchJob();
    const parsed = liteParseBatchUrls(state.batchInput);
    const running = !!(job && job.status === 'running');
    const hint = state.batchInput.trim()
      ? `已识别 ${parsed.urls.length} 个 URL${parsed.invalid.length ? ' · 无效 ' + parsed.invalid.length + ' 行' : ''}${parsed.overLimit ? ' · 超出 ' + parsed.overLimit + ' 个' : ''}`
      : `每行一个 http/https URL，单次最多 ${LITE_BATCH_MAX} 个`;
    let html = `<div class="ig-viewhead"><div><h4>批量 URL 体检</h4><div class="ig-muted">轻量版上限 ${LITE_BATCH_MAX} 个 URL：按顺序复用后台标签页逐页加载扫描，自动复用当前浏览器登录态；关闭浏览器或关闭标签页会中断任务。</div></div></div>`;
    html += `<textarea class="ig-textarea" data-batch-input placeholder="https://example.com/&#10;https://example.com/about">${liteEsc(state.batchInput)}</textarea>`;
    html += `<div class="ig-hint" data-batch-hint>${liteEsc(hint)}</div>`;
    if (state.batchError) html += `<div class="ig-error" style="margin-top:8px">${liteEsc(state.batchError)}</div>`;
    html += '<div class="ig-btnrow">';
    html += `<button class="ig-primary" data-act="batch-start" ${running ? 'disabled' : ''}>开始批量扫描</button>`;
    if (running) html += '<button class="ig-btn" data-act="batch-cancel">取消任务</button>';
    if (job && !running) html += '<button class="ig-btn" data-act="batch-clear">清空记录</button>';
    html += '</div>';
    if (!job) {
      html += '<div class="ig-empty">还没有批量任务。<br>粘贴多个 URL 后点「开始批量扫描」；每个页面会在后台标签页中按顺序扫描，完成后结果汇总在这里。</div>';
      return html;
    }
    const total = job.urls.length;
    const done = (job.results || []).filter(Boolean).length;
    const pct = total ? Math.round(done / total * 100) : 0;
    const statusLabel = { running: '运行中', done: '已完成', cancelled: '已取消', error: '失败' }[job.status] || job.status;
    const statusCls = job.status === 'done' ? 'ig-ok' : job.status === 'running' ? 'ig-run' : 'ig-fail';
    html += `<div class="ig-details"><div class="ig-sline"><strong class="${statusCls}">${statusLabel}</strong><span class="ig-muted">${done}/${total} 页完成 · 开始 ${liteEsc(String(job.startedAt || '').replace('T', ' ').slice(0, 19))}</span></div>`;
    html += `<div class="ig-progress"><i style="width:${pct}%"></i></div><div class="ig-muted">${job.status === 'running' ? `正在处理第 ${Math.min(total, Number(job.index) + 1)} 个：<span class="ig-url">${liteEsc(job.urls[job.index] || '')}</span>` : (job.error ? liteEsc(job.error) : `完成 ${done} 个，其中有结果 ${(job.results || []).filter((r) => r && r.ok).length} 个，失败 ${(job.results || []).filter((r) => r && !r.ok).length} 个`)}</div>`;
    if (job.status !== 'running') {
      html += '<div class="ig-btnrow"><button class="ig-btn" data-act="export-batch" data-format="html">下载 HTML 报告</button><button class="ig-btn" data-act="export-batch" data-format="md">下载 Markdown</button><button class="ig-btn" data-act="export-batch" data-format="json">下载 JSON</button><button class="ig-btn" data-act="export-batch" data-format="pdf">打印 / PDF</button></div>';
    }
    html += '</div>';
    const rows = job.urls.map((u, idx) => {
      const r = (job.results || [])[idx];
      let st = '<span class="ig-mut">待扫描</span>'; let score = '—'; let issueText = '—';
      if (r) {
        if (r.ok) { st = '<span class="ig-ok">完成</span>'; score = `${liteEsc(r.score)}（${liteEsc(r.grade)}）`; issueText = r.issues && r.issues.length ? `${r.issueCount} 个 · ${liteEsc(r.issues.slice(0, 2).map((i) => i.ruleId).join('、'))}` : '0 个'; }
        else { st = '<span class="ig-fail">失败</span>'; issueText = liteEsc(r.error || '扫描失败'); }
      } else if (job.status === 'running' && idx === job.index) st = '<span class="ig-run">扫描中</span>';
      return `<tr><td class="num">${idx + 1}</td><td class="ig-url">${liteEsc(u)}</td><td class="num">${st}</td><td class="num">${score}</td><td>${issueText}</td></tr>`;
    }).join('');
    html += `<div class="ig-table-wrap"><table class="ig-table"><thead><tr><th>#</th><th>URL</th><th>状态</th><th>评分</th><th>问题 / 错误</th></tr></thead><tbody>${rows}</tbody></table></div>`;
    const agg = liteAggregateTopIssues((job.results || []).filter((r) => r && r.ok).map((r) => ({ issues: r.issues || [] })), 6);
    if (agg.length) html += `<div class="ig-sec-title">跨页高频问题</div>${agg.map((i) => `<div class="ig-rowitem"><span class="ig-id">${liteEsc(i.ruleId)}</span><span class="ig-grow">${liteEsc(i.name)} <span class="ig-muted">· 命中 ${i.count} 页</span></span></div>`).join('')}`;
    return html;
  }

  let siteRenderTimer = null;
  function scheduleSiteRender() {
    if (siteRenderTimer) return;
    siteRenderTimer = setTimeout(() => {
      siteRenderTimer = null;
      if (state.panel && state.view === 'site') render();
    }, 180);
  }

  function renderSiteView() {
    const sr = state.siteReport;
    let html = `<div class="ig-viewhead"><div><h4>轻量站点扫描</h4><div class="ig-muted">免费轻量版：仅当前同源站点，最多 ${LITE_SITE_MAX_PAGES} 页，静态抓取不执行 JS；用于快速看站点级 5 条规则、重复标题、薄页和链接孤岛。渲染级全站/万页/增量/定时请用桌面端。</div></div></div>`;
    html += `<div class="ig-formrow"><label>起始 URL</label><input class="ig-input" style="flex:1;min-width:0" data-site-start value="${liteEsc(state.siteStartUrl)}" placeholder="${liteEsc(location.origin + '/')}"></div>`;
    html += `<div class="ig-formrow"><label>最多页面</label><select class="ig-input" data-site-max>${[10, 20, 30, 50].map((n) => `<option value="${n}"${Number(state.siteMaxPages) === n ? ' selected' : ''}>${n} 页</option>`).join('')}</select><span class="ig-muted">同源静态抓取 · 每页间隔约 40ms</span></div>`;
    html += '<div class="ig-btnrow">';
    if (!state.siteRunning) html += '<button class="ig-primary" data-act="site-start">开始站点扫描</button>';
    else html += `<button class="ig-btn" data-act="site-cancel" ${state.siteCancel ? 'disabled' : ''}>${state.siteCancel ? '正在取消…' : '取消扫描'}</button>`;
    html += '</div>';
    if (state.siteRunning && state.siteProgress) {
      const pr = state.siteProgress;
      const pct = pr.total ? Math.min(100, Math.round((Number(pr.done) || 0) / pr.total * 100)) : (pr.phase === 'done' ? 100 : 8);
      html += `<div class="ig-details"><div class="ig-sline"><strong class="ig-run">扫描中</strong><span class="ig-muted">${liteEsc(pr.phase === 'discover' ? (pr.message || '发现 sitemap…') : `已处理 ${pr.done}/${pr.total} 页`)}</span></div><div class="ig-progress"><i style="width:${pct}%"></i></div>${pr.url ? `<div class="ig-muted ig-url">当前：${liteEsc(pr.url)}</div>` : ''}</div>`;
    }
    if (state.siteError) html += `<div class="ig-error">${liteEsc(state.siteError)}</div>`;
    if (!sr) {
      if (!state.siteRunning) html += '<div class="ig-empty">还没有站点扫描结果。<br>输入当前站点的起始 URL，点「开始站点扫描」；结果会保存在本机浏览器。</div>';
      return html;
    }
    if (state.siteRunning) return html;
    const site = sr.siteEvaluation || {};
    const siteProblems = [...(site.issues || []), ...(site.passed || [])];
    html += `<div class="ig-kpis"><div class="ig-kpi"><b>${sr.okCount}/${sr.pageCount}</b><span>成功页面 / 总数</span></div><div class="ig-kpi"><b>${sr.avgScore == null ? '—' : liteEsc(sr.avgScore)}</b><span>页面平均分</span></div><div class="ig-kpi"><b>${liteEsc(sr.totalIssues)}</b><span>问题总数</span></div><div class="ig-kpi"><b>${site.evaluated || 0}/${site.total || 5}</b><span>站点级规则已评估</span></div></div>`;
    html += `<div class="ig-notice" style="background:#0f172a;border-color:#334155;color:#cbd5e1">来源：${sr.source === 'sitemap' ? 'sitemap' : '同站链接 BFS'} · sitemap URL ${sr.discovery.sitemapUrlCount || 0} 条 · 扫描时间 ${liteEsc(String(sr.scannedAt || '').replace('T', ' ').slice(0, 19))} · 耗时 ${Math.round((sr.durationMs || 0) / 100) / 10}s${sr.cancelled ? ' · 已提前取消' : ''}</div>`;
    html += `<div class="ig-sec-title">站点级规则（5 条）</div>`;
    html += siteProblems.length
      ? siteProblems.map((i) => `<div class="ig-rowitem"><span class="ig-id">${liteEsc(i.ruleId)}</span><span class="ig-grow">${liteEsc(i.name)} <span class="muted ${i.severity ? 'ig-fail' : 'ig-ok'}">· ${i.severity ? liteEsc(i.severity) + ' 未通过' : '通过'}</span></span></div>`).join('')
      : '<div class="ig-muted">没有站点级规则结果。</div>';
    if (site.notMeasured && site.notMeasured.length) html += `<div class="ig-hint">未测：${liteEsc(site.notMeasured.map((i) => i.ruleId).join('、'))}</div>`;
    html += `<div class="ig-sec-title">跨页高频问题</div>`;
    html += sr.topIssues && sr.topIssues.length
      ? `<div class="ig-table-wrap"><table class="ig-table"><thead><tr><th>规则</th><th>名称</th><th>严重</th><th>页数</th></tr></thead><tbody>${sr.topIssues.map((i) => `<tr><td class="num">${liteEsc(i.ruleId)}</td><td>${liteEsc(i.name)}</td><td class="num">${liteEsc(i.severity)}</td><td class="num">${i.count}</td></tr>`).join('')}</tbody></table></div>`
      : '<div class="ig-muted">没有跨页问题。</div>';
    html += `<div class="ig-sec-title">页面明细（${sr.pageCount}）</div>`;
    html += `<div class="ig-table-wrap"><table class="ig-table"><thead><tr><th>#</th><th>URL</th><th>状态</th><th>评分</th><th>问题</th><th>深度</th></tr></thead><tbody>${(sr.pages || []).map((pg, idx) => `<tr><td class="num">${idx + 1}</td><td class="ig-url">${liteEsc(pg.url)}</td><td class="num ${pg.ok ? 'ig-ok' : 'ig-fail'}">${liteEsc(pg.ok ? pg.status : (pg.error || pg.status || '失败'))}</td><td class="num">${pg.ok ? liteEsc(pg.score + '（' + pg.grade + '）') : '—'}</td><td class="num">${pg.ok ? pg.issues : '—'}</td><td class="num">${pg.depth == null ? '—' : pg.depth}</td></tr>`).join('')}</tbody></table></div>`;
    html += '<div class="ig-btnrow"><button class="ig-btn" data-act="export-site" data-format="html">下载 HTML 报告</button><button class="ig-btn" data-act="export-site" data-format="md">下载 Markdown</button><button class="ig-btn" data-act="export-site" data-format="json">下载 JSON</button><button class="ig-btn" data-act="export-site" data-format="pdf">打印 / PDF</button></div>';
    html += `<div class="ig-hint">限制：${liteEsc((sr.limitations || []).join(' '))}</div>`;
    return html;
  }

  async function startSiteScan() {
    if (state.siteRunning) return;
    const start = liteNormalizeHttpUrl(state.siteStartUrl || (location.origin + '/'), location.href);
    if (!start) { state.siteError = '起始 URL 不合法'; render(); return; }
    try {
      if (new URL(start).origin !== location.origin) throw new Error('仅支持当前页面同源站点（' + location.origin + '）');
    } catch (e) {
      state.siteError = (e && e.message) ? e.message : String(e); render(); return;
    }
    state.siteRunning = true; state.siteCancel = false; state.siteError = '';
    state.siteProgress = { phase: 'discover', done: 0, total: 0, message: '读取 robots / sitemap…' };
    const siteStartedAt = Date.now();
    const siteStartedIso = new Date(siteStartedAt).toISOString();
    liteTrackEvent('site.started', { kind: 'site', maxPages: state.siteMaxPages });
    render();
    let siteOk = false;
    let siteReportResult = null;
    let siteCancelled = false;
    try {
      const report = await liteRunSiteScan(
        { startUrl: start, maxPages: state.siteMaxPages, overrides: state.overrides },
        {
          onProgress: (p) => { state.siteProgress = p; if (state.panel && state.view === 'site') scheduleSiteRender(); },
          shouldCancel: () => state.siteCancel === true,
        }
      );
      state.siteReport = report;
      siteReportResult = report;
      siteOk = true;
      liteSaveSiteReport(report);
    } catch (e) {
      siteCancelled = state.siteCancel === true;
      state.siteError = '站点扫描失败：' + ((e && e.message) ? e.message : String(e));
      liteTrackSiteSummary(null, siteStartedIso, Date.now() - siteStartedAt, false);
    } finally {
      if (siteOk) liteTrackSiteSummary(siteReportResult, siteStartedIso, Date.now() - siteStartedAt, true);
      if (siteCancelled) liteTrackEvent('site.cancelled', { kind: 'site', maxPages: state.siteMaxPages });
      state.siteRunning = false; state.siteCancel = false; state.siteProgress = null;
      if (state.panel && state.view === 'site') render();
    }
  }

  function renderHistoryView() {
    const hist = state.historyData || liteLoadHistory();
    state.historyData = hist;
    const entries = Object.entries(hist).map(([url, snaps]) => ({ url, snaps, latest: snaps[snaps.length - 1] }))
      .sort((a, b) => String(b.latest.scannedAt || '').localeCompare(String(a.latest.scannedAt || '')));
    const totalSnaps = entries.reduce((n, e) => n + e.snaps.length, 0);
    let html = `<div class="ig-viewhead"><div><h4>历史快照</h4><div class="ig-muted">本机保存最近 ${LITE_HISTORY_URLS} 个 URL、每个 URL 最近 ${LITE_HISTORY_SNAPSHOTS} 次快照；单页、批量与定时复检都会写入。</div></div></div>`;
    html += `<div class="ig-kpis"><div class="ig-kpi"><b>${entries.length}</b><span>已记录 URL</span></div><div class="ig-kpi"><b>${totalSnaps}</b><span>快照总数</span></div><div class="ig-kpi"><b>${LITE_HISTORY_SNAPSHOTS}</b><span>每个 URL 保留</span></div><div class="ig-kpi"><b>${LITE_HISTORY_URLS}</b><span>URL 上限</span></div></div>`;
    html += `<div class="ig-btnrow"><input class="ig-search" data-search-history placeholder="搜索 URL…"><button class="ig-btn" data-act="export-history">导出历史 JSON</button><button class="ig-btn" data-act="clear-history" ${entries.length ? '' : 'disabled'}>清空历史</button></div>`;
    if (!entries.length) {
      html += '<div class="ig-empty">还没有历史记录。<br>扫描当前页、跑一次批量或站点扫描后，这里会出现分数趋势和修复/新增问题对比。</div>';
      return html;
    }
    html += entries.map(({ url, snaps, latest }) => {
      const trend = snaps.map((s) => s.score).join(' → ');
      const rows = snaps.map((s, idx) => {
        const prev = idx > 0 ? snaps[idx - 1] : null;
        const fixed = prev ? (prev.issueIds || []).filter((id) => !(s.issueIds || []).includes(id)).length : null;
        const added = prev ? (s.issueIds || []).filter((id) => !(prev.issueIds || []).includes(id)).length : null;
        return `<tr><td class="num">${liteEsc(String(s.scannedAt || '').replace('T', ' ').slice(0, 19))}</td><td class="num">${liteEsc(s.score)}（${liteEsc(s.grade)}）</td><td class="num">${liteEsc(s.issues == null ? (s.issueIds || []).length : s.issues)}</td><td class="num">${fixed == null ? '—' : fixed + ' / ' + added}</td></tr>`;
      }).join('');
      return `<details class="ig-details" data-history-item data-search="${liteEsc(String(url).toLowerCase())}"><summary><span class="ig-url">${liteEsc(url)}</span> <span class="muted">· ${liteEsc(latest.score)} 分 ${liteEsc(latest.grade)} 级 · ${snaps.length} 次快照</span></summary><div class="ig-muted" style="margin-top:4px">最近：${liteEsc(String(latest.scannedAt || '').replace('T', ' ').slice(0, 19))} · 问题 ${liteEsc(latest.issues == null ? (latest.issueIds || []).length : latest.issues)} · 趋势 ${liteEsc(trend)}</div><div class="ig-table-wrap"><table class="ig-table"><thead><tr><th>时间</th><th>评分</th><th>问题数</th><th>修复 / 新增</th></tr></thead><tbody>${rows}</tbody></table></div></details>`;
    }).join('');
    return html;
  }

  function renderScheduleView() {
    const list = liteLoadSchedules();
    const urlVal = state.scheduleUrl || liteCleanUrl(location.href);
    let html = `<div class="ig-viewhead"><div><h4>浏览器内定时复检</h4><div class="ig-muted">浏览器打开期间生效：到点后在后台标签页复检单个 URL 并写入历史，结果通过通知提醒；关闭浏览器后不执行。</div></div></div>`;
    html += `<div class="ig-notice" style="background:#0f172a;border-color:#334155;color:#cbd5e1">免费轻量边界：最多 ${LITE_SCHEDULES_MAX} 个任务 · 最短 ${LITE_SCHEDULE_MIN_MINUTES} 分钟 · 仅单页复检；浏览器关闭后不执行。需要全天候运行请迁移到 Web 云端监控。</div>`;
    html += `<div class="ig-report-card" style="margin-bottom:8px"><h4>云端定时监控（不依赖浏览器）</h4><p style="margin:0 0 7px">Web 版支持每 6 小时 / 每天 / 每周自动巡检、失败重试与评分回退告警，按账号保存在云端，关闭浏览器也会运行。</p><div class="ig-btnrow" style="margin:0"><button class="ig-btn primary" data-act="schedule-cloud">迁移到 Web 监控</button><button class="ig-btn" data-act="web-open" data-target="monitors">打开云端监控</button></div></div>`;
    html += `<div class="ig-formrow"><label>URL</label><input class="ig-input" style="flex:1;min-width:0" data-sched-url value="${liteEsc(urlVal)}" placeholder="https://example.com/page"></div>`;
    html += `<div class="ig-formrow"><label>间隔</label><select class="ig-input" data-sched-interval>${[[60, '每 60 分钟'], [240, '每 4 小时'], [720, '每 12 小时'], [1440, '每天']].map(([m, label]) => `<option value="${m}"${Number(state.scheduleInterval || 60) === m ? ' selected' : ''}>${label}</option>`).join('')}</select><button class="ig-primary" data-act="schedule-add">添加任务</button></div>`;
    if (state.scheduleMsg) html += `<div class="${state.scheduleOk ? 'ig-notice' : 'ig-error'}" style="${state.scheduleOk ? 'background:#0f2a24;border-color:#047857;color:#a7f3d0' : ''}">${liteEsc(state.scheduleMsg)}</div>`;
    if (!list.length) {
      html += '<div class="ig-empty">还没有定时任务。<br>填当前页面或站点内任一 URL，选择间隔后添加；浏览器保持打开时到点自动复检。</div>';
      return html;
    }
    html += list.map((s) => {
      const lr = s.lastResult;
      const resText = lr ? (lr.ok ? `上次 ${lr.score} 分（${lr.grade} 级）· ${lr.issues} 个问题` : `上次失败：${liteEsc(lr.error || '未知错误')}`) : '尚未运行';
      const lastAtRaw = s.lastRunAt || s.lastFinishedAt || (lr && lr.scannedAt) || '';
      const lastRun = lastAtRaw ? '上次运行：' + String(lastAtRaw).replace('T', ' ').slice(0, 19) + ' · ' : '';
      return `<div class="ig-details"><div class="ig-sline"><span class="ig-url">${liteEsc(s.url)}</span><span class="ig-tag ${s.enabled === false ? 'ig-tag-emp' : 'ig-tag-std'}">${s.enabled === false ? '已停用' : '每 ' + s.intervalMinutes + ' 分钟'}</span></div><div class="ig-muted" style="margin-top:4px">${lastRun}${resText}${s.lastRunError ? ' · 触发失败：' + liteEsc(s.lastRunError) : ''}</div><div class="ig-btnrow"><button class="ig-btn" data-act="schedule-run-now" data-id="${liteEsc(s.id)}">立即运行</button><button class="ig-btn" data-act="schedule-toggle" data-id="${liteEsc(s.id)}">${s.enabled === false ? '启用' : '停用'}</button><button class="ig-btn" data-act="schedule-delete" data-id="${liteEsc(s.id)}">删除</button></div></div>`;
    }).join('');
    return html;
  }

  function buildBackupCard() {
    return `<div class="ig-report-card" style="margin-bottom:8px">
      <h4>配置与历史备份</h4>
      <p style="margin:0 0 7px">导出/导入 46 项阈值的自定义覆盖、多快照历史与浏览器内定时任务；不含授权码。导入会覆盖本机对应配置。</p>
      <div class="ig-btnrow" style="margin:0"><button class="ig-btn" data-act="export-backup">导出备份 JSON</button><button class="ig-btn" data-act="import-backup">导入备份</button></div>
      ${state.backupMsg ? `<div class="${state.backupOk ? 'ig-notice' : 'ig-error'}" style="margin:8px 0 0;${state.backupOk ? 'background:#0f2a24;border-color:#047857;color:#a7f3d0' : ''}">${liteEsc(state.backupMsg)}</div>` : ''}
    </div>`;
  }

  function buildLimitsCard() {
    return `<div class="ig-report-card" style="margin-bottom:8px">
      <h4>免费轻量版能力边界</h4>
      <ul class="ig-fix" style="margin:4px 0 0;color:#cbd5e1">
        <li>单页体检：66 条规则完整（含 G-DIR）</li>
        <li>批量：最多 ${LITE_BATCH_MAX} 个 URL，标签页顺序扫描</li>
        <li>站点：同源静态抓取最多 ${LITE_SITE_MAX_PAGES} 页，不执行 JS，含 5 条站点级规则</li>
        <li>历史：最近 ${LITE_HISTORY_URLS} 个 URL × ${LITE_HISTORY_SNAPSHOTS} 次快照</li>
        <li>定时：最多 ${LITE_SCHEDULES_MAX} 个单页任务，最短 ${LITE_SCHEDULE_MIN_MINUTES} 分钟，仅浏览器打开时生效</li>
        <li>报告：HTML / Markdown / JSON，PDF 通过浏览器打印</li>
        <li>万页级整站扫描、云端常驻定时、失败重试与告警、团队协作在 Web 工作台提供（无需安装客户端）</li>
      </ul>
      <div class="ig-btnrow" style="margin:8px 0 0"><button class="ig-btn" data-act="upgrade-web">查看 Web 版 Pro / Team</button><button class="ig-btn" data-act="web-open" data-target="account">登录 Web 保存历史</button></div>
    </div>`;
  }

  function renderSummary() {
    const r = state.report;
    const dimNames = { runtime: '运行时', perfNet: '性能网络', indexable: '索引', stability: '稳定性' };
    const dims = r.byDimension ? Object.entries(r.byDimension).filter(([, v]) => v != null).map(([k, v]) => `<span class="ig-dim">${liteEsc(dimNames[k] || k)} ${liteEsc(v)}</span>`).join('') : '';
    const diff = r.thresholdDiff || [];
    const mod = diff.length ? `<button class="ig-btn" data-act="set-tab" data-tab="thresholds" style="padding:1px 6px;font-size:10.5px">已调整 ${diff.length} 项阈值</button> <span class="ig-muted">默认口径 ${liteEsc(r.scoreDefault)} 分（${liteEsc(r.gradeDefault)} 级）</span>` : '<span class="ig-muted">使用默认阈值 · 可到「阈值」页调整</span>';
    const delta = currentDelta();
    let deltaHtml = '';
    if (delta) {
      const sign = delta.scoreDelta > 0 ? '+' : '';
      deltaHtml = `<div class="ig-notice" style="margin:8px 0 0;background:#0f2a24;border-color:#047857;color:#a7f3d0">同一 URL 上次扫描：${liteEsc(delta.prev.score)} 分 → ${liteEsc(r.score)} 分（${sign}${delta.scoreDelta}） · 已修复 ${delta.fixed.length} 项 · 新增 ${delta.added.length} 项</div>`;
    }
    const gdirChecks = r.admission && r.admission.checks ? r.admission.checks : [];
    const gdirHtml = gdirChecks.length ? `<details class="ig-details" style="margin-top:6px"><summary class="ig-muted" style="cursor:pointer">查看 G-DIR 逐项（${gdirChecks.length} 项）▾</summary><table class="ig-gdir-table"><tr><th>检查项</th><th>结果</th><th>说明</th></tr>${gdirChecks.map((c) => `<tr><td>${liteEsc(c.id)} ${liteEsc(c.name)}</td><td>${gitGdirClass(c.status)}${liteEsc(gdirLabel(c.status))}</span></td><td>${liteEsc(c.note || '')}</td></tr>`).join('')}</table></details>` : '';
    const webTools = `<div class="ig-webtools"><span class="ig-muted">Web 工作台（无需安装客户端）：</span><button class="ig-btn" data-act="web-open" data-target="scan">完整报告 / 重新扫描</button><button class="ig-btn" data-act="web-open" data-target="site">整站扫描</button><button class="ig-btn" data-act="web-open" data-target="monitors">云端监控</button><button class="ig-btn" data-act="copy-share-summary">复制分享摘要</button>${state.shareMsg ? `<span class="ig-muted">${liteEsc(state.shareMsg)}</span>` : ''}</div>`;
    const csat = `<div class="ig-feedback" style="margin-top:8px;display:flex;gap:6px;flex-wrap:wrap;align-items:center"><span class="ig-muted">这次体检有帮助吗？</span><button class="ig-btn" data-act="csat" data-verdict="helpful" ${state.csatVote === 'helpful' ? 'disabled' : ''}>${state.csatVote === 'helpful' ? '✓ ' : ''}有帮助</button><button class="ig-btn" data-act="csat" data-verdict="not_helpful" ${state.csatVote === 'not_helpful' ? 'disabled' : ''}>${state.csatVote === 'not_helpful' ? '✓ ' : ''}没帮助</button>${state.csatVote ? '<span class="ig-muted">已记录，感谢反馈</span>' : ''}</div>`;
    return `<div class="ig-summary">
      <div class="ig-scorebox"><div class="ig-score">${liteEsc(r.score)}</div><span class="ig-grade ig-g-${liteEsc(r.grade)}">${liteEsc(r.grade)} 级</span></div>
      <div>
        <div class="ig-sline"><span class="ig-verdict ig-v-${liteEsc(r.admission ? r.admission.verdict : '')}">G-DIR：${liteEsc(r.admission ? r.admission.verdict : '')}${r.vetoed ? ' · P0 一票否决' : ''}</span><span class="ig-muted">已评估 ${r.counts.evaluated}/${r.counts.totalRules}（${r.coveragePct}%）</span></div>
        <div class="ig-dims">${dims}</div>
        <div class="ig-muted">问题 ${r.issues.length} · 通过 ${r.counts.passed} · 未测 ${r.counts.notMeasured}</div>
        <div class="ig-muted" style="margin-top:4px">${mod}</div>
      </div>
      ${gdirHtml ? `<div style="grid-column:1 / -1">${gdirHtml}</div>` : ''}
      ${deltaHtml ? `<div style="grid-column:1 / -1">${deltaHtml}</div>` : ''}
      <div style="grid-column:1 / -1">${webTools}${csat}</div>
    </div>`;
  }

  function gitGdirClass(status) {
    if (status === 'pass') return '<span class="ig-gpass">';
    if (status === 'reject') return '<span class="ig-greject">';
    if (status === 'review' || status === 'unmeasured') return '<span class="ig-greview">';
    return '<span class="ig-muted">';
  }

  function renderTabs() {
    const r = state.report;
    const tabs = [
      ['issues', `问题 ${r.issues.length}`],
      ['passed', `通过 ${r.passed ? r.passed.length : r.counts.passed}`],
      ['unmeasured', `未测 ${r.notMeasured.length}`],
      ['thresholds', `阈值 ${Object.keys(__THRESHOLDS__.items).length}`],
      ['report', '报告'],
      ['settings', '设置'],
    ];
    return tabs.map(([id, label]) => `<button class="ig-tab${state.tab === id ? ' active' : ''}" data-act="set-tab" data-tab="${id}">${liteEsc(label)}</button>`).join('');
  }

  function renderTabContent() {
    if (state.tab === 'passed') return renderPassed();
    if (state.tab === 'unmeasured') return renderUnmeasured();
    if (state.tab === 'thresholds') return renderThresholds();
    if (state.tab === 'report') return renderReportTab();
    if (state.tab === 'settings') return renderSettings();
    return renderIssues();
  }

  function renderIssue(i) {
    const ev = i.evidence || { metrics: [], thresholds: [], fix: [] };
    const metrics = ev.metrics && ev.metrics.length ? `<ul class="ig-kv">${ev.metrics.map((m) => `<li>${liteEsc(liteFieldLabel(m.path))}：<strong>${liteEsc(liteFmt(m.value))}</strong> <code>${liteEsc(m.path)}</code></li>`).join('')}</ul>` : '<div class="ig-muted">按判定表达式直接评估，无额外指标。</div>';
    const ths = ev.thresholds && ev.thresholds.length ? `<table class="ig-ev-table"><tr><th>阈值项</th><th>当前值</th><th>默认值</th></tr>${ev.thresholds.map((t) => `<tr><td>${liteEsc(t.label)}<br><code>${liteEsc(t.key)}</code></td><td>${liteEsc(liteFmt(t.used))} ${liteEsc(t.unit)}${t.def !== t.used ? ' <span class="ig-tag ig-tag-mod">已调整</span>' : ''}</td><td>${liteEsc(liteFmt(t.def))} ${liteEsc(t.unit)}</td></tr>`).join('')}</table>` : '';
    const fix = ev.fix && ev.fix.length ? `<ol class="ig-fix">${ev.fix.map((x) => `<li>${liteEsc(x)}</li>`).join('')}</ol>` : '<div class="ig-muted">请按判定条件修复对应页面字段。</div>';
    const fb = state.feedbackByRule && state.feedbackByRule[i.ruleId];
    const fbNote = state.feedbackNotes && state.feedbackNotes[i.ruleId] || '';
    const feedbackRow = `<div class="ig-feedback" style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;margin-top:10px"><span class="ig-muted" style="font-size:11px">这条问题：</span>${[['false_positive', '误报'], ['ignored', '忽略'], ['fixed', '已修复']].map(([v, label]) => `<button class="ig-btn" data-act="issue-feedback" data-rule="${liteEsc(i.ruleId)}" data-verdict="${v}" ${fb === v ? 'disabled' : ''}>${fb === v ? '✓ ' : ''}${label}</button>`).join('')}<textarea class="ig-input ig-fb-note" data-feedback-note="${liteEsc(i.ruleId)}" maxlength="300" placeholder="补充说明（可选，随反馈一起提交，最多 300 字）">${liteEsc(fbNote)}</textarea>${state.feedbackMsg ? `<div class="ig-muted" style="width:100%">${liteEsc(state.feedbackMsg)}</div>` : ''}</div>`;
    return `<details class="ig-issue" open><summary><span class="ig-sev ig-sev-${liteEsc(i.severity)}">${liteEsc(i.severity)}</span><div><div class="ig-issue-title">${liteEsc(i.name)}${i.pilot ? '<span class="ig-pilot">试点·只警告</span>' : ''}</div><div><span class="ig-id">${liteEsc(i.ruleId)}</span> <span class="ig-muted">· ${liteEsc(i.layer)} · 影响 ${liteEsc(i.impact)}/10 · 修复成本 ${liteEsc(i.effort)}/3</span></div></div></summary>
      <div class="ig-issue-body">
        <div class="ig-sec-title">实测值</div>${metrics}
        <div class="ig-sec-title">判定条件</div><code class="ig-code">${liteEsc(i.when)}</code>${ths}
        <div class="ig-sec-title">修复建议</div>${fix}
        <div class="ig-sec-title">复测方法</div><div class="ig-verify">${liteEsc(i.verify || '修复后重新扫描，确认该规则通过。')}</div>
        ${feedbackRow}
      </div></details>`;
  }

  function renderIssues() {
    const r = state.report;
    if (!r.issues.length) return '<div class="ig-notice" style="background:#0f2a24;border-color:#047857;color:#a7f3d0">没有发现问题项。可以查看「通过」了解已检查的规则。</div>';
    const counts = { all: r.issues.length, P0: 0, P1: 0, P2: 0, P3: 0 };
    for (const i of r.issues) if (counts[i.severity] != null) counts[i.severity] += 1;
    const filters = '<div class="ig-filters">' + ['all', 'P0', 'P1', 'P2', 'P3'].map((s) => `<button class="ig-chip${state.severityFilter === s ? ' active' : ''}" data-act="filter-sev" data-sev="${s}">${s === 'all' ? '全部' : s} ${counts[s] || 0}</button>`).join('') + '</div>';
    const tools = `<div class="ig-issue-tools"><input class="ig-search" data-search-issues placeholder="搜索规则 / 名称 / 实测值…" value="${liteEsc(state.issueSearch || '')}"><select class="ig-input" data-sort-issues>${[['default', '默认顺序'], ['severity', '按严重级别'], ['impact', '按影响分'], ['rule', '按规则编号']].map(([v, label]) => `<option value="${v}"${state.issueSort === v ? ' selected' : ''}>${label}</option>`).join('')}</select></div>`;
    return filters + tools + `<div id="ig-issue-list">${renderIssueList()}</div>`;
  }

  function renderIssueList() {
    const r = state.report;
    if (!r || !r.issues.length) return '<div class="ig-muted">没有发现问题项。</div>';
    const q = String(state.issueSearch || '').trim().toLowerCase();
    let list = r.issues.slice();
    if (state.severityFilter && state.severityFilter !== 'all') list = list.filter((i) => i.severity === state.severityFilter);
    if (q) {
      list = list.filter((i) => [i.ruleId, i.name, i.when, i.actual, i.expected, i.severity].filter(Boolean).join(' ').toLowerCase().includes(q));
    }
    const sevRank = { P0: 0, P1: 1, P2: 2, P3: 3 };
    if (state.issueSort === 'severity') list.sort((a, b) => (sevRank[a.severity] ?? 9) - (sevRank[b.severity] ?? 9));
    else if (state.issueSort === 'impact') list.sort((a, b) => (Number(b.impact) || 0) - (Number(a.impact) || 0));
    else if (state.issueSort === 'rule') list.sort((a, b) => String(a.ruleId).localeCompare(String(b.ruleId)));
    if (!list.length) return '<div class="ig-muted">没有匹配当前筛选/搜索条件的问题项。</div>';
    return list.map((i) => renderIssue(i)).join('');
  }

  function updateIssueListDom() {
    const el = state.panel && state.panel.querySelector('#ig-issue-list');
    if (el) el.innerHTML = renderIssueList();
  }

  function renderPassed() {
    const r = state.report;
    const list = r.passed || [];
    if (!list.length) return '<div class="ig-muted">没有已通过项。</div>';
    return `<div class="ig-notice">已评估且通过的规则 ${list.length} 条；每条都参与了评分或明确判定。</div>` + list.map((p) => `<div class="ig-rowitem"><span class="ig-id">${liteEsc(p.ruleId)}</span><span class="ig-grow">${liteEsc(p.name)} <span class="ig-muted">· ${liteEsc(p.layer)}${p.pilot ? ' · 试点' : ''}</span></span></div>`).join('');
  }

  function renderUnmeasured() {
    const r = state.report;
    if (!r.notMeasured.length) return '<div class="ig-notice">所有规则都已评估，没有未测项。</div>';
    return `<div class="ig-notice">未测项不计入分数和失败；可能是 Lite 单页口径不包含，也可能当前页面缺少探测数据。</div>` + r.notMeasured.map((u) => `<div class="ig-rowitem"><span class="ig-id">${liteEsc(u.ruleId)}</span><span class="ig-grow">${liteEsc(u.name || '')} <span class="ig-muted">· ${liteEsc(liteNotMeasuredReason(u))}</span></span></div>`).join('');
  }

  function thresholdGroups() {
    const items = __THRESHOLDS__.items;
    const groups = [
      ['SEO 与内容', (k) => k.startsWith('seo.')],
      ['网络与性能', (k) => k.startsWith('net.') || k.startsWith('perf.')],
      ['运行时', (k) => k.startsWith('run.')],
      ['G-DIR 准入', (k) => k.startsWith('gdir.')],
      ['扫描与批量参数', (k) => k.startsWith('scan.')],
    ];
    return groups.map(([title, test]) => [title, Object.keys(items).filter((k) => test(k) && items[k])]);
  }

  function renderThresholds() {
    const bt = buildThresholds(__THRESHOLDS__, state.overrides);
    state.overrides = bt.overrides || {};
    const modCount = (bt.diff || []).length;
    let html = `<div class="ig-notice">修改后立即用当前页指标重算，不会重新抓取页面；配置仅保存在本机浏览器。</div>`;
    if (state.thresholdError) html += `<div class="ig-error">${liteEsc(state.thresholdError)}</div>`;
    html += `<div class="ig-th-toolbar"><input class="ig-search" data-search-thresholds placeholder="搜索阈值名称 / key…" value="${liteEsc(state.thresholdSearch)}"><button class="ig-btn" data-act="reset-all-thresholds" ${modCount ? '' : 'disabled'}>全部恢复默认 (${modCount})</button><button class="ig-btn" data-act="export-thresholds">导出</button><button class="ig-btn" data-act="import-thresholds">导入</button></div>`;
    for (const [title, keys] of thresholdGroups()) {
      if (!keys.length) continue;
      html += `<div class="ig-th-group">${liteEsc(title)}（${keys.length}）</div>`;
      for (const key of keys) {
        const item = __THRESHOLDS__.items[key];
        const used = bt.values[key];
        const modified = used !== item.default;
        const search = `${key} ${item.label || ''} ${item.note || ''}`.toLowerCase();
        let control = '';
        if (item.type === 'boolean') {
          control = `<select class="ig-input" data-th-key="${liteEsc(key)}" data-th-type="boolean"><option value="true"${used === true ? ' selected' : ''}>是 / true</option><option value="false"${used === false ? ' selected' : ''}>否 / false</option></select>`;
        } else if (item.enum) {
          control = `<select class="ig-input" data-th-key="${liteEsc(key)}" data-th-type="enum">${item.enum.map((v) => `<option value="${liteEsc(v)}"${used === v ? ' selected' : ''}>${liteEsc(v)}</option>`).join('')}</select>`;
        } else {
          control = `<input class="ig-input" type="number" step="any" value="${liteEsc(used)}"${item.min !== undefined ? ` min="${liteEsc(item.min)}"` : ''}${item.max !== undefined ? ` max="${liteEsc(item.max)}"` : ''} data-th-key="${liteEsc(key)}" data-th-type="number">`;
        }
        const grade = item.grade === 'standard' ? '<span class="ig-tag ig-tag-std">标准</span>' : '<span class="ig-tag ig-tag-emp">经验值</span>';
        const range = item.min !== undefined || item.max !== undefined ? `范围 ${item.min !== undefined ? item.min : '—'}–${item.max !== undefined ? item.max : '—'}` : '';
        html += `<div class="ig-th-item" data-search="${liteEsc(search)}"><div class="ig-th-head"><div class="ig-th-label">${liteEsc(item.label || key)}${grade}${modified ? '<span class="ig-tag ig-tag-mod">已修改</span>' : ''}</div></div><div class="ig-th-note">${liteEsc(key)} · 默认 ${liteEsc(liteFmt(item.default))}${item.unit ? ' ' + liteEsc(item.unit) : ''}${range ? ' · ' + liteEsc(range) : ''}${item.note ? ' · ' + liteEsc(item.note) : ''}</div><div class="ig-th-controls">${control}<button class="ig-btn" data-act="reset-threshold" data-key="${liteEsc(key)}" ${modified ? '' : 'disabled'}>恢复默认</button></div></div>`;
      }
    }
    return html;
  }

  function renderReportTab() {
    return `<div class="ig-report-actions">
      <div class="ig-report-card"><h4>HTML 报告</h4><p>单文件、自包含样式，可直接打开打印成 PDF 或发给同事。</p><button class="ig-btn primary" data-act="export-report" data-format="html">下载 HTML 报告</button></div>
      <div class="ig-report-card"><h4>Markdown 报告</h4><p>适合贴到 issue、文档、博客或社区回复。</p><button class="ig-btn primary" data-act="export-report" data-format="md">下载 Markdown 报告</button></div>
      <div class="ig-report-card"><h4>JSON 数据</h4><p>完整结构化报告，包含规则、证据、阈值和 G-DIR 明细。</p><button class="ig-btn primary" data-act="export-report" data-format="json">下载 JSON 报告</button></div>
      <div class="ig-report-card"><h4>打印 / 另存 PDF</h4><p>打开本地 HTML 报告的打印窗口，由浏览器另存为 PDF；不含桌面端的品牌模板与直接 PDF 文件导出。</p><button class="ig-btn primary" data-act="export-report" data-format="pdf">打印 / 另存 PDF</button></div>
      <div class="ig-report-card"><h4>Web 工作台（无需安装客户端）</h4><p>把当前页面交给云端再体检并生成可分享链接，或直接发起整站扫描 / 云端定时监控；Web 端支持免费单页与 Pro 万页级整站扫描。</p><div class="ig-btnrow" style="margin:6px 0 0"><button class="ig-btn" data-act="web-open" data-target="scan">打开 Web 完整报告</button><button class="ig-btn" data-act="web-open" data-target="site">打开整站扫描</button><button class="ig-btn" data-act="web-open" data-target="history">Web 历史</button></div></div>
    </div>`;
  }

  function buildClaimCard() {
    const inst = liteStoreGet(LITE_STORE_KEYS.installation, null);
    const shortId = inst && inst.installationId ? String(inst.installationId).replace(/^inst_/, '').slice(0, 8) : '';
    return `<div class="ig-report-card" style="margin-bottom:8px">
      <h4>关联 Web 账号（保留历史与报告）</h4>
      <p style="margin:0 0 7px">把本机安装标识关联到你的 Web 账号后，已有扫描摘要与之后的记录都会汇总到账号下。认领链接只包含本机匿名安装令牌，请勿转发给别人。</p>
      <div class="ig-btnrow" style="margin:0"><button class="ig-btn" data-act="claim-copy">复制认领链接</button><button class="ig-btn" data-act="web-open" data-target="account">打开 Web 账号页</button>${shortId ? `<span class="ig-muted">本机安装：${liteEsc(shortId)}…</span>` : ''}</div>
      ${state.claimMsg ? `<div class="${state.claimOk ? 'ig-notice' : 'ig-error'}" style="margin:8px 0 0;${state.claimOk ? 'background:#0f2a24;border-color:#047857;color:#a7f3d0' : ''}">${liteEsc(state.claimMsg)}</div>` : ''}
    </div>`;
  }

  function renderSettings() {
    const licenseCard = LITE_COMMERCIAL_UI ? buildLicenseCard() : '';
    return `${licenseCard}${buildClaimCard()}${buildBackupCard()}${buildLimitsCard()}${buildTelemetryCard()}`;
  }

  function buildLicenseCard() {
    const lic = state.license || liteDefaultLicense();
    const active = lic.plan && lic.plan !== 'free';
    const planName = lic.planName || litePlanLabel(lic.plan);
    const expiresText = lic.expiresAt ? String(lic.expiresAt).slice(0, 10) : '长期有效';
    const keyMask = lic.key ? `${lic.key.slice(0, 8)}…${lic.key.slice(-4)}` : '';
    const licenseMsg = state.licenseMsg ? `<div class="${state.licenseOk ? 'ig-notice' : 'ig-error'}" style="margin-top:8px">${liteEsc(state.licenseMsg)}</div>` : '';
    return `<div class="ig-report-card" style="margin-bottom:8px">
      <h4>许可证 / Plan</h4>
      <p style="margin:0 0 6px">当前套餐：<strong>${liteEsc(planName)}</strong>${active ? ` · 到期：${liteEsc(expiresText)}${keyMask ? ` · 本机授权码 ${liteEsc(keyMask)}` : ''}` : ' · 单页本地体检永久免费'}</p>
      <p class="ig-muted" style="margin:0 0 8px">${active ? '授权码仅保存在本机浏览器；Pro / Team / Enterprise 的批量、站点级和团队能力将在对应版本中逐步开放。' : 'Free / Community 保持单页体检完整可用；Pro / Team / Enterprise 授权码可在这里激活，面向批量、站点级与团队能力。'}</p>
      <div class="ig-formrow" style="align-items:stretch;gap:6px;flex-wrap:wrap">
        <label style="min-width:120px;flex:0 0 auto">授权码 / License key</label>
        <input class="ig-input" data-license-key placeholder="${active ? '已激活；输入新授权码可切换' : 'IG1-XXXX-XXXX-XXXX-XXXX-XXXX-XXXX'}" autocomplete="off" spellcheck="false" style="min-width:180px;flex:1">
      </div>
      <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center">
        <button class="ig-btn primary" data-act="activate-license" ${state.licenseBusy ? 'disabled' : ''}>${state.licenseBusy ? '验证中…' : '激活 / 更新授权'}</button>
        ${active ? '<button class="ig-btn" data-act="clear-license">解除本机授权</button>' : ''}
        <a class="ig-btn" href="${LITE_PRICING_URL}" target="_blank" rel="noopener" style="text-decoration:none;display:inline-block">查看套餐 / Pricing</a>
      </div>
      ${licenseMsg}
      <p class="ig-muted" style="margin:8px 0 0">激活时仅将授权码发送到 IndexGuard 许可证服务校验，不发送页面内容、URL 或浏览历史。</p>
    </div>`;
  }

  function buildTelemetryCard() {
    return `<div class="ig-notice" style="background:#0f172a;border-color:#334155;color:#e2e8f0">
      <div><div style="font-weight:700;color:#f1f5f9">行为数据与扫描摘要（默认上传，无开关）</div><div class="ig-muted" style="margin-top:3px">IndexGuard Lite 默认上传匿名行为事件、扫描摘要和报告导出元数据，用于产品分析和行业基准；不上传报告内容。没有关闭开关，安装后即自动采集。</div></div>
    </div>
    <div class="ig-report-card" style="margin-top:8px">
      <h4>默认会上报什么</h4>
      <ul class="ig-fix" style="margin:4px 0 8px">
        <li>匿名安装标识、会话标识、脚本版本、规则库版本、语言、平台、时区</li>
        <li>行为事件：打开面板、切换视图 / 标签、开始 / 完成 / 失败扫描、阈值调整、导出报告、历史 / 批量 / 站点 / 定时 / 备份操作、误报 / 忽略 / 已修复反馈</li>
        <li>扫描摘要：站点 URL（去掉 query 和 hash）、页面类型、评分 / 等级 / 准入结论、问题 / 通过 / 未测数量、P0–P3 分布、规则命中列表与次数、耗时、页面数 / 成功 / 失败 / 跳过、错误类型、是否使用 sitemap、最大爬取深度</li>
        <li>报告导出元数据：格式、文件名、大小、页数、关联扫描 ID</li>
      </ul>
      <h4>不会上传什么</h4>
      <p style="margin:0 0 6px">不上传报告正文（HTML / Markdown / JSON / PDF 内容）、页面 URL 的 query 参数与 hash、页面 HTML / DOM / 截图、完整 findings / evidence 明细、账号密码或登录凭证。服务端只保存行为事件、扫描摘要、报告导出元数据和反馈，不保存报告内容。</p>
      <p class="ig-muted" style="margin:0">当前状态：<strong>默认开启（无关闭开关）</strong>。上传失败时事件会在本机队列中保留并自动重试。</p>
    </div>`;
  }

  function liteLicenseShouldRefresh(lic) {
    if (!lic || !lic.key || !lic.plan || lic.plan === 'free') return false;
    const verifiedAt = Date.parse(lic.verifiedAt || '');
    return !Number.isFinite(verifiedAt) || (Date.now() - verifiedAt) > 24 * 60 * 60 * 1000;
  }

  async function refreshLicenseIfNeeded() {
    const lic = state.license;
    if (!liteLicenseShouldRefresh(lic)) return;
    try {
      const data = await liteVerifyLicense(lic.key);
      const next = {
        ...lic,
        plan: data.plan || lic.plan,
        planName: data.planName || litePlanLabel(data.plan || lic.plan),
        label: data.label || lic.label || '',
        expiresAt: data.expiresAt || lic.expiresAt || null,
        features: Array.isArray(data.features) ? data.features : lic.features,
        limits: data.limits && typeof data.limits === 'object' ? data.limits : lic.limits,
        verifiedAt: data.verifiedAt || new Date().toISOString(),
      };
      state.license = next;
      liteSaveLicense(next);
      render();
    } catch (error) {
      const code = error && error.code;
      if (code === 'revoked' || code === 'expired' || code === 'invalid_license' || code === 'invalid_key_format') {
        state.license = liteDefaultLicense();
        liteSaveLicense(state.license);
        state.licenseMsg = liteLicenseErrorMessage(code);
        state.licenseOk = false;
        render();
      }
    }
  }

  function liteTextBytes(text) {
    try { return new TextEncoder().encode(String(text || '')).length; } catch (e) { return String(text || '').length; }
  }

  function exportReport(format) {
    const r = state.report;
    if (!r) return;
    const stamp = String(r.meta.scannedAt || new Date().toISOString()).replace(/[:.]/g, '-');
    const base = `indexguard-report-${stamp}`;
    let content = '';
    let name = '';
    if (format === 'html') { content = liteBuildHtmlReport(r, state); name = base + '.html'; liteDownload(name, content, 'text/html;charset=utf-8'); }
    else if (format === 'md') { content = liteBuildMarkdown(r); name = base + '.md'; liteDownload(name, content, 'text/markdown;charset=utf-8'); }
    else if (format === 'pdf') {
      content = liteBuildHtmlReport(r, state); name = base + '.pdf';
      if (!liteOpenPrintWindow(content)) liteDownload(base + '.html', content, 'text/html;charset=utf-8');
    } else { content = JSON.stringify(r, null, 2); name = base + '.json'; liteDownload(name, content, 'application/json;charset=utf-8'); }
    liteTrackReportExport(format, { scanId: state.lastScanId || null, name, sizeBytes: liteTextBytes(content), pagesCount: 1, kind: 'single' });
  }

  function exportBatch(format) {
    const job = liteLoadBatchJob() || state.batchJob;
    if (!job) return;
    const stamp = liteNowIso().replace(/[:.]/g, '-');
    const base = 'indexguard-batch-' + stamp;
    let content = '';
    let name = '';
    if (format === 'html') { content = liteBuildBatchHtml(job); name = base + '.html'; liteDownload(name, content, 'text/html;charset=utf-8'); }
    else if (format === 'md') { content = liteBuildBatchMd(job); name = base + '.md'; liteDownload(name, content, 'text/markdown;charset=utf-8'); }
    else if (format === 'pdf') { content = liteBuildBatchHtml(job); name = base + '.pdf'; if (!liteOpenPrintWindow(content)) liteDownload(base + '.html', content, 'text/html;charset=utf-8'); }
    else { content = JSON.stringify(job, null, 2); name = base + '.json'; liteDownload(name, content, 'application/json;charset=utf-8'); }
    liteTrackReportExport(format, { name, sizeBytes: liteTextBytes(content), pagesCount: Array.isArray(job.urls) ? job.urls.length : 0, kind: 'batch', meta: { total: job.total || 0, status: job.status || '' } });
  }

  function exportSite(format) {
    const sr = state.siteReport || liteLoadSiteReport();
    if (!sr) return;
    const stamp = liteNowIso().replace(/[:.]/g, '-');
    const base = 'indexguard-site-' + stamp;
    let content = '';
    let name = '';
    if (format === 'html') { content = liteBuildSiteHtml(sr); name = base + '.html'; liteDownload(name, content, 'text/html;charset=utf-8'); }
    else if (format === 'md') { content = liteBuildSiteMd(sr); name = base + '.md'; liteDownload(name, content, 'text/markdown;charset=utf-8'); }
    else if (format === 'pdf') { content = liteBuildSiteHtml(sr); name = base + '.pdf'; if (!liteOpenPrintWindow(content)) liteDownload(base + '.html', content, 'text/html;charset=utf-8'); }
    else { content = JSON.stringify(sr, null, 2); name = base + '.json'; liteDownload(name, content, 'application/json;charset=utf-8'); }
    liteTrackReportExport(format, { name, sizeBytes: liteTextBytes(content), pagesCount: Number(sr.pageCount) || 0, kind: 'site', meta: { okCount: sr.okCount || 0, failedCount: sr.failedCount || 0 } });
  }

  function evaluateSite(site = {}, options = {}) {
    const batchIds = new Set(__RULES__.rules.filter((r) => r.scope === 'batch').map((r) => r.id));
    const metrics = {
      meta: { url: site.url || '', pageType: site.pageType || 'website', lang: site.lang || 'en', scannedAt: new Date().toISOString(), tier: 'T2' },
      http: {}, content: {}, runtime: {}, perf: {}, stability: {}, gdir: {},
      seo: site.seo && typeof site.seo === 'object' ? site.seo : {},
      site: site.site && typeof site.site === 'object' ? site.site : {},
    };
    const overrides = options && options.overrides && typeof options.overrides === 'object' ? options.overrides : {};
    const r = evaluate(metrics, __RULES__, __THRESHOLDS__, { mode: 'batch', deviceTier: 'T2', overrides });
    const issues = r.issues.filter((i) => batchIds.has(i.ruleId));
    const passed = r.passed.filter((i) => batchIds.has(i.ruleId));
    const notMeasured = r.notMeasured.filter((i) => batchIds.has(i.ruleId));
    return {
      mode: 'batch', issues, passed, notMeasured,
      evaluated: issues.length + passed.length, total: batchIds.size,
      thresholdsHash: r.thresholdsHash, isDefaultThresholds: r.isDefaultThresholds, thresholdDiff: r.thresholdDiff || [],
    };
  }

  const api = {
    version: LITE_VERSION,
    openPanel: () => { if (!state.panel) openPanel(); return true; },
    closePanel,
    scan: async (options = {}) => {
      if (options && options.pageType) state.pageType = options.pageType;
      const hasOverrides = options && options.overrides && typeof options.overrides === 'object' && !Array.isArray(options.overrides);
      const prevOverrides = state.overrides;
      if (hasOverrides) state.overrides = options.overrides;
      try {
        await runScan();
      } finally {
        if (hasOverrides) state.overrides = prevOverrides;
      }
      if (!state.report) return { ok: false, error: state.error || 'scan failed' };
      return { ok: true, report: state.report, metrics: state.metrics };
    },
    evaluateSite: liteEvaluateSite,
    getState: () => ({ version: LITE_VERSION, pageType: state.pageType, report: state.report, metrics: state.metrics, view: state.view }),
    setView: (view) => { if (!state.panel) openPanel(); setView(view); return state.view; },
    parseBatchUrls: liteParseBatchUrls,
    startBatch: (text, pageType) => liteStartBatch(text, pageType || state.pageType),
    cancelBatch: liteCancelBatch,
    getBatchJob: liteLoadBatchJob,
    runSiteScan: (options) => liteRunSiteScan(options || {}, (options && options.hooks) || {}),
    loadHistory: liteLoadHistory,
    historyPush: liteHistoryPush,
    loadSchedules: liteLoadSchedules,
    addSchedule: liteAddSchedule,
    scheduleTick: liteScheduleTick,
    exportBackup: (overrides, pageType) => liteExportBackup(overrides || state.overrides, pageType || state.pageType),
    importBackupData: liteImportBackupData,
    submitFeedback: (ruleId, verdict, extra) => { liteSubmitFeedback(ruleId, verdict, state.lastScanId || null, Object.assign({ pageType: state.pageType || 'website' }, extra || {})); return true; },
    telemetryQueue: () => liteQueueLoad(),
  };
  try {
    Object.defineProperty(window, '__INDEXGUARD_LITE__', { value: api, configurable: true });
  } catch (e) {
    window.__INDEXGUARD_LITE__ = api;
  }

  if (LITE_COMMERCIAL_UI) refreshLicenseIfNeeded();

  try {
    setInterval(() => { try { liteBatchTick(state); } catch (e) {} }, 1000);
  } catch (e) {}
  try {
    if (!window.__INDEXGUARD_SCHED_TIMER__) {
      window.__INDEXGUARD_SCHED_TIMER__ = setInterval(() => { liteScheduleTick(); }, LITE_SCHEDULE_TICK_MS);
      setTimeout(() => { liteScheduleTick(); }, 5000);
    }
  } catch (e) {}
}

liteBoot();
})();
