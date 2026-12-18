// Package teacherlearners serves the Teacher Mastery Heatmap & 1-Click Intervention Centre
// (/teach/learners): teacher cohorts, curriculum competencies, per-student mastery scores,
// status KPIs, small-group intervention tracking, and 1-click intervention logging.
// Works for both independent teachers (no school membership required) and school teachers.
package teacherlearners

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"math"
	"net/http"
	"slices"
	"strconv"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
	"github.com/O-Mario88/maple-online-School/api/internal/roles"
	"github.com/O-Mario88/maple-online-School/api/internal/teacherscope"
)

const (
	pathLearners      = "/api/v1/teacher/learners/"
	pathCohorts       = pathLearners + "cohorts/"
	pathInterventions = pathLearners + "interventions/"
	pathScores        = pathLearners + "scores/"
	pathCohortID      = pathCohorts + "{id}/"
)

var (
	validColors = map[string]bool{
		"blue": true, "green": true, "amber": true, "red": true,
	}
	validKinds = map[string]bool{
		"intervention_pack": true,
		"parent_update":     true,
		"small_group":       true,
		"check_in":          true,
	}
	defaultCompetencies = []struct{ slug, label string }{
		{"num", "Number & Algebra"},
		{"eq", "Equations & Inequalities"},
		{"fn", "Functions"},
		{"gr", "Graphs"},
		{"geo", "Geometry & Measures"},
		{"trig", "Trigonometry"},
		{"stat", "Statistics"},
		{"prob", "Problem Solving"},
	}
)

type CohortSummary struct {
	ID           int64  `json:"id"`
	Title        string `json:"title"`
	Term         string `json:"term"`
	ColorKey     string `json:"color_key"`
	StudentCount int    `json:"student_count"`
}

type KPIs struct {
	Total        int `json:"total"`
	OnTrack      int `json:"on_track"`
	NeedsSupport int `json:"needs_support"`
	AtRisk       int `json:"at_risk"`
	NoData       int `json:"no_data"`
}

type Competency struct {
	ID       int64  `json:"id"`
	Slug     string `json:"slug"`
	Label    string `json:"label"`
	Avg      *int   `json:"avg"`
	AvgTone  string `json:"avg_tone"`
	Position int    `json:"position"`
}

type StudentRow struct {
	ID                int64  `json:"id"`
	Name              string `json:"name"`
	Email             string `json:"email"`
	AvatarURL         string `json:"avatar_url"`
	Scores            []*int `json:"scores"`
	Overall           *int   `json:"overall"`
	Status            string `json:"status"`
	WeakestCompetency string `json:"weakest_competency"`
}

type Intervention struct {
	ID               int64     `json:"id"`
	CohortID         int64     `json:"cohort_id"`
	StudentID        int64     `json:"student_id"`
	StudentName      string    `json:"student_name"`
	Kind             string    `json:"kind"`
	Summary          string    `json:"summary"`
	CompetencyLabel  string    `json:"competency_label"`
	GroupName        string    `json:"group_name"`
	IncludeVideo     bool      `json:"include_video"`
	IncludeQuestions bool      `json:"include_questions"`
	AutoAssign       bool      `json:"auto_assign"`
	CreatedAt        time.Time `json:"created_at"`
}

type InterventionGroup struct {
	Name            string    `json:"name"`
	CompetencyLabel string    `json:"competency_label"`
	StudentIDs      []int64   `json:"student_ids"`
	StudentNames    []string  `json:"student_names"`
	UpdatedAt       time.Time `json:"updated_at"`
}

type LearnersResponse struct {
	Cohorts       []CohortSummary     `json:"cohorts"`
	ActiveCohort  *CohortSummary      `json:"active_cohort"`
	KPIs          KPIs                `json:"kpis"`
	OverallAvg    *int                `json:"overall_avg"`
	Competencies  []Competency        `json:"competencies"`
	Students      []StudentRow        `json:"students"`
	Interventions []Intervention      `json:"interventions"`
	Groups        []InterventionGroup `json:"groups"`
}

type Handler struct {
	pool        *pgxpool.Pool
	requireUser func(http.Handler) http.Handler
}

func NewHandler(pool *pgxpool.Pool, requireUser func(http.Handler) http.Handler) *Handler {
	return &Handler{pool: pool, requireUser: requireUser}
}

