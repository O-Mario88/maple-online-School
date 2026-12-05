# 17 · Design standardization (phase 1 plan, 1 December 2026)

Edwin's three specs of 1 December 2026 (platform-wide UI standardization, one Sign In and Sign Up
layout, unified mobile navigation) set the target for phase 1. This file records what they decide, what
the code is today, where the specs and the earlier plans meet or differ, and the order of work. It
refines phase 1 of [`16-implementation-plan.md`](16-implementation-plan.md) and overrides one point of
[`10-design-system-proposal.md`](10-design-system-proposal.md) (§3.2, the learner's navigation).

## 1. Decisions

| # | Decision | Source |
|---|---|---|
| S1 | The public homepage (the design build's `/welcome`) is the master visual reference. Exact values come from the source code, not from the spec's indicative hex values | Spec 1 §4.1, §14 |
| S2 | Desktop navigation by role: **learners (independent and school) keep the homepage's horizontal top bar**; teachers, parents, school administrators and Maple staff use one shared sidebar. This overrides `10` §3.2, which gave learners the sidebar | Spec 1 §6 |
| S3 | Phones (web, iOS, Android): a bottom tab bar (four destinations and More) and a full-page, grouped More menu per role, the same on the mobile web and in the native apps | Spec 3 |
| S4 | Sign In and Sign Up are one layout (header, photo panel, form panel); only the form and the header's account link change, and the photo panel stays mounted. Phones are form-first, with no photo | Spec 2 |
| S5 | The photo is the original from the sign-up design, cropped from `mobile/src/mock/images/signup-panel.jpg` (its only surviving copy, about 605 × 927 px) until Edwin sends the full-resolution file | Edwin, 1 Dec |
| S6 | Content in the references that isn't true (statistics such as 1M+ and 50,000+, the "Parent, Kampala" testimonial, Google, Apple and Microsoft sign-in) is shown only when it becomes true | Specs 1 and 2, G22 |
| S7 | Order: commit the reviewed phase 0 work, finish phase 0b, then this | Edwin, 1 Dec |

## 2. The reference values (from the source)

**Tokens** (`mobile/src/constants/maple.ts`, used by 362 files):
- colours: primary blue `#2D4A6E`, navy `#101E45`, body `#253553`, secondary `#617089`, canvas `#F6F8FC`, surface `#FFFFFF`, border `#E2E8F0`, and success, warning and error with soft and text variants. The spec's indicative values (`#2D486B`, `#111F45`, `#243653`, `#F5F7FA`) are within a shade of these; the source values stand (S1). The logo's orange is in the logo artwork, not a token, and stays there;
- spacing: a 4 px scale (`Space` 4, 8, 12, 16, 20, 24, 32, 40, 48), which matches spec 1 §5 except for 64, which is to be added;
- radii (8 control, 10 large control, 12 card, 16 panel), control heights (32, 40, 44, 48), icon sizes (16, 20, 24, 28; stroke 1.85) and a type scale (page title 28/36 bold, section 20/28, card 16/24, body 15/22);
- font: Inter in four weights on every platform; the web loads WOFF2 since T-12.

**Homepage top bar** (`features/public/HomeNav.tsx`): drawn at the reference's pixels and scaled as a whole page (`RefScale`): 57 px tall (80 px on the tall variant), links 13.5 px with a 31 px gap, active link in primary blue weight 500 with a 2 px underline 10 px from the bottom, 38 px Sign in and Get started buttons with 6 px radii. These are the proportions every learner page's top bar must keep; `RefScale` itself is removed (T-23).

## 3. What is there today

| Area | Today | Spec |
|---|---|---|
| Tokens | Two modules: `constants/maple.ts` (362 importers) and `constants/theme.ts` (28 importers: its own `Colors` with dark-mode values, `Spacing`, `Type`, `Radius`, a 960 px breakpoint and a 264 px sidebar) | One set of tokens (spec 1 §3) |
| Colours | No raw hex colour outside the token files (a guard holds this) | Same |
| Type | 267 component files set raw `fontSize` numbers, mostly pixel copies of the designs | Text styles from one scale (spec 1 §13.5) |
| Learner desktop | A learner sidebar (`LearnerChrome`) in real builds; page-drawn frames in design builds | Homepage top bar (S2) |
| Other roles, desktop | The generic `Sidebar` (264 px) in real builds; about ten page-drawn frames in design builds (portal, teacher, academics, Command, network and others) | One sidebar, about 248 px, collapsible to 72 (spec 1 §12) |
| School Network | Its own navy frame and rail for every role | Inside the role's shell, with a sub-navigation |
| Phones | A tab bar of up to five items; More opens the whole menu as a drawer | Four tabs and More; More is a grouped full page (S3) |
| Sign In and Sign Up | Two routes with different left panels ("Welcome to Maple" and "Join Maple") inside `AuthPage` | One layout, one photo panel (S4) |
| Homepage | Not served in real builds: `/welcome` answers "Page not found" (T-06), so a real visitor never sees the master reference | Served (decision needed: §5) |

## 4. Where the specs meet the plan

Most of the specs are phase 1 of `16` as planned; three things are new.

| Spec item | Task | Note |
|---|---|---|
| One token set | T-22 | Fold `theme.ts` into `maple.ts`; add `Space` 64 and responsive page padding (16 / 20 / 24 / 32 / 40 / 48–64) |
| Typography components | T-22, T-20 | `PageHeading`, `SectionHeading`, `CardHeading`, `BodyText`, `SupportingText`, `Caption`, `FormLabel`; a lint ratchet on raw `fontSize` that only goes down |
| Buttons, cards, inputs, tables, tabs, dialogs | T-18, T-19, T-20, T-21 | As planned |
| Route manifest, role navigation | T-15 | Grows a `layout` field (public, learner, sidebar, auth, focused) and replaces `lib/served.ts` |
| Shells | T-16 | Five instead of four: `PublicShell`, `LearnerShell` (top bar, **new**), `SidebarShell` (teacher, parent, school, staff), `AuthShell`, `FocusShell` |
| Grouped More page | **new (T-16a)** | Profile card, sections, rows with icon, label, current value and chevron; the same rows on mobile web and native |
| One auth layout | **new (T-16b)** | Sign In and Sign Up as two forms in one mounted layout; the photo panel from S5 |
| Breakpoints | T-24 | Navigation at three breakpoints (compact, medium, expanded); padding by the spec's six widths |
| Remove page scaling | T-23 | `RefScale` and `FitScale` go; pages keep the designs' proportions without scaling |
| Visual regression | new gate | Screenshots at 360, 390, 430, 768, 1024, 1280, 1440 and 1920 px, the homepage included |

## 5. Decisions still needed

1. ~~**The homepage in real builds.**~~ **Decided (Edwin, 1 Dec): build the homepage on real data first**, before the tokens and shells. It is the master reference, so it is built to its design's look on API data; what can't work yet is hidden, and its invented statistics are dropped (S6).
2. **Learner pages that are full screen** (the reader, a lesson, a past paper): the spec allows hiding the top bar; recommendation: hide it, with a visible exit.

## 6. Order of work

One item at a time, each with its tests, proven on web, iOS and Android:

0. The homepage (`/welcome`) on real data (Edwin's choice, §5).
1. T-22 tokens: one module, page padding, `Space` 64; typography components; the raw `fontSize` ratchet.
2. T-15 route manifest with `layout`, replacing `lib/served.ts`.
3. T-16 shells: `SidebarShell` first (79 routes), then `LearnerShell`, `PublicShell`, `FocusShell`.
4. T-16a grouped More page for every role.
5. T-16b one auth layout with the photo.
6. T-18 to T-21 components, migrating pages portal by portal (public, auth, learner, teacher, parent, school, staff).
7. T-23 and T-24: no page scaling, three breakpoints.
8. Visual regression baseline and the completion report the spec asks for.

## 8. Wiring every sample page to the Go backend (Edwin, 1 December)

Edwin's direction after the homepage: **keep each designed page's components as they are, feed them from
the Go backend, and seed the local design database with the page's sample data, so a local real build
looks exactly like the design.** Done for the homepage (`c43038a`); the same for every page below, one at
a time, in this order (public first, then learner, parent, teacher, school, staff).

**Method, per page (the homepage's):**
1. Read what the design's components draw from the sample data (`mock/…`), field by field.
2. Give each field a real home: an existing table and endpoint, or a new one (migration, sqlc query,
   handler, tests first). Figures are counted, not stored; images are stored in the backend
   (`site_assets` for public pages); nothing invented is stored outside the design database.
3. Add the route and its fields to `openapi/maple.yaml` and regenerate the app's types.
4. Point the page's existing design components at the API (a mapper from the API's shape to the
   components' props, unit-tested); the sample data stays only for design builds.
5. Seed the page's sample data into the design database in `api/cmd/seed-design` (tested), so
   `npm run db:design` makes the local real build match the design.
6. Remove the page from `lib/served.ts` (if it was unbuilt) or its generic `Live*` screen.
7. Verify on a real export at 1536 and 375 px against the design; commit.

Things with no real source (a film, a lesson video, invented counts) show only when the data exists.

| Portal | Not served yet | Generic screen, not the design |
|---|---|---|
| Public and shared | 25 | 1 |
| Learner | 2 | 17 |
| Parent | 0 | 2 |
| Teacher | 0 | 14 |
| School | 0 | 9 |
| Staff | 18 | 13 |
| **All** | **45** | **56** |

Pages that draw the design with a real-data `Live*` port of their own (the learner, parent and teacher homes,
classes and others built before 30 November) are already wired and not listed; only the generic screens
from `features/*/Live*Screens.tsx` and pages a real build doesn't serve are.

Done: the homepage `/welcome` (c43038a), `/explore` (d72aac1) and the teacher storefront `/[handle]` (68dec8f API,
efc5c77 seed, 38590c9 app; the banner photo still has a printed "Watch my introduction" button until a clean
photo replaces it, and the 1:1 offer is booked in Live Classes since Maple has no open time slots yet).
`/claim-child` is wired too (7bab0a5 API, b78ab9f seed, 5b725fb app): schools issue claim codes through the
API, but no staff screen issues or prints them yet, so the school side is the follow-up.
The course page `/courses/[slug]` is wired (6099fd3 API, 4093168 seed, 032be1a app): totals, rating bars and
the teacher's figures are counted; a learner count, writing a review and the trailer video are hidden until
Maple records enrolments, takes reviews on the page and hosts video (the trailer photo still has a printed play button).
The live class page `/live/[slug]` is wired onto bootcamps (780db26 and c422788 API, 6b7f5a7 seed, f542319 app): the
countdown runs from the first session, seats are counted from enrolments and enrolment stops at the page's
capacity, and Register enrols a signed-in learner from their wallet (topping up waits for mobile money). The
hero photo still has a printed save circle; saving and the introduction video are hidden.

The set-up page `/get-started` is wired onto a new account set-up (5b0df85 API, 728146d seed, 41b17a5 app): a
signed-in account picks its country's curriculum (Uganda's NCDC today), a class and the subjects that class
offers, checked against the curriculum and saved before it goes on to its dashboard. The role is the account's
own and can't be changed there; visitors are asked to create an account or sign in. Nothing reads the set-up
yet, and nothing sends a new account to the page: both are follow-ups.

The help page `/help` is wired onto site content (795140a API, e2669d9 seed, d24fc57 app): the topics and answers
Maple writes, searchable, an answer opening a Maple page only when the build serves it. The service status card
and WhatsApp chat stay out until there is a real status source and a WhatsApp sender.

**Edwin, 2 December:** the live application must show the designed sample pages, not the older generic screens.
From here the role pages come first (rows 27 onwards, learner, parent, teacher, school, staff): each designed page
replaces its generic `Live*` screen on database data, its sample data seeded into the design database, and the
generic screen is **deleted** once nothing uses it.

The learner account `/learn/account` is the first role page done (bd3f764 and 0953ebe API, 0aef971 seed, 36b9dd9
app): the name, class and the school's records (school, learner ID, approved guardian, the phone's last digits)
under Profile; the curriculum's subjects, daily goal and study time under Learning Preferences, all saved to the
database. The settings switches (low-data mode, leaderboards, study nudges, SMS) and "Ask for a copy of my data"
stay out until Maple has them; `LiveLearnerAccount` is deleted.

Career Compass `/learn/careers` is next (028d213 and 31850e2 API, 14078dd seed, 460241d app): the careers,
scholarships and career events Maple writes, with their 47 pictures served from `site_assets`, and the
learner's own answers, saved careers and scholarships, plan steps, careers viewed and event sign-ups, each change
saved as it happens (one save at a time, the newest following). Counselor & Sessions, Universities & Programs,
the Application Planner and Communities, and every tile, link and progress step that leads to them, stay hidden
until Maple has them; `LiveCareerCompass` is deleted (its request form lives on in the design's Events section).

The learner course `/learn/course` follows (fb0c81d API, 3754952 seed, b2b80b3 app). A course is one of the
learner's classes (`?id=`, else the one they studied last); its modules are the subject's NCDC curriculum topics
for the class level, each with its outcomes in the active curriculum version and the class's lessons tagged to
it (untagged lessons go last as "More lessons"). A lesson's length is its recordings' and "done" is attendance, so
the progress, lesson count and total time are Maple's own counts. Continue Lesson opens the learner's next lesson.
Offline downloads, the Overview/Resources/Discussion/Study Squad tabs, module files, the squad, badges, skills
chips, the class average, the end date, "in progress" and the subject's career links stay hidden until Maple has
them; `LiveCourse` is deleted.

The learner home `/` follows, redrawn from Edwin's Dec 2026 desktop and phone designs (04a00ed API, dd51b19 seed,
e9b6102 app). `GET /api/v1/learner/home/` gives what no other endpoint has: the term average the learner aims for
(set from the goal card, 75% to 100%, `PUT /api/v1/learner/home/goal/`), their learning streak (days in a row,
Kampala time, with a lesson attended, work handed in or the library opened), the book they are reading, the
recorded lessons of their classes they haven't attended and the home's pictures. The rest comes from the
endpoints the old home used: work to do and marked, live classes this week, the next live class (Join Class from
15 minutes before), each marked subject and the school's three newest announcements. Phones get the design's
tabs Home, Subjects, Classes, Library and More (Subjects is the course page, now shown in real builds), and the
half-width card pairs stack below the design's 430 pt width. The weekly change in the average and achievements stay
hidden until Maple has them; `LiveHome` and the old learner home views are deleted. The desktop top bar still
shows the old learner menu, not the design's Home, Classes, Assignments, Library, Network, More.

The public pricing page `/pricing` follows, rebuilt from Edwin's Dec 2026 reference (a02a2f6 API, 31e9232 seed and
app). `GET /api/v1/site/pricing/` needs no sign-in: the page's words (hero, value points, the study passes heading,
the "Also on Maple" cards and the questions about paying) are stored as site content `pricing` with the hero photo
cut from the reference as a site image, and each learner pass is priced from the plans on sale (`access_plans`), so
the page never shows a price Maple doesn't charge. The free card comes first; Monthly, Term (save 10%) and Annual
(save 20%) prices come from the billing rules. Every pass button starts a free account. "See school plans" shows
only once a real build serves `/schools`. The old pricing info page, its plan cards and its sample are deleted.
The free card says "2 live classes a week" (the reference's "1 live class a month" predates the weekly rule).

The public About page `/about` follows, rebuilt from Edwin's Dec 2026 reference (501837c). `GET /api/v1/site/about/`
needs no sign-in: the page's words (the hero, Our Mission, Our Vision, Our Values, the reach panel, Why Maple, the
partners strip and the join banner) are stored as site content `about`, with the hero photo, the globe and the partner
logos cut from the reference as site images. Its figures (learners, schools, books and resources, countries and
certified teachers) are counted from the database when asked (`SiteFigures`, which now counts books and resources the
way the sign-in panel does); the reference's "98% Learner satisfaction" is left out because Maple keeps no record of
it. Start Free Trial and Get Started Today open `/sign-up` and Contact Sales opens `/help`; "View Our Global Reach" and
"Our Partners" are left out because neither page is built, and the API drops any button that isn't a Maple page. Why
Maple says "even on low data" rather than the reference's "even offline (premium)", since offline learning isn't
built. The partners (UNEB, NCDC, Cambridge, Google for Education) are only in the design database's sample: a real
build shows the strip only once Maple stores its partners. Until Maple stores its page at all, a real build shows the
built-in About (Maple's own words, no figures, partners, reach or photo). The page lines up with the top bar's logo and
last button at every width (`navInsets` in `HomeNav`). The old About info page and its sample are deleted; For
Teachers, Terms and Privacy keep the info page.

The public For Teachers page `/teachers` follows, rebuilt from Edwin's Dec 2026 reference (10f0fd4).
`GET /api/v1/site/teachers/` needs no sign-in: the page's words (the hero and its highlights, the feature strip, Why
teach on Maple, How to get started and the join banner) are stored as site content `teachers`, with the hero photo cut
from the reference as a site image. A teacher's words and photo show only when Maple stores them; the reference's Mr.
Patrick M. is only in the design database's sample. The reference's "Teacher Earnings UGX 1,240,000, +32% this month"
card is left out because Maple keeps no public record of a teacher's earnings, and "Watch How It Works (2 min)" is left
out because there is no such video. Apply to Teach and Apply to Teach Today open the teacher application
`/teachers/apply` (a60631c; they opened `/sign-up` before), and the API drops any button that isn't a Maple page. The reference's purple step badge uses Maple's navy, and the hero's main button uses
Maple's gold. Until Maple stores its page, a real build shows the built-in For Teachers page: what a teacher account
does today (lesson studio, live classes, markbook), with no teacher's words, earnings, video or photo. The page lines up
with the top bar's logo and last button at every width (`navInsets`). The old For Teachers info page and its sample are
deleted; Terms and Privacy keep the info page.

