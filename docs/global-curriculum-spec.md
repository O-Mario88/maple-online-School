# Maple Online School — Global Curriculum Architecture, Academic Isolation and International School Networking

Detailed implementation instructions for Claude Code or Codex

## 1. Primary objective

Extend Maple so learners can live in any country, choose any available curriculum and receive a complete academic experience aligned exclusively with their selection. Ask for country of residence and curriculum of study separately at signup.

The selected curriculum governs the entire academic experience, including books, videos, live classes, assignments, examinations, career guidance, analytics, search and recommendations. Keep School Network and approved international collaboration globally accessible so learners can experience how students and teachers in other countries approach learning.

Apply these requirements to learners, independent tutors, institution teachers, school administrators, parents and Maple Command across web, Android and iOS. Cover React Native with Expo and TypeScript, Go services, PostgreSQL, Python analytics, search, recommendations and content management. Preserve approved designs, navigation and existing functionality.

**Scope.** Independent signup selections, academic isolation and global school discovery are core requirements. Multiple simultaneous enrollments, International Classrooms and Global Study Squads are proposed extensions. Design for them without making them a prerequisite for single-curriculum signup. Table names, API routes and example identifiers are illustrative. Reconcile them with the current branch before implementation.

# Part A — Global platform architecture

## 2. Establish independent configuration dimensions

| Dimension | Responsibility |
|---|---|
| Country of residence | Geography and regional preferences |
| Curriculum of study | Complete academic experience |
| Learning context | Independent or institution-associated learning |
| Billing country | Applicable prices, payment options and financial configuration |
| Time zone | Local schedules, reminders and time display |

Keep each dimension independently editable under its own permissions. Residence may suggest a time zone and rank curricula. It must never assign a curriculum, restrict the catalog or change an enrollment.

| Residence | Selected curriculum | Expected academic experience |
|---|---|---|
| Canada | Uganda | Uganda |
| Uganda | Kenya | Kenya |
| Kenya | Uganda | Uganda |
| United Kingdom | Uganda | Uganda |
| United States | Kenya | Kenya |
| UAE | Cambridge International | Cambridge International |
| Rwanda | International Baccalaureate | Applicable IB programme |
| South Sudan | Uganda | Uganda |

Support these combinations whenever the curriculum is published and available. Two learners studying the same Uganda curriculum version and grade in Kenya and Uganda should receive the same academic structure. Their time displays, school permissions, subscriptions and regional services may differ.

## 3. Create two distinct platform domains

```text
Maple Global Online School
├── Curriculum-specific academic experience
│   ├── Uganda
│   ├── Kenya
│   ├── Cambridge International
│   ├── International Baccalaureate
│   └── Other published curricula
│       Each curriculum owns its academic structure, resources,
│       activities, assessments, progress and career preparation.
└── Global Maple community
    ├── School Network and international school discovery
    ├── Moderated academic collaboration
    ├── International learning events and cultural exchange
    ├── Global educational competitions
    └── Cross-country academic experiences
```

Enforce curriculum boundaries on the server for academic operations. Give global discovery its own visibility policy. A public school profile never grants access to a private classroom, directory, assessment or learner record.

# Part B — Registration and onboarding

## 4. Redesign the signup workflow

### Step 1 — Create an account

Preserve existing email, phone, Google, Apple and other supported authentication methods. Complete applicable age and guardian-consent steps. Resume an interrupted signup without creating another account.

### Step 2 — Country of residence

Ask **Where do you currently live?**

> Choose your country of residence. You can study any available curriculum regardless of where you live.

Provide searchable country names, flags, optional country and time zone suggestions, manual override and preferred language. Save residence on the geographical profile. Do not provision academic records at this step.

### Step 3 — Curriculum selection

Ask **Which curriculum would you like to study?**

> Choose the education system you are following or would like to study. Your lessons, books, examinations and learning activities will be organized around this curriculum.

Use searchable selection cards with a description, supported levels, qualifications, details and a visible selection indicator. Show **Recommended for you** and **All available curricula**. Never pre-confirm a suggestion. A failed recommendation request must leave the complete published catalog usable.

| Illustrative curriculum | Framework or programme |
|---|---|
| Uganda National Curriculum | NCDC / UNEB |
| Kenya National Curriculum | KICD / KNEC |
| Tanzania National Curriculum | Applicable national framework |
| Rwanda National Curriculum | Applicable national framework |
| Nigeria National Curriculum | Applicable national framework |
| South Africa National Curriculum | CAPS |
| Cambridge International | Cambridge programmes |
| International Baccalaureate | IB programmes |
| American Curriculum | Applicable US standards |

Only offer approved, published options available for enrollment. The list illustrates expansion possibilities and does not assert current availability. If a learner changes residence while going back through signup, preserve the selected curriculum.

### Step 4 — Select education level and class

Retrieve levels and grades from the selected published curriculum version in PostgreSQL.

