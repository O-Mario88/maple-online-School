# Maple Online School | Kenya curriculum implementation instructions
**Developer handoff for Codex or Claude Code · Upper Primary through Senior School · Grades 4–12**

## 1. Required outcome and priority

Implement the Kenyan KICD competency-based curriculum in Maple's shared academic platform. Deliver a working vertical journey from registration to learning, assessment, progress, reporting and career guidance. Use the current global curriculum specification for shared architecture. Apply this document wherever the earlier Kenya SQL, Go examples, UI instructions or test fixtures conflict with it.

**The first Kenyan class on Maple is Grade 4.** This is Maple's product boundary. Preserve Uganda's existing P4–S6 offering. Never infer academic equivalence from similar ages, names or numeric grades.

| Kenyan level | Stable codes | Learner-facing names | Calendar group |
|---|---|---|---|
| Upper Primary | G4, G5, G6 | Grade 4, Grade 5, Grade 6 | PRIMARY_JUNIOR |
| Junior School | G7, G8, G9 | Grade 7, Grade 8, Grade 9 | PRIMARY_JUNIOR |
| Senior School | G10, G11, G12 | Grade 10, Grade 11, Grade 12 | SENIOR_SECONDARY |

Model all nine grades. Separate structural presence, verified curriculum coverage, availability for preview and eligibility for enrollment. Open each grade only for its applicable cohort and published offering. For the proposed 2027 intake, support the pioneer Grade 11 cohort and keep ordinary Grade 12 enrollment closed until applicable. Do not use the server's year alone to activate grades.

### Enforce the minimum grade everywhere

- Exclude PP1, PP2, Grade 1, Grade 2 and Grade 3 from active Kenyan signup, grade switches, school cohort generation, admissions, teacher offerings, templates, dropdowns, search, marketing catalogs, resource creation, plans, recommendations, examination prep, downloads, analytics denominators and public API options. Exclude the Grade 3 assessment from the active catalog.
- Reject disallowed identifiers through direct URLs, bulk imports, mobile requests, scheduled jobs and administrative publishing. Resolve aliases to canonical grades before checking eligibility. Validate membership in the explicit allowed grade set. Never sort or compare grade codes as strings.
- If earlier records exist, retain authorized historical access and audit evidence. Never relabel a Grade 3 learner as Grade 4, rewrite marks or silently delete records. An institution serving younger pupils can register its supported Grade 4+ cohorts.
- Keep legacy 8-4-4 and KCSE in a separate historical catalog. Do not show Form 4 as a CBE grade, substitute KCSE for Senior School exams or enable new legacy admissions by default. Preserve existing authorized legacy services. If a separate transition offering is enabled, give it its own eligibility, expiry, version and reporting policies.
- Keep any stage-based programme independently configured. Do not infer a stage from a disability, map a stage to a numbered grade or use it to bypass the product boundary.

## 2. Audit the branch and establish ownership

1. Inspect repository guidance, active branch, uncommitted changes, Go services, OpenAPI, migrations, seed commands, content ingestion, web and Expo routes, analytics jobs, object storage and tests. Preserve unrelated work.
2. Trace a working Uganda P4 learner from signup to the reader, assignment, result, progress and parent report. Record reusable components and every place where Uganda, UNEB, P4, KES, UGX or a fixed academic year is assumed.
3. Produce a change inventory with actual file, query, owning service, proposed change and test. Reuse existing entities and choose the next available migration number. The sample migration number and route names in the notes are illustrative.
4. Use isolated local or staging PostgreSQL and test storage. Do not run builds, seeds, migrations, payment tests or load tests against production.
5. Go owns identity, authorization, enrollment, content access, grading, workflows and authoritative writes. Python uses scoped analytical copies for recommendations, diagnostics and forecasts. Keep web, iOS and Android on shared typed API contracts. Extend the existing Maple design system and navigation.

## 3. Separate residence from curriculum

Ask for country of residence and curriculum on separate signup steps. Keep residence, billing country, preferred language, time zone, school membership and academic enrollment independent.

| Action | Required result |
|---|---|
| Select Kenya as residence | Save the geographical preference. Keep the entire published curriculum catalog available. |
| Select Kenya curriculum while living in Uganda, Canada or elsewhere | Load the same published KICD academic structure for that version and grade. |
| Select Uganda curriculum while living in Kenya | Retain Uganda grades, materials, terminology, assessments and progression. |
| Change residence later | Preserve enrollment, subjects, purchases, marks, reading positions and certificates. Offer a time zone review separately. |
| Choose a Kenyan school | Verify membership and offered programme. Browsing a school does not create membership. |

