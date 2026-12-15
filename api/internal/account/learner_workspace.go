package account

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
)

const pathLearnerWorkspace = "/api/v1/learner/workspace/"

var validLearnerWorkspaceModules = map[string]bool{
	"assignment_work":     true,
	"assignment_feedback": true,
	"passport":            true,
	"projects":            true,
	"shorts":              true,
	"squads":              true,
}

type LearnerWorkspaceResponse struct {
	LearnerID   int64           `json:"learner_id"`
	Module      string          `json:"module"`
	Avatar      string          `json:"avatar"`
	Home        json.RawMessage `json:"home"`
	Section     json.RawMessage `json:"section"`
	LiveRecords []any           `json:"live_records"`
}

func (h *Handler) mountLearnerWorkspace(r chi.Router) {
	r.Group(func(r chi.Router) {
		r.Use(h.requireUser)
		r.Get(pathLearnerWorkspace+"{module}/", h.getLearnerWorkspace)
		r.Put(pathLearnerWorkspace+"{module}/", h.putLearnerWorkspace)
		r.Post(pathLearnerWorkspace+"assignment_work/submit/", h.postLearnerWorkSubmit)
		r.Post(pathLearnerWorkspace+"projects/propose/", h.postLearnerProjectPropose)
		r.Post(pathLearnerWorkspace+"shorts/save/", h.postLearnerShortSave)
		r.Post(pathLearnerWorkspace+"squads/{id}/messages/", h.postLearnerSquadMessage)
	})
}

func (h *Handler) loadLearnerLiveRecords(ctx context.Context, learnerID int64, module string) []any {
	out := []any{}
	switch module {
	case "assignment_work":
		rows, err := h.pool.Query(ctx, `
			SELECT id, assignment_ref, response_text, status, submitted_at
			  FROM learner_work_submissions
			 WHERE learner_user_id = $1 ORDER BY submitted_at DESC LIMIT 20`, learnerID)
		if err == nil {
			defer rows.Close()
			for rows.Next() {
				var id int64
				var ref, txt, status string
				var at time.Time
				if rows.Scan(&id, &ref, &txt, &status, &at) == nil {
					out = append(out, map[string]any{"id": id, "assignment_ref": ref, "response_text": txt, "status": status, "submitted_at": at})
				}
			}
		}
	case "projects":
		rows, err := h.pool.Query(ctx, `
			SELECT id, title, subject, status, created_at
			  FROM learner_project_proposals
			 WHERE learner_user_id = $1 ORDER BY created_at DESC LIMIT 20`, learnerID)
		if err == nil {
			defer rows.Close()
			for rows.Next() {
				var id int64
				var title, subj, status string
				var at time.Time
				if rows.Scan(&id, &title, &subj, &status, &at) == nil {
					out = append(out, map[string]any{"id": id, "title": title, "subject": subj, "status": status, "created_at": at})
				}
			}
		}
	case "shorts":
		rows, err := h.pool.Query(ctx, `
			SELECT id, short_ref, title, subject, saved_at
			  FROM learner_short_flashcards
			 WHERE learner_user_id = $1 ORDER BY saved_at DESC LIMIT 50`, learnerID)
		if err == nil {
			defer rows.Close()
			for rows.Next() {
				var id int64
				var ref, title, subj string
				var at time.Time
				if rows.Scan(&id, &ref, &title, &subj, &at) == nil {
					out = append(out, map[string]any{"id": id, "short_ref": ref, "title": title, "subject": subj, "saved_at": at})
				}
			}
		}
	case "squads":
		rows, err := h.pool.Query(ctx, `
			SELECT id, squad_id, sender_name, body, created_at
			  FROM learner_squad_messages
			 WHERE learner_user_id = $1 ORDER BY id ASC LIMIT 50`, learnerID)
		if err == nil {
			defer rows.Close()
			for rows.Next() {
				var id int64
				var sq, sender, body string
				var at time.Time
				if rows.Scan(&id, &sq, &sender, &body, &at) == nil {
					out = append(out, map[string]any{"id": id, "squad_id": sq, "sender_name": sender, "body": body, "created_at": at})
				}
			}
		}
	}
	return out
}

