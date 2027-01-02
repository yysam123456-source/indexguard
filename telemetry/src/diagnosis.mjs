// IndexGuard 诊断层（2027-01-02）
//
// 定位调整：IndexGuard 是「诊断器」而不是「打分器」。
//   - 主输出：硬门槛结论（PASS / REVIEW / REJECT）+ 分层发现项（P0 阻断 / P1-P2 风险 / P3 建议）+ 覆盖率
//   - 每条发现项都带「实测证据 + 阈值 + 修复步骤 + 复测口径」
//   - 覆盖率 = 已测规则 / 适用规则（总规则去掉 pageType 不适用的规则）
//   - 分数按已测规则加权给出参考分（覆盖率不足 100% 时在 scoreNote 里说明还差哪些未测项），
//     服务端静态档只有 43/66 条 T0 规则可测，不能因此对所有站点都不出分
//   - 硬门槛结论只看已测到的 P0/P1/P2，未测项不改变 verdict
// 不修改 engine.evaluate() 的原始结果，只在其上派生一份 diagnosis，保持向后兼容。

const TIER_NEED_LABEL = { T1: '浏览器运行期（T1）', T2: '真机/降级档运行期（T2）', batch: '整站批量（batch）' };

function findingOf(issue) {
  const ev = issue.evidence || {};
  return {
    ruleId: issue.ruleId,
    name: issue.name,
    severity: issue.severity,
    layer: issue.layer,
    minTier: issue.minTier,
    pilot: !!issue.pilot,
    impact: issue.impact,
    effort: issue.effort,
    evidence: {
      metrics: ev.metrics || [],
      thresholds: (ev.thresholds || []).map((t) => ({ key: t.key, label: t.label, used: t.used, def: t.def, unit: t.unit })),
    },
    fix: ev.fix || [],
    verify: issue.verify || '',
  };
}

function pageTypeApplies(rule, pageType) {
  if (rule.appliesTo === 'all') return true;
  return Array.isArray(rule.appliesTo) && rule.appliesTo.includes(pageType);
}

// 被站点反爬/挑战页拦截，或探测节点到站点连接超时（Cloudflare 52x）：
// 此时「HTTP 非 2xx」「noindex」「缺 title」等全部是挑战页造成的假象，不能当站点缺陷上报。
function detectBlocked(report, ctx) {
  const status = Number(ctx && ctx.status);
  const title = String((ctx && ctx.title) || '');
  const challengeTitle = /just a moment|attention required|access denied|checking your browser|ddos-guard|security check|cf-chl/i.test(title);
  if (status === 200 && !challengeTitle) return null;
  if (challengeTitle) return { status: status || 0, kind: 'challenge', reason: `站点返回反爬/挑战页（HTTP ${status || '?'}，页面标题「${title.slice(0, 60)}」）` };
  if ([403, 405, 429].includes(status)) return { status, kind: 'blocked_status', reason: `站点对自动访问返回 HTTP ${status}` };
  if ([520, 521, 522, 523, 524].includes(status)) return { status, kind: 'probe_unreachable', reason: `探测节点到站点连接失败（Cloudflare HTTP ${status}），多半是站点或网络拦截，不能判定为站点缺陷` };
  return null;
}

