/* =====================================================================
   External services used by every module (OTR, Recruitment portal, Admin).
   Exposes window.Services.

   Each method is the single place where a real integration is plugged in:
     sendOtp / verifyOtp   SMS & e-mail OTP gateway
     aadhaarKyc            UIDAI Aadhaar e-KYC (returns the KYC XML)
     verifyCertificate     e-Sevai (Revenue Department) certificate check
     pay                   Payment gateway (OTR activation fee, examination fee)
     notify                SMS / e-mail alerts (fire and forget)

   Until a service is connected it rejects with a NotConnected error and the
   page shows "service not connected". assets/js/demo/demo.js replaces these
   with simulations; remove that script and every simulation is gone.
   ===================================================================== */
window.Services = (() => {
  'use strict';

  class NotConnected extends Error {
    constructor(service) {
      super(`${service} is not connected yet. Please try again later or contact the helpline.`);
      this.name = 'NotConnected';
      this.service = service;
    }
  }
  const notConnected = (service) => () => Promise.reject(new NotConnected(service));

  const api = {
    /** 'live' until a simulation (demo.js) is installed. */
    mode: 'live',
    /** ({ channel: 'SMS' | 'EMAIL' | 'AADHAAR', to, purpose }) -> Promise<{ ref }> */
    sendOtp: notConnected('The OTP service'),
    /** ({ ref, channel, to, code }) -> Promise<boolean> */
    verifyOtp: notConnected('The OTP service'),
    /** ({ aadhaar, ref, code }) -> Promise<string>  UIDAI KYC response XML (after the Aadhaar OTP) */
    aadhaarKyc: notConnected('Aadhaar e-KYC (UIDAI)'),
    /** ({ kind, number }) -> Promise<{ verified: boolean, ref }> */
    verifyCertificate: notConnected('e-Sevai certificate verification'),
    /** ({ amount, purpose, reference, payer: { name, id, mobile, email } }) -> Promise<{ txnId, bankRef, mode, amount, paidAt, status }> */
    pay: notConnected('The payment gateway'),
    /** ({ channel: 'SMS' | 'EMAIL', to, text }) -> void */
    notify() { /* no alert gateway connected */ },
  };

  api.NotConnected = NotConnected;
  api.isNotConnected = (e) => !!e && e.name === 'NotConnected';
  /** Plug in an implementation: Services.use({ sendOtp, verifyOtp, ... }) */
  api.use = (impl) => Object.assign(api, impl);
  return api;
})();
