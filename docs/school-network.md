# Maple School Network: the one social product for schools

Edwin, 2026-11-07: "Merge school network and school community as one features. those are the pages for
schools." This replaces any general-purpose School Community with **School Network**, one shared, verified
social product. Private classroom discussions stay inside each school's own class spaces. School Network
is the wider verified place for learning, teaching, institutional visibility and progression.

Promise: *Learn together. Teach better. Connect schools. Create opportunities.*
North star: monthly verified educational interactions that produce a useful outcome (a teacher-reviewed
answer, a finished project, a verified resource, an authorised application from school discovery).

## The rule that never bends

Every interaction has an educational purpose, an appropriate audience and a permission boundary the
**server** enforces. Subscriptions and institutional authority never bypass it. Guessing another level's
URL is still denied.

## Three networks, one module

1. **Learner Learning Network**: exact verified level only (P5 sees P5, never P6 or S1). It holds teacher
   questions, answers, moderated subject discussions, projects, resources, events and challenges. Learners
   get no follower counts, no public contact details, no open adult discovery and no private messages.
2. **Teacher Professional Network**: verified teachers, across subjects and schools. It holds teaching
   ideas, Ask Fellow Teachers, resources, collaborations, PD, vacancies, applications and an opt-in profile.
   Collaborating never grants access to another teacher's learners or records.
3. **Institutional Social & Growth Network**: verified, *active* Maple schools and Higher Ed partners only.
   It holds official posts, programmes, facilities, events, admissions, scholarships, vacancies, follows,
   partnerships and privacy-safe analytics. Institutions never see individual learner data. Universities
   never message minors.

Parents follow schools, read admissions, attend events, make enquiries and join approved parent
communities. They never enter learners' level spaces.

## Build order (Edwin's priorities)

1. **Teacher Q&A is the signature feature.** A learner opens School Network and immediately finds
   questions for their level to answer, teachers who guide them, and projects.
   - A question has: level, curriculum, subject, topic, type (multiple choice, short, long, equation,
     image, discussion, challenge), difficulty, audience (My Class / My School same level / Maple
     same-level community), deadline, answer visibility (teacher-only / after you submit / moderated peer)
     and whether review is required.
   - Answer flow: open, read, answer, attach where allowed, submit, acknowledgement, teacher feedback,
     model explanation.
   - Others' answers stay hidden until you answer, when the teacher sets it.
   - The teacher can mark an answer helpful, give feedback, ask a follow-up, pin a model answer or
     recommend a lesson.
   - Teacher analytics: eligible learners, responses, needing feedback, misconceptions. Cross-school
     analytics are aggregates only.
2. **Separate learner discussion from institution marketing.** A P5 experience stays P5. At transition
   points (P7, S4, S6) learners discover suitable schools through controlled institutional content, which
   never exposes their identity or opens older communities.
3. **Verification and safeguarding come first, not later.**
   - Schools are verified against the Ministry of Education and Sports registration and licensing records.
   - Higher Ed is verified against the NCHE directory of recognised institutions.
   - Every post, comment, profile and group has Report.
   - Moderation cases come with escalation, safeguarding contacts and audit logs.
   - The UK filtering and monitoring guidance is the benchmark for separate learner and staff
     permissions.
4. Projects and challenges: audiences My Class, My School same level, an approved inter-school project
   or a Maple same-level challenge. A network project is not a graded assignment unless a teacher
   promotes it.
5. Resources: each has a visibility scope (private, class, school, same-level, teacher network, public),
   tags, attribution, scanning and copyright reports.
6. Institution feed and profiles: Overview, Programmes, Admissions, Posts, Events, Scholarships, Teaching
   Opportunities, Partnerships and Gallery. Actions depend on role:
   - Learners and parents: Follow, Save, Compare, Apply, Open Day.
   - Teachers: Vacancies, Apply for Teaching Position.
   - Institutions: Follow, Request Partnership, Invite to Event.
7. Vacancies and applications: the school only sees applicants who applied, never who viewed.
8. The pathway from primary to secondary to university works through discovery and applications.
   Schools get aggregated discovery figures, never lists of P7 learners.

## Feeds by role (rank by permission, level, subject relevance, authenticity and usefulness; never popularity alone)

- **Learner:** For My Level, From My Teachers, My School, Learning Challenges, Discover Schools, Saved.
  Reactions: Helpful, Thank you, Save. No child leaderboards.
- **Teacher:** From Learners (questions), Teaching Ideas, Resources, Collaborations, My School,
  Opportunities, PD.
