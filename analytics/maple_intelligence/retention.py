"""Whether people keep coming back, for Maple Command's Retention page (Edwin's references of 21 Dec 2026).

Go sends how many people joined on each day beside the last day each was seen; the cohorts, curves and rates are
worked out here. Rules:

- Someone is kept on day n when they came on that day or any later one.
- A person who comes a few times a week isn't gone the day after they came, so day n is judged a week after it, and a
  cohort's when its last person has had that week. Until then it is None: the page says the window is still open.
- The second term is taken to begin 120 days after joining. Countries' terms differ; a school year has three.
- A week or month that began before Maple kept people's days isn't a cohort: some of its people are missing.
- Fewer than MIN_GROUP people are never given as a rate.
"""

from __future__ import annotations

from datetime import date, timedelta
from typing import Any, Mapping, Sequence

from .growth import MIN_GROUP, percent

SECOND_TERM = 120
MARKS = (1, 7, 14, 30, 60, 90, SECOND_TERM)
CURVE_MARKS = MARKS[:-1]
HEADLINE_MARKS = (1, 7, 30, 90)
# The days a mark is given to show itself, the day itself included.
FOLLOW_DAYS = 7
REACHED_MARK = 30
# Rows the table holds: the newest cohorts, those that reached day 30, or all there are.
ROWS = {"week": {"newest": 7, "reached": 13, "all": 26}, "month": {"newest": 6, "reached": 6, "all": 12}}
# A free month and the fortnight after it: sign-ups are judged on paying once both are over.
TRIAL_DAYS = 45
DAILY_POINTS = 31
WEEK = 7
TERMS_A_YEAR = 4
MONTHS_A_TERM = 3

# joined days ago, last seen days ago, in a school, how many
Person = Sequence[Any]


def _rate(part: int, whole: int) -> float | None:
    return percent(part, whole) if whole >= MIN_GROUP else None


def _judged(joined_ago: int, mark: int) -> bool:
    return joined_ago - mark >= FOLLOW_DAYS - 1


def _kept(people: Sequence[Person], mark: int) -> float | None:
    reached = [p for p in people if _judged(p[0], mark)]
    return _rate(sum(n for joined, last, _, n in reached if joined - last >= mark), sum(p[3] for p in reached))


def _bounds(day: date, by: str) -> tuple[date, date]:
    if by == "week":
        start = day - timedelta(days=day.weekday())
        return start, start + timedelta(days=WEEK - 1)
    start = day.replace(day=1)
    return start, (start + timedelta(days=31)).replace(day=1) - timedelta(days=1)


def _cohorts(people: Sequence[Person], through: date, began: date, by: str, span: str) -> list[tuple[date, date, list[Person]]]:
    groups: dict[date, list[Person]] = {}
    for p in people:
        groups.setdefault(_bounds(through - timedelta(days=p[0]), by)[0], []).append(p)
    first_mark = REACHED_MARK if span == "reached" else MARKS[0]
    rows = []
    for start in sorted(groups, reverse=True):
        end = _bounds(start, by)[1]
        if start >= began and _judged((through - end).days, first_mark):
            rows.append((start, end, groups[start]))
    return rows[: ROWS[by][span]]


def _cohort_row(start: date, end: date, people: Sequence[Person], through: date) -> dict[str, Any]:
    ended_ago = (through - end).days
    return {
        "start": start.isoformat(),
        "end": end.isoformat(),
        "size": sum(p[3] for p in people),
        "kept": [_kept(people, mark) if _judged(ended_ago, mark) else None for mark in MARKS],
    }


def _headline(people: Sequence[Person], days: int) -> list[dict[str, Any]]:
    """Day n's share among those whose day n was judged within the last days."""
    return [
        {"day": mark, "pct": _kept([p for p in people if FOLLOW_DAYS - 1 <= p[0] - mark < FOLLOW_DAYS - 1 + days], mark)}
        for mark in HEADLINE_MARKS
    ]


