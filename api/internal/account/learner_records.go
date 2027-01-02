package account

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"maps"
	"math"
	"net/http"
	"regexp"
	"strconv"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/access"
	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/squadchat"
	"github.com/O-Mario88/maple-online-School/api/internal/squadstudy"
	"github.com/O-Mario88/maple-online-School/api/internal/squadweek"
)

const (
	pathLearnerPassport = "/api/v1/learner/passport/"
	pathLearnerShorts   = "/api/v1/learner/shorts/"
	// The Projects page (/learn/projects). /api/v1/learner/projects/ is the subjects' project list (internal/subjects).
	pathLearnerProjects = "/api/v1/learner/project-board/"
	pathLearnerSquads   = "/api/v1/learner/squads/"
)

var slugUnsafeRe = regexp.MustCompile(`[^a-z0-9]+`)

func (h *Handler) mountLearnerRecords(r chi.Router) {
	r.With(httpx.RateLimit(passportOpensAMinute, time.Minute)).Get(pathSharedPassport, h.sharedPassport)
	r.Group(func(r chi.Router) {
		r.Use(h.requireUser)
		r.Get(pathLearnerPassport, h.getLearnerPassport)
		r.With(identity.RateLimit(passportSharesAMinute, time.Minute)).Post(pathPassportShare, h.sharePassport)
		r.Get(pathLearnerShorts, h.getLearnerShorts)
		r.Post(pathLearnerShorts+"{slug}/save/", h.postLearnerShortSave)
		r.Put(pathLearnerShorts+"{slug}/like/", h.putLearnerShortLike)
		r.Get(pathLearnerProjects, h.getLearnerProjects)
		r.Post(pathLearnerProjects, h.postLearnerProject)
		r.Patch(pathLearnerProjects+"{slug}/tasks/{taskId}/", h.patchLearnerProjectTask)
		r.Get(pathLearnerSquads, h.getLearnerSquads)
		h.mountSquadMessages(r)
		h.mountSquadPage(r)
		r.Patch(pathLearnerSquads+"{slug}/tasks/{taskId}/", h.patchLearnerSquadTask)
	})
}

// ---- 1. Learning Passport ----------------------------------------------------

type PassportSchoolRecord struct {
	Term     string `json:"term"`
	School   string `json:"school"`
	Class    string `json:"class"`
	Average  int    `json:"average"`
	Verified bool   `json:"verified"`
}

type PassportCertificate struct {
	Title      string `json:"title"`
	Issuer     string `json:"issuer"`
	Date       string `json:"date"`
	Credential string `json:"credential"`
}

type PassportSelfStudy struct {
	Title     string `json:"title"`
	Hours     int    `json:"hours"`
	Completed bool   `json:"completed"`
}

type LearnerPassportResponse struct {
	Learner      string                 `json:"learner"`
	ID           string                 `json:"id"`
	Records      []PassportSchoolRecord `json:"records"`
	Certificates []PassportCertificate  `json:"certificates"`
	SelfStudy    []PassportSelfStudy    `json:"self_study"`
}