func (h *Handler) Mount(r chi.Router) {
	r.Group(func(r chi.Router) {
		r.Use(h.requireUser)
		r.Get(pathLearners, h.getLearners)
		r.Post(pathCohorts, h.createCohort)
		r.Patch(pathCohortID, h.moveCohort)
		r.Post(pathInterventions, h.createInterventions)
		r.Put(pathScores, h.upsertScore)
	})
}

func (h *Handler) authorizeTeacher(ctx context.Context, w http.ResponseWriter, r *http.Request) (identity.User, bool) {
	user := identity.UserFrom(r.Context())
	if user.Role == "teacher" {
		return user, true
	}
	hasSchool, err := dbgen.New(h.pool).TeacherHasActiveSchool(ctx, dbgen.TeacherHasActiveSchoolParams{
		UserID:     user.ID,
		StaffRoles: roles.Staff,
	})
	if err != nil {
		failed(w, err)
		return identity.User{}, false
	}
	if !hasSchool {
		httpx.WriteError(w, http.StatusForbidden, "forbidden", "Only teachers can manage learner mastery.")
		return identity.User{}, false
	}
	return user, true
}

func (h *Handler) getLearners(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	user, ok := h.authorizeTeacher(ctx, w, r)
	if !ok {
		return
	}
	q := dbgen.New(h.pool)
	ws, ok := teacherscope.ResolveOrWrite(ctx, q, w, r, user)
	if !ok {
		return
	}
	rows, err := q.ListTeacherCohorts(ctx, dbgen.ListTeacherCohortsParams{
		TeacherID: user.ID, WorkspaceSchool: ws.Filter, ShowUnsorted: ws.ShowsUnsorted(),
	})
	if err != nil {
		failed(w, err)
		return
	}

	cohorts := make([]CohortSummary, 0, len(rows))
	for _, row := range rows {
		cohorts = append(cohorts, CohortSummary{
			ID:           row.ID,
			Title:        row.Title,
			Term:         row.Term,
			ColorKey:     row.ColorKey,
			StudentCount: int(row.StudentCount),
		})
	}

	resp := LearnersResponse{
		Cohorts:       cohorts,
		Competencies:  []Competency{},
		Students:      []StudentRow{},
		Interventions: []Intervention{},
		Groups:        []InterventionGroup{},
	}

	if len(cohorts) == 0 {
		httpx.WriteJSON(w, http.StatusOK, resp)
		return
	}

	activeIdx := 0
	if raw := strings.TrimSpace(r.URL.Query().Get("cohort")); raw != "" {
		wantID, err := strconv.ParseInt(raw, 10, 64)
		if err != nil || wantID <= 0 {
			httpx.WriteError(w, http.StatusBadRequest, "invalid", "Invalid cohort id.")
			return
		}
		found := -1
		for i, c := range cohorts {
			if c.ID == wantID {
				found = i
				break
			}
		}
		if found < 0 {
			httpx.WriteError(w, http.StatusNotFound, "not_found", "Cohort not found.")
			return
		}
		activeIdx = found
	}

	active := cohorts[activeIdx]
	resp.ActiveCohort = &active

	compRows, err := q.ListCohortCompetencies(ctx, active.ID)
	if err != nil {
		failed(w, err)
		return
	}
	studentRows, err := q.ListCohortStudents(ctx, active.ID)
	if err != nil {
		failed(w, err)
		return
	}
	scoreRows, err := q.ListCohortMasteryScores(ctx, active.ID)
	if err != nil {
		failed(w, err)
		return
	}
	intRows, err := q.ListCohortInterventions(ctx, dbgen.ListCohortInterventionsParams{
		CohortID:  active.ID,
		TeacherID: user.ID,
	})
	if err != nil {
		failed(w, err)
		return
	}

	// Index scores by (studentID, competencyID).
	type scoreKey struct {
		studentID    int64
		competencyID int64
	}
	scoreMap := make(map[scoreKey]int, len(scoreRows))
	for _, sr := range scoreRows {
		if sr.Score.Valid {
			scoreMap[scoreKey{studentID: sr.StudentID, competencyID: sr.CompetencyID}] = int(sr.Score.Int32)
		}
	}

	compSums := make([]int, len(compRows))
	compCounts := make([]int, len(compRows))

	students := make([]StudentRow, 0, len(studentRows))
	var overallSum, overallCount int

	for _, st := range studentRows {
		scores := make([]*int, len(compRows))
		var sum, count int
		minScore := 101
		weakest := ""

		for i, comp := range compRows {
			val, exists := scoreMap[scoreKey{studentID: st.StudentID, competencyID: comp.ID}]
			if !exists {
				continue
			}
			v := val
			scores[i] = &v
			sum += val
			count++
			compSums[i] += val
			compCounts[i]++
			if val < minScore {
				minScore = val
				weakest = comp.Label
			}
		}

		var overall *int
		status := "no_data"
		if count > 0 {
			avg := int(math.Round(float64(sum) / float64(count)))
			overall = &avg
			overallSum += avg
			overallCount++
			switch {
			case avg >= 80 && minScore >= 55:
				status = "on_track"
				resp.KPIs.OnTrack++
			case avg < 64 || minScore < 55:
				status = "at_risk"
				resp.KPIs.AtRisk++
			default:
				status = "needs_support"
				resp.KPIs.NeedsSupport++
			}
		} else {
			resp.KPIs.NoData++
		}
		resp.KPIs.Total++

		avatarURL := avatarLink(st.AvatarKey)
		name := strings.TrimSpace(st.FullName)
		if name == "" {
			name = st.Email
		}

		students = append(students, StudentRow{
			ID:                st.StudentID,
			Name:              name,
			Email:             st.Email,
			AvatarURL:         avatarURL,
			Scores:            scores,
			Overall:           overall,
			Status:            status,
			WeakestCompetency: weakest,
		})
	}

	competencies := make([]Competency, 0, len(compRows))
	for i, comp := range compRows {
		var avg *int
		tone := "muted"
		if compCounts[i] > 0 {
			v := int(math.Round(float64(compSums[i]) / float64(compCounts[i])))
			avg = &v
			switch {
			case v >= 76:
				tone = "green"
			case v >= 70:
				tone = "yellow"
			default:
				tone = "red"
			}
		}
		competencies = append(competencies, Competency{
			ID:       comp.ID,
			Slug:     comp.Slug,
			Label:    comp.Label,
			Avg:      avg,
			AvgTone:  tone,
			Position: int(comp.Position),
		})
	}

	if overallCount > 0 {
		v := int(math.Round(float64(overallSum) / float64(overallCount)))
		resp.OverallAvg = &v
	}

	interventions := make([]Intervention, 0, len(intRows))
	groupIndex := make(map[string]int)
	groups := make([]InterventionGroup, 0)

	for _, row := range intRows {
		name := strings.TrimSpace(row.StudentName)
		if name == "" {
			name = row.StudentEmail
		}
		item := Intervention{
			ID:               row.ID,
			CohortID:         row.CohortID,
			StudentID:        row.StudentID,
			StudentName:      name,
			Kind:             row.Kind,
			Summary:          row.Summary,
			CompetencyLabel:  row.CompetencyLabel,
			GroupName:        row.GroupName,
			IncludeVideo:     row.IncludeVideo,
			IncludeQuestions: row.IncludeQuestions,
			AutoAssign:       row.AutoAssign,
			CreatedAt:        row.CreatedAt.Time,
		}
		interventions = append(interventions, item)

		if row.Kind == "small_group" && strings.TrimSpace(row.GroupName) != "" {
			gName := strings.TrimSpace(row.GroupName)
			idx, ok := groupIndex[gName]
			if !ok {
				idx = len(groups)
				groupIndex[gName] = idx
				groups = append(groups, InterventionGroup{
					Name:            gName,
					CompetencyLabel: row.CompetencyLabel,
					StudentIDs:      []int64{},
					StudentNames:    []string{},
					UpdatedAt:       row.CreatedAt.Time,
				})
			}
			if !slices.Contains(groups[idx].StudentIDs, row.StudentID) {
				groups[idx].StudentIDs = append(groups[idx].StudentIDs, row.StudentID)
				groups[idx].StudentNames = append(groups[idx].StudentNames, name)
			}
		}
	}

	resp.Competencies = competencies
	resp.Students = students
	resp.Interventions = interventions
	resp.Groups = groups

	httpx.WriteJSON(w, http.StatusOK, resp)
}

