package mastery

import (
	"context"
	"encoding/json"
	"fmt"
	"log/slog"
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/learnerview"
	"github.com/O-Mario88/maple-online-School/api/internal/nextsteps"
	"github.com/O-Mario88/maple-online-School/api/internal/roles"
)

const (
	pathLearnerMastery        = "/api/v1/learner/mastery/"
	pathLearnerSubjectMastery = "/api/v1/learner/mastery/subjects/{key}/"
	pathTeacherMastery        = "/api/v1/teacher/mastery/"
	// A learner's mastery and learning time as their class teacher or verified parent reads them.
	pathViewedMastery   = "/api/v1/learners/{id}/mastery/"
	pathViewedActivity  = "/api/v1/learners/{id}/activity/"
	pathMasteryPolicies = "/api/v1/mastery/policies/"
	pathMasteryEvents   = "/api/v1/mastery/events/"
)

// Handler serves Go's authoritative mastery endpoints backed by Postgres and Python analytics.
type Handler struct {
	pool     *pgxpool.Pool
	client   *Client
	auth     func(http.Handler) http.Handler
	userFrom func(context.Context) identity.User
	steps    nextsteps.Reader
}

// NewHandler creates the authoritative mastery HTTP module.
func NewHandler(pool *pgxpool.Pool, client *Client, auth func(http.Handler) http.Handler) *Handler {
	return &Handler{pool: pool, client: client, auth: auth, userFrom: identity.UserFrom}
}

// WithNextSteps has the Skill Tree recommend what the learner's plan and Progress do, in place of a list of its own.
func (h *Handler) WithNextSteps(read nextsteps.Reader) *Handler {
	h.steps = read
	return h
}

// Mount registers all mastery intelligence routes behind Maple's auth middleware.
func (h *Handler) Mount(r chi.Router) {
	r.Group(func(r chi.Router) {
		r.Use(h.auth)
		r.Get(pathLearnerMastery, h.learnerMastery)
		r.Get(pathLearnerSubjectMastery, h.learnerSubjectMastery)
		r.Get(pathLearnerActivity, h.learnerActivity)
		r.Get(pathViewedMastery, h.viewedMastery)
		r.Get(pathViewedActivity, h.viewedActivity)
		r.Get(pathTeacherMastery, h.teacherMastery)
		r.Get(pathMasteryPolicies, h.getPolicies)
		r.Put(pathMasteryPolicies, h.updatePolicy)
		r.Post(pathMasteryEvents, h.enqueueEvent)
		h.mountCollaborative(r)
	})
}

// AssignmentMasteryPercent is Maple's mastery threshold for assignment work: mastery starts here. It is a separate
// rule from a school's pass mark, and pages that show both keep them apart.
const AssignmentMasteryPercent = 80.0

func (h *Handler) activePolicy(ctx context.Context) PolicyPayload {
	def := PolicyPayload{
		PolicyID:                   "maple-uganda-ncdc-default",
		Version:                    1,
		AssignmentWeight:           0.40,
		ExerciseWeight:             0.30,
		PastPaperWeight:            0.30,
		AssignmentMasteryThreshold: AssignmentMasteryPercent,
		PastPaperMasteryThreshold:  70.0,
		OverallMasteryThreshold:    85.0,
		RequireFullExercisePass:    true,
		MinAssignmentMasteryPct:    80.0,
		MinPastPaperMasteryPct:     80.0,
		MinDistinctAssignments:     1,
		MinDistinctExercises:       1,
		MinDistinctPastPapers:      1,
	}
	if h.pool == nil {
		return def
	}
	var aw, ew, pw int
	err := h.pool.QueryRow(ctx, `
		SELECT policy_key, version, assignment_weight, exercise_weight, past_paper_weight,
		       assignment_mastery_threshold::float8, past_paper_mastery_threshold::float8,
		       overall_mastery_threshold::float8, require_full_exercise_pass,
		       min_assignment_mastery_pct::float8, min_past_paper_mastery_pct::float8,
		       min_distinct_assignments, min_distinct_exercises, min_distinct_past_papers
		FROM mastery_policies
		WHERE is_active = true
		ORDER BY version DESC
		LIMIT 1
	`).Scan(
		&def.PolicyID, &def.Version, &aw, &ew, &pw,
		&def.AssignmentMasteryThreshold, &def.PastPaperMasteryThreshold,
		&def.OverallMasteryThreshold, &def.RequireFullExercisePass,
		&def.MinAssignmentMasteryPct, &def.MinPastPaperMasteryPct,
		&def.MinDistinctAssignments, &def.MinDistinctExercises, &def.MinDistinctPastPapers,
	)
	if err == nil && aw+ew+pw == 100 {
		def.AssignmentWeight = float64(aw) / 100.0
		def.ExerciseWeight = float64(ew) / 100.0
		def.PastPaperWeight = float64(pw) / 100.0
	}
	return def
}