func (h *Handler) getLearnerPassport(w http.ResponseWriter, r *http.Request) {
	user := identity.UserFrom(r.Context())
	resp, err := h.passportOf(r.Context(), user.ID, user.FullName)
	if err != nil {
		serverError(w, err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, resp)
}

// passportOf is what the learner's passport holds: read by the learner, and by whoever opens a link they shared.
func (h *Handler) passportOf(ctx context.Context, learner int64, name string) (LearnerPassportResponse, error) {
	name = strings.TrimSpace(name)
	if name == "" {
		name = "Learner"
	}

	passportID := fmt.Sprintf("MLP-UG-2026-%06d", learner)
	var storedCode string
	if err := h.pool.QueryRow(ctx, `
		SELECT passport_code FROM learner_passport_profiles WHERE learner_user_id = $1`, learner).Scan(&storedCode); err == nil && storedCode != "" {
		passportID = storedCode
	}

	resp := LearnerPassportResponse{
		Learner:      name,
		ID:           passportID,
		Records:      []PassportSchoolRecord{},
		Certificates: []PassportCertificate{},
		SelfStudy:    []PassportSelfStudy{},
	}

	seenTerms := map[string]bool{}

	// Authoritative published report cards first, each named by the learner's class level there.
	rcRows, err := h.pool.Query(ctx, `
		SELECT t.name,
		       i.name,
		       COALESCE((
		           SELECT l.name
		             FROM classes_class c
		             JOIN curriculum_classlevel l ON l.id = c.class_level_id
		            WHERE c.id = r.class_id
		       ), (
		           SELECT l.name
		             FROM classes_classenrollment ce
		             JOIN classes_class c ON c.id = ce.enrolled_class_id
		             JOIN curriculum_classlevel l ON l.id = c.class_level_id
		            WHERE ce.student_id = r.student_id AND c.institution_id = r.institution_id
		            ORDER BY l.id DESC LIMIT 1
		       ), 'Class'),
		       COALESCE(ROUND(r.overall_score)::int, 0)
		  FROM grading_reportcard r
		  JOIN scheduling_academicterm t ON t.id = r.term_id
		  JOIN institutions_institution i ON i.id = r.institution_id
		 WHERE r.student_id = $1 AND r.is_published = true
		 ORDER BY t.start_date DESC, r.id DESC`, learner)
	if err == nil {
		defer rcRows.Close()
		for rcRows.Next() {
			var rec PassportSchoolRecord
			rec.Verified = true
			if rcRows.Scan(&rec.Term, &rec.School, &rec.Class, &rec.Average) == nil {
				seenTerms[strings.ToLower(rec.Term)] = true
				resp.Records = append(resp.Records, rec)
			}
		}
	}

	// Historical/prior verified school records for this learner.
	histRows, err := h.pool.Query(ctx, `
		SELECT term_label, school_name, class_label, average_score, verified
		  FROM learner_passport_records
		 WHERE learner_user_id = $1
		 ORDER BY sort_order ASC, id ASC`, learner)
	if err != nil {
		return LearnerPassportResponse{}, fmt.Errorf("load passport records: %w", err)
	}
	defer histRows.Close()
	for histRows.Next() {
		var rec PassportSchoolRecord
		if err := histRows.Scan(&rec.Term, &rec.School, &rec.Class, &rec.Average, &rec.Verified); err != nil {
			return LearnerPassportResponse{}, err
		}
		if !seenTerms[strings.ToLower(rec.Term)] {
			seenTerms[strings.ToLower(rec.Term)] = true
			resp.Records = append(resp.Records, rec)
		}
	}

	// Verified certificates directly from the authoritative certificates table.
	certRows, err := h.pool.Query(ctx, `
		SELECT title, issuer, to_char(issued_on, 'Mon YYYY'), code
		  FROM certificates
		 WHERE holder_id = $1 AND withdrawn_at IS NULL
		 ORDER BY issued_on DESC, id DESC`, learner)
	if err != nil {
		return LearnerPassportResponse{}, fmt.Errorf("load passport certificates: %w", err)
	}
	defer certRows.Close()
	for certRows.Next() {
		var c PassportCertificate
		if err := certRows.Scan(&c.Title, &c.Issuer, &c.Date, &c.Credential); err != nil {
			return LearnerPassportResponse{}, err
		}
		resp.Certificates = append(resp.Certificates, c)
	}

	// Self-study rows for this learner.
	ssRows, err := h.pool.Query(ctx, `
		SELECT title, hours, completed
		  FROM learner_passport_self_study
		 WHERE learner_user_id = $1
		 ORDER BY sort_order ASC, id ASC`, learner)
	if err != nil {
		return LearnerPassportResponse{}, fmt.Errorf("load passport self-study: %w", err)
	}
	defer ssRows.Close()
	for ssRows.Next() {
		var s PassportSelfStudy
		if err := ssRows.Scan(&s.Title, &s.Hours, &s.Completed); err != nil {
			return LearnerPassportResponse{}, err
		}
		resp.SelfStudy = append(resp.SelfStudy, s)
	}

	return resp, nil
}

// ---- 2. Maple Shorts (Learner) -----------------------------------------------

type LearnerShortItem struct {
	ID      string `json:"id"`
	Title   string `json:"title"`
	Subject string `json:"subject"`
	Teacher string `json:"teacher"`
	Seconds int    `json:"seconds"`
	Likes   int    `json:"likes"`
	// Liked is whether the learner likes it, counted in Likes.
	Liked bool `json:"liked"`
	Saved bool `json:"saved"`
	// Board is what its card writes on the chalkboard; empty for its subject.
	Board string `json:"board"`
	// VideoURL is its video; nil while Maple has none, or while Locked.
	VideoURL *string `json:"video_url"`
	// Locked is whether the learner needs a plan to play it.
	Locked bool `json:"locked"`
}

func (h *Handler) getLearnerShorts(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	user := identity.UserFrom(ctx)
	covered, err := access.NewGate(h.pool).Covered(ctx, user.ID)
	if err != nil {
		serverError(w, err)
		return
	}
	rows, err := h.pool.Query(ctx, `
		SELECT s.slug, s.title, s.subject, s.teacher_name, s.duration_seconds,
		       s.likes_count + (SELECT count(*) FROM learner_short_likes k WHERE k.short_id = s.id),
		       EXISTS (SELECT 1 FROM learner_short_likes k WHERE k.short_id = s.id AND k.learner_user_id = $1) AS liked,
		       s.board, NULLIF(s.video_url, ''),
		       EXISTS (
		           SELECT 1 FROM learner_short_flashcards f
		            WHERE f.learner_user_id = $1 AND f.short_ref = s.slug
		       ) AS saved
		  FROM maple_shorts s
		 WHERE s.status = 'published'
		 ORDER BY s.id ASC`, user.ID)
	if err != nil {
		serverError(w, fmt.Errorf("load learner shorts: %w", err))
		return
	}
	defer rows.Close()
	items := []LearnerShortItem{}
	for rows.Next() {
		var it LearnerShortItem
		if err := rows.Scan(&it.ID, &it.Title, &it.Subject, &it.Teacher, &it.Seconds, &it.Likes, &it.Liked, &it.Board, &it.VideoURL, &it.Saved); err != nil {
			serverError(w, err)
			return
		}
		if !covered {
			it.Locked, it.VideoURL = true, nil
		}
		items = append(items, it)
	}
	if err := rows.Err(); err != nil {
		serverError(w, fmt.Errorf("load learner shorts: %w", err))
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"shorts": items})
}

