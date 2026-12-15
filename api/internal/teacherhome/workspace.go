package teacherhome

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

const workspacePrefix = "/api/v1/teacher/workspace/"

var validTeacherWorkspaceModules = map[string]bool{
	"attendance":    true,
	"course_editor": true,
	"host":          true,
	"library":       true,
	"studio":        true,
	"verification":  true,
	"shorts":        true,
}

type TeacherWorkspaceMe struct {
	Name          string `json:"name"`
	Avatar        string `json:"avatar"`
	Notifications int    `json:"notifications"`
	Mode          string `json:"mode"`
}

type TeacherWorkspaceResponse struct {
	TeacherID   int64              `json:"teacher_id"`
	Module      string             `json:"module"`
	Me          TeacherWorkspaceMe `json:"me"`
	Section     json.RawMessage    `json:"section"`
	LiveRecords []any              `json:"live_records"`
}

type AttendanceEntryInput struct {
	SessionLabel string `json:"session_label"`
	LearnerName  string `json:"learner_name"`
	Status       string `json:"status"`
	Engagement   string `json:"engagement"`
	Note         string `json:"note"`
}

type CourseDraftInput struct {
	Title        string          `json:"title"`
	SubjectLabel string          `json:"subject_label"`
	LevelLabel   string          `json:"level_label"`
	Status       string          `json:"status"`
	Modules      json.RawMessage `json:"modules"`
}

type HostEventInput struct {
	SessionTitle string          `json:"session_title"`
	EventKind    string          `json:"event_kind"`
	Payload      json.RawMessage `json:"payload"`
}

type LibraryItemInput struct {
	Title        string `json:"title"`
	SubjectLabel string `json:"subject_label"`
	Kind         string `json:"kind"`
	Visibility   string `json:"visibility"`
}

type VerificationSubmissionInput struct {
	DocumentType string `json:"document_type"`
	FileLabel    string `json:"file_label"`
}

type ShortPublishInput struct {
	ClipRef      string `json:"clip_ref"`
	Title        string `json:"title"`
	SubjectLabel string `json:"subject_label"`
	SourceLabel  string `json:"source_label"`
	MomentLabel  string `json:"moment_label"`
}

func (h *Handler) mountWorkspace(r chi.Router) {
	r.Get(workspacePrefix+"{module}/", h.getWorkspace)
	r.Put(workspacePrefix+"{module}/", h.putWorkspace)
	r.Post(workspacePrefix+"attendance/save/", h.postAttendanceSave)
	r.Post(workspacePrefix+"course/publish/", h.postCoursePublish)
	r.Post(workspacePrefix+"host/event/", h.postHostEvent)
	r.Post(workspacePrefix+"library/items/", h.postLibraryItem)
	r.Post(workspacePrefix+"verification/submit/", h.postVerificationSubmit)
	r.Post(workspacePrefix+"shorts/publish/", h.postShortsPublish)
}

func (h *Handler) buildTeacherMe(user identity.User) TeacherWorkspaceMe {
	name := strings.TrimSpace(user.FullName)
	if name == "" {
		name = "Teacher"
	}
	return TeacherWorkspaceMe{
		Name:          name,
		Avatar:        "/api/v1/site/assets/teacher/teacher-home-sarah.png",
		Notifications: 3,
		Mode:          "Teacher Mode",
	}
}

