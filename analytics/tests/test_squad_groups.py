"""Suggested study squads (Edwin's Study Squad Management specification of 24 December 2026).

Covers:
- everybody is placed once, no squad is over the size, and none differs from another by more than one
- mixed squads hold learners who have shown an outcome beside learners who need more practice on it
- learners with the same difficulty, or the same outcomes left, are put together
- the recommended method mixes only where every squad can have somebody who has shown it
- too little assessed work gives even squads that say so, never a guess
- a learner with no assessed work is counted as that, never as needing practice
- the same work always gives the same squads, and a request that makes no sense is refused
"""

from __future__ import annotations

import json
import threading
import unittest
import urllib.error
import urllib.request

from maple_intelligence.server import create_server
from maple_intelligence.squad_groups import RULE_VERSION, handle_groups_payload

PROFIT, SUPPLIERS = 11, 12
D, V, P = "demonstrating", "developing", "further_practice"


def ask(method: str, size: int, *levels: dict) -> dict:
    learners = [{"ref": i, "levels": {str(k): v for k, v in work.items()}} for i, work in enumerate(levels)]
    code, out = handle_groups_payload({"method": method, "size": size, "outcomes": [PROFIT, SUPPLIERS], "learners": learners})
    assert code == 200, out
    return out


class SquadGroups(unittest.TestCase):
    def test_everybody_is_placed_once_in_even_squads(self) -> None:
        for method in ("mixed", "gaps", "revision", "recommended"):
            for n in range(2, 24):
                for size in (3, 4, 5):
                    work = [{PROFIT: (D, V, P)[i % 3]} if i % 4 else {} for i in range(n)]
                    groups = [g["learners"] for g in ask(method, size, *work)["groups"]]
                    self.assertEqual(sorted(x for g in groups for x in g), list(range(n)), (method, n, size))
                    sizes = [len(g) for g in groups]
                    self.assertLessEqual(max(sizes), size)
                    self.assertLessEqual(max(sizes) - min(sizes), 1)

    def test_mixed_squads_pair_who_has_shown_it_with_who_needs_it(self) -> None:
        out = ask("mixed", 2, {PROFIT: D}, {PROFIT: D}, {PROFIT: P}, {PROFIT: P})
        for g in out["groups"]:
            self.assertEqual((g["basis"], g["focus"], g["shown"], g["needs"], g["unassessed"]), ("mixed", PROFIT, 1, 1, 0))

    def test_the_same_difficulty_goes_together(self) -> None:
        out = ask("gaps", 2, {PROFIT: P, SUPPLIERS: D}, {PROFIT: D, SUPPLIERS: P}, {PROFIT: P, SUPPLIERS: V}, {PROFIT: D, SUPPLIERS: V})
        self.assertEqual([(g["learners"], g["focus"], g["needs"]) for g in out["groups"]], [([0, 2], PROFIT, 2), ([1, 3], SUPPLIERS, 2)])

    def test_revision_groups_the_same_outcomes_left(self) -> None:
        out = ask("revision", 2, {PROFIT: V, SUPPLIERS: V}, {PROFIT: D, SUPPLIERS: V}, {PROFIT: P, SUPPLIERS: P}, {PROFIT: D, SUPPLIERS: P})
        self.assertEqual([sorted(g["learners"]) for g in out["groups"]], [[0, 2], [1, 3]])

    def test_recommended_mixes_only_where_each_squad_can_have_somebody_who_has_shown_it(self) -> None:
        enough = ask("recommended", 3, {PROFIT: D}, {PROFIT: D}, {PROFIT: P}, {PROFIT: P}, {PROFIT: V}, {PROFIT: P})
        self.assertEqual([g["basis"] for g in enough["groups"]], ["mixed", "mixed"])
        self.assertTrue(all(g["shown"] == 1 for g in enough["groups"]))
        too_few = ask("recommended", 3, {PROFIT: D}, {PROFIT: P}, {PROFIT: P}, {PROFIT: P}, {PROFIT: V}, {PROFIT: P})
        self.assertEqual({g["basis"] for g in too_few["groups"]}, {"gaps"})

    def test_too_little_assessed_work_is_said_and_never_guessed(self) -> None:
        for method in ("mixed", "gaps", "revision", "recommended"):
            for g in ask(method, 3, {}, {}, {}, {}, {}, {PROFIT: P})["groups"]:
                self.assertEqual((g["basis"], g["focus"]), ("even", None), method)

    def test_no_assessed_work_is_not_a_difficulty(self) -> None:
        out = ask("gaps", 3, {PROFIT: P}, {PROFIT: P}, {})
        self.assertEqual([(g["needs"], g["unassessed"]) for g in out["groups"]], [(2, 1)])

    def test_the_same_work_gives_the_same_squads(self) -> None:
        work = [{PROFIT: (D, V, P)[i * 7 % 3]} for i in range(11)]
        self.assertEqual(ask("recommended", 4, *work), ask("recommended", 4, *work))

    def test_what_makes_no_sense_is_refused(self) -> None:
        good = {"method": "mixed", "size": 3, "outcomes": [PROFIT], "learners": [{"ref": 0, "levels": {}}, {"ref": 1, "levels": {}}]}
        self.assertEqual(handle_groups_payload(good)[0], 200)
        for change in ({"method": "attainment"}, {"size": 1}, {"learners": good["learners"][:1]}, {"learners": [good["learners"][0]] * 2},
                       {"learners": [{"ref": 0, "levels": {str(PROFIT): "clever"}}, {"ref": 1}]}, {"learners": None}):
            self.assertEqual(handle_groups_payload({**good, **change})[0], 400, change)

    def test_over_http(self) -> None:
        server = create_server(port=0)
        threading.Thread(target=server.serve_forever, daemon=True).start()
        try:
            body = json.dumps({"method": "mixed", "size": 2, "outcomes": [PROFIT],
                               "learners": [{"ref": 0, "levels": {str(PROFIT): D}}, {"ref": 1, "levels": {str(PROFIT): P}}]}).encode()
            req = urllib.request.Request(f"http://127.0.0.1:{server.server_address[1]}/v1/squads/groups", data=body,
                                         headers={"Content-Type": "application/json"}, method="POST")
            with urllib.request.urlopen(req, timeout=3) as r:
                out = json.loads(r.read())
        finally:
            server.shutdown()
        self.assertEqual(out["rule_version"], RULE_VERSION)
        self.assertEqual(out["groups"][0]["learners"], [0, 1])


if __name__ == "__main__":
    unittest.main()
