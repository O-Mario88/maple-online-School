"""Independence measures (critical thinking and independent learning brief, 23 Dec 2026, section 8).

Covers:
- the brief's golden fixture: 2/3, unchanged by a guided success, a duplicate delivery and an unmarked draft, 3/3
  once the unsuccessful mark is corrected, "insufficient evidence" with no scored transfer task, and a late delivery
  of the superseded revision never reverting the correction
- unknown support staying unknown, and returned or revised work kept out of first attempts
- transfer, retention, strategy recovery and follow-up coverage, each with its numerator and denominator
- the pilot display rule: two distinct successful independent tasks on separate dates, one a delayed unfamiliar task
"""

from __future__ import annotations

import json
import threading
import unittest
import urllib.request

from maple_intelligence.independence import (
    CALCULATION_VERSION,
    INSUFFICIENT,
    MEASURED,
    handle_independence_payload,
    project,
)
from maple_intelligence.server import create_server

OUTCOME = 31
AS_OF = "2026-12-24"


def event(attempt: int, level: str = "demonstrating", **kw) -> dict:
    base = dict(
        event_id=f"activity-assessment-{attempt}-{kw.get('revision', 1)}",
        attempt_id=attempt,
        item_id=attempt + 100,
        revision=1,
        state="assessed",
        support="independent",
        purpose="",
        hand_ins=1,
        handed_in_on="2026-10-01",
        assessed_on="2026-10-03",
        delay_days=None,
        outcomes=[{"outcome_id": OUTCOME, "level": level}],
    )
    base.update(kw)
    return base


def measure(events: list[dict], name: str, follow_ups: list[dict] | None = None) -> dict:
    out = project(events, follow_ups or [], as_of=AS_OF)
    (row,) = [o for o in out["outcomes"] if o["outcome_id"] == OUTCOME]
    return row["measures"][name]


def fraction(m: dict) -> tuple[int, int, str]:
    return m["numerator"], m["denominator"], m["status"]


GOLDEN = [event(1), event(2), event(3, "developing")]


class GoldenFixture(unittest.TestCase):
    def test_two_successes_and_one_unsuccessful_item_are_two_of_three(self) -> None:
        self.assertEqual(fraction(measure(GOLDEN, "independent_success")), (2, 3, MEASURED))

    def test_a_guided_success_a_duplicate_delivery_and_an_unmarked_draft_leave_it_at_two_of_three(self) -> None:
        events = GOLDEN + [
            event(4, support="guided"),
            event(6, support="light"),
            event(7, support="structured"),
            dict(GOLDEN[0]),  # the same event delivered twice
            event(5, state="draft", outcomes=[]),
        ]
        self.assertEqual(fraction(measure(events, "independent_success")), (2, 3, MEASURED))

    def test_correcting_the_unsuccessful_mark_to_a_pass_gives_three_of_three(self) -> None:
        events = GOLDEN + [event(3, "demonstrating", revision=2)]
        self.assertEqual(fraction(measure(events, "independent_success")), (3, 3, MEASURED))

    def test_a_late_delivery_of_the_superseded_revision_never_reverts_the_correction(self) -> None:
        corrected = [event(1), event(2), event(3, "demonstrating", revision=2), event(3, "developing")]
        self.assertEqual(fraction(measure(corrected, "independent_success")), (3, 3, MEASURED))
        again = corrected + [event(3, "developing")]
        self.assertEqual(fraction(measure(again, "independent_success")), (3, 3, MEASURED))

    def test_no_scored_transfer_task_is_insufficient_evidence(self) -> None:
        m = measure(GOLDEN, "transfer")
        self.assertEqual(fraction(m), (0, 0, INSUFFICIENT))
        self.assertIsNone(m["rate"])


