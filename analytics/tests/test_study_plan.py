"""Deterministic study-plan rules (exam preparation and targeted study recommendations, 18 Dec 2026 brief).

Covers:
- §6.4 the pilot score: 35/20/15/10/10/10, features on 0–1, weights renormalised over known features,
  eligibility as a gate, ties broken by lower effort then stable ID, components and rule version logged
- §6.2 priority order: teacher-required work, blocking prerequisites, exam gaps, due retrieval, stretch
- §6.5 plan balance: one next action, at most two alternatives, a time cap that never drops required
  work, equivalent versions merged with every teacher's attribution kept, excess deferred, a failed
  explanation not repeated when another format exists
- §7 format evidence: neutral until three comparable episodes on two dates, n/(n+5) shrinkage toward
  neutral, bounded, older evidence decays, delayed gains kept apart from immediate ones, mixed-format
  sequences never credited to one format
- §6 decision table and the two-cycle stop rule
"""

from __future__ import annotations

import unittest
from datetime import date

from maple_intelligence.study_plan import (
    RULE_VERSION,
    WEIGHTS,
    Candidate,
    Episode,
    build_plan,
    format_evidence,
    next_step,
    score_candidate,
)


def cand(cid: str, **kw) -> Candidate:
    base = dict(
        candidate_id=cid,
        priority="exam_gap",
        features={
            "skill_fit": 0.5,
            "exam_relevance": 0.5,
            "difficulty_fit": 0.5,
            "quality": 0.5,
            "effort": 0.5,
            "format_benefit": 0.5,
        },
        effort_minutes=15,
    )
    base.update(kw)
    return Candidate(**base)


class PilotScoreTests(unittest.TestCase):
    def test_weights_are_the_pilot_hypothesis(self) -> None:
        self.assertEqual(
            WEIGHTS,
            {
                "skill_fit": 0.35,
                "exam_relevance": 0.20,
                "difficulty_fit": 0.15,
                "quality": 0.10,
                "effort": 0.10,
                "format_benefit": 0.10,
            },
        )
        self.assertAlmostEqual(sum(WEIGHTS.values()), 1.0)

    def test_score_is_the_weighted_sum_with_components_logged(self) -> None:
        c = cand("a", features={"skill_fit": 1.0, "exam_relevance": 0.0, "difficulty_fit": 1.0,
                                "quality": 0.0, "effort": 1.0, "format_benefit": 0.0})
        result = score_candidate(c)
        self.assertAlmostEqual(result.score, 0.35 + 0.15 + 0.10)
        self.assertAlmostEqual(result.components["skill_fit"], 0.35)
        self.assertEqual(result.rule_version, RULE_VERSION)

    def test_unknown_evidence_renormalises_the_remaining_weights(self) -> None:
        c = cand("a", features={"skill_fit": 1.0, "exam_relevance": None, "difficulty_fit": 0.0,
                                "quality": None, "effort": None, "format_benefit": None})
        # Only skill fit (0.35) and difficulty fit (0.15) are known: 0.35 / 0.50.
        self.assertAlmostEqual(score_candidate(c).score, 0.7)
        self.assertEqual(score_candidate(c).unknown, ("effort", "exam_relevance", "format_benefit", "quality"))

    def test_features_outside_zero_to_one_are_refused(self) -> None:
        with self.assertRaises(ValueError):
            score_candidate(cand("a", features={"skill_fit": 1.4}))

    def test_no_known_evidence_scores_zero_rather_than_dividing_by_zero(self) -> None:
        self.assertEqual(score_candidate(cand("a", features={})).score, 0.0)


