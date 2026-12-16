package main

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"path"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/O-Mario88/maple-online-School/api/internal/learnerhome"
)

// The learner home redesign's sample (learner.learnerDashboard, /) becomes the design learner's own
// records: his term target, a class for each of his subjects at the sample's level with its mark this
// term (in place of his other marks), the recorded lessons of those classes he hasn't watched, marked
// work handed in on each day of his streak, the book he is reading and his school's announcements. The
// home's pictures become site images under learner-home/. What the home counts from other records
// (work to do, live classes) comes from their own seeds.

const (
	homePictureDir = "learner-home/"
	markedOutOf    = 100
	// When marked work was marked, after it was handed in.
	markedAfter = 20 * time.Hour
	// workSetDaysAgo is when the learner's open work was set; handedInHoursAgo when he handed work in.
	workSetDaysAgo   = 2
	handedInHoursAgo = 3
)

var (
	clockLength = regexp.MustCompile(`^(\d+):([0-5]\d)$`)
	timeAgo     = regexp.MustCompile(`^(\d+)([hd]) ago$`)
)

type sampleLearnerHome struct {
	Date    string    `json:"date"`
	Hero    *assetRef `json:"hero"`
	LiveArt *assetRef `json:"liveArt"`
	WorkArt *assetRef `json:"workArt"`
	Marked  int       `json:"marked"`
	Goal    int       `json:"goal"`
	Streak  struct {
		Days int `json:"days"`
	} `json:"streak"`
	Subjects []struct {
		Subject string `json:"subject"`
		Score   int    `json:"score"`
	} `json:"subjects"`
	Reading *struct {
		Title   string    `json:"title"`
		Subject string    `json:"subject"`
		Percent int       `json:"percent"`
		Cover   *assetRef `json:"cover"`
	} `json:"reading"`
	Notices []struct {
		Title  string `json:"title"`
		Detail string `json:"detail"`
		Ago    string `json:"ago"`
	} `json:"notices"`
	Work []struct {
		Title string  `json:"title"`
		Due   *string `json:"due"`
		State string  `json:"state"`
	} `json:"work"`
	Recorded []struct {
		Title   string    `json:"title"`
		Subject string    `json:"subject"`
		Level   string    `json:"level"`
		Length  string    `json:"length"`
		Picture *assetRef `json:"picture"`
	} `json:"recorded"`
}

type homeSubjectSeed struct {
	name  string
	score int
}

type homeReadingSeed struct {
	title, subject, cover string
	percent               int
}

type homeRecordedSeed struct {
	title, subject string
	seconds        int
}

// homeWorkSeed is work set for one of the learner's subject classes: open and due some days from
// today, or handed in and waiting to be marked.
type homeWorkSeed struct {
	title, subject string
	dueInDays      int
	handedIn       bool
}

type homeNoticeSeed struct {
	title, detail string
	hoursAgo      int
}

type learnerHomeSeed struct {
	goal, streak, marked int
	level                string
	subjects             []homeSubjectSeed
	reading              *homeReadingSeed
	recorded             []homeRecordedSeed
	work                 []homeWorkSeed
	notices              []homeNoticeSeed
	pictures             learnerhome.Pictures
	assets               map[string]string
}

func homePictureKey(p string) string { return homePictureDir + strings.ToLower(path.Base(p)) }

// clockSeconds is a recording's length written as "18:24".
func clockSeconds(length string) (int, error) {
	m := clockLength.FindStringSubmatch(strings.TrimSpace(length))
	if m == nil {
		return 0, fmt.Errorf("a recording's length %q isn't minutes:seconds", length)
	}
	minutes, _ := strconv.Atoi(m[1])
	seconds, _ := strconv.Atoi(m[2])
	return minutes*60 + seconds, nil
}