func (h *Handler) postLearnerShortSave(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	user := identity.UserFrom(ctx)
	slug := strings.TrimSpace(chi.URLParam(r, "slug"))
	if slug == "" {
		httpx.WriteError(w, http.StatusBadRequest, "missing_short", "Short id is required.")
		return
	}
	var title, subject string
	err := h.pool.QueryRow(ctx, `
		SELECT title, subject FROM maple_shorts WHERE slug = $1 AND status = 'published'`, slug).Scan(&title, &subject)
	if errors.Is(err, pgx.ErrNoRows) {
		httpx.WriteError(w, http.StatusNotFound, "not_found", "Short not found.")
		return
	}
	if err != nil {
		serverError(w, err)
		return
	}
	var id int64
	if err := h.pool.QueryRow(ctx, `
		INSERT INTO learner_short_flashcards (learner_user_id, short_ref, title, subject)
		VALUES ($1, $2, $3, $4)
		ON CONFLICT (learner_user_id, short_ref) DO UPDATE SET title = EXCLUDED.title, saved_at = now()
		RETURNING id`, user.ID, slug, title, subject).Scan(&id); err != nil {
		serverError(w, err)
		return
	}
	httpx.WriteJSON(w, http.StatusCreated, map[string]any{"id": id, "short_ref": slug, "saved": true})
}

// putLearnerShortLike likes a Short, or takes the like back. Sent again it changes nothing.
func (h *Handler) putLearnerShortLike(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	user := identity.UserFrom(ctx)
	var in struct {
		Liked bool `json:"liked"`
	}
	if err := httpx.DecodeJSON(r, &in); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Say whether you like it.")
		return
	}
	var id, before int64
	err := h.pool.QueryRow(ctx, `
		SELECT id, likes_count FROM maple_shorts WHERE slug = $1 AND status = 'published'`, chi.URLParam(r, "slug")).Scan(&id, &before)
	if errors.Is(err, pgx.ErrNoRows) {
		httpx.WriteError(w, http.StatusNotFound, "not_found", "Short not found.")
		return
	}
	if err != nil {
		serverError(w, err)
		return
	}
	change := `DELETE FROM learner_short_likes WHERE short_id = $1 AND learner_user_id = $2`
	if in.Liked {
		change = `INSERT INTO learner_short_likes (short_id, learner_user_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`
	}
	if _, err := h.pool.Exec(ctx, change, id, user.ID); err != nil {
		serverError(w, fmt.Errorf("like a short: %w", err))
		return
	}
	var likes int64
	if err := h.pool.QueryRow(ctx, `SELECT count(*) FROM learner_short_likes WHERE short_id = $1`, id).Scan(&likes); err != nil {
		serverError(w, fmt.Errorf("count a short's likes: %w", err))
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"likes": before + likes, "liked": in.Liked})
}

// ---- 3. Learner Projects -----------------------------------------------------

type ProjectTaskDTO struct {
	ID    int64  `json:"id"`
	Title string `json:"title"`
	State string `json:"state"`
}

type ProjectAttachmentDTO struct {
	Title string `json:"title"`
	Meta  string `json:"meta"`
	Icon  string `json:"icon"`
}

type ProjectDiscussionDTO struct {
	Who  string `json:"who"`
	Text string `json:"text"`
	When string `json:"when"`
}

