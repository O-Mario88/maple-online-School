"""Privacy-conscious Reading, Video, Live Attendance, and Study Squad Analytics (Parts C–G).

Guarantees:
- Multi-device overlapping sessions are merged via interval union (no double-counted time).
- Background tabs, minimized apps, and idle periods above the inactivity threshold are excluded.
- Fast scrolling to the final page or seeking to the end of a video NEVER grants false completion.
- Rewatching the same video segment counts as revision engagement, NOT unique coverage.
- Recording catch-up is tracked separately from live class attendance.
- Study Squad message counts never inflate mastery; parents receive only aggregated summaries.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Iterable, Sequence


def merge_intervals(intervals: Iterable[tuple[float, float]]) -> list[tuple[float, float]]:
    """Return sorted disjoint intervals so overlapping segments/devices are counted once."""
    clean = sorted((a, b) for a, b in intervals if b > a)
    if not clean:
        return []
    merged: list[tuple[float, float]] = [clean[0]]
    for start, end in clean[1:]:
        prev_s, prev_e = merged[-1]
        if start <= prev_e:
            merged[-1] = (prev_s, max(prev_e, end))
        else:
            merged.append((start, end))
    return merged


def total_interval_span(intervals: Iterable[tuple[float, float]]) -> float:
    return sum(end - start for start, end in merge_intervals(intervals))


# --- PART C: Reading & Digital Resource Analytics ---


@dataclass(frozen=True)
class ReadingHeartbeat:
    event_id: str
    resource_id: str
    learner_id: str
    subject_key: str
    topic_id: str
    device_id: str
    start_sec: float  # epoch seconds
    end_sec: float
    sections_visited: tuple[int, ...]
    total_sections: int
    app_active: bool = True
    tab_visible: bool = True
    idle_seconds: float = 0.0
    offline_synced: bool = False
    assigned_by_teacher: bool = False


@dataclass(frozen=True)
class ReadingSummary:
    resource_id: str
    subject_key: str
    topic_id: str
    sessions: int
    estimated_active_minutes: float
    distinct_sections_visited: int
    total_sections: int
    coverage_pct: float
    status: str  # opened | started | in_progress | completed | revisited
    mastery_awarded: bool  # ALWAYS False (§7 & §94)


def analyze_reading(
    heartbeats: Sequence[ReadingHeartbeat],
    max_idle_seconds: float = 420.0,  # 7 min generous reading inactivity threshold (§8)
    min_minutes_per_section_for_completion: float = 0.35,
) -> list[ReadingSummary]:
    """Reconcile reading heartbeats across devices/modules without inflating time or fake completions."""
    seen_events: set[str] = set()
    by_resource: dict[str, list[ReadingHeartbeat]] = {}
    for hb in heartbeats:
        if hb.event_id in seen_events:
            continue
        seen_events.add(hb.event_id)
        by_resource.setdefault(hb.resource_id, []).append(hb)

    summaries: list[ReadingSummary] = []
    for res_id, items in by_resource.items():
        first = items[0]
        valid_intervals: list[tuple[float, float]] = []
        sections: set[int] = set()
        total_sec_count = max(1, max(i.total_sections for i in items))

        for hb in items:
            for s in hb.sections_visited:
                if 1 <= s <= total_sec_count:
                    sections.add(s)
            if not hb.app_active or not hb.tab_visible:
                continue
            if hb.idle_seconds > max_idle_seconds:
                continue
            if hb.end_sec > hb.start_sec:
                valid_intervals.append((hb.start_sec, hb.end_sec))

        active_seconds = total_interval_span(valid_intervals)
        active_minutes = round(active_seconds / 60.0, 1)
        coverage = round((len(sections) / total_sec_count) * 100.0, 1)

        # §7 & §94: Fast scrolling to the last page (low section coverage OR implausibly brief duration)
        # MUST NOT mark the book as completed.
        min_expected_minutes = max(1.0, len(sections) * min_minutes_per_section_for_completion)
        completed = coverage >= 80.0 and active_minutes >= min_expected_minutes

        if completed:
            status = "revisited" if len(valid_intervals) > total_sec_count else "completed"
        elif coverage >= 15.0 and active_minutes >= 1.0:
            status = "in_progress"
        elif len(sections) > 0 or active_minutes > 0:
            status = "started"
        else:
            status = "opened"

        summaries.append(
            ReadingSummary(
                resource_id=res_id,
                subject_key=first.subject_key,
                topic_id=first.topic_id,
                sessions=len(merge_intervals(valid_intervals)),
                estimated_active_minutes=active_minutes,
                distinct_sections_visited=len(sections),
                total_sections=total_sec_count,
                coverage_pct=coverage,
                status=status,
                mastery_awarded=False,
            )
        )
    return summaries


# --- PART D: Video Learning Analytics ---


@dataclass(frozen=True)
class VideoSegmentEvent:
    event_id: str
    video_id: str
    learner_id: str
    subject_key: str
    topic_id: str
    video_duration_sec: float
    segment_start_sec: float
    segment_end_sec: float
    elapsed_watch_sec: float
    playback_rate: float = 1.0
    offline_synced: bool = False


@dataclass(frozen=True)
class VideoSummary:
    video_id: str
    subject_key: str
    topic_id: str
    duration_minutes: float
    unique_covered_minutes: float
    actual_viewing_minutes: float
    revision_minutes: float
    unique_coverage_pct: float
    completed: bool
    mastery_awarded: bool  # ALWAYS False (§10 & §95)


def analyze_videos(
    events: Sequence[VideoSegmentEvent],
    completion_threshold_pct: float = 80.0,
) -> list[VideoSummary]:
    """Measure unique video segment coverage separately from actual viewing time & revision."""
    seen: set[str] = set()
    by_video: dict[str, list[VideoSegmentEvent]] = {}
    for ev in events:
        if ev.event_id in seen:
            continue
        seen.add(ev.event_id)
        by_video.setdefault(ev.video_id, []).append(ev)

    out: list[VideoSummary] = []
    for vid, items in by_video.items():
        first = items[0]
        dur = max(1.0, max(i.video_duration_sec for i in items))
        segments: list[tuple[float, float]] = []
        raw_segment_span = 0.0
        actual_elapsed = 0.0

        for ev in items:
            s = max(0.0, min(dur, ev.segment_start_sec))
            e = max(0.0, min(dur, ev.segment_end_sec))
            # Reject impossible instant seeks (segment covered far faster than allowed playback speed).
            rate = max(0.25, min(3.0, ev.playback_rate))
            max_plausible_span = ev.elapsed_watch_sec * rate + 2.0
            if e > s and (e - s) <= max_plausible_span and ev.elapsed_watch_sec > 0:
                segments.append((s, e))
                raw_segment_span += e - s
                actual_elapsed += ev.elapsed_watch_sec

        unique_sec = total_interval_span(segments)
        revision_sec = max(0.0, raw_segment_span - unique_sec)
        coverage_pct = round(min(100.0, (unique_sec / dur) * 100.0), 1)
        out.append(
            VideoSummary(
                video_id=vid,
                subject_key=first.subject_key,
                topic_id=first.topic_id,
                duration_minutes=round(dur / 60.0, 1),
                unique_covered_minutes=round(unique_sec / 60.0, 1),
                actual_viewing_minutes=round(actual_elapsed / 60.0, 1),
                revision_minutes=round(revision_sec / 60.0, 1),
                unique_coverage_pct=coverage_pct,
                completed=coverage_pct >= completion_threshold_pct,
                mastery_awarded=False,
            )
        )
    return out


# --- PART E: Live Class Attendance & Connectivity-Aware Catch-up ---


@dataclass(frozen=True)
class LiveSessionRecord:
    session_id: str
    learner_id: str
    subject_key: str
    scheduled_minutes: float
    intervals_sec: tuple[tuple[float, float], ...]  # join/leave intervals (reconnections reconciled)
    registered: bool = True
    cancelled: bool = False
    excused: bool = False
    connectivity_interrupted: bool = False
    late_minutes: float = 0.0
    recording_watched: bool = False
    alternative_activity_done: bool = False


@dataclass(frozen=True)
class AttendanceSummary:
    eligible_classes: int
    attended_full: int
    partially_attended: int
    excused_absences: int
    connectivity_interrupted: int
    absent: int
    recording_catchup_count: int
    attendance_rate_pct: float | None
    statuses: dict[str, str]


def analyze_attendance(
    records: Sequence[LiveSessionRecord],
    full_attendance_pct: float = 70.0,
    partial_attendance_pct: float = 20.0,
    late_grace_minutes: float = 10.0,
) -> AttendanceSummary:
    """Reconcile join/leave intervals, exclude cancelled/unregistered classes, separate catch-up (§13–16)."""
    eligible = 0
    full = 0
    partial = 0
    excused = 0
    interrupted = 0
    absent = 0
    catchup = 0
    statuses: dict[str, str] = {}

    for rec in records:
        if rec.cancelled:
            statuses[rec.session_id] = "cancelled"
            continue
        if not rec.registered:
            continue
        eligible += 1
        attended_min = total_interval_span(rec.intervals_sec) / 60.0
        ratio_pct = (attended_min / max(1.0, rec.scheduled_minutes)) * 100.0

        if rec.excused:
            excused += 1
            statuses[rec.session_id] = "excused_absence"
            if rec.recording_watched or rec.alternative_activity_done:
                catchup += 1
            continue

        if ratio_pct >= full_attendance_pct:
            full += 1
            statuses[rec.session_id] = "late" if rec.late_minutes > late_grace_minutes else "present"
        elif rec.connectivity_interrupted and (ratio_pct >= partial_attendance_pct or rec.recording_watched):
            interrupted += 1
            statuses[rec.session_id] = "connectivity_interrupted"
            if rec.recording_watched or rec.alternative_activity_done:
                catchup += 1
        elif ratio_pct >= partial_attendance_pct:
            partial += 1
            statuses[rec.session_id] = "partially_attended"
            if rec.recording_watched or rec.alternative_activity_done:
                catchup += 1
        else:
            absent += 1
            # §16: Recording watched is alternative learning completion, NOT live attendance.
            statuses[rec.session_id] = "recording_watched" if rec.recording_watched else "absent"
            if rec.recording_watched or rec.alternative_activity_done:
                catchup += 1

    denom = max(0, eligible - excused)
    rate = round((full / denom) * 100.0, 1) if denom > 0 else None
    return AttendanceSummary(
        eligible_classes=eligible,
        attended_full=full,
        partially_attended=partial,
        excused_absences=excused,
        connectivity_interrupted=interrupted,
        absent=absent,
        recording_catchup_count=catchup,
        attendance_rate_pct=rate,
        statuses=statuses,
    )


# --- PART F: Study Squad Collaborative Learning Analytics ---


@dataclass(frozen=True)
class StudySquadContribution:
    event_id: str
    squad_id: str
    learner_id: str
    subject_key: str
    topic_id: str
    kind: str  # chat_message | academic_question | reasoned_answer | worked_solution | group_task | teacher_verified_rubric
    content_hash: str
    teacher_verified: bool = False
    is_meaningful: bool = False


@dataclass(frozen=True)
class StudySquadSummary:
    total_messages: int
    meaningful_contributions: int
    teacher_verified_tasks: int
    duplicate_or_spam_filtered: int
    mastery_awarded_from_chat: bool  # ALWAYS False (§18 & §97)
    parent_safe_summary: str


def analyze_study_squad(
    contributions: Sequence[StudySquadContribution],
) -> StudySquadSummary:
    """Separate ordinary chat from meaningful academic contributions; suppress duplicates/spam (§18–22)."""
    seen_events: set[str] = set()
    seen_hashes: set[str] = set()
    total_msgs = 0
    meaningful = 0
    verified = 0
    filtered = 0

    meaningful_kinds = {"academic_question", "reasoned_answer", "worked_solution", "group_task", "teacher_verified_rubric"}
    for c in contributions:
        if c.event_id in seen_events:
            filtered += 1
            continue
        seen_events.add(c.event_id)
        if c.content_hash and c.content_hash in seen_hashes:
            filtered += 1
            continue
        if c.content_hash:
            seen_hashes.add(c.content_hash)

        total_msgs += 1
        if c.teacher_verified:
            verified += 1
            meaningful += 1
        elif c.kind in meaningful_kinds or c.is_meaningful:
            meaningful += 1

    # §21: Parent-safe summary NEVER exposes raw conversation text or peer learner identities.
    summary_text = (
        f"{meaningful} meaningful academic contribution{'s' if meaningful != 1 else ''} recorded"
        + (f" ({verified} teacher-verified collaborative task{'s' if verified != 1 else ''})" if verified > 0 else "")
        + "."
    )
    return StudySquadSummary(
        total_messages=total_msgs,
        meaningful_contributions=meaningful,
        teacher_verified_tasks=verified,
        duplicate_or_spam_filtered=filtered,
        mastery_awarded_from_chat=False,
        parent_safe_summary=summary_text,
    )


# --- PART 11.3 & 15.2: Cross-Device Deduplicated Active Time & Optional Engagement Index ---


@dataclass(frozen=True)
class ActiveStudyTimeSummary:
    estimated_reading_minutes: float
    actual_video_minutes: float
    verified_live_minutes: float
    active_assessment_minutes: float
    collaborative_minutes: float
    deduplicated_total_minutes: float
    overlap_removed_minutes: float
    note: str = "Estimated active Maple learning time only; overlapping multi-device sessions are deduplicated."


def reconcile_cross_device_active_time(
    reading_intervals: Sequence[tuple[float, float]] = (),
    video_intervals: Sequence[tuple[float, float]] = (),
    live_intervals: Sequence[tuple[float, float]] = (),
    assessment_intervals: Sequence[tuple[float, float]] = (),
    collaborative_intervals: Sequence[tuple[float, float]] = (),
) -> ActiveStudyTimeSummary:
    """Deduplicate overlapping multi-device study intervals across books, videos, classes & tasks (§11.3, RES-08)."""
    r_sec = total_interval_span(reading_intervals)
    v_sec = total_interval_span(video_intervals)
    l_sec = total_interval_span(live_intervals)
    a_sec = total_interval_span(assessment_intervals)
    c_sec = total_interval_span(collaborative_intervals)
    raw_sum = r_sec + v_sec + l_sec + a_sec + c_sec

    all_intervals = [
        *reading_intervals,
        *video_intervals,
        *live_intervals,
        *assessment_intervals,
        *collaborative_intervals,
    ]
    dedup_sec = total_interval_span(all_intervals)
    overlap_sec = max(0.0, raw_sum - dedup_sec)
    return ActiveStudyTimeSummary(
        estimated_reading_minutes=round(r_sec / 60.0, 1),
        actual_video_minutes=round(v_sec / 60.0, 1),
        verified_live_minutes=round(l_sec / 60.0, 1),
        active_assessment_minutes=round(a_sec / 60.0, 1),
        collaborative_minutes=round(c_sec / 60.0, 1),
        deduplicated_total_minutes=round(dedup_sec / 60.0, 1),
        overlap_removed_minutes=round(overlap_sec / 60.0, 1),
    )


@dataclass(frozen=True)
class EngagementIndexResult:
    index_pct: float | None
    applicable_components: tuple[str, ...]
    not_applicable_components: tuple[str, ...]
    component_scores: dict[str, float | None]
    mastery_included: bool  # ALWAYS False (§15.2)
    note: str


def calculate_engagement_index(
    reading_pct: float | None = None,
    video_pct: float | None = None,
    live_class_pct: float | None = None,
    study_squad_pct: float | None = None,
    plan_consistency_pct: float | None = None,
    active_minutes: float | None = None,
    target_minutes: float = 300.0,
) -> EngagementIndexResult:
    """Optional configurable Learning Engagement Index (§15.2): 20/20/20/15/15/10.

    - Independent learners without live classes or Study Squads are NOT penalized (marked not_applicable).
    - Active study time is capped at 100% of the reasonable target so excessive hours never inflate the score.
    - Strictly isolated from Academic Mastery.
    """
    time_pct: float | None = None
    if active_minutes is not None and target_minutes > 0:
        time_pct = min(100.0, max(0.0, (active_minutes / target_minutes) * 100.0))

    raw = {
        "reading_and_notes": (reading_pct, 0.20),
        "video_learning": (video_pct, 0.20),
        "live_class": (live_class_pct, 0.20),
        "study_squad": (study_squad_pct, 0.15),
        "plan_consistency": (plan_consistency_pct, 0.15),
        "active_study_time": (time_pct, 0.10),
    }
    applicable: list[str] = []
    not_applicable: list[str] = []
    scores: dict[str, float | None] = {}
    weight_sum = 0.0
    weighted_val = 0.0

    for key, (val, w) in raw.items():
        if val is None:
            not_applicable.append(key)
            scores[key] = None
        else:
            clamped = min(100.0, max(0.0, float(val)))
            applicable.append(key)
            scores[key] = round(clamped, 1)
            weight_sum += w
            weighted_val += clamped * w

    index_pct = round(weighted_val / weight_sum, 1) if weight_sum > 0 else None
    return EngagementIndexResult(
        index_pct=index_pct,
        applicable_components=tuple(applicable),
        not_applicable_components=tuple(not_applicable),
        component_scores=scores,
        mastery_included=False,
        note="Summarizes observed Maple participation only; never alters academic mastery and never rewards excessive study hours.",
    )

