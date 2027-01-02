// IndexGuard 诊断层（2027-01-02）
//
// 定位调整：IndexGuard 是「诊断器」而不是「打分器」。
//   - 主输出：硬门槛结论（PASS / REVIEW / REJECT）+ 分层发现项（P0 阻断 / P1-P2 风险 / P3 建议）+ 覆盖率
//   - 每条发现项都带「实测证据 + 阈值 + 修复步骤 + 复测口径」
//   - 覆盖率 = 已测规则 / 适用规则（总规则去掉 pageType 不适用的规则）
//   - 只有覆盖率 100% 才给分；否则 score = null，并说明还差哪些未测项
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

export function buildDiagnosis(report, rulesDoc) {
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
  const verdict = blockers.length ? 'REJECT' : (risks.length || !fullCoverage ? 'REVIEW' : 'PASS');

  const reasons = [];
  if (blockers.length) {
    reasons.push({ code: 'P0_FAIL', text: `命中 ${blockers.length} 条 P0 阻断项：${blockers.slice(0, 3).map((b) => b.name).join('、')}${blockers.length > 3 ? ' 等' : ''}` });
  }
  if (risks.length) {
    reasons.push({ code: 'RISK_FOUND', text: `命中 ${risks.length} 条 P1/P2 风险项` });
  }
  if (!fullCoverage) {
    reasons.push({
      code: 'UNMEASURED',
      text: `还有 ${applicable - evaluated} 条适用规则未测（其中 ${needsBrowser} 条需要真实浏览器运行期）` + (report.meta && report.meta.deviceTier ? `；当前为 ${report.meta.deviceTier} 档` : ''),
    });
  }

  const score = fullCoverage ? report.score : null;
  const scoreNote = fullCoverage
    ? '覆盖率 100%，给出参考分（诊断结论以上方硬门槛为准）'
    : `覆盖率 ${pct}%（已测 ${evaluated}/${applicable} 适用规则），按口径不出分`;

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
    reasons,
    blockers,
    risks,
    advisories,
    counts: { blockers: blockers.length, risks: risks.length, advisories: advisories.length },
    unmeasured: { count: unmeasuredItems.length, needsBrowser, items: unmeasuredItems },
    coverage: { evaluated, applicable, totalRules, notApplicable, pct, full: fullCoverage },
    score,
    scoreWithheld: !fullCoverage,
    scoreNote,
    nextActions,
    tierNote: needsBrowser ? '匿名服务端扫描只能做静态档；运行期指标需浏览器（编辑器侧用无头浏览器跑全档）' : '',
    tierLabels: TIER_NEED_LABEL,
  };
}

export default { buildDiagnosis };
