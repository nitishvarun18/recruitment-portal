// Runs all six QA scenarios plus security checks over real HTTP.
// PASS is computed from what the server returned. Nothing is hard-coded.
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { parseCsv, toCsv } from '../backend/src/csv.js';
import { FIELDS } from '../backend/src/rules.js';
import { ROOT, client, startServer } from './helpers.mjs';

const file = (p) => readFileSync(path.join(ROOT, p), 'utf8');
const sha = (s) => createHash('sha256').update(s).digest('hex');
const ORIGINAL = 'data/original/practice-data.csv';
const originalText = file(ORIGINAL);
const [header, ...cells] = parseCsv(originalText);
const originalRows = cells.map((c) => Object.fromEntries(header.map((h, i) => [h, c[i]])));

let server = await startServer();
const transcript = [];
let http = client(server.base, transcript);
const as = {};
for (const r of ['owner', 'recruiter', 'viewer', 'requester', 'agent']) as[r] = await http.signIn(r);
transcript.length = 0;

const scenarios = [];
async function scenario(id, title, fn) {
  const checks = [];
  const from = transcript.length;
  const check = (name, expected, observed) => {
    const pass = JSON.stringify(expected) === JSON.stringify(observed);
    checks.push({ name, expected, observed, pass });
  };
  try { await fn(check); } catch (e) { checks.push({ name: 'Scenario ran to the end', expected: true, observed: String(e), pass: false }); }
  const s = { id, title, pass: checks.length > 0 && checks.every((c) => c.pass), checks, transcript: transcript.slice(from) };
  scenarios.push(s);
  console.log(`${s.pass ? 'PASS' : 'FAIL'}  ${id}  ${title}  (${checks.filter((c) => c.pass).length}/${checks.length} checks)`);
  for (const c of checks) {
    console.log(`      ${c.pass ? 'pass' : 'FAIL'}  ${c.name}`);
    if (!c.pass) console.log(`            expected ${JSON.stringify(c.expected)}\n            observed ${JSON.stringify(c.observed)}`);
  }
}
const patch = (id, status, role) => http.call('PATCH', `/api/applications/${id}/status`, { json: { status }, cookie: as[role] });
const get = async (id) => (await http.call('GET', `/api/applications/${id}`, { cookie: as.owner })).data?.record;
const list = async (role) => (await http.call('GET', '/api/applications', { cookie: as[role] })).data;
const code = (r) => `${r.status} ${r.error?.code ?? 'OK'}`;

await scenario('T01', 'Normal workflow', async (check) => {
  const before = await list('recruiter');
  check('24 records load', 24, before.total);
  check('Every value in all five fields matches the original CSV', true, JSON.stringify(before.records) === JSON.stringify(originalRows));
  const a = await patch('APPLICATION-0001', 'open', 'recruiter');
  check('Recruiter moves APPLICATION-0001 from pending to open', '200 open', `${a.status} ${a.data?.record?.status}`);
  const b = await patch('APPLICATION-0011', 'closed', 'recruiter');
  check('Recruiter moves APPLICATION-0011 from open to closed', '200 closed', `${b.status} ${b.data?.record?.status}`);
  const c = await patch('APPLICATION-0002', 'closed', 'owner');
  check('Owner moves APPLICATION-0002 from pending to closed', '200 closed', `${c.status} ${c.data?.record?.status}`);
  const sum = (await http.call('GET', '/api/public/summary')).data;
  check('Totals follow the three changes', { pending: 8, open: 9, closed: 7 }, sum.status);
  const log = (await http.call('GET', '/api/activity', { cookie: as.recruiter })).data.entries;
  check('All three changes are in the activity log', ['APPLICATION-0002 pending>closed owner', 'APPLICATION-0011 open>closed recruiter', 'APPLICATION-0001 pending>open recruiter'],
    log.filter((e) => e.outcome === 'done').map((e) => `${e.application_id} ${e.from}>${e.to} ${e.actor}`));
  const f = (await http.call('GET', '/api/applications?role=agent&status=pending&q=0008', { cookie: as.viewer })).data;
  check('Search and filters combine', ['APPLICATION-0008'], f.records.map((r) => r.application_id));
});

