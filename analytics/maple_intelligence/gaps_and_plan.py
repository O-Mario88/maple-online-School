"""Learning gap detection, explainable recommendations, exam readiness & adaptive plan (Parts M, P, Q, R)."""

from __future__ import annotations

from dataclasses import dataclass
from typing import Sequence

from .contracts import (
    ExamReadinessLevel,
    GapCategory,
    MasteryStatus,
    PastPaperEvidence,
    SkillNode,
)
from .mastery_engine import SkillMasteryResult


@dataclass(frozen=True)
class LearningGap:
    gap_id: str
    skill_id: str
    subject_key: str
    subject_name: str
    topic_id: str
    topic_name: str
    category: GapCategory
    severity: str  # high | medium | low
    summary: str
    supporting_evidence_ids: tuple[str, ...]
    prerequisite_recommendations: tuple[str, ...] = ()


@dataclass(frozen=True)
class ExplainableRecommendation:
    rec_id: str
    skill_id: str
    subject_key: str
    subject_name: str
    topic_id: str
    topic_name: str
    priority: int
    why: str
    evidence_summary: str
    steps: tuple[str, ...]
    how_to_demonstrate_improvement: str
    primary_action: str  # notes | video | exercise | assignment | past_paper | practical
    estimated_minutes: int


@dataclass(frozen=True)
class ExaminationReadiness:
    level: ExamReadinessLevel
    label: str
    past_paper_pass_rate_pct: float | None
    topic_coverage_pct: float
    practical_readiness_pct: float | None
    authentic_papers_passed: int
    topic_sets_passed: int
    summary: str


@dataclass(frozen=True)
class WeeklyPlanItem:
    item_id: str
    skill_id: str
    subject_key: str
    subject_name: str
    topic_name: str
    objective: str
    action_type: str
    estimated_minutes: int
    priority: str  # high | medium | normal
    reason: str
    counts_toward_mastery: bool


@dataclass(frozen=True)
class AchievementCandidate:
    achievement_id: str
    title: str
    category: str  # maple_achievement | competency_milestone | improvement
    description: str
    evidence_ids: tuple[str, ...]
    is_official_qualification: bool = False  # §64: Never represent Maple achievements as UNEB qualifications


