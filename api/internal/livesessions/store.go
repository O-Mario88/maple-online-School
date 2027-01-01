package livesessions

import (
	"context"
	"errors"
	"fmt"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
	"github.com/O-Mario88/maple-online-School/api/internal/roles"
)

// LessonRef is what creating a session needs to know about its lesson.
type LessonRef struct {
	ID, School, Teacher, Class int64
	ScheduledAt                time.Time
}

// PostgresStore implements Store.
type PostgresStore struct {
	pool *pgxpool.Pool
	q    *dbgen.Queries
}

func NewPostgresStore(pool *pgxpool.Pool) *PostgresStore {
	return &PostgresStore{pool: pool, q: dbgen.New(pool)}
}

func (s *PostgresStore) Viewer(ctx context.Context, userID int64, role string) (Viewer, error) {
	v := Viewer{UserID: userID, Role: role, Learners: []int64{}}
	var err error
	if v.Leaders, err = s.q.StaffSchoolIDs(ctx, dbgen.StaffSchoolIDsParams{UserID: userID, StaffRoles: roles.Leaders}); err != nil {
		return v, fmt.Errorf("load led schools: %w", err)
	}
	if v.Teachers, err = s.q.StaffSchoolIDs(ctx, dbgen.StaffSchoolIDsParams{UserID: userID, StaffRoles: roles.Teachers}); err != nil {
		return v, fmt.Errorf("load teaching schools: %w", err)
	}
	switch role {
	case "student":
		v.Learners = []int64{userID}
	case "parent":
		kids, err := s.q.ApprovedChildren(ctx, userID)
		if err != nil {
			return v, fmt.Errorf("load children: %w", err)
		}
		for _, k := range kids {
			v.Learners = append(v.Learners, k.UserID)
		}
	}
	return v, nil
}

// ---- sessions -----------------------------------------------------------------

func (s *PostgresStore) ListSessions(ctx context.Context, v Viewer, status *string, page httpx.Page) ([]Session, int64, error) {
	st := pgtype.Text{}
	if status != nil {
		st = pgtype.Text{String: *status, Valid: true}
	}
	count, err := s.q.CountVisibleLiveSessions(ctx, dbgen.CountVisibleLiveSessionsParams{
		LeaderSchools: v.Leaders, ViewerID: v.UserID, TeacherSchools: v.Teachers, LearnerIds: v.Learners, Status: st,
	})
	if err != nil {
		return nil, 0, fmt.Errorf("count sessions: %w", err)
	}
	rows, err := s.q.ListVisibleLiveSessions(ctx, dbgen.ListVisibleLiveSessionsParams{
		LeaderSchools: v.Leaders, ViewerID: v.UserID, TeacherSchools: v.Teachers, LearnerIds: v.Learners, Status: st,
		PageLimit: page.Limit, PageOffset: page.Offset,
	})
	if err != nil {
		return nil, 0, fmt.Errorf("list sessions: %w", err)
	}
	out := make([]Session, 0, len(rows))
	for _, r := range rows {
		sess := toSession(dbgen.GetVisibleLiveSessionRow(r))
		sess = linkFor(v, sess)
		out = append(out, sess)
	}
	out, err = s.withLevels(ctx, out)
	return out, count, err
}

