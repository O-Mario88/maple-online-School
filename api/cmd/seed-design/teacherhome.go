package main

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"math"
	"path"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/O-Mario88/maple-online-School/api/internal/teacherhome"
)

// The teacher home design's sample (teacher.teacherHome, /) becomes the design teacher's own
// database records: her next live class and today's schedule (as open classes and 1-on-1 tutoring
// bookings), tomorrow's lesson, ungraded and overdue submissions, flagged learners with their
// low marks in her classes, unanswered student/parent message threads, and earnings entries in
// the wallet ledger. The home's pictures become site images under teacher-home/.

const (
	teacherHomePictureDir = "teacher-home/"
	teacherHomeLevelName  = "S3"
)

var (
	teacherHomeKampala = func() *time.Location {
		if loc, err := time.LoadLocation("Africa/Kampala"); err == nil {
			return loc
		}
		return time.FixedZone("EAT", 3*3600)
	}()
	unreadCountPattern = regexp.MustCompile(`(\d+)\s+new\s+message`)
)

type sampleTeacherHome struct {
	NextClass struct {
		Subject         string    `json:"subject"`
		StartsInMinutes int       `json:"startsInMinutes"`
		Time            string    `json:"time"`
		Enrolled        int       `json:"enrolled"`
		Topic           string    `json:"topic"`
		Thumb           *assetRef `json:"thumb"`
	} `json:"nextClass"`
	Ungraded struct {
		Count   int `json:"count"`
		Overdue int `json:"overdue"`
	} `json:"ungraded"`
	Earnings struct {
		Week    int64 `json:"week"`
		Change  int   `json:"change"`
		Month   int64 `json:"month"`
		AllTime int64 `json:"allTime"`
		Days    []struct {
			Day    string `json:"day"`
			Amount int64  `json:"amount"`
		} `json:"days"`
	} `json:"earnings"`
	Queue []struct {
		Title  string `json:"title"`
		Detail string `json:"detail"`
	} `json:"queue"`
	Flagged []struct {
		Name   string    `json:"name"`
		Course string    `json:"course"`
		Score  int       `json:"score"`
		Reason string    `json:"reason"`
		Photo  *assetRef `json:"photo"`
	} `json:"flagged"`
	Schedule []struct {
		Time  string `json:"time"`
		Title string `json:"title"`
		Kind  string `json:"kind"`
		Now   bool   `json:"now"`
	} `json:"schedule"`
}

type teacherFlaggedSeed struct {
	name, course, reason string
	score                int
	photoKey             string
}

type teacherSlotSeed struct {
	title, kind string
	now         bool
}

type teacherDayEarningSeed struct {
	day    string
	amount int64
}

type teacherHomeSeed struct {
	nextSubject, nextTopic string
	nextStartsIn, enrolled int
	ungraded, overdue      int
	laterUngraded          int                    // the Speed-Grader queue's unmarked papers, seeded after the home
	currentWork            *teacherAssignmentCard // the board card that holds the home's current ungraded work
	overdueWork            teacherAssignmentCard  // the home's overdue marking, as the board shows it
	unreadMessages         int
	tomorrowSubject        string
	tomorrowTitle          string
	changePct              int
	monthTarget, allTime   int64
	days                   []teacherDayEarningSeed
	flagged                []teacherFlaggedSeed
	schedule               []teacherSlotSeed
	pictures               teacherhome.Pictures
	assets                 map[string]string
}

func teacherHomePictureKey(p string) string {
	return teacherHomePictureDir + strings.ToLower(path.Base(p))
}

