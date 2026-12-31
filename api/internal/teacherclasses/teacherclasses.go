// Package teacherclasses serves the Teacher Class Spaces Manager (/teach/class-spaces):
// creating, updating, archiving, deleting, and sharing online class spaces with 6-digit
// join codes and WhatsApp invite links. Works for both independent and school teachers.
package teacherclasses

import (
	"context"
	"crypto/rand"
	"errors"
	"fmt"
	"log/slog"
	"math"
	"math/big"
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
	"github.com/O-Mario88/maple-online-School/api/internal/roles"
	"github.com/O-Mario88/maple-online-School/api/internal/site"
	"github.com/O-Mario88/maple-online-School/api/internal/teacherscope"
)

const (
	pathSpaces  = "/api/v1/teacher/class-spaces/"
	pathSpaceID = pathSpaces + "{id}/"
)

var (
	validJoinMethods = map[string]bool{"code": true, "whatsapp": true}
	validStatuses    = map[string]bool{"active": true, "draft": true, "archived": true}
)

type Counts struct {
	Active        int `json:"active"`
	Draft         int `json:"draft"`
	Archived      int `json:"archived"`
	TotalStudents int `json:"total_students"`
	SubjectsCount int `json:"subjects_count"`
	AvgCoverage   int `json:"avg_coverage"`
}

type ClassSpace struct {
	ID                 int64     `json:"id"`
	Title              string    `json:"title"`
	GradeLevel         string    `json:"grade_level"`
	Subject            string    `json:"subject"`
	TermTitle          string    `json:"term_title"`
	TermDates          string    `json:"term_dates"`
	Capacity           int       `json:"capacity"`
	StudentsCount      int       `json:"students_count"`
	CurriculumCoverage int       `json:"curriculum_coverage"`
	JoinMethod         string    `json:"join_method"`
	JoinCode           string    `json:"join_code"`
	JoinURL            string    `json:"join_url"`
	Status             string    `json:"status"`
	ThumbURL           string    `json:"thumb_url"`
	CreatedAt          time.Time `json:"created_at"`
	UpdatedAt          time.Time `json:"updated_at"`
	// MarksClass is the school's class whose term marks the teacher enters, given in the list; nil for a space of no such class.
	MarksClass *int64 `json:"marks_class,omitempty"`
}

// SchoolClass is a class one of the teacher's schools gave them. It has no join code: the school enrols its learners.
type SchoolClass struct {
	ID            int64   `json:"id"`
	Title         string  `json:"title"`
	GradeLevel    string  `json:"grade_level"`
	Subject       string  `json:"subject"`
	School        string  `json:"school"`
	StudentsCount int     `json:"students_count"`
	TermTitle     string  `json:"term_title"`
	TermStarts    *string `json:"term_starts"`
	TermEnds      *string `json:"term_ends"`
}

type SpacesResponse struct {
	Counts        Counts        `json:"counts"`
	Spaces        []ClassSpace  `json:"spaces"`
	SchoolClasses []SchoolClass `json:"school_classes"`
	ReferralURL   string        `json:"referral_url"`
	NewSpace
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
		r.Get(pathSpaces, h.list)
		r.Post(pathSpaces, h.create)
		r.Patch(pathSpaceID, h.update)
		r.Delete(pathSpaceID, h.remove)
		r.Get(pathAssignmentClasses, h.assignmentClasses)
		r.Group(func(r chi.Router) {
			r.Use(httpx.RateLimitBy(joinTries, joinWindow, signedInPerson))
			r.Get(pathJoin, h.lookBeforeJoining)
			r.Post(pathJoin, h.join)
		})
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
		httpx.WriteError(w, http.StatusForbidden, "forbidden", "Only teachers can manage class spaces.")
		return identity.User{}, false
	}
	return user, true
}