Use a stable curriculum ID such as `KE_KICD_CBE` or the existing equivalent. Resolve old aliases such as `KICD_CBC` to the same identity. Use `KE` as jurisdiction metadata. A country code cannot be the primary key for the curriculum catalog. Do not create a second Kenyan program just to rename an existing one.

Use Africa/Nairobi for Kenyan academic calendar boundaries. Convert scheduled instants to the learner's chosen zone. KES can be a Kenyan institution's approved financial default. Selecting KICD must never change a Canadian learner's billing profile, activate a payment provider or convert an existing subscription.

## 4. Verify and version the source material

Use the reference register in section 18. For every grade and learning area obtain the applicable KICD design, including the correct revision and approved adaptations. Check Ministry circulars for enrollment rules and school combinations. Check KNEC instructions for assessment details. A catalog listing establishes that a design exists. It does not establish that the subject is compulsory.

Record publisher, title, URL, issue date, effective cohort, document revision, page or section, retrieval date, checksum, source rights, importer version, reviewer and approval date. Maintain a discrepancy register. If two sources disagree, retain both records, resolve against the applicable authority and effective date, and withhold only the disputed mapping or rule. Never invent missing topics, national codes, examination dates or grading thresholds.

Maple Command workflow: Draft → Validated → Academic review → Approved → Scheduled → Published → Superseded or archived. Published versions are immutable. Issue a new revision with a change summary and explicit cohort applicability. Keep historical enrollments and reports pinned to their original versions.

## 5. Learning areas and enrollment rules

### 5.1 Upper Primary — Grades 4, 5 and 6

Use the following standard eight-slot configuration as the initial validation fixture. Verify each individual grade against its applicable design and timetable before publishing. Assign six fixed areas plus one eligible choice in each of two groups.

| Slot | Learning area | Behavior |
|---|---|---|
| 1 | English | Required |
| 2 | Kiswahili or applicable Kenya Sign Language alternative | One authorized language route |
| 3 | Mathematics | Required |
| 4 | Science and Technology | Required |
| 5 | Agriculture | Required, retain the official revision's title and nutrition outcomes |
| 6 | Social Studies | Required |
| 7 | Creative Arts | Required |
| 8 | Religious Education | One applicable CRE, IRE or HRE option |

Use separate Grade 4, 5 and 6 designs. Do not copy Grade 4 outcomes into subsequent grades. Where a design uses Agriculture and Nutrition or another revised label, retain the precise title and store aliases for search. Load additional languages only where officially applicable and offered. Never automatically enroll a learner in every language listed by KICD.

Grade 4 should open directly into age-appropriate resources and foundational exercises after confirmation. Grade 5 should show its own progression and relevant prior evidence. Grade 6 should include authorized KPSEA preparation and transition guidance. Keep compulsory learning-area counts distinct from the number of national assessment papers.

### 5.2 Junior School — Grades 7, 8 and 9

Use the standard nine-slot fixture, with seven fixed areas and two resolved choice groups.

| Slot | Learning area | Behavior |
|---|---|---|
| 1 | English | Required |
| 2 | Kiswahili or applicable Kenya Sign Language alternative | One authorized language route |
| 3 | Mathematics | Required |
| 4 | Integrated Science | Required |
| 5 | Agriculture | Required, use the applicable official title |
| 6 | Social Studies | Required |
| 7 | Pre-Technical Studies | Required |
| 8 | Creative Arts and Sports | Required |
| 9 | Religious Education | One applicable CRE, IRE or HRE option |

Keep KSL eligibility and accessible resources aligned with the applicable programme. Never infer religious education from a learner's identity, name or location. Use an approved exception or accommodation where applicable. Store the selected subject and restrict access to selection data.

Grades 7 and 8 must preserve school-based assessment evidence by subject, year and component. Grade 9 must support KJSEA preparation, pathway exploration and combination planning. Junior learners may explore future pathways without receiving a Senior School enrollment.

### 5.3 Senior School — Grades 10, 11 and 12

Model STEM, Social Sciences and Arts & Sports Science as pathways, with official tracks and dated combination codes. Retrieve the approved set for the cohort, then intersect it with the institution's offerings or Maple's supported independent packages.

The initial configuration from the brief includes English, Kiswahili or an authorized KSL alternative, the applicable Mathematics course and Community Service Learning, plus a three-subject combination. Verify the applicable compulsory, examinable and supporting-activity classifications separately. Do not treat every scheduled activity as an exam paper.

