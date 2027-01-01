package mastery

// The monthly "Your Investment in Learning" report on the parent's Fees & learning progress page (Edwin, 18 Dec
// 2026): for one month of the child's records, the skills they newly mastered, the subject marks that rose, what
// their teachers wrote on marked work, and the Skill Tree's weakest skills, where help at home counts most. Like the
// term figures, it reads only what the records hold.

import (
	"cmp"
	"context"
	"errors"
	"fmt"
	"github.com/jackc/pgx/v5"
	"log/slog"
	"net/http"
	"slices"
	"strconv"
	"time"

	"github.com/go-chi/chi/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/schoolday"
)

const pathParentMonthlyReport = "/api/v1/parent/children/{id}/monthly-report/"

// The most of each list the report shows.
const (
	reportMostImprovements = 4
	reportMostFeedback     = 5
	reportMostSupport      = 3
)

var errBadMonth = errors.New("not a month so far")

type reportSkill struct {
	Subject string `json:"subject"`
	Topic   string `json:"topic"`
}

type reportImprovement struct {
	Subject string  `json:"subject"`
	FromPct float64 `json:"from_pct"`
	ToPct   float64 `json:"to_pct"`
}

type reportFeedback struct {
	Subject string `json:"subject"`
	Work    string `json:"work"`
	Teacher string `json:"teacher"`
	Comment string `json:"comment"`
	Date    string `json:"date"`
}

type monthlyReport struct {
	ChildID      int64               `json:"child_id"`
	ChildName    string              `json:"child_name"`
	Month        string              `json:"month"`
	MonthName    string              `json:"month_name"`
	Mastered     []reportSkill       `json:"mastered"`
	Improvements []reportImprovement `json:"improvements"`
	Feedback     []reportFeedback    `json:"feedback"`
	Support      []reportSkill       `json:"support"`
}

func (h *Handler) parentMonthlyReport(w http.ResponseWriter, r *http.Request) {
	parent := h.userFrom(r.Context())
	childID, err := strconv.ParseInt(chi.URLParam(r, "id"), 10, 64)
	if err != nil || childID <= 0 {
		httpx.WriteError(w, http.StatusBadRequest, "bad_request", "Invalid child ID.")
		return
	}
	if !h.isVerifiedGuardian(r.Context(), parent, childID) {
		h.auditAccess(r.Context(), parent, "parent_view_monthly_report", &childID, r.URL.Path, "denied")
		httpx.WriteError(w, http.StatusForbidden, "forbidden", "Verified guardian relationship required to view this child's report.")
		return
	}
	since, until, err := reportMonth(r.URL.Query().Get("month"), schoolday.Now())
	if err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "bad_request", "Choose a month up to this one, as 2026-12.")
		return
	}
	h.auditAccess(r.Context(), parent, "parent_view_monthly_report", &childID, r.URL.Path, "allowed")
	rep, err := h.monthlyReportOf(r.Context(), childID, since, until)
	switch {
	case errors.Is(err, errNoClass):
		httpx.WriteError(w, http.StatusNotFound, "not_found", "Your child isn't in a class yet.")
	case err != nil:
		slog.Error("monthly report failed", "child", childID, "err", err)
		httpx.WriteError(w, http.StatusInternalServerError, "internal_error", "Could not read your child's month.")
	default:
		httpx.WriteJSON(w, http.StatusOK, rep)
	}
}

// reportMonth is the window of the month asked for ("2026-12"; "" is this one): its first moment until its end or
// now, whichever is sooner. A month still to come is refused.
func reportMonth(raw string, now time.Time) (time.Time, time.Time, error) {
	start := time.Date(now.Year(), now.Month(), 1, 0, 0, 0, 0, now.Location())
	if raw != "" {
		m, err := time.ParseInLocation("2006-01", raw, now.Location())
		if err != nil || m.After(start) {
			return time.Time{}, time.Time{}, errBadMonth
		}
		start = m
	}
	end := start.AddDate(0, 1, 0)
	if now.Before(end) {
		end = now
	}
	return start, end, nil
}