func (h *Handler) list(w http.ResponseWriter, r *http.Request) {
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
	rows, err := q.ListTeacherClassSpaces(ctx, dbgen.ListTeacherClassSpacesParams{
		TeacherID: user.ID, WorkspaceSchool: ws.Filter, ShowUnsorted: ws.ShowsUnsorted(),
	})
	if err != nil {
		failed(w, err)
		return
	}

	var counts Counts
	var covSum, covCount int
	subjectSet := make(map[string]bool)
	spaces, open := make([]ClassSpace, 0, len(rows)), []int64{}
	for _, row := range rows {
		cs := toSpace(row.ID, row.Title, row.GradeLevel, row.Subject, row.TermTitle, row.TermDates, int(row.Capacity), int(row.StudentsCount), int(row.CurriculumCoverage), row.JoinMethod, row.JoinCode, row.Status, row.ThumbKey, row.CreatedAt.Time, row.UpdatedAt.Time)
		if row.MarksClass != 0 {
			cs.MarksClass = &row.MarksClass
		}
		spaces = append(spaces, cs)
		switch cs.Status {
		case "active":
			counts.Active++
			open = append(open, cs.ID)
			if sub := strings.ToLower(strings.TrimSpace(cs.Subject)); sub != "" {
				subjectSet[sub] = true
			}
			covSum += cs.CurriculumCoverage
			covCount++
		case "draft":
			counts.Draft++
		case "archived":
			counts.Archived++
		}
	}
	if covCount > 0 {
		counts.AvgCoverage = int(math.Round(float64(covSum) / float64(covCount)))
	}

	refSlug := strings.ToLower(strings.NewReplacer(" ", "-", ".", "").Replace(strings.TrimSpace(user.FullName)))
	if refSlug == "" {
		refSlug = fmt.Sprintf("teacher-%d", user.ID)
	}
	assigned, err := schoolClasses(ctx, q, user.ID, ws.Filter)
	if err != nil {
		failed(w, err)
		return
	}
	taught := make([]int64, 0, len(assigned))
	for _, c := range assigned {
		taught = append(taught, c.ID)
		if sub := strings.ToLower(strings.TrimSpace(c.Subject)); sub != "" {
			subjectSet[sub] = true
		}
	}
	counts.Active += len(assigned)
	counts.SubjectsCount = len(subjectSet)
	learners, err := q.CountTeachersLearners(ctx, dbgen.CountTeachersLearnersParams{Spaces: open, Classes: taught})
	if err != nil {
		failed(w, err)
		return
	}
	counts.TotalStudents = int(learners)
	box, err := newSpace(ctx, q, user.ID, ws)
	if err != nil {
		failed(w, err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, SpacesResponse{
		NewSpace:      box,
		Counts:        counts,
		Spaces:        spaces,
		SchoolClasses: assigned,
		ReferralURL:   "https://maple.school/upgrade?ref=" + refSlug,
	})
}

func schoolClasses(ctx context.Context, q *dbgen.Queries, teacher, school int64) ([]SchoolClass, error) {
	rows, err := q.ListTeacherSchoolClasses(ctx, dbgen.ListTeacherSchoolClassesParams{TeacherID: teacher, WorkspaceSchool: school})
	if err != nil {
		return nil, fmt.Errorf("list the classes the school gave: %w", err)
	}
	out := make([]SchoolClass, 0, len(rows))
	for _, r := range rows {
		out = append(out, SchoolClass{ID: r.ID, Title: r.Title, GradeLevel: r.GradeLevel, Subject: r.Subject, School: r.School,
			StudentsCount: int(r.StudentsCount), TermTitle: r.TermTitle, TermStarts: isoDay(r.TermStarts), TermEnds: isoDay(r.TermEnds)})
	}
	return out, nil
}

func isoDay(d pgtype.Date) *string {
	if !d.Valid {
		return nil
	}
	day := d.Time.Format(time.DateOnly)
	return &day
}

func (h *Handler) create(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	user, ok := h.authorizeTeacher(ctx, w, r)
	if !ok {
		return
	}
	var in struct {
		Title      string `json:"title"`
		GradeLevel string `json:"grade_level"`
		Subject    string `json:"subject"`
		TermTitle  string `json:"term_title"`
		TermDates  string `json:"term_dates"`
		Capacity   int    `json:"capacity"`
		JoinMethod string `json:"join_method"`
		Status     string `json:"status"`
		ClassID    *int64 `json:"class_id"`
	}
	if err := httpx.DecodeJSON(r, &in); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Invalid class space details.")
		return
	}
	title := strings.TrimSpace(in.Title)
	if title == "" || len(title) > 120 {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Enter a class name up to 120 characters.")
		return
	}
	grade := strings.TrimSpace(in.GradeLevel)
	if len(grade) > 40 {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Grade level is too long.")
		return
	}
	subject := strings.TrimSpace(in.Subject)
	if len(subject) > 60 {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Subject is too long.")
		return
	}
	termTitle := strings.TrimSpace(in.TermTitle)
	if len(termTitle) > 60 {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Term label is too long.")
		return
	}
	capVal := in.Capacity
	if capVal == 0 {
		capVal = 50
	}
	if capVal < 5 || capVal > 500 {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Capacity must be between 5 and 500 students.")
		return
	}
	joinMethod := strings.TrimSpace(in.JoinMethod)
	if joinMethod == "" {
		joinMethod = "code"
	}
	if !validJoinMethods[joinMethod] {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Join method must be code or whatsapp.")
		return
	}
	status := strings.TrimSpace(in.Status)
	if status == "" {
		status = "active"
	}
	if !validStatuses[status] {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Status must be active, draft, or archived.")
		return
	}

	q := dbgen.New(h.pool)
	ws, ok := teacherscope.ResolveOrWrite(ctx, q, w, r, user)
	if !ok {
		return
	}
	classID, err := ws.ClassFor(ctx, q, user.ID, in.ClassID)
	if err != nil {
		teacherscope.WriteError(w, err)
		return
	}
	says, err := about{grade: grade, subject: subject, term: termTitle, dates: strings.TrimSpace(in.TermDates)}.fill(ctx, q, classID)
	if err != nil {
		failed(w, err)
		return
	}
	var created dbgen.CreateTeacherClassSpaceRow
	for attempt := 0; attempt < 5; attempt++ {
		code, genErr := generateJoinCode()
		if genErr != nil {
			failed(w, genErr)
			return
		}
		created, err = q.CreateTeacherClassSpace(ctx, dbgen.CreateTeacherClassSpaceParams{
			TeacherID:          user.ID,
			ClassID:            classID,
			Title:              title,
			GradeLevel:         says.grade,
			Subject:            says.subject,
			TermTitle:          says.term,
			TermDates:          says.dates,
			Capacity:           int32(capVal),
			CurriculumCoverage: 0,
			JoinMethod:         joinMethod,
			JoinCode:           code,
			Status:             status,
			ThumbKey:           "",
			Personal:           ws.Filter == teacherscope.Personal,
		})
		if err == nil {
			break
		}
		var pgErr *pgconn.PgError
		if errors.As(err, &pgErr) && pgErr.Code == "23505" {
			continue
		}
		failed(w, err)
		return
	}
	if err != nil {
		failed(w, err)
		return
	}

	httpx.WriteJSON(w, http.StatusCreated, toSpace(
		created.ID, created.Title, created.GradeLevel, created.Subject,
		created.TermTitle, created.TermDates, int(created.Capacity), int(created.StudentsCount),
		int(created.CurriculumCoverage), created.JoinMethod, created.JoinCode, created.Status,
		created.ThumbKey, created.CreatedAt.Time, created.UpdatedAt.Time,
	))
}