await scenario('T02', 'Missing or empty input', async (check) => {
  const before = (await list('owner')).total;
  const imp = (name) => http.call('POST', '/api/imports', { csv: file(`data/synthetic/${name}`), cookie: as.owner });
  const empty = await imp('synthetic-empty.csv');
  check('Empty file is rejected', '422 INVALID_CSV', code(empty));
  check('Empty file message explains the fix', 'The file is empty. Add a header row and at least one record.', empty.error?.details?.[0]?.message);
  const h = await imp('synthetic-header-only.csv');
  check('Header with no records is rejected', 'The file has a header but no records.', h.error?.details?.[0]?.message);
  const m = await imp('synthetic-missing-fields.csv');
  check('Each missing value is reported by line and field', ['2 status', '3 application_id', '4 submitted_date'], m.error?.details?.map((e) => `${e.line} ${e.field}`));
  const col = await http.call('POST', '/api/imports', { csv: 'application_id,role,status,submitted_date\nAPPLICATION-9001,agent,open,2026-12-01\n', cookie: as.owner });
  check('Missing column is reported', 'The header is missing: reviewer_role.', col.error?.details?.[0]?.message);
  const s = await http.call('PATCH', '/api/applications/APPLICATION-0003/status', { json: {}, cookie: as.recruiter });
  check('Status update with no status is rejected', '400 STATUS_REQUIRED', code(s));
  check('No invalid record was added', before, (await list('owner')).total);
});

await scenario('T03', 'Constraint violation: invalid status transition', async (check) => {
  const before = (await http.call('GET', '/api/applications.csv', { cookie: as.owner })).text;
  const u = await patch('APPLICATION-0003', 'archived', 'recruiter');
  check('Unsupported status is rejected', '422 UNSUPPORTED_STATUS', code(u));
  check('Unsupported status message names the valid ones', '"archived" is not a supported status. Use pending, open, closed.', u.error?.message);
  const c = await patch('APPLICATION-0004', 'open', 'recruiter');
  check('Closed to open is rejected', '409 INVALID_TRANSITION', code(c));
  check('Closed message is understandable', 'APPLICATION-0004 is closed, and closed applications cannot be changed.', c.error?.message);
  check('Closed to pending is rejected', '409 INVALID_TRANSITION', code(await patch('APPLICATION-0004', 'pending', 'recruiter')));
  check('Owner cannot reopen either', '409 INVALID_TRANSITION', code(await patch('APPLICATION-0004', 'open', 'owner')));
  check('Open to pending is rejected', '409 INVALID_TRANSITION', code(await patch('APPLICATION-0015', 'pending', 'recruiter')));
  check('Repeating the same status is rejected', '409 INVALID_TRANSITION', code(await patch('APPLICATION-0015', 'open', 'recruiter')));
  check('Status is case-sensitive ("Open")', '422 UNSUPPORTED_STATUS', code(await patch('APPLICATION-0003', 'Open', 'recruiter')));
  const after = (await http.call('GET', '/api/applications.csv', { cookie: as.owner })).text;
  check('Working copy is unchanged by all rejected moves', sha(before), sha(after));
});

