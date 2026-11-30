#!/usr/bin/env node
/**
 * Deployment verification suite — Global Calendar (MISSION-003 / MISSION-002 re-validation)
 *
 * Runs against a live deployment (default http://localhost:3000) and verifies:
 *   A. Health & session auth
 *   B. Service-key admin (create / RBAC / no secret leakage)
 *   C. v1 module auth hardening (static dev token must FAIL CLOSED)
 *   D. v1 human auth & module authorization
 *   E. v1 validation & spec compliance
 *   F. v1 lifecycle & cross-module ownership
 *   G. Key revocation & lastUsed audit
 *   H. Reminders / tasks / notifications / cron
 *   I. Directory RBAC (HOD vs regular user)
 *
 * Usage: node scripts/verify-deployment.mjs [baseUrl]
 * Writes JSON results to tmp/verify-results.json (repo root) and prints a summary.
 * Test artifacts are labelled [VERIFY] and cleaned up (events soft-cancelled, keys revoked).
 */

const BASE = process.argv[2] || 'http://localhost:3000';
const CRON_SECRET = process.env.CRON_SECRET || 'your-cron-secret-change-in-prod';

const USERS = {
  admin: { email: 'assoc.dean.space@iitgn.ac.in', password: 'Iitgn@assocdeanspace' },
  dean: { email: 'dean.campus@iitgn.ac.in', password: 'Iitgn@deancampus' },
  hod: { email: 'hod.cse@iitgn.ac.in', password: 'Iitgn@hodcse' },
  regular: { email: 'test.regular@iitgn.ac.in', password: 'Iitgn@testregular' },
};

const results = [];
let cookies = {}; // role -> gc_session cookie string

async function req(method, path, { body, headers = {}, cookie } = {}) {
  const h = { ...headers };
  if (body !== undefined) h['Content-Type'] = 'application/json';
  if (cookie) h['Cookie'] = cookie;
  const res = await fetch(BASE + path, {
    method,
    headers: h,
    body: body !== undefined ? JSON.stringify(body) : undefined,
    redirect: 'manual',
  });
  let json = null;
  const text = await res.text();
  try { json = JSON.parse(text); } catch { /* non-JSON */ }
  return { status: res.status, json, text, headers: res.headers };
}

function record(id, name, pass, expected, actual, note = '') {
  results.push({ id, name, pass, expected, actual, note });
  console.log(`${pass ? 'PASS' : 'FAIL'}  ${String(id).padStart(2)}. ${name}  [expected ${expected}, got ${actual}]${note ? ' — ' + note : ''}`);
}

async function login(role) {
  const r = await req('POST', '/api/auth/login', { body: USERS[role] });
  const setCookie = r.headers.get('set-cookie') || '';
  const m = setCookie.match(/gc_session=([^;]+)/);
  if (m) cookies[role] = 'gc_session=' + m[1];
  return r;
}

const ev = (title, extra = {}) => ({
  title,
  startAt: '2026-12-10T09:00:00+05:30',
  endAt: '2026-12-10T11:00:00+05:30',
  ...extra,
});