func (h *Handler) update(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	user, ok := h.authorizeTeacher(ctx, w, r)
	if !ok {
		return
	}
	id, err := strconv.ParseInt(chi.URLParam(r, "id"), 10, 64)
	if err != nil || id <= 0 {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Invalid class space id.")
		return
	}
	q := dbgen.New(h.pool)
	ws, ok := teacherscope.ResolveOrWrite(ctx, q, w, r, user)
	if !ok {
		return
	}
	cur, err := q.GetTeacherClassSpaceByID(ctx, dbgen.GetTeacherClassSpaceByIDParams{
		ID:              id,
		TeacherID:       user.ID,
		WorkspaceSchool: ws.Filter,
		ShowUnsorted:    ws.ShowsUnsorted(),
	})
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			httpx.WriteError(w, http.StatusNotFound, "not_found", "Class space not found.")
			return
		}
		failed(w, err)
		return
	}

	var in struct {
		Title              *string `json:"title"`
		GradeLevel         *string `json:"grade_level"`
		Subject            *string `json:"subject"`
		TermTitle          *string `json:"term_title"`
		TermDates          *string `json:"term_dates"`
		Capacity           *int    `json:"capacity"`
		CurriculumCoverage *int    `json:"curriculum_coverage"`
		JoinMethod         *string `json:"join_method"`
		Status             *string `json:"status"`
		RegenerateCode     bool    `json:"regenerate_code"`
		// ClassID or Personal moves the space into one of the teacher's classes in this
		// workspace, or into their personal teaching.
		ClassID  *int64 `json:"class_id"`
		Personal *bool  `json:"personal"`
	}
	if err := httpx.DecodeJSON(r, &in); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Invalid class space update.")
		return
	}

	title := cur.Title
	if in.Title != nil {
		title = strings.TrimSpace(*in.Title)
		if title == "" || len(title) > 120 {
			httpx.WriteError(w, http.StatusBadRequest, "invalid", "Enter a class name up to 120 characters.")
			return
		}
	}
	grade := cur.GradeLevel
	if in.GradeLevel != nil && strings.TrimSpace(*in.GradeLevel) != "" {
		grade = strings.TrimSpace(*in.GradeLevel)
	}
	subject := cur.Subject
	if in.Subject != nil && strings.TrimSpace(*in.Subject) != "" {
		subject = strings.TrimSpace(*in.Subject)
	}
	termTitle := cur.TermTitle
	if in.TermTitle != nil && strings.TrimSpace(*in.TermTitle) != "" {
		termTitle = strings.TrimSpace(*in.TermTitle)
	}
	termDates := cur.TermDates
	if in.TermDates != nil && strings.TrimSpace(*in.TermDates) != "" {
		termDates = strings.TrimSpace(*in.TermDates)
	}
	capVal := int(cur.Capacity)
	if in.Capacity != nil {
		if *in.Capacity < 5 || *in.Capacity > 500 {
			httpx.WriteError(w, http.StatusBadRequest, "invalid", "Capacity must be between 5 and 500 students.")
			return
		}
		capVal = *in.Capacity
	}
	covVal := int(cur.CurriculumCoverage)
	if in.CurriculumCoverage != nil {
		if *in.CurriculumCoverage < 0 || *in.CurriculumCoverage > 100 {
			httpx.WriteError(w, http.StatusBadRequest, "invalid", "Curriculum coverage must be between 0 and 100.")
			return
		}
		covVal = *in.CurriculumCoverage
	}
	joinMethod := cur.JoinMethod
	if in.JoinMethod != nil {
		jm := strings.TrimSpace(*in.JoinMethod)
		if !validJoinMethods[jm] {
			httpx.WriteError(w, http.StatusBadRequest, "invalid", "Join method must be code or whatsapp.")
			return
		}
		joinMethod = jm
	}
	status := cur.Status
	if in.Status != nil {
		st := strings.TrimSpace(*in.Status)
		if !validStatuses[st] {
			httpx.WriteError(w, http.StatusBadRequest, "invalid", "Status must be active, draft, or archived.")
			return
		}
		status = st
	}
	moving := in.ClassID != nil || in.Personal != nil
	var moveClass pgtype.Int8
	var movePersonal bool
	if moving {
		moveClass, movePersonal, err = ws.MoveTo(ctx, q, user, in.ClassID, in.Personal != nil && *in.Personal)
		if err != nil {
			teacherscope.WriteError(w, err)
			return
		}
	}
	joinCode := cur.JoinCode
	if in.RegenerateCode {
		newCode, genErr := generateJoinCode()
		if genErr != nil {
			failed(w, genErr)
			return
		}
		joinCode = newCode
	}

	var updated dbgen.UpdateTeacherClassSpaceRow
	err = pgx.BeginFunc(ctx, h.pool, func(tx pgx.Tx) error {
		qtx := dbgen.New(tx)
		if moving {
			if err := qtx.MoveTeacherClassSpace(ctx, dbgen.MoveTeacherClassSpaceParams{
				ID: id, TeacherID: user.ID, ClassID: moveClass, Personal: movePersonal,
			}); err != nil {
				return fmt.Errorf("move class space: %w", err)
			}
		}
		var err error
		updated, err = qtx.UpdateTeacherClassSpace(ctx, dbgen.UpdateTeacherClassSpaceParams{
			ID:                 id,
			TeacherID:          user.ID,
			Title:              title,
			GradeLevel:         grade,
			Subject:            subject,
			TermTitle:          termTitle,
			TermDates:          termDates,
			Capacity:           int32(capVal),
			CurriculumCoverage: int32(covVal),
			JoinMethod:         joinMethod,
			JoinCode:           joinCode,
			Status:             status,
		})
		return err
	})
	if err != nil {
		failed(w, err)
		return
	}

	httpx.WriteJSON(w, http.StatusOK, toSpace(
		updated.ID, updated.Title, updated.GradeLevel, updated.Subject,
		updated.TermTitle, updated.TermDates, int(updated.Capacity), int(updated.StudentsCount),
		int(updated.CurriculumCoverage), updated.JoinMethod, updated.JoinCode, updated.Status,
		updated.ThumbKey, updated.CreatedAt.Time, updated.UpdatedAt.Time,
	))
}

