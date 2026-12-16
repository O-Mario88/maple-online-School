# Kenya CBE assessment chain — Edwin's specification (16 Dec 2026)

Edwin's message of 16 Dec 2026 (05:29 UTC), kept as he wrote it, with only line breaks and headings added. How it maps
onto Maple's tables, and which parts are verified against KNEC and KICD, is in `docs/kenya-assessment-chain.md`.

---

Use the specification below as an implementation guide—or paste it directly into your coding workflow—to wire Kenya’s
2-6-3-3-3 CBE system (KEYA → KPSEA → KJSEA → KCBE) into Maple Online School while keeping KCSE isolated under the legacy
8-4-4 archive.

## Objective & System Boundary

Link every Kenyan KICD_CBC grade (PP1–Grade 12) to Kenya’s continuous 2-6-3-3-3 Competency-Based Assessment chain (KEYA,
KPSEA, KJSEA, and KCBE), tracked by a single permanent learner identifier from Grade 3 through Grade 12. Keep KCSE
strictly unlinked from the KICD curriculum tree, SBA gradebooks, and graduation logic, exposing it only as an isolated
LEGACY_844 exam track (ending in 2027) and an optional practice archive.

## 1. Database Changes (PostgreSQL Migration)

Create a follow-up migration (0013_link_kenya_cbe_26333.sql) to enforce the link between KICD_CBC and the 2-6-3-3-3 exam
chain and block KCSE from attaching to CBE records:

```sql
-- 1. Tag national exams by education system and curriculum linkage
ALTER TABLE national_exams
    ADD COLUMN system_code          VARCHAR(16) NOT NULL DEFAULT 'CBE_26333', -- 'CBE_26333' | 'LEGACY_844'
    ADD COLUMN issues_certificate   BOOLEAN NOT NULL DEFAULT FALSE,           -- TRUE only for KCBE & KCSE
    ADD COLUMN is_curriculum_linked BOOLEAN NOT NULL DEFAULT TRUE,            -- FALSE for KCSE
    ADD COLUMN active_from_year     INT,                                      -- e.g., 2028 for KCBE
    ADD COLUMN active_until_year    INT;                                      -- e.g., 2027 for KCSE

-- 2. Add permanent KNEC Assessment Number & NEMIS UPI tracking to learner profiles
ALTER TABLE user_curriculum_profiles
    ADD COLUMN knec_assessment_number VARCHAR(32),                            -- Issued at Grade 3, follows learner to Grade 12
    ADD COLUMN nemis_upi              VARCHAR(32),
    ADD COLUMN kjsea_report_verified  BOOLEAN NOT NULL DEFAULT FALSE;         -- Required when registering Grade 10 learners

CREATE UNIQUE INDEX idx_user_knec_lan
    ON user_curriculum_profiles (country_code, knec_assessment_number)
    WHERE knec_assessment_number IS NOT NULL;

-- 3. Distinguish Dual-Pathway vs. Triple-Pathway Senior Schools
ALTER TABLE school_curriculum_configs
    ADD COLUMN pathway_tier VARCHAR(24);                                      -- 'DUAL_PATHWAY' | 'TRIPLE_PATHWAY' (NULL for non-Senior)

-- 4. Continuous School-Based Assessment (SBA) ledger linked to KICD nodes & CBE exams
CREATE TABLE learner_sba_records (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id             UUID NOT NULL REFERENCES user_curriculum_profiles(user_id) ON DELETE CASCADE,
    school_id           UUID REFERENCES school_curriculum_configs(school_id),
    grade_id            UUID NOT NULL REFERENCES grade_levels(id),
    subject_id          UUID NOT NULL REFERENCES subjects(id),
    target_exam_code    VARCHAR(16) NOT NULL REFERENCES national_exams(code), -- 'KEYA' | 'KPSEA' | 'KJSEA' | 'KCBE'
    curriculum_node_id  UUID REFERENCES curriculum_nodes(id),                 -- Links task to KICD Strand / Sub-Strand
    academic_year       INT NOT NULL,
    term_number         INT NOT NULL CHECK (term_number BETWEEN 1 AND 3),
    assessment_type     VARCHAR(24) NOT NULL,                                 -- 'PROJECT' | 'PRACTICAL' | 'WRITTEN' | 'PERFORMANCE_TASK'
    score_percent       NUMERIC(5,2) NOT NULL CHECK (score_percent BETWEEN 0 AND 100),
    rubric_band_code    VARCHAR(12) NOT NULL,                                 -- 'EE1'..'BE2' or 'EE'..'BE'
    evidence_url        TEXT,                                                 -- Physical/digital artifact required for KNEC verification
    knec_uploaded_at    TIMESTAMPTZ,                                          -- Tracks export status to KNEC CBA Portal
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT chk_cbe_only_sba CHECK (target_exam_code <> 'KCSE')
);

CREATE INDEX idx_sba_learner_exam ON learner_sba_records (user_id, target_exam_code, grade_id);

-- 5. Optional practice-only bridge for legacy KCSE papers (never counted in CBE grading)
CREATE TABLE legacy_paper_strand_suggestions (
    past_paper_id       UUID NOT NULL REFERENCES past_papers(id) ON DELETE CASCADE,
    curriculum_node_id  UUID NOT NULL REFERENCES curriculum_nodes(id) ON DELETE CASCADE,
    PRIMARY KEY (past_paper_id, curriculum_node_id)
);
```

