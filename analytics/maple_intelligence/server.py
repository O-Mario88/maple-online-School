"""HTTP JSON server exposing Maple's Python Academic Intelligence Engine to Go.

Strictly analytical (no operational auth or direct operational database writes):
- GET  /health
- POST /v1/mastery/evaluate
- POST /v1/mastery/events
- POST /v1/mastery/policy/validate
- POST /v1/study/rank (deterministic study-plan ranking, study_plan.py)
- POST /v1/learning/independence (independence measures from assessed activity work, independence.py)
- POST /v1/squads/groups (suggested study squads from assessed work, squad_groups.py)
"""

from __future__ import annotations

import json
import os
from http import HTTPStatus
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from typing import Any

from .collaborative import (
    CohortLearnerRecord,
    aggregate_institution_intelligence,
    build_parent_weekly_report,
    classify_effort_vs_mastery,
    evaluate_intervention_outcome,
)
from .contracts import (
    AcademicEvent,
    AssignmentEvidence,
    EngagementSignal,
    ExerciseEvidence,
    MasteryEvidencePlan,
    MasteryPolicy,
    PastPaperEvidence,
    PracticalCompetencyEvidence,
    SkillNode,
    to_dict,
)
from .engagement import (
    LiveSessionRecord,
    ReadingHeartbeat,
    StudySquadContribution,
    VideoSegmentEvent,
    analyze_attendance,
    analyze_reading,
    analyze_study_squad,
    analyze_videos,
    calculate_engagement_index,
    reconcile_cross_device_active_time,
)
from .events import MasteryEventProcessor
from .mastery_engine import evaluate_learner_intelligence
from .growth import handle_engagement_payload
from .independence import handle_independence_payload
from .regions import handle_regions_payload
from .retention import handle_retention_payload
from .squad_groups import handle_groups_payload
from .study_plan import handle_rank_payload


def _parse_policy(raw: dict[str, Any] | None) -> MasteryPolicy:
    if not raw:
        return MasteryPolicy()
    allowed = {k: raw[k] for k in MasteryPolicy.__dataclass_fields__ if k in raw}
    return MasteryPolicy(**allowed)


def _parse_skill(raw: dict[str, Any]) -> SkillNode:
    plan_raw = raw.get("evidence_plan")
    plan = (
        MasteryEvidencePlan(
            skill_id=str(plan_raw.get("skill_id", raw["skill_id"])),
            required_assignments=int(plan_raw.get("required_assignments", 0)),
            published_assignments=int(plan_raw.get("published_assignments", plan_raw.get("required_assignments", 0))),
            required_exercises=int(plan_raw.get("required_exercises", 0)),
            published_exercises=int(plan_raw.get("published_exercises", plan_raw.get("required_exercises", 0))),
            required_past_papers=int(plan_raw.get("required_past_papers", 0)),
            published_past_papers=int(plan_raw.get("published_past_papers", plan_raw.get("required_past_papers", 0))),
            requires_practical=bool(plan_raw.get("requires_practical", False)),
            requires_project=bool(plan_raw.get("requires_project", False)),
            requires_integration=bool(plan_raw.get("requires_integration", False)),
            required_outcome_ids=tuple(plan_raw.get("required_outcome_ids", ())),
            policy_version=int(plan_raw.get("policy_version", 1)),
        )
        if isinstance(plan_raw, dict)
        else None
    )
    return SkillNode(
        skill_id=str(raw["skill_id"]),
        curriculum_id=str(raw.get("curriculum_id", "uganda-ncdc")),
        curriculum_version=str(raw.get("curriculum_version", "2020-revised")),
        academic_class=str(raw.get("academic_class", "")),
        subject_key=str(raw["subject_key"]),
        subject_name=str(raw.get("subject_name", raw["subject_key"])),
        term=str(raw.get("term", "Term 1")),
        topic_id=str(raw.get("topic_id", "")),
        topic_name=str(raw.get("topic_name", "")),
        subtopic=str(raw.get("subtopic", "")),
        title=str(raw["title"]),
        description=str(raw.get("description", "")),
        learning_outcome_ids=tuple(raw.get("learning_outcome_ids", ())),
        source_reference=str(raw.get("source_reference", "")),
        maple_authored=bool(raw.get("maple_authored", False)),
        prerequisite_skill_ids=tuple(raw.get("prerequisite_skill_ids", ())),
        evidence_plan=plan,
    )


