# School admin › Timetable on the Go API

The approved design is `TimetableDesk` and `TimetablePhone` in `mobile/src/features/school/admin/TimetableViews.tsx`,
drawn from `timetable` in `mobile/src/mock/school-admin.ts`. This plan says what each part of the design saves and
what the API adds for it. Edwin asked for the page to be completed on 14 Dec 2026.

## What each part of the design does

| Part | What it does on the API |
| --- | --- |
| Academic Year and Term | The school's terms (`scheduling_academicterm`); the year is the term's start year. |
| Campus | Maple keeps one campus per school, so it reads Main Campus, as the other school admin pages do. |
| Settings (gear) | The school day's periods and breaks, each class's periods per week for each subject, and the rooms with their capacities. |
| Weekly, List, Teacher and Room views | The class's lessons in the term, laid out by the school's periods; Teacher View and Room View dim the lessons that aren't the picked lesson's teacher or room. |
| Section, grade and class | The school's classes, grouped by level (primary or secondary) and class level. |
| Week arrows and range | The dates of the week shown; the timetable repeats every week, and a cover is for one date. |
| Auto-Schedule | Places every unscheduled period of the class in the first free periods where the class, teacher and room are all free. |
| Add Class | Adds a lesson (subject, teacher, room, day and period), refused when it collides. |
| Unscheduled and Schedule | Periods per week still to place for the class's subjects; Schedule places one. |
| Conflicts and Resolve | Teachers or rooms booked twice at once; Resolve moves the later lesson to a free room. |
| Substitutes and Assign | Teachers free for the picked lesson, with the subjects they teach and how long they are free; Assign records the cover for that date and tells the teacher. |
| Class Details: Edit, Delete, Duplicate | Changes the lesson's subject, teacher, room, day or period (collisions refused), removes it, or copies it into the class's first free period. |
| Subjects legend and Rooms | The subjects' colours; the room filter dims lessons in other rooms. |
| Phone | The class and week pickers, the day tabs and the day's lessons; a lesson opens its details, and Add Class adds one. |

## API (`/api/v1/schools/{school}/timetable/`, for the school's leaders)

- `GET /?term=&class=&week=` the page: terms, classes, periods, the class's lessons with any covers in the week,
  unscheduled periods, conflicts, rooms, subjects and teachers.
- `POST lessons/`, `PATCH lessons/{id}/`, `DELETE lessons/{id}/`, `POST lessons/{id}/duplicate/`.
- `POST schedule/` (one subject) and `POST auto-schedule/` (the whole class).
- `POST conflicts/{lesson}/resolve/`.
- `GET lessons/{id}/substitutes/?date=` and `POST lessons/{id}/covers/`.
- `PUT periods/` (the school day) and `PUT requirements/` (a class's periods per week).

New tables (migration 00243): `school_timetable_periods`, `school_timetable_requirements` and
`school_timetable_covers`. Lessons stay in `scheduling_timetableslot`, so the teacher, learner and parent timetables
see the same lessons.

## Who else sees it, and what counts as a collision (30 Dec 2026)

- **Subjects.** A class is offered the subjects it takes (`curriculum.SchoolGrid`): those the curriculum requires in its
  class level and those the school offers there. A subject's own class has its subject first.
- **Periods per week.** A class uses its own (`school_timetable_requirements`) or, until it has any, those saved in the
  subject matrix in Academics (`school_subject_periods`). A lesson of a subject's class counts towards the stream its
  learners are in.
- **Collisions.** Besides the class, the teacher and the room, two classes that share an active learner can't have
  lessons at once (a stream and its Mathematics class).
- **Teachers** have their lessons on their calendar (`/teach/calendar`), as events they can't edit. A covered lesson
  moves to the teacher covering it for that date. Upcoming Sessions leaves them out.
- **Learners** have their classes' lessons on My Plan › Study Schedule (`GET /api/v1/learner/timetable/`), beside their
  own study sessions. They are never saved in the plan or counted as study time.
- Lessons show on the days of their term only.

## Phases

- **T1, the API.** The routes above, with integration tests.
- **T2, the sample.** The design database gives Kampala Hill School the sample's periods and breaks, Primary 4A's week
  (already stored), the periods per week that leave Art, Guidance and Computing unscheduled, the P5B Science lesson
  that double-books Mr. P. Otim, Lab 2, and the other classes' lessons that make the substitutes' free times.
- **T3, the page.** The design component on the API, with sheets for Add Class, Edit and Settings, checked for
  parity at desk, tablet and phone widths and end to end; the old timetable page is retired.

## Flags

- The sample's Primary 4A week is full, so its unscheduled Art, Guidance and Computing can only be placed once a
  period is freed.
- Co-curricular activities were on the old timetable page; they stay in Academics and the teacher's class spaces, not
  on this design.
- Teacher workload limits from the gear's description are not built; nothing in the design shows them.
- Resolve moves the clashing lesson to the class's next free period where its teacher and room are both free; it
  changes the room only when the room alone clashes. So the sample's "Moved to Lab 2" happens only for a room clash.
- Campus is Main Campus only; Maple has no campuses yet.
- The sample's week (Mar 10 – Mar 14) becomes the real week, and its Term 1 becomes the school's term in force.
- Substitutes list every teacher free then, up to eight, with all the subjects they teach: those who teach the subject
  first, then those who teach the class. The sample shows Mr. D. Kato first; for an English lesson Mrs. L. Atim comes
  first because she teaches English.
- The sample colours Computing like Music; it is stored as a named period, Computing.
- Kampala Hill's other rooms (Live Room A1, Science Lab 2) show in the Rooms filter.
- The page opens on the class with the most lessons (Primary 4A in the sample), not the first by name.
- On the phone, tapping a lesson opens it for editing; the sample only showed a summary.

## Built

T1 913a30ae, T2 9da8b4ee, T3 on 14 Dec 2026: LiveSchoolTimetable draws TimetableDesk and TimetablePhone on the API.
Parity matches at desk, tablet and phone widths apart from the real dates, term and signed-in leader. Delete,
Schedule, Resolve, Find Substitute and Assign, Duplicate (refused when the week is full), Edit, Add Class,
Settings, Auto-Schedule, the week arrows, and the phone's class and week pickers, day tabs and Add Class were each
checked against the API. LiveTimetable and TimetableForms are retired.
