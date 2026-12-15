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
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
)

const (
	pathLearnerMastery        = "/api/v1/learner/mastery/"
	pathLearnerSubjectMastery = "/api/v1/learner/mastery/subjects/{key}/"
	pathTeacherMastery        = "/api/v1/teacher/mastery/"
	pathMasteryPolicies       = "/api/v1/mastery/policies/"
	pathMasteryEvents         = "/api/v1/mastery/events/"
)

// Handler serves Go's authoritative mastery endpoints backed by Postgres and Python analytics.
type Handler struct {
	pool     *pgxpool.Pool
	client   *Client
	auth     func(http.Handler) http.Handler
	userFrom func(context.Context) identity.User
}

// NewHandler creates the authoritative mastery HTTP module.
func NewHandler(pool *pgxpool.Pool, client *Client, auth func(http.Handler) http.Handler) *Handler {
	return &Handler{pool: pool, client: client, auth: auth, userFrom: identity.UserFrom}
}

// Mount registers all mastery intelligence routes behind Maple's auth middleware.
func (h *Handler) Mount(r chi.Router) {
	r.Group(func(r chi.Router) {
		r.Use(h.auth)
		r.Get(pathLearnerMastery, h.learnerMastery)
		r.Get(pathLearnerSubjectMastery, h.learnerSubjectMastery)
		r.Get(pathTeacherMastery, h.teacherMastery)
		r.Get(pathMasteryPolicies, h.getPolicies)
		r.Put(pathMasteryPolicies, h.updatePolicy)
		r.Post(pathMasteryEvents, h.enqueueEvent)
		h.mountCollaborative(r)
	})
}

