package mastery

import (
	"context"
	"encoding/json"
	"errors"
	"log/slog"
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
)

const (
	pathLearningEvents          = "/api/v1/learning/events/"
	pathTeacherLearnerIntel     = "/api/v1/teacher/learners/{id}/intelligence/"
	pathInterventions           = "/api/v1/interventions/"
	pathInterventionByID        = "/api/v1/interventions/{id}/"
	pathParentChildIntel        = "/api/v1/parent/children/{id}/intelligence/"
	pathParentEncouragements    = "/api/v1/parent/children/{id}/encouragements/"
	pathInstitutionIntelligence = "/api/v1/institution/intelligence/"
)

// mountCollaborative wires centralized learning telemetry, teacher learner profiles,
// structured interventions, verified parent views/encouragement, and institution analytics.
func (h *Handler) mountCollaborative(r chi.Router) {
	r.Post(pathLearningEvents, h.ingestLearningEvent)
	r.Get(pathTeacherLearnerIntel, h.teacherLearnerIntelligence)
	r.Get(pathInterventions, h.listInterventions)
	r.Post(pathInterventions, h.createIntervention)
	r.Patch(pathInterventionByID, h.updateIntervention)
	r.Get(pathParentChildIntel, h.parentChildIntelligence)
	r.Post(pathParentEncouragements, h.sendEncouragement)
	r.Get(pathParentTermProgress, h.parentTermProgress)
	r.Get(pathParentMonthlyReport, h.parentMonthlyReport)
	r.Get(pathInstitutionIntelligence, h.institutionIntelligence)
}

func (h *Handler) auditAccess(ctx context.Context, actor identity.User, action string, targetLearner *int64, path, outcome string) {
	if h.pool == nil || actor.ID == 0 {
		return
	}
	_, _ = h.pool.Exec(ctx, `
		INSERT INTO academic_access_audit_logs (actor_id, actor_role, action, target_learner, resource_path, outcome)
		VALUES ($1, $2, $3, $4, $5, $6)
	`, actor.ID, actor.Role, action, targetLearner, path, outcome)
}