// withLevels names each session's class level and the school day's lesson period it starts on (in Kampala time,
// numbered without the breaks, which have a label).
func (s *PostgresStore) withLevels(ctx context.Context, sessions []Session) ([]Session, error) {
	ids := make([]int64, len(sessions))
	classes := make([]int64, len(sessions))
	starts := make([]*time.Time, len(sessions))
	for i, x := range sessions {
		ids[i], classes[i], starts[i] = x.ID, x.class, x.ScheduledStart
	}
	rows, err := s.pool.Query(ctx, `
		SELECT x.session, cl.name, p.n
		FROM unnest($1::bigint[], $2::bigint[], $3::timestamptz[]) AS x(session, class, start)
		JOIN classes_class c ON c.id = x.class
		JOIN curriculum_classlevel cl ON cl.id = c.class_level_id
		LEFT JOIN LATERAL (
		  SELECT o.n FROM (SELECT starts, row_number() OVER (ORDER BY starts)::int AS n
		                   FROM school_timetable_periods WHERE institution_id = c.institution_id AND label = '') o
		  WHERE o.starts = (x.start AT TIME ZONE 'Africa/Kampala')::time) p ON true`, ids, classes, starts)
	if err != nil {
		return nil, fmt.Errorf("class levels: %w", err)
	}
	type place struct {
		level  string
		period *int32
	}
	places := map[int64]place{}
	var (
		id     int64
		name   string
		period *int32
	)
	if _, err := pgx.ForEachRow(rows, []any{&id, &name, &period}, func() error {
		places[id] = place{level: name, period: period}
		return nil
	}); err != nil {
		return nil, fmt.Errorf("class levels: %w", err)
	}
	out := make([]Session, len(sessions))
	for i, x := range sessions {
		x.Level, x.Period = places[x.ID].level, places[x.ID].period
		out[i] = x
	}
	return out, nil
}

func (s *PostgresStore) Session(ctx context.Context, v Viewer, sessionID int64) (Session, error) {
	r, err := s.q.GetVisibleLiveSession(ctx, dbgen.GetVisibleLiveSessionParams{
		ID: sessionID, LeaderSchools: v.Leaders, ViewerID: v.UserID, TeacherSchools: v.Teachers, LearnerIds: v.Learners,
	})
	if errors.Is(err, pgx.ErrNoRows) {
		return Session{}, ErrNotFound
	}
	if err != nil {
		return Session{}, fmt.Errorf("get session: %w", err)
	}
	sess := toSession(r)
	sess = linkFor(v, sess)
	out, err := s.withLevels(ctx, []Session{sess})
	if err != nil {
		return Session{}, err
	}
	return out[0], nil
}

// MeetingLink is a session's room link, read only to issue it to someone joining.
func (s *PostgresStore) MeetingLink(ctx context.Context, sessionID int64) (string, error) {
	link, err := s.q.LiveSessionMeetingLink(ctx, sessionID)
	if err != nil {
		return "", fmt.Errorf("meeting link: %w", err)
	}
	return link, nil
}

// RecordJoin keeps when a learner first came into the session's room; the post-class register reads it.
func (s *PostgresStore) RecordJoin(ctx context.Context, sessionID, studentID int64) error {
	if _, err := s.pool.Exec(ctx, `INSERT INTO live_class_register (session_id, student_id, joined_at) VALUES ($1, $2, now())
		ON CONFLICT (session_id, student_id) DO UPDATE SET joined_at = COALESCE(live_class_register.joined_at, EXCLUDED.joined_at)`,
		sessionID, studentID); err != nil {
		return fmt.Errorf("record learner %d joining live class %d: %w", studentID, sessionID, err)
	}
	return nil
}

func (s *PostgresStore) Lesson(ctx context.Context, v Viewer, lessonID int64) (LessonRef, error) {
	r, err := s.q.GetVisibleLesson(ctx, dbgen.GetVisibleLessonParams{
		ID: lessonID, LeaderSchools: v.Leaders, ViewerID: v.UserID, TeacherSchools: v.Teachers, LearnerIds: v.Learners,
	})
	if errors.Is(err, pgx.ErrNoRows) {
		return LessonRef{}, ErrNotFound
	}
	if err != nil {
		return LessonRef{}, fmt.Errorf("get lesson: %w", err)
	}
	return LessonRef{ID: r.ID, School: r.InstitutionID, Teacher: r.TeacherID, Class: r.ParentClassID, ScheduledAt: r.ScheduledAt.Time}, nil
}

