package main

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"path"
	"strconv"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
)

// The post-class register sample (teacher.attendanceRegister, /teach/attendance) becomes one of the
// design teacher's classes that met on the sample's day: its learners' joins, leaves and engagement as
// the room recorded them, the statuses the teacher set by hand with their reasons, the recording with
// its chapters, and each learner's lesson attendance. The sample counts more learners than it lists;
// the rest are made up to its tiles.

const registerPictureDir = "register/"

type sampleKpi struct {
	ID    string `json:"id"`
	Value string `json:"value"`
}

type sampleRegister struct {
	Course      string      `json:"course"`
	Topic       string      `json:"topic"`
	CourseThumb *assetRef   `json:"courseThumb"`
	VideoThumb  *assetRef   `json:"videoThumb"`
	DateLabel   string      `json:"dateLabel"`
	TimeLabel   string      `json:"timeLabel"`
	Kpis        []sampleKpi `json:"kpis"`
	Students    []struct {
		Name          string    `json:"name"`
		Cohort        string    `json:"cohort"`
		Photo         *assetRef `json:"photo"`
		Status        string    `json:"status"`
		EngagementPct *int      `json:"engagementPct"`
		JoinTime      string    `json:"joinTime"`
		LeaveTime     string    `json:"leaveTime"`
		ReasonCode    string    `json:"reasonCode"`
		OverrideNotes string    `json:"overrideNotes"`
	} `json:"students"`
	Chapters []struct {
		Timestamp string `json:"timestamp"`
		Title     string `json:"title"`
		Duration  string `json:"duration"`
	} `json:"chapters"`
}

type registerLearner struct {
	name, photo   string
	status        string
	joined, left  *time.Time
	engagement    *int
	reason, notes string
	setByTeacher  bool
}

type registerChapter struct {
	startsAt int
	title    string
}

type registerSeed struct {
	course, topic, cohort string
	start                 time.Time
	minutes               int
	coverKey, posterKey   string
	assets                map[string]string
	recordingSeconds      int
	chapters              []registerChapter
	learners              []registerLearner
}

var registerStatuses = map[string]string{
	"Present Engaged": "present_engaged", "Present Passive": "present_passive", "Partial": "partial",
	"Late": "late", "Absent": "absent", "Excused": "excused",
}

// registerOrder is the order the made-up learners are added in.
var registerOrder = []string{"present_engaged", "present_passive", "partial", "late", "absent", "excused"}

// registerExtraNames are the learners the sample counts but doesn't list.
var registerExtraNames = []string{
	"Brian S.", "Patience A.", "Joseph M.", "Ruth N.", "Moses K.", "Faith O.", "Samuel W.", "Joan B.",
	"Ivan L.", "Doreen T.", "Collins E.", "Agnes P.", "Henry J.", "Lydia C.", "Ronald F.", "Winnie G.",
	"Edgar H.", "Prossy D.", "Allan V.", "Gloria Z.", "Kenneth Y.", "Hellen U.",
}