- Model the Core and Essential Mathematics rules explicitly. In the supplied STEM fixture lock Core Mathematics. In other pathways expose only choices permitted by the current official rule. Where mathematics appears in combination metadata, prevent double enrollment.
- Keep PE, ICT skills, pastoral programmes and similar supporting activities separately classified where applicable. Do not infer a student's national assessment load from timetable entries.
- Build the subject catalog from the current official designs. Include available sciences, applied and technical studies, languages, humanities, religious education, business, creative arts and sports. Do not freeze the original proposal's subject counts or exclude an officially permitted cross-disciplinary combination.
- Require a valid combination code. Allow learners to search by code, track or subject. If individual subject chips are used, progressively narrow the available valid combinations. Three distinct subjects alone are insufficient. A school may narrow its offerings but cannot authorize a nationally invalid combination.
- Show a read-only confirmation of required subjects, resolved options, combination code, pathway, school availability and outstanding requirements. Handle a change of pathway by clearing incompatible selections.
- Record the choice as a Maple enrollment or study plan. Do not claim to submit national placement requests. Separate school-confirmed placement from learner preference.

## 6. Import the actual KICD curriculum tree

Use the hierarchy below for every active grade and learning area.

```text
Curriculum → Version → Level → Grade → Learning Area or Subject
  → Strand → Sub-Strand → Specific Learning Outcome (SLO)
    → Approved resources, activities, assessments and mastery evidence
```

Store official order, source page, design revision and status on the governed node or its source relationship. Capture suggested lessons, Key Inquiry Questions, learning experiences, competencies, values, pertinent and contemporary issues, assessment guidance, rubrics and links to other learning areas where present. Preserve adaptations and language variants.

Use stable internal keys when the source has no official code. Distinguish them from official KICD numbering. Preserve source wording only where authorized. Keep Maple-produced explanations, examples and teacher plans separately attributed. Do not manufacture term allocations by dividing the strands into thirds. Use published allocations or an approved scheme of work.

### Import contract

Provide an authorized dry-run and commit workflow through Maple Command. Support reviewed JSON from the existing textbook alignment workflow, including manually supplied NotebookLM exports. No automatic third-party upload is required. Treat generated output as an unverified draft.

```json
{
  "schema_version": 1,
  "curriculum_code": "KE_KICD_CBE",
  "curriculum_version": "TEST-ONLY",
  "grade_code": "G4",
  "subject_code": "KE_MATH",
  "source": {"document_id": "fixture-01", "page": 1},
  "strand": {
    "code": "TEST.S1",
    "title": "Fixture strand",
    "sub_strands": [{
      "code": "TEST.S1.1",
      "title": "Fixture sub-strand",
      "suggested_lessons": 2,
      "kiqs": [],
      "core_competencies": [],
      "values": [],
      "pcis": [],
      "slos": [{
        "code": "TEST.S1.1.a",
        "statement": "Fixture outcome for importer tests only",
        "lesson_blueprint": {},
        "rubric": {}
      }]
    }]
  }
}
```

Reject fixture markers during publication. Validate schema, source, version, grade, subject, node ancestry, codes, order, duplicate outcomes, cycles, applicability and rights. Reject cross-grade or cross-version parents. Show creates, updates, unchanged records, conflicts and errors by file and JSON path. A dry run writes no academic records. Bind commit to the reviewed checksum, reject stale changes and publish only after approval. Replaying the same input must create zero duplicates. A failed batch must not expose a partial tree.

## 7. Onboarding and role-specific provisioning

### Learner

1. Authenticate through Maple's existing flow. Complete applicable consent steps.
2. Save residence independently. Show all published curricula. After explicit selection of Kenya, load the Kenyan academic configuration.
3. Offer Upper Primary first, then Junior School and Senior School. Show only open grades. Grade 4 is the first option, never an automatic placement.
4. Show required subjects as read-only chips. Ask only for unresolved required choices. Display the applicable pathway and combination step for Senior School.
5. Confirm version, grade, year, subjects, institution or independent context and local time zone. Changing residence must preserve academic choices. Changing curriculum must clear incompatible grade and subject selections.
6. Submit with an idempotency key. Go derives identity, checks eligibility and commits the enrollment, subject rows, choice provenance and default preferences in one transaction. Notify downstream consumers after commit. Repeated submissions return the same result.
7. Load Home, My Plan, Learning Areas, current term or break, relevant resources and appropriate exam preparation. Show missing content honestly. Keep recommendations asynchronous.

### Teacher or independent tutor

Allow qualified teachers anywhere to apply for Kenyan teaching access. Select authorized Grades 4–12 and learning areas separately from residence and payout country. Verify subject authorization before publishing or joining a school class. Provide KICD-aligned lesson plans, scheme of work, strand picker, SLOs, inquiry questions, assignment builder, SBA evidence, rubric marking, class progress and feedback. Preserve the distinction between self-declared expertise and approved teaching access.

### Institution

