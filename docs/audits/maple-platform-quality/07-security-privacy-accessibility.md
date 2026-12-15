# 07 · Security, privacy, safeguarding and accessibility

**Sources:**
- [`specialist/04g-logic-permissions.md`](specialist/04g-logic-permissions.md) (Agent 7);
- [`specialist/04f-staff-and-public-controls.md`](specialist/04f-staff-and-public-controls.md) (Agent 6);
- [`specialist/04d-parent-controls.md`](specialist/04d-parent-controls.md) (Agent 4);
- [`specialist/07-accessibility-responsive.md`](specialist/07-accessibility-responsive.md) (Agent 9);
- [`specialist/08-cross-platform.md`](specialist/08-cross-platform.md) (Agent 10);
- `approvals/01`, `03`, `04`, `06`, `07`, `09`;
- my re-tests: `evidence/principal-verification/isolation-probes.txt`, `api-retests.txt`, `code-retests.txt`.

## 1. Combined safeguarding verdict

**Verdict: Maple is not safe to open to children, and must not be released to schools or families until the five server-side controls in §1.3 exist and are tested.**

This is a children's education platform. Three things are true today.

- **An unvetted adult can reach children.**
  - Anyone can create a "teacher" or "school" account in one form, with no verification and without even activating the email (SP-004, SP-015).
  - Any signed-in account, including those, gets the live room link of a children's open class: `join` checks nothing (LP-008).
  - A self-registered "school" can make a real child an *active* member of itself with no consent from the child or family, then bill the family (LP-004).
- **The child-protection promises are only on screen.**
  - A 14-year-old is told "a parent also needs to confirm your account". No age is stored anywhere, no parent is asked, and the account works at once (SP-003).
  - "Report a concern" is "Coming soon" (V1-001).
  - Staff have no screen to moderate anything, and are not told when something is reported (SP-002).
  - Children's comments can never be approved, while adults' comments reach children unmoderated (LP-007).
  - The Terms and Privacy Policy that sign-up says you agree to don't exist (RT-003).
- **Children's information goes where it shouldn't.**
  - A teacher's private written feedback to one child is returned to every classmate by the API (LP-005). No screen shows it today; any client can read it.
  - Parents receive the meeting link of every class their children are in. Whether parents may watch is a policy Edwin hasn't decided (LP-008, parent half; PC-012).