- **School:** All Posts, Primary Schools, Secondary Schools, Institutions, Following. Network Insights
  (post views, profile visits, new followers), Suggested to Follow, Upcoming Events, Partnerships.
- **Parent:** schools, approved updates, admissions, events.

## Navigation in the designs (2026-11-07 images)

The left rail is navy and carries the "Maple School Network, The Global Education Community" brand, a role
switcher (Learner / Parent / Teacher / School / Institution), a search bar and a Create button.

- **Learner (P5):** Home, My Learning, Questions, Projects, My Class, Study Group/Friends (P5), Resources,
  Events, My School. The hero reads "Learn · Ask · Answer · Explore Together". Quick actions: Answer a
  Question, Ask a Question, My Projects, Study with Friends, Explore Resources. Below: a My Class strip, a
  feed with the tabs For Me / Questions / Projects / Resources, a Today's Learning Space ring (3 of 4
  activities) and My Badges.
- **Teacher:** Home, My Classes, Q&A with Learners (badge), Projects & Assignments, Teaching Ideas,
  Resources, Collaborations, PD & Webinars, Teaching Opportunities. The hero reads "Teach · Support ·
  Collaborate · Grow" with counts for My Learners, Active Questions, Projects and Participation. Quick
  actions: Ask My Learners, Create Project, Share a Resource, Post a Teaching Idea, Collaborate. Below: a
  feed with the tabs My Feed / Responses / Teaching Ideas / From Fellow Teachers / PD & Events. The right
  column shows Teaching Opportunities and Upcoming PD.
- **School/Institution:** School Home, School Profile, Posts & Updates, Admissions, Teaching Vacancies,
  Events, Partnerships, Analytics, Community, Messages, Settings. The hero reads "Showcase · Enrol ·
  Partner · Grow". Quick actions: Create Post, Publish Event, Add Job (Vacancy), Update Admissions, Invite
  Partner. The right column shows Your School at a Glance (profile views, engagements, applications),
  Admission Season, Our Education Pathway and Partnership Highlights.

Design language: Maple Blue (#2D4A6E family), serif display headings with a gold italic accent word,
rounded rectangular blue buttons, Lucide icons and a three-column desktop layout. Phones get a simpler
single column, not a squeezed desktop.

## Routes (logical)

/network, /network/feed, /network/questions/:id, /network/projects(/:id), /network/groups,
/network/resources, /network/schools(/:slug), /network/opportunities, /network/jobs/:id, /network/events,
/network/saved, /network/manage/{posts,analytics,moderation}.

Reuse the existing School Network (api/internal/network: schools, saves, applications, insights),
admissions, library, live classes, notifications and media. Don't duplicate them.

## Commercial

- School plans: Launch (up to 300), Growth (up to 700), Enterprise (up to 1,500). Core learner
  participation is never withheld on Launch.
- Higher Ed plans: Campus Presence, Engage, Growth. An active plan is needed to post.
- Sponsored content is labelled. Child-interest profiles are never sold.
- Essential class questions are never behind an individual Premium paywall.

## Merge plan (mapped 2026-11-07)

What exists:
- **School Network (real API):** `api/internal/network` with network_profiles, exam centres, vacancies,
  profile views, saves and applications (migration 00009). App: `features/learner/schools/*`
  (`/learn/schools`, `/learn/apply`) and the public `/schools`.
- **School Community (sample only):** `/admin/community`, `features/school/community/*` and
  `mock/school-community.ts`. It is a school's own feed (posts, groups, announcements, events). Its
  rules in `community.ts` stay: staff publish, learner posts wait for moderation, nobody messages a minor
  directly.

How they become one:
1. One content model for everything people post in School Network (posts, teacher questions, answers,
   teaching ideas, resources, projects, school updates, events, vacancies). Each item has a **scope**:
   class, school (same level), Maple same-level, teacher network, school followers or public. School
   Community's feed becomes the "My School" scope of the same feed, not a second feed.
2. The server works out each person's **verified level** (the class level of their active enrolment;
   independent learners only after validation) and filters every read and write by it. A guessed URL
   for another level answers 404.