func teacherHomeFromExport(raw json.RawMessage) (teacherHomeSeed, error) {
	var s sampleTeacherHome
	if err := json.Unmarshal(raw, &s); err != nil {
		return teacherHomeSeed{}, fmt.Errorf("read the sample teacher home: %w", err)
	}
	if strings.TrimSpace(s.NextClass.Subject) == "" {
		return teacherHomeSeed{}, errors.New("the sample teacher home has no next class subject")
	}
	if s.Ungraded.Count < 0 || s.Ungraded.Overdue < 0 || s.Ungraded.Overdue > s.Ungraded.Count {
		return teacherHomeSeed{}, fmt.Errorf("invalid ungraded counts: %d total, %d overdue", s.Ungraded.Count, s.Ungraded.Overdue)
	}
	out := teacherHomeSeed{
		nextSubject:  s.NextClass.Subject,
		nextTopic:    s.NextClass.Topic,
		nextStartsIn: max(5, s.NextClass.StartsInMinutes),
		enrolled:     max(0, s.NextClass.Enrolled),
		ungraded:     s.Ungraded.Count,
		overdue:      s.Ungraded.Overdue,
		changePct:    s.Earnings.Change,
		monthTarget:  s.Earnings.Month,
		allTime:      s.Earnings.AllTime,
		pictures:     teacherhome.Pictures{Students: map[string]string{}},
		assets:       map[string]string{},
	}
	pic := func(a *assetRef) *string {
		if a == nil || a.Path == "" {
			return nil
		}
		key := teacherHomePictureKey(a.Path)
		out.assets[key] = a.Path
		return &key
	}
	out.pictures.LiveThumb = pic(s.NextClass.Thumb)
	for _, d := range s.Earnings.Days {
		if d.Amount < 0 {
			return teacherHomeSeed{}, fmt.Errorf("negative daily earning for %s: %d", d.Day, d.Amount)
		}
		out.days = append(out.days, teacherDayEarningSeed{day: d.Day, amount: d.Amount})
	}
	for _, q := range s.Queue {
		if m := unreadCountPattern.FindStringSubmatch(strings.ToLower(q.Detail)); m != nil {
			n, _ := strconv.Atoi(m[1])
			out.unreadMessages = n
		}
		if strings.Contains(strings.ToLower(q.Title), "tomorrow") && strings.TrimSpace(q.Detail) != "" {
			sub, topic, ok := strings.Cut(q.Detail, ":")
			if ok {
				out.tomorrowSubject = strings.TrimSpace(sub)
				out.tomorrowTitle = strings.TrimSpace(topic)
			} else {
				out.tomorrowSubject = strings.TrimSpace(q.Detail)
				out.tomorrowTitle = strings.TrimSpace(q.Detail)
			}
		}
	}
	for _, f := range s.Flagged {
		if strings.TrimSpace(f.Name) == "" || f.Score < 0 || f.Score > 100 {
			return teacherHomeSeed{}, fmt.Errorf("invalid flagged learner %q (%d)", f.Name, f.Score)
		}
		row := teacherFlaggedSeed{name: f.Name, course: f.Course, score: f.Score, reason: f.Reason}
		if key := pic(f.Photo); key != nil {
			row.photoKey = *key
			out.pictures.Students[f.Name] = *key
		}
		out.flagged = append(out.flagged, row)
	}
	for _, sl := range s.Schedule {
		if strings.TrimSpace(sl.Title) == "" {
			continue
		}
		out.schedule = append(out.schedule, teacherSlotSeed{title: sl.Title, kind: sl.Kind, now: sl.Now})
	}
	return out, nil
}