type ProjectDTO struct {
	ID              string                 `json:"id"`
	Title           string                 `json:"title"`
	Subject         string                 `json:"subject"`
	Status          string                 `json:"status"`
	Date            string                 `json:"date"`
	Progress        float64                `json:"progress"`
	Team            string                 `json:"team,omitempty"`
	MilestonesDone  int                    `json:"milestones_done"`
	MilestonesTotal int                    `json:"milestones_total"`
	Thumb           string                 `json:"thumb"`
	Hero            string                 `json:"hero"`
	Card            string                 `json:"card"`
	Description     string                 `json:"description"`
	Objectives      map[string]string      `json:"objectives"`
	Skills          []string               `json:"skills"`
	Tasks           []ProjectTaskDTO       `json:"tasks"`
	Instructions    []string               `json:"instructions"`
	Race            map[string]int         `json:"race,omitempty"`
	Competency      map[string][]int       `json:"competency,omitempty"`
	Feedback        map[string]string      `json:"feedback,omitempty"`
	Attachments     []ProjectAttachmentDTO `json:"attachments,omitempty"`
	Discussion      []ProjectDiscussionDTO `json:"discussion,omitempty"`
}

func (h *Handler) getLearnerProjects(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	user := identity.UserFrom(ctx)

	rows, err := h.pool.Query(ctx, `
		SELECT id, slug, title, subject, status, date_label, progress, team_label, milestones_done, milestones_total,
		       thumb_asset, hero_asset,
		       card_summary, description, obj_knowledge, obj_skills, obj_values, skills, instructions,
		       has_race, race_relevance, race_accuracy, race_coherence, race_excellence,
		       comp_kusva, comp_skills, comp_profile, feedback_teacher, feedback_date, feedback_text
		  FROM learner_projects
		 WHERE learner_user_id = $1
		 ORDER BY sort_order ASC, id ASC`, user.ID)
	if err != nil {
		serverError(w, fmt.Errorf("load learner projects: %w", err))
		return
	}
	defer rows.Close()

	projects := []ProjectDTO{}
	idByIndex := []int64{}
	subjectSet := map[string]bool{}
	subjects := []string{}

	for rows.Next() {
		var dbID int64
		var p ProjectDTO
		var objK, objS, objV string
		var hasRace bool
		var rRel, rAcc, rCoh, rExc int
		var cKusva, cSkills, cProfile []int32
		var fbTeacher, fbDate, fbText string

		if err := rows.Scan(
			&dbID, &p.ID, &p.Title, &p.Subject, &p.Status, &p.Date, &p.Progress, &p.Team, &p.MilestonesDone, &p.MilestonesTotal,
			&p.Thumb, &p.Hero,
			&p.Card, &p.Description, &objK, &objS, &objV, &p.Skills, &p.Instructions,
			&hasRace, &rRel, &rAcc, &rCoh, &rExc,
			&cKusva, &cSkills, &cProfile, &fbTeacher, &fbDate, &fbText,
		); err != nil {
			serverError(w, err)
			return
		}
		p.Objectives = map[string]string{"knowledge": objK, "skills": objS, "values": objV}
		if p.Skills == nil {
			p.Skills = []string{}
		}
		if p.Instructions == nil {
			p.Instructions = []string{}
		}
		p.Tasks = []ProjectTaskDTO{}
		if hasRace {
			p.Race = map[string]int{"relevance": rRel, "accuracy": rAcc, "coherence": rCoh, "excellence": rExc}
		}
		if len(cKusva) > 0 || len(cSkills) > 0 || len(cProfile) > 0 {
			p.Competency = map[string][]int{
				"kusva":   int32ToInt(cKusva),
				"skills":  int32ToInt(cSkills),
				"profile": int32ToInt(cProfile),
			}
		}
		if fbTeacher != "" || fbText != "" {
			p.Feedback = map[string]string{"teacher": fbTeacher, "date": fbDate, "text": fbText}
		}
		if p.Subject != "" && !subjectSet[p.Subject] {
			subjectSet[p.Subject] = true
			subjects = append(subjects, p.Subject)
		}
		projects = append(projects, p)
		idByIndex = append(idByIndex, dbID)
	}
	if err := rows.Err(); err != nil {
		serverError(w, err)
		return
	}

	attachments := []ProjectAttachmentDTO{}
	discussion := []ProjectDiscussionDTO{}

	for i, dbID := range idByIndex {
		tRows, err := h.pool.Query(ctx, `
			SELECT id, title, state FROM learner_project_tasks WHERE project_id = $1 ORDER BY sort_order ASC, id ASC`, dbID)
		if err == nil {
			for tRows.Next() {
				var t ProjectTaskDTO
				if tRows.Scan(&t.ID, &t.Title, &t.State) == nil {
					projects[i].Tasks = append(projects[i].Tasks, t)
				}
			}
			tRows.Close()
		}
		if i == 0 {
			aRows, err := h.pool.Query(ctx, `
				SELECT title, meta, icon_asset FROM learner_project_attachments WHERE project_id = $1 ORDER BY sort_order ASC, id ASC`, dbID)
			if err == nil {
				for aRows.Next() {
					var a ProjectAttachmentDTO
					if aRows.Scan(&a.Title, &a.Meta, &a.Icon) == nil {
						attachments = append(attachments, a)
					}
				}
				aRows.Close()
			}
			dRows, err := h.pool.Query(ctx, `
				SELECT author_name, body, when_label FROM learner_project_discussions WHERE project_id = $1 ORDER BY id ASC`, dbID)
			if err == nil {
				for dRows.Next() {
					var d ProjectDiscussionDTO
					if dRows.Scan(&d.Who, &d.Text, &d.When) == nil {
						discussion = append(discussion, d)
					}
				}
				dRows.Close()
			}
		}
	}

	if len(subjects) == 0 {
		subjects = []string{"Biology", "Geography", "Mathematics", "English", "Science", "Social Studies", "Integrated"}
	}

	httpx.WriteJSON(w, http.StatusOK, map[string]any{
		"learner_name": user.FullName,
		"projects":     projects,
		"subjects":     subjects,
		"attachments":  attachments,
		"discussion":   discussion,
	})
}

