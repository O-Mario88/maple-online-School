package account

import (
	"context"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"math"
	"net/http"
	"path/filepath"
	"regexp"
	"strconv"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
)

const (
	pathLearnerPassport = "/api/v1/learner/passport/"
	pathLearnerShorts   = "/api/v1/learner/shorts/"
	// The Projects page (/learn/projects). /api/v1/learner/projects/ is the subjects' project list (internal/subjects).
	pathLearnerProjects   = "/api/v1/learner/project-board/"
	pathLearnerSquads     = "/api/v1/learner/squads/"
	pathLearnerAssignment = "/api/v1/learner/assignments/"
)

var slugUnsafeRe = regexp.MustCompile(`[^a-z0-9]+`)

func (h *Handler) mountLearnerRecords(r chi.Router) {
	r.Group(func(r chi.Router) {
		r.Use(h.requireUser)
		r.Get(pathLearnerPassport, h.getLearnerPassport)
		r.Get(pathLearnerShorts, h.getLearnerShorts)
		r.Post(pathLearnerShorts+"{slug}/save/", h.postLearnerShortSave)
		r.Get(pathLearnerProjects, h.getLearnerProjects)
		r.Post(pathLearnerProjects, h.postLearnerProject)
		r.Patch(pathLearnerProjects+"{slug}/tasks/{taskId}/", h.patchLearnerProjectTask)
		r.Get(pathLearnerSquads, h.getLearnerSquads)
		r.Post(pathLearnerSquads+"{slug}/messages/", h.postLearnerSquadMessage)
		r.Patch(pathLearnerSquads+"{slug}/tasks/{taskId}/", h.patchLearnerSquadTask)
		r.Get(pathLearnerAssignment+"{ref}/work/", h.getLearnerAssignmentWork)
		r.Post(pathLearnerAssignment+"{ref}/work/", h.postLearnerAssignmentSubmit)
		r.Post(pathLearnerAssignment+"{ref}/submit/", h.postLearnerAssignmentSubmit)
		r.Post(pathLearnerAssignment+"{ref}/uploads/", h.postLearnerAssignmentUpload)
		r.Get(pathLearnerAssignment+"{ref}/uploads/{uploadId}", h.getLearnerAssignmentUpload)
		r.Delete(pathLearnerAssignment+"{ref}/uploads/{uploadId}", h.deleteLearnerAssignmentUpload)
		r.Get(pathLearnerAssignment+"{ref}/feedback/", h.getLearnerAssignmentFeedback)
		r.Post(pathLearnerAssignment+"{ref}/practice/", h.postLearnerAssignmentPractice)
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
	ctx := r.Context()
	user := identity.UserFrom(ctx)
	name := strings.TrimSpace(user.FullName)
	if name == "" {
		name = "Learner"
	}

	passportID := fmt.Sprintf("MLP-UG-2026-%06d", user.ID)
	var storedCode string
	if err := h.pool.QueryRow(ctx, `
		SELECT passport_code FROM learner_passport_profiles WHERE learner_user_id = $1`, user.ID).Scan(&storedCode); err == nil && storedCode != "" {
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
		 ORDER BY t.start_date DESC, r.id DESC`, user.ID)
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
		 ORDER BY sort_order ASC, id ASC`, user.ID)
	if err != nil {
		serverError(w, fmt.Errorf("load passport records: %w", err))
		return
	}
	defer histRows.Close()
	for histRows.Next() {
		var rec PassportSchoolRecord
		if err := histRows.Scan(&rec.Term, &rec.School, &rec.Class, &rec.Average, &rec.Verified); err != nil {
			serverError(w, err)
			return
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
		 ORDER BY issued_on DESC, id DESC`, user.ID)
	if err != nil {
		serverError(w, fmt.Errorf("load passport certificates: %w", err))
		return
	}
	defer certRows.Close()
	for certRows.Next() {
		var c PassportCertificate
		if err := certRows.Scan(&c.Title, &c.Issuer, &c.Date, &c.Credential); err != nil {
			serverError(w, err)
			return
		}
		resp.Certificates = append(resp.Certificates, c)
	}

	// Self-study rows for this learner.
	ssRows, err := h.pool.Query(ctx, `
		SELECT title, hours, completed
		  FROM learner_passport_self_study
		 WHERE learner_user_id = $1
		 ORDER BY sort_order ASC, id ASC`, user.ID)
	if err != nil {
		serverError(w, fmt.Errorf("load passport self-study: %w", err))
		return
	}
	defer ssRows.Close()
	for ssRows.Next() {
		var s PassportSelfStudy
		if err := ssRows.Scan(&s.Title, &s.Hours, &s.Completed); err != nil {
			serverError(w, err)
			return
		}
		resp.SelfStudy = append(resp.SelfStudy, s)
	}

	httpx.WriteJSON(w, http.StatusOK, resp)
}

// ---- 2. Maple Shorts (Learner) -----------------------------------------------

type LearnerShortItem struct {
	ID      string `json:"id"`
	Title   string `json:"title"`
	Subject string `json:"subject"`
	Teacher string `json:"teacher"`
	Seconds int    `json:"seconds"`
	Likes   int    `json:"likes"`
	Saved   bool   `json:"saved"`
}

func (h *Handler) getLearnerShorts(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	user := identity.UserFrom(ctx)
	rows, err := h.pool.Query(ctx, `
		SELECT s.slug, s.title, s.subject, s.teacher_name, s.duration_seconds, s.likes_count,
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
		if err := rows.Scan(&it.ID, &it.Title, &it.Subject, &it.Teacher, &it.Seconds, &it.Likes, &it.Saved); err != nil {
			serverError(w, err)
			return
		}
		items = append(items, it)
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
		       s.moderator_name, s.tagline, s.goal_label, s.goal_done, s.goal_target, s.goal_days_left,
		       s.streak_days, s.streak_week, s.questions_count, s.sessions_count, s.resources_count, s.messages_count,
		       my.member_key, my.goal_contribution, my.avatar_asset
		  FROM study_squads s
		  JOIN study_squad_members my ON my.squad_id = s.id AND my.user_id = $1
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
		// Mates who switched "Show me on squad leaderboards" off: their points aren't sent. The learner
		// always sees their own.
		offBoard := []string{}
		scores := map[string]map[string]int{}
		mRows, err := h.pool.Query(ctx, `
			SELECT m.member_key, m.display_name, m.avatar_asset, m.week_score, m.month_score,
			       m.user_id = $2 OR COALESCE(ls.squad_leaderboard, true)
			  FROM study_squad_members m
			  LEFT JOIN learner_settings ls ON ls.account_id = m.user_id
			 WHERE m.squad_id = $1 ORDER BY m.sort_order ASC, m.user_id ASC`, sr.dbID, user.ID)
		if err == nil {
			for mRows.Next() {
				var mk, dname, av string
				var wk, mo int
				var shown bool
				if mRows.Scan(&mk, &dname, &av, &wk, &mo, &shown) == nil {
					members = append(members, mk)
					if shown {
						scores[mk] = map[string]int{"week": wk, "month": mo}
					} else {
						offBoard = append(offBoard, mk)
					}
					var face any = nil
					if av != "" {
						face = av
					}
					people[mk] = map[string]any{"name": dname, "face": face}
				}
			}
			mRows.Close()
		}

		chat := []map[string]any{}
		cRows, err := h.pool.Query(ctx, `
			SELECT id, sender_key, time_label, body, image_asset, voice_seconds, reactions_json
			  FROM study_squad_messages WHERE squad_id = $1 ORDER BY id ASC LIMIT 100`, sr.dbID)
		if err == nil {
			for cRows.Next() {
				var id int64
				var sk, tl, body, img string
				var vs int
				var rRaw []byte
				if cRows.Scan(&id, &sk, &tl, &body, &img, &vs, &rRaw) == nil {
					reactions := map[string]int{}
					_ = json.Unmarshal(rRaw, &reactions)
					msg := map[string]any{
						"id":        strconv.FormatInt(id, 10),
						"who":       sk,
						"time":      tl,
						"text":      body,
						"reactions": reactions,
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

		sessions := []map[string]any{}
		sessRows, err := h.pool.Query(ctx, `
			SELECT ref_key, when_label, title, going_keys, attendee_count, is_live, icon_asset
			  FROM study_squad_sessions WHERE squad_id = $1 ORDER BY sort_order ASC, id ASC`, sr.dbID)
		if err == nil {
			for sessRows.Next() {
				var rk, wl, title, icon string
				var going []string
				var cnt int
				var live bool
				if sessRows.Scan(&rk, &wl, &title, &going, &cnt, &live, &icon) == nil {
					if going == nil {
						going = []string{}
					}
					sessions = append(sessions, map[string]any{
						"id": rk, "when": wl, "title": title, "going": going, "count": cnt, "live": live, "icon": icon,
					})
				}
			}
			sessRows.Close()
		}

		resources := []map[string]any{}
		resRows, err := h.pool.Query(ctx, `
			SELECT ref_key, title, meta, author_key, kind
			  FROM study_squad_resources WHERE squad_id = $1 ORDER BY sort_order ASC, id ASC`, sr.dbID)
		if err == nil {
			for resRows.Next() {
				var rk, title, meta, ak, kind string
				if resRows.Scan(&rk, &title, &meta, &ak, &kind) == nil {
					resources = append(resources, map[string]any{
						"id": rk, "title": title, "meta": meta, "by": ak, "kind": kind,
					})
				}
			}
			resRows.Close()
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

		if sr.streakWeek == nil {
			sr.streakWeek = []string{}
		}
		squadsOut = append(squadsOut, map[string]any{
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
			"offBoard": offBoard,
			"activity": map[string]any{
				"questions": sr.qCnt,
				"sessions":  sr.sCnt,
				"resources": sr.rCnt,
				"messages":  sr.mCnt,
			},
			"chat":      chat,
			"sessions":  sessions,
			"resources": resources,
			"tasks":     tasks,
		})
	}

	httpx.WriteJSON(w, http.StatusOK, map[string]any{
		"me":     meKey,
		"avatar": myAvatar,
		"people": people,
		"squads": squadsOut,
	})
}

func (h *Handler) postLearnerSquadMessage(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	user := identity.UserFrom(ctx)
	slug := strings.TrimSpace(chi.URLParam(r, "slug"))
	var in struct {
		Body string `json:"body"`
	}
	if err := json.NewDecoder(r.Body).Decode(&in); err != nil || strings.TrimSpace(in.Body) == "" {
		httpx.WriteError(w, http.StatusBadRequest, "missing_body", "Message body is required.")
		return
	}
	var squadID int64
	var memberKey string
	err := h.pool.QueryRow(ctx, `
		SELECT s.id, m.member_key
		  FROM study_squads s
		  JOIN study_squad_members m ON m.squad_id = s.id AND m.user_id = $2
		 WHERE s.slug = $1`, slug, user.ID).Scan(&squadID, &memberKey)
	if errors.Is(err, pgx.ErrNoRows) {
		httpx.WriteError(w, http.StatusForbidden, "forbidden", "You are not a member of this study squad.")
		return
	}
	if err != nil {
		serverError(w, err)
		return
	}
	timeLabel := time.Now().Format("3:04 PM")
	var msgID int64
	if err := h.pool.QueryRow(ctx, `
		INSERT INTO study_squad_messages (squad_id, sender_user_id, sender_key, time_label, body)
		VALUES ($1, $2, $3, $4, $5) RETURNING id`,
		squadID, user.ID, memberKey, timeLabel, strings.TrimSpace(in.Body)).Scan(&msgID); err != nil {
		serverError(w, err)
		return
	}
	_, _ = h.pool.Exec(ctx, `UPDATE study_squads SET messages_count = messages_count + 1 WHERE id = $1`, squadID)
	httpx.WriteJSON(w, http.StatusCreated, map[string]any{
		"id":   strconv.FormatInt(msgID, 10),
		"who":  memberKey,
		"time": timeLabel,
		"text": strings.TrimSpace(in.Body),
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
		  JOIN study_squad_members m ON m.squad_id = s.id AND m.user_id = $4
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

// ---- 5. Learner Assignment Work & Feedback -----------------------------------

func (h *Handler) findLearnerBrief(ctx context.Context, learnerID int64, ref string, forFeedback bool) (int64, error) {
	var briefID int64
	ref = strings.TrimSpace(ref)
	if ref == "" || ref == "default" {
		order := "CASE WHEN status <> 'graded' THEN 0 ELSE 1 END, updated_at DESC, id ASC"
		if forFeedback {
			order = "CASE WHEN status = 'graded' THEN 0 ELSE 1 END, updated_at DESC, id ASC"
		}
		err := h.pool.QueryRow(ctx, `
			SELECT id FROM learner_assignment_briefs
			 WHERE learner_user_id = $1
			 ORDER BY `+order+` LIMIT 1`, learnerID).Scan(&briefID)
		return briefID, err
	}

	// 1. Direct ref_key match for this learner.
	err := h.pool.QueryRow(ctx, `
		SELECT id FROM learner_assignment_briefs
		 WHERE learner_user_id = $1 AND ref_key = $2`, learnerID, ref).Scan(&briefID)
	if err == nil {
		return briefID, nil
	}
	if !errors.Is(err, pgx.ErrNoRows) {
		return 0, err
	}

	// 2. Numeric assessment_id match for this learner (existing brief or materialize from real assessment).
	if aid, parseErr := strconv.ParseInt(ref, 10, 64); parseErr == nil && aid > 0 {
		err = h.pool.QueryRow(ctx, `
			SELECT id FROM learner_assignment_briefs
			 WHERE learner_user_id = $1 AND assessment_id = $2
			 ORDER BY updated_at DESC, id ASC LIMIT 1`, learnerID, aid).Scan(&briefID)
		if err == nil {
			return briefID, nil
		}
		if !errors.Is(err, pgx.ErrNoRows) {
			return 0, err
		}
		return h.materializeBriefFromAssessment(ctx, learnerID, aid)
	}

	return 0, pgx.ErrNoRows
}

// materializeBriefFromAssessment creates a real DB-backed learner_assignment_briefs row for an enrolled
// learner opening any assessments_assessment that does not yet have a custom brief row.
func (h *Handler) materializeBriefFromAssessment(ctx context.Context, learnerID, assessmentID int64) (int64, error) {
	var title, aType, instructionsText, levelName, subjectName, topicName, teacherName string
	var maxScore float64
	var dueAt *time.Time
	err := h.pool.QueryRow(ctx, `
		SELECT a.title, a.type, COALESCE(a.instructions, ''),
		       COALESCE(NULLIF(a.builder_config #>> '{curriculum,class_level_name}', ''), cls.level, 'S3'),
		       COALESCE(NULLIF(a.builder_config #>> '{curriculum,subject_name}', ''), cls.subject, 'General'),
		       COALESCE(NULLIF(a.builder_config #>> '{curriculum,topic_name}', ''), COALESCE(tp.name, '')),
		       COALESCE(NULLIF(TRIM(COALESCE(t.full_name, '')), ''), 'Class Teacher'),
		       COALESCE(a.max_score, 20)::float8,
		       a.due_at
		  FROM assessments_assessment a
		  LEFT JOIN curriculum_topic tp ON tp.id = a.topic_id
		  LEFT JOIN LATERAL (
			SELECT l.name AS level, sj.name AS subject, c.teacher_id
			  FROM assessment_classes ac
			  LEFT JOIN teacher_class_spaces sp ON sp.id = ac.space_id
			  JOIN classes_class c ON c.id = COALESCE(ac.class_id, sp.class_id)
			  JOIN classes_classenrollment e ON e.enrolled_class_id = c.id AND e.student_id = $1 AND e.status = 'active'
			  LEFT JOIN curriculum_classlevel l ON l.id = c.class_level_id
			  LEFT JOIN institutions_institutionsubject isub ON isub.id = c.institution_subject_id
			  LEFT JOIN curriculum_subject sj ON sj.id = isub.subject_id
			 WHERE ac.assessment_id = a.id
			 ORDER BY c.id ASC LIMIT 1
		  ) cls ON true
		  LEFT JOIN accounts_user t ON t.id = cls.teacher_id
		 WHERE a.id = $2
		   AND (
			cls.level IS NOT NULL
			OR EXISTS (SELECT 1 FROM assessments_submission s WHERE s.assessment_id = a.id AND s.student_id = $1)
		   )`, learnerID, assessmentID).Scan(
		&title, &aType, &instructionsText, &levelName, &subjectName, &topicName, &teacherName, &maxScore, &dueAt,
	)
	if err != nil {
		return 0, err
	}

	var subStatus string
	var totalScore *float64
	var submittedAt *time.Time
	var answersRaw []byte
	_ = h.pool.QueryRow(ctx, `
		SELECT s.status, COALESCE(g.score::float8, s.total_score::float8), s.submitted_at, COALESCE(s.answers_data, '{}'::jsonb)
		  FROM assessments_submission s
		  LEFT JOIN grading_graderecord g ON g.submission_id = s.id
		 WHERE s.assessment_id = $1 AND s.student_id = $2
		 ORDER BY s.id DESC LIMIT 1`, assessmentID, learnerID).Scan(&subStatus, &totalScore, &submittedAt, &answersRaw)

	status := "draft"
	if subStatus == "submitted" || subStatus == "graded" {
		status = subStatus
	}
	dueLabel := "Due soon"
	dueLong := "No due date"
	if dueAt != nil {
		dueLabel = "Due " + dueAt.Format("Mon 2 Jan 15:04")
		dueLong = dueAt.Format("Mon 2 Jan 2006 · 15:04")
	}
	subParts := []string{}
	if levelName != "" {
		subParts = append(subParts, levelName)
	}
	if subjectName != "" {
		subParts = append(subParts, subjectName)
	}
	if topicName != "" {
		subParts = append(subParts, topicName)
	}
	subtitle := strings.Join(subParts, " · ")
	scenario := strings.TrimSpace(instructionsText)
	if scenario == "" {
		scenario = fmt.Sprintf("Complete %s and show all workings clearly with appropriate units.", title)
	}
	scoreMax := int(math.Round(maxScore))
	if scoreMax <= 0 {
		scoreMax = 20
	}
	scoreObt := 0
	if totalScore != nil {
		scoreObt = int(math.Round(*totalScore))
	}
	pct := 0
	if scoreMax > 0 {
		pct = int(math.Round(float64(scoreObt) * 100 / float64(scoreMax)))
	}
	raceEach := int(math.Round(float64(pct) * 5 / 100))
	if raceEach > 5 {
		raceEach = 5
	}
	if raceEach < 0 {
		raceEach = 0
	}
	verdict := "Good progress"
	cbcLevel := "CBC: Meeting Expectations"
	if pct >= 85 {
		verdict = "Excellent work"
		cbcLevel = "CBC: Exceeding Expectations"
	} else if pct < 60 {
		verdict = "Keep practising"
		cbcLevel = "CBC: Developing"
	}
	submittedLabel := "Not submitted"
	if submittedAt != nil {
		submittedLabel = "Submitted " + submittedAt.Format("Mon")
	}
	gradedLabel := ""
	if status == "graded" {
		gradedLabel = "Marked"
	}

	stepsJSON, _ := json.Marshal([]map[string]string{
		{"title": "Read the problem", "body": scenario},
		{"title": "Show your workings", "body": "Write each step clearly in the editor or scan your handwritten workings."},
		{"title": "Review and submit", "body": "Check your units, record your 60-second viva if required, and submit."},
	})
	checklistJSON, _ := json.Marshal([]map[string]any{
		{"key": "read", "title": "Understand the task", "sub": "Review instructions and required evidence.", "done": true},
		{"key": "work", "title": "Complete your solution", "sub": "Show clear workings and state the final answer.", "done": status != "draft"},
		{"key": "viva", "title": "Record viva", "sub": "Explain your approach in 60 seconds or less.", "done": false},
	})
	filesJSON, _ := json.Marshal([]map[string]string{
		{"id": "f-text", "name": title + " – Solution.docx", "size": "12 KB", "kind": "text"},
	})
	refKey := strconv.FormatInt(assessmentID, 10)
	kind := "Activity of Integration"
	if strings.EqualFold(aType, "quiz") {
		kind = "Topic Check"
	}

	var briefID int64
	err = h.pool.QueryRow(ctx, `
		INSERT INTO learner_assignment_briefs (
			learner_user_id, assessment_id, ref_key, title, subject_name, topic_name,
			crumbs, phone_crumbs, feedback_crumbs, feedback_phone_crumbs,
			kind, feedback_kind, due_label, due_long, subtitle,
			scenario, competency, competency_tag,
			steps_json, checklist_json, files_json,
			editor_draft, attempts_used, attempts_max, assessment_label, counts_toward, weight_label,
			status, submitted_label, graded_label, verdict, verdict_text, cbc_level,
			score_obtained, score_max, race_max_per_criterion,
			race_relevance, race_accuracy, race_coherence, race_excellence,
			race_note_relevance, race_note_accuracy, race_note_coherence, race_note_excellence,
			teacher_name, teacher_role, teacher_country, teacher_verified,
			teacher_graded_label, teacher_phone_graded, teacher_comment
		) VALUES (
			$1, $2, $3, $4, $5, $6,
			$7, $7, $8, $8,
			$9, $9, $10, $11, $12,
			$13, $14, 'Problem solving',
			$15, $16, $17,
			$18, $19, 2, 'RACE rubric', '10%', '10%',
			$20, $21, $22, $23, $24, $25,
			$26, $27, 5,
			$28, $28, $28, $28,
			'Addresses the task requirements.', 'Calculations and units checked.',
			'Steps are clearly presented.', 'Demonstrates curriculum understanding.',
			$29, $30, 'Uganda', true,
			$22, $22, $31
		)
		ON CONFLICT (learner_user_id, ref_key) DO UPDATE SET
			assessment_id = EXCLUDED.assessment_id,
			updated_at = now()
		RETURNING id`,
		learnerID, assessmentID, refKey, title, subjectName, topicName,
		[]string{"Assignments", subjectName}, []string{"Assignments", subjectName, "Feedback"},
		kind, dueLabel, dueLong, subtitle,
		scenario, fmt.Sprintf("Apply %s concepts to solve real-life problems clearly.", subjectName),
		stepsJSON, checklistJSON, filesJSON,
		fmt.Sprintf("# Solution: %s\n\n", title), func() int {
			if status == "submitted" || status == "graded" {
				return 1
			}
			return 0
		}(),
		status, submittedLabel, gradedLabel, verdict,
		fmt.Sprintf("You scored %d out of %d (%d%%) on %s.", scoreObt, scoreMax, pct, title), cbcLevel,
		scoreObt, scoreMax, raceEach,
		teacherName, subjectName+" Teacher · Maple Online School",
		fmt.Sprintf("Good effort on %s. Review the criteria above and continue practising key concepts.", title),
	).Scan(&briefID)
	return briefID, err
}

func (h *Handler) getLearnerAssignmentWork(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	user := identity.UserFrom(ctx)
	ref := chi.URLParam(r, "ref")
	briefID, err := h.findLearnerBrief(ctx, user.ID, ref, false)
	if errors.Is(err, pgx.ErrNoRows) {
		httpx.WriteError(w, http.StatusNotFound, "not_found", "Assignment not found for this learner.")
		return
	}
	if err != nil {
		serverError(w, err)
		return
	}

	var refKey, title, kind, dueLabel, dueLong, sub, scenario, competency, competencyTag string
	var diagramAsset, graphAsset, editorDraft, finalAnswer, codeDraft, codeLang, codeFile, expOut, expHint, weightLabel string
	var vivaFrame, assessment, countsToward, status, receiptCode, submittedAtLabel string
	var vivaSeconds, vivaMax, attemptsUsed, attemptsMax int
	var assessmentID *int64
	var crumbs, phoneCrumbs, domains, skills, instructions, questions, vivaTips, competencyTags []string
	var stepsRaw, scenarioTasksRaw, checklistRaw, filesRaw []byte

	err = h.pool.QueryRow(ctx, `
		SELECT ref_key, assessment_id, title, crumbs, phone_crumbs, kind, due_label, due_long, subtitle,
		       scenario, competency, competency_tag, competency_tags, diagram_asset, graph_asset,
		       domains, skills, instructions, questions,
		       steps_json, scenario_tasks_json, checklist_json, files_json,
		       editor_draft, final_answer, code_draft, code_language, code_filename, expected_output, expected_output_hint,
		       viva_frame_asset, viva_seconds, viva_max, viva_tips,
		       attempts_used, attempts_max, assessment_label, counts_toward, weight_label, status,
		       receipt_code, submitted_at_label
		  FROM learner_assignment_briefs
		 WHERE id = $1 AND learner_user_id = $2`, briefID, user.ID).Scan(
		&refKey, &assessmentID, &title, &crumbs, &phoneCrumbs, &kind, &dueLabel, &dueLong, &sub,
		&scenario, &competency, &competencyTag, &competencyTags, &diagramAsset, &graphAsset,
		&domains, &skills, &instructions, &questions,
		&stepsRaw, &scenarioTasksRaw, &checklistRaw, &filesRaw,
		&editorDraft, &finalAnswer, &codeDraft, &codeLang, &codeFile, &expOut, &expHint,
		&vivaFrame, &vivaSeconds, &vivaMax, &vivaTips,
		&attemptsUsed, &attemptsMax, &assessment, &countsToward, &weightLabel, &status,
		&receiptCode, &submittedAtLabel,
	)
	if err != nil {
		serverError(w, err)
		return
	}

	resources := []map[string]any{}
	rRows, err := h.pool.Query(ctx, `
		SELECT title, meta, icon_asset, action_label
		  FROM learner_assignment_resources WHERE brief_id = $1 ORDER BY sort_order ASC, id ASC`, briefID)
	if err == nil {
		for rRows.Next() {
			var rt, rm, ri, ra string
			if rRows.Scan(&rt, &rm, &ri, &ra) == nil {
				resources = append(resources, map[string]any{"title": rt, "meta": rm, "icon": ri, "action": ra})
			}
		}
		rRows.Close()
	}

	pages := []string{}
	pRows, err := h.pool.Query(ctx, `
		SELECT image_asset FROM learner_assignment_pages
		 WHERE brief_id = $1 AND page_kind = 'work' ORDER BY sort_order ASC, id ASC`, briefID)
	if err == nil {
		for pRows.Next() {
			var img string
			if pRows.Scan(&img) == nil && img != "" {
				pages = append(pages, img)
			}
		}
		pRows.Close()
	}

	uploads := []map[string]any{}
	uRows, err := h.pool.Query(ctx, `
		SELECT id, kind, filename, content_type, size_bytes, duration_secs, created_at
		  FROM learner_assignment_uploads
		 WHERE brief_id = $1 AND learner_user_id = $2
		 ORDER BY created_at ASC, id ASC`, briefID, user.ID)
	if err == nil {
		for uRows.Next() {
			var uid, sizeBytes int64
			var uKind, uName, uType string
			var uDur int
			var uAt time.Time
			if uRows.Scan(&uid, &uKind, &uName, &uType, &sizeBytes, &uDur, &uAt) == nil {
				uploads = append(uploads, map[string]any{
					"id":           uid,
					"kind":         uKind,
					"filename":     uName,
					"contentType":  uType,
					"sizeBytes":    sizeBytes,
					"sizeLabel":    formatByteSize(sizeBytes),
					"durationSecs": uDur,
					"url":          fmt.Sprintf("%s%s/uploads/%d", pathLearnerAssignment, ref, uid),
					"createdAt":    uAt.UTC().Format(time.RFC3339),
				})
			}
		}
		uRows.Close()
	}

	steps := json.RawMessage(`[]`)
	if len(stepsRaw) > 0 {
		steps = json.RawMessage(stepsRaw)
	}
	scenarioTasks := json.RawMessage(`[]`)
	if len(scenarioTasksRaw) > 0 {
		scenarioTasks = json.RawMessage(scenarioTasksRaw)
	}
	checklist := json.RawMessage(`[]`)
	if len(checklistRaw) > 0 {
		checklist = json.RawMessage(checklistRaw)
	}
	submitFiles := json.RawMessage(`[]`)
	if len(filesRaw) > 0 {
		submitFiles = json.RawMessage(filesRaw)
	}

	httpx.WriteJSON(w, http.StatusOK, map[string]any{
		"id":                 refKey,
		"assessmentId":       assessmentID,
		"crumbs":             nonNilStrings(crumbs),
		"phoneCrumbs":        nonNilStrings(phoneCrumbs),
		"title":              title,
		"due":                dueLabel,
		"dueLong":            dueLong,
		"sub":                sub,
		"kind":               kind,
		"scenario":           scenario,
		"competency":         competency,
		"competencyTag":      competencyTag,
		"competencyTags":     nonNilStrings(competencyTags),
		"diagram":            diagramAsset,
		"graph":              graphAsset,
		"domains":            nonNilStrings(domains),
		"skills":             nonNilStrings(skills),
		"steps":              steps,
		"scenarioTasks":      scenarioTasks,
		"instructions":       nonNilStrings(instructions),
		"questions":          nonNilStrings(questions),
		"resources":          resources,
		"editor":             editorDraft,
		"finalAnswer":        finalAnswer,
		"code":               codeDraft,
		"codeLanguage":       codeLang,
		"codeFilename":       codeFile,
		"expectedOutput":     expOut,
		"expectedOutputHint": expHint,
		"checklist":          checklist,
		"submitFiles":        submitFiles,
		"uploads":            uploads,
		"pages":              pages,
		"viva":               map[string]any{"frame": vivaFrame, "seconds": vivaSeconds, "max": vivaMax},
		"vivaTips":           nonNilStrings(vivaTips),
		"attempts":           map[string]int{"used": attemptsUsed, "max": attemptsMax},
		"assessment":         assessment,
		"countsToward":       countsToward,
		"weight":             weightLabel,
		"status":             status,
		"receiptCode":        receiptCode,
		"submittedAtLabel":   submittedAtLabel,
	})
}

func (h *Handler) postLearnerAssignmentSubmit(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	user := identity.UserFrom(ctx)
	ref := chi.URLParam(r, "ref")
	briefID, err := h.findLearnerBrief(ctx, user.ID, ref, false)
	if errors.Is(err, pgx.ErrNoRows) {
		httpx.WriteError(w, http.StatusNotFound, "not_found", "Assignment not found for this learner.")
		return
	}
	if err != nil {
		serverError(w, err)
		return
	}

	var in struct {
		Action       string          `json:"action"`
		ResponseText string          `json:"response_text"`
		CodeText     *string         `json:"code_text"`
		CodeLanguage *string         `json:"code_language"`
		FinalAnswer  *string         `json:"final_answer"`
		Checklist    json.RawMessage `json:"checklist"`
		Files        json.RawMessage `json:"files"`
		VivaSeconds  *int            `json:"viva_seconds"`
	}
	if err := json.NewDecoder(r.Body).Decode(&in); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid_json", "Invalid submission payload.")
		return
	}
	action := strings.ToLower(strings.TrimSpace(in.Action))
	if action == "" {
		action = "submit"
	}
	if action != "save_draft" && action != "submit" {
		httpx.WriteError(w, http.StatusBadRequest, "invalid_action", "Action must be save_draft or submit.")
		return
	}

	files := in.Files
	if len(files) == 0 {
		files = nil
	}
	checklist := in.Checklist
	if len(checklist) == 0 {
		checklist = nil
	}

	var refKey, statusOut string
	var attemptsUsed int
	var assessmentID *int64

	if action == "save_draft" {
		if err := h.pool.QueryRow(ctx, `
			UPDATE learner_assignment_briefs
			   SET editor_draft = CASE WHEN $1 <> '' THEN $1 ELSE editor_draft END,
			       code_draft = COALESCE($2, code_draft),
			       code_language = COALESCE($3, code_language),
			       final_answer = COALESCE($4, final_answer),
			       checklist_json = COALESCE($5::jsonb, checklist_json),
			       files_json = COALESCE($6::jsonb, files_json),
			       viva_seconds = COALESCE($7, viva_seconds),
			       status = CASE WHEN status = 'graded' THEN status ELSE 'draft' END,
			       updated_at = now()
			 WHERE id = $8 AND learner_user_id = $9
			RETURNING ref_key, assessment_id, attempts_used, status`,
			in.ResponseText, in.CodeText, in.CodeLanguage, in.FinalAnswer,
			nullableJSONBytes(checklist), nullableJSONBytes(files), in.VivaSeconds,
			briefID, user.ID,
		).Scan(&refKey, &assessmentID, &attemptsUsed, &statusOut); err != nil {
			serverError(w, err)
			return
		}
		if assessmentID != nil && *assessmentID > 0 {
			_, _ = h.pool.Exec(ctx, `
				INSERT INTO learner_work_drafts (assessment_id, student_id, saved_at)
				VALUES ($1, $2, now())
				ON CONFLICT (assessment_id, student_id) DO UPDATE SET saved_at = now()`,
				*assessmentID, user.ID)
			draftJSON, _ := json.Marshal(map[string]any{
				"response_text": in.ResponseText,
				"code_text":     in.CodeText,
				"viva_seconds":  in.VivaSeconds,
			})
			_, _ = h.pool.Exec(ctx, `
				INSERT INTO assessments_submission (assessment_id, student_id, status, answers_data)
				SELECT $1, $2, 'in_progress', $3::jsonb
				 WHERE NOT EXISTS (
					SELECT 1 FROM assessments_submission WHERE assessment_id = $1 AND student_id = $2
				 )`, *assessmentID, user.ID, string(draftJSON))
			_, _ = h.pool.Exec(ctx, `
				UPDATE assessments_submission
				   SET answers_data = $3::jsonb
				 WHERE assessment_id = $1 AND student_id = $2 AND status = 'in_progress'`,
				*assessmentID, user.ID, string(draftJSON))
		}
		httpx.WriteJSON(w, http.StatusOK, map[string]any{
			"assignment":    refKey,
			"attempts_used": attemptsUsed,
			"status":        statusOut,
			"saved_at":      time.Now().UTC().Format(time.RFC3339),
		})
		return
	}

	submittedFiles := files
	if len(submittedFiles) == 0 {
		submittedFiles = json.RawMessage(`[]`)
	}
	submittedAtLabel := "Today · " + time.Now().Format("15:04")
	if err := h.pool.QueryRow(ctx, `
		UPDATE learner_assignment_briefs
		   SET editor_draft = CASE WHEN $1 <> '' THEN $1 ELSE editor_draft END,
		       code_draft = COALESCE($2, code_draft),
		       code_language = COALESCE($3, code_language),
		       final_answer = COALESCE($4, final_answer),
		       checklist_json = COALESCE($5::jsonb, checklist_json),
		       files_json = COALESCE($6::jsonb, files_json),
		       viva_seconds = COALESCE($7, viva_seconds),
		       attempts_used = attempts_used + 1,
		       status = 'submitted',
		       submitted_label = $8,
		       submitted_at_label = $9,
		       updated_at = now()
		 WHERE id = $10 AND learner_user_id = $11
		RETURNING ref_key, assessment_id, attempts_used`,
		in.ResponseText, in.CodeText, in.CodeLanguage, in.FinalAnswer,
		nullableJSONBytes(checklist), nullableJSONBytes(files), in.VivaSeconds,
		"Submitted "+time.Now().Format("Mon"), submittedAtLabel, briefID, user.ID,
	).Scan(&refKey, &assessmentID, &attemptsUsed); err != nil {
		serverError(w, err)
		return
	}

	var subID int64
	if err := h.pool.QueryRow(ctx, `
		INSERT INTO learner_work_submissions (learner_user_id, assignment_ref, response_text, files_json, status)
		VALUES ($1, $2, $3, $4, 'submitted') RETURNING id`,
		user.ID, refKey, in.ResponseText, submittedFiles).Scan(&subID); err != nil {
		serverError(w, err)
		return
	}
	receiptCode := fmt.Sprintf("MA-%d", 2040+subID)
	_, _ = h.pool.Exec(ctx, `UPDATE learner_assignment_briefs SET receipt_code = $1 WHERE id = $2 AND learner_user_id = $3`, receiptCode, briefID, user.ID)

	// Sync to assessments_submission so /learn/assignments and teacher grading queues immediately see the submission.
	if assessmentID != nil && *assessmentID > 0 {
		_, _ = h.pool.Exec(ctx, `DELETE FROM learner_work_drafts WHERE assessment_id = $1 AND student_id = $2`, *assessmentID, user.ID)
		payloadJSON, _ := json.Marshal(map[string]any{
			"response_text": in.ResponseText,
			"code_text":     in.CodeText,
			"viva_seconds":  in.VivaSeconds,
			"files":         json.RawMessage(submittedFiles),
		})
		tag, execErr := h.pool.Exec(ctx, `
			UPDATE assessments_submission
			   SET status = 'submitted', submitted_at = now(), answers_data = $3::jsonb
			 WHERE assessment_id = $1 AND student_id = $2`,
			*assessmentID, user.ID, string(payloadJSON))
		if execErr == nil && tag.RowsAffected() == 0 {
			_, _ = h.pool.Exec(ctx, `
				INSERT INTO assessments_submission (assessment_id, student_id, status, submitted_at, answers_data)
				VALUES ($1, $2, 'submitted', now(), $3::jsonb)`,
				*assessmentID, user.ID, string(payloadJSON))
		}
	}

	httpx.WriteJSON(w, http.StatusCreated, map[string]any{
		"id":                 subID,
		"assignment":         refKey,
		"attempts_used":      attemptsUsed,
		"status":             "submitted",
		"receipt_code":       receiptCode,
		"submitted_at_label": submittedAtLabel,
	})
}

func formatByteSize(n int64) string {
	if n >= 1024*1024 {
		return fmt.Sprintf("%.1f MB", float64(n)/(1024*1024))
	}
	if n >= 1024 {
		return fmt.Sprintf("%d KB", (n+512)/1024)
	}
	return fmt.Sprintf("%d B", n)
}

const maxAssignmentUploadBytes = 15 << 20 // 15 MB

func (h *Handler) postLearnerAssignmentUpload(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	user := identity.UserFrom(ctx)
	ref := chi.URLParam(r, "ref")
	briefID, err := h.findLearnerBrief(ctx, user.ID, ref, false)
	if errors.Is(err, pgx.ErrNoRows) {
		httpx.WriteError(w, http.StatusNotFound, "not_found", "Assignment not found for this learner.")
		return
	}
	if err != nil {
		serverError(w, err)
		return
	}

	var kind, filename, contentType string
	var durationSecs int
	var data []byte

	ct := strings.ToLower(r.Header.Get("Content-Type"))
	if strings.HasPrefix(ct, "multipart/form-data") {
		r.Body = http.MaxBytesReader(w, r.Body, maxAssignmentUploadBytes+65536)
		if err := r.ParseMultipartForm(maxAssignmentUploadBytes); err != nil {
			httpx.WriteError(w, http.StatusBadRequest, "invalid_upload", "File is too large or malformed (max 15 MB).")
			return
		}
		file, hdr, err := r.FormFile("file")
		if err != nil {
			httpx.WriteError(w, http.StatusBadRequest, "missing_file", "A file field is required.")
			return
		}
		defer file.Close()
		data, err = io.ReadAll(io.LimitReader(file, maxAssignmentUploadBytes+1))
		if err != nil {
			serverError(w, err)
			return
		}
		if len(data) == 0 || int64(len(data)) > maxAssignmentUploadBytes {
			httpx.WriteError(w, http.StatusBadRequest, "invalid_file_size", "Uploaded file must be between 1 byte and 15 MB.")
			return
		}
		filename = filepath.Base(strings.TrimSpace(hdr.Filename))
		contentType = strings.TrimSpace(hdr.Header.Get("Content-Type"))
		kind = strings.ToLower(strings.TrimSpace(r.FormValue("kind")))
		if d, err := strconv.Atoi(strings.TrimSpace(r.FormValue("duration_secs"))); err == nil && d >= 0 {
			durationSecs = d
		}
	} else {
		var in struct {
			Kind         string `json:"kind"`
			Filename     string `json:"filename"`
			ContentType  string `json:"content_type"`
			DurationSecs int    `json:"duration_secs"`
			DataBase64   string `json:"data_base64"`
		}
		if err := json.NewDecoder(io.LimitReader(r.Body, maxAssignmentUploadBytes*2)).Decode(&in); err != nil {
			httpx.WriteError(w, http.StatusBadRequest, "invalid_json", "Invalid upload payload.")
			return
		}
		rawB64 := strings.TrimSpace(in.DataBase64)
		if idx := strings.Index(rawB64, ","); idx != -1 && strings.HasPrefix(rawB64[:idx], "data:") {
			rawB64 = rawB64[idx+1:]
		}
		data, err = base64.StdEncoding.DecodeString(rawB64)
		if err != nil || len(data) == 0 || int64(len(data)) > maxAssignmentUploadBytes {
			httpx.WriteError(w, http.StatusBadRequest, "invalid_file_data", "Base64 file data is invalid or exceeds 15 MB.")
			return
		}
		filename = filepath.Base(strings.TrimSpace(in.Filename))
		contentType = strings.TrimSpace(in.ContentType)
		kind = strings.ToLower(strings.TrimSpace(in.Kind))
		if in.DurationSecs > 0 {
			durationSecs = in.DurationSecs
		}
	}

	if kind != "file" && kind != "scan" && kind != "voice" {
		kind = "file"
	}
	if filename == "" || filename == "." || filename == "/" {
		switch kind {
		case "scan":
			filename = fmt.Sprintf("scan-%d.jpg", time.Now().Unix())
		case "voice":
			filename = fmt.Sprintf("viva-%d.webm", time.Now().Unix())
		default:
			filename = fmt.Sprintf("attachment-%d.bin", time.Now().Unix())
		}
	}
	if contentType == "" || contentType == "application/octet-stream" {
		contentType = http.DetectContentType(data)
		if kind == "voice" && strings.HasPrefix(contentType, "application/") {
			contentType = "audio/webm"
		}
	}

	var uploadID int64
	var createdAt time.Time
	if err := h.pool.QueryRow(ctx, `
		INSERT INTO learner_assignment_uploads (brief_id, learner_user_id, kind, filename, content_type, size_bytes, duration_secs, bytes)
		VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
		RETURNING id, created_at`,
		briefID, user.ID, kind, filename, contentType, int64(len(data)), durationSecs, data,
	).Scan(&uploadID, &createdAt); err != nil {
		serverError(w, err)
		return
	}

	if kind == "voice" && durationSecs > 0 {
		_, _ = h.pool.Exec(ctx, `
			UPDATE learner_assignment_briefs SET viva_seconds = $1, updated_at = now()
			 WHERE id = $2 AND learner_user_id = $3`, durationSecs, briefID, user.ID)
	}

	httpx.WriteJSON(w, http.StatusCreated, map[string]any{
		"id":           uploadID,
		"kind":         kind,
		"filename":     filename,
		"contentType":  contentType,
		"sizeBytes":    int64(len(data)),
		"sizeLabel":    formatByteSize(int64(len(data))),
		"durationSecs": durationSecs,
		"url":          fmt.Sprintf("%s%s/uploads/%d", pathLearnerAssignment, ref, uploadID),
		"createdAt":    createdAt.UTC().Format(time.RFC3339),
	})
}

func (h *Handler) getLearnerAssignmentUpload(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	user := identity.UserFrom(ctx)
	uploadID, err := strconv.ParseInt(strings.TrimSpace(chi.URLParam(r, "uploadId")), 10, 64)
	if err != nil || uploadID <= 0 {
		httpx.WriteError(w, http.StatusBadRequest, "invalid_upload_id", "Invalid upload id.")
		return
	}
	var filename, contentType string
	var data []byte
	err = h.pool.QueryRow(ctx, `
		SELECT filename, content_type, bytes
		  FROM learner_assignment_uploads
		 WHERE id = $1 AND learner_user_id = $2`, uploadID, user.ID).Scan(&filename, &contentType, &data)
	if errors.Is(err, pgx.ErrNoRows) {
		httpx.WriteError(w, http.StatusNotFound, "not_found", "Upload not found.")
		return
	}
	if err != nil {
		serverError(w, err)
		return
	}
	if contentType == "" {
		contentType = "application/octet-stream"
	}
	w.Header().Set("Content-Type", contentType)
	w.Header().Set("Content-Disposition", fmt.Sprintf("inline; filename=%q", filename))
	w.Header().Set("Cache-Control", "private, max-age=300")
	w.WriteHeader(http.StatusOK)
	_, _ = w.Write(data)
}

func (h *Handler) deleteLearnerAssignmentUpload(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	user := identity.UserFrom(ctx)
	uploadID, err := strconv.ParseInt(strings.TrimSpace(chi.URLParam(r, "uploadId")), 10, 64)
	if err != nil || uploadID <= 0 {
		httpx.WriteError(w, http.StatusBadRequest, "invalid_upload_id", "Invalid upload id.")
		return
	}
	tag, err := h.pool.Exec(ctx, `
		DELETE FROM learner_assignment_uploads WHERE id = $1 AND learner_user_id = $2`, uploadID, user.ID)
	if err != nil {
		serverError(w, err)
		return
	}
	if tag.RowsAffected() == 0 {
		httpx.WriteError(w, http.StatusNotFound, "not_found", "Upload not found.")
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"deleted": true, "id": uploadID})
}

func nullableJSONBytes(b json.RawMessage) *string {
	if len(b) == 0 {
		return nil
	}
	s := string(b)
	return &s
}

func (h *Handler) getLearnerAssignmentFeedback(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	user := identity.UserFrom(ctx)
	ref := chi.URLParam(r, "ref")
	briefID, err := h.findLearnerBrief(ctx, user.ID, ref, true)
	if errors.Is(err, pgx.ErrNoRows) {
		httpx.WriteError(w, http.StatusNotFound, "not_found", "Assignment feedback not found for this learner.")
		return
	}
	if err != nil {
		serverError(w, err)
		return
	}

	var refKey, title, subLine, fbKind, submitted, graded, verdict, verdictText, cbcLevel, correctionFormula, revisitSkill string
	var rRel, rAcc, rCoh, rExc, raceMax, scoreObt, scoreMax int
	var rnRel, rnAcc, rnCoh, rnExc string
	var tName, tRole, tCountry, tGraded, tPhoneGraded, tPhoto, tComment string
	var tVerified bool
	var tVoiceSec, vSec int
	var vTitle, vSub, vFrame, nextSummary string
	var fbCrumbs, fbPhoneCrumbs, valuesSeen []string
	var practiceResRaw []byte

	err = h.pool.QueryRow(ctx, `
		SELECT ref_key, title, subtitle, feedback_crumbs, feedback_phone_crumbs, feedback_kind,
		       submitted_label, graded_label, verdict, verdict_text, cbc_level,
		       correction_formula, revisit_skill,
		       score_obtained, score_max, race_max_per_criterion,
		       race_relevance, race_accuracy, race_coherence, race_excellence,
		       race_note_relevance, race_note_accuracy, race_note_coherence, race_note_excellence,
		       values_seen, teacher_name, teacher_role, teacher_country, teacher_verified,
		       teacher_graded_label, teacher_phone_graded,
		       teacher_photo_asset, teacher_voice_seconds, teacher_comment,
		       video_title, video_subtitle, video_frame_asset, video_seconds, next_steps_summary,
		       practice_result_json
		  FROM learner_assignment_briefs
		 WHERE id = $1 AND learner_user_id = $2`, briefID, user.ID).Scan(
		&refKey, &title, &subLine, &fbCrumbs, &fbPhoneCrumbs, &fbKind,
		&submitted, &graded, &verdict, &verdictText, &cbcLevel,
		&correctionFormula, &revisitSkill,
		&scoreObt, &scoreMax, &raceMax,
		&rRel, &rAcc, &rCoh, &rExc,
		&rnRel, &rnAcc, &rnCoh, &rnExc,
		&valuesSeen, &tName, &tRole, &tCountry, &tVerified,
		&tGraded, &tPhoneGraded,
		&tPhoto, &tVoiceSec, &tComment,
		&vTitle, &vSub, &vFrame, &vSec, &nextSummary,
		&practiceResRaw,
	)
	if err != nil {
		serverError(w, err)
		return
	}

	pages := []map[string]any{}
	pRows, err := h.pool.Query(ctx, `
		SELECT image_asset, thumb_asset, note
		  FROM learner_assignment_pages
		 WHERE brief_id = $1 AND page_kind = 'annotated' ORDER BY sort_order ASC, id ASC`, briefID)
	if err == nil {
		for pRows.Next() {
			var img, thumb string
			var note *string
			if pRows.Scan(&img, &thumb, &note) == nil {
				pages = append(pages, map[string]any{"image": img, "thumb": thumb, "note": note})
			}
		}
		pRows.Close()
	}

	chapters := []map[string]any{}
	transcript := []map[string]any{}
	skillsSeen := []map[string]any{}
	nextSteps := []map[string]any{}
	practice := []map[string]any{}

	iRows, err := h.pool.Query(ctx, `
		SELECT item_kind, at_seconds, item_key, title, subtitle, action_label, icon_asset, score_level, options, answer_index, explanation, skill_group
		  FROM learner_assignment_feedback_items
		 WHERE brief_id = $1 ORDER BY sort_order ASC, id ASC`, briefID)
	if err == nil {
		for iRows.Next() {
			var ik, key, itTitle, sub, act, icon, explanation, skillGroup string
			var atSec, scoreLvl, ansIdx int
			var opts []string
			if iRows.Scan(&ik, &atSec, &key, &itTitle, &sub, &act, &icon, &scoreLvl, &opts, &ansIdx, &explanation, &skillGroup) == nil {
				switch ik {
				case "chapter":
					chapters = append(chapters, map[string]any{"at": atSec, "title": itTitle})
				case "transcript":
					transcript = append(transcript, map[string]any{"at": atSec, "text": itTitle})
				case "skill":
					skillsSeen = append(skillsSeen, map[string]any{"key": key, "label": itTitle, "icon": icon, "id": scoreLvl})
				case "next_step":
					nextSteps = append(nextSteps, map[string]any{"key": key, "title": itTitle, "sub": sub, "action": act, "icon": icon})
				case "practice":
					practice = append(practice, map[string]any{
						"text":        itTitle,
						"options":     nonNilStrings(opts),
						"answer":      ansIdx,
						"explanation": explanation,
						"skillGroup":  skillGroup,
					})
				}
			}
		}
		iRows.Close()
	}

	if raceMax <= 0 {
		raceMax = 5
	}
	if scoreMax <= 0 {
		scoreMax = raceMax * 4
	}
	if scoreObt <= 0 && (rRel+rAcc+rCoh+rExc) > 0 {
		scoreObt = rRel + rAcc + rCoh + rExc
	}
	if vTitle == "" {
		vTitle = "Video walkthrough"
	}

	var practiceResult any
	if len(practiceResRaw) > 0 && string(practiceResRaw) != "null" {
		practiceResult = json.RawMessage(practiceResRaw)
	}

	httpx.WriteJSON(w, http.StatusOK, map[string]any{
		"id":                  refKey,
		"crumbs":              nonNilStrings(fbCrumbs),
		"phoneCrumbs":         nonNilStrings(fbPhoneCrumbs),
		"title":               title,
		"sub":                 subLine,
		"submitted":           submitted,
		"graded":              graded,
		"kind":                fbKind,
		"scoreObtained":       scoreObt,
		"scoreMax":            scoreMax,
		"raceMaxPerCriterion": raceMax,
		"cbcLevel":            cbcLevel,
		"correctionFormula":   correctionFormula,
		"revisitSkill":        revisitSkill,
		"verdict":             verdict,
		"verdictText":         verdictText,
		"race": map[string]int{
			"relevance": rRel, "accuracy": rAcc, "coherence": rCoh, "excellence": rExc,
		},
		"raceNotes": map[string]string{
			"relevance": rnRel, "accuracy": rnAcc, "coherence": rnCoh, "excellence": rnExc,
		},
		"skillsSeen": skillsSeen,
		"valuesSeen": nonNilStrings(valuesSeen),
		"teacher": map[string]any{
			"name":         tName,
			"role":         tRole,
			"country":      tCountry,
			"verified":     tVerified,
			"graded":       tGraded,
			"phoneGraded":  tPhoneGraded,
			"photo":        tPhoto,
			"voiceSeconds": tVoiceSec,
			"comment":      tComment,
		},
		"pages": pages,
		"video": map[string]any{
			"title":      vTitle,
			"subtitle":   vSub,
			"frame":      vFrame,
			"seconds":    vSec,
			"chapters":   chapters,
			"transcript": transcript,
		},
		"nextStepsSummary": nextSummary,
		"next":             nextSteps,
		"practice":         practice,
		"practiceResult":   practiceResult,
	})
}

func (h *Handler) postLearnerAssignmentPractice(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	user := identity.UserFrom(ctx)
	ref := chi.URLParam(r, "ref")
	briefID, err := h.findLearnerBrief(ctx, user.ID, ref, true)
	if errors.Is(err, pgx.ErrNoRows) {
		httpx.WriteError(w, http.StatusNotFound, "not_found", "Assignment feedback not found for this learner.")
		return
	}
	if err != nil {
		serverError(w, err)
		return
	}
	var in struct {
		Correct int    `json:"correct"`
		Total   int    `json:"total"`
		Picks   []*int `json:"picks"`
	}
	if err := json.NewDecoder(r.Body).Decode(&in); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid_json", "Invalid practice payload.")
		return
	}
	payload := map[string]any{
		"correct":     in.Correct,
		"total":       in.Total,
		"picks":       in.Picks,
		"completedAt": time.Now().UTC().Format(time.RFC3339),
	}
	raw, _ := json.Marshal(payload)
	if _, err := h.pool.Exec(ctx, `
		UPDATE learner_assignment_briefs
		   SET practice_result_json = $1::jsonb, updated_at = now()
		 WHERE id = $2 AND learner_user_id = $3`, string(raw), briefID, user.ID); err != nil {
		serverError(w, err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, payload)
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