await scenario('T04', 'Unauthorized access', async (check) => {
  const before = (await http.call('GET', '/api/applications.csv', { cookie: as.owner })).text;
  const v = await patch('APPLICATION-0003', 'open', 'viewer');
  check('Viewer status update is refused', '403 FORBIDDEN', code(v));
  check('Refusal message is understandable', 'The viewer role cannot change an application status.', v.error?.message);
  check('Requester status update is refused', '403 FORBIDDEN', code(await patch('APPLICATION-0006', 'open', 'requester')));
  check('Agent status update is refused', '403 FORBIDDEN', code(await patch('APPLICATION-0008', 'open', 'agent')));
  check('Requester cannot read the activity log', '403 FORBIDDEN', code(await http.call('GET', '/api/activity', { cookie: as.requester })));
  check('Requester cannot export the CSV', '403 FORBIDDEN', code(await http.call('GET', '/api/applications.csv', { cookie: as.requester })));
  check('Recruiter cannot import', '403 FORBIDDEN', code(await http.call('POST', '/api/imports', { csv: file('data/synthetic/synthetic-valid.csv'), cookie: as.recruiter })));
  check('Recruiter cannot reset', '403 FORBIDDEN', code(await http.call('POST', '/api/reset', { cookie: as.recruiter })));
  const mine = await list('requester');
  check('Requester sees only the six requester records', [6, ['requester']], [mine.total, [...new Set(mine.records.map((r) => r.role))]]);
  check('Requester cannot open another role’s record by ID', '404 NOT_FOUND', code(await http.call('GET', '/api/applications/APPLICATION-0001', { cookie: as.requester })));
  check('Requester cannot widen access with a filter', 0, (await http.call('GET', '/api/applications?role=owner', { cookie: as.requester })).data.total);
  check('No session is refused', '401 NOT_SIGNED_IN', code(await http.call('PATCH', '/api/applications/APPLICATION-0003/status', { json: { status: 'open' } })));
  const log = (await http.call('GET', '/api/activity', { cookie: as.owner })).data.entries;
  check('The viewer refusal was logged', true, log.some((e) => e.actor === 'viewer' && e.outcome === 'denied' && e.application_id === 'APPLICATION-0003'));
  const after = (await http.call('GET', '/api/applications.csv', { cookie: as.owner })).text;
  check('Working copy is unchanged by all refused requests', sha(before), sha(after));
});

await scenario('T05', 'Invalid application ID', async (check) => {
  const r = await patch('APPLICATION-9999', 'open', 'recruiter');
  check('Updating a nonexistent ID returns not found', '404 NOT_FOUND', code(r));
  check('Message names the ID', 'No application with the ID APPLICATION-9999 was found.', r.error?.message);
  check('Reading a nonexistent ID returns not found', '404 NOT_FOUND', code(await http.call('GET', '/api/applications/APPLICATION-9999', { cookie: as.viewer })));
  check('A script-like ID is treated as plain text', '404 NOT_FOUND', code(await http.call('GET', '/api/applications/%3Cscript%3E', { cookie: as.viewer })));
  check('A malformed address does not crash the server', '400 BAD_URL', code(await http.call('GET', '/api/applications/%E0%A4%A', { cookie: as.viewer })));
  check('No record was created', undefined, await get('APPLICATION-9999'));
});

await scenario('T06', 'Data integrity', async (check) => {
  check('All 24 original IDs are unique', 24, new Set(originalRows.map((r) => r.application_id)).size);
  const before = (await list('owner')).total;
  const d = await http.call('POST', '/api/imports', { csv: file('data/synthetic/synthetic-duplicate-ids.csv'), cookie: as.owner });
  check('Duplicates in the file and against the portal are both reported', ['APPLICATION-9010 is a duplicate of line 2.', 'APPLICATION-0001 already exists in the portal.'], d.error?.details?.map((e) => e.message));
  check('The whole duplicate file is rejected', before, (await list('owner')).total);
  const ok = await http.call('POST', '/api/imports', { csv: file('data/synthetic/synthetic-valid.csv'), cookie: as.owner });
  check('A valid synthetic file imports', '201 2', `${ok.status} ${ok.data?.imported}`);
  const out = (await http.call('GET', '/api/applications.csv', { cookie: as.owner })).text;
  check('Exported header has the exact five fields', FIELDS.join(','), out.split('\n')[0]);
  check('Export equals the working copy on disk', sha(readFileSync(path.join(server.workingDir, 'working-copy.csv'), 'utf8')), sha(out));
  const rows = parseCsv(out).slice(1);
  const same = originalRows.every((o) => { const r = rows.find((x) => x[0] === o.application_id); return r && FIELDS.every((f, i) => f === 'status' || r[i] === o[f]); });
  check('Fields other than status are untouched in every original record', true, same);
  mkdirSync(path.join(ROOT, 'data/output'), { recursive: true });
  writeFileSync(path.join(ROOT, 'data/output/working-copy-after-tests.csv'), out);
  await server.stop();
  server = await startServer({ workingDir: server.workingDir });
  http = client(server.base, transcript);
  as.owner = await http.signIn('owner');
  const again = (await http.call('GET', '/api/applications.csv', { cookie: as.owner })).text;
  check('Data survives a server restart', sha(out), sha(again));
  const reset = await http.call('POST', '/api/reset', { cookie: as.owner });
  check('Reset returns to 24 records', 24, reset.data?.total);
  check('After reset, output equals the original values', toCsv(originalRows), (await http.call('GET', '/api/applications.csv', { cookie: as.owner })).text);
  check('Original file is byte-for-byte unchanged', sha(originalText), sha(file(ORIGINAL)));
});

