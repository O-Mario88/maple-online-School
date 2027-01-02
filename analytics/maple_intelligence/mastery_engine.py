"""Deterministic, explainable core mastery calculation engine (Parts D–H, L, §84–85).

Design guarantees:
- Engagement (videos watched, books opened, study time, streaks) NEVER modifies mastery.
- Intermediate component percentages are NOT prematurely rounded.
- Optional resources NEVER inflate required denominators.
- Missing platform content is reported as a platform evidence gap, NEVER as learner failure.
- High weighted scores with incomplete evidence or unverified practicals yield
  `mastery_evidence_incomplete`, NOT `mastered`.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from datetime import datetime, timezone
from typing import Any, Sequence

from .contracts import (
    AssignmentEvidence,
    AssignmentState,
    EngagementSignal,
    EvidenceSufficiency,
    ExerciseEvidence,
    MasteryEvidencePlan,
    MasteryPolicy,
    MasteryStatus,
    PastPaperEvidence,
    PracticalCompetencyEvidence,
    SkillNode,
    to_dict,
)
from .validation import (
    latest_distinct_assignments,
    latest_distinct_exercises,
    latest_distinct_past_papers,
)


@dataclass
class ComponentBreakdown:
    required: int
    published: int
    attempted: int
    completed: int
    awaiting_marking: int
    passed_ordinary: int
    qualifying_mastery: int
    optional_completed: int
    optional_qualifying: int
    mastery_pct: float | None  # exact unrounded 0..100, None if denominator unavailable/zero
    completion_pct: float | None
    average_score_pct: float | None


@dataclass
class SkillMasteryResult:
    learner_id: str
    skill_id: str
    subject_key: str
    subject_name: str
    topic_id: str
    topic_name: str
    term: str
    title: str
    curriculum_version: str
    policy_id: str
    policy_version: int
    assignments: ComponentBreakdown
    exercises: ComponentBreakdown
    past_papers: ComponentBreakdown
    weighted_mastery_score: float | None  # exact unrounded 0..100
    display_mastery_pct: int | None
    status: MasteryStatus
    evidence_sufficiency: EvidenceSufficiency
    practical_required: bool
    practical_verified: bool
    qualification_reasons: list[str]
    calculation_explanation: str
    source_evidence_ids: list[str]
    latest_evidence_date: str | None
    calculated_at: str
    recommended_next_action: str
    quarantined_count: int = 0
    missed_concepts: list[str] = field(default_factory=list)
    outcomes_total: int = 0
    outcomes_assessed: int = 0
    outcomes_demonstrated: int = 0
    # What the marked work was given, on average, while none of it counts towards a score yet: too little is published,
    # or none of it is at the standard. It is for display alone: no average, gap, history or report is worked out from it.
    score_so_far: float | None = None
    # What all the marked work was given, on average, and how many pieces that is. A teacher's page judges by it: the score
    # above is how much of the evidence asked for is at the standard, so work not done yet keeps it low.
    marked_average: float | None = None
    marked_pieces: int = 0
    # Marked work fell short of its standard, and no teacher has seen the learner show what it was on since.
    missed_work: bool = False


@dataclass
class TopicMasteryResult:
    topic_id: str
    topic_name: str
    term: str
    subject_key: str
    total_skills: int
    assessed_skills: int
    mastered_skills: int
    assessed_coverage_pct: float
    weighted_mastery_score: float | None
    status: MasteryStatus
    score_so_far: float | None = None  # for display alone, as a skill's is


@dataclass
class SubjectMasteryResult:
    subject_key: str
    subject_name: str
    academic_class: str
    assignment_mastery_pct: float | None
    exercise_mastery_pct: float | None
    past_paper_mastery_pct: float | None
    overall_mastery_pct: float | None
    evidence_coverage_pct: float
    total_skills: int
    mastered_skills: int
    developing_skills: int
    unassessed_skills: int
    incomplete_evidence_skills: int
    practical_verified_count: int
    practical_required_count: int
    status: MasteryStatus
    next_recommended_topic: str


def _now_iso() -> str:
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")


def _assignment_pct(ev: AssignmentEvidence) -> float | None:
    if ev.marks_obtained is None or ev.max_marks is None or ev.max_marks <= 0:
        return None
    return (ev.marks_obtained / ev.max_marks) * 100.0


def _exercise_accuracy_pct(ev: ExerciseEvidence) -> float:
    if ev.max_score is not None and ev.max_score > 0:
        return min(100.0, ((ev.correct_responses + ev.partial_credit_score) / ev.max_score) * 100.0)
    return min(100.0, ((ev.correct_responses + ev.partial_credit_score) / ev.questions_presented) * 100.0)


def _exercise_fully_passed(ev: ExerciseEvidence, policy: MasteryPolicy) -> bool:
    if not ev.completed or not ev.is_independent or ev.answers_revealed_before_attempt:
        return False
    if policy.require_full_exercise_pass:
        if ev.max_score is not None and ev.max_score > 0:
            return (ev.correct_responses + ev.partial_credit_score) >= ev.max_score
        return ev.correct_responses == ev.questions_presented and ev.questions_answered == ev.questions_presented
    return _exercise_accuracy_pct(ev) >= 100.0


def _past_paper_qualifies(ev: PastPaperEvidence, policy: MasteryPolicy) -> tuple[bool, float, float | None]:
    """Return (qualifies_for_topic_mastery, overall_pct, topic_pct)."""
    overall_pct = (ev.marks_obtained / ev.max_marks) * 100.0
    topic_pct: float | None = None
    if ev.topic_marks_obtained is not None and ev.topic_max_marks is not None and ev.topic_max_marks > 0:
        topic_pct = (ev.topic_marks_obtained / ev.topic_max_marks) * 100.0

    if not ev.completed or not ev.validly_marked or not ev.is_independent:
        return False, overall_pct, topic_pct

    if ev.is_full_paper:
        # §18: Full paper requires BOTH overall paper threshold AND topic-level threshold (when mapped).
        overall_ok = overall_pct >= policy.past_paper_mastery_threshold
        topic_ok = True if topic_pct is None else topic_pct >= policy.past_paper_topic_threshold
        return (overall_ok and topic_ok), overall_pct, topic_pct

    # Topic-specific practice sets qualify independently on their own score.
    effective = topic_pct if topic_pct is not None else overall_pct
    return (effective >= policy.past_paper_mastery_threshold), overall_pct, topic_pct


def _band_for_score(score: float, policy: MasteryPolicy) -> MasteryStatus:
    if score >= policy.overall_mastery_threshold:
        return MasteryStatus.MASTERED
    if score >= 70.0:
        return MasteryStatus.PROFICIENT
    if score >= 50.0:
        return MasteryStatus.DEVELOPING
    if score >= 30.0:
        return MasteryStatus.FOUNDATIONAL
    return MasteryStatus.GETTING_STARTED


def calculate_skill_mastery(
    learner_id: str,
    skill: SkillNode,
    assignments: Sequence[AssignmentEvidence],
    exercises: Sequence[ExerciseEvidence],
    past_papers: Sequence[PastPaperEvidence],
    practicals: Sequence[PracticalCompetencyEvidence] = (),
    policy: MasteryPolicy | None = None,
    engagement: EngagementSignal | None = None,  # accepted for auditability, NEVER used in mastery math
    calculated_at: str | None = None,
) -> SkillMasteryResult:
    """Calculate deterministic, explainable mastery for a single Skill Tree node."""
    del engagement  # Explicitly unused: Part A §1 & Part Z §98 forbid engagement from altering mastery.
    pol = policy or MasteryPolicy()
    policy_errors = pol.validate()
    if policy_errors:
        raise ValueError(f"Invalid MasteryPolicy: {'; '.join(policy_errors)}")

    plan = skill.evidence_plan or MasteryEvidencePlan(skill_id=skill.skill_id)
    skill_asg = [a for a in assignments if a.skill_id == skill.skill_id and a.learner_id == learner_id]
    skill_ex = [e for e in exercises if e.skill_id == skill.skill_id and e.learner_id == learner_id]
    skill_pp = [p for p in past_papers if p.skill_id == skill.skill_id and p.learner_id == learner_id]
    skill_pr = [r for r in practicals if r.skill_id == skill.skill_id and r.learner_id == learner_id]

    dedup_asg, q_asg = latest_distinct_assignments(skill_asg)
    dedup_ex, q_ex = latest_distinct_exercises(skill_ex)
    dedup_pp, q_pp = latest_distinct_past_papers(skill_pp)
    quarantined_count = len(q_asg) + len(q_ex) + len(q_pp)

    # --- 1. Assignment Component (Part D) ---
    req_asg_items = [a for a in dedup_asg.values() if a.is_required and a.status != AssignmentState.EXEMPTED.value]
    opt_asg_items = [a for a in dedup_asg.values() if not a.is_required]
    asg_awaiting = sum(
        1
        for a in req_asg_items
        if a.status in (AssignmentState.SUBMITTED.value, AssignmentState.AWAITING_MARKING.value)
        or (not a.validly_marked and a.marks_obtained is None and a.status != AssignmentState.NOT_STARTED.value)
    )
    asg_marked_scores: list[float] = []
    asg_ordinary_pass = 0
    asg_qualifying = 0
    for a in req_asg_items:
        pct = _assignment_pct(a)
        if a.validly_marked and pct is not None:
            asg_marked_scores.append(pct)
            if pct >= pol.assignment_pass_threshold:
                asg_ordinary_pass += 1
            if (
                pct >= pol.assignment_mastery_threshold
                and a.is_independent
                and not a.answers_revealed_before_attempt
                and a.status not in (AssignmentState.RETURNED_FOR_REVISION.value, AssignmentState.INVALIDATED.value)
            ):
                asg_qualifying += 1

    opt_asg_qual = sum(
        1
        for a in opt_asg_items
        if a.validly_marked
        and (_assignment_pct(a) or 0.0) >= pol.assignment_mastery_threshold
        and a.is_independent
        and not a.answers_revealed_before_attempt
    )

    req_asg_denom = plan.required_assignments
    pub_asg = plan.published_assignments if plan.published_assignments > 0 else req_asg_denom
    asg_mastery_pct = (asg_qualifying / req_asg_denom * 100.0) if req_asg_denom > 0 else None
    asg_comp_pct = (len(req_asg_items) / req_asg_denom * 100.0) if req_asg_denom > 0 else None
    asg_breakdown = ComponentBreakdown(
        required=req_asg_denom,
        published=pub_asg,
        attempted=len(req_asg_items),
        completed=len([a for a in req_asg_items if a.status not in (AssignmentState.ASSIGNED.value, AssignmentState.NOT_STARTED.value, AssignmentState.IN_PROGRESS.value)]),
        awaiting_marking=asg_awaiting,
        passed_ordinary=asg_ordinary_pass,
        qualifying_mastery=asg_qualifying,
        optional_completed=len(opt_asg_items),
        optional_qualifying=opt_asg_qual,
        mastery_pct=asg_mastery_pct,
        completion_pct=min(100.0, asg_comp_pct) if asg_comp_pct is not None else None,
        average_score_pct=(sum(asg_marked_scores) / len(asg_marked_scores)) if asg_marked_scores else None,
    )

    # --- 2. Exercise Component (Part E) ---
    req_ex_items = [e for e in dedup_ex.values() if e.is_required]
    opt_ex_items = [e for e in dedup_ex.values() if not e.is_required]
    ex_completed = sum(1 for e in req_ex_items if e.completed)
    ex_qualifying = sum(1 for e in req_ex_items if _exercise_fully_passed(e, pol))
    ex_scores = [_exercise_accuracy_pct(e) for e in req_ex_items if e.completed]
    opt_ex_qual = sum(1 for e in opt_ex_items if _exercise_fully_passed(e, pol))
    missed_concepts: list[str] = []
    for e in req_ex_items:
        if not _exercise_fully_passed(e, pol):
            for c in e.missed_concepts:
                if c not in missed_concepts:
                    missed_concepts.append(c)

    req_ex_denom = plan.required_exercises
    pub_ex = plan.published_exercises if plan.published_exercises > 0 else req_ex_denom
    ex_mastery_pct = (ex_qualifying / req_ex_denom * 100.0) if req_ex_denom > 0 else None
    ex_comp_pct = (ex_completed / req_ex_denom * 100.0) if req_ex_denom > 0 else None
    ex_breakdown = ComponentBreakdown(
        required=req_ex_denom,
        published=pub_ex,
        attempted=len(req_ex_items),
        completed=ex_completed,
        awaiting_marking=0,
        passed_ordinary=sum(1 for sc in ex_scores if sc >= 50.0),
        qualifying_mastery=ex_qualifying,
        optional_completed=sum(1 for e in opt_ex_items if e.completed),
        optional_qualifying=opt_ex_qual,
        mastery_pct=ex_mastery_pct,
        completion_pct=min(100.0, ex_comp_pct) if ex_comp_pct is not None else None,
        average_score_pct=(sum(ex_scores) / len(ex_scores)) if ex_scores else None,
    )

    # --- 3. Past Paper Component (Part F) ---
    req_pp_items = [p for p in dedup_pp.values() if p.is_required]
    opt_pp_items = [p for p in dedup_pp.values() if not p.is_required]
    pp_completed = sum(1 for p in req_pp_items if p.completed)
    pp_qualifying = 0
    pp_ordinary = 0
    pp_scores: list[float] = []
    for p in req_pp_items:
        qual, overall_pct, topic_pct = _past_paper_qualifies(p, pol)
        effective = topic_pct if topic_pct is not None else overall_pct
        pp_scores.append(effective)
        if overall_pct >= 50.0:
            pp_ordinary += 1
        if qual:
            pp_qualifying += 1

    opt_pp_qual = sum(1 for p in opt_pp_items if _past_paper_qualifies(p, pol)[0])
    req_pp_denom = plan.required_past_papers
    pub_pp = plan.published_past_papers if plan.published_past_papers > 0 else req_pp_denom
    pp_mastery_pct = (pp_qualifying / req_pp_denom * 100.0) if req_pp_denom > 0 else None
    pp_comp_pct = (pp_completed / req_pp_denom * 100.0) if req_pp_denom > 0 else None
    pp_breakdown = ComponentBreakdown(
        required=req_pp_denom,
        published=pub_pp,
        attempted=len(req_pp_items),
        completed=pp_completed,
        awaiting_marking=sum(1 for p in req_pp_items if p.completed and not p.validly_marked),
        passed_ordinary=pp_ordinary,
        qualifying_mastery=pp_qualifying,
        optional_completed=sum(1 for p in opt_pp_items if p.completed),
        optional_qualifying=opt_pp_qual,
        mastery_pct=pp_mastery_pct,
        completion_pct=min(100.0, pp_comp_pct) if pp_comp_pct is not None else None,
        average_score_pct=(sum(pp_scores) / len(pp_scores)) if pp_scores else None,
    )

    # --- 4. Practical / Project / Integration Qualification (Part H §25–27) ---
    # Prevent double counting if a practical/integration evidence item duplicates an assignment already counted.
    practical_required = plan.requires_practical or plan.requires_project or plan.requires_integration
    practical_verified = True
    if practical_required:
        practical_verified = any(
            r.teacher_verified and r.demonstrated and r.individual_contribution_verified
            for r in skill_pr
        )

    # A teacher's levels on the topic's learning outcomes. They are shown beside the percentage and never turned into one.
    outcomes = {r.outcome_id: r for r in sorted(skill_pr, key=lambda r: r.assessed_at or "") if r.outcome_id and r.teacher_verified}
    outcomes_total = len(set(skill.learning_outcome_ids) | set(outcomes))
    outcomes_demonstrated = sum(1 for r in outcomes.values() if r.demonstrated)

    def still_missed(outcome_ids: Sequence[str], when: str | None) -> bool:
        levels = [outcomes.get(o) for o in outcome_ids]
        return not levels or not all(r is not None and r.demonstrated and (r.assessed_at or "") > (when or "") for r in levels)

    missed_work = (
        any(
            a.validly_marked and (_assignment_pct(a) or 0.0) < pol.assignment_mastery_threshold and still_missed(a.outcome_ids, a.assessed_at)
            for a in req_asg_items
        )
        or any(e.completed and not _exercise_fully_passed(e, pol) and still_missed(e.outcome_ids, e.completed_at) for e in req_ex_items)
        or any(
            p.completed and p.validly_marked and not _past_paper_qualifies(p, pol)[0] and still_missed(p.outcome_ids, p.completed_at)
            for p in req_pp_items
        )
    )

    # --- 5. Platform Content Availability Check (§24 — never blame learner for missing content) ---
    missing_platform_content = (
        (plan.required_assignments > 0 and plan.published_assignments < plan.required_assignments)
        or (plan.required_exercises > 0 and plan.published_exercises < plan.required_exercises)
        or (plan.required_past_papers > 0 and plan.published_past_papers < plan.required_past_papers)
    )

    scored_evidence = bool(req_asg_items or req_ex_items or req_pp_items)
    opt_asg_scores = [pct for a in opt_asg_items if a.validly_marked and (pct := _assignment_pct(a)) is not None]
    any_evidence = scored_evidence or bool(skill_pr) or bool(opt_asg_scores)

    # --- 6. Weighted Mastery Score (Part G §20 — no silent weight redistribution!) ---
    all_required_denominators_present = (
        (pol.assignment_weight == 0 or asg_mastery_pct is not None)
        and (pol.exercise_weight == 0 or ex_mastery_pct is not None)
        and (pol.past_paper_weight == 0 or pp_mastery_pct is not None)
    )

    weighted_score: float | None = None
    score_so_far: float | None = None
    if scored_evidence and all_required_denominators_present:
        worked_out = (
            (asg_mastery_pct or 0.0) * pol.assignment_weight
            + (ex_mastery_pct or 0.0) * pol.exercise_weight
            + (pp_mastery_pct or 0.0) * pol.past_paper_weight
        )
        if not missing_platform_content:
            weighted_score = worked_out
    marked_papers = [
        topic if topic is not None else overall
        for p in req_pp_items
        if p.completed and p.validly_marked
        for _, overall, topic in [_past_paper_qualifies(p, pol)]
    ]
    marked_kinds = (
        (asg_marked_scores + opt_asg_scores, pol.assignment_weight), (ex_scores, pol.exercise_weight), (marked_papers, pol.past_paper_weight)
    )
    marked_average = _average_mark(*marked_kinds)
    marked_pieces = sum(len(scores) for scores, weight in marked_kinds if weight > 0)
    if not weighted_score:
        score_so_far = marked_average

    # --- 7. Qualification Gates & Status (Part G §22–24) ---
    qual_reasons: list[str] = []
    if missing_platform_content:
        sufficiency = EvidenceSufficiency.MORE_ASSESSMENT_EVIDENCE_NEEDED
        status = MasteryStatus.NOT_YET_ASSESSED if not any_evidence else MasteryStatus.MASTERY_EVIDENCE_INCOMPLETE
        qual_reasons.append("More assessment evidence needed: required assessment materials are not all published yet.")
    elif not any_evidence:
        sufficiency = EvidenceSufficiency.INSUFFICIENT
        status = MasteryStatus.NOT_YET_ASSESSED
        qual_reasons.append("No qualifying assessment evidence recorded yet.")
    elif weighted_score is None:
        sufficiency = EvidenceSufficiency.MORE_ASSESSMENT_EVIDENCE_NEEDED
        status = MasteryStatus.MASTERY_EVIDENCE_INCOMPLETE
        qual_reasons.append("Evidence plan is incomplete for the active mastery policy.")
    else:
        if (asg_mastery_pct or 0.0) < pol.min_assignment_mastery_pct and plan.required_assignments > 0:
            qual_reasons.append(
                f"Assignments: {asg_qualifying}/{plan.required_assignments} meet the {pol.assignment_mastery_threshold:.0f}% standard (need {pol.min_assignment_mastery_pct:.0f}%)."
            )
        if (ex_mastery_pct or 0.0) < pol.min_exercise_mastery_pct and plan.required_exercises > 0:
            qual_reasons.append(
                f"Exercises: {ex_qualifying}/{plan.required_exercises} fully passed independently (all required sets must be fully passed)."
            )
        if (pp_mastery_pct or 0.0) < pol.min_past_paper_mastery_pct and plan.required_past_papers > 0:
            qual_reasons.append(
                f"Past papers: {pp_qualifying}/{plan.required_past_papers} passed at ≥{pol.past_paper_mastery_threshold:.0f}% (need {pol.min_past_paper_mastery_pct:.0f}%)."
            )
        if plan.required_assignments > 0 and asg_qualifying < min(pol.min_distinct_assignments, plan.required_assignments):
            qual_reasons.append("Minimum distinct qualifying assignments not yet met.")
        if plan.required_exercises > 0 and ex_qualifying < min(pol.min_distinct_exercises, plan.required_exercises):
            qual_reasons.append("Minimum distinct fully passed exercise sets not yet met.")
        if plan.required_past_papers > 0 and pp_qualifying < min(pol.min_distinct_past_papers, plan.required_past_papers):
            qual_reasons.append("Minimum distinct qualifying past-paper activities not yet met.")
        if practical_required and not practical_verified:
            qual_reasons.append("Required practical / Activity of Integration competency has not been verified by a teacher.")

        band = _band_for_score(weighted_score, pol)
        if band == MasteryStatus.MASTERED and qual_reasons:
            status = MasteryStatus.MASTERY_EVIDENCE_INCOMPLETE
            sufficiency = (
                EvidenceSufficiency.PRACTICAL_UNVERIFIED
                if (practical_required and not practical_verified)
                else EvidenceSufficiency.INSUFFICIENT
            )
        elif asg_awaiting > 0 and weighted_score == 0.0:
            status = MasteryStatus.GETTING_STARTED
            sufficiency = EvidenceSufficiency.AWAITING_MARKING
        else:
            status = band
            sufficiency = (
                EvidenceSufficiency.SUFFICIENT
                if not qual_reasons
                else (
                    EvidenceSufficiency.PRACTICAL_UNVERIFIED
                    if (practical_required and not practical_verified)
                    else EvidenceSufficiency.AWAITING_MARKING
                    if asg_awaiting > 0
                    else EvidenceSufficiency.INSUFFICIENT
                )
            )

    # Transparent human-readable calculation explanation (§50)
    if missing_platform_content:
        explanation = "More assessment evidence needed — required Maple assessments for this skill are still being published."
    elif weighted_score is None and any_evidence:
        explanation = "Assessed by a teacher — an assignment, independent exercise or past-paper set adds a percentage."
    elif weighted_score is None:
        explanation = "Not yet assessed — complete an assignment, independent exercise, or past-paper set to begin building mastery."
    else:
        explanation = (
            f"Assignments ({asg_qualifying}/{plan.required_assignments} = {(asg_mastery_pct or 0.0):.1f}%) × {int(pol.assignment_weight*100)}% + "
            f"Exercises ({ex_qualifying}/{plan.required_exercises} = {(ex_mastery_pct or 0.0):.1f}%) × {int(pol.exercise_weight*100)}% + "
            f"Past Papers ({pp_qualifying}/{plan.required_past_papers} = {(pp_mastery_pct or 0.0):.1f}%) × {int(pol.past_paper_weight*100)}% "
            f"= {weighted_score:.1f}%."
        )
        if status == MasteryStatus.MASTERY_EVIDENCE_INCOMPLETE and qual_reasons:
            explanation += f" Mastery withheld: {qual_reasons[0]}"

    if outcomes:
        explanation += f" {outcomes_demonstrated} of {outcomes_total} learning outcomes demonstrated; a teacher has assessed {len(outcomes)}."

    # Determine next action
    if missing_platform_content:
        next_action = f"Review {skill.title} notes while additional assessments are published"
    elif practical_required and not practical_verified:
        next_action = f"Complete and submit verified practical / Activity of Integration for {skill.title}"
    elif plan.required_exercises > 0 and ex_qualifying < plan.required_exercises:
        next_action = f"Complete independent exercise set for {skill.title} ({ex_qualifying}/{plan.required_exercises} fully passed)"
    elif plan.required_assignments > 0 and asg_qualifying < plan.required_assignments:
        if asg_awaiting > 0:
            next_action = f"{asg_awaiting} assignment awaiting teacher marking — practise past papers meanwhile"
        else:
            next_action = f"Complete assignment for {skill.title} (target ≥{pol.assignment_mastery_threshold:.0f}%)"
    elif plan.required_past_papers > 0 and pp_qualifying < plan.required_past_papers:
        next_action = f"Attempt past-paper practice for {skill.title} (target ≥{pol.past_paper_mastery_threshold:.0f}%)"
    else:
        next_action = f"Maintain {skill.title} with periodic retention review"

    dates = [
        d
        for d in (
            [a.assessed_at for a in req_asg_items if a.assessed_at]
            + [e.completed_at for e in req_ex_items if e.completed_at]
            + [p.completed_at for p in req_pp_items if p.completed_at]
            + [r.assessed_at for r in skill_pr if r.assessed_at]
        )
        if d
    ]
    latest_date = max(dates) if dates else None
    source_ids = sorted(
        [f"asg:{k}" for k in dedup_asg]
        + [f"ex:{k}" for k in dedup_ex]
        + [f"pp:{k}" for k in dedup_pp]
        + [f"pr:{r.evidence_id}" for r in skill_pr]
    )

    return SkillMasteryResult(
        learner_id=learner_id,
        skill_id=skill.skill_id,
        subject_key=skill.subject_key,
        subject_name=skill.subject_name,
        topic_id=skill.topic_id,
        topic_name=skill.topic_name,
        term=skill.term,
        title=skill.title,
        curriculum_version=skill.curriculum_version,
        policy_id=pol.policy_id,
        policy_version=pol.version,
        assignments=asg_breakdown,
        exercises=ex_breakdown,
        past_papers=pp_breakdown,
        weighted_mastery_score=weighted_score,
        display_mastery_pct=round(weighted_score) if weighted_score is not None else None,
        status=status,
        evidence_sufficiency=sufficiency,
        practical_required=practical_required,
        practical_verified=practical_verified,
        qualification_reasons=qual_reasons,
        calculation_explanation=explanation,
        source_evidence_ids=source_ids,
        latest_evidence_date=latest_date,
        calculated_at=calculated_at or _now_iso(),
        recommended_next_action=next_action,
        quarantined_count=quarantined_count,
        missed_concepts=missed_concepts,
        outcomes_total=outcomes_total,
        outcomes_assessed=len(outcomes),
        outcomes_demonstrated=outcomes_demonstrated,
        score_so_far=score_so_far,
        marked_average=marked_average,
        marked_pieces=marked_pieces,
        missed_work=missed_work,
    )


def _average_mark(*kinds: tuple[Sequence[float], float]) -> float | None:
    """The average of each kind of marked work at the policy's weights, over the kinds there is any of; None with none."""
    marked = [(sum(scores) / len(scores), weight) for scores, weight in kinds if scores and weight > 0]
    if not marked:
        return None
    return sum(score * weight for score, weight in marked) / sum(weight for _, weight in marked)


