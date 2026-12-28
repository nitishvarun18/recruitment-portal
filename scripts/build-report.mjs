// Builds the QA report and the filled validation template from the saved test
// results, so the report can only say what the tests observed.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { marked } from 'marked';
import { toCsv } from '../backend/src/csv.js';
import { ROOT } from '../tests/helpers.mjs';

const at = (p) => path.join(ROOT, p);
const need = (p, cmd) => { if (!existsSync(at(p))) { console.error(`${p} is missing. Run "${cmd}" first.`); process.exit(1); } return JSON.parse(readFileSync(at(p), 'utf8')); };
const api = need('docs/evidence/qa-api-results.json', 'npm test');
const ui = need('docs/evidence/qa-ui-results.json', 'npm run test:ui');
const S = Object.fromEntries(api.scenarios.map((s) => [s.id, s]));
const pf = (b) => (b ? 'PASS' : 'FAIL');
const show = (v) => { const t = v === undefined ? 'none' : typeof v === 'string' ? v : JSON.stringify(v); const one = t.replaceAll('\n', ' ').replaceAll('|', '\\|').replace(/[<>]/g, (c) => (c === '<' ? '&lt;' : '&gt;')); return one.length > 150 ? `${one.slice(0, 147)}...` : one; };
const seen = (id, ...names) => names.map((n) => { const c = S[id].checks.find((x) => x.name === n); if (!c) throw new Error(`No check: ${n}`); return `${n}: ${show(c.observed)}`; }).join('; ');

// ---- validation-template.csv ----------------------------------------------
const cols = ['test_id', 'test_case', 'expected', 'observed', 'pass_fail', 'evidence'];
const log = 'docs/evidence/qa-http-transcript.log';
const row = (id, name, expected, observed, shots) => ({ test_id: id, test_case: name, expected, observed: `${observed.replace(/\.$/, "")}. ${S[id].checks.filter((c) => c.pass).length} of ${S[id].checks.length} checks passed`, pass_fail: pf(S[id].pass), evidence: [`${log} (${id})`, ...shots.map((s) => `docs/screenshots/${s}`)].join('; ') });
const rows = [
  row('T01', 'Normal input', '24 records load unchanged; an authorized recruiter can make permitted status updates', seen('T01', '24 records load', 'Recruiter moves APPLICATION-0001 from pending to open', 'Recruiter moves APPLICATION-0011 from open to closed'), ['06-applications.png', '08-status-updated.png']),
  row('T02', 'Missing or empty input', 'Empty files and missing values are rejected with clear messages; no record is added', seen('T02', 'Empty file message explains the fix', 'Each missing value is reported by line and field'), ['13-import-empty.png', '14-import-missing-fields.png']),
  row('T03', 'Constraint violation', 'Unsupported statuses and changes to a closed application are rejected; data is unchanged', seen('T03', 'Unsupported status is rejected', 'Closed to open is rejected', 'Closed message is understandable'), ['09-closed-final.png', '10-rule-checks.png']),
  row('T04', 'Unauthorized access', 'Viewer and requester changes are refused by the server; data is unchanged', seen('T04', 'Viewer status update is refused', 'Requester status update is refused', 'No session is refused'), ['03-viewer-read-only.png', '04-viewer-denied.png']),
  row('T05', 'Invalid application ID', 'Updating a nonexistent application returns 404 with a clear message', seen('T05', 'Updating a nonexistent ID returns not found', 'Message names the ID'), ['10-rule-checks.png']),
  row('T06', 'Data integrity', 'Duplicate IDs are rejected; original file is unchanged; output is consistent', seen('T06', 'Duplicates in the file and against the portal are both reported', 'Reset returns to 24 records', 'Original file is byte-for-byte unchanged').slice(0, 900), []),
];
writeFileSync(at('data/output/validation-template.csv'), toCsv(rows, cols));

