// Package learnerhome serves what a learner's home (/) shows that no other endpoint does: the term
// average they aim for and how it moved this week, their learning streak, the book they are reading, the recorded lessons they
// haven't attended and the home's pictures (site_content 'learner-home'). Their work, marks, live
// classes and announcements come from those modules' own endpoints.
package learnerhome

import (
	"context"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"math"
	"net/http"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/learnerscope"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
	"github.com/O-Mario88/maple-online-School/api/internal/site"
)

const (
	learnerRole = "student"
	pathHome    = "/api/v1/learner/home/"
	pathGoal    = pathHome + "goal/"
	// PicturesKey is the site_content key of the home's pictures.
	PicturesKey = "learner-home"
	// How many recorded lessons the home offers.
	recordedRows = 3
	// The home says how the term average moved over this long ("+4% this week").
	progressWindow = 7 * day
	minTarget      = 50
	maxTarget      = 100
	day            = 24 * time.Hour
)

// Home is GET /api/v1/learner/home/.
type Home struct {
	Goal     Goal       `json:"goal"`
	Progress Progress   `json:"progress"`
	Streak   Streak     `json:"streak"`
	Reading  *Reading   `json:"reading"`
	Recorded []Recorded `json:"recorded"`
	Photos   Photos     `json:"photos"`
	// Practice is null for a learner in a school, whose home shows their term's marks.
	Practice *Practice `json:"practice"`
}

// Practice is how the own subjects of a learner with no school are going, from their marked practice. Average is the
// mean of the subjects practised; both it and a subject's score are null until something is marked.
type Practice struct {
	Average  *int              `json:"average"`
	Subjects []PracticeSubject `json:"subjects"`
}

type PracticeSubject struct {
	Subject string `json:"subject"`
	Score   *int   `json:"score"`
}

// Goal is the term average the learner aims for (null until they set one).
type Goal struct {
	Target *int32 `json:"target"`
}

// Progress is how many points the learner's term average moved in the last week; null when nothing had been marked
// a week ago.
type Progress struct {
	WeekChange *int32 `json:"week_change"`
}

// Streak is the run of days, up to today or yesterday, on which the learner attended a lesson, handed in work,
// practised or opened something in the library; Today says whether today is one of them.
type Streak struct {
	Days  int  `json:"days"`
	Today bool `json:"today"`
}

type Reading struct {
	Item    string  `json:"item"`
	Title   string  `json:"title"`
	Subject string  `json:"subject"`
	Topic   string  `json:"topic"`
	Percent int     `json:"percent"`
	Cover   *string `json:"cover"`
}

type Recorded struct {
	Lesson  int64   `json:"lesson"`
	Title   string  `json:"title"`
	Subject string  `json:"subject"`
	Level   string  `json:"level"`
	Seconds int64   `json:"seconds"`
	Picture *string `json:"picture"`
}

type Photos struct {
	Hero        *string `json:"hero"`
	HeroPhone   *string `json:"hero_phone"`
	Live        *string `json:"live"`
	Assignments *string `json:"assignments"`
}

// Pictures is site_content 'learner-home': site image keys, recorded lessons' by their subject.
type Pictures struct {
	Hero        *string           `json:"hero"`
	HeroPhone   *string           `json:"hero_phone"`
	Live        *string           `json:"live"`
	Assignments *string           `json:"assignments"`
	Subjects    map[string]string `json:"subjects"`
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
		r.Use(h.requireUser, learnerscope.Selected)
		r.Get(pathHome, h.get)
		r.Put(pathGoal, h.putGoal)
		r.Get(pathDayGoals, h.dayGoals)
		r.Put(pathDayGoals+"{id}/", h.tickDayGoal)
	})
}

// learner is the signed-in learner, or false after answering 403 for anyone else.
func learner(w http.ResponseWriter, r *http.Request) (identity.User, bool) {
	user := identity.UserFrom(r.Context())
	if user.Role != learnerRole {
		httpx.WriteError(w, http.StatusForbidden, "forbidden", "This home is for learners.")
		return identity.User{}, false
	}
	return user, true
}

func failed(w http.ResponseWriter, err error) {
	if !errors.Is(err, context.Canceled) {
		slog.Error("learner home", "err", err)
	}
	httpx.WriteError(w, http.StatusInternalServerError, "server_error", "Something went wrong. Please try again.")
}