def handle_evaluate_payload(body: dict[str, Any]) -> tuple[int, dict[str, Any]]:
    policy = _parse_policy(body.get("policy"))
    errs = policy.validate()
    if errs:
        return HTTPStatus.BAD_REQUEST, {"error": "invalid_policy", "details": errs}

    learner_id = str(body.get("learner_id", "")).strip()
    if not learner_id:
        return HTTPStatus.BAD_REQUEST, {"error": "missing_learner_id"}

    skills = [_parse_skill(s) for s in body.get("skills", [])]
    assignments = [
        AssignmentEvidence(
            assignment_id=str(a["assignment_id"]),
            learner_id=str(a.get("learner_id", learner_id)),
            skill_id=str(a["skill_id"]),
            subject_key=str(a.get("subject_key", "")),
            topic_id=str(a.get("topic_id", "")),
            status=str(a.get("status", "submitted")),
            marks_obtained=a.get("marks_obtained"),
            max_marks=a.get("max_marks"),
            attempt_number=int(a.get("attempt_number", 1)),
            revision=int(a.get("revision", 1)),
            is_required=bool(a.get("is_required", True)),
            is_independent=bool(a.get("is_independent", True)),
            answers_revealed_before_attempt=bool(a.get("answers_revealed_before_attempt", False)),
            validly_marked=bool(a.get("validly_marked", False)),
            assessed_at=a.get("assessed_at"),
            outcome_ids=tuple(a.get("outcome_ids", ())),
            teacher_feedback=str(a.get("teacher_feedback", "")),
        )
        for a in body.get("assignments", [])
    ]
    exercises = [
        ExerciseEvidence(
            exercise_id=str(e["exercise_id"]),
            learner_id=str(e.get("learner_id", learner_id)),
            skill_id=str(e["skill_id"]),
            subject_key=str(e.get("subject_key", "")),
            topic_id=str(e.get("topic_id", "")),
            questions_presented=int(e.get("questions_presented", 0)),
            questions_answered=int(e.get("questions_answered", 0)),
            correct_responses=int(e.get("correct_responses", 0)),
            partial_credit_score=float(e.get("partial_credit_score", 0.0)),
            max_score=e.get("max_score"),
            attempt_number=int(e.get("attempt_number", 1)),
            revision=int(e.get("revision", 1)),
            is_required=bool(e.get("is_required", True)),
            is_independent=bool(e.get("is_independent", True)),
            answers_revealed_before_attempt=bool(e.get("answers_revealed_before_attempt", False)),
            completed=bool(e.get("completed", True)),
            invalidated=bool(e.get("invalidated", False)),
            completed_at=e.get("completed_at"),
            outcome_ids=tuple(e.get("outcome_ids", ())),
            missed_concepts=tuple(e.get("missed_concepts", ())),
        )
        for e in body.get("exercises", [])
    ]
    past_papers = [
        PastPaperEvidence(
            paper_id=str(p["paper_id"]),
            learner_id=str(p.get("learner_id", learner_id)),
            skill_id=str(p["skill_id"]),
            subject_key=str(p.get("subject_key", "")),
            topic_id=str(p.get("topic_id", "")),
            marks_obtained=float(p.get("marks_obtained", 0)),
            max_marks=float(p.get("max_marks", 0)),
            topic_marks_obtained=p.get("topic_marks_obtained"),
            topic_max_marks=p.get("topic_max_marks"),
            is_full_paper=bool(p.get("is_full_paper", True)),
            paper_source=str(p.get("paper_source", "authentic_national")),
            exam_authority=str(p.get("exam_authority", "UNEB")),
            exam_year=p.get("exam_year"),
            attempt_number=int(p.get("attempt_number", 1)),
            revision=int(p.get("revision", 1)),
            is_required=bool(p.get("is_required", True)),
            is_independent=bool(p.get("is_independent", True)),
            validly_marked=bool(p.get("validly_marked", True)),
            completed=bool(p.get("completed", True)),
            invalidated=bool(p.get("invalidated", False)),
            completed_at=p.get("completed_at"),
            outcome_ids=tuple(p.get("outcome_ids", ())),
        )
        for p in body.get("past_papers", [])
    ]
    practicals = [
        PracticalCompetencyEvidence(
            evidence_id=str(r["evidence_id"]),
            learner_id=str(r.get("learner_id", learner_id)),
            skill_id=str(r["skill_id"]),
            subject_key=str(r.get("subject_key", "")),
            topic_id=str(r.get("topic_id", "")),
            kind=str(r.get("kind", "practical")),
            teacher_verified=bool(r.get("teacher_verified", False)),
            demonstrated=bool(r.get("demonstrated", False)),
            individual_contribution_verified=bool(r.get("individual_contribution_verified", True)),
            linked_assignment_id=r.get("linked_assignment_id"),
            assessed_at=r.get("assessed_at"),
            feedback=str(r.get("feedback", "")),
            outcome_id=str(r.get("outcome_id", "")),
            level=str(r.get("level", "")),
        )
        for r in body.get("practicals", [])
    ]
    eng_raw = body.get("engagement") or {}
    engagement = EngagementSignal(
        active_study_days=int(eng_raw.get("active_study_days", 0)),
        learning_sessions=int(eng_raw.get("learning_sessions", 0)),
        study_minutes=int(eng_raw.get("study_minutes", 0)),
        videos_watched=int(eng_raw.get("videos_watched", 0)),
        books_opened=int(eng_raw.get("books_opened", 0)),
        pages_read=int(eng_raw.get("pages_read", 0)),
        lessons_attended=int(eng_raw.get("lessons_attended", 0)),
        resources_downloaded=int(eng_raw.get("resources_downloaded", 0)),
        topics_explored=int(eng_raw.get("topics_explored", 0)),
        total_topics=int(eng_raw.get("total_topics", 0)),
    )
    prior = {str(k): float(v) for k, v in (body.get("prior_mastery_by_skill") or {}).items()}
    result = evaluate_learner_intelligence(
        learner_id=learner_id,
        skills=skills,
        assignments=assignments,
        exercises=exercises,
        past_papers=past_papers,
        practicals=practicals,
        engagement=engagement,
        policy=policy,
        prior_mastery_by_skill=prior,
    )
    return HTTPStatus.OK, result