// gatherAuthoritativeSnapshot reads the learner's real curriculum topics, assignments, exercises,
// past-paper attempts, and practical/AoI records from Postgres.
func (h *Handler) gatherAuthoritativeSnapshot(ctx context.Context, user identity.User, subjectFilter string, taughtBy int64) (EvaluateRequest, error) {
	pol := h.activePolicy(ctx)
	req := EvaluateRequest{
		LearnerID:   strconv.FormatInt(user.ID, 10),
		Policy:      &pol,
		Skills:      []SkillPayload{},
		Assignments: []AssignmentPayload{},
		Exercises:   []ExercisePayload{},
		PastPapers:  []PastPaperPayload{},
		Practicals:  []PracticalPayload{},
	}
	if h.pool == nil {
		return req, nil
	}

	skills, err := h.learnerSkills(ctx, user.ID, subjectFilter, pol.Version, taughtBy)
	if err != nil {
		return req, err
	}
	req.Skills = skills
	if len(skills) == 0 {
		return req, nil
	}
	if req.Engagement, err = h.learnerStudy(ctx, user.ID, subjectFilter, taughtBy); err != nil {
		return req, err
	}
	req.Engagement.TotalTopics = len(skills)
	byTopic := make(map[int64]SkillPayload, len(skills))
	topics := make([]int64, 0, len(skills))
	for _, sk := range skills {
		id, _ := strconv.ParseInt(sk.TopicID, 10, 64)
		byTopic[id] = sk
		topics = append(topics, id)
	}
	if req.Assignments, err = h.learnerAssignments(ctx, req.LearnerID, user.ID, topics, byTopic); err != nil {
		return req, err
	}
	activities, err := h.learnerActivities(ctx, req.LearnerID, user.ID, topics, byTopic)
	if err != nil {
		return req, err
	}
	req.Assignments = append(req.Assignments, activities...)
	if req.Exercises, err = h.learnerExercises(ctx, req.LearnerID, user.ID, topics, byTopic); err != nil {
		return req, err
	}
	if req.PastPapers, err = h.learnerPastPapers(ctx, req.LearnerID, user.ID, topics, byTopic); err != nil {
		return req, err
	}
	if req.Practicals, err = h.learnerOutcomes(ctx, req.LearnerID, user.ID, topics, byTopic); err != nil {
		return req, err
	}
	return req, nil
}

func (h *Handler) learnerMastery(w http.ResponseWriter, r *http.Request) {
	h.serveOwnMastery(w, r, "")
}

func (h *Handler) learnerSubjectMastery(w http.ResponseWriter, r *http.Request) {
	h.serveOwnMastery(w, r, chi.URLParam(r, "key"))
}

func (h *Handler) serveOwnMastery(w http.ResponseWriter, r *http.Request, subjectFilter string) {
	user := h.userFrom(r.Context())
	if user.ID == 0 {
		httpx.WriteError(w, http.StatusUnauthorized, "unauthorized", "Sign in required.")
		return
	}
	h.serveLearnerMastery(w, r, learnerview.View{Learner: user}, subjectFilter)
}

// viewedMastery is a learner's Skill Tree mastery read by their class teacher or verified parent (learnerview).
func (h *Handler) viewedMastery(w http.ResponseWriter, r *http.Request) {
	if v, ok := learnerview.FromRequest(w, r, h.pool); ok {
		h.serveLearnerMastery(w, r, v, "")
	}
}