func registerFromExport(raw json.RawMessage) (registerSeed, error) {
	var s sampleRegister
	if err := json.Unmarshal(raw, &s); err != nil {
		return registerSeed{}, fmt.Errorf("read the sample register: %w", err)
	}
	if len(s.Students) == 0 || len(s.Chapters) == 0 {
		return registerSeed{}, errors.New("the sample register has no learners or chapters")
	}
	start, end, err := registerTimes(s.DateLabel, s.TimeLabel)
	if err != nil {
		return registerSeed{}, err
	}
	out := registerSeed{
		course: strings.TrimSpace(s.Course), topic: oneLine(s.Topic), cohort: strings.TrimSpace(s.Students[0].Cohort),
		start: start, minutes: int(end.Sub(start).Minutes()), assets: map[string]string{},
	}
	out.coverKey = out.picture(s.CourseThumb)
	out.posterKey = out.picture(s.VideoThumb)
	for _, c := range s.Chapters {
		at, err := clockSeconds(c.Timestamp)
		if err != nil {
			return registerSeed{}, err
		}
		long, err := clockSeconds(c.Duration)
		if err != nil {
			return registerSeed{}, err
		}
		out.chapters = append(out.chapters, registerChapter{startsAt: at, title: oneLine(c.Title)})
		out.recordingSeconds = max(out.recordingSeconds, at+long)
	}
	for _, st := range s.Students {
		status, ok := registerStatuses[st.Status]
		if !ok {
			return registerSeed{}, fmt.Errorf("the sample status %q", st.Status)
		}
		l := registerLearner{name: strings.TrimSpace(st.Name), status: status, engagement: st.EngagementPct,
			reason: st.ReasonCode, notes: st.OverrideNotes}
		if st.Photo != nil {
			l.photo = st.Photo.Path
		}
		if l.joined, err = registerClock(start, st.JoinTime); err != nil {
			return registerSeed{}, err
		}
		if l.left, err = registerClock(start, st.LeaveTime); err != nil {
			return registerSeed{}, err
		}
		// Only an excused learner, or one the teacher gave a reason for, was set by hand: the room's
		// record gives everyone else their status.
		l.setByTeacher = status == "excused" || l.reason != ""
		out.learners = append(out.learners, l)
	}
	extra, err := registerToMakeUp(s.Kpis, out.learners)
	if err != nil {
		return registerSeed{}, err
	}
	if len(extra) > len(registerExtraNames) {
		return registerSeed{}, fmt.Errorf("the sample counts %d learners it doesn't list; there are names for %d", len(extra), len(registerExtraNames))
	}
	for i, status := range extra {
		out.learners = append(out.learners, madeUpLearner(registerExtraNames[i], status, i, start, end))
	}
	return out, nil
}

func (r *registerSeed) picture(ref *assetRef) string {
	if ref == nil || strings.TrimSpace(ref.Path) == "" {
		return ""
	}
	key := registerPictureDir + strings.ToLower(path.Base(ref.Path))
	r.assets[key] = ref.Path
	return key
}

// registerClock is a sample clock time ("09:59") on the class's day, or nil for "—".
func registerClock(start time.Time, clock string) (*time.Time, error) {
	clock = strings.TrimSpace(clock)
	if clock == "" || clock == "—" {
		return nil, nil
	}
	t, err := time.ParseInLocation("2006-01-02 15:04", start.In(eat).Format("2006-01-02")+" "+clock, eat)
	if err != nil {
		return nil, fmt.Errorf("the sample time %q: %w", clock, err)
	}
	return &t, nil
}

// registerToMakeUp is the status of each learner the sample's tiles count but its list leaves out.
// Present counts the engaged, the passive and the partial.
func registerToMakeUp(kpis []sampleKpi, listed []registerLearner) ([]string, error) {
	tile := map[string]int{}
	for _, k := range kpis {
		n, err := strconv.Atoi(strings.TrimSpace(k.Value))
		if err != nil {
			return nil, fmt.Errorf("the sample tile %s %q: %w", k.ID, k.Value, err)
		}
		tile[k.ID] = n
	}
	want := map[string]int{
		"present_engaged": tile["engaged"], "present_passive": tile["present"] - tile["engaged"] - tile["partial"],
		"partial": tile["partial"], "late": tile["late"], "absent": tile["absent"], "excused": tile["excused"],
	}
	sum := 0
	for _, n := range want {
		sum += n
	}
	if sum != tile["total"] {
		return nil, fmt.Errorf("the sample's tiles add up to %d learners, not its total of %d", sum, tile["total"])
	}
	for _, l := range listed {
		want[l.status]--
	}
	var out []string
	for _, status := range registerOrder {
		if want[status] < 0 {
			return nil, fmt.Errorf("the sample lists more %s learners than its tiles count", status)
		}
		for range want[status] {
			out = append(out, status)
		}
	}
	return out, nil
}

