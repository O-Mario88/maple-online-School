package mastery

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"slices"
	"strconv"
	"strings"

	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/roles"
)

// The Academic Intelligence Centre of a school (specification §59–66, §76, §100). Go reads the school's own records
// and Python does the arithmetic: one record goes to it for each learner of the school in each subject they are
// taught there. A learner who is not a learner of this school is never read, so independent learners and other
// schools stay out. A record carries mastery only where the stored evidence is sufficient; without it the record says
// so and carries no mark, so missing evidence is counted as missing and never as zero. Python leaves out the average
// of a cohort under minCohortSize.

const (
	// minCohortSize is the fewest learners a class and subject need before their average is shown.
	minCohortSize = 5
	// attendanceDays is how far back attendance is read when the school has no term running.
	attendanceDays = 90
	// maxCohortRecords bounds one school's records.
	maxCohortRecords = 50000
)

// openPlanStatuses are the support plans still being worked on.
var openPlanStatuses = []string{"assigned", "in_progress", "awaiting_reassessment", "further_support_required"}

// platformRoles may read any school's centre by its id.
var platformRoles = []string{"admin", "super_admin"}

// schoolAccountRoles are the account roles let through where there is no database to check a membership against.
var schoolAccountRoles = []string{"institution", "institution_admin", "school_admin", "admin", "super_admin"}

var errNotALeader = errors.New("not a leader of the school")

// cohortRecord is what Python's /v1/intelligence/institution reads for one learner in one class and subject.
type cohortRecord struct {
	LearnerID   string   `json:"learner_id"`
	Institution string   `json:"institution_id"`
	Class       string   `json:"class_name"`
	Subject     string   `json:"subject_name"`
	Mastery     *float64 `json:"mastery_pct"`
	Sufficient  bool     `json:"has_sufficient_evidence"`
	Attendance  *float64 `json:"attendance_rate_pct"`
	OpenPlans   int      `json:"active_interventions"`
	Improved    bool     `json:"improved_after_intervention"`
}

// intelligenceSchool is the school whose centre the person may read: the one asked for, or the first they lead.
func (h *Handler) intelligenceSchool(ctx context.Context, actor identity.User, asked string) (int64, error) {
	want, err := strconv.ParseInt(asked, 10, 64)
	if asked != "" && (err != nil || want <= 0) {
		return 0, strconv.ErrSyntax
	}
	if slices.Contains(platformRoles, strings.ToLower(actor.Role)) && want > 0 {
		return want, nil
	}
	var school int64
	err = h.pool.QueryRow(ctx, `SELECT institution_id FROM institutions_institutionmembership
		WHERE user_id = $1 AND status = 'active' AND role = ANY($2) AND ($3 = 0 OR institution_id = $3)
		ORDER BY joined_at, id LIMIT 1`, actor.ID, roles.Leaders, want).Scan(&school)
	if errors.Is(err, pgx.ErrNoRows) {
		return 0, errNotALeader
	}
	if err != nil {
		return 0, fmt.Errorf("leader's school: %w", err)
	}
	return school, nil
}

