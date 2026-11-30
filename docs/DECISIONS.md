# Decision Records (ADRs)

Every major technology and design choice, with the context that forced it and the trade-offs accepted. Sources: stakeholder kickoff notes, schema discussions, the project charter decision log, and the final implementation report. Status is as of 30 Nov 2026.

| # | Decision | Date | Status |
|---|---|---|---|
| 01 | Mandated stack: React + Next.js + MySQL | Kickoff | Accepted |
| 02 | Hub-and-spoke: modules never talk to each other | Kickoff | Accepted |
| 03 | Manual RBAC ("mind your own business") | Kickoff | Accepted |
| 04 | Single unified events table + JSON metadata | Schema review | Accepted |
| 05 | RRULE recurrence, expanded client-side | Schema review | Accepted |
| 06 | Soft deletes + mandatory audit logging | Kickoff / Sep 24 | Accepted |
| 07 | Position-based accounts | Kickoff | Accepted |
| 08 | Desktop-first UI | Kickoff | Accepted |
| 09 | Custom jose JWT cookie auth (not NextAuth) | Sep 24–26 | Accepted |
| 10 | Docker multi-stage for AV5 deployment | Sep 29 | Accepted |
| 11 | IITGN functional categories replace generic modules | Sep 30 | Accepted |
| 12 | FIC directory with hybrid role hierarchy | Sep 29–30 | Accepted |
| 13 | Reminder-first product direction | Oct 31 | Accepted |
| 14 | Service-key auth: scrypt, timing-safe, fail-closed | Nov 2–3 | Accepted |
| 15 | Int IDs for CalendarEvent (drop BigInt) | Nov 2 | Accepted |
| 16 | Edge/Node runtime split enforced | Nov 29–30 | Accepted |
| 17 | Type-first quick-create, venue never mandatory | Nov 30 | Accepted |

---

## ADR-01 — Mandated stack: React + Next.js + MySQL

**Context:** Multiple student teams build sibling modules that must integrate and be maintainable by institute staff.
**Decision:** All modules use React, Next.js and MySQL (client-enforced). This module pins Next.js 14.2 (App Router) with TypeScript.
**Why:** Consistency across modules, easier integration, team familiarity. App Router gives one deployable for UI + API, server components keep DB code off the client, and standalone output produces slim Docker images.
**Trade-off:** Less per-team freedom; version upgrades must be coordinated.

## ADR-02 — Hub-and-spoke: modules never talk to each other

**Context:** "Module don't talk. The module talks to the global system, but there is no connection into modules." (client)
**Decision:** The Global Calendar owns the only shared database. Sibling modules push/pull events exclusively through its APIs (`/api/v1`, `/api/internal`). No module reads another module's database.
**Why:** One source of truth for scheduling; no N×N integration mesh; ownership and audit are enforceable at a single choke point.
**Trade-off:** The calendar is a critical dependency — mitigated with health probes, versioned contracts and strict validation.

## ADR-03 — Manual RBAC ("mind your own business")

**Context:** "I can never say a person at this position will only do this one. They might be doing some other work." (client)
**Decision:** No auto-assigned roles. An admin manually grants `canView`/`canEdit` per user per module; grants are revocable and audited. Users see PUBLIC events plus their granted modules only.
**Why:** Real campus roles overlap; hardcoding position→permission mappings would be wrong on day one.
**Trade-off:** Admin overhead — accepted deliberately; the permission matrix UI makes grants cheap.

## ADR-04 — Single unified events table + JSON metadata

**Context:** One table for all modules vs. per-module tables.
**Decision:** One `calendar_events` table; module-specific fields go into a MySQL JSON `metadata` column (venue, room lists, etc.).
**Why:** Admin queries and analytics need no cross-module joins; "don't hardcode the schema… tomorrow I should have the ability to add a fifth field" (client) — JSON fields evolve without migrations.
**Trade-off:** Weaker typing inside `metadata` — compensated by Zod validation at the API boundary.