// CreateSession adds the session and reserves its time for the teacher and
// the class in one transaction, so a clash leaves nothing behind.
func (s *PostgresStore) CreateSession(ctx context.Context, lesson LessonRef, d Draft) (int64, error) {
	var newID int64
	err := pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		var err error
		newID, err = s.addSession(ctx, tx, lesson, d)
		return err
	})
	return newID, err
}

func (s *PostgresStore) addSession(ctx context.Context, tx pgx.Tx, lesson LessonRef, d Draft) (int64, error) {
	q := s.q.WithTx(tx)
	id, err := q.CreateLiveSession(ctx, dbgen.CreateLiveSessionParams{
		MeetingLink: d.MeetingLink, Provider: d.Provider, ScheduledStart: stamp(d.ScheduledStart),
		DurationMinutes: d.DurationMinutes, Capacity: d.Capacity, LessonID: lesson.ID,
	})
	if errors.Is(err, pgx.ErrNoRows) {
		return 0, ErrDuplicate
	}
	if err != nil {
		return 0, fmt.Errorf("create session: %w", err)
	}
	if err := reserve(ctx, q, id, lesson.Teacher, lesson.Class, d); err != nil {
		return 0, err
	}
	return id, tellLearners(ctx, tx, lesson.ID, d.ScheduledStart)
}

// eastAfrica is the clock the app's teachers set class times by.
var eastAfrica = time.FixedZone("EAT", 3*60*60)

// tellLearners gives each learner in the lesson's class a notice of the new live class (audit D-26), when they can
// see the lesson: nobody is told about a draft.
func tellLearners(ctx context.Context, tx pgx.Tx, lesson int64, start *time.Time) error {
	when := ""
	if start != nil {
		when = " for " + start.In(eastAfrica).Format("Mon 2 Jan, 3:04 PM")
	}
	_, err := tx.Exec(ctx, `INSERT INTO inbox_notifications (user_id, kind, title, body, link)
		SELECT DISTINCT e.student_id, 'live_class', 'New live class: ' || l.title, u.full_name || ' scheduled it' || $2::text || '.', '/learn/live'
		FROM lessons_lesson l
		JOIN classes_class c ON c.id = l.parent_class_id
		JOIN accounts_user u ON u.id = c.teacher_id
		JOIN classes_classenrollment e ON e.enrolled_class_id = c.id AND e.status = 'active'
		WHERE l.id = $1 AND l.access_mode <> 'draft'`, lesson, when)
	if err != nil {
		return fmt.Errorf("tell the learners: %w", err)
	}
	return nil
}

// UpdateSession saves the change, moves or frees the reserved time and tells the class of a new time or a cancellation.
func (s *PostgresStore) UpdateSession(ctx context.Context, sess Session, d Draft) error {
	moved := !sameTime(d.ScheduledStart, sess.ScheduledStart)
	if d.Status == "scheduled" && d.ScheduledStart != nil && time.Now().Before(*d.ScheduledStart) && (moved || d.DurationMinutes != sess.DurationMinutes) {
		if err := s.freeTime(ctx, LessonRef{ID: sess.Lesson, School: sess.school, Teacher: sess.teacher, Class: sess.class}, sess.ID, d); err != nil {
			return err
		}
	}
	return pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		q := s.q.WithTx(tx)
		err := q.UpdateLiveSession(ctx, dbgen.UpdateLiveSessionParams{
			ID: sess.ID, MeetingLink: d.MeetingLink, ReplayUrl: text(d.ReplayURL), Provider: d.Provider,
			ScheduledStart: stamp(d.ScheduledStart), DurationMinutes: d.DurationMinutes, Capacity: d.Capacity,
			Status: d.Status, ArtifactSyncStatus: d.SyncStatus,
		})
		if err != nil {
			return fmt.Errorf("update session: %w", err)
		}
		if err := forgetArrival(ctx, tx, sess.ID); err != nil {
			return err
		}
		if moved && d.ScheduledStart != nil {
			if _, err := tx.Exec(ctx, `UPDATE lessons_lesson SET scheduled_at = $2 WHERE id = $1`, sess.Lesson, *d.ScheduledStart); err != nil {
				return fmt.Errorf("move the lesson: %w", err)
			}
		}
		if d.Status == "scheduled" && sess.Status == "cancelled" {
			if err := showLesson(ctx, tx, sess.Lesson); err != nil {
				return err
			}
		}
		if err := tellChange(ctx, tx, sess, d); err != nil {
			return err
		}
		if d.Status == "cancelled" && sess.Status != "cancelled" {
			if err := hideEmptyLesson(ctx, tx, sess.Lesson); err != nil {
				return err
			}
		}
		if sess.EndedAt != nil && sameTime(d.ScheduledStart, sess.ScheduledStart) {
			return nil // The class is over: its time was freed when it ended.
		}
		return reserve(ctx, q, sess.ID, sess.teacher, sess.class, d)
	})
}

