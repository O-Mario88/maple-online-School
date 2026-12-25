from __future__ import annotations

import unittest

from maple_intelligence.regions import handle_regions_payload, regions_rollup


def country(code: str, **kw) -> dict:
    base = {"code": code, "users": 1_000, "joined": 118, "before": 100, "trialled": 200, "paid": 148, "judged": 50, "kept": 19, "mrr_ugx": 3_200_000}
    return {**base, **kw}


def rollup(*countries: dict) -> dict:
    return regions_rollup({"countries": list(countries)})


class RegionsTest(unittest.TestCase):
    def test_each_country_has_its_rates(self) -> None:
        self.assertEqual(rollup(country("KE"))["countries"], [{"code": "KE", "growth": 18, "conversion": 74, "kept": 38, "arpu_ugx": 3_200}])

    def test_growth_can_fall(self) -> None:
        out = rollup(country("KE", joined=80))
        self.assertEqual(out["countries"][0]["growth"], -20)
        self.assertIsNone(out["fastest"])

    def test_a_handful_of_people_has_no_rate_and_is_not_the_fastest(self) -> None:
        out = rollup(country("KE"), country("RW", users=4, joined=4, before=1, trialled=3, paid=3, judged=2, kept=2))
        self.assertEqual(out["countries"][1], {"code": "RW", "growth": None, "conversion": None, "kept": None, "arpu_ugx": None})
        self.assertEqual(out["fastest"], {"code": "KE", "growth": 18})

    def test_the_bigger_of_two_that_grew_as_fast_is_named(self) -> None:
        self.assertEqual(rollup(country("RW", users=500), country("KE"))["fastest"]["code"], "KE")

    def test_nowhere_yet(self) -> None:
        self.assertEqual(rollup(), {"countries": [], "fastest": None})

    def test_other_payloads_are_refused(self) -> None:
        self.assertEqual(handle_regions_payload({"countries": [{"code": "KE"}]})[0], 400)
        self.assertEqual(handle_regions_payload([])[0], 400)


if __name__ == "__main__":
    unittest.main()