- **Uganda** — Upper Primary P4–P7, Lower Secondary S1–S4, Advanced Secondary S5–S6.
- **Kenya** — Pre-Primary, Lower Primary, Upper Primary, Junior School, Senior School and applicable transition classes.
- **Cambridge** — Cambridge Primary, Lower Secondary, IGCSE and International AS and A Level.

If the curriculum changes, clear incompatible grade, pathway and subject choices. Discard responses received for the previous selection. Preserve residence, language and time zone.

### Step 5 — Select subjects and pathways

Load compulsory and optional subjects, combinations, language and religious education alternatives, pathways, examination requirements, minimum and maximum subject counts and school offerings. Go validates all choices against the active curriculum version. For institution invitations, verify membership and the offered programme separately from residence. Explain any conflict and preserve independent enrollments.

### Step 6 — Confirm the academic profile

```text
YOUR LEARNING PROFILE

Country of residence       Canada
Curriculum                 Uganda National Curriculum
Education level            Lower Secondary
Class                      Senior 3
Assessment authority       UNEB
Academic calendar          Uganda
Learning context           Independent learner
Time zone                  America/Toronto

[Edit details]       [Start learning]
```

Show actual selections. Require explicit confirmation. If the configuration changes before submission, refresh affected choices and request review.

### Step 7 — Provision the workspace

Commit enrollment, subject relationships and required defaults atomically. Make retries idempotent. Resolve the dashboard, subjects, academic calendar, library, recorded lessons, live classes, assignments, exercises, assessments, past papers, learning plan, recommendations, progress, career guidance and applicable communities from the confirmed enrollment. Reference shared catalog records instead of duplicating resources per learner. Display an honest empty state when materials are unavailable.

# Part C — Complete curriculum isolation

## 5. Establish a centralized academic context

Every authenticated academic operation must resolve the authorized academic context. Example response:

```json
{
  "user_id": 10025,
  "residence_country": "CA",
  "academic_context": {
    "enrollment_id": 65001,
    "curriculum_id": 1,
    "curriculum_code": "UG_NCDC",
    "curriculum_version_id": 12,
    "education_level_id": 3,
    "grade_id": 9,
    "grade_code": "S3",
    "academic_year_id": 2027,
    "academic_term_id": 1,
    "institution_id": null,
    "learning_context": "independent"
  },
  "timezone": "America/Toronto"
}
```

Resolve identity from the authenticated session and academic identifiers from authorized records in PostgreSQL. A client-supplied ID is a selection request. Validate ownership or delegated access before use. If context is missing or ambiguous, request a selection and return no unrelated academic data.

## 6. Curriculum-specific functionality matrix

| Module | Required boundary |
|---|---|
| Dashboard, My Plan, subjects, curriculum overview | Active enrollment and applicable term |
| Textbooks, library, notes, revision guides, flashcards | Approved curriculum mappings and resource permissions |
| Video library, recorded lessons, educational Shorts | Active curriculum, including recommendations |
| Live classes and tutoring | Compatible curriculum, authorized class and entitlement |
| Assignments, exercises, quizzes, projects | Enrollment, outcome, assignment and class permissions |
| Exam preparation, past papers, marking schemes, mocks, simulator | Applicable authority, qualification and version |
| Skill tree, progress, personalized learning | Enrollment-specific evidence |
| Career guidance | Current academic framework and learner goals |
| Tutor marketplace and teacher suggestions | Verified curriculum compatibility |
| Report cards | Institution, learner, curriculum, grade and reporting period |
| Academic search and notifications | Authorized context, including counts, previews and deep links |
| Offline packages and saved resources | Enrollment-specific access and applicable rights |
| School Network | Global discovery under publication and privacy rules |
| International exchange | Global, moderated and subject to event eligibility |
| Account settings | Global profile with scoped academic preferences |
| Billing | Authorized account or institution billing profile |

Apply these rules to queries, object access, downloads, search indexes, background jobs, recommendation candidates, caches, exports and UI. Filtering an already exposed response on the client is insufficient.

# Part D — Curriculum-specific feature implementation

## 7. Learner dashboard

Build the dashboard from the current enrollment. A Uganda Senior 3 learner should receive Uganda-aligned subjects, objectives, lessons, assignments, exam preparation, competency gaps, revision activities, live classes, tutors, progress and career preparation regardless of residence. Every tile must open the same record set and reporting period used to calculate its metric.

## 8. Digital library

```text
Curriculum → Version → Level → Grade → Subject or learning area
  → Topic or strand → Subtopic or sub-strand → Learning outcomes
    ├── Textbooks and reading materials
    ├── Revision notes and study guides
    ├── Reference materials and worksheets
    └── Practical guides and additional resources
```

Store type, language, difficulty, author or publisher, publication status, licensing status, access entitlement and institution visibility alongside curriculum mapping metadata. Validate the grade, subject, topic and outcome relationships for each mapping.

**Shared resources.** Store one underlying asset. A fractions book can have separate approved Uganda, Kenya and Cambridge mappings with different grades and learning outcomes. Similar titles or overlapping topics never authorize reuse by themselves. An unapproved mapping must remain invisible even when a different mapping for the same asset is approved.

