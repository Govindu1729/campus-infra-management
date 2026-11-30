# Global Calendar — App Workspace

The Global Calendar module of Campus Infra Management (IIT Gandhinagar): the reminder-first central hub for events, deadlines, tasks and alerts across all campus modules.

**Start here:** the [root README](../../README.md) covers setup, configuration, architecture and verification. This file is the quick reference for working inside `apps/global-calendar/`.

## Documentation

| Topic | Document |
|---|---|
| Setup, stack & rationale | [Root README](../../README.md) |
| System design & runtime split | [docs/ARCHITECTURE.md](../../docs/ARCHITECTURE.md) |
| Decision records | [docs/DECISIONS.md](../../docs/DECISIONS.md) |
| Development process & timeline | [docs/PROCESS.md](../../docs/PROCESS.md) |
| Security model & hardening | [docs/SECURITY.md](../../docs/SECURITY.md) |
| Deployment & operations | [docs/DEPLOYMENT.md](../../docs/DEPLOYMENT.md) |
| v1 integration contract | [docs/api-contracts/global-calendar-api.md](../../docs/api-contracts/global-calendar-api.md) |
| Final verification report | [docs/report/REPORT.md](../../docs/report/REPORT.md) |

## Local development

```bash
cp .env.example .env      # DATABASE_URL + JWT_SECRET (see root README for the Docker DB port)
npm install
npx prisma migrate dev
npm run seed:all
npm run dev               # http://localhost:3000
```

## Scripts

| Script | Purpose |
|---|---|
| `dev` / `build` / `start` / `lint` | Next.js lifecycle |
| `db:migrate` / `db:studio` / `db:reset` | Prisma tooling |
| `seed:all` | Super admin + 93 IITGN rooms + 108 FIC officials |
| `seed:filler` | Demo events for the calendar |
| `seed:service-keys` | **Dev only** — known-token keys; never run in production |
| `seed:complete` | `seed:all` + filler + dev service keys |
| `import:iitgn` | Curated IITGN events import (deduplicated, re-runnable) |

Verification suite (from repo root or here): `node scripts/verify-deployment.mjs http://localhost:3000` — 41 HTTP checks.

## Rules for sibling modules

Do **not** write to this module's database directly. Push/pull events via the versioned REST contract (`/api/v1/calendar/*`) with a per-module service key — see the [API contract](../../docs/api-contracts/global-calendar-api.md). Keys are minted by the super admin in **Admin → Service Keys**; static/shared tokens are rejected (fail-closed). Cross-module writes to events you don't own return `403`.