// hoursAgo is "2h ago" or "1d ago" in hours.
func hoursAgo(ago string) (int, error) {
	m := timeAgo.FindStringSubmatch(strings.TrimSpace(ago))
	if m == nil {
		return 0, fmt.Errorf("an announcement's time %q isn't hours or days ago", ago)
	}
	n, _ := strconv.Atoi(m[1])
	if m[2] == "d" {
		n *= 24
	}
	return n, nil
}

// markedDays is how many days ago each of n pieces of marked work was handed in: one on each day of
// the streak (today first), then every other day after a two-day gap, so the streak is exactly streak.
func markedDays(streak, n int) []int {
	days := make([]int, 0, n)
	for i := range n {
		if i < streak {
			days = append(days, i)
			continue
		}
		days = append(days, streak+2+2*(i-streak))
	}
	return days
}

func learnerHomeFromExport(raw json.RawMessage) (learnerHomeSeed, error) {
	var s sampleLearnerHome
	if err := json.Unmarshal(raw, &s); err != nil {
		return learnerHomeSeed{}, fmt.Errorf("read the sample learner home: %w", err)
	}
	if s.Goal < 50 || s.Goal > 100 {
		return learnerHomeSeed{}, fmt.Errorf("the sample's term target %d%% isn't from 50%% to 100%%", s.Goal)
	}
	if s.Streak.Days < 0 || s.Marked < 0 {
		return learnerHomeSeed{}, errors.New("the sample's streak and marked work can't be negative")
	}
	out := learnerHomeSeed{goal: s.Goal, streak: s.Streak.Days, marked: s.Marked, assets: map[string]string{}}
	picture := func(a *assetRef) *string {
		if a == nil || a.Path == "" {
			return nil
		}
		key := homePictureKey(a.Path)
		out.assets[key] = a.Path
		return &key
	}
	out.pictures = learnerhome.Pictures{Hero: picture(s.Hero), Live: picture(s.LiveArt), Assignments: picture(s.WorkArt), Subjects: map[string]string{}}
	subjects, err := homeSubjects(s)
	if err != nil {
		return learnerHomeSeed{}, err
	}
	out.subjects = subjects
	if err := homeRecorded(s, &out, picture); err != nil {
		return learnerHomeSeed{}, err
	}
	if out.work, err = homeWork(s, subjects); err != nil {
		return learnerHomeSeed{}, err
	}
	for _, n := range s.Notices {
		h, err := hoursAgo(n.Ago)
		if err != nil {
			return learnerHomeSeed{}, err
		}
		out.notices = append(out.notices, homeNoticeSeed{title: n.Title, detail: n.Detail, hoursAgo: h})
	}
	if r := s.Reading; r != nil {
		if r.Percent < 0 || r.Percent > 100 {
			return learnerHomeSeed{}, fmt.Errorf("the book's progress %d%% isn't a percentage", r.Percent)
		}
		out.reading = &homeReadingSeed{title: r.Title, subject: r.Subject, percent: r.Percent}
		if key := picture(r.Cover); key != nil {
			out.reading.cover = *key
		}
	}
	return out, nil
}

func homeSubjects(s sampleLearnerHome) ([]homeSubjectSeed, error) {
	if len(s.Subjects) == 0 {
		return nil, errors.New("the sample learner home has no subjects")
	}
	out := make([]homeSubjectSeed, 0, len(s.Subjects))
	for _, sub := range s.Subjects {
		if strings.TrimSpace(sub.Subject) == "" || sub.Score < 0 || sub.Score > markedOutOf {
			return nil, fmt.Errorf("the subject %q's mark %d isn't out of %d", sub.Subject, sub.Score, markedOutOf)
		}
		out = append(out, homeSubjectSeed{name: sub.Subject, score: sub.Score})
	}
	return out, nil
}

// subjectWords are the short names the sample's work titles give subjects.
var subjectWords = map[string]string{"Maths": "Mathematics"}