**Reader.** Preserve the A4-style vertical reader, contextual table of contents, topic navigation, outcomes, bookmarks, highlights, notes, progress, related exercises, videos and recommendations. Closing the book restores the original curriculum, subject, filters and list position.

## 9. Video library and recorded lessons

Require curriculum version, grade, subject, topic, outcomes, instructor, duration, language, difficulty, rights, access rules and publication status. Apply these filters to Continue Watching, Recommended, Trending, Recently Added, Most Watched, Related Lessons, revision, next lesson, exam preparation, instructors and search.

A teacher can live anywhere. Require approved alignment of each lesson to the learner's curriculum. Record playback against the applicable enrollment and mapping. Reusing a media asset does not transfer competency completion between curricula.

## 10. Live classes

Allow cross-border teaching where the teacher is qualified and the learner is eligible. For example, a learner in Germany may attend a Uganda curriculum class taught from South Africa.

Record curriculum version, grade range, subject, topic, outcomes, instructor, visibility, institution, capacity, entitlement and start/end instants. Store instants in UTC and retain the originating IANA time zone for recurring schedules. Render local times and reminders correctly through daylight-saving transitions. Detect time conflicts across authorized contexts without exposing private details.

Support independent classes, restricted school classes, revision, examination preparation, tutoring and bootcamps. Present international learning events in the global experience. Recheck eligibility when a learner joins.

## 11. Assignments, exercises and projects

Validate curriculum version, grade, subject, topics, outcomes, competencies, assessment framework, class or enrollment, teacher assignment and deadline. A Kenya assignment may only appear under Uganda after authorized adaptation, approval and assignment under the Uganda framework.

```text
Enrollment → Subject → Learning outcome → Assignment issued
→ Submission → Marking and feedback → Competency evaluation
→ Academic progress → Personalized recommendations
```

Carry the originating context through every stage, including delayed grading and offline submissions. Preserve Maple's learner AI rules. Withhold prohibited pre-submission hints and answers. Provide approved explanations, methodologies and resources after submission.

## 12. Examination and past paper architecture

| Curriculum | Applicable examination experience |
|---|---|
| Uganda | Relevant UNEB examinations and assessments |
| Kenya | Relevant KNEC assessments and approved transition examinations |
| Cambridge | Applicable Cambridge qualifications |
| IB | Relevant programme assessments |
| Other curricula | Their published assessment frameworks |

```text
Curriculum → Assessment authority → Qualification → Examination year
→ Subject → Paper number, practical or project → Matching marking scheme
```

Store version, paper code, format, maximum marks, duration, marking scheme, grading policy and rights. Configure simulator timing, sections, question types, compulsory and optional questions, mark allocation, practical requirements, submission, feedback and review from the relevant policy. Distinguish released official papers, Maple mocks and teacher assessments in catalogs and reports. Never silently substitute a different grading policy.

# Part E — Career guidance and personalized learning

## 13. Curriculum-specific Career Compass

Base academic preparation on the learner's selected education system. A Canadian resident studying Uganda's curriculum and interested in medicine should receive guidance on their Uganda subjects, progression, examinations and performance. Evaluate destination universities against that actual qualification. A Kenya curriculum learner pursuing the same goal should see the relevant Kenyan pathways.

| Career Compass feature | Required alignment |
|---|---|
| Career dashboard | Current curriculum and goals |
| Interests and strengths | Learner evidence and preferences |
| Career explorer | Global careers with curriculum-specific preparation |
| Subject selection and pathways | Current curriculum |
| Counselors | Appropriate curriculum expertise |
| University discovery | Global institutions |
| Programme eligibility | Current qualification and verified destination requirements |
| Scholarships | Applicable qualification and eligibility |
| Application planner | Selected destination and qualification |
| Career events | Relevant local and international opportunities |

Support exploration across Uganda, Kenya, Canada, the UK, the US, Australia and other supported destinations. Keep global opportunities distinct from academic prerequisites. Show “Eligibility requires verification” when equivalency evidence is missing. Never invent requirements or guarantee admission. Apply existing Career Compass entitlements.

## 14. Skill tree and competency mastery

Maintain an independent tree for each enrollment.

```text
Learner
├── Uganda → Mathematics → Topic → Competency → Evidence
└── Kenya → Mathematics → Strand → Specific learning outcome → Evidence
```

**Mastery evidence** includes completed and passed assignments, exercises and past papers, verified assessments, demonstrated learning outcomes and approved competency projects.

**Engagement evidence** includes books read, reading time, videos watched, live attendance, Study Squad contributions, revision activity and learning consistency. Keep engagement distinct from demonstrated mastery.

Python analyzes scoped evidence to identify strengths, gaps, missing prerequisites, intervention needs, exercises, lessons, tutors, exam readiness, progress forecasts and career preparation gaps. Preserve enrollment and curriculum version through feature extraction and result retrieval. Go validates the result context before display. Cross-curriculum mappings may support diagnostic advice. Never automatically transfer formal grades, mastery or official credit.

## 15. Search and recommendations