## ADR-05 — RRULE recurrence, expanded client-side

**Context:** Recurring meetings vs. storage bloat.
**Decision:** Store an RFC 5545 RRULE string; FullCalendar's rrule plugin expands occurrences in the browser.
**Why:** Industry standard, expressive (weekly committees, term schedules), one row per series, pattern edits are trivial.
**Trade-off:** Server-side range queries can't see expanded occurrences directly; acceptable because conflict checks evaluate the series rule.

## ADR-06 — Soft deletes + mandatory audit logging

**Context:** "Once you submit or save something, that needs to be logged." (client)
**Decision:** Events are never hard-deleted; DELETE sets `status=CANCELLED` (idempotent). Every create/update/cancel, permission change and key issuance/revocation writes an audit row (actor, IP, before/after). Editing a cancelled event returns `409`.
**Why:** Accountability and debuggability in an institute setting; the audit trail is the compliance story.
**Trade-off:** Storage grows; cancelled rows must be filtered from default views.

## ADR-07 — Position-based accounts

**Context:** Staff rotate; the system must outlive individuals.
**Decision:** Accounts are tied to positions (`se@iitgn.ac.in`, `assoc.dean.space@iitgn.ac.in`), not people. The FIC directory models the office; the person is an attribute.
**Why:** Stakeholder requirement — permissions and history follow the chair, not the occupant.

## ADR-08 — Desktop-first UI

**Context:** "The higher you go in the hierarchy the closer you are to a computer." (client)
**Decision:** Admin portal and calendar are desktop-first; responsive where cheap. Mobile/PWA is future work.
**Why:** The primary users (deans, HODs, FICs, admin staff) work at desks.
**Trade-off:** Small-screen experience is secondary — documented, not accidental.

## ADR-09 — Custom jose JWT cookie auth (not NextAuth)

**Context:** NextAuth was installed early but never configured; the app needs edge-safe session checks and full control of the login flow.
**Decision:** Custom credentials auth: scrypt password hashes, HS256 JWT signed/verified with **jose** (works on the Edge runtime), 8-hour expiry, HttpOnly/Secure/SameSite=Lax `gc_session` cookie. NextAuth remains a dependency reserved for possible future SSO; its env vars are unused by current code.
**Why:** jose verifies sessions in middleware without a DB call; no framework black box around a security-critical path.
**Trade-off:** We own session lifecycle code — covered by the verification suite (auth group + RBAC group).

## ADR-10 — Docker multi-stage for AV5 deployment

**Context:** Production must run on the IITGN AV5 data center (data localization); local dev initially used Homebrew MySQL.
**Decision:** Four-stage Dockerfile (`deps → prisma → builder → runner`) on node:20-alpine; compose orchestrates `db → migrate → app`; non-root runner; image-level HEALTHCHECK on public `/health`; `npm ci` strictly from the lockfile.
**Why:** Reproducible environments for a data-center handoff; the migrate-on-start pattern guarantees schema/DB sync on every deploy.
**Trade-off:** Image build complexity; paid off when the "stale image" incident (Nov) proved rebuild-from-HEAD must be a gate.

## ADR-11 — IITGN functional categories replace generic modules

**Context:** Early schema used generic placeholders (IWD, FINANCE, RND, HMS…).
**Decision:** Seven real IITGN domains: `ACADEMIC_AFFAIRS`, `STUDENT_WELFARE`, `INFRASTRUCTURE`, `RESEARCH_ADVANCEMENT`, `FACULTY_AFFAIRS`, `INSTITUTE_EVENTS`, `GLOBAL`.
**Why:** Matches the actual org structure; stakeholders instantly understand the permission matrix.
**Trade-off:** Migration of enums/validators — done once, centrally (`lib/modules.ts`, Zod schemas).

## ADR-12 — FIC directory with hybrid role hierarchy

