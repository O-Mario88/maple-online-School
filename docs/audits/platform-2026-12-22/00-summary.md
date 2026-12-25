# Platform audit, 22 December 2026: executive summary

Edwin asked for this audit on 21 December 2026. It covers the whole Maple platform as it stands on PR 65 (branch
`claude/project-thread-5cl7fv`):

- the Go API
- the Python analytics
- the Expo app on the web, as learner, parent, teacher, school staff, Maple admin and signed out

How it was run:

- Everything was measured on disposable `_design` databases seeded by `api/cmd/seed-design`.
- Payments used the sandbox, and every email was captured.
- The audit used synthetic accounts only.
- Nothing was deployed, and no product behaviour, design, menu, permission or schema was changed.

## Release decision: **NO-GO**

Four P1 defects break workflows people depend on, and each has no workaround in the product:

- **A teacher invited by a school can't join it (D-17).** No screen accepts the invitation.
- **A new school founder can't get verified (D-16).** No Maple screen verifies a founder, so new schools wait forever.
- **Maple announcements and broadcasts reach nobody (D-15).** Publishing reports success with "reach 0".
- **A signed-in learner can't open the P7 bootcamp's classroom or live room (D-01).** The page calls the API without
  the sign-in and is told "This class isn't live".

There is no P0. No one can read another person's or another school's data: 3,663 permission calls, 23 hand-read
(`03-permissions.md`). No money or record was lost, and nothing needed stopping.

Two of CLAUDE.md's completion gates also fail across much of the app:

- **Visual parity at 2.5%.** At desktop widths, about half of the 133 approved pages differ from their design by more.
- **End-to-end function.** Three handoffs fail and two are missing a step.

## Coverage

| Area | Applicable | PASS | FAIL | MISSING | BLOCKED | NOT RUN | Execution | Verified | Report |
|---|---|---|---|---|---|---|---|---|---|
| Verification runs (tsc, lint, jest, check:no-mock, test:nav, test:visual, test:real, gofmt, go vet, go test, Python) | 11 | 10 | 1 | 0 | 0 | 0 | 100% | 91% | below |
| Menu links of available items | 172 | 171 | 1 | 0 | 0 | 0 | 100% | 99% | `01-inventory.md` |
| Menu items with a page behind them | 162 | 139 | 0 | 23 | 0 | 0 | 86% | 86% | `06-missing.md` |
| Pages without a menu owner that are still reached by a link | 51 | 46 | 0 | 0 | 5 | 0 | 90% | 90% | `01-inventory.md` (`/design-system` N/A) |
| Read permissions (address × account) | 3,663 | 3,663 | 0 | 0 | 0 | 0 | 100% | 100% | `03-permissions.md` |
| Approved pages showing their sample data | 133 | 42 | 89 | 0 | 2 | 0 | 98% | 32% | `02-seed-reconciliation.md` |
| Cross-role handoffs | 15 | 10 | 3 | 2 | 0 | 0 | 87% | 67% | `05-handoffs.md` |
| Real-build journeys (`npm run test:real`) | 40 | 40 | 0 | 0 | 0 | 0 | 100% | 100% | `05-handoffs.md`, `10-retest.md` |
| Routes opened as owner, desktop and phone (crash, not found, coming soon, wrong role) | 416 | 416 | 0 | 0 | 0 | 0 | 100% | 100% | `04-navigation-controls.md` |
| Accessibility criteria | 15 | 7 | 4 | 0 | 0 | 4 | 73% | 47% | `08-accessibility.md` |
| Design parity within 2.5%, seven widths | 931 | 570 | 316 | 0 | 0 | 45 | 95% | 61% | `09-visual.md` (NOT RUN = never filled) |

Notes on the table:

- **Seed pages.** Of the 89 that fall short, each was read against the database and the API; none was a record the
  seeder could add without changing a sample or the product (`02-seed-reconciliation.md`).
- **Routes.** The crawl's 92 page errors are React #418 hydration warnings on signed-out pages, within the CI allowance
  (D-11).
- **Parity.** "Never filled" pictures are not counted as executed.

## Verification runs