def detect_learning_gaps(
    results: Sequence[SkillMasteryResult],
    nodes: Sequence[SkillNode],
) -> list[LearningGap]:
    """Identify specific academic weaknesses with evidence references (Part M §44–45)."""
    by_id = {r.skill_id: r for r in results}
    node_map = {n.skill_id: n for n in nodes}
    gaps: list[LearningGap] = []

    for r in results:
        node = node_map.get(r.skill_id)
        weak_prereqs: list[str] = []
        if node:
            for pid in node.prerequisite_skill_ids:
                pr = by_id.get(pid)
                if pr and pr.status not in (MasteryStatus.MASTERED, MasteryStatus.PROFICIENT):
                    weak_prereqs.append(pr.title)

        if r.practical_required and not r.practical_verified:
            gaps.append(
                LearningGap(
                    gap_id=f"gap-prac-{r.skill_id}",
                    skill_id=r.skill_id,
                    subject_key=r.subject_key,
                    subject_name=r.subject_name,
                    topic_id=r.topic_id,
                    topic_name=r.topic_name,
                    category=GapCategory.PRACTICAL_COMPETENCY,
                    severity="high",
                    summary=f"Practical / Activity of Integration competency for {r.title} is not yet verified by a teacher.",
                    supporting_evidence_ids=tuple(r.source_evidence_ids),
                    prerequisite_recommendations=tuple(weak_prereqs),
                )
            )

        # Without a percentage the platform or the teacher still owes the evidence, which is no gap of the learner's.
        if r.status == MasteryStatus.MASTERY_EVIDENCE_INCOMPLETE and r.weighted_mastery_score is not None:
            gaps.append(
                LearningGap(
                    gap_id=f"gap-ev-{r.skill_id}",
                    skill_id=r.skill_id,
                    subject_key=r.subject_key,
                    subject_name=r.subject_name,
                    topic_id=r.topic_id,
                    topic_name=r.topic_name,
                    category=GapCategory.INSUFFICIENT_EVIDENCE,
                    severity="medium",
                    summary=r.qualification_reasons[0] if r.qualification_reasons else f"Additional assessment evidence required for {r.title}.",
                    supporting_evidence_ids=tuple(r.source_evidence_ids),
                    prerequisite_recommendations=tuple(weak_prereqs),
                )
            )
            continue

        if r.status in (MasteryStatus.GETTING_STARTED, MasteryStatus.FOUNDATIONAL, MasteryStatus.DEVELOPING) or (
            r.status == MasteryStatus.MASTERY_EVIDENCE_INCOMPLETE and r.missed_work
        ):
            if weak_prereqs:
                cat = GapCategory.FOUNDATIONAL_KNOWLEDGE
                desc = f"Foundational prerequisite revision recommended ({', '.join(weak_prereqs)}) to strengthen {r.title}."
            elif r.exercises.completed > r.exercises.qualifying_mastery:
                cat = GapCategory.CALCULATION_ACCURACY if r.missed_concepts else GapCategory.CONCEPTUAL_UNDERSTANDING
                concept_note = f" (missed: {', '.join(r.missed_concepts[:2])})" if r.missed_concepts else ""
                desc = f"Exercises attempted for {r.title} are not yet fully passed independently{concept_note}."
            elif r.past_papers.attempted > r.past_papers.qualifying_mastery:
                cat = GapCategory.APPLICATION
                desc = f"Past-paper application questions in {r.title} are below the 70% threshold."
            else:
                cat = GapCategory.PROBLEM_SOLVING
                desc = f"Assignment performance in {r.title} is below the 80% mastery standard."

            gaps.append(
                LearningGap(
                    gap_id=f"gap-skill-{r.skill_id}",
                    skill_id=r.skill_id,
                    subject_key=r.subject_key,
                    subject_name=r.subject_name,
                    topic_id=r.topic_id,
                    topic_name=r.topic_name,
                    category=cat,
                    severity="high" if r.weighted_mastery_score is not None and r.weighted_mastery_score < 50.0 else "medium",
                    summary=desc,
                    supporting_evidence_ids=tuple(r.source_evidence_ids),
                    prerequisite_recommendations=tuple(weak_prereqs),
                )
            )

    return gaps


