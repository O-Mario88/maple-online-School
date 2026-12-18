package account

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"math"
	"net/http"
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
		r.Post(pathLearnerAssignment+"{ref}/submit/", h.postLearnerAssignmentSubmit)
		r.Get(pathLearnerAssignment+"{ref}/feedback/", h.getLearnerAssignmentFeedback)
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
	ID           string                 `json:"id"`
	Title        string                 `json:"title"`
	Subject      string                 `json:"subject"`
	Status       string                 `json:"status"`
	Date         string                 `json:"date"`
	Progress     float64                `json:"progress"`
	Thumb        string                 `json:"thumb"`
	Hero         string                 `json:"hero"`
	Card         string                 `json:"card"`
	Description  string                 `json:"description"`
	Objectives   map[string]string      `json:"objectives"`
	Skills       []string               `json:"skills"`
	Tasks        []ProjectTaskDTO       `json:"tasks"`
	Instructions []string               `json:"instructions"`
	Race         map[string]int         `json:"race,omitempty"`
	Competency   map[string][]int       `json:"competency,omitempty"`
	Feedback     map[string]string      `json:"feedback,omitempty"`
	Attachments  []ProjectAttachmentDTO `json:"attachments,omitempty"`
	Discussion   []ProjectDiscussionDTO `json:"discussion,omitempty"`
}

