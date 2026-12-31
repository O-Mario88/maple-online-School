// Package course serves a learner's course (/learn/course): one of the classes they are enrolled in,
// its subject's curriculum topics for that class level as modules, the class's lessons under each, and
// the learner's own progress (the lessons they attended or watched). Pictures come from site_content
// 'course-pictures', keyed by the curriculum subject's name. Read-only.
package course

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"strconv"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
	"github.com/O-Mario88/maple-online-School/api/internal/site"
)

const (
	learnerRole     = "student"
	pathCourse      = "/api/v1/learner/course/"
	pathCourseSquad = pathCourse + "squad/"
	// PicturesKey is the site_content key of the course pictures.
	PicturesKey = "course-pictures"
	// The module for the class's lessons that aren't tagged to one of its topics.
	moreLessons      = "More lessons"
	secondsPerMinute = 60
)

// Course is GET /api/v1/learner/course/.
type Course struct {
	ID          int64  `json:"id"`
	Title       string `json:"title"`
	Subject     string `json:"subject"`
	Level       string `json:"level"`
	Description string `json:"description"`
	// EndsOn is the day the class ends (YYYY-MM-DD), or null when it has no end set.
	EndsOn *string `json:"ends_on"`
	// ClassAverage is the class's learners' mean share of its lessons finished, in percent; null without lessons.
	ClassAverage *int     `json:"class_average"`
	Cohort       Cohort   `json:"cohort"`
	Badges       []Badge  `json:"badges"`
	Photos       Photos   `json:"photos"`
	Modules      []Module `json:"modules"`
}

// Photos are the subject's pictures as asset URLs; lesson pictures are shared by every subject.
type Photos struct {
	Hero      *string  `json:"hero"`
	HeroPhone *string  `json:"hero_phone"`
	Lessons   []string `json:"lessons"`
}

// Module is a curriculum topic (or, with no topic, the class's other lessons), with the teacher's guide
// to it (a description and the generic skills it builds) and the class's files for it.
type Module struct {
	Topic       *int64     `json:"topic"`
	Name        string     `json:"name"`
	Icon        *Icon      `json:"icon"`
	Description string     `json:"description"`
	Skills      []string   `json:"skills"`
	Outcomes    []string   `json:"outcomes"`
	Resources   []Resource `json:"resources"`
	Lessons     []Lesson   `json:"lessons"`
}

// Lesson is one of the class's lessons: a video lesson or a practice, with the learner's progress on it.
// A lesson is done once the learner attended it for its recordings' length (or at all, with none) or watched
// its recording to the end, and started when they attended or watched less.
type Lesson struct {
	ID        int64   `json:"id"`
	Title     string  `json:"title"`
	Kind      string  `json:"kind"`
	Questions *int32  `json:"questions"`
	Domain    *string `json:"domain"`
	Seconds   int64   `json:"seconds"`
	// Watched is how much of the recordings the learner attended or watched, in seconds (all of them once done).
	Watched int64 `json:"watched"`
	Done    bool  `json:"done"`
	Started bool  `json:"started"`
}

// Pictures is site_content 'course-pictures' (PicturesKey): site image keys, each subject's by its
// curriculum name, and the lesson pictures every subject shares.
type Pictures struct {
	Subjects map[string]SubjectPictures `json:"subjects"`
	Lessons  []string                   `json:"lessons"`
}

type SubjectPictures struct {
	Hero      *string `json:"hero"`
	HeroPhone *string `json:"hero_phone"`
}

var errNoCourse = errors.New("no course")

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
		r.Get(pathCourse, h.get)
		r.Post(pathCourseSquad, h.joinSquad)
	})
}

func (h *Handler) get(w http.ResponseWriter, r *http.Request) {
	user := identity.UserFrom(r.Context())
	if user.Role != learnerRole {
		httpx.WriteError(w, http.StatusForbidden, "forbidden", "Courses are for learners.")
		return
	}
	var class pgtype.Int8
	if raw := r.URL.Query().Get("class"); raw != "" {
		id, err := strconv.ParseInt(raw, 10, 64)
		if err != nil || id <= 0 {
			httpx.WriteError(w, http.StatusBadRequest, "invalid", "Choose one of your classes.")
			return
		}
		class = pgtype.Int8{Int64: id, Valid: true}
	}
	c, err := h.course(r.Context(), user.ID, class)
	if errors.Is(err, errNoCourse) {
		httpx.WriteError(w, http.StatusNotFound, "not_found", "You aren't in this class.")
		return
	}
	if err != nil {
		if !errors.Is(err, context.Canceled) {
			slog.Error("course", "err", err)
		}
		httpx.WriteError(w, http.StatusInternalServerError, "server_error", "Something went wrong. Please try again.")
		return
	}
	httpx.WriteJSON(w, http.StatusOK, c)
}