| Run | Result |
|---|---|
| `npx tsc --noEmit` | PASS |
| `npx expo lint` | PASS |
| `npx jest` | FAIL: 3,497 of 3,498. One timing test fails under load (D-10, P3). |
| `npm run check:no-mock` | PASS |
| `npm run test:nav` (design build) | PASS: 77 passed. 415 parity tests were skipped here and run separately in `09-visual.md`. |
| `npm run test:visual` | PASS on darwin |
| `npm run test:real` | PASS: 40 of 40 |
| `gofmt -l .` | PASS: no file listed |
| `go vet ./...` | PASS |
| `go test -race ./...` | PASS: 110 packages |
| `python -m unittest` (analytics) | PASS: 77 tests |

## 1. What works end to end?

These ten workflows were each proved by the receiving side reading what the sending side wrote, with an outsider
refused (`05-handoffs.md`):

- assignments from setting to the parent's view of the mark
- school claim codes linking parents to children
- parent and teacher messages
- scheduling and joining a live class
- booking and paying for group tutoring in the sandbox
- external candidates at an exam centre
- class Q&A with teacher feedback
- suspending and reactivating an account
- under-18 sign-up with guardian consent by email
- School Connect admissions to enrolment

The 40 real-build journeys also pass. They cover:

- school finance, fees, invoices and the ledger
- admissions inside a school, attendance, roster import
- Users & Growth, teacher onboarding
- learner CBC journeys and the library

Permissions hold everywhere they were tried. Every route opens for its owner at desktop and phone width without a
crash, a dead page or a wrong-role notice. Nothing scrolls sideways at 320, 360, 768 or 1920 px. The automated
accessibility scan finds no critical or serious issue on any served page.

## 2. What fails, and where does the handoff break?

| Workflow | Breaks at | Defect |
|---|---|---|
| Staff invitation (H15) | The invitee sets a password and lands in no school; nothing accepts the invitation | D-17 (P1) |
| Founder verification (H10) | The founder waits at `verification_required`; no Command screen verifies them | D-16 (P1) |
| Announcements and broadcasts (H9) | Publishing writes nothing to anyone's inbox | D-15 (P1) |
| Bootcamp classroom and live room | The page asks the API without the sign-in | D-01 (P1) |
| Report card publishing (H6) | The single-card page publishes past moderation and both sign-offs | D-18 (P2) |
| Safety reports (H8) | Command resolves the ticket, but the learner who reported it never hears the outcome | D-19 (P2) |
| Notices that lead nowhere | Tax deadline notices and study reminders open "Page not found" | D-35, D-43 (P2) |
| Shared library and School Network links | Teachers, parents, school staff and Maple admins are sent to learner-only pages and get the wrong-role notice (85 links) | D-42 (P2) |

Accessibility fails in three places (D-39 to D-41, P2):

- Every page has the same title.
- No page has a skip link or a main landmark.
- The School Network feed squeezes text into a one-letter column at tablet landscape.

## 3. What is missing or still untested?

**Missing** (`06-missing.md`):

- 23 menu items with no page (Command 18, school 5), hidden from the menus.
- Steps that leave people stuck: D-15, D-16, D-17.
- Uploaded admission documents (D-22).
- Totals from before the records began (D-14).
- 37 API routes the description doesn't list.

**Waiting on Edwin:**

- the School Connect menu items for 5 finished pages
- the school Lessons page's look
- whether Meet and Zoom recordings get uploads

**Not run:**

- screen readers (VoiceOver and TalkBack)
- the native iOS and Android apps
- text enlarged to 200% and spacing overrides
- captions (no recording available without Teams)
- controls at phone width
- controls that appear only after another is pressed

Lesson completion (H4) is BLOCKED until Microsoft Teams recordings can be synced in a test environment.

## 4. Which fixes must happen first, and how will each be verified?

The order follows `10-retest.md`. Each fix is verified only when its check passes, and the refusals beside it still
hold.

