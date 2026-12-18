package teacherearnings

// The Earnings page's teaching impact (Edwin, 17 Dec 2026): the commitment meter, the four achievements and the
// leaderboard, all from the teacher's own records over the last six weeks. Commitment is the mean of three shares
// a teacher can be measured on: live classes held of those due, learners at them of those enrolled, and marking
// done within 48 hours of the due date. A share with nothing to measure yet is left out rather than counted as 0.

import (
	"cmp"
	"context"
	"fmt"
	"math"
	"slices"
	"time"
)

const (
	impactWindow      = 42 * 24 * time.Hour
	onTimeGrace       = "48 hours"
	highEngagementPct = 80
	classesMilestone  = 10
	// leaderboardShown is how many teachers the leaderboard lists; the teacher is added below them when lower.
	leaderboardShown = 5
	// peersCap bounds the teachers one school ranks.
	peersCap = 500
)

type Achievement struct {
	ID     string `json:"id"`
	Title  string `json:"title"`
	Detail string `json:"detail"`
	Icon   string `json:"icon"`
	Earned bool   `json:"earned"`
}

type LeaderRow struct {
	Rank          int    `json:"rank"`
	Name          string `json:"name"`
	Subject       string `json:"subject"`
	CommitmentPct *int   `json:"commitment_pct"`
	ClassesCount  int    `json:"classes_count"`
	IsMe          bool   `json:"is_me"`
}

type Impact struct {
	CommitmentPct *int          `json:"commitment_pct"`
	LiveHeld      int           `json:"live_held"`
	LiveScheduled int           `json:"live_scheduled"`
	LivePct       *int          `json:"live_pct"`
	EngagementPct *int          `json:"engagement_pct"`
	Graded        int           `json:"graded"`
	GradedOnTime  int           `json:"graded_on_time"`
	OnTimePct     *int          `json:"on_time_pct"`
	ClassesTaught int           `json:"classes_taught"`
	Rank          int           `json:"rank"`
	Peers         int           `json:"peers"`
	Achievements  []Achievement `json:"achievements"`
	Leaderboard   []LeaderRow   `json:"leaderboard"`
}

// figures is one teacher's record over the window.
type figures struct {
	id                                                         int64
	name, subject                                              string
	classes, held, scheduled, attended, places, graded, onTime int
	taught                                                     int
	commitment                                                 *float64
}

func share(n, d int) *float64 {
	if d <= 0 {
		return nil
	}
	v := 100 * float64(n) / float64(d)
	return &v
}

func rounded(v *float64) *int {
	if v == nil {
		return nil
	}
	n := int(math.Round(*v))
	return &n
}

// score is the mean of the shares there is something to measure.
func (f *figures) score() {
	var sum float64
	var n int
	for _, s := range []*float64{share(f.held, f.scheduled), share(f.attended, f.places), share(f.onTime, f.graded)} {
		if s != nil {
			sum += *s
			n++
		}
	}
	if n > 0 {
		v := sum / float64(n)
		f.commitment = &v
	}
}

// schoolPeers is the teacher and every teacher of a published class at a school where they teach one.
func (h *Handler) schoolPeers(ctx context.Context, teacher int64) ([]int64, error) {
	rows, err := h.pool.Query(ctx, `
		SELECT DISTINCT c2.teacher_id FROM classes_class c
		JOIN classes_class c2 ON c2.institution_id = c.institution_id AND c2.is_published
		WHERE c.teacher_id = $1 AND c.is_published AND c2.teacher_id IS NOT NULL
		LIMIT $2`, teacher, peersCap)
	if err != nil {
		return nil, fmt.Errorf("school peers: %w", err)
	}
	defer rows.Close()
	ids := []int64{teacher}
	for rows.Next() {
		var id int64
		if err := rows.Scan(&id); err != nil {
			return nil, fmt.Errorf("school peer: %w", err)
		}
		if id != teacher {
			ids = append(ids, id)
		}
	}
	return ids, rows.Err()
}