Apply enrollment, curriculum version, grade applicability, subject, publication status, entitlement and institution visibility before ranking. Respect language preferences. Apply restrictions to suggestions, snippets, thumbnails, result counts and recommendations as well as full resources.

A Uganda Senior 3 search for **Photosynthesis** should return compatible books, revision notes, videos, exercises, exam questions, tutors and live classes. If none qualify, show a useful empty state. Never broaden academic results to another curriculum to fill the page.

Separate learning resources, teachers and tutors, schools and international opportunities into clearly labeled search scopes. Global school results must remain independent of the academic filter.

# Part F — Global School Network and international learning

## 16. Establish a global Maple School Network

Allow eligible learners to discover participating Maple schools across countries and curricula. Show published school profiles, approximate location, curricula, facilities, academic offerings, verified achievements, projects, innovations, extracurricular activities, teaching approaches, events, cultural exchanges, exhibitions, science fairs, clubs and competitions.

Proposed expanded navigation:

```text
School Network
├── Discover Schools
├── Explore by Country
├── Recommended Schools
├── International Classrooms
├── School Projects
├── Global Learning Events
├── Academic Exchange
├── Competitions
├── Exam Centres
├── Saved Schools
└── My Applications
```

Country and curriculum filters are optional discovery tools. Provide a clear way to view all eligible schools. Viewing or saving a school must never enroll the learner or disclose their identity to that school.

## 17. International Classroom Experience

Provide an approved, moderated way to experience how teachers and learners elsewhere approach shared subjects. For example, a Uganda Senior 3 learner exploring environmental conservation could join a Kenyan school's international event.

1. View the participating school's published profile.
2. Read the event description, participating countries, host details and local start time.
3. Check eligibility and required consent.
4. Register for the specific event.
5. Enter the moderated classroom after an access check.
6. Participate in permitted academic discussion.
7. Complete an optional collaborative activity.
8. Receive an approved participation record.

Limit access to the event and its approved shared materials. Participation must leave the original enrollment, school membership, grades, regular assignments and mastery unchanged. Academic credit requires separately approved outcome alignment, authorized assessment and evidence under the learner's own curriculum.

## 18. Global Study Squads and academic collaboration

| Feature | Curriculum Study Squad | Global Study Squad |
|---|---|---|
| Membership | Compatible academic context | Eligible international participants |
| Discussion | Curriculum-specific | Shared academic interests |
| Resources | Approved curriculum materials | Approved exchange materials |
| Examination preparation | Applicable examination system | Separate from regular exam preparation |
| Mastery | Verified assessment evidence | No automatic mastery |
| Moderation | Required | Required |
| Educational focus | Required | Required |

Support mathematics problem-solving, conservation, robotics, creative writing, science projects, entrepreneurship, public speaking and cultural studies. Keep collaboration subject-focused. Avoid unrestricted social feeds, popularity rankings, follower competitions and unrelated engagement features.

## 19. Child safeguarding and international privacy

Schools may receive privacy-protected aggregate views, saves, recommendation statistics, moderated anonymous feedback and participation counts. Suppress small groups that could identify individuals. Share identifiable application or enrollment information only through separately authorized transactions.

Prohibit school access to independent learner directories, identity searches, individual browsing histories, personal contacts, precise location, private academic performance, identifiable discovery exports and unsolicited private outreach to minors. Preserve equivalent discovery protections for independent teachers.

Use age-appropriate eligibility, guardian consent where required, verified hosts, controlled entry, moderated communication, reporting, blocking, escalation, restricted participant details, controlled sharing of learner work and appropriate attendance and moderation audit records. A host's event permissions must never confer permanent access to participant profiles.

# Part G — Multiple curriculum enrollments

## 20. Support multiple curricula under one account

Proposed optional switcher:

```text
MY CURRICULA
✓ Uganda National Curriculum — Senior 3 — Primary
  Cambridge International — IGCSE Mathematics — Additional
  Kenya Curriculum — Archived

+ Add another curriculum
  Manage curricula
```

Maintain independent subject selections, grades, years, calendars, plans, progress, assignments, assessments, examination records, skill trees, reading history, saved resources, career preparation, certificates and achievements. Govern additional access through existing subscription and institution entitlements.

### Switching sequence

1. Validate the requested enrollment, user, institution and entitlement in Go.
2. Preserve drafts and reading positions under their original enrollment.
3. Establish the authorized context for this view. Keep the preferred default separate from the enrollment used on individual requests.
4. Cancel old requests and isolate caches. Ignore late responses from the previous context.
5. Change terminology, calendar, subject navigation and visible context together.
6. Retrieve the correct resources, assignments, examinations, progress, analytics, Career Compass, tutor recommendations and dashboard.
7. Show a neutral loading state during transition. On failure, restore the previous authorized context or show a safe selection screen.

Never briefly render another curriculum's information. A request made in one browser tab must not silently change the enrollment used for a submission in another tab.

## 21. Changing country of residence