def _curves(cohorts: Sequence[tuple[date, date, list[Person]]]) -> list[dict[str, Any]]:
    shown = [p for _, _, people in cohorts for p in people]
    out = []
    for key, school in (("school", True), ("independent", False)):
        group = [p for p in shown if bool(p[2]) is school]
        out.append({"key": key, "people": sum(p[3] for p in group), "kept": [_kept(group, mark) for mark in CURVE_MARKS]})
    return out


def _trial(rows: Sequence[Sequence[int]], days: int, through: date) -> dict[str, Any]:
    """Paying after the free month, by the day people signed up; rows are [days before the last settled one, people, paid]."""

    def share(chosen: Sequence[Sequence[int]]) -> float | None:
        return _rate(sum(r[2] for r in chosen), sum(r[1] for r in chosen))

    settled = through - timedelta(days=TRIAL_DAYS)
    now = [r for r in rows if r[0] < days]
    before = [r for r in rows if days <= r[0] < 2 * days]
    value, earlier = share(now), share(before)
    covered = bool(rows) and max(r[0] for r in rows) >= 2 * days - 1
    step = 1 if days <= DAILY_POINTS else WEEK
    points = []
    for ago in range((days - 1) // step * step, -1, -step):
        group = [r for r in now if ago <= r[0] < ago + step]
        pct = share(group)
        if pct is not None:
            points.append({"day": (settled - timedelta(days=ago)).isoformat(), "people": sum(r[1] for r in group), "pct": pct})
    return {"value": value, "change": value - earlier if covered and value is not None and earlier is not None else None, "points": points}


def _renewal(terms: Sequence[Mapping[str, Any]]) -> dict[str, Any]:
    """School people of one term who came back in the next; terms are quarters, oldest first, the last beside a year ago."""
    rates = [(date.fromisoformat(t["start"]), _rate(int(t["returned"]), int(t["eligible"]))) for t in terms]
    shown = [
        {"term": (start.month - 1) // MONTHS_A_TERM + 1, "year": start.year, "pct": pct} for start, pct in rates[-TERMS_A_YEAR:]
    ]
    value = shown[-1]["pct"] if shown else None
    earlier = rates[-1 - TERMS_A_YEAR][1] if len(rates) > TERMS_A_YEAR else None
    return {"value": value, "change": value - earlier if value is not None and earlier is not None else None, "terms": shown}


def retention_rollup(counts: Mapping[str, Any]) -> dict[str, Any]:
    days, through = int(counts["days"]), date.fromisoformat(counts["through"])
    by, span = counts["by"], counts["span"]
    if span not in ROWS.get(by, {}):
        raise ValueError(f"no cohorts by {by} of {span}")
    people, churn = counts["people"], counts["churn"]
    lost = int(churn["lost"])
    cohorts = _cohorts(people, through, date.fromisoformat(counts["began"]), by, span)
    return {
        "kept": _headline(people, days),
        "churn": percent(int(churn["gone"]), int(churn["base"]), 1) if churn["base"] >= MIN_GROUP else None,
        "cohorts": [_cohort_row(start, end, group, through) for start, end, group in cohorts],
        "curves": _curves(cohorts),
        "trial": _trial(counts["trials"], days, through),
        "renewal": _renewal(counts["terms"]),
        "reasons": [
            {"key": r["key"], "people": int(r["people"]), "pct": _rate(int(r["people"]), lost)}
            for r in sorted(counts["reasons"], key=lambda r: -int(r["people"]))
        ],
    }


def handle_retention_payload(body: Mapping[str, Any]) -> tuple[int, dict[str, Any]]:
    """POST /v1/growth/retention: counts in, the page's cohorts and rates out."""
    try:
        return 200, retention_rollup(body)
    except (KeyError, TypeError, ValueError, IndexError) as exc:
        return 400, {"error": "bad_request", "detail": str(exc)}