func (h *Handler) monthlyReportOf(ctx context.Context, child int64, since, until time.Time) (monthlyReport, error) {
	class, err := h.learnerClass(ctx, child, 0)
	if err != nil {
		return monthlyReport{}, err
	}
	rep := monthlyReport{ChildID: child, ChildName: class.firstName(), Month: since.Format("2006-01"), MonthName: since.Format("January 2006")}
	states, err := h.skillStates(ctx, child)
	if err != nil {
		return rep, err
	}
	if rep.Mastered, err = h.newlyMastered(ctx, child, states, since, until); err != nil {
		return rep, err
	}
	if rep.Improvements, err = h.monthImprovements(ctx, child, since, until); err != nil {
		return rep, err
	}
	if rep.Feedback, err = h.monthFeedback(ctx, child, since, until); err != nil {
		return rep, err
	}
	if rep.Support, err = h.monthSupport(ctx, child, states, until); err != nil {
		return rep, err
	}
	return rep, nil
}

// newlyMastered are the key skills the child came to master in the window, as the Skill Tree counts them: on a topic
// with no learning outcomes the skills the engine reads as mastered, then the outcomes a teacher first assessed at
// Demonstrating in the window (named by their own words).
func (h *Handler) newlyMastered(ctx context.Context, child int64, states []skillState, since, until time.Time) ([]reportSkill, error) {
	rows, err := h.pool.Query(ctx, `
		SELECT DISTINCT skill_code FROM learner_mastery_history
		WHERE learner_id = $1 AND updated_status = 'mastered' AND coalesce(previous_status, '') <> 'mastered'
		  AND recorded_at >= $2 AND recorded_at < $3`, child, since, until)
	if err != nil {
		return nil, fmt.Errorf("newly mastered: %w", err)
	}
	defer rows.Close()
	came := map[string]bool{}
	for rows.Next() {
		var code string
		if err := rows.Scan(&code); err != nil {
			return nil, fmt.Errorf("newly mastered: %w", err)
		}
		came[code] = true
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("newly mastered: %w", err)
	}
	withOutcomes, err := h.topicsWithOutcomes(ctx, states)
	if err != nil {
		return nil, err
	}
	out := []reportSkill{}
	for _, s := range states {
		if s.Status == "mastered" && came[s.Skill.SkillID] && !withOutcomes[s.Skill.TopicID] {
			out = append(out, reportSkill{Subject: s.Skill.SubjectName, Topic: s.Skill.TopicName})
		}
	}
	demonstrated, err := h.outcomesFirstDemonstrated(ctx, child, since, until)
	if err != nil {
		return nil, err
	}
	return append(out, demonstrated...), nil
}

// topicsWithOutcomes are the skills' topics that have learning outcomes, by the skills' topic ids.
func (h *Handler) topicsWithOutcomes(ctx context.Context, states []skillState) (map[string]bool, error) {
	ids := make([]string, 0, len(states))
	for _, s := range states {
		ids = append(ids, s.Skill.TopicID)
	}
	rows, err := h.pool.Query(ctx, `SELECT DISTINCT topic_id::text FROM curriculum_topiccompetency WHERE topic_id::text = ANY($1::text[])`, ids)
	if err != nil {
		return nil, fmt.Errorf("topics with outcomes: %w", err)
	}
	topics, err := pgx.CollectRows(rows, pgx.RowTo[string])
	if err != nil {
		return nil, fmt.Errorf("topics with outcomes: %w", err)
	}
	out := make(map[string]bool, len(topics))
	for _, t := range topics {
		out[t] = true
	}
	return out, nil
}

