# QA report: Kandela recruitment portal

SWYNEX Full Stack Development Internship, Curriculum V2, Task 04: Test and deploy demo

**Result: all checks passed.** 66 of 66 API checks and 20 of 20 browser checks passed. The demo is ready to run locally. It has not been deployed to a public address.

| Test | Scenario | Checks passed | Result |
|---|---|---|---|
| T01 | Normal workflow | 8 of 8 | PASS |
| T02 | Missing or empty input | 7 of 7 | PASS |
| T03 | Constraint violation: invalid status transition | 10 of 10 | PASS |
| T04 | Unauthorized access | 14 of 14 | PASS |
| T05 | Invalid application ID | 6 of 6 | PASS |
| T06 | Data integrity | 11 of 11 | PASS |
| S01 | Security checks | 10 of 10 | PASS |
| U01 to U18 | Interface in a real browser | 20 of 20 | PASS |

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
| API run | 2026-12-27T19:40:41.203Z |
| Browser run | 2026-12-27T19:41:00.424Z |
| Runtime | Node v22.24.0 on linux x64 |
| Browser | Chromium 159.0.8154.112 |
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

### T01: Normal workflow (PASS)

| Check | Expected | Observed | Result |
|---|---|---|---|
| 24 records load | 24 | 24 | PASS |
| Every value in all five fields matches the original CSV | true | true | PASS |
| Recruiter moves APPLICATION-0001 from pending to open | 200 open | 200 open | PASS |
| Recruiter moves APPLICATION-0011 from open to closed | 200 closed | 200 closed | PASS |
| Owner moves APPLICATION-0002 from pending to closed | 200 closed | 200 closed | PASS |
| Totals follow the three changes | {"pending":8,"open":9,"closed":7} | {"pending":8,"open":9,"closed":7} | PASS |
| All three changes are in the activity log | ["APPLICATION-0002 pending&gt;closed owner","APPLICATION-0011 open&gt;closed recruiter","APPLICATION-0001 pending&gt;open recruiter"] | ["APPLICATION-0002 pending&gt;closed owner","APPLICATION-0011 open&gt;closed recruiter","APPLICATION-0001 pending&gt;open recruiter"] | PASS |
| Search and filters combine | ["APPLICATION-0008"] | ["APPLICATION-0008"] | PASS |

### T02: Missing or empty input (PASS)

| Check | Expected | Observed | Result |
|---|---|---|---|
| Empty file is rejected | 422 INVALID_CSV | 422 INVALID_CSV | PASS |
| Empty file message explains the fix | The file is empty. Add a header row and at least one record. | The file is empty. Add a header row and at least one record. | PASS |
| Header with no records is rejected | The file has a header but no records. | The file has a header but no records. | PASS |
| Each missing value is reported by line and field | ["2 status","3 application_id","4 submitted_date"] | ["2 status","3 application_id","4 submitted_date"] | PASS |
| Missing column is reported | The header is missing: reviewer_role. | The header is missing: reviewer_role. | PASS |
| Status update with no status is rejected | 400 STATUS_REQUIRED | 400 STATUS_REQUIRED | PASS |
| No invalid record was added | 24 | 24 | PASS |

### T03: Constraint violation: invalid status transition (PASS)

| Check | Expected | Observed | Result |
|---|---|---|---|
| Unsupported status is rejected | 422 UNSUPPORTED_STATUS | 422 UNSUPPORTED_STATUS | PASS |
| Unsupported status message names the valid ones | "archived" is not a supported status. Use pending, open, closed. | "archived" is not a supported status. Use pending, open, closed. | PASS |
| Closed to open is rejected | 409 INVALID_TRANSITION | 409 INVALID_TRANSITION | PASS |
| Closed message is understandable | APPLICATION-0004 is closed, and closed applications cannot be changed. | APPLICATION-0004 is closed, and closed applications cannot be changed. | PASS |
| Closed to pending is rejected | 409 INVALID_TRANSITION | 409 INVALID_TRANSITION | PASS |
| Owner cannot reopen either | 409 INVALID_TRANSITION | 409 INVALID_TRANSITION | PASS |
| Open to pending is rejected | 409 INVALID_TRANSITION | 409 INVALID_TRANSITION | PASS |
| Repeating the same status is rejected | 409 INVALID_TRANSITION | 409 INVALID_TRANSITION | PASS |
| Status is case-sensitive ("Open") | 422 UNSUPPORTED_STATUS | 422 UNSUPPORTED_STATUS | PASS |
| Working copy is unchanged by all rejected moves | 9d2533d05cc95fe45c3a15e617be1b960619317f93902ab078c3e778de12eccc | 9d2533d05cc95fe45c3a15e617be1b960619317f93902ab078c3e778de12eccc | PASS |

### T04: Unauthorized access (PASS)