// seedTeacherHome stores the teacher home sample data into real Postgres tables for teacherEmail;
// it returns how many flagged learners were seeded.
func seedTeacherHome(ctx context.Context, pool *pgxpool.Pool, pages pagesExport, appRoot, teacherEmail, passwordHash string, now time.Time) (int, error) {
	var teacher struct {
		TeacherHome       json.RawMessage `json:"teacherHome"`
		SpeedGrader       json.RawMessage `json:"speedGrader"`
		AssignmentBuilder json.RawMessage `json:"assignmentBuilder"`
	}
	if err := json.Unmarshal(pages.Pages["teacher"], &teacher); err != nil || len(teacher.TeacherHome) == 0 {
		return 0, fmt.Errorf("the export has no sample teacher home: %v", err)
	}
	h, err := teacherHomeFromExport(teacher.TeacherHome)
	if err != nil {
		return 0, err
	}
	// The Speed-Grader queue is seeded later and counts in the home's ungraded work, so the home leaves room for it.
	graderTitle := ""
	if len(teacher.SpeedGrader) > 0 {
		g, err := teacherGradingFromExport(teacher.SpeedGrader)
		if err != nil {
			return 0, err
		}
		h.laterUngraded = g.ungraded()
		graderTitle = g.title
	}
	// The home's current ungraded work goes on a card of the Assignments board, so the teacher's own list is the board's.
	if len(teacher.AssignmentBuilder) > 0 {
		cards, err := teacherAssignmentCardsFromExport(teacher.AssignmentBuilder, now)
		if err != nil {
			return 0, err
		}
		if c, ok := homeCurrentWork(cards, now, graderTitle, overdueWorkTitle); ok {
			h.currentWork = &c
		}
		h.overdueWork = homeOverdueWork(cards, now)
	} else {
		h.overdueWork = homeOverdueWork(nil, now)
	}
	picsJSON, err := json.Marshal(h.pictures)
	if err != nil {
		return 0, fmt.Errorf("encode teacher home pictures: %w", err)
	}
	err = pgx.BeginFunc(ctx, pool, func(tx pgx.Tx) error {
		if err := storeSiteAssets(ctx, tx, appRoot, h.assets); err != nil {
			return err
		}
		if _, err := tx.Exec(ctx, `INSERT INTO site_content (key, body) VALUES ($1, $2)
			ON CONFLICT (key) DO UPDATE SET body = EXCLUDED.body, updated_at = now()`,
			teacherhome.PicturesKey, picsJSON); err != nil {
			return fmt.Errorf("store teacher home pictures: %w", err)
		}
		return storeTeacherHome(ctx, tx, h, teacherEmail, passwordHash, now.In(teacherHomeKampala))
	})
	if err != nil {
		return 0, err
	}
	return len(h.flagged), nil
}

