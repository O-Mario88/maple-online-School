"""Evidence quality validation, deduplication, and skill-graph DAG integrity (Part U & §4)."""

from __future__ import annotations

import math
from typing import Iterable

from .contracts import (
    AssignmentEvidence,
    AssignmentState,
    ExerciseEvidence,
    PastPaperEvidence,
    SkillDependency,
)


def _finite(val: float | None) -> bool:
    return val is not None and math.isfinite(val)


def validate_assignment(ev: AssignmentEvidence) -> tuple[bool, str | None]:
    """Reject malformed, out-of-range, or invalidated assignment marks."""
    if ev.status == AssignmentState.INVALIDATED.value:
        return False, "invalidated"
    if ev.marks_obtained is not None or ev.max_marks is not None:
        if not _finite(ev.marks_obtained) or not _finite(ev.max_marks):
            return False, "non_finite_marks"
        assert ev.marks_obtained is not None and ev.max_marks is not None
        if ev.max_marks <= 0:
            return False, "non_positive_max_marks"
        if ev.marks_obtained < 0 or ev.marks_obtained > ev.max_marks:
            return False, "marks_out_of_range"
    return True, None


def validate_exercise(ev: ExerciseEvidence) -> tuple[bool, str | None]:
    """Reject malformed or invalidated exercise evidence."""
    if ev.invalidated:
        return False, "invalidated"
    if ev.questions_presented <= 0:
        return False, "no_questions"
    if ev.questions_answered < 0 or ev.questions_answered > ev.questions_presented:
        return False, "answered_out_of_range"
    if ev.correct_responses < 0 or ev.correct_responses > ev.questions_presented:
        return False, "correct_out_of_range"
    if not math.isfinite(ev.partial_credit_score) or ev.partial_credit_score < 0:
        return False, "invalid_partial_credit"
    if ev.max_score is not None and (not math.isfinite(ev.max_score) or ev.max_score <= 0):
        return False, "invalid_max_score"
    return True, None


def validate_past_paper(ev: PastPaperEvidence) -> tuple[bool, str | None]:
    """Reject malformed, unverified, or out-of-range past paper records."""
    if ev.invalidated:
        return False, "invalidated"
    if not _finite(ev.marks_obtained) or not _finite(ev.max_marks):
        return False, "non_finite_marks"
    if ev.max_marks <= 0 or ev.marks_obtained < 0 or ev.marks_obtained > ev.max_marks:
        return False, "marks_out_of_range"
    if ev.topic_marks_obtained is not None or ev.topic_max_marks is not None:
        if not _finite(ev.topic_marks_obtained) or not _finite(ev.topic_max_marks):
            return False, "non_finite_topic_marks"
        assert ev.topic_marks_obtained is not None and ev.topic_max_marks is not None
        if ev.topic_max_marks <= 0 or ev.topic_marks_obtained < 0 or ev.topic_marks_obtained > ev.topic_max_marks:
            return False, "topic_marks_out_of_range"
    return True, None


def latest_distinct_assignments(
    items: Iterable[AssignmentEvidence],
) -> tuple[dict[str, AssignmentEvidence], list[dict[str, str]]]:
    """Keep the latest valid revision per distinct assignment_id; quarantine bad records."""
    kept: dict[str, AssignmentEvidence] = {}
    quarantined: list[dict[str, str]] = []
    for ev in items:
        ok, reason = validate_assignment(ev)
        if not ok:
            quarantined.append({"kind": "assignment", "id": ev.assignment_id, "reason": reason or "invalid"})
            # If a newer revision invalidates a previously stored revision, drop the older valid one.
            prev = kept.get(ev.assignment_id)
            if prev is not None and ev.revision >= prev.revision:
                del kept[ev.assignment_id]
            continue
        prev = kept.get(ev.assignment_id)
        if prev is None or (ev.revision, ev.attempt_number) >= (prev.revision, prev.attempt_number):
            kept[ev.assignment_id] = ev
    return kept, quarantined


def latest_distinct_exercises(
    items: Iterable[ExerciseEvidence],
) -> tuple[dict[str, ExerciseEvidence], list[dict[str, str]]]:
    """Deduplicate by distinct exercise_id so repeated submissions never inflate mastery."""
    kept: dict[str, ExerciseEvidence] = {}
    quarantined: list[dict[str, str]] = []
    for ev in items:
        ok, reason = validate_exercise(ev)
        if not ok:
            quarantined.append({"kind": "exercise", "id": ev.exercise_id, "reason": reason or "invalid"})
            prev = kept.get(ev.exercise_id)
            if prev is not None and ev.revision >= prev.revision:
                del kept[ev.exercise_id]
            continue
        prev = kept.get(ev.exercise_id)
        if prev is None or (ev.revision, ev.attempt_number) >= (prev.revision, prev.attempt_number):
            kept[ev.exercise_id] = ev
    return kept, quarantined


def latest_distinct_past_papers(
    items: Iterable[PastPaperEvidence],
) -> tuple[dict[str, PastPaperEvidence], list[dict[str, str]]]:
    """Deduplicate by distinct paper_id; newer revisions supersede older ones."""
    kept: dict[str, PastPaperEvidence] = {}
    quarantined: list[dict[str, str]] = []
    for ev in items:
        ok, reason = validate_past_paper(ev)
        if not ok:
            quarantined.append({"kind": "past_paper", "id": ev.paper_id, "reason": reason or "invalid"})
            prev = kept.get(ev.paper_id)
            if prev is not None and ev.revision >= prev.revision:
                del kept[ev.paper_id]
            continue
        prev = kept.get(ev.paper_id)
        if prev is None or (ev.revision, ev.attempt_number) >= (prev.revision, prev.attempt_number):
            kept[ev.paper_id] = ev
    return kept, quarantined


def detect_dependency_cycles(dependencies: Iterable[SkillDependency]) -> list[list[str]]:
    """Detect unintended circular prerequisite dependencies in the Skill Tree DAG (§4)."""
    adj: dict[str, list[str]] = {}
    nodes: set[str] = set()
    for dep in dependencies:
        adj.setdefault(dep.skill_id, []).append(dep.prerequisite_skill_id)
        nodes.add(dep.skill_id)
        nodes.add(dep.prerequisite_skill_id)

    state: dict[str, int] = {}  # 0=unvisited, 1=visiting, 2=done
    stack: list[str] = []
    cycles: list[list[str]] = []

    def dfs(u: str) -> None:
        state[u] = 1
        stack.append(u)
        for v in adj.get(u, []):
            st = state.get(v, 0)
            if st == 1:
                idx = stack.index(v)
                cycles.append(stack[idx:] + [v])
            elif st == 0:
                dfs(v)
        stack.pop()
        state[u] = 2

    for n in sorted(nodes):
        if state.get(n, 0) == 0:
            dfs(n)
    return cycles