class PlanTests(unittest.TestCase):
    def test_ineligible_resources_never_reach_the_plan_and_say_why(self) -> None:
        plan = build_plan([cand("a", features={"skill_fit": 1.0}), cand("b", eligible=False, ineligible_reason="licence")])
        self.assertEqual(plan.next_action.candidate_id, "a")
        self.assertEqual([(e.candidate_id, e.reason) for e in plan.excluded], [("b", "licence")])

    def test_priority_comes_before_score(self) -> None:
        plan = build_plan([
            cand("stretch", priority="stretch", features={"skill_fit": 1.0}),
            cand("required", priority="teacher_required", required=True, features={"skill_fit": 0.1}),
            cand("prereq", priority="blocking_prerequisite", features={"skill_fit": 0.9}),
        ])
        self.assertEqual(plan.next_action.candidate_id, "required")
        self.assertEqual([c.candidate_id for c in plan.alternatives], ["prereq", "stretch"])

    def test_ties_go_to_the_lighter_task_then_the_stable_id(self) -> None:
        plan = build_plan([cand("b", effort_minutes=20), cand("c", effort_minutes=10), cand("a", effort_minutes=10)])
        self.assertEqual([plan.next_action.candidate_id] + [c.candidate_id for c in plan.alternatives], ["a", "c", "b"])

    def test_the_same_inputs_give_the_same_plan(self) -> None:
        items = [cand(str(i), features={"skill_fit": (i % 3) / 2}) for i in range(8)]
        self.assertEqual(build_plan(items).to_dict(), build_plan(list(reversed(items))).to_dict())

    def test_at_most_two_alternatives_and_a_finite_week(self) -> None:
        plan = build_plan([cand(str(i)) for i in range(10)], budget_minutes=60)
        self.assertEqual(len(plan.alternatives), 2)
        self.assertEqual(sum(c.effort_minutes for c in plan.week), 60)
        self.assertEqual(len(plan.deferred), 6)

    def test_required_work_is_never_dropped_by_the_time_cap(self) -> None:
        plan = build_plan(
            [cand("r1", priority="teacher_required", required=True, effort_minutes=40),
             cand("r2", priority="teacher_required", required=True, effort_minutes=40),
             cand("s", effort_minutes=10)],
            budget_minutes=60,
        )
        self.assertEqual({c.candidate_id for c in plan.week}, {"r1", "r2"})
        self.assertEqual(plan.conflicts, ("required work exceeds the learner's weekly time: 80 of 60 minutes",))
        self.assertEqual([c.candidate_id for c in plan.deferred], ["s"])

    def test_equivalent_versions_merge_and_keep_every_teachers_attribution(self) -> None:
        plan = build_plan([
            cand("book-1", equivalence_key="book:42:ch3", teacher_ids=(7,), priority="teacher_required", required=True),
            cand("book-2", equivalence_key="book:42:ch3", teacher_ids=(9,), priority="teacher_required", required=True),
        ])
        self.assertEqual(plan.next_action.candidate_id, "book-1")
        self.assertEqual(plan.next_action.teacher_ids, (7, 9))
        self.assertEqual(plan.alternatives, ())

    def test_a_failed_explanation_gives_way_to_another_format(self) -> None:
        plan = build_plan([
            cand("video", format="video", failed_before=True, features={"skill_fit": 1.0}),
            cand("reading", format="reading", features={"skill_fit": 0.6}),
        ])
        self.assertEqual(plan.next_action.candidate_id, "reading")

    def test_an_empty_catalogue_asks_for_a_catalogue_action(self) -> None:
        plan = build_plan([cand("a", eligible=False, ineligible_reason="no accessible version")])
        self.assertIsNone(plan.next_action)
        self.assertEqual(plan.catalogue_gap, True)


def ep(fmt: str, gain: float, day: int, **kw) -> Episode:
    base = dict(format=fmt, gain=gain, typical_gain=0.0, on=date(2026, 12, day), delayed=True)
    base.update(kw)
    return Episode(**base)