// madeUpLearner is a learner whose times and engagement give them the status the tiles need.
func madeUpLearner(name, status string, i int, start, end time.Time) registerLearner {
	l := registerLearner{name: name, status: status}
	minute := func(m int) *time.Time { t := start.Add(time.Duration(m) * time.Minute); return &t }
	pct := func(n int) *int { return &n }
	switch status {
	case "present_engaged":
		l.joined, l.left, l.engagement = minute(i%4-2), &end, pct(72+(i*7)%24)
	case "present_passive":
		l.joined, l.left, l.engagement = minute(0), &end, pct(45+(i*5)%20)
	case "partial":
		l.joined, l.left, l.engagement = minute(20+i%5), &end, pct(25+(i*3)%15)
	case "late":
		l.joined, l.left, l.engagement = minute(7+i%3), &end, pct(55+i%10)
	case "excused":
		l.setByTeacher = true
	}
	return l
}

// registerTimes reads "Thu, 29 Oct 2026" and "10:00 AM – 11:00 AM" as East Africa Time.
func registerTimes(date, clock string) (time.Time, time.Time, error) {
	from, to, ok := strings.Cut(clock, "–")
	if !ok {
		return time.Time{}, time.Time{}, fmt.Errorf("the sample class time %q", clock)
	}
	parse := func(c string) (time.Time, error) {
		return time.ParseInLocation("Mon, 2 Jan 2006 3:04 PM", strings.TrimSpace(date)+" "+strings.TrimSpace(c), eat)
	}
	start, err := parse(from)
	if err != nil {
		return start, start, fmt.Errorf("the sample class start: %w", err)
	}
	end, err := parse(to)
	if err != nil {
		return start, end, fmt.Errorf("the sample class end: %w", err)
	}
	if !end.After(start) {
		return start, end, fmt.Errorf("the sample class ends (%q) before it starts", clock)
	}
	return start.UTC(), end.UTC(), nil
}

func oneLine(s string) string { return strings.Join(strings.Fields(s), " ") }

// seedClassRegister stores the sample register as the design teacher's class and returns how many
// learners are on it.
func (s *seeder) seedClassRegister(pages pagesExport, appRoot, teacherEmail, passwordHash string) (int, error) {
	var teacher struct {
		AttendanceRegister json.RawMessage `json:"attendanceRegister"`
	}
	if err := json.Unmarshal(pages.Pages["teacher"], &teacher); err != nil || len(teacher.AttendanceRegister) == 0 {
		return 0, fmt.Errorf("the export has no sample register: %v", err)
	}
	r, err := registerFromExport(teacher.AttendanceRegister)
	if err != nil {
		return 0, err
	}
	level, err := s.level("S3")
	if err != nil {
		return 0, err
	}
	subject := s.subject("Mathematics")
	if subject == 0 {
		return 0, errors.New("the curriculum has no Mathematics")
	}
	var ids []int64
	err = pgx.BeginFunc(s.ctx, s.pool, func(tx pgx.Tx) error {
		if err := storeSiteAssets(s.ctx, tx, appRoot, r.assets); err != nil {
			return err
		}
		ids, err = storeRegister(s.ctx, tx, r, teacherEmail, passwordHash, level, subject)
		return err
	})
	if err != nil {
		return 0, err
	}
	blobs := mediaBlobs()
	for i, l := range r.learners {
		if l.photo == "" {
			continue
		}
		file, err := assetFile(appRoot, l.photo)
		if err != nil {
			return 0, err
		}
		if err := s.profilePhoto(blobs, ids[i], file); err != nil {
			return 0, fmt.Errorf("%s's photo: %w", l.name, err)
		}
	}
	if err := s.registerVideo(teacherEmail, ids); err != nil {
		return 0, fmt.Errorf("the questions in the recording: %w", err)
	}
	return len(ids), nil
}

