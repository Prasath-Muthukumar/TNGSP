/* =====================================================================
   TNGSRP — Super admin console (admin/superadmin.html).
   The super admin manages the department users and sees the recruitment
   dashboard of every department (window.Dashboard, dashboard.js).
   Sign-in: TN.officers entries with role 'SUPER_ADMIN' (server login once
   connected). The session (db.superAdmin) is separate from department users
   (db.officer, admin/admin.html) and from candidate (OTR) logins.
   Depends on assets/js/portal/core.js (window.TN) and dashboard.js.
   ===================================================================== */
(() => {
'use strict';
const { $, $$, esc, nowIso, T, TP, bi, applyI18n, R, E, ERR, FIELDS, validateAll, enhance, disposeIn, mountCaptcha, toast, persist, sha256, control, addAudit } = TN;

const req = (v) => (String(v ?? '').trim() ? null : ERR.req);
Object.assign(FIELDS, {
  saUser: { rules: [R.req, ['Super admin user ID issued by TNGSRP', 'TNGSRP வழங்கிய மேலாண் நிர்வாகி பயனர் குறியீடு'], ['Department users sign in on the Officials workspace', 'துறைப் பயனர்கள் அலுவலர் பணியிடத்தில் உள்நுழைவார்கள்']], validate: req },
  saPw: { rules: [R.req, ['Password issued with the super admin user ID', 'பயனர் குறியீட்டுடன் வழங்கப்பட்ட கடவுச்சொல்'], ['Locked after 5 wrong attempts', '5 தவறான முயற்சிகளுக்குப் பின் பூட்டப்படும்']], validate: req },
  saCaptcha: { rules: [R.req, ['Type the 6 characters shown (not case-sensitive)', 'காட்டப்படும் 6 எழுத்துகளை உள்ளிடவும்']], validate: (v, fld) => (!v ? ERR.req : v.trim().toLowerCase() !== String(fld._answer).toLowerCase() ? E('CAPTCHA does not match', 'CAPTCHA பொருந்தவில்லை') : null) },
});

/* ------------------------------ session ------------------------------- */
const admin = () => TN.db.superAdmin || null;
const actor = () => { const a = admin(); return a ? `${a.id} · ${a.name}` : 'system'; };
let fails = 0;

/* ------------------------------ login --------------------------------- */
function renderLogin() {
  const box = $('#loginBody'); disposeIn(box);
  box.innerHTML = `<div class="card gate-card elev-3"><div class="card-header bg-navy-grad"><h1 id="h-login" class="h6 text-white mb-0"><i class="bi bi-shield-lock" aria-hidden="true"></i> ${bi('Super admin login', 'மேலாண் நிர்வாகி உள்நுழைவு')}</h1></div>
    <div class="card-body"><p class="small text-secondary">${bi('For the TNGSRP super admin, who manages the department users. Department users sign in on the Officials workspace.', 'துறைப் பயனர்களை நிர்வகிக்கும் TNGSRP மேலாண் நிர்வாகிக்கு மட்டும். துறைப் பயனர்கள் அலுவலர் பணியிடத்தில் உள்நுழைவார்கள்.')}
      <a href="admin.html">${bi('Officials workspace', 'அலுவலர் பணியிடம்')}</a></p>
      <div id="saError" class="alert alert-danger small d-none" role="alert"></div>
      <form id="saForm" novalidate class="d-grid gap-2">
        <div class="fld" data-field="saUser"><label class="form-label" for="saUser">${bi('Super admin user ID', 'மேலாண் நிர்வாகி பயனர் குறியீடு')} <span class="req">*</span></label><input id="saUser" class="form-control" autocomplete="username"></div>
        <div class="fld" data-field="saPw"><label class="form-label" for="saPw">${bi('Password', 'கடவுச்சொல்')} <span class="req">*</span></label><div class="input-group"><input id="saPw" type="password" class="form-control" autocomplete="current-password"><button type="button" class="btn btn-outline-secondary" data-pwtoggle="saPw" aria-label="Show password"><i class="bi bi-eye" aria-hidden="true"></i></button></div></div>
        <div class="fld" data-field="saCaptcha"><label class="form-label" for="saCaptcha">CAPTCHA <span class="req">*</span></label><div class="d-flex flex-wrap align-items-center gap-2" data-captcha="saCaptcha"></div></div>
        <button type="submit" class="btn btn-primary"><i class="bi bi-box-arrow-in-right" aria-hidden="true"></i> ${bi('Login', 'உள்நுழை')}</button>
      </form></div></div>`;
  $$('[data-captcha]', box).forEach(mountCaptcha);
  enhance(box);
  $('#saForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const errs = validateAll($('#saForm')); if (errs.length) { const c = control(errs[0].fld); c && c.focus(); return; }
    const err = (m) => { $('#saError').textContent = TP(m); $('#saError').classList.remove('d-none'); $('.fld[data-field="saCaptcha"]')._refresh(); };
    const list = (TN.officers || []).filter((x) => x.role === 'SUPER_ADMIN');
    if (!list.length) return err(['Super admin login is not connected yet. Contact the system administrator.', 'மேலாண் நிர்வாகி உள்நுழைவு இன்னும் இணைக்கப்படவில்லை. கணினி நிர்வாகியைத் தொடர்பு கொள்ளவும்.']);
    if (fails >= 5) return err(['Account locked after 5 failed attempts. Contact the system administrator.', '5 தோல்வி முயற்சிகளுக்குப் பின் கணக்கு பூட்டப்பட்டது. கணினி நிர்வாகியைத் தொடர்பு கொள்ளவும்.']);
    const o = list.find((x) => x.user === $('#saUser').value.trim().toLowerCase());
    if (!o || o.pwHash !== sha256($('#saPw').value)) { fails += 1; return err([`Invalid user ID or password. (${5 - fails} attempt(s) left)`, `தவறான பயனர் குறியீடு அல்லது கடவுச்சொல். (${5 - fails} முயற்சி மீதம்)`]); }
    fails = 0;
    TN.db.superAdmin = { id: o.id, user: o.user, name: o.name, desig: o.desig, role: 'SUPER_ADMIN', at: nowIso() };
    addAudit(actor(), 'Super admin login', 'Session', `${o.user} signed in to the Super admin console`); persist();
    toast(T(`Welcome, ${o.name}`, `வரவேற்கிறோம், ${o.name}`)); TN.renderHeaderUser(); route();
  });
  setTimeout(() => { const u = $('#saUser'); u && u.focus({ preventScroll: true }); }, 50);
}
function renderChip() {
  const a = admin();
  if (!a) return `<span class="small text-secondary"><i class="bi bi-shield-lock" aria-hidden="true"></i> ${bi('Super admin only', 'மேலாண் நிர்வாகிக்கு மட்டும்')}</span>`;
  return `<div class="officer-chip"><span class="av" aria-hidden="true">${esc(a.name.split(/[ .]+/).filter(Boolean).slice(-2).map((s) => s[0]).join(''))}</span><div class="small lh-sm"><div class="fw-semibold">${esc(a.name)}</div><div class="text-secondary">${bi(a.desig[0], a.desig[1])}</div></div></div>
    <button type="button" class="btn btn-sm btn-logout" id="btnSaLogout"><i class="bi bi-box-arrow-right" aria-hidden="true"></i> ${bi('Logout', 'வெளியேறு')}</button>`;
}

/* ------------------------------ router -------------------------------- */
function showView(id) { $$('.view').forEach((v) => v.classList.toggle('d-none', v.id !== `view-${id}`)); }
function route() {
  if (!admin()) { renderLogin(); showView('login'); return; }
  Dashboard.render($('#dashBody'), { scope: null, eyebrow: ['Super admin console', 'மேலாண் நிர்வாகி தளம்'] });
  showView('dash');
}

/* ------------------------------ init ---------------------------------- */
function init() {
  TN.wireShell({
    renderUser: renderChip,
    onHeader: () => {
      const b = $('#btnSaLogout');
      if (b) b.onclick = () => { addAudit(actor(), 'Super admin logout', 'Session', `${admin().user} signed out`); TN.db.superAdmin = null; persist(); toast(T('Logged out successfully', 'வெற்றிகரமாக வெளியேறினீர்கள்'), 'info'); TN.renderHeaderUser(); route(); };
    },
    onLangChange: route,
    // refresh the dashboard live; leave a half-typed login form alone
    onExternalChange: () => { TN.renderHeaderUser(); if (admin() || $('#view-login').classList.contains('d-none')) route(); },
  });
  document.addEventListener('click', (e) => {
    const t = e.target.closest('[data-pwtoggle]'); if (!t) return;
    const i = $(`#${t.dataset.pwtoggle}`), show = i.type === 'password';
    i.type = show ? 'text' : 'password'; t.innerHTML = `<i class="bi ${show ? 'bi-eye-slash' : 'bi-eye'}" aria-hidden="true"></i>`;
  });
  applyI18n(document);
  route();
}
document.readyState === 'loading' ? document.addEventListener('DOMContentLoaded', init) : init();
})();
