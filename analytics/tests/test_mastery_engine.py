"""Comprehensive automated tests for Maple's Python Academic Intelligence Engine.

Covers every scenario specified in Part X:
- MST-01 through MST-20 (Mastery calculation & integrity tests)
- §85 Exact weighted accuracy calculation (74.5% -> Proficient)
- PY-01 through PY-12 (Python analytics, idempotency, ordering, incremental recalculation, boundary)
- DAG circular dependency detection (§4)
- HTTP API server contract tests (/health, /v1/mastery/evaluate, /v1/mastery/events, /v1/mastery/policy/validate)
"""

from __future__ import annotations

import json
import threading
import unittest
import urllib.error
import urllib.request

from maple_intelligence.contracts import (
    AcademicEvent,
    AssignmentEvidence,
    EngagementSignal,
    EvidenceSufficiency,
    ExerciseEvidence,
    MasteryEvidencePlan,
    MasteryPolicy,
    MasteryStatus,
    PastPaperEvidence,
    PracticalCompetencyEvidence,
    SkillDependency,
    SkillNode,
)
from maple_intelligence.events import MasteryEventProcessor
from maple_intelligence.gaps_and_plan import GapCategory, detect_learning_gaps, generate_motivational_feedback
from maple_intelligence.mastery_engine import (
    aggregate_topic_mastery,
    calculate_skill_mastery,
    evaluate_learner_intelligence,
)
from maple_intelligence.server import create_server
from maple_intelligence.validation import detect_dependency_cycles


def make_skill(
    skill_id: str = "s3-math-quadratics",
    req_asg: int = 2,
    req_ex: int = 2,
    req_pp: int = 2,
    pub_asg: int | None = None,
    pub_ex: int | None = None,
    pub_pp: int | None = None,
    requires_practical: bool = False,
    prereqs: tuple[str, ...] = (),
) -> SkillNode:
    return SkillNode(
        skill_id=skill_id,
        curriculum_id="uganda-ncdc",
        curriculum_version="2020-revised",
        academic_class="Senior 3",
        subject_key="mathematics-s3",
        subject_name="Mathematics",
        term="Term 1",
        topic_id="topic-quadratics",
        topic_name="Quadratic Equations",
        subtopic="Factorization and Formula",
        title="Solving Quadratic Equations",
        description="Formulate and solve quadratic equations in real-life Uganda NCDC contexts.",
        learning_outcome_ids=("LO-M-S3-1", "LO-M-S3-2"),
        source_reference="NCDC O-Level Mathematics Syllabus S3",
        prerequisite_skill_ids=prereqs,
        evidence_plan=MasteryEvidencePlan(
            skill_id=skill_id,
            required_assignments=req_asg,
            published_assignments=req_asg if pub_asg is None else pub_asg,
            required_exercises=req_ex,
            published_exercises=req_ex if pub_ex is None else pub_ex,
            required_past_papers=req_pp,
            published_past_papers=req_pp if pub_pp is None else pub_pp,
            requires_practical=requires_practical,
        ),
    )