def make_handler(processor: MasteryEventProcessor):
    class IntelligenceHandler(BaseHTTPRequestHandler):
        def log_message(self, format: str, *args: Any) -> None:  # noqa: A002
            return

        def _send(self, code: int, payload: dict[str, Any]) -> None:
            encoded = json.dumps(payload).encode("utf-8")
            self.send_response(code)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(encoded)))
            self.end_headers()
            self.wfile.write(encoded)

        def _read_json(self) -> dict[str, Any] | None:
            try:
                length = int(self.headers.get("Content-Length", "0"))
                raw = self.rfile.read(length) if length > 0 else b"{}"
                data = json.loads(raw.decode("utf-8"))
                return data if isinstance(data, dict) else None
            except (ValueError, json.JSONDecodeError):
                return None

        def do_GET(self) -> None:  # noqa: N802
            if self.path == "/health":
                self._send(
                    HTTPStatus.OK,
                    {
                        "status": "ok",
                        "service": "maple-intelligence",
                        "engine": "python-deterministic-v1",
                        "operational_db_write": False,
                    },
                )
                return
            self._send(HTTPStatus.NOT_FOUND, {"error": "not_found"})

        def do_POST(self) -> None:  # noqa: N802
            body = self._read_json()
            if body is None:
                self._send(HTTPStatus.BAD_REQUEST, {"error": "invalid_json"})
                return

            if self.path == "/v1/mastery/evaluate":
                try:
                    code, res = handle_evaluate_payload(body)
                except (KeyError, TypeError, ValueError) as exc:
                    self._send(HTTPStatus.BAD_REQUEST, {"error": "bad_request", "detail": str(exc)})
                    return
                self._send(code, res)
                return

            if self.path == "/v1/mastery/events":
                try:
                    ev_raw = body["event"]
                    skills_map = {s["skill_id"]: _parse_skill(s) for s in (body.get("skills") or [])}
                    ev = AcademicEvent(
                        event_id=str(ev_raw["event_id"]),
                        event_type=str(ev_raw["event_type"]),
                        learner_id=str(ev_raw["learner_id"]),
                        assessment_id=str(ev_raw["assessment_id"]),
                        skill_id=str(ev_raw.get("skill_id", "")),
                        subject_key=str(ev_raw.get("subject_key", "")),
                        topic_id=str(ev_raw.get("topic_id", "")),
                        curriculum_version=str(ev_raw.get("curriculum_version", "2020-revised")),
                        revision=int(ev_raw.get("revision", 1)),
                        occurred_at=str(ev_raw.get("occurred_at", "")),
                        correlation_id=str(ev_raw.get("correlation_id", "")),
                        payload=dict(ev_raw.get("payload") or {}),
                    )
                    outcome = processor.process_event(ev, skills_map)
                    self._send(HTTPStatus.OK, to_dict(outcome))
                except (KeyError, TypeError, ValueError) as exc:
                    self._send(HTTPStatus.BAD_REQUEST, {"error": "invalid_event", "detail": str(exc)})
                return

            if self.path == "/v1/study/rank":
                code, out = handle_rank_payload(body)
                self._send(HTTPStatus(code), out)
                return

            if self.path == "/v1/learning/independence":
                code, out = handle_independence_payload(body)
                self._send(HTTPStatus(code), out)
                return

            if self.path == "/v1/squads/groups":
                code, out = handle_groups_payload(body)
                self._send(HTTPStatus(code), out)
                return

            if self.path == "/v1/growth/engagement":
                code, out = handle_engagement_payload(body)
                self._send(HTTPStatus(code), out)
                return

            if self.path == "/v1/growth/retention":
                code, out = handle_retention_payload(body)
                self._send(HTTPStatus(code), out)
                return

            if self.path == "/v1/growth/regions":
                code, out = handle_regions_payload(body)
                self._send(HTTPStatus(code), out)
                return

            if self.path == "/v1/mastery/policy/validate":
                pol = _parse_policy(body)
                errs = pol.validate()
                self._send(
                    HTTPStatus.OK if not errs else HTTPStatus.BAD_REQUEST,
                    {"valid": not errs, "errors": errs, "policy": to_dict(pol)},
                )
                return

            if self.path == "/v1/intelligence/engagement":
                try:
                    reading = analyze_reading([
                        ReadingHeartbeat(
                            event_id=str(x["event_id"]),
                            resource_id=str(x["resource_id"]),
                            learner_id=str(x.get("learner_id", "")),
                            subject_key=str(x.get("subject_key", "")),
                            topic_id=str(x.get("topic_id", "")),
                            device_id=str(x.get("device_id", "web")),
                            start_sec=float(x["start_sec"]),
                            end_sec=float(x["end_sec"]),
                            sections_visited=tuple(int(s) for s in x.get("sections_visited", ())),
                            total_sections=int(x.get("total_sections", 1)),
                            app_active=bool(x.get("app_active", True)),
                            tab_visible=bool(x.get("tab_visible", True)),
                            idle_seconds=float(x.get("idle_seconds", 0.0)),
                            offline_synced=bool(x.get("offline_synced", False)),
                        )
                        for x in body.get("reading", [])
                    ])
                    videos = analyze_videos([
                        VideoSegmentEvent(
                            event_id=str(x["event_id"]),
                            video_id=str(x["video_id"]),
                            learner_id=str(x.get("learner_id", "")),
                            subject_key=str(x.get("subject_key", "")),
                            topic_id=str(x.get("topic_id", "")),
                            video_duration_sec=float(x["video_duration_sec"]),
                            segment_start_sec=float(x["segment_start_sec"]),
                            segment_end_sec=float(x["segment_end_sec"]),
                            elapsed_watch_sec=float(x["elapsed_watch_sec"]),
                            playback_rate=float(x.get("playback_rate", 1.0)),
                        )
                        for x in body.get("videos", [])
                    ])
                    attendance = analyze_attendance([
                        LiveSessionRecord(
                            session_id=str(x["session_id"]),
                            learner_id=str(x.get("learner_id", "")),
                            subject_key=str(x.get("subject_key", "")),
                            scheduled_minutes=float(x.get("scheduled_minutes", 40)),
                            intervals_sec=tuple((float(a), float(b)) for a, b in x.get("intervals_sec", ())),
                            registered=bool(x.get("registered", True)),
                            cancelled=bool(x.get("cancelled", False)),
                            excused=bool(x.get("excused", False)),
                            connectivity_interrupted=bool(x.get("connectivity_interrupted", False)),
                            late_minutes=float(x.get("late_minutes", 0.0)),
                            recording_watched=bool(x.get("recording_watched", False)),
                        )
                        for x in body.get("attendance", [])
                    ])
                    squad = analyze_study_squad([
                        StudySquadContribution(
                            event_id=str(x["event_id"]),
                            squad_id=str(x.get("squad_id", "")),
                            learner_id=str(x.get("learner_id", "")),
                            subject_key=str(x.get("subject_key", "")),
                            topic_id=str(x.get("topic_id", "")),
                            kind=str(x.get("kind", "chat_message")),
                            content_hash=str(x.get("content_hash", "")),
                            teacher_verified=bool(x.get("teacher_verified", False)),
                            is_meaningful=bool(x.get("is_meaningful", False)),
                        )
                        for x in body.get("study_squad", [])
                    ])
                    reading_ivs = [
                        (float(x["start_sec"]), float(x["end_sec"]))
                        for x in body.get("reading", [])
                        if bool(x.get("app_active", True)) and bool(x.get("tab_visible", True)) and float(x.get("idle_seconds", 0.0)) <= 420.0
                    ]
                    video_ivs = [
                        (float(x["watch_start_sec"]), float(x["watch_end_sec"]))
                        for x in body.get("videos", [])
                        if "watch_start_sec" in x and "watch_end_sec" in x
                    ]
                    live_ivs = [
                        (float(a), float(b))
                        for x in body.get("attendance", [])
                        if not bool(x.get("cancelled", False))
                        for a, b in x.get("intervals_sec", ())
                    ]
                    active_time = reconcile_cross_device_active_time(
                        reading_intervals=reading_ivs,
                        video_intervals=video_ivs,
                        live_intervals=live_ivs,
                    )
                    eng_index = calculate_engagement_index(
                        reading_pct=(sum(r.coverage_pct for r in reading) / len(reading)) if reading else None,
                        video_pct=(sum(v.unique_coverage_pct for v in videos) / len(videos)) if videos else None,
                        live_class_pct=attendance.attendance_rate_pct,
                        study_squad_pct=min(100.0, squad.meaningful_contributions * 20.0) if body.get("study_squad") else None,
                        plan_consistency_pct=body.get("plan_consistency_pct"),
                        active_minutes=active_time.deduplicated_total_minutes if active_time.deduplicated_total_minutes > 0 else None,
                        target_minutes=float(body.get("target_study_minutes", 300.0)),
                    )
                    self._send(
                        HTTPStatus.OK,
                        to_dict({
                            "reading": reading,
                            "videos": videos,
                            "attendance": attendance,
                            "study_squad": squad,
                            "active_study_time": active_time,
                            "engagement_index": eng_index,
                            "mastery_affected": False,
                        }),
                    )
                except (KeyError, TypeError, ValueError) as exc:
                    self._send(HTTPStatus.BAD_REQUEST, {"error": "invalid_engagement", "detail": str(exc)})
                return

            if self.path == "/v1/intelligence/support-profile":
                prof = classify_effort_vs_mastery(
                    mastery_pct=body.get("mastery_pct"),
                    assessed_coverage_pct=float(body.get("assessed_coverage_pct", 0)),
                    active_study_minutes=float(body.get("active_study_minutes", 0)),
                    videos_completed=int(body.get("videos_completed", 0)),
                    exercises_completed=int(body.get("exercises_completed", 0)),
                    exercises_fully_passed=int(body.get("exercises_fully_passed", 0)),
                    practical_required=bool(body.get("practical_required", False)),
                    practical_verified=bool(body.get("practical_verified", True)),
                    outcomes_to_revisit=int(body.get("outcomes_to_revisit", 0)),
                    topics_assessed=int(body.get("topics_assessed", 0)),
                    topics_total=int(body.get("topics_total", 0)),
                )
                self._send(HTTPStatus.OK, to_dict(prof))
                return

            if self.path == "/v1/intelligence/intervention/evaluate":
                outcome = evaluate_intervention_outcome(
                    intervention_id=str(body.get("intervention_id", "")),
                    baseline_mastery_pct=float(body.get("baseline_mastery_pct", 0)),
                    activities_completed=int(body.get("activities_completed", 0)),
                    activities_total=int(body.get("activities_total", 0)),
                    reassessment_mastery_pct=body.get("reassessment_mastery_pct"),
                    target_mastery_pct=float(body.get("target_mastery_pct", 75.0)),
                )
                self._send(HTTPStatus.OK, to_dict(outcome))
                return

            if self.path == "/v1/intelligence/institution":
                inst_id = str(body.get("institution_id", ""))
                min_cohort = int(body.get("min_cohort_size", 1))
                recs = [
                    CohortLearnerRecord(
                        learner_id=str(r["learner_id"]),
                        institution_id=r.get("institution_id"),
                        class_name=str(r.get("class_name", "")),
                        subject_name=str(r.get("subject_name", "")),
                        mastery_pct=r.get("mastery_pct"),
                        has_sufficient_evidence=bool(r.get("has_sufficient_evidence", False)),
                        attendance_rate_pct=r.get("attendance_rate_pct"),
                        active_interventions=int(r.get("active_interventions", 0)),
                        improved_after_intervention=bool(r.get("improved_after_intervention", False)),
                    )
                    for r in body.get("records", [])
                ]
                self._send(HTTPStatus.OK, aggregate_institution_intelligence(inst_id, recs, min_cohort))
                return

            if self.path == "/v1/intelligence/parent-weekly":
                att = analyze_attendance([])
                sq = analyze_study_squad([])
                report = build_parent_weekly_report(
                    learner_name=str(body.get("learner_name", "Learner")),
                    academic_class=str(body.get("academic_class", "Senior 3")),
                    previous_mastery_pct=body.get("previous_mastery_pct"),
                    current_mastery_pct=body.get("current_mastery_pct"),
                    reading=[],
                    videos=[],
                    attendance=att,
                    study_squad=sq,
                    assignments_passed=int(body.get("assignments_passed", 0)),
                    assignments_awaiting_marking=int(body.get("assignments_awaiting_marking", 0)),
                    exercises_fully_passed=int(body.get("exercises_fully_passed", 0)),
                    past_papers_passed=int(body.get("past_papers_passed", 0)),
                    new_skills_mastered=int(body.get("new_skills_mastered", 0)),
                    strong_subjects=tuple(body.get("strong_subjects", ())),
                    support_subjects=tuple(body.get("support_subjects", ())),
                )
                self._send(HTTPStatus.OK, report)
                return

            self._send(HTTPStatus.NOT_FOUND, {"error": "not_found"})

    return IntelligenceHandler


def create_server(host: str = "127.0.0.1", port: int = 8091) -> ThreadingHTTPServer:
    processor = MasteryEventProcessor()
    return ThreadingHTTPServer((host, port), make_handler(processor))


def main() -> None:
    host = os.environ.get("INTELLIGENCE_HOST", "0.0.0.0")
    port = int(os.environ.get("INTELLIGENCE_PORT", "8091"))
    srv = create_server(host, port)
    print(f"maple-intelligence listening on http://{host}:{port}", flush=True)
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        srv.server_close()


if __name__ == "__main__":
    main()