// moveCohort moves a cohort the teacher can see in this workspace into one of their classes here
// (class_id), or into their personal teaching (personal: true).
func (h *Handler) moveCohort(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	user, ok := h.authorizeTeacher(ctx, w, r)
	if !ok {
		return
	}
	id, err := strconv.ParseInt(chi.URLParam(r, "id"), 10, 64)
	if err != nil || id <= 0 {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Invalid cohort id.")
		return
	}
	var in struct {
		ClassID  *int64 `json:"class_id"`
		Personal bool   `json:"personal"`
	}
	if err := httpx.DecodeJSON(r, &in); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Invalid cohort move.")
		return
	}
	q := dbgen.New(h.pool)
	ws, ok := teacherscope.ResolveOrWrite(ctx, q, w, r, user)
	if !ok {
		return
	}
	if _, err := q.GetTeacherCohortByID(ctx, dbgen.GetTeacherCohortByIDParams{
		ID: id, TeacherID: user.ID, WorkspaceSchool: ws.Filter, ShowUnsorted: ws.ShowsUnsorted(),
	}); err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			httpx.WriteError(w, http.StatusNotFound, "not_found", "Cohort not found.")
			return
		}
		failed(w, err)
		return
	}
	class, personal, err := ws.MoveTo(ctx, q, user, in.ClassID, in.Personal)
	if err != nil {
		teacherscope.WriteError(w, err)
		return
	}
	if err := q.MoveTeacherCohort(ctx, dbgen.MoveTeacherCohortParams{ID: id, TeacherID: user.ID, ClassID: class, Personal: personal}); err != nil {
		failed(w, err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"id": id, "class_id": class, "personal": personal})
}