func (h *Handler) remove(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	user, ok := h.authorizeTeacher(ctx, w, r)
	if !ok {
		return
	}
	id, err := strconv.ParseInt(chi.URLParam(r, "id"), 10, 64)
	if err != nil || id <= 0 {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Invalid class space id.")
		return
	}
	q := dbgen.New(h.pool)
	ws, ok := teacherscope.ResolveOrWrite(ctx, q, w, r, user)
	if !ok {
		return
	}
	n, err := q.DeleteTeacherClassSpace(ctx, dbgen.DeleteTeacherClassSpaceParams{
		ID:              id,
		TeacherID:       user.ID,
		WorkspaceSchool: ws.Filter,
		ShowUnsorted:    ws.ShowsUnsorted(),
	})
	if err != nil {
		failed(w, err)
		return
	}
	if n == 0 {
		httpx.WriteError(w, http.StatusNotFound, "not_found", "Class space not found.")
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func toSpace(
	id int64,
	title, grade, subject, termTitle, termDates string,
	capacity, studentsCount, curriculumCoverage int,
	joinMethod, joinCode, status, thumbKey string,
	createdAt, updatedAt time.Time,
) ClassSpace {
	thumbURL := ""
	if thumbKey != "" {
		thumbURL = site.AssetPrefix + strings.TrimPrefix(thumbKey, "/")
	}
	compactCode := strings.ReplaceAll(joinCode, " ", "")
	return ClassSpace{
		ID:                 id,
		Title:              title,
		GradeLevel:         grade,
		Subject:            subject,
		TermTitle:          termTitle,
		TermDates:          termDates,
		Capacity:           capacity,
		StudentsCount:      studentsCount,
		CurriculumCoverage: curriculumCoverage,
		JoinMethod:         joinMethod,
		JoinCode:           joinCode,
		JoinURL:            "https://maple.school/join/" + compactCode,
		Status:             status,
		ThumbURL:           thumbURL,
		CreatedAt:          createdAt,
		UpdatedAt:          updatedAt,
	}
}

func generateJoinCode() (string, error) {
	a, err := rand.Int(rand.Reader, big.NewInt(900))
	if err != nil {
		return "", err
	}
	b, err := rand.Int(rand.Reader, big.NewInt(900))
	if err != nil {
		return "", err
	}
	return fmt.Sprintf("%03d %03d", a.Int64()+100, b.Int64()+100), nil
}

func failed(w http.ResponseWriter, err error) {
	slog.Error("teacher class spaces error", "err", err)
	httpx.WriteError(w, http.StatusInternalServerError, "server_error", "Could not complete that request.")
}
