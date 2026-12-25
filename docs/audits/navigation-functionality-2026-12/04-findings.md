# Findings register

Every finding below was observed on the live stack described in the README. The stack was:

- the branch's Go API and the deployment web build;
- the scratch database `maple_gxt5l5_audit_design`.

Each finding records how it was seen. Evidence files (walk JSON, screenshots and request logs) were kept in the audit scratchpad. The text here quotes only what is needed, with tokens and passwords removed.

Severity follows the brief:

- **P0:** critical;
- **P1:** high, a role can't finish an important task or sees the wrong data or page;
- **P2:** medium;
- **P3:** low.

Status is "open" for every finding: this audit changes no application code.

## F-001 · P1 · Parent home sends parents into learner-only pages

> **Fixed 21 Dec 2026.** Every card, link and quick link on the parent home opens the parent's own page
> (`parentPage` in `mobile/src/features/parent/home-data.ts`): work on Academics › Assignments, scores and marked work
> on Grades, results and achievements on Report Cards, and My Classes on the child's own timetable, which the live
> classes page now shows for the chosen child. The child on screen is the one the next page shows. Links in the API's
> own answers opened `/parent/academics`, a page that doesn't exist; they open Academics now.

- **Role and context:** the school learner's parent (seed parent, child Daniel at Kampala Hill School). Observed on a phone (390×844) and a tablet (768×1024), both emulated in desktop Chrome.
- **Route:** `/`, the parent home's in-page links.
- **Steps:** sign in as the parent, open the home, then tap a subject card (Mathematics, Science), Assignments or Results.
- **Expected:** the child's own page in the parent portal: Academics on its Grades, Assignments or Report tab.
- **Actual:**

  | Link | Lands on | What the page shows |
  |---|---|---|
  | Subject cards (Mathematics, Science) | `/learn/progress` | "This isn't part of your account" notice; `GET /api/v1/learner/progress/` returns 403 |
  | Assignments | `/learn/assignments` | Role notice and an error; `learner/subjects`, `learner/projects` and `learner/work` each return 403 |
  | Results | `/learn/passport` | Role notice |
  | My Classes | `/learn/live` | Opens, but it is the learner's own timetable page, not the child's |

- **Evidence:** audit walk, `walk-PARENT-phone.json` and `walk-PARENT-tablet.json`, hops "Mathematics", "Science", "Assignments", "Results" and "My Classes".
- **Likely cause:** the parent home's phone and tablet cards still link to learner routes. The sidebars were moved onto the parent registry in c868959c; the cards were not.
- **Recommended fix:** point each card at its parent destination, using the same mapping the parent sidebar already uses for the Academics tabs:
  - subject cards go to Academics › Grades for that subject;
  - Assignments goes to Academics › Assignments;
  - Results goes to Academics › Report;
  - My Classes goes to Calendar or the child's timetable.

  This keeps the approved card design and changes only where each card goes.

## F-002 · P2 · A cold load of the home can mount the learner home for staff and parents

> **Fixed 21 Dec 2026.** No portal is drawn until the signed-in account has loaded (`portal-context.tsx`). Four cold loads of
> `/` for each of five roles made no refused request, and only the learner asked for the learner's home.

- **Role:** school admin, teacher, parent and Command (every non-learner account). All widths.
- **Route:** `/` on a fresh page load.
- **Steps:** load `/` with a stored session as a headteacher.
- **Expected:** only that role's home mounts.
- **Actual:** in 1 of 2 cold loads traced, the learner home mounted for a moment. It called `GET /api/v1/learner/home/` and `GET /api/v1/learner/subjects/`, both 403, before the school dashboard replaced it.
  - The walk saw the same pair of 403s on about a third of hops that began with a fresh load of `/`, for the school admin, accountant, teacher, parent and Command accounts.
  - It shows as a console error on each such load.
- **Evidence:**
  - a request trace of two cold loads of `/` as the headteacher: refresh, then `auth/me`, then `learner/home` and `learner/subjects` at about 200 ms, in the first run only;
  - the walk's `failedApi` lists.
