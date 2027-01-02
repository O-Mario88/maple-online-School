package teacherhome

import (
	"cmp"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"regexp"
	"strconv"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/schoolday"
)

const (
	pathTeacherHost   = "/api/v1/teacher/host/"
	pathTeacherStudio = "/api/v1/teacher/studio/"
	pathTeacherShorts = "/api/v1/teacher/shorts/"
	pathCommandShorts = "/api/v1/command/shorts/"
)

var teacherSlugRe = regexp.MustCompile(`[^a-z0-9]+`)

type TeacherMeDTO struct {
	Name          string `json:"name"`
	Avatar        string `json:"avatar"`
	Notifications int    `json:"notifications"`
	Mode          string `json:"mode"`
}

// mountTeacherRecords mounts the live host, the AI subject studio and the Shorts creator. They are teachers'
// tools, so every route first passes authorizeTeacher: a learner or a parent gets 403 and nothing is saved.
func (h *Handler) mountTeacherRecords(r chi.Router) {
	// Admin Shorts moderation endpoints (publish/reject teacher-submitted shorts).
	r.Group(func(ar chi.Router) {
		ar.Get(pathCommandShorts, h.getCommandShorts)
		ar.Post(pathCommandShorts+"{slug}/publish/", h.publishCommandShort)
		ar.Post(pathCommandShorts+"{slug}/reject/", h.rejectCommandShort)
	})

	tr := r.With(h.teachersOnly)
	tr.Get(pathTeacherHost, h.getTeacherHost)
	tr.Post(pathTeacherHost+"events/", h.postTeacherHostEvent)
	tr.Post(pathTeacherHost+"chat/", h.postTeacherHostChat)
	tr.Get(pathTeacherStudio, h.getTeacherStudio)
	tr.Post(pathTeacherStudio+"drafts/", h.postTeacherStudioDraft)
	tr.Get(pathTeacherShorts, h.getTeacherShorts)
	tr.Post(pathTeacherShorts, h.postTeacherShort)
}

// teachersOnly lets a request through only for an account authorizeTeacher accepts.
func (h *Handler) teachersOnly(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if _, _, ok := h.authorizeTeacher(r.Context(), w, r); ok {
			next.ServeHTTP(w, r)
		}
	})
}

// buildTeacherMe is the signed-in teacher: their own profile photo ("" without one) and unread notifications.
func (h *Handler) buildTeacherMe(ctx context.Context, user identity.User) (TeacherMeDTO, error) {
	me := TeacherMeDTO{Name: cmp.Or(strings.TrimSpace(user.FullName), "Teacher"), Mode: "Teacher Mode"}
	if err := h.pool.QueryRow(ctx, `SELECT count(*) FROM inbox_notifications WHERE user_id = $1 AND read_at IS NULL`, user.ID).Scan(&me.Notifications); err != nil {
		return me, fmt.Errorf("count unread notifications: %w", err)
	}
	if h.photos == nil {
		return me, nil
	}
	photos, err := h.photos.Links(ctx, []int64{user.ID})
	if err != nil {
		return me, err
	}
	me.Avatar = photos[user.ID]
	return me, nil
}

// ---- 1. Teacher Live Host Console --------------------------------------------