// sampleWorkSubjects are the subject classes the approved sample's work is set for: its titles don't
// name one ("Algebra Worksheet"). The lab report goes to Physics, the first science Daniel takes.
var sampleWorkSubjects = map[string]string{
	"Algebra Worksheet":                   "Mathematics",
	"Science Lab Report":                  "Physics",
	"Quadratic Equations – Problem Set 2": "Mathematics",
}

// workSubject is the subject a piece of the sample's work is set in: the one its title starts with
// ("S3 Maths · Topic"), or the one sampleWorkSubjects gives it.
func workSubject(title string) string {
	if subject, ok := sampleWorkSubjects[title]; ok {
		return subject
	}
	level, _, ok := strings.Cut(title, " · ")
	if !ok {
		return ""
	}
	_, word, _ := strings.Cut(level, " ")
	if full, short := subjectWords[word]; short {
		return full
	}
	return word
}

// homeWork reads the learner's work, each piece in a subject the learner takes (workSubject). Open work
// falls due as many days after today as it does after the sample's date.
func homeWork(s sampleLearnerHome, subjects []homeSubjectSeed) ([]homeWorkSeed, error) {
	out := make([]homeWorkSeed, 0, len(s.Work))
	for _, w := range s.Work {
		subject := workSubject(w.Title)
		if subject == "" || !slices.ContainsFunc(subjects, func(x homeSubjectSeed) bool { return x.name == subject }) {
			return nil, fmt.Errorf("the work %q isn't in a subject the learner takes", w.Title)
		}
		seed := homeWorkSeed{title: w.Title, subject: subject, handedIn: w.State == "submitted"}
		if !seed.handedIn && w.Due != nil {
			days, err := daysAfter(s.Date, *w.Due)
			if err != nil {
				return nil, fmt.Errorf("the work %q: %w", w.Title, err)
			}
			seed.dueInDays = days
		}
		out = append(out, seed)
	}
	return out, nil
}

var dayAndMonth = regexp.MustCompile(`(\d{1,2}) ([A-Za-z]{3})`)

// daysAfter is how many days the second date ("Due Fri, 4 Dec") falls after the first ("WEDNESDAY, 2 DECEMBER").
func daysAfter(from, to string) (int, error) {
	parse := func(text string) (time.Time, error) {
		m := dayAndMonth.FindStringSubmatch(text)
		if m == nil {
			return time.Time{}, fmt.Errorf("no day and month in %q", text)
		}
		return time.Parse("2 Jan", m[1]+" "+strings.ToUpper(m[2][:1])+strings.ToLower(m[2][1:]))
	}
	a, err := parse(from)
	if err != nil {
		return 0, err
	}
	b, err := parse(to)
	if err != nil {
		return 0, err
	}
	if b.Before(a) {
		b = b.AddDate(1, 0, 0)
	}
	return int(b.Sub(a).Hours() / 24), nil
}

// homeRecorded reads the recorded lessons; their level is the level of every subject class.
func homeRecorded(s sampleLearnerHome, out *learnerHomeSeed, picture func(*assetRef) *string) error {
	if len(s.Recorded) == 0 {
		return errors.New("the sample learner home has no recorded lessons to give its classes a level")
	}
	out.level = s.Recorded[0].Level
	for _, r := range s.Recorded {
		if r.Level != out.level || strings.TrimSpace(r.Level) == "" {
			return fmt.Errorf("the recorded lessons' levels %q and %q differ", out.level, r.Level)
		}
		seconds, err := clockSeconds(r.Length)
		if err != nil {
			return err
		}
		out.recorded = append(out.recorded, homeRecordedSeed{title: r.Title, subject: r.Subject, seconds: seconds})
		if key := picture(r.Picture); key != nil {
			out.pictures.Subjects[r.Subject] = *key
		}
	}
	return nil
}

