package teacherattendance

import (
	"context"
	"errors"
	"fmt"
	"math"
	"time"

	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
	"github.com/O-Mario88/maple-online-School/api/internal/teacherscope"
)

// The register's statuses, as the API and the database name them.
const (
	presentEngaged = "present_engaged"
	presentPassive = "present_passive"
	partial        = "partial"
	late           = "late"
	absent         = "absent"
	excused        = "excused"
)

var statuses = []string{presentEngaged, presentPassive, partial, late, absent, excused}

const (
	// lateAfter is how long after the start a learner may join and still be on time.
	lateAfter = 5 * time.Minute
	// fullShare is the share of the class a learner must be in the room for not to count as partial.
	fullShare = 0.75
	// engagedFrom is the engagement (per cent) from which a present learner counts as engaged.
	engagedFrom = 70
)

// Register is a live class's post-class register.
type Register struct {
	Session     *Session `json:"session"`
	Students    []Row    `json:"students"`
	Counts      Counts   `json:"counts"`
	ReasonCodes []string `json:"reason_codes"`
}

// Session is the class the register is for. Its course is the class's subject at its stage
// ("O-Level Mathematics" for an S3 class), or the class's name when it has no subject.
type Session struct {
	ID        int64      `json:"id"`
	Lesson    int64      `json:"lesson"`
	Course    string     `json:"course"`
	Topic     string     `json:"topic"`
	CoverURL  string     `json:"cover_url"`
	StartsAt  time.Time  `json:"starts_at"`
	EndsAt    time.Time  `json:"ends_at"`
	Status    string     `json:"status"`
	Recording *Recording `json:"recording"`
}

// Recording is the class's recording, with the picture its player shows and its chapters.
type Recording struct {
	URL       string    `json:"url"`
	Seconds   int       `json:"seconds"`
	PosterURL string    `json:"poster_url"`
	Chapters  []Chapter `json:"chapters"`
}

// Chapter is one part of a recording; it runs until the next chapter starts, or the recording ends.
type Chapter struct {
	StartsAt int    `json:"starts_at_seconds"`
	Seconds  int    `json:"seconds"`
	Title    string `json:"title"`
}

// Row is one learner on the register.
type Row struct {
	ID         int64      `json:"id"`
	Name       string     `json:"name"`
	Cohort     string     `json:"cohort"`
	AvatarURL  string     `json:"avatar_url"`
	Status     string     `json:"status"`
	AutoStatus string     `json:"auto_status"`
	Engagement *int       `json:"engagement_pct"`
	JoinedAt   *time.Time `json:"joined_at"`
	LeftAt     *time.Time `json:"left_at"`
	Minutes    int        `json:"minutes"`
	ReasonCode string     `json:"reason_code"`
	Notes      string     `json:"notes"`
	SetBy      string     `json:"set_by"`
	SetAt      *time.Time `json:"set_at"`
}

// Counts are the register's tiles. Present counts the engaged, the passive and the partial; late,
// absent and excused learners are counted on their own.
type Counts struct {
	Total   int `json:"total"`
	Present int `json:"present"`
	Engaged int `json:"engaged"`
	Partial int `json:"partial"`
	Absent  int `json:"absent"`
	Late    int `json:"late"`
	Excused int `json:"excused"`
}

type sessionMeta struct {
	id, lesson, class, teacher, school int64
	course, cohort, topic, status      string
	start, end                         time.Time
}

// loadMeta reads the class and when it ran: until its teacher ended it, else for as long as it was planned.
func loadMeta(ctx context.Context, q db, sessionID int64) (sessionMeta, error) {
	m := sessionMeta{id: sessionID}
	err := q.QueryRow(ctx, `
		SELECT s.lesson_id, c.id, c.teacher_id, c.institution_id,
		       CASE WHEN isub.id IS NULL THEN c.title ELSE
		         CASE el.name WHEN 'Lower Secondary' THEN 'O-Level ' WHEN 'Advanced Secondary' THEN 'A-Level ' ELSE '' END
		         || COALESCE(NULLIF(isub.custom_name, ''), cs.name) END::text,
		       c.title, l.title, s.status,
		       COALESCE(s.scheduled_start, l.scheduled_at),
		       COALESCE(s.ended_at, COALESCE(s.scheduled_start, l.scheduled_at) + make_interval(mins => s.duration_minutes))
		FROM live_sessions_livesession s
		JOIN lessons_lesson l ON l.id = s.lesson_id
		JOIN classes_class c ON c.id = l.parent_class_id
		LEFT JOIN institutions_institutionsubject isub ON isub.id = c.institution_subject_id
		LEFT JOIN curriculum_subject cs ON cs.id = isub.subject_id
		LEFT JOIN curriculum_classlevel cl ON cl.id = c.class_level_id
		LEFT JOIN curriculum_educationlevel el ON el.id = cl.level_id
		WHERE s.id = $1`, sessionID).
		Scan(&m.lesson, &m.class, &m.teacher, &m.school, &m.course, &m.cohort, &m.topic, &m.status, &m.start, &m.end)
	if errors.Is(err, pgx.ErrNoRows) {
		return m, errNotFound
	}
	if err != nil {
		return m, fmt.Errorf("load live class %d: %w", sessionID, err)
	}
	return m, nil
}