func (h *Handler) get(w http.ResponseWriter, r *http.Request) {
	user, ok := learner(w, r)
	if !ok {
		return
	}
	home, err := h.home(r.Context(), user.ID)
	if err != nil {
		failed(w, err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, home)
}

func (h *Handler) putGoal(w http.ResponseWriter, r *http.Request) {
	user, ok := learner(w, r)
	if !ok {
		return
	}
	var in struct {
		Target *int32 `json:"target"`
	}
	if err := httpx.DecodeJSON(r, &in); err != nil || in.Target == nil || *in.Target < minTarget || *in.Target > maxTarget {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", fmt.Sprintf("Choose a term target from %d%% to %d%%.", minTarget, maxTarget))
		return
	}
	if err := dbgen.New(h.pool).SetLearnerTermTarget(r.Context(), dbgen.SetLearnerTermTargetParams{AccountID: user.ID, TermTarget: *in.Target}); err != nil {
		failed(w, fmt.Errorf("save the term target: %w", err))
		return
	}
	httpx.WriteJSON(w, http.StatusOK, Goal{Target: in.Target})
}

func (h *Handler) home(ctx context.Context, learnerID int64) (Home, error) {
	q := dbgen.New(h.pool)
	pics, err := pictures(ctx, q)
	if err != nil {
		return Home{}, err
	}
	out := Home{Recorded: []Recorded{}, Photos: Photos{Hero: asset(pics.Hero), HeroPhone: asset(pics.HeroPhone), Live: asset(pics.Live), Assignments: asset(pics.Assignments)}}
	target, err := q.LearnerTermTarget(ctx, learnerID)
	switch {
	case err == nil:
		out.Goal.Target = &target
	case !errors.Is(err, pgx.ErrNoRows):
		return Home{}, fmt.Errorf("read the term target: %w", err)
	}
	change, err := q.LearnerTermAverageChange(ctx, dbgen.LearnerTermAverageChangeParams{
		StudentID: learnerID, Cutoff: pgtype.Timestamptz{Time: time.Now().Add(-progressWindow), Valid: true}})
	if err != nil {
		return Home{}, fmt.Errorf("read the term average's change: %w", err)
	}
	if change.Known {
		out.Progress.WeekChange = &change.Change
	}
	if out.Streak, err = streak(ctx, q, learnerID); err != nil {
		return Home{}, err
	}
	if out.Reading, err = reading(ctx, q, learnerID); err != nil {
		return Home{}, err
	}
	if out.Practice, err = practice(ctx, q, learnerID); err != nil {
		return Home{}, err
	}
	// The recorded lessons are their school classes'; own study leaves them to the school's home.
	if learnerscope.From(ctx) == learnerscope.Own {
		return out, nil
	}
	rows, err := q.LearnerRecordedLessons(ctx, dbgen.LearnerRecordedLessonsParams{LearnerID: learnerID, RowLimit: recordedRows})
	if err != nil {
		return Home{}, fmt.Errorf("read the recorded lessons: %w", err)
	}
	for _, l := range rows {
		var picture *string
		if key, ok := pics.Subjects[l.Subject]; ok {
			picture = asset(&key)
		}
		out.Recorded = append(out.Recorded, Recorded{Lesson: l.ID, Title: l.Title, Subject: l.Subject, Level: l.Level, Seconds: l.Seconds, Picture: picture})
	}
	return out, nil
}

// streak counts the days in a row with learning, ending today or (when today has none yet) yesterday.
func streak(ctx context.Context, q *dbgen.Queries, learnerID int64) (Streak, error) {
	today, err := q.KampalaToday(ctx)
	if err != nil {
		return Streak{}, fmt.Errorf("read today: %w", err)
	}
	days, err := q.LearnerActivityDays(ctx, learnerID)
	if err != nil {
		return Streak{}, fmt.Errorf("read the learning days: %w", err)
	}
	return countStreak(today.Time, days), nil
}

func countStreak(today time.Time, days []pgtype.Date) Streak {
	if len(days) == 0 {
		return Streak{}
	}
	s := Streak{Today: days[0].Time.Equal(today)}
	want := today
	if !s.Today {
		want = today.Add(-day)
	}
	for _, d := range days {
		if !d.Time.Equal(want) {
			break
		}
		s.Days++
		want = want.Add(-day)
	}
	return s
}

// practice is nil for a learner in a school, unless the request is for their own study.
func practice(ctx context.Context, q *dbgen.Queries, learnerID int64) (*Practice, error) {
	if learnerscope.From(ctx) != learnerscope.Own {
		inSchool, err := q.LearnerInASchool(ctx, learnerID)
		if err != nil {
			return nil, fmt.Errorf("read whether the learner has a school: %w", err)
		}
		if inSchool {
			return nil, nil
		}
	}
	rows, err := q.LearnerOwnPractice(ctx, learnerID)
	if err != nil {
		return nil, fmt.Errorf("read the learner's own practice: %w", err)
	}
	out := &Practice{Subjects: make([]PracticeSubject, 0, len(rows))}
	total, practised := 0.0, 0
	for _, r := range rows {
		s := PracticeSubject{Subject: r.Subject}
		if r.Practised {
			score := int(math.Round(r.Score))
			s.Score = &score
			total += r.Score
			practised++
		}
		out.Subjects = append(out.Subjects, s)
	}
	if practised > 0 {
		average := int(math.Round(total / float64(practised)))
		out.Average = &average
	}
	return out, nil
}

func reading(ctx context.Context, q *dbgen.Queries, learnerID int64) (*Reading, error) {
	row, err := q.LearnerReading(ctx, learnerID)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, fmt.Errorf("read the book in progress: %w", err)
	}
	percent, err := row.CompletionPercentage.Float64Value()
	if err != nil {
		return nil, fmt.Errorf("read the book's progress: %w", err)
	}
	var cover *string
	if site.ValidAssetKey(row.Thumbnail) {
		cover = asset(&row.Thumbnail)
	}
	return &Reading{
		Item: uuidString(row.ID), Title: row.Title, Subject: row.Subject, Topic: row.Topic,
		Percent: int(math.Round(percent.Float64)), Cover: cover,
	}, nil
}

func pictures(ctx context.Context, q *dbgen.Queries) (Pictures, error) {
	body, err := q.SiteContent(ctx, PicturesKey)
	if errors.Is(err, pgx.ErrNoRows) {
		return Pictures{}, nil
	}
	if err != nil {
		return Pictures{}, fmt.Errorf("read the home's pictures: %w", err)
	}
	var p Pictures
	if err := json.Unmarshal(body, &p); err != nil {
		return Pictures{}, fmt.Errorf("read the home's pictures: %w", err)
	}
	return p, nil
}

func asset(key *string) *string {
	if key == nil || *key == "" {
		return nil
	}
	u := site.AssetURL(*key)
	return &u
}

func uuidString(u pgtype.UUID) string {
	if !u.Valid {
		return ""
	}
	h := hex.EncodeToString(u.Bytes[:])
	return h[0:8] + "-" + h[8:12] + "-" + h[12:16] + "-" + h[16:20] + "-" + h[20:32]
}