func (h *Handler) course(ctx context.Context, learner int64, class pgtype.Int8) (Course, error) {
	q := dbgen.New(h.pool)
	row, err := q.LearnerCourseClass(ctx, dbgen.LearnerCourseClassParams{LearnerID: learner, ClassID: class})
	if errors.Is(err, pgx.ErrNoRows) {
		return Course{}, errNoCourse
	}
	if err != nil {
		return Course{}, fmt.Errorf("read the class: %w", err)
	}
	modules, err := modules(ctx, q, learner, row)
	if err != nil {
		return Course{}, err
	}
	photos, err := photos(ctx, q, row.CurriculumSubject)
	if err != nil {
		return Course{}, err
	}
	c := Course{ID: row.ID, Title: row.Title, Subject: row.SubjectName, Level: row.LevelName, Photos: photos, Modules: modules}
	if err := h.details(ctx, learner, &c); err != nil {
		return Course{}, err
	}
	return c, nil
}

// modules are the subject's topics for the class level in their order, each with its outcomes in the
// active curriculum version and the class's lessons on it, then the lessons on no topic of the list.
func modules(ctx context.Context, q *dbgen.Queries, learner int64, c dbgen.LearnerCourseClassRow) ([]Module, error) {
	topics := []dbgen.CourseTopicsRow{}
	if c.SubjectID.Valid {
		var err error
		topics, err = q.CourseTopics(ctx, dbgen.CourseTopicsParams{SubjectID: c.SubjectID.Int64, ClassLevelID: c.ClassLevelID})
		if err != nil {
			return nil, fmt.Errorf("read the topics: %w", err)
		}
	}
	ids := make([]int64, 0, len(topics))
	for _, t := range topics {
		ids = append(ids, t.ID)
	}
	outcomes, err := q.CourseOutcomes(ctx, ids)
	if err != nil {
		return nil, fmt.Errorf("read the outcomes: %w", err)
	}
	lessons, err := q.CourseLessons(ctx, dbgen.CourseLessonsParams{LearnerID: learner, ClassID: c.ID})
	if err != nil {
		return nil, fmt.Errorf("read the lessons: %w", err)
	}
	return grouped(topics, outcomes, lessons), nil
}

func grouped(topics []dbgen.CourseTopicsRow, outcomes []dbgen.CourseOutcomesRow, lessons []dbgen.CourseLessonsRow) []Module {
	at := make(map[int64]int, len(topics))
	out := make([]Module, 0, len(topics)+1)
	for i, t := range topics {
		at[t.ID] = i
		out = append(out, Module{Topic: &t.ID, Name: t.Name, Skills: []string{}, Outcomes: []string{}, Resources: []Resource{}, Lessons: []Lesson{}})
	}
	for _, o := range outcomes {
		if i, ok := at[o.TopicID]; ok {
			out[i].Outcomes = append(out[i].Outcomes, o.Description)
		}
	}
	more := Module{Name: moreLessons, Skills: []string{}, Outcomes: []string{}, Resources: []Resource{}, Lessons: []Lesson{}}
	for _, l := range lessons {
		lesson := lessonOf(l)
		if i, ok := at[l.TopicID.Int64]; ok && l.TopicID.Valid {
			out[i].Lessons = append(out[i].Lessons, lesson)
			continue
		}
		more.Lessons = append(more.Lessons, lesson)
	}
	if len(more.Lessons) > 0 {
		out = append(out, more)
	}
	return out
}

// LessonDone is whether the learner has finished a lesson: they attended it for its recordings' length (or at all,
// where it has none), or watched its recording to the end.
func LessonDone(l dbgen.CourseLessonsRow) bool {
	attended := l.AttendedMinutes >= 0 && (l.Seconds == 0 || l.AttendedMinutes*secondsPerMinute >= l.Seconds)
	return attended || l.WatchedAll
}

// lessonOf is a lesson with the learner's progress.
func lessonOf(l dbgen.CourseLessonsRow) Lesson {
	done := LessonDone(l)
	begun := l.AttendedMinutes >= 0 || l.WatchedSeconds > 0
	out := Lesson{ID: l.ID, Title: l.Title, Kind: l.Kind, Seconds: l.Seconds, Done: done, Started: begun && !done}
	switch {
	case done:
		out.Watched = l.Seconds
	case begun:
		out.Watched = min(l.Seconds, max(l.AttendedMinutes*secondsPerMinute, l.WatchedSeconds))
	}
	if l.QuestionCount.Valid {
		out.Questions = &l.QuestionCount.Int32
	}
	if l.Domain != "" {
		out.Domain = &l.Domain
	}
	return out
}

// photos are the subject's pictures, or none when Maple hasn't stored any.
func photos(ctx context.Context, q *dbgen.Queries, subject string) (Photos, error) {
	out := Photos{Lessons: []string{}}
	body, err := q.SiteContent(ctx, PicturesKey)
	if errors.Is(err, pgx.ErrNoRows) {
		return out, nil
	}
	if err != nil {
		return out, fmt.Errorf("read the course pictures: %w", err)
	}
	var p Pictures
	if err := json.Unmarshal(body, &p); err != nil {
		return out, fmt.Errorf("read the course pictures: %w", err)
	}
	if s, ok := p.Subjects[subject]; ok {
		out.Hero, out.HeroPhone = asset(s.Hero), asset(s.HeroPhone)
	}
	for _, key := range p.Lessons {
		out.Lessons = append(out.Lessons, site.AssetURL(key))
	}

	return out, nil
}

func asset(key *string) *string {
	if key == nil || *key == "" {
		return nil
	}
	u := site.AssetURL(*key)
	return &u
}