func (h *Handler) serveLearnerMastery(w http.ResponseWriter, r *http.Request, v learnerview.View, subjectFilter string) {
	user, taughtBy := v.Learner, v.TaughtBy
	req, err := h.gatherAuthoritativeSnapshot(r.Context(), user, subjectFilter, taughtBy)
	if err != nil {
		slog.Error("mastery gather snapshot failed", "err", err)
		httpx.WriteError(w, http.StatusInternalServerError, "internal_error", "Could not read academic evidence.")
		return
	}

	out, pyErr := h.client.Evaluate(r.Context(), req)
	if pyErr != nil {
		// §35 & PY-04: Graceful fallback — never fail the page when Python is temporarily unavailable.
		slog.Warn("python mastery engine unavailable; serving cached fallback", "err", pyErr)
		cached := h.cachedFallback(r.Context(), user.ID, req, taughtBy != 0)
		h.recommend(r.Context(), v, cached)
		httpx.WriteJSON(w, http.StatusOK, cached)
		return
	}

	out["analytics_engine"] = "python-live"
	out["analytics_pending"] = false
	h.persistSnapshots(r.Context(), user.ID, out)
	h.recommend(r.Context(), v, out)
	httpx.WriteJSON(w, http.StatusOK, out)
}

// cachedFallback is the learner's last stored mastery; with onlyAsked, only in the subjects the request holds (a
// teacher's view: the subjects they teach the learner).
func (h *Handler) cachedFallback(ctx context.Context, learnerID int64, req EvaluateRequest, onlyAsked bool) map[string]any {
	asked := map[string]bool{}
	for _, sk := range req.Skills {
		asked[sk.SubjectKey] = true
	}
	skills := make([]map[string]any, 0)
	if h.pool != nil {
		rows, err := h.pool.Query(ctx, `
			SELECT skill_code, subject_key, weighted_mastery_score::float8, status,
			       evidence_sufficiency, calculation_explanation, recommended_next_action, calculated_at
			FROM learner_skill_mastery
			WHERE learner_id = $1
			ORDER BY skill_code
		`, learnerID)
		if err == nil {
			defer rows.Close()
			for rows.Next() {
				var code, subKey, status, suff, expl, nextAct string
				var score *float64
				var calcAt time.Time
				if rows.Scan(&code, &subKey, &score, &status, &suff, &expl, &nextAct, &calcAt) == nil && (!onlyAsked || asked[subKey]) {
					skills = append(skills, map[string]any{
						"skill_id":                code,
						"subject_key":             subKey,
						"weighted_mastery_score":  score,
						"status":                  status,
						"evidence_sufficiency":    suff,
						"calculation_explanation": expl,
						"recommended_next_action": nextAct,
						"calculated_at":           calcAt.UTC().Format(time.RFC3339),
					})
				}
			}
		}
	}
	return map[string]any{
		"learner_id":        req.LearnerID,
		"policy":            req.Policy,
		"analytics_engine":  "cached-fallback",
		"analytics_pending": true,
		"notice":            "Displaying latest validated mastery snapshot while Python analytics update completes.",
		"skills":            skills,
		"subject_matrix":    []any{},
		"topics":            []any{},
		"learning_gaps":     []any{},
		"recommendations":   []any{},
		"weekly_priorities": []any{},
		"achievements":      []any{},
	}
}

// persistSnapshots keeps what a page has just worked out. The page shows it either way.
func (h *Handler) persistSnapshots(ctx context.Context, learnerID int64, out map[string]any) {
	if h.pool == nil || learnerID <= 0 {
		return
	}
	if err := keepSkillSnapshots(ctx, h.pool, learnerID, out); err != nil {
		slog.Error("mastery: keep the learner's Skill Tree", "learner", learnerID, "err", err)
	}
}

// keepChangeSQL keeps how a skill's mastery moves from what is stored, when it does. The change came when the learner
// did the work behind it, if that is later than the last calculation (or is the first one, which may read work of long
// ago), and otherwise now: a mark given late, a correction or another policy.
const keepChangeSQL = `
	INSERT INTO learner_mastery_history (learner_id, skill_code, previous_score, updated_score, previous_status, updated_status, policy_version, recorded_at)
	SELECT $1, $2, was.weighted_mastery_score, new.score, was.status, new.status, $5,
	       CASE WHEN new.evidence_at < now() AND (was.calculated_at IS NULL OR new.evidence_at > was.calculated_at) THEN new.evidence_at ELSE now() END
	FROM (SELECT $3::numeric(6,3) AS score, $4::text AS status, $6::timestamptz AS evidence_at) new
	LEFT JOIN learner_skill_mastery was ON was.learner_id = $1 AND was.skill_code = $2
	WHERE (was.status, was.weighted_mastery_score) IS DISTINCT FROM (new.status, new.score)
	  AND NOT (was.learner_id IS NULL AND new.status = 'not_yet_assessed')`

