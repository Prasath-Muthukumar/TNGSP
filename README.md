# TNGSRP Recruitment Portal — prototype

Three modules, one shared data layer. Everything runs in the browser (data in `localStorage`) until the server APIs are connected.

| Module | Pages | Script |
|---|---|---|
| Portal home | `index.html` | `assets/js/portal/home.js` |
| Recruitment portal (public) | `jobs.html` (recruitments, OTR login, My Applications), `application.html` (7-step application form) | `assets/js/portal/jobs.js`, `assets/js/portal/application.js` |
| Officials workspace (department users) | `admin/admin.html` (dashboard of the user's department, notifications, applications received) | `assets/js/portal/admin.js` |
| Super admin console | `admin/superadmin.html` (dashboard of every department; the super admin manages the department users) | `assets/js/portal/superadmin.js` |
| Recruitment dashboard (shared) | used by both pages above | `assets/js/portal/dashboard.js`, `assets/css/dashboard.css` |
| One-Time Registration (OTR) | `otr_updated/*.html` (sign in, register, dashboard, profile, history, settings) | `assets/js/otr/pages/*.js` |

The old `otr/` folder is not used any more.

## Flow

1. **Department** (`admin/admin.html`): an officer creates and publishes a notification.
2. **Candidate** (`jobs.html`): clicks **Apply** → asked to log in with the **OTR number** + OTR password.
   - No OTR number yet → `otr_updated/register.html`: register (mobile, e-mail, Aadhaar OTP) → the OTR number is issued at once (inactive); complete the profile, accept the declaration and pay the OTR fee → the OTR number is activated and can be used to apply.
3. After login → `application.html?n=<notification>`: 7-step form. Name, date of birth, community, address, SSLC/HSC, photo, signature… are filled from the OTR profile and **locked** (corrected only in the OTR profile). Mandatory fields are checked per step; each step is saved as a draft.
4. Preview → declaration → **exam fee** → submitted → redirected to **My Applications** (`jobs.html#apps`): application preview, payment receipt and acknowledgement slip.
5. **Department** (`admin/admin.html#apps/<notification>`): every application received, with the same preview and receipt, plus CSV export.

## Dashboard

`admin/admin.html#dash` (department users — fixed to their department) and `admin/superadmin.html` (super admin — every department).

- **Filters**: Department, Sub-department, Status — *Active* (default; application receipt ongoing / closed, plus published notifications not yet open), *Selection process closed* (result published, completed or archived), *All*. Drafts are never counted.
- **Tiles**: number of departments and sub-departments (the name is shown when there is only one), notifications, post names.
- **Total applicants** (sunburst + table): In progress (draft applications) and Applied, then the 5 stages — Scrutiny, Written examination, Physical tests, Viva-voce / Special marks, Final selection — with qualified / not qualified / awaiting and the stage status (completed, in progress, not started). An application counts under the post of its first preference, so a notification shared by several departments is split between them.
- **OTR count** (whole portal): registered = active + inactive (non-payment / others).
- Sub-departments and the post → sub-department map are in `core.js` (`SUB_DEPTS`, `POST_SUB`) until the server provides the department master. Officer accounts carry `role` (`DEPT` / `SUPER_ADMIN`), `dept` and optionally `subDept`.

## Assets

```
assets/
  css/portal.css            portal theme (Bootstrap 5.3) — index, jobs, application, admin
  css/application.css       application form layout
  css/otr/…                 OTR module styles (theme, layout, components, app, pages/)
  js/shared/services.js     OTP, Aadhaar e-KYC, e-Sevai, payment gateway, SMS/e-mail  ← connect real APIs here
  js/shared/otr-directory.js OTR accounts: sign-in, passwords, OTR number, read-only profile for the portal
  js/portal/core.js         portal core (window.TN): database, OTR login, eligibility, fee, forms, shell
  js/portal/application-view.js  application preview & receipt (shared by jobs, application, admin)
  js/portal/{home,jobs,application,admin}.js
  js/otr/core/… js/otr/pages/…   OTR module
  js/demo/demo.js           ALL demo / simulation code
  vendor/…                  Bootstrap, Bootstrap Icons, fonts, QR code
```

## Demo mode

Every page loads `assets/js/demo/demo.js` last (marked `<!-- Demo mode … -->`). It adds:

- simulated OTP (always `123456`), Aadhaar e-KYC, e-Sevai, payment gateway and SMS/e-mail, with a demo inbox;
- demo accounts — OTR `demoactive` (active, can apply), `demopending` (not activated), department users `officer` (Police), `prisons`, `fire`, super admin `superadmin` — password `Demo@2026`;
- simulated applicant and OTR volumes on the dashboard for the sample notifications (flagged on the page);
- sample notifications;
- a **Demo** button next to every field, **Fill demo data** for every form, step and profile section;
- the floating **DEMO MODE** panel (inbox, accounts, reset demo data).

**Remove that `<script>` line (or delete `demo.js`) and all of the above disappears.** The pages keep working: OTP, payment and officer login then report "not connected" until `services.js` (and officer authentication) are wired to the real servers.