def generate_recommendations(
    results: Sequence[SkillMasteryResult],
    nodes: Sequence[SkillNode],
    gaps: Sequence[LearningGap],
) -> list[ExplainableRecommendation]:
    """Generate explainable, prioritized recommendations answering Why, Skill, Evidence, Steps (§46–47)."""
    del nodes
    by_skill = {r.skill_id: r for r in results}
    recs: list[ExplainableRecommendation] = []
    priority = 1

    # Prioritize high-severity gaps first, then medium, then incomplete evidence
    ordered = sorted(
        gaps,
        key=lambda g: (
            0 if g.severity == "high" else 1 if g.severity == "medium" else 2,
            by_skill[g.skill_id].weighted_mastery_score or 0.0,
        ),
    )

    for g in ordered:
        r = by_skill[g.skill_id]
        steps: list[str] = []
        if g.prerequisite_recommendations:
            steps.append(f"Revise prerequisite topic: {g.prerequisite_recommendations[0]} (recommended, never locked)")
        if g.category == GapCategory.PRACTICAL_COMPETENCY:
            primary = "practical"
            steps.extend([
                f"Review practical procedure notes for {r.title}",
                f"Submit verified practical / Activity of Integration for {r.title}",
            ])
            demo = "Obtain teacher verification of your demonstrated practical competency."
            mins = 35
        elif r.exercises.required > r.exercises.qualifying_mastery:
            primary = "exercise"
            steps.extend([
                f"Review {r.topic_name} class notes in the A4 Reader",
                f"Watch the worked-example video for {r.title}",
                f"Complete a fresh independent exercise set for {r.title} with 100% accuracy",
            ])
            demo = "Pass all required questions in a new independent exercise attempt."
            mins = 25
        elif r.assignments.required > r.assignments.qualifying_mastery:
            primary = "assignment"
            steps.extend([
                f"Review teacher feedback on {r.topic_name}",
                f"Complete and submit the required assignment for {r.title}",
            ])
            demo = "Achieve at least 80% on a teacher-marked assignment for this skill."
            mins = 40
        else:
            primary = "past_paper"
            steps.extend([
                f"Review key exam techniques for {r.topic_name}",
                f"Complete an approved past-paper question set for {r.title}",
            ])
            demo = "Score at least 70% on both overall and topic-mapped past-paper questions."
            mins = 30

        recs.append(
            ExplainableRecommendation(
                rec_id=f"rec-{g.gap_id}",
                skill_id=r.skill_id,
                subject_key=r.subject_key,
                subject_name=r.subject_name,
                topic_id=r.topic_id,
                topic_name=r.topic_name,
                priority=priority,
                why=g.summary,
                evidence_summary=r.calculation_explanation,
                steps=tuple(steps),
                how_to_demonstrate_improvement=demo,
                primary_action=primary,
                estimated_minutes=mins,
            )
        )
        priority += 1

    return recs


def build_examination_readiness(
    results: Sequence[SkillMasteryResult],
    past_papers: Sequence[PastPaperEvidence],
) -> ExaminationReadiness:
    """Separate Examination Readiness model (§66 — never identical to overall subject mastery)."""
    total_skills = len(results)
    assessed_skills = sum(1 for r in results if r.status != MasteryStatus.NOT_YET_ASSESSED)
    coverage_pct = round((assessed_skills / max(1, total_skills)) * 100.0, 1)

    valid_pp = [p for p in past_papers if p.completed and p.validly_marked and not p.invalidated]
    authentic_passed = len(
        {
            p.paper_id
            for p in valid_pp
            if p.is_full_paper and p.paper_source == "authentic_national" and (p.marks_obtained / p.max_marks) * 100.0 >= 70.0
        }
    )
    topic_sets_passed = len(
        {
            p.paper_id
            for p in valid_pp
            if not p.is_full_paper and (p.marks_obtained / p.max_marks) * 100.0 >= 70.0
        }
    )

    req_pp = sum(r.past_papers.required for r in results)
    pass_pp = sum(r.past_papers.qualifying_mastery for r in results)
    pp_rate = round((pass_pp / req_pp) * 100.0, 1) if req_pp > 0 else None

    prac_req = sum(1 for r in results if r.practical_required)
    prac_ver = sum(1 for r in results if r.practical_required and r.practical_verified)
    prac_rate = round((prac_ver / prac_req) * 100.0, 1) if prac_req > 0 else None

    if not valid_pp or coverage_pct < 30.0:
        level = ExamReadinessLevel.MORE_EVIDENCE_NEEDED
        label = "More evidence needed"
        summary = "Complete additional syllabus topics and past-paper practice to establish reliable exam readiness."
    elif (pp_rate or 0.0) >= 80.0 and coverage_pct >= 80.0 and (prac_rate is None or prac_rate >= 80.0):
        level = ExamReadinessLevel.STRONG_DEMONSTRATED_READINESS
        label = "Strong demonstrated readiness"
        summary = "Strong topic coverage and qualifying past-paper results across assessed outcomes."
    elif (pp_rate or 0.0) >= 65.0 and coverage_pct >= 60.0:
        level = ExamReadinessLevel.PROGRESSING_WELL
        label = "Progressing well"
        summary = "Steady examination progress; keep closing remaining topic-specific past-paper gaps."
    elif (pp_rate or 0.0) < 55.0:
        level = ExamReadinessLevel.FURTHER_TARGETED_PREPARATION
        label = "Further targeted preparation recommended"
        summary = "Focus on weak past-paper topics and independent exercises before full timed exams."
    else:
        level = ExamReadinessLevel.BUILDING_READINESS
        label = "Building readiness"
        summary = "Continue broadening topic coverage and qualifying past-paper sets."

    return ExaminationReadiness(
        level=level,
        label=label,
        past_paper_pass_rate_pct=pp_rate,
        topic_coverage_pct=coverage_pct,
        practical_readiness_pct=prac_rate,
        authentic_papers_passed=authentic_passed,
        topic_sets_passed=topic_sets_passed,
        summary=summary,
    )