- **Likely cause:** `PortalProvider` falls back to the learner portal until `auth/me` has an answer. One render of the home sees a portal of `learner` with account data present. The exact ordering still has to be confirmed with a failing test.
- **Recommended fix:** don't render a portal home until the portal comes from the signed-in account, never from the fallback. Add a test that a headteacher's cold load never requests learner endpoints.

## F-003 · P3 · Staff invitation message reads badly for two roles

> **Fixed 21 Dec 2026.** `internal/roles/names.go` holds each role's name for one person and for several. The API's
> reply, the inbox note and the invitation email all use it: "Invited 1 person as an exam officer.", "Invited 2 people as
> Directors of Studies.".

- **Role:** school leader inviting staff (`POST /api/v1/institutions/{id}/bulk_invite/`).
- **Actual:** "Invited 1 person as a exam officer." and "Invited 1 person as a dos."
- **Expected:**
  - "an exam officer";
  - "a Director of Studies".
- **Fix:** use the role's display name and the right article in the API's message.

## F-004 · P3 · Expo lint fails on one import

> **Fixed 21 Dec 2026.** The error came from an old lint cache (`mobile/.expo/cache/eslint`), not from the code: with the
> cache cleared, `npx expo lint` exits 0. Two design checks that also kept GitHub red now pass: 36 hand-written colours use
> Maple's tokens, and the made-up-statistics check no longer takes "5+ days" for a claim.

- **Actual:** `npx expo lint` exits 1. The only error is at `RecordingVideo.tsx:7:61`: "Unable to resolve path to module 'expo-video'".
- **Context:** the package is declared and installed.
- **Cause:** the lint import resolver does not resolve this package's exports.
- **Fix:** either configure the resolver for `expo-video`, or confirm the import path. CI lint stays red until then.

## F-005 · P1 · The school sidebar's "Lessons" opens the learner's Live Classes & Tutoring page

> **Fixed 21 Dec 2026**, as Edwin set out that day: lessons are live classes, and tutoring is part of them. Teachers open
> lesson scheduling and their live lesson sessions; learners open the live lessons page, with the lessons they signed
> up for and the ones recommended to them.
>
> - The school sidebar's Lessons opens the school's own page, `/admin/lessons`, as Edwin asked the same evening: which
>   lessons were held and which their teachers missed, who was on time, how many learners came, and each teacher's
>   coverage. Maple records when a teacher opens their room (`live_session_hosts`), from Teach live, the host console,
>   the teacher home and the calendar, or from the Microsoft Teams report.
> - The teacher home's live class, tutoring and lesson links open Teach live or the calendar, and a teacher who follows
>   an old link to `/learn/live` lands on Teach live. Teach live now lists the tutoring coming up with its rooms, and
>   gives a request a parent paid for its time (or declines and refunds it), which had no screen.
> - The learner's page offers the tutoring sessions teachers scheduled and opened, their own teachers' and their
>   subjects' first (`GET /api/v1/tutoring/sessions/`), to enrol in and pay for. Tutoring at a set time is no longer
>   called a Homework Rescue, an unpaid place says so and opens its payment, a booked one can have a reminder, and the
>   tutor's room is given only once the place is paid for.

- **Role and width:** headteacher and accountant (institution accounts). Desktop 1440×900.
- **Route:** school sidebar › Academics › Lessons, which opens `/learn/live`.
- **Steps:** sign in as the headteacher, open the Academics group and choose Lessons.
- **Expected:** a school page for the school's lessons: the live classes it runs, its timetable and its recordings.
- **Actual:** the learner page "Live Classes & Tutoring" opens inside the school frame. It shows:
  - "Available Now: 15-Min Homework Rescue" with tutors' Book Now buttons;
  - "My Enrolled Bootcamps";
  - tabs for My Schedule, School Classes, My Bootcamps, Instant Tutors and Recordings.

  `GET /api/v1/study-credits/` returns 403 and `GET /api/v1/academic-context/` returns 409.
- **Evidence:**
  - walk hop "Lessons" in `walk-INSTITUTION-desktop.json` and `walk-ACCOUNTANT-desktop.json`;
  - screenshot `INSTITUTION-desktop-10.png`.
