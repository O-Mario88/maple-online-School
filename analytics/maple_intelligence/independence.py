"""Independence measures: whether a learner later uses what they learned on their own (brief of 23 Dec 2026, §8).

Go sends one learner's assessed activity work as events, exactly as its outbox holds them, beside the learner's
follow-ups; the measures are worked out here, for each learning outcome. They run alongside the mastery engine and
never feed a grade. Rules:

- An event delivered twice counts once, and of a piece of work's assessments only the one with the highest revision
  stands, so a correction is never undone by an earlier assessment arriving late.
- Only assessed work is evidence. A draft or work returned for improvement is not.
- Work is independent when it was done on independent or exam guidance. Guided work is guided. Anything else is
  unknown and stays unknown: it is counted as evidence and in neither group.
- A task succeeds on an outcome when it is assessed as demonstrating it, the level Maple's reports already count.
- A measure with nothing to divide by is "insufficient_evidence", never zero.

The window and the delay are the pilot's hypotheses, reported with every projection under CALCULATION_VERSION.
"""

from __future__ import annotations

from dataclasses import dataclass
from datetime import date, timedelta
from typing import Any, Iterable, Mapping, Sequence

CALCULATION_VERSION = "independence-pilot-2026-12"

MEASURED = "measured"
INSUFFICIENT = "insufficient_evidence"

LEVELS = ("further_practice", "developing", "demonstrating")
SUCCESS = "demonstrating"
STATES = ("assessed", "returned", "draft")
INDEPENDENT = ("independent", "exam")
GUIDED = "guided"
# The levels of support that put prompts in front of a learner. All of it is guided work here.
PROMPTED = (GUIDED, "light", "structured")
UNKNOWN = "unknown"

TRANSFER = "transfer"
RETENTION = "retention"
# A delayed check counts for retention when handed in this many days or fewer before the projection's date.
RETENTION_WINDOW_DAYS = 120
# An unfamiliar task is delayed when it was handed in at least this long after the work it follows.
DELAY_DAYS = 7

COMPLETED = ("completed", "completed_late")
LATE = "completed_late"
SCHEDULED = "scheduled"

DEFINITIONS: dict[str, str] = {
    "independent_success": "Successful first independent attempts out of scored first independent attempts, each task once.",
    "transfer": "Successful independent attempts on unfamiliar follow-up tasks out of those that were scored.",
    "retention": "Successful delayed checks out of scored delayed checks handed in inside the window.",
    "strategy_recovery": "Successful work among assessed work that was revised after being returned.",
    "follow_up_coverage": "Follow-ups handed in out of those that have fallen due. Cancelled ones are left out.",
}


@dataclass(frozen=True)
class Work:
    """One assessment of a piece of work, as an event carries it."""

    event_id: str
    attempt_id: int
    item_id: int
    revision: int
    state: str
    support: str
    purpose: str
    hand_ins: int
    handed_in_on: date | None
    assessed_on: date | None
    delay_days: int | None
    levels: Mapping[int, str]

    @property
    def independent(self) -> bool:
        return self.support in INDEPENDENT

    @property
    def first_attempt(self) -> bool:
        return self.hand_ins <= 1

    def succeeded(self, outcome: int) -> bool:
        return self.levels.get(outcome) == SUCCESS


@dataclass(frozen=True)
class FollowUp:
    follow_up_id: int
    purpose: str
    status: str
    past_due: bool
    outcome_ids: tuple[int, ...]


def _day(raw: Any) -> date | None:
    return date.fromisoformat(str(raw)[:10]) if raw else None


def _support(raw: Any) -> str:
    value = str(raw or "")
    if value in PROMPTED:
        return GUIDED
    return value if value in INDEPENDENT else UNKNOWN


def _work_from(raw: Mapping[str, Any]) -> Work:
    state = str(raw.get("state") or "assessed")
    if state not in STATES:
        raise ValueError(f"unknown state {state!r}")
    levels: dict[int, str] = {}
    for o in raw.get("outcomes") or ():
        level = str(o["level"])
        if level not in LEVELS:
            raise ValueError(f"unknown level {level!r}")
        outcome = int(o["outcome_id"])
        # Several criteria may assess one outcome: the best of them is the outcome's level, as Go reports it.
        if outcome not in levels or LEVELS.index(level) > LEVELS.index(levels[outcome]):
            levels[outcome] = level
    delay = raw.get("delay_days")
    return Work(
        event_id=str(raw["event_id"]),
        attempt_id=int(raw["attempt_id"]),
        item_id=int(raw["item_id"]),
        revision=int(raw.get("revision") or 1),
        state=state,
        support=_support(raw.get("support")),
        purpose=str(raw.get("purpose") or ""),
        hand_ins=int(raw.get("hand_ins") or 1),
        handed_in_on=_day(raw.get("handed_in_on")),
        assessed_on=_day(raw.get("assessed_on")),
        delay_days=None if delay is None else int(delay),
        levels=levels,
    )


def _follow_up_from(raw: Mapping[str, Any]) -> FollowUp:
    return FollowUp(
        follow_up_id=int(raw["follow_up_id"]),
        purpose=str(raw.get("purpose") or TRANSFER),
        status=str(raw["status"]),
        # Go says whether the window has closed, by the clock that opens and closes it.
        past_due=bool(raw["past_due"]),
        outcome_ids=tuple(int(o) for o in raw.get("outcome_ids") or ()),
    )