// seedLearnerHome gives the design learner the sample home's records; it returns his streak.
func seedLearnerHome(ctx context.Context, pool *pgxpool.Pool, pages pagesExport, appRoot, learnerEmail, teacherEmail string, now time.Time) (int, error) {
	var learner struct {
		LearnerDashboard json.RawMessage `json:"learnerDashboard"`
	}
	if err := json.Unmarshal(pages.Pages["learner"], &learner); err != nil || len(learner.LearnerDashboard) == 0 {
		return 0, fmt.Errorf("the export has no sample learner home: %v", err)
	}
	h, err := learnerHomeFromExport(learner.LearnerDashboard)
	if err != nil {
		return 0, err
	}
	pictures, err := json.Marshal(h.pictures)
	if err != nil {
		return 0, fmt.Errorf("the home's pictures: %w", err)
	}
	err = pgx.BeginFunc(ctx, pool, func(tx pgx.Tx) error {
		if err := storeSiteAssets(ctx, tx, appRoot, h.assets); err != nil {
			return err
		}
		if _, err := tx.Exec(ctx, `INSERT INTO site_content (key, body) VALUES ($1, $2)
			ON CONFLICT (key) DO UPDATE SET body = EXCLUDED.body, updated_at = now()`, learnerhome.PicturesKey, pictures); err != nil {
			return fmt.Errorf("the home's pictures: %w", err)
		}
		return storeLearnerHome(ctx, tx, h, learnerEmail, teacherEmail, now)
	})
	if err != nil {
		return 0, err
	}
	return h.streak, nil
}

// homeSchool is the design learner, his teacher, and the school, term and class level of his subjects.
type homeSchool struct {
	learner, teacher, school, term, level int64
	classes                               map[string]int64
	teachers                              map[string]int64 // who teaches each subject's class
}

func findHomeSchool(ctx context.Context, tx pgx.Tx, h learnerHomeSeed, learnerEmail, teacherEmail string) (homeSchool, error) {
	k := homeSchool{classes: map[string]int64{}, teachers: map[string]int64{}}
	if err := tx.QueryRow(ctx, `SELECT id FROM accounts_user WHERE email = $1`, learnerEmail).Scan(&k.learner); err != nil {
		return k, fmt.Errorf("the design learner %s: %w", learnerEmail, err)
	}
	if err := tx.QueryRow(ctx, `SELECT id FROM accounts_user WHERE email = $1`, teacherEmail).Scan(&k.teacher); err != nil {
		return k, fmt.Errorf("the design teacher %s: %w", teacherEmail, err)
	}
	if err := tx.QueryRow(ctx, `SELECT t.institution_id, t.id FROM scheduling_academicterm t
		JOIN institutions_institutionmembership m ON m.institution_id = t.institution_id AND m.user_id = $1 AND m.status = 'active'
		WHERE t.is_active ORDER BY t.institution_id, t.id LIMIT 1`, k.learner).Scan(&k.school, &k.term); err != nil {
		return k, fmt.Errorf("the design learner's school term: %w", err)
	}
	if err := tx.QueryRow(ctx, `SELECT id FROM curriculum_classlevel WHERE name = $1`, h.level).Scan(&k.level); err != nil {
		return k, fmt.Errorf("the class level %s: %w", h.level, err)
	}
	return k, nil
}

