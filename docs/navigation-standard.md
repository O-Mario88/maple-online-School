# Navigation standard: how to reorganize Maple's menus

This is the instruction every developer and development agent follows before adding, moving, renaming, hiding or
regrouping anything in a Maple menu. It covers every portal: learner (independent and school), teacher (school and
independent tutor), parent, school administration and Maple Command.

It sits under the permanent design preservation rule in `CLAUDE.md`. Where the two seem to disagree, the approved
design wins and the change waits for Edwin's approval.

## 1. The rules that never bend

1. **The approved design decides what a menu looks like.** Labels, order, icons, groups, the phone tabs, the More
   menus, colours and spacing are design. Changing any of them needs before-and-after screenshots at phone (390 px),
   tablet (1024 px) and desktop (1440 px) widths, and Edwin's approval, before the change is built.
2. **One registry per portal.** Every surface that shows a portal's menu reads the same list. Those surfaces are the
   desktop sidebar or top bar, the tablet sidebar, the phone tabs, the More drawer and page, menu search and
   breadcrumbs. Never hand-write a second list for one screen.
3. **One owner per page.** Each route belongs to exactly one menu item. That item lights up wherever the page opens.
   Another item may list the route in `also` only when the approved design files the page under it. Record that
   exception in the portal's consistency test.
4. **Hide what cannot work.** A destination with no working page, no API or no permission is left out of real builds.
   It is not shown disabled, and it never opens a blank or sample page. The design build (`EXPO_PUBLIC_MOCK_DATA` or
   `EXPO_PUBLIC_DESIGN_DATA`) still shows the whole design.
5. **The server decides access.** The app's menu filtering only tidies the menu. Every Go handler checks the role,
   the school and the record itself. A menu that hides an item is never the protection.
   A school's finance pages follow the API's answer for that person (`sees_finances` on their membership), not their
   school role: a deputy or registrar sees them only with a finance position.
6. **Contexts are checked by the server.** A school context needs an active place at an active school, checked on
   every request. The places that count are:
   - for a teacher, a staff role at the school;
   - for a learner, an active class enrolment or an active learner place;
   - for a parent, an approved link to the child (a link waiting for consent, or revoked, does not count). The
     parent then sees the child's schools only through that child. The API also says which parent the menu is for
     (`parent_context.kind`): `school` while the chosen child learns at a school, else `independent`.

   A school context never removes a person's independent context, and an independent context never shows a school's
   records.
7. **Students never get AI tools.** No learner menu, More page or search result may lead to an AI feature. AI is for
   teachers, admins, counsellors and parents.
8. **A count that failed is not zero.** A badge whose API failed shows nothing, never 0. A health indicator whose
   source failed says "unavailable", never "healthy".

## 2. Where each portal's menu lives

| Portal | Registry | Drawn by | Consistency tests |
| --- | --- | --- | --- |
| Learner (independent and school) | `MENUS.learner` in `mobile/src/lib/navigation.ts` | `components/shell/LearnerChrome.tsx` (`PortalNav`, `TopTabs`, `NavDrawer`), the phone tab bar, `/more` | `features/learner/home/learner-nav-consistency.test.ts`, `lib/navigation.test.ts` |
| Teacher (school and independent tutor) | `MENUS.teacher` in `lib/navigation.ts` | `LearnerChrome.tsx` (shared shell), `features/teacher/frame` | `features/teacher/frame/teacher-nav-consistency.test.ts`, `lib/navigation.test.ts`, `lib/teacher-workspace.test.ts` |
| School learner's parent | `MENUS.parent` in `lib/navigation.ts`, chosen by `parentMenu('school')` (the phone bar in `features/portal/PortalFrame.tsx` is derived from it) | `PortalFrame` (`ParentSideNav`, `ParentTopBar` search, `PortalTabBar`), `components/shell/PortalScreen.tsx`, the parent home's `ParentSidebar`, `/more` | `features/parent/parent-nav-consistency.test.ts`, `lib/navigation.test.ts` |
| Independent learner's parent | `PARENT_HOME_MENU` in `lib/navigation.ts`, chosen by `parentMenu('independent')` (the design build's `mock/family.ts` draws it on the parent home) | the same places as the school parent's | `features/parent/parent-nav-consistency.test.ts` |
| School administration | `SCHOOL_NAV_ITEMS` in `features/school/navigation/school-navigation.ts` | `UnifiedSchoolSidebar`, `AdminKit` (`ADMIN_NAV = toSchoolFlatNav()`), `BooksFrame` (`toSchoolNavGroups()`), `MENUS.school` | `features/school/navigation/school-navigation.test.ts`, `features/school/kit/school-nav-consistency.test.ts` |
| Maple Command and Finance | `COMMAND_NAV_ITEMS` in `features/command/navigation/command-navigation.ts` | `UnifiedCommandSidebar`, `CommandDesk`, `FinDesk`, `MENUS.command` | `features/command/navigation/command-navigation.test.ts` |