The teacher application `/teachers/apply` follows, built from Edwin's Dec 2026 references 28–32 (9abbc8e API, a60631c
app). `GET/PUT /api/v1/teacher-application/` keeps a teacher account's answers as they go; documents (PDF, JPG or PNG
up to 10 MB) open through signed links; `POST submit/` sends it only when nothing is missing and the teacher confirms
it and accepts Maple's Terms of Service and Privacy Policy. The five steps follow the references: personal details,
teaching profile, qualifications, verification and review, with the Why teach on Maple panel on the first step and the
steps panel after it. A visitor is asked to create a teacher account or sign in first. The reference's video
introduction is left out, its Teacher Terms and Community Guidelines links become Maple's Terms of Service and Privacy
Policy (the only policy pages Maple has), and "What happens next" promises no review time. Documents and the photo are
uploaded on the web; the phone apps say so. Maple Command's Verification Queue (`/command/trust-queue`) lists
applications waiting, approved and declined, and approves one (which verifies the teacher) or declines it with a reason
the teacher sees on the form and on `/teach/verification`; the teacher is told in their inbox either way. Checked on a
real build against the design database: save and reload, submit, decline with a reason, resubmit and approve.

The queue (`/command/trust-queue`) now draws the design's Trust, Safety & Teacher Verification Queue on those
applications rather than a generic list: counts of all, waiting, approved and declined applications with each one's
share; tabs; a search by name, email, country or subject; a table with each teacher's photo, flag, subjects and levels,
the documents they sent (government ID and academic certificate needed, teaching license optional), status and when
they sent it; and the applicant panel with the application checklist, bio, details, documents by kind, qualifications,
subjects and history, and Approve & Verify or Decline with a reason the teacher will read (up to 500 characters). On a
phone the cards open the review and Back returns to the list. The design's AI checks, quality scores, safeguarding
screening, trends and export are left out, as Maple keeps no record of them; the account and school checks by ID stay
below the queue. `e2e/real/teacher-onboarding.spec.ts` runs the whole journey on the real build: a new teacher applies,
the queue declines it on a desk, the teacher sends it again, and the queue approves it on a phone.

