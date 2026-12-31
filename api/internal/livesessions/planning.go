package livesessions

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
	"github.com/O-Mario88/maple-online-School/api/internal/schooltimetable"
	"github.com/O-Mario88/maple-online-School/api/internal/teachercalendar"
)

// A live class as its teacher plans it for a class: the lesson and its room in one, at a time everybody has free.

const (
	maxTitle   = 255
	maxReason  = 300
	timeGoneBy = "Choose a time that is still to come."
)

// PlanInput is a live class for a class: its lesson and its room in one.
type PlanInput struct {
	Class           int64   `json:"class"`
	Title           string  `json:"title"`
	ScheduledStart  *string `json:"scheduled_start"`
	DurationMinutes *int32  `json:"duration_minutes"`
	MeetingLink     string  `json:"meeting_link"`
	Anyway          bool    `json:"anyway"`
}

func (in PlanInput) draft(now time.Time) (string, Draft, string) {
	title, link := strings.TrimSpace(in.Title), strings.TrimSpace(in.MeetingLink)
	switch {
	case in.Class <= 0:
		return "", Draft{}, "Choose the class it is for."
	case title == "" || utf8.RuneCountInString(title) > maxTitle:
		return "", Draft{}, fmt.Sprintf("Give the class a title of up to %d characters.", maxTitle)
	case in.ScheduledStart == nil:
		return "", Draft{}, "Say when the class starts."
	}
	provider := providerOf(link)
	d, msg := SessionInput{MeetingLink: &link, Provider: &provider, ScheduledStart: in.ScheduledStart, DurationMinutes: in.DurationMinutes}.merge(newDraft(now))
	if msg == "" && !now.Before(*d.ScheduledStart) {
		msg = timeGoneBy
	}
	d.Anyway = in.Anyway
	return title, d, msg
}

// providerOf is the meeting service a room link opens; Google Meet where it is none of them, whose check then refuses it.
func providerOf(link string) string {
	for _, p := range []string{zoom, microsoftTeams} {
		if meetingLinkFor(p, link) {
			return p
		}
	}
	return googleMeet
}

// planSession is POST .../plan/: a live class for a class, with the lesson it is.
func (h *Handler) planSession(w http.ResponseWriter, r *http.Request) {
	v, ok := h.viewer(w, r)
	if !ok {
		return
	}
	var in PlanInput
	if err := httpx.DecodeJSON(r, &in); err != nil {
		badRequest(w, "The request body must be JSON.")
		return
	}
	title, d, msg := in.draft(time.Now())
	if msg != "" {
		badRequest(w, msg)
		return
	}
	class, err := h.store.ClassToPlan(r.Context(), in.Class)
	if err != nil && !errors.Is(err, ErrNotFound) {
		serverError(w, "find the class", err)
		return
	}
	if err != nil || !v.runs(class.School, class.Teacher) {
		forbidden(w, "Only the class's teacher or the school's leaders can plan its live classes.")
		return
	}
	id, err := h.store.PlanSession(r.Context(), class, title, d)
	if refusedTime(w, err) {
		return
	}
	if err != nil {
		serverError(w, "plan a live class", err)
		return
	}
	h.respondSession(w, r, v, id, http.StatusCreated)
}

// busyError is a time somebody already has something else.
type busyError struct{ code, says string }

func (e busyError) Error() string { return e.says }

// refusedTime answers 409 when err is a time that is taken.
func refusedTime(w http.ResponseWriter, err error) bool {
	var busy busyError
	switch {
	case errors.Is(err, ErrClash):
		clash(w)
	case errors.As(err, &busy):
		httpx.WriteError(w, http.StatusConflict, busy.code, busy.says)
	default:
		return false
	}
	return true
}

// ClassToPlan is a class a live class may be planned for.
func (s *PostgresStore) ClassToPlan(ctx context.Context, id int64) (LessonRef, error) {
	c := LessonRef{Class: id}
	err := s.pool.QueryRow(ctx, `SELECT institution_id, teacher_id FROM classes_class WHERE id = $1`, id).Scan(&c.School, &c.Teacher)
	if errors.Is(err, pgx.ErrNoRows) {
		return c, ErrNotFound
	}
	if err != nil {
		return c, fmt.Errorf("class %d: %w", id, err)
	}
	return c, nil
}

// PlanSession adds the lesson, open to its class, and its live class, or neither where the time is taken.
func (s *PostgresStore) PlanSession(ctx context.Context, class LessonRef, title string, d Draft) (int64, error) {
	if err := s.freeTime(ctx, class, 0, d); err != nil {
		return 0, err
	}
	var id int64
	err := pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		lesson, err := s.q.WithTx(tx).CreateLesson(ctx, dbgen.CreateLessonParams{
			Title: title, AccessMode: "published", ScheduledAt: stamp(d.ScheduledStart), ParentClassID: class.Class, TopicID: pgtype.Int8{},
		})
		if err != nil {
			return fmt.Errorf("add the lesson: %w", err)
		}
		id, err = s.addSession(ctx, tx, LessonRef{ID: lesson, School: class.School, Teacher: class.Teacher, Class: class.Class}, d)
		return err
	})
	return id, err
}

