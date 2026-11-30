# Global Calendar — Final Implementation Report

**Project:** Campus Infrastructure Management (IIT Gandhinagar)
**Module:** Global Calendar — central scheduling, reminders & alerts hub
**Submitted to:** Prof. Sushobhan Sen (Project Mentor, Associate Dean — Space & Infrastructure)
**Submitted by:** Govindu Srimaan (Global Calendar module lead)
**Date:** 29 November 2026 · **Updated:** 30 November 2026 (reminder-first quick-create + admin console fix)
**Repository:** `Janil-ship-it/campus-infra-management` (team) · fork `Govindu1729/campus-infra-management`
**Branch:** `feat/GC-v1-auth-hardening`

---

## 1. Executive summary

The Global Calendar module is **feature-complete, deployed from the committed HEAD, and verified end-to-end (41/41 automated checks pass)**. Per the mentor's guidance (31 Oct), the module is built **reminder-first**: deadlines, tasks and alerts are the primary objects; calendar events are the delivery surface.

All previously flagged blockers are closed:

| Priority | Issue (raised 2 Nov) | Status |
|---|---|---|
| 🔴 P0 | Committed HEAD did not build (25 TS errors) | ✅ Fixed — `tsc --noEmit` clean, production image builds |
| 🔴 P0 | Schema ↔ DB ↔ migrations three-way drift (4 tables missing) | ✅ Reconciled — migration `20261103030000_mission_003_reconcile`, 13 models / 14 tables / 5 migrations in sync |
| 🔴 P0 | Running container predated HEAD ("stale image") | ✅ Rebuilt from HEAD on 29 Nov; container healthy; all tests re-run against the true HEAD |
| 🔴 P1 | v1 module auth used a static shared dev token | ✅ Replaced with hashed per-module `ServiceKey` auth (scrypt, timing-safe, fail-closed); legacy token verified rejected over HTTP |
| 🟠 New | Cron + internal service APIs blocked by session middleware | ✅ Fixed 29 Nov (routes enforce their own Bearer auth) |
| 🟠 New | Internal API could not validate newly issued (scrypt) keys | ✅ Fixed 29 Nov — same timing-safe verification as v1 |
| 🟡 Advisory | Docker healthcheck probed an authenticated path → permanent "unhealthy" | ✅ Fixed — probes public `/health`; container reports healthy |
| 🟡 Advisory | `npm ci` broken in Docker (dummy workspace pkg) → non-reproducible installs | ✅ Fixed — lockfile-faithful `npm ci` |

---

## 2. What the module does

**Reminder-first workflow (primary purpose):**
- **Reminders** on any event/deadline — `BEFORE_EVENT`, `DEADLINE_APPROACHING`, `TASK_OVERDUE`, `CUSTOM`; in-app and email channels; processed by a secret-protected cron endpoint.
- **Tasks with deadlines & priorities** (`LOW`→`URGENT`), assignable to staff; assignment instantly raises an in-app notification.
- **Notification bell** — live unread badge, mark-as-read, 30 s polling.

**Calendar & scheduling:**
- **Reminder-first quick-create (30 Nov):** clicking the calendar opens a create modal with **type chips at the top — Reminder is the default**, followed by Meeting, Deadline, Event (scroll sideways for Task/Milestone). Room/building selection is **never mandatory**: venue appears only for Meeting/Event and is explicitly optional; reminders/deadlines/tasks/milestones need just a title and a time.
- FullCalendar month/week views, recurrence (RRULE), all-day events, event details sidebar, day panel.
- **Room conflict detection** against the real IITGN room catalog (93 rooms).
- Event lifecycle: create → update → **soft-cancel** (never hard-deleted); cancelled events return `409` on edit; every write audited.

**People & access:**
- FIC directory (108 officials, hierarchical), restricted to module owners/admins (HOD/FIC/Dean/Admin).
- Manual RBAC per module (`ACADEMIC_AFFAIRS`, `STUDENT_WELFARE`, `INFRASTRUCTURE`, `RESEARCH_ADVANCEMENT`, `FACULTY_AFFAIRS`, `INSTITUTE_EVENTS`, `GLOBAL`) — "mind your own business": modules never read/write each other's data.
- Single super admin: `assoc.dean.space@iitgn.ac.in` (mentor).