**Context:** The mentor needed to see *who* owns *what* across campus.
**Decision:** `functional_categories` + `fic_contacts` (108 officials) with self-referencing parent/child hierarchy and a hybrid model (hierarchy × functional scope). Directory access restricted to HOD/FIC/Dean/Admin (Oct 31 directive).
**Why:** Demonstrates intelligent permission scoping on real institute data; regular users get `403`, verified by tests.

## ADR-13 — Reminder-first product direction

**Context:** Mentor review, 31 Oct 2026 (Prof. Sushobhan Sen): the module's primary purpose is **reminders, deadlines and alerts** — events are secondary.
**Decision:** Reminders/tasks/notifications become first-class: reminder types (`BEFORE_EVENT`, `DEADLINE_APPROACHING`, `TASK_OVERDUE`, `CUSTOM`), channels (`IN_APP`, `EMAIL`, `BOTH`), cron processor, notification bell, task assignments. The UI leads with reminders (see ADR-17).
**Why:** The stakeholder's actual pain is missed deadlines, not calendar browsing.
**Trade-off:** Calendar-only features (e.g., elaborate event styling) deprioritized.

## ADR-14 — Service-key auth: scrypt, timing-safe, fail-closed

**Context:** Security audit (Nov 2) found v1 module auth accepted a single static shared dev token from an env var — an auth bypass in production.
**Decision:** Per-module keys in the `service_keys` table, stored as **scrypt** hashes; verification is format-aware and **constant-time** (`crypto.timingSafeEqual`); missing/inactive/mismatched keys → `401` with **no fallback**; plaintext shown exactly once at issuance; revocation is instant; `lastUsed` tracked. Legacy sha256 rows verify safely until rotated. Known dev keys were revoked in the deployment DB.
**Why:** Rotation, revocation and per-module attribution are impossible with a shared token; fail-closed removes the "forgot to set the env var" class of breach.
**Trade-off:** Key management overhead — handled by the admin console (issue/revoke UI).

## ADR-15 — Int IDs for CalendarEvent (drop BigInt)

**Context:** BigInt IDs caused a class of JSON-serialization bugs across routes.
**Decision:** `CalendarEvent.id` is `Int`; v1 serializers stringify IDs at the boundary.
**Why:** 2³¹ events is far beyond any realistic campus volume; removing BigInt eliminated recurring serialization bugs (the audit-log route had already been patched to `number`).
**Trade-off:** Theoretical ceiling — accepted.

## ADR-16 — Edge/Node runtime split enforced

**Context:** Two production incidents: (1) session middleware blocked `/api/cron` and `/api/internal` before their own Bearer auth could run — the reminder pipeline could never fire; (2) Prisma imported into Edge middleware crashed **every `/admin/*` page with 500** (Nov 30).
**Decision:** Middleware is edge-safe by rule: jose only, no Prisma/MySQL, no Node-only imports. Public-path exemptions are *middleware-level only*; each exempt route enforces its own auth. DB-dependent role gates live in Node-runtime layouts (`admin/layout.tsx`).
**Why:** Next.js Edge runtime cannot run the Prisma client; mixing runtimes fails at request time, not build time.
**Trade-off:** Authorization logic lives in two layers — documented in the route-protection map ([SECURITY.md](SECURITY.md)).

## ADR-17 — Type-first quick-create, venue never mandatory

**Context:** User feedback (Nov 30): creating anything demanded room/building selection; reminders — the primary object — were buried behind event-centric forms.
**Decision:** The create modal opens with a scrollable chip row — **Reminder (default) · Meeting · Deadline · Event · Task · Milestone**. Point-in-time types need only title + when. Venue appears only for Meeting/Event and is explicitly optional ("No venue (optional)"). Department/visibility/repeat/invitees collapse under "More options". `EVENT` was added as a sixth type end-to-end (enum + migration `20261130000000_add_event_type` + validators + contract).
**Why:** Aligns the UI with ADR-13; a reminder must be creatable in seconds, with zero venue friction.
**Trade-off:** Advanced fields are one click deeper — acceptable for the primary flow.