func storeRegister(ctx context.Context, tx pgx.Tx, r registerSeed, teacherEmail, passwordHash string, level, subject int64) ([]int64, error) {
	var teacher, school int64
	if err := tx.QueryRow(ctx, `SELECT u.id, m.institution_id FROM accounts_user u
		JOIN institutions_institutionmembership m ON m.user_id = u.id AND m.status = 'active'
		WHERE u.email = $1 ORDER BY m.institution_id LIMIT 1`, teacherEmail).Scan(&teacher, &school); err != nil {
		return nil, fmt.Errorf("find the design teacher's school: %w", err)
	}
	class, err := registerClass(ctx, tx, r, teacher, school, level, subject)
	if err != nil {
		return nil, err
	}
	session, lesson, err := registerSession(ctx, tx, r, class)
	if err != nil {
		return nil, err
	}
	if err := registerRecording(ctx, tx, r, lesson); err != nil {
		return nil, err
	}
	// The register, its history and the lesson's attendance are the sample's every time it is seeded.
	for _, q := range []string{
		`DELETE FROM live_class_register WHERE session_id = $1`,
		`DELETE FROM live_class_register_changes WHERE session_id = $1`,
	} {
		if _, err := tx.Exec(ctx, q, session); err != nil {
			return nil, fmt.Errorf("clear the register: %w", err)
		}
	}
	if _, err := tx.Exec(ctx, `DELETE FROM lessons_lessonattendance WHERE lesson_id = $1`, lesson); err != nil {
		return nil, fmt.Errorf("clear the lesson's attendance: %w", err)
	}
	ids := make([]int64, len(r.learners))
	for i, l := range r.learners {
		if ids[i], err = registerLearnerID(ctx, tx, l.name, passwordHash); err != nil {
			return nil, err
		}
		// Enrolled in the sample's order, a day apart, so the register lists them as the sample does.
		if _, err := tx.Exec(ctx, `INSERT INTO classes_classenrollment (status, enrolled_at, enrolled_class_id, student_id)
			VALUES ('active', $1, $2, $3) ON CONFLICT (enrolled_class_id, student_id) DO UPDATE SET enrolled_at = EXCLUDED.enrolled_at, status = 'active'`,
			r.start.AddDate(0, 0, i-90), class, ids[i]); err != nil {
			return nil, fmt.Errorf("enrol %s: %w", l.name, err)
		}
		if err := storeRegisterRow(ctx, tx, r, session, lesson, teacher, ids[i], l); err != nil {
			return nil, err
		}
	}
	return ids, nil
}

func storeRegisterRow(ctx context.Context, tx pgx.Tx, r registerSeed, session, lesson, teacher, student int64, l registerLearner) error {
	end := r.start.Add(time.Duration(r.minutes) * time.Minute)
	setAt := end.Add(15 * time.Minute)
	var status, setBy, at any
	if l.setByTeacher {
		status, setBy, at = l.status, teacher, setAt
	}
	if l.joined != nil || l.setByTeacher {
		if _, err := tx.Exec(ctx, `INSERT INTO live_class_register (session_id, student_id, joined_at, left_at, engagement_pct,
			  status, reason_code, notes, set_by, set_at) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
			session, student, l.joined, l.left, l.engagement, status, l.reason, l.notes, setBy, at); err != nil {
			return fmt.Errorf("%s on the register: %w", l.name, err)
		}
	}
	if l.setByTeacher {
		from := "absent"
		if l.joined != nil {
			from = l.status
		}
		if _, err := tx.Exec(ctx, `INSERT INTO live_class_register_changes (session_id, student_id, from_status, to_status,
			  reason_code, notes, changed_by, changed_at) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
			session, student, from, l.status, l.reason, l.notes, teacher, setAt); err != nil {
			return fmt.Errorf("%s's change: %w", l.name, err)
		}
	}
	if _, err := tx.Exec(ctx, `INSERT INTO lessons_lessonattendance (status, duration_minutes, recorded_at, lesson_id, student_id)
		VALUES ($1, $2, $3, $4, $5)`, lessonAttendance(l.status), minutesIn(l.joined, l.left), end, lesson, student); err != nil {
		return fmt.Errorf("%s's lesson attendance: %w", l.name, err)
	}
	return nil
}

