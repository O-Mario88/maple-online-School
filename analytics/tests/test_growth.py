from __future__ import annotations

import unittest

from maple_intelligence.growth import MAX_POINTS, engagement_rollup, handle_engagement_payload


def counts(**kw) -> dict:
    base = {
        "days": 30,
        "active": {"daily": 24_800, "weekly": 52_400, "monthly": 80_000, "window": 80_000},
        "study": [[20, 3], [38, 4], [60, 3]],
        "week": {"lapsed": 3_345, "bands": [18_953, 22_855, 10_592], "person_days": 193_880},
        "attendance": {"expected": 1_000, "attended": 820},
        "products": [
            {"key": "reading", "users": 58_400, "minutes": 6_529_120, "visits": 251_120, "users_before": 52_143},
            {"key": "video", "users": 0, "minutes": 0, "visits": 0, "users_before": None},
        ],
        "learners": [[2_000, 30], [2_000, 80], [100, 20], [300, 55], [900, 70]],
        "grading": {"minutes": 8_520, "pieces": 10, "minutes_before": 10_390, "pieces_before": 10},
        "lessons": {"now": 112, "before": 100},
        "digests": {"sent": 100, "opened": 72, "sent_before": 100, "opened_before": 66},
        "replies": {"now": 5, "before": None},
    }
    return {**base, **kw}


class EngagementRollupTest(unittest.TestCase):
    def test_a_product_is_a_share_of_the_people_of_its_own_period(self) -> None:
        # Over 90 days more people watch a video than come in any 30.
        active = {"daily": 24_800, "weekly": 52_400, "monthly": 80_000, "window": 90_000}
        products = [{"key": "video", "users": 81_000, "minutes": 1, "visits": 1, "users_before": None}]
        self.assertEqual(engagement_rollup(counts(active=active, products=products))["products"][0]["usage_rate"], 90)

    def test_rounds_halves_up(self) -> None:
        products = [{"key": "squads", "users": 19_600, "minutes": 1, "visits": 1, "users_before": None}]
        self.assertEqual(engagement_rollup(counts(products=products))["products"][0]["usage_rate"], 25)

    def test_works_out_the_rates_from_the_counts(self) -> None:
        out = engagement_rollup(counts())
        self.assertEqual(out["stickiness"], 31.0)
        self.assertEqual(out["study_minutes"], 38)
        self.assertEqual(out["active_days"], 3.7)
        self.assertEqual(out["live_attendance"], 82.0)
        self.assertEqual([x["pct"] for x in out["frequency"]], [6.0, 34.0, 41.0, 19.0])
        reading = out["products"][0]
        self.assertEqual((reading["usage_rate"], reading["minutes"], reading["visits"], reading["change"]), (73.0, 26, 4.3, 12.0))
        self.assertEqual(out["grading_hours"], {"value": 14.2, "change": -18.0})
        self.assertEqual(out["lessons"], {"value": 112, "change": 12.0})
        self.assertEqual(out["digest_opens"], {"value": 72.0, "change": 6.0})

    def test_says_nothing_where_there_is_nothing_to_go_by(self) -> None:
        out = engagement_rollup(
            counts(
                active={"daily": 0, "weekly": 0, "monthly": 0, "window": 0},
                study=[],
                week={"lapsed": 0, "bands": [0, 0, 0], "person_days": 0},
                attendance={"expected": 0, "attended": 0},
                grading={"minutes": 0, "pieces": 0, "minutes_before": 0, "pieces_before": 0},
            )
        )
        for key in ("stickiness", "study_minutes", "active_days", "live_attendance"):
            self.assertIsNone(out[key], key)
        self.assertEqual([x["pct"] for x in out["frequency"]], [None] * 4)
        self.assertEqual(out["products"][1], {"key": "video", "usage_rate": None, "minutes": None, "visits": None, "change": None})
        self.assertEqual(out["grading_hours"], {"value": None, "change": None})
        self.assertEqual(out["replies"], {"value": 5, "change": None})

    def test_flags_much_study_with_little_mastery_and_nobody_else(self) -> None:
        got = engagement_rollup(counts())["mastery"]
        self.assertEqual((got["high_effort_minutes"], got["low_mastery"], got["learners"], got["flagged"]), (1_800, 50, 5, 1))
        self.assertEqual([p for p in got["points"] if p["flagged"]], [{"minutes": 2_000, "mastery": 30, "flagged": True}])

    def test_the_effort_expected_follows_the_window(self) -> None:
        self.assertEqual(engagement_rollup(counts(days=7))["mastery"]["high_effort_minutes"], 420)

    def test_holds_back_a_handful_of_learners(self) -> None:
        got = engagement_rollup(counts(learners=[[100, 20], [200, 30], [2_000, 10], [40, 90]]))["mastery"]
        self.assertEqual((got["learners"], got["points"], got["flagged"]), (None, [], None))

    def test_thins_a_crowd_but_keeps_its_shape(self) -> None:
        crowd = [[i, 90 if i % 10 else 10] for i in range(3_000)]
        got = engagement_rollup(counts(learners=crowd))["mastery"]
        self.assertLessEqual(len(got["points"]), MAX_POINTS)
        self.assertEqual(got["learners"], 3_000)
        flagged = sum(p["flagged"] for p in got["points"]) / len(got["points"])
        self.assertAlmostEqual(flagged, got["flagged"] / 3_000, delta=0.01)

    def test_refuses_counts_it_cannot_read(self) -> None:
        self.assertEqual(handle_engagement_payload({"days": 30})[0], 400)
        self.assertEqual(handle_engagement_payload(counts())[0], 200)


if __name__ == "__main__":
    unittest.main()