| Check | Expected | Observed | Result |
|---|---|---|---|
| Viewer status update is refused | 403 FORBIDDEN | 403 FORBIDDEN | PASS |
| Refusal message is understandable | The viewer role cannot change an application status. | The viewer role cannot change an application status. | PASS |
| Requester status update is refused | 403 FORBIDDEN | 403 FORBIDDEN | PASS |
| Agent status update is refused | 403 FORBIDDEN | 403 FORBIDDEN | PASS |
| Requester cannot read the activity log | 403 FORBIDDEN | 403 FORBIDDEN | PASS |
| Requester cannot export the CSV | 403 FORBIDDEN | 403 FORBIDDEN | PASS |
| Recruiter cannot import | 403 FORBIDDEN | 403 FORBIDDEN | PASS |
| Recruiter cannot reset | 403 FORBIDDEN | 403 FORBIDDEN | PASS |
| Requester sees only the six requester records | [6,["requester"]] | [6,["requester"]] | PASS |
| Requester cannot open another role’s record by ID | 404 NOT_FOUND | 404 NOT_FOUND | PASS |
| Requester cannot widen access with a filter | 0 | 0 | PASS |
| No session is refused | 401 NOT_SIGNED_IN | 401 NOT_SIGNED_IN | PASS |
| The viewer refusal was logged | true | true | PASS |
| Working copy is unchanged by all refused requests | 9d2533d05cc95fe45c3a15e617be1b960619317f93902ab078c3e778de12eccc | 9d2533d05cc95fe45c3a15e617be1b960619317f93902ab078c3e778de12eccc | PASS |

### T05: Invalid application ID (PASS)

| Check | Expected | Observed | Result |
|---|---|---|---|
| Updating a nonexistent ID returns not found | 404 NOT_FOUND | 404 NOT_FOUND | PASS |
| Message names the ID | No application with the ID APPLICATION-9999 was found. | No application with the ID APPLICATION-9999 was found. | PASS |
| Reading a nonexistent ID returns not found | 404 NOT_FOUND | 404 NOT_FOUND | PASS |
| A script-like ID is treated as plain text | 404 NOT_FOUND | 404 NOT_FOUND | PASS |
| A malformed address does not crash the server | 400 BAD_URL | 400 BAD_URL | PASS |
| No record was created | none | none | PASS |

### T06: Data integrity (PASS)

| Check | Expected | Observed | Result |
|---|---|---|---|
| All 24 original IDs are unique | 24 | 24 | PASS |
| Duplicates in the file and against the portal are both reported | ["APPLICATION-9010 is a duplicate of line 2.","APPLICATION-0001 already exists in the portal."] | ["APPLICATION-9010 is a duplicate of line 2.","APPLICATION-0001 already exists in the portal."] | PASS |
| The whole duplicate file is rejected | 24 | 24 | PASS |
| A valid synthetic file imports | 201 2 | 201 2 | PASS |
| Exported header has the exact five fields | application_id,role,status,submitted_date,reviewer_role | application_id,role,status,submitted_date,reviewer_role | PASS |
| Export equals the working copy on disk | 36d64d68b74ceac9e3550e7dc7d6d4d10986daf460a0477a7b1c394726b042db | 36d64d68b74ceac9e3550e7dc7d6d4d10986daf460a0477a7b1c394726b042db | PASS |
| Fields other than status are untouched in every original record | true | true | PASS |
| Data survives a server restart | 36d64d68b74ceac9e3550e7dc7d6d4d10986daf460a0477a7b1c394726b042db | 36d64d68b74ceac9e3550e7dc7d6d4d10986daf460a0477a7b1c394726b042db | PASS |
| Reset returns to 24 records | 24 | 24 | PASS |
| After reset, output equals the original values | application_id,role,status,submitted_date,reviewer_role APPLICATION-0001,owner,pending,Submitted Date 1,recruiter APPLICATION-0002,agent,pending,Su... | application_id,role,status,submitted_date,reviewer_role APPLICATION-0001,owner,pending,Submitted Date 1,recruiter APPLICATION-0002,agent,pending,Su... | PASS |
| Original file is byte-for-byte unchanged | 5243068a7c48901740ddc7b9941b170c5825a8bde3281b0fd90ba5b36749a9f5 | 5243068a7c48901740ddc7b9941b170c5825a8bde3281b0fd90ba5b36749a9f5 | PASS |

### Browser checks (PASS)