**Integration (SuperApp):**
- **v1 public API** (`/api/v1/calendar/*`) for sibling modules — per-module hashed service keys, ownership enforcement (a module may only edit/cancel its own events), strict validation, request IDs.
- **Internal service API** (`/api/internal/events`) — Bearer `sk_…` keys, per-key module allow-lists, rate limiting (100 req/min), audit trail.
- Admin console: analytics, permission management, service-key issuance/revocation, audit logs.

---

## 3. Architecture & stack

| Layer | Technology |
|---|---|
| Frontend | Next.js 14 (App Router), React 18, Tailwind CSS 3, FullCalendar 5, shadcn/Radix UI |
| API | Next.js route handlers, Zod validation, jose JWT (HttpOnly `gc_session` cookie, 8 h) |
| AuthN/AuthZ | scrypt password hashing (timing-safe), session middleware, per-module RBAC, hashed service keys for service-to-service |
| Data | MySQL 8, Prisma 5.22 (13 models, 6 migrations), soft deletes + audit log |
| Runtime | Docker multi-stage (db → migrate → app), standalone Next output, public `/health` probe |
| Notifications | In-app (DB + bell), email via Resend (key pending), cron processor |

Design rules honoured: modules never talk to each other directly (all cross-module flow goes through Global Calendar APIs), every write is audited, events are soft-deleted only, and all data stays on institute infrastructure (AV5).

---

## 4. Work completed in this final phase

### 4.1 Drift reconciliation — MISSION-003 (3 Nov)
- Fixed 22 pre-existing TypeScript errors (`directory`, `events`, `rooms`, `users`, `lib`) — commit `050de17`.
- Reconciled schema ↔ DB ↔ migrations: added `reminders`, `notifications`, `tasks`, `task_assignees`, `service_keys.updatedAt`, FIC hierarchy relations — migration `20261103030000_mission_003_reconcile`, commit `57005f0`.
- Verified: `prisma migrate deploy` → *"5 migrations found, no pending migrations"*; DB shows all 14 tables (13 models + `_prisma_migrations`).

### 4.2 v1 auth hardening — MISSION-002 (2–3 Nov)
- Commit `31927a5`: v1 module auth resolves callers via the `service_keys` table. **No static fallback** — missing/inactive/mismatched key ⇒ `401`.
- scrypt hashing + **constant-time** comparison; legacy sha256 rows still verified safely; `lastUsed` audit bump; plaintext shown exactly once at issuance; revocation is instant.