func storeTeacherHome(ctx context.Context, tx pgx.Tx, h teacherHomeSeed, teacherEmail, passwordHash string, now time.Time) error {
	var teacherID, schoolID, termID, levelID int64
	if err := tx.QueryRow(ctx, `SELECT id FROM accounts_user WHERE email = $1`, teacherEmail).Scan(&teacherID); err != nil {
		return fmt.Errorf("find design teacher %s: %w", teacherEmail, err)
	}
	if err := tx.QueryRow(ctx, `SELECT t.institution_id, t.id FROM scheduling_academicterm t
		JOIN institutions_institutionmembership m ON m.institution_id = t.institution_id AND m.user_id = $1 AND m.status = 'active'
		WHERE t.is_active ORDER BY t.institution_id, t.id LIMIT 1`, teacherID).Scan(&schoolID, &termID); err != nil {
		return fmt.Errorf("find design teacher's active term: %w", err)
	}
	if err := tx.QueryRow(ctx, `SELECT id FROM curriculum_classlevel WHERE name = $1`, teacherHomeLevelName).Scan(&levelID); err != nil {
		return fmt.Errorf("find class level %s: %w", teacherHomeLevelName, err)
	}

	// Ensure tutor_profiles exists so 1-on-1 tutoring bookings can be scheduled for Sarah.
	if _, err := tx.Exec(ctx, `INSERT INTO tutor_profiles (user_id, subject, short, levels, price_minor, currency, session_minutes, meeting_link, available)
		VALUES ($1, $2, 'Mathematics & Science', 'O-Level', 40000, 'UGX', 60, 'https://meet.maple.test/sarah-tutoring', true)
		ON CONFLICT (user_id) DO NOTHING`, teacherID, h.nextSubject); err != nil {
		return fmt.Errorf("ensure tutor profile: %w", err)
	}

	// 1. Flagged learners and their classes.
	classes := map[string]int64{}
	classFor := func(course string) (int64, error) {
		if id, ok := classes[course]; ok {
			return id, nil
		}
		var id int64
		if err := tx.QueryRow(ctx, `INSERT INTO classes_class (title, visibility, is_published, created_at, class_level_id, institution_id, teacher_id)
			VALUES ($1, 'institution', true, $2, $3, $4, $5) RETURNING id`,
			course, now, levelID, schoolID, teacherID).Scan(&id); err != nil {
			return 0, fmt.Errorf("create class %s: %w", course, err)
		}
		classes[course] = id
		return id, nil
	}
	studentFor := func(name, email string) (int64, error) {
		var id int64
		err := tx.QueryRow(ctx, `SELECT id FROM accounts_user WHERE email = $1`, email).Scan(&id)
		if err == nil {
			return id, nil
		}
		if !errors.Is(err, pgx.ErrNoRows) {
			return 0, err
		}
		if err := tx.QueryRow(ctx, `INSERT INTO accounts_user (password, is_superuser, email, full_name, country_code, role,
			  whatsapp_opt_in, is_active, is_staff, date_joined, email_verified, verified_at)
			VALUES ($1, false, $2, $3, 'UG', 'student', false, true, false, now(), true, now()) RETURNING id`,
			passwordHash, email, name).Scan(&id); err != nil {
			return 0, fmt.Errorf("create sample learner %s: %w", name, err)
		}
		if _, err := tx.Exec(ctx, `INSERT INTO accounts_studentprofile (user_id, onboarding_status) VALUES ($1, 'active')`, id); err != nil {
			return 0, fmt.Errorf("student profile %s: %w", name, err)
		}
		return id, nil
	}

	flaggedIDs := make([]int64, 0, len(h.flagged))
	for i, f := range h.flagged {
		classID, err := classFor(f.course)
		if err != nil {
			return err
		}
		email := fmt.Sprintf("th.student.%d@%s", i+1, designEmailDomain)
		sid, err := studentFor(f.name, email)
		if err != nil {
			return err
		}
		flaggedIDs = append(flaggedIDs, sid)
		if _, err := tx.Exec(ctx, `INSERT INTO classes_classenrollment (status, enrolled_at, enrolled_class_id, student_id)
			VALUES ('active', $1, $2, $3) ON CONFLICT (enrolled_class_id, student_id) DO NOTHING`, now, classID, sid); err != nil {
			return fmt.Errorf("enrol %s: %w", f.name, err)
		}
		formative := float64(f.score) * formativeShare
		if _, err := tx.Exec(ctx, `INSERT INTO grading_subjectgrade (formative_score, summative_score, total_score, finalized_at, assigned_class_id, finalized_by_id, student_id, term_id)
			VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
			ON CONFLICT (student_id, assigned_class_id, term_id) WHERE subject_id IS NULL DO UPDATE SET total_score = EXCLUDED.total_score`,
			formative, float64(f.score)-formative, f.score, now, classID, teacherID, sid, termID); err != nil {
			return fmt.Errorf("grade %s: %w", f.name, err)
		}
	}

	// 2. Schedule for today (open classes + 1-on-1 tutoring) and tomorrow's lesson.
	if err := storeTeacherSchedule(ctx, tx, h, teacherID, flaggedIDs, studentFor, now); err != nil {
		return err
	}

	// 3. Ungraded and overdue submissions authored by Sarah.
	if err := storeTeacherUngraded(ctx, tx, h, teacherID, termID, flaggedIDs, studentFor, now); err != nil {
		return err
	}

	// 4. Unread student/parent message threads awaiting Sarah's reply.
	if err := storeTeacherUnreadThreads(ctx, tx, h, teacherID, schoolID, flaggedIDs, studentFor, now); err != nil {
		return err
	}

	// 5. Wallet earnings entries (current week, previous week, month, and prior lifetime).
	return storeTeacherEarnings(ctx, tx, h, teacherID, now)
}