## 3. What a menu item carries

In `lib/navigation.ts` (`NavItem`):

| Field | Meaning |
| --- | --- |
| `key` | Stable id. Never reuse or rename it: saved state, tests and analytics refer to it. |
| `label`, `short` | The design's words; `short` is the phone tab's and the top bar's. |
| `href` | The route the item opens. Unique within the portal. |
| `also` | Other routes this item owns (sub-pages, legacy paths, design-approved crumbs). |
| `sections` | The pages inside the item, its own first, switched between in one row at the top of each (`SectionTabs`). The item owns them all and stays lit on every one. No menu, More page or phone tab lists them (My Plan). |
| `group` | `'More'` puts the item in the More group, drawer and page. |
| `tab` | The phone tab's position, when the design numbers the tabs (the learner's). |
| `preview` | Shown only in the design build: the real page isn't built yet. |
| `designHref` | The design build opens this sample route instead. |
| `needs` | A teacher capability the chosen school's roles must carry (`teacherscope.Capabilities`). |
| `personalOnly` | A teacher tool for independent tutoring only (Storefront, Earnings). |
| `needsSchool` | A learner page about a school's records (school fees). It shows only to a learner with a school context. |

The school and Command registries use their own item types with `status: 'available' | 'unavailable' | 'restricted'`,
`roles`, `aliases`, `group` and `matchMode`. Unavailable items are hidden from real builds.

The active item comes from `activeKey` for the shell portals, or from `resolveActiveSchoolItem` and
`resolveActiveCommandItem`. In the shell portals the first item in menu order that claims the path wins. To give a
page to another item, move the claim; don't add a second one.

## 4. Contexts and saved menu state

| Scope | Who | Context | Table | Checked by |
| --- | --- | --- | --- | --- |
| `command` | Platform admins | — | `user_sidebar_preferences` | `authorizeSidebarScope` |
| `school` | School staff | Their school membership | `user_sidebar_preferences` | `authorizeSidebarScope` |
| `institution_teacher` | School teachers | `?institution_id=` (required) | `teacher_sidebar_preferences` (00320) | `teacherSchoolPlace`, on every read and write |
| `learner` | Learners | `?institution_id=` for a school, none for independent learning | `learner_sidebar_preferences` (00321) | `learnerContext`, on every read and write |
| `parent` | Parents (or accounts with approved children) | The chosen child, saved in the body as `child` | `parent_sidebar_preferences` (00322) | `parentAccount` and the child list, on every read and write |

- All scopes are served by `GET`/`PUT /api/v1/navigation/sidebar/{scope}/` (`api/internal/account`).
- The `institution_teacher` and `learner` scopes keep one row per context. The `parent` scope keeps one row per
  parent, holding the chosen child: the read answers with that child while they are still the parent's, else the
  first child, and a save naming a child who isn't theirs is refused with 403.
- These three scopes save against a revision. Every save sends `If-Match` with the
  revision it read (`0` before the first save). A save that lost the race answers 412 and changes nothing; the app
  then reloads the confirmed state.