// ---- QA_REPORT.md ------------------------------------------------------------
const allPass = api.passed === api.total && ui.passed === ui.total;
const table = (checks) => `| Check | Expected | Observed | Result |\n|---|---|---|---|\n${checks.map((c) => `| ${show(c.name)} | ${show(c.expected)} | ${show(c.observed)} | ${pf(c.pass)} |`).join('\n')}`;
const img = (f, alt) => `![${alt}](screenshots/${f})\n\n*${alt}*`;
const md = `# QA report: Kandela recruitment portal

SWYNEX Full Stack Development Internship, Curriculum V2, Task 04: Test and deploy demo

**Result: ${allPass ? 'all checks passed' : 'some checks failed'}.** ${api.passed} of ${api.total} API checks and ${ui.passed} of ${ui.total} browser checks passed. The demo is ready to run locally. It has not been deployed to a public address.

| Test | Scenario | Checks passed | Result |
|---|---|---|---|
${api.scenarios.map((s) => `| ${s.id} | ${s.title} | ${s.checks.filter((c) => c.pass).length} of ${s.checks.length} | ${pf(s.pass)} |`).join('\n')}
| U01 to U18 | Interface in a real browser | ${ui.passed} of ${ui.total} | ${pf(ui.passed === ui.total)} |

## 1. Project overview

Kandela is a simulated recruitment portal. It loads 24 synthetic applications, lets authorized roles change their status, and records every accepted, rejected and refused change. The records are fictional practice data.

## 2. Testing objectives

- Show that invalid status transitions are rejected before the demo is released.
- Show that unauthorized changes are refused by the server, not only hidden on screen.
- Show that empty, incomplete and duplicate data never enters the working copy.
- Show that the original CSV is never changed.

## 3. Tools and technologies

| Part | Used |
|---|---|
| Backend | Node.js, Express, Helmet, express-rate-limit |
| Frontend | React, Vite, plain CSS |
| Storage | CSV working copy and a JSON activity log |
| API tests | tests/qa-api.mjs, using Node's built-in fetch over real HTTP |
| Browser tests | tests/qa-ui.mjs, using Playwright |

## 4. Test environment

| Item | Value |
|---|---|
| API run | ${api.ran_at} |
| Browser run | ${ui.ran_at} |
| Runtime | Node ${api.node} on ${api.platform} |
| Browser | ${ui.browser} |
| Address | Local only (127.0.0.1) |
| Data | A new temporary working copy for each run |

## 5. Rules under test

| From | Can move to |
|---|---|
| pending | open, closed |
| open | closed |
| closed | nothing. Closed is final for every role |

| Action | Owner | Recruiter | Viewer | Requester | Agent |
|---|---|---|---|---|---|
| View applications | All | All | All | Role "requester" only | Role "agent" only |
| Export the CSV | Yes | Yes | Yes | No | No |
| Change status | Yes | Yes | No | No | No |
| View activity and data checks | Yes | Yes | No | No | No |
| Import records | Yes | No | No | No | No |
| Reset the working copy | Yes | No | No | No | No |

## 6. Scenarios, expected results and observed results

PASS is calculated by comparing the two values. It is never typed in by hand.

${api.scenarios.filter((s) => s.id !== 'S01').map((s) => `### ${s.id}: ${s.title} (${pf(s.pass)})\n\n${table(s.checks)}`).join('\n\n')}

### Browser checks (${pf(ui.passed === ui.total)})

${table(ui.checks.map((c) => ({ ...c, name: `${c.id}: ${c.name}` })))}

## 7. Evidence

