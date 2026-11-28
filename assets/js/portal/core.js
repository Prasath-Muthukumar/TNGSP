/* =====================================================================
   TNGSRP — Recruitment portal core, shared by
     jobs.html          Recruitments, OTR login, My Applications
     application.html   7-step online application form
     admin/admin.html   Officials workspace (notifications, applications)
   Vanilla JS + Bootstrap 5.3. Exposes window.TN.

   Data
     - Notifications, applications, news, audit trail and the officer
       session live in one browser-local database (localStorage, DB v4).
     - Candidates come from the OTR module: a candidate logs in with the
       OTR number (window.OtrDirectory, assets/js/shared/otr-directory.js)
       and a read-only copy of the OTR profile is kept for the portal.
     - SMS / e-mail alerts and payments go through window.Services.

   Extension points (used by assets/js/demo/demo.js, never required):
     TN.hook('seed' | 'load', fn(db))   fill a fresh / loaded database
     TN.addFieldTool(fn(fld, key, cfg)) extra buttons next to a field label
     TN.officers                        officer accounts for admin login
   ===================================================================== */
(() => {
'use strict';

/* ------------------------------ constants ----------------------------- */
const CUTOFF = '2026-07-01';                 // age reckoned as on 1st July of notification year
const DB_KEY = 'TNGSRP-portal-db-v4', UI_KEY = 'TNGSRP_portal_ui_v2';

/* ------------------------------ tiny DOM utils ------------------------ */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
let uidN = 0;
const uid = (p = 'u') => `${p}${Date.now().toString(36)}${(uidN++).toString(36)}`;
const nowIso = () => new Date().toISOString();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/* ------------------------------ i18n ---------------------------------- */
let lang = 'en';
const T = (en, ta) => (lang === 'ta' ? ta ?? en : en);
const TP = (p) => (Array.isArray(p) ? T(p[0], p[1]) : String(p ?? ''));
/** bilingual inline markup — switched instantly by applyI18n() */
const bi = (en, ta) => `<span data-ta="${esc(ta)}">${esc(en)}</span>`;
function applyI18n(root = document) {
  $$('[data-ta]', root).forEach((el) => {
    if (el.dataset.en === undefined) el.dataset.en = el.innerHTML;
    el.innerHTML = lang === 'ta' ? el.dataset.ta : el.dataset.en;
  });
  $$('[data-ta-ph]', root).forEach((el) => {
    if (el.dataset.enPh === undefined) el.dataset.enPh = el.getAttribute('placeholder') || '';
    el.setAttribute('placeholder', lang === 'ta' ? el.dataset.taPh : el.dataset.enPh);
  });
  $$('.invalid-feedback[data-err-en]', root).forEach((el) => (el.textContent = lang === 'ta' ? el.dataset.errTa : el.dataset.errEn));
}

/* ------------------------------ formatting ---------------------------- */
const pad = (n) => String(n).padStart(2, '0');
const fmtDate = (iso) => { if (!iso) return '—'; const d = new Date(iso); return isNaN(d) ? '—' : `${pad(d.getDate())}.${pad(d.getMonth() + 1)}.${d.getFullYear()}`; };
const fmtDT = (iso) => { if (!iso) return '—'; const d = new Date(iso); let h = d.getHours(); const ap = h >= 12 ? 'PM' : 'AM'; h = h % 12 || 12; return `${fmtDate(iso)} ${pad(h)}:${pad(d.getMinutes())} ${ap}`; };
const relDate = (days) => { const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() + days); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const maskAadhaar = (last4) => `XXXX-XXXX-${last4}`;
const maskMobile = (m) => (m && m.length === 10 ? `${m.slice(0, 2)}XXXXXX${m.slice(-2)}` : m);
const fmtKB = (b) => `${(b / 1024).toFixed(1)} KB`;
const inr = (n) => `₹${Number(n).toLocaleString('en-IN')}`;

/* ------------------------------ SHA-256 (sync) ------------------------ */
const K256 = new Uint32Array([0x428a2f98,0x71374491,0xb5c0fbcf,0xe9b5dba5,0x3956c25b,0x59f111f1,0x923f82a4,0xab1c5ed5,0xd807aa98,0x12835b01,0x243185be,0x550c7dc3,0x72be5d74,0x80deb1fe,0x9bdc06a7,0xc19bf174,0xe49b69c1,0xefbe4786,0x0fc19dc6,0x240ca1cc,0x2de92c6f,0x4a7484aa,0x5cb0a9dc,0x76f988da,0x983e5152,0xa831c66d,0xb00327c8,0xbf597fc7,0xc6e00bf3,0xd5a79147,0x06ca6351,0x14292967,0x27b70a85,0x2e1b2138,0x4d2c6dfc,0x53380d13,0x650a7354,0x766a0abb,0x81c2c92e,0x92722c85,0xa2bfe8a1,0xa81a664b,0xc24b8b70,0xc76c51a3,0xd192e819,0xd6990624,0xf40e3585,0x106aa070,0x19a4c116,0x1e376c08,0x2748774c,0x34b0bcb5,0x391c0cb3,0x4ed8aa4a,0x5b9cca4f,0x682e6ff3,0x748f82ee,0x78a5636f,0x84c87814,0x8cc70208,0x90befffa,0xa4506ceb,0xbef9a3f7,0xc67178f2]);
function sha256(str) {
  const msg = new TextEncoder().encode(str), bitLen = msg.length * 8, len = ((msg.length + 9 + 63) >> 6) << 6;
  const buf = new Uint8Array(len); buf.set(msg); buf[msg.length] = 0x80;
  const dv = new DataView(buf.buffer); dv.setUint32(len - 8, Math.floor(bitLen / 0x100000000)); dv.setUint32(len - 4, bitLen >>> 0);
  const H = new Uint32Array([0x6a09e667,0xbb67ae85,0x3c6ef372,0xa54ff53a,0x510e527f,0x9b05688c,0x1f83d9ab,0x5be0cd19]), W = new Uint32Array(64);
  const rotr = (x, n) => (x >>> n) | (x << (32 - n));
  for (let o = 0; o < len; o += 64) {
    for (let i = 0; i < 16; i++) W[i] = dv.getUint32(o + i * 4);
    for (let i = 16; i < 64; i++) { const a = W[i - 15], b = W[i - 2]; W[i] = (W[i - 16] + (rotr(a, 7) ^ rotr(a, 18) ^ (a >>> 3)) + W[i - 7] + (rotr(b, 17) ^ rotr(b, 19) ^ (b >>> 10))) >>> 0; }
    let [a, b, c, d, e, f, g, h] = H;
    for (let i = 0; i < 64; i++) {
      const t1 = (h + (rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25)) + ((e & f) ^ (~e & g)) + K256[i] + W[i]) >>> 0;
      const t2 = ((rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) >>> 0;
      h = g; g = f; f = e; e = (d + t1) >>> 0; d = c; c = b; b = a; a = (t1 + t2) >>> 0;
    }
    H[0] += a; H[1] += b; H[2] += c; H[3] += d; H[4] += e; H[5] += f; H[6] += g; H[7] += h;
  }
  return Array.from(H, (x) => (x >>> 0).toString(16).padStart(8, '0')).join('');
}
const cleanDigits = (v) => String(v || '').replace(/[\s-]/g, '');

/* ------------------------------ age ----------------------------------- */
function calcAge(dob, on) {
  const a = new Date(dob), b = new Date(on);
  let y = b.getFullYear() - a.getFullYear(), m = b.getMonth() - a.getMonth(), d = b.getDate() - a.getDate();
  if (d < 0) { m -= 1; d += new Date(b.getFullYear(), b.getMonth(), 0).getDate(); }
  if (m < 0) { y -= 1; m += 12; }
  return { y, m, d };
}
const ageText = (a) => T(`${a.y} Years, ${a.m} Months, ${a.d} Days`, `${a.y} ஆண்டுகள், ${a.m} மாதங்கள், ${a.d} நாட்கள்`);

/* ------------------------------ masters ------------------------------- */
const DISTRICTS = [['Ariyalur','அரியலூர்'],['Chengalpattu','செங்கல்பட்டு'],['Chennai','சென்னை'],['Coimbatore','கோயம்புத்தூர்'],['Cuddalore','கடலூர்'],['Dharmapuri','தருமபுரி'],['Dindigul','திண்டுக்கல்'],['Erode','ஈரோடு'],['Kallakurichi','கள்ளக்குறிச்சி'],['Kancheepuram','காஞ்சிபுரம்'],['Kanniyakumari','கன்னியாகுமரி'],['Karur','கரூர்'],['Krishnagiri','கிருஷ்ணகிரி'],['Madurai','மதுரை'],['Mayiladuthurai','மயிலாடுதுறை'],['Nagapattinam','நாகப்பட்டினம்'],['Namakkal','நாமக்கல்'],['Nilgiris','நீலகிரி'],['Perambalur','பெரம்பலூர்'],['Pudukkottai','புதுக்கோட்டை'],['Ramanathapuram','இராமநாதபுரம்'],['Ranipet','இராணிப்பேட்டை'],['Salem','சேலம்'],['Sivaganga','சிவகங்கை'],['Tenkasi','தென்காசி'],['Thanjavur','தஞ்சாவூர்'],['Theni','தேனி'],['Thoothukudi','தூத்துக்குடி'],['Tiruchirappalli','திருச்சிராப்பள்ளி'],['Tirunelveli','திருநெல்வேலி'],['Tirupathur','திருப்பத்தூர்'],['Tiruppur','திருப்பூர்'],['Tiruvallur','திருவள்ளூர்'],['Tiruvannamalai','திருவண்ணாமலை'],['Tiruvarur','திருவாரூர்'],['Vellore','வேலூர்'],['Viluppuram','விழுப்புரம்'],['Virudhunagar','விருதுநகர்']];
const TN = DISTRICTS.map((d) => d[0]);
const OPTIONS = {
  DISTRICTS: [...DISTRICTS, ['Other State', 'பிற மாநிலம்']],
  COMMUNITIES: [['OC','OC — Open Competition','OC — பொதுப் போட்டி'],['BC','BC — Backward Class','BC — பிற்படுத்தப்பட்டோர்'],['BCM','BCM — Backward Class (Muslim)','BCM — பிற்படுத்தப்பட்டோர் (முஸ்லீம்)'],['MBC/DNC','MBC/DNC — Most Backward / Denotified','MBC/DNC — மிகவும் பிற்படுத்தப்பட்டோர் / சீர்மரபினர்'],['SC','SC — Scheduled Caste','SC — ஆதிதிராவிடர்'],['SCA','SCA — Scheduled Caste (Arunthathiyar)','SCA — அருந்ததியர்'],['ST','ST — Scheduled Tribe','ST — பழங்குடியினர்']],
  RELIGIONS: [['Hindu','இந்து'],['Muslim','முஸ்லீம்'],['Christian','கிறித்தவர்'],['Sikh','சீக்கியர்'],['Buddhist','பௌத்தர்'],['Jain','சமணர்'],['Others','பிற']],
  MARITAL: [['Unmarried','திருமணமாகாதவர்'],['Married','திருமணமானவர்'],['Widow','விதவை'],['Widower','மனைவியை இழந்தவர்'],['Divorcee','விவாகரத்து பெற்றவர்']],
  AUTHORITIES: [['Tahsildar','வட்டாட்சியர்'],['Zonal Deputy Tahsildar','மண்டல துணை வட்டாட்சியர்'],['Revenue Divisional Officer','வருவாய்க் கோட்டாட்சியர்'],['District Collector','மாவட்ட ஆட்சியர்']],
  DEPARTMENTS: [['Home (Police) Department','உள்துறை (காவல்)'],['Home (Prisons) Department','உள்துறை (சிறை)'],['Fire & Rescue Services','தீயணைப்பு & மீட்புப் பணிகள்'],['School Education Department','பள்ளிக் கல்வித் துறை'],['Revenue Department','வருவாய்த் துறை'],['Central Govt. / PSU','மத்திய அரசு / பொதுத்துறை']],
  DISABILITY: [['Locomotor Disability','இயக்கக் குறைபாடு'],['Low Vision','குறைந்த பார்வை'],['Hard of Hearing','செவித்திறன் குறைபாடு'],['Specific Learning Disability','குறிப்பிட்ட கற்றல் குறைபாடு']],
  SPORTS: [['National','தேசிய / சர்வதேச'],['State','மாநில'],['University','பல்கலைக்கழகம்'],['District','மாவட்ட']],
  NCC: [['A',"NCC 'A' Certificate","NCC 'A' சான்றிதழ்"],['B',"NCC 'B' Certificate","NCC 'B' சான்றிதழ்"],['C',"NCC 'C' Certificate","NCC 'C' சான்றிதழ்"]],
};
const QUALS = { SSLC: ['SSLC (10th)', 'எஸ்.எஸ்.எல்.சி (10ஆம் வகுப்பு)'], HSC: ['HSC (12th)', 'மேல்நிலை (12ஆம் வகுப்பு)'], DIPLOMA: ['Diploma', 'பட்டயப் படிப்பு'], UG: ['UG Degree', 'இளநிலைப் பட்டம்'], PG: ['PG Degree', 'முதுநிலைப் பட்டம்'], OTHER: ['Other (specify course)', 'பிற (படிப்பைக் குறிப்பிடவும்)'] };
const QUAL_RANK = { SSLC: 1, HSC: 2, DIPLOMA: 2, UG: 3, PG: 4, OTHER: 1 };
const pctOf = (o, t) => (o !== '' && t !== '' && +t > 0 ? Math.round((+o / +t) * 10000) / 100 : null);
const BOARDS = ['State Board of School Examinations (Tamil Nadu)', 'Central Board of Secondary Education (CBSE)', 'Directorate of Technical Education, Tamil Nadu', 'University of Madras', 'Madurai Kamaraj University', 'Bharathiar University', 'Anna University', 'Annamalai University'];
const opt = (o) => (o.length === 3 ? { v: o[0], en: o[1], ta: o[2] } : { v: o[0], en: o[0], ta: o[1] });
const optionsHtml = (name) => `<option value="" data-ta="-- தேர்ந்தெடுக்கவும் --">-- Select --</option>` + OPTIONS[name].map(opt).map((o) => `<option value="${esc(o.v)}" data-ta="${esc(o.ta)}">${esc(o.en)}</option>`).join('');
const optLabel = (name, v) => { const o = OPTIONS[name].map(opt).find((x) => x.v === v); return o ? T(o.en, o.ta) : v || '—'; };

/* Recruitment notifications live in db.notifications: created and published
   in admin/admin.html, listed (published only) on jobs.html. */
const AGE_PC = { OC: [18, 26], BC: [18, 28], BCM: [18, 28], 'MBC/DNC': [18, 28], SC: [18, 31], SCA: [18, 31], ST: [18, 31] };
const AGE_SI = { OC: [20, 30], BC: [20, 32], BCM: [20, 32], 'MBC/DNC': [20, 32], SC: [20, 35], SCA: [20, 35], ST: [20, 35] };
const RLX_PC = { TG: 31, DW: 37, EXSM: 47 }, RLX_SI = { TG: 35, DW: 37, EXSM: 47 };
const DEPTS = { POLICE: ['Police', 'காவல்'], PRISONS: ['Prisons', 'சிறைத்துறை'], FIRE: ['Fire & Rescue', 'தீயணைப்பு & மீட்பு'] };
/* Sub-departments: key → [department, name EN, name TA]; POST_SUB maps a post code to its sub-department.
   Replace both with the department master once the server provides it. */
const SUB_DEPTS = {
  POLICE_LO: ['POLICE', 'Law & Order (Taluk)', 'சட்டம் ஒழுங்கு (தாலுகா)'],
  POLICE_AR: ['POLICE', 'Armed Reserve', 'ஆயுதப்படை'],
  POLICE_TSP: ['POLICE', 'Tamil Nadu Special Police', 'தமிழ்நாடு சிறப்புக் காவல்படை'],
  POLICE_TECH: ['POLICE', 'Technical Services', 'தொழில்நுட்பப் பிரிவு'],
  POLICE_FP: ['POLICE', 'Fingerprint Bureau', 'கைரேகைப் பிரிவு'],
  POLICE_CSG: ['POLICE', 'Coastal Security Group', 'கடலோரப் பாதுகாப்புக் குழுமம்'],
  PRISONS_WARD: ['PRISONS', 'Prison Warders', 'சிறைக் காவலர் பிரிவு'],
  PRISONS_ADMN: ['PRISONS', 'Prison Administration', 'சிறை நிர்வாகம்'],
  FIRE_STN: ['FIRE', 'Fire & Rescue Stations', 'தீயணைப்பு & மீட்பு நிலையங்கள்'],
};
const POST_SUB = {
  'SI-TK': 'POLICE_LO', 'SI-DQ': 'POLICE_LO', AR: 'POLICE_AR', 'SI-AR': 'POLICE_AR', 'PC-SQ': 'POLICE_AR', TSP: 'POLICE_TSP', 'SI-TSP': 'POLICE_TSP',
  'SI-TECH': 'POLICE_TECH', 'SI-FP': 'POLICE_FP', 'CSG-PC': 'POLICE_CSG', 'CSG-BD': 'POLICE_CSG', 'CSG-MR': 'POLICE_CSG',
  JW: 'PRISONS_WARD', 'JW-W': 'PRISONS_WARD', AJ: 'PRISONS_ADMN', FM: 'FIRE_STN', SFO: 'FIRE_STN',
};
/** Department and sub-department of one post of a notification: { dept, sub } — sub is '' when the post is not mapped */
function postUnit(n, code) {
  const sub = POST_SUB[code];
  if (sub && SUB_DEPTS[sub]) return { dept: SUB_DEPTS[sub][0], sub };
  return { dept: ((n && n.dept) || [])[0] || '', sub: '' };
}
const subDeptsOf = (dept) => Object.keys(SUB_DEPTS).filter((k) => !dept || SUB_DEPTS[k][0] === dept);
/* Officials: a department user works in admin/admin.html for one department (optionally one sub-department);
   the super admin (admin/superadmin.html) manages department users and sees every department. */
const OFFICER_ROLES = { SUPER_ADMIN: ['Super admin', 'மேலாண் நிர்வாகி'], DEPT: ['Department user', 'துறைப் பயனர்'] };
const COMMS = ['OC', 'BC', 'BCM', 'MBC/DNC', 'SC', 'SCA', 'ST'];
const OTHER_UNITS = 'Other Districts';
const STAGES = { COMMON: ['WRITTEN', 'PET', 'SPECIAL_MARKS'], JOINT: ['WRITTEN', 'PET', 'VIVA', 'SPECIAL_MARKS'] };
const STAGE_ORDER = ['WRITTEN', 'PET', 'VIVA', 'SPECIAL_MARKS'];
const ALL_GENDERS = ['Male', 'Female', 'Transgender'];
const FEE_EXEMPT_ALL = ['SC', 'SCA', 'ST', 'DW', 'PwBD'];
const NOTIF_STATUS = { DRAFT: [['Draft', 'வரைவு'], 'text-bg-secondary'], PUBLISHED: [['Published', 'வெளியிடப்பட்டது'], 'text-bg-success'], WITHDRAWN: [['Withdrawn', 'திரும்பப் பெறப்பட்டது'], 'text-bg-danger'], ARCHIVED: [['Archived', 'காப்பகப்படுத்தப்பட்டது'], 'text-bg-primary'] };
const NOTIF_STAGE = { APPLICATION: ['Application', 'விண்ணப்பம்'], SCRUTINY: ['Scrutiny', 'பரிசீலனை'], WRITTEN_EXAM: ['Written Exam', 'எழுத்துத் தேர்வு'], ANSWER_KEY: ['Answer Key', 'விடைக்குறிப்பு'], PET: ['PET', 'உடற்தகுதித் தேர்வு'], VIVA: ['Viva-Voce', 'நேர்முகத் தேர்வு'], RESULT: ['Result', 'முடிவு'], COMPLETED: ['Completed', 'நிறைவு'] };
/** Largest-remainder split of a vacancy count by the TN reservation percentages */
function splitByCommunity(total) {
  const pct = [31, 26.5, 3.5, 20, 15, 3, 1];
  const out = COMMS.map((c, i) => { const x = (total * pct[i]) / 100; return { c, n: Math.floor(x), rem: x - Math.floor(x) }; });
  let left = total - out.reduce((s, r) => s + r.n, 0);
  [...out].sort((a, b) => b.rem - a.rem).forEach((r) => { if (left > 0) { r.n += 1; left -= 1; } });
  return Object.fromEntries(out.map((r) => [r.c, r.n]));
}
const vacMatrix = (d) => Object.fromEntries(Object.entries(d).map(([k, v]) => [k, splitByCommunity(v)]));
const autoUnits = (v) => { const a = Math.round(v * 0.2), b = Math.round(v * 0.15); return { Chennai: a, Madurai: b, [OTHER_UNITS]: v - a - b }; };
const matrixTotal = (m) => Object.values(m || {}).reduce((s, r) => s + COMMS.reduce((x, k) => x + (+r[k] || 0), 0), 0);
const julyFirst = (y) => `${y}-07-01`;
/* live notification accessors (all statuses / published only) */
const notifs = () => (db && db.notifications) || [];
const findNotif = (id) => notifs().find((n) => n.id === id);
const cutoffOf = (n) => n.cutoff || CUTOFF;
const dayStart = (iso) => new Date(iso + 'T00:00:00'), dayEnd = (iso) => new Date(iso + 'T23:59:59');
const isCorrOpen = (n) => !!(n && n.corrStart && n.corrEnd) && new Date() >= dayStart(n.corrStart) && new Date() <= dayEnd(n.corrEnd);
const jobStatus = (n) => { const t = new Date(), s = new Date(n.start + 'T00:00:00'), e = new Date(n.end + 'T23:59:59'); return t < s ? 'UPCOMING' : t > e ? 'CLOSED' : 'OPEN'; };
const isOpen = (n) => !!n && n.status === 'PUBLISHED' && jobStatus(n) === 'OPEN';

/* Application status (React APP_STATUS_META) and the 7-step candidate tracker */
const APP_STATUS = {
  DRAFT: [['Draft', 'வரைவு'], 'text-bg-secondary'], SUBMITTED: [['Submitted & Paid', 'சமர்ப்பிக்கப்பட்டது'], 'text-bg-info'], RESUBMITTED: [['Re-submitted after Correction', 'திருத்தத்திற்குப் பின் மறுசமர்ப்பிப்பு'], 'text-bg-info'],
  DEFICIENCY: [['Deficiency Memo Issued', 'குறைபாட்டுக் குறிப்பாணை'], 'text-bg-warning'], ESCALATED: [['Escalated to Checker', 'சரிபார்ப்பாளருக்கு அனுப்பப்பட்டது'], 'text-bg-warning'], APPROVED: [['Scrutiny Approved', 'பரிசீலனை ஒப்புதல்'], 'text-bg-success'],
  REJECTED: [['Rejected', 'நிராகரிக்கப்பட்டது'], 'text-bg-danger'], HALL_TICKET: [['Written Hall Ticket Issued', 'எழுத்துத் தேர்வு நுழைவுச்சீட்டு'], 'text-bg-primary'], WRITTEN_QUALIFIED: [['Written Exam Qualified', 'எழுத்துத் தேர்வில் தகுதி'], 'text-bg-success'],
  WRITTEN_FAILED: [['Not Qualified (Written)', 'எழுத்துத் தேர்வில் தகுதியில்லை'], 'text-bg-danger'], PET_QUALIFIED: [['PET Qualified', 'உடற்தகுதித் தேர்வில் தகுதி'], 'text-bg-success'], PET_FAILED: [['PET Not Qualified', 'உடற்தகுதித் தேர்வில் தகுதியில்லை'], 'text-bg-danger'],
  VIVA_DONE: [['Viva-Voce / Special Marks Done', 'நேர்முகத் தேர்வு / சிறப்பு மதிப்பெண் முடிந்தது'], 'text-bg-info'], SELECTED: [['Provisionally Selected', 'தற்காலிகமாகத் தேர்வு'], 'text-bg-success'], NOT_SELECTED: [['Not Selected', 'தேர்வு செய்யப்படவில்லை'], 'text-bg-secondary'],
};
const TRACKER_STEPS = [['Draft', 'வரைவு'], ['Submitted & Paid', 'சமர்ப்பித்து கட்டணம் செலுத்தப்பட்டது'], ['Scrutiny Approved / Deficiency Memo', 'பரிசீலனை ஒப்புதல் / குறைபாட்டுக் குறிப்பாணை'], ['Written Hall Ticket Issued', 'எழுத்துத் தேர்வு நுழைவுச்சீட்டு வழங்கப்பட்டது'], ['PET Qualified', 'உடற்தகுதித் தேர்வில் தகுதி'], ['Viva-Voce / Special Marks', 'நேர்முகத் தேர்வு / சிறப்பு மதிப்பெண்'], ['Final Provisional Selection', 'இறுதி தற்காலிகத் தேர்வு']];
const TRACKER_INDEX = { DRAFT: 0, SUBMITTED: 1, RESUBMITTED: 1, ESCALATED: 1, DEFICIENCY: 2, APPROVED: 2, REJECTED: 2, HALL_TICKET: 3, WRITTEN_QUALIFIED: 3, WRITTEN_FAILED: 3, PET_QUALIFIED: 4, PET_FAILED: 4, VIVA_DONE: 5, SELECTED: 6, NOT_SELECTED: 6 };
const CORRECTABLE = ['SUBMITTED', 'RESUBMITTED', 'ESCALATED', 'APPROVED', 'DEFICIENCY'];
const trackerState = (s) => (s === 'DEFICIENCY' ? 'warning' : ['REJECTED', 'WRITTEN_FAILED', 'PET_FAILED', 'NOT_SELECTED'].includes(s) ? 'danger' : 'ok');
const appStatusBadge = (s) => { const m = APP_STATUS[s] || APP_STATUS.SUBMITTED; return `<span class="badge ${m[1]}">${bi(m[0][0], m[0][1])}</span>`; };
const notifStatusBadge = (s) => { const m = NOTIF_STATUS[s] || NOTIF_STATUS.DRAFT; return `<span class="badge ${m[1]}">${bi(m[0][0], m[0][1])}</span>`; };
/** Accessible 7-step status tracker (horizontal on wide screens, vertical on phones) */
function statusTracker(status) {
  const reached = TRACKER_INDEX[status] ?? 1, state = trackerState(status);
  return `<ol class="status-tracker" aria-label="${esc(T('Application progress', 'விண்ணப்ப முன்னேற்றம்'))}">${TRACKER_STEPS.map((s, i) => {
    const done = i < reached || (i === reached && state === 'ok'), cur = i === reached;
    const tone = cur && state === 'warning' ? 'warn' : cur && state === 'danger' ? 'bad' : done ? 'done' : 'todo';
    const icon = tone === 'done' ? '<i class="bi bi-check-lg"></i>' : tone === 'warn' ? '<i class="bi bi-exclamation-lg"></i>' : tone === 'bad' ? '<i class="bi bi-x-lg"></i>' : i + 1;
    return `<li class="trk ${tone}${cur ? ' cur' : ''}${i < reached ? ' passed' : ''}"${cur ? ' aria-current="step"' : ''}><span class="trk-dot" aria-hidden="true">${icon}</span><span class="trk-lbl">${bi(s[0], s[1])}${cur ? `<span class="visually-hidden"> (${esc(T('current', 'தற்போதைய'))})</span>` : ''}</span></li>`;
  }).join('')}</ol>`;
}
const daysTo = (iso) => Math.ceil((new Date(iso + 'T23:59:59') - new Date()) / 86400000);

/* ------------------------------ database ------------------------------ */
let db;
const HOOKS = { seed: [], load: [] };
/** Extension point: fn(db) runs on a fresh database ('seed') or each time the database is loaded ('load'). */
const hook = (name, fn) => { if (HOOKS[name]) HOOKS[name].push(fn); };
function persist() {
  try { localStorage.setItem(DB_KEY, JSON.stringify(db)); }
  catch { toast(T('Browser storage is full — remove some data and try again.', 'உலாவிச் சேமிப்பு நிரம்பியது — சில தரவை நீக்கி மீண்டும் முயற்சிக்கவும்.'), 'warning'); }
}
const fresh = () => ({ version: 4, candidates: [], counters: { app: 100 }, session: null, notifications: [], news: [], audit: [], officer: null });
function loadDb() {
  let d = null;
  try { const raw = localStorage.getItem(DB_KEY); if (raw) { const x = JSON.parse(raw); if (x && x.version === 4) d = x; } } catch { /* start fresh */ }
  if (!d) { d = fresh(); HOOKS.seed.forEach((fn) => fn(d)); }
  HOOKS.load.forEach((fn) => fn(d));
  return d;
}
/* audit trail + public news (shared by admin.html and jobs.html) */
function addAudit(actor, action, entity, detail) { db.audit.unshift({ id: uid('au'), at: nowIso(), actor, action, entity, detail }); db.audit = db.audit.slice(0, 200); }
function addNews(n, en, ta) { db.news.unshift({ id: uid('nw'), at: nowIso(), notifId: n && n.id, text: [en, ta] }); db.news = db.news.slice(0, 40); }
const nextAppNo = (n) => { db.counters.app += 1; return `${n.code || n.id.slice(0, 4)}${String(db.counters.app).padStart(6, '0')}`; };
/** every application (all candidates) for a notification */
const appsFor = (id) => db.candidates.flatMap((c) => (c.applications || []).filter((a) => a.notifId === id).map((a) => ({ a, c })));
const findCand = (otrNo) => db.candidates.find((c) => c.otrNo === otrNo);
const current = () => (db.session ? findCand(db.session) : null);

/* ------------------------------ OTR candidates ------------------------ */
/** Portal copy of an OTR profile (OtrDirectory.profile), in the shape used by eligibility, fee and slips. */
function candidateFrom(p, prev = {}) {
  const yn = (b) => (b ? 'Yes' : 'No');
  const job = (p.experience || []).find((x) => x.current) || {};
  return {
    otrNo: p.otrNo, username: p.username, fileRef: p.fileRef, status: p.status, validUntil: p.validUntil, activatedAt: p.activatedOn,
    personal: { fullName: p.name, fatherName: p.fatherName, motherName: p.motherName, gender: p.gender, dob: p.dob, nationality: p.nationality, religion: p.religion,
      maritalStatus: p.maritalStatus, community: p.community, subCaste: p.subCaste,
      commCert: p.commCert && p.commCert.no ? { no: p.commCert.no, authority: p.commCert.authority, date: p.commCert.date, place: p.commCert.place } : null },
    contact: { mobile: p.mobile, email: p.email },
    address: { comm: p.address.comm, perm: p.address.perm },
    docs: { photo: p.photo ? { dataUrl: p.photo } : null, signature: p.signature ? { dataUrl: p.signature } : null, thumb: p.thumb ? { dataUrl: p.thumb } : null },
    education: (p.education || []).filter((e) => e.level).map((e) => ({ ...e })),
    reservation: { pstm: yn(p.reservation.pstm), exsm: yn(p.reservation.exsm), dw: yn(p.reservation.widow), pwbd: yn(p.reservation.pwbd), sports: yn(p.reservation.sports), ncc: yn(p.reservation.ncc), nccCert: p.reservation.nccCert },
    employment: { inGovt: yn(/Government|PSU|Local body/.test(job.type || '')), dept: job.org || '', desig: job.post || '' },
    applications: prev.applications || [],
  };
}
/** Adds / refreshes the portal copy of an OTR profile; keeps the candidate's applications. */
function syncCandidate(p) {
  const i = db.candidates.findIndex((c) => c.otrNo === p.otrNo);
  const c = candidateFrom(p, i >= 0 ? db.candidates[i] : {});
  if (i >= 0) db.candidates[i] = c; else db.candidates.push(c);
  return c;
}
/** Latest OTR profile (read-only) of the logged-in candidate, straight from the OTR module. */
const otrProfile = () => (db && db.session && window.OtrDirectory ? OtrDirectory.profile(db.session) : null);
/** Refreshes the logged-in candidate from the OTR module; ends the session when the OTR is no longer active. */
function refreshSession() {
  if (!db.session) return;
  const p = otrProfile();
  if (p && p.status === 'ACTIVE') syncCandidate(p);
  else db.session = null;
}

/* ------------------------------ alerts / toasts ----------------------- */
/** SMS / e-mail alert through Services.notify (nothing happens until an alert gateway is connected). */
function sendMsg(channel, to, text) {
  try { if (window.Services) Services.notify({ channel, to, text }); } catch { /* an alert never blocks the user */ }
}
function toast(msg, tone = 'success') {
  const el = document.createElement('div');
  const bg = { success: 'text-bg-success', danger: 'text-bg-danger', warning: 'text-bg-warning', info: 'text-bg-primary' }[tone] || 'text-bg-dark';
  el.className = `toast align-items-center border-0 ${bg}`; el.setAttribute('role', tone === 'danger' ? 'alert' : 'status');
  el.innerHTML = `<div class="d-flex"><div class="toast-body">${esc(msg)}</div><button type="button" class="btn-close btn-close-white me-2 m-auto" data-bs-dismiss="toast" aria-label="Close"></button></div>`;
  let box = $('#toasts');
  if (!box) { box = document.createElement('div'); box.id = 'toasts'; box.className = 'toast-container position-fixed bottom-0 end-0 p-3'; box.setAttribute('aria-live', 'polite'); document.body.appendChild(box); }
  box.appendChild(el);
  const t = new bootstrap.Toast(el, { delay: tone === 'danger' ? 7000 : 4500 }); t.show();
  el.addEventListener('hidden.bs.toast', () => el.remove());
}

/* ------------------------------ validation rule texts ------------------
   Each FIELDS entry: rules (shown in the "?" popover),
   validate(value, fld) → null | [en, ta] error, optional get().
   (Demo values for fields are provided separately by demo.js.)
   ---------------------------------------------------------------------- */
const R = {
  req: ['Required — cannot be left blank', 'கட்டாயம் — காலியாக விடக் கூடாது'],
  name: ['Alphabets (A–Z) and spaces only — no digits or symbols', 'எழுத்துகள் (A–Z) மற்றும் இடைவெளி மட்டும் — எண்கள்/குறியீடுகள் கூடாது'],
  max100: ['Maximum 100 characters', 'அதிகபட்சம் 100 எழுத்துகள்'],
  upper: ['Converted to UPPERCASE automatically', 'தானாகப் பெரிய எழுத்துகளாக மாற்றப்படும்'],
  locked: ['LOCKED after registration — cannot be edited later', 'பதிவுக்குப் பின் பூட்டப்படும் — பின்னர் திருத்த இயலாது'],
  list: ['Must be selected from the list', 'பட்டியலிலிருந்து தேர்ந்தெடுக்க வேண்டும்'],
  pdf: ['PDF only (.pdf), 50 KB – 200 KB', 'PDF மட்டும் (.pdf), 50 KB – 200 KB'],
  magicPdf: ['File content is checked for a genuine PDF signature (%PDF)', 'உண்மையான PDF கையொப்பம் (%PDF) சரிபார்க்கப்படும்'],
  magicJpg: ['File content is checked for a genuine JPEG signature', 'உண்மையான JPEG கையொப்பம் சரிபார்க்கப்படும்'],
};
const E = (en, ta) => [en, ta];
const ERR = { req: E('This field is required', 'இந்தப் புலம் கட்டாயமானது'), sel: E('Please select an option', 'ஒரு விருப்பத்தைத் தேர்ந்தெடுக்கவும்') };
const required = (v) => (v === '' || v === null || v === undefined || v === false ? ERR.req : null);
const nameV = (v) => { v = (v || '').trim(); if (!v) return ERR.req; if (!/^[A-Za-z ]+$/.test(v)) return E('Only alphabets and spaces are allowed', 'எழுத்துகள் மற்றும் இடைவெளி மட்டுமே அனுமதி'); if (v.length > 100) return E('Maximum 100 characters', 'அதிகபட்சம் 100 எழுத்துகள்'); if (v.replace(/ /g, '').length < 2) return E('Enter at least 2 letters', 'குறைந்தது 2 எழுத்துகள்'); return null; };
const selV = (v) => (v ? null : ERR.sel);
const maxLen = (n) => (v) => (String(v || '').length > n ? E(`Maximum ${n} characters`, `அதிகபட்சம் ${n} எழுத்துகள்`) : null);
const pastDate = (v) => { if (!v) return ERR.req; const d = new Date(v); if (isNaN(d)) return E('Enter a valid date', 'சரியான தேதியை உள்ளிடவும்'); if (d > new Date()) return E('Date cannot be in the future', 'எதிர்காலத் தேதி கூடாது'); return null; };
const certNoV = (v) => { v = (v || '').trim(); if (!v) return ERR.req; return /^[A-Za-z0-9/\-. ]{3,30}$/.test(v) ? null : E('3–30 letters/digits; only / - . allowed', '3–30 எழுத்து/எண்கள்; / - . மட்டும் அனுமதி'); };
const yesNo = (v) => (v ? null : E('Please select Yes or No', 'ஆம் அல்லது இல்லை தேர்ந்தெடுக்கவும்'));
const val = (id) => { const el = document.getElementById(id); return el ? el.value : ''; };
const radioVal = (name, root = document) => { const r = $(`input[name="${name}"]:checked`, root); return r ? r.value : ''; };

const pick = (a) => a[Math.floor(Math.random() * a.length)];
const randInt = (a, b) => a + Math.floor(Math.random() * (b - a + 1));

const FIELDS = {
  // login with the OTR number (jobs.html)
  loginId: { rules: [R.req, ['Your OTR number (e.g. 470M285K) — or your OTR username / registered mobile number', 'உங்கள் OTR எண் (எ.கா. 470M285K) — அல்லது OTR பயனர் பெயர் / பதிவு செய்த கைபேசி எண்'], ['The OTR must be activated (OTR fee paid)', 'OTR செயல்படுத்தப்பட்டிருக்க வேண்டும் (OTR கட்டணம் செலுத்தப்பட்டது)']], validate: (v) => required((v || '').trim()) },
  loginPassword: { rules: [R.req, ['The password of your OTR account', 'உங்கள் OTR கணக்கின் கடவுச்சொல்'], ['Account is locked after 5 wrong attempts', '5 தவறான முயற்சிகளுக்குப் பின் கணக்கு பூட்டப்படும்']], validate: required },
  loginCaptcha: { rules: [R.req, ['Type the 6 characters shown (not case-sensitive)', 'காட்டப்படும் 6 எழுத்துகளை உள்ளிடவும்']], validate: (v, fld) => (!v ? ERR.req : v.trim().toLowerCase() !== String(fld._answer).toLowerCase() ? E('CAPTCHA does not match', 'CAPTCHA பொருந்தவில்லை') : null) },
};


/* ------------------------------ field enhancer ------------------------ */
const POPS = new Set();
/** Extension point: fn(fld, key, cfg) -> element | null, added next to the field's label (e.g. demo-fill buttons). */
const FIELD_TOOLS = [];
const addFieldTool = (fn) => { FIELD_TOOLS.push(fn); };
function control(fld) { return fld.querySelector('input:not([type=hidden]):not([type=file]):not([type=radio]), select, textarea') || fld.querySelector('input[type=radio]') || fld.querySelector('input[type=file]'); }
function getVal(fld) {
  const cfg = FIELDS[fld.dataset.field] || {};
  if (cfg.get) return cfg.get(fld);
  const radios = $$('input[type=radio]', fld);
  if (radios.length) return (radios.find((r) => r.checked) || {}).value || '';
  const cb = fld.querySelector('input[type=checkbox]');
  if (cb && !fld.querySelector('input:not([type=checkbox]), select, textarea')) return cb.checked;
  const c = control(fld); return c ? c.value : '';
}
function setVal(fld, v) {
  const radios = $$('input[type=radio]', fld);
  if (radios.length) { radios.forEach((r) => (r.checked = r.value === v)); const r = radios.find((x) => x.checked); r && r.dispatchEvent(new Event('change', { bubbles: true })); return; }
  const cb = fld.querySelector('input[type=checkbox]');
  if (cb && !fld.querySelector('input:not([type=checkbox]), select, textarea')) { cb.checked = !!v; cb.dispatchEvent(new Event('change', { bubbles: true })); return; }
  const c = control(fld); if (!c) return;
  c.value = v; c.dispatchEvent(new Event('input', { bubbles: true })); c.dispatchEvent(new Event('change', { bubbles: true }));
}
const isHidden = (el) => !!el.closest('.d-none') || el.closest('[hidden]');
function labelText(fld) { const l = fld.querySelector('.form-label'); return l ? l.textContent.replace('*', '').trim() : fld.dataset.field; }
function showErr(fld, err) {
  const fb = fld.querySelector(':scope > .invalid-feedback');
  if (fb) {
    if (err) { fb.dataset.errEn = err[0]; fb.dataset.errTa = err[1]; fb.textContent = TP(err); fb.classList.add('d-block'); }
    else { delete fb.dataset.errEn; delete fb.dataset.errTa; fb.textContent = ''; fb.classList.remove('d-block'); }
  }
  $$('input:not([type=hidden]), select, textarea', fld).forEach((c) => { if (c.type === 'checkbox' && c.closest('.lbl-row')) return; c.classList.toggle('is-invalid', !!err); c.setAttribute('aria-invalid', err ? 'true' : 'false'); });
}
function validateFld(fld) {
  if (isHidden(fld) || fld.dataset.skip) { showErr(fld, null); return null; }
  const cfg = FIELDS[fld.dataset.field] || {};
  const err = cfg.validate ? cfg.validate(getVal(fld), fld) : null;
  showErr(fld, err); return err;
}
function validateAll(root) {
  const errs = [];
  $$('.fld[data-field]', root).forEach((fld) => { fld.dataset.touched = '1'; const e = validateFld(fld); if (e) errs.push({ fld, e }); });
  return errs;
}
function showSummary(box, errs) {
  if (!errs.length) { box.classList.add('d-none'); box.innerHTML = ''; return; }
  box.innerHTML = `<div class="fw-semibold mb-1"><i class="bi bi-exclamation-triangle"></i> ${esc(T(`Please correct ${errs.length} field(s) before continuing:`, `தொடர்வதற்கு முன் ${errs.length} புலத்தை(களை)த் திருத்தவும்:`))}</div><ul class="mb-0 small">${errs.slice(0, 12).map((x, i) => `<li><a href="#" data-errfocus="${i}" class="alert-link">${esc(labelText(x.fld))}</a> — ${esc(TP(x.e))}</li>`).join('')}${errs.length > 12 ? `<li>+${errs.length - 12}</li>` : ''}</ul>`;
  box.classList.remove('d-none');
  $$('[data-errfocus]', box).forEach((a) => a.addEventListener('click', (ev) => { ev.preventDefault(); const f = errs[+a.dataset.errfocus].fld; const c = control(f); (c || f).scrollIntoView({ block: 'center' }); c && c.focus(); }));
  box.focus(); box.scrollIntoView({ block: 'start', behavior: 'smooth' });
}
function disposeIn(root) { $$('.btn-help', root).forEach((b) => { if (b._pop) { b._pop.dispose(); POPS.delete(b._pop); } }); }
function enhance(root = document) {
  $$('.fld[data-field]', root).forEach((fld) => {
    if (fld.dataset.enh) return; fld.dataset.enh = '1';
    const key = fld.dataset.field, cfg = FIELDS[key] || {};
    const lbl = fld.querySelector(':scope > .form-label');
    const row = document.createElement('div'); row.className = 'lbl-row';
    if (lbl) { lbl.classList.remove('d-block'); fld.insertBefore(row, lbl); row.appendChild(lbl); } else fld.prepend(row);
    const tools = document.createElement('span'); tools.className = 'lbl-tools no-print';
    if (cfg.rules) {
      const h = document.createElement('button'); h.type = 'button'; h.className = 'btn btn-help'; h.innerHTML = '<i class="bi bi-question-lg" aria-hidden="true"></i>';
      h.setAttribute('aria-label', `Validation rules: ${labelText(fld)}`);
      h._pop = new bootstrap.Popover(h, { trigger: 'click', html: true, placement: 'auto', container: 'body',
        title: () => `<i class="bi bi-shield-check"></i> ${esc(T('Validations applied', 'பொருந்தும் சரிபார்ப்புகள்'))}`,
        content: () => `<ul class="rule-list">${cfg.rules.map((r) => `<li>${esc(TP(r))}</li>`).join('')}</ul>` });
      POPS.add(h._pop);
      h.addEventListener('show.bs.popover', () => POPS.forEach((p) => p !== h._pop && p.hide()));
      tools.appendChild(h);
    }
    FIELD_TOOLS.forEach((make) => { const el = make(fld, key, cfg); if (el) tools.appendChild(el); });
    row.appendChild(tools);
    let fb = fld.querySelector(':scope > .invalid-feedback');
    if (!fb) { fb = document.createElement('div'); fb.className = 'invalid-feedback'; fld.appendChild(fb); }
    fb.id = fb.id || uid('err-'); fb.setAttribute('role', 'alert');
    $$('input, select, textarea', fld).forEach((c) => { if (!c.closest('.lbl-tools')) c.setAttribute('aria-describedby', [c.getAttribute('aria-describedby'), fb.id].filter(Boolean).join(' ')); });
    fld.addEventListener('focusout', (e) => { if (!fld.contains(e.relatedTarget)) { fld.dataset.touched = '1'; validateFld(fld); } });
    fld.addEventListener('input', () => fld.dataset.touched && validateFld(fld));
    fld.addEventListener('change', () => { if (fld.querySelector('input[type=radio], input[type=checkbox], select, input[type=date]')) fld.dataset.touched = '1'; fld.dataset.touched && validateFld(fld); });
  });
  applyI18n(root);
}
document.addEventListener('click', (e) => { if (!e.target.closest('.btn-help, .popover')) POPS.forEach((p) => p.hide()); });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') POPS.forEach((p) => p.hide()); });
document.addEventListener('input', (e) => { if (e.target.matches('[data-upper]')) { const p = e.target.selectionStart; e.target.value = e.target.value.toUpperCase(); try { e.target.setSelectionRange(p, p); } catch { /* date etc */ } } });

/* ------------------------------ CAPTCHA ------------------------------- */
function mountCaptcha(container) {
  const key = container.dataset.captcha, fld = container.closest('.fld');
  container.innerHTML = `<canvas class="captcha-canvas" width="170" height="46" aria-hidden="true"></canvas>
    <button type="button" class="btn btn-outline-secondary" data-act="refresh" aria-label="Refresh CAPTCHA"><i class="bi bi-arrow-clockwise"></i></button>
    <button type="button" class="btn btn-outline-secondary" data-act="audio" aria-label="Listen to CAPTCHA"><i class="bi bi-volume-up"></i></button>
    <input id="${key}" class="form-control u-mw-190" autocomplete="off" placeholder="Type the characters" data-ta-ph="எழுத்துகளை உள்ளிடவும்">`;
  const cv = $('canvas', container), ctx = cv.getContext('2d');
  const draw = () => {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789'; let s = '';
    for (let i = 0; i < 6; i++) s += chars[Math.floor(Math.random() * chars.length)];
    fld._answer = s; ctx.clearRect(0, 0, 170, 46);
    for (let i = 0; i < 7; i++) { ctx.strokeStyle = pick(['#94a3b8', '#c99a2e', '#7f9fcf']); ctx.beginPath(); ctx.moveTo(Math.random() * 170, Math.random() * 46); ctx.lineTo(Math.random() * 170, Math.random() * 46); ctx.stroke(); }
    s.split('').forEach((c, i) => { ctx.save(); ctx.translate(14 + i * 25, 31); ctx.rotate((Math.random() - 0.5) * 0.5); ctx.font = 'bold 24px Georgia, serif'; ctx.fillStyle = pick(['#0f2c59', '#7f5c16', '#173766', '#1e293b']); ctx.fillText(c, 0, 0); ctx.restore(); });
  };
  fld._refresh = () => { draw(); $(`#${key}`).value = ''; showErr(fld, null); };
  container.addEventListener('click', (e) => {
    const b = e.target.closest('[data-act]'); if (!b) return;
    if (b.dataset.act === 'refresh') fld._refresh();
    if (b.dataset.act === 'audio') { try { const u = new SpeechSynthesisUtterance(fld._answer.split('').join(' ')); u.rate = 0.6; speechSynthesis.cancel(); speechSynthesis.speak(u); } catch { /* unsupported */ } }
  });
  draw();
}

/* ------------------------------ files --------------------------------- */
const fileToDataUrl = (f) => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(f); });
const imgDims = (src) => new Promise((res, rej) => { const i = new Image(); i.onload = () => res({ w: i.naturalWidth, h: i.naturalHeight, img: i }); i.onerror = rej; i.src = src; });
function makePdf(title, lines, padTo = 0) {
  const e = (s) => String(s).replace(/[^\x20-\x7e]/g, '?').replace(/[\\()]/g, (c) => '\\' + c);
  const content = ['0.06 0.17 0.35 RG 2 w 30 30 535 782 re S', '0.06 0.17 0.35 rg 30 760 535 52 re f', `BT /F2 14 Tf 1 1 1 rg 45 790 Td (${e('Tamil Nadu Government Services Recruitment Portal')}) Tj ET`, `BT /F1 10 Tf 1 1 1 rg 45 772 Td (${e('One-Time Registration - Document Specimen')}) Tj ET`, `BT /F2 18 Tf 0.06 0.17 0.35 rg 45 715 Td (${e(title)}) Tj ET`, ...lines.map((l, i) => `BT /F1 11 Tf 0.2 0.2 0.2 rg 45 ${680 - i * 20} Td (${e(l)}) Tj ET`), `BT /F2 54 Tf 0.85 0.85 0.85 rg 0.7 0.7 -0.7 0.7 140 260 Tm (${e('SPECIMEN')}) Tj ET`].join('\n');
  const build = (filler) => {
    const objs = [null, '<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [3 0 R] /Count 1 >>', '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R /F2 6 0 R >> >> >>', `<< /Length ${content.length} >>\nstream\n${content}\nendstream`, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>', '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>', `<< /Length ${filler.length} >>\nstream\n${filler}\nendstream`];
    let out = '%PDF-1.4\n'; const off = [];
    for (let i = 1; i < objs.length; i++) { off[i] = out.length; out += `${i} 0 obj\n${objs[i]}\nendobj\n`; }
    const x = out.length; out += `xref\n0 ${objs.length}\n0000000000 65535 f \n` + off.slice(1).map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('') + `trailer\n<< /Size ${objs.length} /Root 1 0 R >>\nstartxref\n${x}\n%%EOF\n`;
    return out;
  };
  let pdf = build('');
  if (padTo > pdf.length) { const need = padTo - pdf.length - 20, chunk = 'TNGSRP-OTR-SPECIMEN-PADDING-0123456789\n'; pdf = build(chunk.repeat(Math.ceil(need / chunk.length)).slice(0, need)); }
  return new Blob([pdf], { type: 'application/pdf' });
}
function openDoc(meta, title) {
  if (!meta) return;
  $('#docTitle').textContent = `${title} — ${meta.name}`;
  let src = meta.dataUrl || meta.blobUrl;
  if (!src) src = URL.createObjectURL(makePdf(title, [`File on record: ${meta.name}`, `Size: ${fmtKB(meta.size)}`, 'A preview of this file is not available in this browser.']));
  $('#docBody').innerHTML = meta.dataUrl ? `<div class="text-center bg-light p-3"><img src="${src}" alt="${esc(title)}" class="img-fluid border u-mh-65vh"></div>` : `<iframe title="${esc(title)}" src="${src}" class="w-100 border rounded u-h-70vh"></iframe>`;
  bootstrap.Modal.getOrCreateInstance('#docModal').show();
}

/* ------------------------------ modal sequencing ---------------------- */
function hideThen(selector, fn) {
  const el = $(selector), inst = bootstrap.Modal.getOrCreateInstance(el);
  const go = () => { el.addEventListener('hidden.bs.modal', () => fn && fn(), { once: true }); inst.hide(); };
  if (el.dataset.ready === '1') go(); else el.addEventListener('shown.bs.modal', go, { once: true });
}
document.addEventListener('show.bs.modal', (e) => (e.target.dataset.ready = '0'));
document.addEventListener('shown.bs.modal', (e) => (e.target.dataset.ready = '1'));
document.addEventListener('hidden.bs.modal', (e) => (e.target.dataset.ready = '0'));

/* ------------------------------ confirm dialog ------------------------ */
let confirmModal;
/** opts.validate() → false keeps the dialog open (e.g. a mandatory reason inside the body) */
function confirmDialog({ title, html, okText, okClass = 'btn-primary', onOk, validate }) {
  disposeIn($('#confirmBody'));
  $('#confirmTitle').textContent = title; $('#confirmBody').innerHTML = html;
  const ok = $('#confirmOk'); ok.className = `btn ${okClass}`; ok.textContent = okText;
  ok.onclick = () => { if (validate && !validate()) return; ok.onclick = null; hideThen('#confirmModal', onOk); };
  enhance($('#confirmBody'));
  confirmModal.show();
}

/* ------------------------------ UI prefs ------------------------------ */
function loadUi() { try { return JSON.parse(localStorage.getItem(UI_KEY)) || {}; } catch { return {}; } }
function applyUi(u) {
  lang = u.lang || 'en';
  document.documentElement.lang = lang; document.documentElement.classList.toggle('lang-ta', lang === 'ta');
  document.documentElement.style.fontSize = `${{ '-1': 87.5, 0: 93.75, 1: 106.25 }[u.font ?? 0]}%`;
  document.documentElement.classList.toggle('hc', !!u.hc);
  $$('[data-font]').forEach((b) => b.classList.toggle('active', +b.dataset.font === (u.font ?? 0)));
  $$('[data-lang]').forEach((b) => { const on = b.dataset.lang === lang; b.className = `btn ${on ? 'btn-light' : 'btn-outline-light'}`; b.setAttribute('aria-pressed', on); });
  const hc = $('#btnContrast'); if (hc) hc.setAttribute('aria-pressed', !!u.hc);
  try { localStorage.setItem(UI_KEY, JSON.stringify(u)); } catch { /* ignore */ }
}
let ui = loadUi();

/* ------------------------------ slips (barcode / header) -------------- */
const C39 = { 0: 'nnnwwnwnn', 1: 'wnnwnnnnw', 2: 'nnwwnnnnw', 3: 'wnwwnnnnn', 4: 'nnnwwnnnw', 5: 'wnnwwnnnn', 6: 'nnwwwnnnn', 7: 'nnnwnnwnw', 8: 'wnnwnnwnn', 9: 'nnwwnnwnn', A: 'wnnnnwnnw', B: 'nnwnnwnnw', C: 'wnwnnwnnn', D: 'nnnnwwnnw', E: 'wnnnwwnnn', F: 'nnwnwwnnn', G: 'nnnnnwwnw', H: 'wnnnnwwnn', I: 'nnwnnwwnn', J: 'nnnnwwwnn', K: 'wnnnnnnww', L: 'nnwnnnnww', M: 'wnwnnnnwn', N: 'nnnnwnnww', O: 'wnnnwnnwn', P: 'nnwnwnnwn', Q: 'nnnnnnwww', R: 'wnnnnnwwn', S: 'nnwnnnwwn', T: 'nnnnwnwwn', U: 'wwnnnnnnw', V: 'nwwnnnnnw', W: 'wwwnnnnnn', X: 'nwnnwnnnw', Y: 'wwnnwnnnn', Z: 'nwwnwnnnn', '-': 'nwnnnnwnw', '*': 'nwnnwnwnn' };
function barcode(v) { let x = 0, bars = ''; `*${v.toUpperCase().replace(/[^0-9A-Z-]/g, '')}*`.split('').forEach((ch) => { (C39[ch] || C39['-']).split('').forEach((p, i) => { const w = p === 'w' ? 3.4 : 1.3; if (i % 2 === 0) bars += `<rect x="${x.toFixed(1)}" y="0" width="${w}" height="44" fill="#000"/>`; x += w; }); x += 1.3; }); return `<svg width="${x}" height="44" viewBox="0 0 ${x} 44" role="img" aria-label="Barcode ${esc(v)}">${bars}</svg><div class="font-monospace small u-ls-2">${esc(v)}</div>`; }
/** Verification QR (qrcode-generator 1.4.4 from jsDelivr) as inline SVG; null when the library is not loaded */
function qrSvg(text, size = 104, title = 'Verification QR code') {
  if (typeof window.qrcode !== 'function') return null;
  try {
    const q = window.qrcode(0, 'M'); q.addData(text); q.make();
    const n = q.getModuleCount(), m = 2, w = n + m * 2; let d = '';
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (q.isDark(r, c)) d += `M${c + m} ${r + m}h1v1h-1z`;
    return `<svg width="${size}" height="${size}" viewBox="0 0 ${w} ${w}" shape-rendering="crispEdges" role="img" aria-label="${esc(title)}"><title>${esc(title)}</title><rect width="${w}" height="${w}" fill="#fff"/><path d="${d}" fill="#0b1f3a"/></svg>`;
  } catch { return null; }
}
const slipHead = (title) => `<div class="d-flex align-items-center gap-3 border-bottom border-3 border-gold pb-3 mb-3"><svg width="56" height="56" viewBox="0 0 64 64" aria-hidden="true"><circle cx="32" cy="32" r="30" fill="#fff" stroke="#c99a2e" stroke-width="2"/><path d="M19 47h26l-1.6-4H20.6zM21.4 42.4h21.2l-1.8-5H23.2zM24 36.8h16l-1.6-5.6h-12.8zM26.2 30.6h11.6l-1.2-5h-9.2zM28 25h8l-.9-4.6h-6.2zM29.6 19.8h4.8l-.8-4h-3.2z" fill="#0f2c59"/></svg><div><div class="gov-title-ta small" lang="ta">தமிழ்நாடு அரசு பணியாளர் இணையத்தளம்</div><div class="gov-title-en small">Tamil Nadu Government Services Recruitment Portal</div><div class="fw-bold text-navy">${title}</div></div></div>`;

/* ------------------------------ eligibility & fee --------------------- */
/** Automated eligibility engine (React utils/eligibility.ts): OTR, nationality, gender,
    service condition, age as on the notification cut-off (1st July), qualification, community.
    Returns { ok, checks:[{key, ok, label:[en,ta], d:[en,ta]}], failures, age, min, max } */
function eligibility(c, n) {
  const out = [], p = c.personal, q = c.reservation || {}, emp = c.employment || {}, co = cutoffOf(n), cut = fmtDate(co);
  const valid = c.status === 'ACTIVE' && (!c.validUntil || new Date(c.validUntil) > new Date());
  out.push({ key: 'OTR', ok: valid, label: ['One-Time Registration', 'ஒருமுறைப் பதிவு'], d: valid ? [`OTR ${c.otrNo} is active (valid till ${fmtDate(c.validUntil)})`, `ஒருமுறைப் பதிவு ${c.otrNo} செயலில் உள்ளது (${fmtDate(c.validUntil)} வரை)`] : ['OTR is incomplete or not activated — complete your OTR profile', 'ஒருமுறைப் பதிவு முழுமையடையவில்லை — சுயவிவரத்தை நிறைவு செய்யவும்'] });
  out.push({ key: 'NATIONALITY', ok: p.nationality === 'Indian', label: ['Nationality', 'தேசியம்'], d: p.nationality === 'Indian' ? ['Indian national', 'இந்தியக் குடிமகன்'] : ['Only Indian nationals are eligible', 'இந்தியக் குடிமக்கள் மட்டுமே தகுதியானவர்கள்'] });
  const genders = n.genders && n.genders.length ? n.genders : ALL_GENDERS, gOk = genders.includes(p.gender);
  out.push({ key: 'GENDER', ok: gOk, label: ['Gender', 'பாலினம்'], d: gOk ? [`${p.gender} candidates are eligible`, `${p.gender} விண்ணப்பதாரர்கள் தகுதியானவர்கள்`] : [`This notification is open only to: ${genders.join(', ')}`, `இந்த அறிவிப்பு இவர்களுக்கு மட்டும்: ${genders.join(', ')}`] });
  if (n.inServiceOnly) { const ok = emp.inGovt === 'Yes' && /Police/i.test(emp.dept || ''); out.push({ key: 'SERVICE', ok, label: ['Service condition', 'பணி நிபந்தனை'], d: ok ? ['Serving in Home (Police) Department', 'உள்துறை (காவல்) பணியில் உள்ளார்'] : ['Only for serving Police personnel (departmental quota)', 'பணியிலுள்ள காவல் பணியாளர்களுக்கு மட்டும் (துறை ஒதுக்கீடு)'] }); }
  const [min, base] = n.age[p.community] || [18, 0]; let max = base, basis = [`${p.community} upper limit`, `${p.community} உச்ச வயது வரம்பு`];
  if (p.gender === 'Transgender' && n.relax.TG > max) { max = n.relax.TG; basis = ['Transgender relaxation', 'மூன்றாம் பாலினத்தவர் தளர்வு']; }
  if (q.dw === 'Yes' && n.relax.DW > max) { max = n.relax.DW; basis = ['Destitute Widow relaxation', 'ஆதரவற்ற விதவை தளர்வு']; }
  if (q.exsm === 'Yes' && n.relax.EXSM > max) { max = n.relax.EXSM; basis = ['Ex-Servicemen relaxation', 'முன்னாள் படைவீரர் தளர்வு']; }
  const age = calcAge(p.dob, co), young = age.y < min, old = age.y >= max; // must NOT have completed the upper limit
  out.push({ key: 'AGE', ok: !young && !old, label: [`Age as on ${cut}`, `${cut} அன்று வயது`], d: young ? [`Age ${age.y} yrs ${age.m} mos is below the minimum age of ${min} yrs as on ${cut}`, `வயது ${age.y} ஆண்டு ${age.m} மாதம் — ${cut} அன்று குறைந்தபட்ச வயது ${min} ஆண்டுகளுக்குக் குறைவு`] : old ? [`Age ${age.y} yrs exceeds ${basis[0]} of ${max} yrs as on ${cut}`, `வயது ${age.y} ஆண்டுகள் — ${cut} அன்று ${basis[1]} ${max} ஆண்டுகளை மீறுகிறது`] : [`Age ${age.y} yrs ${age.m} mos ${age.d} days — within ${min}–${max} yrs (${basis[0]})`, `வயது ${age.y} ஆண்டு ${age.m} மாதம் ${age.d} நாள் — ${min}–${max} வரம்பிற்குள் (${basis[1]})`] });
  const best = (c.education || []).reduce((m, r) => Math.max(m, QUAL_RANK[r.level] || 0), 0), need = QUAL_RANK[n.minQual] || 1, ql = QUALS[n.minQual] || [n.minQual, n.minQual];
  out.push({ key: 'QUALIFICATION', ok: best >= need, label: ['Educational Qualification', 'கல்வித் தகுதி'], d: best >= need ? [`Possesses the minimum qualification (${ql[0]})`, `குறைந்தபட்சத் தகுதி (${ql[1]}) உள்ளது`] : [`Minimum qualification required is ${ql[0]}; not found in OTR`, `குறைந்தபட்சத் தகுதி ${ql[1]}; ஒருமுறைப் பதிவில் இல்லை`] });
  const cOk = p.community === 'OC' || !!(p.commCert && p.commCert.no);
  out.push({ key: 'COMMUNITY', ok: cOk, label: ['Community', 'சமூகம்'], d: cOk ? (p.community === 'OC' ? ['Open Competition — no certificate required', 'பொதுப் போட்டி — சான்றிதழ் தேவையில்லை'] : [`${p.community} — certificate ${p.commCert.no}`, `${p.community} — சான்றிதழ் ${p.commCert.no}`]) : [`${p.community} claimed without a community certificate`, `சமூகச் சான்றிதழ் இன்றி ${p.community} கோரப்பட்டுள்ளது`] });
  const failures = out.filter((x) => !x.ok);
  return { ok: !failures.length, checks: out, failures, age, min, max, basis };
}
/** Exam fee with automatic exemptions, restricted to the categories the notification allows */
function examFee(c, n) {
  const p = c.personal, q = c.reservation || {}, ex = n.feeExempt || FEE_EXEMPT_ALL;
  let why = null;
  if (['SC', 'SCA', 'ST'].includes(p.community) && ex.includes(p.community)) why = [`${p.community} community — fee exempted`, `${p.community} சமூகம் — கட்டண விலக்கு`];
  else if (q.dw === 'Yes' && ex.includes('DW')) why = ['Destitute Widow — fee exempted', 'ஆதரவற்ற விதவை — கட்டண விலக்கு'];
  else if (q.pwbd === 'Yes' && ex.includes('PwBD')) why = ['Person with Benchmark Disability — fee exempted', 'அளவுகோல் மாற்றுத்திறனாளி — கட்டண விலக்கு'];
  return why ? { fee: 0, base: n.fee, exempt: true, why } : { fee: n.fee, base: n.fee, exempt: false, why: null };
}

/* ------------------------------ session / login ----------------------- */
/** Login with the OTR number (or OTR username / mobile number) and the OTR password. Only an ACTIVE OTR
    (fee paid) can apply; the OTR number itself is issued at registration. Returns { cand } or { err: [en, ta], inactive? } */
function tryLogin(id, pw) {
  if (!window.OtrDirectory) return { err: ['The OTR service is not available. Please try again later.', 'OTR சேவை தற்போது கிடைக்கவில்லை. பின்னர் முயற்சிக்கவும்.'] };
  const r = OtrDirectory.authenticate(id, pw);
  if (!r.ok) {
    if (r.reason === 'LOCKED') return { err: ['Account locked after 5 failed attempts. Reset your password in the OTR portal, or try again after 15 minutes.', '5 தோல்வி முயற்சிகளுக்குப் பின் கணக்கு பூட்டப்பட்டது. OTR தளத்தில் கடவுச்சொல்லை மீட்டமைக்கவும் அல்லது 15 நிமிடங்கள் கழித்து முயற்சிக்கவும்.'] };
    const left = r.left ? ` (${r.left})` : '';
    return { err: [`Invalid OTR number or password.${left ? ` ${r.left} attempt(s) left.` : ''}`, `தவறான OTR எண் அல்லது கடவுச்சொல்.${left ? ` ${r.left} முயற்சி மீதம்.` : ''}`] };
  }
  const a = r.state.account;
  if (a.status !== 'ACTIVE' || !a.otrNo) return { inactive: true, err: [`Your OTR number ${a.otrNo || ''} is not activated yet. Complete your OTR profile and pay the OTR fee to activate it, then apply.`, `உங்கள் OTR எண் ${a.otrNo || ''} இன்னும் செயல்படுத்தப்படவில்லை. OTR சுயவிவரத்தை நிறைவு செய்து கட்டணம் செலுத்திச் செயல்படுத்திய பின் விண்ணப்பிக்கவும்.`] };
  if (a.validUntil && new Date(`${a.validUntil}T23:59:59`) < new Date()) return { inactive: true, err: ['Your OTR has expired. Renew it in the OTR portal.', 'உங்கள் OTR காலாவதியானது. OTR தளத்தில் புதுப்பிக்கவும்.'] };
  const c = syncCandidate(OtrDirectory.profile(r.state));
  db.session = c.otrNo; persist();
  sendMsg('SMS', c.contact.mobile, `TNGSRP: Login with OTR ${c.otrNo} at ${new Date().toLocaleTimeString('en-IN')}. If not you, call 1800-599-1500.`);
  return { cand: c };
}
const statusBadge = (c) => (c.status === 'ACTIVE' ? `<span class="status-pill ok">${bi('Active', 'செயலில்')}</span>` : `<span class="status-pill pending">${bi('Inactive — profile pending', 'செயலில் இல்லை — சுயவிவரம் நிலுவை')}</span>`);

/* ------------------------------ shell (header / prefs / modals) ------- */
let shell = {};
function renderHeaderUser() {
  const c = current(), box = $('#headerUser'); if (!box) return;
  if (shell.renderUser) { box.innerHTML = shell.renderUser(); applyI18n(box); shell.onHeader && shell.onHeader(c); return; } // e.g. admin.html (officer session)
  box.innerHTML = c ? `<div class="user-chip d-flex align-items-center gap-2">
      ${c.docs?.photo?.dataUrl ? `<img src="${c.docs.photo.dataUrl}" alt="" width="26" height="33" class="rounded object-fit-cover">` : '<i class="bi bi-person-circle fs-4"></i>'}
      <div class="small lh-sm"><div class="fw-semibold">${esc(c.personal.fullName)}</div><div class="font-monospace text-secondary">${c.otrNo}</div></div>${statusBadge(c)}</div>
      <button type="button" class="btn btn-sm btn-logout" id="btnLogout"><i class="bi bi-box-arrow-right"></i> ${bi('Logout', 'வெளியேறு')}</button>`
    : (shell.renderGuest ? shell.renderGuest() : '');
  applyI18n(box);
  const lo = $('#btnLogout'); if (lo) lo.onclick = () => { logout(); shell.onLogout && shell.onLogout(); };
  $$('[data-when="guest"]').forEach((el) => el.classList.toggle('d-none', !!c));
  $$('[data-when="user"]').forEach((el) => el.classList.toggle('d-none', !c));
  shell.onHeader && shell.onHeader(c);
}
function logout() {
  const c = current(); db.session = null; persist(); sessionStorage.removeItem('otr_return');
  if (c) toast(T('Logged out successfully', 'வெற்றிகரமாக வெளியேறினீர்கள்'), 'info');
  renderHeaderUser();
}
/** Loads the database, refreshes the candidate from the OTR module and applies the display preferences. */
let booted = false;
function boot() {
  if (booted) return;
  booted = true;
  db = loadDb(); refreshSession(); persist();
  applyUi(ui);
  // keep the portal pages in sync when another tab logs in / out, saves, or changes the OTR profile
  window.addEventListener('storage', (e) => {
    const otr = window.OtrDirectory && e.key === OtrDirectory.KEY;
    if (e.key !== DB_KEY && !otr) return;
    if (e.key === DB_KEY) db = loadDb();
    const before = db.session;
    refreshSession();
    if (otr && before) persist();
    renderHeaderUser(); shell.onExternalChange && shell.onExternalChange();
  });
}
/** Wire the shared chrome. opts: { renderGuest(), renderUser(), onLogout(), onLangChange(), onHeader(c), onExternalChange() } */
function wireShell(opts = {}) {
  shell = opts;
  boot();
  if ($('#confirmModal')) confirmModal = new bootstrap.Modal('#confirmModal');
  $$('[data-font]').forEach((b) => b.addEventListener('click', () => { ui.font = +b.dataset.font; applyUi(ui); }));
  const hc = $('#btnContrast'); if (hc) hc.addEventListener('click', () => { ui.hc = !ui.hc; applyUi(ui); });
  $$('[data-lang]').forEach((b) => b.addEventListener('click', () => { ui.lang = b.dataset.lang; applyUi(ui); applyI18n(document); renderHeaderUser(); shell.onLangChange && shell.onLangChange(); }));
  const skip = $('#skipLink'); if (skip) skip.addEventListener('click', (e) => { e.preventDefault(); $('#main').focus(); });
  renderHeaderUser(); applyI18n(document);
  document.dispatchEvent(new CustomEvent('tn:ready'));
}

/* ------------------------------ export -------------------------------- */
window.TN = {
  // constants
  CUTOFF,
  // utils
  $, $$, esc, uid, nowIso, sleep, pad, fmtDate, fmtDT, relDate, maskAadhaar, maskMobile, fmtKB, inr, cleanDigits, randInt, pick,
  T, TP, bi, applyI18n, get lang() { return lang; },
  sha256, calcAge, ageText,
  // masters
  DISTRICTS, TN_DISTRICTS: TN, OPTIONS, optionsHtml, optLabel, QUALS, QUAL_RANK, pctOf, BOARDS, DEPTS, SUB_DEPTS, POST_SUB, postUnit, subDeptsOf, OFFICER_ROLES, jobStatus, isOpen, daysTo,
  // notifications (live, from the shared DB) — NOTIFS = published only, as listed on jobs.html
  get NOTIFS() { return notifs().filter((n) => n.status === 'PUBLISHED'); }, notifs, findNotif, cutoffOf, isCorrOpen, COMMS, OTHER_UNITS, STAGES, STAGE_ORDER, ALL_GENDERS, FEE_EXEMPT_ALL,
  NOTIF_STATUS, NOTIF_STAGE, notifStatusBadge, splitByCommunity, vacMatrix, autoUnits, matrixTotal, julyFirst, AGE_PC, AGE_SI, RLX_PC, RLX_SI,
  // applications
  APP_STATUS, TRACKER_STEPS, TRACKER_INDEX, CORRECTABLE, trackerState, appStatusBadge, statusTracker, nextAppNo, appsFor, addAudit, addNews,
  // data & session
  get db() { return db; }, persist, hook, boot, findCand, current, otrProfile, syncCandidate, refreshSession, tryLogin, logout, sendMsg, toast, statusBadge,
  officers: [],
  // forms
  R, E, ERR, required, nameV, selV, maxLen, pastDate, certNoV, yesNo, val, radioVal, FIELDS,
  control, getVal, setVal, showErr, validateFld, validateAll, showSummary, enhance, addFieldTool, disposeIn, isHidden, labelText,
  // components
  mountCaptcha, fileToDataUrl, imgDims, makePdf, openDoc,
  hideThen, confirmDialog, eligibility, examFee, barcode, qrSvg, slipHead,
  // shell
  wireShell, renderHeaderUser,
};
})();