- Only `collapsed` and `expanded_groups` (the menu's own groups, today `more`) can be written, plus `child` for
  parents. The parent menu has no groups, so its `expanded_groups` must be empty. Anything else is refused with 400.
- Contexts are listed by the server:
  - `GET /api/v1/teacher/workspaces/` gives a teacher's schools, with roles and capabilities, and whether they also
    teach independently. The chosen one travels in the `X-Maple-School` header.
  - `GET /api/v1/learner/workspaces/` gives a learner's independent learning (always) and their schools.
  - `GET /api/v1/parent/workspaces/` gives a parent's children (by the key the family frame uses) and each child's
    schools. A child learning on their own has none.
- The app reads contexts and saved state through `components/shell/use-teacher-menu.ts`: `usePortalMenu`,
  `useSavedMoreGroup`, `useTeacherWorkspaces` and `useLearnerWorkspaces`. A parent's chosen child is restored and
  saved by `useSavedChild` (`features/parent/frame-api.ts`), mounted once by `AppShell`. In the design build none of
  these call the API and the menu is the whole design.

## 5. How to add, move or rename a page

1. Confirm the page is in the approved design, and which portal and position it has there. If it isn't, stop and ask
   Edwin.
2. Add or change the item in that portal's registry only. Give it a new stable `key`; never reuse an old one.
3. Set the access fields (`needs`, `personalOnly`, `needsSchool`, `roles`, `status`) to match what the Go API allows.
   If the API doesn't yet serve the page for that role or context, extend the API. Never loosen the menu instead.
4. Make sure the route file exists. The consistency tests fail on links to routes that don't exist.
5. Update the portal's consistency test: new route lists, ownership, phone tabs. Write the failing test first.
6. Run the checks in section 7.
7. Retire anything the move made obsolete: the old route, helpers and stale links. Keep only the sample data the
   design build still needs.

## 6. How to reorganize a menu (regroup, reorder, change tabs)

A reorganization is a visible change, so it needs approval before it is built.

1. **Write the proposal.** It needs:
   - the current and proposed lists, side by side;
   - which pages change owner;
   - what each role and context will see.
2. **Show it.** Draw the proposal in the design build only: a branch, with no real-build changes. Take screenshots at
   phone, tablet and desktop widths for each affected role and context (for example a school learner, an independent
   learner, a school teacher and an independent tutor).
3. **Get approval.** Send the screenshots to Edwin and wait. Record his decision in `docs/design-registry.md`.
4. **Build it in the registry.**
   - Move items by changing their `group`, `tab` or order.
   - Keep every `key`.
   - If a group gains or loses a name, update the list of known groups the API accepts: `teacherSidebarGroups`,
     `learnerSidebarGroups` or `validSidebarGroups`. Add a migration only if saved data has to move.
5. **Prove parity and function.**
   - Visual parity: the design build and the real build match at the three widths.
   - Function: every item opens its page against the real Go API, with the right permissions, in every context.

## 7. Checks before a navigation change is done

- `npx tsc --noEmit`, `npx expo lint` and the Jest suite in `mobile/`. The navigation consistency tests above must
  pass.
- `gofmt -l`, `go vet ./...` and `go test -p 1 ./...` in `api/`, against a fresh scratch database
  (`MAPLE_TEST_DATABASE_URL`). Never use `maple_design`.
- After any OpenAPI change, run `npm run api:types` and commit the regenerated `schema.d.ts`.
- A browser pass on the design build (`?as=learner|teacher|parent|school|command`) and, where the change touches
  saved state or contexts, on a real build against a local API:
  - every item opens its page;
  - the right item lights up;
  - More opens and stays as saved;
  - phone tabs match the design.

## 8. Decisions already made, and open ones

**Decided:**

- Learners keep the browser top bar on desktop. Installed apps and tablets get the sidebar.
- The learner phone tabs are Home, Subjects, Classes, Library and More (the Dec 2026 learner home design).
- Past Papers is owned by Library, as the design files it under Library's crumbs.
- On the school's accounting pages, the school sidebar stays open at Accounting. They never show the Command
  sidebar.
- A school teacher's menu follows what their roles at the chosen school carry (`needs`). Storefront and Earnings show
  only in independent tutoring.
- **The teacher's Study Squads (Edwin, 24 Dec 2026: "yes").** Study Squads sits after Classes and opens
  `/teach/squads`. It needs `classes.read` and is not a phone tab; the top bar and the phone's More show it as Squads
  where its whole name does not fit. Real builds offer it since he approved the page's screens on 25 Dec 2026.
- A learner's school fees show only when they have a school context. Everything else in the learner menu is the
  same in both contexts.
- **Two parents, two menus (Edwin, 18 Dec 2026).** A school learner's parent pays the school; an independent
  learner's parent pays Maple. That is about fees and menus: a school learner's own Maple plan is also paid by their
  parent, from the parent's phone, when the school asks from School Onboarding or Rosters (Edwin, 31 Dec 2026). It adds
  nothing to either menu. Which one a parent is follows the chosen child, as the API says
  (`parent_context.kind`). Every parent page, the parent home, the phone bar, More and the top bar's search draw
  that parent's menu. Each page keeps its own approved look (the white portal sidebar, or the home's navy one).
  Until the API answers, a page shows the sidebar it was drawn with.
