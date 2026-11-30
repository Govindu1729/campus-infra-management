# Campus Infra Management — Global Calendar

A unified campus infrastructure management platform for **IIT Gandhinagar**, built around a **reminder-first Global Calendar** that serves as the central scheduling, deadline and alert hub for every campus module.

![Next.js](https://img.shields.io/badge/Next.js-14.2-000000?logo=nextdotjs)
![TypeScript](https://img.shields.io/badge/TypeScript-5.9-3178C6?logo=typescript&logoColor=white)
![MySQL](https://img.shields.io/badge/MySQL-8.0-4479A1?logo=mysql&logoColor=white)
![Prisma](https://img.shields.io/badge/Prisma-5.22-2D3748?logo=prisma)
![Docker](https://img.shields.io/badge/Docker-multi--stage-2496ED?logo=docker&logoColor=white)
![Verification](https://img.shields.io/badge/verification-41%2F41_checks_passing-brightgreen)
![License](https://img.shields.io/badge/license-proprietary-lightgrey)

> **Status:** Feature-complete and verified end-to-end (41/41 automated checks, 29–30 Nov 2026) against a Docker deployment built from the committed HEAD. Both feature branches carry the identical, complete codebase.

---

## Table of Contents

1. [Overview](#overview)
2. [Feature Highlights](#feature-highlights)
3. [System Architecture](#system-architecture)
4. [Tech Stack & Rationale](#tech-stack--rationale)
5. [Getting Started](#getting-started)
6. [Configuration](#configuration)
7. [Project Layout](#project-layout)
8. [API Surface](#api-surface)
9. [Security Model](#security-model)
10. [Data Model](#data-model)
11. [Quality & Verification](#quality--verification)
12. [Documentation](#documentation)
13. [Development Process](#development-process)
14. [Roadmap](#roadmap)
15. [Repository & Branching Model](#repository--branching-model)
16. [Team](#team)
17. [License](#license)

---

## Overview

Campus operations at IIT Gandhinagar were tracked in spreadsheets, PowerPoint decks and email threads. This platform replaces that with a single, audited system in which independent modules (Room Info, Admin, R&D, and others) publish their events, deadlines and alerts to one **Global Calendar** — the only shared database in the system.

Two stakeholder directives shape the design:

- **"Mind your own business" RBAC** — permissions are granted manually per user per module; modules never read or write each other's data. All cross-module flow goes through the Global Calendar's APIs.
- **Reminder-first** (Prof. Sushobhan Sen, 31 Oct 2026) — deadlines, tasks and alerts are the primary objects; calendar events are the delivery surface. The create flow opens on **Reminder** by default, and picking a room/building is never mandatory.

Every write is audit-logged, events are soft-deleted only, and all data remains on institute infrastructure (AV5 data center) — no cloud databases.

## Feature Highlights

**Reminder-first workflow**
- Quick-create with type chips: **Reminder (default) · Meeting · Deadline · Event · Task · Milestone** — venue optional, shown only for Meeting/Event.
- Reminders (`BEFORE_EVENT`, `DEADLINE_APPROACHING`, `TASK_OVERDUE`, `CUSTOM`) delivered in-app and via email (Resend-ready), processed by a secret-protected cron endpoint.
- Tasks with deadlines and priorities (`LOW` → `URGENT`), assignable to staff; assignment raises an instant notification.
- Notification bell with live unread badge, mark-as-read, 30-second polling.

**Calendar & scheduling**
- FullCalendar month/week views, all-day events, iCal RRULE recurrence, event detail sidebar and day panel.
- Room conflict detection against the real IITGN room catalog (93 rooms) with live availability preview.
- Event lifecycle: create → update → soft-cancel; cancelled events reject edits (`409`); every write audited.
- Cmd+K command palette for search, navigation and actions.

**People & access**
- FIC directory of 108 IITGN officials with hierarchical structure, restricted to HOD/FIC/Dean/Admin roles.
- Manual per-module RBAC across 7 IITGN functional categories.
- Position-based accounts (e.g. `se@iitgn.ac.in`) that outlive individual staff.

**Integration (SuperApp)**
- Versioned public API (`/api/v1/calendar/*`) with per-module hashed service keys and strict ownership enforcement.
- Internal service API with Bearer keys, per-key module allow-lists and rate limiting (100 req/min).

**Admin console** (super admin only)
- Analytics, audit-log viewer, permission matrix, service-key issuance/revocation.

## System Architecture

Hub-and-spoke: one calendar database, many isolated modules.

```mermaid
flowchart TB
    subgraph Clients
        UI[Browser — Next.js UI]
        SIB[Sibling modules<br/>Room Info · Admin · R&D …]
        CRON[External scheduler]
    end

    subgraph "Global Calendar (this app)"
        MW[Edge middleware<br/>jose JWT session check]
        APP[Node runtime<br/>App Router pages + route handlers]
        V1["/api/v1 — public contract<br/>service-key auth"]
        INT["/api/internal — service API<br/>Bearer key + rate limit"]
        CR["/api/cron — reminder processor<br/>Bearer CRON_SECRET"]
    end

    DB[(MySQL 8<br/>13 models · soft deletes · audit log)]

    UI --> MW --> APP --> DB
    SIB -->|X-Module-Key / X-Module-Token| V1 --> DB
    SIB -->|Bearer sk_…| INT --> DB
    CRON -->|Bearer secret| CR --> DB
```

| Principle | Implementation |
|---|---|
| Single source of truth | One `calendar_events` table for all modules; module-specific fields in a JSON `metadata` column |
| Module isolation | Modules never talk to each other; v1 ownership checks reject cross-module writes (`403`) |
| Manual RBAC | `user_module_permissions` grants `canView` / `canEdit` per user per module; no auto-assigned roles |
| Complete audit trail | Every create/update/cancel logged with user, IP and before/after state |
| Soft deletes only | Events transition to `CANCELLED`; rows are never hard-deleted |
| Data localization | MySQL + app containers run on the IITGN campus network (AV5); no external DB |
| Fail-closed auth | Missing/invalid/revoked credentials always reject; no static fallback tokens |

Full design: [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md).

## Tech Stack & Rationale

React, Next.js and MySQL were the stack mandated across all module teams for consistency and integration. The remaining choices were made deliberately — full decision records in [`docs/DECISIONS.md`](docs/DECISIONS.md).

| Layer | Technology | Version | Why |
|---|---|---|---|
| Framework | Next.js (App Router) | 14.2.0 | Mandated stack; one codebase for UI + API; server components keep DB access off the client; standalone output for slim Docker images |
| Language | TypeScript | 5.9.3 | End-to-end type safety from Prisma models to Zod validators to React props |
| Database | MySQL | 8.0 | Mandated stack; institute-standard, runs on AV5; JSON columns give schema flexibility without migrations |
| ORM | Prisma | 5.22.0 | Typed client, declarative schema, versioned migrations — the drift incident (Nov 2026) proved why migration discipline matters |
| Human auth | jose (JWT, HS256) | 6.2.12 | Edge-runtime-safe verification in middleware; 8-hour HttpOnly `gc_session` cookie; no DB call on the hot path |
| Service auth | ServiceKey table + scrypt | Node crypto | Per-module hashed keys, timing-safe comparison, instant revocation, fail-closed — replaces a static shared dev token |
| Validation | Zod | 3.25.76 | One schema validates API input and doubles as the TypeScript contract; rejects unknown fields on v1 |
| Calendar UI | FullCalendar + rrule plugin | 5.11.5 | Mature month/week grid; RFC 5545 RRULE expansion on the client — no occurrence storage bloat |
| Styling | Tailwind CSS + shadcn/ui (Radix) | 3.4.17 | Consistent, accessible primitives; single navy accent, desktop-first per stakeholder guidance |
| Email | Resend | 6.36.0 | Simple transactional API; optional — in-app notifications work without it |
| Runtime | Docker (node:20-alpine, multi-stage) | 4 stages | Reproducible builds for AV5; non-root runner; image-level healthcheck; `npm ci` strictly from lockfile |

## Getting Started

### Prerequisites

- Node.js ≥ 18.17 (Docker path needs only Docker + Compose)
- Docker Desktop / Engine with Compose v2
- MySQL 8.0 — provided by Compose, or local (Homebrew) for hot-reload development

### Quick Start (Docker — recommended)

```bash
git clone https://github.com/Govindu1729/campus-infra-management.git
cd campus-infra-management

# 1. Configure environment (root .env drives docker compose)
cp .env.example .env
#    Set strong MYSQL_PASSWORD / JWT_SECRET / NEXTAUTH_SECRET values.
#    Template exposes MySQL on host port 3307 (DB_PORT).

# 2. Build & start: db → migrate (prisma migrate deploy) → app
docker compose up -d --build

# 3. Seed dev data (from the host, against the exposed DB port)
cd apps/global-calendar
cp .env.example .env
#    DATABASE_URL="mysql://campus:<MYSQL_PASSWORD>@localhost:3307/campus_infra"
#    JWT_SECRET must match the root .env value
npm install
npm run seed:all          # super admin + 93 rooms + 108 FIC officials

# 4. Verify
curl http://localhost:3000/health
# {"status":"ok","service":"global-calendar-v1","db":"ok","latencyMs":…}
node scripts/verify-deployment.mjs http://localhost:3000   # 41 checks
```

App: `http://localhost:3000` · Health: `/health` · MySQL: host port `3307` (per template).

> **Dev seed login (never use in production):** super admin `assoc.dean.space@iitgn.ac.in` / `Iitgn@assocdeanspace` (Prof. Sushobhan Sen's seeded account). FIC demo accounts are created by `prisma/fic-seed.ts`. Service keys for module integrations are minted in **Admin → Service Keys** — static tokens are rejected.

### Local Development (hot reload, no Docker)

```bash
cd apps/global-calendar
cp .env.example .env      # DATABASE_URL for your local MySQL + JWT_SECRET
npm install
npx prisma migrate dev
npm run seed:all
npm run dev               # http://localhost:3000
```

Useful scripts: `db:studio` (Prisma Studio), `seed:filler` (demo events), `seed:service-keys` (**dev only** — known-token keys, never in production), `import:iitgn` (curated IITGN events import).

## Configuration

Root `.env` (consumed by `docker-compose.yml`):

| Variable | Required | Purpose |
|---|---|---|
| `MYSQL_ROOT_PASSWORD`, `MYSQL_PASSWORD` | yes | MySQL container credentials |
| `MYSQL_DATABASE`, `MYSQL_USER` | defaults | `campus_infra` / `campus` |
| `DB_PORT`, `APP_PORT` | defaults | Host ports (`3307` in template / `3000`) |
| `JWT_SECRET` | yes | HS256 session signing key — generate ≥ 48 random bytes |
| `NEXTAUTH_SECRET`, `NEXTAUTH_URL` | compose | Reserved for future NextAuth/SSO; not consumed by current code (custom jose auth) |

App-level (`apps/global-calendar/.env`, local dev/seed):

| Variable | Required | Purpose |
|---|---|---|
| `DATABASE_URL` | yes | `mysql://user:***@host:port/db` |
| `JWT_SECRET` | yes | Must match across app instances |
| `RESEND_API_KEY` | no | Enables the email channel; in-app works without it |
| `CRON_SECRET` | prod | Bearer secret for `/api/cron/process-reminders` — **replace the compose placeholder before production** |
| `SUPERAPP_MODULE_TOKEN` | legacy | **Ignored.** Static tokens fail closed; use service keys |

## Project Layout

```
campus-infra-management/
├── apps/global-calendar/           # The Global Calendar module (this project)
│   ├── prisma/                     # Schema (13 models), 6 migrations, seeds, room catalog
│   ├── scripts/                    # verify-deployment.mjs (41-check HTTP suite), IITGN import
│   └── src/
│       ├── app/                    # App Router: calendar, directory, admin console,
│       │   └── api/                #   auth, events, rooms, tasks, reminders, notifications,
│       │                           #   v1 (public contract), internal, cron, health, admin
│       ├── components/             # FullCalendar views, quick-create modal, room selector,
│       │                           #   notification bell, task list, shadcn/ui primitives
│       ├── lib/                    # auth, session (jose), password/service-keys (scrypt),
│       │   └── v1/                 #   v1 auth + validators + serializers, conflicts, prisma
│       ├── middleware.ts           # Edge-safe JWT guard (jose only — never Prisma)
│       └── types/                  # Shared TypeScript contracts
├── docs/                           # Architecture, decisions, process, security, deployment,
│   ├── api-contracts/              #   v1 API contract, final implementation report
│   └── report/
├── docker-compose.yml              # db → migrate → app
├── Dockerfile                      # deps → prisma → builder → runner (non-root, healthcheck)
└── package.json                    # npm workspaces root
```

## API Surface

| Surface | Base path | Auth | Consumers |
|---|---|---|---|
| Public v1 contract | `/api/v1/calendar/events` (+ `/:id`) | `X-Module-Key` + `X-Module-Token` (service keys) or human session | Sibling modules (SuperApp) |
| Internal service API | `/api/internal/events` | `Authorization: Bearer sk_…`, per-key module allow-list, 100 req/min | Trusted institute services |
| App APIs | `/api/events`, `/api/rooms`, `/api/tasks`, `/api/reminders`, `/api/notifications`, `/api/directory`, `/api/users`, `/api/permissions`, `/api/audit-log`, `/api/analytics`, `/api/admin/service-keys` | Session cookie + RBAC | This app's UI |
| Auth | `/api/auth/login` · `logout` · `session` | Public / cookie | Login flow |
| Cron | `/api/cron/process-reminders` | `Bearer CRON_SECRET` | External scheduler |
| Health | `/health` | Public | Docker HEALTHCHECK, monitoring |

v1 guarantees: strict Zod validation (ownership fields in the body rejected; ISO-8601 timestamps with explicit timezone required), per-module ownership (cross-module PATCH/DELETE → `403`), soft-cancel semantics, idempotent DELETE, `409` on editing cancelled events, request IDs on every response. Full contract: [`docs/api-contracts/global-calendar-api.md`](docs/api-contracts/global-calendar-api.md).

## Security Model

- **Humans:** scrypt password hashes (timing-safe verify) → HS256 JWT in an HttpOnly, Secure, SameSite=Lax cookie (8 h). Edge middleware verifies sessions with jose only; role gates run in Node-runtime layouts.
- **Modules:** per-module service keys stored as scrypt hashes; constant-time comparison; `lastUsed` tracking; instant revocation; **fail-closed** — no static fallback, plaintext shown once at issuance.
- **Authorization:** manual per-module grants; directory restricted to HOD/FIC/Dean/Admin; admin console restricted to the super admin; every write audited with user, IP and before/after state.
- **Hygiene:** secrets excluded from the Docker build context; non-root container; known dev keys revoked in the deployment DB.

Threat model, route-protection map and the pre-production (AV5) hardening checklist: [`docs/SECURITY.md`](docs/SECURITY.md).

## Data Model

13 Prisma models / 14 tables / 6 migrations, kept in strict sync (schema ↔ migrations ↔ DB).

| Model | Purpose |
|---|---|
| `User` | Position-based human accounts; scrypt password hash; `isSystemAdmin` |
| `CalendarEvent` | Single event table for all modules; type, visibility, status, RRULE, JSON metadata |
| `EventParticipant` | Invitees, roles and RSVP state |
| `UserModulePermission` | Manual RBAC matrix (`canView` / `canEdit`, grantor, revocation) |
| `AuditLog` | Immutable write trail (action, user, IP, before/after details) |
| `Room` | Real IITGN room catalog (93 rooms: building, capacity, purpose) |
| `ServiceKey` | Hashed per-module API keys; active flag; `lastUsed` |
| `Reminder` | Alert scheduling (type, minutes-before, channel, scheduledAt) |
| `Notification` | In-app/email delivery records with read state |
| `Task` / `TaskAssignee` | Deadline tracking with priorities and assignments |
| `FunctionalCategory` / `FicContact` | FIC directory: 4 categories, 108 officials, parent-child hierarchy |

Event types: `REMINDER` · `MEETING` · `DEADLINE` · `EVENT` · `TASK` · `MILESTONE`. Modules: `ACADEMIC_AFFAIRS`, `STUDENT_WELFARE`, `INFRASTRUCTURE`, `RESEARCH_ADVANCEMENT`, `FACULTY_AFFAIRS`, `INSTITUTE_EVENTS`, `GLOBAL`.

## Quality & Verification

| Gate | Command | Status |
|---|---|---|
| Type check | `cd apps/global-calendar && npx tsc --noEmit` | 0 errors |
| Production build | `docker compose build app` | Builds from committed HEAD, `npm ci` lockfile-faithful |
| End-to-end suite | `node apps/global-calendar/scripts/verify-deployment.mjs http://localhost:3000` | **41/41 PASS** (29 Nov, re-run 30 Nov 2026) |
| Container health | `docker inspect campus-app` | Healthy (image HEALTHCHECK probes public `/health`) |

The suite is pure HTTP (no test dependencies) and covers: health & session auth (5), service-key admin (4), v1 auth hardening incl. legacy-token rejection (5), human auth & module authorization (3), validation & spec compliance (4), lifecycle & ownership (6), revocation & `lastUsed` (2), reminders/tasks/notifications/cron (6), directory RBAC (3), internal service API (3). Test artifacts are labelled `[VERIFY]` and cleaned up via soft-cancel/revocation — never hard-deleted. Details: [`docs/report/REPORT.md`](docs/report/REPORT.md).

## Documentation

| Document | Contents |
|---|---|
| [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) | System design, runtime split, request lifecycles, data architecture, deployment topology |
| [`docs/DECISIONS.md`](docs/DECISIONS.md) | Decision records (ADRs): every major technology and design choice, with context and trade-offs |
| [`docs/PROCESS.md`](docs/PROCESS.md) | How the project was built: timeline, engineering workflow, verification methodology, lessons learned |
| [`docs/SECURITY.md`](docs/SECURITY.md) | AuthN/AuthZ design, route-protection map, threat model, AV5 hardening checklist |
| [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md) | Docker topology, environment reference, migrations/seeding, operations runbook |
| [`docs/api-contracts/global-calendar-api.md`](docs/api-contracts/global-calendar-api.md) | v1 API contract for sibling modules |
| [`docs/report/REPORT.md`](docs/report/REPORT.md) | Final implementation report with the full verification record |

## Development Process

Built Sept–Nov 2026 through a charter-driven, AI-assisted workflow with human sign-off at every gate: stakeholder requirements → architecture decisions → 16 implementation phases → mentor-review pivot to reminder-first → three formal remediation missions (E2E testing, auth hardening, drift reconciliation) → rebuild-from-HEAD verification → final UX pass. Every decision, mission and test result was logged before moving on.

| When | Milestone |
|---|---|
| Sep 23–24 | Stakeholder requirements captured; foundation + core APIs + admin APIs + UI (phases 1–5) |
| Sep 26–Oct 1 | Integration contract, Docker, FIC directory, IITGN branding/rooms/modules, personal workspace (phases 6–16) |
| Oct 30–31 | SuperApp v1 API, reminder/task/notification system; mentor review → reminder-first directive + directory RBAC |
| Nov 2–3 | Audit found HEAD/DB/image drift → MISSION-003 reconciliation + MISSION-002 service-key auth (fail-closed) |
| Nov 29–30 | Rebuild from true HEAD, 41/41 verification, reminder-first quick-create, admin console fix, documentation |

Full narrative, workflow rules and lessons learned: [`docs/PROCESS.md`](docs/PROCESS.md).

## Roadmap

- Schedule the reminder cron externally (systemd timer / crontab hitting `/api/cron/process-reminders`); endpoint verified.
- Activate the email channel with a production `RESEND_API_KEY` (in-app fully functional today).
- Dedicated task board view (current UI: list + assign).
- Joint integration runs with sibling modules once their v1 clients adopt service keys.
- AV5 production deployment per the hardening checklist in [`docs/SECURITY.md`](docs/SECURITY.md).

## Repository & Branching Model

| Remote / Ref | Purpose |
|---|---|
| `origin` → `Govindu1729/campus-infra-management` | Working fork (this repository) |
| `upstream` → `Janil-ship-it/campus-infra-management` | Team canonical repository |
| `feat/GC-global-calendar-core` | Global Calendar module branch — complete codebase |
| `feat/GC-v1-auth-hardening` | Auth-hardening lineage — **identical HEAD** to the core branch |
| `main` (upstream) | Team integration branch (Admin / Room-Info work) |

Both feature branches are pushed to `origin` and carry the full module: code, migrations, seeds, verification suite and documentation. Commit convention: `feat(scope): …`, `fix(scope): …`, `docs: …`, `chore: …`. Destructive operations (force-push, history rewrites, hard resets, drops) are prohibited by the project charter.

## Team

| Role | Person |
|---|---|
| Project Mentor | Prof. Sushobhan Sen, Associate Dean, IIT Gandhinagar |
| Global Calendar — module lead | Govindu Srimaan ([@Govindu1729](https://github.com/Govindu1729)) |
| Admin & Room Information modules | Janil ([@Janil-ship-it](https://github.com/Janil-ship-it)), Vipul |

## License

Proprietary — IIT Gandhinagar internal use only. Not for public distribution.

---

*Last updated: 30 November 2026. Verification baseline: 41/41 checks against the Docker deployment built from the committed HEAD.*