// reserve holds the session's time while it is scheduled, and frees it once
// it is cancelled, completed or has no start time.
func reserve(ctx context.Context, q *dbgen.Queries, sessionID, teacher, class int64, d Draft) error {
	id := pgtype.Int8{Int64: sessionID, Valid: true}
	if d.Status != "scheduled" || d.ScheduledStart == nil {
		if err := q.ReleaseLiveSlot(ctx, id); err != nil {
			return fmt.Errorf("free time: %w", err)
		}
		return nil
	}
	err := q.ReserveLiveSlot(ctx, dbgen.ReserveLiveSlotParams{
		SessionID: id, TeacherID: teacher, CohortID: pgtype.Int8{Int64: class, Valid: true},
		StartsAt: stamp(d.ScheduledStart), Minutes: d.DurationMinutes, Status: "confirmed",
	})
	var pgErr interface{ SQLState() string }
	if errors.As(err, &pgErr) && pgErr.SQLState() == exclusionViolation {
		return ErrClash
	}
	if err != nil {
		return fmt.Errorf("reserve time: %w", err)
	}
	return nil
}

// exclusionViolation is raised by live_reservations' no-overlap constraints.
const exclusionViolation = "23P01"

// ---- reminders ------------------------------------------------------------------

func (s *PostgresStore) Reminders(ctx context.Context, sessionID int64) ([]Reminder, error) {
	rows, err := s.q.ListSessionReminders(ctx, sessionID)
	if err != nil {
		return nil, fmt.Errorf("list reminders: %w", err)
	}
	out := make([]Reminder, 0, len(rows))
	for _, r := range rows {
		out = append(out, toReminder(r))
	}
	return out, nil
}

func (s *PostgresStore) CreateReminder(ctx context.Context, sessionID int64, at time.Time) (Reminder, error) {
	r, err := s.q.CreateSessionReminder(ctx, dbgen.CreateSessionReminderParams{SendAt: stamp(&at), SessionID: sessionID})
	if err != nil {
		return Reminder{}, fmt.Errorf("create reminder: %w", err)
	}
	return toReminder(r), nil
}

func (s *PostgresStore) Reminder(ctx context.Context, reminderID int64) (Reminder, error) {
	r, err := s.q.GetSessionReminder(ctx, reminderID)
	if errors.Is(err, pgx.ErrNoRows) {
		return Reminder{}, ErrNotFound
	}
	if err != nil {
		return Reminder{}, fmt.Errorf("get reminder: %w", err)
	}
	return toReminder(r), nil
}

func (s *PostgresStore) DeleteReminder(ctx context.Context, reminderID int64) error {
	if err := s.q.DeleteSessionReminder(ctx, reminderID); err != nil {
		return fmt.Errorf("delete reminder: %w", err)
	}
	return nil
}

// ---- recovery -------------------------------------------------------------------