// registerClass is the teacher's class the register is for, with its subject and its cover.
func registerClass(ctx context.Context, tx pgx.Tx, r registerSeed, teacher, school, level, subject int64) (int64, error) {
	var class int64
	err := tx.QueryRow(ctx, `SELECT id FROM classes_class WHERE teacher_id = $1 AND institution_id = $2 AND title = $3 ORDER BY id LIMIT 1`,
		teacher, school, r.cohort).Scan(&class)
	if errors.Is(err, pgx.ErrNoRows) {
		err = tx.QueryRow(ctx, `INSERT INTO classes_class (title, visibility, is_published, created_at, class_level_id, institution_id, teacher_id)
			VALUES ($1, 'institution', true, $2, $3, $4, $5) RETURNING id`, r.cohort, r.start.AddDate(0, -3, 0), level, school, teacher).Scan(&class)
	}
	if err != nil {
		return 0, fmt.Errorf("the class %s: %w", r.cohort, err)
	}
	// The school's own Mathematics: an S3 class in it is the sample's course, O-Level Mathematics.
	var offered int64
	if err := tx.QueryRow(ctx, `INSERT INTO institutions_institutionsubject (is_offered, custom_name, institution_id, subject_id)
		VALUES (true, 'Mathematics', $1, $2)
		ON CONFLICT (institution_id, subject_id) DO UPDATE SET is_offered = true RETURNING id`, school, subject).Scan(&offered); err != nil {
		return 0, fmt.Errorf("the school's Mathematics: %w", err)
	}
	if _, err := tx.Exec(ctx, `UPDATE classes_class SET institution_subject_id = $1 WHERE id = $2`, offered, class); err != nil {
		return 0, fmt.Errorf("the class's subject: %w", err)
	}
	if r.coverKey != "" {
		if _, err := tx.Exec(ctx, `INSERT INTO class_covers (class_id, image_key) VALUES ($1, $2)
			ON CONFLICT (class_id) DO UPDATE SET image_key = EXCLUDED.image_key`, class, r.coverKey); err != nil {
			return 0, fmt.Errorf("the class's cover: %w", err)
		}
	}
	return class, nil
}

// registerSession is the class's lesson on the sample's day and its live class, held and over.
// registerLinkPrefix marks the register's live class, which the teaching impact moves to be the latest.
const registerLinkPrefix = "https://meet.maple.test/register-"

func registerSession(ctx context.Context, tx pgx.Tx, r registerSeed, class int64) (int64, int64, error) {
	var lesson int64
	err := tx.QueryRow(ctx, `SELECT id FROM lessons_lesson WHERE parent_class_id = $1 AND title = $2 AND scheduled_at = $3`,
		class, r.topic, r.start).Scan(&lesson)
	if errors.Is(err, pgx.ErrNoRows) {
		err = tx.QueryRow(ctx, `INSERT INTO lessons_lesson (title, access_mode, scheduled_at, published_at, created_at, parent_class_id)
			VALUES ($1, 'published', $2, $3, $3, $4) RETURNING id`, r.topic, r.start, r.start.AddDate(0, 0, -7), class).Scan(&lesson)
	}
	if err != nil {
		return 0, 0, fmt.Errorf("the lesson %s: %w", r.topic, err)
	}
	var session int64
	if err := tx.QueryRow(ctx, `INSERT INTO live_sessions_livesession (meeting_link, provider, scheduled_start, duration_minutes, capacity,
		  enrolled_count, status, artifact_sync_status, lesson_id)
		VALUES ($1, $2, $3, $4, $5, $5, 'completed', 'none', $6)
		ON CONFLICT (lesson_id) DO UPDATE SET scheduled_start = EXCLUDED.scheduled_start, duration_minutes = EXCLUDED.duration_minutes,
		  enrolled_count = EXCLUDED.enrolled_count, capacity = EXCLUDED.capacity, status = 'completed'
		RETURNING id`, fmt.Sprintf("%s%d", registerLinkPrefix, lesson), liveProvider, r.start, r.minutes, len(r.learners), lesson).Scan(&session); err != nil {
		return 0, 0, fmt.Errorf("the live class: %w", err)
	}
	return session, lesson, nil
}

