# Architecture

System design of the Global Calendar module — the central hub of the Campus Infra Management platform. For *why* each choice was made, see [DECISIONS.md](DECISIONS.md).

---

## 1. System Context

The platform is a **hub-and-spoke** system. The Global Calendar owns the only shared database; every other module (Room Info, Admin, R&D, …) is an isolated spoke that publishes and consumes events through the calendar's APIs. Modules never communicate with each other directly — a hard requirement from the stakeholder kickoff ("Module don't talk. The module talks to the global system.").

```mermaid
flowchart LR
    subgraph Spokes
        RI[Room Info]
        AD[Admin]
        RD[R&D]
        OT[Future modules]
    end
    subgraph HUB["Hub — Global Calendar"]
        V1["/api/v1/calendar/* — public contract"]
        INT["/api/internal/* — trusted services"]
        CORE[Events · Reminders · Tasks<br/>RBAC · Audit · Rooms · Directory]
        DB[(MySQL 8)]
    end
    RI & AD & RD & OT -->|service keys| V1 --> CORE --> DB
    RI & AD -->|Bearer sk_…| INT --> CORE
    USERS[Staff browsers] -->|session cookie| CORE
```

Consequences of this design:

- **One source of truth** — a single `calendar_events` table; admin queries and analytics need no cross-module joins.
- **Ownership enforcement** — every v1 write is checked against the calling module; a module can only edit/cancel its own events (`403` otherwise).
- **Independent evolution** — spokes keep their own schemas; module-specific event fields live in a JSON `metadata` column, so new fields need no calendar migration.

## 2. Runtime Architecture (Next.js App Router)

One Next.js 14 application serves UI and API. The critical constraint is the **Edge/Node runtime split**:

| Layer | Runtime | What runs there | What must never run there |
|---|---|---|---|
| `src/middleware.ts` | Edge | JWT session verification (jose), redirects, `x-user-id` header injection | Prisma / MySQL / any Node-only module |
| Pages & layouts (`src/app/**`) | Node | Server components, DB reads, role gates (e.g. `admin/layout.tsx` super-admin check) | — |
| Route handlers (`src/app/api/**`) | Node | All business logic, Prisma transactions, audit writes, scrypt verification | — |

This split is not theoretical: importing Prisma into Edge middleware once caused **every `/admin/*` page to return 500** while the calendar kept working (fixed 30 Nov 2026). The middleware now does edge-safe session checks only; authorization decisions that need the DB live in Node-runtime layouts and route handlers.

### Middleware public paths

`/login`, `/api/auth/login`, `/api/auth/logout`, `/health`, `/api/v1`, `/api/cron`, `/api/internal`.

"Public" means *exempt from the session-cookie check only*. Each of those API surfaces enforces its own authentication at the route level:

- `/api/v1/*` — service key headers **or** human session cookie
- `/api/cron/*` — `Authorization: Bearer CRON_SECRET`
- `/api/internal/*` — `Authorization: Bearer sk_…` service key (allow-list + rate limit)
- `/health` — intentionally public (Docker HEALTHCHECK probe; reports DB latency)

Everything else requires a valid `gc_session` cookie; API paths get `401`, pages redirect to `/login`.

## 3. Request Lifecycles

### Human user (browser)

```
POST /api/auth/login {email, password}
  → scrypt verify (timing-safe) → sign HS256 JWT (jose, 8 h)
  → Set-Cookie: gc_session (HttpOnly, Secure, SameSite=Lax)
Subsequent requests:
  Edge middleware verifies JWT → x-user-id header
  → route handler loads permissions (Prisma) → RBAC filter
  → transaction: business write + audit-log row
```

Read paths filter events by `PUBLIC` visibility **plus** the user's granted modules; write paths require `canEdit` on the target module. The admin console additionally requires `isSystemAdmin`.

### Sibling module (v1)

```
POST /api/v1/calendar/events
  Headers: X-Module-Key: <module> · X-Module-Token: <plaintext key>
  → look up service_keys by module → scrypt hash → timingSafeEqual
  → fail closed on missing/inactive/mismatched (401)
  → Zod validation (forbidden ownership fields rejected)
  → ownership: event.sourceModule must equal caller module
  → Prisma write → bump key.lastUsed
  → response with request ID
```