func (h *Handler) createCohort(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	user, ok := h.authorizeTeacher(ctx, w, r)
	if !ok {
		return
	}
	var in struct {
		Title        string   `json:"title"`
		Term         string   `json:"term"`
		ColorKey     string   `json:"color_key"`
		Competencies []string `json:"competencies"`
		ClassID      *int64   `json:"class_id"`
	}
	if err := httpx.DecodeJSON(r, &in); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Invalid cohort details.")
		return
	}
	title := strings.TrimSpace(in.Title)
	if title == "" || len(title) > 120 {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Enter a class name up to 120 characters.")
		return
	}
	term := strings.TrimSpace(in.Term)
	if term == "" {
		term = "Term 3"
	}
	if len(term) > 40 {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Term label is too long.")
		return
	}
	colorKey := strings.TrimSpace(in.ColorKey)
	if colorKey == "" {
		colorKey = "blue"
	}
	if !validColors[colorKey] {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Choose blue, green, amber, or red.")
		return
	}

	scope := dbgen.New(h.pool)
	ws, ok := teacherscope.ResolveOrWrite(ctx, scope, w, r, user)
	if !ok {
		return
	}
	classID, err := ws.ClassFor(ctx, scope, user.ID, in.ClassID)
	if err != nil {
		teacherscope.WriteError(w, err)
		return
	}

	var created CohortSummary
	err = pgx.BeginFunc(ctx, h.pool, func(tx pgx.Tx) error {
		q := dbgen.New(tx)
		row, err := q.CreateTeacherCohort(ctx, dbgen.CreateTeacherCohortParams{
			TeacherID: user.ID,
			ClassID:   classID,
			Title:     title,
			Term:      term,
			ColorKey:  colorKey,
			Personal:  ws.Filter == teacherscope.Personal,
		})
		if err != nil {
			return fmt.Errorf("create cohort: %w", err)
		}
		if len(in.Competencies) > 0 {
			pos := 0
			seen := make(map[string]bool)
			for _, raw := range in.Competencies {
				label := strings.TrimSpace(raw)
				if label == "" || len(label) > 60 {
					continue
				}
				slug := slugify(label, pos)
				if seen[slug] {
					continue
				}
				seen[slug] = true
				if _, err := q.CreateTeacherCohortCompetency(ctx, dbgen.CreateTeacherCohortCompetencyParams{
					CohortID: row.ID,
					Slug:     slug,
					Label:    label,
					Position: int32(pos),
				}); err != nil {
					return fmt.Errorf("create competency: %w", err)
				}
				pos++
			}
		} else {
			for i, comp := range defaultCompetencies {
				if _, err := q.CreateTeacherCohortCompetency(ctx, dbgen.CreateTeacherCohortCompetencyParams{
					CohortID: row.ID,
					Slug:     comp.slug,
					Label:    comp.label,
					Position: int32(i),
				}); err != nil {
					return fmt.Errorf("create default competency: %w", err)
				}
			}
		}
		created = CohortSummary{
			ID:           row.ID,
			Title:        row.Title,
			Term:         row.Term,
			ColorKey:     row.ColorKey,
			StudentCount: 0,
		}
		return nil
	})
	if err != nil {
		failed(w, err)
		return
	}
	httpx.WriteJSON(w, http.StatusCreated, created)
}

