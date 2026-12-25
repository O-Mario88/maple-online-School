"""Suggested study squads: how a class could be shared out, from assessed work alone.

Edwin's Study Squad Management specification of 24 December 2026 asks for mixed proficiency, common learning gaps,
examination revision and a recommended method. Go sends the class as numbers with each learner's latest verified level
on the topic's outcomes: no names, messages or time online. What comes back is a proposal for the teacher alone, who
changes and confirms it; nobody is enrolled here. Rules:

- Everybody is placed once. No squad is over the size asked for, and none differs from another by more than one.
- A learner with no assessed work is "unassessed": counted as that, never as needing practice.
- With assessed work for fewer than half the class there is nothing to compare, so squads are even and say so.
- The recommended method mixes learners only where every squad can have somebody who has shown the outcome most of
  the class needs; otherwise learners with the same difficulty go together, for their teacher to start with them.
- Squads are not named or ordered by attainment, and the same work always gives the same squads.

These are the pilot's rules, reported with every proposal under RULE_VERSION.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any, Mapping, Sequence

RULE_VERSION = "squad-groups-pilot-2026-12"

METHODS = ("mixed", "gaps", "revision", "recommended")
LEVELS = {"further_practice": 0, "developing": 1, "demonstrating": 2}
SHOWN = LEVELS["demonstrating"]

MIN_SIZE, MAX_SIZE = 2, 12
MAX_LEARNERS = 300


@dataclass(frozen=True)
class Learner:
    ref: int
    levels: Mapping[int, int]

    def needs(self, outcome: int) -> bool:
        return self.levels.get(outcome, SHOWN) < SHOWN

    def shown(self, outcome: int) -> bool:
        return self.levels.get(outcome) == SHOWN

    def mean(self) -> float:
        return sum(self.levels.values()) / len(self.levels)


def _shares(learners: int, size: int) -> list[int]:
    squads = -(-learners // size)
    least, extra = divmod(learners, squads)
    return [least + (i < extra) for i in range(squads)]


def _in_a_row(ordered: Sequence[Learner], size: int) -> list[list[Learner]]:
    out, at = [], 0
    for n in _shares(len(ordered), size):
        out.append(list(ordered[at:at + n]))
        at += n
    return out


def _dealt(ordered: Sequence[Learner], size: int) -> list[list[Learner]]:
    """Dealt out and back again, so no squad has all the first or all the last."""
    squads = len(_shares(len(ordered), size))
    out: list[list[Learner]] = [[] for _ in range(squads)]
    for i, learner in enumerate(ordered):
        turn, at = divmod(i, squads)
        out[at if turn % 2 == 0 else squads - 1 - at].append(learner)
    return out


def _count(learners: Sequence[Learner], outcome: int) -> tuple[int, int]:
    return sum(p.shown(outcome) for p in learners), sum(p.needs(outcome) for p in learners)


def _most_needed(learners: Sequence[Learner], outcomes: Sequence[int]) -> int | None:
    best = max(outcomes, key=lambda o: _count(learners, o)[1], default=None)
    return best if best is not None and _count(learners, best)[1] > 0 else None


def _mixed(learners: Sequence[Learner], size: int) -> list[list[Learner]]:
    known = sorted((p for p in learners if p.levels), key=lambda p: (-p.mean(), p.ref))
    return _dealt(known + [p for p in learners if not p.levels], size)


def _by_gap(learners: Sequence[Learner], outcomes: Sequence[int], size: int) -> list[list[Learner]]:
    """Each learner stands under one gap: the lowest of theirs, and of those the one most of the class shares."""
    def gap(p: Learner) -> int:
        lacking = [o for o in outcomes if p.needs(o)]
        if not lacking:
            return len(outcomes) + (not p.levels)
        lowest = min(p.levels[o] for o in lacking)
        chosen = max((o for o in lacking if p.levels[o] == lowest), key=lambda o: _count(learners, o)[1])
        return outcomes.index(chosen)

    return _in_a_row(sorted(learners, key=lambda p: (gap(p), p.ref)), size)


def _by_revision(learners: Sequence[Learner], outcomes: Sequence[int], size: int) -> list[list[Learner]]:
    def left(p: Learner) -> tuple[Any, ...]:
        return not p.levels, tuple(not p.needs(o) for o in outcomes), p.ref

    return _in_a_row(sorted(learners, key=left), size)


def _focus(group: Sequence[Learner], outcomes: Sequence[int], basis: str) -> int | None:
    if basis == "even":
        return None
    if basis == "mixed":
        best = max(outcomes, key=lambda o: min(_count(group, o)), default=None)
        if best is not None and min(_count(group, best)) > 0:
            return best
    return _most_needed(group, outcomes)


def propose(method: str, size: int, outcomes: Sequence[int], learners: Sequence[Learner]) -> dict[str, Any]:
    basis = method
    if 2 * sum(bool(p.levels) for p in learners) < len(learners):
        basis = "even"
    elif method == "recommended":
        needed = _most_needed(learners, outcomes)
        squads = len(_shares(len(learners), size))
        basis = "mixed" if needed is None or _count(learners, needed)[0] >= squads else "gaps"
    if basis == "even":
        groups = _dealt(learners, size)
    elif basis == "mixed":
        groups = _mixed(learners, size)
    elif basis == "gaps":
        groups = _by_gap(learners, outcomes, size)
    else:
        groups = _by_revision(learners, outcomes, size)
    out = []
    for group in groups:
        focus = _focus(group, outcomes, basis)
        shown, needs = _count(group, focus) if focus is not None else (0, 0)
        unassessed = sum(focus not in p.levels for p in group) if focus is not None else sum(not p.levels for p in group)
        out.append({"learners": sorted(p.ref for p in group), "basis": basis, "focus": focus,
                    "shown": shown, "needs": needs, "unassessed": unassessed})
    return {"rule_version": RULE_VERSION, "groups": out}


def _learner(raw: Mapping[str, Any]) -> Learner:
    return Learner(ref=int(raw["ref"]), levels={int(k): LEVELS[v] for k, v in (raw.get("levels") or {}).items()})


def handle_groups_payload(body: Mapping[str, Any]) -> tuple[int, dict[str, Any]]:
    """POST /v1/squads/groups: a class as numbers in, a proposal with its reasons out."""
    try:
        method, size = str(body["method"]), int(body["size"])
        outcomes = [int(o) for o in body.get("outcomes") or ()]
        learners = [_learner(raw) for raw in body["learners"]]
        if method not in METHODS:
            raise ValueError(f"unknown method {method}")
        if not MIN_SIZE <= size <= MAX_SIZE:
            raise ValueError("size out of range")
        if not 2 <= len(learners) <= MAX_LEARNERS or len({p.ref for p in learners}) != len(learners):
            raise ValueError("send each of 2 to 300 learners once")
    except (KeyError, TypeError, ValueError, AttributeError) as exc:
        return 400, {"error": "bad_request", "detail": str(exc)}
    wanted = set(outcomes)
    learners = [Learner(p.ref, {o: v for o, v in p.levels.items() if o in wanted}) for p in learners]
    return 200, propose(method, size, outcomes, learners)