func (h *Handler) getTeacherHost(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	user := identity.UserFrom(ctx)
	me, err := h.buildTeacherMe(ctx, user)
	if err != nil {
		failed(w, err)
		return
	}
	slug := strings.TrimSpace(r.URL.Query().Get("session"))

	var sessionID int64
	var sessionSlug, course, topic, teacherVideo string
	var pdfFile, pdfHeading, pdfPrompt, pdfEq, drawRef, quizQ string
	var elapsed, studentsCnt, coTeachersCnt, pdfPage, pdfTotal, othersCnt, quizDur int
	var compPct, compStrong, compGood, compHelp, compStuck int
	var pdfSteps []string

	if slug != "" {
		err = h.pool.QueryRow(ctx, `
			SELECT id, session_slug, course_title, topic_title, elapsed_seconds, students_count, co_teachers_count,
			       teacher_video_asset, pdf_filename, pdf_page, pdf_total_pages, pdf_heading, pdf_prompt,
			       pdf_equation, pdf_steps, draw_student_ref, others_count, quiz_duration_seconds, quiz_question,
			       comprehension_percent, comprehension_strong, comprehension_good, comprehension_help, comprehension_stuck
			  FROM teacher_host_sessions
			 WHERE teacher_user_id = $1 AND session_slug = $2`, user.ID, slug).Scan(
			&sessionID, &sessionSlug, &course, &topic, &elapsed, &studentsCnt, &coTeachersCnt,
			&teacherVideo, &pdfFile, &pdfPage, &pdfTotal, &pdfHeading, &pdfPrompt,
			&pdfEq, &pdfSteps, &drawRef, &othersCnt, &quizDur, &quizQ,
			&compPct, &compStrong, &compGood, &compHelp, &compStuck,
		)
	} else {
		err = h.pool.QueryRow(ctx, `
			SELECT id, session_slug, course_title, topic_title, elapsed_seconds, students_count, co_teachers_count,
			       teacher_video_asset, pdf_filename, pdf_page, pdf_total_pages, pdf_heading, pdf_prompt,
			       pdf_equation, pdf_steps, draw_student_ref, others_count, quiz_duration_seconds, quiz_question,
			       comprehension_percent, comprehension_strong, comprehension_good, comprehension_help, comprehension_stuck
			  FROM teacher_host_sessions
			 WHERE teacher_user_id = $1
			 ORDER BY updated_at DESC, id ASC LIMIT 1`, user.ID).Scan(
			&sessionID, &sessionSlug, &course, &topic, &elapsed, &studentsCnt, &coTeachersCnt,
			&teacherVideo, &pdfFile, &pdfPage, &pdfTotal, &pdfHeading, &pdfPrompt,
			&pdfEq, &pdfSteps, &drawRef, &othersCnt, &quizDur, &quizQ,
			&compPct, &compStrong, &compGood, &compHelp, &compStuck,
		)
	}
	if errors.Is(err, pgx.ErrNoRows) {
		httpx.WriteJSON(w, http.StatusOK, map[string]any{
			"me":      me,
			"session": nil,
		})
		return
	}
	if err != nil {
		failed(w, fmt.Errorf("load teacher host session: %w", err))
		return
	}

	materials := []map[string]any{}
	if rows, err := h.pool.Query(ctx, `
		SELECT ref_key, title, kind, color_hex
		  FROM teacher_host_materials WHERE session_id = $1 ORDER BY sort_order ASC, id ASC`, sessionID); err == nil {
		for rows.Next() {
			var rk, title, kind, col string
			if rows.Scan(&rk, &title, &kind, &col) == nil {
				materials = append(materials, map[string]any{"id": rk, "title": title, "kind": kind, "color": col})
			}
		}
		rows.Close()
	}

	tiles := []map[string]any{}
	if rows, err := h.pool.Query(ctx, `
		SELECT ref_key, student_name, photo_asset, muted
		  FROM teacher_host_participants WHERE session_id = $1 ORDER BY sort_order ASC, id ASC`, sessionID); err == nil {
		for rows.Next() {
			var rk, name, photo string
			var muted bool
			if rows.Scan(&rk, &name, &photo, &muted) == nil {
				tiles = append(tiles, map[string]any{"id": rk, "name": name, "photo": photo, "muted": muted})
			}
		}
		rows.Close()
	}

	options := []map[string]any{}
	if rows, err := h.pool.Query(ctx, `
		SELECT letter, formula, is_correct
		  FROM teacher_host_quiz_options WHERE session_id = $1 ORDER BY sort_order ASC, id ASC`, sessionID); err == nil {
		for rows.Next() {
			var letter, formula string
			var correct bool
			if rows.Scan(&letter, &formula, &correct) == nil {
				options = append(options, map[string]any{"letter": letter, "formula": formula, "correct": correct})
			}
		}
		rows.Close()
	}

	breakouts := []map[string]any{}
	if rows, err := h.pool.Query(ctx, `
		SELECT ref_key, room_name, students_count
		  FROM teacher_host_breakouts WHERE session_id = $1 ORDER BY sort_order ASC, id ASC`, sessionID); err == nil {
		for rows.Next() {
			var rk, name string
			var cnt int
			if rows.Scan(&rk, &name, &cnt) == nil {
				breakouts = append(breakouts, map[string]any{"id": rk, "name": name, "students": cnt})
			}
		}
		rows.Close()
	}

	chat := []map[string]any{}
	if rows, err := h.pool.Query(ctx, `
		SELECT id, sender_name, time_label, body, photo_asset
		  FROM teacher_host_messages WHERE session_id = $1 ORDER BY id ASC LIMIT 50`, sessionID); err == nil {
		for rows.Next() {
			var id int64
			var name, tl, body, photo string
			if rows.Scan(&id, &name, &tl, &body, &photo) == nil {
				chat = append(chat, map[string]any{
					"id": strconv.FormatInt(id, 10), "name": name, "time": tl, "text": body, "photo": photo,
				})
			}
		}
		rows.Close()
	}

	if pdfSteps == nil {
		pdfSteps = []string{}
	}

	httpx.WriteJSON(w, http.StatusOK, map[string]any{
		"me": me,
		"session": map[string]any{
			"sessionId":       sessionSlug,
			"course":          course,
			"topic":           topic,
			"elapsedSeconds":  elapsed,
			"studentsCount":   studentsCnt,
			"coTeachersCount": coTeachersCnt,
			"teacherVideo":    teacherVideo,
			"materials":       materials,
			"pdf": map[string]any{
				"filename":   pdfFile,
				"page":       pdfPage,
				"totalPages": pdfTotal,
				"heading":    pdfHeading,
				"prompt":     pdfPrompt,
				"equation":   pdfEq,
				"steps":      pdfSteps,
			},
			"studentTiles":  tiles,
			"drawStudentId": drawRef,
			"othersCount":   othersCnt,
			"pulseQuiz": map[string]any{
				"durationSeconds": quizDur,
				"question":        quizQ,
				"options":         options,
			},
			"comprehension": map[string]any{
				"percent": compPct,
				"strong":  compStrong,
				"good":    compGood,
				"help":    compHelp,
				"stuck":   compStuck,
			},
			"breakoutRooms": breakouts,
			"chat":          chat,
		},
	})
}

