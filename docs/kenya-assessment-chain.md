# Kenya CBE assessment chain — how Maple builds it

Edwin's specification of 16 Dec 2026 is in `docs/kenya-assessment-chain-spec.md` ("Use the specification below as an
implementation guide"). This note maps it onto Maple's existing tables, records which of its rules KNEC or KICD
publish, and sets the build order. It extends `docs/kenya-curriculum-spec.md` and the Kenya rows of
`docs/global-curriculum.md`.

## 1. What KNEC and KICD confirm (checked 16 Dec 2026)

| Rule in the spec | Status | Source |
|---|---|---|
| KJSEA = 60% Grade 9 summative + 20% Grades 7 and 8 SBA + 20% KPSEA | Verified | KNEC, [Regulations for KJSEA](https://www.knec.ac.ke/wp-content/uploads/2026/02/KJSEA-REGULATIONS.pdf), 13.5 |
| KJSEA reported in four levels and eight bands: EE1 90–100 (8 points), EE2 75–89 (7), ME1 58–74 (6), ME2 41–57 (5), AE1 31–40 (4), AE2 21–30 (3), BE1 11–20 (2), BE2 0–10 (1) | Verified, KJSEA only | KJSEA Regulations 13.1, Table 2; 13.2 says the ranges are uniform across KJSEA subjects |
| The nine KJSEA subjects are not combined into an aggregate; pathway strength (0–75) comes from KNEC's own statistical formula | Verified | KJSEA Regulations 13.3, 13.4. Maple never computes an aggregate or a pathway strength |
| KCBE = 15% Grade 10 SBA + 15% Grade 11 SBA + 70% Grade 12 summative | Verified | KNEC, [Roll-out of CBA in Senior School](https://www.knec.ac.ke/wp-content/uploads/2026/05/ROLL-OUT-OF-COMPETECNCY-BASED-ASSESSMENTS-IN-SENIOR-SCHOOL.pdf) (KNEC/GEN/CBA/SS/REG/2026/001), 7.0 |
| The Assessment Number a learner gets at Grade 3 is their identifier to Grade 12 | Verified | Roll-out letter 4.2, 4.3 |
| A learner needs their KJSEA Performance Report to register in Senior School | Verified | Roll-out letter 4.4 |
| Grade 10 SBA: projects and practicals May to September, written tests in Term III | Verified for 2026 | Roll-out letter 6.1 |
| Senior School summative piloted in 2027 with the pioneer Grade 11 cohort | Verified | Roll-out letter 5.0 |
| KCBE's first full sitting in 2028 | Inferred (Grade 12 in 2028), not stated | Spec |
| KPSEA = 60% SBA (Grades 4 to 6) + 40% Grade 6 assessment | Press only, not on knec.ac.ke | Spec; stored, marked unverified, not used |
| The Grade 3 assessment is called KEYA | Not found on KNEC's site | Spec; stored, marked unverified |
| KCBE also called KSSEA | Not found on KNEC's site | Spec; stored as an unverified alias |
| KCSE's last sitting is 2027 | Not checked on KNEC's site | Spec; stored, marked unverified |
| Bands for KCBE | Not published | KNEC's eight bands are for KJSEA, so the KCBE calculator returns a score and no band |

## 2. Where each part goes in Maple

| Spec | Maple |
|---|---|
| `national_exams` | New `national_exams` (code, country, system `CBE_26333` or `LEGACY_844`, certificate, curriculum-linked, active years, weighting, aliases, source with `verified`) and `national_exam_classes`, which binds a class level to its one exam. Only a curriculum-linked exam can be bound, so KCSE can never sit on a Kenyan CBE class. |
| `user_curriculum_profiles` KNEC fields | New `learner_national_ids` per account and country: KNEC Assessment Number (unique per country), NEMIS UPI, KJSEA report checked. It belongs to the learner, not their class, so moving from Grade 9 to Grade 10 keeps it. |
| `school_curriculum_configs.pathway_tier` | New `school_senior_pathways` per school and curriculum: the tier and the pathways it offers. |
| `learner_sba_records` | New `learner_sba_records` with Maple's ids: account, school (`institutions_institution`), class level, subject, exam (`national_exams`), and the KICD strand (`curriculum_topic`) or sub-strand (`curriculum_subtopic`). A CHECK refuses KCSE, and a trigger refuses any exam that is not the class's own. |
| `legacy_paper_strand_suggestions` | New table joining `past_papers` to `curriculum_topic`. Read only by the legacy practice endpoint. |
| `internal/assessment/knec.go` | New `internal/knec` package: the KJSEA and KCBE composites, and KJSEA's eight bands. |
| `ResolveTargetExam` | A class level's exam comes from `national_exam_classes`, never from its name. The curriculum programme answer gains each class's exam. |
| Past papers | `GET /api/v1/past-papers/?system=CBE_26333` keeps to the learner's own exam; `GET /api/v1/past-papers/legacy-practice/` lists KCSE papers through the suggestions table only. |
| Screens | Not in the approved designs. Mockups go to Edwin before anything is built. |

## 3. Build order

| Step | What |
|---|---|
| A1 | Built (migration 00291). National exam chain: exams, class bindings, Kenya's KPSEA (G4 to G6), KJSEA (G7 to G9) and KCBE (G10 to G12), KEYA unbound until Edwin decides on Grade 3, KCSE as `LEGACY_844` bound to nothing; each Kenyan class shows its exam. |
| A2 | Built (migration 00292, internal/nationalids). Learner KNEC Assessment Number, NEMIS UPI and KJSEA report check, kept across grades. |
| A3 | Built (migration 00293, internal/sba). SBA ledger: school staff record SBA against the class's exam and a KICD strand; KCSE refused by the API and the database. Maple has no KICD strands for Kenyan subjects yet, so a strand is required once a subject's strands are loaded (none are invented). Junior School scores take KNEC's KJSEA band and must be whole numbers, since KNEC sets no rounding rule; other classes take the teacher's EE/ME/AE/BE rubric level, since KNEC publishes no other band table. |
| A4 | Built (internal/knec). KJSEA and KCBE calculators and KJSEA bands. |
| A5 | Built (internal/sba/export.go; subject_code is Maple's code, as KNEC's own codes are unconfirmed). KNEC CBA portal CSV export for a school, grade and year. |
| A6 | Built (migration 00294, `internal/curriculum/seniorpathways.go`). Senior School dual and triple pathway check: Kenyan schools' leaders set the tier, the API and the database refuse a dual-pathway school without STEM. The STEM rule is Edwin's specification; it is not confirmed on a Ministry or KICD page. |
| A7 | Built (migration 00295, `internal/cbepapers`). `GET /api/v1/past-papers?system=CBE_26333` lists the papers of the learner's own national assessment; `GET /api/v1/past-papers/legacy-practice?strand_id=` lists KCSE papers suggested for a strand of the learner's class, practice only, and a trigger keeps that archive to legacy 8-4-4 papers. Binding CBE papers to KICD strands waits for Kenyan strands in Maple. |
| A8 | Screens, after Edwin approves mockups. |

Open with Edwin: whether Kenya runs from PP1 or from Grade 4 (the morning's spec says Grade 4, this one PP1).
