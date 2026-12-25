from __future__ import annotations

import unittest
from datetime import date, timedelta

from maple_intelligence.retention import FOLLOW_DAYS, MARKS, handle_retention_payload, retention_rollup

# A Sunday, so a week's cohort ends on it.
THROUGH = "2026-12-20"


def counts(**kw) -> dict:
    base = {
        "days": 30,
        "through": THROUGH,
        "began": "2026-01-01",
        "by": "week",
        "span": "reached",
        "people": [],
        "churn": {"base": 78_810, "gone": 3_310, "lost": 3_310},
        "trials": [],
        "terms": [],
        "reasons": [],
    }
    return {**base, **kw}


def cohort(joined_ago: int, stays: dict[int, int], school: bool = False) -> list[list]:
    """Rows of people who joined on one day; stays is {days they kept coming: how many}."""
    return [[joined_ago, joined_ago - stay, school, n] for stay, n in stays.items()]


class CohortTest(unittest.TestCase):
    def test_someone_is_kept_on_a_day_when_they_came_then_or_later(self) -> None:
        # Ten joined on Monday 2 November: two never came again, three stayed a week, five are still here.
        out = retention_rollup(counts(people=cohort(48, {0: 2, 7: 3, 48: 5})))
        row = out["cohorts"][0]
        self.assertEqual((row["start"], row["end"], row["size"]), ("2026-11-02", "2026-11-08", 10))
        self.assertEqual(row["kept"][:4], [80, 80, 50, 50])

    def test_a_day_is_not_shown_until_the_whole_cohort_has_had_a_week_since_it(self) -> None:
        kept = retention_rollup(counts(people=cohort(48, {48: 10})))["cohorts"][0]["kept"]
        # The week ended 42 days ago: day 30 is 12 days past, day 60 is still to come.
        self.assertEqual([k is not None for k in kept], [True, True, True, True, False, False, False])

    def test_a_cohort_appears_once_its_day_1_can_be_judged(self) -> None:
        ended_last_week = cohort(FOLLOW_DAYS + 6, {0: 10})
        self.assertEqual(retention_rollup(counts(people=ended_last_week, span="newest"))["cohorts"][0]["kept"], [0] + [None] * 6)
        self.assertEqual(retention_rollup(counts(people=cohort(FOLLOW_DAYS - 1, {0: 10}), span="newest"))["cohorts"], [])

    def test_rows_start_with_the_newest_that_reached_day_30_unless_asked_for_the_newest(self) -> None:
        people = [row for week in range(20) for row in cohort(6 + 7 * week, {1: 10})]
        reached = retention_rollup(counts(people=people))["cohorts"]
        self.assertEqual((reached[0]["start"], len(reached)), ("2026-11-02", 13))
        newest = retention_rollup(counts(people=people, span="newest"))["cohorts"]
        self.assertEqual((newest[0]["start"], len(newest)), ("2026-12-07", 7))
        self.assertEqual(len(retention_rollup(counts(people=people, span="all"))["cohorts"]), 19)

    def test_months_are_calendar_months(self) -> None:
        out = retention_rollup(counts(by="month", people=cohort(60, {0: 5, 60: 5}) + cohort(75, {0: 10})))
        self.assertEqual([(c["start"], c["end"], c["size"]) for c in out["cohorts"]], [("2026-10-01", "2026-10-31", 20)])

    def test_a_handful_of_people_is_not_a_rate(self) -> None:
        row = retention_rollup(counts(people=cohort(48, {48: 4})))["cohorts"][0]
        self.assertEqual((row["size"], row["kept"]), (4, [None] * len(MARKS)))


    def test_a_week_that_began_before_the_records_is_left_out(self) -> None:
        people = cohort(48, {48: 10})
        week = retention_rollup(counts(people=people))["cohorts"][0]["start"]
        self.assertEqual(len(retention_rollup(counts(people=people, began=week))["cohorts"]), 1)
        after = (date.fromisoformat(week) + timedelta(days=1)).isoformat()
        self.assertEqual(retention_rollup(counts(people=people, began=after))["cohorts"], [])


