"""How each country is doing beside the others, for Maple Command's Regions page (Edwin's references of 21 Dec 2026).

Go counts people, payments and schools by country; the rates that let one country be read beside another are worked
out here. Rules:

- Growth is the change in sign-ups: the period's beside those of the same number of days before it.
- Conversion is of the learners and teachers whose free month is over: how many have paid, themselves or through a
  school that pays.
- Retention is day 30's, as the Retention page judges it. Go sends who was old enough to judge and who was kept.
- Revenue per user is the month's recurring revenue over everyone with an account, so a country with many people who
  don't pay reads low, as it should.
- Fewer than MIN_GROUP people are never given as a rate, and a country without one is never the fastest growing.
"""

from __future__ import annotations

from typing import Any, Mapping

from .growth import MIN_GROUP, percent

Country = Mapping[str, Any]


def _rate(part: int, whole: int) -> float | None:
    return percent(part, whole) if whole >= MIN_GROUP else None


def _growth(c: Country) -> float | None:
    return percent(c["joined"] - c["before"], c["before"]) if c["before"] >= MIN_GROUP else None


def _row(c: Country) -> dict[str, Any]:
    return {
        "code": c["code"],
        "growth": _growth(c),
        "conversion": _rate(c["paid"], c["trialled"]),
        "kept": _rate(c["kept"], c["judged"]),
        "arpu_ugx": round(c["mrr_ugx"] / c["users"]) if c["users"] >= MIN_GROUP else None,
    }


def regions_rollup(payload: Mapping[str, Any]) -> dict[str, Any]:
    rows = [_row(c) for c in payload["countries"]]
    people = {c["code"]: c["users"] for c in payload["countries"]}
    grew = [r for r in rows if r["growth"] is not None and r["growth"] > 0]
    # Where two grew as fast, the one with more people is named.
    fastest = max(grew, key=lambda r: (r["growth"], people[r["code"]]), default=None)
    return {"countries": rows, "fastest": fastest and {"code": fastest["code"], "growth": fastest["growth"]}}


def handle_regions_payload(payload: Any) -> tuple[int, dict[str, Any]]:
    """The rollup's HTTP answer; anything but Go's counts is refused."""
    try:
        return 200, regions_rollup(payload)
    except (KeyError, TypeError, ValueError) as error:
        return 400, {"error": f"bad regions counts: {error}"}