def _average_of_all(group: Sequence[SkillMasteryResult]) -> float | None:
    """Every skill's score over all of them (§40), or None while none of them has a score: missing evidence is no zero."""
    if all(s.weighted_mastery_score is None for s in group):
        return None
    return sum((s.weighted_mastery_score or 0.0) for s in group) / len(group)


def _so_far(group: Sequence[SkillMasteryResult]) -> float | None:
    """What the marked work on a topic with no score yet was given, over the skills that have any; None while none has."""
    marked = [s.score_so_far for s in group if s.score_so_far is not None]
    if not marked or any(s.weighted_mastery_score for s in group):
        return None
    return sum(marked) / len(marked)


def aggregate_topic_mastery(
    skills: Sequence[SkillMasteryResult],
    policy: MasteryPolicy | None = None,
) -> list[TopicMasteryResult]:
    """Aggregate skill mastery into topics using ALL required skills (§40 — no cherry-picking)."""
    pol = policy or MasteryPolicy()
    by_topic: dict[tuple[str, str], list[SkillMasteryResult]] = {}
    for sk in skills:
        by_topic.setdefault((sk.subject_key, sk.topic_id), []).append(sk)

    out: list[TopicMasteryResult] = []
    for (_, _), group in by_topic.items():
        first = group[0]
        total = len(group)
        assessed = sum(1 for s in group if s.status != MasteryStatus.NOT_YET_ASSESSED)
        mastered = sum(1 for s in group if s.status == MasteryStatus.MASTERED)
        coverage = (assessed / total * 100.0) if total > 0 else 0.0
        # §40: Unassessed required skills contribute 0 rather than being excluded from the average,
        # unless NONE of the topic's skills have been assessed yet.
        if assessed == 0:
            score: float | None = None
            status = MasteryStatus.NOT_YET_ASSESSED
        else:
            score = _average_of_all(group)
            band = _band_for_score(score, pol) if score is not None else MasteryStatus.MASTERY_EVIDENCE_INCOMPLETE
            if band == MasteryStatus.MASTERED and mastered < total:
                status = MasteryStatus.MASTERY_EVIDENCE_INCOMPLETE
            else:
                status = band
        out.append(
            TopicMasteryResult(
                topic_id=first.topic_id,
                topic_name=first.topic_name,
                term=first.term,
                subject_key=first.subject_key,
                total_skills=total,
                assessed_skills=assessed,
                mastered_skills=mastered,
                assessed_coverage_pct=coverage,
                weighted_mastery_score=score,
                status=status,
                score_so_far=_so_far(group),
            )
        )
    return out


