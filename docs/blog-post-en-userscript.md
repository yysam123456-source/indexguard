# Page not indexed, blank, or rejected? Find out why in 2 minutes — and how to fix it

You shipped a page. Two weeks later it's still not indexed. Or a user says your tool page shows a blank screen on their laptop. Or you submit the site to a directory and it gets rejected without telling you why.

These are not one bug. They are seven layers of things that can silently break a page — delivery, runtime, performance, compatibility, indexing, site quality, and security.

I built **IndexGuard Lite** to turn that vague "why isn't my page working?" into a specific, fixable list. It's a free userscript: install it once, click it on any page, and get every finding with the measured value, the threshold used, a concrete fix, and a re-test method. Fix the page, scan again, and confirm the fix actually worked.

## Four situations it is built for

- **New page still not indexed after two weeks?** It checks noindex, canonical pointing elsewhere, robots.txt blocking the whole site or specific sitemap URLs, thin content, weak title/description/H1, missing or broken JSON-LD, dynamic chunk 404s, and dead sitemap links.
- **A tool or game page is blank for some users?** It surfaces uncaught JS errors, console errors, a blank or slow first frame, low FPS, long tasks, missing WebGL2 fallback when WebGPU is unavailable, touch failures, and orientation breakage.
- **Directory or navigation-site submission keeps getting rejected?** 10 G-DIR admission checks return ADMIT / REVIEW / REJECT before you submit.
- **Did the fix actually work?** Snapshot history compares before and after. The Web workbench can also re-scan on a cloud schedule and send a webhook alert on failure, grade D, or score regression.

## What it checks: 7 layers, 66 rules + 10 G-DIR checks

66 rules = 61 single-page rules + 5 site-level rules. They are not tied to any specific website and carry a ruleset version.

- **L1 Access & delivery (7):** HTTP non-2xx, soft 404, redirect chains, TTFB, single-file size, external requests on zero-asset tool pages, TLS expiry.
- **L2 Runtime & stability (8):** uncaught JS errors, console errors, blank or slow first frame, crash/unresponsive page, missing canvas, no WebGL2 fallback for WebGPU.
- **L3 Performance & UX (6):** desktop/low-tier FPS, long tasks, loading-phase preheat, static asset s-maxage, gzip/brotli compression.
- **L4 Compatibility & fallback (6):** quality downgrade path, blank screen when WebGPU is disabled, low-tier crash, touch unresponsive, orientation breakage, suspended AudioContext.
- **L5 Indexing, content & structured data (23):** noindex, canonical, title/description/H1, image alt, thin pages, JSON-LD, hydration shell, dynamic chunk 404, robots/sitemap, duplicate titles, thin-page share.
- **L6 Site quality & link graph (5):** two consecutive failed re-scans, temporary free host, title/domain collision, orphan page share, click depth.
- **L7 Security (1):** mixed HTTP content on HTTPS pages.
- **G-DIR (10):** main URL availability, direct page vs portal signals, iframe embedding, full HTTPS, login/paywall/age gate, touch readiness, English copy, and manual checks for completeness, copyright, and compliance.

## Why a bare score is not enough

Every issue shows the measured value, rule condition, current threshold, fix steps, and re-test method. Passed checks and not-measured checks stay visible too, with the reason an item could not be measured.

There are **46 editable thresholds** — title length, TTFB line, thin-content word count, sitemap dead-link tolerance, cache lifetime, and more. All ship with defaults, can be searched, reset one/all, and imported/exported. Change a threshold and results recalculate in place; no rescan needed.

The audit adapts to **four page types**: website, landing, game, and tool. H1 is waived for game/tool pages, while zero-asset tool pages are checked for external requests, WebGPU/WebGL fallback, touch, and orientation.

## Free userscript vs Web workbench

**IndexGuard Lite (free userscript)** includes single-page audits, batch up to 10 URLs, same-origin static site scans up to 50 pages (with 5 site-level rules), 30 URLs × 10 snapshots of history, up to 3 in-browser schedules (minimum 60 minutes), backup and restore, and HTML / Markdown / JSON / print-to-PDF reports.

**Web workbench (no download)** goes further: full-site scans up to 50,000 pages (free plan: 50 pages; sitemap/same-site link discovery, path wildcards, subdomains, retry failed pages, sharing), cloud monitors (every 6 hours / daily / weekly with webhook alerts), cloud history, team roles, and public benchmarks.

No desktop client is required.

## How to use it

1. Install Tampermonkey, Violentmonkey, or ScriptCat, then install the userscript and refresh the target page. An IndexGuard button appears at the bottom-right.
2. Click it to run a single-page audit. Switch between Issues, Passed, Not measured, Thresholds, and Report to see evidence, fixes, and re-tests.
3. Use the workbench tabs for Batch URLs, Site scan, History, Schedules, and Settings. Every input and button shows its limit or interval.
4. After editing thresholds, results recalculate in place. Export HTML / Markdown / JSON or print to PDF from Report, or copy a Markdown share summary.
5. For 10k-page site scans or scheduled cloud monitoring, hand the current page to the Web workbench in one click — no URL re-typing.

## Scope and limits

- The userscript site scan only follows same-origin, anonymously accessible static HTML links, up to 50 pages. It does not log in, submit forms, or bypass rate limits or paywalls.
- Pages requiring login, CAPTCHA, JS rendering, subdomains, or cross-origin redirects may be unscannable or partially measured. Not-measured items explain why.
- Limits: batch 10 URLs; site scan 50 pages; history 30 URLs × 10 snapshots; schedules 3 max with a 60-minute minimum, and the browser tab must stay open.
- Server-side static audits cannot execute JS. WebGPU, FPS, first frame, console errors, LCP/CLS, and long tasks are measured in the real page by the userscript.
- IndexGuard does not guarantee indexing and is not a backlink or keyword-rank tool. It lists problems that can be checked deterministically and fixed directly.

## Privacy

Scans and reports run locally in the browser. By default it uploads anonymous behavior events (panel opens, view switches, scan/export/feedback actions), scan summaries (score/grade/issue counts, rule hit counts, page count/duration/error category, URL/host with query and fragment stripped), report export metadata, and issue feedback (false positive/ignored/fixed). There is no opt-out toggle. Report content, page details, evidence, DOM, screenshots, and page body text are never uploaded; the server rejects requests containing report content.

## Try it

- **Full 66-rule list:** https://yysam123456-source.github.io/indexguard/#rules-en
- **Web workbench (no install):** https://indexguard-telemetry.yysam123456.workers.dev/
- **GreasyFork:** https://greasyfork.org/en/scripts/613776
- **OpenUserJS:** https://openuserjs.org/scripts/IndexGuard/IndexGuard_Lite_%C2%B7_%E9%A1%B5%E9%9D%A2%E7%B4%A2%E5%BC%95%E4%BD%93
- **GitHub (MIT):** https://github.com/yysam123456-source/indexguard
- **Issues:** https://github.com/yysam123456-source/indexguard/issues