class SupportAndAttempts(unittest.TestCase):
    def test_unknown_support_stays_unknown(self) -> None:
        events = GOLDEN + [event(6, support="unknown"), event(7, support="")]
        out = project(events, [], as_of=AS_OF)
        (row,) = out["outcomes"]
        self.assertEqual(fraction(row["measures"]["independent_success"]), (2, 3, MEASURED))
        self.assertEqual(row["evidence"], {"assessed": 5, "independent": 3, "guided": 0, "unknown": 2})

    def test_work_under_exam_conditions_is_independent(self) -> None:
        self.assertEqual(fraction(measure([event(1, support="exam")], "independent_success")), (1, 1, MEASURED))

    def test_work_revised_after_being_returned_is_not_a_first_attempt(self) -> None:
        events = GOLDEN + [event(8, hand_ins=2)]
        self.assertEqual(fraction(measure(events, "independent_success")), (2, 3, MEASURED))

    def test_returned_work_is_never_evidence(self) -> None:
        events = GOLDEN + [event(9, state="returned", outcomes=[])]
        self.assertEqual(fraction(measure(events, "independent_success")), (2, 3, MEASURED))

    def test_an_item_counts_once(self) -> None:
        events = GOLDEN + [event(10, item_id=101, handed_in_on="2026-11-01")]  # the item of attempt 1 again
        self.assertEqual(fraction(measure(events, "independent_success")), (2, 3, MEASURED))

    def test_the_last_evidence_date_is_the_latest_assessment_that_stands(self) -> None:
        events = [event(1), event(2, assessed_on="2026-11-09")]
        (row,) = project(events, [], as_of=AS_OF)["outcomes"]
        self.assertEqual(row["last_evidence_on"], "2026-11-09")


class OtherMeasures(unittest.TestCase):
    def test_transfer_counts_independent_follow_up_tasks(self) -> None:
        events = GOLDEN + [
            event(11, purpose="transfer", delay_days=14, handed_in_on="2026-10-15"),
            event(12, "developing", purpose="transfer", delay_days=14, handed_in_on="2026-10-16"),
            event(13, purpose="transfer", support="guided", delay_days=14),
        ]
        self.assertEqual(fraction(measure(events, "transfer")), (1, 2, MEASURED))
        self.assertEqual(measure(events, "transfer")["rate"], 0.5)
        # A transfer task is also a first independent attempt on an item of its own.
        self.assertEqual(fraction(measure(events, "independent_success")), (3, 5, MEASURED))

    def test_retention_counts_delayed_checks_inside_the_window(self) -> None:
        events = [
            event(14, purpose="retention", delay_days=21, handed_in_on="2026-11-20"),
            event(15, "developing", purpose="retention", delay_days=21, handed_in_on="2026-11-21"),
            event(16, purpose="retention", delay_days=21, handed_in_on="2026-01-10"),  # before the window
        ]
        self.assertEqual(fraction(measure(events, "retention")), (1, 2, MEASURED))
        self.assertEqual(fraction(measure(GOLDEN, "retention")), (0, 0, INSUFFICIENT))

    def test_strategy_recovery_counts_work_revised_after_a_return(self) -> None:
        events = GOLDEN + [event(17, hand_ins=2), event(18, "developing", hand_ins=3)]
        self.assertEqual(fraction(measure(events, "strategy_recovery")), (1, 2, MEASURED))
        self.assertEqual(fraction(measure(GOLDEN, "strategy_recovery")), (0, 0, INSUFFICIENT))

    def test_follow_up_coverage_keeps_cancelled_and_not_yet_due_checks_apart(self) -> None:
        def follow_up(n: int, status: str, past_due: bool) -> dict:
            return {"follow_up_id": n, "purpose": "transfer", "status": status, "past_due": past_due, "outcome_ids": [OUTCOME]}

        follow_ups = [
            follow_up(1, "completed", True),
            follow_up(2, "completed_late", True),
            follow_up(3, "scheduled", True),  # missed: its window has passed
            follow_up(4, "scheduled", False),  # not due yet
            follow_up(5, "cancelled", True),
        ]
        m = measure(GOLDEN, "follow_up_coverage", follow_ups)
        self.assertEqual(fraction(m), (2, 3, MEASURED))
        self.assertEqual(m["late"], 1)
        self.assertEqual(fraction(measure(GOLDEN, "follow_up_coverage")), (0, 0, INSUFFICIENT))


