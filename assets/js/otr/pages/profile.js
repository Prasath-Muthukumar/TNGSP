/* Applicant profile: summary bar, nine tabs (Personal Details ... Payment Details).
   Every tab panel is built once, so work that is not saved stays in its form while the applicant moves between tabs.
   Sections and lists are edited and saved on their own by the form engine (Form); the custom cards are built here:
   contact, Aadhaar fetched details, special reservation summary, documents, preview and payment. */
(() => {
  "use strict";
  if (!window.Shell) return; // not signed in: on the way to the sign-in page
  const { $, fieldError, digitsOnly, resendTimer, toast } = UI;
  const S = Schema, esc = Form.esc;
  const reduce = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
  const dmy = (iso) => (iso ? new Date(iso).toLocaleDateString("en-GB").replace(/\//g, "-") : "");
  const dmyt = (iso) => (iso ? new Date(iso).toLocaleString("en-GB", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "");
  const ago = (iso) => {
    const m = Math.round((Date.now() - new Date(iso)) / 60000);
    if (m < 1) return "just now";
    if (m < 60) return `${m} min ago`;
    const h = Math.round(m / 60);
    return h < 24 ? `${h} h ago` : dmyt(iso);
  };
  const kv = (label, value, extra = "") => `<div class="kv__item${extra}"><dt>${esc(label)}</dt><dd>${value || '<span class="kv__empty">Not added</span>'}</dd></div>`;
  const STATUS = {
    complete: ["Complete", "ok", "bi-check-circle-fill"],
    incomplete: ["Incomplete", "warn", "bi-circle-half"],
    pending: ["Pending", "muted", "bi-circle"]
  };
  const statusTag = (st, text) => { const [t, k, i] = STATUS[st]; return `<span class="tag tag--${k}"><i class="bi ${i}" aria-hidden="true"></i>${esc(text || t)}</span>`; };

  // status of the two summary tabs
  function tabStatus(s, t, pct) {
    if (t.key === "preview") return s.review && !changedSinceReview(s) ? "complete" : s.review ? "incomplete" : "pending";
    if (t.key === "payment") return s.account.status === "ACTIVE" ? "complete" : "pending";
    return pct[t.key].status;
  }
  const changedSinceReview = (s) => Boolean(s.review && s.history.some((h) => h.id > s.review.seq && h.section));

  // ------------------------------------------------------------------ summary bar
  function renderSummary(s) {
    const a = s.account;
    const pct = S.completion(s);
    const o = pct.overall;
    const name = (s.sections.personal && s.sections.personal.fullName) || s.ekyc.name;
    const photo = s.docs["photos.photo"];
    const last = s.history.find((h) => h.section) || s.history[0];
    const done = S.TABS.filter((t) => !t.summary && pct[t.key].status === "complete").map((t) => t.title);
    const pending = S.TABS.filter((t) => !t.summary && pct[t.key].status !== "complete").map((t) => t.title);
    const active = a.status === "ACTIVE";
    $("psum").innerHTML = `
      <div class="psum__who">
        <div class="psum__avatar" aria-hidden="true">${photo && photo.thumb ? `<img src="${photo.thumb}" alt="" />` : esc(name.split(/\s+/).map((w) => w[0]).join("").slice(0, 2))}</div>
        <div class="psum__id">
          <h1 class="psum__name">${esc(name)}</h1>
          <p class="psum__meta"><span>OTR No <strong id="psumOtr">${esc(a.otrNo || "-")}</strong>
            <button type="button" class="psum__copy" data-copy-otr aria-label="Copy the OTR number" title="Copy"><i class="bi bi-copy" aria-hidden="true"></i></button></span>
           <!-- <span>File ref. <strong>${esc(a.fileRef)}</strong></span>-->
            <span class="status-chip ${active ? "status-chip--active" : "status-chip--inactive"}">${active ? "Active" : "Inactive"}</span></p>
        </div>
      </div>
      <div class="psum__progress">
        <div class="psum__pct"><strong>${o.pct}%</strong><span>profile complete</span></div>
        <div class="progress progress--lg" role="progressbar" aria-label="Profile completion" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${o.pct}"><span class="progress__bar" style="width:${o.pct}%"></span></div>
        <div class="psum__counts">
          <span title="${esc(done.join(", ") || "None yet")}"><i class="bi bi-check-circle-fill" aria-hidden="true"></i>${o.completed} completed</span>
          <span title="${esc(pending.join(", ") || "None")}"><i class="bi bi-hourglass-split" aria-hidden="true"></i>${o.pending} pending</span>
        </div>
      </div>
      <dl class="psum__facts">
        <div><dt>Last saved</dt><dd>${last ? esc(ago(last.ts)) : "Not yet"}</dd></div>
        <div><dt>Profile status</dt><dd>${o.pct >= 100 ? "Complete" : o.pct ? "In progress" : "Not started"}</dd></div>
        <div><dt>Valid until</dt><dd>${active ? esc(dmy(a.validUntil)) : "After activation"}</dd></div>
      </dl>
      ${active ? "" : '<button type="button" class="btn btn--gold psum__act" data-activate><i class="bi bi-lightning-charge-fill" aria-hidden="true"></i>Activate OTR</button>'}`;
  }
  $("psum").addEventListener("click", async (e) => {
    if (e.target.closest("[data-activate]")) return select("payment", true);
    const b = e.target.closest("[data-copy-otr]");
    if (!b) return;
    try { await navigator.clipboard.writeText($("psumOtr").textContent); toast("OTR number copied"); } catch { toast("Select the number to copy it"); }
  });

  // ------------------------------------------------------------------ tabs
  const tabsEl = $("ptabs");
  const panelsEl = $("panels");
  const panels = {};
  let current = null;
  tabsEl.innerHTML = S.TABS.map((t, i) => `<button type="button" class="ptab" role="tab" id="tab-btn-${t.key}" data-tab="${t.key}" aria-controls="panel-${t.key}" aria-selected="false" tabindex="-1">
      <span class="ptab__mark" data-mark aria-hidden="true"></span><span class="ptab__no" aria-hidden="true">${i + 1}</span>
      <span class="ptab__text"><span class="ptab__title">${esc(t.title)}</span><span class="ptab__state" data-state></span></span>
      <span class="ptab__dirty" data-dirty title="Unsaved changes" hidden></span></button>`).join("");

  /** Fades at the ends of the tab strip while there are more tabs to scroll to. */
  function tabEdges() {
    const max = tabsEl.scrollWidth - tabsEl.clientWidth;
    tabsEl.parentElement.classList.toggle("more-left", tabsEl.scrollLeft > 4);
    tabsEl.parentElement.classList.toggle("more-right", tabsEl.scrollLeft < max - 4);
  }
  tabsEl.addEventListener("scroll", tabEdges, { passive: true });
  window.addEventListener("resize", tabEdges);
  function renderTabs(s) {
    const pct = S.completion(s);
    S.TABS.forEach((t) => {
      const st = tabStatus(s, t, pct);
      const b = tabsEl.querySelector(`[data-tab="${t.key}"]`);
      b.dataset.status = st;
      b.querySelector("[data-mark]").innerHTML = `<i class="bi ${STATUS[st][2]}"></i>`;
      b.querySelector("[data-state]").textContent = t.summary ? (t.key === "payment" ? (st === "complete" ? "Paid / active" : "Not paid") : st === "complete" ? "Reviewed" : "Not reviewed")
        : st === "complete" ? "Complete" : `${pct[t.key].pct}%`;
      b.setAttribute("aria-label", `${t.title}: ${b.querySelector("[data-state]").textContent}`);
    });
  }
  function markDirty() {
    S.TABS.forEach((t) => { if (panels[t.key]) tabsEl.querySelector(`[data-tab="${t.key}"] [data-dirty]`).hidden = !Form.isDirtyIn(panels[t.key].el); });
  }
  document.addEventListener("input", markDirty);
  document.addEventListener("change", markDirty);
  document.addEventListener("click", () => setTimeout(markDirty, 0));

  /** Shows a tab. Panels are kept in the page, so open forms keep what was typed. */
  function select(key, focusTab) {
    if (!panels[key]) return;
    current = key;
    S.TABS.forEach((t) => {
      const on = t.key === key;
      const b = tabsEl.querySelector(`[data-tab="${t.key}"]`);
      b.setAttribute("aria-selected", String(on));
      b.tabIndex = on ? 0 : -1;
      b.classList.toggle("is-current", on);
      panels[t.key].el.hidden = !on;
    });
    const b = tabsEl.querySelector(`[data-tab="${key}"]`);
    b.scrollIntoView({ block: "nearest", inline: "nearest", behavior: reduce() ? "auto" : "smooth" });
    if (focusTab) b.focus({ preventScroll: true });
    setTimeout(tabEdges, 350);
    if (panels[key].onShow) panels[key].onShow();
    history.replaceState(null, "", `#tab-${key}`);
  }
  tabsEl.addEventListener("click", (e) => {
    const b = e.target.closest("[data-tab]");
    if (!b) return;
    select(b.dataset.tab);
    const top = tabsEl.getBoundingClientRect().top;
    if (top < 0 || window.scrollY > $("ptabsAnchor").offsetTop) window.scrollTo({ top: $("ptabsAnchor").offsetTop - 80, behavior: reduce() ? "auto" : "smooth" });
  });
  tabsEl.addEventListener("keydown", (e) => {
    const keys = S.TABS.map((t) => t.key);
    let i = keys.indexOf(current);
    if (e.key === "ArrowRight") i = (i + 1) % keys.length;
    else if (e.key === "ArrowLeft") i = (i - 1 + keys.length) % keys.length;
    else if (e.key === "Home") i = 0;
    else if (e.key === "End") i = keys.length - 1;
    else return;
    e.preventDefault();
    select(keys[i], true);
  });

  /** Opens the tab that holds a card and brings the card into view (and its editor when asked). */
  function goTo(id, edit) {
    const el = document.getElementById(id);
    if (!el) return;
    const panel = el.closest("[role=tabpanel]");
    if (panel) select(panel.dataset.key);
    setTimeout(() => Form.focusCard(el, edit), 60);
  }
  function goToDoc(key, edit) {
    const parts = key.split(".");
    if (parts.length === 3) {
      goTo(`list-${parts[0]}`);
      const row = document.querySelector(`#list-${parts[0]} [data-item="${parts[1]}"]`);
      if (row && edit) setTimeout(() => { const b = row.querySelector("[data-row-edit]:not(.d-none)"); if (b) b.click(); else if (!row.classList.contains("is-open")) row.querySelector(".item__head").click(); }, 120);
    } else goTo(`sec-${parts[0]}`, edit);
  }

  // ------------------------------------------------------------------ custom cards
  const custom = {};

  // Row 1: mobile, email and Aadhaar (masked) with their verified status
  const CONTACT = {
    mobile: { label: "Mobile number", test: /^[6-9]\d{9}$/, bad: "Enter a valid 10-digit mobile number.", show: (v) => Store.mask(v), input: 'inputmode="numeric" maxlength="10" placeholder="10-digit mobile number"' },
    email: { label: "Email", test: /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/, bad: "Enter a valid email address.", show: (v) => v, input: 'type="email" maxlength="120" placeholder="name@example.com"' }
  };
  custom.contact = (mount) => {
    const card = document.createElement("section");
    card.className = "scard";
    card.id = "sec-contact";
    card.setAttribute("aria-labelledby", "contactTitle");
    mount.append(card);
    const stop = {};
    function render() {
      const s = Store.get();
      card.innerHTML = `
        <header class="scard__head">
          <span class="scard__icon" aria-hidden="true"><i class="bi bi-telephone"></i></span>
          <div class="scard__titles"><h2 class="scard__title" id="contactTitle">Contact &amp; identity</h2><p class="scard__desc">Verified at registration. A new mobile number or email needs an OTP. The Aadhaar number cannot be changed.</p></div>
          <span class="tag tag--ok"><i class="bi bi-check2" aria-hidden="true"></i>Verified</span>
        </header>
        <div class="scard__view">
          <div class="idrow">
            ${["mobile", "email"].map((k) => `<div class="idbox"><span class="idbox__icon" aria-hidden="true"><i class="bi ${k === "mobile" ? "bi-phone" : "bi-envelope"}"></i></span>
              <div class="idbox__text"><span class="idbox__label">${CONTACT[k].label}</span><span class="idbox__value">${esc(CONTACT[k].show(s.account[k]))}</span>
              <span class="idbox__foot"><span class="tag tag--ok"><i class="bi bi-patch-check-fill" aria-hidden="true"></i>Verified (OTP)</span><button type="button" class="link-btn" data-change="${k}" aria-expanded="false" aria-controls="chg-${k}">Change</button></span></div></div>`).join("")}
            <div class="idbox"><span class="idbox__icon" aria-hidden="true"><i class="bi bi-fingerprint"></i></span>
              <div class="idbox__text"><span class="idbox__label">Aadhaar number</span><span class="idbox__value">XXXX XXXX ${esc(s.account.aadhaarLast4)}</span>
              <span class="idbox__foot"><span class="tag tag--ok"><i class="bi bi-patch-check-fill" aria-hidden="true"></i>Verified (UIDAI)</span></span></div></div>
          </div>
          ${["mobile", "email"].map((k) => `
          <div class="reveal" id="chg-${k}"><div class="reveal__inner"><div class="reveal__body">
            <div class="sub-card">
              <p class="sub-card__title">Change ${CONTACT[k].label.toLowerCase()}</p>
              <div class="fgrid">
                <div class="field span-2"><label class="field__label" for="new-${k}">New ${CONTACT[k].label.toLowerCase()}</label>
                  <div class="input-group"><input class="input" id="new-${k}" ${CONTACT[k].input} /><button type="button" class="btn btn--outline verify-btn" data-send="${k}">Send OTP</button></div></div>
                <div class="field span-2"><label class="field__label" for="otp-${k}">OTP</label>
                  <div class="otp-row"><input class="input otp-input" id="otp-${k}" inputmode="numeric" maxlength="6" autocomplete="one-time-code" placeholder="Enter OTP" />
                  <button type="button" class="btn btn--primary" data-confirm="${k}">Verify &amp; update</button></div>
                  <span class="field__hint">The OTP is sent to the new ${CONTACT[k].label.toLowerCase()}.</span></div>
              </div>
            </div>
          </div></div></div>`).join("")}
        </div>`;
      card.querySelectorAll(".reveal").forEach((r) => (r.inert = true));
      digitsOnly($("new-mobile"), 10);
      ["mobile", "email"].forEach((k) => digitsOnly($(`otp-${k}`), 6));
    }
    const sent = {}; // per contact: { ref, to }
    card.addEventListener("click", async (e) => {
      const change = e.target.closest("[data-change]");
      const send = e.target.closest("[data-send]");
      const confirmBtn = e.target.closest("[data-confirm]");
      if (change) {
        const k = change.dataset.change;
        const r = $(`chg-${k}`);
        const open = !r.classList.contains("is-open");
        r.classList.toggle("is-open", open);
        r.inert = !open;
        change.textContent = open ? "Cancel" : "Change";
        change.setAttribute("aria-expanded", String(open));
        if (open) $(`new-${k}`).focus();
      }
      if (send) {
        const k = send.dataset.send;
        const v = $(`new-${k}`).value.trim();
        if (!CONTACT[k].test.test(v)) return fieldError.showAll([[`new-${k}`, v ? CONTACT[k].bad : `Enter the new ${CONTACT[k].label.toLowerCase()}.`]]);
        const dup = OtrDirectory.duplicate({ [k]: v });
        if (dup) return fieldError.showAll([[`new-${k}`, dup[1]]]);
        try {
          const r = await Services.sendOtp({ channel: k === "email" ? "EMAIL" : "SMS", to: v, purpose: `${CONTACT[k].label.toLowerCase()} change` });
          sent[k] = { ref: r && r.ref, to: v };
        } catch (err) {
          return fieldError.showAll([[`new-${k}`, err.message]]);
        }
        if (stop[k]) stop[k]();
        stop[k] = resendTimer(send);
        $(`otp-${k}`).focus();
        toast(`OTP sent to ${CONTACT[k].show(v)}`);
      }
      if (confirmBtn) {
        const k = confirmBtn.dataset.confirm;
        const v = $(`new-${k}`).value.trim();
        const list = [];
        if (!CONTACT[k].test.test(v)) list.push([`new-${k}`, v ? CONTACT[k].bad : `Enter the new ${CONTACT[k].label.toLowerCase()}.`]);
        if (!/^\d{6}$/.test($(`otp-${k}`).value)) list.push([`otp-${k}`, "Enter the 6-digit OTP."]);
        if (fieldError.showAll(list)) return;
        if (!sent[k] || sent[k].to !== v) return fieldError.showAll([[`otp-${k}`, "Send an OTP to this new value first."]]);
        let ok = false;
        try {
          ok = await Services.verifyOtp({ ref: sent[k].ref, channel: k === "email" ? "EMAIL" : "SMS", to: v, code: $(`otp-${k}`).value });
        } catch (err) {
          return fieldError.showAll([[`otp-${k}`, err.message]]);
        }
        if (!ok) return fieldError.showAll([[`otp-${k}`, "The OTP is not correct. Check it and try again."]]);
        if (stop[k]) stop[k]();
        const old = Store.get().account[k];
        Store.commit({ module: "profile", section: "contact", tab: "Personal Details", status: "Updated", title: `${CONTACT[k].label} changed`,
          changes: [{ label: CONTACT[k].label, from: CONTACT[k].show(old), to: CONTACT[k].show(v) }] }, (st) => { st.account[k] = v; });
        render();
        toast(`${CONTACT[k].label} updated`);
      }
    });
    render();
    return { card };
  };

  // Row 2: Aadhaar fetched details (read only)
  custom.aadhaar = (mount) => {
    const s = Store.get();
    const e = s.ekyc;
    const reg = s.history.find((h) => h.module === "registration" && /e-KYC/.test(h.title));
    const card = document.createElement("section");
    card.className = "scard scard--locked";
    card.id = "sec-aadhaar";
    card.innerHTML = `
      <header class="scard__head">
        <span class="scard__icon" aria-hidden="true"><i class="bi bi-person-badge"></i></span>
        <div class="scard__titles"><h2 class="scard__title">Aadhaar fetched details</h2><p class="scard__desc">Received from UIDAI through Aadhaar e-KYC. These details cannot be edited.</p></div>
        <span class="tag tag--ok"><i class="bi bi-shield-check" aria-hidden="true"></i>e-KYC verified</span>
      </header>
      <div class="scard__view">
        <div class="aadhaar-box">
          <dl class="kv">
            ${kv("Name as per Aadhaar", esc(e.name))}${kv("Date of birth", esc(S.dmy(e.dob)))}${kv("Gender", esc(e.genderLabel))}${kv("Care of (C/O)", esc(e.careOf))}
            ${kv("Address", esc(Ekyc.formatAddress(e.address)), " span-4")}${kv("District", esc(e.address.district))}${kv("Verification", `${statusTag("complete", "Verified (UIDAI)")}${reg ? `<span class="kv__note">on ${esc(dmy(reg.ts))}</span>` : ""}`)}
          </dl>
        </div>
      </div>`;
    mount.append(card);
    return { card };
  };

  // Reservation: special reservation summary (declaration separate from certificate status)
  const CATS = [["pstm", "PSTM (Tamil medium)"], ["exsm", "Ex-serviceman"], ["widow", "Destitute widow"], ["pwbd", "Person with benchmark disability (PwBD)"], ["ncc", "NCC"]];
  custom.special = (mount) => {
    const card = document.createElement("section");
    card.className = "scard";
    card.id = "sec-special";
    mount.append(card);
    function render(s) {
      const caste = S.valuesOf(s, "caste");
      const comm = S.COMMUNITIES.find((c) => c.value === caste.community);
      const commCert = S.sectionCert(s, "community");
      const sports = (s.rows.sports || []);
      const decl = (key) => {
        const def = S.SECTIONS[key];
        if (def.eligible && !def.eligible(s)) return '<span class="tag tag--muted">Not applicable</span>';
        const v = S.valuesOf(s, key).on;
        return v === true ? '<span class="tag tag--info"><i class="bi bi-hand-index" aria-hidden="true"></i>Declared: Yes</span>' : v === false ? '<span class="tag tag--muted">Declared: No</span>' : '<span class="tag tag--muted">Not answered</span>';
      };
      const rows = [
        ["Community", comm ? `<span class="tag tag--info">${esc(comm.label)}</span>` : '<span class="tag tag--muted">Not added</span>', commCert ? Form.docTag(commCert) : "-", "sec-community", "sec-caste"],
        ...CATS.map(([k, label]) => [label, decl(k), Form.docTag(S.sectionCert(s, k)) || "-", `sec-${k}`]),
        ["Sports", sports.length ? `<span class="tag tag--info">${sports.length} achievement${sports.length === 1 ? "" : "s"}</span>` : '<span class="tag tag--muted">None added</span>',
          sports.length ? `${sports.filter((r) => s.docs[`sports.${r.id}.file`]).length} of ${sports.length} certificates uploaded` : "-", "list-sports"]
      ];
      card.innerHTML = `
        <header class="scard__head">
          <span class="scard__icon" aria-hidden="true"><i class="bi bi-ui-checks"></i></span>
          <div class="scard__titles"><h2 class="scard__title">Special reservation summary</h2><p class="scard__desc">What you declared, and the status of each certificate. The notification of each recruitment decides which of these apply.</p></div>
        </header>
        <div class="scard__view">
          <div class="dtable-wrap"><table class="dtable dtable--compact">
            <thead><tr><th scope="col">Category</th><th scope="col">Your declaration</th><th scope="col">Certificate status</th><th scope="col"><span class="visually-hidden">Edit</span></th></tr></thead>
            <tbody>${rows.map(([label, d, c, target, alt]) => `<tr><th scope="row">${esc(label)}</th><td>${d}</td><td>${c}</td>
              <td class="dtable__act"><button type="button" class="btn btn--ghost btn--sm" data-goto="${alt || target}"><i class="bi bi-pencil" aria-hidden="true"></i>Edit</button></td></tr>`).join("")}</tbody>
          </table></div>
          <p class="note note--info verify-note"><i class="bi bi-info-circle" aria-hidden="true"></i><span>A declaration is your own statement. Certificates are verified with e-Sevai from the details you enter, or uploaded by you; no officer review is needed at this stage.</span></p>
        </div>`;
    }
    card.addEventListener("click", (e) => { const b = e.target.closest("[data-goto]"); if (b) goTo(b.dataset.goto, b.dataset.goto.startsWith("sec-")); });
    Store.subscribe(render);
    render(Store.get());
    return { card };
  };

  // Documents: every uploaded file in groups, actions, upload history
  const DOC_GROUPS = [
    ["photos", "Photograph, signature & thumb impression", "bi-person-square", ["photos"], "Photo & signature"],
    ["education", "Education certificates", "bi-mortarboard", ["education"], "Education"],
    ["social", "Nativity & community certificates", "bi-people", ["nativity", "caste", "community"], "Nativity & community"],
    ["employment", "Employment & income", "bi-briefcase", ["experience", "identity"], "Employment & income"],
    ["special", "Special categories", "bi-award", ["pstm", "exsm", "widow", "pwbd", "sports", "ncc"], "Special categories"],
    ["other", "Other documents", "bi-files", ["otherDocs"], "Other"]
  ];
  const groupOf = (key) => DOC_GROUPS.find((g) => g[3].includes(key.split(".")[0])) || DOC_GROUPS[DOC_GROUPS.length - 1];
  const fileType = (d) => (/pdf/i.test(d.type) || /\.pdf$/i.test(d.name) ? "PDF" : /png/i.test(d.type) ? "PNG" : "JPEG");
  const size = (b) => (b >= 1048576 ? `${(b / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`);
  const docStatus = (s, key) => {
    const sec = key.split(".")[0];
    const slot = S.CERT_SLOTS.find((x) => x.section === sec);
    return slot && S.sectionCert(s, sec) ? S.sectionCert(s, sec) : { status: "UPLOADED" };
  };
  custom.docs = (mount) => {
    const card = document.createElement("section");
    card.className = "scard";
    card.id = "sec-docs";
    mount.append(card);
    let armed = null;
    let filter = "all";
    let logOpen = false;
    function render(s) {
      const all = Object.entries(s.docs).map(([key, d]) => ({ key, ...d, group: groupOf(key) })).sort((a, b) => b.uploadedAt.localeCompare(a.uploadedAt));
      const items = S.verificationItems(s);
      const missing = items.filter((i) => i.status === "MISSING");
      const photos = ["photos.photo", "photos.signature", "photos.thumb"].filter((k) => s.docs[k]).length;
      const groups = DOC_GROUPS.map((g) => [g, all.filter((d) => d.group === g)]).filter(([g, list]) => (filter === "all" || filter === g[0]) && (list.length || filter === g[0]));
      card.innerHTML = `
        <header class="scard__head">
          <span class="scard__icon" aria-hidden="true"><i class="bi bi-folder2-open"></i></span>
          <div class="scard__titles"><h2 class="scard__title">Uploaded documents</h2><p class="scard__desc">Every file in your profile, by category. Replace opens the section where the file belongs.</p></div>
        </header>
        <div class="scard__view docs">
          <div class="doc-stats">
            ${[["Files uploaded", all.length, "bi-cloud-check"], ["Verified with e-Sevai", items.filter((i) => i.esevai && i.status === "VERIFIED").length, "bi-patch-check"],
              ["Certificates not provided", missing.length, "bi-exclamation-circle"], ["Photo, signature & thumb", `${photos} of 3`, "bi-person-square"]]
              .map(([label, n, icon]) => `<div class="doc-stat"><i class="bi ${icon}" aria-hidden="true"></i><strong>${n}</strong><span>${label}</span></div>`).join("")}
          </div>
          ${missing.length ? `<div class="note note--warn"><i class="bi bi-exclamation-triangle" aria-hidden="true"></i><span>Not provided yet: ${missing.map((m) => `<button type="button" class="link-btn" data-goto-doc="${esc(m.key)}">${esc(m.label)}</button>`).join(", ")}.</span></div>` : ""}
          <div class="doc-filter" role="group" aria-label="Show documents">
            ${[["all", "All"], ...DOC_GROUPS.map((g) => [g[0], g[4]])].map(([v, l]) => `<button type="button" class="chip${filter === v ? " is-on" : ""}" data-filter="${v}" aria-pressed="${filter === v}">${esc(l)}</button>`).join("")}
          </div>
          ${groups.length ? groups.map(([g, list]) => `
            <section class="dgroup" aria-label="${esc(g[1])}">
              <p class="dgroup__title"><i class="bi ${g[2]}" aria-hidden="true"></i>${esc(g[1])}<span class="dgroup__count">${list.length}</span></p>
              ${list.length ? `<div class="dtable-wrap"><table class="dtable">
                <thead><tr><th scope="col">Document</th><th scope="col">Category</th><th scope="col">Uploaded on</th><th scope="col">Type</th><th scope="col">Size</th><th scope="col">Status</th><th scope="col"><span class="visually-hidden">Actions</span></th></tr></thead>
                <tbody>${list.map((d) => `<tr data-doc="${esc(d.key)}">
                  <td><div class="dtable__name">${d.thumb ? `<img src="${d.thumb}" alt="" />` : '<i class="bi bi-file-earmark-pdf" aria-hidden="true"></i>'}<span>${esc(d.label)}<br /><span class="dtable__file">${esc(d.name)}</span></span></div></td>
                  <td>${esc(g[4])}</td><td>${esc(dmy(d.uploadedAt))}</td><td>${fileType(d)}</td><td>${size(d.size)}</td>
                  <td>${Form.docTag(docStatus(s, d.key))}</td>
                  <td><div class="dactions">
                    <button type="button" class="icon-btn" data-act="view" title="View" aria-label="View ${esc(d.label)}"><i class="bi bi-eye" aria-hidden="true"></i></button>
                    <button type="button" class="icon-btn" data-act="download" title="Download" aria-label="Download ${esc(d.label)}"><i class="bi bi-download" aria-hidden="true"></i></button>
                    <button type="button" class="icon-btn" data-act="replace" title="Replace" aria-label="Replace ${esc(d.label)}"><i class="bi bi-arrow-repeat" aria-hidden="true"></i></button>
                    <button type="button" class="icon-btn icon-btn--danger${armed === d.key ? " is-armed" : ""}" data-act="remove" title="${armed === d.key ? "Click again to remove" : "Remove"}" aria-label="${armed === d.key ? "Confirm: remove" : "Remove"} ${esc(d.label)}"><i class="bi ${armed === d.key ? "bi-check2" : "bi-trash3"}" aria-hidden="true"></i></button>
                  </div></td></tr>`).join("")}</tbody></table></div>` : '<p class="empty-note">No files in this category yet.</p>'}
            </section>`).join("") : `<p class="empty-note">No documents yet. Upload your photo and signature below, and certificates in each tab.</p>`}
          <details class="dlog"${(s.docLog || []).length ? "" : " hidden"}${logOpen ? " open" : ""}>
            <summary><i class="bi bi-clock-history" aria-hidden="true"></i>Upload history <span class="dgroup__count">${(s.docLog || []).length}</span><i class="bi bi-chevron-down dlog__chev" aria-hidden="true"></i></summary>
            <div class="dtable-wrap"><table class="dtable dtable--compact">
              <thead><tr><th scope="col">Date &amp; time</th><th scope="col">Document</th><th scope="col">File</th><th scope="col">Action</th></tr></thead>
              <tbody>${(s.docLog || []).slice(0, 50).map((l) => `<tr><td>${esc(dmyt(l.ts))}</td><td>${esc(l.label)}</td><td class="dtable__file">${esc(l.name)}</td>
                <td><span class="tag tag--${l.action === "Removed" ? "muted" : l.action === "Replaced" ? "warn" : "ok"}">${esc(l.action)}</span></td></tr>`).join("")}</tbody>
            </table></div>
          </details>
        </div>`;
    }
    card.addEventListener("toggle", (e) => { if (e.target.matches(".dlog")) logOpen = e.target.open; }, true);
    card.addEventListener("click", (e) => {
      const f = e.target.closest("[data-filter]");
      if (f) { filter = f.dataset.filter; return render(Store.get()); }
      const g = e.target.closest("[data-goto-doc]");
      if (g) { const slot = S.CERT_SLOTS.find((x) => x.section === g.dataset.gotoDoc); return goTo(`sec-${slot ? slot.section : g.dataset.gotoDoc}`, true); }
      const b = e.target.closest("[data-act]");
      if (!b) return;
      const key = b.closest("[data-doc]").dataset.doc;
      const s = Store.get();
      const d = s.docs[key];
      if (!d) return;
      if (b.dataset.act === "view") viewDoc(key, d);
      if (b.dataset.act === "download") downloadDoc(key, d);
      if (b.dataset.act === "replace") goToDoc(key, true);
      if (b.dataset.act === "remove") {
        if (armed !== key) { armed = key; render(s); setTimeout(() => { if (armed === key) { armed = null; render(Store.get()); } }, 3000); return; }
        armed = null;
        removeDoc(key, d);
      }
    });
    Store.subscribe(render);
    render(Store.get());
    return { card };
  };
  /** Removes a file and clears the field that held it. */
  function removeDoc(key, d) {
    const parts = key.split(".");
    Store.commit({ module: "documents", section: parts[0], tab: "Documents", status: "Removed", title: `${d.label} removed`, changes: [{ label: d.label, from: d.name, to: "" }] }, (st) => {
      if (parts.length === 2 && st.sections[parts[0]]) st.sections[parts[0]][parts[1]] = "";
      if (parts.length === 3) {
        const row = (st.rows[parts[0]] || []).find((r) => r.id === parts[1]);
        if (row) row.values[parts[2]] = "";
      }
      (st.docLog = st.docLog || []).unshift({ ts: new Date().toISOString(), action: "Removed", key, label: d.label, name: d.name });
      delete st.docs[key];
    });
    Form.forgetFile(key);
    toast(`${d.label} removed`);
  }
  const viewer = document.createElement("dialog");
  viewer.className = "modal modal--doc";
  viewer.setAttribute("aria-labelledby", "docViewTitle");
  viewer.innerHTML = `<div class="modal__head"><h2 class="modal__title" id="docViewTitle" data-title></h2><button type="button" class="modal__close" aria-label="Close"><i class="bi bi-x-lg" aria-hidden="true"></i></button></div>
    <div class="modal__body modal__body--center" data-body></div>`;
  document.body.append(viewer);
  viewer.querySelector(".modal__close").addEventListener("click", () => viewer.close());
  viewer.addEventListener("click", (e) => { if (e.target === viewer) viewer.close(); });
  function viewDoc(key, d) {
    const url = Form.fileUrl(key);
    viewer.querySelector("[data-title]").textContent = d.label;
    const pdf = fileType(d) === "PDF";
    viewer.querySelector("[data-body]").innerHTML = url && pdf ? `<iframe class="doc-frame" src="${url}" title="${esc(d.label)}"></iframe>`
      : url || d.thumb ? `<img class="doc-preview" src="${url || d.thumb}" alt="${esc(d.label)}" />`
      : `<div class="doc-ph"><i class="bi bi-file-earmark-pdf" aria-hidden="true"></i><strong>${esc(d.name)}</strong><span>${fileType(d)} · ${size(d.size)} · uploaded ${esc(dmy(d.uploadedAt))}</span></div>
         <p class="modal__lead">The preview keeps only the file details after the page is reloaded. In the live system the file opens here from the server.</p>`;
    viewer.showModal();
  }
  function downloadDoc(key, d) {
    const url = Form.fileUrl(key) || d.thumb;
    if (!url) return toast("In the live system the file downloads from the server");
    const a = Object.assign(document.createElement("a"), { href: url, download: d.name });
    document.body.append(a);
    a.click();
    a.remove();
  }

  // Preview Details: read-only view of all tabs, missing items, review acknowledgement
  custom.preview = (mount, panel) => {
    const card = document.createElement("section");
    card.className = "scard";
    card.id = "sec-preview";
    mount.append(card);
    function sectionView(s, key) {
      const def = S.SECTIONS[key];
      const v = S.valuesOf(s, key);
      if (def.eligible && !def.eligible(s)) return `<p class="scard__none">Not applicable.</p>`;
      if (def.toggle) {
        const ans = v.on === true ? '<span class="tag tag--info">Yes</span>' : v.on === false ? '<span class="tag tag--muted">No</span>' : '<span class="tag tag--warn">Not answered</span>';
        return `<p class="pv-q">Does this apply to you? ${ans}</p>${v.on === true ? Form.viewHtml(def.fields, v, s, key, def.columns).html : ""}`;
      }
      return Form.viewHtml(def.fields, v, s, key, def.columns).html;
    }
    function listView(s, key) {
      const def = S.LISTS[key];
      const rows = s.rows[key] || [];
      if (!rows.length) return `<p class="pv-none${def.optional ? "" : " is-missing"}">None added.</p>`;
      return rows.map((r) => { const sm = def.summary(r.values); return `<div class="pv-row"><p class="pv-row__title">${esc(sm.title)}${sm.sub ? `<span>${esc(sm.sub)}</span>` : ""}</p>${Form.viewHtml(def.fields, r.values, s, `${key}.${r.id}`, def.columns).html}</div>`; }).join("") +
        (def.total && def.total(rows) ? `<p class="lcard__total pv-total">${esc(def.total(rows))}</p>` : "");
    }
    function block(s, t, pct) {
      const st = pct[t.key];
      const parts = t.cards.map(([kind, k]) => {
        if (kind === "h") return `<p class="pv-sub">${esc(k)}</p>`;
        if (kind === "s") return `<div class="pv-card"><p class="pv-card__title"><i class="bi ${S.SECTIONS[k].icon}" aria-hidden="true"></i>${esc(S.SECTIONS[k].title)}</p>${sectionView(s, k)}</div>`;
        if (kind === "l") return `<div class="pv-card"><p class="pv-card__title"><i class="bi ${S.LISTS[k].icon}" aria-hidden="true"></i>${esc(S.LISTS[k].title)}</p>${listView(s, k)}</div>`;
        if (k === "contact") return `<div class="pv-card"><p class="pv-card__title"><i class="bi bi-telephone" aria-hidden="true"></i>Contact &amp; identity</p><dl class="kv">
          ${kv("Mobile number", esc(Store.mask(s.account.mobile)))}${kv("Email", esc(s.account.email))}${kv("Aadhaar number", `XXXX XXXX ${esc(s.account.aadhaarLast4)}`)}${kv("Username", esc(s.account.username))}</dl></div>`;
        if (k === "aadhaar") return `<div class="pv-card"><p class="pv-card__title"><i class="bi bi-person-badge" aria-hidden="true"></i>Aadhaar fetched details</p><dl class="kv">
          ${kv("Name as per Aadhaar", esc(s.ekyc.name))}${kv("Date of birth", esc(S.dmy(s.ekyc.dob)))}${kv("Gender", esc(s.ekyc.genderLabel))}${kv("Care of (C/O)", esc(s.ekyc.careOf))}</dl></div>`;
        if (k === "docs") { const n = Object.keys(s.docs).length; return `<div class="pv-card"><p class="pv-card__title"><i class="bi bi-folder2-open" aria-hidden="true"></i>Uploaded documents</p><p class="pv-q">${n} file${n === 1 ? "" : "s"} uploaded.</p></div>`; }
        return "";
      }).join("");
      return `<section class="pv-block" id="pv-${t.key}" aria-labelledby="pvt-${t.key}">
        <header class="pv-block__head"><span class="pv-block__icon" aria-hidden="true"><i class="bi ${t.icon}"></i></span>
          <h3 class="pv-block__title" id="pvt-${t.key}">${esc(t.title)}</h3>${statusTag(st.status, st.status === "complete" ? "Complete" : `${st.pct}% complete`)}
          <button type="button" class="btn btn--outline btn--sm" data-edit-tab="${t.key}"><i class="bi bi-pencil" aria-hidden="true"></i>Edit</button></header>
        <div class="pv-block__body">${parts}</div></section>`;
    }
    function render() {
      const s = Store.get();
      const pct = S.completion(s);
      const steps = S.nextSteps(s);
      const reviewed = s.review && !changedSinceReview(s);
      const active = s.account.status === "ACTIVE";
      card.innerHTML = `
        <header class="scard__head">
          <span class="scard__icon" aria-hidden="true"><i class="bi bi-eye"></i></span>
          <div class="scard__titles"><h2 class="scard__title">Preview your profile</h2><p class="scard__desc">Read through every detail before you activate. Use Edit to correct a section; missing details are highlighted.</p></div>
          <button type="button" class="btn btn--ghost btn--sm" data-print><i class="bi bi-printer" aria-hidden="true"></i>Print</button>
        </header>
        <div class="scard__view pv">
          ${steps.length ? `<div class="note note--warn"><i class="bi bi-exclamation-triangle" aria-hidden="true"></i><span><strong>${steps.length} part${steps.length === 1 ? "" : "s"} still incomplete:</strong>
            ${steps.map((x) => `<button type="button" class="link-btn" data-goto="${x.page.split("#")[1]}">${esc(x.title)}</button>`).join(", ")}. All OTR details are optional, but a recruitment may ask for them.</span></div>`
            : '<div class="note note--ok"><i class="bi bi-check2-circle" aria-hidden="true"></i><span>Every part of your profile is complete.</span></div>'}
          ${S.TABS.filter((t) => !t.summary).map((t) => block(s, t, pct)).join("")}
          <div class="pv-ack${reviewed ? " is-done" : ""}">
            ${reviewed ? `<p class="pv-ack__done"><i class="bi bi-patch-check-fill" aria-hidden="true"></i><span>You reviewed your profile on ${esc(dmyt(s.review.ts))}.</span></p>`
              : `${s.review ? '<p class="note note--warn"><i class="bi bi-info-circle" aria-hidden="true"></i><span>You changed your profile after your last review. Please review it again.</span></p>' : ""}
              <label class="check"><input type="checkbox" data-ack /><span>I have reviewed all the details above. They are true and correct to the best of my knowledge.</span></label>`}
            <div class="pv-ack__actions">
              ${reviewed ? "" : '<button type="button" class="btn btn--primary" data-confirm-review disabled><i class="bi bi-check2-square" aria-hidden="true"></i>Confirm review</button>'}
              ${active ? "" : `<button type="button" class="btn ${reviewed ? "btn--primary" : "btn--outline"}" data-to-pay>Continue to payment<i class="bi bi-arrow-right" aria-hidden="true"></i></button>`}
            </div>
          </div>
        </div>`;
    }
    card.addEventListener("change", (e) => { if (e.target.matches("[data-ack]")) card.querySelector("[data-confirm-review]").disabled = !e.target.checked; });
    card.addEventListener("click", (e) => {
      const t = e.target.closest("[data-edit-tab]");
      if (t) { select(t.dataset.editTab); return window.scrollTo({ top: $("ptabsAnchor").offsetTop - 80, behavior: reduce() ? "auto" : "smooth" }); }
      const g = e.target.closest("[data-goto]");
      if (g) return goTo(g.dataset.goto, g.dataset.goto.startsWith("sec-"));
      if (e.target.closest("[data-print]")) return window.print();
      if (e.target.closest("[data-to-pay]")) return select("payment");
      if (e.target.closest("[data-confirm-review]")) {
        Store.commit({ module: "profile", tab: "Preview Details", status: "Reviewed", title: "Profile reviewed", always: true }, (st) => { st.review = { ts: new Date().toISOString(), seq: st.seq + 1 }; });
        render();
        toast("Review confirmed");
      }
    });
    panel.onShow = render;
    Store.subscribe(() => { if (current === "preview") render(); });
    render();
    return { card };
  };

  // Payment Details: activation payment, receipt and history
  custom.payment = (mount, panel) => {
    const card = document.createElement("section");
    card.className = "scard";
    card.id = "sec-payment";
    mount.append(card);
    function render() {
      const s = Store.get();
      const a = s.account;
      const p = a.payment;
      const f = S.fee(s);
      const list = s.payments && s.payments.length ? s.payments : p ? [p] : [];
      const kvp = (label, value) => kv(label, value ? esc(value) : '<span class="kv__empty">Not applicable</span>');
      card.innerHTML = `
        <header class="scard__head">
          <span class="scard__icon" aria-hidden="true"><i class="bi bi-credit-card"></i></span>
          <div class="scard__titles"><h2 class="scard__title">Payment details</h2><p class="scard__desc">The one-time activation fee of your OTR. Your fee depends on your community, gender and special categories.</p></div>
          ${p ? '<span class="tag tag--ok"><i class="bi bi-check2" aria-hidden="true"></i>Paid</span>' : f.amount ? '<span class="tag tag--warn">Not paid</span>' : '<span class="tag tag--info">No fee due</span>'}
        </header>
        <div class="scard__view">
          ${p ? `
            <div class="pay-receipt">
              <div class="pay-receipt__amount"><span>Amount paid</span><strong>${p.amount ? Shell.rupees(p.amount) : "No fee"}</strong><span class="tag tag--ok"><i class="bi bi-check-circle-fill" aria-hidden="true"></i>${esc(p.status === "SUCCESS" ? "Successful" : p.status || "Successful")}</span></div>
              <dl class="kv kv--3">
                ${kvp("Payment reference", p.ref)}${kvp("Transaction ID", p.txn)}${kvp("Date & time", dmyt(p.date))}
                ${kvp("Payment mode", p.mode)}${kvp("Fee rule", p.rule)}${kvp("Receipt number", p.receiptNo)}
              </dl>
              <div class="pay-receipt__actions"><button type="button" class="btn btn--primary" data-receipt><i class="bi bi-download" aria-hidden="true"></i>Download receipt</button></div>
            </div>` : `
            <div class="fee-card">
              <div class="fee-card__row"><span>Community</span><strong>${esc(f.label)}</strong></div>
              <div class="fee-card__row"><span>Applicable rule</span><strong>${esc(f.rule)}</strong></div>
              <div class="fee-card__total"><span>Activation fee</span><strong>${f.amount ? Shell.rupees(f.amount) : "No fee"}</strong></div>
            </div>
            ${f.amount ? `<p class="modal__lead pay-lead">Pay online (UPI, net banking or card) after accepting the declaration. Your OTR number ${esc(a.otrNo || "")} becomes active at once and is valid for 5 years.</p>
              <button type="button" class="btn btn--gold" data-activate><i class="bi bi-lightning-charge-fill" aria-hidden="true"></i>Pay ${Shell.rupees(f.amount)} &amp; activate</button>`
              : `<p class="note note--ok pay-lead"><i class="bi bi-check2-circle" aria-hidden="true"></i><span>No fee is due for you (${esc(f.rule)}). Accept the declaration to activate your OTR.</span></p>
              <button type="button" class="btn btn--primary" data-activate><i class="bi bi-lightning-charge-fill" aria-hidden="true"></i>Activate OTR</button>`}`}
          <p class="pv-sub">Payment history</p>
          ${list.length ? `<div class="dtable-wrap"><table class="dtable dtable--compact">
            <thead><tr><th scope="col">Date &amp; time</th><th scope="col">Purpose</th><th scope="col">Reference</th><th scope="col">Amount</th><th scope="col">Mode</th><th scope="col">Status</th></tr></thead>
            <tbody>${list.map((x) => `<tr><td>${esc(dmyt(x.date))}</td><td>${esc(x.purpose || "OTR activation")}</td><td class="mono">${esc(x.ref || x.txn || "-")}</td>
              <td>${x.amount ? Shell.rupees(x.amount) : "No fee"}</td><td>${esc(x.mode || "-")}</td><td><span class="tag tag--ok">${esc(x.status === "SUCCESS" || !x.status ? "Successful" : x.status)}</span></td></tr>`).join("")}</tbody>
          </table></div>` : '<p class="empty-note">No payments yet.</p>'}
        </div>`;
    }
    card.addEventListener("click", (e) => {
      if (e.target.closest("[data-activate]")) return Shell.openActivation();
      if (e.target.closest("[data-receipt]")) receipt(Store.get());
    });
    panel.onShow = render;
    Store.subscribe(() => { if (current === "payment") render(); });
    render();
    return { card };
  };
  /** Receipt as a small HTML file (in the live system the server issues a PDF receipt). */
  function receipt(s) {
    const a = s.account, p = a.payment;
    const name = (s.sections.personal && s.sections.personal.fullName) || s.ekyc.name;
    const row = (k, v) => `<tr><th>${esc(k)}</th><td>${esc(v)}</td></tr>`;
    const html = `<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"><title>OTR payment receipt ${esc(p.receiptNo)}</title>
      <style>body{font-family:Arial,sans-serif;color:#1b2b41;margin:40px}h1{font-size:20px;color:#152c4a;margin:0}p{margin:4px 0 20px;color:#5b6b80}
      table{border-collapse:collapse;width:100%;max-width:640px}th,td{text-align:left;padding:8px 10px;border-bottom:1px solid #dde4ee;font-size:14px}th{width:220px;color:#5b6b80;font-weight:600}
      .note{margin-top:24px;font-size:12px;color:#5b6b80}</style></head><body>
      <h1>Tamil Nadu Government Services Recruitment Portal</h1><p>One-Time Registration - payment receipt (preview sample)</p>
      <table>${row("Receipt number", p.receiptNo || "-")}${row("Name", name)}${row("OTR number", a.otrNo)}${row("File reference number", a.fileRef)}
      ${row("Payment reference", p.ref || "-")}${row("Transaction ID", p.txn || "Not applicable")}${row("Date & time", dmyt(p.date))}
      ${row("Amount", p.amount ? `Rs. ${Number(p.amount).toFixed(2)}` : "No fee")}${row("Fee rule", p.rule)}${row("Payment mode", p.mode || "-")}${row("Status", "Successful")}
      ${row("OTR valid until", dmy(a.validUntil))}</table><p class="note">Sample receipt from the user interface preview. Not valid for any purpose.</p></body></html>`;
    const url = URL.createObjectURL(new Blob([html], { type: "text/html" }));
    const link = Object.assign(document.createElement("a"), { href: url, download: `OTR-receipt-${p.receiptNo || a.otrNo}.html` });
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  // ------------------------------------------------------------------ build the panels once
  S.TABS.forEach((t, i) => {
    const el = document.createElement("section");
    el.className = "ppanel";
    el.id = `panel-${t.key}`;
    el.dataset.key = t.key;
    el.setAttribute("role", "tabpanel");
    el.setAttribute("aria-labelledby", `tab-btn-${t.key}`);
    el.tabIndex = -1;
    el.hidden = true;
    const prev = S.TABS[i - 1], next = S.TABS[i + 1];
    el.innerHTML = `<div class="ppanel__cards${t.twoCol ? " ppanel__cards--2" : ""}" data-cards></div>
      <nav class="ppanel__flow" aria-label="Move between tabs">
        ${prev ? `<button type="button" class="btn btn--ghost" data-go="${prev.key}"><i class="bi bi-arrow-left" aria-hidden="true"></i>${esc(prev.title)}</button>` : "<span></span>"}
        ${next ? `<button type="button" class="btn btn--primary" data-go="${next.key}" data-next>Next: ${esc(next.title)}<i class="bi bi-arrow-right" aria-hidden="true"></i></button>` : ""}
      </nav>`;
    panelsEl.append(el);
    const panel = { el, cards: [] };
    panels[t.key] = panel;
    const host = el.querySelector("[data-cards]");
    const onSaved = (card) => {
      const list = panel.cards;
      const target = list[list.indexOf(card) + 1];
      if (target) return Form.focusCard(target);
      const n = el.querySelector("[data-next]");
      if (n) { n.scrollIntoView({ behavior: reduce() ? "auto" : "smooth", block: "center" }); Form.flash(n); }
    };
    let row = null; // two half cards next to each other share a row
    t.cards.forEach(([kind, k, o = {}]) => {
      if (kind === "h") { row = null; host.insertAdjacentHTML("beforeend", `<p class="group-title">${esc(k)}</p>`); return; }
      let target = host;
      if (o.half) {
        if (!row || row.children.length >= 2) { row = document.createElement("div"); row.className = "prow"; host.append(row); }
        target = row;
      } else row = null;
      const made = kind === "s" ? Form.section(target, k, { onSaved, half: o.half }) : kind === "l" ? Form.list(target, k, { onSaved }) : custom[k](target, panel);
      panel.cards.push(made.card);
    });
    el.querySelector(".ppanel__flow").addEventListener("click", (e) => {
      const b = e.target.closest("[data-go]");
      if (!b) return;
      select(b.dataset.go);
      window.scrollTo({ top: $("ptabsAnchor").offsetTop - 80, behavior: reduce() ? "auto" : "smooth" });
    });
  });

  const render = (s) => { renderSummary(s); renderTabs(s); markDirty(); };
  Store.subscribe(render);
  render(Store.get());

  // first tab: from the address (#tab-key, #sec-key, #list-key), else Personal Details
  function fromHash() {
    const h = location.hash.slice(1);
    if (h.startsWith("tab-") && panels[h.slice(4)]) return select(h.slice(4));
    if (h && document.getElementById(h)) return goTo(h, h.startsWith("sec-"));
    select(current || "personal");
  }
  fromHash();
  window.addEventListener("hashchange", fromHash);
})();
