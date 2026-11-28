/* OTR sign-in page.
   - Password sign-in (with the security code) is checked against the OTR accounts (OtrDirectory).
   - OTP sign-in sends and checks the OTP through Services (assets/js/shared/services.js).
   - The message after "Send OTP" never says whether the ID exists. */
(() => {
  "use strict";
  const { $, alertBox, fieldError, digitsOnly, captcha } = UI;
  const show = (text, type) => alertBox("loginAlert", text, type);
  const tabs = [$("tabPassword"), $("tabOtp")];
  const panels = { tabPassword: $("panelPassword"), tabOtp: $("panelOtp") };
  let otpMode = false;

  // already signed in: straight to the dashboard
  if (Store.signedIn()) { location.replace("dashboard.html"); return; }

  // ---------- Password / OTP switch
  function selectTab(tab, focus) {
    tabs.forEach((t) => {
      const on = t === tab;
      t.setAttribute("aria-selected", String(on));
      t.tabIndex = on ? 0 : -1;
      panels[t.id].classList.toggle("d-none", !on);
    });
    otpMode = tab.id === "tabOtp";
    if (focus) tab.focus();
    show("");
    fieldError.clearAll();
  }
  tabs.forEach((t, i) => {
    t.addEventListener("click", () => selectTab(t, false));
    t.addEventListener("keydown", (e) => {
      if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
      e.preventDefault();
      selectTab(tabs[(i + (e.key === "ArrowRight" ? 1 : tabs.length - 1)) % tabs.length], true);
    });
  });

  const code = captcha("captchaImage", "captchaInput", "refreshCaptcha");

  // ---------- OTP
  let otp = null; // { ref, channel, to, username }
  $("btnSendOtp").addEventListener("click", async () => {
    fieldError.clearAll();
    const id = $("loginIdentifier").value.trim();
    if (id.length < 3) return fieldError.showAll([["loginIdentifier", "Enter your registered ID first."]]);
    const channel = $("otpChannel").value === "EMAIL" ? "EMAIL" : "SMS";
    const where = channel === "EMAIL" ? "registered email" : "registered mobile number";
    const s = OtrDirectory.find(id);
    otp = null;
    if (s) {
      const to = channel === "EMAIL" ? s.account.email : s.account.mobile;
      try {
        const r = await Services.sendOtp({ channel, to, purpose: "OTR sign-in" });
        otp = { ref: r && r.ref, channel, to, username: s.account.username };
      } catch (e) {
        return show(e.message, "error");
      }
    }
    show(`If ${id} is registered, an OTP has been sent to its ${where}.`, "info");
    $("otpStatus").textContent = "Did not get it? Check the mobile number or email, then send again.";
    $("loginOtp").focus();
  });
  digitsOnly($("loginOtp"), 6);

  if (new URLSearchParams(location.search).has("next")) show("Please sign in to continue.", "info");

  // ---------- submit
  $("loginForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    show("");
    const id = $("loginIdentifier").value.trim();
    const problems = [];
    if (id.length < 3) problems.push(["loginIdentifier", "Enter your mobile number, email, username, OTR number or file reference number."]);
    if (otpMode) {
      if (!/^\d{6}$/.test($("loginOtp").value)) problems.push(["loginOtp", "Enter the 6-digit OTP."]);
    } else {
      if (!$("loginPassword").value) problems.push(["loginPassword", "Enter your password."]);
      if (!$("captchaInput").value.trim()) problems.push(["captchaInput", "Enter the security code shown in the image."]);
    }
    if (fieldError.showAll(problems)) return;

    if (otpMode) {
      const s = OtrDirectory.find(id);
      if (!otp || !s || s.account.username !== otp.username) return show("Send an OTP to your registered mobile number or email first.", "error");
      let ok = false;
      try {
        ok = await Services.verifyOtp({ ref: otp.ref, channel: otp.channel, to: otp.to, code: $("loginOtp").value });
      } catch (err) {
        return show(err.message, "error");
      }
      if (!ok) return fieldError.showAll([["loginOtp", "The OTP is not correct. Check it and try again."]]);
      Store.signInVerified(otp.username);
    } else {
      if (!code.check($("captchaInput").value)) return fieldError.showAll([["captchaInput", "The security code does not match. Enter the new code shown."]]);
      const r = Store.signIn(id, $("loginPassword").value);
      if (!r.ok) {
        code.refresh();
        if (r.reason === "LOCKED") {
          const mins = Math.max(1, Math.ceil((r.until - Date.now()) / 60000));
          return show(`Too many wrong attempts. Try again after ${mins} minute${mins === 1 ? "" : "s"}, or reset your password.`, "error");
        }
        return show(`The registered ID or password is not correct.${r.left ? ` ${r.left} attempt${r.left === 1 ? "" : "s"} left.` : ""}`, "error");
      }
    }
    const next = new URLSearchParams(location.search).get("next");
    location.href = next && /^[a-z-]+\.html(#[\w-]*)?$/.test(next) ? next : "dashboard.html";
  });
})();