**What is strong.** The server-side foundations are better than the screens:
- level isolation (a learner sees only their level's posts; a guessed URL returns 404);
- learners can't message adults directly;
- parents can write only to their own children's teachers and leaders;
- teachers post only where they teach;
- unverified schools can't publish publicly;
- moderation is scoped (teachers can't; heads see only their schools; Maple sees all);
- tenant isolation and IDOR scoping held in every probe (§2).

### 1.1 The safeguarding items, one by one

| ID | Final sev | Finding | Verified how | Decision or fix |
|---|---|---|---|---|
| **LP-008** (+PC-012) | **P0** (open classes); parent links = decision | `POST /open-classes/{id}/join/` returns the meeting link to any signed-in account, with no role, enrolment or verification check. `/live-sessions/` returns `meeting_link` to parents for every child's class | Agent 7 called `join` as a parent and as a self-registered teacher and school. Principal: parent sees 10 sessions with 10 links (`meet.google.com`, `live.maple.school`); the `join` handler has no check (`api/internal/openclasses/openclasses.go:220`) | Gate `join` to enrolled learners (and verified staff of the class). Never put the link in list responses; issue it per person, close to the start time. Edwin decides whether parents may observe, and how (a separate observer link with mic and camera off, logged) |
| **LP-004** | **P0** | A leader of *any* institution, including a self-registered unverified one, can invite an existing user by email and PATCH the membership to `active` without the user accepting | Agent 7 did it (institution 9 attached user 38). Principal: code re-read; `accept` exists but is optional | Only the invitee's `accept` may activate a membership of an existing account. For a learner under 18, the guardian accepts. Inviting requires a verified institution |
| **SP-003** | **P0** | Date of birth and class are required at learner sign-up, then dropped. The account works without a guardian. "Ask a parent to confirm" → "Coming soon" | Agent 6 created a 14-year-old account and signed in. Principal: register body has no date of birth; no "birth" column anywhere in migrations or baseline | Store the date of birth server-side. Under 18 → a `guardian_pending` state that allows only limited use until a guardian confirms through a real consent flow. Until that exists, either stop self-sign-up for under-18s (schools invite them) or show no false promise |
| **SP-004** | P1 | Anyone can self-register as a teacher or school. A never-activated "teacher" published to the teachers' professional feed; a "school" created institution 9 and became its head. Staff can't see either | Agent 6 with real accounts; lead and Principal code re-read (`selfServiceRoles`, `IsTeacher` trusts the role) | A `verified` state for teachers and institutions, set by Maple staff. Unverified accounts can't post, create schools, invite or join classes. A staff verification queue (SP-017) |
| **LP-005** (V3-001) | **P1** (was P2) | Once a learner answers, `GET /network/posts/{id}/answers/` returns every classmate's answer *and* the teacher's personal feedback and "helpful" mark | Agent 7; re-tested by the Principal ("Well explained — you named chlorophyll…" to Mary N., served to Daniel) | Return `feedback` and `helpful` only to the answer's author and the asking teacher |
| **V1-001** | P1 | "Report a concern" is "Coming soon"; the classroom and school-profile report links point to it | Lead; Principal | Ship a concern form that opens a case in the staff queue and acknowledges the reporter, or remove the links until it exists. The in-feed post report works and is the model |
| **SP-002** (+SP-016) | P1 | Staff can't moderate from the product: no queue screen, no comment moderation, no notification on a report, can't open a pending post, can't see the reporter | Agent 6; hooks exist with no screen (`useModerate`, `useModeration`) | A Command "Moderation" page on the existing API, plus comment moderation and staff notifications |
| **LP-007** (+PC-006, SP-016) | P2 | A parent's or teacher's comment is published at once and served to learners. A learner's comment is `pending` with no way to approve it | Agent 7; Principal (a parent comment on post 8 is served to the learner) | Hold adult comments on children's spaces for moderation (or justify in policy why not), and add comments to the moderation queue |
| **SP-007** (+LP-011) | P1 | A password reset doesn't end existing sessions; an old refresh token still mints new pairs | Agent 6 live; Principal code re-read | A per-user token version checked on access and refresh; revoke on reset and "sign out everywhere"; an account-level suspend |
| **SP-009** | P1 | Sign-in is limited to 10 a minute per IP, counting successes. One classroom behind a school router, or one person's typos, locks everyone out | Agent 6 live (correct passwords then got 429); Principal code re-read | Count failures only, per account plus per IP, with backoff, in a shared store |
| **RT-003** | P1 | No published Terms or Privacy Policy; sign-up says you agree to them | Agent 1; lead; Principal | Static pages now (they need no API), written by Edwin with legal advice |
| **PC-006** | → LP-007 | | | |
| **PC-012** | → LP-008 | | | |
| **SP-015** | P2 | Email verification is off by default; emailed links point to the wrong site | Agent 6 | Required in production config (fail closed) |
| **LP-009** | P2 | HTML and script are stored raw in posts, comments, feedback, remarks and messages | Agent 7 | React escapes on screen today. Sanitise on write, or guarantee escaping on every future surface (email, admin, web views) |
| **SP-019** | P3 | Sign-up reveals whether an email has an account | Agent 6 | Accept silently and email the owner |
| **LP-006** | P2 | Plans and trials are never enforced on the server | Agent 7 (code); Principal (only `main.go` imports `internal/access`) | Enforce in middleware once pricing is real |

### 1.2 Safeguarding rules: scorecard

| Rule | Result |
|---|---|
| Exact level only; a guessed URL returns 404 | Pass |
| A learner reads and answers only their level's posts | Pass |
| Others' answers hidden until you answer | Pass (mechanism) / **Fail** (feedback leak, LP-005) |
| Teachers post only where they teach | Pass |
| Only verified institutions publish publicly | Pass |
| Moderation scoped by role | Pass |
| Learners never message adults directly | Pass |
| Parents write only to their own children's teachers and leaders | Pass |
| Adults' comments to children moderated | **Fail** (LP-007) |
| Children's comments can be approved | **Fail** (LP-007 / SP-016) |
| Live-class links only to those who should join | **Fail** (LP-008) |
| Membership only with consent | **Fail** (LP-004) |
| Self-registered teachers verified before acting as teachers | **Fail** (SP-004) |
| Age known; under-18 guardian consent enforced | **Fail** (SP-003) |
| A child or adult can report a concern | **Fail** (V1-001; in-feed post report works) |
| Staff can moderate from the product | **Fail** (SP-002) |
| Privacy policy and terms published | **Fail** (RT-003) |
| Teachers and schools verified (staff queue) | **Fail** (SP-004 / SP-017) |
| **Total** | **8 pass of 18 (44 %)** |

### 1.3 Release conditions for safeguarding

Each condition needs a server-side test, and an end-to-end check on web and in at least one native app.

1. **Open-class and live-session links are issued only to enrolled learners and verified staff.** Test: self-registered teacher → 403; enrolled learner → 200; parent → 403 (or the observer link, if Edwin decides parents may observe).
2. **Memberships of existing accounts become active only on the invitee's (or guardian's) acceptance.** Test: a leader's PATCH to `active` → 403.
3. **Teachers and institutions are unverified until Maple verifies them.** Unverified accounts can't post, create schools, invite or join classes. Test per power.
4. **Date of birth is stored; under-18 accounts are `guardian_pending` until a guardian confirms.** Test: a 14-year-old's sign-up → limited account; guardian link → full.
5. **Terms and Privacy are published; "Report a concern" works or is removed; staff have a moderation screen.** Test: the crawl finds no reachable "Coming soon" on these routes; a report appears in the staff queue.

## 2. Permissions and isolation

| Test | Result |
|---|---|
| Agent 7's authorisation matrix: 88 GET paths × 10 principals (incl. self-registered accounts and signed-out) | 880 cells: allowed 474, refused 406, **0 leaks** of another person's or tenant's protected data |
| Agent 1: 40 GET + 2 POST wrong-role API calls | All refused, or limited to the caller's own records |
| Lead: 11 probes outside the matrix | All refused or own-only |
| **Principal: 25 probes outside the matrix** (other families' payments and invoices, submissions, reports, threads, statements, another school's summary as the registrar, signed-out lists) | **0 leaks** (`isolation-probes.txt`) |
| JWT attacks (`alg=none`, tampered payload, expired, wrong key, refresh-as-access) | All 401 |
| Refresh rotation; sign-out revokes the refresh token | Pass |
| Signed-out sweep of all 173 operations | Only health and two curriculum reads answer without a token |
| Client role guard | **Allow-by-default**: misses `/network/*` and the unprefixed staff pages (RT-004); forbidden pages stay mounted and fetch data (RT-006). The API holds |
| Within-tenant scope | Any staff member sees every class's marks and registers in their school; the registrar (a `teacher` user) reads all academic records. Broad by design. P3 observation |

**Verdict on "no data leaks across people and schools":**
- **Tenant isolation and IDOR scoping: confirmed, strongly.** It is the best-built part of Maple.
- **Per-person privacy: not true as stated.** LP-005 (feedback to classmates) and LP-008 (live-room links) are cross-person exposures. They were tested outside the matrix, which is why the matrix says 0.

**Security score: 39 / 100** (raw 45.4, capped by three P0s).

| Part | Score | Basis |
|---|---|---|
| Authentication and sessions | 37.5 % | Pass: JWT, rotation, sign-out revocation. Fail: reset revocation, access-token lifetime after sign-out, the per-IP limiter, optional email verification, sign-up enumeration |
| Authorisation and isolation | 80 | |
| Safeguarding rules | 44 % | |
| Privacy and compliance | 20 | No published policy; no age or consent stored; raw HTML stored |

Not done: a penetration test, a dependency or vulnerability scan (`npm audit`, `govulncheck`), and any review of production configuration. **Not verified.**

## 3. Accessibility

Benchmark: WCAG 2.2 AA. Agent 9 tested:
- 85 page-role pairs × 2 widths with axe-core 4.10.3 (170 runs);
- 7 widths for layout (1,785 probes);
- 7,288 Tab stops;
- zoom to 200 %, 400 % reflow, text spacing, forced colours, 3,139 touch targets.

**No real screen reader was used** (VoiceOver, TalkBack and NVDA weren't available to the harness). Screen-reader findings come from the accessibility tree. Android's tree was checked by Agent 10 with uiautomator; iOS's was not checked.

| Measure | Result |
|---|---|
| WCAG 2.2 A/AA criteria | **Fail 19 · Pass 13 · Not tested 23** (of 55) |
| axe | critical: 3 rules / 185 nodes; serious: 6 rules / 95 nodes; 783 contrast nodes needing a human check |
| Page titles | 170 / 170 "Maple Online School" (AX-003) |
| Landmarks and skip link | none (AX-004) |
| Selected / checked / expanded state on the web | never exposed (RNW 0.21 ignores `accessibilityState`; 0 of 5 tabs re-checked by the lead). **Correct on Android** (Agent 10) (AX-002) |
| Keyboard | No traps (pass). Links ignore Enter (LC-004); tabs ignore arrows and Space (AX-006); the focus ring is invisible on blue hero buttons (AX-007) |
| Reflow | `/curriculums` collapses one letter per line on every phone, fresh load: re-tested at 320, 375 and 390 (**AX-001, P1**). Network actions cut off at 320 (AX-010) |
| Zoom and text size | Scaled frames shrink text to 6–7 px and cancel browser zoom (AX-008); large text breaks layouts on iOS and Android (XP-003) |
| Contrast | Failing token pairs in use (sidebar email 4.10:1, placeholders 2.58:1); input borders 1.48:1 (AX-012, AX-013) |
| Status messages | Toasts not reliably announced (AX-011) |
| Touch targets | Web: 3 controls under 24 px. Native: below the 44 pt / 48 dp minimums (XP-009) |
| Reduced motion | "How it works" plays anyway (AX-017) |
| Passing | `lang`, alt text (0 missing), heading order, orientation, no traps, label purpose, password managers supported |

**Accessibility score: 40.6 / 100** (13 of 32 tested criteria pass).

Most failures come from four shared causes, so they are cheap to fix at the root:
- **RC-6:** hand-built controls that don't emit web ARIA;
- **RC-3:** no shell-level title, landmarks or skip link;
- **RC-7:** scaled canvases;
- **RC-8:** first render by JavaScript width.

The interaction kit in `10` builds these in once.

### Accessibility defects (final)

| ID | Sev | Defect |
|---|---|---|
| AX-001 | P1 | `/curriculums` one letter per line on phones |
| AX-002, 003, 004, 005, 006, 007, 008, 011, 012 | P2 | States, titles, landmarks, wrong roles, tabs keyboard, focus ring, scaled text, announcements, contrast (all shared) |
| AX-009, AX-010, AX-015 | P2 | Network frame breaks at 960–1100 px; actions cut off on phones; covered page reachable by keyboard |
| AX-013, 014, 016, 017, 018, 020, 021, 022, 023 | P3 | Borders, label-in-name, menus, motion, text spacing, forms, forced colours, targets, minor axe items |
| AX-019 | → RT-017 | Pages without an h1 |