- **Cause:** the school registry's Lessons item points at the learner route.
- **Recommendation:** no approved design exists for a school "Lessons" page, so none is invented here. There are two options for Edwin:
  - **(a)** point Lessons at the school's existing live-class pages: the Timetable, or Command's live-class view scoped to the school;
  - **(b)** mark it unavailable until a school Lessons design is approved, the way the registry already handles other unbuilt pages.

## F-006 · P2 · School, Command and parent sidebars don't tell assistive technology which page is open

> **Fixed 21 Dec 2026.** Every sidebar and drawer sets `aria-current="page"` on the open page, checked live for the school,
> Command and parent, and `open-page-announced.test.ts` keeps it so.

- **Role:** school admin, accountant, Command and parent. Desktop.
- **Actual:**
  - The active sidebar item is drawn highlighted, for example "Lessons" in `INSTITUTION-desktop-10.png`.
  - The element carries only `role="menuitem"` and `aria-label`: there is no `aria-current` and no `aria-selected`. Checked on Timetable (school), System Operations (Command) and Approvals (parent).
  - The learner and teacher top navigation do expose `aria-selected="true"` on the current tab.
- **Expected:** the current page is announced, per WCAG 2.2 4.1.2 Name, Role, Value.
- **Fix:** set `aria-current="page"` on the active item in `SchoolSidebar`, `CommandSidebar` and the parent sidebars. This is invisible, with no design change.

## F-007 · P2 · An accountant's Attendance page loses its weekly live-class summary

> **Fixed 21 Dec 2026.** The register stays for the registrar; the live-class totals show only to the school's leaders, as the
> API grants them.

- **Role:** accountant (institution + registrar + bursar).
- **Route:** `/admin/attendance`.
- **Actual:** the page opens. `GET /api/v1/live-sessions/live-session/attendance-summary/?period=week` returns 403, and that panel is empty while the rest of the page loads.
- **Expected:** one of two things:
  - the accountant doesn't see Attendance in the menu;
  - the page hides the panel the role cannot read.
- **Fix:** make the menu item and the page's panels agree with the API's attendance rights. The registry's `needs` should match what the API grants.

## F-008 · P3 · Phone and tablet "More" on the learner and teacher portals opens the drawer

- **Role:** learner and teacher. Phone 390×844 and tablet 768×1024, both emulated.
- **Observed:** tapping More in the bottom bar opens the side drawer over the current page. The address stays the same and Home stays highlighted. The drawer has its own "More ›" group. A separate `/more` page lists the same items.
- **Assessment:** this works. Two places list the same pages, though: the drawer and `/more`.
- **Recommendation:** none until Edwin confirms which is the approved behaviour. The phone tab bar design shows More, but not whether it opens a page or a drawer.
- **Fixed (22 Dec 2026):** Edwin chose the full More page. More in the bottom bar now opens `/more` for learners and teachers (`d29df72d`); the menu button still opens the drawer. Checked on a real build at 390.

## F-009 · P0 · A newly registered parent's home page fails

- **Role:** a parent created through the real sign-up flow. In this audit that is the independent learner's parent: user 341, linked to learner 340, link status approved.
- **Route:** `/` (parent home). Tested on desktop 1440×900, tablet and phone.
- **Steps:**
  1. Register an independent learner together with a parent.
  2. Activate both accounts.
  3. Sign in as the parent.
- **Actual:** the page shows only "Could not load family dashboard." and a "Try again" button. Trying again changes nothing.
  - On desktop there is no navigation at all, because the parent home draws its own sidebar. The walk found 0 menu entries.
  - Tablet and phone keep the tab bar, but Home shows the same error.
- **API:**
  - `GET /api/v1/family/home/` returns 200 with `children_profiles: []`.
  - `GET /api/v1/navigation/sidebar/parent/` returns 200 and names the child (`kind: independent`).
- **Cause:**
  - `api/internal/family/portal_home.go` `ParentHome` builds the home only from `parent_home_child_profiles`, the rows the design seeder stores for the sample parent. It does not build anything from the parent's real linked children.
  - `mobile/src/features/parent/LiveParentHome.tsx:27` treats an empty list as an error.
  - The same function also defaults `week_range` to "20 – 26 Oct 2026" and `unread_notifications` to 4 when the parent has none. Both are fixed sample figures shown to real accounts.