// latestSession is the newest live class of the teacher's in the workspace that has started and wasn't
// cancelled.
func latestSession(ctx context.Context, q db, teacher int64, ws teacherscope.Workspace, now time.Time) (int64, error) {
	var id int64
	err := q.QueryRow(ctx, `
		SELECT s.id
		FROM live_sessions_livesession s
		JOIN lessons_lesson l ON l.id = s.lesson_id
		JOIN classes_class c ON c.id = l.parent_class_id
		WHERE c.teacher_id = $1 AND s.status <> 'cancelled' AND COALESCE(s.scheduled_start, l.scheduled_at) <= $2
		  AND ($3::bigint = 0 OR c.institution_id = $3::bigint)
		ORDER BY COALESCE(s.scheduled_start, l.scheduled_at) DESC, s.id DESC
		LIMIT 1`, teacher, now, ws.Filter).Scan(&id)
	if errors.Is(err, pgx.ErrNoRows) {
		return 0, errNotFound
	}
	return id, err
}

// load reads the register: the class's learners (by when they were enrolled), anyone else the register
// already holds, the recording and the counts.
func (h *Handler) load(ctx context.Context, q db, m sessionMeta) (Register, error) {
	rows, err := h.rows(ctx, q, m)
	if err != nil {
		return Register{}, err
	}
	session := Session{ID: m.id, Lesson: m.lesson, Course: m.course, Topic: m.topic, StartsAt: m.start, EndsAt: m.end, Status: m.status}
	var cover string
	if err := q.QueryRow(ctx, `SELECT image_key FROM class_covers WHERE class_id = $1`, m.class).Scan(&cover); err == nil {
		session.CoverURL = siteImages + cover
	} else if !errors.Is(err, pgx.ErrNoRows) {
		return Register{}, fmt.Errorf("load the class's cover: %w", err)
	}
	if session.Recording, err = recordingOf(ctx, q, m.lesson); err != nil {
		return Register{}, err
	}
	return Register{Session: &session, Students: rows, Counts: countsOf(rows), ReasonCodes: ReasonCodes}, nil
}

func (h *Handler) rows(ctx context.Context, q db, m sessionMeta) ([]Row, error) {
	res, err := q.Query(ctx, `
		WITH roster AS (
		  SELECT student_id, min(enrolled_at) AS since FROM classes_classenrollment
		  WHERE enrolled_class_id = $2 AND status = 'active' GROUP BY student_id
		  UNION ALL
		  SELECT r.student_id, NULL FROM live_class_register r
		  WHERE r.session_id = $1 AND NOT EXISTS (
		    SELECT 1 FROM classes_classenrollment e WHERE e.enrolled_class_id = $2 AND e.status = 'active' AND e.student_id = r.student_id))
		SELECT u.id, u.full_name, r.joined_at, r.left_at, r.engagement_pct::int, r.status, COALESCE(r.reason_code, ''),
		       COALESCE(r.notes, ''), COALESCE(b.full_name, ''), r.set_at, COALESCE(x2.said, '')
		FROM roster x
		JOIN accounts_user u ON u.id = x.student_id
		LEFT JOIN live_class_register r ON r.session_id = $1 AND r.student_id = u.id
		LEFT JOIN accounts_user b ON b.id = r.set_by
		LEFT JOIN LATERAL (SELECT f.reason || CASE WHEN f.note = '' THEN '' ELSE ': ' || f.note END AS said FROM family_absence_excuses f
		                   WHERE f.child_user_id = u.id AND f.excuse_date = ($3::timestamptz AT TIME ZONE 'Africa/Kampala')::date
		                   ORDER BY f.id DESC LIMIT 1) x2 ON true
		ORDER BY x.since NULLS LAST, u.id`, m.id, m.class, m.start)
	if err != nil {
		return nil, fmt.Errorf("load the register's learners: %w", err)
	}
	defer res.Close()
	now := time.Now()
	out := []Row{}
	ids := []int64{}
	for res.Next() {
		var row Row
		var set *string
		var said string
		if err := res.Scan(&row.ID, &row.Name, &row.JoinedAt, &row.LeftAt, &row.Engagement, &set, &row.ReasonCode,
			&row.Notes, &row.SetBy, &row.SetAt, &said); err != nil {
			return nil, fmt.Errorf("read a register row: %w", err)
		}
		row.Cohort = m.cohort
		row.AutoStatus = autoStatus(m.start, m.end, row.JoinedAt, row.LeftAt, row.Engagement)
		row.Status = row.AutoStatus
		if set != nil {
			row.Status = *set
		} else if row.AutoStatus == absent && said != "" {
			// A parent told the school before the register: it starts as excused, with what they said, and the teacher decides.
			row.Status, row.ReasonCode, row.Notes = excused, guardianNote, said
		}
		if row.JoinedAt != nil && row.LeftAt == nil {
			row.LeftAt = leftBy(m.end, now)
		}
		row.Minutes = minutesIn(row.JoinedAt, row.LeftAt)
		out = append(out, row)
		ids = append(ids, row.ID)
	}
	if err := res.Err(); err != nil {
		return nil, fmt.Errorf("read the register: %w", err)
	}
	return h.withPhotos(ctx, q, out, ids)
}

