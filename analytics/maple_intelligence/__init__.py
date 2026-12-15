"""Maple Online School Python Academic Intelligence & Mastery Engine."""

from .contracts import (
    AcademicEvent,
    AssignmentEvidence,
    EngagementSignal,
    EvidenceSufficiency,
    ExamReadinessLevel,
    ExerciseEvidence,
    MasteryEvidencePlan,
    MasteryPolicy,
    MasteryStatus,
    PastPaperEvidence,
    PracticalCompetencyEvidence,
    SkillDependency,
    SkillNode,
)
from .events import MasteryEventProcessor
from .gaps_and_plan import (
    build_examination_readiness,
    build_weekly_priorities,
    detect_learning_gaps,
    generate_motivational_feedback,
    generate_recommendations,
)
from .mastery_engine import (
    aggregate_subject_mastery,
    aggregate_topic_mastery,
    calculate_skill_mastery,
    evaluate_learner_intelligence,
)

__all__ = [
    "AcademicEvent",
    "AssignmentEvidence",
    "EngagementSignal",
    "EvidenceSufficiency",
    "ExamReadinessLevel",
    "ExerciseEvidence",
    "MasteryEventProcessor",
    "MasteryEvidencePlan",
    "MasteryPolicy",
    "MasteryStatus",
    "PastPaperEvidence",
    "PracticalCompetencyEvidence",
    "SkillDependency",
    "SkillNode",
    "aggregate_subject_mastery",
    "aggregate_topic_mastery",
    "build_examination_readiness",
    "build_weekly_priorities",
    "calculate_skill_mastery",
    "detect_learning_gaps",
    "evaluate_learner_intelligence",
    "generate_motivational_feedback",
    "generate_recommendations",
]