const keepSkillSQL = `
	INSERT INTO learner_skill_mastery (
		learner_id, skill_code, subject_key, weighted_mastery_score, status,
		evidence_sufficiency, calculation_explanation, recommended_next_action,
		source_evidence_json, score_so_far, marked_average, marked_pieces, calculated_at
	) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb, $10, $11, $12, now())
	ON CONFLICT (learner_id, skill_code) DO UPDATE SET
		weighted_mastery_score  = EXCLUDED.weighted_mastery_score,
		status                  = EXCLUDED.status,
		evidence_sufficiency    = EXCLUDED.evidence_sufficiency,
		calculation_explanation = EXCLUDED.calculation_explanation,
		recommended_next_action = EXCLUDED.recommended_next_action,
		source_evidence_json    = EXCLUDED.source_evidence_json,
		score_so_far            = EXCLUDED.score_so_far,
		marked_average          = EXCLUDED.marked_average,
		marked_pieces           = EXCLUDED.marked_pieces,
		calculation_revision    = learner_skill_mastery.calculation_revision + 1,
		calculated_at           = now()`

// keepSkillSnapshots keeps each skill Python answered with for the learner, what changed and the gaps it found, all of it
// or none.
func keepSkillSnapshots(ctx context.Context, pool *pgxpool.Pool, learnerID int64, out map[string]any) error {
	skills, _ := out["skills"].([]any)
	return pgx.BeginFunc(ctx, pool, func(tx pgx.Tx) error {
		// A page and the dispatcher may work the same learner out at once: one change is kept once.
		if _, err := tx.Exec(ctx, `SELECT pg_advisory_xact_lock(hashtext('learner-mastery'), hashint8($1))`, learnerID); err != nil {
			return fmt.Errorf("wait for the learner's turn: %w", err)
		}
		codes := make([]string, 0, len(skills))
		for _, item := range skills {
			m, _ := item.(map[string]any)
			text := func(key string) string {
				s, _ := m[key].(string)
				return s
			}
			code := text("skill_id")
			if code == "" {
				continue
			}
			figure := func(key string) *float64 {
				if v, ok := m[key].(float64); ok {
					return &v
				}
				return nil
			}
			score, soFar, marked := figure("weighted_mastery_score"), figure("score_so_far"), figure("marked_average")
			pieces, _ := m["marked_pieces"].(float64)
			codes = append(codes, code)
			var evidenceAt *time.Time
			if at, err := time.Parse(time.RFC3339, text("latest_evidence_date")); err == nil {
				evidenceAt = &at
			}
			policy, _ := m["policy_version"].(float64)
			if _, err := tx.Exec(ctx, keepChangeSQL, learnerID, code, score, text("status"), max(1, int(policy)), evidenceAt); err != nil {
				return fmt.Errorf("keep how skill %s changed: %w", code, err)
			}
			sources, err := json.Marshal(m["source_evidence_ids"])
			if err != nil {
				return fmt.Errorf("sources of skill %s: %w", code, err)
			}
			if _, err := tx.Exec(ctx, keepSkillSQL, learnerID, code, text("subject_key"), score, text("status"), text("evidence_sufficiency"),
				text("calculation_explanation"), text("recommended_next_action"), string(sources), soFar, marked, int(pieces)); err != nil {
				return fmt.Errorf("keep skill %s: %w", code, err)
			}
		}
		return keepGaps(ctx, tx, learnerID, codes, out)
	})
}

func (h *Handler) getPolicies(w http.ResponseWriter, r *http.Request) {
	pol := h.activePolicy(r.Context())
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"active": pol})
}