func (h *Handler) postTeacherHostEvent(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	user := identity.UserFrom(ctx)
	var in struct {
		SessionTitle string          `json:"session_title"`
		EventKind    string          `json:"event_kind"`
		Payload      json.RawMessage `json:"payload"`
	}
	if err := json.NewDecoder(r.Body).Decode(&in); err != nil || strings.TrimSpace(in.EventKind) == "" {
		httpx.WriteError(w, http.StatusBadRequest, "invalid_event", "Host event kind is required.")
		return
	}
	payload := in.Payload
	if len(payload) == 0 {
		payload = json.RawMessage(`{}`)
	}
	var id int64
	if err := h.pool.QueryRow(ctx, `
		INSERT INTO teacher_host_events (teacher_user_id, session_title, event_kind, payload_json)
		VALUES ($1, $2, $3, $4) RETURNING id`,
		user.ID, strings.TrimSpace(in.SessionTitle), strings.TrimSpace(in.EventKind), payload).Scan(&id); err != nil {
		failed(w, err)
		return
	}
	httpx.WriteJSON(w, http.StatusCreated, map[string]any{"id": id, "event_kind": strings.TrimSpace(in.EventKind)})
}

func (h *Handler) postTeacherHostChat(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	user := identity.UserFrom(ctx)
	var in struct {
		SessionSlug string `json:"session_slug"`
		Body        string `json:"body"`
	}
	if err := json.NewDecoder(r.Body).Decode(&in); err != nil || strings.TrimSpace(in.Body) == "" {
		httpx.WriteError(w, http.StatusBadRequest, "missing_body", "Message body is required.")
		return
	}
	var sessionID int64
	err := h.pool.QueryRow(ctx, `
		SELECT id FROM teacher_host_sessions
		 WHERE teacher_user_id = $1 AND ($2 = '' OR session_slug = $2)
		 ORDER BY updated_at DESC LIMIT 1`, user.ID, strings.TrimSpace(in.SessionSlug)).Scan(&sessionID)
	if errors.Is(err, pgx.ErrNoRows) {
		httpx.WriteError(w, http.StatusNotFound, "not_found", "Live host session not found.")
		return
	}
	if err != nil {
		failed(w, err)
		return
	}
	sender := strings.TrimSpace(user.FullName)
	if sender == "" {
		sender = "Teacher"
	}
	tl := schoolday.Now().Format("3:04 PM")
	var id int64
	if err := h.pool.QueryRow(ctx, `
		INSERT INTO teacher_host_messages (session_id, sender_name, time_label, body, photo_asset)
		VALUES ($1, $2, $3, $4, '') RETURNING id`,
		sessionID, sender, tl, strings.TrimSpace(in.Body)).Scan(&id); err != nil {
		failed(w, err)
		return
	}
	httpx.WriteJSON(w, http.StatusCreated, map[string]any{"id": strconv.FormatInt(id, 10), "name": sender, "time": tl, "text": strings.TrimSpace(in.Body)})
}