class FormatEvidenceTests(unittest.TestCase):
    today = date(2026, 12, 19)

    def test_neutral_until_three_episodes_on_two_dates(self) -> None:
        few = format_evidence([ep("video", 0.4, 1), ep("video", 0.4, 2)], today=self.today)
        same_day = format_evidence([ep("video", 0.4, 3)] * 3, today=self.today)
        self.assertEqual(few["video"].adjustment, 0.0)
        self.assertEqual(few["video"].status, "insufficient")
        self.assertEqual(same_day["video"].adjustment, 0.0)

    def test_sparse_evidence_is_shrunk_toward_neutral(self) -> None:
        got = format_evidence([ep("video", 0.2, 17), ep("video", 0.2, 18), ep("video", 0.2, 19)], today=self.today)
        # n/(n+5) * observed difference = 3/8 * 0.2 = 0.075 (all recent, so decay is negligible).
        self.assertAlmostEqual(got["video"].adjustment, 0.075, places=2)
        self.assertEqual(got["video"].n, 3)

    def test_the_adjustment_is_bounded(self) -> None:
        got = format_evidence([ep("video", 1.0, d) for d in range(1, 29)], today=date(2026, 12, 29))
        self.assertLessEqual(got["video"].adjustment, 0.25)

    def test_older_evidence_counts_for_less(self) -> None:
        recent = format_evidence([ep("video", 0.3, d) for d in (16, 17, 18)], today=self.today)
        old = format_evidence([ep("video", 0.3, d) for d in (16, 17, 18)], today=date(2027, 6, 1))
        self.assertLess(old["video"].adjustment, recent["video"].adjustment)

    def test_delayed_and_immediate_gains_stay_apart_and_delayed_leads(self) -> None:
        eps = [ep("video", 0.4, d, delayed=False) for d in (10, 11, 12)] + [ep("video", -0.1, d) for d in (13, 14, 15)]
        got = format_evidence(eps, today=self.today)["video"]
        self.assertGreater(got.immediate, 0)
        self.assertLess(got.delayed, 0)
        self.assertLess(got.adjustment, 0)

    def test_assisted_or_mixed_format_checks_never_credit_one_format(self) -> None:
        eps = [ep("video", 0.5, d, assisted=True) for d in (10, 11, 12)] + \
              [ep("video", 0.5, d, sequence=("video", "reading")) for d in (13, 14, 15)]
        got = format_evidence(eps, today=self.today)
        self.assertEqual(got["video"].adjustment, 0.0)
        self.assertEqual(got["video"].n, 0)


class NextStepTests(unittest.TestCase):
    def test_the_decision_table(self) -> None:
        self.assertEqual(next_step(score=0.3, prerequisite_missing=True), "repair_prerequisite")
        self.assertEqual(next_step(score=0.3, high_effort=True), "switch_explanation_and_teacher_review")
        self.assertEqual(next_step(score=0.9, timed_score=0.4), "timed_section_and_pacing")
        self.assertEqual(next_step(score=0.9, practical_missing=True), "practical_demonstration")
        self.assertEqual(next_step(score=0.9, secure_fresh=True, secure_delayed=True), "advance")
        self.assertEqual(next_step(score=None), "diagnostic")
        self.assertEqual(next_step(score=None, no_device=True), "offline_alternative")

    def test_two_attempted_cycles_without_progress_stop_automatic_repetition(self) -> None:
        self.assertEqual(next_step(score=0.3, stalled_cycles=2, has_teacher=True), "teacher_review")
        self.assertEqual(next_step(score=0.3, stalled_cycles=2, has_teacher=False), "approved_support_and_diagnostic")

    def test_a_pending_mark_waits(self) -> None:
        self.assertEqual(next_step(score=0.3, marking_pending=True), "wait_for_marking")


class RankEndpointTests(unittest.TestCase):
    def test_go_posts_candidates_and_gets_the_plan_with_its_reasons(self) -> None:
        import json
        import threading
        import urllib.request

        from maple_intelligence.server import create_server

        server = create_server("127.0.0.1", 0)
        threading.Thread(target=server.serve_forever, daemon=True).start()
        try:
            body = json.dumps({
                "today": "2026-12-19",
                "budget_minutes": 30,
                "candidates": [
                    {"candidate_id": "rec-1", "priority": "teacher_required", "required": True, "format": "reading",
                     "features": {"skill_fit": 0.9}, "effort_minutes": 15, "teacher_ids": [7]},
                    {"candidate_id": "lib-2", "priority": "exam_gap", "format": "video",
                     "features": {"skill_fit": 0.8}, "effort_minutes": 20},
                ],
                "episodes": [{"format": "video", "gain": 0.2, "on": f"2026-12-1{d}", "delayed": True} for d in (5, 6, 7)],
            }).encode()
            req = urllib.request.Request(f"http://127.0.0.1:{server.server_address[1]}/v1/study/rank", data=body,
                                         headers={"Content-Type": "application/json"}, method="POST")
            with urllib.request.urlopen(req, timeout=3) as r:
                out = json.loads(r.read())
        finally:
            server.shutdown()
        self.assertEqual(out["next_action"]["candidate_id"], "rec-1")
        self.assertEqual([c["candidate_id"] for c in out["deferred"]], ["lib-2"])
        self.assertEqual(out["rule_version"], RULE_VERSION)
        self.assertEqual(out["format_evidence"]["video"]["status"], "adjusted")
        self.assertIn("format_benefit", out["alternatives"][0]["components"])


if __name__ == "__main__":
    unittest.main()