func storeTeacherSchedule(
	ctx context.Context,
	tx pgx.Tx,
	h teacherHomeSeed,
	teacherID int64,
	flaggedIDs []int64,
	studentFor func(name, email string) (int64, error),
	now time.Time,
) error {
	// Place the first ("now") slot startsInMinutes from now, and space the rest 90 minutes apart on the same Kampala day.
	dayEnd := time.Date(now.Year(), now.Month(), now.Day()+1, 0, 0, 0, 0, teacherHomeKampala)
	nextStart := now.Add(time.Duration(h.nextStartsIn) * time.Minute)
	if !nextStart.Before(dayEnd.Add(-30 * time.Minute)) {
		// Late evening fallback so the schedule still sits inside today's Kampala calendar day.
		nextStart = time.Date(now.Year(), now.Month(), now.Day(), 10, 0, 0, 0, teacherHomeKampala)
	}

	// Ensure we have enough learner IDs to seed enrolled saves on the next live class.
	savers := append([]int64{}, flaggedIDs...)
	for len(savers) < h.enrolled {
		idx := len(savers) + 1
		sid, err := studentFor(fmt.Sprintf("Learner %d", idx), fmt.Sprintf("th.enrol.%d@%s", idx, designEmailDomain))
		if err != nil {
			return err
		}
		savers = append(savers, sid)
	}

	for i, slot := range h.schedule {
		at := nextStart.Add(time.Duration(i*90) * time.Minute)
		if !at.Before(dayEnd.Add(-30 * time.Minute)) {
			at = dayEnd.Add(-time.Duration(len(h.schedule)-i) * 35 * time.Minute)
		}
		lowerKind := strings.ToLower(slot.kind)
		if strings.Contains(lowerKind, "tutor") || strings.Contains(lowerKind, "video call") {
			learner := savers[i%len(savers)]
			if _, err := tx.Exec(ctx, `INSERT INTO tutor_bookings (learner_id, tutor_id, subject, starts_at, minutes, price_minor, currency, status, idempotency_key)
				VALUES ($1, $2, $3, $4, 60, 40000, 'UGX', 'booked', $5) ON CONFLICT DO NOTHING`,
				learner, teacherID, slot.title, at, fmt.Sprintf("th-sched-%d", i)); err != nil {
				return fmt.Errorf("seed tutoring slot %s: %w", slot.title, err)
			}
			continue
		}
		openKind := "class"
		if strings.Contains(lowerKind, "group") {
			openKind = "help"
		}
		title := slot.title
		subject := slot.title
		if slot.now && h.nextTopic != "" {
			title = h.nextTopic
			subject = h.nextSubject
		}
		var photo any
		if slot.now && h.pictures.LiveThumb != nil {
			photo = *h.pictures.LiveThumb
		}
		var classID int64
		if err := tx.QueryRow(ctx, `INSERT INTO open_classes (title, subject, kind, host_id, starts_at, minutes, meeting_link, photo_asset, curriculum_id)
			VALUES ($1, $2, $3, $4, $5, 60, $6, $7, `+ugandaCurriculum+`) RETURNING id`,
			title, subject, openKind, teacherID, at, fmt.Sprintf("https://meet.maple.test/sarah-live-%d", i+1), photo).Scan(&classID); err != nil {
			return fmt.Errorf("seed open class %s: %w", title, err)
		}
		if slot.now {
			for j := 0; j < h.enrolled && j < len(savers); j++ {
				if _, err := tx.Exec(ctx, `INSERT INTO open_class_saves (class_id, learner_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`,
					classID, savers[j]); err != nil {
					return fmt.Errorf("seed save for %s: %w", title, err)
				}
			}
		}
	}

	if h.tomorrowTitle != "" {
		tomorrow := time.Date(now.Year(), now.Month(), now.Day()+1, 10, 0, 0, 0, teacherHomeKampala)
		if _, err := tx.Exec(ctx, `INSERT INTO open_classes (title, subject, kind, host_id, starts_at, minutes, meeting_link, curriculum_id)
			VALUES ($1, $2, 'class', $3, $4, 60, 'https://meet.maple.test/sarah-tomorrow', `+ugandaCurriculum+`)`,
			h.tomorrowTitle, h.tomorrowSubject, teacherID, tomorrow); err != nil {
			return fmt.Errorf("seed tomorrow lesson: %w", err)
		}
	}
	return nil
}