Select operating country, curricula, supported grade groups, grades, streams, calendar and offerings separately. Allow Upper Primary only, Junior only, supported comprehensive Grades 4–9, Senior School and mixed institutions. Generate only confirmed cohorts. Require actual Senior School offerings and prevent unsupported combinations. For mixed schools bind calendars at cohort level. Do not create any class below Grade 4 even if the school serves younger pupils elsewhere. Preview the roster, calendar, report templates and billing settings before committing. Repeated setup must not duplicate classes, subjects or ledgers.

### Parent or guardian

Resolve the authorized child and enrollment on each request. Show the child's actual programme, calendar, learning areas, attendance, homework, competency evidence, published reports and caregiver guidance. Switching from a Kenyan learner to a Ugandan sibling must refresh labels, grades and reports without leaking cached information.

## 8. Academic calendar and progression

Use three named terms with date-only boundaries and a local calendar time zone. Version templates by year, group and effective revision. Represent half-terms, holidays, assessment windows and closures as separate events. A national assessment can overlap teaching dates. Distinguish assessment eligibility from school-wide closure.

The following dates from the supplied 2027 brief are **draft test fixtures**. Check the original Ministry circular and amendments before publishing. Preserve the actual circular and exam timetable references in Maple Command.

| Event in 2027 | Upper Primary and Junior | Senior School |
|---|---|---|
| Term 1 | 4 Jan – 9 Apr | 4 Jan – 2 Apr |
| Half-term 1 | 19–28 Feb | 19–28 Feb |
| April break | 10 Apr – 2 May | 3 Apr – 2 May |
| Term 2 | 3 May – 30 Jul | 3 May – 30 Jul |
| Half-term 2 | 9–20 Jun | 9–20 Jun |
| August break | 31 Jul – 29 Aug | 31 Jul – 29 Aug |
| Term 3 | 30 Aug – 5 Nov | 30 Aug – 5 Nov |

Use the relevant group in planning, live classes, attendance, deadlines, academic reminders, term reports and fee periods. On 5 April 2027 the fixture should show a Senior School break and an ongoing Grade 4 term. Make missing future calendars visible to administrators. Never reuse last year's dates silently. Store live sessions as UTC instants with an originating time zone for recurrence.

At rollover preserve prior enrollments, evidence, subject choices and reports. Use authorized progression or explicit independent learner confirmation. Grade 6 to 7 and Grade 9 to 10 require a transition review. Grade 9 to 10 requires an approved combination before activation. Do not infer promotion from the new year or from a practice score.

## 9. Assessment, grading and reports

### Separate assessment purposes

Use distinct records for practice, teacher-marked classwork, authorized school SBA, imported verified national results and Maple estimates. Store learner enrollment, subject, outcome, component, year, raw score, possible score, rubric, evidence, source, verification state, revision, assessor and timestamps. Maintain correction history. Restrict evidence files and release published results only to authorized viewers.

| Grades | Experience |
|---|---|
| G4–G5 | Learning-outcome checks, formative feedback, projects, practical tasks and applicable SBA evidence |
| G6 | Upper Primary evidence, KPSEA preparation and verified results when available |
| G7–G8 | Junior School SBA, practicals, projects, feedback and subject-level history |
| G9 | KJSEA preparation, separate component history and pathway exploration |
| G10–G11 | Senior School SBA and subject-specific evidence |
| G12 | Applicable summative preparation and KCBE reporting under the approved cohort policy |

Do not expose Grade 3 MYA. Keep regular school terms separate from national assessment formulas. Apply a KPSEA calculation only after confirming its own applicable rules. The KPSEA contribution to KJSEA is not a formula for calculating KPSEA itself.

### Competency rubric

Support EE (Exceeding Expectation), ME (Meeting Expectation), AE (Approaching Expectation) and BE (Below Expectation). When required, record curriculum-specific levels 4, 3, 2 and 1 separately from raw marks. Store subject-specific descriptors. Preserve Uganda's existing scheme unchanged.

### KJSEA policy

Configure the following integer-score bands for the applicable KNEC KJSEA regulation revision. Do not reuse them globally.

| Band | Score | Points |
|---|---:|---:|
| EE1 | 90–100 | 8 |
| EE2 | 75–89 | 7 |
| ME1 | 58–74 | 6 |
| ME2 | 41–57 | 5 |
| AE1 | 31–40 | 4 |
| AE2 | 21–30 | 3 |
| BE1 | 11–20 | 2 |
| BE2 | 0–10 | 1 |

KNEC specifies 20% KPSEA, 20% combined Grades 7–8 SBA and 60% Grade 9 summative. Record the validated combined SBA component. Never independently give each year 20% or invent a simple average. Do not combine the nine subjects into a single official points total. Do not reproduce official pathway strength or placement using an invented formula.

### Senior School policy

