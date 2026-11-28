/* =====================================================================
   TNGSRP — Application view (read-only), shared by
     application.html   prefill of the OTR fields + full preview before payment
     jobs.html          My Applications: application preview + payment receipt
     admin/admin.html   Applications received for a notification
   One mapping from the OTR profile to the application fields, so the
   form, the preview and the officer's view always show the same data.
   Depends on assets/js/portal/core.js (window.TN). Exposes window.AppView.
   ===================================================================== */
window.AppView = (() => {
  'use strict';
  const { esc, inr, fmtDT, fmtDate } = TN;
  const U = (v) => String(v ?? '').trim().toUpperCase();
  const dmy = (iso) => (iso && /^\d{4}-\d{2}-\d{2}/.test(iso) ? iso.slice(0, 10).split('-').reverse().join('-') : iso || '');

  /* ------------------------------ value lists --------------------------- */
  const COMMUNITY = {
    'MBC/DNC': 'MOST BACKWARD CLASS (MBC)/DENOTIFIED COMMUNITY (DNC)', BC: 'BACKWARD CLASS (BC)', BCM: 'BACKWARD CLASS MUSLIM (BCM)',
    SC: 'SCHEDULED CASTE (SC)', SCA: 'SCHEDULED CASTE ARUNTHATHIYAR (SCA)', ST: 'SCHEDULED TRIBE (ST)', OC: 'OPEN COMPETITION (OC)',
  };
  const RELIGION = { Hindu: 'HINDU', Muslim: 'ISLAM', Christian: 'CHRISTIANITY', Sikh: 'SIKHISM', Buddhist: 'BUDDHISM', Jain: 'JAINISM', Other: 'OTHERS', Others: 'OTHERS' };
  const MARITAL = { Unmarried: 'UNMARRIED', Married: 'MARRIED', Widow: 'WIDOW / WIDOWER', Widower: 'WIDOW / WIDOWER', Divorcee: 'DIVORCEE' };

  const addrLine = (a) => (a ? [a.house, a.street, a.landmark, a.area, a.taluk].filter(Boolean).join(', ') : '');
  const eduOf = (p, level) => ((p && p.education) || []).find((e) => e.level === level) || null;
  const marks = (e) => (!e ? ['', ''] : e.resultType === 'MARKS' ? [e.marksGot, e.marksMax] : e.resultType === 'CGPA' ? [`CGPA ${e.score}`, '10'] : [e.score ? `${e.score}%` : '', '100%']);

  /**
   * Application fields that come from the OTR profile. They are filled automatically and cannot be changed in the
   * application: the candidate corrects them in the OTR profile.
   */
  function otrValues(p) {
    if (!p) return {};
    const sslc = eduOf(p, 'SSLC'), hsc = eduOf(p, 'HSC');
    const [sg, sm] = marks(sslc), [hg, hm] = marks(hsc);
    const cm = p.address.comm || {}, pm = p.address.perm || {};
    return {
      user_id: p.otrNo,
      full_name: U(p.name), gender: U(p.gender), dob: dmy(p.dob), father_name: U(p.fatherName), mother_name: U(p.motherName),
      nationality: U(p.nationality || 'Indian'), religion: RELIGION[p.religion] || U(p.religion), marital_status: MARITAL[p.maritalStatus] || U(p.maritalStatus),
      id_mark_1: U(p.idMarks[0]), id_mark_2: U(p.idMarks[1]),
      has_community_cert: p.commCert && p.commCert.no ? 'YES' : 'NO', community: COMMUNITY[p.community] || '', sub_caste: U(p.subCaste),
      comm_cert_place: U(p.commCert.place), comm_cert_authority: U(p.commCert.authority), comm_cert_date: dmy(p.commCert.date), comm_cert_number: U(p.commCert.no),
      comm_address: U(addrLine(cm)), comm_state: U(cm.state), comm_district: U(cm.district), comm_pincode: cm.pin || '',
      perm_address: U(addrLine(pm)), perm_state: U(pm.state), perm_district: U(pm.district), perm_pincode: pm.pin || '',
      email_id: p.email || '', mobile_number: p.mobile || '',
      sslc_cert_no: U(sslc && sslc.certNo), sslc_school: U(sslc && [sslc.institution, sslc.place].filter(Boolean).join(', ')), sslc_board: U(sslc && sslc.board),
      sslc_passed_my: sslc ? String(sslc.yearPassed || '') : '', sslc_obtained_marks: sg || '', sslc_max_marks: sm || '',
      hsc_cert_no: U(hsc && hsc.certNo), hsc_school: U(hsc && [hsc.institution, hsc.place].filter(Boolean).join(', ')), hsc_board: U(hsc && hsc.board),
      hsc_passed_my: hsc ? String(hsc.yearPassed || '') : '', hsc_obtained_marks: hg || '', hsc_max_marks: hm || '',
      is_employed: p.employed ? 'YES' : 'NO', ex_servicemen: p.reservation.exsm ? 'YES' : 'NO',
      has_ncc: p.reservation.ncc ? 'YES' : 'NO', ncc_type: p.reservation.ncc ? U(p.reservation.nccCert) : '',
    };
  }
  /** Names of the application fields that are filled from the OTR profile (read-only in the application). */
  const LOCKED = Object.keys(otrValues({ otrNo: '', idMarks: ['', ''], commCert: {}, address: { comm: {}, perm: {} }, education: [], reservation: {} }));

  /**
   * What must be in the OTR profile before an application can be submitted.
   * Returns [{ label, tab }] for the missing items (tab = OTR profile tab to open).
   */
  function missingInOtr(p) {
    if (!p) return [{ label: 'OTR profile', tab: 'personal' }];
    const out = [];
    const need = (ok, label, tab) => { if (!ok) out.push({ label, tab }); };
    need(p.name, 'Full name', 'personal');
    need(p.fatherName, "Father's name", 'personal');
    need(p.dob && p.gender, 'Date of birth and gender (Aadhaar e-KYC)', 'personal');
    need(p.community, 'Community', 'social');
    need(p.community === 'OC' || (p.commCert && p.commCert.no), 'Community certificate details', 'reservation');
    need(p.address.comm && p.address.comm.district && p.address.comm.pin, 'Communication address', 'address');
    need(eduOf(p, 'SSLC'), 'SSLC (10th) qualification', 'education');
    need(p.photo, 'Photo', 'documents');
    need(p.signature, 'Signature', 'documents');
    return out;
  }

  /** Documents on the OTR profile, in the order shown on the application. */
  function documents(p) {
    if (!p) return [];
    const has = (label, ok) => ({ label, ok: Boolean(ok) });
    const list = [
      has("Candidate's Photo / விண்ணப்பதாரரின் புகைப்படம்", p.photo),
      has("Candidate's Signature / விண்ணப்பதாரரின் கையொப்பம்", p.signature),
      has('Left Hand Thumb Impression / இடது கை கட்டை விரல் ரேகை பதிவு', p.thumb),
    ];
    if (p.community && p.community !== 'OC') list.push(has('Community Certificate / சாதி சான்றிதழ்', p.commCert && (p.commCert.verified || p.commCert.file)));
    (p.education || []).forEach((e) => list.push(has(`${e.qual} Certificate / ${e.qual} சான்றிதழ்`, e.certificate)));
    if (p.reservation.pstm) list.push(has('PSTM Certificate / தமிழ்வழி சான்றிதழ்', p.reservation.pstmCert));
    return list;
  }

  const postName = (n, code) => { const x = ((n && n.posts) || []).find((p) => p[0] === code); return x ? x[1] : code || ''; };

  /* ------------------------------ full application ---------------------- */
  const row2 = (a, av, b, bv) => `<tr><th>${a}</th><td>${esc(av || '—')}</td><th>${b}</th><td>${esc(bv || '—')}</td></tr>`;
  const row1 = (a, av) => `<tr><th>${a}</th><td colspan="3">${esc(av || '—')}</td></tr>`;
  const table = (rows) => `<table class="table table-bordered table-sm preview-table mb-2"><tbody>${rows.join('')}</tbody></table>`;
  const img = (src, alt, cls) => (src ? `<img src="${esc(src)}" alt="${esc(alt)}" class="${cls}" />` : `<span class="small text-secondary">${esc(alt)}: not on OTR</span>`);

  /**
   * Full read-only application. a = application record, n = notification, p = OTR profile (the snapshot taken at
   * submission, or the live profile for a draft). v = values to show (defaults to OTR values + a.form).
   */
  function sheet(a, n, p, v = null) {
    v = v || { ...otrValues(p), ...(a.form || {}) };
    const prefs = [v.post_pref_1, v.post_pref_2, v.post_pref_3];
    const pstm = (a.pstm || []).filter((r) => Object.values(r).some(Boolean));
    const docs = documents(p);
    const fee = a.fee || {};
    const paid = a.payment && a.payment.status === 'SUCCESS';
    const feeText = fee.exempt ? `EXEMPTED${fee.why ? ` (${fee.why[0]})` : ''}` : inr(fee.payable ?? (n ? n.fee : 0));
    const payText = fee.exempt ? 'Not applicable (fee exempted)' : paid ? `Paid — ${a.payment.txnId}` : 'Pending payment';
    return `
      <div class="d-flex flex-wrap justify-content-between align-items-center border-bottom pb-3 mb-2 gap-3">
        <div class="min-w-0">
          <div class="fw-bold text-primary small">Tamil Nadu Government Services Recruitment Portal (TNGSRP)</div>
          <h3 class="h5 fw-bold mb-0 text-dark">${n ? esc(n.title[0]) : 'APPLICATION'}</h3>
          <div class="small text-secondary">${n ? `Notification No. <strong class="font-monospace">${esc(n.no)}</strong> · ` : ''}Application No. <strong class="text-primary font-monospace">${esc(a.appNo)}</strong> · OTR No. <strong class="font-monospace">${esc(v.user_id)}</strong></div>
          <div class="small text-secondary">Status: <strong>${a.status === 'DRAFT' ? 'Draft — not submitted' : `Submitted on ${esc(fmtDT(a.submittedAt))}`}</strong></div>
        </div>
        <div class="border rounded-3 p-1 bg-light text-center preview-photo">${img(p && p.photo, 'Photo', 'w-100 h-100 object-fit-cover rounded-2')}</div>
      </div>

      <div class="preview-sec-head">1. Candidate Personal Details</div>
      ${table([
        row2('Full Name (SSLC)', v.full_name, 'Name Changed (Gazette)', v.name_changed),
        row2('Gender', v.gender, 'Date of Birth', v.dob),
        row2("Father's Name", v.father_name, "Mother's Name", v.mother_name),
        row2("Guardian's Name", v.guardian_name, 'Nationality', v.nationality),
        row2('Religion', v.religion, 'Marital Status', v.marital_status),
        row2('Identification Mark 1', v.id_mark_1, 'Identification Mark 2', v.id_mark_2),
        row2("President's Scout/Guide Award", v.scout_award, 'Preferred Written Exam Centre', v.exam_centre_top),
      ])}

      <div class="preview-sec-head">2. Community Details &amp; Post Preferences</div>
      ${table([
        row2('TN Community Certificate', v.has_community_cert, 'Community', v.community),
        row2('Sub-caste', v.sub_caste, 'Certificate Number', v.comm_cert_number),
        row2('Issuing Authority', v.comm_cert_authority, 'Place &amp; Date of Issue', [v.comm_cert_place, v.comm_cert_date].filter(Boolean).join(' · ')),
        ...prefs.map((code, i) => (code ? row1(`Post Preference ${i + 1}`, `${postName(n, code)} (${code})`) : '')),
      ])}

      <div class="preview-sec-head">3. Address &amp; Contact Information</div>
      ${table([
        row1('Communication Address', `${v.comm_address}, ${v.comm_district}, ${v.comm_state} - ${v.comm_pincode} (PS: ${v.comm_police_station || '—'})`),
        row1('Permanent Address', `${v.perm_address}, ${v.perm_district}, ${v.perm_state} - ${v.perm_pincode} (PS: ${v.perm_police_station || '—'})`),
        row2('Email ID', v.email_id, 'Mobile Number', v.mobile_number),
      ])}

      <div class="preview-sec-head">4. Educational Qualifications</div>
      ${table([
        row2('SSLC Certificate No.', v.sslc_cert_no, 'SSLC Year of Passing', `${v.sslc_passed_my || '—'} (${v.sslc_mode || '—'})`),
        row1('SSLC School &amp; Board', `${v.sslc_school || '—'} • ${v.sslc_board || '—'}`),
        row2('SSLC Marks (Obtained / Max)', `${v.sslc_obtained_marks || '—'} / ${v.sslc_max_marks || '—'} (Attempts: ${v.sslc_attempts || '0'})`, 'Studied Tamil in SSLC', v.sslc_studied_tamil),
        ...(v.hsc_cert_no ? [
          row2('HSC Certificate No.', v.hsc_cert_no, 'HSC Year of Passing', `${v.hsc_passed_my || '—'} (${v.hsc_mode || '—'})`),
          row1('HSC School &amp; Board', `${v.hsc_school || '—'} • ${v.hsc_board || '—'}`),
          row1('HSC Marks (Obtained / Max)', `${v.hsc_obtained_marks || '—'} / ${v.hsc_max_marks || '—'} (Attempts: ${v.hsc_attempts || '0'})`),
        ] : [row1('HSC', 'Not in OTR profile')]),
        ...((p && p.education) || []).filter((e) => !['SSLC', 'HSC'].includes(e.level)).map((e) => row1(e.qual, [e.course, e.branch, e.institution, e.yearPassed].filter(Boolean).join(' · '))),
      ])}

      <div class="preview-sec-head">5. Service, Quota &amp; Special Marks</div>
      ${table([
        row2('Fire Service Training', v.fire_training, 'Currently Employed', v.is_employed),
        row2('Criminal Case Registered', v.criminal_case, 'Wards-cum-Dependent Quota', v.wards_quota),
        row2('Sports Quota', v.sports_quota, 'Ex-Servicemen / EX-CAPF', v.ex_servicemen),
        row2('NCC Certificate', `${v.has_ncc || '—'}${v.ncc_type ? ` (Type: ${v.ncc_type})` : ''}`, 'NSS Certificate', v.has_nss),
        row2('Sports Special Marks', v.sports_special_marks, 'Sports / Games Participated', v.sports_game),
      ])}

      <div class="preview-sec-head">6. PSTM (Tamil Medium) &amp; Exam Centre</div>
      ${table([row2('Claim PSTM Preference', v.claim_pstm, 'Ever Debarred', v.is_debarred), row1('Preferred Written Exam Centre', v.exam_centre_bottom || v.exam_centre_top)])}
      <div class="table-responsive mb-2"><table class="table table-bordered table-sm small mb-0">
        <thead class="table-light text-center"><tr><th>Class From</th><th>Class To</th><th>Year From</th><th>Year To</th><th>Competent Cert</th><th>Authority</th><th>Seal &amp; Sign</th><th>Institution Address</th></tr></thead>
        <tbody>${pstm.length ? pstm.map((r) => `<tr>${['classFrom', 'classTo', 'yearFrom', 'yearTo', 'issuedByCompetent', 'authorityDesignation', 'hasSealAndSign'].map((k) => `<td class="text-center">${esc(r[k] || '—')}</td>`).join('')}<td>${esc(r.institutionAddress || '—')}</td></tr>`).join('') : '<tr><td colspan="8" class="text-center text-secondary">No PSTM rows added</td></tr>'}</tbody>
      </table></div>

      <div class="preview-sec-head">7. Documents (from OTR), Fee &amp; Biometrics</div>
      <div class="table-responsive mb-2"><table class="table table-bordered table-sm small mb-0">
        <thead class="table-light"><tr><th class="text-center" style="width:45px;">#</th><th>Document</th><th class="text-center" style="width:140px;">Status</th></tr></thead>
        <tbody>${docs.map((d, i) => `<tr><td class="text-center">${i + 1}</td><td>${esc(d.label)}</td><td class="text-center">${d.ok ? '<span class="badge text-bg-success">On OTR</span>' : '<span class="badge text-bg-warning text-dark">Not on OTR</span>'}</td></tr>`).join('')}</tbody>
      </table></div>
      <div class="d-flex flex-wrap justify-content-between align-items-center bg-light border rounded-3 p-3 mt-2 gap-3">
        <div class="text-center"><div class="border bg-white rounded-2 p-1 mb-1 preview-thumb">${img(p && p.thumb, 'Thumb', 'w-100 h-100 object-fit-contain')}</div><div class="small fw-semibold">Left Thumb Impression</div></div>
        <div class="text-center"><div class="small text-secondary">Examination Fee</div><div class="fs-6 fw-bold text-primary">${esc(feeText)}</div><div class="small fw-semibold">Payment: <span class="${paid || fee.exempt ? 'text-success' : 'text-danger'}">${esc(payText)}</span></div></div>
        <div class="text-center"><div class="border bg-white rounded-2 p-1 mb-1 preview-sign">${img(p && p.signature, 'Signature', 'w-100 h-100 object-fit-contain')}</div><div class="small fw-semibold">Candidate Signature${a.submittedAt ? ` (${esc(fmtDate(a.submittedAt))})` : ''}</div></div>
      </div>`;
  }

  /* ------------------------------ payment receipt ----------------------- */
  function receipt(a, n, p) {
    const pay = a.payment, fee = a.fee || {};
    const name = p ? p.name : '';
    const head = `<div class="d-flex align-items-center gap-3 border-bottom border-3 border-gold pb-3 mb-3">
        <svg width="56" height="56" viewBox="0 0 64 64" aria-hidden="true"><circle cx="32" cy="32" r="30" fill="#fff" stroke="#c99a2e" stroke-width="2"/><path d="M19 47h26l-1.6-4H20.6zM21.4 42.4h21.2l-1.8-5H23.2zM24 36.8h16l-1.6-5.6h-12.8zM26.2 30.6h11.6l-1.2-5h-9.2zM28 25h8l-.9-4.6h-6.2zM29.6 19.8h4.8l-.8-4h-3.2z" fill="#0f2c59"/></svg>
        <div><div class="gov-title-ta small" lang="ta">தமிழ்நாடு அரசு பணியாளர் இணையத்தளம்</div><div class="gov-title-en small">Tamil Nadu Government Services Recruitment Portal</div>
        <div class="fw-bold text-navy">${fee.exempt ? 'Examination Fee — Exemption Record' : 'Examination Fee — Payment Receipt'}</div></div></div>`;
    const tr = (k, v) => `<tr><th class="bg-light w-40">${k}</th><td class="fw-semibold">${v}</td></tr>`;
    const rows = [
      tr('Application No.', `<span class="font-monospace">${esc(a.appNo)}</span>`),
      tr('Notification', n ? `${esc(n.title[0])}<div class="small text-secondary font-monospace">${esc(n.no)}</div>` : esc(a.notifId)),
      tr('Candidate Name', esc(name)),
      tr('OTR No.', `<span class="font-monospace">${esc(a.otrNo || (p && p.otrNo) || '')}</span>`),
    ];
    if (fee.exempt) rows.push(tr('Fee', `${inr(0)} — exempted${fee.why ? ` (${esc(fee.why[0])})` : ''}`), tr('Recorded on', esc(fmtDT(a.submittedAt))));
    else if (pay) rows.push(
      tr('Receipt No.', `<span class="font-monospace">${esc(pay.receiptNo || '—')}</span>`),
      tr('Amount Paid', `<span class="text-success fw-bold">${inr(pay.amount)}</span>`),
      tr('Payment Mode', esc(String(pay.mode || '').replace(/_/g, ' '))),
      tr('Transaction ID', `<span class="font-monospace text-primary">${esc(pay.txnId)}</span>`),
      tr('Bank Reference', `<span class="font-monospace">${esc(pay.bankRef || '—')}</span>`),
      tr('Date &amp; Time', esc(fmtDT(pay.paidAt))),
      tr('Status', `<span class="badge ${pay.status === 'SUCCESS' ? 'text-bg-success' : 'text-bg-danger'}">${esc(pay.status)}</span>`));
    else rows.push(tr('Payment', '<span class="badge text-bg-warning text-dark">Not paid yet</span>'));
    return `${head}<table class="table table-bordered table-sm small mb-2"><tbody>${rows.join('')}</tbody></table>
      <p class="small text-secondary mb-0">This is a computer-generated receipt and does not need a signature.</p>`;
  }

  return { otrValues, LOCKED, missingInOtr, documents, postName, sheet, receipt, COMMUNITY, dmy };
})();
