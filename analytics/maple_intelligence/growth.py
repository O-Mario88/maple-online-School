"""Users & Growth intelligence for Maple Command (Edwin's references of 21 Dec 2026).

Go counts what people did (it owns the records) and sends the counts; the rates, comparisons and segments are worked
out here. Rules:

- A rate with nothing under it is None, never 0: the page shows a dash.
- A change compares with the window of the same length before; it is None when Maple kept no records of that window.
  Counts change by a percentage, rates by percentage points.
- Engagement is not mastery. A learner is flagged only when much study time goes with low assessed mastery, so a
  teacher can look; study time alone says nothing about how well they know the work.
- Nobody is named, and fewer than MIN_GROUP learners are not shown at all.
"""

from __future__ import annotations

import math
from typing import Any, Mapping, Sequence

MIN_GROUP = 5
MAX_POINTS = 150
# An hour of study a day, every day of the window, with less than half the assessed work mastered.
HIGH_EFFORT_MINUTES_A_DAY = 60
LOW_MASTERY_PCT = 50

WEEK_BANDS = ("1-2", "3-4", "5+")


def _half_up(value: float, places: int = 0) -> float:
    """Round halves up, as people do; Python's own round() makes 24.5 into 24."""
    unit = 10**places
    return math.floor(value * unit + 0.5 + 1e-9) / unit


def percent(part: float, whole: float, places: int = 0) -> float | None:
    return _half_up(100.0 * part / whole, places) if whole else None


def ratio(part: float, whole: float, places: int = 0) -> float | None:
    if not whole:
        return None
    value = _half_up(part / whole, places)
    return int(value) if places == 0 else value


def grown(now: float | None, before: float | None) -> float | None:
    """The change from before to now as a percentage of before."""
    if now is None or not before:
        return None
    return _half_up(100.0 * (now - before) / before, 0)


def middle(histogram: Sequence[Sequence[int]]) -> int | None:
    """The median of values given as [value, how many]."""
    rows = sorted((int(value), int(n)) for value, n in histogram if n > 0)
    total, seen = sum(n for _, n in rows), 0
    for value, n in rows:
        seen += n
        if 2 * seen >= total:
            return value
    return None


def effort_and_mastery(learners: Sequence[Sequence[float]], days: int) -> dict[str, Any]:
    """Study minutes beside assessed mastery, one unnamed point a learner."""
    effort = HIGH_EFFORT_MINUTES_A_DAY * days
    out: dict[str, Any] = {
        "high_effort_minutes": effort,
        "low_mastery": LOW_MASTERY_PCT,
        "learners": None,
        "flagged": None,
        "points": [],
    }
    if len(learners) < MIN_GROUP:
        return out
    points = [
        {"minutes": round(minutes), "mastery": round(mastery), "flagged": minutes >= effort and mastery < LOW_MASTERY_PCT}
        for minutes, mastery in sorted(learners)
    ]
    out["learners"] = len(points)
    out["flagged"] = sum(p["flagged"] for p in points)
    # Flagged learners first, so each group is thinned evenly and keeps its share.
    points.sort(key=lambda p: (not p["flagged"], p["minutes"], p["mastery"]))
    step = max(1.0, len(points) / MAX_POINTS)
    out["points"] = [points[int(i * step)] for i in range(int(len(points) / step))]
    return out


def _product(raw: Mapping[str, Any], came: int) -> dict[str, Any]:
    users, visits = int(raw["users"]), int(raw["visits"])
    return {
        "key": str(raw["key"]),
        "usage_rate": percent(users, came) if users else None,
        "minutes": ratio(int(raw["minutes"]), visits),
        "visits": ratio(visits, users, 1),
        "change": grown(users, raw["users_before"]),
    }


def _counted(raw: Mapping[str, Any]) -> dict[str, Any]:
    return {"value": int(raw["now"]), "change": grown(raw["now"], raw["before"])}


def engagement_rollup(counts: Mapping[str, Any]) -> dict[str, Any]:
    active, week, attendance = counts["active"], counts["week"], counts["attendance"]
    monthly, weekly = int(active["monthly"]), int(active["weekly"])
    # Everyone active in the last two weeks, by how many of the last seven days they came on.
    about = int(week["lapsed"]) + sum(week["bands"])
    grading, digests = counts["grading"], counts["digests"]
    hours = ratio(grading["minutes"], grading["pieces"] * 60, 1)
    hours_before = ratio(grading["minutes_before"], grading["pieces_before"] * 60, 1)
    opened = percent(digests["opened"], digests["sent"])
    opened_before = percent(digests["opened_before"], digests["sent_before"])
    return {
        "stickiness": percent(active["daily"], monthly),
        "study_minutes": middle(counts["study"]),
        "active_days": ratio(week["person_days"], weekly, 1),
        "live_attendance": percent(attendance["attended"], attendance["expected"]),
        "frequency": [{"key": "0", "pct": percent(week["lapsed"], about)}]
        + [{"key": key, "pct": percent(n, about)} for key, n in zip(WEEK_BANDS, week["bands"], strict=True)],
        "products": [_product(p, int(active["window"])) for p in counts["products"]],
        "mastery": effort_and_mastery(counts["learners"], int(counts["days"])),
        "grading_hours": {"value": hours, "change": grown(hours, hours_before)},
        "lessons": _counted(counts["lessons"]),
        "digest_opens": {
            "value": opened,
            "change": None if opened is None or opened_before is None else opened - opened_before,
        },
        "replies": _counted(counts["replies"]),
    }


def handle_engagement_payload(body: Mapping[str, Any]) -> tuple[int, dict[str, Any]]:
    """POST /v1/growth/engagement: counts in, the page's rates out."""
    try:
        return 200, engagement_rollup(body)
    except (KeyError, TypeError, ValueError) as exc:
        return 400, {"error": "bad_request", "detail": str(exc)}