Allow relocation through Settings. Update residence, suggest a time zone change and review regional billing separately. Preserve curricula, grade, subjects, reading and video positions, assignments, exams, progress, certificates, applicable school memberships and global discovery access. Recheck media rights as required without rewriting learning history. Moving from Uganda to Canada must never automatically reenroll a learner.

Provide separate controls for adding, switching, archiving or requesting a transfer of an enrollment. Preserve historical results and require explicit authorization for institution-managed changes.

# Part H — Teachers, schools and parents

## 22. Independent teacher architecture

Store residence, teaching curricula, authorized grades and subjects, qualifications, curriculum-specific verification, time zone, teaching availability and payout configuration independently. A teacher in Rwanda may teach multiple curricula when appropriately verified.

Require approved alignment before publishing recorded lessons, books, teaching notes, assignments, exercises, live classes, examination questions, projects, revision materials and educational Shorts. Review each mapping independently. Restrict institution teachers to authorized classes and learners. Preserve independent tutor boundaries.

## 23. Institution architecture

```text
Maple International School
├── Uganda curriculum
│   └── Classes, teachers, subjects, assessments and report cards
├── Cambridge International
│   └── Classes, teachers, subjects, assessments and report cards
└── Shared administration
    ├── Finance and accounting
    ├── Human resources and admissions
    ├── Institution settings
    └── School Network
```

Allow multiple offered curricula independently of the school's country. Maintain separate calendars, pathways, class structures, assessment rules and reports within one institutional ERP. Filter academic reports by curriculum, year, term, class, stream, subject, teacher and learner. Avoid averaging incompatible grading systems.

## 24. Parent portal

| Example child | Curriculum | Class |
|---|---|---|
| Amina | Uganda | Senior 3 |
| Daniel | Kenya | Grade 7 |
| Sarah | Cambridge | IGCSE |

On child switch, verify the active guardian relationship and enrollment. Refresh curriculum, class, assignments, calendar, attendance, performance, assessment terminology, messages, fees and recommendations. Prevent late responses or cached records from appearing under another child.

# Part I — Database and backend implementation

## 25. PostgreSQL database restructuring

Audit the existing schema and migrations first. Reuse suitable tables and foreign keys. The following logical entities describe responsibilities, with physical names subject to the current schema.

### 25.1 Core configuration

| Proposed entity | Responsibility |
|---|---|
| `countries`, `user_profiles` | Geography, residence and preferences |
| `curricula`, `curriculum_versions` | Curriculum identity and versioned structure |
| `curriculum_jurisdictions` | Geographical associations without enrollment restrictions |
| `curriculum_recommendations` | Optional residence-based suggestions |
| `education_levels`, `grade_levels` | Levels and classes |
| `curriculum_subjects`, `curriculum_topics` | Subjects, learning areas, topics and strands |
| `learning_outcomes` | Curriculum-specific outcomes |
| `assessment_frameworks`, `grading_policies` | Assessment configurations and grading rules |
| `academic_calendars` | Applicable calendar versions |
| `user_billing_profiles` | Independent billing configuration |

### 25.2 Enrollment entities

| Proposed entity | Responsibility |
|---|---|
| `learner_curriculum_enrollments` | Learner, version, learning context, institution, status and period |
| `learner_subject_enrollments` | Subjects attached to the enrollment |
| `teacher_curricula` | Teaching authorization |
| `institution_curricula` | School offerings |
| `academic_context_preferences` | Preferred active and primary enrollments |
| `curriculum_transfer_history` | Historical changes |
| `curriculum_equivalencies` | Reviewed academic mappings |

### 25.3 Resource and analytics entities

| Proposed entity | Responsibility |
|---|---|
| `resource_curriculum_mappings` | Resource alignment |
| `video_curriculum_mappings` | Video alignment, if separate storage is needed |
| `assessment_curriculum_mappings` | Assessment applicability |
| `learner_progress` | Enrollment-specific progress |
| `competency_evidence`, `learner_mastery` | Outcome evidence and mastery |
| `career_academic_requirements` | Qualification-dependent preparation |
| `curriculum_resource_approvals` | Approval history |

### 25.4 Global networking entities

Use existing equivalents of `school_network_profiles`, `international_learning_events`, `global_academic_groups`, `academic_exchange_participants`, `school_collaboration_projects`, `network_moderation_records` and `network_privacy_preferences`.

### Database integrity

- Store residence independently from academic enrollment. Allow curricula associated with multiple countries or no single jurisdiction.
- Require valid enrollment and version references. Enforce consistent version, grade, subject and outcome relationships with constrained foreign keys or equivalent integrity checks.
- Prevent duplicate active enrollments for the same logical context and duplicate subject allocations. Handle independent enrollments with a null institution explicitly.
- Preserve historical versions and tenant isolation. Retain resource approvals, corrections and enrollment change history.
- Index common enrollment, tenant, curriculum version, subject and resource lookups. Measure query plans with representative data.

## 26. Go backend services

Go owns authentication, authorization, onboarding, operational transactions, assessment records, API responses and authoritative writes. Python uses scoped analytical copies for insights and recommendations.

