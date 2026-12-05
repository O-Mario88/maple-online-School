# Learner Subject Library: audit and plan

Status: audit and build, 2026-12-05. This note follows the Learner Subject Library specification
(Dec 2026) and its two diagrams: the learner navigation workflow, and how Home, Subjects and Library feed one
catalogue, one access check, the viewers and one record of progress.

The Uganda Lower Secondary competency-based curriculum programme ([curriculum-cbc.md](curriculum-cbc.md)) adds the
topic workspace and the Activities of Integration and Project Work tabs to these pages in its phases 4 and 5.

## 1. Why Subjects opened one subject

The learner menu (`mobile/src/lib/navigation.ts`) sent **Subjects** to `/learn/course`. That is one class's course
page: without `?id=` the API (`GET /api/v1/learner/course/`) picks the class whose lesson the learner attended last,
then their first. So Subjects always landed inside a single subject, and a learner never saw their subjects side
by side. A redirect would hide this, so the fix is a page of its own: `/learn/subjects`, the Subject Library. The
course page stays as one class's page, opened from the library.

## 2. What Maple has today

| Area | Today |
|---|---|
| Academic context | Two sources. A learner's own set-up from `/get-started` (`account_setups`: curriculum track, class level and chosen subjects; the curriculum lists what each class offers in `curriculum_subjectcombination`). A learner's classes (`classes_classenrollment` → `classes_class` with its class level and, through `institutions_institutionsubject`, its curriculum subject). Neither is on the student profile, and there's no term or academic year on either. |
| Curriculum | Countries, tracks, education levels, class levels, subjects and topics (`curriculum_*`). Topics are per subject and class level; the design database has topics for P7, S1 and S3 only. |
| Catalogue | One store for notes, books, PDFs, documents, videos, slides, worksheets, assignments and projects (`resources_contentitem`), each with a subject, topic and class level, a publication status and a visibility (Maple-wide, one school, or shared with classes). `library.Store` applies who may see what; reading progress and Continue Learning are kept per item. |
| Viewers | The reader at `/learn/library/[id]` for catalogue items; the lesson player at `/learn/lesson?id=` for a class's recorded lessons; past papers at `/learn/paper`. |
| Past papers | `past_papers` is keyed by board, subject and year with a level name ("PLE", "UCE"), with no class level or curriculum subject. There was no mapping saying which paper suits which class; this build adds one per education level (§3). |
| Offline | Held (docs/offline-learning.md). Nothing offline is added here. |

## 3. What this build does

1. `GET /api/v1/learner/subjects/`: the learner's academic context and subjects. Classes they're enrolled in come
   first, then the subjects of their own set-up that no class already covers; with neither, the page asks them to
   set up their curriculum and class. Each subject carries its topics, the catalogue items for its subject and
   class level that the learner may see (counted by `library.Store`, the library's own rule) with a count per
   content type (`kinds`), its curriculum subject's slug, its recorded lessons and the share of them the learner
   attended. Each class level carries its exam board (`board`).
2. `GET /api/v1/learner/subjects/{key}/`: one subject in that context, with its topics, recorded lessons and
   catalogue items. A subject the learner doesn't have is a 404.
3. Past papers: migration 00047 adds `education_level_exams`, which says which exam an education level sits
   (NCDC Uganda: Primary → `uneb-ple`, Lower Secondary → `uneb-uce`, Advanced Secondary → `uneb-uace`). A
   subject's past papers are those the past papers page already offers (`GET /api/v1/learner/practice-papers/`)
   whose board is its class level's exam and whose subject is its curriculum subject. Nothing new is stored for a
   paper.
4. `/learn/subjects`: the Subject Library, built to the Dec 2026 reference. A hero with the learner's class, a
   stats strip (subjects, total resources, video lessons, past papers, digital books) with a search of the class's
   resources in the main library, and three columns on a desk: the class picker, the subjects and the learner's
   progress; the chosen subject with a count chip per kind and the tabs Books, Past Papers, Video Lessons, Notes,
   Worksheets and Topic Explorer; and Continue Learning with the subject's topics and where the learner is on each.
   **Subjects** in the menu opens it on every width. On a phone the columns stack and a subject opens on
   `/learn/subjects/[key]`, which shows the same subject panel and side cards.
5. Nothing already built is rebuilt. Every card opens the page Maple already has for it (`openResource`):
   books, notes, worksheets and files in the main library's reader, recorded lessons in the lesson player, a past
   paper in the past papers' exam simulator (`/learn/paper`), **All past papers** on `/learn/past-papers`, and
   **Open Video Lessons** on the Video Lessons page for the subject (`/learn/lessons?subject=`). The tab and topic
   are in the address, so Back returns to them.

### What the reference shows that the build leaves out

Maple keeps no record for these, so they are not shown (no invented figures):

- **Add to My Plan**: there is no API to add a subject to a learner's plan.
- A book's page count, "Last read: Page X of Y", the "…" menu and the download icons on files. Downloads wait
  for Secure Offline Learning, which is held.
- The video thumbnail in Continue Learning (a tile of the same size stands in for it).
- "Overall Progress": the figure Maple has is the share of the class's recorded lessons attended, so it is
  labelled **Lessons attended**.
- The reference's top bar (My Plan, Videos, Progress) differs from the learner top bar, which is unchanged.
- The reference's colours: it is drawn in a brighter royal blue with purple tints. The page keeps Maple Blue and
  Maple's tile tones (decided Dec 2026); its layout, sizes and spacing follow the reference at 1440 wide, and the
  hero's illustration is the reference's own, lifted off its background (`mobile/assets/images/subject-library-hero.png`).
- Chip labels: the reference sets them smaller than Maple's smallest text (13px), so a long label such as
  "Other Resources" takes two lines on a 1440 screen.

## 4. Left for later, and why

- Exam boards for other curricula: only NCDC Uganda's levels are mapped; a level with no exam shows no past
  papers and says so.
- Practice, quizzes, flashcards and assignments inside a subject: each has its own page today; joining them needs
  their records tagged with a curriculum subject.
- Terms and academic years, promotion between classes, and switching schools: Maple keeps no term, year or
  promotion record for a learner; the library follows whatever class level their classes and set-up hold.
- Offline saving: held with Secure Offline Learning.
- Physical iPhone and Android runs: this build is checked on the web at phone and desk widths, on a real API.