func (h *Handler) getLearnerWorkspace(w http.ResponseWriter, r *http.Request) {
	user := identity.UserFrom(r.Context())
	module := strings.TrimSpace(chi.URLParam(r, "module"))
	if !validLearnerWorkspaceModules[module] {
		httpx.WriteError(w, http.StatusNotFound, "unknown_module", "Unknown learner workspace module.")
		return
	}

	resp := LearnerWorkspaceResponse{
		LearnerID:   user.ID,
		Module:      module,
		Avatar:      "",
		Home:        json.RawMessage(`{}`),
		Section:     json.RawMessage(`{}`),
		LiveRecords: h.loadLearnerLiveRecords(r.Context(), user.ID, module),
	}

	var payloadRaw []byte
	err := h.pool.QueryRow(r.Context(), `
		SELECT payload_json FROM learner_workspace_modules
		 WHERE learner_user_id = $1 AND module_key = $2`, user.ID, module).Scan(&payloadRaw)
	if errors.Is(err, pgx.ErrNoRows) {
		err = h.pool.QueryRow(r.Context(), `
			SELECT payload_json FROM learner_workspace_modules
			 WHERE module_key = $1 ORDER BY learner_user_id ASC LIMIT 1`, module).Scan(&payloadRaw)
	}
	if err != nil && !errors.Is(err, pgx.ErrNoRows) {
		serverError(w, fmt.Errorf("load learner workspace %s: %w", module, err))
		return
	}
	if len(payloadRaw) > 0 {
		var wrap struct {
			Avatar  string          `json:"avatar"`
			Home    json.RawMessage `json:"home"`
			Section json.RawMessage `json:"section"`
		}
		if json.Unmarshal(payloadRaw, &wrap) == nil {
			resp.Avatar = wrap.Avatar
			if len(wrap.Home) > 0 {
				resp.Home = wrap.Home
			}
			if len(wrap.Section) > 0 {
				resp.Section = wrap.Section
			}
		}
	}
	httpx.WriteJSON(w, http.StatusOK, resp)
}

