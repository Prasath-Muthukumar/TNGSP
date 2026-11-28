/* =====================================================================
   OTR account directory — the one place where One-Time Registration
   accounts are kept. Exposes window.OtrDirectory.

   Used by
- the OTR module (otr_updated/*): Store reads/writes the signed-in
       applicant through it;
- the Recruitment portal (jobs.html, application.html) and the
       Officials workspace (admin/): login with the OTR number and the
       read-only OTR profile used to pre-fill applications.

   In this build the accounts live in this browser (localStorage). When
   the OTR server API is ready, only this file changes.
   ===================================================================== */
window.OtrDirectory = (() => {
  'use strict';
  const KEY = 'otr-accounts-v1';
  const SERIALS = 'otr-v3-serials';   // last file-reference serial per year of birth + gender
  const LOCKS = 'otr-login-locks';    // failed sign-in attempts per account
  const MAX_FAILS = 5, LOCK_MS = 15 * 60 * 1000;

  const now = () => new Date().toISOString();
  const clone = (o) => JSON.parse(JSON.stringify(o));
  const mask = (m) => (m ? `+91 ${m.slice(0, 2)}XXXXXX${m.slice(-2)}` : '');
  const dmy = (iso) => {
    if (!iso) return '';
    if (/^\d{2}-\d{2}-\d{4}$/.test(iso)) return iso;
    return iso.split('-').reverse().join('-');
  };
  const toIsoDob = (dob) => {
    const s = String(dob || '').trim();
    const m = /^(\d{2})-(\d{2})-(\d{4})$/.exec(s);
    return m ? `${m[3]}-${m[2]}-${m[1]}` : s;
  };
  const birthYear = (dob) => {
    const s = String(dob || '').trim();
    const dmyMatch = /^\d{2}-\d{2}-(\d{4})$/.exec(s);
    if (dmyMatch) return dmyMatch[1];
    const isoMatch = /^(\d{4})-\d{2}-\d{2}$/.exec(s);
    if (isoMatch) return isoMatch[1];
    return '0000';
  };

  /* ------------------------------ SHA-256 (sync) ------------------------ */
  const K = new Uint32Array([0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da, 0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967, 0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070, 0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2]);
  function sha256(str) {
    const msg = new TextEncoder().encode(String(str)), bitLen = msg.length * 8, len = ((msg.length + 9 + 63) >> 6) << 6;
    const buf = new Uint8Array(len); buf.set(msg); buf[msg.length] = 0x80;
    const dv = new DataView(buf.buffer); dv.setUint32(len - 8, Math.floor(bitLen / 0x100000000)); dv.setUint32(len - 4, bitLen >>> 0);
    const H = new Uint32Array([0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19]), W = new Uint32Array(64);
    const rotr = (x, n) => (x >>> n) | (x << (32 - n));
    for (let o = 0; o < len; o += 64) {
      for (let i = 0; i < 16; i++) W[i] = dv.getUint32(o + i * 4);
      for (let i = 16; i < 64; i++) { const a = W[i - 15], b = W[i - 2]; W[i] = (W[i - 16] + (rotr(a, 7) ^ rotr(a, 18) ^ (a >>> 3)) + W[i - 7] + (rotr(b, 17) ^ rotr(b, 19) ^ (b >>> 10))) >>> 0; }
      let [a, b, c, d, e, f, g, h] = H;
      for (let i = 0; i < 64; i++) {
        const t1 = (h + (rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25)) + ((e & f) ^ (~e & g)) + K[i] + W[i]) >>> 0;
        const t2 = ((rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) >>> 0;
        h = g; g = f; f = e; e = (d + t1) >>> 0; d = c; c = b; b = a; a = (t1 + t2) >>> 0;
      }
      H[0] += a; H[1] += b; H[2] += c; H[3] += d; H[4] += e; H[5] += f; H[6] += g; H[7] += h;
    }
    return Array.from(H, (x) => (x >>> 0).toString(16).padStart(8, '0')).join('');
  }
  const pwHash = (username, pw) => sha256(`otr:${String(username).toLowerCase()}:${pw}`);
  const uidHash = (aadhaar) => sha256(`uid:${String(aadhaar).replace(/\D/g, '')}`);

  /* ------------------------------ storage ------------------------------- */
  function read() {
    let d = null;
    try { d = JSON.parse(localStorage.getItem(KEY)); } catch { /* fresh */ }
    if (!d || !d.accounts) return { v: 1, accounts: {} };
    // Accounts registered before the OTR number was issued at registration get one now (status unchanged).
    const list = Object.values(d.accounts);
    const missing = list.filter((s) => s && s.account && !s.account.otrNo);
    if (missing.length) {
      const taken = new Set(list.map((s) => s && s.account && s.account.otrNo).filter(Boolean));
      missing.forEach((s) => { s.account.otrNo = newOtrNumber((s.ekyc || {}).gender, taken); taken.add(s.account.otrNo); });
      try { localStorage.setItem(KEY, JSON.stringify(d)); } catch { /* kept in memory only */ }
    }
    return d;
  }
  function write(d) {
    try { localStorage.setItem(KEY, JSON.stringify(d)); }
    catch { throw new Error('Browser storage is full. Remove large uploads and try again.'); }
  }
  const all = () => Object.values(read().accounts).map(clone);
  const get = (username) => { const s = read().accounts[String(username || '').toLowerCase()]; return s ? clone(s) : null; };
  function save(state) { const d = read(); d.accounts[state.account.username] = state; write(d); }
  function remove(username) { const d = read(); delete d.accounts[String(username || '').toLowerCase()]; write(d); }
  function clear() { localStorage.removeItem(KEY); localStorage.removeItem(LOCKS); }

  /** Account by username, OTR number, file reference number, email or mobile number. */
  function find(id) {
    const q = String(id || '').trim().toLowerCase();
    if (!q) return null;
    const digits = q.replace(/\D/g, '');
    return all().find((s) => {
      const a = s.account;
      return a.username === q || (a.otrNo || '').toLowerCase() === q || (a.fileRef || '').toLowerCase() === q
        || (a.email || '').toLowerCase() === q || (/^\d{10}$/.test(digits) && a.mobile === digits);
    }) || null;
  }
  const findByOtr = (otrNo) => all().find((s) => s.account.otrNo && s.account.otrNo === String(otrNo || '').trim().toUpperCase()) || null;

  /* ------------------------------ numbers ------------------------------- */
  /** File reference number: RF + year of birth + gender (M/F/T) + serial, e.g. RF2001M00001. */
  function fileRef(ekyc = {}, fallbackDob = '') {
    const year = birthYear(ekyc.dob || fallbackDob);
    const gender = ekyc.gender || 'X';
    const prefix = `RF${year}${gender}`;
    let map = {};
    try { map = JSON.parse(localStorage.getItem(SERIALS)) || {}; } catch { map = {}; }
    let n = map[prefix] || 0, ref;
    const taken = new Set(all().map((s) => s.account.fileRef));
    do { n += 1; ref = `${prefix}${String(n).padStart(5, '0')}`; } while (taken.has(ref));
    map[prefix] = n;
    try { localStorage.setItem(SERIALS, JSON.stringify(map)); } catch { /* ignore */ }
    return ref;
  }
  /**
- OTR number: 3 digits, gender letter, 3 digits, 1 letter or digit (e.g. 470M285K); neighbouring digits never
- repeat or run up / down. Issued at registration; it can be used to apply only once the OTR is activated (fee paid).
   */
  const issueOtrNumber = (gender) => newOtrNumber(gender, new Set(all().map((s) => s.account.otrNo).filter(Boolean)));
  function newOtrNumber(gender, taken) {
    const ok = (b) => [...b].every((c, i) => i === 0 || Math.abs(Number(c) - Number(b[i - 1])) > 1);
    const block = () => {
      let b;
      do { b = String(Math.floor(Math.random() * 1000)).padStart(3, '0'); } while (!ok(b));
      return b;
    };
    const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
    for (let attempt = 0; attempt < 500; attempt += 1) {
      const no = block() + (gender || 'M') + block() + chars[Math.floor(Math.random() * chars.length)];
      if (!taken.has(no)) return no;
    }
    return `975${gender || 'M'}135${chars[taken.size % chars.length]}`;
  }

  /* ------------------------------ accounts ------------------------------ */
  /** [field, message] when the username, mobile, email or Aadhaar is already registered; otherwise null. */
  function duplicate({ username, mobile, email, aadhaar } = {}) {
    const list = all();
    const normMobile = mobile ? String(mobile).replace(/\D/g, '') : '';
    const normEmail = email ? String(email).trim().toLowerCase() : '';
    const normUser = username ? String(username).trim().toLowerCase() : '';
    const normAadhaar = aadhaar ? String(aadhaar).replace(/\D/g, '') : '';
    if (normUser && list.some((s) => s.account.username === normUser)) return ['username', 'This username is already taken. Choose another.'];
    if (normMobile && list.some((s) => s.account.mobile === normMobile)) return ['mobile', 'This mobile number is already registered. Sign in instead.'];
    if (normEmail && list.some((s) => (s.account.email || '').toLowerCase() === normEmail)) return ['email', 'This email is already registered. Sign in instead.'];
    if (normAadhaar && list.some((s) => s.account.aadhaarHash === uidHash(normAadhaar))) return ['aadhaar', 'An OTR account already exists for this Aadhaar number. Duplicate registration is not allowed.'];
    return null;
  }

  /** New account from the registration page: { username, password, mobile, email, aadhaar, fullName, dob, fatherName, ekyc }. */
  function create(reg) {
    const dup = duplicate(reg);
    if (dup) { const e = new Error(dup[1]); e.field = dup[0]; throw e; }
    const ts = now();
    const ekyc = reg.ekyc || {};
    const username = String(reg.username).trim().toLowerCase();
    const mobile = String(reg.mobile || '').replace(/\D/g, '');
    const email = String(reg.email || '').trim().toLowerCase();
    const aadhaarDigits = String(reg.aadhaar || '').replace(/\D/g, '');
    const fullName = String(reg.fullName || ekyc.name || '').trim();
    const fatherName = String(reg.fatherName || ekyc.fatherName || ekyc.careOf || '').trim();
    const isoDob = toIsoDob(reg.dob || ekyc.dob || '');
    const genderCode = ekyc.gender || '';

    const account = {
      username,
      pwHash: pwHash(username, reg.password),
      mobile,
      email,
      aadhaarLast4: aadhaarDigits ? aadhaarDigits.slice(-4) : '',
      aadhaarHash: aadhaarDigits ? uidHash(aadhaarDigits) : '',
      fileRef: fileRef({ ...ekyc, gender: genderCode }, isoDob || reg.dob),
      otrNo: issueOtrNumber(genderCode),   // issued now; usable once activated
      status: 'INACTIVE',
      validUntil: null,
      activatedOn: null,
      payment: null,
      createdAt: ts,
      passwordChangedAt: ts,
    };

    const history = [
      {
        id: 1,
        ts,
        by: 'You',
        module: 'registration',
        tab: 'Registration',
        status: 'Created',
        title: 'Account created',
        changes: [
          { label: 'OTR number', to: account.otrNo },
          { label: 'File reference number', to: account.fileRef },
          { label: 'Username', to: account.username },
          { label: 'Full name', to: fullName },
          { label: 'Date of birth', to: dmy(isoDob || reg.dob) },
          { label: "Father's name", to: fatherName },
          { label: 'Mobile number', to: mask(account.mobile) },
          { label: 'Email', to: account.email },
        ],
      },
    ];

    if (ekyc && ekyc.name) {
      history.unshift({
        id: 2,
        ts,
        by: 'You',
        module: 'registration',
        tab: 'Authentication',
        status: 'Verified',
        title: 'Aadhaar e-KYC completed',
        changes: [
          { label: 'Name as per Aadhaar', to: ekyc.name },
          { label: 'Date of birth', to: dmy(ekyc.dob) },
          { label: 'Gender', to: ekyc.genderLabel },
          { label: 'Care of (C/O)', to: ekyc.careOf },
          { label: 'District', to: (ekyc.address || {}).district },
        ],
      });
    }

    const state = {
      account,
      ekyc,
      sections: {
        personal: {
          fullName,
          dob: isoDob || String(reg.dob || '').trim(),
          fatherName,
        },
      },
      rows: { education: [], experience: [], sports: [], otherDocs: [] },
      docs: {},
      docLog: [],
      payments: [],
      prefs: { sms: true, email: true, whatsapp: false, language: 'en' },
      review: null,
      history,
      seq: history.length,
    };
    save(state);
    return clone(state);
  }

  /* ------------------------------ passwords / sign-in ------------------- */
  const locks = () => { try { return JSON.parse(localStorage.getItem(LOCKS)) || {}; } catch { return {}; } };
  const setLocks = (m) => { try { localStorage.setItem(LOCKS, JSON.stringify(m)); } catch { /* ignore */ } };
  const checkPassword = (state, pw) => !!state && state.account.pwHash === pwHash(state.account.username, pw);

  /**
- Checks an ID (username, OTR No, file ref, email or mobile) and password.
- Returns { ok: true, state } or { ok: false, reason: 'NOT_FOUND' | 'BAD_PASSWORD' | 'LOCKED', left, until }.
   */
  function authenticate(id, pw) {
    const s = find(id);
    if (!s) return { ok: false, reason: 'NOT_FOUND' };
    const m = locks(), l = m[s.account.username] || { n: 0, until: 0 };
    if (l.until > Date.now()) return { ok: false, reason: 'LOCKED', until: l.until };
    if (!checkPassword(s, pw)) {
      l.n = (l.until && l.until <= Date.now() ? 0 : l.n) + 1;
      l.until = l.n >= MAX_FAILS ? Date.now() + LOCK_MS : 0;
      m[s.account.username] = l; setLocks(m);
      return l.until ? { ok: false, reason: 'LOCKED', until: l.until } : { ok: false, reason: 'BAD_PASSWORD', left: MAX_FAILS - l.n };
    }
    delete m[s.account.username]; setLocks(m);
    return { ok: true, state: s };
  }
  /** Sets a new password (forgot password / settings). Adds a history entry. */
  function setPassword(username, pw, title = 'Password changed') {
    const s = get(username);
    if (!s) throw new Error('Account not found.');
    s.account.pwHash = pwHash(s.account.username, pw);
    s.account.passwordChangedAt = now();
    s.history.unshift({ id: ++s.seq, ts: now(), by: 'You', module: 'account', tab: 'Settings', status: 'Updated', title, changes: [] });
    save(s);
    const m = locks(); delete m[s.account.username]; setLocks(m);
  }

  /* ------------------------------ read-only profile --------------------- */
  const COMMUNITY = { OC: 'OC', BC: 'BC', BCM: 'BCM', MBC_DNC: 'MBC/DNC', SC: 'SC', SCA: 'SCA', ST: 'ST' };
  const GENDER = { M: 'Male', F: 'Female', T: 'Transgender' };
  const MARITAL = { UNM: 'Unmarried', MAR: 'Married', WID: 'Widow', DIV: 'Divorcee' };
  const LEVEL = { SSLC: 'SSLC', HSC: 'HSC', Diploma: 'DIPLOMA', 'UG Degree': 'UG', 'PG Degree': 'PG', Doctorate: 'PG' };

  /**
- The OTR profile in the shape the Recruitment portal uses (read-only there).
- x: account data, or a username / OTR number.
   */
  function profile(x) {
    const s = typeof x === 'string' ? (findByOtr(x) || find(x)) : x;
    if (!s) return null;
    const a = s.account, k = s.ekyc || {}, sec = s.sections || {}, rows = s.rows || {}, docs = s.docs || {};
    const sv = (key) => sec[key] || {};
    const per = sv('personal'), caste = sv('caste'), comm = sv('community'), nat = sv('nativity'), idn = sv('identity');
    const on = (key) => sv(key).on === true;
    const ek = k.address || {};
    const fromAadhaar = { house: ek.house || '', street: ek.street || '', landmark: ek.landmark || '', area: ek.vtc || '', taluk: ek.taluk || '', district: ek.district || '', state: ek.state || '', pin: ek.pin || '' };
    const addr = (v, p) => {
      const st = v[`${p}State`] || '';
      const out = { house: v[`${p}House`] || '', street: v[`${p}Street`] || '', landmark: v[`${p}Landmark`] || '', area: v[`${p}Vtc`] || '', taluk: v[`${p}Taluk`] || '',
        district: (st === 'Tamil Nadu' || !st ? v[`${p}District`] : v[`${p}DistrictOther`]) || '', state: st, pin: v[`${p}Pin`] || '' };
      return Object.values(out).some(Boolean) ? out : null;
    };
    const perm = addr(sv('address'), 'perm') || fromAadhaar;
    const commAddr = addr(sv('commAddress'), 'comm') || perm;
    const doc = (key) => docs[key] || null;
    const education = (rows.education || []).map((r) => {
      const v = r.values || {};
      const pct = v.resultType === 'MARKS' && v.marksGot && v.marksMax ? Math.round((v.marksGot / v.marksMax) * 1000) / 10 : v.resultType === 'PERCENTAGE' ? Number(v.score) || null : null;
      return { id: r.id, qual: v.qual || '', level: LEVEL[v.qual] || '', board: v.board || '', certNo: v.certNo || '', institution: v.institution || '', place: v.instPlace || '',
        course: v.course || '', branch: v.branch || '', yearFrom: v.yearFrom || '', yearPassed: v.yearPassed || '', medium: v.medium || '', resultType: v.resultType || '',
        marksGot: v.marksGot || '', marksMax: v.marksMax || '', score: v.score || '', percent: pct, certificate: doc(`education.${r.id}.file`) };
    });
    const pstm = sv('pstm'), exsm = sv('exsm'), pwbd = sv('pwbd'), ncc = sv('ncc');
    const experience = (rows.experience || []).map((r) => r.values || {});
    return {
      otrNo: a.otrNo, username: a.username, fileRef: a.fileRef, status: a.status, validUntil: a.validUntil, activatedOn: a.activatedOn,
      name: String(per.fullName || k.name || '').toUpperCase(),
      fatherName: String(per.fatherName || k.fatherName || '').toUpperCase(),
      motherName: String(per.motherName || '').toUpperCase(),
      dob: per.dob || k.dob || '', gender: GENDER[k.gender] || '', genderCode: k.gender || '',
      maritalStatus: MARITAL[per.maritalStatus] || '', nationality: per.nationality || 'Indian', religion: nat.religion || '',
      community: COMMUNITY[caste.community] || '', subCaste: caste.subCaste === 'Other' ? caste.subCasteOther || '' : caste.subCaste || '',
      commCert: { no: comm.commCertNo || '', date: comm.commIssueDate || '', place: comm.commPlace || '', authority: comm.commIssuedBy || '',
        verified: comm.commEsevai === 'VERIFIED', file: doc('community.commFile') },
      nativityCert: { no: nat.natCertNo || '', date: nat.natIssueDate || '', authority: nat.natIssuedBy || '' },
      idMarks: [idn.idMark1 || '', idn.idMark2 || ''],
      income: idn.income || '',
      mobile: a.mobile, email: a.email, aadhaarLast4: a.aadhaarLast4,
      address: { perm, comm: commAddr },
      education,
      experience,
      employed: experience.some((e) => e.current),
      reservation: {
        pstm: on('pstm'), pstmUpto: pstm.upto || '', pstmInstitution: pstm.institution || '', pstmCert: doc('pstm.pstmFile'),
        exsm: on('exsm'), exsmServiceNo: exsm.serviceNo || '', exsmBranch: exsm.branch || '', exsmDischarge: exsm.to || '',
        widow: on('widow'), pwbd: on('pwbd'), pwbdType: pwbd.type || '', pwbdPercent: pwbd.percent || '',
        ncc: on('ncc'), nccCert: ncc.cert || '', sports: (rows.sports || []).length > 0, sportsList: (rows.sports || []).map((r) => r.values || {}),
      },
      photo: (doc('photos.photo') || {}).thumb || null,
      signature: (doc('photos.signature') || {}).thumb || null,
      thumb: (doc('photos.thumb') || {}).thumb || null,
      documents: Object.entries(docs).map(([key, d]) => ({ key, label: d.label, name: d.name, size: d.size, type: d.type, status: d.status, uploadedAt: d.uploadedAt })),
      payment: a.payment || null,
    };
  }

  /** Runs fn() when another tab changes the accounts. */
  function onChange(fn) { window.addEventListener('storage', (e) => { if (e.key === KEY) fn(); }); }

  return { KEY, sha256, mask, all, get, find, findByOtr, save, remove, clear, create, duplicate, issueOtrNumber, authenticate, checkPassword, setPassword, profile, onChange };
})();