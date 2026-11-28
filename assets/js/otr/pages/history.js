/* Profile history as a table: activity, date & time, section, status. Open a row to see each field's old and new
   value. Filter by section and status, search, download as CSV. */
(() => {
  "use strict";
  if (!window.Shell) return; // not signed in: on the way to the sign-in page
  const { $ } = UI;
  const S = Schema, esc = Form.esc;
  const open = new Set();
  const dt = (ts) => new Date(ts).toLocaleString("en-GB", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
  const STATUS_KIND = { Saved: "ok", Added: "ok", Updated: "info", Removed: "muted", Verified: "ok", Created: "info", Activated: "ok", Reviewed: "ok", Completed: "info" };

  /** Section (profile tab) of a history entry; entries recorded before tabs existed are mapped from their section key. */
  function sectionOf(h) {
    if (h.tab) return h.tab;
    if (h.section) { const t = S.tabOf("s", h.section) || S.tabOf("l", h.section); if (t) return t.title; }
    return { registration: "Registration", activation: "Payment Details", account: "Settings", documents: "Documents" }[h.module] || "Profile";
  }
  const statusOf = (h) => h.status || (/removed/i.test(h.title) ? "Removed" : /added/i.test(h.title) ? "Added" : "Updated");

  function fillFilters() {
    const s = Store.get();
    const sections = ["Registration", ...S.TABS.map((t) => t.title), "Settings"];
    const present = new Set(s.history.map(sectionOf));
    const keepS = $("histSection").value, keepT = $("histStatus").value;
    $("histSection").innerHTML = '<option value="">All sections</option>' + sections.filter((x) => present.has(x)).map((x) => `<option>${esc(x)}</option>`).join("");
    const statuses = [...new Set(s.history.map(statusOf))].sort();
    $("histStatus").innerHTML = '<option value="">All statuses</option>' + statuses.map((x) => `<option>${esc(x)}</option>`).join("");
    $("histSection").value = keepS;
    $("histStatus").value = keepT;
  }
  function matches(h, q, sec, st) {
    if (sec && sectionOf(h) !== sec) return false;
    if (st && statusOf(h) !== st) return false;
    if (!q) return true;
    return [h.title, sectionOf(h), ...h.changes.flatMap((c) => [c.label, c.from, c.to])].join(" ").toLowerCase().includes(q);
  }
  function render() {
    const s = Store.get();
    fillFilters();
    const q = $("histSearch").value.trim().toLowerCase();
    const list = s.history.filter((h) => matches(h, q, $("histSection").value, $("histStatus").value));
    $("histCount").textContent = `${list.length} of ${s.history.length} entr${s.history.length === 1 ? "y" : "ies"}`;
    $("histTable").innerHTML = list.length ? `<div class="dtable-wrap"><table class="dtable htable">
      <thead><tr><th scope="col">Activity</th><th scope="col">Date &amp; time</th><th scope="col">Section</th><th scope="col">Status</th><th scope="col"><span class="visually-hidden">Details</span></th></tr></thead>
      <tbody>${list.map((h) => {
        const isOpen = open.has(h.id);
        const st = statusOf(h);
        return `<tr class="htable__row${isOpen ? " is-open" : ""}">
          <td><span class="htable__title">${esc(h.title)}</span><span class="htable__meta">v${h.id} · by ${esc(h.by)}</span></td>
          <td class="htable__time">${dt(h.ts)}</td><td>${esc(sectionOf(h))}</td>
          <td><span class="tag tag--${STATUS_KIND[st] || "info"}">${esc(st)}</span></td>
          <td class="dtable__act">${h.changes.length ? `<button type="button" class="btn btn--ghost btn--sm" data-version="${h.id}" aria-expanded="${isOpen}" aria-controls="v-${h.id}">${h.changes.length} change${h.changes.length === 1 ? "" : "s"}<i class="bi bi-chevron-down item__chevron" aria-hidden="true"></i></button>` : ""}</td></tr>
          ${isOpen ? `<tr class="htable__detail" id="v-${h.id}"><td colspan="5"><table class="diff"><thead><tr><th scope="col">Field</th><th scope="col">Before</th><th scope="col">After</th></tr></thead><tbody>
            ${h.changes.map((c) => `<tr><td>${esc(c.label)}</td><td>${c.from ? `<span class="diff__from">${esc(c.from)}</span>` : '<span class="diff__none">Empty</span>'}</td><td>${c.to ? `<span class="diff__to">${esc(c.to)}</span>` : '<span class="diff__none">Removed</span>'}</td></tr>`).join("")}
          </tbody></table></td></tr>` : ""}`;
      }).join("")}</tbody></table></div>` : '<p class="empty-note">No activity matches.</p>';
  }
  $("histTable").addEventListener("click", (e) => {
    const b = e.target.closest("[data-version]");
    if (!b) return;
    const id = Number(b.dataset.version);
    if (open.has(id)) open.delete(id); else open.add(id);
    render();
    const again = document.querySelector(`[data-version="${id}"]`);
    if (again) again.focus();
  });
  $("histSection").addEventListener("change", render);
  $("histStatus").addEventListener("change", render);
  $("histSearch").addEventListener("input", render);

  // download all entries as CSV
  $("btnCsv").addEventListener("click", () => {
    const s = Store.get();
    const cell = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const lines = [["Version", "Date & time", "Section", "Status", "Activity", "Field", "Before", "After"].map(cell).join(",")];
    s.history.forEach((h) => (h.changes.length ? h.changes : [{}]).forEach((c) =>
      lines.push([`v${h.id}`, dt(h.ts), sectionOf(h), statusOf(h), h.title, c.label, c.from, c.to].map(cell).join(","))));
    const url = URL.createObjectURL(new Blob(["﻿" + lines.join("\r\n")], { type: "text/csv" }));
    const a = Object.assign(document.createElement("a"), { href: url, download: `otr-profile-history-${s.account.fileRef}.csv` });
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  });

  Store.subscribe(render);
  render();
})();