func (h *Handler) loadLiveRecords(ctx context.Context, teacherID int64, module string) []any {
	out := []any{}
	switch module {
	case "attendance":
		rows, err := h.pool.Query(ctx, `
			SELECT id, session_label, learner_name, status, engagement, note, updated_at
			  FROM teacher_attendance_entries
			 WHERE teacher_user_id = $1 ORDER BY updated_at DESC LIMIT 30`, teacherID)
		if err == nil {
			defer rows.Close()
			for rows.Next() {
				var id int64
				var sess, learner, status, eng, note string
				var at time.Time
				if rows.Scan(&id, &sess, &learner, &status, &eng, &note, &at) == nil {
					out = append(out, map[string]any{
						"id": id, "session_label": sess, "learner_name": learner,
						"status": status, "engagement": eng, "note": note, "updated_at": at,
					})
				}
			}
		}
	case "course_editor", "studio":
		rows, err := h.pool.Query(ctx, `
			SELECT id, title, subject_label, level_label, status, updated_at
			  FROM teacher_course_drafts
			 WHERE teacher_user_id = $1 ORDER BY updated_at DESC LIMIT 20`, teacherID)
		if err == nil {
			defer rows.Close()
			for rows.Next() {
				var id int64
				var title, subj, lvl, status string
				var at time.Time
				if rows.Scan(&id, &title, &subj, &lvl, &status, &at) == nil {
					out = append(out, map[string]any{
						"id": id, "title": title, "subject_label": subj, "level_label": lvl, "status": status, "updated_at": at,
					})
				}
			}
		}
	case "host":
		rows, err := h.pool.Query(ctx, `
			SELECT id, session_title, event_kind, payload_json, created_at
			  FROM teacher_host_events
			 WHERE teacher_user_id = $1 ORDER BY created_at DESC LIMIT 20`, teacherID)
		if err == nil {
			defer rows.Close()
			for rows.Next() {
				var id int64
				var title, kind string
				var payload json.RawMessage
				var at time.Time
				if rows.Scan(&id, &title, &kind, &payload, &at) == nil {
					out = append(out, map[string]any{
						"id": id, "session_title": title, "event_kind": kind, "payload": payload, "created_at": at,
					})
				}
			}
		}
	case "library":
		rows, err := h.pool.Query(ctx, `
			SELECT id, title, subject_label, kind, visibility, created_at
			  FROM teacher_library_collections
			 WHERE teacher_user_id = $1 ORDER BY created_at DESC LIMIT 30`, teacherID)
		if err == nil {
			defer rows.Close()
			for rows.Next() {
				var id int64
				var title, subj, kind, vis string
				var at time.Time
				if rows.Scan(&id, &title, &subj, &kind, &vis, &at) == nil {
					out = append(out, map[string]any{
						"id": id, "title": title, "subject_label": subj, "kind": kind, "visibility": vis, "created_at": at,
					})
				}
			}
		}
	case "verification":
		rows, err := h.pool.Query(ctx, `
			SELECT id, document_type, file_label, status, submitted_at
			  FROM teacher_verification_submissions
			 WHERE teacher_user_id = $1 ORDER BY submitted_at DESC LIMIT 20`, teacherID)
		if err == nil {
			defer rows.Close()
			for rows.Next() {
				var id int64
				var docType, fileLabel, status string
				var at time.Time
				if rows.Scan(&id, &docType, &fileLabel, &status, &at) == nil {
					out = append(out, map[string]any{
						"id": id, "document_type": docType, "file_label": fileLabel, "status": status, "submitted_at": at,
					})
				}
			}
		}
	case "shorts":
		rows, err := h.pool.Query(ctx, `
			SELECT id, clip_ref, title, subject_label, source_label, moment_label, status, created_at
			  FROM teacher_shorts_clips
			 WHERE teacher_user_id = $1 ORDER BY id ASC`, teacherID)
		if err == nil {
			defer rows.Close()
			for rows.Next() {
				var id int64
				var ref, title, subj, src, moment, status string
				var at time.Time
				if rows.Scan(&id, &ref, &title, &subj, &src, &moment, &status, &at) == nil {
					out = append(out, map[string]any{
						"id": id, "clip_ref": ref, "title": title, "subject_label": subj,
						"source_label": src, "moment_label": moment, "status": status, "created_at": at,
					})
				}
			}
		}
	}
	return out
}

func (h *Handler) getWorkspace(w http.ResponseWriter, r *http.Request) {
	user := identity.UserFrom(r.Context())
	module := strings.TrimSpace(chi.URLParam(r, "module"))
	if !validTeacherWorkspaceModules[module] {
		httpx.WriteError(w, http.StatusNotFound, "unknown_module", "Unknown teacher workspace module.")
		return
	}

	resp := TeacherWorkspaceResponse{
		TeacherID:   user.ID,
		Module:      module,
		Me:          h.buildTeacherMe(user),
		Section:     json.RawMessage(`{}`),
		LiveRecords: h.loadLiveRecords(r.Context(), user.ID, module),
	}

	var payloadRaw []byte
	err := h.pool.QueryRow(r.Context(), `
		SELECT payload_json FROM teacher_workspace_modules
		 WHERE teacher_user_id = $1 AND module_key = $2`, user.ID, module).Scan(&payloadRaw)
	if errors.Is(err, pgx.ErrNoRows) {
		err = h.pool.QueryRow(r.Context(), `
			SELECT payload_json FROM teacher_workspace_modules
			 WHERE module_key = $1 ORDER BY teacher_user_id ASC LIMIT 1`, module).Scan(&payloadRaw)
	}
	if err != nil && !errors.Is(err, pgx.ErrNoRows) {
		failed(w, fmt.Errorf("load teacher workspace %s: %w", module, err))
		return
	}
	if len(payloadRaw) > 0 {
		var wrap struct {
			Me      *TeacherWorkspaceMe `json:"me"`
			Section json.RawMessage     `json:"section"`
		}
		if json.Unmarshal(payloadRaw, &wrap) == nil {
			if wrap.Me != nil && wrap.Me.Avatar != "" {
				resp.Me.Avatar = wrap.Me.Avatar
			}
			if wrap.Me != nil && wrap.Me.Mode != "" {
				resp.Me.Mode = wrap.Me.Mode
			}
			if len(wrap.Section) > 0 {
				resp.Section = wrap.Section
			}
		}
	}
	httpx.WriteJSON(w, http.StatusOK, resp)
}