- The school learner's parent's menu is the approved parent sidebar: Home, Children, Academics, Messages, Calendar,
  Approvals, Fees, Library, Settings, in that order. The phone bar is Home, Academics, Messages, Calendar and More,
  and wider phones add the next menu items before More.
- The independent learner's parent's menu is the parent home's approved navy sidebar: Home, Classes, Assignments,
  Tests & Quizzes, Projects, Progress, Results, Library, Live Classes, Live Tutoring, My Teachers, Messages,
  Settings. The phone bar is Home, Classes, Assignments, Messages and More. It has no school pages (Fees,
  Calendar for attendance, Approvals). On a page the menu has no item for, the item that opens that page and tab
  lights (Tests & Quizzes on Academics' Grades tab).
- Children opens Settings on its Children tab (`/family/settings?tab=children`). Settings owns the page, so Settings
  lights there, as the approved settings page draws it.
- Lessons are live classes, tutoring included (Edwin, 21 Dec 2026). Teachers schedule them on `/teach/calendar` and run
  them on `/teach-live`; learners join and enrol on `/learn/live`. The school menu's Lessons is `/admin/lessons`,
  where the school's leaders follow how lessons are going (Edwin, 21 Dec 2026): held and missed, punctuality,
  attendance and coverage. Nobody schedules or joins a lesson there. A teacher who
  opens `/learn/live` is taken to Classes (`/teach/class-spaces`) (Edwin, 31 Dec 2026).
- Lessons (`/learn/live`) is not in the parent menu, as the design has no such item. Parents reach live classes from
  the home page's quick links.
- In the independent parent's menu, in a real build:
  - Assignments, Tests & Quizzes, Progress and Results open the chosen child's Academics on the Assignments, Grades,
    Skill Tree and Report Cards tabs (`/family/academics?tab=…`), because the learner's own pages answer only the
    learner. The design build opens the design's sample pages.
  - Projects shows only in the design build until a parent projects page exists.
  - The Assignments and Messages counts come from the parent menu's badges (the chosen child's open homework this
    term, the parent's unread messages). The design's sample 3 and 2 appear only in the design build. The school
    parent's Messages shows the same unread count.
- A parent with a school child and an independent child gets the menu of whichever child is chosen. The API checks
  the child on every request.

- **My Plan holds Progress and Career Compass** (Edwin, 1 Jan 2027: "can we move progress page under my plan and remove
  it from the main page", then "you can build them inside My plan"). One row at the top of the three pages goes from
  My Plan to Progress to Career Compass. Neither is a menu item any more: not in the top bar, the phone's More page or a
  saved menu, and nothing fills the empty places (the learner's top bar shows six pages before More). Their addresses
  are unchanged.

  | Address | Opens | The row shows | Menu item |
  | --- | --- | --- | --- |
  | `/learn/plan`, `?tab=career, subject, schedule, goals, recs` | My Plan, on that tab | My Plan | My Plan |
  | `/learn/plan?tab=progress` (old links) | Progress on its Skill Tree, in place of the old address, with any subject it named | Progress | My Plan |
  | `/learn/progress`, `?view=tree, mastery, subjects, skills, portfolio` | Progress, on that view; a wrong view opens the overview | Progress | My Plan |
  | `/learn/careers`, `?tab=…` | Career Compass, on that section | Career Compass | My Plan |
  | `/universities`, `/universities/…` | The public pages, as before | none | My Plan |

  - The two pages keep the design they had (Edwin, 1 Jan 2027: "the design for both career compass and Progress should
    not be altered. just move them inside My Plan and place them in tabs which open those pages"). Nothing is added to
    either but the row above it, and the two views Progress took over from My Plan. Career Compass's own sections, which
    hung under it in the sidebar, are the row it already had on a narrower window and on a phone.
  - The Skill Tree and Mastery & Gaps are Progress's now and no longer inside My Plan. My Plan's first tab is Overview;
    its Career Path tab keeps the learner's chosen steps.
  - Progress is free and the other two come with Premium. So for a learner without Premium, My Plan in the menu opens
    Progress (`openSections`), and the other two lead to Pricing as before.
  - Parents, teachers and schools see no change: the row is drawn only in the learner's portal, and the parent's own
    Progress item and Skill Tree tab are untouched.
- **Video Lessons holds Shorts and Recorded Live Lessons** (Edwin, 1 Jan 2027: "yes" to "three tabs in Video Lessons?").
  One row at the top of the page switches between them. Shorts is not a menu item any more, and Live Classes has no
  Recordings tab for a learner. Nothing fills the empty places.

  | Address | Opens | Menu item |
  | --- | --- | --- |
  | `/learn/lessons`, `?tab=lessons`, `?subject=` | Video Lessons, as before; a wrong tab opens it too | Video Lessons |
  | `/learn/lessons?tab=shorts`, `&short=` | Shorts; `short` plays that one | Video Lessons |
  | `/learn/lessons?tab=recordings` | Recorded Live Lessons, every week, newest first | Video Lessons |
  | `/learn/shorts`, `?short=` (old links, and what asks a learner without a plan for one) | the Shorts tab, in place of the old address | Video Lessons |
  | `/learn/live?tab=recordings` (old links), a learner | Recorded Live Lessons, in place of the old address | Video Lessons |
  | `/learn/live?tab=recordings`, a parent | Live Classes' own Recordings tab, as before | as before |
  | `/shorts`, `/teach/shorts` | as before | as before |

  - Watch Recording stays on a class that has ended, and opens that class's recording.
  - Parents keep the Recordings tab because they have no Video Lessons page.
- **The iPhone and Android phone apps have no menu (☰) button** (Edwin, 1 Jan 2027: "Remove the Duplicate Mobile
  Navigation Menu"). The bottom bar and its More page are the whole menu there, and the logo starts where the page's
  content does. Mobile web, iPads, Android tablets and desktop keep the button and its drawer.
  - `usePhoneApp()` (`lib/phone-app.ts`) decides: an iPhone, or an Android device whose shorter side is under 600 dp. It
    is never true on the web.
  - The shared top bar is `SignedInPhoneTop`. Command's Growth pages draw their own navy bar (`GrowthFrame`), under the
    same rule.
  - So every page with the phone top bar needs the bottom bar. `/universities`, outside the app shell, draws it with
    `PortalTabs`.
  - The website's own pages (`/explore`, where Search goes for everyone but learners, Help, Privacy and the others in
    `SITE_PAGES`) keep the app's two bars for someone signed in. `SignedInSite` draws them, and the website's bar stays
    for visitors and on the web. A new page that draws `HomeNav` must be added to `SITE_PAGES`; a test checks it.
  - The bar lights the page on screen, the page a deeper one sits under, or More for a page More holds (`litTab`,
    `activeKey`).
  - More lists every page the bar leaves out, by the bar that is really drawn. `phone-menu-covers.render.test.tsx` opens
    More and the bar for all six menus at nine widths and fails if a menu page can't be reached.
  - The drawer's "Go Premium" card has no twin on a phone: plans open from the free-trial strip, from a locked page and
    from More › Billing.

**Open (need a design before they're built):**

- **Paying Maple from the independent parent's menu.** The navy sidebar has no billing item, and the access API
  holds plans only for learners, teachers and schools. A parent's Billing & Subscriptions page needs a design and a
  parent payer before it joins the menu.

- **A learner context switch.** The app keeps a learner's menu state in their first school's context, else their
  independent one. Showing a choice between "School" and "Independent" learning, like the teacher's School Teacher
  and Independent Tutor cards, is a visible change to the mode switcher.
- **Unknown roles.** `portalsFor` still falls back to the learner menu for an account whose role matches nothing.
  The learner APIs refuse such accounts (403), so they see no learner data. Changing the fallback needs a design for
  what such an account sees.
- **Learner sidebar groups.** The four headed groups in the original learner proposal are unapproved. The menu stays
  a flat list with a More group.
