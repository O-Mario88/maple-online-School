# School admin › Settings: real permission switches

Edwin's decision (14 Dec 2026): the Settings page's permission switches are real. Each school's choices are saved,
and Maple checks them wherever that permission is used. Finance switches outside the strict finance policy
(`internal/finaccess`) stay locked, with a short note saying why.

## How the switches work

- **Positions.** A switch belongs to a position at the school: each membership role (headteacher, deputy, dos,
  exam_officer, ict_admin, class_teacher, subject_teacher, librarian, counselor, registrar) and each finance position
  (director, bursar; the assistant bursar and accounts clerk templates are shown locked). The page names them as the
  school knows them: Principal, Deputy Head, Director of Studies, Class Teacher, Bursar and so on.
- **Switches narrow, never widen.** Every permission has a ceiling: the positions Maple already lets do it (the role
  lists in `internal/roles` and the finance policy). A position outside the ceiling shows its switch locked off, with
  the reason. Inside the ceiling a switch starts on, so a school that never opens Settings keeps exactly today's
  behaviour, and turning one off refuses that action to that position.
- **People with several positions.** An action is refused only when every position the person holds that would allow
  it has it switched off.
- **Where it's checked.** One guard in front of the API matches each request against a table of routes, one or more
  per permission, and refuses with 403 and the permission's name. The handlers keep their own checks, so the guard can
  only take access away.
- **Audit.** Every switch change, every change to a person's access and every request the guard matches that changes
  something is written to the school's activity log (`school_activity`), chained by hash so entries can't be edited
  or removed unnoticed. Sign-ins of the school's staff are logged too. The finance audit trail (`fin_audit`) stays
  where it is.

## The design's switches

| Area | Switch | Ceiling |
| --- | --- | --- |
| Finance | View fee structures and collection reports | finance View (director, headteacher, bursar) |
| Finance | Record and confirm student payments | bursar |
| Finance | Process refunds and adjustments | bursar (still needs an authorization) |
| Finance | Manage vendor payments (accounts payable) | bursar |
| Finance | Access accounting reports | finance View |
| Finance | Manage bank reconciliation | bursar |
| Finance | Edit chart of accounts | bursar |
| Finance | Manage staff payroll | bursar |
| Academic | View marks and report cards | leaders; teachers, for the learners they teach (since 30 Dec 2026 the registrar reads none) |
| Academic | Moderate and approve marks | headteacher, deputy, dos, exam_officer (nothing in Maple moderates marks yet; the switch takes effect when Report Cards' moderation is built) |
| Academic | Edit the timetable | leaders |
| Academic | Publish report cards | leaders |
| Students | View student profiles | leaders, class and subject teachers |
| Students | Edit student records | leaders |
| Students | Import rosters | leaders, registrar |
| Reports | View finance reports | finance View |
| Reports | Export reports | finance View (director, headteacher, bursar) |
| Communication | Send fee reminders to parents | bursar |
| Communication | Send school announcements | leaders (school-wide announcements aren't built yet; the switch takes effect when they are) |
| Settings | Manage users | leaders; the Principal's can't be turned off, so someone can always manage the school's people |
| Settings | Change school subscription | headteacher, deputy |

The exact ceilings are taken from the code when each route is mapped; where the code and this table differ, the code
wins and this table is corrected.

## Phases

1. **S1, the engine.** `internal/schoolperm`: the catalogue, positions and ceilings; `school_role_permissions`;
   `school_activity` with its hash chain; the guard and its route table; tests that each switch refuses its routes
   and that the defaults change nothing.
2. **S2, the page's API.** `GET /api/v1/schools/{school}/settings/` (people, positions, switches with locked reasons,
   the plan summary, the activity log with its filters), `PUT` a switch, invite a person, change a position, suspend,
   reactivate or remove, export the people.
3. **S3, the page.** The design's `SettingsDesk` and `SettingsPhone` on the API through an adapter; the sample's
   people, switches and log seeded; the hand-made `LiveAdminSettings` retired; visual parity and every control
   checked end to end.