func (h *Handler) putWorkspace(w http.ResponseWriter, r *http.Request) {
	user := identity.UserFrom(r.Context())
	module := strings.TrimSpace(chi.URLParam(r, "module"))
	if !validTeacherWorkspaceModules[module] {
		httpx.WriteError(w, http.StatusNotFound, "unknown_module", "Unknown teacher workspace module.")
		return
	}
	var body struct {
		Section json.RawMessage `json:"section"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil || len(body.Section) == 0 {
		httpx.WriteError(w, http.StatusBadRequest, "invalid_json", "Send a valid section JSON payload.")
		return
	}
	me := h.buildTeacherMe(user)
	payload, err := json.Marshal(map[string]any{"me": me, "section": body.Section})
	if err != nil {
		failed(w, err)
		return
	}
	if _, err := h.pool.Exec(r.Context(), `
		INSERT INTO teacher_workspace_modules (teacher_user_id, module_key, payload_json, updated_at)
		VALUES ($1, $2, $3, now())
		ON CONFLICT (teacher_user_id, module_key)
		DO UPDATE SET payload_json = EXCLUDED.payload_json, updated_at = now()`,
		user.ID, module, payload); err != nil {
		failed(w, fmt.Errorf("save teacher workspace %s: %w", module, err))
		return
	}
	httpx.WriteJSON(w, http.StatusOK, TeacherWorkspaceResponse{
		TeacherID:   user.ID,
		Module:      module,
		Me:          me,
		Section:     body.Section,
		LiveRecords: h.loadLiveRecords(r.Context(), user.ID, module),
	})
}

func (h *Handler) postAttendanceSave(w http.ResponseWriter, r *http.Request) {
	user := identity.UserFrom(r.Context())
	var in AttendanceEntryInput
	if err := json.NewDecoder(r.Body).Decode(&in); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid_json", "Invalid attendance entry payload.")
		return
	}
	if strings.TrimSpace(in.LearnerName) == "" {
		in.LearnerName = "Class Register"
	}
	if strings.TrimSpace(in.Status) == "" {
		in.Status = "Present Engaged"
	}
	var id int64
	err := h.pool.QueryRow(r.Context(), `
		INSERT INTO teacher_attendance_entries (teacher_user_id, session_label, learner_name, status, engagement, note)
		VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`,
		user.ID, in.SessionLabel, in.LearnerName, in.Status, in.Engagement, in.Note).Scan(&id)
	if err != nil {
		failed(w, err)
		return
	}
	httpx.WriteJSON(w, http.StatusCreated, map[string]any{"id": id, "status": in.Status})
}

func (h *Handler) postCoursePublish(w http.ResponseWriter, r *http.Request) {
	user := identity.UserFrom(r.Context())
	var in CourseDraftInput
	if err := json.NewDecoder(r.Body).Decode(&in); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid_json", "Invalid course payload.")
		return
	}
	if strings.TrimSpace(in.Title) == "" {
		httpx.WriteError(w, http.StatusBadRequest, "missing_title", "Course title is required.")
		return
	}
	if strings.TrimSpace(in.Status) == "" {
		in.Status = "published"
	}
	mods := in.Modules
	if len(mods) == 0 {
		mods = json.RawMessage(`[]`)
	}
	var id int64
	err := h.pool.QueryRow(r.Context(), `
		INSERT INTO teacher_course_drafts (teacher_user_id, title, subject_label, level_label, status, modules_json)
		VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`,
		user.ID, in.Title, in.SubjectLabel, in.LevelLabel, in.Status, mods).Scan(&id)
	if err != nil {
		failed(w, err)
		return
	}
	httpx.WriteJSON(w, http.StatusCreated, map[string]any{"id": id, "title": in.Title, "status": in.Status})
}

func (h *Handler) postHostEvent(w http.ResponseWriter, r *http.Request) {
	user := identity.UserFrom(r.Context())
	var in HostEventInput
	if err := json.NewDecoder(r.Body).Decode(&in); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid_json", "Invalid host event payload.")
		return
	}
	if strings.TrimSpace(in.EventKind) == "" {
		in.EventKind = "poll"
	}
	payload := in.Payload
	if len(payload) == 0 {
		payload = json.RawMessage(`{}`)
	}
	var id int64
	err := h.pool.QueryRow(r.Context(), `
		INSERT INTO teacher_host_events (teacher_user_id, session_title, event_kind, payload_json)
		VALUES ($1, $2, $3, $4) RETURNING id`,
		user.ID, in.SessionTitle, in.EventKind, payload).Scan(&id)
	if err != nil {
		failed(w, err)
		return
	}
	httpx.WriteJSON(w, http.StatusCreated, map[string]any{"id": id, "event_kind": in.EventKind})
}

func (h *Handler) postLibraryItem(w http.ResponseWriter, r *http.Request) {
	user := identity.UserFrom(r.Context())
	var in LibraryItemInput
	if err := json.NewDecoder(r.Body).Decode(&in); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid_json", "Invalid library item payload.")
		return
	}
	if strings.TrimSpace(in.Title) == "" {
		httpx.WriteError(w, http.StatusBadRequest, "missing_title", "Resource title is required.")
		return
	}
	if strings.TrimSpace(in.Kind) == "" {
		in.Kind = "Lesson Notes"
	}
	if strings.TrimSpace(in.Visibility) == "" {
		in.Visibility = "Private"
	}
	var id int64
	err := h.pool.QueryRow(r.Context(), `
		INSERT INTO teacher_library_collections (teacher_user_id, title, subject_label, kind, visibility)
		VALUES ($1, $2, $3, $4, $5) RETURNING id`,
		user.ID, in.Title, in.SubjectLabel, in.Kind, in.Visibility).Scan(&id)
	if err != nil {
		failed(w, err)
		return
	}
	httpx.WriteJSON(w, http.StatusCreated, map[string]any{"id": id, "title": in.Title})
}

func (h *Handler) postVerificationSubmit(w http.ResponseWriter, r *http.Request) {
	user := identity.UserFrom(r.Context())
	var in VerificationSubmissionInput
	if err := json.NewDecoder(r.Body).Decode(&in); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid_json", "Invalid verification payload.")
		return
	}
	if strings.TrimSpace(in.DocumentType) == "" {
		in.DocumentType = "National ID / Credential"
	}
	if strings.TrimSpace(in.FileLabel) == "" {
		in.FileLabel = "uploaded-document.pdf"
	}
	var id int64
	err := h.pool.QueryRow(r.Context(), `
		INSERT INTO teacher_verification_submissions (teacher_user_id, document_type, file_label, status)
		VALUES ($1, $2, $3, 'submitted') RETURNING id`,
		user.ID, in.DocumentType, in.FileLabel).Scan(&id)
	if err != nil {
		failed(w, err)
		return
	}
	httpx.WriteJSON(w, http.StatusCreated, map[string]any{"id": id, "status": "submitted"})
}

func (h *Handler) postShortsPublish(w http.ResponseWriter, r *http.Request) {
	user := identity.UserFrom(r.Context())
	var in ShortPublishInput
	if err := json.NewDecoder(r.Body).Decode(&in); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid_json", "Invalid short clip payload.")
		return
	}
	title := strings.TrimSpace(in.Title)
	if title == "" {
		httpx.WriteError(w, http.StatusBadRequest, "missing_title", "Short title is required.")
		return
	}
	ref := strings.TrimSpace(in.ClipRef)
	if ref == "" {
		ref = fmt.Sprintf("short-%d", time.Now().UnixNano())
	}
	subj := strings.TrimSpace(in.SubjectLabel)
	if subj == "" {
		subj = "Mathematics · S3 Algebra and Functions"
	}
	var id int64
	err := h.pool.QueryRow(r.Context(), `
		INSERT INTO teacher_shorts_clips (teacher_user_id, clip_ref, title, subject_label, source_label, moment_label, status)
		VALUES ($1, $2, $3, $4, $5, $6, 'pending_review')
		ON CONFLICT (teacher_user_id, clip_ref)
		DO UPDATE SET title = EXCLUDED.title, subject_label = EXCLUDED.subject_label, status = 'pending_review'
		RETURNING id`,
		user.ID, ref, title, subj, in.SourceLabel, in.MomentLabel).Scan(&id)
	if err != nil {
		failed(w, err)
		return
	}
	httpx.WriteJSON(w, http.StatusCreated, map[string]any{"id": id, "clip_ref": ref, "title": title, "status": "pending_review"})
}
