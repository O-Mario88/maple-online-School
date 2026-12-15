# Teacher › Course editor (and Studio's drafts) on the Go API

The approved design is `CourseDesk` and `CoursePhone` in `mobile/src/features/teacher/course/`, drawn from
`courseBuilder` in `mobile/src/mock/teacher-course.ts`. This plan says what each part of the design saves and what
the API adds for it. Edwin asked on 15 Dec 2026 for the Teacher pages to be rebuilt on real records, starting here.

Maple has no teacher-authored course today. Catalogue course pages (`catalogue_course_pages`) are outlines Maple
writes, kept as JSON, and a learner's `/learn/course` is built from their class's curriculum topics and lessons. This
plan adds the course a teacher writes as its own records. Studio (`/teach/studio`) will create a draft in the same
records, so it comes after this.

## What each part of the design does

| Part | What it does on the API |
| --- | --- |
| Header: title, status, board, subject, lesson count, thumbnail | The course: its title, Draft or Published, exam board, subject (Maple's subject list), cover image and how many lessons it has. |
| Preview, Duplicate, Publish (header) | Preview opens the learner's view of the course; Duplicate copies the course to a new draft; Publish runs the publish checks. |
| Left nav: Subject Setup … Preview & Publish | The eight sections below. |
| Subject Setup | Title, description, board, subject, cover image (uploaded), saved together. |
| Content Builder: modules and lessons | Modules in order, each with lessons (a lesson or a quiz) in order: add, rename, reorder, delete (a course keeps at least one lesson). |
| Content Builder: the lesson's blocks | The picked lesson's content blocks in order (video, text, image, PDF/file, quiz question, interactive activity, YouTube, Google Drive, web link, discussion prompt): add from the palette, edit, reorder, delete. Files go through Maple's media uploads. |
| Video, timestamps | A video block's length and its marked moments (time, label, kind), added at the player's position, removed. |
| Notes tab, Quiz tab | The lesson's notes (text), and its questions with answers. |
| Lesson settings | The lesson's type, duration, when it counts as done, and its three switches (downloads, comments, shown in navigation); Delete Lesson. |
| Learning Objectives | The course's objectives in order: add, edit, remove. |
| Quizzes & Assessments | The course's quizzes: every quiz lesson and every lesson's questions, with counts. |
| Resources & Downloads | Files attached to the course, a lesson or a module, with size; upload and remove. |
| Pricing & Access | Price (free for my classes, one-time, monthly), access length and who can enrol. |
| Completion Settings | When a video counts as done, the module quiz pass mark, and the certificate rule. |
| Preview & Publish | The checks counted from the course (every lesson titled, a cover, price and access chosen, lessons with no notes). Publishing is refused while a check fails, and makes the course a catalogue item under the teacher's storefront, priced as set. |

## API (`/api/v1/teacher/courses/`, for the course's teacher)

- `GET /` the teacher's courses (drafts and published); `POST /` a new draft; `POST {id}/duplicate/`.
- `GET {id}/` the course with its modules, lessons, objectives, resources, settings and checks; `PATCH {id}/` setup,
  pricing, access and completion.
- `POST {id}/modules/`, `PATCH`/`DELETE modules/{m}/`; `POST modules/{m}/lessons/`, `PATCH`/`DELETE lessons/{l}/`;
  `POST {id}/order/` (modules and lessons in order).
- `GET lessons/{l}/` the lesson's blocks, marks, notes, questions and settings; `PUT lessons/{l}/blocks/`,
  `PUT lessons/{l}/marks/`, `PUT lessons/{l}/questions/`.
- `POST {id}/resources/` (a media upload), `DELETE resources/{r}/`.
- `POST {id}/publish/` checks and publishes.

Only the course's teacher reads or changes it; a published course stays editable, and its learners see changes.

## Data

- `teacher_courses` (teacher, title, description, board, subject, cover media, status, price kind and amount,
  access, enrol rule, completion rules, catalogue item once published, timestamps).
- `teacher_course_modules` and `teacher_course_lessons` (ordered; a lesson's kind, type, duration, completion rule,
  switches, notes).
- `teacher_course_blocks` (lesson, kind, title, meta, media or URL, order), `teacher_course_marks` (video block, at
  seconds, label, kind), `teacher_course_questions` (lesson, question, answer, options, order).
- `teacher_course_objectives` and `teacher_course_resources` (media, scope: course, module or lesson).
- Publishing writes a `catalogue_items` row (kind `course`) for the storefront and the learner's view.

## Phases

- **C1, the course.** Courses, setup, modules and lessons in order, duplicate; with integration tests.
- **C2, the lesson.** Blocks, video timestamps, notes, questions, lesson settings, objectives and resources.
- **C3, publishing.** Pricing, access and completion, the publish checks and the catalogue item.
- **C4, the sample.** The sample's O-Level Mathematics course for the design teacher, read back through the API.
- **C5, the page.** The design component on the API through an adapter, parity at desk, tablet and phone,
  every control checked end to end, the old `LiveTeacherStudio` use on this route retired.

C1 to C5 are built (15 Dec 2026). `LiveTeacherStudio` stays only on `/teach/studio` until Studio is wired.

## Flags

- The sample contradicts itself: its headline says 32 lessons but its modules hold 28, and its publish check says
  2 lessons have no notes while only lesson 1.1 has notes. The page shows the real counts. Its module quizzes have no
  written questions, so they show 0 questions until the teacher writes them.

- Studio's AI step waits for Edwin's choice of AI service; Studio's drafts will be rows in `teacher_courses`.
- Interactive activities, Google Drive and the video's own streaming are stored as the block (title and link);
  nothing plays or grades an interactive activity yet.
- How a learner buys or enrols in a teacher's course follows the storefront's existing checkout.
- Shorts (`/teach/shorts`) has no approved design: its route draws a generic preview page, so it is left as it is.
