# The phone apps without the menu (☰) button: what was checked

Edwin, 1 January 2027: remove the ☰ button beside the logo on iPhone and Android phones; the bottom bar and More stay as
they are and hold every page. The rule is in `docs/navigation-standard.md`, section 8. Checked on a throwaway copy of the
database with test accounts.

## Every page the old menu held, and where it is now

The left-hand list was read from the real ☰ menu, opened on the phone website for each account. Each page was then
opened on Android by pressing its item, and Back was pressed. The same pages were opened on the iPhone by their address,
with one press of a More row for each kind of account.

| Account | Pages in the old menu | On the bottom bar | In More |
| --- | --- | --- | --- |
| Institutional Teacher | 18 | Home, Classes, Assignments, Messages | Study Squads, Library, Schedule, Students, Curriculum, Verification, Library review, Teach live, Attendance, Subject builder, Live host, AI studio, Shorts creator, School Network |
| Independent Tutor | 20 | Home, Classes, Assignments, Messages | Study Squads, Library, Schedule, Students, Curriculum, Storefront, Earnings, Verification, Library review, Teach live, Attendance, Subject builder, Live host, AI studio, Shorts creator, School Network |
| Institution Admin | 27 | - | Dashboard, Messages, Admissions, Rosters, Academic Structure, Timetable, Attendance, QR Scanner, Report Cards, Library, Curriculum, Lessons, Counselling, Fees & Finance, Student Ledger, Accounting Overview, Chart of Accounts, Journal Entries, Expenses, Vendors, Payroll, School Profile, School Growth, School Network, Onboarding, Subscription & Billing, Settings |
| Platform Admin | 39 | - | Home, Executive Overview, User Management, Engagement, Retention, Regions, Institutional Onboarding, Curricula, Curriculum Review, Digital Library, Revenue & Escrow, Subscriptions, Transactions, Invoices, Receivables, Settlements, Payouts, Teacher Payables, Expenses, Payroll, Contracts, General Ledger, Revenue Recognition, Tax & Compliance, Treasury, Forecasting, Financial Reports, Profitability, Integrations, System Operations, Security Dashboard, Audit Logs, Data Requests, Support Escalations, Trust Hub, Verification Queue, Messages, Announcements, Broadcasts |
| Institutional Learner | 18 | Home, Subjects, Live Classes, Library | My Plan, Video Lessons, Assignments, School Network, Explore, Exam Practice, Past Papers, Achievements, Study Squads, Projects, My Account, Billing, Fees, Curriculum |
| Independent Learner | 20 | Home, Subjects, Live Classes, Library | My Plan, Video Lessons, Assignments, School Network, National Exam Registration, Discover Schools, My Applications, Explore, Exam Practice, Past Papers, Achievements, Study Squads, Projects, My Account, Billing, Curriculum |
| Parent of a school learner | 9 | Home, Academics, Messages, Calendar | Children, Approvals, Fees, Library, Settings |
| Parent of an independent learner | 12 | Home, Classes, Assignments, Messages | Tests & Quizzes, Progress, Results, Library, Live Classes, Live Tutoring, My Teachers, Settings |

All 163 are reached. A page on the bottom bar is listed in More only where the bar can leave it out on a narrower phone.
The school's and Maple Command's More lists every page, as it did before.

## What was seen

| Check | iPhone (402 points wide) | Android phone |
| --- | --- | --- |
| No ☰, no gap, logo in line with the page | Pass | Pass |
| Bottom bar on every page that had the top bar | Pass | Pass |
| Every More row opens its page | Pass, one row pressed for each account and the rest opened by address | Pass, every row pressed |
| Going back | Pass, swipe | Pass, the phone's Back button, every row |
| Search, notifications, profile | Pass | Pass |
| A notification opens its page | Pass | Opened by address |
| Nothing opens by a swipe from the side | Pass | Pass |
| Widths 320, 360, 375, 390, 412, 430 | Not run: one iPhone size is installed | Pass |
| Larger text | Pass, the largest ordinary size and one accessibility size | Pass, 1.3 and 2 times |
| Screen reader | Names read from the page's accessibility tree; VoiceOver not run | Pass, TalkBack |

On the web, 30 pairs of pictures (a teacher and a parent, five pages each, at 390, 820 and 1440) were compared before and
after. ☰ shows in exactly the same places. 22 pairs are identical. The others differ by the teacher's library badges, a
few pixels of one picture, the parent's bar lighting Assignments, and a parent's More at 820, which listed Results, already
on the bar, and left out Tests & Quizzes; it now lists that page. An Android tablet size (800 dp) keeps ☰.

Automatic tests: `phone-menu-covers.render.test.tsx` opens More and the bar for all six menus at nine widths and fails if
a page can't be reached; `phone-top`, `signed-in-site`, `directory-frame`, `parent-nav-consistency` and `phone-app` tests
cover the rest.

## Not resolved, or not tested

- An iPad was not run. The rule that it keeps ☰ is covered by an automatic test only.
- VoiceOver, and a built app on a real phone.
- On the phone website, someone signed in still sees "Sign in" on Explore and Help. It was so before.
- Maple Command's own bar (Overview, Trust, Finance) changes to the general staff bar on More, Messages and Library. It
  was so before.
- The old menu's "Go Premium" card has no twin on a phone. Plans open from the free-trial strip, from a locked page and
  from More › Billing.

## Files

- `docs/navigation-standard.md`
- `mobile/src/app/(app)/more.tsx`
- `mobile/src/app/_layout.tsx`
- `mobile/src/components/shell/PhoneTop.tsx`
- `mobile/src/components/shell/PortalTabs.tsx` (new)
- `mobile/src/components/shell/SignedInSite.tsx` (new)
- `mobile/src/components/shell/SignedInSite.web.tsx` (new)
- `mobile/src/components/shell/TabBar.tsx`
- `mobile/src/components/shell/phone-menu-covers.render.test.tsx` (new)
- `mobile/src/components/shell/phone-top.render.test.tsx`
- `mobile/src/components/shell/signed-in-site.render.test.tsx` (new)
- `mobile/src/features/command/users-growth/GrowthFrame.tsx`
- `mobile/src/features/command/users-growth/retention.render.test.tsx`
- `mobile/src/features/parent/parent-nav-consistency.test.ts`
- `mobile/src/features/portal/PortalFrame.tsx`
- `mobile/src/features/portal/PortalParts.tsx`
- `mobile/src/features/public/HomeNav.tsx`
- `mobile/src/features/public/universities/DirectoryFrame.tsx`
- `mobile/src/features/public/universities/directory-frame.render.test.tsx`
- `mobile/src/lib/layout.ts`
- `mobile/src/lib/navigation.ts`
- `mobile/src/lib/phone-app.test.ts` (new)
- `mobile/src/lib/phone-app.ts` (new)
- `mobile/src/lib/phone-app.web.ts` (new)
- `mobile/src/lib/phone-device.ts` (new)
- `mobile/src/lib/signed-in-site.ts` (new)
