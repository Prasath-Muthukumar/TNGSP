/* OTR registration.
   Step 1 Personal Info (full name, DOB, father's name), Step 2 Verification (mobile + email OTP),
   Step 3 Authentication (Aadhaar OTP e-KYC + consent), Step 4 Setup (username + password + captcha).
   OTPs and the Aadhaar e-KYC go through Services (assets/js/shared/services.js); the account is created in
   OtrDirectory, which issues the OTR number at once; the number is activated later, when the fee is paid. */
(() => {
  "use strict";
  const { $, alertBox, fieldError, digitsOnly, resendTimer, passwordOk, watchPasswordRules, captcha } = UI;
  const show = (text, type) => alertBox("formAlert", text, type);
  const form = $("regForm");
  const sections = [...form.querySelectorAll(".step")];
  const stepItems = [...document.querySelectorAll(".steps__item")];
  const LAST = stepItems.length - 1; // index of Setup (3); next section (4) is the "done" screen
  const RESEND_SEC = 30;

  const FIELDS = {
    mobile: { name: "mobile number", channel: "SMS", test: /^[6-9]\d{9}$/, bad: "Enter a valid 10-digit mobile number.", mask: (v) => `+91 ${v.slice(0, 2)}XXXXXX${v.slice(-2)}` },
    email: { name: "email", channel: "EMAIL", test: /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/, bad: "Enter a valid email address.", mask: (v) => v.replace(/^(.).*(@.*)$/, "$1****$2") },
    aadhaar: { name: "Aadhaar number", channel: "AADHAAR", test: /^[2-9]\d{11}$/, bad: "Enter a valid 12-digit Aadhaar number.", mask: () => "your Aadhaar-linked mobile" }
  };
  const verified = { mobile: false, email: false, aadhaar: false };
  const sent = {}; // per field: { ref, to }
  const stopTimer = {}; // per field: stops its resend countdown
  let current = 0;

  const cap = (s) => s[0].toUpperCase() + s.slice(1);
  const val = (id) => $(id).value.trim();
  const sendBtn = (f) => form.querySelector(`[data-send="${f}"]`);
  const otpRow = (f) => form.querySelector(`[data-otp-row="${f}"]`);
  const otpInput = (f) => $(`otp${cap(f)}`);
  function status(f, text, ok) {
    const el = form.querySelector(`[data-status="${f}"]`);
    el.textContent = text;
    el.classList.toggle("is-ok", Boolean(ok));
  }

  // already signed in on this tab: go to the dashboard
  if (Store.signedIn()) { location.replace("dashboard.html"); return; }

  // ---------- steps
  function go(step, initial = false) {
    current = step;
    sections.forEach((s) => s.classList.toggle("d-none", Number(s.dataset.step) !== step));
    stepItems.forEach((li, i) => {
      li.classList.toggle("is-current", i === step);
      li.classList.toggle("is-done", i < step);
      const btn = li.querySelector("button");
      btn.disabled = i >= step;
      if (i === step) btn.setAttribute("aria-current", "step"); else btn.removeAttribute("aria-current");
    });
    const finished = step > LAST;
    document.querySelector(".reg").classList.toggle("is-finished", finished);
    $("stepCount").textContent = finished ? "Registration complete" : `Step ${step + 1} of ${LAST + 1}`;
    $("stepTitle").textContent = sections[step].dataset.title;
    $("btnBack").classList.toggle("d-none", step === 0);
    $("btnNext").innerHTML = step === LAST ? "Create account" : 'Continue<i class="bi bi-arrow-right" aria-hidden="true"></i>';
    show("");
    fieldError.clearAll();
    if (initial) return;
    $("stepTitle").focus({ preventScroll: true });
    document.querySelector(".reg").scrollIntoView({ behavior: "smooth", block: "start" });
  }
  stepItems.forEach((li, i) => li.querySelector("button").addEventListener("click", () => go(i)));
  $("btnBack").addEventListener("click", () => go(current - 1));

  // ---------- verify with OTP
  function resetSendButton(f, label = "Send OTP") {
    if (stopTimer[f]) stopTimer[f]();
    const btn = sendBtn(f);
    btn.disabled = false;
    btn.textContent = label;
  }
  function countdown(f) {
    if (stopTimer[f]) stopTimer[f]();
    stopTimer[f] = resendTimer(sendBtn(f), RESEND_SEC);
  }
  async function sendOtp(f) {
    if (verified[f]) return change(f);
    const v = val(f);
    if (!FIELDS[f].test.test(v)) return fieldError.showAll([[f, v ? FIELDS[f].bad : `Enter your ${FIELDS[f].name}.`]]);
    const dup = OtrDirectory.duplicate({ [f]: v });
    if (dup) return fieldError.showAll([[f, dup[1]]]);
    fieldError.clear($(f));
    const btn = sendBtn(f);
    btn.disabled = true;
    try {
      const r = await Services.sendOtp({ channel: FIELDS[f].channel, to: v, purpose: "OTR registration" });
      sent[f] = { ref: r && r.ref, to: v };
    } catch (e) {
      btn.disabled = false;
      return fieldError.showAll([[f, e.message]]);
    }
    otpRow(f).classList.remove("d-none");
    otpInput(f).value = "";
    status(f, `OTP sent to ${FIELDS[f].mask(v)}.`);
    countdown(f);
    otpInput(f).focus();
  }

  const dobInput = $("dob");
const openDobBtn = $("openDobPicker");
if (dobInput && openDobBtn) {
  openDobBtn.addEventListener("click", () => {
    dobInput.focus();
    if (typeof dobInput.showPicker === "function") {
      try { dobInput.showPicker(); } catch { /* ignore if blocked by browser */ }
    }
  });
}
  async function checkOtp(f) {
    const input = otpInput(f);
    if (!/^\d{6}$/.test(input.value)) return fieldError.showAll([[input, "Enter the 6-digit OTP."]]);
    const s = sent[f];
    if (!s || s.to !== val(f)) return fieldError.showAll([[input, "Send a new OTP for this number."]]);
    let ok = false;
    try {
      if (f === "aadhaar") {
        const xml = await Services.aadhaarKyc({ aadhaar: s.to, ref: s.ref, code: input.value });
        kyc = Ekyc.parse(xml);
        ok = true;
      } else {
        ok = await Services.verifyOtp({ ref: s.ref, channel: FIELDS[f].channel, to: s.to, code: input.value });
      }
    } catch (e) {
      return fieldError.showAll([[input, e.message]]);
    }
    if (!ok) return fieldError.showAll([[input, "The OTP is not correct. Check it and try again."]]);
    verified[f] = true;
    if (stopTimer[f]) stopTimer[f]();
    otpRow(f).classList.add("d-none");
    $(f).readOnly = true;
    $(f).closest(".field").classList.add("is-verified");
    fieldError.clear($(f));
    resetSendButton(f, "Change");
    status(f, `${cap(FIELDS[f].name)} verified`, true);
    if (f === "aadhaar") showKyc();
  }
  function change(f) {
    verified[f] = false;
    delete sent[f];
    $(f).readOnly = false;
    $(f).closest(".field").classList.remove("is-verified");
    resetSendButton(f);
    status(f, "");
    if (f === "aadhaar") {
      kyc = null;
      $("kyc").classList.add("d-none");
      $("consentBox").classList.add("d-none");
      $("consent").checked = false;
    }
    $(f).focus();
  }
  /** e-KYC details read from the UIDAI response. */
  let kyc = null;
  function showKyc() {
    const formattedDob = kyc.dob ? kyc.dob.split("-").reverse().join("-") : "";
    const fatherOrCare = kyc.fatherName || kyc.careOf || "";
    $("kycName").textContent = kyc.name;
    $("kycDob").textContent = formattedDob;
    $("kycGender").textContent = kyc.genderLabel;
    // C/O names the father only for S/O and D/O; otherwise show it as "Care of".
    $("kycCareLabel").textContent = kyc.fatherName ? "Father's name" : "Care of";
    $("kycFather").textContent = fatherOrCare || "Not given";
    $("kycDistrict").textContent = kyc.address.district || "Not given";
    $("kycAddress").textContent = Ekyc.formatAddress(kyc.address);
    if (!$("fullName").value.trim() && kyc.name) $("fullName").value = kyc.name;
    if (!$("dob").value.trim() && formattedDob) $("dob").value = formattedDob;
    if (!$("fatherName").value.trim() && fatherOrCare) $("fatherName").value = fatherOrCare;
    $("kyc").classList.remove("d-none");
    $("consentBox").classList.remove("d-none");
  }
  Object.keys(FIELDS).forEach((f) => {
    sendBtn(f).addEventListener("click", () => sendOtp(f));
    form.querySelector(`[data-check="${f}"]`).addEventListener("click", () => checkOtp(f));
    digitsOnly(otpInput(f), 6);
    otpInput(f).addEventListener("keydown", (e) => {
      if (e.key === "Enter") { e.preventDefault(); checkOtp(f); }
    });
    // An OTP belongs to the value it was sent for: editing the value cancels it.
    $(f).addEventListener("input", () => {
      if (verified[f] || otpRow(f).classList.contains("d-none")) return;
      otpRow(f).classList.add("d-none");
      resetSendButton(f);
      status(f, "Changed. Send a new OTP.");
    });
  });
  digitsOnly($("mobile"), 10);
  digitsOnly($("aadhaar"), 12);

  // ---------- account setup
  $("username").addEventListener("input", (e) => { e.target.value = e.target.value.toLowerCase().replace(/\s/g, ""); });
  watchPasswordRules($("password"), $("pwdRules"));
  const code = captcha("captchaImage", "captchaInput", "refreshCaptcha");
  document.querySelectorAll("[data-copy]").forEach((btn) => btn.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText($(btn.dataset.copy).textContent);
      btn.innerHTML = '<i class="bi bi-check2" aria-hidden="true"></i><span>Copied</span>';
    } catch {
      btn.querySelector("span").textContent = "Select and copy the number";
    }
  }));
  /** RF + year of birth + gender + serial, shown part by part. */
  function showRef(ref) {
    $("fileRef").textContent = ref;
    const m = /^RF(\d{4})([MFT])(\d{5})$/.exec(ref);
    $("refParts").innerHTML = m ? [["RF", "Reference"], [m[1], "Year of birth"], [m[2], { M: "Male", F: "Female", T: "Transgender" }[m[2]]], [m[3], "Serial"]]
      .map(([v, l]) => `<span class="ref-part"><strong>${v}</strong><small>${l}</small></span>`).join("") : "";
  }

  // ---------- checks per step
  function needVerified(f, list) {
    const v = val(f);
    if (verified[f]) return;
    if (!v) list.push([f, `Enter your ${FIELDS[f].name}.`]);
    else if (!FIELDS[f].test.test(v)) list.push([f, FIELDS[f].bad]);
    else list.push([f, `Verify your ${FIELDS[f].name} with an OTP.`]);
  }
  const CHECKS = [
    (list) => {
      if (!val("fullName")) list.push(["fullName", "Enter your full name."]);
      const d = val("dob");
      if (!d) list.push(["dob", "Enter your date of birth."]);
      else if (!/^(19|20)\d{2}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(d)) {
        list.push(["dob", "Select a valid date of birth."]);
      }
      
      if (!val("fatherName")) list.push(["fatherName", "Enter your father's name."]);
    },
    (list) => { needVerified("mobile", list); needVerified("email", list); },
    (list) => {
      needVerified("aadhaar", list);
      if (verified.aadhaar && !$("consent").checked) list.push(["consent", "Tick the box to give your consent."]);
    },
    (list) => {
      const u = val("username");
      if (!u) list.push(["username", "Choose a username."]);
      else if (!/^[a-z0-9]{6,20}$/.test(u)) list.push(["username", "Use 6-20 lower-case letters or numbers."]);
      else if (OtrDirectory.duplicate({ username: u })) list.push(["username", "This username is already taken. Choose another."]);
      const p = $("password").value;
      if (!p) list.push(["password", "Create a password."]);
      else if (!passwordOk(p)) list.push(["password", "The password must meet all the rules below."]);
      if (!$("confirmPassword").value) list.push(["confirmPassword", "Re-enter the password."]);
      else if ($("confirmPassword").value !== p) list.push(["confirmPassword", "The passwords do not match."]);
      if (!val("captchaInput")) list.push(["captchaInput", "Enter the security code shown in the image."]);
    }
  ];

form.addEventListener("submit", (e) => {
    e.preventDefault();
    const list = [];
    CHECKS[current](list);
    if (fieldError.showAll(list, sections[current])) return;
    if (current === LAST) {
      if (!code.check(val("captchaInput"))) {
        return fieldError.showAll([["captchaInput", "The security code does not match. Enter the new code shown."]]);
      }
      let account;
      try {
        account = Store.register({
          username: val("username"),
          password: $("password").value,
          mobile: val("mobile"),
          email: val("email"),
          aadhaar: val("aadhaar"),
          fullName: val("fullName"),
          dob: val("dob"),
          fatherName: val("fatherName"),
          ekyc: kyc
        });
      } catch (err) {
        if (err.field && $(err.field)) return fieldError.showAll([[err.field, err.message]]);
        return show(err.message, "error");
      }
      Services.notify({
        channel: "SMS",
        to: account.mobile,
        text: `TNGSRP OTR: your account ${account.username} is created. Your OTR No is ${account.otrNo}. Complete your profile and pay the fee to activate it.`
      });
      $("doneOtr").textContent = account.otrNo;
      $("doneUser").textContent = account.username;
    }
    go(current + 1);
  });

  go(0, true);
})();