```text
CountryService                  CurriculumCatalogService
CurriculumVersionService        AcademicContextService
CurriculumEnrollmentService     CurriculumSwitchService
SubjectEnrollmentService        CurriculumResourceService
AcademicSearchService           AssessmentService
AcademicProgressService         CareerGuidanceService
TeacherCurriculumService        InstitutionCurriculumService
GlobalSchoolNetworkService      InternationalLearningService
EntitlementService
```

Reuse internal packages in the existing Go architecture. Resolve account, portal, authorized enrollment, version, school, subject eligibility, entitlement, publication and mapping before each relevant operation. Apply the same checks to direct links, previews, downloads, signed media access and background jobs.

Return an actionable validation error for incompatible selections, an access denial for unauthorized operations and a recoverable conflict when enrollment configuration changes. Never silently substitute a different curriculum.

## 27. Proposed API contracts

Adapt to Maple's existing OpenAPI naming and regenerate typed clients when contracts change.

| Method | Route | Purpose |
|---|---|---|
| GET | `/api/v1/countries` | Residence options |
| GET | `/api/v1/curricula` | Complete published catalog |
| GET | `/api/v1/curricula/recommended` | Optional ranking |
| GET | `/api/v1/curricula/{id}/levels` | Applicable levels |
| GET | `/api/v1/curricula/{id}/grades` | Eligible grades |
| GET | `/api/v1/curricula/{id}/subjects` | Grade-specific subjects and choice rules |
| GET | `/api/v1/learner/enrollments` | Authorized enrollments |
| POST | `/api/v1/learner/enrollments` | Idempotent enrollment confirmation |
| PUT | `/api/v1/learner/active-context` | Validate and select enrollment |
| GET | `/api/v1/learner/dashboard` | Contextual dashboard |
| GET | `/api/v1/learner/library` | Approved books and resources |
| GET | `/api/v1/learner/videos` | Compatible video catalog |
| GET | `/api/v1/learner/live-classes` | Eligible classes |
| GET | `/api/v1/learner/assignments` | Assigned work |
| GET | `/api/v1/learner/examinations` | Applicable examinations |
| GET | `/api/v1/learner/past-papers` | Applicable papers |
| GET | `/api/v1/learner/progress` | Enrollment-specific evidence |
| GET | `/api/v1/learner/careers` | Qualification-aware guidance |
| GET | `/api/v1/learner/recommendations` | Scoped recommendations |
| GET | `/api/v1/network/schools` | Published global discovery |
| GET | `/api/v1/network/events` | Eligible international events |
| PATCH | `/api/v1/profile/residence` | Residence change only |

Carry the selected enrollment on academic requests and validate it server-side. Global endpoints enforce independent publication, consent and safeguarding rules. They must not inherit a blanket academic curriculum filter.

# Part J — Caching, offline learning and performance

## 28. Curriculum-aware frontend caching

Avoid a shared academic key such as:

```typescript
["library"]
```

Use the authorized context and relevant filters:

```typescript
[
  "library",
  userId,
  enrollmentId,
  curriculumVersionId,
  institutionId,
  gradeId,
  subjectId,
  filters
]
```

Apply equivalent isolation to dashboard, assignments, search, videos, lessons, progress, exams, recommendations, Career Compass, tutor discovery and notifications. Include role and selected child where applicable. Keep shared catalog caches separate from personalized results. Invalidate access-sensitive caches on membership or entitlement changes and logout. Test delayed responses across tabs and devices.

## 29. Offline learning

Preserve Premium-only secure offline access. Bind each protected package to the authorized learner, applicable device license, enrollment, curriculum version, resource ID, content version, entitlement and expiration.

- Enforce a maximum 168-hour offline license.
- Require manual online reauthorization after expiration. Never silently renew.
- Reuse identical encrypted media unless missing, corrupted or changed.
- Keep content in protected Maple-managed storage.
- Show only resources authorized for the current context. Preserve valid packages belonging to other authorized enrollments.
- Synchronize progress automatically when connected, against its originating enrollment. Deduplicate retried events.
- Prevent another account from opening protected packages after logout.

## 30. Performance requirements

| Operation | Proposed acceptance target |
|---|---:|
| Cached country selector | Under 100 ms |
| Cached curriculum selector | Under 200 ms |
| Curriculum switch visual response | Under 100 ms |
| Cached workspace switch | Under 300 ms |
| Standard academic API p95 | Under 300 ms |
| Cross-curriculum data leakage | Zero |
| Duplicate enrollments | Zero |
| Unauthorized resource access | Zero |
| Concurrent load testing | At least 1,000 users |

Document the dataset, devices, cache state, network conditions, workload and error rate. Fetch metadata progressively, paginate filtered catalogs, reuse versioned metadata and keep Python analytics off the critical registration and navigation paths. Never load the full library to filter it on the client. Prevent stale content flashes.

# Part K — Maple Command

## 31. Create centralized curriculum administration

Extend the existing administration interface with the following proposed structure.