- **Impact:** every parent except the seeded sample parent lands on an error page, and independent parents have no menu at all on desktop.
- **Evidence:**
  - `probe-indepparent-desk.png`;
  - `walk-INDEPPARENT-*.json`;
  - the API responses above.
- **Recommendation:**
  - Build the parent home from the parent's approved links: children, classes, marks, attendance, homework and fees, through the same services the parent Academics and Fees pages use.
  - Keep the stored profiles only as the design build's sample data.
  - Show the design's empty state when a parent has no linked child.
  - Remove the hard-coded week range and unread count.

## F-010 · P1 · Staff without finance rights see the whole Finance and Accounting menu

> **Fixed 21 Dec 2026.** The API says with each school membership whether the person may read that school's money
> (`sees_finances`, answered by `finaccess.Resolve`), and Finance and Accounting show for those people only: the head
> teacher, and whoever holds a finance position.
>
> - Someone with a place at a school now follows their school role, whatever kind of account they signed up with. Only an
>   institution account with no school yet opens every school page, except the money, to set its school up.
> - Subscription & Billing is for the head teacher, deputy and registrar. Onboarding and Settings stay with all of the
>   school's leaders, because the API lets each of them use both. This differs from the recommendation below, which gave
>   them to the head teacher alone.
> - A refused page shows its notice inside the account's own menu and top bar, in the school and parent portals, and the
>   phone's tabs offer only pages the account may open.
> - The registrar's dashboard no longer asks for `finance/summary`, and the notices name the finance staff.

- **Roles:** registrar-only, director of studies (DOS) and exam officer, each a real member of school 1 created through invite and accept.
- **Actual:**
  - All three see Finance (Fees & Finance, Student Ledger) and Accounting (Accounting Overview, Chart of Accounts, Journal Entries).
  - DOS and exam officer also see Onboarding, Subscription & Billing and Settings.
  - The API refuses all finance reads for them: `finance/summary`, `fee-items`, `payments`, `bursaries`, `installments`, `brought-forward` and `schools/1/books/*` return 403.
- **What each page shows them:**
  - Registrar, Fees & Finance: "Only the school's finance staff manage its fees." with Try again, a dead end. Screenshot `REGISTRAR-desktop-11.png`.
  - DOS and exam officer, Chart of Accounts: "For the school's head, deputy and registrar…". Screenshot `DOS-desktop-14.png`.
  - On both kinds of page the school sidebar and top bar disappear, so the person loses the admin frame and must use Back.
  - The registrar's dashboard calls `finance/summary` and gets a 403 on every page load.
- **Cause:**
  - The app's `FINANCE` list (`mobile/src/lib/access/roles.ts:13`) is headteacher, deputy and registrar.
  - The API (`api/internal/finaccess/finaccess.go` `Resolve`) grants finance only to the headteacher, or to a holder of a finance profile such as bursar.
  - Accounts with the institution account role (DOS, exam officer) appear to get the full admin menu whatever their school role.
- **Recommendation:**
  - Drive the Finance and Accounting menu items from the API's finance rights. The school sidebar API can return them, as it already does for capabilities.
  - Drive the Onboarding, Billing and Settings items from the headteacher rule.
  - Correct the "head, deputy and registrar" wording to match the rule the API enforces.
  - Pages a role cannot open should keep the admin frame and show the design's no-access state.

## F-011 · P2 · An exam officer's every school page calls an endpoint it is refused

> **Fixed 21 Dec 2026.** The dashboard's Curriculum card asks for schemes of work, the library review and learner
> arrangements only for the headteacher, deputy and DOS. Before, one refusal failed the whole card for an exam officer, who
> now sees the subjects by class. The API's rule on who reads schemes is unchanged.