// registerRecording is the lesson's one recording, with the sample's picture and chapters.
func registerRecording(ctx context.Context, tx pgx.Tx, r registerSeed, lesson int64) error {
	if _, err := tx.Exec(ctx, `DELETE FROM lessons_lessonrecording WHERE lesson_id = $1`, lesson); err != nil {
		return fmt.Errorf("clear the recording: %w", err)
	}
	end := r.start.Add(time.Duration(r.minutes) * time.Minute)
	var rec int64
	if err := tx.QueryRow(ctx, `INSERT INTO lessons_lessonrecording (url, duration, created_at, lesson_id, poster_key, measured)
		VALUES ($1, $2, $3, $4, $5, true) RETURNING id`, fmt.Sprintf("%slesson-%d.mp4", sampleRecordings, lesson), r.recordingSeconds,
		end.Add(10*time.Minute), lesson, r.posterKey).Scan(&rec); err != nil {
		return fmt.Errorf("the recording: %w", err)
	}
	for _, c := range r.chapters {
		if _, err := tx.Exec(ctx, `INSERT INTO lessons_recording_chapters (recording_id, starts_at_seconds, title) VALUES ($1, $2, $3)`,
			rec, c.startsAt, c.title); err != nil {
			return fmt.Errorf("the chapter %s: %w", c.title, err)
		}
	}
	return nil
}

// registerLearnerID is the design learner of that name (the teacher's learners share the sample's
// names), made if there is none.
func registerLearnerID(ctx context.Context, tx pgx.Tx, name, passwordHash string) (int64, error) {
	var id int64
	err := tx.QueryRow(ctx, `SELECT id FROM accounts_user WHERE full_name = $1 AND role = 'student' AND email LIKE '%@' || $2
		ORDER BY (email LIKE 'learner.%') DESC, id LIMIT 1`, name, designEmailDomain).Scan(&id)
	if err == nil || !errors.Is(err, pgx.ErrNoRows) {
		return id, err
	}
	slug := strings.ToLower(strings.NewReplacer(" ", ".", "'", "").Replace(strings.TrimSuffix(name, ".")))
	if err := tx.QueryRow(ctx, `INSERT INTO accounts_user (password, is_superuser, email, full_name, country_code, role,
		  whatsapp_opt_in, is_active, is_staff, date_joined, email_verified, verified_at)
		VALUES ($1, false, $2, $3, 'UG', 'student', false, true, false, now(), true, now()) RETURNING id`,
		passwordHash, "register."+slug+"@"+designEmailDomain, name).Scan(&id); err != nil {
		return 0, fmt.Errorf("create the learner %s: %w", name, err)
	}
	if _, err := tx.Exec(ctx, `INSERT INTO accounts_studentprofile (user_id, onboarding_status) VALUES ($1, 'active') ON CONFLICT DO NOTHING`, id); err != nil {
		return 0, fmt.Errorf("the learner %s's profile: %w", name, err)
	}
	return id, nil
}

// lessonAttendance is a register status as lessons_lessonattendance records it.
func lessonAttendance(status string) string {
	switch status {
	case "late":
		return "late"
	case "absent", "excused":
		return status
	default:
		return "present"
	}
}

func minutesIn(joined, left *time.Time) int {
	if joined == nil || left == nil {
		return 0
	}
	return int(left.Sub(*joined).Round(time.Minute).Minutes())
}