The public past paper page `/past-papers/[board]/[subject]/[year]` follows (db018a7 API and seed, 18d81e0 app).
`GET /api/v1/site/past-papers/{board}/{subject}/{year}/` needs no sign-in and serves one published paper
(`past_papers`, migration 00041): its facts, its crest as a site image (or its flag), and Question 1 with its figure,
the figure's words for screen readers, the numbers that earn marks, the worked solution and the hint; the rest of
a paper needs an account and isn't served. Site content `past-papers` holds the line under the title, the hero
photo and what an account adds. Question 1 is marked on the page. The old sample-only screen is gone. Six sample
papers are seeded (UCE, PLE, UACE, KCSE, WAEC, IGCSE Mathematics).
Polished to the Dec 2026 reference (ca21341 API, e06033a app): the reference has no sidebar and no video lessons,
so the API no longer serves boards and subjects (nor a board label) and the page drops both. The page is drawn at
true sizes with TypeScale, Radii and the shared Button and Tap (no RefScale): breadcrumb, hero with crest and the
calculator photo, paper tabs with Download PDF and Share, question numbers with the timer, Question 1 beside the
formula sheet, calculator and hint, the Question Navigation legend, and a side column with what an account adds and
the paper's facts. From 1280 wide the side column and the bar's search box show; between 1024 and 1280 the account
card and facts sit side by side under the paper; phones fold the tools and the hint. The hero, crest and figure
pictures are crops of the reference.

The public For Schools page `/schools` follows (ed6dc4f API, seed and app), built to Edwin's Dec 2026 reference.
`GET /api/v1/site/schools/` needs no sign-in. Site content `schools` holds the page's words: the hero and its
promises, the six features, the calculator's words, the preview heading and the 15-minute setup steps, with the hero
photo as a site image. The calculator prices each school plan on sale (`access_plans`, payer `school`) per learner a
month for the number of students typed. The curriculum preview reads each open country's curricula: per education
level, the class and subject with the most topics, up to 8 topics in order, each with its objectives from the
track's active version. The design database stores two NCDC samples (P7 and S1 Mathematics). The reference's
invented figures, school logos and returns are left out; a demo link shows only when it opens a
Maple page (none is stored yet). Start 15-Minute Setup opens sign-up with School chosen (`/sign-up?role=school`).
From 1280 wide the calculator sits beside the hero, the six features share one row and the setup card sits beside
the preview; from 1024 the features go three to a row and the calculator and setup pair up above the preview;
phones stack everything. The old schools sections, ROI calculator and curriculum preview are deleted, and the
pricing page's "See school plans" now shows.