func (h *Handler) postLearnerProject(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	user := identity.UserFrom(ctx)
	var in struct {
		Title   string `json:"title"`
		Subject string `json:"subject"`
	}
	if err := json.NewDecoder(r.Body).Decode(&in); err != nil || strings.TrimSpace(in.Title) == "" {
		httpx.WriteError(w, http.StatusBadRequest, "missing_title", "Project title is required.")
		return
	}
	title := strings.TrimSpace(in.Title)
	subject := strings.TrimSpace(in.Subject)
	if subject == "" {
		subject = "Integrated"
	}
	baseSlug := strings.Trim(slugUnsafeRe.ReplaceAllString(strings.ToLower(title), "-"), "-")
	if baseSlug == "" {
		baseSlug = "project"
	}
	slug := fmt.Sprintf("%s-%d", baseSlug, time.Now().Unix()%100000)

	var projectID int64
	err := h.pool.QueryRow(ctx, `
		INSERT INTO learner_projects (
			learner_user_id, slug, title, subject, status, date_label, progress,
			thumb_asset, hero_asset, card_summary, description,
			obj_knowledge, obj_skills, obj_values, skills, instructions, sort_order
		) VALUES (
			$1, $2, $3, $4, 'upcoming', 'Proposed · waiting for teacher approval', 0,
			'/api/v1/site/assets/learner/proj-thumb-1.jpg', '/api/v1/site/assets/learner/proj-hero.jpg',
			$5, $6,
			'Agreed with your teacher on approval', 'Planning, investigating and presenting your work',
			'Initiative and responsibility', ARRAY['critical', 'creativity', 'communication'],
			ARRAY['Share your plan with your teacher for CBC competency alignment.'], 999
		) RETURNING id`,
		user.ID, slug, title, subject,
		"Your project idea · waiting for your teacher to approve and link CBC competencies.",
		"Learner-proposed project awaiting teacher review and CBC competency alignment.",
	).Scan(&projectID)
	if err != nil {
		serverError(w, fmt.Errorf("create learner project: %w", err))
		return
	}
	_, _ = h.pool.Exec(ctx, `
		INSERT INTO learner_project_tasks (project_id, title, state, sort_order)
		VALUES ($1, 'Write your project plan for teacher review', 'todo', 1)`, projectID)

	httpx.WriteJSON(w, http.StatusCreated, map[string]any{
		"id":      slug,
		"title":   title,
		"subject": subject,
		"status":  "upcoming",
	})
}

func (h *Handler) patchLearnerProjectTask(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	user := identity.UserFrom(ctx)
	slug := strings.TrimSpace(chi.URLParam(r, "slug"))
	taskID, err := strconv.ParseInt(chi.URLParam(r, "taskId"), 10, 64)
	if err != nil || taskID <= 0 {
		httpx.WriteError(w, http.StatusBadRequest, "invalid_task", "Invalid task id.")
		return
	}
	var in struct {
		State string `json:"state"`
	}
	if err := json.NewDecoder(r.Body).Decode(&in); err != nil || (in.State != "todo" && in.State != "doing" && in.State != "done") {
		httpx.WriteError(w, http.StatusBadRequest, "invalid_state", "State must be todo, doing or done.")
		return
	}
	var projectID int64
	err = h.pool.QueryRow(ctx, `
		UPDATE learner_project_tasks t
		   SET state = $1
		  FROM learner_projects p
		 WHERE t.id = $2
		   AND t.project_id = p.id
		   AND p.slug = $3
		   AND p.learner_user_id = $4
		RETURNING p.id`, in.State, taskID, slug, user.ID).Scan(&projectID)
	if errors.Is(err, pgx.ErrNoRows) {
		httpx.WriteError(w, http.StatusNotFound, "not_found", "Project task not found.")
		return
	}
	if err != nil {
		serverError(w, err)
		return
	}
	var doneCount, totalCount int
	_ = h.pool.QueryRow(ctx, `
		SELECT count(*) FILTER (WHERE state = 'done'), count(*)
		  FROM learner_project_tasks WHERE project_id = $1`, projectID).Scan(&doneCount, &totalCount)
	progress := 0.0
	if totalCount > 0 {
		progress = math.Round((float64(doneCount)/float64(totalCount))*100) / 100
	}
	_, _ = h.pool.Exec(ctx, `UPDATE learner_projects SET progress = $1 WHERE id = $2`, progress, projectID)
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"task_id": taskID, "state": in.State, "progress": progress})
}

