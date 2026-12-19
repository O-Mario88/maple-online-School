"""Deterministic study-plan rules: which study action a learner sees next (18 Dec 2026 brief, §6–§7).

Everything here is a transparent rule, never a model trained on learners' behaviour. The weights are the
pilot hypothesis from the brief and are reported with every score so teachers can see why an item ranks
where it does. Eligibility (access, licence, age, language, connectivity) is decided by Go before ranking;
an ineligible candidate is a gate, never a low score.
"""

from __future__ import annotations

from dataclasses import dataclass, field, replace
from datetime import date
from typing import Any, Iterable, Mapping, Sequence

RULE_VERSION = "study-rank-pilot-2026-12"

# §6.4: 35% skill fit, 20% exam relevance, 15% difficulty fit, 10% reviewed quality, 10% feasible effort,
# 10% observed format benefit. Hypotheses to validate, not fitted values.
WEIGHTS: dict[str, float] = {
    "skill_fit": 0.35,
    "exam_relevance": 0.20,
    "difficulty_fit": 0.15,
    "quality": 0.10,
    "effort": 0.10,
    "format_benefit": 0.10,
}

# §6.2: teacher-required work, then blocking prerequisites, high-value exam gaps, due retrieval, stretch.
PRIORITIES: tuple[str, ...] = ("teacher_required", "blocking_prerequisite", "exam_gap", "due_retrieval", "stretch")

DEFAULT_WEEKLY_MINUTES = 150
MAX_ALTERNATIVES = 2

# §7: a format is adjusted only after three comparable episodes on two dates; sparse evidence is shrunk
# toward neutral by n/(n+5); the adjustment is bounded; evidence halves in weight every 60 days.
MIN_EPISODES = 3
MIN_DATES = 2
SHRINK_K = 5.0
MAX_ADJUSTMENT = 0.25
HALF_LIFE_DAYS = 60.0
IMMEDIATE_DISCOUNT = 0.5


@dataclass(frozen=True)
class Candidate:
    candidate_id: str
    priority: str = "exam_gap"
    features: Mapping[str, float | None] = field(default_factory=dict)
    effort_minutes: int = 15
    required: bool = False
    eligible: bool = True
    ineligible_reason: str = ""
    equivalence_key: str | None = None
    teacher_ids: tuple[int, ...] = ()
    format: str = ""
    failed_before: bool = False


@dataclass(frozen=True)
class Scored:
    candidate_id: str
    priority: str
    required: bool
    effort_minutes: int
    teacher_ids: tuple[int, ...]
    format: str
    score: float
    components: dict[str, float]
    unknown: tuple[str, ...]
    rule_version: str = RULE_VERSION

    def to_dict(self) -> dict[str, Any]:
        return {
            "candidate_id": self.candidate_id,
            "priority": self.priority,
            "required": self.required,
            "effort_minutes": self.effort_minutes,
            "teacher_ids": list(self.teacher_ids),
            "format": self.format,
            "score": round(self.score, 6),
            "components": {k: round(v, 6) for k, v in sorted(self.components.items())},
            "unknown": list(self.unknown),
            "rule_version": self.rule_version,
        }


@dataclass(frozen=True)
class Excluded:
    candidate_id: str
    reason: str


@dataclass(frozen=True)
class Plan:
    next_action: Scored | None
    alternatives: tuple[Scored, ...]
    week: tuple[Scored, ...]
    deferred: tuple[Scored, ...]
    excluded: tuple[Excluded, ...]
    conflicts: tuple[str, ...]
    catalogue_gap: bool
    rule_version: str = RULE_VERSION

    def to_dict(self) -> dict[str, Any]:
        return {
            "next_action": self.next_action.to_dict() if self.next_action else None,
            "alternatives": [c.to_dict() for c in self.alternatives],
            "week": [c.to_dict() for c in self.week],
            "deferred": [c.to_dict() for c in self.deferred],
            "excluded": [{"candidate_id": e.candidate_id, "reason": e.reason} for e in self.excluded],
            "conflicts": list(self.conflicts),
            "catalogue_gap": self.catalogue_gap,
            "rule_version": self.rule_version,
        }


def score_candidate(c: Candidate) -> Scored:
    """The pilot score: known features weighted, weights renormalised over what is known."""
    known: dict[str, float] = {}
    for name, value in c.features.items():
        if name not in WEIGHTS:
            raise ValueError(f"unknown feature {name!r}")
        if value is None:
            continue
        if not 0.0 <= float(value) <= 1.0:
            raise ValueError(f"feature {name!r} must be between 0 and 1, got {value}")
        known[name] = float(value)
    unknown = tuple(sorted(n for n in WEIGHTS if n not in known))
    total = sum(WEIGHTS[n] for n in known)
    components = {n: (WEIGHTS[n] / total) * v for n, v in known.items()} if total else {}
    return Scored(
        candidate_id=c.candidate_id,
        priority=c.priority,
        required=c.required,
        effort_minutes=c.effort_minutes,
        teacher_ids=tuple(sorted(set(c.teacher_ids))),
        format=c.format,
        score=sum(components.values()),
        components=components,
        unknown=unknown,
    )


