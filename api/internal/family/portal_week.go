package family

import (
	"context"
	"fmt"
	"net/http"
	"sort"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/learnerwork"
)

// A signed-in parent's weekly summary (audit A75): one child's week, Monday to Sunday, from the same records as their
// Academics page. A part with no records says so; nothing is worked out for a week nobody recorded.

const (
	weekPrefix = "/api/v1/family/week/"
	// earlierWeeks is how many weeks before this one the page lists.
	earlierWeeks = 6
	// comingDays is how far ahead Coming up looks.
	comingDays = 7
	// meetingWhen is how a booked meeting's time is kept.
	meetingWhen = "Mon, 2 Jan 2006 • 3:04 PM"
)

// WeekTally is how many of the week's lessons or pieces of work the child did.
type WeekTally struct {
	Done int `json:"done"`
	Of   int `json:"of"`
}

type WeekMark struct {
	Title    string    `json:"title"`
	Subject  string    `json:"subject"`
	At       time.Time `json:"at"`
	Score    float64   `json:"score"`
	MaxScore float64   `json:"max_score"`
}

// WeekAhead is work due, or a meeting.
type WeekAhead struct {
	Kind  string `json:"kind"`
	Title string `json:"title"`
	// Subject is the work's; "" for a meeting.
	Subject string    `json:"subject"`
	At      time.Time `json:"at"`
	// Asked is a meeting the teacher hasn't answered yet.
	Asked bool `json:"asked"`
}

type WeekSpan struct {
	From string `json:"from"`
	To   string `json:"to"`
}

type ParentWeekResponse struct {
	Me              PortalMe      `json:"me"`
	Children        []PortalChild `json:"children"`
	SelectedChildID string        `json:"selected_child_id"`
	Week            WeekSpan      `json:"week"`
	Current         bool          `json:"current"`
	// Lessons are the live classes with a register in the week, and those the child came to.
	Lessons WeekTally `json:"lessons"`
	// Work is what was due in the week so far, and what of it the child handed in.
	Work      WeekTally   `json:"work"`
	Marked    []WeekMark  `json:"marked"`
	NewSkills []string    `json:"new_skills"`
	ComingUp  []WeekAhead `json:"coming_up"`
	// Weeks are this week and those before it, newest first.
	Weeks []WeekSpan `json:"weeks"`
}

func spanFrom(monday time.Time) WeekSpan {
	return WeekSpan{From: monday.Format(time.DateOnly), To: monday.AddDate(0, 0, 6).Format(time.DateOnly)}
}

// chosenWeek is the Monday of the week asked for: one of the weeks listed, else this week's.
func chosenWeek(asked string, now time.Time) time.Time {
	this := weekStart(now)
	for n := range earlierWeeks + 1 {
		if monday := this.AddDate(0, 0, -7*n); monday.Format(time.DateOnly) == asked {
			return monday
		}
	}
	return this
}

// childChosen is the child asked for, else the first; the zero child with none.
func childChosen(children []PortalChild, key string) PortalChild {
	for _, c := range children {
		if c.ID == key {
			return c
		}
	}
	if len(children) > 0 {
		return children[0]
	}
	return PortalChild{}
}

func (s *PostgresStore) ParentWeek(ctx context.Context, userID int64, childKey, week string, now time.Time) (ParentWeekResponse, error) {
	me, _, err := s.loadPortalMeAndPrefs(ctx, userID)
	if err != nil {
		return ParentWeekResponse{}, err
	}
	children, err := s.loadPortalChildren(ctx, userID)
	if err != nil {
		return ParentWeekResponse{}, err
	}
	child, from := childChosen(children, childKey), chosenWeek(week, now)
	out := ParentWeekResponse{
		Me: me, Children: children, SelectedChildID: child.ID, Week: spanFrom(from), Current: from.Equal(weekStart(now)),
		Marked: []WeekMark{}, NewSkills: []string{}, ComingUp: []WeekAhead{}, Weeks: []WeekSpan{},
	}
	for n := range earlierWeeks + 1 {
		out.Weeks = append(out.Weeks, spanFrom(weekStart(now).AddDate(0, 0, -7*n)))
	}
	if child.StudentUserID == nil {
		return out, nil
	}
	return s.weekFromRecords(ctx, userID, child, from, now, out)
}