| Order | Fix | Verified when |
|---|---|---|
| 1 | D-17 staff invitation, D-16 founder verification (with D-24) | Handoffs H15 and H10 pass from the screens, not just the API. The invitee is listed in their school's `/institutions/`, the founder can create a school, and other accounts are refused. |
| 2 | D-15 announcements | Handoff H9: publishing to teachers puts one notice in each teacher's inbox and none in a learner's, and the reach equals the notices delivered. |
| 3 | D-01 bootcamp classroom | The seed comparison opens the classroom and live room as the learner, and the bootcamp → classroom → live room handoff is added and passes. |
| 4 | D-18 report card publish bypass (D-23 needs Edwin's choice) | The single-card PATCH answers 409 before sign-off, and H6 passes with parents notified. |
| 5 | D-19 safety report outcome | Handoff H8: resolving the ticket notifies the reporter once, with no staff notes. |
| 6 | D-35, D-43, D-42, D-44 dead and wrong links | The controls sweep reports no not-found and no wrong-role notice. |
| 7 | D-40, D-41, D-39 accessibility | The keyboard sweep shows a distinct title, one main landmark, a skip link and one h1 per page. The width sweep shows no collapsed text at 320, 360 and 1024 × 768. |
| 8 | Visual parity | Each page within 2.5% at desktop, tablet and phone, starting with the pages in `09-visual.md`. D-36 is fixed, so the measurement no longer moves with the date. |

Then the P2 and P3 items in `07-defects.md`, each with its own check.

## Fix status, 22 December 2026

Edwin asked for the P1s to be fixed in order, each tested end to end. Each fix was checked on a copy of the audit database (`maple_5cl7fv_fix_design`) with a real build, never on `maple_design`.

| P1 | Status | Commit | How it was checked |
|---|---|---|---|
| D-01 | Fixed | `06e2e7c0` | The classroom and live room now read the room with the learner's sign-in (the API only answers signed-in people). The seeded learner opened `/classroom/p7-maths-revision-bootcamp` at 1440 and `/learn/live-room?session=p7-maths-revision-bootcamp` at 390: the room filled, "This class isn't live" was gone, and no API call failed. A render test fails without the change. |
| D-15 | Fixed | `699d5cbc` | Publishing an announcement or sending a broadcast now puts one inbox notice in the inbox of each active person in its audience, inside the same transaction. A second publish answers 409 and delivers nothing. Reach is the number delivered; the page's figure is ignored. On the copy, a teachers-only broadcast reached 14,590 teachers (every active teacher) and no learner; the teacher's inbox showed it, the learner's did not. "All Users" means learners, parents, teachers and school staff, not Maple's own admins. |
| D-16 | Fixed | `57067f22` | Edwin approved one more action in Users & Growth. "Verify as a school founder" is offered for a school account that Maple hasn't checked, or that leads a school Maple hasn't checked. It verifies the founder and every school they lead, records the reason in their trail and the audit log, and tells the founder in their inbox (half of D-24; no email yet). On the copy, from the real build: a new founder got 403 creating a school, the admin verified them from the access sheet, the school was created (201), invitations were refused (403) until the admin verified again, then answered 200. |
| D-17 | Fixed | `a17a5127` | Edwin agreed that choosing a password from the invitation accepts it, with no new screen. On the copy: the invitation email was captured, the invitee set a password on `/reset-password` in the real build, the membership was active, `/institutions/` listed the school, and another teacher got 404 accepting the same invitation. Someone who already has an account now answers from **School invitations** (`/invitations`), which the invitation notice and email open: Accept or Decline, and a declined invitation can be sent again but never made active by the school. Checked on the copy: one teacher accepted from the notice on a phone and joined the school, another declined on a desktop and stayed out. |

**F-008** is also settled: Edwin chose the full More page. On a phone, More in the bottom bar now opens `/more` for learners and teachers (`d29df72d`), checked on the real build at 390.

### P2, P3 and accessibility fixes, 22 to 23 December 2026

Edwin then asked for every other defect to be fixed in order. Each fix had a failing test first, then the change, and
was checked on the scratch copies only. Four items waited for his choice. He answered on 22 December: two different
people approve a school's report cards (D-23), the exam centre opens a document before accepting (D-33), the approved
design serves each double-drawn route and the other page is retired (D-13), and each menu item gets its own address
(D-08). For D-13's last two routes, the consent page and QR sign-in, he answered four questions on 23 December: drop
the guardian's name box, state no age, keep all three switches, and show a real QR code with a Scan in the phone app.

| Defect | Status | Commit | Note |
|---|---|---|---|
| D-08 | Fixed | `60d7ab8e` | Career Compass's Home opens `?tab=home`; on the independent learner's parent home, Live Classes and Live Tutoring open the live hub's Bootcamps and Tutors tabs and My Teachers the Teachers tab of Messages. A test holds every menu to one address per item. |
| D-13 | Yes | `c93e07ef`, `14da90d6`, `f15c95f6`, `c4027e6d` | `/checkout`, `/report-concern`, `/verify`, `/event` and `/learn/apply` draw the approved design in both builds, on the API's data, and the hand-drawn live versions are gone. Certificates now carry Maple's Ed25519 signature (migration 00360), and `/event` shows the next live event from its live class page (the design now draws the sample live class, so both builds show the same event). Measured on the scratch copy at 1440, 1024 and 360: every one within 0.3% (before: `/event` 54.2%, `/verify` 29.8%). `/consent` and `/qr-sign-in` followed on Edwin's answers of 23 December. The consent page asks no name and states no age; its three switches are kept against the address the link went to (migration 00363) and are enforced: messaging off refuses the learner's messages to teachers, leaderboards off leaves them off the class list, and the video choice shows as a badge on the teacher's live class tile. A parent's approved link or claim opens a waiting learner's account. QR sign-in shows a real QR code of the one-time code in the design's box, and the phone app's "Sign in on a computer" card has a Scan that fills the code in and still waits for a tap to confirm; the code never travels in a link. Checked end to end on the scratch copy (a signed-in phone scanned the code through a test camera and the computer signed in; "Not now" stored a no, agreeing stored the three choices). Measured: `/consent` 0% at desktop and phone, `/qr-sign-in` 0.2% and 2.1% (the code itself). |
| D-23 | Fixed | `92020f77` | On a school's report cards, the head teacher's approval from whoever confirmed the class teacher's step answers 409 `same_approver`; a second person's answers 200. Independent learners are not affected. |
| D-33 | Fixed | `f9a6a13d` | The first time a centre opens each document is recorded (migration 00359); accepting with none opened answers 409. |
| D-03 | Fixed | `239707a7` | The seed gives the samples' people the same join days at any hour. |
| D-04 | Fixed | `bea03e23` | The design check opens the sample's own payment, digest and counselling links. |
| D-05 | Fixed | `80071611` | The teacher's Students item no longer claims the public `/learners` page. |
| D-06 | Fixed | `dac8db99` | The API description covers the 100 addresses the app called that it lacked (37 were counted at first). |
| D-07 | Fixed | `5ffc4f23` | The onboarding wizard's Billing item opens Subscription & Billing. |
| D-09 | Fixed | `137e8648` | `/learn/library/read` opens the learner's own library. |
| D-10 | Fixed | `62bcb83e` | The timing test compares two parses instead of a clock. |
| D-11 | Fixed | `3948e0e3` | One window-size hook keeps the server's markup on every public page, including parts whose code arrives late. No page error on 12 public pages at 1280 and 375. |
| D-12 | Fixed | `29695c56` | Made-up accounts avoid the samples' names. |
| D-14 | Fixed | `f500caa2` | The welcome page, About and Explore add Maple's brought-forward figures. |
| D-18 | Fixed | `0048292d` | A single card publishes only after sign-off, with marks, and tells the parents. |
| D-19 | Fixed | `5f079d06` | A safety report follows its ticket and the learner is told the resolution only. |
| D-20 | Fixed | `21aa22b3` | Searching Users & Growth by school name answers in a fraction of a second. |
| D-21 | Fixed | `82feb31b` | Onboarding refuses a curriculum Maple hasn't built. |
| D-22 | Fixed | `632ef7c6`, `50982556` | Application documents carry the files; only the school opens them. |
| D-24 | Fixed | `57067f22`, `08405204` | A verified founder gets an inbox notice and an email. |
| D-25 | Fixed | `cdbf691f` | The teacher is told when work is handed in, once per attempt. |
| D-26 | Fixed | `cbc0c077` | Learners are told of a new live class; nobody is told about a draft lesson's. |
| D-27, D-28 | Fixed | `4ce5adf6` | A class question notifies its learners, feedback notifies the learner, and empty feedback is refused (400). |
| D-29 | Not a defect | `763efe1b` (test) | A note leaves a ticket's status alone. The audit's ticket read Escalated because a bullying report opens its ticket escalated, for the four-hour promise. |
| D-30 | Fixed | `71db932e` | A card from a subject class names the level (S3). |
| D-31 | Kept by design | none | The approved consent page shows the learner's first name and age, and a test holds it; the email goes to an address nobody has verified yet, so a minor's full name is not sent there. The P3 about the API description was already fixed (the contract test checks it). |
| D-32 | Fixed | `fae9f8ff` | Each member of staff is one contact, by their senior role. |
| D-34 | Fixed | `5be1a5bf`, `a24ef51a` | The block was the parent's feed file title (D-39). The 320 px gate now allows no collapsed text. |
| D-35 | Fixed | `1a5acd83` | Tax deadline notices open the Command tax page. |
| D-36 | Fixed | `de0da0f3` | Two samples disagreed: the design build put its sample school 24 days into a free trial (a "Free trial: 6 days left" strip on every school page) while its own Subscription & Billing sample, and the real school, are on a paid plan. The sample school now stands paid, so neither build draws the strip; only the new school in School Onboarding is in its free month, and the seed starts that school's month where the sample has it. Measured on 23 Dec: Fees 0.3% (desktop) and 0.2% (phone), Admissions 0.1%, Rosters 0.1%, School Profile 0.3%, Settings 2.9%, against 14.7–17.9% before. The term was not a cause: the real Fees page matches at 0.3%. 34 school-page limits came down with it, most to the 2.5% default. Three pages stay over for reasons of the copy database, not the product: Onboarding's pictures are not in its file store (6.0%), and Messages and School Network on a phone carry conversations and posts added while testing (4.7% and 10.2%). |
| D-37 | Fixed | `515c1271` | The design check opens the seeded assignment by its id. The work page now measures 0% at desktop and 0.2% on a phone, and its limits are held there. |
| D-38 | Fixed | `6484caf1` | The real Help page shows the service status and the WhatsApp button, from the API. |
| D-39, D-40, D-41 | Fixed | `5be1a5bf`, `fcf8398e` | See `08-accessibility.md`. |
| D-42 | Fixed | `10f57f3d` | See all and the Library's subject tiles open each role's own space. |
| D-43 | Fixed | `a8c2d765` | Study reminders open My Plan. |
| D-44 | Fixed | `73d4737a` | The Q&A frame's Settings and the teacher's name open their storefront, and a test checks every fixed address in both frames has a page. |

Checks after the last fix (23 December, `60d7ab8e`): `npx tsc --noEmit` and `npx expo lint` are clean, and jest
passes 513 suites (3,563 tests). `go vet` and `gofmt` are clean, and every Go package passes on a fresh database. Two Go
tests (`TestSidebarNavigationAuthAndPersistence` and `TestBillingAuthorizationAndLifecycle`) expect an empty database,
so they fail on a shared test database that other tests leave rows in. Still open from the audit, outside the defect list: the inbox shows
the bell for the new `submission` and `live_class` notices (no icon was designed for them), and
`/learn/assignments/173` has two h1s because the learner's own solution text contains one.

## Reports

| | |
|---|---|
| `00-baseline.md` | What was audited, isolation, statuses |
| `01-inventory.md` | Routes, menus and the API description, reconciled both ways |
| `02-seed-reconciliation.md` | Seed coverage against the approved pages |
| `03-permissions.md` | Who can read what |
| `04-navigation-controls.md` | Menus, the route crawl and every control pressed |
| `05-handoffs.md` | Cross-role workflows |
| `06-missing.md` | Missing implementation |
| `07-defects.md` | Defect backlog, P1 to P3, each with its check |
| `08-accessibility.md` | WCAG 2.2 AA register |
| `09-visual.md` | Design parity at every width |
| `10-retest.md` | Retest plan |
| `data/` | The measurements the reports cite |