def _priority_index(priority: str) -> int:
    if priority not in PRIORITIES:
        raise ValueError(f"unknown priority {priority!r}")
    return PRIORITIES.index(priority)


def _merge_equivalents(candidates: Sequence[Candidate]) -> list[Candidate]:
    """Equivalent versions collapse to one item that keeps every teacher's attribution (§6.5)."""
    groups: dict[str, list[Candidate]] = {}
    for c in candidates:
        groups.setdefault(c.equivalence_key or f"id:{c.candidate_id}", []).append(c)
    merged: list[Candidate] = []
    for members in groups.values():
        best = min(members, key=lambda m: (_priority_index(m.priority), -score_candidate(m).score,
                                           m.effort_minutes, m.candidate_id))
        top = min(members, key=lambda m: _priority_index(m.priority))
        merged.append(replace(
            best,
            priority=top.priority,
            required=any(m.required for m in members),
            teacher_ids=tuple(sorted({t for m in members for t in m.teacher_ids})),
        ))
    return merged


def build_plan(candidates: Iterable[Candidate], budget_minutes: int = DEFAULT_WEEKLY_MINUTES,
               max_alternatives: int = MAX_ALTERNATIVES) -> Plan:
    """One next action, up to two alternatives and a finite week; required work is never dropped."""
    items = list(candidates)
    excluded = tuple(sorted((Excluded(c.candidate_id, c.ineligible_reason or "not eligible")
                             for c in items if not c.eligible), key=lambda e: e.candidate_id))
    eligible = _merge_equivalents([c for c in items if c.eligible])
    formats = {c.format for c in eligible if c.format}

    def order(c: Candidate) -> tuple[int, int, float, int, str]:
        # A failed explanation gives way when another format is on offer (§6.5).
        repeat = 1 if c.failed_before and formats - {c.format} else 0
        return (_priority_index(c.priority), repeat, -score_candidate(c).score, c.effort_minutes, c.candidate_id)

    ordered = [score_candidate(c) for c in sorted(eligible, key=order)]
    required_minutes = sum(c.effort_minutes for c in ordered if c.required)
    used = required_minutes
    in_week = {c.candidate_id for c in ordered if c.required}
    deferred: list[Scored] = []
    for item in ordered:
        if item.required:
            continue
        if used + item.effort_minutes <= budget_minutes:
            in_week.add(item.candidate_id)
            used += item.effort_minutes
        else:
            deferred.append(item)
    conflicts: tuple[str, ...] = ()
    if required_minutes > budget_minutes:
        conflicts = (f"required work exceeds the learner's weekly time: {required_minutes} of {budget_minutes} minutes",)
    return Plan(
        next_action=ordered[0] if ordered else None,
        alternatives=tuple(ordered[1:1 + max_alternatives]),
        week=tuple(c for c in ordered if c.candidate_id in in_week),
        deferred=tuple(deferred),
        excluded=excluded,
        conflicts=conflicts,
        catalogue_gap=not ordered,
    )


@dataclass(frozen=True)
class Episode:
    """One study episode ending in a comparable independent check (§7)."""

    format: str
    gain: float
    typical_gain: float
    on: date
    delayed: bool = False
    independent: bool = True
    assisted: bool = False
    sequence: tuple[str, ...] | None = None


@dataclass(frozen=True)
class FormatEvidence:
    format: str
    n: int
    dates: int
    immediate: float
    delayed: float
    adjustment: float
    status: str

    def to_dict(self) -> dict[str, Any]:
        return {
            "format": self.format, "n": self.n, "dates": self.dates, "immediate": round(self.immediate, 6),
            "delayed": round(self.delayed, 6), "adjustment": round(self.adjustment, 6), "status": self.status,
        }


def _counts_for_format(e: Episode) -> bool:
    if not e.independent or e.assisted:
        return False
    # Several formats before one check credit the sequence only, never each format (§7).
    return e.sequence is None or len(set(e.sequence)) <= 1


def _weighted_mean(pairs: list[tuple[float, float]]) -> float:
    total = sum(w for w, _ in pairs)
    return sum(w * v for w, v in pairs) / total if total else 0.0