export function buildDiagnosis(report, rulesDoc, ctx) {
  const blocked = detectBlocked(report, ctx || {});
  const totalRules0 = (report.counts && report.counts.totalRules) || (rulesDoc && rulesDoc.rules ? rulesDoc.rules.length : 0);
  const notApplicable0 = (report.counts && report.counts.notApplicable) || 0;
  if (blocked) {
    const pageType = (report.meta && report.meta.pageType) || 'website';
    const applicable0 = Math.max(0, totalRules0 - notApplicable0);
    const items = [];
    for (const r of (rulesDoc && rulesDoc.rules) || []) {
      if (r.scope === 'batch') continue;
      if (!pageTypeApplies(r, pageType)) continue;
      items.push({ ruleId: r.id, name: r.name, layer: r.layer, why: 'blocked: 站点拦截了自动访问，无法评估', needs: '' });
    }
    return {
      schema: 'indexguard.diagnosis/v1',
      verdict: 'REVIEW',
      blocked: { detected: true, status: blocked.status, kind: blocked.kind, reason: blocked.reason },
      reasons: [{ code: 'BLOCKED', text: blocked.reason + '；本次扫描无法据此判定站点好坏' }],
      blockers: [], risks: [], advisories: [],
      counts: { blockers: 0, risks: 0, advisories: 0 },
      unmeasured: { count: items.length, needsBrowser: 0, items },
      coverage: { evaluated: 0, applicable: applicable0, totalRules: totalRules0, notApplicable: notApplicable0, pct: 0, full: false },
      score: null,
      scoreWithheld: true,
      scoreNote: '站点拦截了自动访问（挑战页 / 403 / 探测不可达），本次不出结论也不出分',
      nextActions: [{ ruleId: '', severity: 'INFO', action: '站点拦截了自动访问：请在浏览器里人工复核；或把 IndexGuardBot/1.0 加入站点白名单（Cloudflare 放行规则）后复测', verify: '复测时首页应返回 200 且不再是挑战页' }],
      tierNote: '',
      tierLabels: TIER_NEED_LABEL,
    };
  }
  const issues = report.issues || [];
  const notMeasured = report.notMeasured || [];
  const counts = report.counts || {};
  const totalRules = counts.totalRules || (rulesDoc && rulesDoc.rules ? rulesDoc.rules.length : 0);
  const notApplicable = counts.notApplicable || 0;
  const applicable = Math.max(0, totalRules - notApplicable);
  const evaluated = counts.evaluated || 0;
  const pct = applicable > 0 ? Math.round((evaluated / applicable) * 100) : 0;

  const blockers = [];
  const risks = [];
  const advisories = [];
  for (const i of issues) {
    const f = findingOf(i);
    if (i.pilot) { risks.push(f); continue; }
    if (i.severity === 'P0') blockers.push(f);
    else if (i.severity === 'P1' || i.severity === 'P2') risks.push(f);
    else advisories.push(f);
  }
  const sevRank = { P0: 0, P1: 1, P2: 2, P3: 3 };
  const bySev = (a, b) => (sevRank[a.severity] - sevRank[b.severity]) || (b.impact - a.impact);
  blockers.sort(bySev); risks.sort(bySev); advisories.sort(bySev);

  const unmeasuredItems = notMeasured.map((u) => ({
    ruleId: u.ruleId, name: u.name, layer: u.layer,
    why: u.why || (u.missing && u.missing.length ? `缺指标 ${u.missing.join(',')}` : '未测'),
    needs: String(u.why || '').startsWith('needs ') ? String(u.why).slice(6) : '',
  }));
  const needsBrowser = unmeasuredItems.filter((u) => u.needs === 'T1' || u.needs === 'T2').length;

  const fullCoverage = pct === 100 && unmeasuredItems.length === 0;
  // 2027-01-02 修正：服务端静态档永远测不到 T1/T2 运行期规则（覆盖不可能到 100%），
  // 原逻辑导致 Web 工作台「所有站点都不出分、一律 REVIEW」。改为：硬门槛结论只看已测到的
  // P0/P1/P2；分数按已测规则加权给出参考分，未测项单列说明（用浏览器全档复测可补齐）。
  const verdict = blockers.length ? 'REJECT' : (risks.length ? 'REVIEW' : 'PASS');

  const reasons = [];
  if (blockers.length) {
    reasons.push({ code: 'P0_FAIL', text: `命中 ${blockers.length} 条 P0 阻断项：${blockers.slice(0, 3).map((b) => b.name).join('、')}${blockers.length > 3 ? ' 等' : ''}` });
  }
  if (risks.length) {
    reasons.push({ code: 'RISK_FOUND', text: `命中 ${risks.length} 条 P1/P2 风险项` });
  }
  if (!fullCoverage) {
    reasons.push({
      code: 'PARTIAL_COVERAGE',
      text: `还有 ${applicable - evaluated} 条适用规则未测（其中 ${needsBrowser} 条需要真实浏览器运行期）` + (report.meta && report.meta.deviceTier ? `；当前为 ${report.meta.deviceTier} 档` : ''),
    });
  }

  const score = report.score;
  const scoreNote = fullCoverage
    ? '覆盖率 100%，给出参考分（诊断结论以上方硬门槛为准）'
    : `参考分：按已测 ${evaluated}/${applicable} 条适用规则加权（覆盖率 ${pct}%；另有 ${Math.max(0, applicable - evaluated)} 条运行期/未测指标未计分，浏览器全档复测可补齐）`;

  // 下一步动作：阻断项 → 风险项 → 未测项，最多 5 条，每条都可执行
  const nextActions = [];
  for (const f of blockers.concat(risks).slice(0, 5)) {
    nextActions.push({ ruleId: f.ruleId, severity: f.severity, action: (f.fix && f.fix[0]) || f.name, verify: f.verify });
  }
  if (!fullCoverage) {
    nextActions.push({
      ruleId: '',
      severity: 'INFO',
      action: needsBrowser
        ? `用浏览器全档复测：运行期有 ${needsBrowser} 条指标（首帧、FPS、WebGPU/WebGL 降级、触屏、长任务、控制台错误等）未测`
        : `补齐 ${applicable - evaluated} 条未测规则的指标后复测`,
      verify: '另起一次全档扫描，覆盖率应到 100%',
    });
  }

  return {
    schema: 'indexguard.diagnosis/v1',
    verdict,
    blocked: { detected: false },
    reasons,
    blockers,
    risks,
    advisories,
    counts: { blockers: blockers.length, risks: risks.length, advisories: advisories.length },
    unmeasured: { count: unmeasuredItems.length, needsBrowser, items: unmeasuredItems },
    coverage: { evaluated, applicable, totalRules, notApplicable, pct, full: fullCoverage },
    score,
    scoreWithheld: false,
    scoreNote,
    nextActions,
    tierNote: needsBrowser ? '匿名服务端扫描只能做静态档；运行期指标需浏览器（编辑器侧用无头浏览器跑全档）' : '',
    tierLabels: TIER_NEED_LABEL,
  };
}

export default { buildDiagnosis };
