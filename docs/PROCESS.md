# Development Process

How the Global Calendar was built: the timeline, the engineering workflow, the verification methodology, and the lessons that changed how we work. Companion documents: [DECISIONS.md](DECISIONS.md) (what was decided) and [report/REPORT.md](report/REPORT.md) (what was verified).

---

## 1. Timeline

| Date (2026) | Milestone | Evidence |
|---|---|---|
| Pre-project | Stakeholder kickoff with IWD client: manual RBAC, single calendar DB, module isolation, audit logging, data localization, desktop-first | Kickoff notes |
| Sep 23 | Schema design; first migration `20260923183628_init_global_calendar_schema` | Migration history |
| Sep 24 | Foundation day — phases 1–5: project scaffold, MySQL + Prisma, event CRUD with RBAC + audit, permissions & audit APIs, FullCalendar UI, admin dashboards | Commits, roadmap log |
| Sep 25 | Users table, room catalog, participant relations (migrations 2–4) | Migration history |
| Sep 26 | Phase 6: integration contract, service API key concept, OpenAPI-style spec | `docs/api-contracts/` |
| Sep 29–30 | Phases 7–12: Docker multi-stage + compose, FIC database (108 officials), directory UI, IITGN rooms, IITGN branding, 7 real functional categories | Tag `v0.2.0-fic-directory` |
| Oct 1 | Phases 13–16: curated IITGN events import (35 of 70), personal workspace sidebar, professional UI redesign, 93 real rooms + fuzzy user picker | Roadmap post-phase summaries |
| Oct 30 | SuperApp v1 API (9 endpoints, ownership enforcement); Reminder/Task/Notification/ServiceKey/FicContact models; reminder system + notification bell + task list | Commits `44cfd20`, `0ab4d68`, `9608350` |
| Oct 31 | **Mentor review (Prof. Sushobhan Sen): reminder-first directive**; directory restricted to HOD/FIC/Admin; admin button hidden for non-admins | Commit `b878529`, decision log |
| Nov 2 | Full audit (MISSION-001 results reviewed): committed HEAD did not build (25 TS errors), schema↔DB↔migrations three-way drift, running container predated HEAD ("stale image"), static module token flagged P1 | Mission briefs 001–003 |
| Nov 2–3 | MISSION-002: v1 auth → ServiceKey table, scrypt, timing-safe, fail-closed (`31927a5`). MISSION-003: 22 pre-existing TS errors fixed (`050de17`); drift reconciled via shadow-DB migration `20261103030000_mission_003_reconcile` (`57005f0`) | Commits, migration 5 |
| Nov 29 | Rebuild from true HEAD; middleware unblocked cron/internal routes; internal API aligned to scrypt verification; reproducible `npm ci`; build-context secret hygiene; dev keys revoked; **41/41 verification suite passes** | Commit `bd0a521`, REPORT.md |
| Nov 30 | Reminder-first quick-create (type chips, optional venue); `EVENT` type end-to-end (migration 6); admin console 500s fixed (Prisma out of Edge middleware); suite re-run 41/41; docs synced | Commits `0608f3c`, `b3d23fb` |
| Nov 30 | Documentation completion pass: professional README + architecture/decisions/process/security/deployment docs | This document set |

## 2. Engineering Workflow

The project ran on a **charter-driven, AI-assisted workflow with human sign-off at every gate**. A single charter (kept in the team's Obsidian vault) was the source of truth for status, decisions and active missions.

```
Stakeholder requirement
   → decision recorded in charter (with rationale)
   → mission brief written (goal, scope, safety rules, acceptance tests)
   → implementation on a feature branch
   → automated verification against the running deployment
   → results written back to the vault + repo docs
   → human review & approval
   → push / next mission
```

Rules that made this safe:

- **Safety envelope** — no force-push, no history rewrites, no hard resets, no `DROP`, no credential edits, no pushes to `main`. Feature-branch pushes only.
- **Blocking order respected** — the P1 security fix was code-complete but its push was *held* until the P0 drift reconciliation landed; pushing a broken HEAD would have poisoned CI and upstream lineage.
- **Everything logged before moving on** — decisions, test results (including failures and corrections), and mission outcomes were written down first. The "22/22 PASS against a stale image" correction is recorded openly in the charter and report.
- **Documentation as a deliverable** — API contracts before integration, mission briefs before implementation, reports after verification.

## 3. Verification Methodology

**Principle: verify the artifact that will actually run.** All final results come from a Docker image built from the committed HEAD — never from a dev server or an older container.

- **Suite:** `apps/global-calendar/scripts/verify-deployment.mjs` — 41 checks, pure HTTP, zero test dependencies (runs anywhere Node runs).
- **Coverage:** health & session auth (5) · service-key admin (4) · v1 auth hardening incl. legacy-token rejection (5) · human auth & module authorization (3) · validation & spec compliance (4) · lifecycle & ownership (6) · revocation & `lastUsed` (2) · reminders/tasks/notifications/cron (6) · directory RBAC (3) · internal service API (3).
- **Negative tests are first-class:** no auth, wrong token, revoked key, unknown module, cross-module write, forbidden fields, editing cancelled events — each must produce the *specified* failure.
- **Artifact hygiene:** test data is labelled `[VERIFY]`, cleaned up via soft-cancel and key revocation — never hard-deleted, consistent with the product's own rules.
- **Gates:** `tsc --noEmit` clean → production image builds → `prisma migrate deploy` reports no pending migrations → suite 41/41 → container healthy.

## 4. Lessons Learned

These incidents shaped the final engineering rules:

1. **A passing test against a stale image is not a pass.** The Nov 2 audit found the running container predated the committed HEAD; earlier "22/22 PASS" results were invalidated and re-run after rebuild. *Rule: rebuild from HEAD before any verification that will be reported.*
2. **Three-way drift is silent and fatal.** Schema, migration history and live DB had diverged (four tables existed only in the schema). *Rule: migrations are the only path to schema change; `migrate deploy` runs on every deploy; drift check is a release gate.*
3. **Runtime boundaries fail at request time, not build time.** Prisma in Edge middleware built fine and 500'd every admin page; session middleware silently starved the cron/internal APIs. *Rule: middleware is jose-only; exempt routes own their auth; the route-protection map is documented and tested.*
4. **Fail closed beats fail convenient.** A static dev-token fallback was the single biggest security finding. *Rule: no default credentials anywhere; missing secret ⇒ reject.*
5. **Reproducibility is a feature.** An injected dummy workspace package broke `npm ci`; removing it made builds lockfile-faithful. Secrets and credential files were excluded from the build context.
6. **Product direction can pivot late — architecture should absorb it.** The Oct 31 reminder-first directive required no schema rewrite: reminders/tasks were already first-class models, so the pivot was UI + emphasis, not reconstruction.

## 5. Definition of Done (as applied)

- Feature implemented on a feature branch with types and validators updated end-to-end.
- Schema change ⇒ migration generated, applied, and drift-checked.
- Every write path audited; every auth path fail-closed.
- Verification suite green against a HEAD-built deployment.
- Docs updated in the repo (contract/report) and the vault (charter/progress log).
- Human approval recorded; branches pushed; nothing force-pushed.