def format_evidence(episodes: Iterable[Episode], today: date) -> dict[str, FormatEvidence]:
    """Per format, the bounded, shrunk difference from the learner's typical comparable gain."""
    by_format: dict[str, list[Episode]] = {}
    for e in episodes:
        by_format.setdefault(e.format, [])
        if _counts_for_format(e):
            by_format[e.format].append(e)
    out: dict[str, FormatEvidence] = {}
    for fmt, eps in sorted(by_format.items()):
        weighted = [(0.5 ** (max((today - e.on).days, 0) / HALF_LIFE_DAYS), e) for e in eps]
        immediate = _weighted_mean([(w, e.gain - e.typical_gain) for w, e in weighted if not e.delayed])
        delayed = _weighted_mean([(w, e.gain - e.typical_gain) for w, e in weighted if e.delayed])
        dates = len({e.on for e in eps})
        if len(eps) < MIN_EPISODES or dates < MIN_DATES:
            out[fmt] = FormatEvidence(fmt, len(eps), dates, immediate, delayed, 0.0, "insufficient")
            continue
        observed = delayed if any(e.delayed for e in eps) else IMMEDIATE_DISCOUNT * immediate
        n_eff = sum(w for w, _ in weighted)
        adjustment = max(-MAX_ADJUSTMENT, min(MAX_ADJUSTMENT, n_eff / (n_eff + SHRINK_K) * observed))
        out[fmt] = FormatEvidence(fmt, len(eps), dates, immediate, delayed, adjustment, "adjusted")
    return out


def format_feature(adjustment: float) -> float:
    """The 0–1 format-benefit feature: neutral at 0.5."""
    return max(0.0, min(1.0, 0.5 + 2.0 * adjustment))


def next_step(score: float | None, *, marking_pending: bool = False, stalled_cycles: int = 0,
              has_teacher: bool = True, no_device: bool = False, prerequisite_missing: bool = False,
              high_effort: bool = False, timed_score: float | None = None, practical_missing: bool = False,
              secure_fresh: bool = False, secure_delayed: bool = False) -> str:
    """The §6 decision table. Missing evidence is never read as a gap."""
    if marking_pending:
        return "wait_for_marking"
    if stalled_cycles >= 2:
        return "teacher_review" if has_teacher else "approved_support_and_diagnostic"
    if score is None:
        return "offline_alternative" if no_device else "diagnostic"
    if score < 0.5:
        if prerequisite_missing:
            return "repair_prerequisite"
        if high_effort:
            return "switch_explanation_and_teacher_review"
        return "targeted_practice"
    if practical_missing:
        return "practical_demonstration"
    if timed_score is not None and timed_score < 0.6:
        return "timed_section_and_pacing"
    if secure_fresh and secure_delayed:
        return "advance"
    return "consolidate"


def _candidate_from(raw: Mapping[str, Any]) -> Candidate:
    return Candidate(
        candidate_id=str(raw["candidate_id"]),
        priority=str(raw.get("priority", "exam_gap")),
        features=dict(raw.get("features") or {}),
        effort_minutes=int(raw.get("effort_minutes", 15)),
        required=bool(raw.get("required", False)),
        eligible=bool(raw.get("eligible", True)),
        ineligible_reason=str(raw.get("ineligible_reason", "")),
        equivalence_key=raw.get("equivalence_key"),
        teacher_ids=tuple(int(t) for t in raw.get("teacher_ids") or ()),
        format=str(raw.get("format", "")),
        failed_before=bool(raw.get("failed_before", False)),
    )


def _episode_from(raw: Mapping[str, Any]) -> Episode:
    seq = raw.get("sequence")
    return Episode(
        format=str(raw["format"]), gain=float(raw["gain"]), typical_gain=float(raw.get("typical_gain", 0.0)),
        on=date.fromisoformat(str(raw["on"])), delayed=bool(raw.get("delayed", False)),
        independent=bool(raw.get("independent", True)), assisted=bool(raw.get("assisted", False)),
        sequence=tuple(seq) if seq else None,
    )


def handle_rank_payload(body: Mapping[str, Any]) -> tuple[int, dict[str, Any]]:
    """POST /v1/study/rank: candidates (+ optional episodes) in, a plan with its reasons out."""
    try:
        today = date.fromisoformat(str(body.get("today") or date.today().isoformat()))
        evidence = format_evidence((_episode_from(e) for e in body.get("episodes") or ()), today=today)
        candidates = []
        for raw in body.get("candidates") or ():
            c = _candidate_from(raw)
            fmt = evidence.get(c.format)
            if fmt is not None and "format_benefit" not in c.features:
                c = replace(c, features={**c.features, "format_benefit": format_feature(fmt.adjustment)})
            candidates.append(c)
        plan = build_plan(candidates, budget_minutes=int(body.get("budget_minutes") or DEFAULT_WEEKLY_MINUTES))
    except (KeyError, TypeError, ValueError) as exc:
        return 400, {"error": "bad_request", "detail": str(exc)}
    out = plan.to_dict()
    out["format_evidence"] = {k: v.to_dict() for k, v in evidence.items()}
    return 200, out