KNEC's 2026 Senior School assessment rollout describes KCBE final subject contributions of 15% Grade 10 SBA, 15% Grade 11 SBA and 70% Grade 12 summative. Version these separately from KJSEA and reconfirm cohort applicability before activation. Do not assume an examination authority rename, automatic effective date or unpublished national paper format.

### Calculation safeguards and examples

Use fixed-precision arithmetic, a common validated scale and an explicit rounding policy. Reject out-of-range values and invalid maxima. Preserve genuine zero. Missing evidence produces an incomplete result with the missing component named. Never reweight missing scores, infer a national result from practice history or assign an official band to an unverified decimal. Do not double-weight an imported final result.

- KJSEA arithmetic test: 75 × 0.20 + 80 × 0.20 + 85 × 0.60 = 82.
- KCBE arithmetic test: 80 × 0.15 + 90 × 0.15 + 70 × 0.70 = 74.5.
- Label any permitted local calculation as a Maple estimate. Preserve verified national reports separately. No automatic submission to a national portal is implied.

A school report should show the correct grade, learning areas, term, rubric, evidence summary, teacher feedback and next steps. Keep unpublished marks private. Approved corrections produce traceable revisions.

## 10. Curriculum isolation across the entire learner experience

A Kenyan learner in Canada must receive the same approved Kenyan structure as an otherwise equivalent learner in Kenya. The following contract applies to every API, recommendation, notification, deep link, export, search suggestion, count and file access.

| Feature | Required behavior |
|---|---|
| Home and My Plan | Show enrolled areas, current term, deadlines, weaknesses and next learning activities. Tiles open the exact scoped records. |
| Learning Areas | Open the selected grade's resources first. Preserve existing tabs for overview, resources, term plans, exercises, assignments, projects and progress with appropriate Kenyan terminology. |
| Library and reader | Books, notes, worksheets, revision guides and flashcards require approved KICD mapping. Use the existing vertical A4 reader, contextual strand navigation, bookmarks, notes and resume position. |
| Video library and Shorts | Filter catalog, Continue Watching, related videos, playlists, search, trending and next lesson before ranking. Track playback by enrollment and mapping. |
| Live lessons and tutoring | Verify curriculum expertise, enrollment, class membership and entitlement. Display local times. Teachers may live abroad. |
| Assignments and projects | Preserve grade, subject, SLO, rubric and original enrollment from issue through submission, marking, feedback and progress. Keep the existing no-hints-before-submission rule. |
| Practice and exams | Use the applicable Kenyan examination framework. No UNEB, unrelated Cambridge papers or automatically substituted KCSE content. |
| Search and Explore | Scope results, snippets, thumbnails, suggestions and result counts before ranking. Empty results remain empty. |
| Study Squads | Use curriculum-aligned academic groups. Keep global collaboration in a clearly separate experience. |
| Achievements, progress and skill tree | Use graded evidence of demonstrated outcomes. Track reading time, books, video views, attendance and contributions separately as engagement. |
| Notifications and messages | Validate intended audience, class, role and enrollment on delivery and when opening links. |
| Career Compass | Use Kenyan subject requirements, pathways, learner evidence and current qualifications. Permit international university exploration with verified destination-specific prerequisites. |
| Saved and offline resources | Preserve original mapping, rights, account and enrollment. Never mix histories across contexts. |

Use one media asset with independently approved mappings when suitable for multiple curricula. An approved Uganda mapping does not confer Kenyan approval. Preserve independent progress and assessment evidence. Test with two resources of identical title that belong to different programmes. An empty Kenya catalog must never show Uganda fallback records.

## 11. Past papers and learning-resource ingestion

Keep official released papers, authorized sample papers, Maple mocks, school exams, practice activities and SBA rubrics distinct. Store authority, assessment, session, year, grade, subject, paper code, component, duration, maximum marks, rights, source, scheme link, permitted audience and SLO mappings. Do not invent historical KCBE papers. Use only appropriately authorized content.

Use private object storage. Example convention:

```text
past-papers/KE/{exam_code}/{year}/{subject_code}/{paper_code}_{type}.pdf
past-papers/KE/KJSEA/2025/KE_INT_SCI/905-1_THEORY.pdf
past-papers/KE/KJSEA/2025/KE_INT_SCI/905-2_PRACTICAL.pdf
```

Treat filenames as examples. Validate year-specific codes and types against official records. Keep the original code including slash in metadata. Group paired components by assessment, session, year, subject and variant. Link the exact marking scheme to each component. Use private, authorized retrieval. Avoid collisions through versioned object keys or immutable asset IDs.

Allow learners to launch approved questions from a strand, submit, review allowed explanations and return to the original lesson. A cross-tagged legacy question may appear only as reviewed supplementary practice with its original provenance, never as an official CBE paper.

## 12. Career guidance, analytics and School Network

