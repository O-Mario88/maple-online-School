"""Comprehensive tests for Collaborative Academic Intelligence (§94–104).

Covers:
- §94 Reading analytics (background tabs, idle exclusion, fast-scroll anti-cheat, multi-device dedup, offline sync)
- §95 Video analytics (seek-to-end rejection, rewatch revision vs unique coverage, playback speed)
- §96 Live class attendance (reconnection merge, partial attendance, cancelled exclusion, recording catch-up separation)
- §97 Study Squad analytics (chat vs meaningful contribution, spam dedup, parent-safe summary)
- §31 Learning Effort vs Academic Mastery support matrix (Situations A..E)
- §102 Intervention lifecycle & before/after reassessment effectiveness
- §58 Parent Weekly Report privacy & accuracy
- §100 Institutional aggregation (strict independent-learner exclusion & cohort safeguards)
"""

from __future__ import annotations

import unittest

from maple_intelligence.collaborative import (
    CohortLearnerRecord,
    aggregate_institution_intelligence,
    build_parent_weekly_report,
    classify_effort_vs_mastery,
    evaluate_intervention_outcome,
)
from maple_intelligence.engagement import (
    LiveSessionRecord,
    ReadingHeartbeat,
    StudySquadContribution,
    VideoSegmentEvent,
    analyze_attendance,
    analyze_reading,
    analyze_study_squad,
    analyze_videos,
    calculate_engagement_index,
    reconcile_cross_device_active_time,
)