7269a70 matches it to the reference on database data. The Real Results card works its four figures out from open
schools' own records (rise in marks this year from marked tests, learners handing in work this month, marked work
passed, attendance this term from registers) and names the learners and schools behind them; the design database
stores a 72-learner cohort at the four network sample schools so it has records to read. A Trusted by Schools strip
lists the curriculum boards with topics and the verified, published School Network schools (most learners first,
at most 8). Every word on the page, including its title, description and photo label, is stored content. At 1920
wide each card sits within 3px of the reference (the shared top bar is 13px taller); the hero photo and the note are
crops of the reference, and the note shows only where there is wall beside the photo. Left different on purpose:
the results card is wider and taller (13px label floor and its basis line), Maple blue replaces purple, the
calculator has no curriculum or subject pickers, the preview shows only NCDC, and Resources, View Full Template,
Download Sample and Book a Demo stay hidden until they open something real.

The shared public top bar (`HomeNav`) no longer runs its links into its buttons. It measures its free room and
each link and shows the links that fit, in order; the rest go under a "More" menu (`NavMore`) that lists them under
it and marks the page's section. Below 1280 the bar tightens its margins and shows the language button as its globe,
so 1024 shows Home, Subjects and Live Classes beside More; from 1280 the references' spacing stays. `fullWidth` is
gone: every page fits its links the same way. Checked in a real export at 1024, 1100, 1200, 1280 and 1536.

c15e7b1 replaces that with one public bar, the homepage's, on every public page (Edwin, 2 Dec): logo, Home,
Subjects, Live Classes, Curriculums, For Schools, For Teachers, Pricing and About, the search icon, English, Sign in
and Get started, with the page's own section underlined. From 1200 wide it is drawn at the reference's sizes and
scaled to the window as the homepage is; below that every page shows the phone bar (logo, Sign in, Get started and a
tinted menu button holding the same links), with Sign in moving into the menu under 390 wide. Pages no longer pick
their own links, a taller bar or a search box; `PhoneBar`, `NavMore` and the fitting code are deleted. Sign-in and
sign-up keep their own simpler bar, and the learner's desktop top bar is unchanged.

Every signed-in phone page, for every role, now has one top bar drawn by the app shell (Edwin's Dec 2026 phone
reference): a menu button that opens the full menu drawer, the logo (its name from 470 wide), search, messages and
notifications with red unread counts (9+ past nine), and the language globe, all plain icons with no frame (Edwin,
2 Dec), then the profile
circle with a chevron that opens the account and mode menu. Search opens the learner catalogue for learners and
Explore for other roles. The bottom tab bars stay. The live classroom, the host console and Focus Reading Mode stay
full screen with no bar. The page under the bar gets no top inset of its own, so no page needs to handle the notch.
The per-page phone bars (learner, teacher, parent, school and Command) are deleted. Checked in a real export at 390
and 320 wide for a learner, teacher, parent and Maple staff.

The weekly live-class rule (db485de API, 581485c app): after the free month, a learner whose own plan and whose
schools' plans have no live classes (none, or Basic) joins two live classes a week, Monday to Sunday in Kampala,
school class sessions and open classes counted together (`access_live_joins`, migration 00040). Joining the same
class again in the week uses nothing more; a third is refused with `live_limit` and the app shows the API's message
(choose a pass, or join again from Monday). The free month, or a Pro or Premium plan of the learner's own or of a
school they're in a class at, opens every live class. Bootcamps and tutoring are paid for apart and are not counted.

The learner's Explore & Learn page (ffc2b24 API, e02a85d app) is the design drawn from Maple's catalogue, the
learner's set-up country (which picks their curriculum: UNEB, KCSE or WAEC), their marked subjects (the weakest
fill Just for You) and their classes' booked live sessions (Upcoming, joining the real room). Ratings show only once
someone has reviewed an offering. Learner counts, course sizes, progress and Resume, teachers' picks, new this week,
daily goals, class reminders, watching counts, shorts and practice have no record yet and are hidden. Each catalogue
item now says whether it has a course page (`has_page`); learner and public Explore cards open only those, so no card
leads to Subject not found. The generic `LiveExplore` screen is deleted. Checked in a real export at 375, 320 and
1440 wide as a learner.

