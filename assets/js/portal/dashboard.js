/* =====================================================================
   TNGSRP — Recruitment dashboard, shared by
     admin/admin.html        department users (fixed to their department)
     admin/superadmin.html   super admin (every department)
   Exposes window.Dashboard:
     Dashboard.render(box, opts)  draw the dashboard into box; call again to refresh
       opts.scope     { dept, sub }  fixed department / sub-department (department user);
                                     null or omitted = every department (super admin)
       opts.eyebrow   [en, ta]       small heading above the title
       opts.appsLink  fn(n) → href   optional link to a notification's applications
     Dashboard.addSource(fn)      more applicant counts: fn(notification, post) → stats | null
     Dashboard.addOtrSource(fn)   more OTR counts: fn() → { active, nonPayment, others } | null
     Dashboard.notes              [en, ta] notes shown above the figures (e.g. demo mode)

   Figures
     - Notifications: every issued notification (drafts are left out). The
       Status filter uses phaseOf(): application receipt ongoing / closed,
       selection process closed (result published, completed or archived).
     - Applicants: each application counts under the post of its first
       preference, so a notification shared by several departments is split
       between them. Drafts = "In progress"; the rest = "Applied", then the
       5 selection stages from the application status (RESULTS below).
     - OTR count: every OTR account (portal-wide, not filtered).
   When the server APIs are connected, replace realStats() and realOtr().
   Depends on assets/js/portal/core.js (window.TN).
   ===================================================================== */