- **Role:** exam officer (account role institution).
- **Actual:** `GET /api/v1/curriculum/schemes/` returns 403 on every hop, from the frame or dashboard, on desktop, tablet and phone. The API grants it to the headteacher, DOS, teachers and class teachers, but not to the exam officer, registrar, librarian or counsellor.
- **Recommendation:** request it only for roles that hold it. If exam officers should see schemes of work (they plan assessments), widen the API rule, which is Edwin's call.

## F-012 · P1 · The school's fee totals differ between the Dashboard and Fees & Finance

> **Fixed 21 Dec 2026.** `finance/summary` follows Fees & Finance's rule: the active term's invoices with what the
> school brought forward for that term, in the currency the school bills in. Both pages show UGX 185.6M (78%) and
> 41.2M outstanding for the sample school, and a payment changes both. The design build's Dashboard sample was aligned
> to the Fees & Finance sample. The 320 on Rosters is the number of rows in an import file, not the school's learners.

- **Role:** headteacher, school 1, Term 3 2026. Desktop.
- **Actual:**

  | Page | Source | Collected | Outstanding | Students |
  |---|---|---|---|---|
  | Dashboard | `finance/summary` | UGX 2.94M (28% of billed) | UGX 6.56M | – |
  | Fees & Finance | `finance/brought-forward` | UGX 185,600,000 (78% of target) | UGX 41,200,000 | 1,248 |

  Rosters shows 320 learners.
- **Cause:** the Fees & Finance page adds the stored brought-forward figures, which carry the design's sample totals. The Dashboard computes from the invoice records only. Each page is internally consistent, but they disagree with each other.
- **Recommendation:** pick one rule and use it on both pages and in the API. Either the Dashboard includes brought-forward figures too, or Fees & Finance labels them "brought forward" next to the live records. The design's figures stay, per the owner's rule.

## F-013 · P3 · An independent learner's Live Classes page asks for a school context and gets 409

> **Fixed 21 Dec 2026.** The page says it can do without a context (`?optional=true`), so having no curriculum yet is an
> empty answer (204). Pages that need one still get 409 `choose_curriculum`.

- **Roles:** independent learner, and that learner's parent viewing the same page.
- **Actual:** `/learn/live` loads, and `GET /api/v1/academic-context/` returns 409 (learner without a school). The page still works.
- **Recommendation:** skip the call when the learner has no school, or have the API answer 200 with an independent context.

## Notes on the test harness

- Walk 3 and the design suite briefly ran at the same time and shared `mobile/test-results`. That caused 4 walk "failures" and 1 design-suite failure, each an `ENOENT` on a trace file, not a fault in the app. Every walk JSON was written in full. The design suite was rerun on its own (see 02-baseline.md).

## F-014 · P0 · A teacher's published work can reach no learners while the builder says it reached 32

> **Fixed 21 Dec 2026.** A space's learners are counted from the people who joined it and those enrolled in its class
> (`class_space_learners`); the stored count is gone. The builder lists the teacher's school classes beside their
> spaces and says how many different learners the work reaches. Publishing to nobody is refused; a draft is kept. Join
> codes and links now work (`/join`). The older form at `/new-assignment`, which never asked for a class, opens the
> builder instead.

- **Workflow:** 8.4, assignment lifecycle. Role: the design teacher (user 2, class teacher at schools 1 and 2).
- **Steps:** as the teacher, create and publish work through `POST /api/v1/assessments/assessment/` with `builder_config.class_ids: [1]`, the payload the assignment builder sends.
- **Actual:**
  - The work is saved and published (201, ids 192–194).
  - It is linked to class space 1, "O-Level Mathematics" (`assessment_classes.space_id = 1`).
  - That space has no members and no linked class. All four of the teacher's spaces are like this: `teacher_class_spaces.class_id` is null and `teacher_class_space_members` is empty.
  - `GET /api/v1/teacher/class-spaces/` still reports `students_count: 32` for it, a stored design figure.
  - The builder then shows "1 classes · 32 students reached" and "Published … to 1 class".
  - No learner receives the work. Learner 6, who is actively enrolled in the teacher's real class 1, does not see it in `learner/work`.
