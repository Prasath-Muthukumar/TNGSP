/* =====================================================================
   TNGSRP — Portal home (index.html): high-contrast and language buttons.
   Uses the same display preferences as the other portal pages
   (localStorage 'TNGSRP_portal_ui_v2'), so the choice carries over.
   ===================================================================== */
(() => {
  'use strict';
  const UI_KEY = 'TNGSRP_portal_ui_v2';
  const load = () => { try { return JSON.parse(localStorage.getItem(UI_KEY)) || {}; } catch { return {}; } };
  const save = (u) => { try { localStorage.setItem(UI_KEY, JSON.stringify(u)); } catch { /* ignore */ } };
  const ui = load();
  const btnContrast = document.getElementById('btnContrast');
  function apply() {
    const lang = ui.lang || 'en';
    document.documentElement.classList.toggle('hc', !!ui.hc);
    document.documentElement.lang = lang;
    document.documentElement.classList.toggle('lang-ta', lang === 'ta');
    if (btnContrast) btnContrast.setAttribute('aria-pressed', String(!!ui.hc));
    document.querySelectorAll('[data-lang]').forEach((b) => {
      const active = b.dataset.lang === lang;
      b.classList.toggle('active', active);
      b.setAttribute('aria-pressed', String(active));
    });
  }
  if (btnContrast) btnContrast.addEventListener('click', () => { ui.hc = !ui.hc; save(ui); apply(); });
  document.querySelectorAll('[data-lang]').forEach((btn) => btn.addEventListener('click', () => { ui.lang = btn.dataset.lang; save(ui); apply(); }));
  apply();
})();