For Upper Primary, emphasize interests, exploration and strengths. For Junior School connect demonstrated outcomes to subject exploration and possible Senior pathways. For Senior School validate the selected combination against verified course prerequisites, counselors, applications, scholarships and events. Avoid making a practice score a placement decision. Show eligibility as unverified where evidence is incomplete. Preserve existing Premium and tutor entitlements.

Python receives only authorized analytical records partitioned by enrollment, curriculum version and outcome. Return evidence references, data freshness and explanation with recommendations. Go rechecks access before display. A model recommendation cannot grant enrollment, access, official credit or a grade.

**Global exception.** Keep participating schools discoverable across countries and curricula. Enable optional country and programme filters. A Kenya learner may explore a Ugandan school and attend an eligible moderated exchange. Keep verified hosts, consent checks, controlled entry, reporting, restricted identity disclosure and privacy-protected aggregate statistics. Schools cannot browse or target independent learners or tutors. Viewing a school or joining an event never changes enrollment, grants access to private records or awards automatic academic credit.

## 13. PostgreSQL and Go implementation

Use existing equivalents where present. Extend with additive migrations. Keep the data model independent of geography.

| Logical entity | Key implementation requirement |
|---|---|
| curricula, curriculum_versions, curriculum_jurisdictions | Stable programme identity, revision, provenance, effective cohort, status and jurisdiction associations |
| education_levels, grade_levels, grade_offerings | Version-scoped level, numeric order, calendar group, grade eligibility, publication and intake dates |
| subjects, grade_subject_rules, choice_groups | Required, alternative, elective, supporting and examinable classifications by grade and policy |
| pathways, tracks, combinations, combination_items | Official code, effective version and allowed subjects |
| institution_curricula, institution_offerings | Tenant-scoped subsets of published grades and combinations |
| curriculum_nodes, source_documents | Ordered grade-specific hierarchy with source and approval references |
| academic_terms, calendar_events | Year, group, term and event boundaries |
| learner_enrollments, learner_subject_enrollments | Owner, version, grade, context, cohort, selections and source |
| assets, resource_mappings, past_papers | Independent mapping approvals, rights and component links |
| grading_policies, grading_bands, assessment_components | Applicable framework, version, precision and weight rules |
| attempts, evidence, results, corrections | Enrollment, source, verification, publication and history |

Design composite relationships to reject cross-version subjects and parents. Prevent duplicate rules when pathway is null using appropriate unique indexes. Apply equivalent uniqueness to independent enrollments with no institution. Prefer archival over destructive cascades for published data. Validate non-overlapping grade bands, eligible terms, complete component weights and distinct combination items. Index the actual version, grade, subject, tenant and enrollment query paths.

### Correct the supplied Go sketch

- Derive the user from the authenticated session. Delegated school or guardian enrollment requires a specific authorized relationship.
- Resolve the selection by curriculum version and offering, never by residence plus grade. Fetch effective choices and combinations from PostgreSQL.
- Reject unknown grades, closed intakes, incompatible choices, unauthorized schools and stale configurations. Return field-level errors without exposing other tenants' information.
- Build the subject set from required rows, validated alternatives and the approved combination. Never trust arbitrary electives in a request.
- Revalidate and insert enrollment, subject allocations and preferences atomically. Publish follow-up work after commit using the existing event mechanism.
- Handle duplicate retries through a scoped idempotency key and database uniqueness. Reject reuse of the key with changed input. Do not use a single user profile row that overwrites the previous curriculum.
- Replace floating-point composite calculations with validated, versioned decimal calculations. Preserve missing, zero, estimated and verified results as separate states.

### Suggested contracts

Adapt names to the existing API. Regenerate typed clients.

| Method and path | Purpose |
|---|---|
| GET /api/v1/curricula | All published curricula, independently of residence |
| GET /api/v1/curricula/{versionId}/bootstrap | Terminology, eligible grades, calendar groups and capabilities |
| GET /api/v1/curricula/{versionId}/grades/{gradeId}/rules | Required areas, eligible choices and subject rules |
| GET /api/v1/curricula/{versionId}/combinations | Filter by authorized offering, cohort, pathway and track |
| POST /api/v1/learner/enrollments/preview | Resolve and validate without writing |
| POST /api/v1/learner/enrollments | Confirm once using the reviewed configuration revision |
| POST /api/v1/admin/curriculum/import | Validate a batch, return a diff or commit the reviewed batch |
| GET /api/v1/learner/academic-context | Return the authorized enrollment and academic metadata |

Example Grade 4 confirmation body using test identifiers:

```json
{
  "curriculum_version_id": "fixture-ke-version",
  "offering_id": "fixture-ke-upper-primary",
  "grade_code": "G4",
  "academic_year_id": "fixture-year",
  "choices": {
    "language": "KE_KISWAHILI",
    "religious_education": "KE_IRE"
  },
  "configuration_revision": "fixture-revision"
}
```

Do not include residence, billing currency, arbitrary user ID or calculated subject totals in this request. For Senior School send the applicable pathway and approved combination ID plus permitted choices. A successful response should include enrollment ID, revision, resolved subjects, term, capabilities and missing-content indicators.

## 14. Frontend, caching and offline behavior

Preserve the learner's browser top bar, installed application sidebar, mobile tabs and More drawer. Keep the existing teacher, parent, school and Command navigation. Source labels from context, including Grade, Learning Area, Strand, Sub-Strand, Specific Learning Outcome, Key Inquiry Question, Term and School-Based Assessment. Use subject terminology appropriate to Senior School. Avoid global text replacement and scattered country checks.

Keep mobile cards centered and readable. Provide keyboard and screen-reader labels, accessible validation, loading, error, empty and retry states. Prevent a flash of Uganda terminology or data during Kenyan startup. Ensure all visible actions open real destinations.

Partition caches by user, role, selected child, institution, enrollment, curriculum version, grade, subject and filters as applicable. Cancel stale requests and discard late results. Attach the originating enrollment to each submission. Test concurrent tabs. Recheck access on logout, school transfer or subscription change.

Preserve Premium-only encrypted offline access in protected Maple storage. Bind the license to account, device, enrollment, resource and version for no more than 168 hours. At expiry require manual online reauthorization. Reuse identical valid media without redownloading. Automatically sync progress against the original enrollment. Never let another account open the package.

## 15. Maple Command, migration and release

Provide a Kenya configuration view inside shared curriculum administration. Include the nine-grade matrix, learning areas, designs and sources, pathway combinations, calendar revisions, grading rules, paper catalog, teacher coverage, content approvals, eligible cohorts and release status.

Show coverage per grade, learning area, strand, outcome and resource type. For each type show required outcomes with at least one approved, available resource divided by required outcomes. Show missing denominator as unknown. Link every gap to a review list. Detect orphan nodes, unsupported labels, unmapped papers, wrong-grade resources and missing rights. Never use a count of uploaded files alone as proof of curriculum completeness.

1. Record baseline counts for Uganda, Kenya, school memberships, subjects, attempts, progress, assets and financial records.
2. Migrate on an isolated copy. Backfill from reliable academic evidence. Queue ambiguous country-only records for review. Preserve historical learners and content below Grade 4 without exposing them as active offerings.
3. Seed the nine-grade structure, policies and reviewed mappings idempotently. Run twice, compare counts and checksums, and verify zero duplicates. Do not overwrite approved revisions during a rerun.
4. Rebuild scoped search indexes and caches. Test rollback to the preceding safe configuration. Never fall back to unrestricted catalogs.
5. Test an independent learner and mixed-level school before expanding the rollout. Preserve the existing Uganda UI, grading rules, fee ledger, subscriptions and payment paths. Test Kenyan financial configurations only in sandbox when separately enabled.
6. Report each grade as structural only, awaiting verification, ready for pilot or released. Do not deploy or alter production as part of this instruction without separate authorization.

## 16. Automated acceptance suite

Use deterministic local fixtures with distinct Kenyan and Ugandan materials, including identical titles and one asset approved for only one curriculum. Verify actual response bodies, database records and UI. Test all nine grade codes, including closed-intake behavior.