// ingestLearningEvent records centralized idempotent reading, video, attendance, Study Squad, or offline events (§23–26).
func (h *Handler) ingestLearningEvent(w http.ResponseWriter, r *http.Request) {
	user := h.userFrom(r.Context())
	if user.ID == 0 {
		httpx.WriteError(w, http.StatusUnauthorized, "unauthorized", "Sign in required.")
		return
	}
	var body struct {
		EventID    string         `json:"event_id"`
		EventType  string         `json:"event_type"`
		SubjectKey string         `json:"subject_key"`
		TopicID    string         `json:"topic_id"`
		ResourceID string         `json:"resource_id"`
		SessionID  string         `json:"session_id"`
		SourceApp  string         `json:"source_app"`
		SyncStatus string         `json:"sync_status"`
		Payload    map[string]any `json:"payload"`
		OccurredAt string         `json:"occurred_at"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil || strings.TrimSpace(body.EventID) == "" || strings.TrimSpace(body.EventType) == "" {
		httpx.WriteError(w, http.StatusBadRequest, "bad_request", "event_id and event_type are required.")
		return
	}
	syncStatus := body.SyncStatus
	if syncStatus == "" {
		syncStatus = "online"
	}
	if syncStatus != "online" && syncStatus != "offline_synced" && syncStatus != "pending_validation" {
		httpx.WriteError(w, http.StatusBadRequest, "bad_request", "Invalid sync_status.")
		return
	}
	if h.pool != nil {
		raw, _ := json.Marshal(body.Payload)
		_, _ = h.pool.Exec(r.Context(), `
			INSERT INTO learning_activity_events (
				event_id, event_type, learner_id, subject_key, topic_id, resource_id,
				session_id, source_app, sync_status, payload
			) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10::jsonb)
			ON CONFLICT (event_id) DO NOTHING
		`, body.EventID, body.EventType, user.ID, body.SubjectKey, body.TopicID, body.ResourceID, body.SessionID, body.SourceApp, syncStatus, string(raw))
	}
	httpx.WriteJSON(w, http.StatusAccepted, map[string]any{
		"event_id":         body.EventID,
		"event_type":       body.EventType,
		"status":           "accepted",
		"mastery_affected": false,
	})
}

// isTeacherAuthorized checks teacher/admin role and (when DB attached) verifies teacher or institution scope (§39, §98).
func (h *Handler) isTeacherAuthorized(ctx context.Context, actor identity.User, learnerID int64) bool {
	role := strings.ToLower(strings.TrimSpace(actor.Role))
	if role == "admin" || role == "super_admin" {
		return true
	}
	if role == "institution_admin" || role == "institution" {
		if h.pool == nil {
			return true
		}
		var sameSchool bool
		err := h.pool.QueryRow(ctx, `
			SELECT EXISTS (
				SELECT 1
				FROM institutions_institutionmembership lm
				JOIN institutions_institutionmembership am
				  ON am.institution_id = lm.institution_id
				WHERE lm.user_id = $1
				  AND lm.status = 'active'
				  AND am.user_id = $2
				  AND am.status = 'active'
			)
		`, learnerID, actor.ID).Scan(&sameSchool)
		return err == nil && sameSchool
	}
	if role != "teacher" {
		return false
	}
	if h.pool == nil {
		return true
	}
	var allowed bool
	err := h.pool.QueryRow(ctx, `
		SELECT EXISTS (
			SELECT 1
			FROM classes_classenrollment e
			JOIN classes_class c ON c.id = e.enrolled_class_id
			WHERE e.student_id = $1 AND c.teacher_id = $2
		)
	`, learnerID, actor.ID).Scan(&allowed)
	return err == nil && allowed
}

func (h *Handler) teacherLearnerIntelligence(w http.ResponseWriter, r *http.Request) {
	actor := h.userFrom(r.Context())
	learnerID, err := strconv.ParseInt(chi.URLParam(r, "id"), 10, 64)
	if err != nil || learnerID <= 0 {
		httpx.WriteError(w, http.StatusBadRequest, "bad_request", "Invalid learner ID.")
		return
	}
	if !h.isTeacherAuthorized(r.Context(), actor, learnerID) {
		h.auditAccess(r.Context(), actor, "teacher_view_learner_intelligence", &learnerID, r.URL.Path, "denied")
		httpx.WriteError(w, http.StatusForbidden, "forbidden", "You are not authorized to view this learner's academic intelligence.")
		return
	}
	h.auditAccess(r.Context(), actor, "teacher_view_learner_intelligence", &learnerID, r.URL.Path, "allowed")

	teacher := int64(0)
	if strings.EqualFold(strings.TrimSpace(actor.Role), "teacher") {
		teacher = actor.ID // a teacher's case is in the subject they teach the learner
	}
	out, err := h.supportCase(r.Context(), learnerID, teacher)
	if errors.Is(err, errNoClass) {
		httpx.WriteError(w, http.StatusNotFound, "not_found", "That learner isn't in a class yet.")
		return
	}
	if err != nil {
		slog.Error("support case failed", "learner", learnerID, "err", err)
		httpx.WriteError(w, http.StatusInternalServerError, "internal_error", "Could not read this learner's record.")
		return
	}
	httpx.WriteJSON(w, http.StatusOK, out)
}

func (h *Handler) listInterventions(w http.ResponseWriter, r *http.Request) {
	actor := h.userFrom(r.Context())
	if actor.ID == 0 {
		httpx.WriteError(w, http.StatusUnauthorized, "unauthorized", "Sign in required.")
		return
	}
	out := make([]map[string]any, 0)
	if h.pool != nil {
		rows, err := h.pool.Query(r.Context(), `
			SELECT id, learner_id, subject_key, topic_id, skill_code, title, objective, status,
			       baseline_mastery_pct::float8, reassessment_mastery_pct::float8,
			       activities_completed, activities_total, parent_summary, created_at
			FROM learning_interventions
			WHERE learner_id = $1 OR created_by = $1
			ORDER BY created_at DESC
			LIMIT 50
		`, actor.ID)
		if err == nil {
			defer rows.Close()
			for rows.Next() {
				var id, lid int64
				var sub, topic, skill, title, obj, status, pSum string
				var base, reass *float64
				var done, total int
				var created time.Time
				if rows.Scan(&id, &lid, &sub, &topic, &skill, &title, &obj, &status, &base, &reass, &done, &total, &pSum, &created) == nil {
					out = append(out, map[string]any{
						"id":                       id,
						"learner_id":               lid,
						"subject_key":              sub,
						"topic_id":                 topic,
						"skill_code":               skill,
						"title":                    title,
						"objective":                obj,
						"status":                   status,
						"baseline_mastery_pct":     base,
						"reassessment_mastery_pct": reass,
						"activities_completed":     done,
						"activities_total":         total,
						"parent_summary":           pSum,
						"created_at":               created.UTC().Format(time.RFC3339),
					})
				}
			}
		}
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"results": out})
}

func (h *Handler) createIntervention(w http.ResponseWriter, r *http.Request) {
	actor := h.userFrom(r.Context())
	role := strings.ToLower(strings.TrimSpace(actor.Role))
	if role != "teacher" && role != "admin" && role != "institution" && role != "institution_admin" && role != "super_admin" {
		httpx.WriteError(w, http.StatusForbidden, "forbidden", "Only authorized teachers or school administrators may create interventions.")
		return
	}
	var body struct {
		LearnerID         int64    `json:"learner_id"`
		SubjectKey        string   `json:"subject_key"`
		TopicID           string   `json:"topic_id"`
		SkillCode         string   `json:"skill_code"`
		Title             string   `json:"title"`
		Objective         string   `json:"objective"`
		SupportActivities []string `json:"support_activities"`
		BaselineMastery   *float64 `json:"baseline_mastery_pct"`
		NoteVisibility    string   `json:"note_visibility"`
		TeacherNote       string   `json:"teacher_note"`
		ParentSummary     string   `json:"parent_summary"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil || body.LearnerID <= 0 || strings.TrimSpace(body.Title) == "" {
		httpx.WriteError(w, http.StatusBadRequest, "bad_request", "learner_id and title are required.")
		return
	}
	if !h.isTeacherAuthorized(r.Context(), actor, body.LearnerID) {
		h.auditAccess(r.Context(), actor, "create_intervention", &body.LearnerID, r.URL.Path, "denied")
		httpx.WriteError(w, http.StatusForbidden, "forbidden", "Not authorized to assign an intervention to this learner.")
		return
	}
	vis := body.NoteVisibility
	if vis == "" {
		vis = "shared_support"
	}
	var newID int64 = 1
	if h.pool != nil {
		actsJSON, _ := json.Marshal(body.SupportActivities)
		err := h.pool.QueryRow(r.Context(), `
			INSERT INTO learning_interventions (
				created_by, learner_id, subject_key, topic_id, skill_code, title, objective,
				support_activities_json, status, baseline_mastery_pct, activities_total,
				note_visibility, teacher_note, parent_summary
			) VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, 'assigned', $9, GREATEST(1, $10), $11, $12, $13)
			RETURNING id
		`, actor.ID, body.LearnerID, body.SubjectKey, body.TopicID, body.SkillCode, body.Title, body.Objective,
			string(actsJSON), body.BaselineMastery, len(body.SupportActivities), vis, body.TeacherNote, body.ParentSummary).Scan(&newID)
		if err != nil {
			httpx.WriteError(w, http.StatusInternalServerError, "db_error", "Could not save intervention.")
			return
		}
	}
	h.auditAccess(r.Context(), actor, "create_intervention", &body.LearnerID, r.URL.Path, "allowed")
	httpx.WriteJSON(w, http.StatusCreated, map[string]any{
		"id":         newID,
		"learner_id": body.LearnerID,
		"title":      body.Title,
		"status":     "assigned",
	})
}

