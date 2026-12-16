# Approval 6: Maple staff and public site (Agent 6, report `04f-staff-and-public-controls.md`)

**Verdict: approved, with a severity flag for the Principal Audit Agent.** Checked by the lead on
2026-11-08 before the next agent started. Nothing was fixed.

## How the report was saved

The agent's harness refused its file write ("Subagents should return findings as text"), so it returned
the report as its final message. I extracted that message verbatim with a script into
`04f-staff-and-public-controls.md` (476 lines, defects SP-001 to SP-019); nothing was edited. Its evidence
files were already on disk in `evidence/staff-public-controls/`.

## What I re-checked myself, and how

| Claim | How I checked | Result |
|---|---|---|
| SP-003 date of birth and class are collected, then dropped | Read `mobile/src/features/auth/SignUpCard.tsx:95–96`; searched `api/db/migrations` and `api/internal` for a birth date | **Confirmed**: the register body is email, name, country, password, role. The only birth date in the API is the school-application form (`internal/network/application.go`), not the user |
| SP-004 anyone can self-register as a teacher and post to the teachers' space | Read `api/internal/signup/handler.go:31` and `netfeed/rules.go:74`; read `evidence/staff-public-controls/api/selfreg-teacher-post*.txt` | **Confirmed**: `selfServiceRoles` includes teacher and institution; `IsTeacher` trusts the role alone. Evidence shows post 19 created `published` (201) and listed first in Sarah N.'s feed |
| SP-007 a password reset doesn't end sessions | Read `signup/handler.go` reset handler (only `SetPassword`); read `jb-reset.jsonl` last line | **Confirmed**: after the reset, the old access token read `/auth/me/` (200) and the old refresh token issued new tokens (200); old password 401, new 200 |
| SP-006 public figures are constants | Read `features/auth/SignInPanel.tsx:21–23` | **Confirmed**: 50,000+ / 500+ / 10,000+ hard-coded |
| SP-009 one IP's mistakes lock everyone out | Read `api/internal/identity/handler.go:18–19, 38` (10 per minute per IP on `/auth/token/`, successes included) | **Confirmed** in code; the agent's live test is in `jb-signin.jsonl` |
| No passwords or tokens in the evidence | Searched the evidence folder for JWT-shaped strings | **None found**; passwords are only in the scratchpad (`$K/sp/secret.json`) |
| Writes logged and cleaned up where the product allows | `evidence/staff-public-controls/writes.jsonl` (25 lines) | **Present**. Left in the database: users 38–40, institution 9 (no delete endpoint), post 19 removed, post 16 approved, 3 library items archived |
| Report format | Structure and defect fields | Meets the brief: coverage, 316-control inventory (in `EV/control-inventory.md`), operating-jobs table, 12 journeys, 19 defects |

## Severity flag for the Principal Audit Agent

**SP-003 (the under-18 guardian check is only text) may be P0.** The sign-up tells a 14-year-old that a
parent must confirm the account, but nothing is stored and the account works at once; the guardian link
is "Coming soon". On a children's platform that is close to the brief's "safeguarding breach". Together
with SP-004 (unverified "teachers" and "schools"), V1-001 ("Report a concern" is "Coming soon"), PC-012
(parents get live-class links) and PC-006 / V3-001 (unmoderated adult comments, personal feedback shown to
classmates), the safeguarding picture needs one combined verdict from Agent 7 and the Principal.

## Notes for later agents

- Agent 7 (logic and permissions) should test: what else a self-registered teacher can do (answer,
  feedback, messages, classes); whether the per-IP limit can be used to lock out a school; and the token
  lifetime rules after password change and sign-out.
- The rate-limit test triggered the shared 10-per-minute limit once; later agents may see a 429 for a
  minute if they run at the same time (they won't: agents run one at a time).
