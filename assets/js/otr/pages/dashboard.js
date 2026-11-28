/* OTR dashboard: who and how far, OTR status and activation, profile sections, pending actions, documents and
   verification, recent updates and recruitment notifications. */
(() => {
  "use strict";
  if (!window.Shell) return; // not signed in: on the way to the sign-in page
  const { $ } = UI;
  const S = Schema, esc = Form.esc;
  const dmy = (iso) => (iso ? new Date(iso).toLocaleDateString("en-GB").replace(/\//g, "-") : "");
  const ago = (ts) => {
    const m = Math.round((Date.now() - new Date(ts)) / 60000);
    if (m < 1) return "just now";
    if (m < 60) return `${m} min ago`;
    const h = Math.round(m / 60);
    return h < 24 ? `${h} h ago` : dmy(ts);
  };
  const ICON = { registration: "bi-person-plus", profile: "bi-person-vcard", documents: "bi-folder2-open", activation: "bi-lightning-charge", account: "bi-gear" };
  const STATE = { complete: ["Complete", "ok"], incomplete: ["In progress", "warn"], pending: ["Not started", "muted"] };
  const NOTICES = "../jobs.html"; // Recruitment portal

  function render() {
    const s = Store.get();
    const a = s.account;
    const pct = S.completion(s);
    const items = S.verificationItems(s);
    const n = (k) => items.filter((i) => i.status === k).length;
    const name = (s.sections.personal && s.sections.personal.fullName) || s.ekyc.name;
    const active = a.status === "ACTIVE";
    const f = S.fee(s);
    const steps = S.nextSteps(s);
    const photo = s.docs["photos.photo"];

    $("dash").innerHTML = `
    <div class="dash-hero">
      <section class="card hero-card" aria-labelledby="heroName">
        <div class="hero-card__avatar" aria-hidden="true">${photo && photo.thumb ? `<img src="${photo.thumb}" alt="" />` : esc(name.split(/\s+/).map((w) => w[0]).join("").slice(0, 2))}</div>
        <div class="hero-card__text">
          <p class="hero-card__hello">Welcome back</p>
          <h1 class="hero-card__name" id="heroName">${esc(name)}</h1>
          <div class="hero-card__meta"><span>OTR No <strong>${esc(a.otrNo || "-")}</strong></span></div>
          <div class="hero-card__actions">
            ${steps.length ? `<a class="btn btn--primary" href="${steps[0].page}"><i class="bi bi-arrow-right-circle" aria-hidden="true"></i>Continue: ${esc(steps[0].title)}</a>` : '<a class="btn btn--primary" href="profile.html#tab-preview"><i class="bi bi-eye" aria-hidden="true"></i>Preview profile</a>'}
            <a class="btn btn--outline" href="profile.html"><i class="bi bi-person-vcard" aria-hidden="true"></i>Open profile</a>
          </div>
        </div>
        <div class="ring" style="--p:${pct.overall.pct}" role="img" aria-label="Profile ${pct.overall.pct}% complete"><div class="ring__inner"><div><div class="ring__pct">${pct.overall.pct}%</div><div class="ring__label">complete</div></div></div></div>
      </section>

      <section class="card status-card" id="activate" aria-labelledby="statusTitle">
        <div class="card__head"><h2 class="card__title" id="statusTitle"><i class="bi bi-lightning-charge" aria-hidden="true"></i>OTR status</h2>
          <span class="status-chip ${active ? "status-chip--active" : "status-chip--inactive"}">${active ? "Active" : "Inactive"}</span></div>
        <div class="status-card__row"><span>OTR number</span><strong class="status-card__otr">${esc(a.otrNo || "-")}</strong></div>
        ${active ? `
          <div class="status-card__row"><span>Valid until</span><strong>${dmy(a.validUntil)}</strong></div>
          <div class="status-card__row"><span>Activation fee</span><strong>${a.payment.amount ? Shell.rupees(a.payment.amount) + " paid" : "No fee (" + esc(a.payment.rule) + ")"}</strong></div>
          <div class="status-card__row"><span>Receipt</span><strong><a href="profile.html#tab-payment">${esc(a.payment.receiptNo || "View payment")}</a></strong></div>
          <div class="note note--ok"><i class="bi bi-patch-check" aria-hidden="true"></i><span>You can apply for TNGSRP recruitments with your OTR number. You can still update your details, except your Aadhaar number.</span></div>` : `
          <div class="status-card__row"><span>Applicable rule</span><strong>${esc(f.rule)}</strong></div>
          <div class="status-card__row"><span>Activation fee</span><strong>${f.amount ? Shell.rupees(f.amount) : "No fee"}</strong></div>
          <p class="modal__lead">Your OTR number is not active yet. Review your profile, accept the declaration and ${f.amount ? "pay the fee" : "confirm"} to activate it; you can then apply with it, and it is valid for 5 years.</p>
          <a class="btn btn--gold btn--block" href="profile.html#tab-payment"><i class="bi bi-credit-card-2-front" aria-hidden="true"></i>Review &amp; Pay</a>`}
      </section>
    </div>

    <section aria-labelledby="secTitle">
      <div class="group-row"><p class="group-title" id="secTitle">Profile sections</p><span class="group-row__meta">${pct.overall.completed} of ${pct.overall.tabs} complete</span></div>
      <div class="mod-grid mod-grid--4">
        ${S.TABS.filter((t) => !t.summary).map((t) => {
          const p = pct[t.key];
          const [label, kind] = STATE[p.status];
          return `<a class="card mod-card${p.status === "complete" ? " is-done" : ""}" href="profile.html#tab-${t.key}">
            <div class="mod-card__top"><span class="mod-card__icon" aria-hidden="true"><i class="bi ${p.status === "complete" ? "bi-check-lg" : t.icon}"></i></span>
              <div><p class="mod-card__title">${esc(t.title)}</p><span class="tag tag--${kind}">${label}</span></div></div>
            <div class="progress"><span class="progress__bar" style="width:${p.pct}%"></span></div>
            <div class="mod-card__foot"><span>${p.filled} of ${p.total} details</span><strong>${p.pct}%</strong></div></a>`;
        }).join("")}
      </div>
    </section>

    <div class="dash-cols">
      <section class="card" aria-labelledby="stepsTitle">
        <div class="card__head"><h2 class="card__title" id="stepsTitle"><i class="bi bi-list-check" aria-hidden="true"></i>Pending actions</h2><span class="tag tag--${steps.length ? "warn" : "ok"}">${steps.length || "None"}</span></div>
        ${steps.length ? `<ul class="steps-list">${steps.slice(0, 6).map((x) => `<li><a href="${x.page}"><i class="bi ${x.icon}" aria-hidden="true"></i>
          <span class="steps-list__text">${esc(x.title)}<small>${esc(x.tabTitle)} · ${x.left ? `${x.left} detail${x.left === 1 ? "" : "s"} still to add` : "Not added yet"}</small></span><i class="bi bi-chevron-right" aria-hidden="true"></i></a></li>`).join("")}</ul>
          ${steps.length > 6 ? `<p class="card__more"><a href="profile.html#tab-preview">and ${steps.length - 6} more in the preview</a></p>` : ""}`
          : `<div class="note note--ok"><i class="bi bi-check2-circle" aria-hidden="true"></i><span>${active ? "Your profile is complete and your OTR is active." : "Your profile is complete. Preview it and activate your OTR."}</span></div>`}
        ${!active && !s.review ? '<a class="steps-extra" href="profile.html#tab-preview"><i class="bi bi-eye" aria-hidden="true"></i>Preview and confirm your details</a>' : ""}
      </section>
      <div class="app-main">
        <section class="card" aria-labelledby="verTitle">
          <div class="card__head"><h2 class="card__title" id="verTitle"><i class="bi bi-shield-check" aria-hidden="true"></i>Documents &amp; verification</h2><a class="card__link" href="profile.html#tab-documents">Documents</a></div>
          <div class="vcounts">
            <div class="vcount vcount--ok"><strong>${n("VERIFIED")}</strong><span>Verified</span></div>
            <div class="vcount vcount--info"><strong>${n("UPLOADED")}</strong><span>Uploaded</span></div>
            <div class="vcount vcount--warn"><strong>${n("MISSING")}</strong><span>Not provided</span></div>
          </div>
        </section>
        <section class="card notice-card" aria-labelledby="noticeTitle">
          <div class="card__head"><h2 class="card__title" id="noticeTitle"><i class="bi bi-megaphone" aria-hidden="true"></i>Recruitment notifications</h2></div>
          <p class="modal__lead">${active ? "Your OTR is active. Open the notifications to apply with your OTR number." : "Read the open recruitments now. You can apply once your OTR is active."}</p>
          <a class="btn ${active ? "btn--primary" : "btn--outline"}" href="${NOTICES}"><i class="bi bi-briefcase" aria-hidden="true"></i>${active ? "Apply for recruitments" : "View notifications"}</a>
        </section>
      </div>
    </div>

    <section class="card" aria-labelledby="actTitle">
      <div class="card__head"><h2 class="card__title" id="actTitle"><i class="bi bi-clock-history" aria-hidden="true"></i>Recent updates</h2><a class="card__link" href="history.html">Full history</a></div>
      <ul class="timeline">${s.history.slice(0, 5).map((h) => `<li class="timeline__item">
        <span class="timeline__dot${h.module === "activation" ? " timeline__dot--gold" : h.status === "Verified" ? " timeline__dot--ok" : ""}" aria-hidden="true"><i class="bi ${ICON[h.module] || "bi-pencil"}"></i></span>
        <div class="timeline__body"><p class="timeline__title">${esc(h.title)}</p><p class="timeline__meta">${ago(h.ts)}${h.tab ? ` · ${esc(h.tab)}` : ""}${h.changes.length ? ` · ${h.changes.length} change${h.changes.length === 1 ? "" : "s"}` : ""}</p></div></li>`).join("")}</ul>
    </section>`;
  }
  Store.subscribe(render);
  render();
  if (location.hash === "#activate" && Store.get().account.status !== "ACTIVE") location.replace("profile.html#tab-payment");
})();