// ---- 2. Teacher AI Course Studio ---------------------------------------------

func (h *Handler) getTeacherStudio(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	user := identity.UserFrom(ctx)
	me, err := h.buildTeacherMe(ctx, user)
	if err != nil {
		failed(w, err)
		return
	}

	var courseID int64
	var slug, title, status, desc, board, subject, sampleFile, coverAsset string
	var prevTitle, prevLen, prevVideo, quizKind, quizMarks, quizQ string
	var lessonsCount, quizAns int
	var quizOpts, objectives []string

	err = h.pool.QueryRow(ctx, `
		SELECT id, slug, title, status, description, lessons_count, board_label, subject_label,
		       sample_file, cover_asset, preview_lesson_title, preview_lesson_length, preview_lesson_video_asset,
		       quiz_kind, quiz_marks, quiz_question, quiz_options, quiz_answer_index, objectives
		  FROM teacher_studio_courses
		 WHERE teacher_user_id = $1
		 ORDER BY updated_at DESC, id ASC LIMIT 1`, user.ID).Scan(
		&courseID, &slug, &title, &status, &desc, &lessonsCount, &board, &subject,
		&sampleFile, &coverAsset, &prevTitle, &prevLen, &prevVideo,
		&quizKind, &quizMarks, &quizQ, &quizOpts, &quizAns, &objectives,
	)
	if errors.Is(err, pgx.ErrNoRows) {
		httpx.WriteJSON(w, http.StatusOK, map[string]any{
			"me":     me,
			"course": nil,
		})
		return
	}
	if err != nil {
		failed(w, fmt.Errorf("load teacher studio course: %w", err))
		return
	}

	levels := []map[string]any{}
	lRows, err := h.pool.Query(ctx, `
		SELECT id, name, tag, tone, lessons_count, quizzes_count
		  FROM teacher_studio_levels WHERE course_id = $1 ORDER BY sort_order ASC, id ASC`, courseID)
	if err == nil {
		type lvl struct {
			id      int64
			name    string
			tag     string
			tone    string
			lessons int
			quizzes int
		}
		var lvls []lvl
		for lRows.Next() {
			var x lvl
			if lRows.Scan(&x.id, &x.name, &x.tag, &x.tone, &x.lessons, &x.quizzes) == nil {
				lvls = append(lvls, x)
			}
		}
		lRows.Close()
		for _, x := range lvls {
			items := []map[string]any{}
			if iRows, err := h.pool.Query(ctx, `
				SELECT title, kind, minutes FROM teacher_studio_lessons WHERE level_id = $1 ORDER BY sort_order ASC, id ASC`, x.id); err == nil {
				for iRows.Next() {
					var itTitle, itKind string
					var mins int
					if iRows.Scan(&itTitle, &itKind, &mins) == nil {
						items = append(items, map[string]any{"title": itTitle, "kind": itKind, "minutes": mins})
					}
				}
				iRows.Close()
			}
			levels = append(levels, map[string]any{
				"name": x.name, "tag": x.tag, "tone": x.tone,
				"lessons": x.lessons, "quizzes": x.quizzes, "items": items,
			})
		}
	}

	competencies := []map[string]any{}
	if cRows, err := h.pool.Query(ctx, `
		SELECT code, name, level_num FROM teacher_studio_competencies WHERE course_id = $1 ORDER BY sort_order ASC, id ASC`, courseID); err == nil {
		for cRows.Next() {
			var code, name string
			var lvl int
			if cRows.Scan(&code, &name, &lvl) == nil {
				competencies = append(competencies, map[string]any{"code": code, "name": name, "level": lvl})
			}
		}
		cRows.Close()
	}

	resources := []map[string]any{}
	if rRows, err := h.pool.Query(ctx, `
		SELECT title, detail, icon_name FROM teacher_studio_resources WHERE course_id = $1 ORDER BY sort_order ASC, id ASC`, courseID); err == nil {
		for rRows.Next() {
			var rt, rd, ri string
			if rRows.Scan(&rt, &rd, &ri) == nil {
				resources = append(resources, map[string]any{"title": rt, "detail": rd, "icon": ri})
			}
		}
		rRows.Close()
	}

	if quizOpts == nil {
		quizOpts = []string{}
	}
	if objectives == nil {
		objectives = []string{}
	}

	httpx.WriteJSON(w, http.StatusOK, map[string]any{
		"me": me,
		"course": map[string]any{
			"slug":        slug,
			"sampleFile":  sampleFile,
			"title":       title,
			"status":      status,
			"description": desc,
			"lessons":     lessonsCount,
			"board":       board,
			"subject":     subject,
			"cover":       coverAsset,
			"objectives":  objectives,
			"levels":      levels,
			"lesson": map[string]any{
				"title": prevTitle, "length": prevLen, "video": prevVideo,
			},
			"quiz": map[string]any{
				"kind": quizKind, "marks": quizMarks, "question": quizQ, "options": quizOpts, "answer": quizAns,
			},
			"competencies": competencies,
			"resources":    resources,
		},
	})
}

