// Drives the built interface in a real browser and saves screenshots as evidence.
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';
import { ROOT, startServer } from './helpers.mjs';

if (!existsSync(path.join(ROOT, 'frontend/dist/index.html'))) { console.error('Run "npm run build" first.'); process.exit(1); }
const server = await startServer();
const browser = await chromium.launch(process.env.QA_BROWSER ? { executablePath: process.env.QA_BROWSER } : {});
const dir = path.join(ROOT, 'docs/screenshots'); mkdirSync(dir, { recursive: true });
const checks = [], consoleErrors = [];
const check = (id, name, expected, observed, shot) => {
  const pass = JSON.stringify(expected) === JSON.stringify(observed);
  checks.push({ id, name, expected, observed, pass, shot });
  console.log(`${pass ? 'PASS' : 'FAIL'}  ${id}  ${name}${pass ? '' : `\n      expected ${JSON.stringify(expected)}\n      observed ${JSON.stringify(observed)}`}`);
};
const session = async (role, viewport = { width: 1440, height: 900 }) => {
  const page = await (await browser.newContext({ viewport, reducedMotion: 'reduce' })).newPage();
  page.setDefaultTimeout(8000);
  page.on('pageerror', (e) => consoleErrors.push(e.message));
  // Refused requests (4xx) are expected in these tests; everything else counts.
  page.on('console', (m) => m.type() === 'error' && !/status of 4\d\d/.test(m.text()) && consoleErrors.push(m.text().slice(0, 200)));
  await page.goto(`${server.base}${role ? '/signin' : '/'}`);
  if (role) { await page.getByRole('button', { name: new RegExp(`^${role}`, 'i') }).click(); await page.waitForSelector('.figures'); }
  return page;
};
const shot = async (page, name, fullPage = false) => { await page.evaluate(() => document.fonts.ready); await page.mouse.move(0, 0); if (fullPage) await page.evaluate(() => scrollTo({ top: 0, behavior: 'instant' })); await page.screenshot({ path: path.join(dir, `${name}.png`), fullPage }); return `${name}.png`; };
const text = (page, sel) => page.locator(sel).innerText();

// Landing
let p = await session(null);
await p.waitForSelector('.flow');
check('U01', 'Landing page shows the headline and both buttons', [1, 1, 2], [await p.locator('h1').count(), await p.getByRole('link', { name: 'Explore Demo' }).count(), await p.getByRole('button', { name: 'View Dashboard' }).count()], await shot(p, '01-landing'));
await shot(p, '02-landing-full', true);
await p.getByRole('button', { name: 'Try moving to closed' }).click();
await p.getByRole('button', { name: 'Try moving to open' }).click();
check('U02', 'Workflow demo refuses to reopen a closed application', 'Rejected. Closed applications cannot be changed.', await text(p, '.flow-foot p'));
await p.locator('.hero').getByRole('button', { name: 'View Dashboard' }).click();
await p.waitForSelector('.figures');
check('U03', 'View Dashboard opens a read-only viewer session', 'Signed in as Viewer', await text(p, '.who p'));

// Viewer: no control, and the server refuses the same request
await p.goto(`${server.base}/app/applications?id=APPLICATION-0003`);
await p.getByText('role is read-only').waitFor();
check('U04', 'Viewer sees no status control', 0, await p.locator('.move').count(), await shot(p, '03-viewer-read-only'));
await p.goto(`${server.base}/app/access`);
await p.getByRole('button', { name: 'Send request' }).first().click();
await p.locator('.checks .notice').waitFor();
check('U05', 'Viewer request is refused by the server, not just hidden', '403 The viewer role cannot change an application status.', await text(p, '.checks .notice'), await shot(p, '04-viewer-denied', true));