## 2. Seed the 2-6-3-3-3 Exam Chain & Linkage Rules

Update your Kenya seed script (cmd/seed-curriculum/kenya_kicd.go) with the official assessment chain so every grade
resolves its downstream exam automatically:

| Exam Code | System | Linked Grades | is_curriculum_linked | issues_certificate | Weighting Formula (weighting_formula JSONB) |
|---|---|---|---|---|---|
| KEYA | CBE_26333 | G3 | TRUE | FALSE | {"sba_g3": 1.00} (diagnostic; issues Assessment Number) |
| KPSEA | CBE_26333 | G4–G6 | TRUE | FALSE | {"sba_g4_g6": 0.60, "kpsea_g6": 0.40} (feeds 20% to KJSEA) |
| KJSEA | CBE_26333 | G7–G9 | TRUE | FALSE | {"kpsea_g6": 0.20, "sba_g7_g8": 0.20, "kjsea_g9": 0.60} |
| KCBE | CBE_26333 | G10–G12 | TRUE | TRUE | {"sba_g10": 0.15, "sba_g11": 0.15, "kcbe_g12": 0.70} (first sitting 2028; 2027 pilot) |
| KCSE | LEGACY_844 | F4 only | FALSE | TRUE | {"kcse_f4": 1.00} (final sitting 2027; unlinked from CBE) |

Note on naming: Store display_aliases = ["KSSEA"] in national_exams metadata for KCBE so search and documentation match
both official references as KNEC finalizes 2027 pilot guidelines.

## 3. Go Backend Wiring Instructions

Implement the following updates in your Go backend (internal/onboarding, internal/curriculum, and internal/assessment):

Enforce System Isolation on Curriculum Queries: In curriculum.Service, filter all KICD curriculum_nodes and
grade_subject_rules queries to system_code = 'CBE_26333'. Reject any API call attempting to assign exit_exam_code =
'KCSE' to PP1–G12 or write a learner_sba_records row with target_exam_code = 'KCSE'.

Link Grade Progression to Downstream Exams: Add a resolver ResolveTargetExam(gradeCode string) string: G3 → KEYA; G4,
G5, G6 → KPSEA; G7, G8, G9 → KJSEA; G10, G11, G12 → KCBE; F4 → KCSE (isolated legacy branch).

When onboarding a G10–G12 student, accept optional knec_assessment_number, nemis_upi, and kjsea_report_verified fields
so schools can link existing Grade 9 placement records to the student's chosen pathway (STEM, SOCIAL_SCIENCES, or
ARTS_SPORTS).

When onboarding a Senior School tenant, validate pathway_tier: TRIPLE_PATHWAY must offer all 3 pathways; DUAL_PATHWAY
must include STEM plus one other pathway.

Add the KCBE (15 / 15 / 70) Composite Calculator: In internal/assessment/knec.go, implement CalculateKCBEComposite
alongside CalculateKJSEAComposite:

```go
type KCBEInput struct {
	SBAGrade10Percent  float64 // 15% weight (projects, practicals May-Sep + Term 3 written)
	SBAGrade11Percent  float64 // 15% weight
	KCBEGrade12Percent float64 // 70% weight (summative / mock projection)
}

func CalculateKCBEComposite(in KCBEInput) (composite float64, band string) {
	composite = (0.15 * in.SBAGrade10Percent) + (0.15 * in.SBAGrade11Percent) + (0.70 * in.KCBEGrade12Percent)
	return composite, MapPercentToKNEC8Tier(composite) // EE1..BE2
}
```

Add KNEC CBA Portal Export Endpoint: Expose GET /api/v1/schools/{schoolID}/assessments/knec-export?grade={G10}&year={2027}
returning a CSV matching knec_assessment_number, nemis_upi, subject_code, assessment_type, score_percent,
rubric_band_code, and evidence_url so Kenyan teachers can upload termly SBA records to KNEC’s CBA portal cleanly.

Separate Past Paper Endpoints: GET /api/v1/past-papers?system=CBE_26333: Returns KEYA, KPSEA, KJSEA, and KCBE
pilot/sample papers strictly bound to the student's grade and KICD strands. GET
/api/v1/past-papers/legacy-practice?strand_id={uuid}: Reads from legacy_paper_strand_suggestions to surface relevant
KCSE questions as optional supplementary revision without linking KCSE to the student's CBE exam profile.

## 4. Frontend Wiring (Next.js Web & React Native Expo)

Student & Teacher Signup (country = 'KE'): Default the level picker to the 2-6-3-3-3 CBE tiers (Pre-Primary, Lower
Primary, Upper Primary, Junior School, Senior School). Add optional fields for KNEC Assessment Number and NEMIS UPI on
Grade 3–12 student forms, plus a KJSEA Placement Pathway confirmation step for Grades 10–12. Place Form 4 (8-4-4 Final
KCSE) behind a secondary toggle labeled "Legacy 8-4-4 Track (Ends 2027)" so CBE students never select it by mistake.

CBE Progression & Readiness Widgets: Grades 7–9 Dashboard: Render a live KJSEA 20 / 20 / 60 Progress Card pulling Grade
6 KPSEA, Grade 7–8 SBA records, and Grade 9 practice/mock scores. Grades 10–12 Dashboard: Render a live KCBE 15 / 15 /
70 Readiness Card displaying Grade 10 SBA (15%), Grade 11 SBA (15%), and Grade 12 summative projection (70%) alongside
required May–September project/practical milestones and Term 3 written checks.

Teacher SBA Gradebook: Require teachers logging Senior/Junior School SBA tasks to select the linked KICD Strand /
Sub-Strand, record the EE–BE rubric level, and attach or confirm stored learner evidence before marking the record ready
for KNEC portal upload.

Past Papers Tab Separation: Keep the main Exam Prep tab scoped exclusively to the user's linked CBE exam (KPSEA, KJSEA,
or KCBE). Show KCSE papers under a clearly separated "Legacy 8-4-4 Practice Archive (Unlinked)" drawer for Senior School
students seeking extra subject drills.

## 5. Verification & Acceptance Criteria

Before merging into main, verify all five checks pass:

- [ ] Hard Isolation Check: Attempting to insert a learner_sba_records row with target_exam_code = 'KCSE' fails at both
  the Go service layer and PostgreSQL constraint level.
- [ ] End-to-End CBE Linkage: Creating a KE Grade 10 STEM student auto-enrolls the 4 compulsory subjects (English,
  Kiswahili/KSL, Core Mathematics, CSL) + 3 STEM electives, binds the profile to KCBE, and initializes the 15 / 15 / 70
  tracker.
- [ ] Assessment Number Continuity: Promoting a student from Grade 9 (KJSEA) to Grade 10 (KCBE) preserves their
  knec_assessment_number, nemis_upi, and historical SBA ledger without creating duplicate learner records.
- [ ] School Pathway Validation: Registering a DUAL_PATHWAY Senior School fails if STEM is not one of the two selected
  pathways.
- [ ] Legacy Archive Safety: Form 4 users can view KCSE past papers, while Grade 10–12 students see KCSE items only under
  the unlinked practice archive and never in their official KCBE score rollup.