def build_weekly_priorities(
    results: Sequence[SkillMasteryResult],
    recommendations: Sequence[ExplainableRecommendation],
    max_items: int = 6,
) -> list[WeeklyPlanItem]:
    """Generate a manageable weekly plan driven by real mastery evidence (§57–60)."""
    items: list[WeeklyPlanItem] = []
    for rec in recommendations[:max_items]:
        items.append(
            WeeklyPlanItem(
                item_id=f"plan-{rec.skill_id}",
                skill_id=rec.skill_id,
                subject_key=rec.subject_key,
                subject_name=rec.subject_name,
                topic_name=rec.topic_name,
                objective=rec.steps[-1] if rec.steps else rec.how_to_demonstrate_improvement,
                action_type=rec.primary_action,
                estimated_minutes=rec.estimated_minutes,
                priority="high" if rec.priority <= 2 else "medium",
                reason=rec.why,
                counts_toward_mastery=rec.primary_action in ("exercise", "assignment", "past_paper", "practical"),
            )
        )
    if not items:
        for r in results[:2]:
            items.append(
                WeeklyPlanItem(
                    item_id=f"plan-ret-{r.skill_id}",
                    skill_id=r.skill_id,
                    subject_key=r.subject_key,
                    subject_name=r.subject_name,
                    topic_name=r.topic_name,
                    objective=r.recommended_next_action,
                    action_type="past_paper",
                    estimated_minutes=25,
                    priority="normal",
                    reason="Maintain mastery with periodic independent practice.",
                    counts_toward_mastery=True,
                )
            )
    return items