func (h *Handler) postTeacherStudioDraft(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	user := identity.UserFrom(ctx)
	var in struct {
		Title       string `json:"title"`
		Subject     string `json:"subject"`
		Board       string `json:"board"`
		Description string `json:"description"`
		Status      string `json:"status"`
	}
	if err := json.NewDecoder(r.Body).Decode(&in); err != nil || strings.TrimSpace(in.Title) == "" {
		httpx.WriteError(w, http.StatusBadRequest, "missing_title", "Course title is required.")
		return
	}
	title := strings.TrimSpace(in.Title)
	status := strings.TrimSpace(in.Status)
	if status == "" {
		status = "Draft"
	}
	slug := strings.Trim(teacherSlugRe.ReplaceAllString(strings.ToLower(title), "-"), "-")
	if slug == "" {
		slug = fmt.Sprintf("course-%d", time.Now().Unix())
	}
	var id int64
	err := h.pool.QueryRow(ctx, `
		INSERT INTO teacher_studio_courses (
			teacher_user_id, slug, title, status, description, board_label, subject_label, updated_at
		) VALUES ($1, $2, $3, $4, $5, $6, $7, now())
		ON CONFLICT (teacher_user_id, slug) DO UPDATE SET
			title = EXCLUDED.title,
			status = EXCLUDED.status,
			description = EXCLUDED.description,
			board_label = EXCLUDED.board_label,
			subject_label = EXCLUDED.subject_label,
			updated_at = now()
		RETURNING id`,
		user.ID, slug, title, status, strings.TrimSpace(in.Description), strings.TrimSpace(in.Board), strings.TrimSpace(in.Subject)).Scan(&id)
	if err != nil {
		failed(w, err)
		return
	}
	httpx.WriteJSON(w, http.StatusCreated, map[string]any{"id": id, "slug": slug, "title": title, "status": status})
}