class TestReadingVideoAttendanceSquad(unittest.TestCase):
    def test_s94_reading_overlap_idle_background_and_fast_scroll(self) -> None:
        # 1. Fast scroll to final page (10s total, only pages 1 and 10) -> NOT completed!
        fast_scroll = [
            ReadingHeartbeat("r1", "book-fast", "l1", "math", "t1", "web", 0, 10, (1, 10), 10),
        ]
        s_fast = analyze_reading(fast_scroll)[0]
        self.assertNotEqual(s_fast.status, "completed")
        self.assertFalse(s_fast.mastery_awarded)

        # 2. Multi-device overlapping sessions + background tab + idle + duplicate offline sync
        hbs = [
            # Laptop: 0..600s (10 min), sections 1..5
            ReadingHeartbeat("e1", "book-1", "l1", "math", "t1", "laptop", 0, 600, (1, 2, 3, 4, 5), 10),
            # Phone overlapping 300..900s -> merged span must be 0..900s = 15 min (NOT 20 min!)
            ReadingHeartbeat("e2", "book-1", "l1", "math", "t1", "phone", 300, 900, (6, 7, 8, 9), 10),
            # Duplicate offline sync of e2 -> ignored
            ReadingHeartbeat("e2", "book-1", "l1", "math", "t1", "phone", 300, 900, (6, 7, 8, 9), 10, offline_synced=True),
            # Background tab 1000..2000s -> excluded from active time
            ReadingHeartbeat("e3", "book-1", "l1", "math", "t1", "laptop", 1000, 2000, (9,), 10, tab_visible=False),
            # Idle > 420s -> excluded from active time
            ReadingHeartbeat("e4", "book-1", "l1", "math", "t1", "laptop", 2100, 2700, (9,), 10, idle_seconds=600),
        ]
        s = analyze_reading(hbs)[0]
        self.assertAlmostEqual(s.estimated_active_minutes, 15.0, places=1)
        self.assertEqual(s.distinct_sections_visited, 9)
        self.assertEqual(s.status, "completed")
        self.assertFalse(s.mastery_awarded)

    def test_s95_video_seek_rejection_rewatch_and_speed(self) -> None:
        # 30-min (1800s) video:
        # - Legitimately watched 0..1440s (24 min) at 1.5x speed (elapsed 960s = 16 min)
        # - Rewatched 0..300s (5 min) at 1.0x speed (elapsed 300s = 5 min) -> revision only, NOT >80% coverage!
        # - Instant seek 1440..1800s in 1 second -> rejected!
        evs = [
            VideoSegmentEvent("v1", "vid-1", "l1", "phy", "t1", 1800, 0, 1440, elapsed_watch_sec=960, playback_rate=1.5),
            VideoSegmentEvent("v2", "vid-1", "l1", "phy", "t1", 1800, 0, 300, elapsed_watch_sec=300, playback_rate=1.0),
            VideoSegmentEvent("v3", "vid-1", "l1", "phy", "t1", 1800, 1440, 1800, elapsed_watch_sec=1, playback_rate=1.0),
        ]
        v = analyze_videos(evs)[0]
        self.assertAlmostEqual(v.unique_coverage_pct, 80.0, places=1)
        self.assertAlmostEqual(v.unique_covered_minutes, 24.0, places=1)
        self.assertAlmostEqual(v.actual_viewing_minutes, 21.0, places=1)
        self.assertAlmostEqual(v.revision_minutes, 5.0, places=1)
        self.assertTrue(v.completed)
        self.assertFalse(v.mastery_awarded)

    def test_s96_live_attendance_reconnections_cancelled_and_recording_separation(self) -> None:
        recs = [
            # Full attendance via two reconnected segments (20m + 15m = 35/40m = 87.5%)
            LiveSessionRecord("s1", "l1", "math", 40, ((0, 1200), (1500, 2400))),
            # Cancelled class -> excluded from denominator
            LiveSessionRecord("s2", "l1", "math", 40, (), cancelled=True),
            # Connectivity interrupted with recording watched -> NOT counted as live present, tracked as catchup
            LiveSessionRecord("s3", "l1", "math", 40, ((0, 600),), connectivity_interrupted=True, recording_watched=True),
            # Absent live but watched recording -> status recording_watched (not live present!)
            LiveSessionRecord("s4", "l1", "math", 40, (), recording_watched=True),
            # Excused absence -> excluded from attendance rate denominator
            LiveSessionRecord("s5", "l1", "math", 40, (), excused=True),
        ]
        att = analyze_attendance(recs)
        self.assertEqual(att.eligible_classes, 4)
        self.assertEqual(att.attended_full, 1)
        self.assertEqual(att.connectivity_interrupted, 1)
        self.assertEqual(att.recording_catchup_count, 2)
        self.assertEqual(att.statuses["s2"], "cancelled")
        self.assertEqual(att.statuses["s4"], "recording_watched")
        self.assertAlmostEqual(att.attendance_rate_pct or 0.0, 33.3, places=1)

    def test_s97_study_squad_meaningful_vs_spam_and_parent_privacy(self) -> None:
        posts = [
            StudySquadContribution("p1", "sq1", "l1", "phy", "t1", "chat_message", "h1"),
            StudySquadContribution("p2", "sq1", "l1", "phy", "t1", "chat_message", "h1"),  # duplicate spam
            StudySquadContribution("p3", "sq1", "l1", "phy", "t1", "worked_solution", "h2"),
            StudySquadContribution("p4", "sq1", "l1", "phy", "t1", "teacher_verified_rubric", "h3", teacher_verified=True),
        ]
        sq = analyze_study_squad(posts)
        self.assertEqual(sq.duplicate_or_spam_filtered, 1)
        self.assertEqual(sq.meaningful_contributions, 2)
        self.assertEqual(sq.teacher_verified_tasks, 1)
        self.assertFalse(sq.mastery_awarded_from_chat)
        self.assertIn("2 meaningful academic contributions", sq.parent_safe_summary)

    def test_res_08_and_par_09_cross_device_dedup_and_capped_engagement_index(self) -> None:
        # RES-08: 60 min reading on laptop + 60 min overlapping video on phone -> 60m deduplicated (NOT 120m!)
        t = reconcile_cross_device_active_time(
            reading_intervals=[(0, 3600)],
            video_intervals=[(0, 3600)],
        )
        self.assertAlmostEqual(t.estimated_reading_minutes, 60.0)
        self.assertAlmostEqual(t.actual_video_minutes, 60.0)
        self.assertAlmostEqual(t.deduplicated_total_minutes, 60.0)
        self.assertAlmostEqual(t.overlap_removed_minutes, 60.0)

        # PAR-09 & §15.2: Independent learner without live classes or Study Squad is NOT penalized,
        # and 900 minutes (> 300 min target) caps active_study_time at 100%.
        idx = calculate_engagement_index(
            reading_pct=80.0,
            video_pct=80.0,
            live_class_pct=None,
            study_squad_pct=None,
            plan_consistency_pct=80.0,
            active_minutes=900.0,
            target_minutes=300.0,
        )
        self.assertIn("live_class", idx.not_applicable_components)
        self.assertIn("study_squad", idx.not_applicable_components)
        self.assertEqual(idx.component_scores["active_study_time"], 100.0)
        self.assertFalse(idx.mastery_included)
        # (80*0.2 + 80*0.2 + 80*0.15 + 100*0.10) / (0.2 + 0.2 + 0.15 + 0.10) = 54 / 0.65 = 83.1
        self.assertAlmostEqual(idx.index_pct or 0.0, 83.1, places=1)