func (s *PostgresStore) weekFromRecords(ctx context.Context, parent int64, child PortalChild, from, now time.Time, out ParentWeekResponse) (ParentWeekResponse, error) {
	learner, to := *child.StudentUserID, from.AddDate(0, 0, 7)
	var err error
	if out.Lessons, err = s.lessonsIn(ctx, learner, from, to); err != nil {
		return out, err
	}
	set, err := s.setWork(ctx, learner)
	if err != nil {
		return out, err
	}
	out.Work = workIn(set, from, to, now)
	work, _, err := s.childWork(ctx, learner)
	if err != nil {
		return out, err
	}
	for _, w := range markedIn(work, childTerm{label: "week", start: from, until: &to}) {
		out.Marked = append(out.Marked, WeekMark{Title: w.Title, Subject: w.Subject, At: *w.MarkedAt, Score: *w.Score, MaxScore: w.MaxScore})
	}
	if out.NewSkills, err = s.skillsIn(ctx, learner, from, to); err != nil {
		return out, err
	}
	if !out.Current {
		return out, nil
	}
	until := now.AddDate(0, 0, comingDays)
	for _, w := range stillToDo(work, now) {
		if w.DueAt.Before(until) {
			out.ComingUp = append(out.ComingUp, WeekAhead{Kind: "work", Title: w.Title, Subject: w.Subject, At: *w.DueAt})
		}
	}
	meetings, err := s.meetingsAhead(ctx, parent, child.Name, now, until)
	if err != nil {
		return out, err
	}
	out.ComingUp = append(out.ComingUp, meetings...)
	sort.SliceStable(out.ComingUp, func(i, j int) bool { return out.ComingUp[i].At.Before(out.ComingUp[j].At) })
	return out, nil
}

// workIn counts the work due in the week whose time has come or that is already in, and what of it was handed in.
func workIn(work []learnerwork.Work, from, to, now time.Time) WeekTally {
	var t WeekTally
	for _, w := range work {
		if w.DueAt == nil || w.DueAt.Before(from) || !w.DueAt.Before(to) {
			continue
		}
		in := w.State == "submitted" || w.State == "graded"
		if !in && w.DueAt.After(now) {
			continue
		}
		t.Of++
		if in {
			t.Done++
		}
	}
	return t
}

// lessonsIn counts the live classes held in the week that have a register for the child, as their Attendance page does.
func (s *PostgresStore) lessonsIn(ctx context.Context, learner int64, from, to time.Time) (WeekTally, error) {
	var t WeekTally
	err := s.pool.QueryRow(ctx, `
		SELECT count(*) FILTER (WHERE x.status IN ('present', 'late'))::int, count(*)::int
		  FROM (SELECT DISTINCT ON (a.lesson_id) a.status,
		               COALESCE((SELECT min(l.scheduled_start) FROM live_sessions_livesession l WHERE l.lesson_id = a.lesson_id), a.recorded_at) AS held
		          FROM lessons_lessonattendance a WHERE a.student_id = $1 ORDER BY a.lesson_id, a.id DESC) x
		 WHERE x.held >= $2 AND x.held < $3`, learner, from, to).Scan(&t.Done, &t.Of)
	if err != nil {
		return t, fmt.Errorf("the week's lessons: %w", err)
	}
	return t, nil
}

// skillsIn are the topics whose outcomes a teacher first found the child demonstrating in the week.
func (s *PostgresStore) skillsIn(ctx context.Context, learner int64, from, to time.Time) ([]string, error) {
	rows, err := s.pool.Query(ctx, `
		SELECT t.name FROM competency_evidence e
		  JOIN curriculum_topiccompetency c ON c.id = e.competency_id
		  JOIN curriculum_topic t ON t.id = c.topic_id
		 WHERE e.learner_id = $1 AND e.level = 'demonstrating' AND e.superseded_at IS NULL AND e.recorded_at >= $2 AND e.recorded_at < $3
		   AND NOT EXISTS (SELECT 1 FROM competency_evidence was WHERE was.learner_id = e.learner_id AND was.competency_id = e.competency_id
		                    AND was.level = 'demonstrating' AND was.superseded_at IS NULL AND was.recorded_at < $2)
		 GROUP BY t.id, t.name ORDER BY max(e.recorded_at) DESC, t.name`, learner, from, to)
	if err != nil {
		return nil, fmt.Errorf("the week's new skills: %w", err)
	}
	names, err := pgx.CollectRows(rows, pgx.RowTo[string])
	return append([]string{}, names...), err
}

// meetingsAhead are the parent's meetings about the child between now and then.
func (s *PostgresStore) meetingsAhead(ctx context.Context, parent int64, child string, now, until time.Time) ([]WeekAhead, error) {
	rows, err := s.pool.Query(ctx, `SELECT meeting_type, child_label, when_label, status FROM parent_teacher_meetings
		WHERE parent_user_id = $1 AND status <> 'Cancelled'`, parent)
	if err != nil {
		return nil, fmt.Errorf("the week's meetings: %w", err)
	}
	defer rows.Close()
	out := []WeekAhead{}
	for rows.Next() {
		var kind, about, when, status string
		if err := rows.Scan(&kind, &about, &when, &status); err != nil {
			return nil, err
		}
		at, err := time.ParseInLocation(meetingWhen, when, kampala)
		if err != nil || at.Before(now) || !at.Before(until) || (about != "" && firstName(about) != firstName(child)) {
			continue
		}
		out = append(out, WeekAhead{Kind: "meeting", Title: kind, At: at, Asked: status == "Requested"})
	}
	return out, rows.Err()
}

func (h *Handler) getWeek(w http.ResponseWriter, r *http.Request) {
	q := r.URL.Query()
	out, err := h.store.ParentWeek(r.Context(), identity.UserFrom(r.Context()).ID, strings.TrimSpace(q.Get("child_id")), strings.TrimSpace(q.Get("week")), time.Now())
	if err != nil {
		serverError(w, "load the parent's week", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, out)
}