func (h *Handler) updatePolicy(w http.ResponseWriter, r *http.Request) {
	user := h.userFrom(r.Context())
	role := strings.ToLower(strings.TrimSpace(user.Role))
	// §73: Only authorized platform/school academic administrators may modify mastery policies.
	if role != "admin" && role != "super_admin" && role != "platform_admin" && role != "academic_admin" {
		httpx.WriteError(w, http.StatusForbidden, "forbidden", "Only authorized academic administrators may update mastery policies.")
		return
	}
	var in PolicyPayload
	if err := json.NewDecoder(r.Body).Decode(&in); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "bad_request", "Invalid policy JSON.")
		return
	}
	if in.PolicyID == "" {
		in.PolicyID = "maple-uganda-ncdc-default"
	}
	aw := int(in.AssignmentWeight*100 + 0.5)
	ew := int(in.ExerciseWeight*100 + 0.5)
	pw := int(in.PastPaperWeight*100 + 0.5)
	if aw+ew+pw != 100 || aw < 0 || ew < 0 || pw < 0 {
		httpx.WriteError(w, http.StatusBadRequest, "invalid_weights", "Assignment, exercise, and past-paper weights must sum to 100%.")
		return
	}
	if h.client != nil {
		if valid, errs, err := h.client.ValidatePolicy(r.Context(), in); err == nil && !valid {
			httpx.WriteError(w, http.StatusBadRequest, "invalid_policy", strings.Join(errs, "; "))
			return
		}
	}
	if h.pool != nil {
		var nextVer int
		_ = h.pool.QueryRow(r.Context(), `SELECT COALESCE(MAX(version), 0) + 1 FROM mastery_policies WHERE policy_key = $1`, in.PolicyID).Scan(&nextVer)
		if nextVer <= 0 {
			nextVer = 1
		}
		_, _ = h.pool.Exec(r.Context(), `UPDATE mastery_policies SET is_active = false WHERE policy_key = $1`, in.PolicyID)
		_, err := h.pool.Exec(r.Context(), `
			INSERT INTO mastery_policies (
				policy_key, version, assignment_weight, exercise_weight, past_paper_weight,
				assignment_mastery_threshold, past_paper_mastery_threshold, overall_mastery_threshold,
				require_full_exercise_pass, min_assignment_mastery_pct, min_past_paper_mastery_pct,
				min_distinct_assignments, min_distinct_exercises, min_distinct_past_papers,
				is_active, approved_by
			) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, true, $15)
		`, in.PolicyID, nextVer, aw, ew, pw,
			in.AssignmentMasteryThreshold, in.PastPaperMasteryThreshold, in.OverallMasteryThreshold,
			in.RequireFullExercisePass, in.MinAssignmentMasteryPct, in.MinPastPaperMasteryPct,
			in.MinDistinctAssignments, in.MinDistinctExercises, in.MinDistinctPastPapers, user.ID)
		if err != nil {
			httpx.WriteError(w, http.StatusInternalServerError, "db_error", "Could not save mastery policy.")
			return
		}
		in.Version = nextVer
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"active": in})
}