3. One route family, `/network`, with role homes: learner ("Learn · Ask · Answer"), teacher ("Teach ·
   Support") and school ("Showcase · Enrol"). `/admin/community` and `/learn/schools` move under it, and
   their old links redirect.
4. Order: (a) the content model, levels, scopes, Report and moderation queue; (b) **Teacher Q&A**:
   questions, answers hidden until you answer, feedback, helpful, model answer and teacher analytics;
   (c) the learner and teacher homes from the designs; (d) school posts, follows and events, with the
   existing profiles, admissions and vacancies; (e) projects and resources; (f) school verification
   against the MoES and NCHE registries.

## Pages built (sample design, 2026-11-07)

| Page | Route | Reference |
|---|---|---|
| Learner home feed | `/network` (learner) | 1 |
| Community home with role switcher | `/network` (parent) | 2 |
| School home feed | `/network` (school) | 3 |
| Teacher home feed | `/network` (teacher) | 4 |
| Learner learning space | `/network/learning` | 5 middle + 6 top |
| Teacher space | `/network/teaching` | 5 left + 6 middle |
| School dashboard (was School Community) | `/network/school`; `/admin/community` forwards here | 5 right |
| School profile | `/network/schools/riverside` | 6 bottom |
| Teacher's review of answers | `/network/questions/{id}` (from "View & Give Feedback") | follows 5 and 6 |

The four feeds and two spaces are data (`lib/network/feed.ts` `FeedHome`, samples in `mock/network-*.ts`)
drawn by `features/network/feed/*`. The spaces reuse it; the learner space is `features/network/LearnerNetworkHome.tsx`.
In "People to Connect With", Connect invites a same-level learner or teacher to a study group; it never
opens a private message.

## API (2026-11-08)

Migration 00018 (net_posts, net_answers, net_reactions, net_comments, net_reports, net_follows), queries in
`api/db/queries/netfeed.sql`, package `api/internal/netfeed`:

- `GET /api/v1/network/feed/?tab=`: every read goes through one query (`VisiblePosts`) and one rule.
  - `class` is seen by its learners and teacher.
  - `school_level` is seen by that school's leaders, its teachers at that level and its learners at that level.
  - `maple_level` is seen by learners at that level anywhere and teachers who teach it.
  - `teachers` is seen by teachers and staff only.
  - `public` is a verified school's official posts.
  - A guessed id outside your scope answers 404. Reported posts leave the reporter's feed.
- `POST /api/v1/network/posts/`: `rules.go` CanPost.
  - Learners post only `post` and `question`, only to their own class or level, and wait for a moderator.
  - Teachers post only where they teach; leaders post to any level at their school.
  - A school posts publicly only once its network profile is verified.
- Q&A: `POST/GET /posts/{id}/answers/` (one answer each; until you answer, others' answers stay hidden as
  the teacher chose) and `POST /answers/{id}/feedback/` (only the asking teacher).
- Reactions, comments and reports: `PUT/DELETE /posts/{id}/reactions/{like|helpful|save|join}/` (`join`
  is a learner joining a project, only on project posts; migration 00019),
  `GET/POST /posts/{id}/comments/` (a learner's comment waits for a moderator) and `POST /posts/{id}/report/`.
- Moderation and follows: `GET /moderation/` and `POST /posts/{id}/moderate/` (school leaders, or Maple
  admins for everything), and `PUT/DELETE /schools/{id}/follow/`.

App: `lib/network/feed-queries.ts` (hooks) and `lib/network/from-api.ts` (API post → designed card, tested).

## Real pages (2026-11-08)

Every page above runs on the API in real builds, drawn by the same components as the sample. Each page's
fixed copy (menu, hero, cards, tabs) is in `lib/network/frames.ts`, shared by the sample and real builds,
so only the person, posts and right-hand cards differ. Real builds show only real counts in the menu.

| Page | Built from the API in | Hook |
|---|---|---|
| Home feeds | `live-feed.ts` (right column, where a new post goes) | `live-feed-hook.ts` |
| Learner learning space | `live-learning.ts` | `live-learning-hook.ts` |
| Teacher and school spaces | `live-spaces.ts` | `live-spaces-hook.ts` |
| School profile | `live-profile.ts` (its listing and own posts) | `live-profile-hook.ts` |
| Answers review | `review.ts` | `review-hook.ts` |

- The learner's "My Class" is their class at the highest level (`homeClass`); a learner's question
  goes to that level at that school, for a moderator first.
- Classmates' names and faces stay private (the class roster is for staff), so the class card names
  the teacher instead. Today's ticks and badges count only what the learner did (answered, joined,
  marked helpful, saved).
- A profile shows only what the school published: no pass rate, learner count or age it left out.
- `npm run db:design` seeds the sample's posts for the demo people (`api/cmd/seed-design/feed.go`):
  the demo teacher's question and project for the demo learner's level, a classmate's notes and
  question, teachers' ideas, and the demo school's and listed schools' posts, with answers, likes and
  a follow. `e2e/parity.spec.ts` compares every network page with its sample.