// cohortRecords reads the school's learners, a record for each subject they are taught there at a class level.
func (h *Handler) cohortRecords(ctx context.Context, school int64) ([]cohortRecord, error) {
	rows, err := h.pool.Query(ctx, `
		WITH since AS (
		  SELECT COALESCE((SELECT max(start_date) FROM scheduling_academicterm
		                   WHERE institution_id = $1 AND start_date <= current_date AND end_date >= current_date),
		                  current_date - $4::int) AS day
		), taught AS (
		  SELECT e.student_id, COALESCE(cl.name, '') AS class_name, s.id AS subject_id, s.name AS subject_name,
		         array_agg(DISTINCT c.id) AS classes
		  FROM classes_classenrollment e
		  JOIN classes_class c ON c.id = e.enrolled_class_id AND c.institution_id = $1
		  JOIN institutions_institutionsubject i ON i.id = c.institution_subject_id
		  JOIN curriculum_subject s ON s.id = i.subject_id
		  JOIN institutions_institutionmembership m ON m.user_id = e.student_id AND m.institution_id = $1
		       AND m.status = 'active' AND m.role = 'student'
		  LEFT JOIN curriculum_classlevel cl ON cl.id = c.class_level_id
		  WHERE e.status = 'active'
		  GROUP BY e.student_id, cl.name, s.id, s.name
		)
		SELECT t.student_id, t.class_name, t.subject_name,
		  (SELECT avg(k.weighted_mastery_score)::float8 FROM learner_skill_mastery k
		   WHERE k.learner_id = t.student_id AND k.subject_key IN ('subject-' || t.subject_id, lower(t.subject_name))
		     AND k.evidence_sufficiency = 'sufficient' AND k.weighted_mastery_score IS NOT NULL),
		  (SELECT (100.0 * count(*) FILTER (WHERE a.status IN ('present', 'late')) / count(*))::float8
		   FROM lessons_lessonattendance a JOIN lessons_lesson l ON l.id = a.lesson_id
		   WHERE a.student_id = t.student_id AND l.parent_class_id = ANY(t.classes) AND a.recorded_at >= (SELECT day FROM since)
		     AND a.status <> 'excused'
		   HAVING count(*) > 0),
		  (SELECT count(*) FROM learning_interventions v
		   WHERE v.institution_id = $1 AND v.learner_id = t.student_id
		     AND v.subject_key IN ('subject-' || t.subject_id, lower(t.subject_name)) AND v.status = ANY($2)),
		  EXISTS (SELECT 1 FROM learning_interventions v
		   WHERE v.institution_id = $1 AND v.learner_id = t.student_id
		     AND v.subject_key IN ('subject-' || t.subject_id, lower(t.subject_name))
		     AND (v.status = 'improvement_demonstrated' OR v.reassessment_mastery_pct > v.baseline_mastery_pct))
		FROM taught t
		ORDER BY t.class_name, t.subject_name, t.student_id
		LIMIT $3`, school, openPlanStatuses, maxCohortRecords, attendanceDays)
	if err != nil {
		return nil, fmt.Errorf("school cohort: %w", err)
	}
	defer rows.Close()
	id := strconv.FormatInt(school, 10)
	out := []cohortRecord{}
	for rows.Next() {
		rec := cohortRecord{Institution: id}
		var learner int64
		if err := rows.Scan(&learner, &rec.Class, &rec.Subject, &rec.Mastery, &rec.Attendance, &rec.OpenPlans, &rec.Improved); err != nil {
			return nil, fmt.Errorf("school cohort row: %w", err)
		}
		rec.LearnerID = strconv.FormatInt(learner, 10)
		rec.Sufficient = rec.Mastery != nil
		out = append(out, rec)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("school cohort: %w", err)
	}
	return out, nil
}

// pendingIntelligence is the answer while Python can't be reached: how many learners there are and no figure.
func pendingIntelligence(school string, learners int) map[string]any {
	return map[string]any{
		"institution_id":                school,
		"analytics_pending":             true,
		"independent_learners_excluded": true,
		"enrolled_learners":             learners,
		"class_subject_breakdown":       []any{},
		"privacy_boundary":              map[string]any{"independent_learners_excluded": 0, "other_institution_learners_excluded": 0, "min_cohort_size": minCohortSize},
	}
}

func (h *Handler) institutionIntelligence(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	actor := h.userFrom(ctx)
	deny := func(msg string) {
		h.auditAccess(ctx, actor, "institution_view_intelligence", nil, r.URL.Path, "denied")
		httpx.WriteError(w, http.StatusForbidden, "forbidden", msg)
	}
	asked := strings.TrimSpace(r.URL.Query().Get("institution_id"))
	if h.pool == nil {
		// No database: only the account's role can be checked, and there is nothing to count.
		if !slices.Contains(schoolAccountRoles, strings.ToLower(strings.TrimSpace(actor.Role))) {
			deny("Institution academic administrator access required.")
			return
		}
		httpx.WriteJSON(w, http.StatusOK, pendingIntelligence(asked, 0))
		return
	}
	school, err := h.intelligenceSchool(ctx, actor, asked)
	switch {
	case errors.Is(err, strconv.ErrSyntax):
		httpx.WriteError(w, http.StatusBadRequest, "bad_request", "Invalid institution_id.")
		return
	case errors.Is(err, errNotALeader):
		deny("Only the school's leaders read its Academic Intelligence Centre.")
		return
	case err != nil:
		slog.ErrorContext(ctx, "institution intelligence", "err", err)
		httpx.WriteError(w, http.StatusInternalServerError, "server_error", "Something went wrong. Please try again.")
		return
	}
	records, err := h.cohortRecords(ctx, school)
	if err != nil {
		slog.ErrorContext(ctx, "institution intelligence", "school", school, "err", err)
		httpx.WriteError(w, http.StatusInternalServerError, "server_error", "Something went wrong. Please try again.")
		return
	}
	h.auditAccess(ctx, actor, "institution_view_intelligence", nil, r.URL.Path, "allowed")
	id := strconv.FormatInt(school, 10)
	if h.client != nil {
		agg, pErr := h.client.postJSON(ctx, "/v1/intelligence/institution", map[string]any{"institution_id": id, "min_cohort_size": minCohortSize, "records": records})
		if pErr == nil {
			agg["analytics_pending"] = false
			httpx.WriteJSON(w, http.StatusOK, agg)
			return
		}
		slog.WarnContext(ctx, "institution intelligence: analytics unreachable", "school", school, "err", pErr)
	}
	learners := map[string]bool{}
	for _, rec := range records {
		learners[rec.LearnerID] = true
	}
	httpx.WriteJSON(w, http.StatusOK, pendingIntelligence(id, len(learners)))
}