- \`docs/evidence/qa-http-transcript.log\`: every request and reply from the API run
- \`docs/evidence/qa-api-results.json\` and \`qa-ui-results.json\`: expected and observed values
- \`data/output/validation-template.csv\`: the supplied template, filled in
- \`data/output/working-copy-after-tests.csv\`: the output after the permitted changes and one synthetic import
- \`docs/screenshots/\`: all screenshots

${img('05-dashboard.png', 'Recruiter dashboard with totals from the supplied file')}

${img('08-status-updated.png', 'T01: a recruiter moves APPLICATION-0001 from pending to open')}

${img('14-import-missing-fields.png', 'T02: each missing value is reported by line')}

${img('10-rule-checks.png', 'T03 and T05: closed, unsupported and nonexistent cases, refused by the server')}

${img('04-viewer-denied.png', 'T04: a viewer request reaches the server and is refused')}

## 8. Bugs found and fixed

| ID | Found by | Problem | Fix |
|---|---|---|---|
| BUG&#8209;01 | First browser run | The build embedded a small font inside the CSS, and the content policy blocked it, causing browser errors on every page | Turned off asset embedding in vite.config.js. Covered by U18 |
| BUG&#8209;02 | First browser run | Opening the site while signed out logged a 401 error in the browser console | GET /api/session now returns an empty role when signed out. Protected endpoints still return 401 |
| BUG&#8209;03 | Browser check U17 | At 320px wide, the file picker pushed the Data page sideways | Let the file picker shrink. Covered by U17 |

**Do the tests catch broken rules?** To find out, two rules were broken on purpose: closed applications could reopen, and viewers could change status. T03 and T04 both failed (59 of 66 checks passed). The rules were then restored and the suite passed again.

## 9. Security testing

${table(S.S01.checks)}

The demo has no passwords, API keys or personal data. The session secret comes from the environment, or is generated at random when the server starts.

## 10. Data findings

- **Dates:** data-dictionary.csv describes submitted_date as an ISO date/time, but all 24 supplied values are placeholders such as "Submitted Date 1". They are kept as supplied, not converted or guessed. As a result the portal does not sort or chart by date.
- **Agent role:** the data contains the role "agent", which the brief's suggested permissions do not mention. It was given the same limited, read-only access as requester.
- **Quality:** the supplied file has no missing values and no duplicate IDs.

## 11. Limitations

- Sign-in is a role picker for reviewers. Anyone who can open the demo can choose any role, so it must not hold real data.
- Records do not name a person, so a requester sees all requester records rather than only their own.
- Storage is a file on one server. It suits a demo, not several servers or heavy use.
- The Dockerfile and render.yaml are provided but were not run.

## 12. Deployment readiness

| Item | Status |
|---|---|
| Production build | Verified: built and served by the backend during the browser tests |
| Local demo | ${allPass ? 'Ready' : 'Not ready: fix the failed checks first'} |
| Public deployment | Not done. Steps are in README.md |
| Use with real applicants | Not suitable. It would need personal accounts, a database and a privacy review |
`;
writeFileSync(at('docs/QA_REPORT.md'), md);

// ---- PDF -----------------------------------------------------------------------
const css = `@page{size:A4;margin:16mm 15mm}body{font:10.5pt/1.5 "Helvetica Neue",Arial,sans-serif;color:#171c33}h1{font-size:23pt;line-height:1.15;margin:0 0 4pt}h2{font-size:15pt;margin:22pt 0 6pt;break-after:avoid}h3{font-size:12pt;margin:15pt 0 5pt;break-after:avoid}table{border-collapse:collapse;width:100%;margin:8pt 0;font-size:9.5pt}th,td{text-align:left;vertical-align:top;padding:4.5pt 6pt;border-bottom:.6pt solid #cdd3e6;overflow-wrap:anywhere}th{background:#eceffa}tr{break-inside:avoid}thead{display:table-header-group}td:last-child{min-width:34pt}td:first-child{overflow-wrap:normal;hyphens:none}img{display:block;max-width:100%;max-height:205mm;margin:12pt auto 0}p:has(img){break-after:avoid;break-inside:avoid}p>em{color:#4b5478}code{font-size:9pt}`;
const html = `<!doctype html><html lang="en"><meta charset="utf-8"><base href="${pathToFileURL(at('docs/')).href}"><title>QA report: Kandela recruitment portal</title><style>${css}</style>${marked.parse(md)}</html>`;
const { chromium } = await import('playwright');
const browser = await chromium.launch(process.env.QA_BROWSER ? { executablePath: process.env.QA_BROWSER } : {});
const page = await browser.newPage();
const tmp = at('docs/.report.html'); writeFileSync(tmp, html);
await page.goto(pathToFileURL(tmp).href, { waitUntil: 'load' });
await page.pdf({ path: at('docs/QA_REPORT.pdf'), preferCSSPageSize: true, printBackground: true, displayHeaderFooter: true, headerTemplate: '<span></span>', footerTemplate: '<div style="font:8pt Arial;width:100%;text-align:center;color:#4b5478"><span class="pageNumber"></span> / <span class="totalPages"></span></div>' });
await browser.close();
(await import('node:fs')).rmSync(tmp);
console.log('Wrote docs/QA_REPORT.md, docs/QA_REPORT.pdf and data/output/validation-template.csv');