func storeLearnerHome(ctx context.Context, tx pgx.Tx, h learnerHomeSeed, learnerEmail, teacherEmail string, now time.Time) error {
	k, err := findHomeSchool(ctx, tx, h, learnerEmail, teacherEmail)
	if err != nil {
		return err
	}
	if _, err := tx.Exec(ctx, `INSERT INTO learner_goals (account_id, term_target) VALUES ($1, $2)
		ON CONFLICT (account_id) DO UPDATE SET term_target = EXCLUDED.term_target`, k.learner, h.goal); err != nil {
		return fmt.Errorf("the term target: %w", err)
	}
	if err := storeHomeSubjects(ctx, tx, &k, h, now); err != nil {
		return err
	}
	if err := storeHomeRecorded(ctx, tx, &k, h, now); err != nil {
		return err
	}
	if err := storeHomeMarked(ctx, tx, k, h, now); err != nil {
		return err
	}
	if err := storeHomeWork(ctx, tx, k, h, now); err != nil {
		return err
	}
	if err := storeHomeReading(ctx, tx, k, h, now); err != nil {
		return err
	}
	for _, n := range h.notices {
		if _, err := tx.Exec(ctx, `INSERT INTO inbox_notifications (user_id, kind, title, body, link, created_at)
			VALUES ($1, 'announcement', $2, $3, '/inbox', $4)`, k.learner, n.title, n.detail, now.Add(-time.Duration(n.hoursAgo)*time.Hour)); err != nil {
			return fmt.Errorf("the announcement %s: %w", n.title, err)
		}
	}
	return nil
}

// subjectClass is the learner's class in a subject, made the first time the subject comes up.
func subjectClass(ctx context.Context, tx pgx.Tx, k *homeSchool, subject string, now time.Time) (int64, error) {
	if id, ok := k.classes[subject]; ok {
		return id, nil
	}
	// His class for the subject at his school and level, made with the live classes hub, if he has one.
	var class, teacher int64
	err := tx.QueryRow(ctx, `SELECT c.id, c.teacher_id FROM classes_class c
		JOIN classes_classenrollment e ON e.enrolled_class_id = c.id AND e.student_id = $1 AND e.status = 'active'
		WHERE c.institution_id = $2 AND c.class_level_id = $3 AND c.title = $4 ORDER BY c.id LIMIT 1`,
		k.learner, k.school, k.level, subject).Scan(&class, &teacher)
	if err == nil {
		k.classes[subject], k.teachers[subject] = class, teacher
		return class, nil
	}
	if !errors.Is(err, pgx.ErrNoRows) {
		return 0, fmt.Errorf("the learner's %s class: %w", subject, err)
	}
	var offered int64
	if err := tx.QueryRow(ctx, `INSERT INTO institutions_institutionsubject (is_offered, institution_id, subject_id)
		SELECT true, $1, s.id FROM curriculum_subject s WHERE s.name = $2 ORDER BY s.id LIMIT 1
		ON CONFLICT (institution_id, subject_id) DO UPDATE SET is_offered = true RETURNING id`, k.school, subject).Scan(&offered); err != nil {
		return 0, fmt.Errorf("the school's subject %s: %w", subject, err)
	}
	if err := tx.QueryRow(ctx, `INSERT INTO classes_class (title, visibility, is_published, created_at, class_level_id, institution_id, teacher_id, institution_subject_id)
		VALUES ($1, 'institution', true, $2, $3, $4, $5, $6) RETURNING id`, subject, now, k.level, k.school, k.teacher, offered).Scan(&class); err != nil {
		return 0, fmt.Errorf("the class %s: %w", subject, err)
	}
	if _, err := tx.Exec(ctx, `INSERT INTO classes_classenrollment (status, enrolled_at, enrolled_class_id, student_id) VALUES ('active', $1, $2, $3)`,
		now, class, k.learner); err != nil {
		return 0, fmt.Errorf("enrol the design learner in %s: %w", subject, err)
	}
	k.classes[subject], k.teachers[subject] = class, k.teacher
	return class, nil
}

