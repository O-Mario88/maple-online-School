"""Typed data contracts for Maple's Python Academic Intelligence Engine.

All thresholds and weights are product-design defaults controlled by a versioned
MasteryPolicy rather than hardcoded rules or official NCDC/UNEB regulations.
"""

from __future__ import annotations

from dataclasses import asdict, dataclass, field
from enum import Enum
from typing import Any


class MasteryStatus(str, Enum):
    NOT_YET_ASSESSED = "not_yet_assessed"
    GETTING_STARTED = "getting_started"
    FOUNDATIONAL = "foundational"
    DEVELOPING = "developing"
    PROFICIENT = "proficient"
    MASTERY_EVIDENCE_INCOMPLETE = "mastery_evidence_incomplete"
    MASTERED = "mastered"
    REVIEW_RECOMMENDED = "review_recommended"


class EvidenceSufficiency(str, Enum):
    SUFFICIENT = "sufficient"
    INSUFFICIENT = "insufficient"
    MORE_ASSESSMENT_EVIDENCE_NEEDED = "more_assessment_evidence_needed"
    AWAITING_MARKING = "awaiting_marking"
    PRACTICAL_UNVERIFIED = "practical_unverified"


class AssignmentState(str, Enum):
    ASSIGNED = "assigned"
    NOT_STARTED = "not_started"
    IN_PROGRESS = "in_progress"
    SUBMITTED = "submitted"
    AWAITING_MARKING = "awaiting_marking"
    MARKED = "marked"
    PASSED = "passed"
    MASTERY_ACHIEVED = "mastery_achieved"
    RETURNED_FOR_REVISION = "returned_for_revision"
    EXEMPTED = "exempted"
    INVALIDATED = "invalidated"


class ExamReadinessLevel(str, Enum):
    MORE_EVIDENCE_NEEDED = "more_evidence_needed"
    BUILDING_READINESS = "building_readiness"
    PROGRESSING_WELL = "progressing_well"
    FURTHER_TARGETED_PREPARATION = "further_targeted_preparation_recommended"
    STRONG_DEMONSTRATED_READINESS = "strong_demonstrated_readiness"


class GapCategory(str, Enum):
    FOUNDATIONAL_KNOWLEDGE = "foundational_knowledge_gap"
    CONCEPTUAL_UNDERSTANDING = "conceptual_understanding_gap"
    CALCULATION_ACCURACY = "calculation_accuracy_gap"
    APPLICATION = "application_gap"
    PROBLEM_SOLVING = "problem_solving_gap"
    PRACTICAL_COMPETENCY = "practical_competency_gap"
    INSUFFICIENT_EVIDENCE = "insufficient_assessment_evidence"
    REVISION_RECOMMENDED = "revision_recommended"


@dataclass(frozen=True)
class MasteryPolicy:
    """Versioned, configurable mastery calculation policy (Part G & Part T §73)."""

    policy_id: str = "maple-uganda-ncdc-default"
    version: int = 1
    assignment_weight: float = 0.40
    exercise_weight: float = 0.30
    past_paper_weight: float = 0.30
    assignment_mastery_threshold: float = 80.0
    assignment_pass_threshold: float = 50.0
    past_paper_mastery_threshold: float = 70.0
    past_paper_topic_threshold: float = 70.0
    require_full_exercise_pass: bool = True
    overall_mastery_threshold: float = 85.0
    min_assignment_mastery_pct: float = 80.0
    min_exercise_mastery_pct: float = 100.0
    min_past_paper_mastery_pct: float = 80.0
    min_distinct_assignments: int = 1
    min_distinct_exercises: int = 1
    min_distinct_past_papers: int = 1
    effective_from: str = "2026-01-01"

    def validate(self) -> list[str]:
        errors: list[str] = []
        total_weight = round(self.assignment_weight + self.exercise_weight + self.past_paper_weight, 6)
        if abs(total_weight - 1.0) > 1e-4:
            errors.append(f"Component weights must sum to 1.0 (100%), got {total_weight:.4f}")
        for name, val in (
            ("assignment_weight", self.assignment_weight),
            ("exercise_weight", self.exercise_weight),
            ("past_paper_weight", self.past_paper_weight),
        ):
            if val < 0.0 or val > 1.0:
                errors.append(f"{name} must be between 0 and 1")
        for name, pct in (
            ("assignment_mastery_threshold", self.assignment_mastery_threshold),
            ("past_paper_mastery_threshold", self.past_paper_mastery_threshold),
            ("overall_mastery_threshold", self.overall_mastery_threshold),
        ):
            if pct <= 0.0 or pct > 100.0:
                errors.append(f"{name} must be in (0, 100]")
        return errors


@dataclass(frozen=True)
class MasteryEvidencePlan:
    """Approved required evidence denominator for a skill or topic (Part G §21)."""

    skill_id: str
    required_assignments: int = 0
    published_assignments: int = 0
    required_exercises: int = 0
    published_exercises: int = 0
    required_past_papers: int = 0
    published_past_papers: int = 0
    requires_practical: bool = False
    requires_project: bool = False
    requires_integration: bool = False
    required_outcome_ids: tuple[str, ...] = ()
    policy_version: int = 1