func storeTeacherUngraded(
	ctx context.Context,
	tx pgx.Tx,
	h teacherHomeSeed,
	teacherID, termID int64,
	flaggedIDs []int64,
	studentFor func(name, email string) (int64, error),
	now time.Time,
) error {
	if h.ungraded == 0 {
		return nil
	}
	// Check how many ungraded submissions Sarah already has from earlier seed steps.
	var existingTotal, existingOverdue int
	if err := tx.QueryRow(ctx, `SELECT count(*)::int, count(*) FILTER (WHERE a.due_at IS NOT NULL AND a.due_at < now())::int
		FROM assessments_submission s JOIN assessments_assessment a ON a.id = s.assessment_id
		WHERE a.created_by_id = $1 AND s.status <> 'graded'
		  AND NOT EXISTS (SELECT 1 FROM grading_graderecord g WHERE g.submission_id = s.id)`,
		teacherID).Scan(&existingTotal, &existingOverdue); err != nil {
		return fmt.Errorf("count existing ungraded: %w", err)
	}
	needTotal := max(0, h.ungraded-existingTotal-h.laterUngraded)
	needOverdue := max(0, h.overdue-existingOverdue)
	if needTotal == 0 {
		return nil
	}

	var overdueAssessment, currentAssessment int64
	if needOverdue > 0 {
		if err := tx.QueryRow(ctx, `INSERT INTO assessments_assessment (title, instructions, type, source, max_score, is_published, created_by_id, created_at, term_id, due_at)
			VALUES ($7, $8, $1, $2, 100, true, $3, $4, $5, $6) RETURNING id`,
			assessmentKind, assessmentSource, teacherID, now.AddDate(0, 0, -6), termID, h.overdueWork.dueAt, overdueWorkTitle,
			h.overdueWork.instructions).Scan(&overdueAssessment); err != nil {
			return fmt.Errorf("create overdue assessment: %w", err)
		}
	}
	if needTotal > needOverdue {
		// The board's card when there is one (its wording, kind and due date), else the home's own weekly practice.
		title, instructions, kind, maxScore, due := "O-Level Mathematics – Weekly Practice", "Solve all 10 questions.", assessmentKind, 100, now.AddDate(0, 0, 2)
		if c := h.currentWork; c != nil {
			title, instructions, kind, maxScore, due = c.title, c.instructions, c.kind, c.maxScore, c.dueAt
		}
		if err := tx.QueryRow(ctx, `INSERT INTO assessments_assessment (title, instructions, type, source, max_score, is_published, created_by_id, created_at, term_id, due_at)
			VALUES ($7, $8, $1, $2, $9, true, $3, $4, $5, $6) RETURNING id`,
			kind, assessmentSource, teacherID, now.AddDate(0, 0, -2), termID, due, title, instructions, maxScore).Scan(&currentAssessment); err != nil {
			return fmt.Errorf("create current assessment: %w", err)
		}
	}

	for i := 0; i < needTotal; i++ {
		var sid int64
		if i < len(flaggedIDs) {
			sid = flaggedIDs[i]
		} else {
			var err error
			sid, err = studentFor(fmt.Sprintf("Learner %d", i+1), fmt.Sprintf("th.enrol.%d@%s", i+1, designEmailDomain))
			if err != nil {
				return err
			}
		}
		aid := currentAssessment
		if i < needOverdue {
			aid = overdueAssessment
		}
		if _, err := tx.Exec(ctx, `INSERT INTO assessments_submission (assessment_id, student_id, status, submitted_at, answers_data)
			VALUES ($1, $2, 'submitted', $3, '{"text":"Completed worksheet attached."}')`,
			aid, sid, now.Add(-time.Duration(i+1)*time.Hour)); err != nil {
			return fmt.Errorf("seed ungraded submission %d: %w", i+1, err)
		}
	}
	return nil
}