class PilotDisplayRule(unittest.TestCase):
    def observed(self, events: list[dict]) -> bool:
        (row,) = project(events, [], as_of=AS_OF)["outcomes"]
        return row["independent_application_observed"]

    def test_two_successes_on_separate_dates_with_a_delayed_unfamiliar_task(self) -> None:
        first = event(1)
        later = event(2, purpose="transfer", delay_days=14, handed_in_on="2026-10-15")
        self.assertTrue(self.observed([first, later]))

    def test_not_without_a_delayed_unfamiliar_task(self) -> None:
        self.assertFalse(self.observed([event(1), event(2, handed_in_on="2026-10-15")]))

    def test_not_when_the_unfamiliar_task_came_too_soon(self) -> None:
        soon = event(2, purpose="transfer", delay_days=3, handed_in_on="2026-10-04")
        self.assertFalse(self.observed([event(1), soon]))

    def test_not_on_one_date(self) -> None:
        same = event(2, purpose="transfer", delay_days=14)
        self.assertFalse(self.observed([event(1), same]))

    def test_not_when_the_first_task_was_guided(self) -> None:
        later = event(2, purpose="transfer", delay_days=14, handed_in_on="2026-10-15")
        self.assertFalse(self.observed([event(1, support="guided"), later]))


class Payload(unittest.TestCase):
    def test_a_projection_names_its_calculation_and_what_it_left_out(self) -> None:
        events = GOLDEN + [dict(GOLDEN[0]), event(3, "demonstrating", revision=2), event(5, state="draft", outcomes=[])]
        code, out = handle_independence_payload({"as_of": AS_OF, "events": events, "follow_ups": []})
        self.assertEqual(code, 200)
        self.assertEqual(out["calculation_version"], CALCULATION_VERSION)
        self.assertEqual(out["as_of"], AS_OF)
        self.assertEqual(out["ignored"], {"duplicate": 1, "superseded": 1, "not_assessed": 1})
        (row,) = out["outcomes"]
        self.assertIn("definition", row["measures"]["independent_success"])
        self.assertEqual(row["measures"]["retention"]["window_days"], 120)

    def test_no_evidence_is_no_outcomes(self) -> None:
        code, out = handle_independence_payload({"as_of": AS_OF, "events": [], "follow_ups": []})
        self.assertEqual((code, out["outcomes"]), (200, []))

    def test_a_malformed_payload_is_refused(self) -> None:
        for body in ({"as_of": "yesterday"}, {"as_of": AS_OF, "events": [{"attempt_id": 1}]}, {"as_of": AS_OF, "events": "x"}):
            code, out = handle_independence_payload(body)
            self.assertEqual((code, out["error"]), (400, "bad_request"), body)

    def test_a_level_maple_does_not_have_is_refused(self) -> None:
        code, _ = handle_independence_payload({"as_of": AS_OF, "events": [event(1, "excellent")]})
        self.assertEqual(code, 400)

    def test_the_server_answers_at_its_path(self) -> None:
        server = create_server(port=0)
        threading.Thread(target=server.serve_forever, daemon=True).start()
        try:
            body = json.dumps({"as_of": AS_OF, "events": GOLDEN, "follow_ups": []}).encode()
            req = urllib.request.Request(f"http://127.0.0.1:{server.server_address[1]}/v1/learning/independence", data=body,
                                         headers={"Content-Type": "application/json"}, method="POST")
            with urllib.request.urlopen(req, timeout=3) as r:
                out = json.loads(r.read())
        finally:
            server.shutdown()
        self.assertEqual(fraction(out["outcomes"][0]["measures"]["independent_success"]), (2, 3, MEASURED))


if __name__ == "__main__":
    unittest.main()