class TestMasteryCalculationSuite(unittest.TestCase):
    """MST-01 through MST-20 + §85 exact calculation accuracy."""

    def test_mst_01_02_engagement_never_increases_mastery(self) -> None:
        sk = make_skill()
        eng = EngagementSignal(
            active_study_days=30,
            learning_sessions=60,
            study_minutes=1800,
            videos_watched=45,
            books_opened=20,
            pages_read=420,
            lessons_attended=24,
            resources_downloaded=15,
            topics_explored=12,
            total_topics=12,
        )
        res = calculate_skill_mastery("learner-1", sk, [], [], [], engagement=eng)
        self.assertIsNone(res.weighted_mastery_score)
        self.assertEqual(res.status, MasteryStatus.NOT_YET_ASSESSED)

    def test_a_teachers_levels_on_outcomes_are_evidence_and_never_a_percentage(self) -> None:
        sk = make_skill()

        def level(outcome: str, value: str, evidence_id: str) -> PracticalCompetencyEvidence:
            return PracticalCompetencyEvidence(
                evidence_id=evidence_id, learner_id="l1", skill_id=sk.skill_id, subject_key=sk.subject_key, topic_id=sk.topic_id,
                kind="activity_of_integration", teacher_verified=True, demonstrated=value == "demonstrating", outcome_id=outcome,
                level=value, assessed_at="2026-12-01T09:00:00Z",
            )

        levels = [level("LO-M-S3-1", "demonstrating", "1"), level("LO-M-S3-2", "developing", "2")]
        res = calculate_skill_mastery("l1", sk, [], [], [], levels)
        self.assertEqual((res.outcomes_total, res.outcomes_assessed, res.outcomes_demonstrated), (2, 2, 1))
        self.assertIsNone(res.weighted_mastery_score)
        self.assertEqual(res.status, MasteryStatus.MASTERY_EVIDENCE_INCOMPLETE)
        self.assertIn("1 of 2 learning outcomes", res.calculation_explanation)
        self.assertEqual(res.latest_evidence_date, "2026-12-01T09:00:00Z")
        topic = aggregate_topic_mastery([res])[0]
        self.assertIsNone(topic.weighted_mastery_score)
        self.assertEqual(topic.status, MasteryStatus.MASTERY_EVIDENCE_INCOMPLETE)
        self.assertEqual(detect_learning_gaps([res], [sk]), [])

        # Beside marked work the percentage is the marked work's alone.
        work = AssignmentEvidence(
            assignment_id="a1", learner_id="l1", skill_id=sk.skill_id, subject_key=sk.subject_key, topic_id=sk.topic_id,
            status="marked", marks_obtained=18, max_marks=20, validly_marked=True,
        )
        both = calculate_skill_mastery("l1", sk, [work], [], [], levels)
        self.assertEqual(both.weighted_mastery_score, calculate_skill_mastery("l1", sk, [work], [], []).weighted_mastery_score)
        self.assertEqual(both.outcomes_demonstrated, 1)

    def test_marked_work_where_little_is_published_has_a_percentage_so_far_and_no_score(self) -> None:
        sk = make_skill(pub_ex=1, pub_asg=1, pub_pp=0)
        work = AssignmentEvidence(
            assignment_id="a1", learner_id="l1", skill_id=sk.skill_id, subject_key=sk.subject_key, topic_id=sk.topic_id,
            status="marked", marks_obtained=18, max_marks=20, validly_marked=True,
        )
        res = calculate_skill_mastery("l1", sk, [work], [], [])
        self.assertIsNone(res.weighted_mastery_score)
        self.assertEqual(res.status, MasteryStatus.MASTERY_EVIDENCE_INCOMPLETE)
        # It is what the marked work was given.
        self.assertEqual(res.score_so_far, 90.0)
        topic = aggregate_topic_mastery([res])[0]
        self.assertIsNone(topic.weighted_mastery_score)
        self.assertEqual(topic.score_so_far, res.score_so_far)
        # With no marked work there is nothing to show, and with enough published the score stands by itself.
        self.assertIsNone(calculate_skill_mastery("l1", sk, [], [], []).score_so_far)
        self.assertIsNone(calculate_skill_mastery("l1", make_skill(), [work], [], []).score_so_far)

    def test_marked_work_below_the_standard_never_reads_as_nothing(self) -> None:
        """Audit A09: 15 out of 20 read as 0% on the Skill Tree, and work waiting to be marked did too."""
        few, enough = make_skill(pub_ex=0, pub_asg=1, pub_pp=0), make_skill()

        def work(marks: float | None) -> AssignmentEvidence:
            return AssignmentEvidence(
                assignment_id="a1", learner_id="l1", skill_id=few.skill_id, subject_key=few.subject_key, topic_id=few.topic_id,
                status="marked" if marks is not None else "awaiting_marking", marks_obtained=marks, max_marks=20,
                validly_marked=marks is not None,
            )

        self.assertEqual(calculate_skill_mastery("l1", few, [work(15)], [], []).score_so_far, 75.0)
        # Where enough is published the score counts only work at the standard; what was marked still shows beside it.
        res = calculate_skill_mastery("l1", enough, [work(15)], [], [])
        self.assertEqual((res.weighted_mastery_score, res.score_so_far), (0.0, 75.0))
        self.assertEqual(aggregate_topic_mastery([res])[0].score_so_far, 75.0)
        # Nothing of a zero for work nobody has marked; a zero a teacher gave is a zero.
        self.assertIsNone(calculate_skill_mastery("l1", few, [work(None)], [], []).score_so_far)
        self.assertEqual(calculate_skill_mastery("l1", few, [work(0)], [], []).score_so_far, 0.0)

    def test_what_was_marked_is_averaged_and_counted_apart_from_what_is_still_to_do(self) -> None:
        """A teacher's page judges a learner by their marked work: work not done yet is never a nought."""
        enough = make_skill()

        def work(n: int, marks: float | None) -> AssignmentEvidence:
            return AssignmentEvidence(
                assignment_id=f"a{n}", learner_id="l1", skill_id=enough.skill_id, subject_key=enough.subject_key, topic_id=enough.topic_id,
                status="marked" if marks is not None else "awaiting_marking", marks_obtained=marks, max_marks=20, validly_marked=marks is not None,
            )

        res = calculate_skill_mastery("l1", enough, [work(1, 18), work(2, 20), work(3, None)], [], [])
        self.assertEqual((res.marked_average, res.marked_pieces), (95.0, 2))
        # The score is how much of what is asked is at the standard, so it is far below.
        self.assertLess(res.weighted_mastery_score, 50.0)
        none = calculate_skill_mastery("l1", enough, [work(1, None)], [], [])
        self.assertEqual((none.marked_average, none.marked_pieces), (None, 0))

    def test_the_percentage_so_far_weighs_each_kind_of_marked_work(self) -> None:
        sk = make_skill(pub_ex=1, pub_asg=1, pub_pp=0)
        work = AssignmentEvidence(
            assignment_id="a1", learner_id="l1", skill_id=sk.skill_id, subject_key=sk.subject_key, topic_id=sk.topic_id,
            status="marked", marks_obtained=15, max_marks=20, validly_marked=True,
        )
        tried = ExerciseEvidence(
            exercise_id="e1", learner_id="l1", skill_id=sk.skill_id, subject_key=sk.subject_key, topic_id=sk.topic_id,
            questions_presented=4, questions_answered=4, correct_responses=2,
        )
        pol = MasteryPolicy()
        want = (75.0 * pol.assignment_weight + 50.0 * pol.exercise_weight) / (pol.assignment_weight + pol.exercise_weight)
        self.assertAlmostEqual(calculate_skill_mastery("l1", sk, [work], [tried], []).score_so_far, want)

    def test_a_marked_activity_shows_in_the_percentage_so_far_and_never_in_the_score(self) -> None:
        sk = make_skill(pub_ex=1, pub_asg=0, pub_pp=0)
        activity = AssignmentEvidence(
            assignment_id="activity-229", learner_id="l1", skill_id=sk.skill_id, subject_key=sk.subject_key, topic_id=sk.topic_id,
            status="marked", marks_obtained=9, max_marks=10, validly_marked=True, is_required=False, is_activity_of_integration=True,
        )
        res = calculate_skill_mastery("l1", sk, [activity], [], [])
        self.assertAlmostEqual(res.score_so_far, 90.0)
        self.assertIsNone(res.weighted_mastery_score)
        self.assertEqual(res.status, MasteryStatus.MASTERY_EVIDENCE_INCOMPLETE)
        self.assertEqual(res.assignments.completed, 0)
        self.assertIn("shows on your Skill Tree", generate_motivational_feedback([res], {})[0])

    def test_a_gap_closes_once_a_teacher_sees_the_outcome_shown(self) -> None:
        sk = make_skill(pub_ex=1, pub_asg=0, pub_pp=0)
        tried = ExerciseEvidence(
            exercise_id="e1", learner_id="l1", skill_id=sk.skill_id, subject_key=sk.subject_key, topic_id=sk.topic_id,
            questions_presented=3, questions_answered=3, correct_responses=1, completed_at="2026-12-25T22:33:39Z", outcome_ids=("LO-M-S3-1",),
        )

        def gaps(level: str, at: str, outcome: str = "LO-M-S3-1") -> int:
            shown = PracticalCompetencyEvidence(
                evidence_id="1", learner_id="l1", skill_id=sk.skill_id, subject_key=sk.subject_key, topic_id=sk.topic_id,
                kind="activity_of_integration", teacher_verified=True, demonstrated=level == "demonstrating", outcome_id=outcome,
                level=level, assessed_at=at,
            )
            return len(detect_learning_gaps([calculate_skill_mastery("l1", sk, [], [tried], [], [shown])], [sk]))

        self.assertEqual(gaps("demonstrating", "2026-12-25T23:26:48Z"), 0)
        self.assertEqual(gaps("developing", "2026-12-25T23:26:48Z"), 1)
        self.assertEqual(gaps("demonstrating", "2026-12-24T09:00:00Z"), 1)
        self.assertEqual(gaps("demonstrating", "2026-12-25T23:26:48Z", "LO-M-S3-2"), 1)

    def test_work_missed_where_little_is_published_is_still_a_gap(self) -> None:
        sk = make_skill(pub_ex=1, pub_asg=0, pub_pp=0)
        tried = ExerciseEvidence(
            exercise_id="e1", learner_id="l1", skill_id=sk.skill_id, subject_key=sk.subject_key, topic_id=sk.topic_id,
            questions_presented=5, questions_answered=5, correct_responses=2,
        )
        res = calculate_skill_mastery("l1", sk, [], [tried], [])
        self.assertIsNone(res.weighted_mastery_score)
        gaps = detect_learning_gaps([res], [sk])
        self.assertEqual([(g.category, g.severity) for g in gaps], [(GapCategory.CONCEPTUAL_UNDERSTANDING, "medium")])

    def test_mst_03_04_05_17_assignment_submission_pass_and_mastery(self) -> None:
        sk = make_skill(req_asg=3, req_ex=1, req_pp=1)
        # MST-03 & MST-17: Submitted awaiting marking gives 0 qualifying mastery, counted separately.
        submitted = AssignmentEvidence(
            assignment_id="a1",
            learner_id="l1",
            skill_id=sk.skill_id,
            subject_key=sk.subject_key,
            topic_id=sk.topic_id,
            status="awaiting_marking",
            validly_marked=False,
        )
        r_sub = calculate_skill_mastery("l1", sk, [submitted], [], [])
        self.assertEqual(r_sub.assignments.awaiting_marking, 1)
        self.assertEqual(r_sub.assignments.qualifying_mastery, 0)
        self.assertEqual(r_sub.assignments.mastery_pct, 0.0)

        # MST-05: 65% passes academically (>=50%) but does NOT meet 80% mastery threshold.
        ordinary_pass = AssignmentEvidence(
            assignment_id="a2",
            learner_id="l1",
            skill_id=sk.skill_id,
            subject_key=sk.subject_key,
            topic_id=sk.topic_id,
            status="marked",
            marks_obtained=65,
            max_marks=100,
            validly_marked=True,
        )
        # MST-04: 85% meets the 80% mastery threshold.
        mastery_pass = AssignmentEvidence(
            assignment_id="a3",
            learner_id="l1",
            skill_id=sk.skill_id,
            subject_key=sk.subject_key,
            topic_id=sk.topic_id,
            status="marked",
            marks_obtained=85,
            max_marks=100,
            validly_marked=True,
        )
        r_mix = calculate_skill_mastery("l1", sk, [submitted, ordinary_pass, mastery_pass], [], [])
        self.assertEqual(r_mix.assignments.awaiting_marking, 1)
        self.assertEqual(r_mix.assignments.passed_ordinary, 2)
        self.assertEqual(r_mix.assignments.qualifying_mastery, 1)
        self.assertAlmostEqual(r_mix.assignments.mastery_pct or 0.0, 100.0 / 3.0, places=4)

    def test_mst_06_07_08_exercises_full_pass_and_no_duplicate_inflation(self) -> None:
        sk = make_skill(req_asg=1, req_ex=2, req_pp=1)
        # MST-06: 18/20 = 90% completed but NOT fully passed.
        partial = ExerciseEvidence(
            exercise_id="e1",
            learner_id="l1",
            skill_id=sk.skill_id,
            subject_key=sk.subject_key,
            topic_id=sk.topic_id,
            questions_presented=20,
            questions_answered=20,
            correct_responses=18,
            missed_concepts=("completing the square",),
        )
        # MST-07 & MST-08: Repeated identical completed exercise counts only once.
        full_a = ExerciseEvidence(
            exercise_id="e2",
            learner_id="l1",
            skill_id=sk.skill_id,
            subject_key=sk.subject_key,
            topic_id=sk.topic_id,
            questions_presented=10,
            questions_answered=10,
            correct_responses=10,
            attempt_number=1,
            revision=1,
        )
        full_b = ExerciseEvidence(
            exercise_id="e2",
            learner_id="l1",
            skill_id=sk.skill_id,
            subject_key=sk.subject_key,
            topic_id=sk.topic_id,
            questions_presented=10,
            questions_answered=10,
            correct_responses=10,
            attempt_number=2,
            revision=2,
        )
        res = calculate_skill_mastery("l1", sk, [], [partial, full_a, full_b], [])
        self.assertEqual(res.exercises.completed, 2)
        self.assertEqual(res.exercises.qualifying_mastery, 1)
        self.assertAlmostEqual(res.exercises.completion_pct or 0.0, 100.0)
        self.assertAlmostEqual(res.exercises.mastery_pct or 0.0, 50.0)

    def test_mst_09_10_11_past_papers_and_topic_level_weakness(self) -> None:
        sk = make_skill(req_asg=1, req_ex=1, req_pp=3)
        # MST-09: Passed both overall (78%) and topic (80%).
        p_pass = PastPaperEvidence(
            paper_id="pp1",
            learner_id="l1",
            skill_id=sk.skill_id,
            subject_key=sk.subject_key,
            topic_id=sk.topic_id,
            marks_obtained=78,
            max_marks=100,
            topic_marks_obtained=16,
            topic_max_marks=20,
        )
        # MST-10: Failed overall (55%).
        p_fail = PastPaperEvidence(
            paper_id="pp2",
            learner_id="l1",
            skill_id=sk.skill_id,
            subject_key=sk.subject_key,
            topic_id=sk.topic_id,
            marks_obtained=55,
            max_marks=100,
            topic_marks_obtained=11,
            topic_max_marks=20,
        )
        # MST-11: High overall score (82%), but weak in this topic (40%) -> MUST NOT qualify!
        p_topic_weak = PastPaperEvidence(
            paper_id="pp3",
            learner_id="l1",
            skill_id=sk.skill_id,
            subject_key=sk.subject_key,
            topic_id=sk.topic_id,
            marks_obtained=82,
            max_marks=100,
            topic_marks_obtained=8,
            topic_max_marks=20,
        )
        res = calculate_skill_mastery("l1", sk, [], [], [p_pass, p_fail, p_topic_weak])
        self.assertEqual(res.past_papers.completed, 3)
        self.assertEqual(res.past_papers.qualifying_mastery, 1)
        self.assertAlmostEqual(res.past_papers.mastery_pct or 0.0, 100.0 / 3.0, places=4)

    def test_mst_12_13_14_qualification_gates_and_practical(self) -> None:
        # MST-12: Weighted > 85% (100*0.4 + 50*0.3 + 100*0.3 = 85.0%), but exercises only 1/2 -> INCOMPLETE!
        sk = make_skill(req_asg=1, req_ex=2, req_pp=1)
        a1 = AssignmentEvidence("a1", "l1", sk.skill_id, sk.subject_key, sk.topic_id, "marked", 90, 100, validly_marked=True)
        e1 = ExerciseEvidence("e1", "l1", sk.skill_id, sk.subject_key, sk.topic_id, 10, 10, 10)
        p1 = PastPaperEvidence("p1", "l1", sk.skill_id, sk.subject_key, sk.topic_id, 85, 100)
        r_inc = calculate_skill_mastery("l1", sk, [a1], [e1], [p1])
        self.assertAlmostEqual(r_inc.weighted_mastery_score or 0.0, 85.0)
        self.assertEqual(r_inc.status, MasteryStatus.MASTERY_EVIDENCE_INCOMPLETE)

        # MST-13: All numerical & evidence requirements satisfied -> MASTERED!
        e2 = ExerciseEvidence("e2", "l1", sk.skill_id, sk.subject_key, sk.topic_id, 10, 10, 10)
        r_mast = calculate_skill_mastery("l1", sk, [a1], [e1, e2], [p1])
        self.assertAlmostEqual(r_mast.weighted_mastery_score or 0.0, 100.0)
        self.assertEqual(r_mast.status, MasteryStatus.MASTERED)

        # MST-14: Required practical remains unverified -> mastery withheld!
        sk_prac = make_skill(req_asg=1, req_ex=2, req_pp=1, requires_practical=True)
        r_no_prac = calculate_skill_mastery("l1", sk_prac, [a1], [e1, e2], [p1])
        self.assertEqual(r_no_prac.status, MasteryStatus.MASTERY_EVIDENCE_INCOMPLETE)
        self.assertEqual(r_no_prac.evidence_sufficiency, EvidenceSufficiency.PRACTICAL_UNVERIFIED)

        pr = PracticalCompetencyEvidence("pr1", "l1", sk_prac.skill_id, sk_prac.subject_key, sk_prac.topic_id, "practical", True, True)
        r_with_prac = calculate_skill_mastery("l1", sk_prac, [a1], [e1, e2], [p1], [pr])
        self.assertEqual(r_with_prac.status, MasteryStatus.MASTERED)

    def test_mst_15_16_18_19_20_unavailable_corrections_invalidation_and_optional(self) -> None:
        # MST-15: No evidence -> Not yet assessed
        sk = make_skill(req_asg=2, req_ex=1, req_pp=1)
        self.assertEqual(calculate_skill_mastery("l1", sk, [], [], []).status, MasteryStatus.NOT_YET_ASSESSED)

        # MST-16: Required resource unpublished -> platform evidence gap, never false learner failure
        sk_unpub = make_skill(req_asg=2, pub_asg=1, req_ex=1, req_pp=1)
        r_unpub = calculate_skill_mastery("l1", sk_unpub, [], [], [])
        self.assertEqual(r_unpub.evidence_sufficiency, EvidenceSufficiency.MORE_ASSESSMENT_EVIDENCE_NEEDED)

        # MST-18 & MST-19: Mark correction (rev 2) & invalidation (rev 3) recalculate cleanly
        a_v1 = AssignmentEvidence("a1", "l1", sk.skill_id, sk.subject_key, sk.topic_id, "marked", 60, 100, revision=1, validly_marked=True)
        a_v2 = AssignmentEvidence("a1", "l1", sk.skill_id, sk.subject_key, sk.topic_id, "marked", 88, 100, revision=2, validly_marked=True)
        r_corr = calculate_skill_mastery("l1", sk, [a_v1, a_v2], [], [])
        self.assertEqual(r_corr.assignments.qualifying_mastery, 1)

        a_v3 = AssignmentEvidence("a1", "l1", sk.skill_id, sk.subject_key, sk.topic_id, "invalidated", 88, 100, revision=3, validly_marked=False)
        r_inv = calculate_skill_mastery("l1", sk, [a_v1, a_v2, a_v3], [], [])
        self.assertEqual(r_inv.assignments.qualifying_mastery, 0)

        # MST-20: Optional resource published & completed does NOT alter required denominator
        opt = AssignmentEvidence("a-opt", "l1", sk.skill_id, sk.subject_key, sk.topic_id, "marked", 95, 100, is_required=False, validly_marked=True)
        r_opt = calculate_skill_mastery("l1", sk, [a_v2, opt], [], [])
        self.assertEqual(r_opt.assignments.required, 2)
        self.assertEqual(r_opt.assignments.qualifying_mastery, 1)
        self.assertEqual(r_opt.assignments.optional_qualifying, 1)

    def test_section_85_exact_calculation_74_5_proficient(self) -> None:
        """§85: 4/5 assignments (80%), 6/8 exercises (75%), 2/3 past papers (66.6667%) -> 74.5% Proficient."""
        sk = make_skill(req_asg=5, req_ex=8, req_pp=3)
        asgs = [
            AssignmentEvidence(f"a{i}", "l1", sk.skill_id, sk.subject_key, sk.topic_id, "marked", 85 if i < 4 else 60, 100, validly_marked=True)
            for i in range(5)
        ]
        exs = [
            ExerciseEvidence(f"e{i}", "l1", sk.skill_id, sk.subject_key, sk.topic_id, 10, 10, 10 if i < 6 else 8)
            for i in range(8)
        ]
        pps = [
            PastPaperEvidence(f"p{i}", "l1", sk.skill_id, sk.subject_key, sk.topic_id, 75 if i < 2 else 55, 100)
            for i in range(3)
        ]
        res = calculate_skill_mastery("l1", sk, asgs, exs, pps)
        self.assertAlmostEqual(res.assignments.mastery_pct or 0.0, 80.0, places=6)
        self.assertAlmostEqual(res.exercises.mastery_pct or 0.0, 75.0, places=6)
        self.assertAlmostEqual(res.past_papers.mastery_pct or 0.0, 200.0 / 3.0, places=6)
        self.assertAlmostEqual(res.weighted_mastery_score or 0.0, 74.5, places=6)
        self.assertEqual(res.status, MasteryStatus.PROFICIENT)