def standing(events: Iterable[Work]) -> tuple[list[Work], dict[str, int]]:
    """The assessed work that stands, and how many events were left out and why."""
    ignored = {"duplicate": 0, "superseded": 0, "not_assessed": 0}
    seen: set[str] = set()
    latest: dict[int, Work] = {}
    for w in events:
        if w.event_id in seen:
            ignored["duplicate"] += 1
            continue
        seen.add(w.event_id)
        held = latest.get(w.attempt_id)
        if held is None:
            latest[w.attempt_id] = w
            continue
        ignored["superseded"] += 1
        if w.revision > held.revision:
            latest[w.attempt_id] = w
    kept = [w for w in latest.values() if w.state == "assessed" and w.levels]
    ignored["not_assessed"] = len(latest) - len(kept)
    return sorted(kept, key=lambda w: w.attempt_id), ignored


def _measure(name: str, successes: int, scored: int, **extra: Any) -> dict[str, Any]:
    return {
        "numerator": successes,
        "denominator": scored,
        "rate": round(successes / scored, 4) if scored else None,
        "status": MEASURED if scored else INSUFFICIENT,
        "definition": DEFINITIONS[name],
        **extra,
    }


def _ratio(name: str, works: Sequence[Work], outcome: int, **extra: Any) -> dict[str, Any]:
    return _measure(name, sum(1 for w in works if w.succeeded(outcome)), len(works), **extra)


def _first_independent(works: Sequence[Work]) -> list[Work]:
    """First independent attempts, each task once: the earliest handed in."""
    by_item: dict[int, Work] = {}
    for w in sorted(works, key=lambda w: (w.handed_in_on or date.max, w.attempt_id)):
        if w.independent and w.first_attempt:
            by_item.setdefault(w.item_id, w)
    return list(by_item.values())


def _observed(first: Sequence[Work], outcome: int) -> bool:
    """Two distinct successful independent tasks on separate dates, one of them a delayed unfamiliar task."""
    won = [w for w in first if w.succeeded(outcome) and w.handed_in_on is not None]
    delayed = [w for w in won if w.purpose == TRANSFER and (w.delay_days or 0) >= DELAY_DAYS]
    return any(o.item_id != d.item_id and o.handed_in_on != d.handed_in_on for d in delayed for o in won)


def _coverage(follow_ups: Sequence[FollowUp]) -> dict[str, Any]:
    due = [f for f in follow_ups if f.status in COMPLETED or (f.status == SCHEDULED and f.past_due)]
    done = [f for f in due if f.status in COMPLETED]
    return _measure("follow_up_coverage", len(done), len(due), late=sum(1 for f in done if f.status == LATE))


def _outcome_row(outcome: int, works: Sequence[Work], follow_ups: Sequence[FollowUp], today: date) -> dict[str, Any]:
    mine = [w for w in works if outcome in w.levels]
    first = _first_independent(mine)
    window_start = today - timedelta(days=RETENTION_WINDOW_DAYS)
    transfer = [w for w in mine if w.purpose == TRANSFER and w.independent]
    retention = [
        w for w in mine
        if w.purpose == RETENTION and w.independent and w.handed_in_on is not None and w.handed_in_on >= window_start
    ]
    assessed_days = [w.assessed_on for w in mine if w.assessed_on is not None]
    return {
        "outcome_id": outcome,
        "evidence": {
            "assessed": len(mine),
            "independent": sum(1 for w in mine if w.independent),
            "guided": sum(1 for w in mine if w.support == GUIDED),
            "unknown": sum(1 for w in mine if w.support == UNKNOWN),
        },
        "last_evidence_on": max(assessed_days).isoformat() if assessed_days else None,
        "measures": {
            "independent_success": _ratio("independent_success", first, outcome),
            "transfer": _ratio("transfer", transfer, outcome),
            "retention": _ratio("retention", retention, outcome, window_days=RETENTION_WINDOW_DAYS),
            "strategy_recovery": _ratio("strategy_recovery", [w for w in mine if not w.first_attempt], outcome),
            "follow_up_coverage": _coverage([f for f in follow_ups if outcome in f.outcome_ids]),
        },
        "independent_application_observed": _observed(first, outcome),
    }


def project(events: Iterable[Mapping[str, Any]], follow_ups: Iterable[Mapping[str, Any]], *, as_of: str) -> dict[str, Any]:
    """One learner's independence measures for each outcome their assessed work or follow-ups name."""
    today = date.fromisoformat(as_of[:10])
    works, ignored = standing(_work_from(e) for e in events)
    checks = [f for f in (_follow_up_from(f) for f in follow_ups)]
    outcomes = sorted({o for w in works for o in w.levels} | {o for f in checks for o in f.outcome_ids})
    return {
        "calculation_version": CALCULATION_VERSION,
        "as_of": as_of,
        "ignored": ignored,
        "outcomes": [_outcome_row(o, works, checks, today) for o in outcomes],
    }


def handle_independence_payload(body: Mapping[str, Any]) -> tuple[int, dict[str, Any]]:
    """POST /v1/learning/independence: a learner's activity events and follow-ups in, the measures out."""
    try:
        events = body.get("events") or []
        follow_ups = body.get("follow_ups") or []
        if not isinstance(events, list) or not isinstance(follow_ups, list):
            raise TypeError("events and follow_ups are lists")
        return 200, project(events, follow_ups, as_of=str(body["as_of"]))
    except (AttributeError, KeyError, TypeError, ValueError) as exc:
        return 400, {"error": "bad_request", "detail": str(exc)}