@dataclass(frozen=True)
class SkillNode:
    """Curriculum-linked Skill Tree node (Part B §3)."""

    skill_id: str
    curriculum_id: str
    curriculum_version: str
    academic_class: str
    subject_key: str
    subject_name: str
    term: str
    topic_id: str
    topic_name: str
    subtopic: str
    title: str
    description: str
    learning_outcome_ids: tuple[str, ...] = ()
    source_reference: str = ""
    maple_authored: bool = False
    prerequisite_skill_ids: tuple[str, ...] = ()
    evidence_plan: MasteryEvidencePlan | None = None


@dataclass(frozen=True)
class SkillDependency:
    skill_id: str
    prerequisite_skill_id: str
    relation: str = "prerequisite"  # foundational | supporting | prerequisite | cross_topic | cross_subject
    syllabus_verified: bool = True


@dataclass(frozen=True)
class AssignmentEvidence:
    """Structured assignment attempt evidence (Part D §6–9)."""

    assignment_id: str
    learner_id: str
    skill_id: str
    subject_key: str
    topic_id: str
    status: str  # AssignmentState value
    marks_obtained: float | None = None
    max_marks: float | None = None
    attempt_number: int = 1
    revision: int = 1
    is_required: bool = True
    is_independent: bool = True
    answers_revealed_before_attempt: bool = False
    validly_marked: bool = False
    assessed_at: str | None = None
    outcome_ids: tuple[str, ...] = ()
    is_activity_of_integration: bool = False
    teacher_feedback: str = ""


@dataclass(frozen=True)
class ExerciseEvidence:
    """Structured exercise attempt evidence (Part E §10–14)."""

    exercise_id: str
    learner_id: str
    skill_id: str
    subject_key: str
    topic_id: str
    questions_presented: int
    questions_answered: int
    correct_responses: int
    partial_credit_score: float = 0.0
    max_score: float | None = None
    attempt_number: int = 1
    revision: int = 1
    is_required: bool = True
    is_independent: bool = True
    answers_revealed_before_attempt: bool = False
    completed: bool = True
    invalidated: bool = False
    completed_at: str | None = None
    outcome_ids: tuple[str, ...] = ()
    missed_concepts: tuple[str, ...] = ()


@dataclass(frozen=True)
class PastPaperEvidence:
    """Structured past-paper or topic-set evidence (Part F §15–19)."""

    paper_id: str
    learner_id: str
    skill_id: str
    subject_key: str
    topic_id: str
    marks_obtained: float
    max_marks: float
    topic_marks_obtained: float | None = None
    topic_max_marks: float | None = None
    is_full_paper: bool = True
    paper_source: str = "authentic_national"  # authentic_national | school_exam | maple_practice
    exam_authority: str = "UNEB"
    exam_year: int | None = None
    attempt_number: int = 1
    revision: int = 1
    is_required: bool = True
    is_independent: bool = True
    validly_marked: bool = True
    completed: bool = True
    invalidated: bool = False
    completed_at: str | None = None
    outcome_ids: tuple[str, ...] = ()


@dataclass(frozen=True)
class PracticalCompetencyEvidence:
    """Verified practical, project, or Activity of Integration competency (Part H §25–27)."""

    evidence_id: str
    learner_id: str
    skill_id: str
    subject_key: str
    topic_id: str
    kind: str  # practical | project | integration
    teacher_verified: bool
    demonstrated: bool
    individual_contribution_verified: bool = True
    linked_assignment_id: str | None = None  # prevents double-counting if also an assignment
    assessed_at: str | None = None
    feedback: str = ""
    outcome_id: str = ""
    level: str = ""  # the teacher's level on that outcome: demonstrating | developing | further_practice


@dataclass(frozen=True)
class EngagementSignal:
    """Strictly separated engagement indicators — NEVER affect academic mastery (Part C §5)."""

    active_study_days: int = 0
    learning_sessions: int = 0
    study_minutes: int = 0
    videos_watched: int = 0
    books_opened: int = 0
    pages_read: int = 0
    lessons_attended: int = 0
    resources_downloaded: int = 0
    topics_explored: int = 0
    total_topics: int = 0


@dataclass(frozen=True)
class AcademicEvent:
    """Versioned idempotent event contract from Go to Python (Part J §32–34)."""

    event_id: str
    event_type: str
    learner_id: str
    assessment_id: str
    skill_id: str
    subject_key: str
    topic_id: str
    curriculum_version: str
    revision: int
    occurred_at: str
    correlation_id: str = ""
    payload: dict[str, Any] = field(default_factory=dict)


def to_dict(obj: Any) -> Any:
    """Serialize dataclasses and Enums cleanly to JSON-ready dicts."""
    if isinstance(obj, Enum):
        return obj.value
    if hasattr(obj, "__dataclass_fields__"):
        return {k: to_dict(v) for k, v in asdict(obj).items()}
    if isinstance(obj, dict):
        return {k: to_dict(v) for k, v in obj.items()}
    if isinstance(obj, (list, tuple)):
        return [to_dict(v) for v in obj]
    return obj