class TestPythonEventsAndDAGSuite(unittest.TestCase):
    """PY-01 through PY-12 + DAG cycle validation + HTTP service tests."""

    def test_py_events_idempotency_ordering_incremental_quarantine_and_reconciliation(self) -> None:
        sk1 = make_skill("sk-1", req_asg=1, req_ex=1, req_pp=1)
        sk2 = make_skill("sk-2", req_asg=1, req_ex=1, req_pp=1)
        skills = {"sk-1": sk1, "sk-2": sk2}
        proc = MasteryEventProcessor()

        # PY-01 & PY-06: Valid event recalculates ONLY affected skill sk-1
        ev1 = AcademicEvent(
            event_id="evt-1",
            event_type="AssignmentMarked",
            learner_id="l1",
            assessment_id="a1",
            skill_id="sk-1",
            subject_key=sk1.subject_key,
            topic_id=sk1.topic_id,
            curriculum_version="2020-revised",
            revision=2,
            occurred_at="2026-12-07T10:00:00Z",
            payload={"status": "marked", "marks_obtained": 86, "max_marks": 100, "validly_marked": True},
        )
        o1 = proc.process_event(ev1, skills)
        self.assertTrue(o1.accepted)
        self.assertEqual(o1.recalculated_skill_ids, ["sk-1"])
        self.assertAlmostEqual(o1.updated_results["sk-1"]["weighted_mastery_score"], 40.0)

        # PY-02: Duplicate event ignored cleanly
        o_dup = proc.process_event(ev1, skills)
        self.assertTrue(o_dup.duplicate)
        self.assertEqual(o_dup.recalculated_skill_ids, [])

        # PY-03 & PY-11: Out-of-order older revision cannot overwrite newer revision
        ev_old = AcademicEvent(
            event_id="evt-old",
            event_type="AssignmentMarked",
            learner_id="l1",
            assessment_id="a1",
            skill_id="sk-1",
            subject_key=sk1.subject_key,
            topic_id=sk1.topic_id,
            curriculum_version="2020-revised",
            revision=1,
            occurred_at="2026-12-07T09:00:00Z",
            payload={"status": "marked", "marks_obtained": 40, "max_marks": 100, "validly_marked": True},
        )
        o_old = proc.process_event(ev_old, skills)
        self.assertTrue(o_old.stale_ignored)
        self.assertAlmostEqual(proc.cached_skill_mastery[("l1", "sk-1")][1].weighted_mastery_score or 0.0, 40.0)

        # PY-08: Invalid marks (> max_marks) quarantined
        ev_bad = AcademicEvent(
            event_id="evt-bad",
            event_type="AssignmentMarked",
            learner_id="l1",
            assessment_id="a-bad",
            skill_id="sk-1",
            subject_key=sk1.subject_key,
            topic_id=sk1.topic_id,
            curriculum_version="2020-revised",
            revision=1,
            occurred_at="2026-12-07T10:05:00Z",
            payload={"status": "marked", "marks_obtained": 150, "max_marks": 100, "validly_marked": True},
        )
        o_bad = proc.process_event(ev_bad, skills)
        self.assertFalse(o_bad.accepted)
        self.assertEqual(o_bad.quarantined_reason, "marks_out_of_range")

        # PY-07: Mastery policy change performs versioned recalculation
        ev_pol = AcademicEvent(
            event_id="evt-pol",
            event_type="MasteryPolicyUpdated",
            learner_id="l1",
            assessment_id="policy-v2",
            skill_id="",
            subject_key="",
            topic_id="",
            curriculum_version="2020-revised",
            revision=1,
            occurred_at="2026-12-07T10:10:00Z",
            payload={"policy": {"version": 2, "assignment_weight": 0.50, "exercise_weight": 0.25, "past_paper_weight": 0.25}},
        )
        o_pol = proc.process_event(ev_pol, skills)
        self.assertTrue(o_pol.accepted)
        self.assertAlmostEqual(o_pol.updated_results["sk-1"]["weighted_mastery_score"], 50.0)

        # PY-10: Reconciliation detects and processes missed event
        ev_missed = AcademicEvent(
            event_id="evt-missed",
            event_type="ExerciseCompleted",
            learner_id="l1",
            assessment_id="e1",
            skill_id="sk-2",
            subject_key=sk2.subject_key,
            topic_id=sk2.topic_id,
            curriculum_version="2020-revised",
            revision=1,
            occurred_at="2026-12-07T10:15:00Z",
            payload={"questions_presented": 10, "questions_answered": 10, "correct_responses": 10},
        )
        recovered = proc.reconcile([ev1, ev_missed], skills)
        self.assertEqual(len(recovered), 1)
        self.assertEqual(recovered[0].event_id, "evt-missed")
        self.assertAlmostEqual(recovered[0].updated_results["sk-2"]["weighted_mastery_score"], 25.0)

    def test_dag_cycle_detection(self) -> None:
        clean = [SkillDependency("b", "a"), SkillDependency("c", "b")]
        self.assertEqual(detect_dependency_cycles(clean), [])
        cyclic = [SkillDependency("b", "a"), SkillDependency("c", "b"), SkillDependency("a", "c")]
        self.assertTrue(len(detect_dependency_cycles(cyclic)) >= 1)

    def test_http_service_and_boundary_py_12(self) -> None:
        srv = create_server("127.0.0.1", 0)
        port = srv.server_address[1]
        t = threading.Thread(target=srv.serve_forever, daemon=True)
        t.start()
        try:
            with urllib.request.urlopen(f"http://127.0.0.1:{port}/health", timeout=3) as r:
                health = json.loads(r.read().decode("utf-8"))
                self.assertEqual(health["status"], "ok")
                self.assertFalse(health["operational_db_write"])

            # Policy validation rejects weights != 1.0
            req = urllib.request.Request(
                f"http://127.0.0.1:{port}/v1/mastery/policy/validate",
                data=json.dumps({"assignment_weight": 0.5, "exercise_weight": 0.5, "past_paper_weight": 0.2}).encode("utf-8"),
                headers={"Content-Type": "application/json"},
                method="POST",
            )
            with self.assertRaises(urllib.error.HTTPError) as ctx:
                urllib.request.urlopen(req, timeout=3)
            self.assertEqual(ctx.exception.code, 400)

            # Full evaluation endpoint
            eval_payload = {
                "learner_id": "s3-daniel",
                "skills": [
                    {
                        "skill_id": "math-quad",
                        "subject_key": "mathematics",
                        "subject_name": "Mathematics",
                        "academic_class": "Senior 3",
                        "term": "Term 1",
                        "topic_id": "t-quad",
                        "topic_name": "Quadratic Equations",
                        "title": "Solving Quadratic Equations",
                        "evidence_plan": {
                            "skill_id": "math-quad",
                            "required_assignments": 5,
                            "published_assignments": 5,
                            "required_exercises": 8,
                            "published_exercises": 8,
                            "required_past_papers": 3,
                            "published_past_papers": 3,
                        },
                    }
                ],
                "assignments": [
                    {"assignment_id": f"a{i}", "skill_id": "math-quad", "status": "marked", "marks_obtained": 85 if i < 4 else 60, "max_marks": 100, "validly_marked": True}
                    for i in range(5)
                ],
                "exercises": [
                    {"exercise_id": f"e{i}", "skill_id": "math-quad", "questions_presented": 10, "questions_answered": 10, "correct_responses": 10 if i < 6 else 7}
                    for i in range(8)
                ],
                "past_papers": [
                    {"paper_id": f"p{i}", "skill_id": "math-quad", "marks_obtained": 75 if i < 2 else 50, "max_marks": 100}
                    for i in range(3)
                ],
                "engagement": {"videos_watched": 14, "books_opened": 6, "study_minutes": 320, "topics_explored": 5, "total_topics": 8},
            }
            req2 = urllib.request.Request(
                f"http://127.0.0.1:{port}/v1/mastery/evaluate",
                data=json.dumps(eval_payload).encode("utf-8"),
                headers={"Content-Type": "application/json"},
                method="POST",
            )
            with urllib.request.urlopen(req2, timeout=3) as r:
                out = json.loads(r.read().decode("utf-8"))
                self.assertAlmostEqual(out["skills"][0]["weighted_mastery_score"], 74.5, places=4)
                self.assertEqual(out["skills"][0]["status"], "proficient")
                self.assertEqual(out["indicators"]["learning_engagement"]["videos_watched"], 14)
                self.assertTrue(len(out["achievements"]) >= 3)
                self.assertFalse(out["achievements"][0]["is_official_qualification"])
        finally:
            srv.shutdown()
            srv.server_close()

    def test_full_end_to_end_evaluation_and_motivation(self) -> None:
        sk = make_skill(req_asg=1, req_ex=1, req_pp=1)
        out = evaluate_learner_intelligence(
            learner_id="l1",
            skills=[sk],
            assignments=[AssignmentEvidence("a1", "l1", sk.skill_id, sk.subject_key, sk.topic_id, "marked", 92, 100, validly_marked=True)],
            exercises=[ExerciseEvidence("e1", "l1", sk.skill_id, sk.subject_key, sk.topic_id, 10, 10, 10)],
            past_papers=[PastPaperEvidence("p1", "l1", sk.skill_id, sk.subject_key, sk.topic_id, 84, 100)],
            prior_mastery_by_skill={sk.skill_id: 50.0},
        )
        self.assertEqual(out["skills"][0]["status"], "mastered")
        self.assertEqual(out["indicators"]["learning_improvement"]["average_delta_pct"], 50.0)
        self.assertTrue(any("improved from 50% to 100%" in m for m in out["motivational_feedback"]))


if __name__ == "__main__":
    unittest.main()