class FiguresTest(unittest.TestCase):
    def test_day_n_counts_those_who_reached_it_in_the_period(self) -> None:
        # Day 1 of these came 40 days ago, outside the last 30 (and its week); day 30 came 11 days ago.
        out = retention_rollup(counts(people=cohort(41, {0: 5, 41: 5})))
        self.assertEqual(out["kept"], [{"day": 1, "pct": None}, {"day": 7, "pct": 50}, {"day": 30, "pct": 50}, {"day": 90, "pct": None}])

    def test_churn_is_a_share_of_those_active_when_the_period_began(self) -> None:
        self.assertEqual(retention_rollup(counts())["churn"], 4.2)
        self.assertIsNone(retention_rollup(counts(churn={"base": 0, "gone": 0, "lost": 0}))["churn"])

    def test_curves_compare_school_and_independent_people(self) -> None:
        people = cohort(48, {0: 1, 48: 9}, school=True) + cohort(48, {0: 5, 48: 5})
        school, independent = retention_rollup(counts(people=people))["curves"]
        self.assertEqual((school["key"], school["people"], school["kept"]), ("school", 10, [90, 90, 90, 90, None, None]))
        self.assertEqual((independent["key"], independent["people"], independent["kept"][0]), ("independent", 10, 50))


class TrialsTest(unittest.TestCase):
    def test_compares_the_last_sign_up_days_with_those_before(self) -> None:
        # [days before the last settled sign-up day, people, paid]
        trials = [[ago, 100, 52 if ago < 30 else 46] for ago in range(60)]
        out = retention_rollup(counts(trials=trials))["trial"]
        self.assertEqual((out["value"], out["change"], len(out["points"])), (52, 6, 30))
        self.assertEqual(out["points"][-1], {"day": "2026-11-05", "people": 100, "pct": 52})

    def test_says_no_change_when_the_days_before_are_not_all_known(self) -> None:
        trials = [[ago, 100, 50] for ago in range(45)]
        self.assertIsNone(retention_rollup(counts(trials=trials))["trial"]["change"])

    def test_a_long_period_is_drawn_by_week(self) -> None:
        trials = [[ago, 10, 5] for ago in range(90)]
        points = retention_rollup(counts(days=90, trials=trials))["trial"]["points"]
        self.assertEqual(len(points), 13)
        self.assertEqual(sum(p["people"] for p in points), 900)

    def test_a_day_without_enough_sign_ups_has_no_point(self) -> None:
        out = retention_rollup(counts(trials=[[0, 3, 3], [1, 10, 5]]))["trial"]
        self.assertEqual([p["pct"] for p in out["points"]], [50])


class TermsAndReasonsTest(unittest.TestCase):
    def test_a_terms_return_is_beside_the_same_term_a_year_before(self) -> None:
        terms = [
            {"start": "2025-10-01", "eligible": 100, "returned": 84},
            {"start": "2026-01-01", "eligible": 100, "returned": 82},
            {"start": "2026-04-01", "eligible": 100, "returned": 84},
            {"start": "2026-07-01", "eligible": 100, "returned": 86},
            {"start": "2026-10-01", "eligible": 200, "returned": 174},
        ]
        out = retention_rollup(counts(terms=terms))["renewal"]
        self.assertEqual((out["value"], out["change"]), (87, 3))
        self.assertEqual([(t["term"], t["year"], t["pct"]) for t in out["terms"]], [(1, 2026, 82), (2, 2026, 84), (3, 2026, 86), (4, 2026, 87)])

    def test_reasons_are_shares_of_everyone_who_left(self) -> None:
        reasons = [
            {"key": "access", "people": 298},
            {"key": "class", "people": 1_125},
            {"key": "checkout", "people": 563},
            {"key": "assignment", "people": 795},
        ]
        out = retention_rollup(counts(reasons=reasons))["reasons"]
        self.assertEqual([(r["key"], r["pct"]) for r in out], [("class", 34), ("assignment", 24), ("checkout", 17), ("access", 9)])

    def test_nothing_at_all_gives_dashes_not_zeros(self) -> None:
        out = retention_rollup(counts(churn={"base": 0, "gone": 0, "lost": 0}, reasons=[{"key": "class", "people": 0}]))
        self.assertEqual(out["cohorts"], [])
        self.assertEqual([k["pct"] for k in out["kept"]], [None] * 4)
        self.assertEqual(out["trial"], {"value": None, "change": None, "points": []})
        self.assertEqual(out["renewal"], {"value": None, "change": None, "terms": []})
        self.assertEqual(out["reasons"], [{"key": "class", "people": 0, "pct": None}])

    def test_a_body_without_its_counts_is_refused(self) -> None:
        self.assertEqual(handle_retention_payload({"days": 30})[0], 400)
        self.assertEqual(handle_retention_payload(counts(by="year"))[0], 400)
        self.assertEqual(handle_retention_payload(counts())[0], 200)


if __name__ == "__main__":
    unittest.main()
