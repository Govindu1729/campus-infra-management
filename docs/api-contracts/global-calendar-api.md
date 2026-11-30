# Global Calendar API Contract — v1

**Audience:** sibling module teams (SuperApp integration).
**Base path:** `/api/v1/calendar` · **Owner:** Global Calendar module. Breaking changes require PR review by the owner.
**Status:** Implemented and verified (41-check suite, groups C–G). This document matches the shipped code (`src/app/api/v1/`, `src/lib/v1/`).

> The app's internal `/api/*` routes (session-cookie auth) are **private to the Global Calendar UI** and are not an integration contract. Integrate only against `/api/v1/calendar/*` (or `/api/internal/*` if you are a trusted institute service with an allow-listed key).

---

## 1. Authentication

### Module-to-module (recommended)

```
X-Module-Key:   <module-key>
X-Module-Token: <service-key plaintext>
```

- Keys are issued per module by the super admin (**Admin → Service Keys**), stored as scrypt hashes, verified timing-safe, **fail-closed** (missing/unknown/inactive/mismatched → `401`). The legacy static `SUPERAPP_MODULE_TOKEN` is **rejected**.
- Recognized module keys → event `sourceModule`:

| Module key | sourceModule |
|---|---|
| `global-calendar` | `GLOBAL` |
| `room-info` | `INFRASTRUCTURE` |
| `rnd` | `RESEARCH_ADVANCEMENT` |
| `student-welfare` | `STUDENT_WELFARE` |
| `academic-affairs` | `ACADEMIC_AFFAIRS` |
| `finance`, `hms` | `GLOBAL` (legacy) |

### Human (browser)

A valid `gc_session` session cookie is also accepted; writes then follow the user's manual module grants (admins: all modules).

## 2. Conventions

- **Timestamps (input):** ISO 8601 with seconds and an explicit timezone, e.g. `2026-12-01T09:00:00+05:30`. Naive timestamps are rejected.
- **Timestamps (output):** ISO 8601 UTC (`Z`).
- **IDs:** strings in JSON.
- **Request IDs:** every response carries `X-Request-Id`; errors embed the same `requestId`.
- **Error envelope:**

```json
{ "error": { "code": "VALIDATION_ERROR", "message": "…", "requestId": "req_…" } }
```

| Code | HTTP | Meaning |
|---|---|---|
| `UNAUTHORIZED` | 401 | Missing/invalid credentials (fail-closed) |
| `INVALID_JSON` | 400 | Body is not JSON |
| `FORBIDDEN_FIELD` | 400 | Body contains ownership fields you may not send |
| `VALIDATION_ERROR` | 400 | Schema violation (details in `message`) |
| `FORBIDDEN` | 403 | Authenticated but not permitted (RBAC / ownership) |
| `NOT_FOUND` | 404 | No such event |
| `ALREADY_CANCELLED` | 409 | Attempt to modify a cancelled event |

## 3. Event object

```json
{
  "id": "123",
  "title": "Space committee review",
  "description": null,
  "startAt": "2026-12-01T03:30:00.000Z",
  "endAt": "2026-12-01T04:30:00.000Z",
  "timeZone": "Asia/Kolkata",
  "allDay": false,
  "location": "AB5/348",
  "relatedEntityType": "room",
  "relatedEntityId": "ab5-348",
  "moduleKey": "room-info",
  "ownerModuleKey": "room-info",
  "status": "active",
  "createdAt": "2026-11-30T09:00:00.000Z",
  "updatedAt": "2026-11-30T09:00:00.000Z"
}
```

`status` is `active` | `cancelled`. Events are **never hard-deleted**.

## 4. Endpoints

### `GET /api/v1/calendar/events` — list

| Query param | Type | Default | Notes |
|---|---|---|---|
| `from` / `to` | ISO 8601 w/ tz | — | Overlap window: `end ≥ from` and `start ≤ to` |
| `moduleKey` | string | — | Filter by owner module key |
| `limit` | int 1–100 | 50 | |
| `offset` | int ≥ 0 | 0 | |
| `includeCancelled` | `true`\|`false` | `false` | |

`200` → `{ "data": [Event…], "meta": { "total", "limit", "offset" } }`.
Results are ordered by start time and filtered per-event by read permission (PUBLIC events are visible to all callers; `ADMIN_ONLY` is hidden from non-admin humans; modules see their own plus non-admin-restricted events). `meta.total` is the query-window count before per-event visibility filtering.

### `POST /api/v1/calendar/events` — create

Body (validated by Zod; `endAt` must be later than `startAt`):

| Field | Required | Constraints |
|---|---|---|
| `title` | yes | 1–255 chars |
| `startAt`, `endAt` | yes | ISO 8601, seconds + explicit tz |
| `description` | no | ≤ 2000 chars |
| `timeZone` | no | default `Asia/Kolkata` |
| `allDay` | no | default `false` |
| `location` | no | ≤ 500 chars (free text; venue is never mandatory) |
| `relatedEntityType`, `relatedEntityId` | no | ≤ 100 chars each (e.g. `room` + room slug) |

**Forbidden fields** (ownership is derived from your credentials, never from the body): `moduleKey`, `moduleId`, `ownerModuleKey`, `ownerModuleId` → `400 FORBIDDEN_FIELD`.

Ownership: module callers create events owned by their own module. Human callers: `relatedEntityType: "room"` → `INFRASTRUCTURE`, otherwise `GLOBAL` (subject to their grants). v1-created events are published as `PUBLIC` meetings; reminders, tasks and deadlines are first-class objects created through the Global Calendar UI/APIs.

`201` → `{ "data": Event }` · `400` · `401` · `403`.

### `GET /api/v1/calendar/events/{id}` — fetch

`200` → `{ "data": Event }` · `401` · `403` (not readable) · `404`.

### `PATCH /api/v1/calendar/events/{id}` — update (partial)

Any subset of the create fields. `endAt > startAt` is re-validated against the merged state; `location`/`timeZone`/`relatedEntity*` merge into metadata without dropping other keys.

Order of checks: `401` → `404` → **`409 ALREADY_CANCELLED`** → **`403` ownership** (a module may update only its own events) → `400` validation.

`200` → `{ "data": Event }`.

### `DELETE /api/v1/calendar/events/{id}` — soft cancel

Sets `status = cancelled`; the row and its audit history are retained. **Idempotent:** cancelling an already-cancelled event returns `200` with the event. Ownership enforced for module callers (`403` otherwise).

`200` → `{ "data": Event }` · `401` · `403` · `404`.

## 5. Integration checklist

1. Request a service key for your module from the super admin; store the plaintext securely (shown once).
2. Send both headers on every call; handle `401` by requesting re-issuance (keys can be revoked at any time).
3. Never send ownership fields; never assume you can edit another module's events.
4. Use explicit-timezone timestamps; treat IDs as opaque strings.
5. Log the `X-Request-Id` from failures — it correlates with the calendar's audit trail.

**Example**

```bash
curl -X POST https://<host>/api/v1/calendar/events \
  -H "Content-Type: application/json" \
  -H "X-Module-Key: room-info" \
  -H "X-Module-Token: <service-key>" \
  -d '{
    "title": "Room audit walkthrough",
    "startAt": "2026-12-01T09:00:00+05:30",
    "endAt":   "2026-12-01T10:00:00+05:30",
    "location": "AB5/348",
    "relatedEntityType": "room",
    "relatedEntityId": "ab5-348"
  }'
```