// outcomesFirstDemonstrated are the learning outcomes whose latest assessment by the window's end is Demonstrating
// and that were first assessed at Demonstrating in the window, in that order.
func (h *Handler) outcomesFirstDemonstrated(ctx context.Context, child int64, since, until time.Time) ([]reportSkill, error) {
	rows, err := h.pool.Query(ctx, `
		WITH latest AS (
		    SELECT DISTINCT ON (competency_id) competency_id, level FROM competency_evidence
		    WHERE learner_id = $1 AND recorded_at < $3 AND superseded_at IS NULL
		    ORDER BY competency_id, recorded_at DESC, id DESC
		), first AS (
		    SELECT competency_id, min(recorded_at) AS at FROM competency_evidence
		    WHERE learner_id = $1 AND level = 'demonstrating' AND superseded_at IS NULL GROUP BY competency_id
		)
		SELECT COALESCE(s.name, '')::text, tc.description
		FROM latest
		JOIN first ON first.competency_id = latest.competency_id
		JOIN curriculum_topiccompetency tc ON tc.id = latest.competency_id
		JOIN curriculum_topic t ON t.id = tc.topic_id
		LEFT JOIN curriculum_subject s ON s.id = t.subject_id
		WHERE latest.level = 'demonstrating' AND first.at >= $2 AND first.at < $3
		ORDER BY first.at, tc.id`, child, since, until)
	if err != nil {
		return nil, fmt.Errorf("outcomes demonstrated: %w", err)
	}
	out, err := pgx.CollectRows(rows, func(r pgx.CollectableRow) (reportSkill, error) {
		var s reportSkill
		return s, r.Scan(&s.Subject, &s.Topic)
	})
	if err != nil {
		return nil, fmt.Errorf("outcomes demonstrated: %w", err)
	}
	return out, nil
}

// monthImprovements are the subject marks that rose in the window, biggest rise first: from the mark as it stood when
// the window opened (else its first in it) to its last in it. A mark's subject is its own, else its class's.
func (h *Handler) monthImprovements(ctx context.Context, child int64, since, until time.Time) ([]reportImprovement, error) {
	rows, err := h.pool.Query(ctx, `
		WITH marks AS (
		  SELECT s.name,
		         coalesce(
		           (SELECT x.total_score FROM grading_subjectgrade_history x
		            WHERE x.subjectgrade_id = g.id AND x.corrected_at IS NULL AND x.recorded_at < $2 ORDER BY x.recorded_at DESC, x.id DESC LIMIT 1),
		           (SELECT x.total_score FROM grading_subjectgrade_history x
		            WHERE x.subjectgrade_id = g.id AND x.corrected_at IS NULL AND x.recorded_at >= $2 AND x.recorded_at < $3 ORDER BY x.recorded_at, x.id LIMIT 1)
		         )::float8 AS from_pct,
		         (SELECT x.total_score FROM grading_subjectgrade_history x
		          WHERE x.subjectgrade_id = g.id AND x.corrected_at IS NULL AND x.recorded_at >= $2 AND x.recorded_at < $3
		          ORDER BY x.recorded_at DESC, x.id DESC LIMIT 1)::float8 AS to_pct
		  FROM grading_subjectgrade g
		  JOIN classes_class c ON c.id = g.assigned_class_id
		  LEFT JOIN institutions_institutionsubject i ON i.id = c.institution_subject_id
		  JOIN curriculum_subject s ON s.id = coalesce(g.subject_id, i.subject_id)
		  WHERE g.student_id = $1)
		SELECT name, from_pct, to_pct FROM marks
		WHERE from_pct IS NOT NULL AND to_pct > from_pct
		ORDER BY to_pct - from_pct DESC, to_pct DESC, name LIMIT $4`, child, since, until, reportMostImprovements)
	if err != nil {
		return nil, fmt.Errorf("month marks: %w", err)
	}
	defer rows.Close()
	out := []reportImprovement{}
	for rows.Next() {
		var m reportImprovement
		if err := rows.Scan(&m.Subject, &m.FromPct, &m.ToPct); err != nil {
			return nil, fmt.Errorf("month marks: %w", err)
		}
		out = append(out, m)
	}
	return out, rows.Err()
}