The learner's lesson page (f3110d5) is the design drawn from a class lesson (its title, class and topic) and its
recordings: the video opens the newest recording, or joins the lesson's booked live class, or says there is no
recording yet; with no lesson named it opens the learner's most recent one. Recordings open in the browser, since
Maple doesn't host video yet. Chapters, the transcript, video qualities and the quick check have no record and are
hidden; the sample's chapters no longer say they were made by AI. The generic `LiveLessonDetail` screen is deleted.
The player was then given a proper look (a7deb50): a dark navy screen with a round play button that says what it
does, in the narrow page column on desktop. Checked in a real export at 390, 320 and 1440 wide as a learner.
It then took Edwin's improved lesson design (d50fec4): back to videos with a subject › topic breadcrumb, the
subject's icon by the title, the kind of lesson, its length, its class level and the topic it is part of, Share, a
navy title-card video with a gold rule, Lesson Details (the topic's competencies as its learning objectives; subject,
topic, level, duration, last updated), a Notes tab from the teacher's lesson notes, and Continue Learning with the
class's next lesson, in two columns on desktop and stacked on phones. Progress, chapters, the transcript, the quick
check, Save, a summary, the strand, Resources and the poster's teacher photo have no record yet and stay hidden in
real builds. Topic competencies and lesson notes are typed in the contract. Checked in a real export at 390 and 1440
(lesson 13 with a topic and recording, lesson 6 with a live class, and a teacher's note added then removed).

The learner's Video Lessons page (c46bc77) is the design drawn from `GET /api/v1/learner/video-lessons/`: the
recorded lessons (not drafts) of the learner's classes, each with its class's subject and level, its curriculum
topic ("More lessons" without one), its number among its class's recordings and its recordings' length, opening on
the subject with the newest lesson. A lesson the learner attended counts as completed, so the progress ring, the
Completed tab, the status chips and the topic's learning path come from attendance. Lesson order keeps each class
level together. Views, ratings, uploaders, watch progress (so Continue Watching), Watch Later, downloads, My Subjects
and the topic quiz have no record and stay hidden in real builds; the hero picture is site content
'video-lessons'. The design database puts the sample's 18 lessons in the design learner's subject classes, the newest
20 days ago (clear of the home's streak). The generic `LiveVideoLessons` screen is deleted. Checked in a real export
at 1440 and 390 wide as a learner (Mathematics at two class levels, opening a card on its lesson page).

A library item's page (691579e) is the book reader's design drawn from `GET /api/v1/library/items/{id}/` and the
learner's own `GET /api/v1/library/items/{id}/progress/`: the head with the item's cover (site content, or its
kind's icon when it has none), title, subject and level, format, who uploaded it, the learner's reading progress and
when they last opened it, and Mark as Completed; the page opens the item's file or link, says where it opens, and
records the visit keeping the learner's place; the side panel shows what the item is about and up to four other
items in its subject. Maple keeps items as a file or a link, not written pages, so chapters, page turns, highlights,
notes, bookmarks, read aloud, focus mode, quizzes, the reading tools, My Books, offline copies and the sample's
figures stay out of real builds. A missing book shows "We couldn't find that book". The design database gives the
library's Our Environment the sample's cover and description and the design learner's place in it (38 of 56 pages,
page 12). The generic `LiveLibraryItem` screen is deleted. Checked in a real export at 1440 and 375 wide as a
learner (Our Environment; Our Changing Earth with no file or link; a missing id; Mark as Completed; opening the link).

Since 2026-12-03 Maple holds library books itself (a PDF the person who added the item uploads, served by a short-lived
signed link; docs/offline-learning.md step 0), and the reader draws such a book inside Maple instead of opening the
file. The center card is the book's own pages: Back to Library, "page N of M" with previous and next, and zoom in
and out; Book Contents is the PDF's own outline (units and chapters, the one being read marked), shown only when the
file has one; it opens where the learner left off, and each page turn records the page and how far through the book
it is (the furthest is kept), so the head's Reading Progress grows as they read. An item that is only a web address
still opens from the button. Checked in a real export at desktop and 375 wide as the design learner on a 12-page test
book with an outline: resume on its saved page, a chapter from the contents, next page, zoom.

Since aca507a the reader follows the new reader designs on desktop, iPhone and Android, and the phones draw the book
inside Maple too: pages are drawn with pdf.js in an Expo DOM component (react-native-webview on iOS, Expo's DOM webview
on Android, pdf.js's legacy build for Android's WebView), so the phones no longer send a book out to a PDF viewer.
Desktop has the breadcrumb, the navy bar (Back to Library, title, "Page N of M", zoom, bookmark, full page), a numbered
table of contents with the learner's progress, and My Notes; a phone has Content, Contents and Notes segments, a page
track with the percentage and a bottom toolbar. Notes are real: a learner adds, edits and deletes a note on a page and
keeps it on every device (library_notes, migration 00043, only ever their own). On a phone the book fills the screen
while it is read (e949698): the app's bars step aside and come back when the learner leaves it, and a page opened on
top gives the status bar back (c0fb00b). Links, videos and items with no file keep their open card. Highlights, read
aloud, focus mode, quizzes, offline download, cloud sync and Premium labels have no record yet and stay out.

Exam Practice (`/learn/paper`, 70d6913) is the exam simulator's design drawn from a practice paper:
`GET /api/v1/learner/practice-papers/` lists the published papers (newest year first) and
`GET /api/v1/learner/practice-papers/{id}/` gives one with its questions, to anyone signed in. Practice papers are new
(practice_papers and practice_questions, migration 00044): the objective section of a past paper, its time allowed,
and each question's text, figure and figure label, options, the right one, the worked steps, the marking scheme, the
related topic and its learning domain. The page opens the paper its address names (`?id=`), else the newest, and draws
the design's crumbs and title, the countdown from the paper's minutes, the section, the question navigator, options
chosen and checked, the explanation, scheme and topic, progress and Submit Section. An answer is marked only when
the learner presses Check Answer, and a checked answer is final; the explanation and marking scheme stay shut until
then, in every subject (471c997). On a phone See the Worked Solution appears after the check and expands the steps in
place. Maple keeps no teacher walkthrough videos, so the walkthrough and the teacher stay out. Attempts are kept in the
learner's practice record (471c997), but a new sitting starts on question 1. Only the objective section is stored, so the sample's Sections B and C have no record. With no papers the page
says "No practice papers yet" and offers the Library (e063128). The design database stores the sample's 40-question UCE
Mathematics 2023 Paper 1, read from the sample's own crumbs and clock, with its figure as a site image. Checked in a
real export at 1536 and 375 wide as the design learner (marking an answer, question 14's figure, the worked-solution
pop-up), and on the iOS simulator and Android emulator, where the pop-up clears the notch.

Past Papers (`/learn/past-papers`, e063128, 471c997) is the past papers design drawn from the same practice papers
(`GET /api/v1/learner/practice-papers/`, newest year first). Each paper says whether this learner saved it.

A desktop gets:
- The Library side menu (All Resources, Textbooks & eBooks, which opens the Library filtered to e-books, Past Papers lit,
  and Practice & Quizzes), and the Library > Past Papers crumbs.
- The navy Exam Resources banner with its three features and the past paper art.
- The mode switcher, and My Saved Papers with its count.
- Chips for the exams Maple has papers for (PLE reads Primary (PLE)).
- Search by subject, year or paper, with Subject, Year, Paper and Board menus and Reset.
- The table: each subject's icon, then board, year, paper, duration and marks, Start Practice (which opens the paper in
  the exam simulator) and a bookmark.
- Beside the list: Your Past Papers (Saved Papers narrows the list; Practice History lists every attempt in a pop-up),
  Recent Practice (the latest two, with score, state and time, each opening its paper), Your Progress (the average of
  the last five submitted papers, with a bar) and a Study Tip until it is closed.

A phone gets the banner with boxed features, My Saved Papers, the chips, search with a filter button, and a card per
paper: subject icon, bookmark, board and year badges, then Paper, Time and Marks labelled, and Start Practice. After the
cards come Explore More (By Subject, By Year and By Paper, each opening that filter) and the same record cards.

Marks are the question count, as each practice question is one mark. The record comes from migration 00045
(practice_paper_saves, practice_attempts):
- `PUT` and `DELETE /api/v1/learner/practice-papers/{id}/save/`
- `POST /api/v1/learner/practice-papers/{id}/attempts/`: the server marks it against its own answers, keeps one
  unfinished attempt per paper and caps attempts per hour.
- `GET /api/v1/learner/practice-record/`

Recent Practice and Your Progress wait for a first attempt. Mark Schemes and Revision Notes have no page, so the side
menu leaves them out. Downloads, Downloaded (Offline) and Go Premium wait for Secure Offline Learning, and the row's "…"
menu would hold nothing else. With no papers the page says "No past papers yet" and offers the Library.

Checked in a real export at 1536 and 375 wide as the design learner:
- Saving a paper.
- Check Answer before the solution opens, and the phone's in-place worked solution.
- Submitting.
- The record afterwards (1 session, Completed, last 1).
- No page errors.

The Android emulator was overloaded and did not load the app, and the iOS simulator is signed in to another account, so
neither was rechecked.

The Offline page is dropped (Edwin, 2026-12-03). Its design was lessons and papers downloaded encrypted to the
phone, the storage they use, and work waiting to sync, and Maple has no record of any of these. Offline use belongs in
the library, if it comes: saving an uploaded book or paper on the phone (the native apps; external links can't be
kept), shown as a Downloaded shelf, not a page of its own. Homework queued to sync stays out (submit-once and
conflicts). The route, its menu item, the sample's "Offline · 3 to sync" strip and their sample data are gone from
every build (93b8947 first stopped real builds serving it; the generic `LiveOffline` screen went then).
The same day Edwin asked for Maple Secure Offline Learning instead: encrypted, Premium-only, 7-day licenses renewed
by hand. Its audit, plan and decisions are in `docs/offline-learning.md`; the Offline Content Center will be reached
from the Library, not the More menu.

| # | Route | Portal | Today | Status |
|---|---|---|---|---|
| 1 | `/[handle]` | Public & shared | Not served (Page not found) | Wired (38590c9) |
| 2 | `/claim-child` | Public & shared | Not served (Page not found) | Wired (5b725fb) |
| 3 | `/classroom/[slug]` | Public & shared | Not served (Page not found) | Waiting: video on Jitsi/BBB (Edwin, 2026-12-01), once hosted; classes open the meeting room until then |
| 4 | `/consent` | Public & shared | Not served (Page not found) | Waiting: consent policy and legal text, T-44/D5 (Edwin, 2026-12-01: hold; under-18s join by school or a parent's claim code) |
| 5 | `/copilot` | Public & shared | Generic screen on the API (not the design) | Not built: students never use AI (Edwin, 2026-12-01); page and links removed |
| 6 | `/counseling/[session]` | Public & shared | Not served (Page not found) | Waiting: video on Jitsi/BBB, once hosted |
| 7 | `/courses/[slug]` | Public & shared | Not served (Page not found) | Wired (032be1a) |
| 8 | `/design-system` | Public & shared | Not served (Page not found) | Not for real builds: a developer page |
| 9 | `/digest` | Public & shared | Not served (Page not found) | Waiting: a WhatsApp/SMS sender |
| 10 | `/event` | Public & shared | Not served (Page not found) | Covered by `/live/[slug]`: an older draft of the same live event page with no slug, so it can't show one event; only sample builds and the held Shorts player link to it |
| 11 | `/get-started` | Public & shared | Not served (Page not found) | Wired (41b17a5) |
| 12 | `/guardian-consent` | Public & shared | Not served (Page not found) | Waiting: as `/consent`, plus an SMS/WhatsApp sender |
| 13 | `/help` | Public & shared | Not served (Page not found) | Wired (d24fc57) |
| 14 | `/live/[slug]` | Public & shared | Not served (Page not found) | Wired (f542319) |
| 15 | `/p/digest/[token]` | Public & shared | Not served (Page not found) | Waiting: a WhatsApp/SMS sender |
| 16 | `/past-papers/[board]/[subject]/[year]` | Public & shared | Wired to the API (db018a7, 18d81e0); polished to the Dec 2026 reference (ca21341, e06033a) | Done |
| 17 | `/pay` | Public & shared | Not served (Page not found) | Waiting: a mobile-money provider |
| 18 | `/pay/[token]` | Public & shared | Not served (Page not found) | Waiting: a mobile-money provider |
| 19 | `/qr-login` | Public & shared | Not served (Page not found) | Waiting: QR-badge sign-in (camera and child-account policy) |
| 20 | `/qr-sign-in` | Public & shared | Not served (Page not found) | Waiting: QR-badge sign-in (camera and child-account policy) |
| 21 | `/schools` | Public & shared | Wired to the API (ed6dc4f), matched to the reference (7269a70) | Done |
| 22 | `/schools/pricing` | Public & shared | Not served (Page not found) | Waiting: a mobile-money provider |
| 23 | `/shorts` | Public & shared | Not served (Page not found) | Waiting: short-video hosting |
| 24 | `/universities` | Public & shared | Not served (Page not found) | Waiting: the higher-education directory (D3) |
| 25 | `/universities/[slug]` | Public & shared | Not served (Page not found) | Waiting: the higher-education directory (D3) |
| 26 | `/verify` | Public & shared | Not served (Page not found) | To wire |
| 27 | `/learn/account` | Learner | Generic screen on the API (not the design) | Wired (36b9dd9) |
| 28 | `/learn/billing` | Learner | Not served (Page not found) | Waiting: a mobile-money provider |
| 29 | `/learn/careers` | Learner | Generic screen on the API (not the design) | Wired (460241d) |
| 30 | `/learn/course` | Learner | Generic screen on the API (not the design) | Wired (b2b80b3) |
| 31 | `/learn/explore` | Learner | Design on the API | Wired (e02a85d) |
| 32 | `/learn/lesson` | Learner | Design on the API | Wired (f3110d5, improved design d50fec4) |
| 33 | `/learn/lessons` | Learner | Design on the API | Wired (c46bc77) |
| 34 | `/learn/library/[id]` | Learner | Design on the API | Wired (691579e; reader aca507a, e949698) |
| 35 | `/learn/live-room` | Learner | Not served (Page not found) | Waiting: video on Jitsi/BBB, once hosted |
| 36 | `/learn/offline` | Learner | Removed (no route) | Replaced by Secure Offline Learning (docs/offline-learning.md): an Offline Content Center reached from the Library, Premium only |
| 37 | `/learn/paper` | Learner | Design on the API | Wired (70d6913) |
| 38 | `/learn/passport` | Learner | Generic screen on the API (not the design) | To wire |
| 39 | `/learn/past-papers` | Learner | Design on the API | Wired (e063128); saved papers, record and side menu (471c997) |
| 40 | `/learn/plan` | Learner | Generic screen on the API (not the design) | To wire |
| 41 | `/learn/progress` | Learner | Generic screen on the API (not the design) | To wire |
| 42 | `/learn/projects` | Learner | Generic screen on the API (not the design) | To wire |
| 43 | `/learn/shorts` | Learner | Generic screen on the API (not the design) | Waiting: short-video hosting |
| 44 | `/learn/squads` | Learner | Generic screen on the API (not the design) | To wire |
| 45 | `/learn/squads/[id]` | Learner | Generic screen on the API (not the design) | To wire |
| 46 | `/family/academics` | Parent | Generic screen on the API (not the design) | To wire |
| 47 | `/family/approvals` | Parent | Generic screen on the API (not the design) | To wire |
| 48 | `/teach/assignments/new` | Teacher | Generic screen on the API (not the design) | To wire |
| 49 | `/teach/attendance` | Teacher | Generic screen on the API (not the design) | To wire |
| 50 | `/teach/calendar` | Teacher | Generic screen on the API (not the design) | To wire |
| 51 | `/teach/class-spaces` | Teacher | Generic screen on the API (not the design) | To wire |
| 52 | `/teach/course-editor` | Teacher | Generic screen on the API (not the design) | To wire |
| 53 | `/teach/earnings` | Teacher | Generic screen on the API (not the design) | Waiting: a mobile-money provider (payouts) |
| 54 | `/teach/host` | Teacher | Generic screen on the API (not the design) | Waiting: video on Jitsi/BBB, once hosted |
| 55 | `/teach/learners` | Teacher | Generic screen on the API (not the design) | To wire |
| 56 | `/teach/library` | Teacher | Generic screen on the API (not the design) | To wire |
| 57 | `/teach/new-session` | Teacher | Generic screen on the API (not the design) | To wire |
| 58 | `/teach/shorts` | Teacher | Generic screen on the API (not the design) | Waiting: short-video hosting |
| 59 | `/teach/storefront` | Teacher | Generic screen on the API (not the design) | To wire |
| 60 | `/teach/studio` | Teacher | Generic screen on the API (not the design) | Waiting: short-video hosting |
| 61 | `/teach/verification` | Teacher | Generic screen on the API (not the design) | To wire |
| 62 | `/admin/admissions` | School | Generic screen on the API (not the design) | To wire |
| 63 | `/admin/finance/accounting` | School | Generic screen on the API (not the design) | To wire |
| 64 | `/admin/finance/chart-of-accounts` | School | Generic screen on the API (not the design) | To wire |
| 65 | `/admin/finance/journal-entries` | School | Generic screen on the API (not the design) | To wire |
| 66 | `/admin/growth` | School | Generic screen on the API (not the design) | To wire |
| 67 | `/admin/scan` | School | Generic screen on the API (not the design) | To wire |
| 68 | `/admin/school-profile` | School | Generic screen on the API (not the design) | To wire |
| 69 | `/admin/settings` | School | Generic screen on the API (not the design) | To wire |
| 70 | `/admin/subscription` | School | Generic screen on the API (not the design) | Waiting: a mobile-money provider |
| 71 | `/command/communications` | Staff | Generic screen on the API (not the design) | To wire |
| 72 | `/command/communications/announcements` | Staff | Generic screen on the API (not the design) | To wire |
| 73 | `/command/communications/broadcasts` | Staff | Generic screen on the API (not the design) | To wire |
| 74 | `/command/curricula` | Staff | Generic screen on the API (not the design) | To wire |
| 75 | `/command/finance/accounting` | Staff | Not served (Page not found) | Waiting: a mobile-money provider |
| 76 | `/command/finance/contracts` | Staff | Not served (Page not found) | Waiting: a mobile-money provider |
| 77 | `/command/finance/expenses` | Staff | Not served (Page not found) | Waiting: a mobile-money provider |
| 78 | `/command/finance/forecast` | Staff | Not served (Page not found) | Waiting: a mobile-money provider |
| 79 | `/command/finance/integrations` | Staff | Not served (Page not found) | Waiting: a mobile-money provider |
| 80 | `/command/finance/invoices` | Staff | Not served (Page not found) | Waiting: a mobile-money provider |
| 81 | `/command/finance/payouts` | Staff | Not served (Page not found) | Waiting: a mobile-money provider |
| 82 | `/command/finance/payroll` | Staff | Not served (Page not found) | Waiting: a mobile-money provider |
| 83 | `/command/finance/profitability` | Staff | Not served (Page not found) | Waiting: a mobile-money provider |
| 84 | `/command/finance/receivables` | Staff | Not served (Page not found) | Waiting: a mobile-money provider |
| 85 | `/command/finance/reports` | Staff | Not served (Page not found) | Waiting: a mobile-money provider |
| 86 | `/command/finance/revenue` | Staff | Not served (Page not found) | Waiting: a mobile-money provider |
| 87 | `/command/finance/revenue-recognition` | Staff | Not served (Page not found) | Waiting: a mobile-money provider |
| 88 | `/command/finance/settlements` | Staff | Not served (Page not found) | Waiting: a mobile-money provider |
| 89 | `/command/finance/subscriptions` | Staff | Not served (Page not found) | Waiting: a mobile-money provider |
| 90 | `/command/finance/tax` | Staff | Not served (Page not found) | Waiting: a mobile-money provider |
| 91 | `/command/finance/teacher-payables` | Staff | Not served (Page not found) | Waiting: a mobile-money provider |
| 92 | `/command/finance/transactions` | Staff | Not served (Page not found) | Waiting: a mobile-money provider |
| 93 | `/command/institutions` | Staff | Generic screen on the API (not the design) | To wire |
| 94 | `/command/ops` | Staff | Generic screen on the API (not the design) | To wire |
| 95 | `/command/overview` | Staff | Generic screen on the API (not the design) | To wire |
| 96 | `/command/security` | Staff | Generic screen on the API (not the design) | To wire |
| 97 | `/command/security/audit-logs` | Staff | Generic screen on the API (not the design) | To wire |
| 98 | `/command/security/data-requests` | Staff | Generic screen on the API (not the design) | To wire |
| 99 | `/command/security/support` | Staff | Generic screen on the API (not the design) | To wire |
| 100 | `/command/trust` | Staff | Generic screen on the API (not the design) | To wire |
| 101 | `/command/trust-queue` | Staff | Design on the API: the Teacher Verification Queue on real applications | Wired |

## 7. Route inventory

162 routes as the real-build crawl opens them (`mobile/e2e/real/routes.json`), whether a real build serves each today, and the layout it moves to. The audit's per-route scores are in [`03-page-scorecard.md`](03-page-scorecard.md).

| Target layout | Routes |
|---|---|
| Sidebar (teacher, parent, school, staff) | 79 |
| Learner top bar | 24 |
| Learner top bar or role sidebar (pages every role opens) | 18 |
| Public top bar | 21 |
| Auth | 12 |
| Focused (full screen) | 8 |

| Route | Opened by (crawl) | Real build | Target layout |
|---|---|---|---|
| `/` | learner, teacher, parent, school, Maple staff | served | Learner top bar / role sidebar |
| `/[handle]` | visitor | not served | Public (top bar) |
| `/about` | visitor | served (design on the API, 501837c) | Public (top bar) |
| `/activate` | visitor | served | Auth |
| `/admin/academics` | school | served | Sidebar |
| `/admin/accounting` | school | served | Sidebar |
| `/admin/admissions` | school | served | Sidebar |
| `/admin/attendance` | school | served | Sidebar |
| `/admin/community` | school | served | Sidebar |
| `/admin/finance/accounting` | school | served | Sidebar |
| `/admin/finance/chart-of-accounts` | school | served | Sidebar |
| `/admin/finance/fees` | school | served | Sidebar |
| `/admin/finance/journal-entries` | school | served | Sidebar |
| `/admin/finance/ledger` | school | served | Sidebar |
| `/admin/growth` | school | served | Sidebar |
| `/admin/library` | school | served | Sidebar |
| `/admin/onboarding` | school | served | Sidebar |
| `/admin/report-cards` | school | served | Sidebar |
| `/admin/rosters` | school | served | Sidebar |
| `/admin/scan` | school | served | Sidebar |
| `/admin/school-profile` | school | served | Sidebar |
| `/admin/settings` | school | served | Sidebar |
| `/admin/subscription` | school | served | Sidebar |
| `/admin/timetable` | school | served | Sidebar |
| `/checkout` | learner, parent | served | Learner top bar / role sidebar |
| `/claim-child` | visitor | not served | Auth |
| `/classroom/[slug]` | learner | not served | Focused (full screen) |
| `/command/communications` | Maple staff | served | Sidebar |
| `/command/communications/announcements` | Maple staff | served | Sidebar |
| `/command/communications/broadcasts` | Maple staff | served | Sidebar |
| `/command/curricula` | Maple staff | served | Sidebar |
| `/command/finance/accounting` | Maple staff | not served | Sidebar |
| `/command/finance/contracts` | Maple staff | not served | Sidebar |
| `/command/finance/expenses` | Maple staff | not served | Sidebar |
| `/command/finance/forecast` | Maple staff | not served | Sidebar |
| `/command/finance/integrations` | Maple staff | not served | Sidebar |
| `/command/finance/invoices` | Maple staff | not served | Sidebar |
| `/command/finance/payouts` | Maple staff | not served | Sidebar |
| `/command/finance/payroll` | Maple staff | not served | Sidebar |
| `/command/finance/profitability` | Maple staff | not served | Sidebar |
| `/command/finance/receivables` | Maple staff | not served | Sidebar |
| `/command/finance/reports` | Maple staff | not served | Sidebar |
| `/command/finance/revenue` | Maple staff | not served | Sidebar |
| `/command/finance/revenue-recognition` | Maple staff | not served | Sidebar |
| `/command/finance/settlements` | Maple staff | not served | Sidebar |
| `/command/finance/subscriptions` | Maple staff | not served | Sidebar |
| `/command/finance/tax` | Maple staff | not served | Sidebar |
| `/command/finance/teacher-payables` | Maple staff | not served | Sidebar |
| `/command/finance/transactions` | Maple staff | not served | Sidebar |
| `/command/institutions` | Maple staff | served | Sidebar |
| `/command/ops` | Maple staff | served | Sidebar |
| `/command/overview` | Maple staff | served | Sidebar |
| `/command/payouts` | Maple staff | served | Sidebar |
| `/command/revenue` | Maple staff | served | Sidebar |
| `/command/security` | Maple staff | served | Sidebar |
| `/command/security/audit-logs` | Maple staff | served | Sidebar |
| `/command/security/data-requests` | Maple staff | served | Sidebar |
| `/command/security/support` | Maple staff | served | Sidebar |
| `/command/trust` | Maple staff | served | Sidebar |
| `/command/trust-queue` | Maple staff | served | Sidebar |
| `/consent` | visitor | not served | Auth |
| `/copilot` | learner | served | Learner top bar / role sidebar |
| `/counseling/[session]` | learner | not served | Focused (full screen) |
| `/courses/[slug]` | visitor | not served | Public (top bar) |
| `/curriculum` | learner, teacher, school, Maple staff | served | Learner top bar / role sidebar |
| `/curriculums` | visitor | served | Public (top bar) |
| `/design-system` | learner | not served | Sidebar |
| `/digest` | visitor | not served | Public (top bar) |
| `/event` | visitor | not served | Public (top bar) |
| `/explore` | visitor | not served | Public (top bar) |
| `/family/academics` | parent | served | Sidebar |
| `/family/approvals` | parent | served | Sidebar |
| `/family/attendance` | parent | served | Sidebar |
| `/family/settings` | parent | served | Sidebar |
| `/fees` | learner, parent, school | served | Learner top bar / role sidebar |
| `/forgot-password` | visitor | served | Auth |
| `/get-started` | visitor | not served | Auth |
| `/guardian-consent` | visitor | not served | Auth |
| `/help` | visitor | not served | Public (top bar) |
| `/inbox` | learner, teacher, parent, school, Maple staff | served | Learner top bar / role sidebar |
| `/learn/account` | learner | served | Learner (top bar) |
| `/learn/apply` | learner | served | Learner (top bar) |
| `/learn/assignments` | learner | served | Learner (top bar) |
| `/learn/assignments/[id]` | learner | served | Learner (top bar) |
| `/learn/assignments/[id]/feedback` | learner | served | Learner (top bar) |
| `/learn/billing` | learner | not served | Learner (top bar) |
| `/learn/careers` | learner | served | Learner (top bar) |
| `/learn/course` | learner | served | Learner (top bar) |
| `/learn/explore` | learner | served | Learner (top bar) |
| `/learn/lesson` | learner | served | Focused (full screen) |
| `/learn/lessons` | learner | served | Learner (top bar) |
| `/learn/library` | learner, teacher, parent, school, Maple staff | served | Learner (top bar) |
| `/learn/library/[id]` | learner | served | Learner (top bar) |
| `/learn/library/read` | learner | served | Focused (full screen) |
| `/learn/live` | learner, teacher, parent, school, Maple staff | served | Learner (top bar) |
| `/learn/live-room` | learner | not served | Focused (full screen) |
| `/learn/paper` | learner | served | Focused (full screen) |
| `/learn/passport` | learner | served | Learner (top bar) |
| `/learn/past-papers` | learner | served | Learner (top bar) |
| `/learn/plan` | learner | served | Learner (top bar) |
| `/learn/progress` | learner | served | Learner (top bar) |
| `/learn/projects` | learner | served | Learner (top bar) |
| `/learn/schools` | learner | served | Learner (top bar) |
| `/learn/shorts` | learner | served | Learner (top bar) |
| `/learn/squads` | learner | served | Learner (top bar) |
| `/learn/squads/[id]` | learner | served | Learner (top bar) |
| `/learners/[id]` | teacher | served | Learner (top bar) |
| `/live/[slug]` | visitor | not served | Public (top bar) |
| `/marks/[id]` | teacher, school | served | Sidebar |
| `/messages` | teacher, parent, school | served | Learner top bar / role sidebar |
| `/messages/[id]` | teacher, parent, school | served | Learner top bar / role sidebar |
| `/messages/new` | teacher, parent, school | served | Learner top bar / role sidebar |
| `/more` | learner, teacher, parent, school, Maple staff | served | Learner top bar / role sidebar |
| `/network` | learner, parent | served | Learner top bar / role sidebar |
| `/network/learning` | learner | served | Learner top bar / role sidebar |
| `/network/questions/[id]` | teacher, learner | served | Learner top bar / role sidebar |
| `/network/school` | school | served | Learner top bar / role sidebar |
| `/network/schools/[slug]` | learner | served | Learner top bar / role sidebar |
| `/network/teaching` | teacher | served | Learner top bar / role sidebar |
| `/new-assignment` | teacher | served | Sidebar |
| `/past-papers/[board]/[subject]/[year]` | visitor | served | Public (top bar) |
| `/pay` | visitor | not served | Public (top bar) |
| `/plans` | learner, teacher, parent, school | served | Learner top bar / role sidebar |
| `/pricing` | visitor | served | Public (top bar) |
| `/privacy` | visitor | served | Public (top bar) |
| `/qr-login` | visitor | not served | Auth |
| `/qr-sign-in` | visitor | not served | Auth |
| `/register/[id]` | teacher, school | served | Sidebar |
| `/report-concern` | learner | served | Learner top bar / role sidebar |
| `/report/[id]` | learner, parent, teacher, school | served | Sidebar |
| `/reset-password` | visitor | served | Auth |
| `/schools` | visitor | served | Public (top bar) |
| `/schools/pricing` | visitor | not served | Public (top bar) |
| `/shorts` | visitor | not served | Public (top bar) |
| `/sign-in` | visitor | served | Auth |
| `/sign-up` | visitor | served | Auth |
| `/teach/assignments` | teacher | served | Sidebar |
| `/teach/assignments/new` | teacher | served | Sidebar |
| `/teach/attendance` | teacher | served | Sidebar |
| `/teach/attendance/[sessionId]` | teacher | served | Sidebar |
| `/teach/calendar` | teacher | served | Sidebar |
| `/teach/class-spaces` | teacher | served | Sidebar |
| `/teach/course-editor` | teacher | served | Sidebar |
| `/teach/earnings` | teacher | served | Sidebar |
| `/teach/grading` | teacher | served | Sidebar |
| `/teach/grading/[assignmentId]` | teacher | served | Sidebar |
| `/teach/host` | teacher | served | Focused (full screen) |
| `/teach/learners` | teacher | served | Sidebar |
| `/teach/library` | teacher | served | Sidebar |
| `/teach/live-host/[sessionId]` | teacher | served | Focused (full screen) |
| `/teach/new-session` | teacher | served | Sidebar |
| `/teach/shorts` | teacher | served | Sidebar |
| `/teach/storefront` | teacher | served | Sidebar |
| `/teach/studio` | teacher | served | Sidebar |
| `/teach/verification` | teacher | served | Sidebar |
| `/teachers` | visitor | served (design on the API, 10f0fd4) | Public (top bar) |
| `/teachers/apply` | visitor, teacher | served (design on the API, a60631c) | Public (top bar) |
| `/terms` | visitor | served | Public (top bar) |
| `/universities` | visitor | not served | Public (top bar) |
| `/universities/[slug]` | visitor | not served | Public (top bar) |
| `/verify` | visitor | not served | Auth |
| `/welcome` | visitor | not served | Public (top bar) |