// storeHomeSubjects gives the learner a class per subject with its mark this term, in place of his other marks.
func storeHomeSubjects(ctx context.Context, tx pgx.Tx, k *homeSchool, h learnerHomeSeed, now time.Time) error {
	if _, err := tx.Exec(ctx, `DELETE FROM grading_subjectgrade WHERE student_id = $1 AND term_id = $2`, k.learner, k.term); err != nil {
		return fmt.Errorf("clear the learner's marks: %w", err)
	}
	for _, s := range h.subjects {
		class, err := subjectClass(ctx, tx, k, s.name, now)
		if err != nil {
			return err
		}
		formative := float64(s.score) * formativeShare
		if _, err := tx.Exec(ctx, `INSERT INTO grading_subjectgrade (formative_score, summative_score, total_score, finalized_at, assigned_class_id, finalized_by_id, student_id, term_id)
			VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`, formative, float64(s.score)-formative, s.score, now, class, k.teachers[s.name], k.learner, k.term); err != nil {
			return fmt.Errorf("the %s mark: %w", s.name, err)
		}
	}
	return nil
}

// storeHomeRecorded adds the recorded lessons, newest first from yesterday back, that the learner hasn't watched.
func storeHomeRecorded(ctx context.Context, tx pgx.Tx, k *homeSchool, h learnerHomeSeed, now time.Time) error {
	for i, r := range h.recorded {
		class, err := subjectClass(ctx, tx, k, r.subject, now)
		if err != nil {
			return err
		}
		at := now.AddDate(0, 0, -(i + 1))
		var lesson int64
		if err := tx.QueryRow(ctx, `INSERT INTO lessons_lesson (title, access_mode, scheduled_at, published_at, created_at, parent_class_id)
			VALUES ($1, 'published', $2, $2, $2, $3) RETURNING id`, r.title, at, class).Scan(&lesson); err != nil {
			return fmt.Errorf("the lesson %s: %w", r.title, err)
		}
		if _, err := tx.Exec(ctx, `INSERT INTO lessons_lessonrecording (url, duration, created_at, lesson_id) VALUES ($1, $2, $3, $4)`,
			fmt.Sprintf("%slesson-%d.mp4", sampleRecordings, lesson), r.seconds, at, lesson); err != nil {
			return fmt.Errorf("the recording of %s: %w", r.title, err)
		}
	}
	return nil
}

// storeHomeMarked adds the learner's marked work, handed in across his streak, one subject after another.
func storeHomeMarked(ctx context.Context, tx pgx.Tx, k homeSchool, h learnerHomeSeed, now time.Time) error {
	for i, daysAgo := range markedDays(h.streak, h.marked) {
		s := h.subjects[i%len(h.subjects)]
		title := fmt.Sprintf("%s: Topic quiz %d", s.name, i/len(h.subjects)+1)
		handedIn := now.Add(-time.Duration(daysAgo)*24*time.Hour - 5*time.Minute)
		marked := handedIn.Add(markedAfter)
		if marked.After(now) {
			marked = now
		}
		var assessment, submission int64
		if err := tx.QueryRow(ctx, `INSERT INTO assessments_assessment (type, source, max_score, created_at, term_id, created_by_id, instructions, is_published, title, due_at)
			VALUES ($1, $2, $3, $4, $5, $6, 'Answer every question.', true, $7, $8) RETURNING id`,
			assessmentKind, assessmentSource, markedOutOf, handedIn.AddDate(0, 0, -5), k.term, k.teachers[s.name], title, handedIn.AddDate(0, 0, 1)).Scan(&assessment); err != nil {
			return fmt.Errorf("the work %s: %w", title, err)
		}
		if _, err := tx.Exec(ctx, `INSERT INTO assessment_classes (assessment_id, class_id) VALUES ($1, $2)`, assessment, k.classes[s.name]); err != nil {
			return fmt.Errorf("the class of %s: %w", title, err)
		}
		if err := tx.QueryRow(ctx, `INSERT INTO assessments_submission (status, submitted_at, answers_data, total_score, assessment_id, student_id)
			VALUES ('graded', $1, '{"text": "Answered every question."}', $2, $3, $4) RETURNING id`, handedIn, s.score, assessment, k.learner).Scan(&submission); err != nil {
			return fmt.Errorf("the learner's answer to %s: %w", title, err)
		}
		if _, err := tx.Exec(ctx, `INSERT INTO grading_graderecord (score, teacher_feedback, graded_at, submission_id) VALUES ($1, 'Well done.', $2, $3)`,
			s.score, marked, submission); err != nil {
			return fmt.Errorf("the mark for %s: %w", title, err)
		}
	}
	return nil
}