def aggregate_subject_mastery(
    skills: Sequence[SkillMasteryResult],
    academic_class_by_subject: dict[str, str] | None = None,
    policy: MasteryPolicy | None = None,
) -> list[SubjectMasteryResult]:
    """Aggregate skill mastery into the clickable Subject Mastery Matrix (§42 & §54)."""
    pol = policy or MasteryPolicy()
    classes = academic_class_by_subject or {}
    by_sub: dict[str, list[SkillMasteryResult]] = {}
    for sk in skills:
        by_sub.setdefault(sk.subject_key, []).append(sk)

    results: list[SubjectMasteryResult] = []
    for sub_key, group in by_sub.items():
        first = group[0]
        total = len(group)
        assessed = [s for s in group if s.status != MasteryStatus.NOT_YET_ASSESSED]
        mastered = sum(1 for s in group if s.status == MasteryStatus.MASTERED)
        developing = sum(
            1
            for s in group
            if s.status in (MasteryStatus.GETTING_STARTED, MasteryStatus.FOUNDATIONAL, MasteryStatus.DEVELOPING)
        )
        unassessed = sum(1 for s in group if s.status == MasteryStatus.NOT_YET_ASSESSED)
        incomplete = sum(1 for s in group if s.status == MasteryStatus.MASTERY_EVIDENCE_INCOMPLETE)
        prac_req = sum(1 for s in group if s.practical_required)
        prac_ver = sum(1 for s in group if s.practical_required and s.practical_verified)

        asg_vals = [s.assignments.mastery_pct for s in group if s.assignments.mastery_pct is not None]
        ex_vals = [s.exercises.mastery_pct for s in group if s.exercises.mastery_pct is not None]
        pp_vals = [s.past_papers.mastery_pct for s in group if s.past_papers.mastery_pct is not None]

        asg_pct = (sum(asg_vals) / len(asg_vals)) if asg_vals else None
        ex_pct = (sum(ex_vals) / len(ex_vals)) if ex_vals else None
        pp_pct = (sum(pp_vals) / len(pp_vals)) if pp_vals else None
        overall_pct = _average_of_all(group)
        coverage_pct = (len(assessed) / total * 100.0) if total > 0 else 0.0

        # Next recommended topic: lowest mastery non-mastered skill (preferring assessed gaps before unassessed)
        candidates = [s for s in group if s.status != MasteryStatus.MASTERED]
        candidates.sort(key=lambda s: (s.weighted_mastery_score is None, s.weighted_mastery_score or 0.0))
        next_topic = candidates[0].topic_name if candidates else first.topic_name

        if overall_pct is None:
            status = MasteryStatus.MASTERY_EVIDENCE_INCOMPLETE if assessed else MasteryStatus.NOT_YET_ASSESSED
        else:
            band = _band_for_score(overall_pct, pol)
            status = MasteryStatus.MASTERY_EVIDENCE_INCOMPLETE if (band == MasteryStatus.MASTERED and mastered < total) else band

        results.append(
            SubjectMasteryResult(
                subject_key=sub_key,
                subject_name=first.subject_name,
                academic_class=classes.get(sub_key, ""),
                assignment_mastery_pct=asg_pct,
                exercise_mastery_pct=ex_pct,
                past_paper_mastery_pct=pp_pct,
                overall_mastery_pct=overall_pct,
                evidence_coverage_pct=coverage_pct,
                total_skills=total,
                mastered_skills=mastered,
                developing_skills=developing,
                unassessed_skills=unassessed,
                incomplete_evidence_skills=incomplete,
                practical_verified_count=prac_ver,
                practical_required_count=prac_req,
                status=status,
                next_recommended_topic=next_topic,
            )
        )
    return results


