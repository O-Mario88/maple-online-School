"""Idempotent, incremental event processor & reconciliation engine (Part J §32–35 & §86)."""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any, Sequence

from .contracts import (
    AcademicEvent,
    AssignmentEvidence,
    ExerciseEvidence,
    MasteryPolicy,
    PastPaperEvidence,
    PracticalCompetencyEvidence,
    SkillNode,
    to_dict,
)
from .mastery_engine import SkillMasteryResult, calculate_skill_mastery
from .validation import validate_assignment, validate_exercise, validate_past_paper


@dataclass
class MasteryHistoryEntry:
    learner_id: str
    skill_id: str
    previous_score: float | None
    updated_score: float | None
    previous_status: str | None
    updated_status: str
    trigger_event_id: str
    policy_version: int
    calculated_at: str


@dataclass
class EventProcessOutcome:
    event_id: str
    accepted: bool
    duplicate: bool
    stale_ignored: bool
    quarantined_reason: str | None
    recalculated_skill_ids: list[str]
    updated_results: dict[str, dict[str, Any]]
    history_entries: list[dict[str, Any]]


class MasteryEventProcessor:
    """In-memory deterministic processor handling idempotency, ordering, incremental recalculation & reconciliation.

    Strict boundary (§31, PY-12): Python never performs direct writes to Go's authoritative
    operational tables; it returns validated analytical snapshots for Go to persist.
    """

    def __init__(self, policy: MasteryPolicy | None = None) -> None:
        self.policy = policy or MasteryPolicy()
        self.processed_event_ids: set[str] = set()
        # (learner_id, assessment_id) -> highest processed revision
        self.latest_revisions: dict[tuple[str, str], int] = {}
        # (learner_id, skill_id) -> (calculation_revision, SkillMasteryResult)
        self.cached_skill_mastery: dict[tuple[str, str], tuple[int, SkillMasteryResult]] = {}
        self.history: list[MasteryHistoryEntry] = []
        self.quarantined_events: list[dict[str, Any]] = []
        self._assignments: dict[tuple[str, str], AssignmentEvidence] = {}
        self._exercises: dict[tuple[str, str], ExerciseEvidence] = {}
        self._past_papers: dict[tuple[str, str], PastPaperEvidence] = {}
        self._practicals: dict[tuple[str, str], PracticalCompetencyEvidence] = {}

    def process_event(
        self,
        event: AcademicEvent,
        skills_by_id: dict[str, SkillNode],
    ) -> EventProcessOutcome:
        """Process one academic event idempotently with incremental skill recalculation."""
        if event.event_id in self.processed_event_ids:
            return EventProcessOutcome(
                event_id=event.event_id,
                accepted=True,
                duplicate=True,
                stale_ignored=False,
                quarantined_reason=None,
                recalculated_skill_ids=[],
                updated_results={},
                history_entries=[],
            )

        rev_key = (event.learner_id, event.assessment_id)
        prev_rev = self.latest_revisions.get(rev_key, -1)
        if event.revision < prev_rev:
            # PY-03 / PY-11: Older calculation / out-of-order stale event cannot overwrite newer result.
            self.processed_event_ids.add(event.event_id)
            return EventProcessOutcome(
                event_id=event.event_id,
                accepted=False,
                duplicate=False,
                stale_ignored=True,
                quarantined_reason=None,
                recalculated_skill_ids=[],
                updated_results={},
                history_entries=[],
            )

        affected_skill_ids: list[str] = []
        etype = event.event_type

        if etype in ("AssignmentSubmitted", "AssignmentMarked", "AssignmentRegraded"):
            p = event.payload
            ev = AssignmentEvidence(
                assignment_id=event.assessment_id,
                learner_id=event.learner_id,
                skill_id=event.skill_id,
                subject_key=event.subject_key,
                topic_id=event.topic_id,
                status=str(p.get("status", "submitted")),
                marks_obtained=p.get("marks_obtained"),
                max_marks=p.get("max_marks"),
                attempt_number=int(p.get("attempt_number", 1)),
                revision=event.revision,
                is_required=bool(p.get("is_required", True)),
                is_independent=bool(p.get("is_independent", True)),
                answers_revealed_before_attempt=bool(p.get("answers_revealed_before_attempt", False)),
                validly_marked=bool(p.get("validly_marked", etype in ("AssignmentMarked", "AssignmentRegraded"))),
                assessed_at=event.occurred_at,
            )
            ok, reason = validate_assignment(ev)
            if not ok:
                self.quarantined_events.append({"event_id": event.event_id, "reason": reason})
                self.processed_event_ids.add(event.event_id)
                return EventProcessOutcome(event.event_id, False, False, False, reason, [], {}, [])
            self._assignments[rev_key] = ev
            affected_skill_ids = [event.skill_id]

        elif etype in ("ExerciseCompleted", "ExerciseMarked"):
            p = event.payload
            ev_ex = ExerciseEvidence(
                exercise_id=event.assessment_id,
                learner_id=event.learner_id,
                skill_id=event.skill_id,
                subject_key=event.subject_key,
                topic_id=event.topic_id,
                questions_presented=int(p.get("questions_presented", 0)),
                questions_answered=int(p.get("questions_answered", 0)),
                correct_responses=int(p.get("correct_responses", 0)),
                partial_credit_score=float(p.get("partial_credit_score", 0.0)),
                max_score=p.get("max_score"),
                attempt_number=int(p.get("attempt_number", 1)),
                revision=event.revision,
                is_required=bool(p.get("is_required", True)),
                is_independent=bool(p.get("is_independent", True)),
                answers_revealed_before_attempt=bool(p.get("answers_revealed_before_attempt", False)),
                completed=bool(p.get("completed", True)),
                completed_at=event.occurred_at,
            )
            ok, reason = validate_exercise(ev_ex)
            if not ok:
                self.quarantined_events.append({"event_id": event.event_id, "reason": reason})
                self.processed_event_ids.add(event.event_id)
                return EventProcessOutcome(event.event_id, False, False, False, reason, [], {}, [])
            self._exercises[rev_key] = ev_ex
            affected_skill_ids = [event.skill_id]

        elif etype in ("PastPaperCompleted", "PastPaperMarked"):
            p = event.payload
            ev_pp = PastPaperEvidence(
                paper_id=event.assessment_id,
                learner_id=event.learner_id,
                skill_id=event.skill_id,
                subject_key=event.subject_key,
                topic_id=event.topic_id,
                marks_obtained=float(p.get("marks_obtained", -1)),
                max_marks=float(p.get("max_marks", 0)),
                topic_marks_obtained=p.get("topic_marks_obtained"),
                topic_max_marks=p.get("topic_max_marks"),
                is_full_paper=bool(p.get("is_full_paper", True)),
                paper_source=str(p.get("paper_source", "authentic_national")),
                attempt_number=int(p.get("attempt_number", 1)),
                revision=event.revision,
                is_required=bool(p.get("is_required", True)),
                is_independent=bool(p.get("is_independent", True)),
                validly_marked=bool(p.get("validly_marked", True)),
                completed=bool(p.get("completed", True)),
                completed_at=event.occurred_at,
            )
            ok, reason = validate_past_paper(ev_pp)
            if not ok:
                self.quarantined_events.append({"event_id": event.event_id, "reason": reason})
                self.processed_event_ids.add(event.event_id)
                return EventProcessOutcome(event.event_id, False, False, False, reason, [], {}, [])
            self._past_papers[rev_key] = ev_pp
            affected_skill_ids = [event.skill_id]

        elif etype == "AssessmentResultInvalidated":
            self._assignments.pop(rev_key, None)
            self._exercises.pop(rev_key, None)
            self._past_papers.pop(rev_key, None)
            affected_skill_ids = [event.skill_id]

        elif etype in ("PracticalCompetencyVerified", "ProjectAssessed", "IntegrationActivityAssessed"):
            p = event.payload
            ev_pr = PracticalCompetencyEvidence(
                evidence_id=event.assessment_id,
                learner_id=event.learner_id,
                skill_id=event.skill_id,
                subject_key=event.subject_key,
                topic_id=event.topic_id,
                kind=str(p.get("kind", "practical")),
                teacher_verified=bool(p.get("teacher_verified", False)),
                demonstrated=bool(p.get("demonstrated", False)),
                individual_contribution_verified=bool(p.get("individual_contribution_verified", True)),
                assessed_at=event.occurred_at,
            )
            self._practicals[rev_key] = ev_pr
            affected_skill_ids = [event.skill_id]

        elif etype in ("MasteryPolicyUpdated", "CurriculumMappingUpdated"):
            if "policy" in event.payload:
                pol_data = event.payload["policy"]
                new_pol = MasteryPolicy(**pol_data)
                errs = new_pol.validate()
                if errs:
                    self.quarantined_events.append({"event_id": event.event_id, "reason": "; ".join(errs)})
                    self.processed_event_ids.add(event.event_id)
                    return EventProcessOutcome(event.event_id, False, False, False, "; ".join(errs), [], {}, [])
                self.policy = new_pol
            affected_skill_ids = [
                sid for sid in skills_by_id if not event.skill_id or sid == event.skill_id
            ]
        else:
            self.quarantined_events.append({"event_id": event.event_id, "reason": f"unknown_event_type:{etype}"})
            self.processed_event_ids.add(event.event_id)
            return EventProcessOutcome(event.event_id, False, False, False, "unknown_event_type", [], {}, [])

        self.latest_revisions[rev_key] = event.revision
        self.processed_event_ids.add(event.event_id)

        updated: dict[str, dict[str, Any]] = {}
        new_history: list[dict[str, Any]] = []
        asgs = list(self._assignments.values())
        exs = list(self._exercises.values())
        pps = list(self._past_papers.values())
        prs = list(self._practicals.values())

        for sid in affected_skill_ids:
            node = skills_by_id.get(sid)
            if node is None:
                continue
            cache_key = (event.learner_id, sid)
            prev_pair = self.cached_skill_mastery.get(cache_key)
            if prev_pair is not None and event.revision < prev_pair[0] and etype not in ("MasteryPolicyUpdated", "CurriculumMappingUpdated"):
                continue

            res = calculate_skill_mastery(
                learner_id=event.learner_id,
                skill=node,
                assignments=asgs,
                exercises=exs,
                past_papers=pps,
                practicals=prs,
                policy=self.policy,
                calculated_at=event.occurred_at,
            )
            prev_res = prev_pair[1] if prev_pair else None
            entry = MasteryHistoryEntry(
                learner_id=event.learner_id,
                skill_id=sid,
                previous_score=prev_res.weighted_mastery_score if prev_res else None,
                updated_score=res.weighted_mastery_score,
                previous_status=prev_res.status.value if prev_res else None,
                updated_status=res.status.value,
                trigger_event_id=event.event_id,
                policy_version=self.policy.version,
                calculated_at=res.calculated_at,
            )
            self.history.append(entry)
            new_history.append(to_dict(entry))
            next_rev = max(event.revision, (prev_pair[0] if prev_pair else 0))
            self.cached_skill_mastery[cache_key] = (next_rev, res)
            updated[sid] = to_dict(res)

        return EventProcessOutcome(
            event_id=event.event_id,
            accepted=True,
            duplicate=False,
            stale_ignored=False,
            quarantined_reason=None,
            recalculated_skill_ids=list(updated.keys()),
            updated_results=updated,
            history_entries=new_history,
        )

    def reconcile(
        self,
        expected_events: Sequence[AcademicEvent],
        skills_by_id: dict[str, SkillNode],
    ) -> list[EventProcessOutcome]:
        """Reconciliation sweep recovering any missed events reliably (PY-10)."""
        recovered: list[EventProcessOutcome] = []
        for ev in expected_events:
            if ev.event_id not in self.processed_event_ids:
                recovered.append(self.process_event(ev, skills_by_id))
        return recovered