func (s *PostgresStore) Recoveries(ctx context.Context, sess Session, everyone bool, learners []int64) ([]Recovery, error) {
	rows, err := s.q.ListRecoveries(ctx, dbgen.ListRecoveriesParams{SessionID: sess.ID, AllStudents: everyone, LearnerIds: learners})
	if err != nil {
		return nil, fmt.Errorf("list recoveries: %w", err)
	}
	out := make([]Recovery, 0, len(rows))
	for _, r := range rows {
		out = append(out, toRecovery(dbgen.GetRecoveryRow(r), sess))
	}
	return s.withTasks(ctx, out)
}

// maxRecoveries caps how much catch-up work one answer carries, the newest classes first.
const maxRecoveries = 200

// AllRecoveries is the catch-up work of every session the viewer may see: that of the classes they run, and that of the
// learners they are or are linked to, while the learner is still in the class.
func (s *PostgresStore) AllRecoveries(ctx context.Context, v Viewer) ([]Recovery, error) {
	rows, err := s.pool.Query(ctx, `SELECT r.id, r.session_id, r.student_id, p.full_name,
		  COALESCE(NULLIF(isub.custom_name, ''), cs.name, 'General')::text, l.title, u.full_name, s.scheduled_start,
		  r.summary, COALESCE(r.recording_url, s.replay_url), r.recovery_status, r.submitted_at, r.created_at
		FROM live_sessions_missedsessionrecovery r
		JOIN accounts_user p ON p.id = r.student_id
		JOIN live_sessions_livesession s ON s.id = r.session_id
		JOIN lessons_lesson l ON l.id = s.lesson_id
		JOIN classes_class c ON c.id = l.parent_class_id
		JOIN accounts_user u ON u.id = c.teacher_id
		LEFT JOIN institutions_institutionsubject isub ON isub.id = c.institution_subject_id
		LEFT JOIN curriculum_subject cs ON cs.id = isub.subject_id
		WHERE c.institution_id = ANY($1::bigint[])
		   OR (c.teacher_id = $2 AND c.institution_id = ANY($3::bigint[]))
		   OR (r.student_id = ANY($4::bigint[]) AND l.access_mode <> 'draft' AND EXISTS (SELECT 1 FROM classes_classenrollment e
		         WHERE e.enrolled_class_id = c.id AND e.status = 'active' AND e.student_id = r.student_id))
		ORDER BY s.scheduled_start DESC NULLS LAST, p.full_name, r.id LIMIT $5`, v.Leaders, v.UserID, v.Teachers, v.Learners, maxRecoveries)
	if err != nil {
		return nil, fmt.Errorf("list every recovery: %w", err)
	}
	out, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (Recovery, error) {
		var r Recovery
		err := row.Scan(&r.ID, &r.Session, &r.Student, &r.StudentName, &r.Subject, &r.Topic, &r.HostName, &r.SessionDate,
			&r.Summary, &r.RecordingURL, &r.RecoveryStatus, &r.SubmittedAt, &r.CreatedAt)
		return r, err
	})
	if err != nil {
		return nil, fmt.Errorf("read every recovery: %w", err)
	}
	return s.withTasks(ctx, out)
}