// ---- 3. Teacher Shorts Creator -----------------------------------------------

func (h *Handler) getTeacherShorts(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	user := identity.UserFrom(ctx)
	rows, err := h.pool.Query(ctx, `
		SELECT slug, title, subject, source_label, moment_label, status
		  FROM maple_shorts
		 WHERE teacher_user_id = $1
		 ORDER BY id ASC`, user.ID)
	if err != nil {
		failed(w, fmt.Errorf("load teacher shorts: %w", err))
		return
	}
	defer rows.Close()
	clips := []map[string]any{}
	for rows.Next() {
		var slug, title, subj, src, moment, status string
		if err := rows.Scan(&slug, &title, &subj, &src, &moment, &status); err != nil {
			failed(w, err)
			return
		}
		clips = append(clips, map[string]any{
			"id": slug, "title": title, "subject": subj, "source": src, "moment": moment, "status": status,
		})
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"clips": clips})
}

func (h *Handler) postTeacherShort(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	user := identity.UserFrom(ctx)
	var in struct {
		ClipRef      string `json:"clip_ref"`
		Title        string `json:"title"`
		SubjectLabel string `json:"subject_label"`
		SourceLabel  string `json:"source_label"`
		MomentLabel  string `json:"moment_label"`
	}
	if err := json.NewDecoder(r.Body).Decode(&in); err != nil || strings.TrimSpace(in.Title) == "" {
		httpx.WriteError(w, http.StatusBadRequest, "missing_title", "Short title is required.")
		return
	}
	slug := strings.TrimSpace(in.ClipRef)
	if slug == "" {
		slug = fmt.Sprintf("short-%d-%d", user.ID, time.Now().Unix())
	}
	subj := strings.TrimSpace(in.SubjectLabel)
	if subj == "" {
		subj = "Mathematics · S3 Algebra and Functions"
	}
	teacherName := strings.TrimSpace(user.FullName)
	if teacherName == "" {
		teacherName = "Teacher"
	}
	var id int64
	err := h.pool.QueryRow(ctx, `
		INSERT INTO maple_shorts (slug, teacher_user_id, teacher_name, title, subject, source_label, moment_label, status)
		VALUES ($1, $2, $3, $4, $5, $6, $7, 'pending_review')
		ON CONFLICT (slug) DO UPDATE SET
			title = EXCLUDED.title,
			subject = EXCLUDED.subject,
			source_label = EXCLUDED.source_label,
			moment_label = EXCLUDED.moment_label,
			status = 'pending_review'
		WHERE maple_shorts.teacher_user_id = $2
		RETURNING id`,
		slug, user.ID, teacherName, strings.TrimSpace(in.Title), subj, strings.TrimSpace(in.SourceLabel), strings.TrimSpace(in.MomentLabel)).Scan(&id)
	if errors.Is(err, pgx.ErrNoRows) {
		httpx.WriteError(w, http.StatusForbidden, "forbidden", "You can only update your own shorts.")
		return
	}
	if err != nil {
		failed(w, err)
		return
	}
	httpx.WriteJSON(w, http.StatusCreated, map[string]any{"id": id, "clip_ref": slug, "status": "pending_review"})
}

