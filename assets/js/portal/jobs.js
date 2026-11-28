/* =====================================================================
   TNGSRP — Recruitment portal (jobs.html).
   - Lists the PUBLISHED notifications (created in admin/admin.html).
   - Apply: asks for the OTR login (OTR number + password, OTR must be
     active), then opens the 7-step application form (application.html)
     with the OTR details filled in.
   - My Applications: status tracker, application preview, payment
     receipt and acknowledgement slip of every application.
   Depends on assets/js/portal/core.js (window.TN) and
   assets/js/portal/application-view.js (window.AppView).
   ===================================================================== */
(() => {
  'use strict';
  const { $, $$, esc, nowIso, fmtDate, fmtDT, maskMobile, inr, T, TP, bi, applyI18n, DEPTS, jobStatus, isOpen, daysTo,
    setVal, control, showErr, validateAll, enhance, disposeIn, mountCaptcha, openDoc, hideThen,
    barcode, qrSvg, current, toast, statusBadge, persist, findNotif, addAudit, appStatusBadge, statusTracker,
    APP_STATUS, TRACKER_INDEX, trackerState, sha256 } = TN;
  const pub = () => TN.NOTIFS; // live, PUBLISHED only

  /* ------------------------------ helpers ------------------------------- */
  const HELPLINE = '1800-599-1500';
  const OTR = 'otr_updated/';                     // OTR module (registration, profile, activation)
  const otrUrl = (page) => `${OTR}${page}.html`;
  const applyUrl = (id) => `application.html?n=${encodeURIComponent(id)}`;
  const go = (h) => { if (location.hash === `#${h}`) route(); else location.hash = h; };
  const appliedTo = (c, id) => c && c.applications.find((x) => x.notifId === id);
  const findApp = (c, appNo) => c && c.applications.find((x) => x.appNo === appNo);
  const postNm = (n, code) => { const p = (n.posts || []).find((x) => x[0] === code); return p ? T(p[1], p[2]) : code; };
  const emptyState = (icon, t, d, actions) => `<div class="card"><div class="card-body text-center py-5"><i class="bi ${icon} fs-1 text-secondary" aria-hidden="true"></i><h2 class="h5 mt-2">${bi(t[0], t[1])}</h2><p class="text-secondary small mx-auto u-mw-560">${d}</p><div class="d-flex flex-wrap justify-content-center gap-2">${actions}</div></div></div>`;
  const myAppsBtn = (cls = 'btn-outline-secondary') => `<a href="#apps" class="btn ${cls}"><i class="bi bi-folder-check" aria-hidden="true"></i> ${bi('My Applications', 'எனது விண்ணப்பங்கள்')}</a>`;
  const fv = (en, ta, v, cls = '') => `<div class="${cls}"><div class="f-lbl">${bi(en, ta)}</div><div class="f-val">${v}</div></div>`;
  const recordHash = (a) => sha256(JSON.stringify({ appNo: a.appNo, notif: a.notifId, prefs: a.prefs, centre1: a.centre1, fee: a.fee, txn: a.payment && a.payment.txnId, at: a.submittedAt }));
  /** OTR details of an application: the snapshot taken at submission, else the live OTR profile. */
  const otrOf = (a) => a.otrSnapshot || TN.otrProfile();

  const DEFAULT_SUB_DEPTS = {
    POLICE: [
      ['LAW_ORDER', 'Law & Order / Taluk Police', 'சட்டம் & ஒழுங்கு / தாலுகா காவல்'],
      ['ARMED_RESERVE', 'Armed Reserve (AR)', 'ஆயுதப்படை (AR)'],
      ['TN_SPECIAL_POLICE', 'Tamil Nadu Special Police (TSP)', 'தமிழ்நாடு சிறப்புக் காவல் படை (TSP)'],
      ['COASTAL_SECURITY', 'Coastal Security Group (CSG)', 'கடலோரப் பாதுகாப்புக் குழுமம் (CSG)'],
      ['TECHNICAL', 'Technical & Finger Print Wing', 'தொழில்நுட்பம் & கைரேகைப் பிரிவு'],
    ],
    FIRE: [
      ['FIRE_RESCUE', 'Fire & Rescue Services', 'தீயணைப்பு & மீட்புப் பணிகள்'],
    ],
    PRISON: [
      ['PRISON_CORRECTIONAL', 'Prisons & Correctional Services', 'சிறைத்துறை & சீர்திருத்தப் பணிகள்'],
    ],
  };

  function getSubDeptsFor(deptCode) {
    if (!deptCode) return [];
    const subMap = (TN.SUB_DEPTS && TN.SUB_DEPTS[deptCode]) || DEFAULT_SUB_DEPTS[deptCode] || [];
    const seen = new Map();
    subMap.forEach(([code, en, ta]) => seen.set(code, [code, en, ta || en]));

    // Also include any subDept codes present on live notifications for this department
    pub().forEach((n) => {
      if (!(n.dept || []).includes(deptCode) || !n.subDept) return;
      const list = Array.isArray(n.subDept) ? n.subDept : [n.subDept];
      list.forEach((sd) => {
        if (Array.isArray(sd) && sd[0] && !seen.has(sd[0])) seen.set(sd[0], [sd[0], sd[1] || sd[0], sd[2] || sd[1] || sd[0]]);
        else if (typeof sd === 'string' && sd && !seen.has(sd)) seen.set(sd, [sd, sd, sd]);
      });
    });
    return Array.from(seen.values());
  }

  function populateSubDeptSelect() {
    const sel = $('#fSubDept');
    if (!sel) return;
    const list = getSubDeptsFor(F.dept);
    if (!F.dept || !list.length) {
      sel.innerHTML = `<option value="" data-ta="-- துணைத் துறை --">-- Sub-Department --</option>`;
      sel.disabled = true;
      F.subDept = '';
      return;
    }
    sel.disabled = false;
    sel.innerHTML = `<option value="" data-ta="-- அனைத்து துணைத் துறைகள் --">-- All Sub-Departments --</option>` +
      list.map(([code, en, ta]) => `<option value="${esc(code)}" data-ta="${esc(ta)}"${F.subDept === code ? ' selected' : ''}>${esc(en)}</option>`).join('');
    applyI18n(sel);
  }

  /* ------------------------------ ACKNOWLEDGEMENT SLIP ------------------ */
  const EMBLEM = '<svg width="60" height="60" viewBox="0 0 64 64" aria-hidden="true"><circle cx="32" cy="32" r="30" fill="#fff" stroke="#c99a2e" stroke-width="2"/><path d="M19 47h26l-1.6-4H20.6zM21.4 42.4h21.2l-1.8-5H23.2zM24 36.8h16l-1.6-5.6h-12.8zM26.2 30.6h11.6l-1.2-5h-9.2zM28 25h8l-.9-4.6h-6.2zM29.6 19.8h4.8l-.8-4h-3.2z" fill="#0f2c59"/></svg>';
  const docHead = (en, ta, sub) => `<header class="doc-head"><div class="row1">${EMBLEM}<div class="names"><div class="ta" lang="ta">தமிழ்நாடு அரசு பணியாளர் இணையத்தளம்</div><div class="en">Tamil Nadu Government Services Recruitment Portal</div><div class="addr">Pantheon Road, Egmore, Chennai – 600 008 · ${HELPLINE}</div></div><span class="d-none d-sm-block u-w-60" aria-hidden="true"></span></div><div class="band">${bi(en, ta)}</div>${sub ? `<div class="sub">${sub}</div>` : ''}</header>`;
  const rows = (list, cls = '') => `<dl class="doc-rows ${cls}">${list.map(([en, ta, v]) => `<div><dt>${bi(en, ta)}</dt><dd>${v || '—'}</dd></div>`).join('')}</dl>`;
  function renderAck(id) {
    const c = current(), box = $('#ackBody'); disposeIn(box);
    const a = findApp(c, id), n = a && findNotif(a.notifId);
    if (!a || !n) { box.innerHTML = emptyState('bi-file-earmark-x', ['Acknowledgement not found', 'ஒப்புகைச் சீட்டு கிடைக்கவில்லை'], bi(`No application ${id} is linked to your OTR account.`, `${id} என்ற விண்ணப்பம் உங்கள் OTR கணக்குடன் இணைக்கப்படவில்லை.`), myAppsBtn('btn-primary')); return applyI18n(box); }
    if (a.status === 'DRAFT') { box.innerHTML = emptyState('bi-pencil-square', ['Application not yet submitted', 'விண்ணப்பம் இன்னும் சமர்ப்பிக்கப்படவில்லை'], bi(`Application ${a.appNo} is still a draft. The acknowledgement slip is generated after final submission.`, `விண்ணப்பம் ${a.appNo} இன்னும் வரைவு நிலையில் உள்ளது. இறுதிச் சமர்ப்பிப்புக்குப் பின் ஒப்புகைச் சீட்டு உருவாக்கப்படும்.`), `<a class="btn btn-primary" href="${applyUrl(a.notifId)}"><i class="bi bi-pencil-square" aria-hidden="true"></i> ${bi('Continue Draft', 'வரைவைத் தொடர்')}</a>`); return applyI18n(box); }
    const p = otrOf(a) || {}, pay = a.payment, fee = a.fee || {};
    const hash = a.hash || recordHash(a), qr = qrSvg(JSON.stringify({ appNo: a.appNo, otrNo: a.otrNo, hash: hash.slice(0, 32) }), 104, T('Verification QR code', 'சரிபார்ப்பு QR குறியீடு'));
    box.innerHTML = `<div class="no-print mb-3">
        <div class="d-flex flex-wrap justify-content-between gap-2">${myAppsBtn()}<div class="d-flex flex-wrap gap-2">
        <!--<button type="button" class="btn btn-outline-secondary" id="btnDownload"><i class="bi bi-download" aria-hidden="true"></i> ${bi('Download (.html)', 'பதிவிறக்கு (.html)')}</button>-->
        <button type="button" class="btn btn-primary" id="btnPrint"><i class="bi bi-printer" aria-hidden="true"></i> ${bi('Print / Save as PDF', 'அச்சிடு / PDF ஆகச் சேமி')}</button></div></div></div>
      <article class="doc-sheet" id="ackSheet" aria-label="${esc(T('Acknowledgement slip', 'ஒப்புகைச் சீட்டு'))}">
        ${docHead('Acknowledgement Slip — Online Application', 'ஒப்புகைச் சீட்டு — இணைய விண்ணப்பம்', `${bi(n.title[0], n.title[1])}<span class="d-block font-monospace small text-secondary">${bi('Notification No.', 'அறிவிப்பு எண்')} ${esc(n.no)}</span>`)}
        <section class="appno-box"><div class="min-w-0"><div class="small fw-semibold text-uppercase text-secondary">${bi('Application No.', 'விண்ணப்ப எண்')}</div><div class="appno-big" id="ackAppNo">${a.appNo}</div><div class="mt-2 overflow-hidden">${barcode(a.appNo)}</div>
            <p class="small mt-2 mb-0">${bi('Submitted on', 'சமர்ப்பித்த தேதி')}: <strong>${fmtDT(a.submittedAt)}</strong> · ${bi('Status', 'நிலை')}: <strong>${bi(...(APP_STATUS[a.status] || APP_STATUS.SUBMITTED)[0])}</strong></p></div>
          ${qr ? `<div class="qr-box" id="ackQr">${qr}<span class="cap">${bi('Scan to verify', 'சரிபார்க்க ஸ்கேன் செய்க')}</span></div>` : ''}</section>
        <h2 class="doc-h2">${bi('Candidate Particulars', 'விண்ணப்பதாரர் விவரங்கள்')}</h2>
        <div class="d-flex flex-column flex-sm-row gap-3"><div class="flex-grow-1 min-w-0">${rows([['OTR No.', 'OTR எண்', `<span class="font-monospace">${esc(a.otrNo)}</span>`], ['Name', 'பெயர்', esc(p.name)], ["Father's Name", 'தந்தை பெயர்', esc(p.fatherName)], ["Mother's Name", 'தாய் பெயர்', esc(p.motherName)], ['Date of Birth', 'பிறந்த தேதி', fmtDate(p.dob)], ['Gender', 'பாலினம்', esc(p.gender)], ['Community', 'சமூகம்', esc(p.community)], ['Mobile / Email', 'கைபேசி / மின்னஞ்சல்', `<span class="text-break">${esc(p.mobile)} / ${esc(p.email)}</span>`]])}</div>
          <div class="d-flex flex-row flex-sm-column align-items-center justify-content-center gap-3 flex-shrink-0"><div><div class="img-box u-box-photo">${p.photo ? `<img src="${p.photo}" alt="${esc(T('Candidate photograph', 'விண்ணப்பதாரர் புகைப்படம்'))}">` : ''}</div><div class="img-cap">${bi('Photograph', 'புகைப்படம்')}</div></div><div><div class="img-box u-box-sign">${p.signature ? `<img src="${p.signature}" alt="${esc(T('Candidate signature', 'விண்ணப்பதாரர் கையொப்பம்'))}">` : ''}</div><div class="img-cap">${bi('Signature', 'கையொப்பம்')}</div></div></div></div>
        <h2 class="doc-h2">${bi('Preferences', 'விருப்பங்கள்')}</h2>
        <table class="doc-table"><caption class="visually-hidden">${esc(T('Post preferences', 'பதவி விருப்பங்கள்'))}</caption><thead><tr><th scope="col" class="u-w-5rem">${bi('Rank', 'வரிசை')}</th><th scope="col">${bi('Post', 'பதவி')}</th></tr></thead><tbody>${(a.prefs || []).map((code, i) => `<tr><td class="fw-bold">${i + 1}</td><td>${esc(postNm(n, code))} <span class="font-monospace small text-secondary">(${esc(code)})</span></td></tr>`).join('')}</tbody></table>
        <div class="mt-2">${rows([['Written Exam Centre', 'எழுத்துத் தேர்வு மையம்', esc(a.centre1 || '—')], ['PSTM claimed', 'தமிழ்வழி முன்னுரிமை', esc((a.form || {}).claim_pstm || '—')]], 'c2')}</div>
        <h2 class="doc-h2">${bi('Examination Fee', 'தேர்வுக் கட்டணம்')}</h2>
        ${rows([['Fee as notified', 'அறிவிக்கப்பட்ட கட்டணம்', inr(fee.base ?? n.fee)], ['Amount paid', 'செலுத்திய தொகை', fee.exempt ? bi('Exempted', 'விலக்கு') : inr(pay ? pay.amount : (fee.payable ?? n.fee))], ['Transaction ID', 'பரிவர்த்தனை எண்', `<span class="font-monospace">${pay ? esc(pay.txnId) : '—'}</span>`], ['Bank Reference', 'வங்கிக் குறிப்பு', `<span class="font-monospace">${pay ? esc(pay.bankRef || '—') : '—'}</span>`]], 'c2')}
        <footer class="mt-3 pt-2 border-top"><div class="hash-chip"><strong>${bi('Record hash (SHA-256)', 'பதிவு ஹாஷ் (SHA-256)')}:</strong> ${hash}</div>
          <ul class="doc-notes"><li>${bi('This is a computer-generated acknowledgement and does not require a signature. Keep it safely for all future correspondence.', 'இது கணினி உருவாக்கிய ஒப்புகைச் சீட்டு; கையொப்பம் தேவையில்லை. எதிர்காலத் தொடர்புகளுக்குப் பாதுகாப்பாக வைத்திருக்கவும்.')}</li><li>${bi('Admission is provisional and subject to verification of original certificates at the appropriate stage of recruitment.', 'அனுமதி தற்காலிகமானது; ஆட்சேர்ப்பின் உரிய நிலையில் அசல் சான்றிதழ்கள் சரிபார்ப்புக்கு உட்பட்டது.')}</li></ul>
          <p class="text-end small text-secondary mb-0">${bi('Generated on', 'உருவாக்கிய தேதி')} ${fmtDT(nowIso())}</p></footer>
      </article>`;
    applyI18n(box);
    $('#btnPrint').onclick = () => { addAudit(c.otrNo, 'Acknowledgement slip printed', 'Application', a.appNo); persist(); printView('#view-ack'); };
    // $('#btnDownload').onclick = () => downloadHtml($('#ackSheet'), `TNGSRP_Acknowledgement_${a.appNo}.html`, `TNGSRP Acknowledgement ${a.appNo}`, () => { addAudit(c.otrNo, 'Acknowledgement slip downloaded', 'Application', a.appNo); persist(); toast(T('Acknowledgement downloaded (.html) — open it in any browser to view or print.', 'ஒப்புகைச் சீட்டு பதிவிறக்கப்பட்டது (.html) — எந்த உலாவியிலும் திறந்து பார்க்கலாம் / அச்சிடலாம்.')); });
  }
  const printView = (sel) => { $(sel).classList.add('printing'); window.print(); setTimeout(() => $(sel).classList.remove('printing'), 500); };

  /* ------------------------------ APPLICATION PREVIEW / PAYMENT RECEIPT -- */
  function renderDoc(kind, id) {
    const c = current(), box = $('#docBody2'); disposeIn(box);
    const a = findApp(c, id), n = a && findNotif(a.notifId);
    if (!a) { box.innerHTML = emptyState('bi-file-earmark-x', ['Application not found', 'விண்ணப்பம் கிடைக்கவில்லை'], bi(`No application ${id} is linked to your OTR account.`, `${id} என்ற விண்ணப்பம் உங்கள் OTR கணக்குடன் இணைக்கப்படவில்லை.`), myAppsBtn('btn-primary')); return applyI18n(box); }
    const receipt = kind === 'receipt', p = otrOf(a);
    const title = receipt ? ['Payment Receipt', 'கட்டண ரசீது'] : ['Application Preview', 'விண்ணப்ப முன்னோட்டம்'];
    box.innerHTML = `<div class="no-print mb-3 d-flex flex-wrap justify-content-between gap-2">${myAppsBtn()}
        <div class="d-flex flex-wrap gap-2">
          ${receipt ? `<a class="btn btn-outline-primary" href="#view/${a.appNo}"><i class="bi bi-file-text" aria-hidden="true"></i> ${bi('Application Preview', 'விண்ணப்ப முன்னோட்டம்')}</a>` : a.status !== 'DRAFT' ? `<a class="btn btn-outline-primary" href="#receipt/${a.appNo}"><i class="bi bi-receipt" aria-hidden="true"></i> ${bi('Payment Receipt', 'கட்டண ரசீது')}</a>` : ''}
          ${a.status !== 'DRAFT' ? `<a class="btn btn-outline-primary" href="#ack/${a.appNo}"><i class="bi bi-file-earmark-text" aria-hidden="true"></i> ${bi('Acknowledgement', 'ஒப்புகைச் சீட்டு')}</a>` : ''}
          <button type="button" class="btn btn-outline-secondary" id="btnDocDownload"><i class="bi bi-download" aria-hidden="true"></i> ${bi('Download (.html)', 'பதிவிறக்கு (.html)')}</button>
          <button type="button" class="btn btn-primary" id="btnDocPrint"><i class="bi bi-printer" aria-hidden="true"></i> ${bi('Print / Save as PDF', 'அச்சிடு / PDF ஆகச் சேமி')}</button></div></div>
      <h1 class="h5 fw-bold text-navy no-print">${bi(title[0], title[1])} · <span class="font-monospace">${esc(a.appNo)}</span></h1>
      <article class="doc-sheet preview-sheet" id="docSheet">${receipt ? AppView.receipt(a, n, p) : AppView.sheet(a, n, p)}</article>`;
    applyI18n(box);
    $('#btnDocPrint').onclick = () => printView('#view-doc');
    $('#btnDocDownload').onclick = () => downloadHtml($('#docSheet'), `TNGSRP_${receipt ? 'Receipt' : 'Application'}_${a.appNo}.html`, `TNGSRP ${title[0]} ${a.appNo}`);
  }
  function downloadHtml(el, fileName, title, done) {
    let css = '';
    for (const sh of Array.from(document.styleSheets)) { try { for (const r of Array.from(sh.cssRules)) css += `${r.cssText}\n`; } catch { /* cross-origin / file:// sheet */ } }
    const clone = el.cloneNode(true); clone.querySelectorAll('.no-print, button').forEach((x) => x.remove());
    const html = `<!doctype html><html lang="${document.documentElement.lang || 'en'}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${esc(title)}</title><link href="${new URL('assets/vendor/bootstrap/css/bootstrap.min.css', location.href).href}" rel="stylesheet"><style>${css}</style><style>body{background:#fff;margin:0;padding:16px}</style></head><body>${clone.outerHTML}</body></html>`;
    const url = URL.createObjectURL(new Blob([html], { type: 'text/html;charset=utf-8' })), a = document.createElement('a');
    a.href = url; a.download = fileName; a.rel = 'noopener'; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 2000);
    done && done();
  }

  /* ------------------------------ MY APPLICATIONS (ApplicationsTab) ----- */
  function renderApps() {
    const c = current(), box = $('#appsBody'); disposeIn(box);
    const apps = c.applications.slice().sort((x, y) => (y.updatedAt || y.createdAt || '').localeCompare(x.updatedAt || x.createdAt || ''));
    // message after a submission on application.html
    let flash = null;
    try { flash = JSON.parse(sessionStorage.getItem('tn_flash') || 'null'); } catch { flash = null; }
    sessionStorage.removeItem('tn_flash');
    const head = `<div class="pf-head"><div><div class="eyebrow">${bi('Candidate dashboard', 'விண்ணப்பதாரர் பலகை')}</div><h1 id="h-apps">${bi('My Applications', 'எனது விண்ணப்பங்கள்')}</h1><p>${bi('Every application with its status, the full application you submitted and the payment receipt.', 'ஒவ்வொரு விண்ணப்பத்தின் நிலை, நீங்கள் சமர்ப்பித்த முழு விண்ணப்பம் மற்றும் கட்டண ரசீது.')}</p></div></div>
      ${flash ? `<div class="alert alert-success d-flex flex-wrap align-items-center gap-2" role="status"><i class="bi bi-check-circle-fill fs-4" aria-hidden="true"></i><div class="flex-grow-1"><div class="fw-semibold">${bi(`Application ${flash.appNo} submitted successfully.`, `விண்ணப்பம் ${flash.appNo} வெற்றிகரமாகச் சமர்ப்பிக்கப்பட்டது.`)}</div><div class="small">${bi('An SMS and e-mail confirmation have been sent. View your application and payment receipt below.', 'SMS மற்றும் மின்னஞ்சல் உறுதிப்படுத்தல் அனுப்பப்பட்டது. உங்கள் விண்ணப்பம் மற்றும் கட்டண ரசீதைக் கீழே காணலாம்.')}</div></div><a class="btn btn-sm btn-success" href="#receipt/${esc(flash.appNo)}"><i class="bi bi-receipt" aria-hidden="true"></i> ${bi('Payment Receipt', 'கட்டண ரசீது')}</a></div>` : ''}`;
    if (!apps.length) { box.innerHTML = head + emptyState('bi-file-earmark-text', ['You have not applied for any recruitment yet', 'நீங்கள் இதுவரை எந்த ஆட்சேர்ப்புக்கும் விண்ணப்பிக்கவில்லை'], bi('Open recruitments are listed on the Recruitments page.', 'திறந்த ஆட்சேர்ப்புகள் ஆட்சேர்ப்புப் பக்கத்தில் உள்ளன.'), `<a class="btn btn-primary" href="#list"><i class="bi bi-search" aria-hidden="true"></i> ${bi('Browse Open Recruitments', 'திறந்த ஆட்சேர்ப்புகளைக் காண்க')}</a>`); return applyI18n(box); }
    box.innerHTML = head + `<div class="d-grid gap-3">${apps.map((a) => {
      const n = findNotif(a.notifId), draftOpen = a.status === 'DRAFT' && n && isOpen(n), fee = a.fee || {};
      return `<section class="card sec-card${flash && flash.appNo === a.appNo ? ' border-success' : ''}" data-app="${a.appNo}" aria-labelledby="ah-${a.appNo}"><div class="sec-h"><span class="ic"><i class="bi bi-file-earmark-text" aria-hidden="true"></i></span><div class="min-w-0"><h2 id="ah-${a.appNo}">${n ? bi(n.title[0], n.title[1]) : esc(a.notifId)}</h2><span class="sub">${bi('Application No.', 'விண்ணப்ப எண்')} <span class="font-monospace fw-semibold">${a.appNo}</span>${n ? ` · <span class="font-monospace">${esc(n.no)}</span>` : ''}</span></div><div class="acts">${appStatusBadge(a.status)}</div></div>
        <div class="sec-b"><div class="field-grid c4 flush mb-3">${fv(a.submittedAt ? 'Submitted on' : 'Draft created', a.submittedAt ? 'சமர்ப்பித்த தேதி' : 'வரைவு உருவாக்கம்', fmtDT(a.submittedAt || a.createdAt))}${fv('Exam Fee', 'தேர்வுக் கட்டணம்', fee.exempt ? bi('Exempted', 'விலக்கு') : a.payment ? `${inr(a.payment.amount)} ${bi('paid', 'செலுத்தப்பட்டது')}` : `${inr(fee.payable ?? (n ? n.fee : 0))} ${bi('(not paid)', '(செலுத்தப்படவில்லை)')}`)}${fv('Transaction ID', 'பரிவர்த்தனை எண்', `<span class="font-monospace">${a.payment ? esc(a.payment.txnId) : '—'}</span>`)}${fv('Last updated', 'கடைசிப் புதுப்பிப்பு', fmtDT(a.updatedAt || a.createdAt))}</div>
          ${statusTracker(a.status)}
          ${n && n.status === 'WITHDRAWN' ? `<div class="alert alert-danger small mt-3 mb-0">${bi('This notification was withdrawn by the Board — the application stands cancelled and any fee paid will be refunded.', 'இந்த அறிவிப்பு வாரியத்தால் திரும்பப் பெறப்பட்டது — விண்ணப்பம் ரத்தாகிறது; செலுத்திய கட்டணம் திருப்பி வழங்கப்படும்.')}</div>` : ''}
          ${a.status === 'DRAFT' && !draftOpen ? `<div class="alert alert-warning small mt-3 mb-0">${bi('This draft was not submitted before the closing date.', 'இந்த வரைவு கடைசித் தேதிக்கு முன் சமர்ப்பிக்கப்படவில்லை.')}</div>` : ''}
          ${a.hash ? `<div class="hash-chip mt-3 small">${bi('Record hash', 'பதிவு ஹாஷ்')}: ${a.hash.slice(0, 24)}…</div>` : ''}</div>
        <div class="card-footer d-flex flex-wrap gap-2">
          ${draftOpen ? `<a class="btn btn-primary" href="${applyUrl(a.notifId)}" data-continue="${a.appNo}"><i class="bi bi-pencil-square" aria-hidden="true"></i> ${bi('Continue Draft', 'வரைவைத் தொடர்')}</a>` : ''}
          <a class="btn ${a.status === 'DRAFT' ? 'btn-outline-primary' : 'btn-primary'}" href="#view/${a.appNo}"><i class="bi bi-file-text" aria-hidden="true"></i> ${bi('View Application', 'விண்ணப்பத்தைக் காண்')}</a>
          ${a.status !== 'DRAFT' ? `<a class="btn btn-outline-primary" href="#receipt/${a.appNo}"><i class="bi bi-receipt" aria-hidden="true"></i> ${bi('Payment Receipt', 'கட்டண ரசீது')}</a>
          <a class="btn btn-outline-primary" href="#ack/${a.appNo}" data-ack="${a.appNo}"><i class="bi bi-file-earmark-text" aria-hidden="true"></i> ${bi('Acknowledgement', 'ஒப்புகைச் சீட்டு')}</a>` : ''}</div></section>`;
    }).join('')}</div>`;
    applyI18n(box);
  }

  /* ------------------------------ filters state ------------------------- */
  const F = { q: '', status: 'ALL', dept: '', subDept: '', sort: 'closing', open: new Set() };
  function hl(text) {
    const s = esc(text); if (!F.q) return s;
    const q = F.q.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); if (!q) return s;
    return s.replace(new RegExp(`(${q})`, 'gi'), '<mark class="hl">$1</mark>');
  }
  function matches(n) {
    if (F.status !== 'ALL' && jobStatus(n) !== F.status) return false;
    if (F.dept && !(n.dept || []).includes(F.dept)) return false;
    if (F.subDept) {
      const subs = Array.isArray(n.subDept)
        ? n.subDept.map((x) => (Array.isArray(x) ? x[0] : x))
        : (n.subDept ? [n.subDept] : []);
      if (!subs.includes(F.subDept)) return false;
    }
    if (F.q.trim()) {
      const hay = [n.title[0], n.title[1], n.no, ...(n.posts || []).flatMap((p) => [p[1], p[2]]), ...(n.dept || []).flatMap((d) => DEPTS[d] || [d])].join(' ').toLowerCase();
      if (!F.q.trim().toLowerCase().split(/\s+/).every((w) => hay.includes(w))) return false;
    }
    return true;
  }
  const SORTS = {
    closing: (a, b) => { const r = { OPEN: 0, UPCOMING: 1, CLOSED: 2 }, sa = jobStatus(a), sb = jobStatus(b); if (sa !== sb) return r[sa] - r[sb]; if (sa === 'OPEN') return a.end.localeCompare(b.end); if (sa === 'UPCOMING') return a.start.localeCompare(b.start); return b.end.localeCompare(a.end); },
    opening: (a, b) => b.start.localeCompare(a.start),
    no: (a, b) => a.no.localeCompare(b.no),
  };

  /* ------------------------------ list ---------------------------------- */
  function closeCell(n) {
    const st = jobStatus(n);
    if (st === 'OPEN') { const d = daysTo(n.end); const cls = d <= 3 ? 'days-red' : d <= 7 ? 'days-amber' : 'days-green'; return `<div class="fw-semibold">${fmtDate(n.end)}</div><span class="days-chip ${cls}">${d <= 0 ? bi('Closes today', 'இன்று கடைசி') : bi(`${d} day${d > 1 ? 's' : ''} left`, `${d} நாள் உள்ளது`)}</span>`; }
    if (st === 'UPCOMING') return `<div class="fw-semibold">${fmtDate(n.end)}</div><span class="days-chip days-blue">${bi(`Opens ${fmtDate(n.start)}`, `${fmtDate(n.start)} திறப்பு`)}</span>`;
    return `<div class="text-secondary">${fmtDate(n.end)}</div><span class="days-chip days-grey">${bi('Closed', 'முடிந்தது')}</span>`;
  }
  function docCell(n) {
    if (!n.notificationDoc) return `<span class="text-secondary small">—</span>`;
    return `<button type="button" class="btn btn-sm btn-outline-primary text-nowrap" data-notif-doc="${n.id}" title="${esc(n.notificationDoc.name || 'Notification PDF')}">
      <i class="bi bi-file-earmark-pdf text-danger" aria-hidden="true"></i> ${bi('PDF', 'PDF')}
    </button>`;
  }
  function feeCell(n) {
    return Number(n.fee) === 0 ? `<span class="badge text-bg-success">${bi('Free', 'இலவசம்')}</span>` : `<span class="fw-semibold">${inr(n.fee)}</span>`;
  }
  function statusCell(n, c) {
    const st = jobStatus(n), a = appliedTo(c, n.id);
    let h = st === 'OPEN' ? `<span class="badge text-bg-success">${bi('Active', 'செயலில்')}</span>` : st === 'UPCOMING' ? `<span class="badge text-bg-info">${bi('Upcoming', 'வரவிருக்கிறது')}</span>` : `<span class="badge text-bg-secondary">${bi('Closed', 'முடிந்தது')}</span>`;
    if (a) h += a.status === 'DRAFT' ? ` <span class="badge text-bg-warning">${bi('Draft', 'வரைவு')}</span>` : ` <span class="badge text-bg-primary">${bi('Applied', 'விண்ணப்பித்தது')}</span>`;
    return h;
  }
  function actionCell(n, c) {
    const st = jobStatus(n), a = appliedTo(c, n.id), open = F.open.has(n.id);
    const det = `<button type="button" class="btn btn-sm btn-outline-secondary" data-toggle="${n.id}" aria-expanded="${open}" aria-controls="d-${n.id}" title="${esc(T('Details', 'விவரம்'))}"><i class="bi ${open ? 'bi-chevron-up' : 'bi-chevron-down'}"></i><span class="visually-hidden">${esc(T('Details', 'விவரம்'))}</span></button>`;
    const main = a ? (a.status === 'DRAFT' && st === 'OPEN' ? `<button type="button" class="btn btn-sm btn-primary" data-apply="${n.id}">${bi('Continue', 'தொடர்')}</button>` : `<a class="btn btn-sm btn-outline-primary" href="#view/${a.appNo}">${bi('View', 'காண்')}</a>`)
      : st === 'OPEN' ? `<button type="button" class="btn btn-sm btn-primary" data-apply="${n.id}">${bi('Apply', 'விண்ணப்பி')}</button>` : `<button type="button" class="btn btn-sm btn-outline-secondary" disabled>${st === 'UPCOMING' ? bi('Soon', 'விரைவில்') : bi('Closed', 'முடிந்தது')}</button>`;
    return `<div class="d-flex gap-1 justify-content-end">${main}${det}</div>`;
  }
  function detailRow(n) {
    const posts = n.posts || [];
    return `<tr class="job-detail" id="d-${n.id}"><td colspan="6"><div class="row g-3">
      <div class="col-md-6">
        <div class="section-title">${bi('Posts Available', 'உள்ள பதவிகள்')} (${posts.length})</div>
        ${posts.length
          ? `<ul class="mb-1 ps-3">${posts.map((p) => `<li><strong>${hl(TP([p[1], p[2]]))}</strong> <span class="badge text-bg-light border font-monospace text-navy">${esc(p[0])}</span></li>`).join('')}</ul>`
          : `<p class="small text-secondary mb-0">${bi('No posts listed.', 'பதவிகள் பட்டியலிடப்படவில்லை.')}</p>`}
        ${n.brochure ? `<div class="small text-secondary mt-2">${bi(n.brochure[0], n.brochure[1])}</div>` : ''}
      </div>
      <div class="col-md-6">
        <div class="section-title">${bi('Key details', 'முக்கிய விவரங்கள்')}</div>
        <div>${bi('Application window', 'விண்ணப்பக் காலம்')}: <strong>${fmtDate(n.start)} – ${fmtDate(n.end)}</strong></div>
        ${n.examDate ? `<div>${bi('Written exam (tentative)', 'எழுத்துத் தேர்வு (உத்தேசம்)')}: <strong>${fmtDate(n.examDate)}</strong></div>` : ''}
        <div>${bi('Examination Fee', 'தேர்வுக் கட்டணம்')}: <strong>${Number(n.fee) === 0 ? bi('Free / Exempted', 'இலவசம் / விலக்கு') : inr(n.fee)}</strong></div>
        ${n.notificationDoc ? `<div class="mt-2"><button type="button" class="btn btn-sm btn-outline-primary" data-notif-doc="${n.id}"><i class="bi bi-file-earmark-pdf text-danger me-1"></i>${esc(n.notificationDoc.name || T('View Notification PDF', 'அறிவிப்பு PDF காண்க'))}</button></div>` : ''}
      </div>
    </div></td></tr>`;
  }
  function renderNews() {
    const box = $('#newsStrip'); if (!box) return;
    const it = (TN.db.news || []).find((x) => { const n = findNotif(x.notifId); return !n || n.status !== 'DRAFT'; });
    box.classList.toggle('d-none', !it);
    box.innerHTML = it ? `<span class="badge text-bg-warning">${bi('NEW', 'புதிது')}</span><span class="txt" title="${esc(TP(it.text))}">${bi(it.text[0], it.text[1])}</span><span class="text-secondary small ms-auto text-nowrap">${fmtDate(it.at)}</span>` : '';
    applyI18n(box);
  }
  function renderList() {
    const c = current(), list = pub(), all = list.filter(matches).sort(SORTS[F.sort] || SORTS.closing);
    const counts = { ALL: list.length, OPEN: 0, UPCOMING: 0, CLOSED: 0 }; list.forEach((n) => counts[jobStatus(n)]++);
    $$('#fStatus [data-status]').forEach((b) => { b.classList.toggle('active', b.dataset.status === F.status); b.setAttribute('aria-pressed', b.dataset.status === F.status); $('.cnt', b).textContent = counts[b.dataset.status]; });
    $('#resultCount').textContent = `${all.length} / ${list.length}`;
    const eligWrap = $('#eligWrap');
    if (eligWrap) eligWrap.classList.add('d-none');

    const row = (n) => `<tr class="job" data-id="${n.id}">
        <td class="text-nowrap">${closeCell(n)}</td>
        <td class="c-title min-w-0"><span class="job-title" title="${esc(TP(n.title))}">${hl(TP(n.title))}</span><span class="job-sub"><span class="font-monospace">${hl(n.no)}</span> · ${(n.dept || []).map((d) => hl(TP(DEPTS[d] || [d, d]))).join(', ')} · ${(n.posts || []).length} ${bi((n.posts || []).length > 1 ? 'posts' : 'post', 'பதவி')}</span></td>
        <td class="c-hide-sm text-center">${docCell(n)}</td>
        <td class="c-hide-sm text-end text-nowrap">${feeCell(n)}</td>
        <td class="text-nowrap">${statusCell(n, c)}</td>
        <td class="text-end">${actionCell(n, c)}</td></tr>${F.open.has(n.id) ? detailRow(n) : ''}`;
    let html = '';
    if (!all.length) html = `<tr><td colspan="6" class="text-center text-secondary py-4"><i class="bi bi-search"></i> ${bi('No recruitments match your search / filters.', 'உங்கள் தேடல் / வடிகட்டிகளுக்குப் பொருந்தும் ஆட்சேர்ப்பு இல்லை.')} <button type="button" class="btn btn-link btn-sm p-0" data-clear>${bi('Clear filters', 'வடிகட்டிகளை அழி')}</button></td></tr>`;
    else if (F.sort === 'closing') {
      const G = [['OPEN', 'Active now — closing soonest first', 'தற்போது செயலில் உள்ளவை — விரைவில் முடிவது முதலில்'], ['UPCOMING', 'Opening soon', 'விரைவில் திறக்கப்படுபவை'], ['CLOSED', 'Closed', 'முடிந்தவை']];
      G.forEach(([st, en, ta]) => { const g = all.filter((n) => jobStatus(n) === st); if (g.length) html += `<tr class="grp"><td colspan="6">${bi(en, ta)} (${g.length})</td></tr>` + g.map(row).join(''); });
    } else html = all.map(row).join('');
    $('#jobsBody').innerHTML = html;
    applyI18n($('#jobsBody'));
    renderNews();
  }

  /* ------------------------------ profile panel ------------------------- */
  const miniTrack = (s) => { const r = TRACKER_INDEX[s] ?? 1, st = trackerState(s); return `<div class="trk-mini" aria-hidden="true">${Array.from({ length: 7 }, (_, i) => `<span class="${i < r || (i === r && st === 'ok') ? 'on' : i === r ? (st === 'warning' ? 'warn' : 'bad') : ''}"></span>`).join('')}</div>`; };
  function renderPanel() {
    const c = current(), box = $('#profilePanel');
    if (!c) {
      box.innerHTML = `<div class="card"><div class="card-header bg-navy-grad"><strong class="small"><i class="bi bi-person-circle"></i> ${bi('Candidate', 'விண்ணப்பதாரர்')}</strong></div><div class="card-body small">
        <p class="mb-2">${bi('Login with your One-Time Registration (OTR) to apply and to track your applications.', 'விண்ணப்பிக்கவும் உங்கள் விண்ணப்பங்களைக் கண்காணிக்கவும் OTR மூலம் உள்நுழையவும்.')}</p>
        <div class="d-grid gap-1"><button type="button" class="btn btn-primary btn-sm" data-login><i class="bi bi-box-arrow-in-right"></i> ${bi('Login with OTR', 'OTR மூலம் உள்நுழை')}</button><a class="btn btn-outline-primary btn-sm" href="${otrUrl('register')}"><i class="bi bi-person-plus"></i> ${bi('New? Register for OTR', 'புதியவரா? OTR பதிவு செய்க')}</a></div>
        <p class="text-secondary mt-2 mb-0 u-fs-07">${bi('No OTR number yet? Register to get your OTR number, then complete your OTR profile and pay the OTR fee to activate it.', 'OTR எண் இல்லையா? பதிவு செய்ததும் OTR எண் வழங்கப்படும்; பின்னர் OTR சுயவிவரத்தை நிறைவு செய்து கட்டணம் செலுத்தி அதைச் செயல்படுத்தவும்.')}</p></div></div>`;
      $('#myApps').innerHTML = '';
    } else {
      box.innerHTML = `<div class="card profile-card"><div class="card-header bg-navy-grad d-flex align-items-center"><strong class="small"><i class="bi bi-person-badge"></i> ${bi('My profile', 'எனது சுயவிவரம்')}</strong></div><div class="card-body small">
        <div class="d-flex gap-2">${c.docs?.photo?.dataUrl ? `<img class="photo" src="${c.docs.photo.dataUrl}" alt="">` : '<i class="bi bi-person-square fs-1 text-secondary"></i>'}
          <div class="min-w-0"><div class="fw-bold text-truncate">${esc(c.personal.fullName)}</div><div class="font-monospace">${c.otrNo}</div><div class="mt-1">${statusBadge(c)}</div><div class="text-secondary mt-1">${bi('Valid till', 'செல்லுபடி')} ${fmtDate(c.validUntil)}</div></div></div>
        <dl class="kv row mt-2 mb-0"><dt class="col-5">${bi('DOB', 'பி.தேதி')}</dt><dd class="col-7">${fmtDate(c.personal.dob)}</dd><dt class="col-5">${bi('Community', 'சமூகம்')}</dt><dd class="col-7">${esc(c.personal.community)}</dd><dt class="col-5">${bi('Mobile', 'கைபேசி')}</dt><dd class="col-7">${maskMobile(c.contact.mobile)}</dd></dl>
        <div class="d-flex gap-1 mt-2"><a class="btn btn-sm btn-outline-primary flex-fill" href="${otrUrl('profile')}"><i class="bi bi-person-lines-fill"></i> ${bi('OTR profile', 'OTR சுயவிவரம்')}</a></div></div></div>`;
      const apps = c.applications.slice().sort((a, b) => (b.updatedAt || b.createdAt || '').localeCompare(a.updatedAt || a.createdAt || ''));
      $('#myApps').innerHTML = `<div class="card"><div class="card-header d-flex align-items-center"><strong class="small"><i class="bi bi-folder-check"></i> ${bi('My applications', 'எனது விண்ணப்பங்கள்')}</strong><span class="badge text-bg-primary ms-auto">${apps.length}</span></div><div class="card-body d-grid gap-1 p-2">
        ${apps.length ? apps.map((a) => { const n = findNotif(a.notifId); return `<a class="app-item text-decoration-none d-block" href="${a.status === 'DRAFT' && n && isOpen(n) ? applyUrl(a.notifId) : `#view/${a.appNo}`}" data-appitem="${a.appNo}"><div class="d-flex justify-content-between gap-1"><span class="font-monospace small fw-semibold">${a.appNo}</span>${appStatusBadge(a.status)}</div><div class="small text-truncate text-body">${esc(n ? TP(n.short || n.title) : a.notifId)}</div>${miniTrack(a.status)}<div class="text-secondary u-fs-07">${fmtDT(a.submittedAt || a.updatedAt)} · ${a.status === 'DRAFT' ? bi('not submitted', 'சமர்ப்பிக்கப்படவில்லை') : a.payment ? inr(a.payment.amount) : bi('Fee exempted', 'கட்டண விலக்கு')}</div></a>`; }).join('') + `<a class="btn btn-sm btn-link" href="#apps">${bi('View all with status tracker', 'நிலைக் கண்காணிப்புடன் அனைத்தையும் காண்')} <i class="bi bi-arrow-right"></i></a>` : `<div class="small text-secondary p-1">${bi('You have not applied for any recruitment yet.', 'இன்னும் எந்த ஆட்சேர்ப்புக்கும் விண்ணப்பிக்கவில்லை.')}</div>`}
      </div></div>`;
    }
    applyI18n(box); applyI18n($('#myApps'));
  }

  /* ------------------------------ login modal --------------------------- */
  let loginModal, pendingAfterLogin = null;
  function openLogin(reason, after) {
    pendingAfterLogin = after || null;
    $('#jlReason').classList.toggle('d-none', !reason); $('#jlReason').innerHTML = reason ? `<i class="bi bi-info-circle"></i> ${esc(reason)}` : '';
    $('#loginError').classList.add('d-none');
    $('.fld[data-field="loginCaptcha"]')._refresh();
    loginModal.show(); setTimeout(() => $('#loginId').focus(), 350);
  }
  function initLogin() {
    loginModal = new bootstrap.Modal('#loginModal');
    $('#loginForm').addEventListener('submit', (e) => {
      e.preventDefault();
      const errs = validateAll($('#loginForm')); if (errs.length) { control(errs[0].fld).focus(); return; }
      const r = TN.tryLogin($('#loginId').value, $('#loginPassword').value);
      if (r.err) {
        $('#loginError').innerHTML = `${esc(TP(r.err))}${r.inactive ? ` <a class="alert-link" href="${otrUrl('index')}">${esc(T('Go to the OTR portal', 'OTR தளத்திற்குச் செல்'))} <i class="bi bi-box-arrow-up-right" aria-hidden="true"></i></a>` : ''}`;
        $('#loginError').classList.remove('d-none'); $('.fld[data-field="loginCaptcha"]')._refresh(); return;
      }
      $('#loginForm').reset(); $$('#loginForm .fld').forEach((f) => { delete f.dataset.touched; showErr(f, null); });
      const nxt = pendingAfterLogin; pendingAfterLogin = null;
      hideThen('#loginModal', () => { toast(T(`Welcome, ${r.cand.personal.fullName}`, `வரவேற்கிறோம், ${r.cand.personal.fullName}`)); TN.renderHeaderUser(); renderPanel(); if (nxt) go(nxt); else route(); });
    });
    document.addEventListener('click', (e) => { const b = e.target.closest('[data-pwtoggle]'); if (!b) return; const i = $(`#${b.dataset.pwtoggle}`); const show = i.type === 'password'; i.type = show ? 'text' : 'password'; b.innerHTML = `<i class="bi ${show ? 'bi-eye-slash' : 'bi-eye'}"></i>`; });
  }

  /* ------------------------------ router -------------------------------- */
  function showView(id) { $$('.view').forEach((v) => v.classList.add('d-none')); $(`#view-${id}`).classList.remove('d-none'); $$('#mainNav .nav-link[data-nav]').forEach((a) => a.classList.toggle('active', a.dataset.nav === (['apps', 'doc', 'ack'].includes(id) ? 'apps' : 'list'))); }
  function route() {
    $$('.popover').forEach((p) => p.remove());
    const [view, id] = (location.hash.replace(/^#/, '') || 'list').split('/');
    const c = current(); renderPanel();
    if (view === 'apply') {
      // Apply = OTR login (if needed), then the 7-step application form on application.html
      const n = findNotif(id); if (!n || n.status !== 'PUBLISHED') return go('list');
      if (!c) { history.replaceState(null, '', '#list'); showView('list'); renderList(); return openLogin(T('Login with your OTR number to apply. Your OTR details are filled in the application automatically.', 'விண்ணப்பிக்க OTR எண் மூலம் உள்நுழையவும். உங்கள் OTR விவரங்கள் விண்ணப்பத்தில் தானாக நிரப்பப்படும்.'), `apply/${id}`); }
      location.href = applyUrl(id); return;
    }
    if (view === 'ack') { if (!c) { showView('list'); renderList(); return openLogin(T('Login with your OTR to view your application.', 'உங்கள் விண்ணப்பத்தைக் காண OTR மூலம் உள்நுழையவும்.'), `ack/${id}`); } renderAck(id); showView('ack'); window.scrollTo(0, 0); return; }
    if (view === 'view' || view === 'receipt') { if (!c) { showView('list'); renderList(); return openLogin(T('Login with your OTR to view your application.', 'உங்கள் விண்ணப்பத்தைக் காண OTR மூலம் உள்நுழையவும்.'), `${view}/${id}`); } renderDoc(view, id); showView('doc'); window.scrollTo(0, 0); return; }
    if (view === 'apps') { if (!c) { showView('list'); renderList(); return openLogin(T('Login with your OTR to see your applications.', 'உங்கள் விண்ணப்பங்களைக் காண OTR மூலம் உள்நுழையவும்.'), 'apps'); } renderApps(); showView('apps'); window.scrollTo(0, 0); return; }
    renderList(); showView('list');
  }
  window.addEventListener('hashchange', route);
  function onLang() {
    populateSubDeptSelect();
    route();
  }

  /* ------------------------------ init ---------------------------------- */
  function init() {
    TN.wireShell({
      renderGuest: () => `<button type="button" class="btn btn-sm btn-primary" data-login><i class="bi bi-box-arrow-in-right"></i> ${bi('Login with OTR', 'OTR மூலம் உள்நுழை')}</button><a href="${otrUrl('register')}" class="btn btn-sm btn-outline-primary"><i class="bi bi-person-plus"></i> ${bi('Register OTR', 'OTR பதிவு')}</a>`,
      onLogout: () => go('list'),
      onLangChange: onLang,
      onExternalChange: () => route(),
    });
    $$('[data-captcha]').forEach(mountCaptcha);
    enhance(document);
    initLogin();

    // toolbar
    let qt; $('#q').addEventListener('input', () => { clearTimeout(qt); qt = setTimeout(() => { F.q = $('#q').value; renderList(); }, 120); });
    $('#fStatus').addEventListener('click', (e) => { const b = e.target.closest('[data-status]'); if (!b) return; F.status = b.dataset.status; renderList(); });

    const deptEl = $('#fDept');
    if (deptEl) {
      deptEl.addEventListener('change', (e) => {
        F.dept = e.target.value;
        F.subDept = '';
        populateSubDeptSelect();
        renderList();
      });
    }

    const subDeptEl = $('#fSubDept');
    if (subDeptEl) {
      subDeptEl.addEventListener('change', (e) => {
        F.subDept = e.target.value;
        renderList();
      });
    }

    const sortEl = $('#fSort');
    if (sortEl) {
      sortEl.addEventListener('change', (e) => {
        F.sort = e.target.value;
        renderList();
      });
    }

    const clear = () => {
      Object.assign(F, { q: '', status: 'ALL', dept: '', subDept: '', sort: 'closing' });
      $('#q').value = '';
      if (deptEl) deptEl.value = '';
      populateSubDeptSelect();
      if (sortEl) sortEl.value = 'closing';
      renderList();
    };
    $('#btnClear').addEventListener('click', clear);

    document.addEventListener('click', (e) => {
      if (e.target.closest('[data-clear]')) clear();
      const t = e.target.closest('[data-toggle]'); if (t) { const id = t.dataset.toggle; F.open.has(id) ? F.open.delete(id) : F.open.add(id); renderList(); $(`[data-toggle="${id}"]`)?.focus({ preventScroll: true }); }
      const a = e.target.closest('[data-apply]'); if (a) go(`apply/${a.dataset.apply}`);
      const docBtn = e.target.closest('[data-notif-doc]');
      if (docBtn) {
        const n = findNotif(docBtn.dataset.notifDoc);
        if (n && n.notificationDoc) openDoc(n.notificationDoc, TP(n.short || n.title));
      }
      if (e.target.closest('[data-login]')) openLogin();
    });

    populateSubDeptSelect();
    applyI18n(document);
    route();
  }
  document.readyState === 'loading' ? document.addEventListener('DOMContentLoaded', init) : init();
  })();