// ---- 4. Study Squads ---------------------------------------------------------

func (h *Handler) getLearnerSquads(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	user := identity.UserFrom(ctx)

	sRows, err := h.pool.Query(ctx, `
		SELECT s.id, s.slug, s.name, s.level_label, s.subject, s.icon_asset, s.join_code,
		       COALESCE(NULLIF(s.moderator_name, ''), (SELECT t.full_name FROM classes_class c JOIN accounts_user t ON t.id = c.teacher_id
		                                               WHERE c.id = s.class_id), ''), s.tagline, s.goal_label, s.goal_done, s.goal_target, s.goal_days_left,
		       s.streak_days, s.streak_week, s.questions_count, s.sessions_count, s.resources_count, s.messages_count,
		       my.member_key, my.goal_contribution, my.avatar_asset
		  FROM study_squads s
		  JOIN study_squad_standing_members my ON my.squad_id = s.id AND my.user_id = $1
		 ORDER BY s.sort_order ASC, s.id ASC`, user.ID)
	if err != nil {
		serverError(w, fmt.Errorf("load learner squads: %w", err))
		return
	}
	defer sRows.Close()

	type squadRow struct {
		dbID           int64
		slug, name     string
		level, subject string
		icon, code     string
		moderator      string
		tagline        string
		goalLabel      string
		goalDone       int
		goalTarget     int
		goalDaysLeft   int
		streakDays     int
		streakWeek     []string
		qCnt, sCnt     int
		rCnt, mCnt     int
		myKey          string
		myContribution int
		myAvatar       string
	}
	var list []squadRow
	for sRows.Next() {
		var sr squadRow
		if err := sRows.Scan(
			&sr.dbID, &sr.slug, &sr.name, &sr.level, &sr.subject, &sr.icon, &sr.code,
			&sr.moderator, &sr.tagline, &sr.goalLabel, &sr.goalDone, &sr.goalTarget, &sr.goalDaysLeft,
			&sr.streakDays, &sr.streakWeek, &sr.qCnt, &sr.sCnt, &sr.rCnt, &sr.mCnt,
			&sr.myKey, &sr.myContribution, &sr.myAvatar,
		); err != nil {
			serverError(w, err)
			return
		}
		list = append(list, sr)
	}
	if err := sRows.Err(); err != nil {
		serverError(w, err)
		return
	}

	people := map[string]map[string]any{}
	meKey := fmt.Sprintf("u%d", user.ID)
	myAvatar := ""
	squadsOut := []map[string]any{}

	for _, sr := range list {
		if sr.myKey != "" {
			meKey = sr.myKey
		}
		if myAvatar == "" && sr.myAvatar != "" {
			myAvatar = sr.myAvatar
		}
		members := []string{}
		// Mates who switched "Show me on squad leaderboards" off, or whose parent or guardian said no to
		// leaderboards on /consent: their points aren't sent. The learner always sees their own.
		offBoard := []string{}
		// roles is what each member looks after, as the teacher chose; members without one are left out.
		roles := map[string]string{}
		onBoard := map[string]int64{}
		scores := map[string]map[string]int{}
		// Everyone who ever joined is named, so a message keeps its writer's name; only those in the squad today
		// (in a class squad, those with a place in the class) are its members and on its leaderboard.
		mRows, err := h.pool.Query(ctx, `
			SELECT m.user_id, m.member_key, m.display_name, m.avatar_asset, m.role, m.week_score, m.month_score,
			       m.user_id = $2 OR (COALESCE(ls.squad_leaderboard, true) AND COALESCE(gp.leaderboards, true)),
			       EXISTS (SELECT 1 FROM study_squad_standing_members st WHERE st.squad_id = m.squad_id AND st.user_id = m.user_id)
			  FROM study_squad_members m
			  LEFT JOIN learner_settings ls ON ls.account_id = m.user_id
			  LEFT JOIN guardian_permissions gp ON gp.learner_id = m.user_id
			 WHERE m.squad_id = $1 ORDER BY m.sort_order ASC, m.user_id ASC`, sr.dbID, user.ID)
		if err == nil {
			for mRows.Next() {
				var mk, dname, av, role string
				var account int64
				var wk, mo int
				var shown, standing bool
				if mRows.Scan(&account, &mk, &dname, &av, &role, &wk, &mo, &shown, &standing) == nil {
					var face any = nil
					if av != "" {
						face = av
					}
					people[mk] = map[string]any{"name": dname, "face": face}
					if !standing {
						continue
					}
					members = append(members, mk)
					if role != "" {
						roles[mk] = role
					}
					if shown {
						scores[mk], onBoard[mk] = map[string]int{"week": wk, "month": mo}, account
					} else {
						offBoard = append(offBoard, mk)
					}
				}
			}
			mRows.Close()
		}

		chat := []map[string]any{}
		cRows, err := h.pool.Query(ctx, `
			SELECT * FROM (
			  SELECT g.id, g.sender_key, COALESCE(NULLIF(g.time_label, ''), to_char(g.created_at AT TIME ZONE 'Africa/Kampala', 'FMHH12:MI AM')),
			         g.body, g.image_asset, g.voice_seconds, g.from_staff, COALESCE(u.full_name, ''),
			         g.pinned_at IS NOT NULL, g.verified_at IS NOT NULL, g.correction, g.created_at, g.held_at IS NOT NULL, `+squadchat.ThreadColumns+`
			    FROM study_squad_messages g LEFT JOIN accounts_user u ON u.id = g.sender_user_id
			   WHERE g.squad_id = $1 AND g.removed_at IS NULL AND (g.held_at IS NULL OR (g.sender_user_id = $2 AND EXISTS (SELECT 1 FROM study_squad_message_files f WHERE f.message_id = g.id))) AND g.activity_id IS NULL AND `+squadchat.OpenToLearners+`
			   ORDER BY g.id DESC LIMIT 100) latest ORDER BY id`, sr.dbID, user.ID)
		var ids []int64
		var threads []squadchat.Thread
		if err == nil {
			for cRows.Next() {
				var id int64
				var sk, tl, body, img string
				var vs int
				var staff, pinned, verified, held bool
				var author, correction string
				var sent time.Time
				var thread squadchat.Thread
				if cRows.Scan(append([]any{&id, &sk, &tl, &body, &img, &vs, &staff, &author, &pinned, &verified, &correction, &sent, &held}, thread.Dest()...)...) == nil {
					ids, threads = append(ids, id), append(threads, thread)
					msg := map[string]any{
						"id":       strconv.FormatInt(id, 10),
						"who":      sk,
						"time":     tl,
						"sent":     sent.UTC().Format(time.RFC3339),
						"text":     body,
						"staff":    staff,
						"pinned":   pinned,
						"verified": verified,
						// Its writer sees their working while it waits for a moderator; nobody else does.
						"held": held,
					}
					if staff {
						people[sk] = map[string]any{"name": author, "face": nil}
					}
					if correction != "" {
						msg["correction"] = correction
					}
					if img != "" {
						msg["image"] = img
					}
					if vs > 0 {
						msg["voice"] = vs
					}
					chat = append(chat, msg)
				}
			}
			cRows.Close()
		}
		parts, err := squadchat.Parts(ctx, h.pool, sr.dbID, ids, threads, func(message int64) string {
			return pathLearnerSquads + sr.slug + "/messages/" + strconv.FormatInt(message, 10) + "/file/"
		})
		if err != nil {
			serverError(w, err)
			return
		}
		reactions, err := h.squadReactions(ctx, user.ID, ids)
		if err != nil {
			serverError(w, err)
			return
		}
		for i, p := range parts {
			chat[i]["reactions"], chat[i]["reacted"] = reactions[ids[i]].Counts, reactions[ids[i]].Mine
			chat[i]["kind"], chat[i]["reply_to"], chat[i]["source"], chat[i]["files"] = p.Kind, p.ReplyTo, p.Source, p.Files
			chat[i]["answered"], chat[i]["reopened"], chat[i]["disputed"] = p.Answered, p.Reopened, p.Disputed
		}

		sessions, past, err := h.squadSessions(ctx, sr.dbID, user.ID, time.Now())
		if err != nil {
			serverError(w, err)
			return
		}

		resources := []map[string]any{}
		given, err := squadstudy.Of(ctx, h.pool, sr.dbID)
		if err != nil {
			serverError(w, err)
			return
		}
		for _, g := range given {
			by, kind := g.AuthorKey, g.Shared
			if g.ByName != "" {
				by = squadchat.StaffKey + strconv.FormatInt(g.By, 10)
				people[by] = map[string]any{"name": g.ByName, "face": nil}
			}
			resources = append(resources, map[string]any{"id": g.Ref, "title": g.Title, "meta": g.Detail, "by": by, "kind": kind})
		}

		tasks := []map[string]any{}
		tRows, err := h.pool.Query(ctx, `
			SELECT id, ref_key, title, assignee_label, due_label, done
			  FROM study_squad_tasks WHERE squad_id = $1 ORDER BY sort_order ASC, id ASC`, sr.dbID)
		if err == nil {
			for tRows.Next() {
				var tid int64
				var rk, title, who, due string
				var done bool
				if tRows.Scan(&tid, &rk, &title, &who, &due, &done) == nil {
					tasks = append(tasks, map[string]any{
						"db_id": tid, "id": rk, "title": title, "who": who, "due": due, "done": done,
					})
				}
			}
			tRows.Close()
		}

		projects, err := h.squadProjects(ctx, sr.dbID, user.ID)
		if err != nil {
			serverError(w, err)
			return
		}
		tasks = append(tasks, projects...)

		if sr.streakWeek == nil {
			sr.streakWeek = []string{}
		}
		extras, err := h.squadExtras(ctx, sr.dbID, user.ID)
		if err != nil {
			serverError(w, err)
			return
		}
		out := map[string]any{
			"id":        sr.slug,
			"name":      sr.name,
			"level":     sr.level,
			"subject":   sr.subject,
			"icon":      sr.icon,
			"code":      sr.code,
			"moderator": sr.moderator,
			"tagline":   sr.tagline,
			"members":   members,
			"goal": map[string]any{
				"label":    sr.goalLabel,
				"done":     sr.goalDone,
				"target":   sr.goalTarget,
				"daysLeft": sr.goalDaysLeft,
				"mine":     sr.myContribution,
			},
			"streak": map[string]any{
				"days": sr.streakDays,
				"week": sr.streakWeek,
			},
			"scores":   scores,
			"offBoard": offBoard, "roles": roles,
			"activity": map[string]any{
				"questions": sr.qCnt,
				"sessions":  sr.sCnt,
				"resources": sr.rCnt,
				"messages":  sr.mCnt,
			},
			"chat":          chat,
			"sessions":      sessions,
			"past_sessions": past,
			"resources":     resources,
			"tasks":         tasks,
		}
		maps.Copy(out, extras)
		// A sample squad keeps the figures it was drawn with. Any other squad's are worked out from its learners' records.
		if sr.goalTarget == 0 {
			week, err := squadweek.Of(ctx, h.pool, sr.dbID, time.Now())
			if err != nil {
				serverError(w, err)
				return
			}
			maps.Copy(out, worked(week, user.ID, onBoard))
		}
		squadsOut = append(squadsOut, out)
	}

	discover, err := h.discoverSquads(ctx, user.ID)
	if err != nil {
		serverError(w, err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{
		"me":       meKey,
		"avatar":   myAvatar,
		"people":   people,
		"squads":   squadsOut,
		"discover": discover,
	})
}

func (h *Handler) patchLearnerSquadTask(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	user := identity.UserFrom(ctx)
	slug := strings.TrimSpace(chi.URLParam(r, "slug"))
	taskID, err := strconv.ParseInt(chi.URLParam(r, "taskId"), 10, 64)
	if err != nil || taskID <= 0 {
		httpx.WriteError(w, http.StatusBadRequest, "invalid_task", "Invalid task id.")
		return
	}
	var in struct {
		Done bool `json:"done"`
	}
	if err := json.NewDecoder(r.Body).Decode(&in); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid_json", "Send a valid task update.")
		return
	}
	var updatedID int64
	err = h.pool.QueryRow(ctx, `
		UPDATE study_squad_tasks t
		   SET done = $1
		  FROM study_squads s
		  JOIN study_squad_standing_members m ON m.squad_id = s.id AND m.user_id = $4
		 WHERE t.id = $2 AND t.squad_id = s.id AND s.slug = $3
		RETURNING t.id`, in.Done, taskID, slug, user.ID).Scan(&updatedID)
	if errors.Is(err, pgx.ErrNoRows) {
		httpx.WriteError(w, http.StatusForbidden, "forbidden", "Task not found or you are not a squad member.")
		return
	}
	if err != nil {
		serverError(w, err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"id": updatedID, "done": in.Done})
}

func nonNilStrings(s []string) []string {
	if s == nil {
		return []string{}
	}
	return s
}

func int32ToInt(in []int32) []int {
	out := make([]int, len(in))
	for i, v := range in {
		out[i] = int(v)
	}
	return out
}