func (h *Handler) withPhotos(ctx context.Context, q db, rows []Row, ids []int64) ([]Row, error) {
	if h.photos == nil || len(ids) == 0 {
		return rows, nil
	}
	links, err := h.photos.LinksOn(ctx, dbgen.New(q), ids)
	if err != nil {
		return nil, fmt.Errorf("sign the learners' photos: %w", err)
	}
	for i := range rows {
		rows[i].AvatarURL = links[rows[i].ID]
	}
	return rows, nil
}

func recordingOf(ctx context.Context, q db, lesson int64) (*Recording, error) {
	var rec Recording
	var id int64
	var poster string
	err := q.QueryRow(ctx, `SELECT id, url, duration, poster_key FROM lessons_lessonrecording
		WHERE lesson_id = $1 ORDER BY created_at DESC, id DESC LIMIT 1`, lesson).Scan(&id, &rec.URL, &rec.Seconds, &poster)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, fmt.Errorf("load the recording: %w", err)
	}
	if poster != "" {
		rec.PosterURL = siteImages + poster
	}
	res, err := q.Query(ctx, `SELECT starts_at_seconds, title FROM lessons_recording_chapters WHERE recording_id = $1 ORDER BY starts_at_seconds`, id)
	if err != nil {
		return nil, fmt.Errorf("load the chapters: %w", err)
	}
	defer res.Close()
	rec.Chapters = []Chapter{}
	for res.Next() {
		var c Chapter
		if err := res.Scan(&c.StartsAt, &c.Title); err != nil {
			return nil, fmt.Errorf("read a chapter: %w", err)
		}
		rec.Chapters = append(rec.Chapters, c)
	}
	if err := res.Err(); err != nil {
		return nil, fmt.Errorf("read the chapters: %w", err)
	}
	for i := range rec.Chapters {
		next := rec.Seconds
		if i+1 < len(rec.Chapters) {
			next = rec.Chapters[i+1].StartsAt
		}
		rec.Chapters[i].Seconds = max(0, next-rec.Chapters[i].StartsAt)
	}
	return &rec, nil
}

// autoStatus is the status the room's record gives a learner: absent if they never joined, partial if
// they were in for under three quarters of the class, late if they joined more than five minutes after
// it started, and otherwise engaged or passive by the engagement the room's provider reported (passive
// when it reported none). A learner still in the room counts until the class's end.
func autoStatus(start, end time.Time, joined, left *time.Time, engagement *int) string {
	if joined == nil {
		return absent
	}
	leave := end
	if left != nil {
		leave = *left
	}
	in := minTime(leave, end).Sub(maxTime(*joined, start))
	if float64(in) < fullShare*float64(end.Sub(start)) {
		return partial
	}
	if joined.After(start.Add(lateAfter)) {
		return late
	}
	if engagement != nil && *engagement >= engagedFrom {
		return presentEngaged
	}
	return presentPassive
}

// leftBy is when a learner who never left the room left it: the class's end, or now while it runs.
func leftBy(end, now time.Time) *time.Time {
	at := end
	if now.Before(end) {
		at = now
	}
	return &at
}

func minutesIn(joined, left *time.Time) int {
	if joined == nil || left == nil {
		return 0
	}
	return int(math.Round(left.Sub(*joined).Minutes()))
}

func countsOf(rows []Row) Counts {
	c := Counts{Total: len(rows)}
	for _, r := range rows {
		switch r.Status {
		case presentEngaged:
			c.Present++
			c.Engaged++
		case presentPassive:
			c.Present++
		case partial:
			c.Present++
			c.Partial++
		case late:
			c.Late++
		case absent:
			c.Absent++
		case excused:
			c.Excused++
		}
	}
	return c
}

func minTime(a, b time.Time) time.Time {
	if a.Before(b) {
		return a
	}
	return b
}

func maxTime(a, b time.Time) time.Time {
	if a.After(b) {
		return a
	}
	return b
}