def evaluate_learner_intelligence(
    learner_id: str,
    skills: Sequence[SkillNode],
    assignments: Sequence[AssignmentEvidence],
    exercises: Sequence[ExerciseEvidence],
    past_papers: Sequence[PastPaperEvidence],
    practicals: Sequence[PracticalCompetencyEvidence] = (),
    engagement: EngagementSignal | None = None,
    policy: MasteryPolicy | None = None,
    prior_mastery_by_skill: dict[str, float] | None = None,
) -> dict[str, Any]:
    """Full end-to-end intelligence evaluation returning JSON-ready mastery, matrix, gaps, and plan."""
    from .gaps_and_plan import (
        build_examination_readiness,
        build_weekly_priorities,
        detect_learning_gaps,
        generate_achievements,
        generate_motivational_feedback,
        generate_recommendations,
    )

    pol = policy or MasteryPolicy()
    now = _now_iso()
    skill_results = [
        calculate_skill_mastery(
            learner_id=learner_id,
            skill=sk,
            assignments=assignments,
            exercises=exercises,
            past_papers=past_papers,
            practicals=practicals,
            policy=pol,
            engagement=engagement,
            calculated_at=now,
        )
        for sk in skills
    ]
    class_map = {sk.subject_key: sk.academic_class for sk in skills}
    topics = aggregate_topic_mastery(skill_results, pol)
    subjects = aggregate_subject_mastery(skill_results, class_map, pol)
    gaps = detect_learning_gaps(skill_results, skills)
    recommendations = generate_recommendations(skill_results, skills, gaps)
    readiness = build_examination_readiness(skill_results, past_papers)
    weekly_priorities = build_weekly_priorities(skill_results, recommendations)
    achievements = generate_achievements(skill_results, prior_mastery_by_skill or {})
    motivation = generate_motivational_feedback(skill_results, prior_mastery_by_skill or {})

    # Separate indicators (Part C §5 — NEVER conflated into one unexplained number!)
    eng = engagement or EngagementSignal()
    total_skills = len(skill_results)
    assessed_skills = sum(1 for s in skill_results if s.status != MasteryStatus.NOT_YET_ASSESSED)
    average = _average_of_all(skill_results)
    overall_mastery = round(average, 1) if average is not None else None
    total_asg_req = sum(s.assignments.required for s in skill_results)
    total_asg_sub = sum(s.assignments.completed for s in skill_results)
    total_asg_qual = sum(s.assignments.qualifying_mastery for s in skill_results)
    total_asg_await = sum(s.assignments.awaiting_marking for s in skill_results)
    total_ex_req = sum(s.exercises.required for s in skill_results)
    total_ex_comp = sum(s.exercises.completed for s in skill_results)
    total_ex_qual = sum(s.exercises.qualifying_mastery for s in skill_results)
    total_pp_req = sum(s.past_papers.required for s in skill_results)
    total_pp_comp = sum(s.past_papers.completed for s in skill_results)
    total_pp_qual = sum(s.past_papers.qualifying_mastery for s in skill_results)

    prior = prior_mastery_by_skill or {}
    deltas = [
        (s.weighted_mastery_score - prior[s.skill_id])
        for s in skill_results
        if s.weighted_mastery_score is not None and s.skill_id in prior
    ]
    avg_improvement = round(sum(deltas) / len(deltas), 1) if deltas else 0.0

    return to_dict(
        {
            "learner_id": learner_id,
            "policy": pol,
            "calculated_at": now,
            "indicators": {
                "learning_engagement": {
                    "active_study_days": eng.active_study_days,
                    "learning_sessions": eng.learning_sessions,
                    "study_minutes": eng.study_minutes,
                    "videos_watched": eng.videos_watched,
                    "books_opened": eng.books_opened,
                    "lessons_attended": eng.lessons_attended,
                    "note": "Engagement tracks study effort and never independently grants academic mastery.",
                },
                "curriculum_coverage": {
                    "topics_explored": eng.topics_explored,
                    "total_topics": eng.total_topics or len(topics),
                    "coverage_pct": round(
                        (eng.topics_explored / max(1, eng.total_topics or len(topics))) * 100.0, 1
                    ),
                },
                "assessment_completion": {
                    "assignments_submitted": total_asg_sub,
                    "assignments_required": total_asg_req,
                    "assignments_awaiting_marking": total_asg_await,
                    "assignments_qualifying": total_asg_qual,
                    "exercises_completed": total_ex_comp,
                    "exercises_required": total_ex_req,
                    "exercises_fully_passed": total_ex_qual,
                    "past_papers_completed": total_pp_comp,
                    "past_papers_required": total_pp_req,
                    "past_papers_passed": total_pp_qual,
                },
                "academic_mastery": {
                    "overall_pct": overall_mastery,
                    "mastered_skills": sum(1 for s in skill_results if s.status == MasteryStatus.MASTERED),
                    "total_skills": total_skills,
                    "assessed_coverage_pct": round((assessed_skills / max(1, total_skills)) * 100.0, 1),
                },
                "learning_improvement": {
                    "average_delta_pct": avg_improvement,
                    "improved_skills": sum(1 for d in deltas if d > 0),
                },
                "examination_readiness": readiness,
            },
            "subject_matrix": subjects,
            "topics": topics,
            "skills": skill_results,
            "learning_gaps": gaps,
            "recommendations": recommendations,
            "weekly_priorities": weekly_priorities,
            "achievements": achievements,
            "motivational_feedback": motivation,
        }
    )