func (h *Handler) createInterventions(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	user, ok := h.authorizeTeacher(ctx, w, r)
	if !ok {
		return
	}
	var in struct {
		CohortID         int64   `json:"cohort_id"`
		StudentIDs       []int64 `json:"student_ids"`
		Kind             string  `json:"kind"`
		Summary          string  `json:"summary"`
		CompetencyLabel  string  `json:"competency_label"`
		GroupName        string  `json:"group_name"`
		IncludeVideo     bool    `json:"include_video"`
		IncludeQuestions bool    `json:"include_questions"`
		AutoAssign       bool    `json:"auto_assign"`
	}
	if err := httpx.DecodeJSON(r, &in); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Invalid intervention details.")
		return
	}
	if in.CohortID <= 0 {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Choose a class cohort.")
		return
	}
	if !validKinds[in.Kind] {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Choose a valid intervention type.")
		return
	}
	if len(in.StudentIDs) == 0 || len(in.StudentIDs) > 100 {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Select at least one student.")
		return
	}
	summary := strings.TrimSpace(in.Summary)
	if summary == "" || len(summary) > 500 {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Enter a summary up to 500 characters.")
		return
	}
	compLabel := strings.TrimSpace(in.CompetencyLabel)
	if len(compLabel) > 100 {
		compLabel = compLabel[:100]
	}
	groupName := strings.TrimSpace(in.GroupName)
	if len(groupName) > 120 {
		groupName = groupName[:120]
	}

	q := dbgen.New(h.pool)
	ws, ok := teacherscope.ResolveOrWrite(ctx, q, w, r, user)
	if !ok {
		return
	}
	if _, err := q.GetTeacherCohortByID(ctx, dbgen.GetTeacherCohortByIDParams{
		ID:              in.CohortID,
		TeacherID:       user.ID,
		WorkspaceSchool: ws.Filter,
		ShowUnsorted:    ws.ShowsUnsorted(),
	}); err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			httpx.WriteError(w, http.StatusNotFound, "not_found", "Cohort not found.")
			return
		}
		failed(w, err)
		return
	}

	// Deduplicate student IDs and verify enrollment.
	uniqueIDs := make([]int64, 0, len(in.StudentIDs))
	for _, sid := range in.StudentIDs {
		if sid <= 0 || slices.Contains(uniqueIDs, sid) {
			continue
		}
		enrolled, err := q.CohortHasStudent(ctx, dbgen.CohortHasStudentParams{
			CohortID:  in.CohortID,
			StudentID: sid,
		})
		if err != nil {
			failed(w, err)
			return
		}
		if !enrolled {
			httpx.WriteError(w, http.StatusBadRequest, "invalid", "One or more students are not in this cohort.")
			return
		}
		uniqueIDs = append(uniqueIDs, sid)
	}
	if len(uniqueIDs) == 0 {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Select at least one valid student.")
		return
	}

	created := make([]Intervention, 0, len(uniqueIDs))
	err := pgx.BeginFunc(ctx, h.pool, func(tx pgx.Tx) error {
		tq := dbgen.New(tx)
		for _, sid := range uniqueIDs {
			row, err := tq.CreateTeacherLearnerIntervention(ctx, dbgen.CreateTeacherLearnerInterventionParams{
				TeacherID:        user.ID,
				CohortID:         in.CohortID,
				StudentID:        sid,
				Kind:             in.Kind,
				Summary:          summary,
				CompetencyLabel:  compLabel,
				GroupName:        groupName,
				IncludeVideo:     in.IncludeVideo,
				IncludeQuestions: in.IncludeQuestions,
				AutoAssign:       in.AutoAssign,
			})
			if err != nil {
				return fmt.Errorf("create intervention: %w", err)
			}
			created = append(created, Intervention{
				ID:               row.ID,
				CohortID:         row.CohortID,
				StudentID:        row.StudentID,
				Kind:             row.Kind,
				Summary:          row.Summary,
				CompetencyLabel:  row.CompetencyLabel,
				GroupName:        row.GroupName,
				IncludeVideo:     row.IncludeVideo,
				IncludeQuestions: row.IncludeQuestions,
				AutoAssign:       row.AutoAssign,
				CreatedAt:        row.CreatedAt.Time,
			})
		}
		return nil
	})
	if err != nil {
		failed(w, err)
		return
	}
	httpx.WriteJSON(w, http.StatusCreated, map[string]any{"interventions": created})
}

