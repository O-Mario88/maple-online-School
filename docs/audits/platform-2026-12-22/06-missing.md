# 06 — Missing implementation register

This register lists what the platform promises but does not do, as measured on 22 December 2026. The entries come from four places:

- menu items shown as unavailable (`data/nav-items.csv`)
- steps missing from cross-role handoffs (`05-handoffs.md`)
- figures the seed cannot reach (`02-seed-reconciliation.md`)
- API routes the description leaves out (`01-inventory.md`)

Nothing here was built during the audit.

Status is **MISSING** when nothing implements the step. It is **BLOCKED** when the step exists but cannot be run here.
"Needs" says what would have to be added. Following the design rule, that means extending the API and leaving the
approved design unchanged.

## A. Steps missing from working workflows

These come first. Each one leaves a real person stuck or uninformed partway through a flow that otherwise works.

| ID | Sev | What is missing | Who is stuck | Needs |
|---|---|---|---|---|
| D-17 | P1 | A screen that accepts a staff invitation (`POST /institution-memberships/{id}/accept/`). The email to an existing account points to "your school page", but that page has no accept control. | Every invited teacher or staff member stays pending and outside their school. | An accept control where the invitee lands after signing in, using the existing route. No schema change. |
| D-16 | P1 | A screen where Maple verifies a school founder or school (`POST /accounts/{id}/verify/`, `/institutions/{id}/verify/`). | Every new school founder waits at `verification_required`. | A verify action in Command (on the account page or in a review queue), using the existing routes. No schema change. |
| D-15 | P1 | Delivery of Command announcements and broadcasts: an inbox notice, email/SMS/push, or a page outside Command. | Every audience of a Maple announcement. Publishing reports success with "reach 0". | A delivery step in the publish path, through the inbox package other modules already use. |
| D-19 | P2 | Telling a learner the outcome of a safety report. `shared_concern_reports.status` is never updated. | Learners who report bullying or harm. | Command ticket status changes update the report and send an inbox notice. |
| D-22 | P2 | File upload for School Connect application documents. Only file names are stored. | Schools reviewing applications, and learners who think they attached a report. | Upload to file storage (the storage used for books and submissions) and a link the school can open. |
| D-24 | P2 | Telling a founder they were verified. | New school founders. | An email and an inbox notice when a founder is verified. |
| — | P3 | Several notices are missing: to the teacher when work is handed in, to learners when a live class is scheduled, to the class when a Q&A question is posted, and to the learner when Q&A feedback arrives. | Teachers and learners who don't recheck lists. | An inbox notice for each event. |
| — | BLOCKED | Live-class completion under the 30-minute recording rule. | Not testable here. | A Microsoft Teams sandbox, or recorded fixtures, to run the recording sync. |

## B. Menu items shown as unavailable (23)

These items are in the menu registries, but they are marked "scheduled for a future release" and no page sits behind
them. The sidebars and the More page hide them (`showUnavailable` is false), so a user never meets a dead link. The
crawl found no "coming soon" page served. Each item needs a page built to an approved design before it can be shown.

**School portal (5).** Each has a working substitute today.

| Item | Path | Use today |
|---|---|---|
| Students | `/admin/students` | Rosters |
| Teachers | `/admin/teachers` | Rosters |
| Classes & Streams | `/admin/classes` | Rosters, Timetable |
| Accounts Receivable | `/admin/finance/receivables` | Fees and the ledger |
| School Reports | `/admin/reports` | Report Cards, Lessons analytics |

**Maple Command (18).**

| Group | Items |
|---|---|
| Institutions | Schools (`/command/schools`). The founder verification gap (D-16) would naturally live here. |
| Learning | Live Classes monitor |
| Commerce | Marketplace & GMV |
| Finance | Finance Overview, Auto Accountant, Financial Close & Periods. The finance engine exists, but the Command views do not. |
| Operations | LiveKit Health, Job Queues, Infrastructure, Alerts & Incidents |
| Trust & Safety | Flagged Content, **Safeguarding Alerts**, Appeals, Policy Rules. Safety reports currently land in Support as SAFE tickets (H8), and there is no safeguarding view. |
| Communications | Templates, Notification Logs. Without a delivery log, D-15 can't be seen from Command either. |
| — | Platform Reports, Platform Settings |

## C. Pages that exist but have no menu entry yet

Five School Connect pages work but can be opened only by typing the address. Their menu entries wait for Edwin's
approval of the School Connect menu proposal (21 December). Status: BLOCKED on approval, not missing.

- `/admin/exam-applications`
- `/admin/exam-visits`
- `/admin/recruitment`
- `/admin/school-prospectus`
- `/command/school-approvals`

## D. Data the API cannot supply (D-14, P2)

Some approved pages show totals from before the records began, and no brought-forward figure is stored for them:

- the welcome page's 1M+ learners, 10K+ teachers and 500+ schools
- Explore's 1,230 subjects and 3,482 results

The real build counts from the records instead. Following the design rule, the fix is stored evidence or a
`maple_brought_forward` figure that the API reads, not a change to the design. See `02-seed-reconciliation.md`.

## E. API description gaps (P3)

- **37 undocumented routes.** The server answers them, but `openapi/maple.yaml` doesn't describe them. Examples include:
  - the parent's home, messages, settings and academics
  - the learner's passport, shorts and squads
  - the Command broadcasts, announcements and forecast

  The full list is in `data/api-probe.json` (`inSpec: false`).
- The description still says an under-18 self sign-up is refused (`under_18_invite_required`). The server accepts it
  with guardian consent, as decided (D5).

## F. Decisions that block building

These are not defects, but nothing can be built until Edwin decides.

| Item | Question |
|---|---|
| F-008 | On a phone, should More open the side drawer or the full `/more` page? |
| D-23 | Should report-card sign-off need two different people, or may one leader sign every step? |
| D-13 | Seven routes are drawn twice, once as a live page and once as a design page. Which look stays? |
| Lessons | Is the look of the school Lessons analytics page approved? |
| Recordings | Should recording upload be added for Meet and Zoom lessons, or are lessons Teams-only? |
| Sample clashes | Which sample wins where two approved designs show different figures for the same record? |
