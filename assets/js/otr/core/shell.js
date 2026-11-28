/* OTR v3 app shell for the signed-in pages. Exposes window.Shell.
   - fixed header: username, OTR No, status, Activate badge, sign out (and the menu button on small screens)
   - left menu (Dashboard, Profile, History, Settings), collapsible; the choice is kept in this browser
   - activation modal (fee, checklist by profile tab, declaration, payment method, payment through Services.pay);
     the OTR number is issued at registration, and the payment activates it
   - footer with links to the Recruitment portal
   A page only provides <main id="main" data-module="..."> with its own content. */
window.Shell = (() => {
  "use strict";
  const S = Schema;
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const rupees = (n) => `₹${Number(n).toFixed(2)}`;
  const main = document.getElementById("main");
  const current = main.dataset.module;
  const PORTAL = "../jobs.html"; // Recruitment portal: apply with the OTR number

  // ---------- signed in?
  if (!Store.signedIn()) {
    Store.session.end();
    location.replace(`index.html?next=${encodeURIComponent(location.pathname.split("/").pop() + location.hash)}`);
    document.documentElement.hidden = true;
    return null; // page scripts check for the shell and stop
  }

  // ---------- build the frame around <main>
  const header = document.createElement("header");
  header.className = "site-header site-header--fixed app-header";
  header.id = "siteHeader";
  header.innerHTML = `
    <div class="site-header__inner site-header__inner--wide">
      <button type="button" class="app-menu-btn" id="menuBtn" aria-label="Open the menu" aria-controls="appNav" aria-expanded="false"><i class="bi bi-list" aria-hidden="true"></i></button>
      <a class="brand" href="dashboard.html" aria-label="TNGSRP One-Time Registration, dashboard">
        <span class="brand__mark" aria-hidden="true">OTR</span>
        <span class="brand__text"><span class="brand__gov">Government of Tamil Nadu</span><span class="brand__name">Tamil Nadu Government Services Recruitment Portal</span></span>
      </a>
      <div class="account-bar">
        <div class="account-bar__item"><span class="account-bar__label">Username</span><span class="account-bar__value" id="hdrUsername"></span></div>
        <div class="account-bar__item"><span class="account-bar__label">OTR No</span><span class="account-bar__value" id="hdrOtrNo"></span></div>
        <div class="account-bar__item account-bar__item--status"><span class="account-bar__label">Status</span>
          <span class="account-bar__status"><span class="status-chip" id="hdrStatus"></span>
          <button type="button" class="activate-badge" id="btnActivate"><i class="bi bi-lightning-charge-fill" aria-hidden="true"></i>Activate</button></span></div>
        <button type="button" class="btn btn--ghost btn--sm account-bar__signout" id="btnSignOut" title="Sign out"><i class="bi bi-box-arrow-right" aria-hidden="true"></i><span>Sign out</span></button>
      </div>
    </div>`;
  const band = document.createElement("div");
  band.className = "app-band";
  band.setAttribute("aria-hidden", "true");
  const body = document.createElement("div");
  body.className = "app-body";
  const nav = document.createElement("aside");
  nav.className = "app-nav";
  nav.id = "appNav";
  nav.setAttribute("aria-label", "OTR modules");
  const scrim = document.createElement("div");
  scrim.className = "app-scrim";
  const footer = document.createElement("footer");
  footer.className = "site-footer";
  footer.innerHTML = `<div class="site-footer__inner site-footer__inner--wide">
    <span>&copy; 2026 Tamil Nadu Government Services Recruitment Portal, Government of Tamil Nadu</span>
    <span class="app-footer__demo"><a href="../index.html">Portal home</a> · <a href="${PORTAL}">Recruitments</a></span></div>`;
  main.classList.add("app-main");
  main.before(header, band, body);
  body.append(nav, main);
  body.after(footer);
  document.body.append(scrim);
  const skip = document.createElement("a");
  skip.className = "skip-link";
  skip.href = "#main";
  skip.textContent = "Skip to the content";
  document.body.prepend(skip);
  main.tabIndex = -1;

  // ---------- menu
  const NAV_KEY = "otr-v3-nav";
  const collapsed = () => document.body.classList.contains("nav-collapsed");
  function setCollapsed(on) {
    document.body.classList.toggle("nav-collapsed", on);
    try { localStorage.setItem(NAV_KEY, on ? "collapsed" : "open"); } catch { /* preview only */ }
    const b = nav.querySelector("[data-collapse]");
    if (b) {
      b.setAttribute("aria-expanded", String(!on));
      b.setAttribute("aria-label", on ? "Expand the menu" : "Collapse the menu");
      b.title = on ? "Expand the menu" : "Collapse the menu";
    }
  }
  function renderNav(s) {
    const pct = S.completion(s);
    const links = S.MODULES.map((m) => {
      let badge = "";
      if (m.key === "profile") badge = pct.overall.pct >= 100 ? '<span class="nav-badge nav-badge--ok" title="Profile complete"><i class="bi bi-check-lg" aria-hidden="true"></i></span>' : `<span class="nav-badge" title="Profile ${pct.overall.pct}% complete">${pct.overall.pct}%</span>`;
      const here = m.key === current;
      return `<a class="app-nav__link${here ? " is-current" : ""}" href="${m.page}" title="${esc(m.title)}"${here ? ' aria-current="page"' : ""}>
        <i class="bi ${m.icon}" aria-hidden="true"></i><span class="app-nav__label">${esc(m.title)}</span>${badge}</a>`;
    }).join("");
    nav.innerHTML = `<div class="app-nav__card">
        <button type="button" class="app-nav__collapse" data-collapse aria-controls="appNav"><i class="bi bi-layout-sidebar-inset" aria-hidden="true"></i><span class="app-nav__label">Collapse menu</span></button>
        ${links}
        <a class="app-nav__link" href="${PORTAL}" title="Recruitment portal: apply with your OTR number"><i class="bi bi-briefcase" aria-hidden="true"></i><span class="app-nav__label">Recruitments</span></a></div>
      <div class="app-nav__card app-nav__overall"><div class="who__progress-row"><span>Profile complete</span><strong>${pct.overall.pct}%</strong></div>
      <div class="progress"><span class="progress__bar" style="width:${pct.overall.pct}%"></span></div>
      <p class="app-nav__meta">${pct.overall.completed} of ${pct.overall.tabs} sections complete</p></div>`;
    nav.querySelector("[data-collapse]").addEventListener("click", () => setCollapsed(!collapsed()));
    setCollapsed(collapsed());
  }
  try { if (localStorage.getItem(NAV_KEY) === "collapsed") document.body.classList.add("nav-collapsed"); } catch { /* preview only */ }
  function renderHeader(s) {
    const a = s.account;
    document.getElementById("hdrUsername").textContent = a.username;
    const no = document.getElementById("hdrOtrNo");
    no.textContent = a.otrNo || "-";
    const st = document.getElementById("hdrStatus");
    st.textContent = a.status === "ACTIVE" ? "Active" : "Inactive";
    st.className = `status-chip ${a.status === "ACTIVE" ? "status-chip--active" : "status-chip--inactive"}`;
    document.getElementById("btnActivate").classList.toggle("d-none", a.status === "ACTIVE");
  }
  const render = (s) => { renderHeader(s); renderNav(s); };
  Store.subscribe(render);
  render(Store.get());

  // header shadow, sign out, demo reset
  const onScroll = () => header.classList.toggle("is-scrolled", window.scrollY > 4);
  window.addEventListener("scroll", onScroll, { passive: true });
  onScroll();
  document.getElementById("btnSignOut").addEventListener("click", () => { Store.signOut(); location.href = "index.html"; });

  // ---------- menu as a drawer on small screens
  const menuBtn = document.getElementById("menuBtn");
  function drawer(open) {
    document.body.classList.toggle("nav-open", open);
    menuBtn.setAttribute("aria-expanded", String(open));
    if (open) nav.querySelector(".app-nav__link")?.focus();
  }
  menuBtn.addEventListener("click", () => drawer(!document.body.classList.contains("nav-open")));
  scrim.addEventListener("click", () => drawer(false));
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && document.body.classList.contains("nav-open")) { drawer(false); menuBtn.focus(); } });

  // ---------- activation
  const modal = document.createElement("dialog");
  modal.className = "modal";
  modal.id = "activateModal";
  modal.setAttribute("aria-labelledby", "activateTitle");
  // Declaration and consent shown before payment (wording to be confirmed by TNGSRP before go-live).
  const CONSENT_VERSION = "2026.1";
  const TERMS = [
    "I declare that all the details in my One-Time Registration (OTR) profile, and the documents I have uploaded or verified, are true, complete and correct to the best of my knowledge.",
    "I understand that if any detail is found to be false, incorrect or hidden at any stage, my OTR may be cancelled, my application for any recruitment may be rejected, and action may be taken under the law.",
    "I understand that my OTR number is valid for 5 years from the date of activation. It does not by itself make me eligible for any post; eligibility is decided for each recruitment as per its notification.",
    "I consent to the Tamil Nadu Government Services Recruitment Portal processing my personal data, including the details received through my Aadhaar e-KYC and the certificates verified through e-Sevai, for registration, verification and recruitment, in line with the Digital Personal Data Protection Act, 2023. My Aadhaar number is not stored in clear text.",
    "I agree that SMS and email sent to my registered mobile number and email are valid communication, and I will keep them up to date.",
    "I understand that the activation fee is paid online through the authorised payment gateway and is not refundable or transferable once paid.",
    "I may update my details after activation, except my Aadhaar number. Every change is recorded in my profile history and may be checked during recruitment."
  ];
  modal.innerHTML = `
    <div class="modal__head"><h2 class="modal__title" id="activateTitle">Activate your OTR</h2>
      <button type="button" class="modal__close" data-close aria-label="Close"><i class="bi bi-x-lg" aria-hidden="true"></i></button></div>
    <div data-view="pay">
      <div class="modal__body">
        <p class="modal__lead">Your OTR number <strong data-otr-no-pay></strong> becomes active as soon as you accept the declaration and pay the activation fee. It is then valid for 5 years, and you apply for every recruitment with it.</p>
        <div class="alert alert--error d-none" data-pay-error role="alert"></div>
        <div class="act-summary">
          <p class="checklist__title">Your details</p>
          <dl class="kv kv--2" data-summary></dl>
        </div>
        <div class="fee-card">
          <div class="fee-card__row"><span>Community</span><strong data-fee="label"></strong></div>
          <div class="fee-card__row"><span>Applicable rule</span><strong data-fee="rule"></strong></div>
          <div class="fee-card__total"><span>Activation fee</span><strong data-fee="amount"></strong></div>
        </div>
        <div class="checklist"><p class="checklist__title">Profile completion</p><ul class="checklist__list" data-checklist></ul></div>
        <fieldset class="paymode" data-fee-only><legend class="checklist__title">Payment method</legend>
          <div class="seg seg--inline">${["UPI", "Net banking", "Debit / credit card"].map((m, i) => `<label class="seg__option"><input type="radio" name="payMode" value="${m}"${i ? "" : " checked"} /><span>${m}</span></label>`).join("")}</div></fieldset>
        <section class="terms" aria-labelledby="termsTitle">
          <p class="checklist__title" id="termsTitle">Declaration and consent <span class="terms__ver">Version ${CONSENT_VERSION}</span></p>
          <ol class="terms__list" tabindex="0" aria-label="Declaration and consent text">${TERMS.map((t) => `<li>${esc(t)}</li>`).join("")}</ol>
        </section>
        <div class="terms__checks">
          <label class="check"><input type="checkbox" data-consent="declare" /><span>I have read the declaration. The details in my profile are true, complete and correct.</span></label>
          <label class="check"><input type="checkbox" data-consent="data" /><span>I consent to my personal data, including my Aadhaar e-KYC details, being used for registration, verification and recruitment as described above.</span></label>
          <label class="check" data-fee-only><input type="checkbox" data-consent="fee" /><span>I understand that the activation fee is not refundable or transferable once paid.</span></label>
        </div>
      </div>
      <div class="modal__foot"><button type="button" class="btn btn--ghost" data-close>Not now</button>
        <button type="button" class="btn btn--primary" data-pay disabled><i class="bi bi-credit-card" aria-hidden="true"></i><span data-pay-text></span></button></div>
    </div>
    <div data-view="done" class="d-none">
      <div class="modal__body modal__body--center">
        <div class="done__icon" aria-hidden="true"><i class="bi bi-check-lg"></i></div>
        <p class="modal__lead">Your OTR is now active.</p>
        <div class="done__ref"><span class="done__ref-label">Your OTR number</span><span class="done__ref-value" data-otr-no></span><span class="done__ref-label" data-valid></span></div>
        <p class="modal__lead">Use this OTR number and your password to apply for TNGSRP recruitments.</p>
      </div>
      <div class="modal__foot"><button type="button" class="btn btn--ghost" data-close>Done</button>
        <a class="btn btn--primary" href="${PORTAL}"><i class="bi bi-briefcase" aria-hidden="true"></i>Apply for recruitments</a></div>
    </div>`;
  document.body.append(modal);
  const q = (sel) => modal.querySelector(sel);
  const consents = () => [...modal.querySelectorAll("[data-consent]")].filter((c) => !c.closest(".d-none"));
  const allAccepted = () => consents().every((c) => c.checked);

  function fillActivation(root, s) {
    const f = S.fee(s);
    const pct = S.completion(s);
    const p = S.valuesOf(s, "personal");
    q("[data-otr-no-pay]").textContent = s.account.otrNo || "";
    q("[data-pay-error]").classList.add("d-none");
    q("[data-summary]").innerHTML = [
      ["Name", p.fullName || s.ekyc.name], ["Date of birth", S.dmy(s.ekyc.dob)], ["Gender", s.ekyc.genderLabel], ["Father's name", p.fatherName],
      ["Mobile", Store.mask(s.account.mobile)], ["Email", s.account.email]
    ].map(([k, v]) => `<div class="kv__item"><dt>${k}</dt><dd>${v ? esc(v) : '<span class="kv__empty">Not added</span>'}</dd></div>`).join("");
    root.querySelector('[data-fee="label"]').textContent = f.label;
    root.querySelector('[data-fee="rule"]').textContent = f.rule;
    root.querySelector('[data-fee="amount"]').textContent = f.amount ? rupees(f.amount) : "No fee";
    root.querySelector("[data-pay-text]").textContent = f.amount ? `Pay ${rupees(f.amount)}` : "Activate now";
    modal.querySelectorAll("[data-fee-only]").forEach((el) => el.classList.toggle("d-none", !f.amount));
    root.querySelector("[data-checklist]").innerHTML = S.TABS.filter((t) => !t.summary).map((t) =>
      `<li class="${pct[t.key].status === "complete" ? "is-ok" : ""}"><a href="profile.html#tab-${t.key}">${esc(t.title)}</a><span class="checklist__pct">${pct[t.key].pct}%</span></li>`).join("");
    root.querySelector("[data-pay]").disabled = !allAccepted();
  }
  function openActivation() {
    const s = Store.get();
    if (s.account.status === "ACTIVE") return;
    modal.querySelectorAll("[data-consent]").forEach((c) => (c.checked = false));
    fillActivation(modal, s);
    q('[data-view="pay"]').classList.remove("d-none");
    q('[data-view="done"]').classList.add("d-none");
    modal.showModal();
  }
  const dmyDate = (d) => d.toLocaleDateString("en-GB").replace(/\//g, "-");
  /** Records the consent, takes the activation fee through the payment gateway and activates the OTR number. */
  async function pay(btn, done, mode) {
    const s = Store.get();
    const f = S.fee(s);
    const label = btn.querySelector("[data-pay-text]");
    const fail = (msg) => {
      const box = q("[data-pay-error]");
      box.textContent = msg;
      box.classList.remove("d-none");
      btn.disabled = !allAccepted();
      label.textContent = f.amount ? `Pay ${rupees(f.amount)}` : "Activate now";
    };
    q("[data-pay-error]").classList.add("d-none");
    btn.disabled = true;
    label.textContent = "Processing...";
    const stamp = Date.now().toString();
    let gateway = null;
    if (f.amount) {
      const p = S.valuesOf(s, "personal");
      try {
        gateway = await Services.pay({ amount: f.amount, purpose: "OTR activation fee", reference: s.account.fileRef, mode,
          payer: { name: p.fullName || s.ekyc.name, id: s.account.fileRef, mobile: s.account.mobile, email: s.account.email } });
      } catch (e) {
        return fail(e && e.message ? e.message : "The payment was not completed. No amount has been taken; please try again.");
      }
      if (!gateway || gateway.status !== "SUCCESS") return fail("The payment was not completed. No amount has been taken; please try again.");
    }
    const at = new Date().toISOString();
    const payment = { ref: `OTRPAY${stamp.slice(-8)}`, txn: gateway ? gateway.txnId : null, bankRef: gateway ? gateway.bankRef : null,
      receiptNo: `RCPT${new Date().getFullYear()}${stamp.slice(-6)}`, amount: f.amount, rule: f.rule,
      mode: f.amount ? (gateway && gateway.mode) || mode || "UPI" : "Not applicable (no fee)", status: "SUCCESS", purpose: "OTR activation", date: at };
    const until = new Date();
    until.setFullYear(until.getFullYear() + 5);
    // The OTR number was issued at registration; in the live system the server activates it when the payment is confirmed.
    const otrNo = s.account.otrNo || OtrDirectory.issueOtrNumber(s.ekyc.gender);
    Store.commit({ module: "activation", tab: "Payment Details", status: "Activated", title: "OTR activated", changes: [
      { label: "Status", from: "Inactive", to: "Active" }, { label: "Valid until", from: "", to: dmyDate(until) },
      { label: "Declaration and consent", from: "", to: `Accepted (version ${CONSENT_VERSION})` },
      { label: "Activation fee", from: "", to: f.amount ? `${rupees(f.amount)} paid` : `No fee (${f.rule})` }] }, (st) => {
      st.account.otrNo = otrNo;
      st.account.status = "ACTIVE";
      st.account.validUntil = until.toISOString().slice(0, 10);
      st.account.activatedOn = at;
      st.account.consent = { version: CONSENT_VERSION, at };
      st.account.payment = payment;
      (st.payments = st.payments || []).unshift(payment);
    });
    const msg = `TNGSRP: your OTR is active. OTR No ${otrNo}, valid until ${dmyDate(until)}. Use it to apply for TNGSRP recruitments.`;
    Services.notify({ channel: "SMS", to: s.account.mobile, text: msg });
    Services.notify({ channel: "EMAIL", to: s.account.email, text: msg });
    done(otrNo, dmyDate(until));
  }
  modal.addEventListener("change", (e) => { if (e.target.matches("[data-consent]")) q("[data-pay]").disabled = !allAccepted(); });
  q("[data-pay]").addEventListener("click", () => pay(q("[data-pay]"), (no, until) => {
    q("[data-pay-text]").textContent = "Pay";
    q("[data-otr-no]").textContent = no;
    q("[data-valid]").textContent = `Valid until ${until}`;
    q('[data-view="pay"]').classList.add("d-none");
    q('[data-view="done"]').classList.remove("d-none");
  }, (modal.querySelector('[name="payMode"]:checked') || {}).value));
  modal.querySelectorAll("[data-close]").forEach((b) => b.addEventListener("click", () => modal.close()));
  modal.addEventListener("click", (e) => { if (e.target === modal) modal.close(); });
  document.getElementById("btnActivate").addEventListener("click", openActivation);

  return { render, openActivation, fillActivation, pay, esc, rupees, dmyDate };
})();