| Check | Expected | Observed | Result |
|---|---|---|---|
| U01: Landing page shows the headline and both buttons | [1,1,2] | [1,1,2] | PASS |
| U02: Workflow demo refuses to reopen a closed application | Rejected. Closed applications cannot be changed. | Rejected. Closed applications cannot be changed. | PASS |
| U03: View Dashboard opens a read-only viewer session | Signed in as Viewer | Signed in as Viewer | PASS |
| U04: Viewer sees no status control | 0 | 0 | PASS |
| U05: Viewer request is refused by the server, not just hidden | 403 The viewer role cannot change an application status. | 403 The viewer role cannot change an application status. | PASS |
| U06: Dashboard totals | ["24","10","9","5"] | ["24","10","9","5"] | PASS |
| U07: Table shows all five original fields and 24 rows | [["application_id","role","status","submitted_date","reviewer_role"],24] | [["application_id","role","status","submitted_date","reviewer_role"],24] | PASS |
| U08: Filters narrow the table | 5 | 5 | PASS |
| U09: Recruiter saves a permitted change | Status changed to open. | Status changed to open. | PASS |
| U10: Closed application offers no moves | 0 | 0 | PASS |
| U11: Recruiter sees a clear refusal for all four rule checks | ["409","422","404","403"] | ["409","422","404","403"] | PASS |
| U12: Activity log holds done, rejected and denied entries | ["Denied","Done","Rejected"] | ["Denied","Done","Rejected"] | PASS |
| U13: Recruiter cannot open the owner Data page | The recruiter role cannot open this page. | The recruiter role cannot open this page. | PASS |
| U14: Requester dashboard counts only requester records | ["6","2","2","2"] | ["6","2","2","2"] | PASS |
| U15: Empty import explains the problem | true | true | PASS |
| U16: Missing fields are listed by line | 3 | 3 | PASS |
| U17 tablet: No page scrolls sideways at 820px | [] | [] | PASS |
| U17 mobile: No page scrolls sideways at 390px | [] | [] | PASS |
| U17 small-mobile: No page scrolls sideways at 320px | [] | [] | PASS |
| U18: No browser errors on any page | [] | [] | PASS |

## 7. Evidence

- `docs/evidence/qa-http-transcript.log`: every request and reply from the API run
- `docs/evidence/qa-api-results.json` and `qa-ui-results.json`: expected and observed values
- `data/output/validation-template.csv`: the supplied template, filled in
- `data/output/working-copy-after-tests.csv`: the output after the permitted changes and one synthetic import
- `docs/screenshots/`: all screenshots

![Recruiter dashboard with totals from the supplied file](screenshots/05-dashboard.png)

*Recruiter dashboard with totals from the supplied file*

![T01: a recruiter moves APPLICATION-0001 from pending to open](screenshots/08-status-updated.png)

*T01: a recruiter moves APPLICATION-0001 from pending to open*

![T02: each missing value is reported by line](screenshots/14-import-missing-fields.png)

*T02: each missing value is reported by line*

![T03 and T05: closed, unsupported and nonexistent cases, refused by the server](screenshots/10-rule-checks.png)

*T03 and T05: closed, unsupported and nonexistent cases, refused by the server*

![T04: a viewer request reaches the server and is refused](screenshots/04-viewer-denied.png)

*T04: a viewer request reaches the server and is refused*

## 8. Bugs found and fixed

| ID | Found by | Problem | Fix |
|---|---|---|---|
| BUG&#8209;01 | First browser run | The build embedded a small font inside the CSS, and the content policy blocked it, causing browser errors on every page | Turned off asset embedding in vite.config.js. Covered by U18 |
| BUG&#8209;02 | First browser run | Opening the site while signed out logged a 401 error in the browser console | GET /api/session now returns an empty role when signed out. Protected endpoints still return 401 |
| BUG&#8209;03 | Browser check U17 | At 320px wide, the file picker pushed the Data page sideways | Let the file picker shrink. Covered by U17 |

**Do the tests catch broken rules?** To find out, two rules were broken on purpose: closed applications could reopen, and viewers could change status. T03 and T04 both failed (59 of 66 checks passed). The rules were then restored and the suite passed again.

## 9. Security testing

| Check | Expected | Observed | Result |
|---|---|---|---|
| A session edited to say "owner" is refused | 401 NOT_SIGNED_IN | 401 NOT_SIGNED_IN | PASS |
| A session signed with another secret is refused | 401 NOT_SIGNED_IN | 401 NOT_SIGNED_IN | PASS |
| An unknown role cannot sign in | 400 UNKNOWN_ROLE | 400 UNKNOWN_ROLE | PASS |
| Session cookie is HttpOnly and SameSite=Strict | [true,true] | [true,true] | PASS |
| Content policy and nosniff headers are present | [true,"nosniff"] | [true,"nosniff"] | PASS |
| Public summary exposes no application ID | false | false | PASS |
| Broken JSON returns a clear 400 | 400 BAD_JSON | 400 BAD_JSON | PASS |
| Oversized JSON is refused | 413 TOO_LARGE | 413 TOO_LARGE | PASS |
| Server source cannot be fetched | false | false | PASS |
| Requests over the limit are refused | 429 RATE_LIMITED | 429 RATE_LIMITED | PASS |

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
| Local demo | Ready |
| Public deployment | Not done. Steps are in README.md |
| Use with real applicants | Not suitable. It would need personal accounts, a database and a privacy review |
