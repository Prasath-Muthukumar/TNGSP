/* Settings: contact information (read only; changed by OTP in the profile), communication preferences, language,
   password, devices where the applicant is signed in, account details. */
(() => {
  "use strict";
  if (!window.Shell) return; // not signed in: on the way to the sign-in page
  const { $, alertBox, fieldError, passwordOk, watchPasswordRules, toast } = UI;
  const esc = Form.esc;
  const date = (iso) => new Date(iso).toLocaleString("en-GB", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
  const verified = (text) => `<span class="tag tag--ok"><i class="bi bi-patch-check-fill" aria-hidden="true"></i>${text}</span>`;
  const PREFS = [
    ["sms", "SMS", "Alerts on your registered mobile number", "bi-chat-dots"],
    ["email", "Email", "Alerts and receipts to your registered email", "bi-envelope"],
    ["whatsapp", "WhatsApp", "Reminders on WhatsApp (when the service is available)", "bi-whatsapp"]
  ];
  const LANGS = [["en", "English"], ["ta", "தமிழ் (Tamil)"]];
  const prefsOf = (s) => ({ sms: true, email: true, whatsapp: false, language: "en", ...(s.prefs || {}) });

  function renderContact() {
    const s = Store.get();
    const a = s.account;
    $("contactInfo").innerHTML = `<dl class="kv kv--2">
      <div class="kv__item"><dt>Mobile number</dt><dd>${esc(Store.mask(a.mobile))} ${verified("Verified")}</dd></div>
      <div class="kv__item"><dt>Email</dt><dd>${esc(a.email)} ${verified("Verified")}</dd></div>
      <div class="kv__item"><dt>Aadhaar number</dt><dd>XXXX XXXX ${esc(a.aadhaarLast4)} ${verified("UIDAI")}</dd></div>
      <div class="kv__item"><dt>Username</dt><dd>${esc(a.username)}</dd></div></dl>
      <p class="note note--info verify-note"><i class="bi bi-info-circle" aria-hidden="true"></i><span>A new mobile number or email is verified with an OTP from the profile. The Aadhaar number cannot be changed.</span></p>`;
    $("accInfo").innerHTML = `<dl class="kv kv--2">
      <div class="kv__item"><dt>OTR number</dt><dd class="mono">${esc(a.otrNo || "-")}</dd></div>
      <div class="kv__item"><dt>File reference number</dt><dd class="mono">${esc(a.fileRef)}</dd></div>
      <div class="kv__item"><dt>Account created</dt><dd>${date(a.createdAt)}</dd></div>
      <div class="kv__item"><dt>Password last changed</dt><dd>${date(a.passwordChangedAt)}</dd></div></dl>`;
  }

  // communication preferences and language: saved when changed
  function renderPrefs() {
    const p = prefsOf(Store.get());
    $("prefForm").innerHTML = PREFS.map(([k, label, hint, icon]) => `<label class="pref">
      <span class="pref__icon" aria-hidden="true"><i class="bi ${icon}"></i></span>
      <span class="pref__text"><strong>${label}</strong><small>${hint}</small></span>
      <span class="switch"><input type="checkbox" role="switch" data-pref="${k}"${p[k] ? " checked" : ""} /><span class="switch__track" aria-hidden="true"></span></span></label>`).join("") +
      '<p class="field__hint">Messages about your OTR status and payments are always sent by SMS and email, whatever you choose here.</p>';
    $("langSeg").innerHTML = LANGS.map(([v, l]) => `<label class="seg__option"><input type="radio" name="lang" value="${v}"${p.language === v ? " checked" : ""} /><span>${l}</span></label>`).join("");
  }
  $("prefForm").addEventListener("change", (e) => {
    const k = e.target.dataset.pref;
    if (!k) return;
    const label = PREFS.find((x) => x[0] === k)[1];
    Store.commit({ module: "account", tab: "Settings", status: "Updated", title: `${label} alerts turned ${e.target.checked ? "on" : "off"}`,
      changes: [{ label: `${label} alerts`, from: e.target.checked ? "Off" : "On", to: e.target.checked ? "On" : "Off" }] }, (st) => { st.prefs = { ...prefsOf(st), [k]: e.target.checked }; });
    toast("Preference saved");
  });
  $("langSeg").addEventListener("change", (e) => {
    const before = prefsOf(Store.get()).language;
    const name = (v) => LANGS.find((x) => x[0] === v)[1];
    Store.commit({ module: "account", tab: "Settings", status: "Updated", title: "Language changed", changes: [{ label: "Language", from: name(before), to: name(e.target.value) }] },
      (st) => { st.prefs = { ...prefsOf(st), language: e.target.value }; });
    toast("Language saved");
  });

  // other devices signed in to this account (reported by the server once connected)
  let others = [];
  function renderSessions() {
    const here = Store.session.get();
    $("sessions").innerHTML = `<div class="sess"><span class="sess__icon" aria-hidden="true"><i class="bi bi-laptop"></i></span>
        <div class="sess__text">This device <small>Signed in ${here ? date(here.at) : "now"}</small></div><span class="tag tag--ok">Current</span></div>` +
      others.map((o) => `<div class="sess"><span class="sess__icon" aria-hidden="true"><i class="bi bi-phone"></i></span>
        <div class="sess__text">${esc(o.device)}<small>${esc(o.place)} · last active ${date(o.at)}</small></div></div>`).join("");
    $("btnSignOutOthers").disabled = !others.length;
  }
  $("btnSignOutOthers").addEventListener("click", () => {
    others = [];
    Store.commit({ module: "account", tab: "Settings", status: "Completed", title: "Signed out of other devices", always: true }, () => {});
    renderSessions();
    toast("Signed out of other devices");
  });

  watchPasswordRules($("newPassword"), $("pwdRules"));
  $("pwdForm").addEventListener("submit", (e) => {
    e.preventDefault();
    alertBox("pwdAlert", "");
    const cur = $("curPassword").value, next = $("newPassword").value, conf = $("confirmPassword").value;
    const list = [];
    if (!cur) list.push(["curPassword", "Enter your current password."]);
    if (!next) list.push(["newPassword", "Create a new password."]);
    else if (!passwordOk(next)) list.push(["newPassword", "The password must meet all the rules below."]);
    else if (next === cur) list.push(["newPassword", "Choose a password different from the current one."]);
    if (!conf) list.push(["confirmPassword", "Re-enter the new password."]);
    else if (conf !== next) list.push(["confirmPassword", "The passwords do not match."]);
    if (fieldError.showAll(list)) return;
    const problem = Store.changePassword(cur, next);
    if (problem) return fieldError.showAll([["curPassword", problem]]);
    Services.notify({ channel: "SMS", to: Store.get().account.mobile, text: "TNGSRP OTR: your password was changed. If this was not you, call the helpline 1800-599-1500." });
    e.target.reset();
    document.querySelectorAll("#pwdRules .is-ok").forEach((li) => li.classList.remove("is-ok"));
    alertBox("pwdAlert", "Your password has been changed. Use it the next time you sign in.", "success");
  });

  Store.subscribe(() => { renderContact(); });
  renderContact();
  renderPrefs();
  renderSessions();
})();