// monthFeedback is what the child's teachers wrote on work marked in the window, newest first.
func (h *Handler) monthFeedback(ctx context.Context, child int64, since, until time.Time) ([]reportFeedback, error) {
	rows, err := h.pool.Query(ctx, `
		SELECT coalesce(sj.name, ''), a.title, coalesce(u.full_name, ''), btrim(g.teacher_feedback), g.graded_at
		FROM assessments_submission s
		JOIN assessments_assessment a ON a.id = s.assessment_id
		JOIN grading_graderecord g ON g.submission_id = s.id
		LEFT JOIN curriculum_topic t ON t.id = a.topic_id
		LEFT JOIN curriculum_subject sj ON sj.id = t.subject_id
		LEFT JOIN accounts_user u ON u.id = a.created_by_id
		WHERE s.student_id = $1 AND g.graded_at >= $2 AND g.graded_at < $3 AND btrim(coalesce(g.teacher_feedback, '')) <> ''
		ORDER BY g.graded_at DESC, g.id DESC LIMIT $4`, child, since, until, reportMostFeedback)
	if err != nil {
		return nil, fmt.Errorf("month feedback: %w", err)
	}
	defer rows.Close()
	out := []reportFeedback{}
	for rows.Next() {
		var f reportFeedback
		var at time.Time
		if err := rows.Scan(&f.Subject, &f.Work, &f.Teacher, &f.Comment, &at); err != nil {
			return nil, fmt.Errorf("month feedback: %w", err)
		}
		f.Date = at.Format(time.DateOnly)
		out = append(out, f)
	}
	return out, rows.Err()
}

// monthSupport is what help at home counts for most: the weakest skills, then, on topics the Skill Tree has no score for
// yet, the learning outcomes whose latest marked work by the window's end didn't show them (named by their own words).
func (h *Handler) monthSupport(ctx context.Context, child int64, states []skillState, until time.Time) ([]reportSkill, error) {
	out := weakestSkills(states)
	scored := []string{}
	for _, s := range states {
		if s.assessed() {
			scored = append(scored, s.Skill.TopicID)
		}
	}
	rows, err := h.pool.Query(ctx, `
		WITH latest AS (
		    SELECT DISTINCT ON (competency_id) competency_id, level, recorded_at FROM competency_evidence
		    WHERE learner_id = $1 AND recorded_at < $2 AND superseded_at IS NULL
		    ORDER BY competency_id, recorded_at DESC, id DESC
		)
		SELECT COALESCE(s.name, '')::text, tc.description
		FROM latest
		JOIN curriculum_topiccompetency tc ON tc.id = latest.competency_id
		JOIN curriculum_topic t ON t.id = tc.topic_id
		LEFT JOIN curriculum_subject s ON s.id = t.subject_id
		WHERE latest.level <> 'demonstrating' AND NOT tc.topic_id::text = ANY($3::text[])
		ORDER BY latest.recorded_at DESC, tc.id LIMIT $4`, child, until, scored, reportMostSupport-len(out))
	if err != nil {
		return nil, fmt.Errorf("outcomes to practise: %w", err)
	}
	missed, err := pgx.CollectRows(rows, func(r pgx.CollectableRow) (reportSkill, error) {
		var s reportSkill
		return s, r.Scan(&s.Subject, &s.Topic)
	})
	if err != nil {
		return nil, fmt.Errorf("outcomes to practise: %w", err)
	}
	return append(out, missed...), nil
}

// weakestSkills are the Skill Tree's assessed skills not yet mastered, lowest score first: where help at home counts.
func weakestSkills(states []skillState) []reportSkill {
	weak := slices.DeleteFunc(slices.Clone(states), func(s skillState) bool { return !s.assessed() || s.Status == "mastered" })
	slices.SortStableFunc(weak, func(a, b skillState) int {
		return cmp.Or(cmp.Compare(*a.Score, *b.Score), cmp.Compare(a.Skill.TopicName, b.Skill.TopicName))
	})
	out := []reportSkill{}
	for _, s := range weak[:min(len(weak), reportMostSupport)] {
		out = append(out, reportSkill{Subject: s.Skill.SubjectName, Topic: s.Skill.TopicName})
	}
	return out
}
