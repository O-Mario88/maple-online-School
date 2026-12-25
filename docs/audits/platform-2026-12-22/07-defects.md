# 07 — Defect backlog

These are all the defects the audit found, ranked by severity. Each one has evidence and the exact check that
proves it fixed. Nothing was fixed during the audit.

Severity:

- **P0:** data exposure or loss. Stop affected writes.
- **P1:** a core workflow is broken, or a control promises something it doesn't do.
- **P2:** a workflow works but is wrong or incomplete, or a decision is open.
- **P3:** minor, cosmetic or documentation.

**No P0 was found.** No account read another school's or another family's records (`03-permissions.md`). No write
went past its permission check, apart from D-18, which stays inside the caller's own school.

Fix status for every item below is in `00-summary.md` (Fix status). D-02 was the seeder's map-order bug. It was fixed before measurement (4f16f811) and is not listed below.

## P1: fix first

| ID | Area | Defect | Evidence | Verified fixed when |
|---|---|---|---|---|
| D-01 | Live learning | The P7 bootcamp classroom and its live room never open for a signed-in learner. The page reads `/api/v1/shared/classroom/<slug>/` without the sign-in, the API answers 401, and the page says "This class isn't live". | `data/seed-coverage.csv` (classroom and live room rows) | The page sends the sign-in, the call answers 200 for the enrolled learner, and the seed comparison shows the classroom's sample text. Bootcamp enrolment → classroom → live room is then added to the handoff run and passes. |
| D-15 | Communications | Command announcements and broadcasts reach nobody. Publishing reports success with "reach 0". | H9 | On a copy, publishing to "teachers" creates an inbox notice for each teacher and none for learners. The reach equals the number delivered, and a learner outside the audience sees nothing. |
| D-16 | Tenant lifecycle | No screen verifies a school founder or school. New founders wait forever at `verification_required`. | H10 | A Maple admin verifies from a Command screen. The founder can then create a school (H10 passes from the screen), and a non-admin gets 403. |
| D-17 | Staffing | No screen accepts a staff invitation. The invitee signs in to no school, and the membership stays pending. | H15 | An invitee accepts from the page they land on after setting a password. `/institutions/` then lists the school, and another account can't accept the same invitation (404). |

## P2

| ID | Area | Defect | Evidence | Verified fixed when |
|---|---|---|---|---|
| D-18 | Academic records | The single-card page (`PATCH /grading/reports/{id}/`, `is_published: true`) publishes a report card past moderation and both approvals, even with no marks, and without telling the parents. | H6, card 16 | The PATCH answers 409 until the class is signed off (as the school path does), and a published card notifies the parents. The school path's H6 checks still pass. |
| D-19 | Safeguarding | The outcome of a safety report never reaches the learner. The reporter's list says "received" forever. | H8 | Resolving SAFE-n in Command changes the reporter's status and sends them an inbox notice that leaks no staff notes. |
| D-20 | Command / performance | Command users search by school name takes about 16 s per query, then answers 500 at 30 s on 144,691 accounts. | H10. The slow clause is `d.school_id IN (SELECT … i.name ILIKE ?)` on `account_directory`. | "Kampala Hill" answers in under 1 s on the same data, with the same results, and `EXPLAIN` shows no sequential scan of `account_directory`. |
| D-21 | Onboarding | The curriculum step accepts `kcse`, which the same page marks `ready: false`, and stores it for a Ugandan school. | H10 | Choosing a curriculum that isn't ready answers 400, and the ready ones still save. |
| D-22 | Admissions | School Connect application documents are file names only. No file is stored. | H11 | A learner uploads a PDF, and the school's registrar opens the same bytes. Another school gets 403 on the file. |
| D-24 | Tenant lifecycle | A founder is not told they were verified. | H10 | Verifying sends one captured email and one inbox notice to the founder. |
| D-03 | Seed / Users & Growth | The Users & Growth figures depend on the hour the seed runs, so the same seed gives different numbers. | `02-seed-reconciliation.md` | Two seeds run at different hours give the same figures on the Users & Growth pages. |
| D-14 | Data | Totals from before the records began (welcome page, Explore) have no stored brought-forward figure, so the real pages show smaller counts than the design. | `02-seed-reconciliation.md`, `06-missing.md` D | The API reads the figure brought forward, and the seed comparison shows the design's totals on the real pages. |
| D-13 | Design (decision) | Seven routes are drawn twice: a live page and a design page (`/consent`, `/event`, `/qr-sign-in`, `/verify`, `/report-concern`, `/checkout`, `/learn/apply`). | `02-seed-reconciliation.md` | After Edwin chooses, one component serves each route, and the visual comparison passes at every width. |
| D-23 | Academic records (decision) | One account signed moderation, the class teacher's approval and the head's approval. "Both approvals" can be one person. | H6 | If Edwin wants two people, a second sign-off by the same account answers 409. |
| D-35 | Maple finance | Tax deadline notices link to the API address `/api/v1/command/tax-obligations/` instead of the page `/command/finance/tax`. Pressing one in the inbox opens "Page not found" (4 notices), and the email's link opens raw JSON. The VAT notice's title also has no name ("Prepare: , 2026-12, due in 24 days"), because `obligationNames` has no entry for `VAT_MONTHLY`. Source: `api/internal/books/taxalerts.go:26-41,69,84`. | Controls sweep, ADMIN `/inbox` | Each tax notice opens the tax page in the inbox and from the email, every obligation type has a name in its title, and the controls sweep finds no not-found from `/inbox`. |
| D-42 | Library / Network | The shared Library page's subject cards and "View All Subjects" send teachers, parents, school staff and Maple admins to a learner-only page, which answers "isn't part of your account" (80 links). The School Network's "See all" links do the same for teachers, parents and schools (5 links). | Controls sweep, `roleNotice` | Each link opens a page the account may use, or isn't shown to that account. The controls sweep finds no role notice. |
| D-43 | Learning | Study reminder notices ("Time to study…") link to `/learn`, which has no page, so pressing one opens "Page not found". Source: `api/internal/reminders/study.go`. | Controls sweep, STUDENT `/inbox`; `inbox_notifications.link` | The reminder opens the learner's home or My Plan, and the controls sweep finds no not-found from `/inbox`. |
| D-38 | Design | The real Help page leaves out the design's Service status panel and its "Chat with support on WhatsApp" button (37.1% of the page differs). It is one example of the 61 desktop pages that differ from their design by more than 2.5% (`09-visual.md`). | Design parity, `/help` signed out | The real Help page shows both from the API, and parity for `/help` is within 2.5%. |