### 4.3 Final fixes (29 Nov, this submission)
1. **Middleware unblocked service routes** — `/api/cron/*` and `/api/internal/*` were rejected by the session middleware before their own Bearer auth could run. The reminder cron pipeline (the module's core purpose) could never fire. Both paths are now public *at the middleware layer only*; each route still enforces its own secret/key. Verified: cron `401` without secret / `200` with secret; internal API `201` with a valid key.
2. **Internal API key verification aligned with v1** — `validateServiceKey` did a sha256-only lookup, so every newly issued (scrypt) key silently failed. Now uses the same format-aware, timing-safe verification as v1.
3. **Reproducible Docker builds** — removed the injected dummy `shared-ui` package that broke `npm ci`; the image now installs strictly from the lockfile.
4. **Build-context secret hygiene** — `.dockerignore` now excludes nested `.env` files, `FIC_CREDENTIALS.csv*`, DB `backups/` and `tmp/` from the image build context.
5. **Known-token dev keys revoked** — the seeded dev service keys (hashed from the well-known `dev-module-token-change-in-prod` string) were deactivated in the deployment DB; the legacy token now fails closed over HTTP (test #11). Fresh keys are minted via the admin console/API.

### 4.4 Reminder-first quick-create + admin console fix (30 Nov)
1. **Admin pages 500 — root cause found & fixed.** `src/middleware.ts` imported Prisma/MySQL and ran the admin-role DB check **inside Edge middleware**, which cannot run the Node-only Prisma client. Every `/admin/*` page (analytics, audit-logs, permissions, service-keys) returned **500** while the calendar worked. Middleware now does edge-safe JWT session checks only (jose); the admin-role gate moved to `src/app/admin/layout.tsx` (Node runtime, server component). Verified: all four admin pages return 200 for the super admin.
2. **Type-first create modal.** `EventFormModal` rebuilt around a horizontally scrollable chip row — **Reminder (default) · Meeting · Deadline · Event · Task · Milestone**. Point-in-time types show a single “when” field; Meeting/Event show start/end plus an **optional** venue selector (“No venue (optional)”, building filter never required). Department/visibility/repeat/all-day/invitees live under a collapsible “More options”. Per-type titles and CTAs (“Set reminder”, “Create meeting”, …).
3. **`EVENT` type added end-to-end** — Prisma enum + migration `20261130000000_add_event_type`, Zod validators, shared TS types, API contract doc. Schema ↔ DB ↔ migrations stay in sync (6 migrations).
4. **Audit-log page hardening** — timestamps read `timestamp || createdAt`; event title falls back to the joined event relation; analytics API now distinguishes 401/403/500 instead of masking every error as 401.
5. **Seed typing fix** — `seed-filler-events.ts` cast `eventType`/`visibility` to the Prisma enums so `next build` type-checks clean.

---

## 5. Verification — 41/41 PASS (29 Nov 2026; re-run 30 Nov after quick-create/admin fix)

Automated suite: `apps/global-calendar/scripts/verify-deployment.mjs` (pure HTTP, no test dependencies).
Re-run: `node apps/global-calendar/scripts/verify-deployment.mjs http://localhost:3000`

**30 Nov addendum:** suite re-run against the rebuilt image → **41/41 PASS**; all four `/admin/*` pages verified **200** for the super admin (previously 500); `EVENT`-type create and venue-less `REMINDER` create verified over HTTP (201), then soft-cancelled; migration `20261130000000_add_event_type` applied by the migrate container (6 migrations, none pending). Live re-check (30 Nov, 03:48Z): all four `/admin/*` pages **200** for the super admin (anonymous → 307 `/login`), analytics + audit-log APIs **200** with live data, and a venue-less `REMINDER` created (**201**) then soft-cancelled (**200**).

| Group | Checks | Result |
|---|---|---|
| A. Health & session auth | 5 | ✅ 5/5 |
| B. Service-key admin (issuance, RBAC, no secret leakage) | 4 | ✅ 4/4 |
| C. v1 module-auth hardening (no auth / **legacy dev token** / wrong token / unknown module / valid key) | 5 | ✅ 5/5 |
| D. v1 human auth & module authorization | 3 | ✅ 3/3 |
| E. Validation & spec compliance (forbidden fields, time range, 404) | 4 | ✅ 4/4 |
| F. Lifecycle & ownership (PATCH/DELETE, cross-module 403, idempotent soft-delete, 409) | 6 | ✅ 6/6 |
| G. Revocation & `lastUsed` audit | 2 | ✅ 2/2 |
| H. Reminders / tasks / notifications / cron | 6 | ✅ 6/6 |
| I. Directory RBAC (HOD 200, regular 403, anon 401) | 3 | ✅ 3/3 |
| J. Internal service API (route-level 401, fresh scrypt key 201, revoked 401) | 3 | ✅ 3/3 |
| **Total** | **41** | **✅ 41/41** |

Environment: `campus-app` **healthy** (Docker healthcheck), `campus-db` healthy, `/health` DB latency ~2 ms. Test artifacts were labelled `[VERIFY]` and cleaned up (events soft-cancelled, keys revoked) — no records hard-deleted.

---

## 6. Screenshots (live deployment, 29–30 Nov 2026)

### Login
![Login](screenshots/01-login.png)

### Super-admin dashboard — month view (Admin/Analytics visible)
![Dashboard month](screenshots/02-dashboard-month-admin.png)

### Week view
![Week view](screenshots/03-dashboard-week.png)

### Notification bell — task assignment alert
![Notification bell](screenshots/04-notification-bell.png)

### Tasks & reminders sidebar
![Tasks sidebar](screenshots/05-tasks-sidebar.png)

### Event details
![Event details](screenshots/06-event-details.png)

### FIC directory (admin view)
![Directory](screenshots/07-directory.png)

### Directory profile
![Directory profile](screenshots/08-directory-profile.png)

### Admin — analytics
![Admin analytics](screenshots/09-admin-analytics.png)

### Admin — permissions
![Admin permissions](screenshots/10-admin-permissions.png)

### Admin — service keys (hashed, revocable)
![Service keys](screenshots/11-admin-service-keys.png)

### Admin — audit logs
![Audit logs](screenshots/12-admin-audit-logs.png)

### RBAC — HOD view: no Admin/Analytics buttons
![HOD view](screenshots/13-dashboard-hod-no-admin.png)

### RBAC — regular user blocked from directory
![Directory denied](screenshots/14-directory-denied-regular.png)

### Public health probe
![Health](screenshots/15-health-endpoint.png)

### Quick-create — Reminder default (type chips on top, no venue required)
![Quick-create reminder](screenshots/16-quick-create-reminder.png)

### Quick-create — Meeting selected (venue explicitly optional)
![Quick-create meeting](screenshots/17-quick-create-meeting.png)

---

## 7. Security posture

**Enforced today:**
- scrypt password & service-key hashing; constant-time comparisons everywhere secrets are checked.
- Fail-closed service auth: no static tokens, no defaults; revocation takes effect immediately.
- Session cookies: HttpOnly, Secure, SameSite=Lax, 8 h expiry.
- Per-module RBAC on every write path; cross-module ownership enforced on v1 update/cancel.
- Directory restricted; admin console restricted to the super admin; every write audited.
- Secrets excluded from Docker build context; plaintext keys never stored or re-displayed.

**Recommendations before production (AV5):**
1. Replace the dev `CRON_SECRET` default in `docker-compose.yml` with a strong secret (currently a placeholder).
2. Configure `RESEND_API_KEY` to activate the email channel (in-app works today).
3. Terminate TLS in front of the app (Secure cookies assume HTTPS).
4. Never run `seed:service-keys` (dev seed) in production — mint keys via the admin console.
5. Rotate the legacy sha256 IWD/FINANCE keys to scrypt at the next integration checkpoint.

---

## 8. GitHub status

| Ref | Location | State |
|---|---|---|
| `feat/GC-v1-auth-hardening` | `origin` (Govindu1729 fork) | Pushed — all module work + hardening + 30 Nov quick-create/admin fix |
| `feat/GC-global-calendar-core` | `origin` (Govindu1729 fork) | Pushed — same complete HEAD (both fork branches carry the full code) |
| `feat/GC-v1-auth-hardening` | `upstream` (Janil-ship-it team) | Present (rebased lineage); final sync pending Srimaan's decision |
| `main` | `origin` | Team integration branch (Admin/Room-Info work merged) |

**Commits of record (this phase):**
- `31927a5` — fix(security): v1 module auth uses ServiceKey table, fails closed
- `050de17` — fix(types): reconcile 22 pre-existing TS errors
- `57005f0` — fix(db): reconcile schema↔DB drift (MISSION-003)
- `2b2975f` — docs: README rewrite
- `bd0a521` — feat(calendar): reminder-first filler events, verification suite, final report (29 Nov)
- `0608f3c` — feat(calendar): reminder-first quick-create + fix admin console 500s (30 Nov; 17 screenshots included)

---

## 9. How to run

```bash
git clone https://github.com/Govindu1729/campus-infra-management.git
cd campus-infra-management
cp .env.example .env            # set JWT_SECRET / NEXTAUTH_SECRET
docker compose up -d --build    # db → migrate → app (healthy)
# seed (dev only):
cd apps/global-calendar
npm run seed:all                # super admin + rooms + FIC directory
# verify:
node scripts/verify-deployment.mjs http://localhost:3000
```

App: `http://localhost:3000` · Health: `/health` · DB: host port `3307`.

---

## 10. Known limitations / next steps

- Email channel awaiting Resend API key (in-app notifications fully functional).
- Task UI is list/assign; a dedicated task board view is a natural next iteration.
- Reminder cron must be scheduled externally (e.g., cron/systemd timer hitting `/api/cron/process-reminders` with the Bearer secret) — endpoint verified working.
- Sibling-module integration (Room Info, R&D) to be exercised jointly once their v1 clients adopt service keys.

---

*Prepared from the live deployment and automated verification run of 29 Nov 2026. Raw results: `tmp/verify-results.json` (local); suite: `apps/global-calendar/scripts/verify-deployment.mjs`.*