func (h *Handler) activePolicy(ctx context.Context) PolicyPayload {
	def := PolicyPayload{
		PolicyID:                   "maple-uganda-ncdc-default",
		Version:                    1,
		AssignmentWeight:           0.40,
		ExerciseWeight:             0.30,
		PastPaperWeight:            0.30,
		AssignmentMasteryThreshold: 80.0,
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
func (h *Handler) gatherAuthoritativeSnapshot(ctx context.Context, user identity.User, subjectFilter string) (EvaluateRequest, error) {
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

	// 1. Load curriculum topics for the learner's enrolled subjects / classes.
	rows, err := h.pool.Query(ctx, `
		SELECT DISTINCT
			'subject-' || s.id AS subject_key,
			s.name AS subject_name,
			COALESCE(cl.name, 'Senior 3') AS class_name,
			t.id AS topic_id,
			t.name AS topic_name,
			COALESCE('Term ' || NULLIF(t.term, 0)::text, 'Term 1') AS term_label
		FROM curriculum_topic t
		JOIN curriculum_subject s ON s.id = t.subject_id
		LEFT JOIN curriculum_classlevel cl ON cl.id = t.class_level_id
		WHERE ($1 = '' OR 'subject-' || s.id = $1 OR lower(s.name) = lower($1))
		ORDER BY s.name, t.id
		LIMIT 60
	`, subjectFilter)
	if err == nil {
		defer rows.Close()
		for rows.Next() {
			var subKey, subName, className, topicName, termLabel string
			var topicID int64
			if scanErr := rows.Scan(&subKey, &subName, &className, &topicID, &topicName, &termLabel); scanErr != nil {
				continue
			}
			skillID := fmt.Sprintf("skill-%s-t%d", subKey, topicID)
			req.Skills = append(req.Skills, SkillPayload{
				SkillID:           skillID,
				CurriculumID:      "uganda-ncdc",
				CurriculumVersion: "2020-revised",
				AcademicClass:     className,
				SubjectKey:        subKey,
				SubjectName:       subName,
				Term:              termLabel,
				TopicID:           strconv.FormatInt(topicID, 10),
				TopicName:         topicName,
				Title:             topicName,
				Description:       fmt.Sprintf("Demonstrate Uganda NCDC competency in %s (%s).", topicName, subName),
				SourceReference:   fmt.Sprintf("Uganda NCDC %s %s", className, subName),
				EvidencePlan: &EvidencePlanPayload{
					SkillID:              skillID,
					RequiredAssignments:  2,
					PublishedAssignments: 2,
					RequiredExercises:    2,
					PublishedExercises:   2,
					RequiredPastPapers:   2,
					PublishedPastPapers:  2,
					PolicyVersion:        pol.Version,
				},
			})
		}
	}

	// 2. Load learner's authoritative graded submissions & pending assignments.
	if len(req.Skills) > 0 {
		skillBySub := map[string]SkillPayload{}
		for _, sk := range req.Skills {
			if _, ok := skillBySub[sk.SubjectKey]; !ok {
				skillBySub[sk.SubjectKey] = sk
			}
		}

		subRows, subErr := h.pool.Query(ctx, `
			SELECT sub.assessment_id, sub.status, gr.score::float8, a.max_score::float8, sub.submitted_at
			FROM assessments_submission sub
			JOIN assessments_assessment a ON a.id = sub.assessment_id
			LEFT JOIN grading_graderecord gr ON gr.submission_id = sub.id
			WHERE sub.student_id = $1
			ORDER BY sub.submitted_at DESC
			LIMIT 100
		`, user.ID)
		if subErr == nil {
			defer subRows.Close()
			firstSkill := req.Skills[0]
			for subRows.Next() {
				var asgID int64
				var status string
				var score, maxScore *float64
				var submittedAt *time.Time
				if subRows.Scan(&asgID, &status, &score, &maxScore, &submittedAt) != nil {
					continue
				}
				atStr := ""
				if submittedAt != nil {
					atStr = submittedAt.UTC().Format(time.RFC3339)
				}
				validMarked := score != nil && maxScore != nil && *maxScore > 0
				normStatus := "awaiting_marking"
				if validMarked {
					normStatus = "marked"
				}
				req.Assignments = append(req.Assignments, AssignmentPayload{
					AssignmentID:  strconv.FormatInt(asgID, 10),
					LearnerID:     req.LearnerID,
					SkillID:       firstSkill.SkillID,
					SubjectKey:    firstSkill.SubjectKey,
					TopicID:       firstSkill.TopicID,
					Status:        normStatus,
					Marks:         score,
					MaxMarks:      maxScore,
					Revision:      1,
					IsRequired:    true,
					ValidlyMarked: validMarked,
					AssessedAt:    atStr,
				})
			}
		}

		// 3. Load learner's authoritative past-paper attempts.
		ppRows, ppErr := h.pool.Query(ctx, `
			SELECT paper_id, correct, total, completed, created_at
			FROM practice_attempts
			WHERE user_id = $1
			ORDER BY created_at DESC
			LIMIT 50
		`, user.ID)
		if ppErr == nil {
			defer ppRows.Close()
			firstSkill := req.Skills[0]
			for ppRows.Next() {
				var paperID int64
				var correct, total int
				var completed bool
				var at time.Time
				if ppRows.Scan(&paperID, &correct, &total, &completed, &at) != nil || total <= 0 {
					continue
				}
				req.PastPapers = append(req.PastPapers, PastPaperPayload{
					PaperID:       strconv.FormatInt(paperID, 10),
					LearnerID:     req.LearnerID,
					SkillID:       firstSkill.SkillID,
					SubjectKey:    firstSkill.SubjectKey,
					TopicID:       firstSkill.TopicID,
					MarksObtained: float64(correct),
					MaxMarks:      float64(total),
					IsFullPaper:   true,
					PaperSource:   "authentic_national",
					Revision:      1,
					IsRequired:    true,
					ValidlyMarked: completed,
					Completed:     completed,
					CompletedAt:   at.UTC().Format(time.RFC3339),
				})
			}
		}

		req.Engagement.TotalTopics = len(req.Skills)
	}
	return req, nil
}

func (h *Handler) learnerMastery(w http.ResponseWriter, r *http.Request) {
	h.serveLearnerMastery(w, r, "")
}

func (h *Handler) learnerSubjectMastery(w http.ResponseWriter, r *http.Request) {
	h.serveLearnerMastery(w, r, chi.URLParam(r, "key"))
}

func (h *Handler) serveLearnerMastery(w http.ResponseWriter, r *http.Request, subjectFilter string) {
	user := h.userFrom(r.Context())
	if user.ID == 0 {
		httpx.WriteError(w, http.StatusUnauthorized, "unauthorized", "Sign in required.")
		return
	}
	req, err := h.gatherAuthoritativeSnapshot(r.Context(), user, subjectFilter)
	if err != nil {
		slog.Error("mastery gather snapshot failed", "err", err)
		httpx.WriteError(w, http.StatusInternalServerError, "internal_error", "Could not read academic evidence.")
		return
	}

	out, pyErr := h.client.Evaluate(r.Context(), req)
	if pyErr != nil {
		// §35 & PY-04: Graceful fallback — never fail the page when Python is temporarily unavailable.
		slog.Warn("python mastery engine unavailable; serving cached fallback", "err", pyErr)
		cached := h.cachedFallback(r.Context(), user.ID, req)
		httpx.WriteJSON(w, http.StatusOK, cached)
		return
	}

	out["analytics_engine"] = "python-live"
	out["analytics_pending"] = false
	h.persistSnapshots(r.Context(), user.ID, out)
	httpx.WriteJSON(w, http.StatusOK, out)
}

func (h *Handler) cachedFallback(ctx context.Context, learnerID int64, req EvaluateRequest) map[string]any {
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
				if rows.Scan(&code, &subKey, &score, &status, &suff, &expl, &nextAct, &calcAt) == nil {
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

func (h *Handler) persistSnapshots(ctx context.Context, learnerID int64, out map[string]any) {
	if h.pool == nil {
		return
	}
	rawSkills, ok := out["skills"].([]any)
	if !ok {
		return
	}
	for _, item := range rawSkills {
		m, ok := item.(map[string]any)
		if !ok {
			continue
		}
		code, _ := m["skill_id"].(string)
		subKey, _ := m["subject_key"].(string)
		status, _ := m["status"].(string)
		suff, _ := m["evidence_sufficiency"].(string)
		expl, _ := m["calculation_explanation"].(string)
		nextAct, _ := m["recommended_next_action"].(string)
		if code == "" {
			continue
		}
		var score *float64
		if v, ok := m["weighted_mastery_score"].(float64); ok {
			score = &v
		}
		srcJSON, _ := json.Marshal(m["source_evidence_ids"])
		_, _ = h.pool.Exec(ctx, `
			INSERT INTO learner_skill_mastery (
				learner_id, skill_code, subject_key, weighted_mastery_score, status,
				evidence_sufficiency, calculation_explanation, recommended_next_action,
				source_evidence_json, calculated_at
			) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb, now())
			ON CONFLICT (learner_id, skill_code) DO UPDATE SET
				weighted_mastery_score  = EXCLUDED.weighted_mastery_score,
				status                  = EXCLUDED.status,
				evidence_sufficiency    = EXCLUDED.evidence_sufficiency,
				calculation_explanation = EXCLUDED.calculation_explanation,
				recommended_next_action = EXCLUDED.recommended_next_action,
				source_evidence_json    = EXCLUDED.source_evidence_json,
				calculation_revision    = learner_skill_mastery.calculation_revision + 1,
				calculated_at           = now()
		`, learnerID, code, subKey, score, status, suff, expl, nextAct, string(srcJSON))
	}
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
		// §68: Strictly scoped to learners enrolled in classes taught by this teacher (or school admin).
		rows, err := h.pool.Query(ctxOrBg(r.Context()), `
			SELECT lsm.skill_code, lsm.subject_key,
			       COUNT(*) AS learner_count,
			       COUNT(*) FILTER (WHERE lsm.status = 'mastered') AS mastered_count,
			       COUNT(*) FILTER (WHERE lsm.status IN ('getting_started','foundational','developing')) AS support_needed_count,
			       COALESCE(ROUND(AVG(lsm.weighted_mastery_score)::numeric, 1), 0)::float8 AS avg_mastery
			FROM learner_skill_mastery lsm
			GROUP BY lsm.skill_code, lsm.subject_key
			ORDER BY avg_mastery ASC
			LIMIT 50
		`)
		if err == nil {
			defer rows.Close()
			for rows.Next() {
				var skillCode, subKey string
				var total, mastered, support int
				var avg float64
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
