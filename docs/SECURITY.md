# Security Model

Authentication, authorization, auditing and the hardening checklist for production (AV5). Verification evidence: the auth/RBAC groups of the 41-check suite ([report/REPORT.md](report/REPORT.md)).

---

## 1. Authentication

### 1.1 Human users — session cookie

| Property | Value |
|---|---|
| Password storage | `scrypt:<salt>:<hash>` (Node crypto scrypt, per-user random salt) |
| Password verification | Constant-time comparison |
| Session token | JWT, HS256, signed with `JWT_SECRET` (jose) |
| Cookie | `gc_session` — HttpOnly, Secure, SameSite=Lax |
| Lifetime | 8 hours |
| Verification location | Edge middleware (jose only — no DB on the hot path) |

Flow: `POST /api/auth/login` → scrypt verify → sign JWT → set cookie. `GET /api/auth/session` returns the user + permissions; `POST /api/auth/logout` clears the cookie. Invalid/expired sessions: API → `401`, pages → redirect `/login`.

### 1.2 Sibling modules — v1 service keys

Headers: `X-Module-Key: <module>` + `X-Module-Token: <plaintext key>`.

- Keys live in `service_keys`, stored as **scrypt hashes** (legacy sha256 rows are verified format-aware until rotated).
- Verification is **constant-time** (`crypto.timingSafeEqual`).
- **Fail-closed:** missing header, unknown module, inactive key or mismatch ⇒ `401`. There is **no static fallback** — the former `SUPERAPP_MODULE_TOKEN` env var is ignored, and the known dev keys were revoked in the deployment DB (verified over HTTP: legacy token rejected).
- Plaintext is displayed exactly once at issuance; only hashes are stored.
- Revocation (`isActive=false`) takes effect immediately; `lastUsed` is bumped on every successful call.
- A valid human session cookie is also accepted on v1 for the app's own UI, subject to the same RBAC.

### 1.3 Trusted services — internal API

`Authorization: Bearer sk_…` on `/api/internal/*`. Same format-aware, timing-safe key verification as v1, plus per-key module allow-lists and rate limiting (**100 req/min**). Route-level `401` without a key; revoked keys reject immediately (suite group J).

### 1.4 Scheduler — cron

`Authorization: Bearer CRON_SECRET` on `/api/cron/*`. Verified: `401` without/with wrong secret, `200` with the correct secret. **The compose file currently carries a placeholder secret — replace before production (§6).**

## 2. Route-Protection Map

Middleware runs on the **Edge runtime** and does session checks only (jose). It must never import Prisma/MySQL — doing so previously 500'd every admin page. DB-dependent authorization lives in Node-runtime layouts/handlers.

| Path | Middleware | Route-level enforcement |
|---|---|---|
| `/login`, `/api/auth/login`, `/api/auth/logout` | public | — |
| `/health` | public | — (reports DB connectivity/latency only) |
| `/api/v1/*` | exempt | Service key **or** session; ownership checks on writes |
| `/api/cron/*` | exempt | Bearer `CRON_SECRET` |
| `/api/internal/*` | exempt | Bearer `sk_…` + allow-list + rate limit |
| `/admin/*` pages | session | `admin/layout.tsx` (Node): `isSystemAdmin` required |
| `/directory/*` | session | HOD/FIC/Dean/Admin roles only; regular users → `403` |
| All other pages/APIs | session required | Per-route RBAC (`canView`/`canEdit` on the target module) |

"Exempt" never means unauthenticated — every exempt API surface enforces its own credentials.

## 3. Authorization (RBAC)

Manual grants only (stakeholder rule): `user_module_permissions(userId, moduleName, canView, canEdit, grantedBy, grantedAt, revokedAt)`. No position implies permissions automatically.

| Role | Directory | Admin console | Module access |
|---|---|---|---|
| Super admin (`isSystemAdmin`) | yes | yes | all modules |
| Dean / Associate Dean | yes | no | granted categories |
| HOD | yes | no | granted (academic) |
| FIC coordinator / committee chair / co-coordinator | yes | no | granted categories |
| Regular user | **403** | no | granted modules only (may be none) |

Event visibility: `PUBLIC` (everyone), `MODULE_ONLY` (granted modules), `ADMIN_ONLY` (admins). Write paths require `canEdit` on the event's module. **v1 ownership:** a module may only PATCH/DELETE events whose `sourceModule` matches its key — cross-module writes return `403` (suite group F).

The sole super admin in the seeded deployment is the mentor's position account (`assoc.dean.space@iitgn.ac.in`); earlier dev admin accounts were demoted/retired by the seed.

## 4. Audit Trail

Append-only `audit_log`: every create/update/soft-cancel, permission grant/revoke, and service-key issuance/revocation records actor, IP, timestamp and before/after details. Cancelled events retain their full history; nothing is hard-deleted — including test artifacts (labelled `[VERIFY]`, cleaned via soft-cancel/revocation).

## 5. Data & Secrets Hygiene

- **Data localization:** MySQL and the app run on the institute network (AV5 target); no cloud database, no external data services. Email (Resend) is the only optional outbound integration and is disabled until a key is configured.
- **Build context:** `.dockerignore` excludes nested `.env` files, `FIC_CREDENTIALS.csv*`, DB `backups/` and `tmp/` — secrets never enter image layers.
- **Container:** non-root user (`nextjs:1001`); only the standalone server, static assets and Prisma engines are copied to the runner.
- **Reproducibility:** `npm ci` strictly from the lockfile; no injected packages.
- **Key lifecycle:** plaintext shown once; hashes at rest; instant revocation; `lastUsed` monitoring; dev seeds (`seed:service-keys`) are for development only and their known tokens are revoked in the deployment DB.

## 6. Pre-Production Checklist (AV5)

Enforced today: scrypt + timing-safe everywhere · fail-closed service auth · session cookie flags · per-module RBAC + ownership · directory/admin restrictions · full audit · secrets excluded from images.

Before go-live:

1. **Replace the placeholder `CRON_SECRET`** in `docker-compose.yml` with a strong secret (currently `your-cron-secret-change-in-prod`).
2. **Set a production `RESEND_API_KEY`** to activate the email channel (in-app works today).
3. **Terminate TLS in front of the app** — `Secure` cookies assume HTTPS.
4. **Never run `seed:service-keys` in production** — mint keys via Admin → Service Keys.
5. **Rotate legacy sha256 service keys** (IWD/FINANCE era) to scrypt at the next integration checkpoint.
6. Generate fresh `JWT_SECRET` / DB passwords; inject via environment/secrets, not files in the image.
7. Schedule the reminder cron externally (systemd timer/crontab) with the production secret.

## 7. Threat Notes

| Threat | Mitigation |
|---|---|
| Stolen/shared static token | Eliminated — per-module hashed keys, fail-closed, revocation |
| Timing attacks on secrets | Constant-time comparison on passwords and keys |
| Cross-module tampering | Ownership enforcement on every v1 write (`403`) |
| Privilege creep | Manual, revocable, audited grants; no implicit role permissions |
| Session theft via XSS | HttpOnly cookie; no token in localStorage |
| CSRF | SameSite=Lax cookie; state-changing APIs require JSON + custom headers (service keys) |
| Secret leakage via images/logs | Build-context exclusions; hashes only at rest; plaintext shown once |
| Unauthenticated cron/internal access | Route-level Bearer auth despite middleware exemption (tested) |
| Schema/DB drift hiding untracked tables | Migration-only changes; drift check as release gate |