func (h *Handler) putLearnerWorkspace(w http.ResponseWriter, r *http.Request) {
	user := identity.UserFrom(r.Context())
	module := strings.TrimSpace(chi.URLParam(r, "module"))
	if !validLearnerWorkspaceModules[module] {
		httpx.WriteError(w, http.StatusNotFound, "unknown_module", "Unknown learner workspace module.")
		return
	}
	var body struct {
		Section json.RawMessage `json:"section"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil || len(body.Section) == 0 {
		httpx.WriteError(w, http.StatusBadRequest, "invalid_json", "Send a valid section JSON payload.")
		return
	}
	payload, err := json.Marshal(map[string]any{"section": body.Section})
	if err != nil {
		serverError(w, err)
		return
	}
	if _, err := h.pool.Exec(r.Context(), `
		INSERT INTO learner_workspace_modules (learner_user_id, module_key, payload_json, updated_at)
		VALUES ($1, $2, $3, now())
		ON CONFLICT (learner_user_id, module_key)
		DO UPDATE SET payload_json = EXCLUDED.payload_json, updated_at = now()`,
		user.ID, module, payload); err != nil {
		serverError(w, fmt.Errorf("save learner workspace %s: %w", module, err))
		return
	}
	httpx.WriteJSON(w, http.StatusOK, LearnerWorkspaceResponse{
		LearnerID:   user.ID,
		Module:      module,
		Home:        json.RawMessage(`{}`),
		Section:     body.Section,
		LiveRecords: h.loadLearnerLiveRecords(r.Context(), user.ID, module),
	})
}

func (h *Handler) postLearnerWorkSubmit(w http.ResponseWriter, r *http.Request) {
	user := identity.UserFrom(r.Context())
	var in struct {
		AssignmentRef string          `json:"assignment_ref"`
		ResponseText  string          `json:"response_text"`
		Files         json.RawMessage `json:"files"`
	}
	if err := json.NewDecoder(r.Body).Decode(&in); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid_json", "Invalid submission payload.")
		return
	}
	if strings.TrimSpace(in.AssignmentRef) == "" {
		in.AssignmentRef = "default"
	}
	files := in.Files
	if len(files) == 0 {
		files = json.RawMessage(`[]`)
	}
	var id int64
	err := h.pool.QueryRow(r.Context(), `
		INSERT INTO learner_work_submissions (learner_user_id, assignment_ref, response_text, files_json, status)
		VALUES ($1, $2, $3, $4, 'submitted') RETURNING id`,
		user.ID, in.AssignmentRef, in.ResponseText, files).Scan(&id)
	if err != nil {
		serverError(w, err)
		return
	}
	httpx.WriteJSON(w, http.StatusCreated, map[string]any{"id": id, "status": "submitted"})
}

func (h *Handler) postLearnerProjectPropose(w http.ResponseWriter, r *http.Request) {
	user := identity.UserFrom(r.Context())
	var in struct {
		Title   string `json:"title"`
		Subject string `json:"subject"`
	}
	if err := json.NewDecoder(r.Body).Decode(&in); err != nil || strings.TrimSpace(in.Title) == "" {
		httpx.WriteError(w, http.StatusBadRequest, "missing_title", "Project title is required.")
		return
	}
	var id int64
	err := h.pool.QueryRow(r.Context(), `
		INSERT INTO learner_project_proposals (learner_user_id, title, subject, status)
		VALUES ($1, $2, $3, 'pending_approval') RETURNING id`,
		user.ID, strings.TrimSpace(in.Title), strings.TrimSpace(in.Subject)).Scan(&id)
	if err != nil {
		serverError(w, err)
		return
	}
	httpx.WriteJSON(w, http.StatusCreated, map[string]any{"id": id, "title": strings.TrimSpace(in.Title), "status": "pending_approval"})
}

func (h *Handler) postLearnerShortSave(w http.ResponseWriter, r *http.Request) {
	user := identity.UserFrom(r.Context())
	var in struct {
		ShortRef string `json:"short_ref"`
		Title    string `json:"title"`
		Subject  string `json:"subject"`
	}
	if err := json.NewDecoder(r.Body).Decode(&in); err != nil || strings.TrimSpace(in.ShortRef) == "" {
		httpx.WriteError(w, http.StatusBadRequest, "missing_short", "Short reference is required.")
		return
	}
	var id int64
	err := h.pool.QueryRow(r.Context(), `
		INSERT INTO learner_short_flashcards (learner_user_id, short_ref, title, subject)
		VALUES ($1, $2, $3, $4)
		ON CONFLICT (learner_user_id, short_ref) DO UPDATE SET title = EXCLUDED.title, saved_at = now()
		RETURNING id`,
		user.ID, strings.TrimSpace(in.ShortRef), strings.TrimSpace(in.Title), strings.TrimSpace(in.Subject)).Scan(&id)
	if err != nil {
		serverError(w, err)
		return
	}
	httpx.WriteJSON(w, http.StatusCreated, map[string]any{"id": id, "short_ref": strings.TrimSpace(in.ShortRef), "saved": true})
}

func (h *Handler) postLearnerSquadMessage(w http.ResponseWriter, r *http.Request) {
	user := identity.UserFrom(r.Context())
	squadID := strings.TrimSpace(chi.URLParam(r, "id"))
	var in struct {
		Body string `json:"body"`
	}
	if err := json.NewDecoder(r.Body).Decode(&in); err != nil || strings.TrimSpace(in.Body) == "" {
		httpx.WriteError(w, http.StatusBadRequest, "missing_body", "Message body is required.")
		return
	}
	sender := strings.TrimSpace(user.FullName)
	if sender == "" {
		sender = "Learner"
	}
	var id int64
	err := h.pool.QueryRow(r.Context(), `
		INSERT INTO learner_squad_messages (learner_user_id, squad_id, sender_name, body)
		VALUES ($1, $2, $3, $4) RETURNING id`,
		user.ID, squadID, sender, strings.TrimSpace(in.Body)).Scan(&id)
	if err != nil {
		serverError(w, err)
		return
	}
	httpx.WriteJSON(w, http.StatusCreated, map[string]any{"id": id, "squad_id": squadID, "sender_name": sender, "body": strings.TrimSpace(in.Body)})
}
