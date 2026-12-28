# Kandela recruitment portal

SWYNEX Full Stack Development Internship, Task 04: Test and deploy demo.

A simulated recruitment portal with a landing page, a role-based dashboard, a server that enforces the rules, and a QA report. All data is synthetic.

![Dashboard](docs/screenshots/05-dashboard.png)

## Run it

You need [Node.js](https://nodejs.org) 20.12 or later. No database, account or key is required.

```bash
npm install
npm run build
npm start
```

Open http://127.0.0.1:4000. Choose **Explore Demo** to pick a role, or **View Dashboard** for a read-only session.

If port 4000 is busy, copy `.env.example` to `.env` and change `PORT`.

## What to look at

1. Sign in as **Recruiter**, open APPLICATION-0001 and move it from pending to open.
2. Open APPLICATION-0004. It is closed, so it offers no moves.
3. Open **Access** and send the four test requests. The server refuses each one.
4. Switch to **Viewer** and send them again. The reason changes to a permission error.
5. Switch to **Owner**, open **Data** and import `data/synthetic/synthetic-missing-fields.csv`.

## Deliverables

| File | What it is |
|---|---|
| `docs/QA_REPORT.pdf` and `.md` | QA report |
| `data/output/validation-template.csv` | Supplied template, filled with observed results |
| `docs/evidence/` | Request transcript and raw test results |
| `docs/screenshots/` | Screenshots |

## Run the tests

```bash
npm test                          # 66 API checks. No browser needed
npx playwright install chromium   # once, for the browser checks
npm run test:ui                   # 20 browser checks. Build first
npm run report                    # rebuilds the report from the results
```

Each test run uses its own temporary working copy, so your demo data is not touched.

## Original to output

1. `data/original/practice-data.csv` is read and validated when the server starts. It is never written to.
2. The first start copies it to `data/working/working-copy.csv`.
3. A permitted change updates the working copy and adds an entry to `data/working/activity.json`.
4. **Export CSV** downloads the working copy with the same five fields.
5. **Reset** (owner only) restores the working copy from the original.

`data/output/working-copy-after-tests.csv` is an example output: three status changes plus two imported synthetic records.

## Rules

| From | Can move to |
|---|---|
| pending | open, closed |
| open | closed |
| closed | nothing, for any role |

| Action | Owner | Recruiter | Viewer | Requester | Agent |
|---|---|---|---|---|---|
| View applications | All | All | All | Role "requester" only | Role "agent" only |
| Export the CSV | Yes | Yes | Yes | No | No |
| Change status | Yes | Yes | No | No | No |
| View activity and data checks | Yes | Yes | No | No | No |
| Import, reset | Yes | No | No | No | No |

All rules are in `backend/src/rules.js`.

## API

| Request | Purpose | Main errors |
|---|---|---|
| `POST /api/session` | Choose a demo role | 400 |
| `GET /api/applications` | List, with `q`, `status`, `role`, `reviewer_role` | 401 |
| `GET /api/applications/:id` | One record and its history | 401, 404 |
| `PATCH /api/applications/:id/status` | Change status | 400, 401, 403, 404, 409, 422 |
| `GET /api/applications.csv` | Export | 401, 403 |
| `POST /api/imports` | Add records from CSV | 401, 403, 422 |
| `POST /api/reset` | Restore the working copy | 401, 403 |
| `GET /api/activity`, `GET /api/integrity` | Log and data checks | 401, 403 |

## Assumptions
- This is a standalone build made for Task 04. It does not reuse the code from my Task 03 submission.
- The three CSV files were rebuilt from the text of the supplied files. If you have the original downloads, copy them over the ones in `data/original/`, delete `data/working/`, and run the tests again.
 - The brief does not define the allowed transitions. The rules above are this project's choice.
- `role` and `reviewer_role` on a record are data. Only the sign-in role gives access.
- The data includes the role `agent`, which the brief's permission list does not cover. It is read-only and limited to agent records.
- `submitted_date` holds placeholders such as "Submitted Date 1", although the dictionary calls it an ISO date/time. Values are kept as supplied. Imports accept either form.
- Files in `data/synthetic/` are extra test inputs made for this project. Their new IDs start at 9001.

## Limitations

- Sign-in is a role picker, not real authentication. Do not put real data in this demo.
- Records do not name a person, so a requester sees every requester record.
- Data is stored in files on one server.

## Deploy a demo

This project has **not** been deployed publicly. `render.yaml` and `Dockerfile` are included but have not been run.

**Render:** push the project to GitHub, choose New, then Blueprint in Render, and select the repository. Render generates `SESSION_SECRET`. Changes may be lost when a free instance restarts, which returns the demo to the original data.

**Docker:**

```bash
docker build -t kandela .
docker run -p 4000:4000 kandela
```

After deploying, open `/api/health`. It should return `{"ok":true,"records":24}`.

## Structure

```
recruitment-portal/
├── backend/src/     rules, CSV validation, storage, sessions, API
├── frontend/src/    landing page, portal, styles
├── data/
│   ├── original/    supplied inputs, never changed
│   ├── synthetic/   labeled test inputs
│   ├── output/      filled template and example output
│   └── working/     created when the server first starts
├── tests/           API and browser tests
├── scripts/         report builder
└── docs/            QA report, evidence, screenshots
```