- **Contrast:** the seeded work reaches learners because the seeder writes `assessment_classes.class_id` directly (182 rows). The API offers teachers no way to target a real class (`classes_class`), only class spaces.
- **Impact:** the core teaching workflow fails silently, and the success message is false.
- **Recommendation:**
  - Let the builder target the teacher's real classes: `class_ids` as `classes_class` ids, or spaces linked to a class.
  - Compute `students_count` from members and enrolments.
  - Refuse, or warn before, publishing to a space with nobody in it.
- **Evidence:** `wf84.py` output, and the SQL checks in 05-workflows.md.

## F-015 · P1 · Real accounts are shown fixed sample counts and other people's photos

> **Fixed 21 Dec 2026.** Every frame shows the person's own photo or their initial, counts what is really unread, and takes
> the term and class from the child's records. The parent's Academics page reads the child's own work, marks, feedback,
> teacher messages and published report cards, and opens each in place; a published card downloads as the school's PDF.
> Only the stored sample family keeps the approved design's figures. The Assignments badge in the parent's menu counts the
> same open work as that page.

Several frame endpoints fall back to sample values when a real account has none of its own:

| Endpoint (file) | Fallback shown to every real account |
|---|---|
| `family/frame`, `family/academics`, `family/settings` (`api/internal/family/portal_settings.go:166-213`) | Notifications 3 when the person has none. Unread messages always 3. The parent photo is Mary's (`pp-mary.png`) and every child's is Daniel's (`pp-daniel.png`). Active term "Term 2, 2026", although Term 3 2026 is the school's active term. |
| `family/academics` (`portal_academics.go:132`) | Term "Term 2, 2026" |
| School rosters (`api/internal/institutions/rosters.go:167-169`) | The admin's photo is `pp-mary.png`, role "School Administrator", Notifications 3 |
| Teacher home records (`api/internal/teacherhome/teacher_records.go:65`) | The teacher's photo is Sarah's (`teacher-home-sarah.png`), Notifications 3 |
| `family/home` (`portal_home.go:194`, see F-009) | Week "20 – 26 Oct 2026", Notifications 4 |

- **Evidence:** `GET /api/v1/family/frame/` as the new independent parent returns the name "Irene Independent", Mary's photo, 3 notifications and 3 unread messages. The child is shown with Daniel's photo and "Term 2, 2026".
- **Recommendation:**
  - Count real unread notifications and messages, and show 0 when there are none.
  - Use the person's own photo, falling back to their initial, as the frames already do elsewhere.
  - Take the term from the school's active term.
  - Keep sample figures in the seeded records only.

## F-016 · P2 · Learners and parents aren't notified when work is set or marked

> **Fixed 21 Dec 2026.** Publishing work tells each learner it reaches, once, and each of their approved parents. Marking it
> tells the learner and those parents the mark; saving the same mark again tells nobody, and a changed mark says so. Work
> Maple marks as it is handed in tells the parents only. The learner's note opens the work or its result, and the parent's
> opens Academics on that child. Drafts, and parents the school hasn't approved, get nothing (`api/internal/worknotes`).

- **Workflow 8.4:**
  - After a learner submitted and the teacher marked work 169 (score 8, with feedback), the learner's `inbox/summary` stayed at 2 unread.
  - Neither `api/internal/learning` (publishing) nor teacher grading calls `inbox.Notify`.
  - The result does show in Assignments (state `graded`, score 8) and in the grade records for the learner and the linked parent.
- **Recommendation:** notify each learner and their linked parents when work is published, and again when it is marked. The notification should open the work.

## F-017 · P3 · The API description of "create an assignment" leaves out the target classes

> **Fixed 21 Dec 2026.** `builder_config` lists `class_ids` (class spaces) and `school_class_ids` (school classes) as typed
> fields, and the app's own types are generated from them.

- `openapi/maple.yaml` `NewAssessment` has no `builder_config`, but the handler reads the target classes from `builder_config.class_ids`.
- **Fix:** document the field so clients and tests can set classes.

## F-018 · P2 · The visual regression baselines are from before the approved December designs