// Recruiter: normal update, then the rejected cases
p = await session('recruiter');
check('U06', 'Dashboard totals', ['24', '10', '9', '5'], await p.locator('.fig b').allInnerTexts(), await shot(p, '05-dashboard', true));
await p.goto(`${server.base}/app/applications`);
await p.waitForSelector('.apps');
check('U07', 'Table shows all five original fields and 24 rows', [['application_id', 'role', 'status', 'submitted_date', 'reviewer_role'], 24], [await p.locator('.apps th').allInnerTexts(), await p.locator('.apps tbody tr').count()], await shot(p, '06-applications', true));
await p.getByRole('combobox', { name: 'role', exact: true }).selectOption('agent');
await p.getByRole('combobox', { name: 'status', exact: true }).selectOption('pending');
check('U08', 'Filters narrow the table', 5, await p.locator('.apps tbody tr').count(), await shot(p, '07-filters'));
await p.getByRole('button', { name: 'Clear filters' }).click();
await p.getByRole('button', { name: 'APPLICATION-0001' }).click();
await p.locator('.move label', { hasText: 'Open' }).click();
await p.getByRole('button', { name: 'Save status' }).click();
await p.locator('.drawer .notice').waitFor();
check('U09', 'Recruiter saves a permitted change', 'Status changed to open.', await text(p, '.drawer .notice'), await shot(p, '08-status-updated'));
await p.keyboard.press('Escape');
await p.getByRole('button', { name: 'APPLICATION-0004' }).click();
await p.getByText('its status is final').waitFor();
check('U10', 'Closed application offers no moves', 0, await p.locator('.move').count(), await shot(p, '09-closed-final'));
await p.goto(`${server.base}/app/access`);
for (let i = 0; i < 4; i++) { await p.getByRole('button', { name: 'Send request' }).nth(i).click(); await p.locator('.checks li').nth(i).locator('.notice').waitFor(); }
check('U11', 'Recruiter sees a clear refusal for all four rule checks', ['409', '422', '404', '403'], await p.locator('.checks .notice b').allInnerTexts(), await shot(p, '10-rule-checks', true));
await p.goto(`${server.base}/app/activity`);
await p.waitForSelector('.log');
check('U12', 'Activity log holds done, rejected and denied entries', ['Denied', 'Done', 'Rejected'], [...new Set(await p.locator('.log .tag').allInnerTexts())].sort(), await shot(p, '11-activity', true));
await p.goto(`${server.base}/app/data`);
await p.getByText('cannot open this page').waitFor();
check('U13', 'Recruiter cannot open the owner Data page', 'The recruiter role cannot open this page.', await text(p, '.portal main .notice'));

// Requester scope
p = await session('requester');
check('U14', 'Requester dashboard counts only requester records', ['6', '2', '2', '2'], await p.locator('.fig b').allInnerTexts(), await shot(p, '12-requester'));

// Owner import validation
p = await session('owner');
await p.goto(`${server.base}/app/data`);
await p.getByRole('button', { name: 'Import records' }).click();
await p.locator('.notice').waitFor();
check('U15', 'Empty import explains the problem', true, (await text(p, '.notice')).includes('The file is empty.'), await shot(p, '13-import-empty'));
await p.locator('input[type=file]').setInputFiles(path.join(ROOT, 'data/synthetic/synthetic-missing-fields.csv'));
await p.waitForFunction(() => document.querySelector('textarea').value.length > 0);
await p.getByRole('button', { name: 'Import records' }).click();
await p.getByText('Line 2:').waitFor();
check('U16', 'Missing fields are listed by line', 3, await p.locator('.notice li').count(), await shot(p, '14-import-missing-fields'));

// Responsive
for (const [name, width, height] of [['tablet', 820, 1180], ['mobile', 390, 844], ['small-mobile', 320, 640]]) {
  const m = await session('owner', { width, height });
  const wide = [];
  for (const url of ['/', '/signin', '/app', '/app/applications', '/app/activity', '/app/access', '/app/data']) {
    await m.goto(server.base + url); await m.waitForLoadState('networkidle');
    if (await m.evaluate(() => document.documentElement.scrollWidth > innerWidth)) wide.push(url);
    if (name !== 'small-mobile' && (url === '/' || url === '/app')) await shot(m, `15-${name}${url === '/' ? '-landing' : '-dashboard'}`);
  }
  check(`U17 ${name}`, `No page scrolls sideways at ${width}px`, [], wide, name === 'small-mobile' ? undefined : `15-${name}-dashboard.png`);
}
check('U18', 'No browser errors on any page', [], consoleErrors);

const passed = checks.filter((c) => c.pass).length;
writeFileSync(path.join(ROOT, 'docs/evidence/qa-ui-results.json'), JSON.stringify({ ran_at: new Date().toISOString(), browser: `Chromium ${browser.version()}`, passed, total: checks.length, checks }, null, 2));
await browser.close(); await server.stop();
console.log(`\n${passed} of ${checks.length} browser checks passed.`);
process.exit(passed === checks.length ? 0 : 1);
