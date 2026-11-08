# Approval 2: Learner controls (Agent 2, report `04b-learner-controls.md`)

**Verdict: approved, with one added finding.** Checked by the lead on 2026-11-08 before the next agent
started. Nothing was fixed.

## What I re-checked myself, and how

| Claim | How I checked | Result |
|---|---|---|
| LC-001 "Send Inquiry" and vacancy "Apply" claim success with no API call | Read `features/learner/schools/SchoolPanels.tsx:150, :182` | **Confirmed**: `onPress={() => toast('Inquiry sent to …')}` and `toast('Application started for …')`, nothing else |
| LC-003 plan buttons pretend | Read `features/access/pricing-parts.tsx:75–77` and `lib/access/access-context.tsx:84–89` | **Confirmed**. In real builds the toast reads "Paying for a plan opens once mobile money is connected. Nothing has been charged. Everything is open again. (Sample payment.)": the second half is false for a real account. "Request a short extension" sends nothing but says it did |
| LC-006 the bell's red dot is hard-coded | Read `components/shell/LearnerChrome.tsx:103–111` | **Confirmed**: `<View style={s.bellDot} />` is always drawn |
| LC-008 library search fixed to "Primary 6" | Read `features/learner/library/useShelf.ts:12, 20` | **Confirmed**: `DEFAULT_LEVEL = 'Primary 6'` regardless of the learner's class |
| LC-004 links ignore Enter | My own Playwright run on `/` as STUDENT: focused 4 `role=link` elements without `href`, pressed Enter | **Confirmed 4/4 did nothing** (Maple home, View all, two assignment cards) |
| LC-021 own pending question looks answerable | My run on `/network/learning`, Questions tab | **Confirmed**: the learner's own "AUDIT TEST question…" shows "Answer Question", "Be the first to answer", no moderation status (`$K/verify2/learning-questions.jpg`); API says `status: pending` |
| Writes really happened (the agent's journey passes) | `GET /wallet/`, `/network/applications/`, `/network/feed/` as STUDENT | **Confirmed**: wallet 42,000 → 34,000 with one booking entry (RESCUE-000949) despite the double-click; application 1 to Greenhill `submitted`; answered post 1, joined post 2, helpful on 3 and 13, saved 12 and 13; posts 15 and 16 pending; reported post 10 hidden from the reporter |
| Writes are logged for rebuilding | `evidence/learner-controls/writes.jsonl` (30 lines), `api-before/`, `api-after/` | **Present** |
| Report format | Read the whole report | Meets the brief: coverage, 438/312 control inventory, journeys, 22 defects, unconfirmed kept separate |

`$K` is the audit kit folder named in `00-audit-brief.md`.

## Added finding

**V2-001 · P3 · Two different "Questions" counts on the learner space.** Desktop web, as STUDENT on
`/network/learning`: the menu shows **Questions 2**, the Questions tab shows **0** (same screenshot as
above). Root cause (verified, code written by the implementation agent): `lib/network/live-learning.ts`
sets the menu count to every open unanswered question (including the learner's own pending question and
classmates' questions) and the tab count to teachers' questions only. Both are labelled "Questions".
Fix: one definition (open teacher questions for this learner), excluding the learner's own posts; test
it in `live-learning.test.ts`. Platforms: desktop web confirmed; phone shows only the tab count; native
not checked.

## Notes for later agents

- The learner's wallet is now 34,000 and several network records exist (see `writes.jsonl`). Later
  agents should expect them; the database can be rebuilt with `npm run db:design` after the audit,
  with Edwin's agreement.
- Joining a live session and bootcamp enrolment were not testable (none live; no control). Agent 7
  (logic) should cover enrolment rules through the API.