(() => {
'use strict';
const { $, $$, esc, T, TP, bi, applyI18n, fmtDate, fmtDT, nowIso, DEPTS, SUB_DEPTS, NOTIF_STAGE, postUnit, subDeptsOf, jobStatus, notifs, appsFor } = TN;

const fmtNum = (n) => Number(n || 0).toLocaleString('en-IN');
const pctTxt = (a, b) => (b > 0 ? `${((a / b) * 100).toFixed(1)}%` : '—');

/* ------------------------------ selection stages ---------------------- */
const STAGES = [
  ['Scrutiny', 'பரிசீலனை'],
  ['Written examination', 'எழுத்துத் தேர்வு'],
  ['Physical tests (PMT / ET / PET)', 'உடற்தகுதித் தேர்வுகள் (PMT / ET / PET)'],
  ['Viva-voce / Special marks', 'நேர்முகத் தேர்வு / சிறப்பு மதிப்பெண்'],
  ['Final selection', 'இறுதித் தேர்வு'],
];
/* result of each stage for an application status: Q qualified, N not qualified, W awaiting the result */
const RESULTS = {
  SUBMITTED: 'W', RESUBMITTED: 'W', ESCALATED: 'W', DEFICIENCY: 'W', REJECTED: 'N',
  APPROVED: 'QW', HALL_TICKET: 'QW', WRITTEN_FAILED: 'QN', WRITTEN_QUALIFIED: 'QQW', PET_FAILED: 'QQN',
  PET_QUALIFIED: 'QQQW', VIVA_DONE: 'QQQQW', SELECTED: 'QQQQQ', NOT_SELECTED: 'QQQQN',
};
const empty = () => ({ inProgress: 0, applied: 0, stages: STAGES.map(() => ({ q: 0, n: 0, w: 0 })) });
function addInto(t, s) {
  if (!s) return t;
  t.inProgress += +s.inProgress || 0;
  t.applied += +s.applied || 0;
  (s.stages || []).forEach((x, i) => { if (x && t.stages[i]) { t.stages[i].q += +x.q || 0; t.stages[i].n += +x.n || 0; t.stages[i].w += +x.w || 0; } });
  return t;
}
/** not started (nobody evaluated yet) / in progress / completed */
const stageState = (x) => (x.q + x.n === 0 ? 'none' : x.w > 0 ? 'prog' : 'done');

/* ------------------------------ data sources -------------------------- */
const SOURCES = [], OTR_SOURCES = [], notes = [];
/** Applicant counts per post code from the applications in the shared database */
function realStats(n) {
  const out = {}, codes = (n.posts || []).map((p) => p[0]);
  appsFor(n.id).forEach(({ a }) => {
    let code = (a.prefs || [])[0];
    if (!codes.includes(code)) code = codes[0];
    const s = out[code] || (out[code] = empty());
    if (a.status === 'DRAFT') { s.inProgress += 1; return; }
    s.applied += 1;
    (RESULTS[a.status] || 'W').split('').forEach((r, i) => { s.stages[i][r === 'Q' ? 'q' : r === 'N' ? 'n' : 'w'] += 1; });
  });
  return out;
}
/** OTR accounts: active, inactive because the OTR fee is not paid, inactive for other reasons (expired / deactivated) */
function realOtr() {
  const c = { active: 0, nonPayment: 0, others: 0 };
  (window.OtrDirectory ? OtrDirectory.all() : []).forEach((s) => {
    const a = s.account || {};
    const expired = a.validUntil && new Date(`${a.validUntil}T23:59:59`) < new Date();
    const paid = !!(a.payment && a.payment.status === 'SUCCESS');
    if (a.status === 'ACTIVE' && !expired) c.active += 1;
    else if (!paid) c.nonPayment += 1;
    else c.others += 1;
  });
  return c;
}
function otrCounts() {
  const c = realOtr();
  OTR_SOURCES.forEach((fn) => {
    try { const x = fn(); if (x) { c.active += +x.active || 0; c.nonPayment += +x.nonPayment || 0; c.others += +x.others || 0; } }
    catch (e) { console.warn('Dashboard OTR source', e); }
  });
  c.inactive = c.nonPayment + c.others;
  c.registered = c.active + c.inactive;
  return c;
}

/* ------------------------------ status filter ------------------------- */
const PHASES = {
  APP_OPEN: [['Application receipt — ongoing', 'விண்ணப்பம் பெறுதல் — நடைபெறுகிறது'], 'text-bg-success'],
  APP_CLOSED: [['Application receipt — closed', 'விண்ணப்பம் பெறுதல் — நிறைவு'], 'text-bg-warning'],
  UPCOMING: [['Application receipt — not yet open', 'விண்ணப்பம் பெறுதல் — இன்னும் தொடங்கவில்லை'], 'text-bg-light border'],
  SEL_CLOSED: [['Selection process — closed', 'தேர்வு நடைமுறை — நிறைவு'], 'text-bg-secondary'],
  WITHDRAWN: [['Withdrawn', 'திரும்பப் பெறப்பட்டது'], 'text-bg-danger'],
};
const PHASE_ORDER = ['APP_OPEN', 'APP_CLOSED', 'UPCOMING', 'SEL_CLOSED', 'WITHDRAWN'];
/** Phase of an issued notification (drafts are never on the dashboard) */
function phaseOf(n) {
  if (n.status === 'WITHDRAWN') return 'WITHDRAWN';
  if (n.status === 'ARCHIVED' || n.stage === 'RESULT' || n.stage === 'COMPLETED') return 'SEL_CLOSED';
  const j = jobStatus(n);
  return j === 'OPEN' ? 'APP_OPEN' : j === 'CLOSED' ? 'APP_CLOSED' : 'UPCOMING';
}
/* [value, label, test(phase), indent] — "Active" covers both application-receipt options and published notifications that open later */
const STATUS_OPTS = [
  ['ACTIVE', ['Active', 'செயலில் உள்ளவை'], (p) => p === 'APP_OPEN' || p === 'APP_CLOSED' || p === 'UPCOMING', 0],
  ['APP_CLOSED', ['Application receipt — closed', 'விண்ணப்பம் பெறுதல் — நிறைவு'], (p) => p === 'APP_CLOSED', 1],
  ['APP_OPEN', ['Application receipt — ongoing', 'விண்ணப்பம் பெறுதல் — நடைபெறுகிறது'], (p) => p === 'APP_OPEN', 1],
  ['SEL_CLOSED', ['Selection process — closed', 'தேர்வு நடைமுறை — நிறைவு'], (p) => p === 'SEL_CLOSED', 0],
  ['ALL', ['All', 'அனைத்தும்'], () => true, 0],
];

/* ------------------------------ model --------------------------------- */
const deptName = (d) => (DEPTS[d] ? TP(DEPTS[d]) : d || '—');
const subName = (s) => (SUB_DEPTS[s] ? T(SUB_DEPTS[s][1], SUB_DEPTS[s][2]) : '—');
function model(F, scope) {
  const rows = [];
  notifs().filter((n) => n.status !== 'DRAFT').forEach((n) => {
    const phase = phaseOf(n), real = realStats(n);
    (n.posts || []).forEach((p) => {
      const u = postUnit(n, p[0]), s = addInto(empty(), real[p[0]]);
      SOURCES.forEach((fn) => { try { addInto(s, fn(n, p, u)); } catch (e) { console.warn('Dashboard source', e); } });
      rows.push({ n, p, dept: u.dept, sub: u.sub, phase, s });
    });
  });
  const dept = (scope && scope.dept) || F.dept, sub = (scope && scope.sub) || F.sub;
  const st = STATUS_OPTS.find((o) => o[0] === F.status) || STATUS_OPTS[0];
  const hit = rows.filter((r) => (!dept || r.dept === dept) && (!sub || r.sub === sub) && st[2](r.phase));
  const ids = [...new Set(hit.map((r) => r.n.id))];
  const byNotif = ids.map((id) => {
    const rs = hit.filter((r) => r.n.id === id);
    return { n: rs[0].n, phase: rs[0].phase, posts: rs.map((r) => r.p), depts: [...new Set(rs.map((r) => r.dept).filter(Boolean))], subs: [...new Set(rs.map((r) => r.sub).filter(Boolean))], s: rs.reduce((t, r) => addInto(t, r.s), empty()) };
  }).sort((a, b) => PHASE_ORDER.indexOf(a.phase) - PHASE_ORDER.indexOf(b.phase) || String(b.n.start).localeCompare(String(a.n.start)));
  return {
    depts: [...new Set(hit.map((r) => r.dept).filter(Boolean))],
    subs: [...new Set(hit.map((r) => r.sub).filter(Boolean))],
    unmapped: hit.filter((r) => !r.sub).length,
    notifCount: ids.length,
    postNames: new Set(hit.map((r) => String(r.p[1] || r.p[0]).trim().toLowerCase())).size,
    total: hit.reduce((t, r) => addInto(t, r.s), empty()),
    byNotif,
  };
}

/* ------------------------------ sunburst ------------------------------ */
/* Centre: total applicants. Ring 1: Applied | In progress. Rings 2–6: stages 1–5;
   each stage ring sits under the previous stage's "qualified" arc. */
const R0 = 56, R1 = 92, RING = 12, GAP = 2, TAU = Math.PI * 2;
const stageR = (k) => { const r0 = R1 + GAP + k * (RING + GAP); return [r0, r0 + RING]; };
const OUTER = stageR(STAGES.length - 1)[1];
const pt = (a, r) => `${(r * Math.sin(a)).toFixed(2)} ${(-r * Math.cos(a)).toFixed(2)}`;
function ringPath(r0, r1) {
  return `M0 ${-r1}A${r1} ${r1} 0 1 1 0 ${r1}A${r1} ${r1} 0 1 1 0 ${-r1}ZM0 ${-r0}A${r0} ${r0} 0 1 0 0 ${r0}A${r0} ${r0} 0 1 0 0 ${-r0}Z`;
}
function arcPath(a0, a1, r0, r1) {
  if (a1 - a0 >= TAU - 1e-6) return ringPath(r0, r1);
  const large = a1 - a0 > Math.PI ? 1 : 0;
  return `M${pt(a0, r1)}A${r1} ${r1} 0 ${large} 1 ${pt(a1, r1)}L${pt(a1, r0)}A${r0} ${r0} 0 ${large} 0 ${pt(a0, r0)}Z`;
}
function sunArcs(t) {
  const arcs = [], total = t.inProgress + t.applied;
  if (!total) return arcs;
  const tipLine = (k, v) => `<div class="r"><span>${esc(k)}</span><b>${esc(v)}</b></div>`;
  const aApp = (t.applied / total) * TAU;
  arcs.push({ cls: 'a-app', a0: 0, a1: aApp, r: [R0, R1], label: T('Applied', 'விண்ணப்பித்தவர்கள்'), v: t.applied,
    tip: tipLine(T('Share of total applicants', 'மொத்தத்தில் பங்கு'), pctTxt(t.applied, total)) });
  arcs.push({ cls: 'a-ip', a0: aApp, a1: TAU, r: [R0, R1], label: T('In progress', 'நடைபெறுகிறது'), v: t.inProgress,
    tip: tipLine(T('Share of total applicants', 'மொத்தத்தில் பங்கு'), pctTxt(t.inProgress, total)) + `<div class="n">${esc(T('Application started, not yet submitted', 'விண்ணப்பம் தொடங்கப்பட்டது, இன்னும் சமர்ப்பிக்கப்படவில்லை'))}</div>` });
  let p0 = 0, p1 = aApp, parent = t.applied;
  for (let k = 0; k < STAGES.length && parent > 0 && p1 > p0; k++) {
    const x = t.stages[k], seen = x.q + x.n + x.w, w = x.w + Math.max(0, parent - seen), denom = Math.max(seen, parent);
    const span = p1 - p0, name = `${T('Stage', 'நிலை')} ${k + 1} · ${TP(STAGES[k])}`, state = stageState(x);
    const parts = [['q', x.q, `a-q${k + 1}`, T('Qualified', 'தகுதி பெற்றவர்கள்')], ['n', x.n, 'a-n', T('Not qualified', 'தகுதி பெறாதவர்கள்')],
      ['w', w, 'a-w', state === 'none' ? T('Not started — awaiting', 'தொடங்கவில்லை — காத்திருப்பு') : T('Awaiting result', 'முடிவு நிலுவை')]];
    let a = p0, next = null;
    parts.forEach(([key, v, cls, lbl]) => {
      if (!v) return;
      const a1 = a + (v / denom) * span;
      arcs.push({ cls, a0: a, a1, r: stageR(k), label: `${name} — ${lbl}`, v,
        tip: tipLine(T('Share of applied', 'விண்ணப்பித்தவர்களில் பங்கு'), pctTxt(v, t.applied)) + (k ? tipLine(T(`Share of stage ${k} qualified`, `நிலை ${k} தகுதி பெற்றவர்களில் பங்கு`), pctTxt(v, parent)) : '') });
      if (key === 'q') next = [a, a1];
      a = a1;
    });
    if (!next) break;
    [p0, p1] = next; parent = x.q;
  }
  return arcs;
}
function sunburstSvg(t, arcs) {
  const total = t.inProgress + t.applied, num = fmtNum(total), fs = num.length > 9 ? 16 : num.length > 7 ? 19 : 22;
  const tracks = [ringPath(R0, R1), ...STAGES.map((_, k) => ringPath(...stageR(k)))].map((d) => `<path class="trk" d="${d}"/>`).join('');
  const paths = arcs.map((a, i) => (a.a1 - a.a0 < 0.003 ? '' : `<path class="arc ${a.cls}" data-i="${i}" tabindex="0" role="img" aria-label="${esc(`${a.label}: ${fmtNum(a.v)}`)}" d="${arcPath(a.a0, a.a1, a.r[0], a.r[1])}"/>`)).join('');
  const m = OUTER + 4;
  return `<svg viewBox="${-m} ${-m} ${m * 2} ${m * 2}" role="group" aria-label="${esc(T(`Total applicants ${num}: applied, in progress and stage-wise status`, `மொத்த விண்ணப்பதாரர்கள் ${num}`))}">
    <g aria-hidden="true">${tracks}</g>${paths}
    <text class="c-v" y="${total ? 4 : 2}" font-size="${fs}" aria-hidden="true">${num}</text>
    <text class="c-l" y="${total ? 20 : 18}" aria-hidden="true">${esc(T('Total applicants', 'மொத்தம்'))}</text></svg>`;
}

/* ------------------------------ pieces -------------------------------- */
const sw = (cls) => `<svg class="sw" width="10" height="10" viewBox="0 0 10 10" aria-hidden="true"><rect class="${cls}" width="10" height="10" rx="2"/></svg>`;
const rampSw = () => `<svg class="sw" width="38" height="10" viewBox="0 0 38 10" aria-hidden="true">${STAGES.map((_, k) => `<rect class="a-q${k + 1}" x="${k * 8}" width="6" height="10" rx="1.5"/>`).join('')}</svg>`;
const STATE_UI = {
  done: ['bi-check-circle-fill', ['Completed', 'நிறைவு']],
  prog: ['bi-hourglass-split', ['In progress', 'நடைபெறுகிறது']],
  none: ['bi-circle', ['Not started', 'தொடங்கவில்லை']],
};
const stateTag = (s) => `<span class="dash-state ${s}"><i class="bi ${STATE_UI[s][0]}" aria-hidden="true"></i>${bi(...STATE_UI[s][1])}</span>`;
const phaseBadge = (p, n) => {
  const m = PHASES[p] || PHASES.APP_OPEN;
  return `<span class="badge ${m[1]}">${bi(m[0][0], m[0][1])}</span>${p === 'UPCOMING' ? `<span class="d-block small text-secondary mt-1">${bi('Opens', 'தொடக்கம்')} ${fmtDate(n.start)}</span>` : ''}`;
};

/* ------------------------------ render -------------------------------- */
const F = { dept: '', sub: '', status: 'ACTIVE' };
let last = null;
function render(box, opts = {}) {
  if (!box) return;
  last = { box, opts };
  const scope = opts.scope || null;
  if (scope && scope.dept) F.dept = scope.dept;
  if (scope && scope.sub) F.sub = scope.sub;
  if (F.sub && (!SUB_DEPTS[F.sub] || (F.dept && SUB_DEPTS[F.sub][0] !== F.dept))) F.sub = '';
  const m = model(F, scope), t = m.total, total = t.inProgress + t.applied, otr = otrCounts(), arcs = sunArcs(t);
  const deptLocked = !!(scope && scope.dept), subLocked = !!(scope && scope.sub);

  const deptOpts = deptLocked
    ? `<option value="${esc(scope.dept)}">${esc(deptName(scope.dept))}</option>`
    : `<option value="">${esc(T('All departments', 'அனைத்துத் துறைகள்'))}</option>${Object.keys(DEPTS).map((d) => `<option value="${d}"${F.dept === d ? ' selected' : ''}>${esc(deptName(d))}</option>`).join('')}`;
  const subOptList = (d) => subDeptsOf(d).map((s) => `<option value="${s}"${F.sub === s ? ' selected' : ''}>${esc(subName(s))}</option>`).join('');
  const subOpts = subLocked
    ? `<option value="${esc(scope.sub)}">${esc(subName(scope.sub))}</option>`
    : `<option value="">${esc(T('All sub-departments', 'அனைத்து உட்பிரிவுகள்'))}</option>${F.dept ? subOptList(F.dept) : Object.keys(DEPTS).map((d) => `<optgroup label="${esc(deptName(d))}">${subOptList(d)}</optgroup>`).join('')}`;
  const statusOpts = STATUS_OPTS.map(([v, l, , ind]) => `<option value="${v}"${F.status === v ? ' selected' : ''}>${ind ? '  ' : ''}${esc(TP(l))}</option>`).join('');

  const scopeTxt = deptLocked
    ? `${bi('Department', 'துறை')}: <strong>${esc(deptName(scope.dept))}</strong>${subLocked ? ` · ${bi('Sub-department', 'உட்பிரிவு')}: <strong>${esc(subName(scope.sub))}</strong>` : ''}`
    : bi('All departments', 'அனைத்துத் துறைகள்');

  const tile = (icon, tone, label, value, name, extra = '') => `<div class="col-6 col-xl-3"><div class="card stat-card dash-kpi h-100"><span class="ic ${tone}"><i class="bi ${icon}" aria-hidden="true"></i></span><div class="min-w-0"><div class="v">${value}</div><div class="l">${label}</div>${name ? `<div class="nm">${esc(name)}</div>` : ''}${extra}</div></div></div>`;
  const unmappedTxt = m.unmapped ? `<div class="xt">${bi(`${m.unmapped} post(s) not mapped to a sub-department`, `${m.unmapped} பதவி(கள்) உட்பிரிவுடன் இணைக்கப்படவில்லை`)}</div>` : '';

  const stageRows = STAGES.map((s, k) => {
    const x = t.stages[k], st = stageState(x), dash = '<span class="text-secondary">—</span>';
    return `<tr><th scope="row"><span class="dash-stg">${sw(`a-q${k + 1}`)}<span><span class="d-block">${bi(`Stage ${k + 1}`, `நிலை ${k + 1}`)} · ${bi(s[0], s[1])}</span></span></span></th>
      <td data-th="${esc(T('Status', 'நிலை'))}">${stateTag(st)}</td>
      <td class="text-end num" data-th="${esc(T('Qualified', 'தகுதி'))}">${st === 'none' ? dash : fmtNum(x.q)}</td>
      <td class="text-end num" data-th="${esc(T('Not qualified', 'தகுதியில்லை'))}">${st === 'none' ? dash : fmtNum(x.n)}</td>
      <td class="text-end num" data-th="${esc(T('Awaiting', 'நிலுவை'))}">${fmtNum(x.w)}</td></tr>`;
  }).join('');

  const segs = [['a-act', otr.active, T('Active', 'செயலில்')], ['a-np', otr.nonPayment, T('Inactive — non-payment', 'செயலில் இல்லை — கட்டணம் செலுத்தவில்லை')], ['a-oth', otr.others, T('Inactive — others', 'செயலில் இல்லை — பிற')]];
  const segLabel = segs.map(([, v, l]) => `${l} ${pctTxt(v, otr.registered)}`).join(', ');

  const notifRows = m.byNotif.map(({ n, phase, posts, depts, subs, s }) => {
    const curStage = NOTIF_STAGE[n.stage] || NOTIF_STAGE.APPLICATION;
    const shown = posts.slice(0, 3).map((p) => `<span class="d-block">${esc(TP([p[1] || p[0], p[2] || p[1] || p[0]]))}</span>`).join('');
    return `<tr>
      <td class="u-minw-240"><div class="font-monospace small fw-semibold text-navy">${esc(n.no)}</div><div class="q-name">${esc(TP(n.short || n.title))}</div><div class="q-sub">${fmtDate(n.start)} – ${fmtDate(n.end)}</div></td>
      <td class="small" data-th="${esc(T('Department', 'துறை'))}">${depts.map((d) => `<span class="d-block fw-semibold">${esc(deptName(d))}</span>`).join('')}${subs.map((x) => `<span class="d-block text-secondary">${esc(subName(x))}</span>`).join('')}</td>
      <td class="small" data-th="${esc(T('Posts', 'பதவிகள்'))}">${shown}${posts.length > 3 ? `<span class="d-block text-secondary">+${posts.length - 3} ${bi('more', 'மேலும்')}</span>` : ''}</td>
      <td data-th="${esc(T('Status', 'நிலை'))}">${phaseBadge(phase, n)}</td>
      <td class="small" data-th="${esc(T('Current stage', 'தற்போதைய நிலை'))}">${bi(curStage[0], curStage[1])}</td>
      <td class="text-end num" data-th="${esc(T('In progress', 'நடைபெறுகிறது'))}">${fmtNum(s.inProgress)}</td>
      <td class="text-end num" data-th="${esc(T('Applied', 'விண்ணப்பித்தவர்கள்'))}">${fmtNum(s.applied)}</td>
      ${opts.appsLink ? `<td><a class="btn btn-sm btn-outline-primary text-nowrap" href="${esc(opts.appsLink(n))}"><i class="bi bi-people" aria-hidden="true"></i> ${bi('Applications', 'விண்ணப்பங்கள்')}</a></td>` : ''}</tr>`;
  }).join('');
  const cols = opts.appsLink ? 8 : 7;

  box.innerHTML = `<div class="dash-viz">
    <div class="pf-head"><div><div class="eyebrow">${bi(...(opts.eyebrow || ['Officials Workspace', 'அலுவலர் பணியிடம்']))}</div><h1 id="${esc(opts.headingId || 'h-dash')}">${bi('Recruitment dashboard', 'ஆட்சேர்ப்புத் தகவல் பலகை')}</h1>
      <p>${scopeTxt}</p></div>
      <div class="pf-actions small text-secondary"><i class="bi bi-arrow-repeat" aria-hidden="true"></i> ${bi('Updated', 'புதுப்பிக்கப்பட்டது')} ${fmtDT(nowIso())}</div></div>
    ${notes.map((x) => `<div class="alert alert-info small py-2"><i class="bi bi-info-circle" aria-hidden="true"></i> ${bi(x[0], x[1])}</div>`).join('')}

    <div class="card mb-3"><div class="card-body py-2"><div class="row g-2 align-items-end" role="search" aria-label="${esc(T('Dashboard filters', 'தகவல் பலகை வடிகட்டிகள்'))}">
      <div class="col-sm-6 col-lg-3"><label class="form-label" for="dfDept">${bi('Department', 'துறை')}</label><select id="dfDept" class="form-select"${deptLocked ? ' disabled' : ''}>${deptOpts}</select></div>
      <div class="col-sm-6 col-lg-3"><label class="form-label" for="dfSub">${bi('Sub-department', 'உட்பிரிவு')}</label><select id="dfSub" class="form-select"${subLocked ? ' disabled' : ''}>${subOpts}</select></div>
      <div class="col-sm-8 col-lg-4"><label class="form-label" for="dfStatus">${bi('Status', 'நிலை')}</label><select id="dfStatus" class="form-select">${statusOpts}</select></div>
      <div class="col-sm-4 col-lg-2 d-grid"><button type="button" class="btn btn-outline-secondary" id="dfReset"><i class="bi bi-arrow-counterclockwise" aria-hidden="true"></i> ${bi('Reset', 'மீட்டமை')}</button></div>
    </div></div></div>

    <div class="row g-2 mb-3">
      ${tile('bi-building', '', bi('Departments', 'துறைகள்'), fmtNum(m.depts.length), m.depts.length === 1 ? deptName(m.depts[0]) : '')}
      ${tile('bi-diagram-3', 'slate', bi('Sub-departments', 'உட்பிரிவுகள்'), fmtNum(m.subs.length), m.subs.length === 1 ? subName(m.subs[0]) : '', unmappedTxt)}
      ${tile('bi-megaphone', 'green', bi('Notifications', 'அறிவிப்புகள்'), fmtNum(m.notifCount), '')}
      ${tile('bi-person-badge', 'amber', bi('Post names', 'பதவிப் பெயர்கள்'), fmtNum(m.postNames), '')}
    </div>

    <div class="row g-3 mb-3">
      <div class="col-xl-8"><section class="card sec-card h-100" aria-labelledby="h-dash-appl">
        <div class="sec-h"><span class="ic"><i class="bi bi-people" aria-hidden="true"></i></span><h2 id="h-dash-appl">${bi('Total applicants', 'மொத்த விண்ணப்பதாரர்கள்')}<span class="sub">${bi('In progress, applied and stage-wise status', 'நடைபெறுபவை, விண்ணப்பித்தவை மற்றும் நிலைவாரியான நிலை')}</span></h2></div>
        <div class="card-body">
          <div class="row g-3 align-items-center">
            <div class="col-md-6"><div class="dash-sun" id="dashSun">${sunburstSvg(t, arcs)}<div class="dash-tip" aria-hidden="true" hidden></div></div>
              ${total ? '' : `<p class="text-center small text-secondary mt-2 mb-0">${bi('No applicants for the selected filters yet.', 'தேர்ந்தெடுத்த வடிகட்டிகளுக்கு இன்னும் விண்ணப்பதாரர்கள் இல்லை.')}</p>`}</div>
            <div class="col-md-6">
              <dl class="dash-sum">
                <div class="tot"><dt>${bi('Total applicants', 'மொத்த விண்ணப்பதாரர்கள்')}</dt><dd>${fmtNum(total)}</dd></div>
                <div><dt>${sw('a-app')}${bi('Applied', 'விண்ணப்பித்தவர்கள்')}</dt><dd>${fmtNum(t.applied)} <span>${pctTxt(t.applied, total)}</span></dd></div>
                <div><dt>${sw('a-ip')}${bi('In progress', 'நடைபெறுகிறது')}</dt><dd>${fmtNum(t.inProgress)} <span>${pctTxt(t.inProgress, total)}</span></dd></div>
              </dl>
              <ul class="dash-legend" aria-label="${esc(T('Chart legend', 'வரைபட விளக்கம்'))}">
                <li>${rampSw()}${bi('Qualified — stage 1 (inner) to 5 (outer)', 'தகுதி — நிலை 1 (உள்) முதல் 5 (வெளி)')}</li>
                <li>${sw('a-n')}${bi('Not qualified', 'தகுதி பெறாதவர்கள்')}</li>
                <li>${sw('a-w')}${bi('Awaiting result / stage not started', 'முடிவு நிலுவை / நிலை தொடங்கவில்லை')}</li>
              </ul>
            </div>
          </div>
          <h3 class="dash-h3">${bi('Stage-wise status of applied candidates', 'விண்ணப்பித்தவர்களின் நிலைவாரியான நிலை')}</h3>
          <div class="table-responsive"><table class="tbl-min dash-stages"><caption class="visually-hidden">${esc(T('Stage-wise status of applied candidates', 'விண்ணப்பித்தவர்களின் நிலைவாரியான நிலை'))}</caption>
            <thead><tr><th scope="col">${bi('Stage', 'நிலை')}</th><th scope="col">${bi('Status', 'நிலை')}</th><th scope="col" class="text-end">${bi('Qualified', 'தகுதி')}</th><th scope="col" class="text-end">${bi('Not qualified', 'தகுதியில்லை')}</th><th scope="col" class="text-end">${bi('Awaiting', 'நிலுவை')}</th></tr></thead>
            <tbody>${stageRows}</tbody></table></div>
        </div></section></div>

      <div class="col-xl-4"><section class="card sec-card h-100" aria-labelledby="h-dash-otr">
        <div class="sec-h"><span class="ic"><i class="bi bi-person-vcard" aria-hidden="true"></i></span><h2 id="h-dash-otr">${bi('OTR count', 'OTR எண்ணிக்கை')}<span class="sub">${bi('One-Time Registrations — whole portal', 'ஒருமுறைப் பதிவுகள் — முழு இணையதளம்')}</span></h2></div>
        <div class="card-body">
          <div class="dash-hero"><div class="v">${fmtNum(otr.registered)}</div><div class="l">${bi('Registered', 'பதிவு செய்தவர்கள்')}</div></div>
          <svg class="dash-seg" width="100%" height="12" role="img" aria-label="${esc(segLabel)}"><defs><clipPath id="dashSegClip"><rect width="100%" height="12" rx="6"/></clipPath></defs>
            ${otr.registered ? `<g clip-path="url(#dashSegClip)">${(() => { let x = 0; return segs.map(([cls, v]) => { if (!v) return ''; const w = (v / otr.registered) * 100, r = `<rect class="seg ${cls}" x="${x.toFixed(3)}%" width="${w.toFixed(3)}%" height="12"/>`; x += w; return r; }).join(''); })()}</g>` : '<rect class="trk" width="100%" height="12" rx="6"/>'}</svg>
          <ul class="dash-otr">
            <li><span class="k">${sw('a-act')}${bi('Active', 'செயலில்')}</span><b>${fmtNum(otr.active)}</b><span class="p">${pctTxt(otr.active, otr.registered)}</span></li>
            <li><span class="k">${bi('Inactive', 'செயலில் இல்லை')}</span><b>${fmtNum(otr.inactive)}</b><span class="p">${pctTxt(otr.inactive, otr.registered)}</span></li>
            <li class="sub"><span class="k">${sw('a-np')}${bi('Non-payment', 'கட்டணம் செலுத்தவில்லை')}</span><b>${fmtNum(otr.nonPayment)}</b><span class="p">${pctTxt(otr.nonPayment, otr.registered)}</span></li>
            <li class="sub"><span class="k">${sw('a-oth')}${bi('Others', 'பிற')}</span><b>${fmtNum(otr.others)}</b><span class="p">${pctTxt(otr.others, otr.registered)}</span></li>
          </ul>
          <p class="small text-secondary mb-0 mt-3">${bi('Not affected by the filters above. Non-payment: registered but the OTR fee is not paid. Others: OTR expired or deactivated.', 'மேலே உள்ள வடிகட்டிகள் பொருந்தாது. கட்டணம் செலுத்தவில்லை: பதிவு செய்தும் OTR கட்டணம் செலுத்தாதவர்கள். பிற: OTR காலாவதியானது அல்லது முடக்கப்பட்டது.')}</p>
        </div></section></div>
    </div>

    <div class="card mb-3"><div class="card-header d-flex flex-wrap align-items-center gap-2"><h2 class="h6 mb-0">${bi('Notifications in this view', 'இந்தப் பார்வையில் உள்ள அறிவிப்புகள்')}</h2><span class="badge text-bg-secondary">${m.byNotif.length}</span></div>
      <div class="table-responsive"><table class="tbl-min dash-notifs"><caption class="visually-hidden">${esc(T('Notifications in this view', 'இந்தப் பார்வையில் உள்ள அறிவிப்புகள்'))}</caption>
        <thead><tr><th scope="col">${bi('Notification', 'அறிவிப்பு')}</th><th scope="col">${bi('Department', 'துறை')}</th><th scope="col">${bi('Posts', 'பதவிகள்')}</th><th scope="col">${bi('Status', 'நிலை')}</th><th scope="col">${bi('Current stage', 'தற்போதைய நிலை')}</th><th scope="col" class="text-end">${bi('In progress', 'நடைபெறுகிறது')}</th><th scope="col" class="text-end">${bi('Applied', 'விண்ணப்பித்தவர்கள்')}</th>${opts.appsLink ? `<th scope="col"><span class="visually-hidden">${bi('Actions', 'செயல்கள்')}</span></th>` : ''}</tr></thead>
        <tbody>${notifRows || `<tr><td colspan="${cols}" class="text-center text-secondary py-4"><i class="bi bi-search" aria-hidden="true"></i> ${bi('No notifications match the filters.', 'வடிகட்டிகளுக்குப் பொருந்தும் அறிவிப்பு இல்லை.')}</td></tr>`}</tbody></table></div>
      <div class="card-footer small text-secondary">${bi('Applicant counts cover only the posts in the selected department and sub-department; each application counts under its first post preference.', 'விண்ணப்பதாரர் எண்ணிக்கை தேர்ந்தெடுத்த துறை மற்றும் உட்பிரிவின் பதவிகளுக்கு மட்டும்; ஒவ்வொரு விண்ணப்பமும் அதன் முதல் பதவி விருப்பத்தின் கீழ் கணக்கிடப்படும்.')}</div></div>
  </div>`;
  applyI18n(box);
  wire(box, arcs);
}

/* ------------------------------ events -------------------------------- */
function rerender(focusId) {
  if (!last) return;
  render(last.box, last.opts);
  const el = focusId && document.getElementById(focusId);
  if (el) el.focus();
}
function wire(box, arcs) {
  $('#dfDept', box).addEventListener('change', (e) => { F.dept = e.target.value; F.sub = ''; rerender('dfDept'); });
  $('#dfSub', box).addEventListener('change', (e) => { F.sub = e.target.value; rerender('dfSub'); });
  $('#dfStatus', box).addEventListener('change', (e) => { F.status = e.target.value; rerender('dfStatus'); });
  $('#dfReset', box).addEventListener('click', () => { F.dept = ''; F.sub = ''; F.status = 'ACTIVE'; rerender('dfReset'); });

  // tooltip: pointer hover and keyboard focus show the same card
  const sun = $('#dashSun', box), tip = $('.dash-tip', sun);
  let on = null;
  const hide = () => { tip.hidden = true; sun.classList.remove('hovering'); if (on) on.classList.remove('on'); on = null; };
  const show = (el, x, y) => {
    const a = arcs[+el.dataset.i]; if (!a) return;
    if (on !== el) {
      if (on) on.classList.remove('on');
      on = el; el.classList.add('on'); sun.classList.add('hovering');
      tip.innerHTML = `<div class="t">${esc(a.label)}</div><div class="v">${fmtNum(a.v)}</div>${a.tip}`;
      tip.hidden = false;
    }
    const W = sun.clientWidth, H = sun.clientHeight, w = tip.offsetWidth, h = tip.offsetHeight;
    tip.style.left = `${Math.max(0, x + 14 + w > W ? x - w - 14 : x + 14)}px`;
    tip.style.top = `${Math.min(Math.max(0, y + 14), Math.max(0, H - h))}px`;
  };
  sun.addEventListener('pointermove', (e) => {
    const el = e.target.closest('.arc'); if (!el) { hide(); return; }
    const r = sun.getBoundingClientRect(); show(el, e.clientX - r.left, e.clientY - r.top);
  });
  sun.addEventListener('pointerleave', hide);
  sun.addEventListener('focusin', (e) => {
    const el = e.target.closest('.arc'); if (!el) return;
    const r = sun.getBoundingClientRect(), b = el.getBoundingClientRect();
    show(el, b.left + b.width / 2 - r.left, b.top + b.height / 2 - r.top);
  });
  sun.addEventListener('focusout', hide);
  sun.addEventListener('keydown', (e) => { if (e.key === 'Escape') hide(); });
}

/* ------------------------------ export -------------------------------- */
window.Dashboard = {
  render,
  refresh: () => rerender(null),
  addSource: (fn) => { SOURCES.push(fn); },
  addOtrSource: (fn) => { OTR_SOURCES.push(fn); },
  notes,
  STAGES, RESULTS, phaseOf,
};
})();