func (h *Handler) teacherMastery(w http.ResponseWriter, r *http.Request) {
	user := h.userFrom(r.Context())
	role := strings.ToLower(strings.TrimSpace(user.Role))
	if role != "teacher" && role != "admin" && role != "institution" && role != "institution_admin" && role != "super_admin" {
		httpx.WriteError(w, http.StatusForbidden, "forbidden", "Teacher or school administrator access required.")
		return
	}
	rowsOut := make([]map[string]any, 0)
	if h.pool != nil {
		var (
			rows pgx.Rows
			err  error
		)
		if role == "admin" || role == "super_admin" {
			rows, err = h.pool.Query(ctxOrBg(r.Context()), `
				SELECT lsm.skill_code, lsm.subject_key,
				       COUNT(COALESCE(lsm.weighted_mastery_score, lsm.score_so_far)) AS learner_count,
				       COUNT(*) FILTER (WHERE lsm.status = 'mastered') AS mastered_count,
				       COUNT(*) FILTER (WHERE lsm.status IN ('getting_started','foundational','developing')) AS support_needed_count,
				       ROUND(AVG(lsm.weighted_mastery_score)::numeric, 1)::float8 AS avg_mastery
				FROM learner_skill_mastery lsm
				GROUP BY lsm.skill_code, lsm.subject_key
				ORDER BY avg_mastery ASC NULLS LAST, lsm.skill_code
				LIMIT 50
			`)
		} else {
			// §68: strictly the learners in this teacher's classes, and for a school leader the learners of their schools.
			rows, err = h.pool.Query(ctxOrBg(r.Context()), `
				SELECT lsm.skill_code, lsm.subject_key,
				       COUNT(COALESCE(lsm.weighted_mastery_score, lsm.score_so_far)) AS learner_count,
				       COUNT(*) FILTER (WHERE lsm.status = 'mastered') AS mastered_count,
				       COUNT(*) FILTER (WHERE lsm.status IN ('getting_started','foundational','developing')) AS support_needed_count,
				       ROUND(AVG(lsm.weighted_mastery_score)::numeric, 1)::float8 AS avg_mastery
				FROM learner_skill_mastery lsm
				WHERE lsm.learner_id IN (
					SELECT e.student_id FROM classes_classenrollment e
					JOIN classes_class c ON c.id = e.enrolled_class_id
					WHERE c.teacher_id = $1 AND e.status = 'active'
					UNION
					SELECT s.user_id FROM institutions_institutionmembership s
					JOIN institutions_institutionmembership lead ON lead.institution_id = s.institution_id
					WHERE lead.user_id = $1 AND lead.status = 'active' AND lead.role = ANY($2::text[])
					  AND s.role = 'student' AND s.status = 'active')
				GROUP BY lsm.skill_code, lsm.subject_key
				ORDER BY avg_mastery ASC NULLS LAST, lsm.skill_code
				LIMIT 50
			`, user.ID, roles.Leaders)
		}
		if err == nil {
			defer rows.Close()
			for rows.Next() {
				var skillCode, subKey string
				var total, mastered, support int
				var avg *float64 // nil while nobody's work has settled a score: never 0
				if rows.Scan(&skillCode, &subKey, &total, &mastered, &support, &avg) == nil {
					rowsOut = append(rowsOut, map[string]any{
						"skill_code":           skillCode,
						"subject_key":          subKey,
						"learners_assessed":    total,
						"mastered_count":       mastered,
						"support_needed_count": support,
						"average_mastery_pct":  avg,
					})
				}
			}
		}
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{
		"teacher_id": user.ID,
		"skills":     rowsOut,
	})
}

func (h *Handler) enqueueEvent(w http.ResponseWriter, r *http.Request) {
	user := h.userFrom(r.Context())
	role := strings.ToLower(strings.TrimSpace(user.Role))
	if role != "teacher" && role != "admin" && role != "super_admin" && role != "institution" && role != "institution_admin" {
		httpx.WriteError(w, http.StatusForbidden, "forbidden", "Only authorized staff or platform services may enqueue mastery events.")
		return
	}
	var body struct {
		EventID      string         `json:"event_id"`
		EventType    string         `json:"event_type"`
		AssessmentID string         `json:"assessment_id"`
		SkillID      string         `json:"skill_id"`
		SubjectKey   string         `json:"subject_key"`
		Revision     int            `json:"revision"`
		Payload      map[string]any `json:"payload"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil || body.EventID == "" || body.EventType == "" {
		httpx.WriteError(w, http.StatusBadRequest, "bad_request", "event_id and event_type are required.")
		return
	}
	if body.Revision <= 0 {
		body.Revision = 1
	}
	if h.pool != nil {
		rawPayload, _ := json.Marshal(body.Payload)
		_, _ = h.pool.Exec(r.Context(), `
			INSERT INTO analytics_processing_events (
				event_id, event_type, learner_id, assessment_id, skill_code, subject_key, revision, payload, status
			) VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, 'pending')
			ON CONFLICT (event_id) DO NOTHING
		`, body.EventID, body.EventType, user.ID, body.AssessmentID, body.SkillID, body.SubjectKey, body.Revision, string(rawPayload))
	}
	// Non-blocking response (§35): authoritative write committed; analytics recalculates asynchronously.
	httpx.WriteJSON(w, http.StatusAccepted, map[string]any{
		"event_id": body.EventID,
		"status":   "accepted",
	})
}

func ctxOrBg(ctx context.Context) context.Context {
	if ctx != nil {
		return ctx
	}
	return context.Background()
}