func storeTeacherUnreadThreads(
	ctx context.Context,
	tx pgx.Tx,
	h teacherHomeSeed,
	teacherID, schoolID int64,
	flaggedIDs []int64,
	studentFor func(name, email string) (int64, error),
	now time.Time,
) error {
	if h.unreadMessages == 0 {
		return nil
	}
	var existing int
	if err := tx.QueryRow(ctx, `SELECT count(*)::int FROM msg_threads t
		JOIN LATERAL (SELECT m.author_id FROM msg_messages m WHERE m.thread_id = t.id ORDER BY m.created_at DESC, m.id DESC LIMIT 1) lm ON true
		WHERE t.staff_id = $1 AND lm.author_id <> $1`, teacherID).Scan(&existing); err != nil {
		return fmt.Errorf("count existing unread threads: %w", err)
	}
	need := max(0, h.unreadMessages-existing)
	subjects := []string{
		"Question on Quadratic Equations",
		"Extra practice worksheet request",
		"Clarification on homework Q4",
		"Preparing for Friday's quiz",
		"Recording link for Science class",
		"Checking assignment deadline",
		"Help with factorization steps",
		"Study group timing",
	}
	for i := 0; i < need; i++ {
		var sid int64
		if i < len(flaggedIDs) {
			sid = flaggedIDs[i]
		} else {
			var err error
			sid, err = studentFor(fmt.Sprintf("Learner %d", i+1), fmt.Sprintf("th.enrol.%d@%s", i+1, designEmailDomain))
			if err != nil {
				return err
			}
		}
		at := now.Add(-time.Duration(i+1) * 45 * time.Minute)
		var threadID int64
		if err := tx.QueryRow(ctx, `INSERT INTO msg_threads (school_id, student_id, staff_id, subject, created_by, created_at, last_message_at)
			VALUES ($1, $2, $3, $4, $2, $5, $5) RETURNING id`,
			schoolID, sid, teacherID, subjects[i%len(subjects)], at).Scan(&threadID); err != nil {
			return fmt.Errorf("seed unread thread %d: %w", i+1, err)
		}
		if _, err := tx.Exec(ctx, `INSERT INTO msg_messages (thread_id, author_id, body, created_at)
			VALUES ($1, $2, 'Hello Ms. Sarah, could you help me review step 2 before class?', $3)`,
			threadID, sid, at); err != nil {
			return fmt.Errorf("seed unread message %d: %w", i+1, err)
		}
	}
	return nil
}