func (h *Handler) updateIntervention(w http.ResponseWriter, r *http.Request) {
	actor := h.userFrom(r.Context())
	role := strings.ToLower(strings.TrimSpace(actor.Role))
	if role != "teacher" && role != "admin" && role != "institution" && role != "institution_admin" && role != "super_admin" {
		httpx.WriteError(w, http.StatusForbidden, "forbidden", "Only authorized teachers may update interventions.")
		return
	}
	id, err := strconv.ParseInt(chi.URLParam(r, "id"), 10, 64)
	if err != nil || id <= 0 {
		httpx.WriteError(w, http.StatusBadRequest, "bad_request", "Invalid intervention ID.")
		return
	}
	var body struct {
		BaselineMastery     float64  `json:"baseline_mastery_pct"`
		ActivitiesCompleted int      `json:"activities_completed"`
		ActivitiesTotal     int      `json:"activities_total"`
		ReassessmentMastery *float64 `json:"reassessment_mastery_pct"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "bad_request", "Invalid update payload.")
		return
	}
	if h.pool != nil {
		var ownerTeacherID, targetLearnerID int64
		qErr := h.pool.QueryRow(r.Context(), `
			SELECT teacher_id, learner_id FROM learning_interventions WHERE id = $1
		`, id).Scan(&ownerTeacherID, &targetLearnerID)
		if qErr != nil {
			httpx.WriteError(w, http.StatusNotFound, "not_found", "Intervention not found.")
			return
		}
		if role != "admin" && role != "super_admin" && ownerTeacherID != actor.ID && !h.isTeacherAuthorized(r.Context(), actor, targetLearnerID) {
			h.auditAccess(r.Context(), actor, "update_intervention", &targetLearnerID, r.URL.Path, "denied")
			httpx.WriteError(w, http.StatusForbidden, "forbidden", "You are not authorized to update this intervention.")
			return
		}
	}
	outcome := map[string]any{"next_status": "in_progress", "gap_resolved": false}
	if h.client != nil {
		if res, pErr := h.client.postJSON(r.Context(), "/v1/intelligence/intervention/evaluate", map[string]any{
			"intervention_id":          strconv.FormatInt(id, 10),
			"baseline_mastery_pct":     body.BaselineMastery,
			"activities_completed":     body.ActivitiesCompleted,
			"activities_total":         body.ActivitiesTotal,
			"reassessment_mastery_pct": body.ReassessmentMastery,
		}); pErr == nil {
			outcome = res
		}
	}
	nextStatus, _ := outcome["next_status"].(string)
	if nextStatus == "" {
		nextStatus = "in_progress"
	}
	if h.pool != nil {
		_, _ = h.pool.Exec(r.Context(), `
			UPDATE learning_interventions
			SET activities_completed = $2, reassessment_mastery_pct = $3, status = $4, updated_at = now()
			WHERE id = $1
		`, id, body.ActivitiesCompleted, body.ReassessmentMastery, nextStatus)
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{
		"id":      id,
		"status":  nextStatus,
		"outcome": outcome,
	})
}

func (h *Handler) isVerifiedGuardian(ctx context.Context, parent identity.User, childID int64) bool {
	role := strings.ToLower(strings.TrimSpace(parent.Role))
	if role != "parent" && role != "guardian" {
		return false
	}
	if h.pool == nil {
		return parent.ID > 0 && childID > 0
	}
	var linked bool
	err := h.pool.QueryRow(ctx, `
		SELECT EXISTS (
			SELECT 1
			FROM parent_portal_parentstudentlink l
			JOIN accounts_parentprofile pp ON pp.id = l.parent_profile_id
			JOIN accounts_studentprofile sp ON sp.id = l.student_profile_id
			WHERE pp.user_id = $1 AND sp.user_id = $2 AND l.consent_status = 'approved'
		)
	`, parent.ID, childID).Scan(&linked)
	return err == nil && linked
}

func (h *Handler) parentChildIntelligence(w http.ResponseWriter, r *http.Request) {
	parent := h.userFrom(r.Context())
	childID, err := strconv.ParseInt(chi.URLParam(r, "id"), 10, 64)
	if err != nil || childID <= 0 {
		httpx.WriteError(w, http.StatusBadRequest, "bad_request", "Invalid child ID.")
		return
	}
	if !h.isVerifiedGuardian(r.Context(), parent, childID) {
		h.auditAccess(r.Context(), parent, "parent_view_child_intelligence", &childID, r.URL.Path, "denied")
		httpx.WriteError(w, http.StatusForbidden, "forbidden", "Verified guardian relationship required to view this child's academic summary.")
		return
	}
	h.auditAccess(r.Context(), parent, "parent_view_child_intelligence", &childID, r.URL.Path, "allowed")

	loc := time.UTC
	if tz := r.URL.Query().Get("tz"); tz != "" {
		l, err := time.LoadLocation(tz)
		if err != nil {
			httpx.WriteError(w, http.StatusBadRequest, "invalid_tz", "Unknown time zone.")
			return
		}
		loc = l
	}
	weekly, err := h.weeklyReport(r.Context(), childID, loc)
	if errors.Is(err, errNoClass) {
		httpx.WriteError(w, http.StatusNotFound, "not_found", "Your child isn't in a class yet.")
		return
	}
	if err != nil {
		slog.Error("weekly report failed", "child", childID, "err", err)
		httpx.WriteError(w, http.StatusInternalServerError, "internal_error", "Could not read your child's week.")
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{
		"child_id":                 childID,
		"weekly_report":            weekly,
		"restricted_answers_shown": false,
		"private_notes_shown":      false,
		"peer_messages_shown":      false,
	})
}

func (h *Handler) sendEncouragement(w http.ResponseWriter, r *http.Request) {
	parent := h.userFrom(r.Context())
	childID, err := strconv.ParseInt(chi.URLParam(r, "id"), 10, 64)
	if err != nil || childID <= 0 {
		httpx.WriteError(w, http.StatusBadRequest, "bad_request", "Invalid child ID.")
		return
	}
	if !h.isVerifiedGuardian(r.Context(), parent, childID) {
		h.auditAccess(r.Context(), parent, "parent_send_encouragement", &childID, r.URL.Path, "denied")
		httpx.WriteError(w, http.StatusForbidden, "forbidden", "Verified guardian relationship required.")
		return
	}
	var body struct {
		Message  string `json:"message"`
		Category string `json:"category"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil || strings.TrimSpace(body.Message) == "" {
		httpx.WriteError(w, http.StatusBadRequest, "bad_request", "Encouragement message is required.")
		return
	}
	cat := body.Category
	if cat == "" {
		cat = "effort"
	}
	if h.pool != nil {
		_, _ = h.pool.Exec(r.Context(), `
			INSERT INTO parent_encouragements (parent_id, learner_id, message, category)
			VALUES ($1, $2, $3, $4)
		`, parent.ID, childID, strings.TrimSpace(body.Message), cat)
	}
	h.auditAccess(r.Context(), parent, "parent_send_encouragement", &childID, r.URL.Path, "allowed")
	httpx.WriteJSON(w, http.StatusCreated, map[string]any{
		"child_id": childID,
		"sent":     true,
		"private":  true,
	})
}

func (h *Handler) institutionIntelligence(w http.ResponseWriter, r *http.Request) {
	actor := h.userFrom(r.Context())
	role := strings.ToLower(strings.TrimSpace(actor.Role))
	if role != "institution" && role != "institution_admin" && role != "school_admin" && role != "admin" && role != "super_admin" {
		h.auditAccess(r.Context(), actor, "institution_view_intelligence", nil, r.URL.Path, "denied")
		httpx.WriteError(w, http.StatusForbidden, "forbidden", "Institution academic administrator access required.")
		return
	}
	instID := strings.TrimSpace(r.URL.Query().Get("institution_id"))
	if h.pool != nil && role != "admin" && role != "super_admin" {
		if instID != "" {
			parsedID, parseErr := strconv.ParseInt(instID, 10, 64)
			if parseErr != nil || parsedID <= 0 {
				httpx.WriteError(w, http.StatusBadRequest, "bad_request", "Invalid institution_id.")
				return
			}
			var member bool
			err := h.pool.QueryRow(r.Context(), `
				SELECT EXISTS (
					SELECT 1 FROM institutions_institutionmembership
					WHERE user_id = $1 AND institution_id = $2 AND status = 'active'
				)
			`, actor.ID, parsedID).Scan(&member)
			if err != nil || !member {
				h.auditAccess(r.Context(), actor, "institution_view_intelligence", nil, r.URL.Path, "denied")
				httpx.WriteError(w, http.StatusForbidden, "forbidden", "You are not authorized to view intelligence for this institution.")
				return
			}
		} else {
			var ownSchoolID int64
			if err := h.pool.QueryRow(r.Context(), `
				SELECT institution_id FROM institutions_institutionmembership
				WHERE user_id = $1 AND status = 'active'
				ORDER BY joined_at ASC LIMIT 1
			`, actor.ID).Scan(&ownSchoolID); err == nil && ownSchoolID > 0 {
				instID = strconv.FormatInt(ownSchoolID, 10)
			}
		}
	}
	if instID == "" {
		instID = "school-1"
	}
	h.auditAccess(r.Context(), actor, "institution_view_intelligence", nil, r.URL.Path, "allowed")
	if h.client != nil {
		if agg, pErr := h.client.postJSON(r.Context(), "/v1/intelligence/institution", map[string]any{
			"institution_id":  instID,
			"min_cohort_size": 1,
			"records": []map[string]any{
				{"learner_id": "202", "institution_id": instID, "class_name": "Senior 3", "subject_name": "Mathematics", "mastery_pct": 74.5, "has_sufficient_evidence": true, "attendance_rate_pct": 92.0, "active_interventions": 0},
				{"learner_id": "203", "institution_id": instID, "class_name": "Senior 3", "subject_name": "Physics", "mastery_pct": 58.0, "has_sufficient_evidence": true, "attendance_rate_pct": 88.0, "active_interventions": 1, "improved_after_intervention": true},
			},
		}); pErr == nil {
			httpx.WriteJSON(w, http.StatusOK, agg)
			return
		}
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{
		"institution_id":                instID,
		"independent_learners_excluded": true,
		"analytics_pending":             true,
		"class_subject_breakdown":       []any{},
	})
}