func (h *Handler) upsertScore(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	user, ok := h.authorizeTeacher(ctx, w, r)
	if !ok {
		return
	}
	var in struct {
		CohortID     int64 `json:"cohort_id"`
		StudentID    int64 `json:"student_id"`
		CompetencyID int64 `json:"competency_id"`
		Score        *int  `json:"score"`
	}
	if err := httpx.DecodeJSON(r, &in); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Invalid mastery score.")
		return
	}
	if in.CohortID <= 0 || in.StudentID <= 0 || in.CompetencyID <= 0 {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Provide cohort, student, and competency.")
		return
	}
	var pgScore pgtype.Int4
	if in.Score != nil {
		if *in.Score < 0 || *in.Score > 100 {
			httpx.WriteError(w, http.StatusBadRequest, "invalid", "Score must be between 0 and 100.")
			return
		}
		pgScore = pgtype.Int4{Int32: int32(*in.Score), Valid: true}
	}

	q := dbgen.New(h.pool)
	ws, ok := teacherscope.ResolveOrWrite(ctx, q, w, r, user)
	if !ok {
		return
	}
	if _, err := q.GetTeacherCohortByID(ctx, dbgen.GetTeacherCohortByIDParams{
		ID:              in.CohortID,
		TeacherID:       user.ID,
		WorkspaceSchool: ws.Filter,
		ShowUnsorted:    ws.ShowsUnsorted(),
	}); err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			httpx.WriteError(w, http.StatusNotFound, "not_found", "Cohort not found.")
			return
		}
		failed(w, err)
		return
	}
	enrolled, err := q.CohortHasStudent(ctx, dbgen.CohortHasStudentParams{
		CohortID:  in.CohortID,
		StudentID: in.StudentID,
	})
	if err != nil {
		failed(w, err)
		return
	}
	if !enrolled {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Student is not in this cohort.")
		return
	}

	row, err := q.UpsertCohortMasteryScore(ctx, dbgen.UpsertCohortMasteryScoreParams{
		CohortID:     in.CohortID,
		StudentID:    in.StudentID,
		CompetencyID: in.CompetencyID,
		Score:        pgScore,
	})
	if err != nil {
		failed(w, err)
		return
	}
	var savedScore *int
	if row.Score.Valid {
		v := int(row.Score.Int32)
		savedScore = &v
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{
		"cohort_id":     row.CohortID,
		"student_id":    row.StudentID,
		"competency_id": row.CompetencyID,
		"score":         savedScore,
	})
}

func slugify(label string, pos int) string {
	var b strings.Builder
	for _, r := range strings.ToLower(label) {
		if (r >= 'a' && r <= 'z') || (r >= '0' && r <= '9') {
			b.WriteRune(r)
		} else if r == ' ' || r == '-' || r == '_' {
			if b.Len() > 0 && b.String()[b.Len()-1] != '-' {
				b.WriteByte('-')
			}
		}
	}
	out := strings.Trim(b.String(), "-")
	if out == "" {
		return fmt.Sprintf("comp-%d", pos+1)
	}
	if len(out) > 24 {
		out = out[:24]
	}
	return out
}

func failed(w http.ResponseWriter, err error) {
	slog.Error("teacher learners error", "err", err)
	httpx.WriteError(w, http.StatusInternalServerError, "server_error", "Could not complete that request.")
}

// avatarLink is where the site serves a stored picture (site_assets) by its key; no key, no link.
func avatarLink(key string) string {
	if key == "" {
		return ""
	}
	return "/api/v1/site/assets/" + strings.TrimPrefix(key, "/")
}
