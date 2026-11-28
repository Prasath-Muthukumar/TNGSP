/* OTR data service. Exposes window.Store.
   Every OTR page reads and writes the signed-in applicant only through this file. The accounts themselves are kept
   by OtrDirectory (assets/js/shared/otr-directory.js), which the Recruitment portal also reads, so an OTR activated
   here can be used to apply there. The sign-in session is kept per tab (sessionStorage).
   Every change is a commit: it updates the data and, when something changed, adds a version to the history. */
window.Store = (() => {
  "use strict";
  const SESSION = "otr-v3-session";
  const listeners = new Set();
  const now = () => new Date().toISOString();
  const clone = (o) => JSON.parse(JSON.stringify(o));

  const session = {
    start(username) { sessionStorage.setItem(SESSION, JSON.stringify({ username, at: now() })); },
    get() {
      try { return JSON.parse(sessionStorage.getItem(SESSION)); } catch { return null; }
    },
    end() { sessionStorage.removeItem(SESSION); }
  };
  const load = () => {
    const se = session.get();
    return se ? OtrDirectory.get(se.username) : null;
  };

  let state = load();
  const emit = () => { if (state) listeners.forEach((f) => f(clone(state))); };
  function persist() {
    try {
      OtrDirectory.save(state);
    } catch (e) {
      if (window.UI && UI.toast) UI.toast(e.message);
    }
  }
  // another tab changed the data
  OtrDirectory.onChange(() => {
    const next = load();
    if (next) { state = next; emit(); }
  });

  return {
    /** A copy of the signed-in applicant's data (null when nobody is signed in). */
    get: () => (state ? clone(state) : null),
    signedIn: () => Boolean(state),
    /**
     * Applies `mutate` to the data. `entry` ({ module, title, changes:[{label, from, to}] }) is added to the history
     * when it has changes or `always` is set.
     */
    commit(entry, mutate) {
      if (!state) return;
      mutate(state);
      if (entry && (entry.always || (entry.changes && entry.changes.length))) {
        const { always, ...e } = entry;
        state.history.unshift({ id: ++state.seq, ts: now(), by: "You", changes: [], ...e });
      }
      persist();
      emit();
    },
    subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    /** New account from the registration page ({ username, password, mobile, email, aadhaar, ekyc }); signs it in. */
    register(reg) {
      state = OtrDirectory.create(reg);
      session.start(state.account.username);
      emit();
      return clone(state.account);
    },
    /** Password sign-in. Returns OtrDirectory.authenticate()'s result. */
    signIn(id, password) {
      const r = OtrDirectory.authenticate(id, password);
      if (r.ok) { session.start(r.state.account.username); state = r.state; }
      return r;
    },
    /** Sign-in after the OTP was verified for the account found by `id`. */
    signInVerified(id) {
      const s = OtrDirectory.find(id);
      if (!s) return false;
      session.start(s.account.username);
      state = s;
      return true;
    },
    signOut() { session.end(); state = null; },
    /** Changes the signed-in applicant's password. Returns an error message, or null when done. */
    changePassword(current, next) {
      if (!state) return "Sign in again to change your password.";
      if (!OtrDirectory.checkPassword(state, current)) return "The current password is not correct.";
      OtrDirectory.setPassword(state.account.username, next);
      state = load();
      emit();
      return null;
    },
    mask: OtrDirectory.mask,
    session
  };
})();