async function main() {
  console.log(`\nVerification target: ${BASE}  (${new Date().toISOString()})\n`);

  // ---------- A. Health & session ----------
  let r = await req('GET', '/health');
  record(1, 'GET /health', r.status === 200 && r.json?.status === 'ok' && r.json?.db === 'ok', '200 ok/db ok', r.status, `db latency ${r.json?.latencyMs}ms`);

  r = await login('admin');
  record(2, 'Login super admin', r.status === 200 && !!cookies.admin, '200 + gc_session', r.status);

  r = await req('POST', '/api/auth/login', { body: { email: USERS.admin.email, password: 'wrong-password' } });
  record(3, 'Login bad password rejected', r.status === 401, '401', r.status);

  r = await req('GET', '/api/auth/session', { cookie: cookies.admin });
  record(4, 'Session with cookie', r.status === 200 && r.json?.success === true, '200', r.status);

  r = await req('GET', '/api/auth/session');
  record(5, 'Session without cookie', r.status === 401, '401', r.status);

  await login('dean'); await login('hod'); await login('regular');
  const adminId = (await req('GET', '/api/auth/session', { cookie: cookies.admin })).json?.user?.id;

  // ---------- B. Service-key admin ----------
  r = await req('POST', '/api/admin/service-keys', { cookie: cookies.admin, body: { name: '[VERIFY] gc key', moduleName: 'global-calendar' } });
  const gcKey = r.json?.key; const gcKeyId = r.json?.serviceKey?.id;
  record(6, 'Admin creates service key (plaintext once)', r.status === 201 && typeof gcKey === 'string' && gcKey.length > 10, '201 + key', r.status);

  r = await req('POST', '/api/admin/service-keys', { cookie: cookies.dean, body: { name: '[VERIFY] nope', moduleName: 'global-calendar' } });
  record(7, 'Non-admin cannot create keys', r.status === 403, '403', r.status);

  r = await req('POST', '/api/admin/service-keys', { cookie: cookies.admin, body: { name: '[VERIFY] rnd key', moduleName: 'rnd' } });
  const rndKey = r.json?.key; const rndKeyId = r.json?.serviceKey?.id;
  record(8, 'Second module key (rnd) created', r.status === 201 && !!rndKey, '201', r.status);

  r = await req('GET', '/api/admin/service-keys', { cookie: cookies.admin });
  const leak = JSON.stringify(r.json || {}).includes('keyHash') || JSON.stringify(r.json || {}).includes(gcKey);
  record(9, 'Key list never leaks hash/plaintext', r.status === 200 && !leak, '200, no secrets', r.status);

  // ---------- C. v1 module auth hardening ----------
  const v1 = (method, path, opts = {}) => req(method, '/api/v1/calendar/events' + path, opts);
  const mod = (key, token) => ({ 'X-Module-Key': key, 'X-Module-Token': token });

  r = await v1('POST', '', { body: ev('[VERIFY] no auth') });
  record(10, 'v1 create without auth', r.status === 401, '401', r.status);

  r = await v1('POST', '', { headers: mod('global-calendar', 'dev-module-token-change-in-prod'), body: ev('[VERIFY] legacy token') });
  record(11, 'LEGACY STATIC DEV TOKEN REJECTED (P1 fix)', r.status === 401, '401', r.status, 'static fallback removed — fails closed');

  r = await v1('POST', '', { headers: mod('global-calendar', 'totally-wrong-token'), body: ev('[VERIFY] wrong token') });
  record(12, 'Wrong token rejected', r.status === 401, '401', r.status);

  r = await v1('POST', '', { headers: mod('not-a-module', gcKey), body: ev('[VERIFY] unknown module') });
  record(13, 'Unknown module key rejected', r.status === 401, '401', r.status);

  r = await v1('POST', '', { headers: mod('global-calendar', gcKey), body: ev('[VERIFY] module event') });
  const modEventId = r.json?.data?.id;
  record(14, 'Valid service key creates event', r.status === 201 && r.json?.data?.moduleKey === 'global-calendar', '201', r.status, `event #${modEventId}`);

  // ---------- D. v1 human auth ----------
  r = await v1('POST', '', { cookie: cookies.dean, body: ev('[VERIFY] human event') });
  const humanEventId = r.json?.data?.id;
  record(15, 'Human (dean, GLOBAL edit) creates event', r.status === 201, '201', r.status, `event #${humanEventId}`);

  r = await v1('POST', '', { cookie: cookies.dean, body: ev('[VERIFY] out of scope', { relatedEntityType: 'room' }) });
  record(16, 'Human out-of-scope module rejected', r.status === 403, '403', r.status);

  r = await v1('GET', '', { cookie: cookies.dean });
  record(17, 'List with session cookie only', r.status === 200 && typeof r.json?.meta?.total === 'number', '200 + meta', r.status, `total ${r.json?.meta?.total}`);

  // ---------- E. Validation & spec ----------
  r = await v1('POST', '', { headers: mod('global-calendar', gcKey), body: ev('[VERIFY] forbidden', { moduleKey: 'rnd' }) });
  record(18, 'Forbidden field injection rejected', r.status === 400 && r.json?.error?.code === 'FORBIDDEN_FIELD', '400 FORBIDDEN_FIELD', r.status + ' ' + (r.json?.error?.code || ''));

  r = await v1('POST', '', { headers: mod('global-calendar', gcKey), body: ev('[VERIFY] bad range', { endAt: '2026-12-10T08:00:00+05:30' }) });
  record(19, 'endAt <= startAt rejected', r.status === 400 && r.json?.error?.code === 'VALIDATION_ERROR', '400 VALIDATION_ERROR', r.status + ' ' + (r.json?.error?.code || ''));

  r = await v1('GET', '/' + modEventId, { headers: mod('global-calendar', gcKey) });
  record(20, 'Get single event', r.status === 200 && r.json?.data?.id === String(modEventId), '200', r.status);

  r = await v1('GET', '/999999', { headers: mod('global-calendar', gcKey) });
  record(21, 'Get missing event', r.status === 404 && r.json?.error?.code === 'NOT_FOUND', '404 NOT_FOUND', r.status);

  // ---------- F. Lifecycle & ownership ----------
  r = await v1('PATCH', '/' + modEventId, { headers: mod('global-calendar', gcKey), body: { title: '[VERIFY] module event (updated)' } });
  record(22, 'Owner module PATCH', r.status === 200, '200', r.status);

  r = await v1('PATCH', '/' + modEventId, { headers: mod('rnd', rndKey), body: { title: '[VERIFY] hijack' } });
  record(23, 'Cross-module PATCH rejected', r.status === 403, '403', r.status);

  r = await v1('DELETE', '/' + modEventId, { headers: mod('rnd', rndKey) });
  record(24, 'Cross-module DELETE rejected', r.status === 403, '403', r.status);

  r = await v1('DELETE', '/' + modEventId, { headers: mod('global-calendar', gcKey) });
  record(25, 'Owner soft delete -> cancelled', r.status === 200 && r.json?.data?.status === 'cancelled', '200 cancelled', r.status + ' ' + (r.json?.data?.status || ''));

  r = await v1('DELETE', '/' + modEventId, { headers: mod('global-calendar', gcKey) });
  record(26, 'Soft delete idempotent', r.status === 200, '200', r.status);

  r = await v1('PATCH', '/' + modEventId, { headers: mod('global-calendar', gcKey), body: { title: 'x' } });
  record(27, 'PATCH cancelled -> 409', r.status === 409 && r.json?.error?.code === 'ALREADY_CANCELLED', '409 ALREADY_CANCELLED', r.status + ' ' + (r.json?.error?.code || ''));

  // ---------- G. Revocation & lastUsed ----------
  r = await req('GET', '/api/admin/service-keys', { cookie: cookies.admin });
  const gcRow = (r.json?.keys || []).find(k => String(k.id) === String(gcKeyId));
  record(28, 'lastUsed bumped on successful auth', !!gcRow?.lastUsed, 'lastUsed set', gcRow?.lastUsed ? 'set' : 'null');

  r = await req('DELETE', '/api/admin/service-keys/' + gcKeyId, { cookie: cookies.admin });
  const revokedOk = r.status === 200;
  r = await v1('GET', '', { headers: mod('global-calendar', gcKey) });
  record(29, 'Revoked key fails closed', revokedOk && r.status === 401, '401 after revoke', r.status);

  // ---------- H. Reminders / tasks / notifications / cron ----------
  r = await req('POST', '/api/reminders', { cookie: cookies.dean, body: { eventId: Number(humanEventId), reminderType: 'BEFORE_EVENT', minutesBefore: 60, channel: 'IN_APP', message: '[VERIFY] reminder' } });
  const reminderId = r.json?.reminder?.id;
  record(30, 'Create reminder on event', (r.status === 200 || r.status === 201) && !!reminderId, '2xx + reminder', r.status);

  r = await req('GET', '/api/reminders?eventId=' + humanEventId, { cookie: cookies.dean });
  record(31, 'List reminders for event', r.status === 200 && Array.isArray(r.json?.reminders), '200 + array', r.status);

  r = await req('POST', '/api/tasks', { cookie: cookies.admin, body: { sourceModule: 'GLOBAL', title: '[VERIFY] deployment check task', deadline: '2026-12-11T12:00:00.000Z', priority: 'MEDIUM', assigneeIds: [adminId] } });
  const taskId = r.json?.task?.id;
  record(32, 'Create task + assign', (r.status === 200 || r.status === 201) && !!taskId, '2xx + task', r.status, `task #${taskId}`);

  r = await req('GET', '/api/tasks', { cookie: cookies.admin });
  record(33, 'List tasks', r.status === 200 && Array.isArray(r.json?.tasks), '200 + array', r.status);

  r = await req('GET', '/api/notifications', { cookie: cookies.admin });
  const hasTaskNotif = (r.json?.notifications || []).some(n => n.type === 'TASK_ASSIGNED');
  record(34, 'Assignment notification delivered', r.status === 200 && hasTaskNotif, '200 + TASK_ASSIGNED', r.status);

  r = await req('GET', '/api/cron/process-reminders');
  const cronNoAuth = r.status === 401;
  r = await req('GET', '/api/cron/process-reminders', { headers: { Authorization: 'Bearer ' + CRON_SECRET } });
  record(35, 'Cron: no secret 401 / with secret 200', cronNoAuth && r.status === 200, '401 then 200', (cronNoAuth ? '401' : '?') + ' then ' + r.status);

  // ---------- I. Directory RBAC ----------
  r = await req('GET', '/api/directory', { cookie: cookies.hod });
  record(36, 'Directory accessible to HOD', r.status === 200, '200', r.status);

  r = await req('GET', '/api/directory', { cookie: cookies.regular });
  record(37, 'Directory blocked for regular user', r.status === 403, '403', r.status);

  r = await req('GET', '/api/directory');
  record(38, 'Directory unauthenticated', r.status === 401, '401', r.status);

  // ---------- J. Internal service API (Bearer sk_ key) ----------
  r = await req('POST', '/api/internal/events');
  record(39, 'Internal API reachable, no auth -> route 401', r.status === 401 && /Authorization/.test(r.json?.message || ''), '401 (route-level)', r.status + ' ' + (r.json?.message || ''));

  r = await req('POST', '/api/admin/service-keys', { cookie: cookies.admin, body: { name: '[VERIFY] internal key', moduleName: 'global-calendar', permissions: { canCreate: true, canRead: true, canUpdate: true, canDelete: true, allowedModules: ['GLOBAL'] } } });
  const intKey = r.json?.key; const intKeyId = r.json?.serviceKey?.id;
  r = await req('POST', '/api/internal/events', { headers: { Authorization: 'Bearer ' + intKey }, body: { sourceModule: 'GLOBAL', title: '[VERIFY] internal event', startTime: '2026-12-12T09:00:00+05:30', endTime: '2026-12-12T10:00:00+05:30', eventType: 'MEETING', visibility: 'PUBLIC' } });
  const intEventId = r.json?.event?.id;
  record(40, 'Fresh scrypt key works on internal API', r.status === 201 && !!intEventId, '201', r.status, `event #${intEventId}`);

  await req('DELETE', '/api/admin/service-keys/' + intKeyId, { cookie: cookies.admin });
  r = await req('POST', '/api/internal/events', { headers: { Authorization: 'Bearer ' + intKey }, body: {} });
  record(41, 'Revoked key rejected on internal API', r.status === 401, '401', r.status);

  // ---------- Cleanup ----------
  await v1('DELETE', '/' + humanEventId, { cookie: cookies.dean }); // soft-cancel human test event
  if (intEventId) await v1('DELETE', '/' + intEventId, { cookie: cookies.dean }); // soft-cancel internal test event
  if (reminderId) await req('DELETE', '/api/reminders?id=' + reminderId, { cookie: cookies.dean });
  if (rndKeyId) await req('DELETE', '/api/admin/service-keys/' + rndKeyId, { cookie: cookies.admin });
  console.log('\nCleanup: human test event soft-cancelled, verify reminder removed, both verify keys revoked.');
  console.log('Note: task #' + taskId + ' ([VERIFY] label) has no DELETE endpoint — left for UI demonstration.');

  // ---------- Summary ----------
  const passed = results.filter(x => x.pass).length;
  console.log(`\n==== RESULT: ${passed}/${results.length} PASS ====\n`);
  const fs = await import('node:fs');
  const path = await import('node:path');
  const outDir = path.resolve(process.cwd(), '../../tmp');
  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(path.join(outDir, 'verify-results.json'), JSON.stringify({ base: BASE, ranAt: new Date().toISOString(), passed, total: results.length, results }, null, 2));
  process.exit(passed === results.length ? 0 : 1);
}

main().catch(e => { console.error('SUITE ERROR:', e); process.exit(2); });
