/* =====================================================================
   DEMO MODE — every demo / simulation of the site lives in this file.

   Load styles from the external CSS file (do not rely on inline/injected CSS):
     <link rel="stylesheet" href=".../assets/css/demo/demo.css">
   Pages load this script last:
     <script src=".../assets/js/demo/demo.js"></script>
   Remove those lines (or delete these files) and the page runs without any
   of the following, ready for the real services:

- Simulated services (window.Services): SMS / e-mail OTP (always
       123456), Aadhaar e-KYC, e-Sevai certificate check, payment gateway
       and SMS / e-mail alerts, with a demo inbox showing every message.
- Demo accounts: OTR  demoactive  (active, can apply)  and
       demopending (not activated), officer  officer  — password Demo@2026.
- Sample recruitment notifications for the portal.
- "Demo" buttons next to every field and "Fill demo data" for every
       form, step and profile section.
- The floating "DEMO MODE" panel (inbox, accounts, reset demo data).

   It only uses the public APIs of the modules (Services, OtrDirectory,
   TN, AppForm, UI, Schema, Store) and changes nothing in their code.
   ===================================================================== */
(() => {
  'use strict';
  const DEMO_OTP = '123456';
  const DEMO_PW = 'Demo@2026';
  const INBOX_KEY = 'tn-demo-inbox';
  const SEEDED_KEY = 'tn-demo-seeded-v1';
  // storage used by the modules (cleared by "Reset demo data")
  const RESET_LOCAL = ['otr-accounts-v1', 'otr-login-locks', 'otr-v3-serials', 'otr-v3-demo', 'TNGSRP-portal-db-v4', INBOX_KEY, SEEDED_KEY];
  const RESET_SESSION = ['otr-v3-session', 'tn_flash'];

  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const pad = (n) => String(n).padStart(2, '0');
  const randInt = (a, b) => a + Math.floor(Math.random() * (b - a + 1));
  const pick = (a) => a[Math.floor(Math.random() * a.length)];
  const isoDays = (k) => { const d = new Date(); d.setDate(d.getDate() + k); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
  const addDays = (iso, k) => { const d = new Date(`${iso}T00:00:00`); d.setDate(d.getDate() + k); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
  const fire = (el, ...types) => types.forEach((t) => el.dispatchEvent(new Event(t, { bubbles: true })));

  /** Small dashed "Demo" button. */
  function demoBtn(label, onClick, title) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'demo-btn';
    b.innerHTML = `<i class="bi bi-magic" aria-hidden="true"></i>${esc(label)}`;
    b.title = title || 'Fill with demo data';
    b.setAttribute('aria-label', b.title);
    b.addEventListener('click', async (e) => {
      e.preventDefault(); e.stopPropagation();
      b.disabled = true;
      try { await onClick(); } catch (err) { flash('Demo fill stopped', err.message); }
      b.disabled = false;
    });
    return b;
  }
  /** Dashed bar with a "Fill demo data" button. */
  function demoBar(text, label, onClick) {
    const d = document.createElement('div');
    d.className = 'demo-bar no-print';
    d.innerHTML = `<i class="bi bi-magic" aria-hidden="true"></i><span><strong>Demo:</strong> ${text}</span>`;
    d.appendChild(demoBtn(label, onClick));
    return d;
  }
  let flashT;
  function flash(title, sub) {
    let f = $('#demoFlash');
    if (!f) { f = document.createElement('div'); f.id = 'demoFlash'; f.className = 'demo-flash'; f.setAttribute('role', 'status'); document.body.appendChild(f); }
    f.innerHTML = `${esc(title)}${sub ? `<small>${esc(sub)}</small>` : ''}`;
    f.style.display = 'block';
    clearTimeout(flashT);
    flashT = setTimeout(() => { f.style.display = 'none'; }, 4200);
  }

  /* ================================================================== */
  /* Demo inbox (simulated SMS / e-mail)                                 */
  /* ================================================================== */
  const inbox = {
    all() { try { return JSON.parse(localStorage.getItem(INBOX_KEY)) || []; } catch { return []; } },
    add(channel, to, text) {
      const list = [{ channel, to: String(to || ''), text, at: new Date().toISOString(), read: false }, ...inbox.all()].slice(0, 60);
      try { localStorage.setItem(INBOX_KEY, JSON.stringify(list)); } catch { /* ignore */ }
      renderPill();
    },
    clear() { localStorage.removeItem(INBOX_KEY); renderPill(); },
    markRead() { const l = inbox.all().map((m) => ({ ...m, read: true })); try { localStorage.setItem(INBOX_KEY, JSON.stringify(l)); } catch { /* ignore */ } },
  };

  /* ================================================================== */
  /* Simulated services                                                  */
  /* ================================================================== */
  const KYC_PEOPLE = [
    { name: 'ARUN KUMAR R', dob: '15-06-2001', g: 'M', co: 'S/O Rajendran', father: 'Rajendran', dist: 'Coimbatore', house: '22', street: 'Cross Cut Road', lm: 'Near Gandhipuram Bus Stand', pc: '641012', sub: 'Coimbatore North', vtc: 'Gandhipuram' },
    { name: 'DIVYA K', dob: '02-11-2000', g: 'F', co: 'D/O Kandasamy', father: 'Kandasamy', dist: 'Madurai', house: '5/112', street: 'North Street', lm: 'Near Palanganatham Market', pc: '625003', sub: 'Madurai South', vtc: 'Palanganatham' },
    { name: 'MOHAMED ISMAIL A', dob: '27-01-2003', g: 'M', co: 'S/O Abdul Rahman', father: 'Abdul Rahman', dist: 'Tiruchirappalli', house: '9', street: 'Mosque Street', lm: 'Near Srirangam Temple', pc: '620006', sub: 'Srirangam', vtc: 'Srirangam' },
    { name: 'SELVI P', dob: '19-03-1999', g: 'F', co: 'D/O Perumal', father: 'Perumal', dist: 'Salem', house: '41', street: 'Cherry Road', lm: 'Near New Bus Stand', pc: '636007', sub: 'Salem', vtc: 'Hasthampatti' },
    { name: 'VIGNESH M', dob: '08-09-2002', g: 'M', co: 'S/O Murugan', father: 'Murugan', dist: 'Tirunelveli', house: '12A', street: 'South Car Street', lm: 'Near Nellaiappar Temple', pc: '627006', sub: 'Tirunelveli', vtc: 'Town' },
  ];
  const kycPersonFor = (aadhaar) => {
    const d = String(aadhaar || '').replace(/\D/g, '');
    return KYC_PEOPLE[[...d].reduce((s, c) => s + Number(c), 0) % KYC_PEOPLE.length];
  };
  const xa = (v) => String(v).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
  function kycXml(aadhaar) {
    const d = String(aadhaar || '').replace(/\D/g, '');
    const p = kycPersonFor(d);
    return `<KycRes ret="Y"><UidData tkn="DEMO-TOKEN" uid="XXXXXXXX${xa(d.slice(-4))}"><Poi dob="${xa(p.dob)}" gender="${p.g}" name="${xa(p.name)}" />`
      + `<Poa co="${xa(p.co)}" country="India" dist="${xa(p.dist)}" house="${xa(p.house)}" lm="${xa(p.lm)}" pc="${p.pc}" state="Tamil Nadu" street="${xa(p.street)}" subdist="${xa(p.sub)}" vtc="${xa(p.vtc)}" /></UidData></KycRes>`;
  }

  function gateway({ amount, purpose, payer, mode }) {
    return new Promise((resolve, reject) => {
      const dlg = document.createElement('dialog');
      dlg.className = 'demo-pay';
      const m0 = /card/i.test(mode || '') ? 'CARD' : /net/i.test(mode || '') ? 'NETBANKING' : 'UPI';
      const form = () => `
        <div class="hd"><small>TN e-PAY GATEWAY — DEMO SIMULATION</small><strong>${esc(purpose || 'Payment')}</strong></div>
        <div class="bd">
          <div class="amt"><span>${esc(payer && payer.name ? payer.name : '')}<br><small>${esc(payer && payer.id ? payer.id : '')}</small></span><b>₹${Number(amount).toLocaleString('en-IN')}</b></div>
          <div class="modes" role="radiogroup" aria-label="Payment mode">${[['UPI', 'UPI'], ['CARD', 'Debit / credit card'], ['NETBANKING', 'Net banking']].map(([v, l]) => `<label><input type="radio" name="dpm" value="${v}"${v === m0 ? ' checked' : ''}>${l}</label>`).join('')}</div>
          <div data-pm="UPI"><label>UPI ID <input type="text" value="candidate@okaxis"></label></div>
          <div data-pm="CARD" hidden><label>Card number <input type="text" value="4111 1111 1111 1111"></label></div>
          <div data-pm="NETBANKING" hidden><label>Bank <select><option>State Bank of India</option><option>Indian Bank</option><option>Indian Overseas Bank</option><option>Canara Bank</option></select></label></div>
          <label style="display:block;margin-top:.7rem"><input type="checkbox" data-fail> Simulate a failed payment</label>
        </div>
        <div class="ft"><button type="button" class="b no" data-cancel>Cancel</button><button type="button" class="b pay" data-pay>Pay ₹${Number(amount).toLocaleString('en-IN')}</button></div>`;
      const done = (fn, v) => { dlg.close(); dlg.remove(); fn(v); };
      const cancel = () => done(reject, new Error('Payment cancelled. No amount has been taken.'));
      function show() {
        dlg.innerHTML = form();
        const sync = () => { const v = $('input[name=dpm]:checked', dlg).value; $$('[data-pm]', dlg).forEach((x) => { x.hidden = x.dataset.pm !== v; }); };
        $$('input[name=dpm]', dlg).forEach((r) => r.addEventListener('change', sync)); sync();
        $('[data-cancel]', dlg).onclick = cancel;
        $('[data-pay]', dlg).onclick = async () => {
          const pm = $('input[name=dpm]:checked', dlg).value, fail = $('[data-fail]', dlg).checked;
          dlg.innerHTML = '<div class="bd" style="text-align:center"><div class="spin" role="status" aria-label="Processing"></div><strong>Contacting the bank…</strong><br><small>Do not refresh or close this window.</small></div>';
          await sleep(1300);
          const txnId = `TNPG${String(Date.now()).slice(-9)}${randInt(10, 99)}`;
          if (fail) {
            dlg.innerHTML = `<div class="bd" style="text-align:center"><div style="font-size:2rem;color:#dc2626">✕</div><strong>Payment failed (demo)</strong><br><small>Ref ${txnId} · No amount was taken.</small></div><div class="ft"><button type="button" class="b no" data-cancel>Close</button><button type="button" class="b pay" data-retry>Try again</button></div>`;
            $('[data-cancel]', dlg).onclick = () => done(reject, new Error('The payment failed. No amount has been taken; please try again.'));
            $('[data-retry]', dlg).onclick = show;
            return;
          }
          const payment = { txnId, bankRef: `BRN${randInt(100000, 999999)}${randInt(100000, 999999)}`, mode: pm, amount: Number(amount), paidAt: new Date().toISOString(), status: 'SUCCESS', responseCode: '0300' };
          dlg.innerHTML = `<div class="bd" style="text-align:center"><div style="font-size:2rem;color:#16a34a">✓</div><strong>Payment successful</strong><br><small>Txn ${txnId}</small></div>`;
          await sleep(900);
          done(resolve, payment);
        };
      }
      dlg.addEventListener('cancel', (e) => { e.preventDefault(); cancel(); });
      show();
      document.body.appendChild(dlg);
      dlg.showModal();
    });
  }

  if (window.Services) {
    let seq = 0;
    Services.use({
      mode: 'demo',
      async sendOtp({ channel, to, purpose }) {
        await sleep(300);
        const where = channel === 'AADHAAR' ? `Aadhaar-linked mobile (Aadhaar XXXX${String(to).slice(-4)})` : to;
        inbox.add(channel === 'EMAIL' ? 'EMAIL' : 'SMS', where, `${DEMO_OTP} is your TNGSRP OTP for ${purpose || 'verification'}. Valid for 5 minutes. Do not share it.`);
        flash(`Demo OTP sent: ${DEMO_OTP}`, `to ${where}`);
        return { ref: `OTP${Date.now()}${seq++}` };
      },
      async verifyOtp({ code }) { await sleep(250); return String(code) === DEMO_OTP; },
      async aadhaarKyc({ aadhaar, code }) {
        await sleep(450);
        if (String(code) !== DEMO_OTP) throw new Error('The OTP is not correct. Check it and try again.');
        return kycXml(aadhaar);
      },
      async verifyCertificate() { await sleep(700); return { verified: true, ref: `ESV${String(Date.now()).slice(-8)}` }; },
      pay: gateway,
      notify({ channel, to, text }) { inbox.add(channel, to, text); },
    });
  }

  /* ================================================================== */
  /* Demo images and files                                               */
  /* ================================================================== */
  function canvasOf(w, h, draw) { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); return c; }
  const drawPhoto = (female) => (c, w, h) => {
    const g = c.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#dbe7f5'); g.addColorStop(1, '#a9bfdc'); c.fillStyle = g; c.fillRect(0, 0, w, h);
    c.fillStyle = '#1f3b63'; c.beginPath(); c.moveTo(w * 0.08, h); c.quadraticCurveTo(w / 2, h * 0.52, w * 0.92, h); c.fill();
    c.fillStyle = '#c68e6a'; c.beginPath(); c.ellipse(w / 2, h * 0.42, w * 0.2, h * 0.19, 0, 0, 7); c.fill();
    c.fillStyle = '#2b1a12'; c.beginPath(); c.ellipse(w / 2, h * (female ? 0.36 : 0.3), w * (female ? 0.24 : 0.21), h * (female ? 0.2 : 0.1), 0, Math.PI, 2 * Math.PI); c.fill();
    if (female) c.fillRect(w * 0.27, h * 0.36, w * 0.08, h * 0.3), c.fillRect(w * 0.65, h * 0.36, w * 0.08, h * 0.3);
  };
  const drawSign = (name) => (c, w, h) => { c.fillStyle = '#fff'; c.fillRect(0, 0, w, h); c.fillStyle = '#0b1f4a'; c.font = `italic ${Math.round(h * 0.42)}px "Segoe Script", cursive`; c.fillText(name, w * 0.07, h * 0.62); c.strokeStyle = '#0b1f4a'; c.lineWidth = 2; c.beginPath(); c.moveTo(w * 0.06, h * 0.78); c.quadraticCurveTo(w * 0.5, h * 0.7, w * 0.94, h * 0.8); c.stroke(); };
  const drawThumb = (c, w, h) => { c.fillStyle = '#fff'; c.fillRect(0, 0, w, h); c.strokeStyle = '#1e3a8a'; c.lineWidth = 2; for (let i = 0; i < 14; i++) { c.beginPath(); c.ellipse(w / 2, h / 2, 6 + i * (w / 34), 9 + i * (h / 30), 0.2, 0, 7); c.stroke(); } };
  const dataUrl = (w, h, draw) => canvasOf(w, h, draw).toDataURL('image/jpeg', 0.8);
  async function jpegFile(name, w, h, draw, minKB = 30, maxKB = 150) {
    let best = null;
    for (const amp of [0, 14, 30, 55, 90]) {
      const cv = canvasOf(w, h, draw);
      if (amp) { const ctx = cv.getContext('2d'), im = ctx.getImageData(0, 0, w, h); for (let i = 0; i < im.data.length; i += 4) { const n = (Math.random() - 0.5) * amp; im.data[i] += n; im.data[i + 1] += n; im.data[i + 2] += n; } ctx.putImageData(im, 0, 0); }
      for (const q of [0.92, 0.85, 0.75, 0.6, 0.45]) {
        const b = await new Promise((r) => cv.toBlob(r, 'image/jpeg', q));
        const kb = b.size / 1024;
        if (kb >= minKB && kb <= maxKB) return new File([b], name, { type: 'image/jpeg' });
        if (kb > minKB) best = b;
      }
    }
    return new File([best || new Blob()], name, { type: 'image/jpeg' });
  }
  function pdfFile(name, title, kb = 60) {
    const e = (s) => String(s).replace(/[^\x20-\x7e]/g, '?').replace(/[\\()]/g, (c) => `\\${c}`);
    const content = `BT /F1 18 Tf 60 760 Td (${e(title)}) Tj ET\nBT /F1 11 Tf 60 730 Td (${e('Sample document generated in demo mode.')}) Tj ET\nBT /F1 40 Tf 0.85 g 120 400 Td (${e('SPECIMEN')}) Tj ET`;
    const objs = ['<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [3 0 R] /Count 1 >>', '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>', `<< /Length ${content.length} >>\nstream\n${content}\nendstream`, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'];
    const fill = '%' + 'DEMO-PADDING-0123456789 '.repeat(Math.ceil((kb * 1024) / 24)).slice(0, kb * 1024 - 900) + '\n';
    let out = '%PDF-1.4\n'; const off = [];
    objs.forEach((o, i) => { off.push(out.length); out += `${i + 1} 0 obj\n${o}\nendobj\n`; });
    out += fill;
    const x = out.length;
    out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${off.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${x}\n%%EOF\n`;
    return new File([out], name, { type: 'application/pdf' });
  }
  function attach(input, file) {
    const dt = new DataTransfer(); dt.items.add(file);
    input.files = dt.files;
    fire(input, 'change');
  }

  /* ================================================================== */
  /* Demo OTR accounts                                                   */
  /* ================================================================== */
  function seedOtrAccounts() {
    const D = window.OtrDirectory;
    if (!D || D.find('demoactive') || localStorage.getItem(SEEDED_KEY)) return;
    const now = new Date().toISOString();
    const ekyc = (name, dob, g, rel, father, a) => ({ name, dob, gender: g, genderLabel: { M: 'Male', F: 'Female', T: 'Transgender' }[g], careOf: `${rel} ${father}`, relation: rel,
      fatherName: father, uidLast4: '', address: { house: a.house, street: a.street, landmark: a.lm, vtc: a.vtc, taluk: a.taluk, district: a.district, state: 'Tamil Nadu', pin: a.pin, country: 'India' } });
    const addr = (p, a) => ({ [`${p}House`]: a.house, [`${p}Street`]: a.street, [`${p}Landmark`]: a.lm, [`${p}Vtc`]: a.vtc, [`${p}Taluk`]: a.taluk, [`${p}State`]: 'Tamil Nadu', [`${p}District`]: a.district, [`${p}DistrictOther`]: '', [`${p}Pin`]: a.pin });
    const doc = (label, name, type, module, page, extra = {}) => ({ label, name, size: type === 'application/pdf' ? 61440 : 34816, type, module, page, uploadedAt: now, status: 'UPLOADED', thumb: null, ...extra });
    const certs = (p, no, date, place, by) => ({ [`${p}CertNo`]: no, [`${p}IssueDate`]: date, ...(place ? { [`${p}Place`]: place } : {}), [`${p}IssuedBy`]: by, [`${p}Verify`]: 'esevai', [`${p}Esevai`]: 'VERIFIED' });

    const A = { house: 'No 14', street: 'Gandhi Street', lm: 'Near Ashok Pillar', vtc: 'Ashok Nagar', taluk: 'Mambalam', district: 'Chennai', pin: '600083' };
    const s = D.create({
      username: 'demoactive',
      password: DEMO_PW,
      mobile: '9876543210',
      email: 'karthik.s@example.com',
      aadhaar: '[Aadhaar Redacted]',
      fullName: 'KARTHIK S',
      dob: '2001-05-14',
      fatherName: 'SUBRAMANIAN K',
      ekyc: ekyc('KARTHIK S', '2001-05-14', 'M', 'S/O', 'Subramanian K', A)
    });
    s.ekyc.uidLast4 = '0124';
    s.sections = {
      personal: { fullName: 'KARTHIK S', dob: '2001-05-14', fatherName: 'SUBRAMANIAN K', motherName: 'LAKSHMI S', maritalStatus: 'UNM', nationality: 'Indian' },
      address: { permSameAadhaar: true, ...addr('perm', A) },
      commAddress: { commSamePerm: true, ...addr('comm', A) },
      caste: {
        religion: 'Hindu',
        community: 'BC',
        subCaste: 'Agamudayar',
        subCasteOther: '',
        ...certs('comm', 'TN-CHN-48213/2019', '2019-06-12', 'Mambalam', 'Tahsildar')
      },
      nativity: {
        ...certs('nat', 'TN-NAT-2019-48213', '2019-06-12', 'Mambalam', 'Tahsildar')
      },
      identity: {
        idMark1: 'A mole on the right cheek',
        idMark2: 'A scar on the left forearm',
        income: '250000',
        ...certs('income', 'TN-INC-2025-11873', '2025-04-10', 'Mambalam', 'Tahsildar')
      },
      pstm: { on: true, upto: 'HSC', institution: 'Government Higher Secondary School, Ashok Nagar', pstmCertNo: 'PSTM/2019/0451', pstmIssueDate: '2019-06-01', pstmIssuedBy: 'Head Master', pstmFile: 'pstm_certificate.pdf' },
      exsm: { on: false },
      widow: { on: false },
      pwbd: { on: false },
      ncc: { on: true, cert: 'B', certNo: 'NCC/TN/2019/7781', issuedBy: 'NCC Directorate, Tamil Nadu', year: '2019', unit: '2 TN Bn NCC', file: 'ncc_certificate.pdf' },
      photos: { photo: 'photo.jpg', signature: 'signature.jpg', thumb: 'left_thumb.jpg', consent: true },
    };
    const edu = (id, qual, from, passed, extra) => ({
      id,
      values: {
        qual,
        board: qual === 'UG Degree' ? 'University of Madras' : 'State Board of School Examinations (Tamil Nadu)',
        certNo: `${qual.slice(0, 3).toUpperCase()}${passed}0${randInt(10000, 99999)}`,
        institution: qual === 'UG Degree' ? 'Presidency College' : 'Government Higher Secondary School',
        instPlace: 'Chennai',
        yearFrom: String(from),
        yearPassed: String(passed),
        medium: qual === 'UG Degree' ? 'English' : 'Tamil',
        file: `${qual.split(' ')[0].toLowerCase()}.pdf`,
        ...extra
      }
    });
    s.rows = {
      education: [
        edu('e1', 'SSLC', 2016, 2017, { resultType: 'MARKS', marksGot: '432', marksMax: '500' }),
        edu('e2', 'HSC', 2018, 2019, { resultType: 'MARKS', marksGot: '469', marksMax: '600' }),
        edu('e3', 'UG Degree', 2019, 2022, { course: 'B.Sc.', branch: 'Mathematics', resultType: 'CGPA', score: '8.1' })
      ],
      experience: [],
      sports: [],
      otherDocs: [],
    };
    s.docs = {
      'photos.photo': doc('Photo', 'photo.jpg', 'image/jpeg', 'documents', 'profile.html#sec-photos', { thumb: dataUrl(180, 230, drawPhoto(false)) }),
      'photos.signature': doc('Signature', 'signature.jpg', 'image/jpeg', 'documents', 'profile.html#sec-photos', { thumb: dataUrl(240, 80, drawSign('Karthik')) }),
      'photos.thumb': doc('Left thumb impression', 'left_thumb.jpg', 'image/jpeg', 'documents', 'profile.html#sec-photos', { thumb: dataUrl(140, 170, drawThumb) }),
      'pstm.pstmFile': doc('PSTM certificate', 'pstm_certificate.pdf', 'application/pdf', 'employment', 'profile.html#sec-pstm'),
      'ncc.file': doc('NCC certificate', 'ncc_certificate.pdf', 'application/pdf', 'employment', 'profile.html#sec-ncc'),
      'education.e1.file': doc('Certificate (SSLC)', 'sslc.pdf', 'application/pdf', 'education', 'profile.html#list-education'),
      'education.e2.file': doc('Certificate (HSC)', 'hsc.pdf', 'application/pdf', 'education', 'profile.html#list-education'),
      'education.e3.file': doc('Certificate (UG Degree)', 'ug.pdf', 'application/pdf', 'education', 'profile.html#list-education'),
    };
    const until = new Date();
    until.setFullYear(until.getFullYear() + 5);
    const pay = {
      ref: `OTRPAY${String(Date.now()).slice(-8)}`,
      txn: `TNPG${String(Date.now()).slice(-10)}`,
      bankRef: `BRN${randInt(100000, 999999)}${randInt(100000, 999999)}`,
      receiptNo: `RCPT${new Date().getFullYear()}${String(Date.now()).slice(-6)}`,
      amount: 125,
      rule: 'Concession: BC / BCM / MBC-DNC',
      mode: 'UPI',
      status: 'SUCCESS',
      purpose: 'OTR activation',
      date: now
    };
    Object.assign(s.account, {
      status: 'ACTIVE',
      validUntil: until.toISOString().slice(0, 10),
      activatedOn: now,
      consent: { version: '2026.1', at: now },
      payment: pay
    });
    s.payments = [pay];
    s.review = { ts: now, seq: s.seq + 1 };
    s.history.unshift({
      id: ++s.seq,
      ts: now,
      by: 'You',
      module: 'activation',
      tab: 'Payment Details',
      status: 'Activated',
      title: 'OTR activated (demo account)',
      changes: [
        { label: 'Status', from: 'Inactive', to: 'Active' }
      ]
    });
    D.save(s);

    const B = { house: '7', street: 'Anna Nagar 3rd Cross', lm: 'Near Park', vtc: 'Anna Nagar', taluk: 'Madurai North', district: 'Madurai', pin: '625020' };
    const p = D.create({ username: 'demopending', password: DEMO_PW, mobile: '9443012345', email: 'priya.m@example.com', aadhaar: '[Aadhaar Redacted]', fullName: 'PRIYA M', dob: '2000-08-21', fatherName: 'MURUGESAN', ekyc: ekyc('PRIYA M', '2000-08-21', 'F', 'D/O', 'Murugesan', B) });
    p.ekyc.uidLast4 = '1235';
    p.sections = { personal: { fullName: 'PRIYA M', dob: '2000-08-21', fatherName: 'MURUGESAN', motherName: 'SELVI', maritalStatus: 'UNM', nationality: 'Indian' }, address: { permSameAadhaar: true, ...addr('perm', B) } };
    D.save(p);
    localStorage.setItem(SEEDED_KEY, '1');
  }
  try { seedOtrAccounts(); } catch (e) { console.warn('Demo accounts not created:', e); }
  const otrNoOf = (u) => { const s = window.OtrDirectory && OtrDirectory.find(u); return s ? s.account.otrNo || u : u; };

  /* ================================================================== */
  /* Floating demo panel                                                 */
  /* ================================================================== */
  function resetDemo() {
    if (!confirm('Reset demo data?\n\nAll OTR accounts, applications, notifications and messages created in this browser are deleted and the demo data is restored.')) return;
    RESET_LOCAL.forEach((k) => localStorage.removeItem(k));
    RESET_SESSION.forEach((k) => sessionStorage.removeItem(k));
    location.reload();
  }
  function renderPill() {
    let pill = $('#demoPill');
    if (!pill) {
      pill = document.createElement('button'); pill.type = 'button'; pill.id = 'demoPill'; pill.className = 'demo-pill';
      pill.setAttribute('aria-expanded', 'false'); pill.setAttribute('aria-controls', 'demoPanel');
      pill.addEventListener('click', () => togglePanel());
      document.body.appendChild(pill);
    }
    const unread = inbox.all().filter((m) => !m.read).length;
    pill.innerHTML = `<i class="bi bi-magic" aria-hidden="true"></i> DEMO MODE${unread ? ` <span class="n" aria-label="${unread} new messages">${unread}</span>` : ''}`;
    if ($('#demoPanel')) renderPanel();
  }
  function renderPanel() {
    const panel = $('#demoPanel'); if (!panel) return;
    const msgs = inbox.all().slice(0, 25);
    panel.innerHTML = `<strong>Demo mode is on</strong><div>All OTP, Aadhaar e-KYC, e-Sevai, payment and SMS services are simulated. Demo OTP: <code>${DEMO_OTP}</code></div>
      <h3>Demo accounts (password <code>${DEMO_PW}</code>)</h3>
      <div>OTR <code>demoactive</code> — active, OTR No <code>${esc(otrNoOf('demoactive'))}</code>: log in on the Recruitment portal and apply.</div>
      <div>OTR <code>demopending</code> — OTR No <code>${esc(otrNoOf('demopending'))}</code>, not activated: sign in to the OTR portal, complete the profile and pay to activate it.</div>
      <div>Department users <code>officer</code> (Police), <code>prisons</code>, <code>fire</code> — Officials workspace (admin/admin.html).</div>
      <div>Super admin <code>superadmin</code> — Super admin console (admin/superadmin.html).</div>
      <h3>Demo inbox (SMS / e-mail)</h3>
      ${msgs.length ? msgs.map((m) => `<div class="msg"><small>${m.channel === 'EMAIL' ? '✉' : '💬'} ${esc(m.channel)} → ${esc(m.to)} · ${new Date(m.at).toLocaleString('en-IN')}</small>${esc(m.text)}</div>`).join('') : '<div class="msg"><small>No messages yet. Request an OTP to see it here.</small></div>'}
      <div class="row2"><button type="button" class="act" data-x="clear">Clear inbox</button><button type="button" class="act danger" data-x="reset">Reset demo data</button><button type="button" class="act" data-x="close">Close</button></div>`;
    $('[data-x="clear"]', panel).onclick = () => inbox.clear();
    $('[data-x="reset"]', panel).onclick = resetDemo;
    $('[data-x="close"]', panel).onclick = () => togglePanel(false);
  }
  function togglePanel(open) {
    let panel = $('#demoPanel');
    const show = open ?? !panel;
    if (!show) { if (panel) panel.remove(); $('#demoPill').setAttribute('aria-expanded', 'false'); return; }
    if (!panel) { panel = document.createElement('div'); panel.id = 'demoPanel'; panel.className = 'demo-panel'; panel.setAttribute('role', 'dialog'); panel.setAttribute('aria-label', 'Demo mode'); document.body.appendChild(panel); }
    inbox.markRead();
    renderPanel(); renderPill();
    $('#demoPill').setAttribute('aria-expanded', 'true');
  }
  window.addEventListener('storage', (e) => { if (e.key === INBOX_KEY) renderPill(); });
  const onReady = (fn) => (document.readyState === 'loading' ? document.addEventListener('DOMContentLoaded', fn) : fn());
  onReady(renderPill);

  /* ================================================================== */
  /* Watch the DOM: add demo buttons to whatever forms appear            */
  /* ================================================================== */
  const scanners = [];
  let scanQueued = false;
  const scan = () => { scanQueued = false; scanners.forEach((fn) => { try { fn(); } catch (e) { console.warn('demo scan', e); } }); };
  const queueScan = () => { if (!scanQueued) { scanQueued = true; requestAnimationFrame(scan); } };
  onReady(() => { new MutationObserver(queueScan).observe(document.body, { childList: true, subtree: true }); queueScan(); });

  /* ================================================================== */
  /* Recruitment portal & Officials workspace (window.TN)               */
  /* ================================================================== */
  if (window.TN) {
    const { relDate, nowIso, vacMatrix, autoUnits, matrixTotal, STAGES, FEE_EXEMPT_ALL, CUTOFF, AGE_PC, AGE_SI, RLX_PC, RLX_SI, OTHER_UNITS } = TN;
    const NOTIF_TPL = [
      { id: 'SITECH2026', code: 'SIT26', no: 'TNGSRP/JR/SI-TECH/05/2026', type: 'JOINT', dept: ['POLICE'], vacancies: 86, d: [-25, 3, 6, 12, 60], minQual: 'UG', fee: 500, age: AGE_SI, relax: RLX_SI,
        title: ['Sub-Inspector of Police (Technical) - 2026', 'காவல் சார்பு ஆய்வாளர் (தொழில்நுட்பம்) - 2026'], short: ['SI (Technical) - 2026', 'சார்பு ஆய்வாளர் (தொழில்நுட்பம்) - 2026'], posts: [['SI-TECH', 'Sub-Inspector of Police (Technical)', 'காவல் சார்பு ஆய்வாளர் (தொழில்நுட்பம்)']] },
      { id: 'SIFP2026', code: 'SIF26', no: 'TNGSRP/JR/SI-FP/04/2026', type: 'JOINT', dept: ['POLICE'], vacancies: 52, d: [-20, 6, 9, 15, 70], minQual: 'UG', fee: 500, age: AGE_SI, relax: RLX_SI,
        title: ['Sub-Inspector of Police (Fingerprint) - 2026', 'காவல் சார்பு ஆய்வாளர் (கைரேகை) - 2026'], short: ['SI (Fingerprint) - 2026', 'சார்பு ஆய்வாளர் (கைரேகை) - 2026'], posts: [['SI-FP', 'Sub-Inspector of Police (Fingerprint)', 'காவல் சார்பு ஆய்வாளர் (கைரேகை)']] },
      { id: 'SFO2026', code: 'SFO26', no: 'TNGSRP/DR/SFO/06/2026', type: 'JOINT', dept: ['FIRE'], vacancies: 41, d: [-8, 12, 15, 21, 75], minQual: 'UG', fee: 500, age: AGE_SI, relax: RLX_SI,
        title: ['Direct Recruitment of Station Fire Officers - 2026', 'நிலைய தீயணைப்பு அலுவலர் நேரடி ஆட்சேர்ப்பு - 2026'], short: ['Station Fire Officers - 2026', 'நிலைய தீயணைப்பு அலுவலர் - 2026'], posts: [['SFO', 'Station Fire Officer', 'நிலைய தீயணைப்பு அலுவலர்']] },
      { id: 'SI2026', code: 'SI26', no: 'TNGSRP/JR/SI/02/2026', type: 'JOINT', dept: ['POLICE'], vacancies: 1352, d: [-12, 18, -5, 25, 90], minQual: 'UG', fee: 500, age: AGE_SI, relax: RLX_SI,
        units: { Chennai: 220, Coimbatore: 110, Madurai: 105, Tiruchirappalli: 95, Salem: 80, Tirunelveli: 82, [OTHER_UNITS]: 660 },
        title: ['Joint Recruitment of Sub-Inspectors of Police (Taluk, AR & TSP) - 2026', 'காவல் சார்பு ஆய்வாளர் (தாலுகா, ஆயுதப்படை & சிறப்புக் காவல்படை) கூட்டு ஆட்சேர்ப்பு - 2026'], short: ['Sub-Inspectors of Police - 2026', 'காவல் சார்பு ஆய்வாளர் - 2026'],
        posts: [['SI-TK', 'Sub-Inspector of Police (Taluk)', 'காவல் சார்பு ஆய்வாளர் (தாலுகா)'], ['SI-AR', 'Sub-Inspector of Police (Armed Reserve)', 'காவல் சார்பு ஆய்வாளர் (ஆயுதப்படை)'], ['SI-TSP', 'Sub-Inspector of Police (TSP)', 'காவல் சார்பு ஆய்வாளர் (சிறப்புக் காவல்படை)']],
        brochure: ['Selection: Tamil Eligibility Test + Main Written Exam (70 marks) → PMT/ET/PET (15 marks) → Viva-Voce (10 marks) → Special Marks (max 5) added after Viva-Voce.', 'தேர்வு முறை: தமிழ்த் தகுதித் தேர்வு + முதன்மை எழுத்துத் தேர்வு (70) → உடற்தகுதித் தேர்வு (15) → நேர்முகத் தேர்வு (10) → நேர்முகத்திற்குப் பின் சிறப்பு மதிப்பெண் (அதிகபட்சம் 5).'] },
      { id: 'PC2026', code: 'PC26', no: 'TNGSRP/CR/PC-JW-FM/01/2026', type: 'COMMON', dept: ['POLICE', 'PRISONS', 'FIRE'], vacancies: 3665, d: [-21, 23, -3, 28, 70], minQual: 'SSLC', fee: 250, age: AGE_PC, relax: RLX_PC,
        units: { Chennai: 640, Coimbatore: 290, Madurai: 280, Tiruchirappalli: 240, Salem: 210, Tirunelveli: 205, Vellore: 180, Thanjavur: 160, [OTHER_UNITS]: 1460 },
        title: ['Common Recruitment of Gr.II Police Constables, Gr.II Jail Warders & Firemen - 2026', 'இரண்டாம் நிலைக் காவலர், சிறைக் காவலர் மற்றும் தீயணைப்பாளர் பொது ஆட்சேர்ப்பு - 2026'], short: ['Gr.II PC, JW & Firemen - 2026', 'இ.நி. காவலர், சிறைக் காவலர் & தீயணைப்பாளர் - 2026'],
        posts: [['AR', 'Gr.II Police Constable (Armed Reserve)', 'இரண்டாம் நிலைக் காவலர் (ஆயுதப்படை)'], ['TSP', 'Gr.II Police Constable (Tamil Nadu Special Police)', 'இரண்டாம் நிலைக் காவலர் (சிறப்புக் காவல்படை)'], ['JW', 'Gr.II Jail Warder', 'இரண்டாம் நிலைச் சிறைக் காவலர்'], ['FM', 'Fireman', 'தீயணைப்பாளர்']],
        brochure: ['Selection: Written Examination (70 marks) → Physical Measurement & Endurance Test → PET (24 marks) → Special Marks (NCC/NSS/Sports, max 5) added after PET.', 'தேர்வு முறை: எழுத்துத் தேர்வு (70) → உடல் அளவீடு & சகிப்புத்தன்மைத் தேர்வு → உடற்தகுதித் தேர்வு (24) → உடற்தகுதிக்குப் பின் சிறப்பு மதிப்பெண் (NCC/NSS/விளையாட்டு, அதிகபட்சம் 5).'] },
      { id: 'JWW2026', code: 'JWW26', no: 'TNGSRP/SR/JW-W/07/2026', type: 'COMMON', dept: ['PRISONS'], vacancies: 220, d: [-2, 30, 33, 39, 80], minQual: 'SSLC', fee: 250, age: AGE_PC, relax: RLX_PC, genders: ['Female'],
        title: ['Special Recruitment of Gr.II Jail Warders (Women) - 2026', 'இரண்டாம் நிலைச் சிறைக் காவலர் (பெண்கள்) சிறப்பு ஆட்சேர்ப்பு - 2026'], short: ['Gr.II Jail Warders (Women) - 2026', 'இ.நி. சிறைக் காவலர் (பெண்கள்) - 2026'], posts: [['JW-W', 'Gr.II Jail Warder (Women)', 'இரண்டாம் நிலைச் சிறைக் காவலர் (பெண்கள்)']] },
      { id: 'PCSQ2026', code: 'PCSQ26', no: 'TNGSRP/SR/PC-SQ/08/2026', type: 'COMMON', dept: ['POLICE'], vacancies: 140, d: [5, 35, 38, 44, 95], minQual: 'SSLC', fee: 250, age: AGE_PC, relax: RLX_PC,
        title: ['Gr.II Police Constables (Sports Quota) - 2026', 'இரண்டாம் நிலைக் காவலர் (விளையாட்டு ஒதுக்கீடு) - 2026'], short: ['Gr.II PC (Sports Quota) - 2026', 'இ.நி. காவலர் (விளையாட்டு) - 2026'], posts: [['PC-SQ', 'Gr.II Police Constable (Sports Quota)', 'இரண்டாம் நிலைக் காவலர் (விளையாட்டு ஒதுக்கீடு)']] },
      { id: 'SIDQ2026', code: 'SIDQ26', no: 'TNGSRP/JR/SI-DQ/09/2026', type: 'JOINT', dept: ['POLICE'], vacancies: 263, d: [15, 45, 48, 54, 110], minQual: 'UG', fee: 500, age: { OC: [20, 45], BC: [20, 45], BCM: [20, 45], 'MBC/DNC': [20, 45], SC: [20, 45], SCA: [20, 45], ST: [20, 45] }, relax: RLX_SI, inServiceOnly: true,
        title: ['Sub-Inspector of Police (Departmental Quota 20%) - 2026', 'காவல் சார்பு ஆய்வாளர் (துறை ஒதுக்கீடு 20%) - 2026'], short: ['SI (Departmental Quota) - 2026', 'சார்பு ஆய்வாளர் (துறை) - 2026'], posts: [['SI-DQ', 'Sub-Inspector of Police (Departmental)', 'காவல் சார்பு ஆய்வாளர் (துறை)']] },
      { id: 'PB2026', code: 'PB26', no: 'TNGSRP/CR/PC-BL/03/2026', type: 'COMMON', dept: ['POLICE'], vacancies: 1833, d: [-120, -90, -87, -83, -40], minQual: 'SSLC', fee: 250, age: AGE_PC, relax: RLX_PC, stage: 'PET', locked: true,
        title: ['Special Recruitment of Gr.II Police Constables (Backlog) - 2026', 'இரண்டாம் நிலைக் காவலர் சிறப்பு ஆட்சேர்ப்பு (நிலுவை) - 2026'], short: ['Gr.II PC (Backlog) - 2026', 'இ.நி. காவலர் (நிலுவை) - 2026'], posts: [['AR', 'Gr.II Police Constable (Armed Reserve)', 'இரண்டாம் நிலைக் காவலர் (ஆயுதப்படை)']] },
      { id: 'SFO2025', code: 'SFO25', no: 'TNGSRP/DR/SFO/04/2025', type: 'JOINT', dept: ['FIRE'], vacancies: 41, d: [-140, -110, -107, -103, -60], minQual: 'UG', fee: 500, age: AGE_SI, relax: RLX_SI, stage: 'RESULT', locked: true,
        title: ['Direct Recruitment of Station Fire Officers - 2025', 'நிலைய தீயணைப்பு அலுவலர் நேரடி ஆட்சேர்ப்பு - 2025'], short: ['Station Fire Officers - 2025', 'நிலைய தீயணைப்பு அலுவலர் - 2025'], posts: [['SFO', 'Station Fire Officer', 'நிலைய தீயணைப்பு அலுவலர்']] },
      { id: 'PC2025', code: 'PC25', no: 'TNGSRP/CR/PC-JW-FM/01/2025', type: 'COMMON', dept: ['POLICE', 'PRISONS', 'FIRE'], vacancies: 3644, d: [-300, -270, -267, -263, -220], minQual: 'SSLC', fee: 250, age: AGE_PC, relax: RLX_PC, stage: 'COMPLETED', locked: true,
        title: ['Common Recruitment of Gr.II Police Constables, Gr.II Jail Warders & Firemen - 2025', 'இரண்டாம் நிலைக் காவலர், சிறைக் காவலர் மற்றும் தீயணைப்பாளர் பொது ஆட்சேர்ப்பு - 2025'], short: ['Gr.II PC, JW & Firemen - 2025', 'இ.நி. காவலர், சிறைக் காவலர் & தீயணைப்பாளர் - 2025'], posts: [['AR', 'Gr.II Police Constable (Armed Reserve)', 'இரண்டாம் நிலைக் காவலர் (ஆயுதப்படை)']] },
      { id: 'AJ2027', code: 'AJ27', no: 'TNGSRP/DR/AJ/01/2027', type: 'JOINT', dept: ['PRISONS'], vacancies: 54, d: [40, 70, 73, 79, 130], minQual: 'UG', fee: 500, age: AGE_SI, relax: RLX_SI, status: 'DRAFT',
        title: ['Direct Recruitment of Assistant Jailors - 2027', 'உதவிச் சிறை அலுவலர் நேரடி ஆட்சேர்ப்பு - 2027'], short: ['Assistant Jailors - 2027', 'உதவிச் சிறை அலுவலர் - 2027'], posts: [['AJ', 'Assistant Jailor', 'உதவிச் சிறை அலுவலர்']] },
    ];
    function fromTpl(t) {
      const { d, units, ...rest } = t, matrix = vacMatrix(units || autoUnits(t.vacancies));
      const n = { ...rest, status: t.status || 'PUBLISHED', stage: t.stage || 'APPLICATION', locked: !!t.locked, stages: [...STAGES[t.type]], matrix, vacancies: matrixTotal(matrix), cutoff: CUTOFF, feeExempt: [...FEE_EXEMPT_ALL], seed: true, createdAt: nowIso() };
      datesFromTpl(n, d);
      if (n.status === 'PUBLISHED') n.publishedAt = new Date(n.start + 'T11:00:00').toISOString();
      return n;
    }
    function datesFromTpl(n, d) { [n.start, n.end, n.corrStart, n.corrEnd, n.examDate] = d.map(relDate); }
    const seedNotifs = () => NOTIF_TPL.map(fromTpl);
    function syncSeedDates(d) { (d.notifications || []).forEach((n) => { const t = n.seed && !n.edited && NOTIF_TPL.find((x) => x.id === n.id); if (t) datesFromTpl(n, t.d); }); }

    const DEMO = {
      letters: ['CSG', 'CSP', 'MRP', 'CPC', 'CSW', 'TSG', 'MPS', 'CGP'],
      title: ['Special Recruitment of Gr.II Police Constables — Coastal Security Group', 'இரண்டாம் நிலைக் காவலர் — கடலோரப் பாதுகாப்புக் குழுமம் சிறப்பு ஆட்சேர்ப்பு'],
      short: ['Gr.II PC (Coastal Security)', 'இ.நி. காவலர் (கடலோரப் பாதுகாப்பு)'],
      posts: [['CSG-PC', 'Gr.II Police Constable (Coastal Security Group)', 'இரண்டாம் நிலைக் காவலர் (கடலோரப் பாதுகாப்புக் குழுமம்)'], ['CSG-BD', 'Gr.II Police Constable (Boat Driver)', 'இரண்டாம் நிலைக் காவலர் (படகு ஓட்டுநர்)'], ['CSG-MR', 'Gr.II Police Constable (Marine Rescue)', 'இரண்டாம் நிலைக் காவலர் (கடல் மீட்பு)']],
      broEn: 'Selection: Written Examination (70 marks) → PMT / ET / PET (24 marks) → Special Marks (NCC / NSS / Sports, max 5) added after PET. Swimming test is mandatory.',
      broTa: 'தேர்வு முறை: எழுத்துத் தேர்வு (70) → உடற்தகுதித் தேர்வு (24) → உடற்தகுதிக்குப் பின் சிறப்பு மதிப்பெண் (NCC / NSS / விளையாட்டு, அதிகபட்சம் 5). நீச்சல் தேர்வு கட்டாயம்.',
    };

    TN.hook('seed', (db) => { db.notifications = seedNotifs(); });
    TN.hook('load', (db) => syncSeedDates(db));
    TN.officers.push(
      { id: 'OFF-1021', user: 'officer', pwHash: TN.sha256(DEMO_PW), name: 'R. SENTHIL KUMAR', desig: ['Deputy Superintendent of Police (Recruitment)', 'காவல் துணைக் கண்காணிப்பாளர் (ஆட்சேர்ப்பு)'], role: 'DEPT', dept: 'POLICE' },
      { id: 'OFF-2034', user: 'prisons', pwHash: TN.sha256(DEMO_PW), name: 'S. MEENAKSHI', desig: ['Superintendent of Prisons (Recruitment)', 'சிறைக் கண்காணிப்பாளர் (ஆட்சேர்ப்பு)'], role: 'DEPT', dept: 'PRISONS' },
      { id: 'OFF-3012', user: 'fire', pwHash: TN.sha256(DEMO_PW), name: 'A. RAJESH', desig: ['Divisional Fire Officer (Recruitment)', 'கோட்டத் தீயணைப்பு அலுவலர் (ஆட்சேர்ப்பு)'], role: 'DEPT', dept: 'FIRE' },
      { id: 'SA-0001', user: 'superadmin', pwHash: TN.sha256(DEMO_PW), name: 'K. ANANDHI', desig: ['Super Administrator, TNGSRP', 'மேலாண் நிர்வாகி, TNGSRP'], role: 'SUPER_ADMIN' },
    );

    if (window.Dashboard) {
      const hashOf = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; };
      const rng = (seed) => () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
      const PROGRESS = { APPLICATION: [0, -1], SCRUTINY: [0, 0], WRITTEN_EXAM: [1, -1], ANSWER_KEY: [1, -1], PET: [2, 2], VIVA: [3, 3], RESULT: [5, -1], COMPLETED: [5, -1] };
      Dashboard.addSource((n, post) => {
        if (!n.seed) return null;
        const status = TN.jobStatus(n);
        if (status === 'UPCOMING' && !['RESULT', 'COMPLETED'].includes(n.stage)) return null;
        const r = rng(hashOf(`${n.id}|${post[0]}`)), nPosts = (n.posts || []).length || 1;
        const vac = Math.max(5, Math.round(((n.vacancies || 100) / nPosts) * (0.7 + 0.6 * r())));
        let applied = Math.round(vac * (n.minQual === 'UG' ? 55 + 30 * r() : 70 + 40 * r()));
        if (status === 'OPEN') { const s = new Date(`${n.start}T00:00:00`), e = new Date(`${n.end}T23:59:59`); applied = Math.round(applied * Math.min(1, Math.max(0.08, (Date.now() - s) / (e - s)))); }
        const inProgress = Math.round(applied * (status === 'OPEN' ? 0.16 + 0.08 * r() : 0.03 + 0.03 * r()));
        const [done, cur] = PROGRESS[n.stage] || PROGRESS.APPLICATION;
        const qualify = (i, pool) => (i === 1 ? Math.min(pool, Math.round(vac * (4 + 2 * r()))) : i === 4 ? Math.min(pool, vac) : Math.round(pool * [0.93 + 0.04 * r(), 1, 0.55 + 0.15 * r(), 0.98, 1][i]));
        let pool = applied;
        const stages = [0, 1, 2, 3, 4].map((i) => {
          if (!pool) return { q: 0, n: 0, w: 0 };
          let x;
          if (i < done) { const q = qualify(i, pool); x = { q, n: pool - q, w: 0 }; pool = q; return x; }
          if (i === cur) { const seen = Math.round(pool * (0.45 + 0.3 * r())), q = Math.min(seen, Math.round(qualify(i, pool) * (seen / pool))); x = { q, n: seen - q, w: pool - seen }; }
          else x = { q: 0, n: 0, w: pool };
          pool = 0; return x;
        });
        return { inProgress, applied, stages };
      });
      Dashboard.addOtrSource(() => ({ active: 471250, nonPayment: 138420, others: 38565 }));
      Dashboard.notes.push(['Demo mode: the figures include simulated volumes for the sample notifications and OTR registrations, added to the real records of this browser.', 'மாதிரி முறை: மாதிரி அறிவிப்புகள் மற்றும் OTR பதிவுகளுக்கான உருவகப்படுத்தப்பட்ட எண்ணிக்கைகள் இந்த உலாவியின் உண்மையான பதிவுகளுடன் சேர்க்கப்பட்டுள்ளன.']);
    }

    const val = (id) => TN.val(id);
    const formYear = () => { const d = new Date(`${val('nfStart') || relDate(0)}T00:00:00`); return isNaN(d) ? new Date().getFullYear() : d.getFullYear(); };
    const rowIndex = (fld) => $$('#postRows [data-post-row]').indexOf(fld.closest('[data-post-row]'));
    const takenCodes = () => TN.notifs().map((n) => n.code);
    const demoCode = () => { const yy = String(formYear()).slice(-2); const l = DEMO.letters.find((x) => !takenCodes().includes(x + yy)) || `C${String.fromCharCode(65 + randInt(0, 25))}${String.fromCharCode(65 + randInt(0, 25))}`; return l + yy; };
    const demoNo = () => { const taken = TN.notifs().map((n) => n.no), y = formYear(); let k = 10; while (taken.includes(`TNGSRP/SR/PC-CSG/${pad(k)}/${y}`)) k++; return `TNGSRP/SR/PC-CSG/${pad(k)}/${y}`; };
    const PORTAL = {
      loginId: () => otrNoOf('demoactive'),
      loginPassword: () => DEMO_PW,
      loginCaptcha: (fld) => fld._answer,
      offUser: () => 'officer',
      offPw: () => DEMO_PW,
      offCaptcha: (fld) => fld._answer,
      saUser: () => 'superadmin',
      saPw: () => DEMO_PW,
      saCaptcha: (fld) => fld._answer,
      nfStart: () => relDate(0),
      nfEnd: () => addDays(val('nfStart') || relDate(0), 30),
      nfExam: () => addDays(val('nfEnd') || relDate(30), 45),
      nfNo: () => demoNo(),
      nfCode: (fld) => ($('input', fld).readOnly ? undefined : demoCode()),
      nfTitleEn: () => `${DEMO.title[0]} - ${formYear()}`,
      nfTitleTa: () => `${DEMO.title[1]} - ${formYear()}`,
      nfShortEn: () => `${DEMO.short[0]} - ${formYear()}`,
      nfShortTa: () => `${DEMO.short[1]} - ${formYear()}`,
      nfDoc: (fld) => { attach($('input[type=file]', fld), pdfFile(`${val('nfCode') || 'TNGSRP'}_Notification_${formYear()}.pdf`, `${DEMO.title[0]} - ${formYear()}`, 240)); return undefined; },
      postCode: (fld) => (DEMO.posts[rowIndex(fld)] || [`CSG-P${rowIndex(fld) + 1}`])[0],
      postEn: (fld) => (DEMO.posts[rowIndex(fld)] || [0, `Gr.II Police Constable (Unit ${rowIndex(fld) + 1})`])[1],
      postTa: (fld) => (DEMO.posts[rowIndex(fld)] || [0, 0, `இரண்டாம் நிலைக் காவலர் (பிரிவு ${rowIndex(fld) + 1})`])[2],
      nfFee: () => '250',
      nfBroEn: () => DEMO.broEn,
      nfBroTa: () => DEMO.broTa,
      wdReason: () => 'Withdrawn on Government orders pending revision of the vacancy position and reservation roster.',
    };
    async function runPortal(fld) {
      const v = await PORTAL[fld.dataset.field](fld);
      if (v !== undefined) TN.setVal(fld, v);
      fld.dataset.touched = '1';
      TN.validateFld(fld);
    }
    TN.addFieldTool((fld, key) => (PORTAL[key] ? demoBtn('Demo', () => runPortal(fld), 'Fill demo value') : null));
    scanners.push(() => {
      $$('form').forEach((form) => {
        if (form.dataset.demoBar) return;
        const flds = $$('.fld[data-field]', form).filter((f) => PORTAL[f.dataset.field]);
        if (flds.length < 2) return;
        form.dataset.demoBar = '1';
        form.prepend(demoBar(form.id === 'loginForm' ? 'log in with the demo OTR account <code>demoactive</code>.' : form.id === 'offForm' ? 'log in as the demo department user <code>officer</code> (Police). Other departments: <code>prisons</code>, <code>fire</code>.' : form.id === 'saForm' ? 'log in as the demo super admin <code>superadmin</code>.' : 'fill every field of this form with sample values.', 'Fill demo data', async () => {
          for (const f of $$('.fld[data-field]', form)) {
            if (!PORTAL[f.dataset.field] || TN.isHidden(f)) continue;
            const c = TN.control(f); if (c && c.disabled) continue;
            await runPortal(f);
          }
          flash('Demo data filled', 'Check the values, then continue.');
        }));
      });
      const lm = $('#loginModal .modal-body');
      if (lm && !lm.dataset.demoAccts) {
        lm.dataset.demoAccts = '1';
        const box = document.createElement('div');
        box.className = 'demo-bar no-print';
        box.innerHTML = '<i class="bi bi-people" aria-hidden="true"></i><span><strong>Demo OTR accounts</strong> (password <code>Demo@2026</code>):</span><span class="demo-accts"></span>';
        [['demoactive', 'demoactive — active'], ['demopending', 'demopending — not activated']].forEach(([u, label]) => $('.demo-accts', box).appendChild(demoBtn(label, () => {
          TN.setVal($('.fld[data-field="loginId"]'), otrNoOf(u));
          TN.setVal($('.fld[data-field="loginPassword"]'), DEMO_PW);
          const cap = $('.fld[data-field="loginCaptcha"]'); TN.setVal(cap, cap._answer);
        }, `Fill the login with ${u}`)));
        lm.appendChild(box);
      }
    });

    const APP = {
      exam_centre_top: (p) => String((p.address.comm && p.address.comm.district) || 'Chennai').toUpperCase(),
      exam_centre_bottom: (p) => String((p.address.comm && p.address.comm.district) || 'Chennai').toUpperCase(),
      name_changed: () => 'NO', guardian_name: () => '', scout_award: () => 'NO',
      post_pref_1: () => window.AppForm.posts()[0] || '', post_pref_2: () => window.AppForm.posts()[1] || '', post_pref_3: () => window.AppForm.posts()[2] || '',
      comm_police_station: (p) => String((p.address.comm && (p.address.comm.area || p.address.comm.taluk)) || 'Mylapore').toUpperCase(),
      perm_police_station: (p) => String((p.address.perm && (p.address.perm.area || p.address.perm.taluk)) || 'Mylapore').toUpperCase(),
      sslc_studied_tamil: () => 'YES', sslc_mode: () => 'REGULAR', sslc_attempts: () => '0', hsc_mode: () => 'REGULAR', hsc_attempts: () => '0',
      fire_training: () => 'NO', criminal_case: () => 'NO', wards_quota: () => 'NO', sports_quota: () => 'NO', has_nss: () => 'YES', sports_special_marks: () => 'NO', sports_game: () => '',
      claim_pstm: (p) => (p.reservation.pstm ? 'YES' : 'NO'), is_debarred: () => 'NO',
    };
    const PSTM_ROWS = [
      { classFrom: '1', classTo: '5', yearFrom: '01-06-2007', yearTo: '30-04-2012', issuedByCompetent: 'Yes', authorityDesignation: 'Head Master', hasSealAndSign: 'Yes', institutionAddress: 'PANCHAYAT UNION PRIMARY SCHOOL, ASHOK NAGAR' },
      { classFrom: '6', classTo: '10', yearFrom: '01-06-2012', yearTo: '30-04-2017', issuedByCompetent: 'Yes', authorityDesignation: 'Head Master', hasSealAndSign: 'Yes', institutionAddress: 'GOVERNMENT HIGHER SECONDARY SCHOOL, ASHOK NAGAR' },
    ];
    async function fillAppStep(step) {
      const F = window.AppForm, p = F.profile;
      for (const nm of F.editable(step)) if (APP[nm]) { F.set(nm, APP[nm](p)); await sleep(15); }
      if (step === 5 && APP.claim_pstm(p) === 'YES') F.setPstmRows(PSTM_ROWS);
      if (step === 6) {
        const d = $('#chk-declaration'); if (d && !d.checked) d.click();
        $('#btn-toggle-preview').click();
        await sleep(400);
        const v = $('#chk-preview-verified'); if (v && !v.checked) v.click();
      }
    }
    document.addEventListener('app:ready', () => {
      const F = window.AppForm; if (!F) return;
      $$('.step-pane').forEach((pane) => {
        const step = Number(pane.dataset.step), foot = $('.step-footer', pane);
        if (foot) foot.prepend(demoBtn('Fill demo data', () => fillAppStep(step), `Fill step ${step + 1} with demo values`));
        F.editable(step).forEach((nm) => {
          const x = document.querySelector(`#TNGSRP-form [name="${nm}"]`), lbl = x && x.closest('.field-block') && $('.field-label', x.closest('.field-block'));
          if (lbl && APP[nm] && !$('.demo-btn', lbl)) lbl.appendChild(demoBtn('Demo', () => F.set(nm, APP[nm](F.profile)), 'Fill demo value'));
        });
      });
      const pstmHead = $('#btn-add-pstm-row');
      if (pstmHead) pstmHead.before(demoBtn('Demo rows', () => F.setPstmRows(PSTM_ROWS), 'Fill the PSTM table with demo rows'));
    });
  }

  /* ================================================================== */
  /* OTR module pages (window.UI)                                        */
  /* ================================================================== */
  if (window.UI && !window.TN) {
    const byId = (id) => document.getElementById(id);
    const setInput = (id, v) => { const x = byId(id); if (!x) return; if (x.type === 'checkbox') { if (x.checked !== !!v) x.click(); return; } x.value = v; fire(x, 'input', 'change'); };
    const uniqueMobile = () => { let m; do m = `${pick(['9', '8', '7', '6'])}${randInt(100000000, 999999999)}`; while (OtrDirectory.duplicate({ mobile: m })); return m; };
    const uniqueAadhaar = () => { let a; do a = `${randInt(2, 9)}${String(randInt(0, 99999999999)).padStart(11, '0')}`; while (OtrDirectory.duplicate({ aadhaar: a })); return a; };
    const uniqueUser = () => { let u; do u = `applicant${randInt(1000, 99999)}`; while (OtrDirectory.duplicate({ username: u })); return u; };
    const captcha = () => { const c = UI.captchaOf && UI.captchaOf('captchaImage'); return c ? c.answer() : ''; };
    function fieldBtn(id, fn) {
      const x = byId(id); if (!x) return;
      const field = x.closest('.field') || x.parentElement;
      const lbl = $(`label[for="${id}"]`, field) || $('.field__label', field);
      if (!lbl || $('.demo-btn', lbl)) return;
      lbl.appendChild(demoBtn('Demo', () => setInput(id, fn()), 'Fill demo value'));
    }
    const clickWait = async (sel, ms = 700) => { const b = $(sel); if (b && !b.disabled) { b.click(); await sleep(ms); } };

    if (byId('loginForm') && byId('loginIdentifier')) {
      fieldBtn('loginIdentifier', () => 'demoactive');
      fieldBtn('loginPassword', () => DEMO_PW);
      fieldBtn('captchaInput', captcha);
      fieldBtn('loginOtp', () => DEMO_OTP);
      const bar = demoBar('demo accounts (password <code>Demo@2026</code>):', 'demoactive', async () => { setInput('loginIdentifier', 'demoactive'); setInput('loginPassword', DEMO_PW); setInput('captchaInput', captcha()); });
      bar.appendChild(demoBtn('demopending', async () => { setInput('loginIdentifier', 'demopending'); setInput('loginPassword', DEMO_PW); setInput('captchaInput', captcha()); }));
      byId('loginForm').prepend(bar);
    }

    if (byId('regForm')) {
      let pickedKyc = null;
      const toIsoDate = (v) => (/^\d{2}-\d{2}-\d{4}$/.test(String(v || '').trim()) ? String(v).trim().split('-').reverse().join('-') : v);
      const setInput = (id, v) => {
        const x = byId(id);
        if (!x) return;
        if (x.type === 'checkbox') {
          if (x.checked !== !!v) x.click();
          return;
        }
        x.value = x.type === 'date' ? toIsoDate(v) : v;
        fire(x, 'input', 'change');
      };
      const verifyField = async (f, v) => {
        const field = byId(f).closest('.field');
        if (field.classList.contains('is-verified')) return;
        setInput(f, v);
        await clickWait(`[data-send="${f}"]`, 600);
        setInput(`otp${f[0].toUpperCase()}${f.slice(1)}`, DEMO_OTP);
        await clickWait(`[data-check="${f}"]`, 800);
      };

      const demoPersonal = () => {
        const p = pickedKyc || pick(KYC_PEOPLE);
        pickedKyc = p;
        if (byId('fullName') && !byId('fullName').value.trim()) setInput('fullName', p.name);
        if (byId('dob') && !byId('dob').value.trim()) setInput('dob', p.dob);
        if (byId('fatherName') && !byId('fatherName').value.trim()) setInput('fatherName', p.father);
      };
      const STEPS = [
        async () => {
          const p = pickedKyc || pick(KYC_PEOPLE);
          pickedKyc = p;
          setInput('fullName', p.name);
          setInput('dob', p.dob);
          setInput('fatherName', p.father);
        },
        async () => { await verifyField('mobile', uniqueMobile()); await verifyField('email', `applicant${randInt(100, 99999)}@example.com`); },
        async () => { await verifyField('aadhaar', uniqueAadhaar()); setInput('consent', true); },
        async () => { setInput('username', uniqueUser()); setInput('password', DEMO_PW); setInput('confirmPassword', DEMO_PW); setInput('captchaInput', captcha()); },
      ];
      const STEP_HINTS = [
        'fill sample full name, date of birth, and father\'s name.',
        'fill mobile and email and verify both OTPs (demo OTP <code>123456</code>).',
        'verify Aadhaar OTP e-KYC (demo OTP <code>123456</code>) and accept consent.',
        'fill a new username, the demo password, and the security code.',
      ];
      $$('#regForm .step').forEach((sec) => {
        const n = Number(sec.dataset.step); if (!STEPS[n]) return;
        sec.prepend(demoBar(STEP_HINTS[n], 'Fill demo data', STEPS[n]));
      });
      fieldBtn('fullName', () => (pickedKyc || pick(KYC_PEOPLE)).name);
      fieldBtn('dob', () => (pickedKyc || pick(KYC_PEOPLE)).dob);
      fieldBtn('fatherName', () => (pickedKyc || pick(KYC_PEOPLE)).father);
      fieldBtn('mobile', uniqueMobile); fieldBtn('email', () => `applicant${randInt(100, 99999)}@example.com`); fieldBtn('aadhaar', uniqueAadhaar);
      ['otpMobile', 'otpEmail', 'otpAadhaar'].forEach((id) => { const x = byId(id); if (x && !$('.demo-btn', x.parentElement)) x.after(demoBtn('Demo OTP', () => setInput(id, DEMO_OTP))); });
      fieldBtn('username', uniqueUser); fieldBtn('password', () => DEMO_PW); fieldBtn('confirmPassword', () => DEMO_PW); fieldBtn('captchaInput', captcha);
      if (byId('fullName') && !byId('fullName').value.trim()) demoPersonal();
    }

    if (byId('fpForm')) {
      fieldBtn('identifier', () => 'demoactive'); fieldBtn('otp', () => DEMO_OTP); fieldBtn('newPassword', () => DEMO_PW); fieldBtn('confirmPassword', () => DEMO_PW);
    }

    if (byId('pwdForm')) { fieldBtn('curPassword', () => DEMO_PW); fieldBtn('newPassword', () => 'Demo@2027'); fieldBtn('confirmPassword', () => 'Demo@2027'); }

    if (window.Schema && document.querySelector('[data-module="profile"]')) {
      const S = window.Schema;
      const st = () => (window.Store && Store.get()) || { ekyc: {} };
      const QUAL = { SSLC: ['2016', '2017', 'MARKS', '432', '500'], HSC: ['2018', '2019', 'MARKS', '469', '600'], Diploma: ['2019', '2022', 'PERCENTAGE', '78'], 'UG Degree': ['2019', '2022', 'CGPA', '8.1'], 'PG Degree': ['2022', '2024', 'CGPA', '8.4'], Doctorate: ['2024', '2027', 'PERCENTAGE', '80'] };
      const certNo = () => `TN-${randInt(10, 99)}-${randInt(100000, 999999)}`;
      function valueFor(f, v, key) {
        const k = f.name, e = st().ekyc || {};
        const q = QUAL[v.qual] || QUAL.SSLC;
        const BY_NAME = {
          fullName: () => (e.name || 'SAMPLE APPLICANT').toUpperCase(), fatherName: () => (e.fatherName || 'SAMPLE FATHER').toUpperCase(), motherName: () => 'LAKSHMI S',
          maritalStatus: () => 'UNM', nationality: () => 'Indian', religion: () => 'Hindu', community: () => 'BC',
          idMark1: () => 'A mole on the right cheek', idMark2: () => 'A scar on the left forearm', income: () => '250000',
          upto: () => 'HSC', institution: () => (key === 'education' ? 'Government Higher Secondary School' : 'Government Higher Secondary School, Mylapore'),
          board: () => (/Degree|Doctorate/.test(v.qual || '') ? 'University of Madras' : 'State Board of School Examinations (Tamil Nadu)'), instPlace: () => 'Chennai',
          course: () => ({ Diploma: 'Diploma in Civil Engg.', 'UG Degree': 'B.Sc.', 'PG Degree': 'M.Sc.', Doctorate: 'Ph.D.' }[v.qual] || 'B.Sc.'), branch: () => 'Mathematics',
          yearFrom: () => q[0], yearPassed: () => q[1], resultType: () => q[2], marksGot: () => q[3], marksMax: () => q[4] || '', score: () => q[3], medium: () => 'Tamil',
          serviceNo: () => `JC-${randInt(100000, 999999)}`, branchSvc: () => 'Army', percent: () => '45', udid: () => `TN${randInt(1000000000, 9999999999)}AB1234`.slice(0, 18), board2: () => 'District Medical Board, Chennai',
          cert: () => 'B', issuedBy: () => (key === 'sports' ? 'Sports Development Authority of Tamil Nadu' : 'NCC Directorate, Tamil Nadu'), year: () => '2019', unit: () => '2 TN Bn NCC',
          type: () => (key === 'experience' ? 'Private' : undefined), org: () => 'ABC Logistics Pvt Ltd', post: () => 'Office Assistant', empId: () => `EMP${randInt(1000, 9999)}`,
          sport: () => 'Athletics', discipline: () => '100 m', level: () => 'State', result: () => 'First place', title: () => 'Conduct certificate',
        };
        if (k === 'on') return ['pstm', 'ncc'].includes(key) ? 'Yes' : 'No';
        if (/Verify$/.test(k)) return 'esevai';
        if (/CertNo$/.test(k) || k === 'certNo') return certNo();
        if (/IssueDate$/.test(k)) return '2019-06-12';
        if (/Place$/.test(k)) return 'Mylapore';
        if (/IssuedBy$/.test(k)) return f.type === 'select' ? 'Tahsildar' : 'Head Master';
        if (k === 'from') return '2018-01-01';
        if (k === 'to') return '2021-12-31';
        if (k === 'validUntil') return '';
        if (BY_NAME[k]) { const x = BY_NAME[k](); if (x !== undefined) return x; }
        switch (f.type) {
          case 'upper': return 'SAMPLE';
          case 'text': return 'Sample';
          case 'digits': return '1';
          case 'decimal': return '1';
          case 'date': return '2020-01-01';
          case 'check': return true;
          default: return null;
        }
      }
      async function fillField(root, f, key) {
        const w = $(`[data-field="${CSS.escape(f.name)}"]`, root);
        if (!w || w.closest('.d-none')) return;
        const raw = () => Object.fromEntries($$('[data-name]', root).map((x) => [x.dataset.name, x.type === 'checkbox' ? x.checked : x.value]));
        const v = valueFor(f, raw(), key);
        if (['pills', 'seg', 'yesno'].includes(f.type)) {
          const radios = $$('input[type=radio]', w);
          const r = radios.find((x) => x.value === String(v)) || radios[0];
          if (r && !r.checked) r.click();
          return;
        }
        if (f.type === 'esevai') { const b = $('[data-ekyc-btn]:not(.d-none)', w); if (b) { b.click(); await sleep(950); } return; }
        if (f.type === 'upload') {
          const input = $('input[type=file]', w); if (!input || input.disabled) return;
          const file = f.kind === 'image'
            ? await jpegFile(`${f.name}.jpg`, f.orientation === 'landscape' ? 420 : f.orientation === 'portrait' ? 300 : 320, f.orientation === 'landscape' ? 150 : f.orientation === 'portrait' ? 390 : 320,
              f.name === 'signature' ? drawSign('Sample') : f.name === 'thumb' ? drawThumb : drawPhoto(false))
            : pdfFile(`${f.name}.pdf`, typeof f.label === 'string' ? f.label : 'Certificate', 60);
          attach(input, file);
          await sleep(matchMedia('(prefers-reduced-motion: reduce)').matches ? 150 : 700);
          return;
        }
        const x = $('[data-name]', w); if (!x || x.disabled || x.readOnly) return;
        if (f.type === 'check') { if (!x.checked) x.click(); return; }
        if (x.tagName === 'SELECT') {
          const opts = [...x.options].filter((o) => o.value && !o.disabled);
          const o = opts.find((y) => y.value === v) || opts[0];
          if (o) { x.value = o.value; fire(x, 'change'); }
          return;
        }
        if (v === null || v === undefined || (x.value && f.type !== 'upper' && f.type !== 'text')) return;
        x.value = v; fire(x, 'input', 'change');
      }
      async function fillEditor(root, def, key) {
        for (const f of def.fields) {
          if (!f.name || f.type === 'readonly' || f.type === 'period' || f.type === 'years' || f.hidden) continue;
          await fillField(root, f, key);
          await sleep(20);
        }
      }
      const defOf = (root) => {
        const card = root.closest('[id^="sec-"], [id^="list-"]'); if (!card) return null;
        const [kind, key] = [card.id.slice(0, card.id.indexOf('-')), card.id.slice(card.id.indexOf('-') + 1)];
        const def = kind === 'sec' ? S.SECTIONS[key] : S.LISTS[key];
        return def ? { def, key } : null;
      };
      scanners.push(() => {
        $$('.fgrid, .fcols').forEach((root) => {
          if (root.dataset.demo || (root.parentElement && root.parentElement.closest('.fgrid, .fcols')) || !$('[data-name]:not([readonly])', root)) return;
          const hit = defOf(root); if (!hit) return;
          root.dataset.demo = '1';
          root.prepend(demoBar('fill this section with sample values.', 'Fill demo data', async () => { await fillEditor(root, hit.def, hit.key); flash('Demo data filled', 'Check the values, then press Save.'); }));
          hit.def.fields.forEach((f) => {
            if (!f.name || ['readonly', 'period', 'years', 'heading'].includes(f.type) || f.hidden) return;
            const w = $(`[data-field="${CSS.escape(f.name)}"]`, root); if (!w || $('.demo-btn', w)) return;
            const lbl = $('.field__label', w);
            const b = demoBtn('Demo', () => fillField(root, f, hit.key), 'Fill demo value');
            if (lbl) lbl.appendChild(b); else w.prepend(b);
          });
        });
        if (byId('new-mobile') && !byId('new-mobile').dataset.demo) {
          byId('new-mobile').dataset.demo = '1';
          fieldBtn('new-mobile', uniqueMobile); fieldBtn('new-email', () => `applicant${randInt(100, 99999)}@example.com`); fieldBtn('otp-mobile', () => DEMO_OTP); fieldBtn('otp-email', () => DEMO_OTP);
        }
      });
    }
  }
})();