func storeTeacherEarnings(ctx context.Context, tx pgx.Tx, h teacherHomeSeed, teacherID int64, now time.Time) error {
	if len(h.days) == 0 {
		return nil
	}
	// Monday 00:00 of the current Kampala week.
	offset := (int(now.Weekday()) + 6) % 7
	weekStart := time.Date(now.Year(), now.Month(), now.Day()-offset, 12, 0, 0, 0, teacherHomeKampala)

	var weekSum int64
	for i, d := range h.days {
		if d.amount <= 0 {
			continue
		}
		weekSum += d.amount
		at := weekStart.AddDate(0, 0, i)
		if _, err := tx.Exec(ctx, `INSERT INTO wallet_entries (user_id, amount_minor, currency, kind, reference, created_at)
			VALUES ($1, $2, 'UGX', 'earning', $3, $4)`,
			teacherID, d.amount, fmt.Sprintf("TH-WEEK-%s", strings.ToUpper(d.day)), at); err != nil {
			return fmt.Errorf("seed earning %s: %w", d.day, err)
		}
	}

	// Previous week total calibrated to produce the sample's week-over-week change percentage.
	var prevWeek int64
	if weekSum > 0 && h.changePct > -100 {
		prevWeek = int64(math.Round(float64(weekSum) / (1 + float64(h.changePct)/100.0)))
		if prevWeek > 0 {
			if _, err := tx.Exec(ctx, `INSERT INTO wallet_entries (user_id, amount_minor, currency, kind, reference, created_at)
				VALUES ($1, $2, 'UGX', 'earning', 'TH-PREV-WEEK', $3)`,
				teacherID, prevWeek, weekStart.AddDate(0, 0, -4)); err != nil {
				return fmt.Errorf("seed previous week earnings: %w", err)
			}
		}
	}

	// Extra this-month entry if the sample's month total exceeds what is already in this calendar month.
	monthStart := time.Date(now.Year(), now.Month(), 1, 10, 0, 0, 0, teacherHomeKampala)
	inMonth := weekSum
	if !weekStart.AddDate(0, 0, -4).Before(monthStart) {
		inMonth += prevWeek
	}
	if extraMonth := h.monthTarget - inMonth; extraMonth > 0 {
		if _, err := tx.Exec(ctx, `INSERT INTO wallet_entries (user_id, amount_minor, currency, kind, reference, created_at)
			VALUES ($1, $2, 'UGX', 'earning', 'TH-MONTH-EARLIER', $3)`,
			teacherID, extraMonth, monthStart); err != nil {
			return fmt.Errorf("seed earlier month earnings: %w", err)
		}
		inMonth += extraMonth
	}

	// Prior months' earnings so all-time total matches the sample's lifetime earnings.
	totalSoFar := inMonth
	if weekStart.AddDate(0, 0, -4).Before(monthStart) {
		totalSoFar += prevWeek
	}
	if prior := h.allTime - totalSoFar; prior > 0 {
		if _, err := tx.Exec(ctx, `INSERT INTO wallet_entries (user_id, amount_minor, currency, kind, reference, created_at)
			VALUES ($1, $2, 'UGX', 'earning', 'TH-LIFETIME-PRIOR', $3)`,
			teacherID, prior, monthStart.AddDate(0, -1, 0)); err != nil {
			return fmt.Errorf("seed prior lifetime earnings: %w", err)
		}
	}
	return nil
}

// overdueWorkTitle is the home's overdue marking: the board's Problem Set 1, which the board's card then dresses.
const overdueWorkTitle = "Quadratic Equations – Problem Set 1"

// homeOverdueWork is the home's overdue marking: the board's card for it when the board has it past due, else the
// home's own set, two days overdue.
func homeOverdueWork(cards []teacherAssignmentCard, now time.Time) teacherAssignmentCard {
	for _, c := range cards {
		if c.title == overdueWorkTitle && c.dueAt.Before(now) {
			return c
		}
	}
	return teacherAssignmentCard{title: overdueWorkTitle, instructions: "Show every factorization step.", dueAt: now.AddDate(0, 0, -2)}
}

// homeCurrentWork picks the board card that holds the home's current ungraded work: the first published card not
// yet due and not already another sample's (the Speed-Grader's set, the home's overdue set).
func homeCurrentWork(cards []teacherAssignmentCard, now time.Time, taken ...string) (teacherAssignmentCard, bool) {
	for _, c := range cards {
		if !c.published || !c.dueAt.After(now) || slices.Contains(taken, c.title) {
			continue
		}
		return c, true
	}
	return teacherAssignmentCard{}, false
}