## P3

| ID | Area | Defect | Evidence |
|---|---|---|---|
| D-04 | Design build | The design build shows empty samples for counselling, digest and pay. | `02-seed-reconciliation.md` |
| D-05 | Navigation | The teacher's Students item claims `/learners`, which Expo Router resolves to the public teacher page `/[handle]`. | `01-inventory.md` |
| D-06 | API description | 37 routes the server answers are not described in `openapi/maple.yaml`, and the under-18 sign-up text is stale. | `01-inventory.md`, H14 |
| D-07 | Onboarding | The onboarding Billing link goes to `/admin/accounting`, which redirects. | `onboarding-words.ts:20` |
| D-08 | Navigation (decision) | Three menus share one address between two or three items, so the second item never shows as open. | `data/nav-collisions.csv` |
| D-09 | Library | `/learn/library/read` always opens the sample book `our-environment`. On a database without it, the page is a dead end. | `01-inventory.md` |
| D-10 | Tests | One jest timing test fails under machine load (3,497 of 3,498 pass). | `00-baseline.md` |
| D-11 | Web | The public pages throw React error #418, a server/client text mismatch: 68 errors on 34 public pages at desktop and 24 on a phone. The pages still render. The count is within the CI allowance. | crawl, `crawl.desktop.pages.json` |
| D-12 | Seed | 136 bulk-generated learners are named Daniel Okello, so a search for him finds 139 people. | `02-seed-reconciliation.md` |
| D-25 | Notices | The teacher is not told when work is handed in. | H1 |
| D-26 | Notices | Learners are not told about a new live class. | H4 |
| D-27 | Notices | Class Q&A sends no notice of a new question or of feedback. | H12 |
| D-28 | Community | Q&A feedback with no text and no files is accepted and marks the answer reviewed. | H12 |
| D-29 | Support | Adding a note to a new ticket changes its status to "Escalated". | H8 |
| D-30 | Report cards | A report card PDF prints the class as "English", the class it was generated for, instead of S3. | H6, card 2 |
| D-31 | Identity | The guardian consent email and link name the learner by first name only. | H14 |
| D-32 | Messages | The parent's contacts list Peter Okello twice, once as deputy and once as DOS. | H3 |
| D-33 | Exams (decision) | The centre can accept an external candidate before reviewing any uploaded document. | H7 |
| D-34 | Layout | One text block collapses to one letter per line at 320 px. The count is within the CI allowance. | responsive sweep, `responsive.320.json` |
| D-36 | Tests | The design parity baseline drifts with the calendar. From 22 December the design build's school pages show a "Free trial: 6 days left" banner (the sample trial ends 28 December), and the real pages show the current term. Six school pages now exceed their held limits, for example Fees 16.2% against 0.4%. | `09-visual.md` Fixed 23 Dec (`de0da0f3`): the two samples disagreed about the school's plan; see the summary. |
| D-37 | Tests | Design parity for the learner's three assignment pages compares the design with a refusal page. `design-pages.json` gives no live address, so the real build opens sample ids 1 and 2 instead of the seeded assignment 173. | Design parity, STUDENT `/learn/assignments/1` |
| D-44 | Community | On the class Q&A page, the frame's Settings button and the author's name go to `/settings`, which has no page. | Controls sweep, TEACHER `/network/questions/1`; `QaDeskFrame.tsx:85` |

## Accessibility (P2)

These are D-39 (School Network layout at 1024 and 320 px), D-40 (one title for every page) and D-41 (no skip link,
landmarks or h1 on many pages). The evidence and the checks that prove them fixed are in `08-accessibility.md`.