def generate_achievements(
    results: Sequence[SkillMasteryResult],
    prior_mastery_by_skill: dict[str, float],
) -> list[AchievementCandidate]:
    """Derive verifiable achievements strictly from qualifying assessment evidence (§61, §64, §89)."""
    out: list[AchievementCandidate] = []
    seen_ids: set[str] = set()

    def add(item: AchievementCandidate) -> None:
        if item.achievement_id not in seen_ids:
            seen_ids.add(item.achievement_id)
            out.append(item)

    asg_ev = [eid for r in results if r.assignments.qualifying_mastery > 0 for eid in r.source_evidence_ids if eid.startswith("asg:")]
    if asg_ev:
        add(
            AchievementCandidate(
                achievement_id="ach-first-mastery-assignment",
                title="Assignment Mastery Standard",
                category="maple_achievement",
                description="Met the ≥80% mastery standard on a teacher-marked curriculum assignment.",
                evidence_ids=tuple(asg_ev[:3]),
            )
        )

    ex_ev = [eid for r in results if r.exercises.qualifying_mastery > 0 for eid in r.source_evidence_ids if eid.startswith("ex:")]
    if ex_ev:
        add(
            AchievementCandidate(
                achievement_id="ach-first-full-exercise",
                title="Independent Exercise Mastery",
                category="maple_achievement",
                description="Fully passed a required independent exercise set with 100% accuracy.",
                evidence_ids=tuple(ex_ev[:3]),
            )
        )

    pp_ev = [eid for r in results if r.past_papers.qualifying_mastery > 0 for eid in r.source_evidence_ids if eid.startswith("pp:")]
    if pp_ev:
        add(
            AchievementCandidate(
                achievement_id="ach-first-past-paper",
                title="Past-Paper Readiness Milestone",
                category="maple_achievement",
                description="Successfully passed an eligible past-paper practice activity at ≥70%.",
                evidence_ids=tuple(pp_ev[:3]),
            )
        )

    mastered = [r for r in results if r.status == MasteryStatus.MASTERED]
    for r in mastered:
        add(
            AchievementCandidate(
                achievement_id=f"ach-skill-mastered-{r.skill_id}",
                title=f"Skill Mastered: {r.title}",
                category="competency_milestone",
                description=f"Satisfied all assignment, independent exercise, past-paper and competency requirements for {r.title}.",
                evidence_ids=tuple(r.source_evidence_ids[:5]),
            )
        )

    if len(mastered) >= 5:
        add(
            AchievementCandidate(
                achievement_id="ach-five-skills-mastered",
                title="Five Curriculum Skills Mastered",
                category="competency_milestone",
                description="Demonstrated verified mastery across five distinct curriculum skills.",
                evidence_ids=tuple(r.skill_id for r in mastered[:5]),
            )
        )

    for r in results:
        if r.weighted_mastery_score is not None and r.skill_id in prior_mastery_by_skill:
            gain = r.weighted_mastery_score - prior_mastery_by_skill[r.skill_id]
            if gain >= 15.0:
                add(
                    AchievementCandidate(
                        achievement_id=f"ach-improvement-{r.skill_id}",
                        title=f"Strong Improvement: {r.title}",
                        category="improvement",
                        description=f"Improved demonstrated mastery in {r.title} from {prior_mastery_by_skill[r.skill_id]:.0f}% to {r.weighted_mastery_score:.0f}%.",
                        evidence_ids=tuple(r.source_evidence_ids[:4]),
                    )
                )

    return out


def generate_motivational_feedback(
    results: Sequence[SkillMasteryResult],
    prior_mastery_by_skill: dict[str, float],
) -> list[str]:
    """Evidence-backed motivational messages — never fabricated or contradictory (§62–63)."""
    messages: list[str] = []
    mastered = [r for r in results if r.status == MasteryStatus.MASTERED]
    if mastered:
        messages.append(
            f"You have demonstrated verified mastery in {len(mastered)} curriculum skill{'s' if len(mastered) != 1 else ''}."
        )

    for r in results:
        if r.weighted_mastery_score is not None and r.skill_id in prior_mastery_by_skill:
            prev = prior_mastery_by_skill[r.skill_id]
            if r.weighted_mastery_score > prev + 1.0:
                messages.append(
                    f"Your {r.subject_name} mastery in {r.title} improved from {prev:.0f}% to {r.weighted_mastery_score:.0f}%."
                )
        if r.exercises.required > 0 and r.exercises.required - r.exercises.qualifying_mastery == 1:
            messages.append(
                f"You are one fully passed exercise away from completing the exercise requirement for {r.title}."
            )
        if len(messages) >= 3:
            break

    if not messages:
        awaiting = sum(r.assignments.awaiting_marking for r in results)
        shown = sum(r.outcomes_demonstrated for r in results)
        if shown > 0:
            messages.append(f"Your marked work shows {shown} learning outcome{'s' if shown != 1 else ''} so far. Work on more topics builds verified mastery.")
        elif any(r.score_so_far is not None for r in results):
            messages.append("Your marked work so far shows on your Skill Tree. More marked work on each topic builds verified mastery.")
        elif awaiting > 0:
            messages.append(
                f"You have {awaiting} submitted assignment{'s' if awaiting != 1 else ''} awaiting teacher marking — keep practising independent exercises meanwhile."
            )
        else:
            messages.append("Complete an independent exercise or assignment to start building verified mastery evidence.")

    return messages