```text
Maple Command
├── Countries & Regions
│   ├── Supported countries and regional preferences
│   └── Time zones and billing configurations
├── Curriculum Management
│   ├── Overview and versions
│   ├── Education levels, classes and grades
│   ├── Subjects, topics and strands
│   ├── Learning outcomes and subject combinations
│   └── Academic calendars and reviewed equivalencies
├── Academic Resources
│   ├── Books, videos and notes
│   ├── Assignments, exercises and past papers
│   └── Resource alignment and coverage
├── Assessment Management
│   ├── Examination bodies and qualifications
│   ├── Grading policies and assessment frameworks
│   └── Examination calendars
└── Global School Network
    ├── Participating institutions and international events
    ├── Academic exchanges
    └── Moderation and safeguarding
```

### Content coverage dashboard

Show supported grades, subject count, topics, outcomes, approved textbooks, recorded lessons, exercises, assessments, past papers, verified teachers, active learners, participating institutions, missing resources and outstanding reviews. Show counts and denominators for coverage. A suggested measure is the percentage of required outcomes with at least one approved resource of a selected type. Mark missing denominators as unavailable.

Allow drill-down through jurisdiction where applicable, curriculum, version, grade, subject, topic and outcome. Include international curricula without a single country of origin. A populated grade list alone does not establish resource coverage.

### Publication workflow

Draft → Curriculum mapping → Academic review → Validation → Approval → Publication → Monitoring → Versioning or archival.

Record the approving user, time, version and scope. Revoke unpublished mappings from search and recommendations while retaining authorized historical records.

# Part L — Migration and backward compatibility

## 32. Audit existing Maple functionality

Start with a read-only review. Record the file, query, affected role, current behavior, intended change and regression test for each dependency.

- Identify automatic assignments based on residence, hardcoded Uganda defaults and automatic Kenya enrollment.
- Inspect grade lists, resources, video queries, search results, career guidance, academic progress, recommendations, offline packages and cache keys.
- Find global discovery queries that unintentionally restrict school results to the active curriculum.
- Trace direct URLs, notifications, background jobs, exports and downloads as well as visible screens.

### Migration sequence

1. Use an isolated non-production PostgreSQL copy. Preserve unrelated work.
2. Record baseline counts and identifiers for accounts, schools, enrollments, Uganda grades, content ownership, assignments, submissions, results, payments and subscriptions.
3. Apply additive schema changes and retain compatibility with existing records.
4. Backfill enrollment relationships using reliable academic evidence. Never infer curriculum solely from residence.
5. Flag conflicting records for review. Keep unclassified resources out of published catalogs until mapped.
6. Run the migration twice to prove idempotency. Compare counts, sample relationships, duplicate checks, orphan checks and historical results.
7. Test old and new application readers during the transition. Switch academic queries to validated context resolution.
8. Rehearse rollback using an isolated copy. Preserve new records, disable affected features if necessary and prevent fallback to unscoped queries.
9. Document exceptions and a controlled release plan. Do not modify production during implementation or testing.

# Part M — Mandatory end-to-end acceptance testing

## 33. Cross-country registration tests

Use isolated test accounts and published test configurations. For unavailable production curricula use clearly identified non-production fixtures.

| Test | Residence | Curriculum | Expected workspace |
|---|---|---|---|
| 01 | Canada | Uganda | Uganda |
| 02 | Uganda | Kenya | Kenya |
| 03 | Kenya | Uganda | Uganda |
| 04 | UK | Cambridge | Cambridge |
| 05 | USA | Kenya | Kenya |
| 06 | Uganda | IB | Applicable IB programme |
| 07 | Rwanda | Uganda | Uganda |
| 08 | Kenya | Cambridge | Cambridge |

For each account verify the full academic experience. Use distinctive records in each curriculum and one shared resource with a single approved mapping. Assert both expected inclusions and forbidden exclusions in API responses, counts and UI.

## 34. Curriculum isolation acceptance tests

- [ ] Signup allows independent country and curriculum selection.
- [ ] Changing residence preserves curriculum and academic history.
- [ ] Correct education levels appear.
- [ ] Correct grades appear.
- [ ] Correct subjects appear.
- [ ] Compulsory subjects and valid choices are enrolled once.
- [ ] The correct academic calendar loads.
- [ ] Dashboard data and drill-downs match the active curriculum.
- [ ] Library contains only authorized, approved resources.
- [ ] Video library contains only approved curriculum lessons.
- [ ] Live classes are compatible and display the correct local time.
- [ ] Assignments belong to the correct enrollment.
- [ ] Exercises match the selected curriculum.
- [ ] Examinations match the selected framework.
- [ ] Past papers match the correct qualification.
- [ ] Marking schemes match the correct papers.
- [ ] Academic search, counts and suggestions respect curriculum boundaries.
- [ ] Recommendations never fall back to an unrelated curriculum.
- [ ] Career guidance uses the correct academic requirements.
- [ ] Tutors have the applicable curriculum authorization.
- [ ] Skill trees remain independent.
- [ ] Progress remains accurate after curriculum switching.
- [ ] Offline resources remain isolated and respect the 168-hour license.
- [ ] Direct links and media requests enforce academic authorization.
- [ ] Old cached data and delayed responses never appear in the new curriculum.
- [ ] Subscription and institution permissions remain enforced.
- [ ] Concurrent signup retries create no duplicate enrollments.
- [ ] An approved shared asset remains hidden under an unapproved mapping.
- [ ] Parent and teacher context switches preserve child and class boundaries.
- [ ] Two browser tabs cannot redirect each other's academic submissions.