> **Fixed 21 Dec 2026.** The 24 pictures in `e2e/visual.spec.ts-snapshots/` are recorded again from the sample build. Each new
> one was compared by eye with the old one and shows the approved December design. All 24 picture tests and all 10
> navigation tests pass.
>
> - The teacher's bar is now checked across six of the teacher menu's pages, and the learner's across five.
> - "Messages opens a conversation" opens the teacher's Messages. A learner's list in the sample build is now empty, because
>   their conversations come from their own records.
> - The Command test measured the frame before `?as=command` had switched role, so it now waits for the switch. The real app
>   never draws that first frame (traced in both builds).
> - **For Edwin:** the teacher's Library, Attendance and Studio draw the top bar from their own approved designs. It is
>   scaled, sits lower and lists other tabs than the bar on the other teacher pages, so it moves as a teacher goes between
>   them. Making them one bar changes an approved design, so it is left as it is.
> - **Not done:** the design-parity run is still separate from CI. It needs two web builds and a seeded API in one job.

- **Run:** `npm run test:nav` on its own (`test-nav2.log`): 52 passed, 25 failed, 282 skipped.
- **Visual failures:** 22 of them are `e2e/visual.spec.ts` screenshot comparisons, with 2–20% of pixels differing.
  - The baselines in `e2e/visual.spec.ts-snapshots/` were last updated on 7 Nov 2026 (f6a5e305).
  - The diff for learner-home at 1440 shows the old "Welcome back, Daniel" home against the approved "Good morning, Daniel" redesign.
  - So these failures don't point to regressions, and the suite currently gives no signal for those pages.
- **Other failures:**
  - "the teacher top bar stays put … Classes" expects `/learn/live`. Teacher Classes now opens `/teach/class-spaces` (PR 64 teacher navigation), so the test is out of date.
  - "on a phone › Messages opens a conversation…" waits 3 minutes for "Mary's weekly progress" and times out. This is being investigated.
- **Skipped:** the 282 design-parity tests skip unless `PARITY_LIVE_URL` is set. Those are the owner's visual parity gate, and they were run separately for this audit (see 02-baseline.md).
- **Recommendation:**
  - Re-record `visual.spec.ts` baselines from the approved design build, after Edwin confirms the designs are current.
  - Update the teacher top-bar test to the approved teacher menu.
  - Make the parity run part of CI, against a seeded database.

## F-019 · P2 · Learner counts for one school disagree, and 33 enrolled learners aren't school members

> **Fixed 21 Dec 2026.** In a new seed, school 1 has 50 learners enrolled and 50 active student members (17 before).
>
> - The seeder makes each learner in a class an active member of that class's school, and stops with an error if anyone is
>   left out (`cmd/seed-design/class_members.go`).
> - The app had the same gap in one place. Suspending a learner's school membership left them active in that school's
>   classes. Their places now pause with the membership and come back with it. A class they had already left stays left, and
>   other schools' classes aren't touched (`institutions/paused_places_integration_test.go`). Adding a learner to a class
>   already required a membership.
> - "Total Students" was dealt with under F-012.

School 1, scratch database seeded by this branch:

| Measure | Value |
|---|---|
| Active student memberships | 17 |
| Learners actively enrolled in a school-1 class | 50 |
| Of those, enrolled but **not** members of school 1 | 33 (users 214–265) |
| Fees & Finance "Total Students" (brought forward) | 1,248 |
| Rosters "All (320)" | rows of the roster import file, not learners |

- **Impact:** any page scoped by membership leaves out the 33, while class pages include them. This affects fee billing by membership, parent and learner school context, and the school learner lists.
- **Recommendation:**
  - The seeder should make every enrolled learner an active member of the class's school.
  - Add a database rule or check so that an active enrolment requires an active membership at the class's school.
  - Label the brought-forward "Total Students" as such (see F-012).

## F-020 · P3 · Many foreign-key columns have no index

> **Fixed 21 Dec 2026.** Migration 00357 indexes the 63 school, learner, class and term columns that had none, and gives both
> tables a primary key. A test fails if a new table leaves either out. Columns that only say who did something
> (`created_by`, `approved_by` and the like) were left as they are, as the finding suggests starting with the list columns.