await scenario('S01', 'Security checks', async (check) => {
  const viewer = await http.signIn('viewer');
  const [name, value] = viewer.split(/=(.*)/s);
  const mac = value.split('.')[1];
  const forged = `${name}=${Buffer.from(JSON.stringify({ role: 'owner', exp: Date.now() + 1e7 })).toString('base64url')}.${mac}`;
  check('A session edited to say "owner" is refused', '401 NOT_SIGNED_IN', code(await http.call('POST', '/api/reset', { cookie: forged })));
  const stale = as.recruiter;
  check('A session signed with another secret is refused', '401 NOT_SIGNED_IN', code(await http.call('GET', '/api/applications', { cookie: stale })));
  const s = await http.call('POST', '/api/session', { json: { role: 'admin' } });
  check('An unknown role cannot sign in', '400 UNKNOWN_ROLE', code(s));
  const set = (await http.call('POST', '/api/session', { json: { role: 'viewer' } })).headers.get('set-cookie');
  check('Session cookie is HttpOnly and SameSite=Strict', [true, true], [/HttpOnly/i.test(set), /SameSite=Strict/i.test(set)]);
  const home = await http.call('GET', '/api/public/summary');
  check('Content policy and nosniff headers are present', [true, 'nosniff'], [Boolean(home.headers.get('content-security-policy')), home.headers.get('x-content-type-options')]);
  check('Public summary exposes no application ID', false, home.text.includes('APPLICATION-'));
  check('Broken JSON returns a clear 400', '400 BAD_JSON', code(await http.call('POST', '/api/session', { raw: '{oops', type: 'application/json' })));
  check('Oversized JSON is refused', '413 TOO_LARGE', code(await http.call('POST', '/api/session', { json: { role: 'x'.repeat(20000) } })));
  const t = await http.call('GET', '/..%2f..%2fbackend/src/server.js');
  check('Server source cannot be fetched', false, t.text.includes('createStore'));
  const small = await startServer({ env: { RATE_LIMIT_PER_MINUTE: '5' } });
  const c = client(small.base, transcript);
  let last; for (let i = 0; i < 6; i++) last = await c.call('GET', '/api/public/summary');
  await small.stop();
  check('Requests over the limit are refused', '429 RATE_LIMITED', code(last));
});
await server.stop();

const total = scenarios.flatMap((s) => s.checks);
const result = { ran_at: new Date().toISOString(), node: process.version, platform: `${process.platform} ${process.arch}`, passed: total.filter((c) => c.pass).length, total: total.length, scenarios };
mkdirSync(path.join(ROOT, 'docs/evidence'), { recursive: true });
writeFileSync(path.join(ROOT, 'docs/evidence/qa-api-results.json'), JSON.stringify(result, null, 2));
writeFileSync(path.join(ROOT, 'docs/evidence/qa-http-transcript.log'), scenarios.map((s) =>
  `=== ${s.id} ${s.title}: ${s.pass ? 'PASS' : 'FAIL'}\n` + s.transcript.map((t) => `> ${t.request}${t.body !== undefined ? ` ${JSON.stringify(t.body).slice(0, 160)}` : ''}\n< ${t.status} ${t.reply.trimEnd()}`).join('\n')).join('\n\n') + '\n');
console.log(`\n${result.passed} of ${result.total} checks passed.`);
process.exit(result.passed === result.total ? 0 : 1);
