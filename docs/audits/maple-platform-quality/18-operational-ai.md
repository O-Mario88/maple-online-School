# 18 · Operational AI layer: plan for this codebase

Edwin's "Operational AI Integration Proposal" (1 December 2026) sets the boundary: **students never interact
with AI**. AI works only in an operational layer for teachers, school leaders, counselors and parents, and
it is **deterministic first, LLM second**. The LLM only puts verified numbers into words and never invents
a grade, a percentage or a risk tier. This document fits that proposal to the code as it is today and
records the order of work.

## What is already done

- Student-facing AI is gone: the Ask Maple chat, its menu entry and floating button, the plan's AI advisor,
  the lesson's AI study buddy and the consent sample's AI toggle (435a813). Tracker §8 marks `/copilot`
  as never built.

## How the proposal maps onto this repo

| Proposal | Here, today | Plan |
|---|---|---|
| Go core API | Go API (`api/`, chi, sqlc, goose) | The operational endpoints live in `internal/ops` under `/api/v1/ops/*`. |
| PostgreSQL `ops` schema | One Postgres database | A separate `ops` schema (migration 00031) holds the four tables from step 1. |
| Python analytics service | None | **Phase 1 computes in Go and SQL.** The proposal allows "SQL/Python" for the maths; the scoring is a pure, tested Go function over SQL-gathered metrics. The Python worker arrives with the LLM gateway (phase 3), when hosting (T-13) is chosen. |
| Redis Streams event bus | No Redis | **Phase 1 runs a nightly sweep** (`cmd/ops-sweep`) instead of events. Phase 2 adds the Go event publisher (`quiz.graded`, `attendance.marked`, `assignment.missed`, `term.closed`) once Redis is hosted. |
| Next.js web | Expo (web, iOS and Android from one codebase) | Operational screens go in the teacher and admin route groups. No student route imports them, and a guard test checks this when the screens arrive. |
| Read-only DB role for Python | n/a | Added with the Python service. |

## Phases

1. **Now: the boundary and Module A (struggling-student detection), with no LLM.**
   - The `ops` schema: `student_risk_snapshots`, `recommendations`, `intelligence_reports` and
     `ai_usage_ledger`.
   - `/api/v1/ops/*`: every request with a student token gets 403, unknown paths included. Each answer is
     limited to the viewer's own schools (the tenant), and teachers see only learners in their classes.
   - Risk score 0–100 per learner per school, from the proposal's weights:
     - assessment trend 40% (the last 14 days against the learner's own previous four weeks and the school's median);
     - attendance 30% (the daily register over 14 days, a late counting half);
     - submissions 20% (work due in the last 28 days that was missing, or late, which counts half);
     - topic failure streak 10% (consecutive graded topic assessments below 50%, capped at 3).
   - Tiers: low under 25, watch 25–49, high 50–74, critical 75 and over. Every snapshot carries its
     drivers, meaning the inputs and the points each one added.
   - When a learner rises to high or critical, their class teachers and the school's leaders are told.
     Staff can acknowledge or resolve a snapshot.
2. **Module B, recommendations from risk (done):** the same sweep turns every learner at watch or worse into
   suggestions, each accepted or dismissed by a person and never offered twice (`/api/v1/ops/recommendations/`).
   - Class teachers get a remedial set for each weak topic: topics averaging below 50% over 90 days, weakest
     first, at most three. The set is made of vetted library items (published and approved by moderation),
     the topic's own items first and then the subject at that level.
   - Class teachers also get one intervention for the bigger of attendance and missing work, once it carries
     at least half its weight.
   - Confirmed parents get up to three verified tutors (the account is verified by Maple) for each weak
     subject, best reviewed first.
   - Not yet matched: a tutor's grade levels (free text today) and mobile-money bundles, which arrive with
     the payment provider. The Redis event publisher, so recommendations follow a graded quiz at once,
     comes once Redis is hosted.
3. **The LLM gateway (Python):** PII scrubbing (names become Learner_01), per-tenant quotas, prompt
   caching and the usage ledger. Then **Module C**, the weekly school brief from verified metrics.
4. **Module D, the lesson planner and quiz builder:** drafts go into the native lessons and assignments
   tables as `draft`, and the teacher publishes them.
5. **Module E, career dossiers:** for counselors and parents only.

## Gates (from the proposal)

1. Every `/api/v1/ops/*` endpoint answers a student token with 403, as an integration test, and student
   builds carry no operational UI.
2. No raw names, emails or phone numbers go to the LLM (phase 3 on).
3. The same inputs always give the same score, with its drivers.
4. Generated content lands as a draft or pending review, never shown to students before a person publishes it.

## Open questions for Edwin

- Hosting (T-13) decides when Redis and the Python service can run.
- Which LLM provider to use, with zero-training terms, is decided at phase 3.
- Parents don't see risk scores in phase 1, only their children's teachers and school leaders do.
  Module B's tutor suggestions are what reach parents.