// Attended says whether a session has been held, and whether the learner came to at least three quarters of it, as the
// teacher's register counts a full class. The latest mark decides; with none, the room they opened does. A mark that
// kept no minutes is taken at its word.
func (s *PostgresStore) Attended(ctx context.Context, sessionID, studentID int64, now time.Time) (held, came bool, err error) {
	err = s.pool.QueryRow(ctx, `
		WITH s AS (
		  SELECT x.id, x.lesson_id, x.scheduled_start AS starts,
		         COALESCE(x.ended_at, x.scheduled_start + make_interval(mins => x.duration_minutes)) AS ends
		  FROM live_sessions_livesession x WHERE x.id = $1 AND x.status <> 'cancelled'
		)
		SELECT s.ends <= $3, COALESCE(
		  (SELECT a.status IN ('present', 'late') AND r.status IS DISTINCT FROM 'partial'
		            AND (a.duration_minutes = 0 OR a.duration_minutes * 60 >= 0.75 * extract(epoch FROM s.ends - s.starts))
		   FROM lessons_lessonattendance a WHERE a.lesson_id = s.lesson_id AND a.student_id = $2 ORDER BY a.id DESC LIMIT 1),
		  r.joined_at IS NOT NULL AND extract(epoch FROM LEAST(COALESCE(r.left_at, s.ends), s.ends) - GREATEST(r.joined_at, s.starts)) >= 0.75 * extract(epoch FROM s.ends - s.starts),
		  false)
		FROM s LEFT JOIN live_class_register r ON r.session_id = s.id AND r.student_id = $2
		WHERE s.starts IS NOT NULL`, sessionID, studentID, now).Scan(&held, &came)
	if errors.Is(err, pgx.ErrNoRows) {
		return false, false, nil
	}
	if err != nil {
		return false, false, fmt.Errorf("learner %d's attendance of live class %d: %w", studentID, sessionID, err)
	}
	return held, came, nil
}

// Recovery returns a recovery and the id of its session.
func (s *PostgresStore) Recovery(ctx context.Context, recoveryID int64) (Recovery, error) {
	r, err := s.q.GetRecovery(ctx, recoveryID)
	if errors.Is(err, pgx.ErrNoRows) {
		return Recovery{}, ErrNotFound
	}
	if err != nil {
		return Recovery{}, fmt.Errorf("get recovery: %w", err)
	}
	return toRecovery(r, Session{ID: r.SessionID}), nil
}

func (s *PostgresStore) Enrolled(ctx context.Context, classID, studentID int64) (bool, error) {
	ok, err := s.q.ActivelyEnrolled(ctx, dbgen.ActivelyEnrolledParams{EnrolledClassID: classID, StudentID: studentID})
	if err != nil {
		return false, fmt.Errorf("check enrolment: %w", err)
	}
	return ok, nil
}

func (s *PostgresStore) CreateRecovery(ctx context.Context, sess Session, studentID int64, summary string, recording *string) (Recovery, error) {
	newID, err := s.q.CreateRecovery(ctx, dbgen.CreateRecoveryParams{
		Summary: summary, RecordingUrl: text(recording), SessionID: sess.ID, StudentID: studentID,
	})
	if errors.Is(err, pgx.ErrNoRows) {
		return Recovery{}, ErrDuplicate
	}
	if err != nil {
		return Recovery{}, fmt.Errorf("create recovery: %w", err)
	}
	return s.fullRecovery(ctx, newID, sess)
}

func (s *PostgresStore) UpdateRecovery(ctx context.Context, rec Recovery, sess Session) (Recovery, error) {
	err := s.q.UpdateRecovery(ctx, dbgen.UpdateRecoveryParams{
		ID: rec.ID, Summary: rec.Summary, RecordingUrl: text(rec.RecordingURL), RecoveryStatus: rec.RecoveryStatus,
	})
	if err != nil {
		return Recovery{}, fmt.Errorf("update recovery: %w", err)
	}
	return s.fullRecovery(ctx, rec.ID, sess)
}

func (s *PostgresStore) fullRecovery(ctx context.Context, recoveryID int64, sess Session) (Recovery, error) {
	r, err := s.q.GetRecovery(ctx, recoveryID)
	if err != nil {
		return Recovery{}, fmt.Errorf("reload recovery: %w", err)
	}
	out, err := s.withTasks(ctx, []Recovery{toRecovery(r, sess)})
	if err != nil {
		return Recovery{}, err
	}
	return out[0], nil
}