func (h *Handler) getLearnerProjects(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	user := identity.UserFrom(ctx)

	rows, err := h.pool.Query(ctx, `
		SELECT id, slug, title, subject, status, date_label, progress, thumb_asset, hero_asset,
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
			&dbID, &p.ID, &p.Title, &p.Subject, &p.Status, &p.Date, &p.Progress, &p.Thumb, &p.Hero,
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

func (h *Handler) findLearnerBrief(ctx context.Context, learnerID int64, ref string) (int64, error) {
	var briefID int64
	ref = strings.TrimSpace(ref)
	var err error
	if ref == "" || ref == "default" {
		err = h.pool.QueryRow(ctx, `
			SELECT id FROM learner_assignment_briefs
			 WHERE learner_user_id = $1
			 ORDER BY updated_at DESC, id ASC LIMIT 1`, learnerID).Scan(&briefID)
	} else {
		err = h.pool.QueryRow(ctx, `
			SELECT id FROM learner_assignment_briefs
			 WHERE learner_user_id = $1 AND ref_key = $2`, learnerID, ref).Scan(&briefID)
		if errors.Is(err, pgx.ErrNoRows) {
			// Fall back only to THIS SAME learner's primary brief when opened via a generic assignment ID from the list.
			err = h.pool.QueryRow(ctx, `
				SELECT id FROM learner_assignment_briefs
				 WHERE learner_user_id = $1
				 ORDER BY updated_at DESC, id ASC LIMIT 1`, learnerID).Scan(&briefID)
		}
	}
	return briefID, err
}

func (h *Handler) getLearnerAssignmentWork(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	user := identity.UserFrom(ctx)
	ref := chi.URLParam(r, "ref")
	briefID, err := h.findLearnerBrief(ctx, user.ID, ref)
	if errors.Is(err, pgx.ErrNoRows) {
		httpx.WriteError(w, http.StatusNotFound, "not_found", "Assignment not found for this learner.")
		return
	}
	if err != nil {
		serverError(w, err)
		return
	}

	var refKey, title, kind, dueLabel, dueLong, sub, scenario, competency, editorDraft string
	var vivaFrame, assessment, countsToward, status string
	var vivaSeconds, vivaMax, attemptsUsed, attemptsMax int
	var crumbs, phoneCrumbs, domains, skills, instructions, questions, vivaTips []string

	err = h.pool.QueryRow(ctx, `
		SELECT ref_key, title, crumbs, phone_crumbs, kind, due_label, due_long, subtitle,
		       scenario, competency, domains, skills, instructions, questions, editor_draft,
		       viva_frame_asset, viva_seconds, viva_max, viva_tips,
		       attempts_used, attempts_max, assessment_label, counts_toward, status
		  FROM learner_assignment_briefs
		 WHERE id = $1 AND learner_user_id = $2`, briefID, user.ID).Scan(
		&refKey, &title, &crumbs, &phoneCrumbs, &kind, &dueLabel, &dueLong, &sub,
		&scenario, &competency, &domains, &skills, &instructions, &questions, &editorDraft,
		&vivaFrame, &vivaSeconds, &vivaMax, &vivaTips,
		&attemptsUsed, &attemptsMax, &assessment, &countsToward, &status,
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

	httpx.WriteJSON(w, http.StatusOK, map[string]any{
		"id":           refKey,
		"crumbs":       nonNilStrings(crumbs),
		"phoneCrumbs":  nonNilStrings(phoneCrumbs),
		"title":        title,
		"due":          dueLabel,
		"dueLong":      dueLong,
		"sub":          sub,
		"kind":         kind,
		"scenario":     scenario,
		"competency":   competency,
		"domains":      nonNilStrings(domains),
		"skills":       nonNilStrings(skills),
		"instructions": nonNilStrings(instructions),
		"questions":    nonNilStrings(questions),
		"resources":    resources,
		"editor":       editorDraft,
		"pages":        pages,
		"viva":         map[string]any{"frame": vivaFrame, "seconds": vivaSeconds, "max": vivaMax},
		"vivaTips":     nonNilStrings(vivaTips),
		"attempts":     map[string]int{"used": attemptsUsed, "max": attemptsMax},
		"assessment":   assessment,
		"countsToward": countsToward,
		"status":       status,
	})
}

func (h *Handler) postLearnerAssignmentSubmit(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	user := identity.UserFrom(ctx)
	ref := chi.URLParam(r, "ref")
	briefID, err := h.findLearnerBrief(ctx, user.ID, ref)
	if errors.Is(err, pgx.ErrNoRows) {
		httpx.WriteError(w, http.StatusNotFound, "not_found", "Assignment not found for this learner.")
		return
	}
	if err != nil {
		serverError(w, err)
		return
	}

	var in struct {
		ResponseText string          `json:"response_text"`
		Files        json.RawMessage `json:"files"`
	}
	if err := json.NewDecoder(r.Body).Decode(&in); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid_json", "Invalid submission payload.")
		return
	}
	files := in.Files
	if len(files) == 0 {
		files = json.RawMessage(`[]`)
	}

	var refKey string
	var attemptsUsed int
	if err := h.pool.QueryRow(ctx, `
		UPDATE learner_assignment_briefs
		   SET editor_draft = CASE WHEN $1 <> '' THEN $1 ELSE editor_draft END,
		       attempts_used = attempts_used + 1,
		       status = 'submitted',
		       submitted_label = $2,
		       updated_at = now()
		 WHERE id = $3 AND learner_user_id = $4
		RETURNING ref_key, attempts_used`,
		in.ResponseText, "Submitted: "+time.Now().Format("Mon, 2 Jan 2006 • 3:04 PM"), briefID, user.ID,
	).Scan(&refKey, &attemptsUsed); err != nil {
		serverError(w, err)
		return
	}

	var subID int64
	if err := h.pool.QueryRow(ctx, `
		INSERT INTO learner_work_submissions (learner_user_id, assignment_ref, response_text, files_json, status)
		VALUES ($1, $2, $3, $4, 'submitted') RETURNING id`,
		user.ID, refKey, in.ResponseText, files).Scan(&subID); err != nil {
		serverError(w, err)
		return
	}
	httpx.WriteJSON(w, http.StatusCreated, map[string]any{
		"id":            subID,
		"assignment":    refKey,
		"attempts_used": attemptsUsed,
		"status":        "submitted",
	})
}

func (h *Handler) getLearnerAssignmentFeedback(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	user := identity.UserFrom(ctx)
	ref := chi.URLParam(r, "ref")
	briefID, err := h.findLearnerBrief(ctx, user.ID, ref)
	if errors.Is(err, pgx.ErrNoRows) {
		httpx.WriteError(w, http.StatusNotFound, "not_found", "Assignment feedback not found for this learner.")
		return
	}
	if err != nil {
		serverError(w, err)
		return
	}

	var refKey, title, fbKind, submitted, graded, verdict, verdictText string
	var rRel, rAcc, rCoh, rExc int
	var rnRel, rnAcc, rnCoh, rnExc string
	var tName, tRole, tGraded, tPhoneGraded, tPhoto, tComment string
	var tVoiceSec, vSec int
	var vFrame string
	var fbCrumbs, fbPhoneCrumbs, valuesSeen []string

	err = h.pool.QueryRow(ctx, `
		SELECT ref_key, title, feedback_crumbs, feedback_phone_crumbs, feedback_kind,
		       submitted_label, graded_label, verdict, verdict_text,
		       race_relevance, race_accuracy, race_coherence, race_excellence,
		       race_note_relevance, race_note_accuracy, race_note_coherence, race_note_excellence,
		       values_seen, teacher_name, teacher_role, teacher_graded_label, teacher_phone_graded,
		       teacher_photo_asset, teacher_voice_seconds, teacher_comment, video_frame_asset, video_seconds
		  FROM learner_assignment_briefs
		 WHERE id = $1 AND learner_user_id = $2`, briefID, user.ID).Scan(
		&refKey, &title, &fbCrumbs, &fbPhoneCrumbs, &fbKind,
		&submitted, &graded, &verdict, &verdictText,
		&rRel, &rAcc, &rCoh, &rExc,
		&rnRel, &rnAcc, &rnCoh, &rnExc,
		&valuesSeen, &tName, &tRole, &tGraded, &tPhoneGraded,
		&tPhoto, &tVoiceSec, &tComment, &vFrame, &vSec,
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
		SELECT item_kind, at_seconds, item_key, title, subtitle, action_label, icon_asset, score_level, options, answer_index
		  FROM learner_assignment_feedback_items
		 WHERE brief_id = $1 ORDER BY sort_order ASC, id ASC`, briefID)
	if err == nil {
		for iRows.Next() {
			var ik, key, itTitle, sub, act, icon string
			var atSec, scoreLvl, ansIdx int
			var opts []string
			if iRows.Scan(&ik, &atSec, &key, &itTitle, &sub, &act, &icon, &scoreLvl, &opts, &ansIdx) == nil {
				switch ik {
				case "chapter":
					chapters = append(chapters, map[string]any{"at": atSec, "title": itTitle})
				case "transcript":
					transcript = append(transcript, map[string]any{"at": atSec, "text": itTitle})
				case "skill":
					skillsSeen = append(skillsSeen, map[string]any{"key": key, "id": scoreLvl})
				case "next_step":
					nextSteps = append(nextSteps, map[string]any{"key": key, "title": itTitle, "sub": sub, "action": act, "icon": icon})
				case "practice":
					practice = append(practice, map[string]any{"text": itTitle, "options": nonNilStrings(opts), "answer": ansIdx})
				}
			}
		}
		iRows.Close()
	}

	httpx.WriteJSON(w, http.StatusOK, map[string]any{
		"id":          refKey,
		"crumbs":      nonNilStrings(fbCrumbs),
		"phoneCrumbs": nonNilStrings(fbPhoneCrumbs),
		"title":       title,
		"submitted":   submitted,
		"graded":      graded,
		"kind":        fbKind,
		"verdict":     verdict,
		"verdictText": verdictText,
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
			"graded":       tGraded,
			"phoneGraded":  tPhoneGraded,
			"photo":        tPhoto,
			"voiceSeconds": tVoiceSec,
			"comment":      tComment,
		},
		"pages": pages,
		"video": map[string]any{
			"frame":      vFrame,
			"seconds":    vSec,
			"chapters":   chapters,
			"transcript": transcript,
		},
		"next":     nextSteps,
		"practice": practice,
	})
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
