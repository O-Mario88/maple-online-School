"""Collaborative Academic Intelligence: Effort vs Mastery, Interventions, Parent Reports & Institutions.

Implements Parts I, K, L, M, and N deterministically without punitive labels or fabricated data.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any, Sequence

from .contracts import to_dict
from .engagement import AttendanceSummary, ReadingSummary, StudySquadSummary, VideoSummary

# The mark from which Maple suggests harder work, the same on every page (the Go API's internal/bands).
READY_FROM = 80.0


# --- PART I: Learning Effort vs Academic Mastery (§31–33) ---


@dataclass(frozen=True)
class SupportProfile:
    situation: str  # A..E code
    label: str
    interpretation: str
    recommended_actions: tuple[str, ...]
    detected_patterns: tuple[str, ...]


def classify_effort_vs_mastery(
    mastery_pct: float | None,
    assessed_coverage_pct: float,
    active_study_minutes: float,
    videos_completed: int,
    exercises_completed: int,
    exercises_fully_passed: int,
    practical_required: bool = False,
    practical_verified: bool = True,
    outcomes_to_revisit: int = 0,
    topics_assessed: int = 0,
    topics_total: int = 0,
) -> SupportProfile:
    """Guide support decisions by comparing effort and mastery without labeling children (§31–32)."""
    patterns: list[str] = []
    if mastery_pct is None or assessed_coverage_pct < 25.0:
        return SupportProfile(
            situation="E",
            label="Insufficient assessment evidence",
            interpretation=(
                f"{topics_assessed} of {topics_total} topics {'has' if topics_assessed == 1 else 'have'} marked work so far. That is not enough to place this learner into a support profile."
                if topics_assessed > 0
                else "There is not enough reliable assessment evidence yet to place this learner into a support profile."
            ),
            recommended_actions=(
                "Set study for each learning outcome marked and not yet demonstrated, then assess it again."
                if outcomes_to_revisit > 0
                else "Set and mark work on more topics, so the profile rests on more than the ones marked so far."
                if topics_assessed > 0
                else "Complete an initial independent exercise or curriculum assignment to gather baseline evidence.",
                "Avoid unsupported conclusions until qualifying assessment results are available.",
            ),
            detected_patterns=(),
        )

    high_effort = active_study_minutes >= 180.0 or videos_completed >= 3 or exercises_completed >= 3
    strong_mastery = mastery_pct >= READY_FROM

    if videos_completed >= 3 and exercises_completed > exercises_fully_passed:
        patterns.append("Repeated video viewing without full independent exercise mastery — try alternative worked examples or teacher coaching.")
    if practical_required and not practical_verified:
        patterns.append("Strong theoretical study with unverified practical competency — schedule hands-on Activity of Integration verification.")

    if high_effort and strong_mastery:
        return SupportProfile(
            situation="A",
            label="Strong engagement and strong mastery",
            interpretation="Studying consistently and demonstrating solid academic understanding.",
            recommended_actions=(
                "Recognize consistent effort and verified skill mastery.",
                "Offer appropriate extension challenges and UNEB application problems.",
            ),
            detected_patterns=tuple(patterns),
        )
    if high_effort and not strong_mastery:
        return SupportProfile(
            situation="B",
            label="Strong engagement, needs targeted instructional support",
            interpretation="Putting in meaningful study effort but struggling to apply concepts independently — needs a better explanation, not simply more hours.",
            recommended_actions=(
                "Inspect incorrect exercise responses with the assigned teacher.",
                "Provide a focused 20-minute targeted explanation or foundational revision.",
                "Assign fresh independent practice questions followed by reassessment.",
            ),
            detected_patterns=tuple(patterns),
        )
    if not high_effort and strong_mastery:
        return SupportProfile(
            situation="C",
            label="Strong mastery with light observed platform engagement",
            interpretation="Already demonstrates understanding or studies effectively offline/outside Maple.",
            recommended_actions=(
                "Offer enrichment and past-paper extension tasks rather than compulsory repetition.",
                "Maintain periodic retention checks.",
            ),
            detected_patterns=tuple(patterns),
        )
    return SupportProfile(
        situation="D",
        label="Needs access check and guided support",
        interpretation="Both observed platform engagement and demonstrated mastery are currently limited — check connectivity, accessibility, or foundational barriers first.",
        recommended_actions=(
            "Check for connectivity, device, or accessibility barriers before assuming lack of effort.",
            "Set small, manageable weekly goals with teacher and parent encouragement.",
            "Start with concise foundational notes and guided exercises.",
        ),
        detected_patterns=tuple(patterns),
    )


# --- PART L: Intervention Lifecycle & Effectiveness (§46–50, §102) ---


VALID_INTERVENTION_STATUSES = {
    "recommended",
    "draft",
    "assigned",
    "in_progress",
    "awaiting_reassessment",
    "reassessed",
    "improvement_demonstrated",
    "further_support_required",
    "completed",
    "cancelled",
}


@dataclass(frozen=True)
class InterventionOutcome:
    intervention_id: str
    baseline_mastery_pct: float
    reassessment_mastery_pct: float | None
    delta_pts: float | None
    activities_completed: int
    activities_total: int
    next_status: str
    gap_resolved: bool
    summary: str


def evaluate_intervention_outcome(
    intervention_id: str,
    baseline_mastery_pct: float,
    activities_completed: int,
    activities_total: int,
    reassessment_mastery_pct: float | None,
    target_mastery_pct: float = 75.0,
) -> InterventionOutcome:
    """Evaluate intervention lifecycle — completing activities NEVER resolves a gap without reassessment (§48–49)."""
    all_done = activities_total > 0 and activities_completed >= activities_total
    if reassessment_mastery_pct is None:
        status = "awaiting_reassessment" if all_done else ("in_progress" if activities_completed > 0 else "assigned")
        return InterventionOutcome(
            intervention_id=intervention_id,
            baseline_mastery_pct=baseline_mastery_pct,
            reassessment_mastery_pct=None,
            delta_pts=None,
            activities_completed=activities_completed,
            activities_total=activities_total,
            next_status=status,
            gap_resolved=False,
            summary="Support activities alone do not close a learning gap — independent reassessment is required.",
        )

    delta = round(reassessment_mastery_pct - baseline_mastery_pct, 1)
    if reassessment_mastery_pct >= target_mastery_pct or delta >= 15.0:
        return InterventionOutcome(
            intervention_id=intervention_id,
            baseline_mastery_pct=baseline_mastery_pct,
            reassessment_mastery_pct=reassessment_mastery_pct,
            delta_pts=delta,
            activities_completed=activities_completed,
            activities_total=activities_total,
            next_status="improvement_demonstrated",
            gap_resolved=reassessment_mastery_pct >= target_mastery_pct,
            summary=f"Observed reassessment mastery moved from {baseline_mastery_pct:.0f}% to {reassessment_mastery_pct:.0f}% ({delta:+.1f} pts; observed improvement, subject to teacher review).",
        )
    return InterventionOutcome(
        intervention_id=intervention_id,
        baseline_mastery_pct=baseline_mastery_pct,
        reassessment_mastery_pct=reassessment_mastery_pct,
        delta_pts=delta,
        activities_completed=activities_completed,
        activities_total=activities_total,
        next_status="further_support_required",
        gap_resolved=False,
        summary=f"Reassessment mastery is {reassessment_mastery_pct:.0f}% ({delta:+.1f} pts) — further targeted teacher support recommended.",
    )


# --- PART M: Automated Weekly Parent Report (§52–58) ---


def build_parent_weekly_report(
    learner_name: str,
    academic_class: str,
    previous_mastery_pct: float | None,
    current_mastery_pct: float | None,
    reading: Sequence[ReadingSummary],
    videos: Sequence[VideoSummary],
    attendance: AttendanceSummary,
    study_squad: StudySquadSummary,
    assignments_passed: int,
    assignments_awaiting_marking: int,
    exercises_fully_passed: int,
    past_papers_passed: int,
    new_skills_mastered: int,
    strong_subjects: Sequence[str],
    support_subjects: Sequence[str],
) -> dict[str, Any]:
    """Generate privacy-safe Parent Weekly Summary (zero answer keys, zero private notes, zero peer chat)."""
    books_completed = sum(1 for r in reading if r.status in ("completed", "revisited"))
    notes_studied = sum(1 for r in reading if r.status in ("started", "in_progress", "completed", "revisited"))
    active_minutes = round(
        sum(r.estimated_active_minutes for r in reading) + sum(v.actual_viewing_minutes for v in videos),
        1,
    )
    videos_completed = sum(1 for v in videos if v.completed)
    delta = (
        round(current_mastery_pct - previous_mastery_pct, 1)
        if previous_mastery_pct is not None and current_mastery_pct is not None
        else None
    )

    notes: list[str] = []
    if strong_subjects:
        notes.append(f"{learner_name} has made encouraging progress in {' and '.join(strong_subjects[:2])}.")
    if support_subjects:
        notes.append(f"Their teacher recommends focused practice in {support_subjects[0]}.")
    if assignments_awaiting_marking > 0:
        notes.append(
            f"{assignments_awaiting_marking} submitted assignment{'s are' if assignments_awaiting_marking != 1 else ' is'} awaiting teacher feedback and not yet included in mastery."
        )
    if attendance.connectivity_interrupted > 0:
        notes.append(
            f"{attendance.connectivity_interrupted} live session{'s were' if attendance.connectivity_interrupted != 1 else ' was'} interrupted by connectivity — recorded lessons are available for catch-up."
        )
    if not notes:
        notes.append(f"{learner_name} is building steady learning habits across their Uganda NCDC subjects.")

    return to_dict(
        {
            "title": f"{learner_name}'s Week in Learning",
            "academic_class": academic_class,
            "achievements": {
                "books_completed": books_completed,
                "notes_studied": notes_studied,
                "active_learning_minutes": active_minutes,
                "videos_completed": videos_completed,
                "live_classes_attended": attendance.attended_full,
                "live_classes_eligible": attendance.eligible_classes,
                "assignments_passed": assignments_passed,
                "assignments_awaiting_marking": assignments_awaiting_marking,
                "exercises_fully_passed": exercises_fully_passed,
                "past_papers_passed": past_papers_passed,
                "study_squad_contributions": study_squad.meaningful_contributions,
                "new_skills_mastered": new_skills_mastered,
            },
            "academic_improvement": {
                "previous_mastery_pct": previous_mastery_pct,
                "current_mastery_pct": current_mastery_pct,
                "delta_pts": delta,
            },
            "parent_message": " ".join(notes),
            "study_squad_summary": study_squad.parent_safe_summary,
            "suggested_encouragement": (
                f"I'm proud of the effort you're putting into your studies, {learner_name}. "
                "Keep asking questions, keep practising and celebrate every improvement!"
            ),
            "privacy_notice": "This summary reflects Maple activity only and excludes private reading notes, peer conversations, and restricted assessment answers.",
        }
    )


# --- PART N: Institutional Academic Intelligence (§59–66, §100) ---


@dataclass(frozen=True)
class CohortLearnerRecord:
    learner_id: str
    institution_id: str | None  # None for independent learners — MUST BE EXCLUDED!
    class_name: str
    subject_name: str
    mastery_pct: float | None
    has_sufficient_evidence: bool
    attendance_rate_pct: float | None
    active_interventions: int
    improved_after_intervention: bool = False


def aggregate_institution_intelligence(
    institution_id: str,
    records: Sequence[CohortLearnerRecord],
    min_cohort_size: int = 1,
) -> dict[str, Any]:
    """Aggregate school-scoped intelligence — strictly excludes independent and other-school learners (§60, §76, §100)."""
    scoped = [r for r in records if r.institution_id == institution_id]
    excluded_independent = sum(1 for r in records if r.institution_id is None)
    excluded_other_school = sum(1 for r in records if r.institution_id is not None and r.institution_id != institution_id)

    unique_learners = {r.learner_id for r in scoped}
    with_evidence = [r for r in scoped if r.has_sufficient_evidence and r.mastery_pct is not None]

    # Never treat missing evidence as zero (§60)!
    avg_mastery = (
        round(sum(r.mastery_pct for r in with_evidence if r.mastery_pct is not None) / len(with_evidence), 1)
        if with_evidence
        else None
    )
    att_vals = [r.attendance_rate_pct for r in scoped if r.attendance_rate_pct is not None]
    avg_att = round(sum(att_vals) / len(att_vals), 1) if att_vals else None

    by_class_subject: dict[tuple[str, str], list[CohortLearnerRecord]] = {}
    for r in scoped:
        by_class_subject.setdefault((r.class_name, r.subject_name), []).append(r)

    breakdowns: list[dict[str, Any]] = []
    for (cls_name, sub_name), grp in sorted(by_class_subject.items()):
        assessed = [x for x in grp if x.has_sufficient_evidence and x.mastery_pct is not None]
        # An average is withheld over a cohort under the minimum, and over fewer assessed learners than the minimum:
        # either way it would describe a handful of learners. Nobody assessed is missing evidence, not a withheld figure.
        cohort_suppressed = len(grp) < min_cohort_size or 0 < len(assessed) < min_cohort_size
        breakdowns.append(
            {
                "class_name": cls_name,
                "subject_name": sub_name,
                "enrolled_count": len(grp),
                "assessed_count": len(assessed),
                "evidence_coverage_pct": round((len(assessed) / max(1, len(grp))) * 100.0, 1),
                "average_mastery_pct": (
                    None
                    if cohort_suppressed or not assessed
                    else round(sum(x.mastery_pct for x in assessed if x.mastery_pct is not None) / len(assessed), 1)
                ),
                "cohort_suppressed": cohort_suppressed,
                "active_interventions": sum(x.active_interventions for x in grp),
            }
        )

    return {
        "institution_id": institution_id,
        "enrolled_learners": len(unique_learners),
        "learners_with_sufficient_evidence": len({r.learner_id for r in with_evidence}),
        "evidence_coverage_pct": round((len({r.learner_id for r in with_evidence}) / max(1, len(unique_learners))) * 100.0, 1),
        "average_mastery_pct": avg_mastery,
        "average_attendance_pct": avg_att,
        "active_interventions": sum(r.active_interventions for r in scoped),
        "interventions_showing_improvement": sum(1 for r in scoped if r.improved_after_intervention),
        "class_subject_breakdown": breakdowns,
        "privacy_boundary": {
            "independent_learners_excluded": excluded_independent,
            "other_institution_learners_excluded": excluded_other_school,
            "min_cohort_size": min_cohort_size,
        },
    }