// freeTime refuses a time the teacher's calendar already has, and, unless told to go ahead, one at which learners of
// the class have something else. session is the class being moved, 0 for a new one.
func (s *PostgresStore) freeTime(ctx context.Context, class LessonRef, session int64, d Draft) error {
	from := *d.ScheduledStart
	to := from.Add(time.Duration(d.DurationMinutes) * time.Minute)
	taken, err := teachercalendar.Taken(ctx, s.pool, class.Teacher, from, to, fmt.Sprintf("live_session:%d", session))
	if err != nil {
		return err
	}
	if taken != "" {
		return busyError{"clash", fmt.Sprintf("%q is on the teacher's calendar at that time. Choose another time.", taken)}
	}
	if d.Anyway {
		return nil
	}
	return s.learnersFree(ctx, class.Class, from, to)
}

func (s *PostgresStore) learnersFree(ctx context.Context, class int64, from, to time.Time) error {
	slots, err := schooltimetable.ClassmatesAt(ctx, s.pool, class, from, to)
	if err != nil {
		return err
	}
	var all, busy int
	var what []string
	err = s.pool.QueryRow(ctx, `
		WITH mine AS (SELECT DISTINCT student_id AS id FROM classes_classenrollment WHERE enrolled_class_id = $1 AND status = 'active'),
		busy AS (
		  SELECT m.id, COALESCE(NULLIF(i.custom_name, ''), b.name, c.title) AS what
		  FROM live_sessions_livesession s JOIN lessons_lesson l ON l.id = s.lesson_id AND l.access_mode <> 'draft'
		  JOIN classes_class c ON c.id = l.parent_class_id AND c.id <> $1
		  LEFT JOIN institutions_institutionsubject i ON i.id = c.institution_subject_id LEFT JOIN curriculum_subject b ON b.id = i.subject_id
		  JOIN classes_classenrollment e ON e.enrolled_class_id = c.id AND e.status = 'active' JOIN mine m ON m.id = e.student_id
		  WHERE s.status = 'scheduled' AND s.ended_at IS NULL AND s.scheduled_start < $3 AND s.scheduled_start + make_interval(mins => s.duration_minutes) > $2
		  UNION
		  SELECT m.id, 'a study squad session' FROM study_squad_sessions q
		  JOIN study_squad_standing_members x ON x.squad_id = q.squad_id JOIN mine m ON m.id = x.user_id
		  WHERE q.status = 'planned' AND q.starts_at < $3 AND q.ends_at > $2
		  UNION
		  SELECT m.id, COALESCE(NULLIF(t.label, ''), b.name, c.title) FROM scheduling_timetableslot t
		  JOIN classes_class c ON c.id = t.assigned_class_id LEFT JOIN curriculum_subject b ON b.id = t.subject_id
		  JOIN classes_classenrollment e ON e.enrolled_class_id = c.id AND e.status = 'active' JOIN mine m ON m.id = e.student_id
		  WHERE t.id = ANY($4))
		SELECT (SELECT count(*) FROM mine)::int, count(DISTINCT id)::int, COALESCE(array_agg(DISTINCT what ORDER BY what), '{}') FROM busy`,
		class, from, to, slots).Scan(&all, &busy, &what)
	if err != nil {
		return fmt.Errorf("what the class's learners have then: %w", err)
	}
	if busy == 0 {
		return nil
	}
	return busyError{"learners_busy", fmt.Sprintf("%s %s at %s that day. Choose another time, or move it anyway.",
		ofLearners(busy, all), strings.Join(what, " or "), from.In(eastAfrica).Format("3:04 PM"))}
}

// ofLearners is "2 of the 3 learners have", or "The only learner has".
func ofLearners(busy, all int) string {
	has := "have"
	if busy == 1 {
		has = "has"
	}
	if all == 1 {
		return "The only learner " + has
	}
	return fmt.Sprintf("%d of the %d learners %s", busy, all, has)
}

// hideEmptyLesson takes a lesson that was only its cancelled live class off the learners' lessons, where they would owe it.
func hideEmptyLesson(ctx context.Context, tx pgx.Tx, lesson int64) error {
	_, err := tx.Exec(ctx, `UPDATE lessons_lesson l SET access_mode = 'draft' WHERE l.id = $1 AND l.access_mode <> 'draft' AND l.kind = 'video'
		AND NOT EXISTS (SELECT 1 FROM lessons_lessonrecording r WHERE r.lesson_id = l.id)
		AND NOT EXISTS (SELECT 1 FROM lessons_lessonnote n WHERE n.lesson_id = l.id)
		AND NOT EXISTS (SELECT 1 FROM resources_resourcelessonlink k WHERE k.lesson_id = l.id)
		AND NOT EXISTS (SELECT 1 FROM resources_contentassignment a WHERE a.lesson_id = l.id)
		AND NOT EXISTS (SELECT 1 FROM resources_contentitem c WHERE c.lesson_id = l.id)
		AND NOT EXISTS (SELECT 1 FROM lesson_quick_checks q WHERE q.lesson_id = l.id)`, lesson)
	if err != nil {
		return fmt.Errorf("hide the cancelled class's lesson: %w", err)
	}
	return nil
}

// showLesson gives a lesson back to its learners when its cancelled class is held after all.
func showLesson(ctx context.Context, tx pgx.Tx, lesson int64) error {
	if _, err := tx.Exec(ctx, `UPDATE lessons_lesson SET access_mode = 'published' WHERE id = $1 AND access_mode = 'draft' AND published_at IS NOT NULL`, lesson); err != nil {
		return fmt.Errorf("show the class's lesson again: %w", err)
	}
	return nil
}