- 492 single-column foreign keys (of 1,118) are not the leading column of any index.
- 2 tables have no primary key: `command_security_alert_steps` and `school_timetable_requirements`.
- **Impact:** slower joins, and slower deletes on the referenced tables as data grows. This is not a correctness issue today.
- **Recommendation:** index the foreign keys used in list filters and joins first: school, student, class and term columns on the finance, assessment, attendance and messages tables. Add primary keys to the two tables.

## F-021 · P1 · The parent frame and home count notifications from a table that doesn't exist

- **Where:**
  - `api/internal/family/portal_settings.go:166`
  - `api/internal/family/portal_home.go:202`
- **What happens:** both run `SELECT COUNT(*) FROM notifications_notification …`, but the database has no such table. Notifications live in `inbox_notifications`.
  - The first discards the error (`_ = …`). The second ignores it unless it succeeds.
  - So every parent always sees the fallback: 3 notifications in the frame and 4 on the home, whatever they actually have.
  - For example, parent user 3 got a new message notification during this audit (8.10), and the parent frame still says 3.
- **Recommendation:**
  - Read the unread count from `inbox_notifications`, the table `inbox/summary` uses.
  - Never discard a query error. Log it and show the count as unknown.
  - Add a test that fails on a missing table.

## F-022 · P3 · Sample names clash: the learner and the parent persona are both "Mary N."

> **Fixed 21 Dec 2026.** The sample parent is Grace Namukasa on every parent page, as in the inbox, and Mary is one of the
> children her pages list. The API used to leave out a linked child called "Mary N." whenever the parent had another child,
> to hide the clash; that rule is gone, so no real child of that name can be hidden.

- In the seeded data, learner 6 is named "Mary N.", while the parent design persona shown in the family frame is also "Mary N.".
- Parent user 3's real name is Grace Namukasa, as the inbox shows: "Grace Namukasa wrote about Mary N.".
- The teacher's message list therefore reads "Mary N." as the child, and the parent pages call the parent "Mary N.".
- **Recommendation:** align the sample names, per Edwin's 16 Dec rule (align the designs' sample data, then seed it).

## F-023 · P2 · The real-build suite can't be run twice on the same database

- **What happens:** the rerun of the real-build suite failed 10 of the 14 tests it reached before the app stopped the session.
- **Why:**
  - The failures are caused by data, not by the pages. The tests expect seeded figures, for example `UGX 14,130,000` on Accounting and `1,248` on Attendance.
  - An earlier run of the same suite changed those figures, and so did this audit's sandbox fee payment. A test that adds account "6990 Exam Printing" also fails once that account exists from an earlier run.
  - `cbc-journeys` fails because this scratch database has no CBC subject with a lesson, an activity, a project and a topic with outcomes.
  - The axe tests failed on both desktop and phone. Their detail was lost with the session, so accessibility needs a fresh run.
- **Recommendation:**
  - Give each run its own fresh copy of the seeded database, or have each test create and clean up its own records.
  - Seed the CBC journey data into the design seed.

> **Fixed 22 Dec 2026.** `npm run test:real` copies the seeded design database for each run, starts its own API on the copy
> and removes the copy afterwards, so the seed is only read (`scripts/real-copy.mjs`); CI keeps its own freshly seeded
> database. The CBC journeys write the project and exercise they need through the API as the design teacher, store the one
> outcome a syllabus would give, and remove all of it afterwards (`e2e/real/cbc-fixture.ts`). The payment tests look up
> invoices that can still be paid instead of naming them (`e2e/real/invoices.ts`), and tests that change a record put it
> back. All 38 tests passed twice in a row, each run on a fresh copy. The fresh accessibility run found 25 faults on
> desktop and 17 on a phone, all now fixed: buttons and tabs named differently from the words they show (Q&A with
> Learners, the new-assignment tiles and type cards, the account switcher) are named by their own words, and Helpful
> on a Q&A answer uses Maple's darker amber so it can be read. Running the suite found five faults in the app as well,
> also fixed: a book filled 83% of a 1440-pixel screen, a teacher who applied showed initials instead of their photo in
> the Verification Queue, a parent's Assignments badge read 0, and ages and study-plan weeks were a day behind between
> midnight and 3 am in Kampala.
