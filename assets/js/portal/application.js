/* =====================================================================
   TNGSRP — Online application form (application.html?n=<notification id>).

   1. Needs the OTR login of the Recruitment portal (jobs.html). Without
      it the candidate is sent back to jobs.html, which asks for the OTR
      number and returns here.
   2. Fields that come from the OTR profile (name, date of birth,
      community, address, SSLC / HSC, photo, signature ...) are filled
      automatically and locked: they are corrected in the OTR profile.
   3. The candidate fills the application fields of the 7 steps; "Save &
      Continue" checks the mandatory fields of the step and saves a draft.
   4. Preview → declaration → examination fee (Services.pay) → submitted;
      then My Applications (jobs.html#apps) with the preview and receipt.

   Depends on core.js (window.TN), application-view.js (window.AppView),
   shared/services.js and shared/otr-directory.js.
   Exposes window.AppForm (used only by the optional demo.js).
   ===================================================================== */
(() => {
  'use strict';
  const { $, $$, esc, inr, nowIso, fmtDT, sha256 } = TN;
  const qs = new URLSearchParams(location.search);
  const NID = qs.get('n') || '';
  const SECTION_NAMES = ['Personal Details', 'Community & Post Preference', 'Address & Contact', 'Educational Qualifications', 'Quotas & Special Marks', 'PSTM & Exam Centre', 'Preview & Payment'];
  const LAST = SECTION_NAMES.length - 1;
  const form = $('#TNGSRP-form');
  const el = (name) => form.elements[name];
  const val = (name) => (el(name) ? String(el(name).value || '').trim() : '');

  let n = null, cand = null, prof = null, app = null, fee = null, elig = null;
  const savedSteps = new Set();
  let currentStep = 0;
  let busy = false;

  /* ------------------------------ toast / alerts ------------------------ */
  let bsToast = null;
  function showToast(message, tone = 'primary') {
    const t = $('#toast-msg');
    t.className = `toast align-items-center border-0 text-bg-${tone}`;
    $('#toast-text').textContent = message;
    if (!bsToast) bsToast = new bootstrap.Toast(t, { delay: 3200 });
    bsToast.show();
  }
  function blockPage(icon, title, text, actions) {
    $('#app-blocked').innerHTML = `<div class="modern-card text-center py-5"><i class="bi ${icon} fs-1 text-secondary" aria-hidden="true"></i><h2 class="h5 mt-2 fw-bold">${esc(title)}</h2><p class="text-secondary small mx-auto u-mw-560">${text}</p><div class="d-flex flex-wrap justify-content-center gap-2">${actions}</div></div>`;
    $('#app-blocked').classList.remove('d-none');
    $$('.app-form-only').forEach((x) => x.classList.add('d-none'));
  }

  /* ------------------------------ field metadata ------------------------ */
  const hasHsc = () => Boolean(prof && prof.education.some((e) => e.level === 'HSC'));
  const yes = (name) => val(name) === 'YES';
  /** Mandatory application fields per step (the OTR fields are checked separately). */
  function requiredOf(step) {
    switch (step) {
      case 0: return ['exam_centre_top', 'name_changed', 'scout_award'];
      case 1: return ['post_pref_1'];
      case 2: return ['comm_police_station', 'perm_police_station'];
      case 3: return ['sslc_studied_tamil', 'sslc_mode', 'sslc_attempts', ...(hasHsc() ? ['hsc_mode', 'hsc_attempts'] : [])];
      case 4: return ['fire_training', 'criminal_case', 'wards_quota', 'sports_quota', 'has_nss', 'sports_special_marks', ...(yes('sports_special_marks') || yes('sports_quota') ? ['sports_game'] : [])];
      case 5: return ['claim_pstm', 'exam_centre_bottom', 'is_debarred'];
      default: return [];
    }
  }
  const ALWAYS_REQUIRED = [0, 1, 2, 3, 4, 5].flatMap(requiredOf).concat(['hsc_mode', 'hsc_attempts', 'sports_game']);
  const isLocked = (name) => AppView.LOCKED.includes(name);
  /** Application (editable) fields: every named form control that is not filled from OTR. */
  const editableNames = () => [...new Set(Array.from(form.elements).map((x) => x.name).filter((nm) => nm && !isLocked(nm) && !['exam_fee', 'payment_status', 'submitted_date'].includes(nm)))];

  /* ------------------------------ errors -------------------------------- */
  function markError(name, msg) {
    const x = el(name); if (!x) return;
    const box = x.closest('.field-block') || x.parentElement;
    x.classList.add('is-invalid');
    x.setAttribute('aria-invalid', 'true');
    let fb = box.querySelector('.app-err');
    if (!fb) { fb = document.createElement('div'); fb.className = 'invalid-feedback d-block app-err'; box.appendChild(fb); }
    fb.textContent = msg;
  }
  function clearError(x) {
    x.classList.remove('is-invalid');
    x.removeAttribute('aria-invalid');
    const box = x.closest('.field-block') || x.parentElement;
    const fb = box && box.querySelector('.app-err'); if (fb) fb.remove();
  }
  form.addEventListener('submit', (e) => e.preventDefault()); // steps are saved with their own buttons
  form.addEventListener('input', (e) => { if (e.target.name) clearError(e.target); });
  form.addEventListener('change', (e) => { if (e.target.name) clearError(e.target); });

  /** Problems in one step: [[fieldName | null, message]]. */
  function checkStep(step) {
    const out = [];
    requiredOf(step).forEach((nm) => { if (!val(nm)) out.push([nm, 'This field is required.']); });
    if (step === 1) {
      const prefs = ['post_pref_1', 'post_pref_2', 'post_pref_3'].map(val).filter(Boolean);
      if (new Set(prefs).size !== prefs.length) out.push(['post_pref_2', 'Each post can be chosen only once.']);
    }
    if (step === 2) ['comm_police_station', 'perm_police_station'].forEach((nm) => { const v = val(nm); if (v && (v.length < 3 || v.length > 100)) out.push([nm, 'Enter 3–100 characters.']); });
    if (step === 3) ['sslc_attempts', 'hsc_attempts'].forEach((nm) => { const v = val(nm); if (v && !/^\d$/.test(v)) out.push([nm, 'Enter a number from 0 to 9.']); });
    if (step === 5 && yes('claim_pstm')) {
      if (!prof.reservation.pstm) out.push(['claim_pstm', 'PSTM is not declared in your OTR profile. Add it in the OTR profile (Reservation) first, or choose NO.']);
      const rows = readPstmRows().filter((r) => Object.values(r).some(Boolean));
      if (!rows.length) out.push([null, 'Add at least one row to the Medium of Instruction (PSTM) table.']);
      else if (rows.some((r) => !r.classFrom || !r.classTo || !r.yearFrom || !r.yearTo || !r.institutionAddress)) out.push([null, 'Complete every PSTM row: classes, years and institution address.']);
    }
    if (step === 0 || step === 5) { const a = val('exam_centre_top'), b = val('exam_centre_bottom'); if (a && b && a !== b) out.push(['exam_centre_bottom', 'The exam centre must be the same in Step 1 and Step 6.']); }
    return out;
  }
  function showProblems(step, list) {
    list.filter(([nm]) => nm).forEach(([nm, msg]) => markError(nm, msg));
    const general = list.filter(([nm]) => !nm).map(([, m]) => m);
    if (general.length) showToast(general[0], 'danger');
    const first = list.find(([nm]) => nm);
    if (first) { const x = el(first[0]); x.scrollIntoView({ behavior: 'smooth', block: 'center' }); setTimeout(() => x.focus({ preventScroll: true }), 300); }
    showToast(`Step ${step + 1}: please complete ${list.length} required item${list.length > 1 ? 's' : ''}.`, 'danger');
  }

  /* ------------------------------ steps / progress ---------------------- */
  function updateProgressUI() {
    $('#saved-count-text').textContent = `${savedSteps.size} / ${SECTION_NAMES.length} Sections Saved`;
    $$('.step-tab').forEach((tab, idx) => {
      const num = tab.querySelector('.step-num');
      tab.classList.toggle('saved', savedSteps.has(idx));
      if (savedSteps.has(idx)) num.innerHTML = '<i class="bi bi-check-lg"></i>'; else num.textContent = idx + 1;
    });
    $$('.step-pane').forEach((pane, idx) => {
      const badge = pane.querySelector('.step-status-badge'); if (!badge) return;
      if (savedSteps.has(idx)) { badge.className = 'badge text-bg-success step-status-badge'; badge.innerHTML = '<i class="bi bi-check-circle me-1"></i>Saved'; }
      else { badge.className = 'badge text-bg-light border text-danger bg-warning step-status-badge fw-600'; badge.textContent = 'Unsaved'; }
    });
  }
  function goToStep(i) {
    if (i < 0 || i > LAST) return;
    currentStep = i;
    $$('.step-tab').forEach((tab, idx) => {
      const on = idx === i;
      tab.classList.toggle('active', on);
      tab.setAttribute('aria-selected', on ? 'true' : 'false');
      if (on) tab.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
    });
    $$('.step-pane').forEach((pane, idx) => pane.classList.toggle('active', idx === i));
    if (i === LAST) { renderDocumentsTable(); renderPreview(); }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  /* ------------------------------ OTR prefill & lock -------------------- */
  function ensureOption(select, value) {
    if (!value || [...select.options].some((o) => o.value === value)) return;
    select.add(new Option(value, value));
  }
  function lockOtrFields() {
    const v = AppView.otrValues(prof);
    AppView.LOCKED.forEach((nm) => {
      const x = el(nm); if (!x) return;
      if (x.tagName === 'SELECT') { ensureOption(x, v[nm]); x.value = v[nm] || ''; x.disabled = true; }
      else { x.value = v[nm] || ''; x.readOnly = true; }
      x.classList.add('otr-locked');
      x.title = 'From your OTR profile — update it in the OTR profile';
      const block = x.closest('.field-block');
      if (block) {
        block.classList.add('is-locked');
        const lbl = block.querySelector('.field-label');
        if (lbl && !lbl.querySelector('.lock-ic')) lbl.insertAdjacentHTML('afterbegin', '<i class="bi bi-lock-fill lock-ic" aria-hidden="true"></i> ');
        if (!v[nm] && !block.querySelector('.otr-missing')) block.insertAdjacentHTML('beforeend', '<div class="otr-missing">Not in your OTR profile</div>');
      }
    });
    $('#hero-user-id').textContent = prof.otrNo;
    $('#declaration-user-id').textContent = prof.otrNo;
    setMedia('photo', prof.photo);
    setMedia('thumb', prof.thumb);
    setMedia('sign', prof.signature);
    // required markers on the application fields
    ALWAYS_REQUIRED.forEach((nm) => {
      const x = el(nm); const lbl = x && x.closest('.field-block') && x.closest('.field-block').querySelector('.field-label');
      if (!lbl || lbl.querySelector('.req')) return;
      const ta = lbl.querySelector('.field-label-ta');
      if (ta) ta.insertAdjacentHTML('beforebegin', '<span class="req">*</span> '); else lbl.insertAdjacentHTML('beforeend', ' <span class="req">*</span>');
    });
    // HSC: only when it is in the OTR profile
    if (!hasHsc()) ['hsc_mode', 'hsc_attempts'].forEach((nm) => { const x = el(nm); if (x) { x.disabled = true; x.value = ''; } });
  }
  function setMedia(type, src) {
    const img = $(`#preview-${type}`), ph = $(`#placeholder-${type}`);
    if (src) { img.src = src; img.classList.remove('d-none'); ph.classList.add('d-none'); }
    else { img.removeAttribute('src'); img.classList.add('d-none'); ph.classList.remove('d-none'); }
  }

  /* ------------------------------ notification-driven options ----------- */
  function fillPostOptions() {
    const posts = n.posts || [];
    ['post_pref_1', 'post_pref_2', 'post_pref_3'].forEach((nm, i) => {
      const s = el(nm);
      s.innerHTML = '<option value="">-- Select --</option>' + posts.map((p) => `<option value="${esc(p[0])}">${esc(p[1].toUpperCase())}</option>`).join('');
      const block = s.closest('[class*="col-"]');
      if (block) block.classList.toggle('d-none', i >= posts.length);
    });
  }
  function fillCentreOptions() {
    ['exam_centre_top', 'exam_centre_bottom'].forEach((nm) => {
      const s = el(nm); if (!s || s.tagName !== 'SELECT') return;
      s.innerHTML = '<option value="">-- Select District --</option>' + TN.TN_DISTRICTS.map((d) => `<option value="${esc(d.toUpperCase())}">${esc(d.toUpperCase())}</option>`).join('');
    });
  }

  /* ------------------------------ PSTM rows ----------------------------- */
  function pstmRowMarkup(r = {}) {
    const o = (v, cur) => `<option value="${v}"${cur === v ? ' selected' : ''}>${v}</option>`;
    return `
      <td><input type="text" class="form-control form-control-sm text-center fw-semibold" data-k="classFrom" value="${esc(r.classFrom || '')}" placeholder="1" aria-label="Class from" /></td>
      <td><input type="text" class="form-control form-control-sm text-center fw-semibold" data-k="classTo" value="${esc(r.classTo || '')}" placeholder="5" aria-label="Class to" /></td>
      <td><input type="text" class="form-control form-control-sm text-center fw-semibold" data-k="yearFrom" value="${esc(r.yearFrom || '')}" placeholder="DD-MM-YYYY" aria-label="Year from" /></td>
      <td><input type="text" class="form-control form-control-sm text-center fw-semibold" data-k="yearTo" value="${esc(r.yearTo || '')}" placeholder="DD-MM-YYYY" aria-label="Year to" /></td>
      <td><select class="form-select form-select-sm fw-semibold" data-k="issuedByCompetent" aria-label="Certificate by competent authority">${o('Yes', r.issuedByCompetent || 'Yes')}${o('No', r.issuedByCompetent)}</select></td>
      <td><input type="text" class="form-control form-control-sm text-center fw-semibold" data-k="authorityDesignation" value="${esc(r.authorityDesignation || '')}" placeholder="Head Master" aria-label="Issuing authority designation" /></td>
      <td><select class="form-select form-select-sm fw-semibold" data-k="hasSealAndSign" aria-label="Signature, date and seal present">${o('Yes', r.hasSealAndSign || 'Yes')}${o('No', r.hasSealAndSign)}</select></td>
      <td><textarea class="form-control form-control-sm text-uppercase fw-semibold" rows="2" data-k="institutionAddress" aria-label="Institution address">${esc(r.institutionAddress || '')}</textarea></td>
      <td class="no-print text-center"><button type="button" class="btn btn-sm btn-outline-danger py-0 px-2" title="Remove row" data-rm-row><i class="bi bi-x-lg" aria-hidden="true"></i><span class="visually-hidden">Remove row</span></button></td>`;
  }
  function renderPstmRows(rows) {
    const tb = $('#pstm-tbody');
    tb.innerHTML = '';
    rows.forEach((r) => { const tr = document.createElement('tr'); tr.innerHTML = pstmRowMarkup(r); tb.appendChild(tr); });
  }
  const readPstmRows = () => $$('#pstm-tbody tr').map((tr) => Object.fromEntries($$('[data-k]', tr).map((x) => [x.dataset.k, x.value.trim()])));
  $('#btn-add-pstm-row').addEventListener('click', () => { const tr = document.createElement('tr'); tr.innerHTML = pstmRowMarkup(); $('#pstm-tbody').appendChild(tr); tr.querySelector('input').focus(); });
  $('#pstm-tbody').addEventListener('click', (e) => { const b = e.target.closest('[data-rm-row]'); if (b) b.closest('tr').remove(); });

  /* ------------------------------ documents (from OTR) ------------------ */
  function renderDocumentsTable() {
    $('#documents-tbody').innerHTML = AppView.documents(prof).map((d, i) => `<tr>
        <td class="text-center fw-semibold">${i + 1}</td><td class="small fw-medium">${esc(d.label)}</td>
        <td class="text-center">${d.ok ? '<span class="badge text-bg-success">On OTR</span>' : '<span class="badge text-bg-warning text-dark">Not on OTR</span>'}</td>
        <td class="no-print text-center small">${d.ok ? '<i class="bi bi-lock-fill text-secondary" aria-hidden="true"></i> From OTR' : '<a href="otr_updated/profile.html#tab-documents" target="_blank" rel="noopener">Add in OTR</a>'}</td></tr>`).join('');
  }

  /* ------------------------------ values / draft ------------------------ */
  const formValues = () => Object.fromEntries(editableNames().map((nm) => [nm, val(nm)]));
  function setValues(values) {
    Object.entries(values || {}).forEach(([nm, v]) => {
      const x = el(nm); if (!x || isLocked(nm) || x.disabled) return;
      if (x.tagName === 'SELECT') ensureOption(x, v);
      x.value = v;
    });
  }
  /** Re-reads the candidate and this application from the database (another tab may have saved meanwhile). */
  function sync() {
    const c = TN.current();
    if (!c) { location.replace(`jobs.html#apply/${encodeURIComponent(NID)}`); throw new Error('Logged out'); }
    cand = c;
    if (app) {
      const live = cand.applications.find((x) => x.appNo === app.appNo);
      if (live) app = live; else cand.applications.push(app);
    }
  }
  function ensureApp() {
    sync();
    if (!app) {
      const now = nowIso();
      app = { appNo: TN.nextAppNo(n), notifId: n.id, otrNo: cand.otrNo, status: 'DRAFT', form: {}, pstm: [], saved: [], prefs: [], centre1: '', fee: null, payment: null, otrSnapshot: null, createdAt: now, updatedAt: now };
      cand.applications.push(app);
      TN.addAudit(cand.otrNo, 'Application draft created', 'Application', `${app.appNo} · ${n.id}`);
    }
    return app;
  }
  function saveDraft() {
    const a = ensureApp();
    a.form = formValues();
    a.pstm = readPstmRows();
    a.saved = [...savedSteps];
    a.prefs = ['post_pref_1', 'post_pref_2', 'post_pref_3'].map(val).filter(Boolean);
    a.centre1 = val('exam_centre_top');
    a.updatedAt = nowIso();
    TN.persist();
  }

  /* ------------------------------ fee / eligibility --------------------- */
  function computeFee() {
    const q = TN.examFee(cand, n);
    fee = { base: q.base, payable: q.fee, exempt: q.exempt, why: q.why };
    el('exam_fee').value = fee.exempt ? `EXEMPTED${fee.why ? ` — ${fee.why[0].toUpperCase()}` : ''}` : `RS. ${fee.payable} /-`;
    el('payment_status').value = fee.exempt ? 'Not applicable (fee exempted)' : 'Pending payment';
    const label = fee.exempt ? 'Submit Application' : `Proceed to Payment (${inr(fee.payable)})`;
    $('#btn-open-payment').innerHTML = `<i class="bi bi-${fee.exempt ? 'send-check' : 'credit-card-2-front'} me-1"></i>${esc(label)}`;
    $('#btn-footer-pay').innerHTML = `<i class="bi bi-${fee.exempt ? 'send-check' : 'shield-lock'} me-1"></i>${fee.exempt ? 'Submit Application' : 'Proceed for Payment'}`;
  }
  function showIssues() {
    const missing = AppView.missingInOtr(prof);
    elig = TN.eligibility(cand, n);
    const box = $('#app-issues');
    const items = [];
    // if (missing.length) items.push(`<div class="fw-bold mb-1"><i class="bi bi-person-exclamation me-1"></i>Complete your OTR profile before you submit:</div><ul class="mb-2">${missing.map((m) => `<li>${esc(m.label)} — <a href="otr_updated/profile.html#tab-${m.tab}" target="_blank" rel="noopener">update in OTR</a></li>`).join('')}</ul>`);
    // if (!elig.ok) items.push(`<div class="fw-bold mb-1"><i class="bi bi-x-octagon me-1"></i>You are not eligible for this recruitment:</div><ul class="mb-0">${elig.failures.map((f) => `<li><strong>${esc(f.label[0])}:</strong> ${esc(f.d[0])}</li>`).join('')}</ul>`);
    box.innerHTML = items.join('');
    box.classList.toggle('d-none', !items.length);
    return !items.length;
  }

  /* ------------------------------ preview ------------------------------- */
  function draftView() {
    const a = { ...(app || { appNo: 'Not saved yet', notifId: n.id, status: 'DRAFT' }), form: formValues(), pstm: readPstmRows(), fee };
    return AppView.sheet(a, n, prof, { ...AppView.otrValues(prof), ...formValues(), exam_fee: val('exam_fee') });
  }
  function renderPreview() { $('#full-preview-container').innerHTML = draftView(); }
  function openFullPreview() {
    renderPreview();
    const wrap = $('#full-preview-wrapper');
    wrap.classList.remove('d-none');
    wrap.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
  $('#btn-toggle-preview').addEventListener('click', openFullPreview);
  $('#btn-footer-preview').addEventListener('click', openFullPreview);

  /* ------------------------------ submit & pay -------------------------- */
  async function submitApplication() {
    if (busy) return;
    for (let s = 0; s < LAST; s++) {
      const list = checkStep(s);
      if (list.length) { goToStep(s); setTimeout(() => showProblems(s, list), 350); return; }
    }
    if (!showIssues()) { $('#app-issues').scrollIntoView({ behavior: 'smooth', block: 'center' }); return showToast('This application cannot be submitted yet — see the message at the top.', 'danger'); }
    if (!$('#chk-declaration').checked) { $('#chk-declaration').focus(); return showToast('Please tick the declaration before you proceed.', 'danger'); }
    if ($('#full-preview-wrapper').classList.contains('d-none')) { openFullPreview(); return showToast('Please review the full application preview and tick the confirmation below it.', 'warning'); }
    if (!$('#chk-preview-verified').checked) { $('#chk-preview-verified').focus(); return showToast('Please confirm that you have checked the preview.', 'danger'); }

    busy = true;
    $$('#btn-open-payment, #btn-footer-pay').forEach((b) => (b.disabled = true));
    for (let s = 0; s <= LAST; s++) savedSteps.add(s);
    saveDraft();
    const a = ensureApp();
    computeFee();
    let payment = null;
    if (!fee.exempt) {
      try {
        const g = await Services.pay({ amount: fee.payable, purpose: `Examination fee — ${n.short ? n.short[0] : n.title[0]}`, reference: a.appNo,
          payer: { name: prof.name, id: prof.otrNo, mobile: prof.mobile, email: prof.email } });
        if (!g || g.status !== 'SUCCESS') throw new Error('The payment was not completed. No amount has been taken; please try again.');
        payment = { ...g, receiptNo: `EXF${String(Date.now()).slice(-9)}` };
      } catch (e) {
        busy = false;
        $$('#btn-open-payment, #btn-footer-pay').forEach((b) => (b.disabled = false));
        el('payment_status').value = 'Payment not completed';
        return showToast(e && e.message ? e.message : 'The payment was not completed.', 'danger');
      }
    }
    // the database may have changed in another tab while paying: work on the latest copy
    const draft = { ...a };
    sync();
    const live = app;
    if (live !== a) Object.assign(live, draft);
    const now = nowIso();
    Object.assign(live, { status: 'SUBMITTED', fee, payment, otrSnapshot: TN.otrProfile() || prof, declaration: true, submittedAt: now, updatedAt: now });
    live.hash = sha256(JSON.stringify({ appNo: live.appNo, notif: live.notifId, prefs: live.prefs, centre1: live.centre1, fee: live.fee, txn: live.payment && live.payment.txnId, at: live.submittedAt }));
    TN.addAudit(cand.otrNo, 'Application submitted', 'Application', `${live.appNo} · ${n.id}${payment ? ` · ${payment.txnId}` : ' · fee exempted'}`);
    TN.persist();
    const msg = `TNGSRP: Application ${live.appNo} for ${n.short ? n.short[0] : n.title[0]} submitted${payment ? `; fee ${inr(payment.amount)} paid (Txn ${payment.txnId})` : ''}. Track it in My Applications.`;
    TN.sendMsg('SMS', prof.mobile, msg);
    TN.sendMsg('EMAIL', prof.email, msg);
    sessionStorage.setItem('tn_flash', JSON.stringify({ appNo: live.appNo }));
    location.href = 'jobs.html#apps';
  }
  $('#btn-open-payment').addEventListener('click', submitApplication);
  $('#btn-footer-pay').addEventListener('click', submitApplication);

  /* ------------------------------ navigation ---------------------------- */
  $$('.step-tab').forEach((tab) => tab.addEventListener('click', () => goToStep(Number(tab.dataset.step))));
  $$('.btn-save-next').forEach((btn) => btn.addEventListener('click', () => {
    const step = Number(btn.dataset.currentStep);
    const list = checkStep(step);
    if (list.length) return showProblems(step, list);
    savedSteps.add(step);
    saveDraft();
    updateProgressUI();
    if (step < LAST) { showToast(`Saved "${SECTION_NAMES[step]}" — moving to ${SECTION_NAMES[step + 1]}`, 'success'); goToStep(step + 1); }
  }));
  $$('.btn-prev').forEach((btn) => btn.addEventListener('click', () => { const s = Number(btn.dataset.currentStep); if (s > 0) goToStep(s - 1); }));

  // the exam centre is asked in Step 1 and Step 6: keep both the same
  const syncCentre = (from, to) => el(from).addEventListener('change', () => { el(to).value = el(from).value; clearError(el(to)); });
  syncCentre('exam_centre_top', 'exam_centre_bottom');
  syncCentre('exam_centre_bottom', 'exam_centre_top');
  $('#chk-same-address').addEventListener('change', (e) => {
    if (!e.target.checked) return;
    el('perm_police_station').value = val('comm_police_station');
    clearError(el('perm_police_station'));
    showToast('Copied the communication police station to the permanent address.', 'info');
  });
  $('#chk-preview-verified').addEventListener('change', () => {});

  /* ------------------------------ user chip ----------------------------- */
  function renderUser() {
    $('#app-user').innerHTML = `${prof.photo ? `<img src="${esc(prof.photo)}" alt="" width="26" height="32" class="rounded object-fit-cover">` : '<i class="bi bi-person-circle fs-5"></i>'}
      <span class="lh-sm small"><span class="d-block fw-semibold">${esc(prof.name)}</span><span class="font-monospace text-white-50">${esc(prof.otrNo)}</span></span>
      <button type="button" class="btn btn-sm btn-outline-light" id="btn-logout"><i class="bi bi-box-arrow-right me-1" aria-hidden="true"></i>Logout</button>`;
    $('#btn-logout').addEventListener('click', () => { TN.logout(); location.href = 'jobs.html'; });
  }

  /* ------------------------------ init ---------------------------------- */
  function init() {
    TN.boot();
    n = TN.findNotif(NID);
    cand = TN.current();
    if (!n || n.status !== 'PUBLISHED') return blockPage('bi-search', 'Recruitment notification not found', 'This recruitment is not published. Choose an open recruitment from the Recruitments page.', '<a class="btn btn-primary" href="jobs.html#list"><i class="bi bi-arrow-left me-1"></i>Back to Recruitments</a>');
    if (!cand) { location.replace(`jobs.html#apply/${encodeURIComponent(NID)}`); return; }
    prof = TN.otrProfile();
    if (!prof) { TN.logout(); location.replace(`jobs.html#apply/${encodeURIComponent(NID)}`); return; }
    app = cand.applications.find((x) => x.notifId === n.id) || null;
    if (app && app.status !== 'DRAFT') { location.replace(`jobs.html#view/${encodeURIComponent(app.appNo)}`); return; }
    document.title = `Apply — ${n.title[0]} | TNGSRP`;
    $('#hero-notif').textContent = `${n.title[0]} · ${n.no}`;
    renderUser();
    if (!TN.isOpen(n)) {
      const upcoming = TN.jobStatus(n) === 'UPCOMING';
      return blockPage('bi-calendar-x', upcoming ? 'Online applications have not opened yet' : 'Online applications are closed', `The application window is ${esc(TN.fmtDate(n.start))} – ${esc(TN.fmtDate(n.end))}.`, '<a class="btn btn-primary" href="jobs.html#list"><i class="bi bi-arrow-left me-1"></i>Back to Recruitments</a>');
    }
    fillPostOptions();
    fillCentreOptions();
    lockOtrFields();
    renderPstmRows([{ classFrom: '1', classTo: '5' }, { classFrom: '6', classTo: '10' }]);
    if (app) {
      setValues(app.form);
      if (app.pstm && app.pstm.length) renderPstmRows(app.pstm);
      (app.saved || []).forEach((s) => savedSteps.add(s));
    }
    el('submitted_date').value = 'On submission';
    computeFee();
    showIssues();
    updateProgressUI();
    $('#chk-declaration').checked = false;
    goToStep(0);
    document.dispatchEvent(new CustomEvent('app:ready'));
  }

  /* Small API for optional tools (demo.js): fill the application fields of a step. */
  window.AppForm = {
    get notification() { return n; },
    get profile() { return prof; },
    editable: (step) => editableNames().filter((nm) => { const x = el(nm); return x && !x.disabled && x.closest(`.step-pane[data-step="${step}"]`); }),
    set(name, value) { const x = el(name); if (!x || isLocked(name) || x.disabled) return; if (x.tagName === 'SELECT') ensureOption(x, value); x.value = value; x.dispatchEvent(new Event('change', { bubbles: true })); clearError(x); },
    setPstmRows: renderPstmRows,
    posts: () => (n ? (n.posts || []).map((p) => p[0]) : []),
  };

  document.readyState === 'loading' ? document.addEventListener('DOMContentLoaded', init) : init();
})();
