/* =====================================================================
   TNGSRP — Officials Workspace (admin.html): Recruitment Notification
   Configurator.
   Layout:
     Full-Width Rows (col-12):
       1. Schedule (with individual Save button)
       2. Notification Details (with individual Save button)
       3. Posts (with individual Save button)
       4. Scheme of Selection Note & Examination Fee (with individual Save button)
     [NOTE: Eligibility & Fee Rules Engine sidebar/modal & publish gate are
      currently disabled/commented out and can be re-enabled anytime.]
   Applications received: #apps/<notification id> lists every application
   for a notification (preview and payment receipt from window.AppView).
   Dashboard (#dash, the landing view): window.Dashboard (dashboard.js), fixed
   to the department of the signed-in department user (TN.officers[].dept /
   subDept). Super admin IDs sign in on admin/superadmin.html instead.
   Officer accounts come from TN.officers (server login once connected).
   Depends on assets/js/portal/core.js (window.TN) and
   assets/js/portal/application-view.js (window.AppView).
   ===================================================================== */
(() => {
'use strict';
const { $, $$, esc, nowIso, fmtDate, fmtDT, relDate, pad, T, TP, bi, applyI18n, R, E, ERR, FIELDS, val, validateFld, validateAll, enhance, disposeIn,
  mountCaptcha, confirmDialog, toast, persist, sendMsg, randInt, sha256, control,
  DISTRICTS, QUALS, COMMS, STAGES, ALL_GENDERS, NOTIF_STAGE, notifStatusBadge, julyFirst, AGE_PC, RLX_PC,
  notifs, findNotif, appsFor, addAudit, addNews, cutoffOf } = TN;

/* ------------------------------ helpers ------------------------------- */
const fmtNum = (n) => Number(n || 0).toLocaleString('en-IN');
const intOf = (v) => (/^\d+$/.test(String(v ?? '').trim()) ? +v : 0);
const addDays = (iso, k) => { const d = new Date(iso + 'T00:00:00'); d.setDate(d.getDate() + k); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const yearOf = (iso) => { const d = new Date(String(iso) + 'T00:00:00'); return isNaN(d) ? new Date().getFullYear() : d.getFullYear(); };
const go = (h) => { if (location.hash === `#${h}`) route(); else location.hash = h; };
const GENDER_TA = { Male: 'ஆண்', Female: 'பெண்', Transgender: 'மூன்றாம் பாலினத்தவர்' };
const QUAL_OPTS = ['SSLC', 'HSC', 'DIPLOMA', 'UG', 'PG'];
const PWBD_OPTS = [
  ['ANY', ['Applicable (General + PwBD)', 'பொருந்தும் (பொது + மாற்றுத்திறனாளி)']],
  ['ONLY', ['PwBD Candidates Only', 'மாற்றுத்திறனாளிகளுக்கு மட்டும்']],
  ['EXCLUDE', ['Not Applicable (Exclude PwBD)', 'பொருந்தாது (மாற்றுத்திறனாளிகள் தவிர)']],
];
const REC_TYPE_OPTS = [
  ['COMMON', ['Common Recruitment', 'பொது ஆட்சேர்ப்பு']],
  ['JOINT', ['Joint Recruitment', 'கூட்டு ஆட்சேர்ப்பு']],
];
const appCount = (id) => appsFor(id).filter((x) => x.a.status !== 'DRAFT').length;

/* ------------------------------ officer session ----------------------- */
const officer = () => TN.db.officer;
const actor = () => { const o = officer(); return o ? `${o.id} · ${o.name}` : 'system'; };
let offFails = 0;

/* ------------------------------ form state ---------------------------- */
const F = { editing: null, readOnly: false, docFile: null, rules: [], editingRuleId: null, savedSections: {}, rulesCollapsed: false };
let seq = 0;
let ruleModalInst = null;
const others = () => notifs().filter((n) => !F.editing || n.id !== F.editing.id);
const formYear = () => yearOf(val('nfStart') || relDate(0));

/* ------------------------------ validators ---------------------------- */
const req = (v) => (String(v ?? '').trim() ? null : ERR.req);
const intV = (min, max) => (v) => {
  const s = String(v ?? '').trim(); if (s === '') return ERR.req;
  if (!/^-?\d+(\.\d+)?$/.test(s)) return E('Enter a valid number', 'சரியான எண்ணை உள்ளிடவும்');
  if (!/^-?\d+$/.test(s)) return E('Whole numbers only', 'முழு எண்கள் மட்டும்');
  if (+s < min) return E(`Must be at least ${min}`, `குறைந்தது ${min} இருக்க வேண்டும்`);
  return +s > max ? E(`Must not exceed ${max}`, `${max}-ஐ மீறக் கூடாது`) : null;
};
const dateV = (v) => (!v ? ERR.req : isNaN(new Date(v)) ? E('Enter a valid date', 'சரியான தேதியை உள்ளிடவும்') : null);
const lenV = (min, max, minMsg) => (v) => { v = String(v || '').trim(); if (!v) return ERR.req; if (v.length < min) return minMsg; return v.length > max ? E(`Maximum ${max} characters`, `அதிகபட்சம் ${max} எழுத்துகள்`) : null; };
const checkedVals = (fld) => $$('input[type=checkbox]:checked', fld).map((i) => i.value);
const setChecks = (fld, vals) => { $$('input[type=checkbox]', fld).forEach((i) => { i.checked = vals.includes(i.value); }); fld.dispatchEvent(new Event('change', { bubbles: true })); };
const rowIndex = (fld, sel) => $$(sel).indexOf(fld.closest(sel));
const NO_RE = /^TNGSRP\/[A-Z0-9/-]+$/, CODE_RE = /^[A-Z]{2,4}\d{2}$/, POST_RE = /^[A-Z][A-Z0-9-]{1,9}$/;

const readPostRows = () => $$('#postRows [data-post-row]').map((r, idx) => ({
  idx,
  pid: r.dataset.postId,
  code: $('[data-k="code"]', r).value.trim().toUpperCase(),
  en: $('[data-k="en"]', r).value.trim(),
  ta: $('[data-k="ta"]', r).value.trim(),
}));

const DATE_RULE = ['Valid calendar date (DD.MM.YYYY picker)', 'சரியான தேதி'];
Object.assign(FIELDS, {
  // officer login
  offUser: { rules: [R.req, ['Officer user ID issued by TNGSRP', 'TNGSRP வழங்கிய அலுவலர் பயனர் குறியீடு'], ['Separate from candidate (OTR) logins', 'விண்ணப்பதாரர் (OTR) உள்நுழைவிலிருந்து தனி']], validate: req },
  offPw: { rules: [R.req, ['Password issued with the officer user ID', 'அலுவலர் பயனர் குறியீட்டுடன் வழங்கப்பட்ட கடவுச்சொல்'], ['Locked after 5 wrong attempts', '5 தவறான முயற்சிகளுக்குப் பின் பூட்டப்படும்']], validate: req },
  offCaptcha: { rules: [R.req, ['Type the 6 characters shown (not case-sensitive)', 'காட்டப்படும் 6 எழுத்துகளை உள்ளிடவும்']], validate: (v, fld) => (!v ? ERR.req : v.trim().toLowerCase() !== String(fld._answer).toLowerCase() ? E('CAPTCHA does not match', 'CAPTCHA பொருந்தவில்லை') : null) },

  // 1. schedule
  nfStart: { rules: [R.req, DATE_RULE, ['Sets the notification year', 'அறிவிப்பு ஆண்டை அமைக்கும்']], validate: dateV },
  nfEnd: { rules: [R.req, DATE_RULE, ['On or after the opening date', 'தொடக்கத் தேதி அல்லது அதற்குப் பின்']], validate: (v) => dateV(v) || (val('nfStart') && v < val('nfStart') ? E('Closing date must be on or after the opening date', 'முடிவுத் தேதி தொடக்கத் தேதிக்குப் பின் அல்லது அதே நாளாக இருக்க வேண்டும்') : null) },
  nfExam: { rules: [['Optional — shown on the recruitment calendar when published', 'விருப்பம் — வெளியிடும்போது நாட்காட்டியில் காட்டப்படும்'], ['Must be after the application closing date', 'விண்ணப்ப முடிவுத் தேதிக்குப் பின் இருக்க வேண்டும்']], 
    validate: (v) => (!v ? null : isNaN(new Date(v)) ? E('Enter a valid date', 'சரியான தேதியை உள்ளிடவும்') : (val('nfEnd') && v <= val('nfEnd')) ? E('Exam date must be after the application closing date', 'தேர்வுத் தேதி விண்ணப்ப முடிவுத் தேதிக்குப் பின் இருக்க வேண்டும்') : null) },

  // 2. notification details & document upload
  nfNo: { rules: [R.req, ['Format: TNGSRP/CR/PC/01/2026 — capitals, digits, “/” and “-”', 'வடிவம்: TNGSRP/CR/PC/01/2026 — பெரிய எழுத்துகள், எண்கள், “/”, “-”'], ['Maximum 60 characters', 'அதிகபட்சம் 60 எழுத்துகள்'], ['Must be unique across all notifications', 'அனைத்து அறிவிப்புகளிலும் தனித்துவமாக இருக்க வேண்டும்'], R.upper], 
    validate: (v) => { v = String(v || '').trim().toUpperCase(); if (!v) return ERR.req; if (v.length > 60) return E('Maximum 60 characters', 'அதிகபட்சம் 60 எழுத்துகள்'); if (!NO_RE.test(v)) return E('Use the format TNGSRP/CR/PC/01/2026 (capitals, digits, “/” and “-”)', 'TNGSRP/CR/PC/01/2026 வடிவத்தில் உள்ளிடவும் (பெரிய எழுத்துகள், எண்கள், “/”, “-”)'); return others().some((n) => n.no === v) ? E('This notification number already exists', 'இந்த அறிவிப்பு எண் ஏற்கனவே உள்ளது') : null; } },
  nfCode: { rules: [R.req, ['2–4 capital letters + 2-digit year, e.g. PC27', '2–4 பெரிய எழுத்துகள் + 2 இலக்க ஆண்டு, எ.கா. PC27'], ['Used in application numbers: PC27 → PC27000101', 'விண்ணப்ப எண்களில்: PC27 → PC27000101'], ['Must not be used by another notification', 'வேறு அறிவிப்பில் பயன்பாட்டில் இருக்கக் கூடாது'], R.upper], 
    validate: (v) => { v = String(v || '').trim().toUpperCase(); if (!v) return ERR.req; if (!CODE_RE.test(v)) return E('2–4 capital letters followed by the 2-digit year, e.g. HG27', '2–4 பெரிய எழுத்துகள் + 2 இலக்க ஆண்டு, எ.கா. HG27'); return others().some((n) => n.code === v) ? E('This code is already used by another notification', 'இந்தக் குறியீடு வேறு அறிவிப்பில் பயன்பாட்டில் உள்ளது') : null; } },
  nfTitleEn: { rules: [R.req, ['10 – 200 characters', '10 – 200 எழுத்துகள்'], ['Shown on the portal, application and call letters', 'இணையதளம், விண்ணப்பம், அழைப்புக் கடிதங்களில் காட்டப்படும்']], validate: lenV(10, 200, E('Enter the full title (at least 10 characters)', 'முழுத் தலைப்பை உள்ளிடவும் (குறைந்தது 10 எழுத்துகள்)')) },
  nfTitleTa: { rules: [R.req, ['Title in Tamil — 5 – 250 characters', 'தமிழில் தலைப்பு — 5 – 250 எழுத்துகள்']], validate: lenV(5, 250, E('Enter the title in Tamil', 'தலைப்பைத் தமிழில் உள்ளிடவும்')) },
  nfShortEn: { rules: [R.req, ['3 – 80 characters (news ticker, calendar, SMS)', '3 – 80 எழுத்துகள் (செய்தி, நாட்காட்டி, SMS)']], validate: lenV(3, 80, ERR.req) },
  nfShortTa: { rules: [R.req, ['2 – 100 characters, in Tamil', '2 – 100 எழுத்துகள், தமிழில்']], validate: lenV(2, 100, ERR.req) },
  nfDoc: { rules: [['Optional PDF upload (max 5 MB)', 'விருப்ப PDF பதிவேற்றம் (அதிகபட்சம் 5 MB)'], ['Published alongside the notification on the portal', 'இணையதளத்தில் அறிவிப்புடன் வெளியிடப்படும்']],
    get: () => F.docFile,
    
    validate: (doc) => {
      if (!doc) return null;
      if (doc.type && doc.type !== 'application/pdf' && !/\.pdf$/i.test(doc.name)) return E('Only PDF files are allowed', 'PDF கோப்புகள் மட்டுமே அனுமதிக்கப்படும்');
      if (doc.size > 5 * 1024 * 1024) return E('File size must not exceed 5 MB', 'கோப்பின் அளவு 5 MB-க்கு மிகாமல் இருக்க வேண்டும்');
      return null;
    } },

  // 3. posts (repeatable)
  postCode: { rules: [R.req, ['2–10 capitals / digits / “-”, starting with a letter (e.g. AR, SI-TK)', '2–10 பெரிய எழுத்துகள் / எண்கள் / “-” (எ.கா. AR, SI-TK)'], ['Unique within the notification', 'அறிவிப்பிற்குள் தனித்துவமானது'], R.upper], 
    validate: (v) => { v = String(v || '').trim().toUpperCase(); if (!v) return ERR.req; if (!POST_RE.test(v)) return E('2–10 capitals / digits, e.g. AR or SI-TK', '2–10 பெரிய எழுத்துகள் / எண்கள், எ.கா. AR அல்லது SI-TK'); return $$('#postRows [data-k="code"]').filter((i) => i.value.trim().toUpperCase() === v).length > 1 ? E('Duplicate post code', 'பதவிக் குறியீடு மீண்டும் வருகிறது') : null; } },
  postEn: { rules: [R.req, ['Post name in English — at least 3 characters', 'ஆங்கிலத்தில் பதவிப் பெயர் — குறைந்தது 3 எழுத்துகள்']], validate: lenV(3, 120, ERR.req) },
  postTa: { rules: [R.req, ['Post name in Tamil — at least 2 characters', 'தமிழில் பதவிப் பெயர் — குறைந்தது 2 எழுத்துகள்']], validate: lenV(2, 150, ERR.req) },

  // 4. scheme of selection note & examination fee
  nfFee: { rules: [R.req, ['Whole rupees (0 = Fee Exempt / Free)', 'முழு ரூபாய் (0 = கட்டண விலக்கு)']], validate: intV(0, 10000) },
  nfBroEn: { rules: [['Optional', 'விருப்பம்'], ['Maximum 600 characters', 'அதிகபட்சம் 600 எழுத்துகள்']], validate: (v) => (String(v || '').length > 600 ? E('Maximum 600 characters', 'அதிகபட்சம் 600 எழுத்துகள்') : null) },
  nfBroTa: { rules: [['Optional (defaults to the English note)', 'விருப்பம் (இல்லையெனில் ஆங்கிலக் குறிப்பு)'], ['Maximum 800 characters', 'அதிகபட்சம் 800 எழுத்துகள்']], validate: (v) => (String(v || '').length > 800 ? E('Maximum 800 characters', 'அதிகபட்சம் 800 எழுத்துகள்') : null) },

  /* ---- DISABLED FOR NOW: Rule Engine Modal validators (uncomment to re-enable) ----
  rlName: { rules: [R.req, ['Short descriptive name for this rule (e.g. General / OC Rule, SC/ST Fee Exempt Rule)', 'விதிக்கான சுருக்கப் பெயர் (எ.கா. பொதுப் பிரிவு விதி, SC/ST கட்டண விலக்கு விதி)']], validate: lenV(3, 100, ERR.req) },
  rlRecType: { rules: [R.req], validate: req },
  rlCastes: { rules: [R.req, ['Select one or more castes/communities covered by this rule', 'இந்த விதியின் கீழ் வரும் ஒன்று அல்லது அதற்கு மேற்பட்ட சமூகங்களைத் தேர்ந்தெடுக்கவும்']], get: checkedVals, validate: (v) => (v.length ? null : E('Select at least one caste/community', 'குறைந்தது ஒரு சமூகத்தைத் தேர்ந்தெடுக்கவும்')) },
  rlAgeMin: { rules: [R.req, ['16 – 45 years', '16 – 45 ஆண்டுகள்']], validate: intV(16, 45) },
  rlAgeMax: { rules: [R.req, ['18 – 60 years; must exceed minimum age', '18 – 60 ஆண்டுகள்; குறைந்தபட்ச வயதை விட அதிகமாக இருக்க வேண்டும்']], 
    validate: (v) => {
      const e = intV(18, 60)(v); if (e) return e;
      const mi = intOf(val('rlAgeMin'));
      return +v <= mi ? E('Upper age must be greater than minimum age', 'உச்ச வயது குறைந்தபட்ச வயதை விட அதிகமாக இருக்க வேண்டும்') : null;
    } },
  rlCutoff: { rules: [R.req, DATE_RULE], validate: dateV },
  rlFee: { rules: [R.req, ['Whole rupees (0 = Fee Exempt / Free)', 'முழு ரூபாய் (0 = கட்டண விலக்கு)']], validate: intV(0, 10000) },
  rlDistricts: { rules: [['Leave unchecked for All Districts, or tick specific districts', 'அனைத்து மாவட்டங்களுக்கும் தேர்வு செய்யாமல் விடவும், அல்லது குறிப்பிட்ட மாவட்டங்களைத் தேர்வு செய்யவும்']], get: checkedVals, },
  rlQual: { rules: [R.req], validate: req },
  rlGenders: { rules: [R.req], get: checkedVals, validate: (v) => (v.length ? null : E('Select at least one gender', 'குறைந்தது ஒரு பாலினத்தைத் தேர்ந்தெடுக்கவும்')) },
  rlPwbd: { rules: [R.req], validate: req },
  ---- END DISABLED Rule Engine Modal validators ---- */

  // withdraw reason (confirm dialog)
  wdReason: { rules: [R.req, ['At least 20 characters, maximum 500', 'குறைந்தது 20, அதிகபட்சம் 500 எழுத்துகள்'], ['Recorded in the audit trail; applicants are informed by SMS', 'தணிக்கையில் பதிவாகும்; விண்ணப்பதாரர்களுக்கு SMS']], 
    validate: (v) => { v = String(v || '').trim(); return !v ? ERR.req : v.length < 20 ? E(`Enter at least 20 characters (${v.length}/20)`, `குறைந்தது 20 எழுத்துகள் (${v.length}/20)`) : v.length > 500 ? E('Maximum 500 characters', 'அதிகபட்சம் 500 எழுத்துகள்') : null; } },
});

/* ------------------------------ LOGIN (officer gate) ------------------ */
function renderLogin() {
  const box = $('#loginBody'); disposeIn(box);
  box.innerHTML = `<div class="card gate-card elev-3"><div class="card-header bg-navy-grad"><h1 id="h-login" class="h6 text-white mb-0"><i class="bi bi-shield-lock" aria-hidden="true"></i> ${bi('Officials login', 'அலுவலர் உள்நுழைவு')}</h1></div>
    <div class="card-body"><p class="small text-secondary">${bi('This workspace is for TNGSRP officials only. It uses a separate session from candidate (OTR) logins.', 'இந்தப் பணியிடம் TNGSRP அலுவலர்களுக்கு மட்டும். இது விண்ணப்பதாரர் (OTR) உள்நுழைவிலிருந்து தனி அமர்வைப் பயன்படுத்துகிறது.')}</p>
      <div id="offError" class="alert alert-danger small d-none" role="alert"></div>
      <form id="offForm" novalidate class="d-grid gap-2">
        <div class="fld" data-field="offUser"><label class="form-label" for="offUser">${bi('Officer user ID', 'அலுவலர் பயனர் குறியீடு')} <span class="req">*</span></label><input id="offUser" class="form-control" autocomplete="username"></div>
        <div class="fld" data-field="offPw"><label class="form-label" for="offPw">${bi('Password', 'கடவுச்சொல்')} <span class="req">*</span></label><div class="input-group"><input id="offPw" type="password" class="form-control" autocomplete="current-password"><button type="button" class="btn btn-outline-secondary" data-pwtoggle="offPw" aria-label="Show password"><i class="bi bi-eye" aria-hidden="true"></i></button></div></div>
        <div class="fld" data-field="offCaptcha"><label class="form-label" for="offCaptcha">CAPTCHA <span class="req">*</span></label><div class="d-flex flex-wrap align-items-center gap-2" data-captcha="offCaptcha"></div></div>
        <button type="submit" class="btn btn-primary"><i class="bi bi-box-arrow-in-right" aria-hidden="true"></i> ${bi('Login', 'உள்நுழை')}</button>
      </form>
</div>
    </div></div>`;
  $$('[data-captcha]', box).forEach(mountCaptcha);
  enhance(box);
  $('#offForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const errs = validateAll($('#offForm')); if (errs.length) { const c = control(errs[0].fld); c && c.focus(); return; }
    const err = (m) => { $('#offError').textContent = TP(m); $('#offError').classList.remove('d-none'); $('.fld[data-field="offCaptcha"]')._refresh(); };
    if (!(TN.officers || []).length) return err(['Officer login is not connected yet. Contact the system administrator.', 'அலுவலர் உள்நுழைவு இன்னும் இணைக்கப்படவில்லை. நிர்வாகியைத் தொடர்பு கொள்ளவும்.']);
    if (offFails >= 5) return err(['Account locked after 5 failed attempts. Contact the system administrator.', '5 தோல்வி முயற்சிகளுக்குப் பின் கணக்கு பூட்டப்பட்டது. நிர்வாகியைத் தொடர்பு கொள்ளவும்.']);
    const o = (TN.officers || []).find((x) => x.user === $('#offUser').value.trim().toLowerCase());
    if (!o || o.pwHash !== sha256($('#offPw').value)) { offFails += 1; return err([`Invalid user ID or password. (${5 - offFails} attempt(s) left)`, `தவறான பயனர் குறியீடு அல்லது கடவுச்சொல். (${5 - offFails} முயற்சி மீதம்)`]); }
    if (o.role === 'SUPER_ADMIN') return err(['This is a super admin user ID. Sign in on the Super admin console (admin/superadmin.html).', 'இது மேலாண் நிர்வாகி பயனர் குறியீடு. மேலாண் நிர்வாகி தளத்தில் (admin/superadmin.html) உள்நுழையவும்.']);
    offFails = 0;
    TN.db.officer = { id: o.id, user: o.user, name: o.name, desig: o.desig, role: o.role || 'DEPT', dept: o.dept || null, subDept: o.subDept || null, at: nowIso() };
    addAudit(actor(), 'Officer login', 'Session', `${o.user} signed in to the Officials workspace`); persist();
    toast(T(`Welcome, ${o.name}`, `வரவேற்கிறோம், ${o.name}`)); TN.renderHeaderUser(); go(location.hash.replace(/^#/, '') && location.hash !== '#login' ? location.hash.slice(1) : 'dash');
  });
  setTimeout(() => { const u = $('#offUser'); u && u.focus({ preventScroll: true }); }, 50);
}
function renderOfficerChip() {
  const o = officer();
  if (!o) return `<span class="small text-secondary"><i class="bi bi-shield-lock" aria-hidden="true"></i> ${bi('Officials only', 'அலுவலர்களுக்கு மட்டும்')}</span>`;
  return `<div class="officer-chip"><span class="av" aria-hidden="true">${esc(o.name.split(/[ .]+/).filter(Boolean).slice(-2).map((s) => s[0]).join(''))}</span><div class="small lh-sm"><div class="fw-semibold">${esc(o.name)}</div><div class="text-secondary">${bi(o.desig[0], o.desig[1])}</div></div></div>
    <button type="button" class="btn btn-sm btn-logout" id="btnOffLogout"><i class="bi bi-box-arrow-right" aria-hidden="true"></i> ${bi('Logout', 'வெளியேறு')}</button>`;
}

/* ------------------------------ LIST ---------------------------------- */
const L = { q: '', status: '' };
function renderList() {
  const box = $('#listBody'); disposeIn(box);
  const all = notifs(), pub = all.filter((n) => n.status === 'PUBLISHED');
  const q = L.q.trim().toLowerCase();
  const rows = all.filter((n) => (!L.status || n.status === L.status) && (!q || `${n.id} ${n.no} ${n.code} ${n.title[0]} ${n.title[1]} ${(n.short || n.title)[0]}`.toLowerCase().includes(q)));
  const stat = (en, ta, v, icon, tone = '') => `<div class="col-6 col-lg-3"><div class="card stat-card h-100"><span class="ic ${tone}"><i class="bi ${icon}" aria-hidden="true"></i></span><div><div class="v">${v}</div><div class="l">${bi(en, ta)}</div></div></div></div>`;
  const act = (n) => {
    const canDelete = !n.locked && appCount(n.id) === 0;
    return `<div class="d-flex flex-wrap gap-1">
      ${n.status === 'DRAFT'
        ? `<button type="button" class="btn btn-sm btn-outline-primary" data-act="edit" data-id="${n.id}"><i class="bi bi-pencil-square" aria-hidden="true"></i> ${bi('Configure', 'அமை')}</button>
           <button type="button" class="btn btn-sm btn-gold" data-act="publish" data-id="${n.id}"><i class="bi bi-rocket-takeoff" aria-hidden="true"></i> ${bi('Publish', 'வெளியிடு')}</button>`
        : `<button type="button" class="btn btn-sm btn-outline-secondary" data-act="view" data-id="${n.id}"><i class="bi bi-eye" aria-hidden="true"></i> ${bi('View', 'காண்க')}</button>
           <a class="btn btn-sm btn-primary" href="#apps/${n.id}"><i class="bi bi-people" aria-hidden="true"></i> ${bi('Applications', 'விண்ணப்பங்கள்')}</a>`}
      ${n.status === 'PUBLISHED' && !n.locked ? `<button type="button" class="btn btn-sm btn-outline-danger" data-act="withdraw" data-id="${n.id}"><i class="bi bi-slash-circle" aria-hidden="true"></i> ${bi('Withdraw', 'திரும்பப் பெறு')}</button>` : ''}
      ${n.status !== 'ARCHIVED' && n.status !== 'DRAFT' ? `<button type="button" class="btn btn-sm btn-outline-secondary" data-act="archive" data-id="${n.id}"><i class="bi bi-archive" aria-hidden="true"></i> ${bi('Archive', 'காப்பகம்')}</button>` : ''}
      ${canDelete ? `<button type="button" class="btn btn-sm btn-outline-danger" data-act="delete" data-id="${n.id}"><i class="bi bi-trash" aria-hidden="true"></i> ${bi('Delete', 'நீக்கு')}</button>` : ''}</div>`;
  };
  box.innerHTML = `<div class="pf-head"><div><div class="eyebrow">${bi('Officials Workspace', 'அலுவலர் பணியிடம்')}</div><h1 id="h-list">${bi('Recruitment Notification Configurator', 'ஆட்சேர்ப்பு அறிவிப்பு உள்ளமைவு')}</h1>
      <p>${bi('Configure schedule, notification details, posts, fee and selection scheme; publish, withdraw, archive or delete notifications.', 'கால அட்டவணை, அறிவிப்பு விவரங்கள், பதவிகள், கட்டணம் மற்றும் தேர்வு முறையை அமைத்து அறிவிப்புகளை வெளியிடவும், திரும்பப் பெறவும், காப்பகப்படுத்தவும்.')}</p></div>
      <div class="pf-actions"><a class="btn btn-primary" href="#new" id="btnNew"><i class="bi bi-plus-lg" aria-hidden="true"></i> ${bi('New Notification', 'புதிய அறிவிப்பு')}</a></div></div>
    <div class="row g-2 mb-3">${stat('Notifications', 'அறிவிப்புகள்', all.length, 'bi-file-earmark-text')}${stat('Published', 'வெளியிடப்பட்டவை', pub.length, 'bi-rocket-takeoff', 'green')}${stat('Drafts', 'வரைவுகள்', all.filter((n) => n.status === 'DRAFT').length, 'bi-pencil', 'slate')}${stat('Applications received', 'பெறப்பட்ட விண்ணப்பங்கள்', fmtNum(all.reduce((s, n) => s + appCount(n.id), 0)), 'bi-people', 'amber')}</div>
    <div class="card mb-2"><div class="card-body py-2"><div class="row g-2 align-items-center" role="search" aria-label="${esc(T('Filter notifications', 'அறிவிப்புகளை வடிகட்டு'))}">
      <div class="col-md-8"><div class="input-group"><span class="input-group-text"><i class="bi bi-search" aria-hidden="true"></i></span><input id="ncQ" type="search" class="form-control" value="${esc(L.q)}" placeholder="${esc(T('Notification no., code or title', 'அறிவிப்பு எண், குறியீடு அல்லது தலைப்பு'))}" aria-label="${esc(T('Search notifications', 'அறிவிப்புகளைத் தேடு'))}" autocomplete="off"></div></div>
      <div class="col-md-4"><select id="ncStatus" class="form-select" aria-label="${esc(T('Status', 'நிலை'))}"><option value="">${esc(T('All statuses', 'அனைத்து நிலைகள்'))}</option>${Object.keys(TN.NOTIF_STATUS).map((s) => `<option value="${s}"${L.status === s ? ' selected' : ''}>${esc(TP(TN.NOTIF_STATUS[s][0]))}</option>`).join('')}</select></div>
    </div></div></div>
    <div class="card mb-3"><div class="card-header d-flex align-items-center gap-2"><strong class="small">${bi('Recruitment notifications', 'ஆட்சேர்ப்பு அறிவிப்புகள்')}</strong><span class="badge text-bg-secondary" id="ncCount">${rows.length} / ${all.length}</span></div>
      <div class="table-responsive"><table class="tbl-min" id="ncTable"><caption class="visually-hidden">${esc(T('Recruitment notifications', 'ஆட்சேர்ப்பு அறிவிப்புகள்'))}</caption>
        <thead><tr><th scope="col">${bi('Notification', 'அறிவிப்பு')}</th><th scope="col" class="text-end">${bi('Fee', 'கட்டணம்')}</th><th scope="col" class="text-end">${bi('Applications', 'விண்ணப்பங்கள்')}</th><th scope="col">${bi('Application window', 'விண்ணப்பக் காலம்')}</th><th scope="col">${bi('Stage', 'நிலை')}</th><th scope="col">${bi('Status', 'நிலை')}</th><th scope="col">${bi('Actions', 'செயல்கள்')}</th></tr></thead>
        <tbody>${rows.length ? rows.map((n) => `<tr data-nid="${n.id}">
          <td class="u-minw-240"><div class="font-monospace small fw-semibold text-navy">${esc(n.no)} · ${n.id}</div><div class="q-name">${esc(TP(n.short || n.title))}</div><div class="q-sub">${esc(TP(n.title))}</div></td>
          <td class="text-end fw-semibold" data-th="${esc(T('Fee', 'கட்டணம்'))}">${Number(n.fee) === 0 ? bi('Free', 'இலவசம்') : `₹${fmtNum(n.fee)}`}</td>
          <td class="text-end" data-th="${esc(T('Applications', 'விண்ணப்பங்கள்'))}" data-apps>${n.status === 'DRAFT' ? fmtNum(appCount(n.id)) : `<a class="btn btn-sm btn-outline-primary" href="#apps/${n.id}" title="${esc(T('View applications received', 'பெறப்பட்ட விண்ணப்பங்களைக் காண்க'))}"><i class="bi bi-people" aria-hidden="true"></i> ${fmtNum(appCount(n.id))}</a>`}</td>
          <td class="small text-nowrap" data-th="${esc(T('Window', 'காலம்'))}">${fmtDate(n.start)} – ${fmtDate(n.end)}${n.examDate ? `<span class="d-block text-secondary">${bi('Exam', 'தேர்வு')}: ${fmtDate(n.examDate)}</span>` : ''}</td>
          <td class="small" data-th="${esc(T('Stage', 'நிலை'))}">${bi(...(NOTIF_STAGE[n.stage] || NOTIF_STAGE.APPLICATION))}</td>
          <td data-th="${esc(T('Status', 'நிலை'))}" data-status="${n.status}"><div class="d-flex flex-column align-items-start gap-1">${notifStatusBadge(n.status)}${n.status !== 'DRAFT' ? `<span class="badge text-bg-light text-dark border"><i class="bi bi-lock-fill" aria-hidden="true"></i> ${bi('Published / Locked', 'வெளியிடப்பட்டது')}</span>` : ''}</div></td>
          <td class="u-minw-200">${act(n)}</td></tr>`).join('') : `<tr><td colspan="7" class="text-center text-secondary py-4"><i class="bi bi-search" aria-hidden="true"></i> ${bi('No notifications match the filters.', 'வடிகட்டிகளுக்குப் பொருந்தும் அறிவிப்பு இல்லை.')}</td></tr>`}</tbody></table></div></div>
    <div class="row g-3"><div class="col-lg-6"><div class="alert alert-info h-100 mb-0"><div class="fw-semibold mb-1"><i class="bi bi-info-circle" aria-hidden="true"></i> ${bi('Lifecycle rules', 'வாழ்க்கைச் சுழற்சி விதிகள்')}</div><ul class="small mb-0 ps-3">
      <li>${bi('Each section on the configurator can be saved individually as a Draft before publishing.', 'வெளியிடுவதற்கு முன்பு உள்ளமைவுப் பக்கத்தின் ஒவ்வொரு பிரிவையும் தனித்தனியாக வரைவாகச் சேமிக்கலாம்.')}</li>
      <li>${bi('Once published, a notification is locked; if published with mistakes, delete it (when 0 applications) or withdraw it.', 'வெளியிட்ட பின் அறிவிப்பு பூட்டப்படும்; தவறுகளுடன் வெளியிடப்பட்டால் நீக்கவும் அல்லது திரும்பப் பெறவும்.')}</li>
      <li>${bi('Withdrawal needs a reason (min. 20 characters); applicants are informed by SMS.', 'திரும்பப் பெற காரணம் தேவை (குறைந்தது 20 எழுத்துகள்); விண்ணப்பதாரர்களுக்கு SMS அனுப்பப்படும்.')}</li></ul></div></div>
      <div class="col-lg-6"><section class="card sec-card h-100" aria-labelledby="h-audit"><div class="sec-h"><span class="ic"><i class="bi bi-journal-text" aria-hidden="true"></i></span><h2 id="h-audit">${bi('Audit trail', 'தணிக்கைப் பதிவு')}</h2><span class="note">${bi('Latest 8', 'சமீபத்திய 8')}</span></div>
        <ul class="audit-list" id="auditList">${TN.db.audit.length ? TN.db.audit.slice(0, 8).map((a) => `<li><span class="at">${fmtDT(a.at)}</span><span><strong>${esc(a.action)}</strong> — ${esc(a.detail)}<span class="d-block text-secondary">${esc(a.actor)}</span></span></li>`).join('') : `<li class="text-secondary">${bi('No officer actions recorded yet.', 'இன்னும் அலுவலர் செயல்கள் பதிவாகவில்லை.')}</li>`}</ul></section></div></div>`;
  applyI18n(box);
  let qt; $('#ncQ').addEventListener('input', (e) => { clearTimeout(qt); qt = setTimeout(() => { L.q = e.target.value; renderList(); const i = $('#ncQ'); i.focus(); i.setSelectionRange(i.value.length, i.value.length); }, 150); });
  $('#ncStatus').addEventListener('change', (e) => { L.status = e.target.value; renderList(); $('#ncStatus').focus(); });
}

/* ------------------------------ APPLICATIONS RECEIVED ----------------- */
/* Every application for a notification, as candidates submit them on the
   Recruitment portal (application.html). Updates live when a candidate
   submits in another tab. */
const A = { q: '', status: 'SUBMITTED' };
const otrOfApp = (a, c) => a.otrSnapshot || (window.OtrDirectory ? OtrDirectory.profile(c.otrNo) : null);
const paidAmount = (a) => (a.payment && a.payment.status === 'SUCCESS' ? Number(a.payment.amount) || 0 : 0);
function renderApps(id) {
  const n = findNotif(id), box = $('#appsBody'); disposeIn(box);
  if (!n) return go('list');
  const all = appsFor(n.id);
  const submitted = all.filter(({ a }) => a.status !== 'DRAFT');
  const collected = submitted.reduce((s, { a }) => s + paidAmount(a), 0);
  const exempted = submitted.filter(({ a }) => a.fee && a.fee.exempt).length;
  const q = A.q.trim().toLowerCase();
  const rows = all
    .filter(({ a }) => A.status === 'ALL' || (A.status === 'DRAFT' ? a.status === 'DRAFT' : a.status !== 'DRAFT'))
    .filter(({ a, c }) => !q || `${a.appNo} ${c.otrNo} ${c.personal.fullName} ${c.contact.mobile}`.toLowerCase().includes(q))
    .sort((x, y) => (y.a.submittedAt || y.a.updatedAt || '').localeCompare(x.a.submittedAt || x.a.updatedAt || ''));
  const stat = (en, ta, v, icon, tone = '') => `<div class="col-6 col-lg-3"><div class="card stat-card h-100"><span class="ic ${tone}"><i class="bi ${icon}" aria-hidden="true"></i></span><div><div class="v">${v}</div><div class="l">${bi(en, ta)}</div></div></div></div>`;
  const postNm = (code) => { const p = (n.posts || []).find((x) => x[0] === code); return p ? TP([p[1], p[2]]) : code || '—'; };
  box.innerHTML = `<nav aria-label="breadcrumb"><ol class="breadcrumb small mb-2"><li class="breadcrumb-item">${bi('Officials Workspace', 'அலுவலர் பணியிடம்')}</li><li class="breadcrumb-item"><a href="#list">${bi('Notification Configurator', 'அறிவிப்பு உள்ளமைவு')}</a></li><li class="breadcrumb-item active" aria-current="page">${bi('Applications received', 'பெறப்பட்ட விண்ணப்பங்கள்')}</li></ol></nav>
    <div class="pf-head"><div><div class="eyebrow">${bi('Applications received', 'பெறப்பட்ட விண்ணப்பங்கள்')}</div><h1 id="h-apps">${esc(TP(n.short || n.title))}</h1>
      <p><span class="font-monospace">${esc(n.no)}</span> · ${bi('Application window', 'விண்ணப்பக் காலம்')} ${fmtDate(n.start)} – ${fmtDate(n.end)} · ${notifStatusBadge(n.status)}</p></div>
      <div class="pf-actions"><a class="btn btn-outline-secondary" href="#list"><i class="bi bi-arrow-left" aria-hidden="true"></i> ${bi('Back to notifications', 'அறிவிப்புகளுக்குத் திரும்பு')}</a>
        <button type="button" class="btn btn-primary" id="btnAppsCsv"${submitted.length ? '' : ' disabled'}><i class="bi bi-filetype-csv" aria-hidden="true"></i> ${bi('Export submitted (CSV)', 'சமர்ப்பித்தவை (CSV)')}</button></div></div>
    <div class="row g-2 mb-3">${stat('Applications submitted', 'சமர்ப்பிக்கப்பட்டவை', fmtNum(submitted.length), 'bi-send-check', 'green')}${stat('Drafts (not submitted)', 'வரைவுகள் (சமர்ப்பிக்கப்படாதவை)', fmtNum(all.length - submitted.length), 'bi-pencil', 'slate')}${stat('Fee collected', 'வசூலான கட்டணம்', `₹${fmtNum(collected)}`, 'bi-currency-rupee', 'amber')}${stat('Fee exempted', 'கட்டண விலக்கு', fmtNum(exempted), 'bi-shield-check')}</div>
    <div class="card mb-2"><div class="card-body py-2"><div class="row g-2 align-items-center" role="search" aria-label="${esc(T('Filter applications', 'விண்ணப்பங்களை வடிகட்டு'))}">
      <div class="col-md-8"><div class="input-group"><span class="input-group-text"><i class="bi bi-search" aria-hidden="true"></i></span><input id="apQ" type="search" class="form-control" value="${esc(A.q)}" placeholder="${esc(T('Application no., OTR no., name or mobile', 'விண்ணப்ப எண், OTR எண், பெயர் அல்லது கைபேசி'))}" aria-label="${esc(T('Search applications', 'விண்ணப்பங்களைத் தேடு'))}" autocomplete="off"></div></div>
      <div class="col-md-4"><select id="apStatus" class="form-select" aria-label="${esc(T('Status', 'நிலை'))}">${[['SUBMITTED', 'Submitted', 'சமர்ப்பிக்கப்பட்டவை'], ['DRAFT', 'Drafts', 'வரைவுகள்'], ['ALL', 'All', 'அனைத்தும்']].map(([v, en, ta]) => `<option value="${v}"${A.status === v ? ' selected' : ''}>${esc(T(en, ta))}</option>`).join('')}</select></div>
    </div></div></div>
    <div class="card mb-3"><div class="card-header d-flex align-items-center gap-2"><strong class="small">${bi('Applications', 'விண்ணப்பங்கள்')}</strong><span class="badge text-bg-secondary">${rows.length} / ${all.length}</span></div>
      <div class="table-responsive"><table class="tbl-min" id="apTable"><caption class="visually-hidden">${esc(T('Applications received', 'பெறப்பட்ட விண்ணப்பங்கள்'))}</caption>
        <thead><tr><th scope="col">${bi('Application No.', 'விண்ணப்ப எண்')}</th><th scope="col">${bi('Candidate', 'விண்ணப்பதாரர்')}</th><th scope="col">${bi('Community · Gender', 'சமூகம் · பாலினம்')}</th><th scope="col">${bi('Post preference 1', 'பதவி விருப்பம் 1')}</th><th scope="col">${bi('Exam centre', 'தேர்வு மையம்')}</th><th scope="col">${bi('Submitted on', 'சமர்ப்பித்த தேதி')}</th><th scope="col" class="text-end">${bi('Fee', 'கட்டணம்')}</th><th scope="col">${bi('Status', 'நிலை')}</th><th scope="col">${bi('Actions', 'செயல்கள்')}</th></tr></thead>
        <tbody>${rows.length ? rows.map(({ a, c }) => `<tr>
          <td class="font-monospace fw-semibold text-navy">${esc(a.appNo)}</td>
          <td class="u-minw-200"><div class="d-flex align-items-center gap-2">${c.docs && c.docs.photo ? `<img src="${esc(c.docs.photo.dataUrl)}" alt="" width="30" height="38" class="rounded object-fit-cover border">` : '<i class="bi bi-person-square fs-4 text-secondary" aria-hidden="true"></i>'}<div><div class="q-name">${esc(c.personal.fullName)}</div><div class="q-sub font-monospace">OTR ${esc(c.otrNo)}</div></div></div></td>
          <td class="small">${esc(c.personal.community || '—')} · ${esc(c.personal.gender || '—')}</td>
          <td class="small">${esc(postNm((a.prefs || [])[0]))}</td>
          <td class="small">${esc(a.centre1 || '—')}</td>
          <td class="small text-nowrap">${a.submittedAt ? fmtDT(a.submittedAt) : `<span class="text-secondary">${bi('Not submitted', 'சமர்ப்பிக்கப்படவில்லை')}</span>`}</td>
          <td class="text-end small text-nowrap">${a.fee && a.fee.exempt ? `<span class="badge text-bg-success">${bi('Exempted', 'விலக்கு')}</span>` : a.payment ? `<span class="fw-semibold">₹${fmtNum(a.payment.amount)}</span><div class="font-monospace text-secondary u-fs-07">${esc(a.payment.txnId)}</div>` : '—'}</td>
          <td>${TN.appStatusBadge(a.status)}</td>
          <td><div class="d-flex flex-wrap gap-1"><button type="button" class="btn btn-sm btn-outline-primary" data-appdoc="view" data-app="${esc(a.appNo)}"><i class="bi bi-file-text" aria-hidden="true"></i> ${bi('View', 'காண்க')}</button>${a.status !== 'DRAFT' ? `<button type="button" class="btn btn-sm btn-outline-secondary" data-appdoc="receipt" data-app="${esc(a.appNo)}"><i class="bi bi-receipt" aria-hidden="true"></i> ${bi('Receipt', 'ரசீது')}</button>` : ''}</div></td></tr>`).join('')
        : `<tr><td colspan="9" class="text-center text-secondary py-4"><i class="bi bi-inbox" aria-hidden="true"></i> ${all.length ? bi('No applications match the filters.', 'வடிகட்டிகளுக்குப் பொருந்தும் விண்ணப்பம் இல்லை.') : bi('No applications yet. They appear here as soon as candidates apply on the Recruitment portal.', 'இன்னும் விண்ணப்பங்கள் இல்லை. விண்ணப்பதாரர்கள் விண்ணப்பித்தவுடன் இங்கே தோன்றும்.')}</td></tr>`}</tbody></table></div></div>`;
  applyI18n(box);
  let qt; $('#apQ').addEventListener('input', (e) => { clearTimeout(qt); qt = setTimeout(() => { A.q = e.target.value; renderApps(id); const i = $('#apQ'); i.focus(); i.setSelectionRange(i.value.length, i.value.length); }, 150); });
  $('#apStatus').addEventListener('change', (e) => { A.status = e.target.value; renderApps(id); $('#apStatus').focus(); });
  $('#btnAppsCsv').onclick = () => exportAppsCsv(n, submitted);
  $$('[data-appdoc]', box).forEach((b) => b.addEventListener('click', () => showAppDoc(b.dataset.appdoc, b.dataset.app, n)));
}
function showAppDoc(kind, appNo, n) {
  const hit = appsFor(n.id).find(({ a }) => a.appNo === appNo); if (!hit) return;
  const { a, c } = hit, p = otrOfApp(a, c);
  $('#docTitle').textContent = `${kind === 'receipt' ? T('Payment receipt', 'கட்டண ரசீது') : T('Application', 'விண்ணப்பம்')} — ${a.appNo}`;
  $('#docBody').innerHTML = `<div class="preview-sheet">${kind === 'receipt' ? AppView.receipt(a, n, p) : AppView.sheet(a, n, p)}</div>`;
  bootstrap.Modal.getOrCreateInstance('#docModal').show();
}
function exportAppsCsv(n, list) {
  const cell = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const head = ['Application No', 'OTR No', 'Name', "Father's name", 'Date of birth', 'Gender', 'Community', 'Mobile', 'Email', 'Post preferences', 'Exam centre', 'Status', 'Submitted on', 'Fee paid', 'Transaction ID'];
  const lines = list.map(({ a, c }) => [a.appNo, c.otrNo, c.personal.fullName, c.personal.fatherName, fmtDate(c.personal.dob), c.personal.gender, c.personal.community, c.contact.mobile, c.contact.email,
    (a.prefs || []).join(' > '), a.centre1, a.status, fmtDT(a.submittedAt), a.fee && a.fee.exempt ? 'Exempted' : paidAmount(a), a.payment ? a.payment.txnId : ''].map(cell).join(','));
  const url = URL.createObjectURL(new Blob([`﻿${[head.map(cell).join(','), ...lines].join('\r\n')}`], { type: 'text/csv;charset=utf-8' }));
  const link = Object.assign(document.createElement('a'), { href: url, download: `TNGSRP_${n.id}_applications.csv` });
  document.body.appendChild(link); link.click(); link.remove(); setTimeout(() => URL.revokeObjectURL(url), 2000);
  addAudit(actor(), 'Applications exported', 'Application', `${n.id} — ${list.length} submitted application(s) exported as CSV`); persist();
}

/* ------------------------------ lifecycle actions --------------------- */
function publishNotif(n) {
  n.status = 'PUBLISHED'; n.publishedAt = nowIso(); n.stage = 'APPLICATION';
  addNews(n, `${n.title[0]} notified (${n.no}). Online applications from ${fmtDate(n.start)} to ${fmtDate(n.end)}.`, `${n.title[1]} அறிவிப்பு (${n.no}). இணைய விண்ணப்பம் ${fmtDate(n.start)} முதல் ${fmtDate(n.end)} வரை.`);
  addAudit(actor(), 'Notification published', 'Notification', `${n.id} — ${n.no}; news ticker & calendar updated`);
}
function withdrawNotif(n, reason) {
  n.status = 'WITHDRAWN'; n.withdrawnAt = nowIso(); n.withdrawReason = reason;
  addNews(n, `${n.title[0]} (${n.no}) has been WITHDRAWN. Fees paid will be refunded.`, `${n.title[1]} (${n.no}) திரும்பப் பெறப்பட்டது. செலுத்திய கட்டணம் திருப்பி வழங்கப்படும்.`);
  const seen = new Set(); let notified = 0;
  appsFor(n.id).forEach(({ a, c }) => { if (a.status === 'DRAFT' || seen.has(c.otrNo)) return; seen.add(c.otrNo); notified += 1; sendMsg('SMS', c.contact.mobile, `TNGSRP: Notification ${n.no} has been withdrawn. Your application ${a.appNo} stands cancelled; any fee paid will be refunded.`); });
  addAudit(actor(), 'Notification withdrawn', 'Notification', `${n.id} — reason: ${reason}; ${notified} applicant(s) notified`);
  return notified;
}
function onListAction(kind, n) {
  const live = () => findNotif(n.id);
  if (kind === 'publish') {
    return confirmDialog({ title: T(`Publish ${n.id}?`, `${n.id} வெளியிடவா?`), okText: T('Publish', 'வெளியிடு'), okClass: 'btn-gold',
      html: `<p class="mb-0">${esc(T(`${n.short[0]} will go live, and a news ticker item and calendar events will be published. Applications open on ${fmtDate(n.start)}.`, `${n.short[1]} வெளியாகும்; செய்தி மற்றும் நாட்காட்டி நிகழ்வுகள் வெளியிடப்படும். விண்ணப்பம் ${fmtDate(n.start)} அன்று தொடங்கும்.`))}</p>`,
      onOk: () => { publishNotif(live()); persist(); toast(T(`${n.id} published — news ticker and calendar updated`, `${n.id} வெளியிடப்பட்டது — செய்தி & நாட்காட்டி புதுப்பிக்கப்பட்டன`)); renderList(); } });
  }
  if (kind === 'withdraw') {
    const cnt = appCount(n.id);
    return confirmDialog({ title: T(`Withdraw ${n.id}?`, `${n.id} திரும்பப் பெறவா?`), okText: T('Withdraw notification', 'அறிவிப்பைத் திரும்பப் பெறு'), okClass: 'btn-danger',
      html: `<div class="alert alert-danger small">${esc(T(`This cancels the recruitment. ${cnt} submitted application(s) will be cancelled and applicants informed by SMS. This cannot be undone.`, `இது ஆட்சேர்ப்பை ரத்து செய்யும். ${cnt} விண்ணப்பங்கள் ரத்தாகும்; SMS மூலம் தெரிவிக்கப்படும். இதை மாற்ற இயலாது.`))}</div>
        <div class="fld" data-field="wdReason"><label class="form-label" for="wdReason">${bi('Reason for withdrawal (published in audit trail)', 'திரும்பப் பெறுவதற்கான காரணம் (தணிக்கையில் பதிவாகும்)')} <span class="req">*</span></label><textarea id="wdReason" class="form-control" rows="3" maxlength="500"></textarea><div class="form-text">${bi('Minimum 20 characters.', 'குறைந்தது 20 எழுத்துகள்.')}</div></div>`,
      validate: () => { const errs = validateAll($('#confirmBody')); if (errs.length) { $('#wdReason').focus(); return false; } return true; },
      onOk: () => { const reason = $('#wdReason') ? $('#wdReason').value.trim() : ''; const k = withdrawNotif(live(), reason); persist(); toast(T(`${n.id} withdrawn — ${k} applicant(s) notified by SMS`, `${n.id} திரும்பப் பெறப்பட்டது — ${k} விண்ணப்பதாரர்களுக்கு SMS`), 'warning'); renderList(); } });
  }
  if (kind === 'archive') return confirmDialog({ title: T(`Archive ${n.id}?`, `${n.id} காப்பகப்படுத்தவா?`), okText: T('Archive', 'காப்பகப்படுத்து'), okClass: 'btn-primary',
    html: `<p class="mb-0">${esc(T('Archived notifications are hidden from active workflows and the public portal but retained for records and audit.', 'காப்பகப்படுத்திய அறிவிப்புகள் செயல்பாடுகள் மற்றும் பொது இணையதளத்தில் இருந்து மறைக்கப்படும்; பதிவுக்காக வைக்கப்படும்.'))}</p>`,
    onOk: () => { const x = live(), prev = x.status; x.status = 'ARCHIVED'; x.archivedAt = nowIso(); addAudit(actor(), 'Notification archived', 'Notification', `${x.id} — previous status ${prev}`); persist(); toast(T(`${n.id} archived`, `${n.id} காப்பகப்படுத்தப்பட்டது`), 'info'); renderList(); } });
  if (kind === 'delete') {
    const cnt = appCount(n.id);
    if (cnt > 0 || n.locked) {
      toast(T('Cannot delete a notification with submitted applications or locked rules.', 'சமர்ப்பிக்கப்பட்ட விண்ணப்பங்கள் உள்ள அல்லது பூட்டப்பட்ட அறிவிப்பை நீக்க இயலாது.'), 'danger');
      return null;
    }
    return confirmDialog({ title: T(`Delete ${n.id}?`, `${n.id} நீக்கவா?`), okText: T('Delete permanently', 'நிரந்தரமாக நீக்கு'), okClass: 'btn-danger',
      html: `<p class="mb-0">${esc(T(`Are you sure you want to permanently delete ${n.id} (${n.no})?`, `${n.id} (${n.no}) அறிவிப்பை நிரந்தரமாக நீக்க விரும்புகிறீர்களா?`))}</p>`,
      onOk: () => {
        const idx = TN.db.notifications.findIndex((x) => x.id === n.id);
        if (idx >= 0) TN.db.notifications.splice(idx, 1);
        addAudit(actor(), 'Notification deleted', 'Notification', `${n.id} — ${n.no} (${n.status}) deleted permanently`);
        persist();
        toast(T(`${n.id} deleted`, `${n.id} நீக்கப்பட்டது`), 'warning');
        renderList();
      } });
  }
  return null;
}

/* ------------------------------ FORM: markup -------------------------- */
const lbl = (en, ta, id, reqd = true) => `<label class="form-label" for="${id}">${bi(en, ta)}${reqd ? ' <span class="req">*</span>' : ''}</label>`;
const spanLbl = (en, ta, reqd = true) => `<span class="form-label">${bi(en, ta)}${reqd ? ' <span class="req">*</span>' : ''}</span>`;
const txt = (field, en, ta, value, { col = 'col-md-6', reqd = true, type = 'text', ph = '', attrs = '', help = '' } = {}) =>
  `<div class="${col} fld" data-field="${field}">${lbl(en, ta, field, reqd)}<input id="${field}" type="${type}" class="form-control" value="${esc(value ?? '')}" ${ph ? `placeholder="${esc(ph)}"` : ''} ${attrs}>${help ? `<div class="form-text" data-help="${field}">${help}</div>` : ''}</div>`;
const chips = (field, en, ta, items, sel, { col = 'col-12', reqd = true, help = '' } = {}) =>
  `<div class="${col} fld" data-field="${field}">${spanLbl(en, ta, reqd)}<div class="chip-row" role="group" aria-label="${esc(en)}">${items.map(([v, l]) => `<label class="chip-check"><input class="form-check-input" type="checkbox" value="${esc(v)}"${sel.includes(v) ? ' checked' : ''}><span>${bi(l[0], l[1])}</span></label>`).join('')}</div>${help ? `<div class="form-text">${help}</div>` : ''}</div>`;

const sec = (num, icon, en, ta, subEn, subTa, body, { acts = '', secKey = '', ro = false } = {}) => {
  const saveFooter = (!ro && secKey)
    ? `<div class="card-footer bg-light d-flex flex-wrap align-items-center justify-content-between gap-2 py-2">
        <span class="small text-secondary" data-sec-status="${secKey}">
          ${F.savedSections[secKey]
            ? `<span class="text-success fw-semibold"><i class="bi bi-check-circle-fill me-1" aria-hidden="true"></i>${bi('Section saved', 'பிரிவு சேமிக்கப்பட்டது')}</span>`
            : bi('Save this section to update your draft.', 'வரைவைப் புதுப்பிக்க இந்தப் பிரிவைச் சேமிக்கவும்.')}
        </span>
        <button type="button" class="btn btn-sm btn-primary" data-save-sec="${secKey}">
          <i class="bi bi-check2-square me-1" aria-hidden="true"></i>${bi('Save Section', 'பிரிவைச் சேமி')}
        </button>
      </div>`
    : '';
  return `<section class="card sec-card mb-3" data-sec-wrap="${secKey}" aria-labelledby="sec-${num}">
    <div class="sec-h"><span class="ic"><i class="bi ${icon}" aria-hidden="true"></i></span><div><h2 id="sec-${num}">${bi(`${num}. ${en}`, `${num}. ${ta}`)}</h2>${subEn ? `<span class="sub">${bi(subEn, subTa)}</span>` : ''}</div>${acts ? `<div class="acts">${acts}</div>` : ''}</div>
    ${body}
    ${saveFooter}
  </section>`;
};

function postRowHtml(p = ['', '', ''], pid = null) {
  const k = ++seq;
  const postId = pid || `post-${k}`;
  return `<div class="rep-row" data-post-row data-post-id="${esc(postId)}">
    <div class="fld" data-field="postCode"><label class="form-label" for="pc-${k}"><span class="visually-hidden" data-rowtag></span>${bi('Post Code', 'பதவிக் குறியீடு')} <span class="req">*</span></label><input id="pc-${k}" class="form-control" data-k="code" data-upper maxlength="10" placeholder="AR" value="${esc(p[0])}"></div>
    <div class="fld" data-field="postEn"><label class="form-label" for="pe-${k}"><span class="visually-hidden" data-rowtag></span>${bi('Post Name (English)', 'பதவிப் பெயர் (ஆங்கிலம்)')} <span class="req">*</span></label><input id="pe-${k}" class="form-control" data-k="en" maxlength="120" value="${esc(p[1])}"></div>
    <div class="fld" data-field="postTa"><label class="form-label" for="pt-${k}"><span class="visually-hidden" data-rowtag></span>${bi('Post Name (Tamil)', 'பதவிப் பெயர் (தமிழ்)')} <span class="req">*</span></label><input id="pt-${k}" class="form-control" data-k="ta" lang="ta" maxlength="150" value="${esc(p[2])}"></div>
    <div class="rm"><button type="button" class="btn btn-outline-danger btn-rm" data-post-rm><i class="bi bi-trash" aria-hidden="true"></i></button></div></div>`;
}

function deriveLegacyRules(n) {
  if (Array.isArray(n.rules)) return n.rules.map((r) => ({ ...r }));
  if (!n.age) return [];
  return Object.entries(n.age).map(([comm, limits], i) => ({
    id: `RL-${i + 1}`,
    name: `${comm} Eligibility Rule`,
    postCode: 'ALL',
    recType: n.type || 'COMMON',
    castes: [comm],
    ageMin: limits[0],
    ageMax: limits[1],
    cutoff: cutoffOf(n),
    fee: (n.feeExempt || []).includes(comm) ? 0 : (n.fee ?? 250),
    districts: [],
    minQual: n.minQual || 'SSLC',
    genders: n.genders && n.genders.length ? [...n.genders] : [...ALL_GENDERS],
    pwbd: n.includePwbd ? 'ANY' : 'EXCLUDE',
  }));
}

function formValues(n) {
  if (!n) {
    const start = relDate(7);
    return {
      no: '', code: '', title: ['', ''], short: ['', ''],
      posts: [['', '', '']],
      start, end: relDate(37), examDate: relDate(100), fee: 250, brochure: ['', ''],
      notificationDoc: null,
      rules: [],
    };
  }
  return {
    ...n,
    short: n.short || n.title,
    brochure: n.brochure || ['', ''],
    examDate: n.examDate || '',
    fee: n.fee ?? 250,
    notificationDoc: n.notificationDoc || null,
    rules: deriveLegacyRules(n),
  };
}

function renderDocPreview() {
  const box = $('#nfDocPreview');
  if (!box) return;
  if (!F.docFile) {
    box.innerHTML = '';
    box.classList.add('d-none');
    return;
  }
  const kb = Math.max(1, Math.round((F.docFile.size || 0) / 1024));
  box.classList.remove('d-none');
  box.innerHTML = `<div class="d-inline-flex align-items-center gap-2 border rounded px-2 py-1 bg-light small mt-1">
    <i class="bi bi-file-earmark-pdf text-danger" aria-hidden="true"></i>
    <span class="fw-semibold">${esc(F.docFile.name)}</span>
    <span class="text-secondary">(${fmtNum(kb)} KB)</span>
    ${F.docFile.dataUrl ? `<a href="${esc(F.docFile.dataUrl)}" download="${esc(F.docFile.name)}" class="btn btn-sm btn-link p-0 ms-1">${bi('Download', 'பதிவிறக்கு')}</a>` : ''}
    ${F.readOnly ? '' : `<button type="button" class="btn btn-sm btn-outline-danger py-0 px-1" id="btnClearDoc" aria-label="${esc(T('Remove uploaded file', 'பதிவேற்றிய கோப்பை நீக்கு'))}"><i class="bi bi-x-lg" aria-hidden="true"></i></button>`}
  </div>`;
  const clr = $('#btnClearDoc');
  if (clr) {
    clr.onclick = () => {
      F.docFile = null;
      const inp = $('#nfDoc');
      if (inp) inp.value = '';
      renderDocPreview();
      const fld = $('.fld[data-field="nfDoc"]');
      if (fld) validateFld(fld);
    };
  }
}

/* ------------------------------ MAIN FORM RENDER ---------------------- */
function renderForm(n) {
  const box = $('#formBody'); disposeIn(box);
  F.editing = n || null;
  F.readOnly = !!n && n.status !== 'DRAFT';
  const v = formValues(n), ro = F.readOnly;
  F.docFile = v.notificationDoc ? { ...v.notificationDoc } : null;
  F.rules = (v.rules || []).map((r) => ({ ...r }));
  F.savedSections = n ? { schedule: true, details: true, posts: true, notes: true } : {};

  const postEntries = v.posts.map((p, idx) => ({
    pid: `post-${++seq}`,
    tuple: p,
    code: (p[0] || '').trim().toUpperCase(),
    label: (p[0] || '').trim().toUpperCase() || `Post ${idx + 1}`,
  }));

  const title = ro ? ['View Notification', 'அறிவிப்பைக் காண்க'] : (n ? ['Configure Draft Notification', 'வரைவு அறிவிப்பை அமை'] : ['Create Recruitment Notification', 'புதிய ஆட்சேர்ப்பு அறிவிப்பு']);

  box.innerHTML = `<nav aria-label="breadcrumb"><ol class="breadcrumb small mb-2"><li class="breadcrumb-item">${bi('Officials Workspace', 'அலுவலர் பணியிடம்')}</li><li class="breadcrumb-item"><a href="#list">${bi('Notification Configurator', 'அறிவிப்பு உள்ளமைவு')}</a></li><li class="breadcrumb-item active" aria-current="page">${n ? n.id : bi('New', 'புதியது')}</li></ol></nav>
    <div class="pf-head"><div><div class="eyebrow">${bi('Notification Configurator', 'அறிவிப்பு உள்ளமைவு')}</div><h1 id="h-form">${bi(title[0], title[1])}</h1>
      <p>${n ? `<span class="font-monospace">${esc(n.no || n.id)}</span> · ${esc(TP(v.short))}` : bi('Save each section individually as a Draft or publish directly once completed.', 'ஒவ்வொரு பிரிவையும் தனித்தனியாக வரைவாகச் சேமிக்கவும் அல்லது முடித்தவுடன் நேரடியாக வெளியிடவும்.')}</p></div>
      <div class="pf-actions"><a class="btn btn-outline-secondary" href="#list"><i class="bi bi-arrow-left" aria-hidden="true"></i> ${bi('Back to notifications', 'அறிவிப்புகளுக்குத் திரும்பு')}</a>${ro ? '' : ``}</div></div>
    ${n ? `<div class="d-flex flex-wrap align-items-center gap-2 mb-2 small"><span class="font-monospace fw-semibold text-navy" id="nfCurrentId">${n.id}</span>${notifStatusBadge(n.status)}${ro ? `<span class="badge text-bg-warning"><i class="bi bi-lock-fill" aria-hidden="true"></i> ${bi('Immutable record', 'மாற்ற இயலாத பதிவு')}</span>` : ''}</div>` : ''}
    ${ro ? `<div class="alert alert-warning" role="status"><div class="fw-semibold">${bi('Read-only notification — already published or closed', 'பார்வைக்கு மட்டும் — ஏற்கனவே வெளியிடப்பட்டது')}</div><div class="small">${bi('Published notifications cannot be edited. If corrections are needed, withdraw or delete this record (when 0 applications exist) and create a new notification.', 'வெளியிடப்பட்ட அறிவிப்புகளைத் திருத்த இயலாது. திருத்தங்கள் தேவைப்பட்டால் இதைத் திரும்பப் பெறவும் அல்லது நீக்கிவிட்டுப் புதிய அறிவிப்பை உருவாக்கவும்.')}${n.withdrawReason ? `<div class="mt-1"><strong>${bi('Reason', 'காரணம்')}:</strong> ${esc(n.withdrawReason)}</div>` : ''}</div></div>` : ''}

    <form id="nfForm" novalidate aria-label="${esc(T('Recruitment notification form', 'ஆட்சேர்ப்பு அறிவிப்புப் படிவம்'))}">
      <div class="row g-3">
        <div class="col-12" id="topSecCol">
          <!-- 1. SCHEDULE -->
          ${sec(1, 'bi-calendar-range', 'Schedule', 'கால அட்டவணை', 'Application window and tentative written exam date.', 'விண்ணப்பக் காலம் மற்றும் உத்தேச எழுத்துத் தேர்வுத் தேதி.',
            `<div class="sec-b row g-3" id="schedRow">${txt('nfStart', 'Applications open', 'விண்ணப்பம் தொடக்கம்', v.start, { col: 'col-md-4', type: 'date' })}${txt('nfEnd', 'Applications close', 'விண்ணப்பம் முடிவு', v.end, { col: 'col-md-4', type: 'date' })}
              ${txt('nfExam', 'Written exam date (tentative)', 'எழுத்துத் தேர்வுத் தேதி (உத்தேசம்)', v.examDate, { col: 'col-md-4', type: 'date', reqd: false, help: bi('Optional — shown on the recruitment calendar when published.', 'விருப்பத்தேர்வு — வெளியிடும்போது நாட்காட்டியில் காட்டப்படும்.') })}</div>`,
            { secKey: 'schedule', ro })}

          <!-- 2. NOTIFICATION DETAILS -->
          ${sec(2, 'bi-file-earmark-text', 'Notification Details', 'அறிவிப்பு விவரங்கள்', 'Bilingual titles and official notification PDF appear on the portal, application and call letters.', 'இருமொழித் தலைப்புகள் மற்றும் அதிகாரப்பூர்வ அறிவிப்பு PDF இணையதளம், விண்ணப்பம் மற்றும் அழைப்புக் கடிதங்களில் தோன்றும்.',
            `<div class="sec-b row g-3">${txt('nfNo', 'Notification No.', 'அறிவிப்பு எண்', v.no, { ph: 'TNGSRP/CR/PC/01/2027', attrs: 'data-upper maxlength="60" autocomplete="off"' })}
              ${txt('nfCode', 'Short Code (used in Application Nos.)', 'சுருக்கக் குறியீடு (விண்ணப்ப எண்களில்)', v.code, { ph: 'PC27', attrs: `data-upper maxlength="6" autocomplete="off"${ro ? ' readonly' : ''}`, help: bi('2–4 capital letters + 2-digit year. Example: PC27 gives application numbers like PC27000101.', '2–4 பெரிய எழுத்துகள் + 2 இலக்க ஆண்டு. எ.கா. PC27 → PC27000101.') })}
              ${txt('nfTitleEn', 'Title (English)', 'தலைப்பு (ஆங்கிலம்)', v.title[0], { attrs: 'maxlength="200"' })}${txt('nfTitleTa', 'Title (Tamil)', 'தலைப்பு (தமிழ்)', v.title[1], { attrs: 'lang="ta" maxlength="250"' })}
              ${txt('nfShortEn', 'Short Title (English)', 'சுருக்கத் தலைப்பு (ஆங்கிலம்)', v.short[0], { attrs: 'maxlength="80"' })}${txt('nfShortTa', 'Short Title (Tamil)', 'சுருக்கத் தலைப்பு (தமிழ்)', v.short[1], { attrs: 'lang="ta" maxlength="100"' })}
              <div class="col-12 fld" data-field="nfDoc">${lbl('Notification Document (PDF)', 'அறிவிப்பு ஆவணம் (PDF)', 'nfDoc', false)}
                <input id="nfDoc" type="file" class="form-control" accept="application/pdf,.pdf">
                <div class="form-text">${bi('Upload the signed official notification PDF (optional, max 5 MB).', 'கையொப்பமிட்ட அதிகாரப்பூர்வ அறிவிப்பு PDF-ஐப் பதிவேற்றவும் (விருப்பம், அதிகபட்சம் 5 MB).')}</div>
                <div id="nfDocPreview" class="d-none"></div>
              </div></div>`,
            { secKey: 'details', ro })}

          <!-- 3. POSTS -->
          ${sec(3, 'bi-briefcase', 'Posts', 'பதவிகள்', 'Candidates rank these posts in order of preference.', 'விண்ணப்பதாரர்கள் இப்பதவிகளை விருப்ப வரிசைப்படி தேர்வு செய்வர்.',
            `<div class="sec-b d-grid gap-2" id="postRows">${postEntries.map((pe) => postRowHtml(pe.tuple, pe.pid)).join('')}</div>`,
            { secKey: 'posts', ro, acts: ro ? '' : `<button type="button" class="btn btn-sm btn-outline-primary" id="btnAddPost"><i class="bi bi-plus-lg" aria-hidden="true"></i> ${bi('Add post', 'பதவியைச் சேர்')}</button>` })}

          <!-- 4. SCHEME OF SELECTION NOTE & EXAMINATION FEE -->
          ${sec(4, 'bi-journal-text', 'Details of Selection Note & Fee', 'தேர்வு முறைக் குறிப்பு & கட்டணம்', 'Configure examination fee and brief note describing stages, physical tests, or special marks.', 'தேர்வுக் கட்டணம் மற்றும் தேர்வு நிலைகள், உடற்தகுதித் தேர்வுகள் அல்லது சிறப்பு மதிப்பெண்கள் பற்றிய சுருக்கக் குறிப்பை அமைக்கவும்.',
            `<div class="sec-b row g-3">
              ${txt('nfFee', 'Examination Fee (₹)', 'தேர்வுக் கட்டணம் (₹)', v.fee, { col: 'col-md-4', type: 'number', attrs: 'inputmode="numeric" min="0" max="10000"', help: bi('Enter whole rupees (0 = Fee Exempt / Free).', 'முழு ரூபாயை உள்ளிடவும் (0 = கட்டண விலக்கு).') })}
              <div class="col-12"></div>
              <div class="col-md-6 fld" data-field="nfBroEn">${lbl('Note (English)', 'குறிப்பு (ஆங்கிலம்)', 'nfBroEn', false)}<textarea id="nfBroEn" class="form-control" rows="3" maxlength="600">${esc(v.brochure[0])}</textarea><div class="form-text text-end"><span data-count="nfBroEn">0</span> / 600</div></div>
              <div class="col-md-6 fld" data-field="nfBroTa">${lbl('Note (Tamil)', 'குறிப்பு (தமிழ்)', 'nfBroTa', false)}<textarea id="nfBroTa" class="form-control" rows="3" lang="ta" maxlength="800">${esc(v.brochure[1])}</textarea><div class="form-text text-end"><span data-count="nfBroTa">0</span> / 800</div></div></div>`,
            { secKey: 'notes', ro })}

          ${ro ? '' : `<div class="action-bar" role="region" aria-label="${esc(T('Form actions', 'படிவச் செயல்கள்'))}">
            <a class="btn btn-outline-secondary" href="#list">${bi('Cancel', 'ரத்து செய்')}</a>
            <button type="button" class="btn btn-outline-primary" id="btnSaveDraft"><i class="bi bi-save" aria-hidden="true"></i> ${bi('Save Full Draft', 'முழு வரைவைச் சேமி')}</button>
            <button type="button" class="btn btn-gold" id="btnPublish"><i class="bi bi-rocket-takeoff" aria-hidden="true"></i> ${bi('Publish', 'வெளியிடு')}</button></div>`}
        </div>
      </div>
    </form>`;

  enhance(box);
  renderDocPreview();
  renumberPosts();
  updateCounts();

  if (ro) {
    $$('#nfForm input, #nfForm select, #nfForm textarea').forEach((el) => { el.disabled = true; });
    $$('#nfForm .btn-demo, #nfForm .btn-rm').forEach((b) => b.classList.add('d-none'));
  }
  wireForm();
}

/* ------------------------------ FORM: behaviour ----------------------- */
const updateCounts = () => $$('[data-count]').forEach((s) => { s.textContent = ($(`#${s.dataset.count}`) || {}).value?.length || 0; });
function renumberPosts() {
  const rows = $$('#postRows [data-post-row]');
  rows.forEach((r, i) => { $$('[data-rowtag]', r).forEach((t) => { t.textContent = T(`Post ${i + 1} — `, `பதவி ${i + 1} — `); }); $('[data-post-rm]', r).setAttribute('aria-label', T(`Remove post ${i + 1}`, `பதவி ${i + 1}-ஐ நீக்கு`)); $('[data-post-rm]', r).disabled = rows.length <= 1; });
}
const revalidateTouched = (root) => $$('.fld[data-touched]', root).forEach(validateFld);

function saveSingleSection(secKey) {
  const wrap = $(`[data-sec-wrap="${secKey}"]`);
  if (!wrap) return;
  const errs = validateAll(wrap);
  if (errs.length) {
    const c = control(errs[0].fld);
    c && c.focus();
    toast(T(`Fix ${errs.length} field(s) in this section before saving`, `சேமிக்கும் முன் இந்தப் பிரிவில் உள்ள ${errs.length} பிழைகளைத் திருத்தவும்`), 'danger');
    return;
  }
  F.savedSections[secKey] = true;
  const statusEl = $(`[data-sec-status="${secKey}"]`);
  if (statusEl) {
    statusEl.innerHTML = `<span class="text-success fw-semibold"><i class="bi bi-check-circle-fill me-1" aria-hidden="true"></i>${bi('Section saved to draft', 'பிரிவு வரைவில் சேமிக்கப்பட்டது')}</span>`;
  }
  persistDraftSilently(`Section "${secKey}" saved`);
  toast(T('Section saved to draft', 'பிரிவு வரைவில் சேமிக்கப்பட்டது'));
}

function wireForm() {
  if (F.readOnly) return;
  const form = $('#nfForm');

  // Per-section Save buttons
  $$('[data-save-sec]', form).forEach((btn) => {
    btn.onclick = () => saveSingleSection(btn.dataset.saveSec);
  });


  // notification document upload
  const docInp = $('#nfDoc');
  if (docInp) {
    docInp.addEventListener('change', (e) => {
      const file = e.target.files && e.target.files[0];
      const fld = $('.fld[data-field="nfDoc"]');
      if (!file) { F.docFile = null; renderDocPreview(); validateFld(fld); return; }
      F.docFile = { name: file.name, size: file.size, type: file.type, dataUrl: '' };
      fld.dataset.touched = '1';
      if (validateFld(fld)) { renderDocPreview(); return; }
      const reader = new FileReader();
      reader.onload = () => { if (F.docFile) { F.docFile.dataUrl = String(reader.result || ''); renderDocPreview(); } };
      reader.readAsDataURL(file);
    });
  }

  // posts
  $('#btnAddPost').onclick = () => {
    $('#postRows').insertAdjacentHTML('beforeend', postRowHtml());
    enhance($('#postRows'));
    renumberPosts();
    $('#postRows [data-post-row]:last-child [data-k="code"]').focus();
  };
  $('#postRows').addEventListener('click', (e) => {
    const b = e.target.closest('[data-post-rm]'); if (!b || b.disabled) return;
    const r = b.closest('[data-post-row]'); disposeIn(r); r.remove();
    renumberPosts();
    revalidateTouched($('#postRows'));
  });
  $('#postRows').addEventListener('input', (e) => {
    if (e.target.dataset.k === 'code') $$('#postRows .fld[data-field="postCode"][data-touched]').forEach(validateFld);
  });

  // schedule cross-field re-validation
  $('#schedRow').addEventListener('change', () => {
    revalidateTouched($('#schedRow'));
  });
  form.addEventListener('input', (e) => { if (e.target.matches('textarea')) updateCounts(); });

  // bottom bar actions
  const sb = $('#btnSaveDraft'), pb = $('#btnPublish');
  sb && (sb.onclick = () => {
    saveFullDraft();
  });
  pb && (pb.onclick = () => {
    if (!checkAll()) return;
    const n = build();
    confirmDialog({
      title: T('Publish this notification?', 'இந்த அறிவிப்பை வெளியிடவா?'),
      okText: T('Publish now', 'இப்போது வெளியிடு'),
      okClass: 'btn-gold',
      html: `<p class="mb-2">${esc(T(`The notification will go live, and applications will open on ${fmtDate(n.start)}.`, `அறிவிப்பு வெளியாகும்; விண்ணப்பம் ${fmtDate(n.start)} அன்று தொடங்கும்.`))}</p>
        <p class="small text-danger fw-semibold mb-0">${esc(T('Note: Once published, this notification cannot be edited.', 'குறிப்பு: வெளியிட்ட பின் இந்த அறிவிப்பைத் திருத்த இயலாது.'))}</p>`,
      onOk: () => {
        upsert(n);
        addAudit(actor(), 'Notification created', 'Notification', `${n.id} — ${n.no}`);
        publishNotif(findNotif(n.id));
        persist();
        toast(T(`${n.id} published — news ticker and recruitment calendar updated`, `${n.id} வெளியிடப்பட்டது — செய்தி மற்றும் நாட்காட்டி புதுப்பிக்கப்பட்டன`));
        go('list');
      },
    });
  });
}

function checkAll() {
  const errs = validateAll($('#nfForm'));
  if (errs.length) {
    const c = control(errs[0].fld);
    c && c.focus();
    toast(T(`Please correct ${errs.length} field(s)`, `${errs.length} புலத்தை(களை)த் திருத்தவும்`), 'danger');
  }
  return !errs.length;
}

/* ------------------------------ FORM: data ---------------------------- */
function idFor(code) {
  if (F.editing) return F.editing.id;
  const clean = (code || '').trim().toUpperCase();
  const m = /^([A-Z]{2,4})(\d{2})$/.exec(clean), base = m ? `${m[1]}20${m[2]}` : (clean || `DRAFT${yearOf(val('nfStart') || relDate(0))}`);
  let id = base, k = 2; while (findNotif(id)) id = `${base}-${k++}`;
  return id;
}

function build() {
  const now = nowIso();
  const rawCode = val('nfCode').trim().toUpperCase();
  const code = rawCode || `DR${String(formYear()).slice(-2)}`;
  const postRows = readPostRows();
  const posts = postRows.filter((p) => p.code || p.en || p.ta).map((p) => [p.code || 'POST', p.en || p.code, p.ta || p.en || p.code]);

  const rules = F.rules.map((r) => ({ ...r }));
  const primaryRule = rules[0] || null;
  const age = Object.fromEntries(COMMS.map((c) => {
    const matched = rules.find((r) => (r.castes || []).includes(c));
    return [c, matched ? [matched.ageMin, matched.ageMax] : AGE_PC[c]];
  }));
  const allRuleGenders = [...new Set(rules.flatMap((r) => r.genders || []))];
  const exemptCastes = [...new Set(rules.filter((r) => Number(r.fee) === 0).flatMap((r) => r.castes || []))];
  const enteredFee = intOf(val('nfFee'));

  const broEn = val('nfBroEn').trim(), broTa = val('nfBroTa').trim();
  const titleEn = val('nfTitleEn').trim() || `Draft Notification (${code})`;
  const titleTa = val('nfTitleTa').trim() || titleEn;
  const shortEn = val('nfShortEn').trim() || titleEn;
  const shortTa = val('nfShortTa').trim() || titleTa;

  const base = F.editing
    ? { ...F.editing }
    : { id: idFor(rawCode), status: 'DRAFT', stage: 'APPLICATION', locked: false, createdAt: now, createdBy: actor() };

  const n = {
    ...base,
    code,
    no: val('nfNo').trim().toUpperCase() || `TNGSRP/DRAFT/${base.id}`,
    title: [titleEn, titleTa],
    short: [shortEn, shortTa],
    type: primaryRule ? primaryRule.recType : 'COMMON',
    dept: ['POLICE'],
    posts: posts.length ? posts : [['POST', 'General Post', 'பொதுப் பதவி']],
    postMatrix: base.postMatrix || [],
    matrix: base.matrix || {},
    vacancies: base.vacancies || 0,
    start: val('nfStart') || relDate(7),
    end: val('nfEnd') || relDate(37),
    cutoff: primaryRule ? primaryRule.cutoff : julyFirst(formYear()),
    age,
    relax: { ...RLX_PC },
    minQual: primaryRule ? primaryRule.minQual : 'SSLC',
    includePwbd: rules.length ? rules.some((r) => r.pwbd !== 'EXCLUDE') : true,
    feeMode: rules.length ? 'RULE_ENGINE' : 'STANDARD',
    fee: enteredFee,
    feeExempt: exemptCastes,
    stages: STAGES[primaryRule ? primaryRule.recType : 'COMMON'],
    examDate: val('nfExam') || null,
    rules,
    updatedAt: now,
    updatedBy: actor(),
  };
  if (F.docFile) n.notificationDoc = { ...F.docFile };
  else delete n.notificationDoc;
  if (allRuleGenders.length && allRuleGenders.length < ALL_GENDERS.length) n.genders = allRuleGenders;
  if (broEn) n.brochure = [broEn, broTa || broEn];
  return n;
}

function upsert(n) { const list = TN.db.notifications, i = list.findIndex((x) => x.id === n.id); if (i >= 0) list[i] = n; else list.unshift(n); }

function persistDraftSilently(auditNote) {
  const n = build();
  const isNew = !F.editing;
  upsert(n);
  F.editing = n;
  addAudit(actor(), isNew ? 'Notification created (Draft)' : 'Notification draft updated', 'Notification', `${n.id} — ${auditNote}`);
  persist();
}

function saveFullDraft() {
  const n = build();
  const isNew = !F.editing;
  upsert(n);
  F.editing = n;
  addAudit(actor(), isNew ? 'Notification created (Draft)' : 'Notification draft updated', 'Notification', `${n.id} — ${n.no}`);
  persist();
  toast(T(`Draft ${n.id} saved.`, `வரைவு ${n.id} சேமிக்கப்பட்டது.`), 'info');
  go('list');
}

/* ------------------------------ dashboard ----------------------------- */
/* Department users see the dashboard of their own department (window.Dashboard, dashboard.js). */
const officerScope = () => {
  const o = officer(); if (!o) return null;
  const acct = (TN.officers || []).find((x) => x.id === o.id) || {};
  return { dept: o.dept || acct.dept || null, sub: o.subDept || acct.subDept || null };
};
function renderDash() {
  const box = $('#dashBody'), scope = officerScope();
  if (!window.Dashboard || !scope || !scope.dept) {
    box.innerHTML = `<div class="pf-head"><div><div class="eyebrow">${bi('Officials Workspace', 'அலுவலர் பணியிடம்')}</div><h1 id="h-dash">${bi('Recruitment dashboard', 'ஆட்சேர்ப்புத் தகவல் பலகை')}</h1></div></div>
      <div class="alert alert-warning"><i class="bi bi-exclamation-triangle" aria-hidden="true"></i> ${window.Dashboard
        ? bi('Your user ID is not mapped to a department yet. Ask the super admin to map it.', 'உங்கள் பயனர் குறியீடு இன்னும் எந்தத் துறையுடனும் இணைக்கப்படவில்லை. மேலாண் நிர்வாகியிடம் கோரவும்.')
        : bi('The dashboard could not be loaded. Reload the page.', 'தகவல் பலகையை ஏற்ற இயலவில்லை. பக்கத்தை மீண்டும் ஏற்றவும்.')}</div>`;
    applyI18n(box); return;
  }
  Dashboard.render(box, { scope, eyebrow: ['Officials Workspace — Department user', 'அலுவலர் பணியிடம் — துறைப் பயனர்'], appsLink: (n) => `#apps/${n.id}` });
}

/* ------------------------------ router -------------------------------- */
function showView(id) {
  $$('.view').forEach((v) => v.classList.toggle('d-none', v.id !== `view-${id}`));
  const nav = id === 'dash' ? 'dash' : 'list';
  $$('#mainNav .nav-link[data-nav]').forEach((a) => {
    const on = id !== 'login' && a.dataset.nav === nav;
    a.classList.toggle('active', on);
    if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  });
}
function route() {
  $$('.popover').forEach((p) => p.remove());
  const [view, id] = (location.hash.replace(/^#/, '') || 'dash').split('/');
  if (!officer()) { renderLogin(); showView('login'); return; }
  if (view === 'login') return go('dash');
  if (view === 'dash') { renderDash(); showView('dash'); return; }
  if (view === 'apps') { renderApps(id); showView('apps'); window.scrollTo(0, 0); return; }
  if (view === 'new') { renderForm(null); showView('form'); window.scrollTo(0, 0); return; }
  if (view === 'edit' || view === 'view') { const n = findNotif(id); if (!n) return go('list'); renderForm(n); showView('form'); window.scrollTo(0, 0); return; }
  renderList(); showView('list');
}
window.addEventListener('hashchange', route);

/* ------------------------------ init ---------------------------------- */
function init() {
  TN.wireShell({
    renderUser: renderOfficerChip,
    onHeader: () => { const b = $('#btnOffLogout'); if (b) b.onclick = () => { addAudit(actor(), 'Officer logout', 'Session', `${officer().user} signed out`); TN.db.officer = null; persist(); toast(T('Logged out successfully', 'வெற்றிகரமாக வெளியேறினீர்கள்'), 'info'); TN.renderHeaderUser(); go('dash'); }; },
    onLangChange: () => { if (!$('#view-form').classList.contains('d-none')) { renumberPosts(); } else route(); },
    onExternalChange: () => { TN.renderHeaderUser(); if ($('#view-form').classList.contains('d-none')) route(); },
  });
  document.addEventListener('click', (e) => {
    const a = e.target.closest('[data-act]');
    if (a) { const n = findNotif(a.dataset.id); if (!n) return; if (a.dataset.act === 'edit') go(`edit/${n.id}`); else if (a.dataset.act === 'view') go(`view/${n.id}`); else onListAction(a.dataset.act, n); }
    const t = e.target.closest('[data-pwtoggle]'); if (t) { const i = $(`#${t.dataset.pwtoggle}`); const show = i.type === 'password'; i.type = show ? 'text' : 'password'; t.innerHTML = `<i class="bi ${show ? 'bi-eye-slash' : 'bi-eye'}"></i>`; }
  });
  applyI18n(document);
  route();
}
document.readyState === 'loading' ? document.addEventListener('DOMContentLoaded', init) : init();
})();