// storeHomeWork sets the learner's open and handed-in work for his subject classes.
func storeHomeWork(ctx context.Context, tx pgx.Tx, k homeSchool, h learnerHomeSeed, now time.Time) error {
	for _, w := range h.work {
		set, due := now.AddDate(0, 0, -workSetDaysAgo), endOfSchoolDay(now.AddDate(0, 0, w.dueInDays))
		if w.handedIn {
			due = endOfSchoolDay(now.AddDate(0, 0, 1))
		}
		var assessment int64
		if err := tx.QueryRow(ctx, `INSERT INTO assessments_assessment (type, source, max_score, created_at, term_id, created_by_id, instructions, is_published, title, due_at)
			VALUES ($1, $2, $3, $4, $5, $6, 'Answer every question and show your working.', true, $7, $8) RETURNING id`,
			assessmentKind, assessmentSource, markedOutOf, set, k.term, k.teachers[w.subject], w.title, due).Scan(&assessment); err != nil {
			return fmt.Errorf("the work %s: %w", w.title, err)
		}
		if _, err := tx.Exec(ctx, `INSERT INTO assessment_classes (assessment_id, class_id) VALUES ($1, $2)`, assessment, k.classes[w.subject]); err != nil {
			return fmt.Errorf("the class of %s: %w", w.title, err)
		}
		if !w.handedIn {
			continue
		}
		if _, err := tx.Exec(ctx, `INSERT INTO assessments_submission (status, submitted_at, answers_data, assessment_id, student_id)
			VALUES ('submitted', $1, '{"text": "My answers."}', $2, $3)`, now.Add(-handedInHoursAgo*time.Hour), assessment, k.learner); err != nil {
			return fmt.Errorf("the learner's answer to %s: %w", w.title, err)
		}
	}
	return nil
}

// storeHomeReading puts the book the learner is reading in the library, opened today and part read.
func storeHomeReading(ctx context.Context, tx pgx.Tx, k homeSchool, h learnerHomeSeed, now time.Time) error {
	r := h.reading
	if r == nil {
		return nil
	}
	var item string
	if err := tx.QueryRow(ctx, `INSERT INTO resources_contentitem (id, title, description, content_type, owner_type, school_level, visibility_scope,
		publication_status, moderation_status, rejection_reason, external_url, mime_type, vimeo_video_id, vimeo_upload_status, language, version,
		is_featured, created_at, updated_at, uploaded_by_id, thumbnail, published_at, subject_id)
		SELECT gen_random_uuid(), $1, '', 'textbook', 'platform', 'secondary', 'global', 'published', 'approved', '', '', '', '', 'none', 'en', 1,
		       false, $2, $2, $3, $4, $2, s.id FROM curriculum_subject s ORDER BY (s.name = $5) DESC, s.id ASC LIMIT 1
		RETURNING id::text`, r.title, now, k.teacher, r.cover, r.subject).Scan(&item); err != nil {
		return fmt.Errorf("the book %s: %w", r.title, err)
	}
	if _, err := tx.Exec(ctx, `INSERT INTO resources_contentengagement (id, view_count, active_time_seconds, completion_percentage, last_position, is_completed,
		first_accessed, last_accessed, content_item_id, student_id, status)
		VALUES (gen_random_uuid(), 3, 1800, $1, 0, false, $2, $3, $4::uuid, $5, 'in_progress')`,
		r.percent, now.AddDate(0, 0, -3), now.Add(-2*time.Hour), item, k.learner); err != nil {
		return fmt.Errorf("the learner's progress in %s: %w", r.title, err)
	}
	return nil
}