## 35. International School Network acceptance tests

- [ ] Uganda curriculum learners can discover participating Kenyan schools.
- [ ] Kenya curriculum learners can discover participating Ugandan schools.
- [ ] School discovery works across supported countries.
- [ ] Learners can explore schools offering other curricula.
- [ ] Eligible learners can join approved international events.
- [ ] International collaboration preserves academic enrollments.
- [ ] School discovery does not expose private learner information.
- [ ] Schools cannot access unrestricted independent learner directories.
- [ ] Cross-country communication follows safeguarding controls.
- [ ] International events do not automatically change official grades.
- [ ] Global collaboration does not insert unrelated content into academic recommendations.
- [ ] School Network interactions remain educational and moderated.
- [ ] Event access expires without leaving private school access behind.

## 36. Full academic journey acceptance test

Use a learner residing in Canada who studies Uganda Senior 3. Run the journey on web, iOS and Android using real non-production data.

1. Register with Canada as the country of residence.
2. Independently choose Uganda's curriculum.
3. Select Senior 3.
4. Enroll in applicable subjects.
5. Open the Uganda academic dashboard.
6. Access the Mathematics library.
7. Read a Uganda-aligned textbook.
8. Watch a related recorded lesson.
9. Receive an appropriate assignment.
10. Submit the assignment.
11. Receive feedback.
12. Verify the expected competency update.
13. Receive relevant revision recommendations.
14. Practice applicable Uganda examination questions.
15. Explore a career pathway based on the learner's qualification.
16. Discover a participating Kenyan school.
17. Attend an approved international exchange when the event extension is enabled.
18. Return to the unchanged Uganda workspace.
19. Change residence to the United Kingdom.
20. Confirm original history, progress, enrollments and certificates remain intact.
21. Add a second authorized curriculum when multiple enrollments are enabled.
22. Switch to the additional curriculum.
23. Check every academic module for incorrect content or records.
24. Switch back to Uganda.
25. Compare original records and progress with the baseline. Verify that no records were lost or improperly transferred.

Run extension scenarios when those features are enabled. Mark unavailable scenarios as pending or out of release scope and never report an unexecuted test as passed.

# Part N — Implementation sequence

## 37. Execute implementation in the following order

| Phase | Deliverable |
|---|---|
| 1 | Existing architecture and dependency audit |
| 2 | Independent country and curriculum data models |
| 3 | Academic context and authorization services |
| 4 | Database migrations and historical enrollment mapping |
| 5 | Signup and onboarding redesign |
| 6 | Learner curriculum switching where enabled |
| 7 | Library and resource isolation |
| 8 | Recorded lessons and live class isolation |
| 9 | Assignments, assessments and examinations |
| 10 | Academic search and recommendations |
| 11 | Career guidance and competency analytics |
| 12 | Teacher, institution and parent integration |
| 13 | Global School Network and approved international collaboration |
| 14 | Maple Command administration |
| 15 | Offline synchronization and cache isolation |
| 16 | Automated regression and performance testing |
| 17 | Final acceptance audit and controlled release plan |

## 38. Final deliverables

- [ ] Architecture documentation and database relationships.
- [ ] Migration files, reconciliation report and rollback procedure.
- [ ] Updated API documentation and typed clients.
- [ ] Implemented web, iOS and Android frontend changes.
- [ ] Implemented Go backend services.
- [ ] Updated Python analytics and context validation.
- [ ] Curriculum resource mapping and content coverage inventory.
- [ ] Curriculum-specific access-control matrix.
- [ ] Global School Network permission matrix.
- [ ] Automated unit, integration and end-to-end test results.
- [ ] Performance and concurrency measurements.
- [ ] Before-and-after screenshots.
- [ ] Outstanding defects, unverified scenarios and limitations.
- [ ] Deployment instructions and release scope.

For each feature verify the data source, permissions, navigation, persistence, academic workflow and downstream results. Include the tested branch or commit and commands. Report failures and blocked tests separately.

## 39. Final implementation directive

**Maple must operate as one global online school with multiple independent academic systems and one shared international educational community.**

A learner can live in one country, follow another country's curriculum, learn from qualified teachers worldwide and safely experience other schools. The selected curriculum governs every academic feature. Residence changes preserve academic records. International participation never silently changes enrollment, grades or mastery.

Keep country and curriculum configuration separate throughout the architecture. Adding a future curriculum should primarily require verified structures, content mappings, assessment policies, resources and configuration. Preserve existing Uganda functionality and the approved Maple experience.