| ID | Test | Required evidence |
|---|---|---|
| KE01 | Inspect all active Kenya grade lists | First option Grade 4. No PP1, PP2, G1–G3 or legacy Form 4 under CBE. |
| KE02 | Submit excluded aliases through API, CSV import and bulk provisioning | Reject without new academic rows. Historical records remain intact. |
| KE03 | Canada resident chooses Kenya G4 | Standard fixture resolves six fixed areas plus two choices, eight distinct rows. Billing unchanged. |
| KE04 | Kenya resident chooses Uganda P4 | Uganda catalog, reader, examinations, report labels and existing entitlement behavior remain intact. |
| KE05 | G5 and G6 compare subjects and outcomes | Correct grade-specific designs. Eligible KPSEA material appears under G6. |
| KE06 | G7 with authorized language and RE choices | Standard fixture resolves nine areas. Missing required RE or duplicate language choice fails. |
| KE07 | G8 SBA missing for a G9 calculation | Incomplete result, no substituted zero or official placement. |
| KE08 | G9 KJSEA score boundaries | Test 0, 10, 11, 20, 21, 30, 31, 40, 41, 57, 58, 74, 75, 89, 90 and 100. Reject out-of-range scores. |
| KE09 | Senior School pathway selection | Accept an official offered combination, reject an arbitrary trio, duplicates, wrong cohort and unavailable school combinations. |
| KE10 | Mathematics rules | Reject Essential in the Core-required fixture. Allow non-STEM options only as published. |
| KE11 | Senior cohort gates | G11 available for enabled 2027 cohort. Premature ordinary G12 enrollment rejected. Test an eligible future G12 fixture separately. |
| KE12 | Assessment arithmetic | KJSEA example returns 82. KCBE example returns 74.5. Verified imports remain unchanged. |
| KE13 | Mixed institution term boundaries | Grade 4 and Grade 10 display their own April fixture dates in the same school. |
| KE14 | Search and resource isolation | No unrelated results, counts, previews, cached files, videos, related lessons, Shorts, papers or direct links. |
| KE15 | Import same verified file twice | No duplicate nodes or resources. Invalid parent or stale revision cannot publish. |
| KE16 | Teacher and parent changes | No unauthorized class, sibling, enrollment or tenant data. |
| KE17 | Offline expiry | Manual renewal at 168 hours, unchanged media reused, progress syncs once to original enrollment. |
| KE18 | Global School Network | Kenya learner discovers participating Uganda school. No automatic enrollment, mastery, private profile disclosure or unrestricted messaging. |
| KE19 | Career Compass | Kenyan preparation remains in place for international university research. Missing equivalency is flagged. |
| KE20 | Concurrent confirmations and interrupted requests | Exactly one enrollment and one allocation per subject. No partial state. |
| KE21 | User changes residence or switches curriculum | Preserved history, isolated tabs, no wrong-context flash, correct restored state. |
| KE22 | School setup and existing Uganda services | No younger cohorts, duplicate ledgers, accidental currency change or Uganda regression. |

Run Go unit and integration tests, PostgreSQL constraints and migration checks, API contract tests, frontend lint and type checks, and end-to-end tests on web, iOS and Android. Under a representative 1,000-user mixed workload, record p50, p95, error rate and data isolation. Compare with Maple's proposed 300 ms standard API p95 target. Report actual test conditions and unexecuted cases.

## 17. Demonstration and completion report

Demonstrate a Canadian resident selecting Kenya Grade 4, confirming the approved language and RE choices, opening Mathematics, reading an aligned book, watching a lesson, completing an exercise, submitting an assignment, receiving feedback and seeing the correct competency update in learner, teacher and authorized parent views. Discover a Ugandan school through School Network, then return to the unchanged Kenya dashboard. Change residence, sign out and back in, and confirm that history remains intact.

Repeat with a Grade 6 KPSEA journey, Grade 9 KJSEA and pathway planning, and a Senior School combination and SBA journey. Include negative tests with a Kenyan resident studying Uganda.

Provide actual changed paths, migration and rollback instructions, source register by grade and subject, unresolved discrepancies, content gaps, API contracts, before-and-after evidence, screenshots, test commands, measured results and remaining blockers. Distinguish software readiness, curriculum verification, resource availability and cohort eligibility. Report a passing result only for work exercised against real non-production services.

## 18. Official source register for implementers

These are starting points for academic verification. Record exact designs, circulars, pages and revision dates used in each release.

1. [KICD Upper Primary designs, Grades 4–6](https://kicd.ac.ke/cbc-materials/curriculum-designs/upper-primary-designs/) — grade and learning-area design catalog.
2. [KICD Junior School designs, Grades 7–9](https://kicd.ac.ke/cbc-materials/curriculum-designs/junior-school-designs/) — grade-specific curriculum designs.
3. [KICD Senior School designs, Grades 10–12](https://kicd.ac.ke/cbc-materials/curriculum-designs/senior-school-designs/) — pathways and subject designs.
4. [Ministry of Education Grade 10 selection guide](https://www.education.go.ke/sites/default/files/How_to_Revise_Grade10_Selection_JS.pdf) — pathway and combination selection. Obtain the applicable complete combination register separately.
5. [KNEC KJSEA Regulations](https://www.knec.ac.ke/wp-content/uploads/2026/02/KJSEA-REGULATIONS.pdf) — review section 13 for performance bands, component weighting and pathway reporting.
6. [KNEC rollout of competency-based assessments in Senior School](https://www.knec.ac.ke/wp-content/uploads/2026/05/ROLL-OUT-OF-COMPETECNCY-BASED-ASSESSMENTS-IN-SENIOR-SCHOOL.pdf) — review sections 5–7 for piloting, school assessment and KCBE contributions.

The original 2027 calendar circular, individual design editions, complete current subject-combination register, adaptations and paper-by-year specifications require separate collection and validation before their respective production rules are published. This document provides implementation instructions and test fixtures. It does not certify those datasets or an existing deployment.