func requireAdminShortMod(w http.ResponseWriter, r *http.Request) (identity.User, bool) {
	user := identity.UserFrom(r.Context())
	if !strings.EqualFold(strings.TrimSpace(user.Role), "admin") {
		httpx.WriteError(w, http.StatusForbidden, "forbidden", "Only platform administrators may moderate Maple Shorts.")
		return user, false
	}
	return user, true
}

func (h *Handler) getCommandShorts(w http.ResponseWriter, r *http.Request) {
	if _, ok := requireAdminShortMod(w, r); !ok {
		return
	}
	statusFilter := strings.TrimSpace(r.URL.Query().Get("status"))
	rows, err := h.pool.Query(r.Context(), `
		SELECT id, slug, COALESCE(teacher_user_id, 0), teacher_name, title, subject,
		       source_label, moment_label, duration_seconds, likes_count, status, created_at
		  FROM maple_shorts
		 WHERE ($1 = '' OR status = $1)
		 ORDER BY created_at DESC, id DESC
		 LIMIT 100`, statusFilter)
	if err != nil {
		failed(w, fmt.Errorf("list command shorts: %w", err))
		return
	}
	defer rows.Close()
	list := make([]map[string]any, 0)
	for rows.Next() {
		var id, teacherID int64
		var slug, teacherName, title, subject, sourceLabel, momentLabel, status string
		var durationSecs, likes int
		var createdAt time.Time
		if rows.Scan(&id, &slug, &teacherID, &teacherName, &title, &subject, &sourceLabel, &momentLabel, &durationSecs, &likes, &status, &createdAt) == nil {
			list = append(list, map[string]any{
				"id":               id,
				"slug":             slug,
				"teacher_user_id":  teacherID,
				"teacher_name":     teacherName,
				"title":            title,
				"subject":          subject,
				"source_label":     sourceLabel,
				"moment_label":     momentLabel,
				"duration_seconds": durationSecs,
				"likes_count":      likes,
				"status":           status,
				"created_at":       createdAt.UTC().Format(time.RFC3339),
			})
		}
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"shorts": list})
}

func (h *Handler) publishCommandShort(w http.ResponseWriter, r *http.Request) {
	if _, ok := requireAdminShortMod(w, r); !ok {
		return
	}
	slug := strings.TrimSpace(chi.URLParam(r, "slug"))
	if slug == "" {
		httpx.WriteError(w, http.StatusBadRequest, "missing_slug", "Short slug is required.")
		return
	}
	var id int64
	err := h.pool.QueryRow(r.Context(), `
		UPDATE maple_shorts SET status = 'published' WHERE slug = $1 RETURNING id`, slug).Scan(&id)
	if errors.Is(err, pgx.ErrNoRows) {
		httpx.WriteError(w, http.StatusNotFound, "not_found", "Short not found.")
		return
	}
	if err != nil {
		failed(w, fmt.Errorf("publish short: %w", err))
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"id": id, "slug": slug, "status": "published"})
}

func (h *Handler) rejectCommandShort(w http.ResponseWriter, r *http.Request) {
	if _, ok := requireAdminShortMod(w, r); !ok {
		return
	}
	slug := strings.TrimSpace(chi.URLParam(r, "slug"))
	if slug == "" {
		httpx.WriteError(w, http.StatusBadRequest, "missing_slug", "Short slug is required.")
		return
	}
	var id int64
	err := h.pool.QueryRow(r.Context(), `
		UPDATE maple_shorts SET status = 'rejected' WHERE slug = $1 RETURNING id`, slug).Scan(&id)
	if errors.Is(err, pgx.ErrNoRows) {
		httpx.WriteError(w, http.StatusNotFound, "not_found", "Short not found.")
		return
	}
	if err != nil {
		failed(w, fmt.Errorf("reject short: %w", err))
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"id": id, "slug": slug, "status": "rejected"})
}