class TestEffortInterventionParentInstitution(unittest.TestCase):
    def test_s31_effort_vs_mastery_situations(self) -> None:
        # Situation E: Insufficient evidence never placed in A..D
        self.assertEqual(classify_effort_vs_mastery(None, 0.0, 400, 5, 0, 0).situation, "E")
        # Work already marked is not asked for again as a first exercise: the outcomes it missed come first.
        marked = classify_effort_vs_mastery(None, 7.1, 0, 0, 0, 0, outcomes_to_revisit=1)
        self.assertEqual(marked.situation, "E")
        self.assertIn("marked and not yet demonstrated", marked.recommended_actions[0])
        # Nor is a learner with good marks on two topics told that nothing has been assessed (audit A09).
        good = classify_effort_vs_mastery(75.0, 14.3, 0, 0, 1, 0, topics_assessed=2, topics_total=14)
        self.assertEqual(good.situation, "E")
        self.assertIn("2 of 14 topics have marked work", good.interpretation)
        self.assertNotIn("initial", good.recommended_actions[0])
        # Situation B: Physics case — 6h20m (380m), 5/5 videos, 48% mastery -> targeted teacher support!
        b = classify_effort_vs_mastery(48.0, 80.0, 380.0, 5, 5, 2)
        self.assertEqual(b.situation, "B")
        self.assertTrue(len(b.detected_patterns) >= 1)
        # Situation A: Strong effort + strong mastery
        self.assertEqual(classify_effort_vs_mastery(88.0, 100.0, 300.0, 4, 4, 4).situation, "A")
        # Situation C: Strong mastery + light observed platform effort
        self.assertEqual(classify_effort_vs_mastery(86.0, 100.0, 30.0, 0, 2, 2).situation, "C")
        # Situation D: Limited effort + limited mastery
        self.assertEqual(classify_effort_vs_mastery(42.0, 60.0, 25.0, 0, 1, 0).situation, "D")

    def test_s102_intervention_requires_independent_reassessment(self) -> None:
        # Completing 4/4 activities without reassessment -> awaiting_reassessment, gap NOT resolved
        o1 = evaluate_intervention_outcome("int-1", 48.0, 4, 4, reassessment_mastery_pct=None)
        self.assertEqual(o1.next_status, "awaiting_reassessment")
        self.assertFalse(o1.gap_resolved)
        # Independent reassessment raises mastery 48% -> 76% (+28 pts) -> improvement_demonstrated
        o2 = evaluate_intervention_outcome("int-1", 48.0, 4, 4, reassessment_mastery_pct=76.0)
        self.assertEqual(o2.next_status, "improvement_demonstrated")
        self.assertAlmostEqual(o2.delta_pts or 0.0, 28.0)
        self.assertTrue(o2.gap_resolved)

    def test_s58_parent_weekly_report_and_privacy(self) -> None:
        att = analyze_attendance([LiveSessionRecord("s1", "l1", "math", 40, ((0, 2400),))])
        sq = analyze_study_squad([StudySquadContribution("c1", "sq1", "l1", "math", "t1", "reasoned_answer", "h9")])
        rep = build_parent_weekly_report(
            learner_name="Daniel",
            academic_class="Senior 3",
            previous_mastery_pct=66.0,
            current_mastery_pct=71.0,
            reading=[],
            videos=[],
            attendance=att,
            study_squad=sq,
            assignments_passed=3,
            assignments_awaiting_marking=1,
            exercises_fully_passed=7,
            past_papers_passed=2,
            new_skills_mastered=3,
            strong_subjects=("Mathematics", "Biology"),
            support_subjects=("Physics",),
        )
        self.assertEqual(rep["title"], "Daniel's Week in Learning")
        self.assertAlmostEqual(rep["academic_improvement"]["delta_pts"], 5.0)
        self.assertIn("awaiting teacher feedback", rep["parent_message"])
        self.assertIn("excludes private reading notes", rep["privacy_notice"])

    def test_s100_institution_excludes_independent_and_other_school_learners(self) -> None:
        recs = [
            CohortLearnerRecord("l1", "school-kampala", "Senior 3", "Physics", 74.0, True, 90.0, 1, True),
            CohortLearnerRecord("l2", "school-kampala", "Senior 3", "Physics", None, False, 80.0, 0, False),
            CohortLearnerRecord("l3", None, "Senior 3", "Physics", 99.0, True, 100.0, 0, False),  # independent!
            CohortLearnerRecord("l4", "school-other", "Senior 3", "Physics", 20.0, True, 40.0, 2, False),  # other school!
        ]
        agg = aggregate_institution_intelligence("school-kampala", recs, min_cohort_size=2)
        self.assertEqual(agg["enrolled_learners"], 2)
        self.assertEqual(agg["learners_with_sufficient_evidence"], 1)
        # Missing evidence l2 is NOT treated as 0 -> avg is 74.0 (NOT 37.0!)
        self.assertAlmostEqual(agg["average_mastery_pct"], 74.0)
        self.assertEqual(agg["privacy_boundary"]["independent_learners_excluded"], 1)
        self.assertEqual(agg["privacy_boundary"]["other_institution_learners_excluded"], 1)

    def test_s100_a_class_and_subject_shows_no_average_over_fewer_than_the_minimum(self) -> None:
        def learner(n: int, cls: str, mastery: float | None) -> CohortLearnerRecord:
            return CohortLearnerRecord(f"l{n}", "school-kampala", cls, "Physics", mastery, mastery is not None, None, 0, False)

        recs = (
            [learner(n, "Senior 1", 60.0 + n) for n in range(4)]  # a cohort of four
            + [learner(10 + n, "Senior 2", 70.0 if n < 3 else None) for n in range(8)]  # eight, three assessed
            + [learner(20 + n, "Senior 3", 80.0 if n < 5 else None) for n in range(6)]  # six, five assessed
            + [learner(30 + n, "Senior 4", None) for n in range(6)]  # six, none assessed
        )
        rows = {b["class_name"]: b for b in aggregate_institution_intelligence("school-kampala", recs, min_cohort_size=5)["class_subject_breakdown"]}
        # Fewer than five learners, or fewer than five of them assessed: no average, and the row says why.
        for cls in ("Senior 1", "Senior 2"):
            self.assertIsNone(rows[cls]["average_mastery_pct"])
            self.assertTrue(rows[cls]["cohort_suppressed"])
        self.assertEqual(rows["Senior 2"]["assessed_count"], 3)
        # Five assessed is enough.
        self.assertAlmostEqual(rows["Senior 3"]["average_mastery_pct"], 80.0)
        self.assertFalse(rows["Senior 3"]["cohort_suppressed"])
        # Nobody assessed is missing evidence, not a hidden average and never zero.
        self.assertIsNone(rows["Senior 4"]["average_mastery_pct"])
        self.assertFalse(rows["Senior 4"]["cohort_suppressed"])


if __name__ == "__main__":
    unittest.main()
