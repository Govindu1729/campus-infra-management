# Deployment & Operations

How to run the Global Calendar locally and how it is handed to the IITGN AV5 data center. Security prerequisites: [SECURITY.md](SECURITY.md) §6.

---

## 1. Topology

`docker-compose.yml` starts three services on a private bridge network (`campus-net`):

| Service | Image / build | Host port | Role | Health |
|---|---|---|---|---|
| `db` | `mysql:8.0` | `${DB_PORT:-3306}` (template: **3307**) | Persistent store, volume `mysql_data` | `mysqladmin ping` (10s interval, 30s start period) |
| `migrate` | Dockerfile target `prisma` | — | Runs `npx prisma migrate deploy` once, then exits | Must exit 0 before app starts |
| `app` | Dockerfile target `runner` | `${APP_PORT:-3000}` | Standalone Next.js server | Image `HEALTHCHECK`: `curl -fsS /health` (30s interval, 20s start period) |

Startup order is enforced: `db` healthy → `migrate` completed successfully → `app`. A failed migration blocks the app from starting — schema/DB drift cannot reach production silently.

### Dockerfile stages

```
deps     node:20-alpine · npm ci (lockfile-faithful) · Prisma schema copied pre-install
prisma   deps + migration tooling (used by the migrate service)
builder  full source · next build → standalone output
runner   alpine + curl · standalone server + static + Prisma engines
         non-root nextjs:1001 · EXPOSE 3000 · HEALTHCHECK /health
```

`.dockerignore` keeps `.env` files, credential CSVs, `backups/` and `tmp/` out of the build context.

## 2. Environment Reference

Root `.env` (compose):

| Variable | Template value | Notes |
|---|---|---|
| `MYSQL_ROOT_PASSWORD` / `MYSQL_PASSWORD` | change-me | Set strong values |
| `MYSQL_DATABASE` / `MYSQL_USER` | `campus_infra` / `campus` | |
| `DB_PORT` / `APP_PORT` | `3307` / `3000` | Host-side ports |
| `JWT_SECRET` | change-me | ≥ 48 random bytes; `node -e "console.log(require('crypto').randomBytes(48).toString('base64'))"` |
| `NEXTAUTH_SECRET` / `NEXTAUTH_URL` | change-me / localhost | Reserved for future SSO; unused by current code |

Set by compose for the app container: `DATABASE_URL` (derived from MySQL vars, host `db`), `NODE_ENV=production`, `CRON_SECRET` (**placeholder — replace**), `SUPERAPP_MODULE_TOKEN` (**legacy, ignored by v1**).

App `.env` (`apps/global-calendar/.env`, host-side dev/seed): `DATABASE_URL` pointing at `localhost:${DB_PORT}`, `JWT_SECRET` matching root, optional `RESEND_API_KEY`.

## 3. Bring-Up

```bash
cp .env.example .env                 # edit secrets
docker compose up -d --build         # db → migrate → app
docker compose ps                    # app should become "healthy"
curl http://localhost:3000/health    # {"status":"ok","db":"ok",...}
```

### Migrations

- Applied automatically by the `migrate` service on every `up` (`prisma migrate deploy`).
- Current history: **6 migrations** (init schema → users → rooms → participant relation → MISSION-003 reconcile → add EVENT type).
- New schema changes: `npx prisma migrate dev --name <change>` locally, commit the migration folder, redeploy. Never edit the DB by hand.

### Seeding (dev only)

From the host against the exposed DB port:

```bash
cd apps/global-calendar
npm install
npm run seed:all            # super admin + 93 rooms + 108 FIC officials
npm run seed:filler         # optional demo events
# npm run seed:service-keys # DEV ONLY — known-token keys; never in production
```

Production service keys are minted in **Admin → Service Keys** (or the admin API); plaintext is shown once.

## 4. Verification After Deploy

```bash
node apps/global-calendar/scripts/verify-deployment.mjs http://localhost:3000
```

41 HTTP checks across auth, RBAC, v1 contract, lifecycle/ownership, reminders/cron, internal API. Expected: **41/41 PASS**, container healthy. Always verify an image built from the committed HEAD (see [PROCESS.md](PROCESS.md), lesson 1).

## 5. Operations Runbook

**Health & logs**

```bash
curl -s http://localhost:3000/health          # status + DB latency
docker inspect --format '{{.State.Health.Status}}' campus-app
docker compose logs -f app
docker compose logs migrate                    # migration output
```

**Reminder cron (required for alerts to fire)** — the endpoint is verified; schedule it externally:

```bash
# crontab -e  (every 5 minutes, example)
*/5 * * * * curl -fsS -X POST http://localhost:3000/api/cron/process-reminders \
  -H "Authorization: Bearer <CRON_SECRET>" >> /var/log/gc-cron.log 2>&1
```

**Service-key lifecycle** — issue: Admin → Service Keys (choose module, copy plaintext once). Rotate: issue new → update the caller → revoke old (effective immediately). Audit: `lastUsed` per key; all issuance/revocation audited.

**Backup / restore** (volume `mysql_data`; local dumps go to gitignored `backups/`):

```bash
docker exec campus-db sh -c 'mysqldump -u root -p"$MYSQL_ROOT_PASSWORD" campus_infra' > backups/gc-$(date +%F).sql
# restore: pipe the dump back into mysql inside the container, then re-run migrate deploy
```

**Rebuild from HEAD** (the only supported way to update the deployment):

```bash
git pull && docker compose up -d --build
```

## 6. AV5 Handoff Checklist

1. Complete [SECURITY.md](SECURITY.md) §6 (strong `CRON_SECRET`, TLS, fresh secrets, no dev seeds, key rotation, Resend key).
2. Clone the repo on the AV5 host; inject production `.env` (not committed).
3. `docker compose up -d --build`; confirm migrate exits 0 and app is healthy.
4. Run the 41-check suite against the deployment; archive results.
5. Install the cron schedule (above) with the production secret.
6. Mint production service keys for sibling modules; distribute plaintext once via a secure channel.
7. Establish the backup cadence and verify a restore.
8. Confirm no public exposure except the app port behind TLS; DB port bound to internal interfaces only.