### Reminder pipeline

```
External scheduler → POST /api/cron/process-reminders (Bearer CRON_SECRET)
  → find due reminders (scheduledAt ≤ now, unsent)
  → create Notification rows (IN_APP) and/or send email (Resend, EMAIL/BOTH)
  → mark processed
UI: NotificationBell polls /api/notifications every 30 s → unread badge → mark-as-read
```

The cron endpoint is verified working; scheduling it (systemd timer/crontab) is a deployment task, not application code.

## 4. Data Architecture

- **13 Prisma models, 14 tables** (incl. `_prisma_migrations`), **6 migrations**, kept in strict three-way sync: `schema.prisma` ↔ migration history ↔ live DB. A drift incident in Nov 2026 (tables present in schema but absent from migrations/DB) made this a release gate — see [PROCESS.md](PROCESS.md).
- **Single event table** with `sourceModule`, `eventType` (`REMINDER`, `MEETING`, `DEADLINE`, `EVENT`, `TASK`, `MILESTONE`), `visibility` (`PUBLIC`, `MODULE_ONLY`, `ADMIN_ONLY`), `status` (`ACTIVE`, `CANCELLED`, `COMPLETED`), optional `recurrenceRule` (RFC 5545 RRULE, expanded client-side by FullCalendar's rrule plugin), and JSON `metadata` (venue via `metadata.room` / `metadata.rooms[]`, module-specific fields).
- **Soft deletes only** — cancellation flips `status`; the audit row keeps the before/after snapshot. Editing a cancelled event returns `409`; DELETE is idempotent.
- **Audit log** — append-only; every create/update/cancel and every permission/key change records actor, IP, timestamp and details.
- **RBAC matrix** — `user_module_permissions (userId, moduleName, canView, canEdit, grantedBy, revokedAt)`; grants are manual, revocable and audited.
- **Indexes** on `sourceModule`, `(startDatetime, endDatetime)`, `visibility`, `status` keep calendar range queries fast; pagination on all list endpoints.

## 5. Integration Contracts

| Contract | Stability | Auth | Notes |
|---|---|---|---|
| `/api/v1/calendar/*` | Versioned, documented ([api-contracts](api-contracts/global-calendar-api.md)) | Per-module service keys | The only surface sibling modules should use |
| `/api/internal/events` | Internal | Bearer `sk_…` + module allow-list | 100 req/min rate limit; same key verification as v1 |
| App `/api/*` | Private to this UI | Session cookie | May change without notice; not an integration contract |

Serialization rule: IDs are stringified in v1 responses; input timestamps must be ISO-8601 with an explicit timezone, output is ISO-8601 UTC. v1 error envelope: `{ error: { code, message, requestId } }` with an `X-Request-Id` header on every response; the private app APIs use `{ success, … }` envelopes.

## 6. Deployment Topology

```
docker compose
├── db       mysql:8.0            host ${DB_PORT:-3306} → 3306   (template: 3307)
│            volume mysql_data · healthcheck: mysqladmin ping
├── migrate  Dockerfile target=prisma
│            runs `npx prisma migrate deploy` once, then exits
└── app      Dockerfile target=runner (standalone Next.js)
             host ${APP_PORT:-3000} → 3000 · non-root nextjs:1001
             image HEALTHCHECK: curl /health
             depends_on: db healthy + migrate completed successfully
network: campus-net (bridge)
```

Multi-stage build: `deps` (npm ci from lockfile, Prisma schema copied before install so `prisma generate` succeeds) → `prisma` (migration tooling) → `builder` (next build, standalone output) → `runner` (alpine + curl, standalone server + static + Prisma engines only). Secrets are never baked into the image; `.dockerignore` excludes `.env` files, credential CSVs, backups and tmp artifacts.

Production target: **AV5 data center (IITGN)** — same compose topology on the campus network, TLS terminated in front of the app, strong secrets injected via environment, external scheduler for the reminder cron. Checklist: [SECURITY.md](SECURITY.md) §6 and [DEPLOYMENT.md](DEPLOYMENT.md).