// recordsOf reads each teacher's figures from since to until.
func (h *Handler) recordsOf(ctx context.Context, teachers []int64, since, until time.Time) ([]figures, error) {
	rows, err := h.pool.Query(ctx, `
		WITH sess AS (
		  SELECT c.teacher_id, c.id AS class_id, l.id AS lesson_id, s.status, s.scheduled_start
		  FROM live_sessions_livesession s
		  JOIN lessons_lesson l ON l.id = s.lesson_id
		  JOIN classes_class c ON c.id = l.parent_class_id
		  WHERE c.teacher_id = ANY($1) AND s.status <> 'cancelled' AND s.scheduled_start <= $3
		), recent AS (SELECT * FROM sess WHERE scheduled_start >= $2),
		marked AS (
		  SELECT a.created_by_id AS teacher_id,
		         g.graded_at <= coalesce(greatest(a.due_at, s.submitted_at), g.graded_at) + $4::interval AS on_time
		  FROM grading_graderecord g
		  JOIN assessments_submission s ON s.id = g.submission_id
		  JOIN assessments_assessment a ON a.id = s.assessment_id
		  WHERE a.created_by_id = ANY($1) AND g.graded_at BETWEEN $2 AND $3
		)
		SELECT u.id, u.full_name,
		  coalesce((SELECT c.title FROM classes_class c WHERE c.teacher_id = u.id AND c.is_published ORDER BY c.id LIMIT 1), ''),
		  (SELECT count(*) FROM classes_class c WHERE c.teacher_id = u.id AND c.is_published),
		  (SELECT count(*) FROM recent r WHERE r.teacher_id = u.id AND r.status = 'completed'),
		  (SELECT count(*) FROM recent r WHERE r.teacher_id = u.id),
		  (SELECT count(DISTINCT (a.lesson_id, a.student_id)) FROM recent r
		   JOIN lessons_lessonattendance a ON a.lesson_id = r.lesson_id AND a.status IN ('present', 'late')
		   WHERE r.teacher_id = u.id AND r.status = 'completed'),
		  (SELECT coalesce(sum((SELECT count(*) FROM classes_classenrollment e
		                        WHERE e.enrolled_class_id = r.class_id AND e.status = 'active')), 0)
		   FROM recent r WHERE r.teacher_id = u.id AND r.status = 'completed'),
		  (SELECT count(*) FROM marked m WHERE m.teacher_id = u.id),
		  (SELECT count(*) FROM marked m WHERE m.teacher_id = u.id AND m.on_time),
		  (SELECT count(*) FROM sess r WHERE r.teacher_id = u.id AND r.status = 'completed')
		FROM accounts_user u WHERE u.id = ANY($1)`, teachers, since, until, onTimeGrace)
	if err != nil {
		return nil, fmt.Errorf("teaching records: %w", err)
	}
	defer rows.Close()
	var out []figures
	for rows.Next() {
		var f figures
		if err := rows.Scan(&f.id, &f.name, &f.subject, &f.classes, &f.held, &f.scheduled, &f.attended, &f.places,
			&f.graded, &f.onTime, &f.taught); err != nil {
			return nil, fmt.Errorf("teaching record: %w", err)
		}
		f.score()
		out = append(out, f)
	}
	return out, rows.Err()
}

// byCommitment ranks teachers highest commitment first, those with nothing to measure last.
func byCommitment(a, b figures) int {
	switch {
	case a.commitment == nil && b.commitment == nil:
	case a.commitment == nil:
		return 1
	case b.commitment == nil:
		return -1
	case *a.commitment != *b.commitment:
		return cmp.Compare(*b.commitment, *a.commitment)
	}
	return cmp.Or(cmp.Compare(b.held, a.held), cmp.Compare(a.name, b.name))
}

// impact is the teacher's teaching impact at now, ranked among the teachers at their schools.
func (h *Handler) impact(ctx context.Context, teacher int64, now time.Time) (Impact, error) {
	peers, err := h.schoolPeers(ctx, teacher)
	if err != nil {
		return Impact{}, err
	}
	all, err := h.recordsOf(ctx, peers, now.Add(-impactWindow), now)
	if err != nil {
		return Impact{}, err
	}
	slices.SortStableFunc(all, byCommitment)
	out := Impact{Peers: len(all), Leaderboard: []LeaderRow{}, Achievements: achievements(Impact{})}
	for i, f := range all {
		row := LeaderRow{Rank: i + 1, Name: f.name, Subject: f.subject, CommitmentPct: rounded(f.commitment), ClassesCount: f.classes, IsMe: f.id == teacher}
		if row.IsMe {
			out.fill(f, i+1)
		}
		if i < leaderboardShown || row.IsMe {
			out.Leaderboard = append(out.Leaderboard, row)
		}
	}
	return out, nil
}

func (m *Impact) fill(f figures, rank int) {
	m.Rank = rank
	m.CommitmentPct = rounded(f.commitment)
	m.LiveHeld, m.LiveScheduled, m.LivePct = f.held, f.scheduled, rounded(share(f.held, f.scheduled))
	m.EngagementPct = rounded(share(f.attended, f.places))
	m.Graded, m.GradedOnTime, m.OnTimePct = f.graded, f.onTime, rounded(share(f.onTime, f.graded))
	m.ClassesTaught = f.taught
	m.Achievements = achievements(*m)
}

func achievements(m Impact) []Achievement {
	consistent := "No live classes were due in the last 6 weeks."
	if m.LiveScheduled > 0 {
		consistent = fmt.Sprintf("%d of %d live classes held in the last 6 weeks.", m.LiveHeld, m.LiveScheduled)
	}
	engaged := "No learners recorded at your live classes in the last 6 weeks."
	if m.EngagementPct != nil {
		engaged = fmt.Sprintf("%d%% average learner attendance at your live classes.", *m.EngagementPct)
	}
	onTime := "Nothing marked in the last 6 weeks."
	if m.Graded > 0 {
		onTime = fmt.Sprintf("%d of %d marked within 48 hours of the due date.", m.GradedOnTime, m.Graded)
	}
	return []Achievement{
		{ID: "consistent", Title: "Consistent Teacher", Detail: consistent, Icon: "crown", Earned: m.LiveScheduled > 0 && m.LiveHeld == m.LiveScheduled},
		{ID: "engagement", Title: "High Engagement", Detail: engaged, Icon: "star", Earned: m.EngagementPct != nil && *m.EngagementPct >= highEngagementPct},
		{ID: "on-time", Title: "On-Time Delivery", Detail: onTime, Icon: "sparkle", Earned: m.Graded > 0 && m.GradedOnTime == m.Graded},
		{ID: "classes", Title: fmt.Sprintf("%d+ Classes Taught", classesMilestone), Detail: classesTaughtDetail(m.ClassesTaught), Icon: "trophy", Earned: m.ClassesTaught >= classesMilestone},
	}
}

func classesTaughtDetail(n int) string {
	if n == 1 {
		return "1 live class taught so far."
	}
	return fmt.Sprintf("%d live classes taught so far.", n)
}