func (s *PostgresStore) withTasks(ctx context.Context, recs []Recovery) ([]Recovery, error) {
	ids := make([]int64, 0, len(recs))
	for _, r := range recs {
		ids = append(ids, r.ID)
	}
	rows, err := s.q.RecoveryAssignments(ctx, ids)
	if err != nil {
		return nil, fmt.Errorf("load recovery tasks: %w", err)
	}
	byRecovery := map[int64][]RecoveryTask{}
	for _, t := range rows {
		byRecovery[t.RecoveryID] = append(byRecovery[t.RecoveryID], RecoveryTask{ID: t.ID, Title: t.Title, FileType: t.FileType, FileURL: str(t.FileUrl)})
	}
	out := make([]Recovery, 0, len(recs))
	for _, r := range recs {
		r.Assignments = byRecovery[r.ID]
		if r.Assignments == nil {
			r.Assignments = []RecoveryTask{}
		}
		out = append(out, r)
	}
	return out, nil
}

// ---- conversions ------------------------------------------------------------------

func toSession(r dbgen.GetVisibleLiveSessionRow) Session {
	subject := r.SubjectName
	if subject == "" {
		subject = "General"
	}
	start := optTime(r.ScheduledStart)
	own := str(r.ReplayUrl)
	replay := own
	over := r.Status == "completed" || r.EndedAt.Valid ||
		(r.Status != "cancelled" && start != nil && time.Now().After(start.Add(time.Duration(r.DurationMinutes)*time.Minute)))
	var recorded *int64
	if over && r.RecordingUrl != "" {
		recorded = &r.LessonID
		if replay == nil {
			replay = &r.RecordingUrl
		}
	}
	return Session{
		ID: r.ID, MeetingLink: r.MeetingLink, ReplayURL: replay, ownReplay: own, Provider: r.Provider,
		ProviderEventID: str(r.ProviderEventID), ScheduledStart: start, DurationMinutes: r.DurationMinutes,
		Capacity: r.Capacity, EnrolledCount: r.EnrolledCount, Status: r.Status, ArtifactSyncStatus: r.ArtifactSyncStatus,
		EndedAt: optTime(r.EndedAt), Lesson: r.LessonID, RecordedLesson: recorded, Title: r.Title, ShortTitle: r.ShortTitle, HostName: r.HostName, Subject: subject,
		ScheduledStartAlt: start, DurationAlt: r.DurationMinutes, EnrolledAlt: r.EnrolledCount,
		school: r.InstitutionID, teacher: r.TeacherID, class: r.ParentClassID,
	}
}

func toReminder(r dbgen.LiveSessionsSessionreminder) Reminder {
	return Reminder{ID: r.ID, SendAt: r.SendAt.Time, Status: r.Status, Session: r.SessionID}
}

func toRecovery(r dbgen.GetRecoveryRow, sess Session) Recovery {
	return Recovery{
		ID: r.ID, Session: r.SessionID, Student: r.StudentID, StudentName: r.StudentName,
		Subject: sess.Subject, Topic: sess.Title, HostName: sess.HostName, SessionDate: sess.ScheduledStart,
		Summary: r.Summary, RecordingURL: str(r.RecordingUrl), RecoveryStatus: r.RecoveryStatus,
		SubmittedAt: optTime(r.SubmittedAt), CreatedAt: r.CreatedAt.Time, Assignments: []RecoveryTask{},
	}
}

func stamp(t *time.Time) pgtype.Timestamptz {
	if t == nil {
		return pgtype.Timestamptz{}
	}
	return pgtype.Timestamptz{Time: *t, Valid: true}
}

func text(s *string) pgtype.Text {
	if s == nil {
		return pgtype.Text{}
	}
	return pgtype.Text{String: *s, Valid: true}
}

func str(t pgtype.Text) *string {
	if !t.Valid {
		return nil
	}
	return &t.String
}

func optTime(t pgtype.Timestamptz) *time.Time {
	if !t.Valid {
		return nil
	}
	return &t.Time
}
