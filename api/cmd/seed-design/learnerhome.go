package main

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"path"
	"regexp"
	"strconv"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/O-Mario88/maple-online-School/api/internal/learnerhome"
)

// The learner home redesign's sample (learner.learnerDashboard, /) becomes the design learner's own
// records: his term target, a class for each of his subjects at the sample's level with its mark this
// term (in place of his other marks), each mark as it stood last week (the sample's "+4% this week") and his school's
// announcements; the recorded lessons he hasn't watched are
// the Video Lessons sample's newest (videolessons.go), which give the classes their level. His marked work, handed in on each day of his streak, is the Assignments sample's
// (learnerwork.go), which must count the home's marked work; the book he is reading is the library's first in
// Continue Reading (learnerlibrary.go). The
// home's pictures become site images under learner-home/. What the home counts from other records
// (work to do, live classes) comes from their own seeds.

const (
	homePictureDir = "learner-home/"
	markedOutOf    = 100
	// The sample's earlier marks are kept from a little over a week ago, so the home counts them as last week's.
	lastWeekMarks = 8 * 24 * time.Hour
)

var (
	clockLength = regexp.MustCompile(`^(\d+):([0-5]\d)$`)
	timeAgo     = regexp.MustCompile(`^(\d+)([hd]) ago$`)
	// How the term average moved, as the home writes it: "+4% this week".
	weekChange = regexp.MustCompile(`^([+−-])(\d+)% this week$`)
)

type sampleLearnerHome struct {
	Date    string    `json:"date"`
	Hero    *assetRef `json:"hero"`
	LiveArt *assetRef `json:"liveArt"`
	WorkArt *assetRef `json:"workArt"`
	Marked  int       `json:"marked"`
	Delta   *string   `json:"progressDelta"`
	ToDo    int       `json:"toDo"`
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

type homeNoticeSeed struct {
	title, detail string
	hoursAgo      int
}

type learnerHomeSeed struct {
	goal, streak, marked int
	// weekChange is how many points the term average rose this week (null when the sample doesn't say): each subject's
	// mark a week ago was that much lower.
	weekChange *int
	level      string
	subjects   []homeSubjectSeed
	reading    *homeReadingSeed
	recorded   []homeRecordedSeed
	notices    []homeNoticeSeed
	pictures   learnerhome.Pictures
	assets     map[string]string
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
	if out.weekChange, err = homeWeekChange(s.Delta, subjects); err != nil {
		return learnerHomeSeed{}, err
	}
	if err := homeRecorded(s, &out, picture); err != nil {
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

// homeWeekChange reads "+4% this week": each subject's mark, less the change, must still be a mark.
func homeWeekChange(delta *string, subjects []homeSubjectSeed) (*int, error) {
	if delta == nil {
		return nil, nil
	}
	m := weekChange.FindStringSubmatch(strings.TrimSpace(*delta))
	if m == nil {
		return nil, fmt.Errorf("the sample's progress change %q isn't like \"+4%% this week\"", *delta)
	}
	change, _ := strconv.Atoi(m[2])
	if m[1] != "+" {
		change = -change
	}
	for _, sub := range subjects {
		if was := sub.score - change; was < 0 || was > markedOutOf {
			return nil, fmt.Errorf("the %s mark %d a week ago would be %d, which isn't a mark", sub.name, sub.score, was)
		}
	}
	return &change, nil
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
		var grade int64
		if err := tx.QueryRow(ctx, `INSERT INTO grading_subjectgrade (formative_score, summative_score, total_score, finalized_at, assigned_class_id, finalized_by_id, student_id, term_id)
			VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING id`, formative, float64(s.score)-formative, s.score, now, class, k.teachers[s.name], k.learner, k.term).Scan(&grade); err != nil {
			return fmt.Errorf("the %s mark: %w", s.name, err)
		}
		// The mark as it stood last week, so the home says how the term average moved (migration 00299 keeps today's).
		if h.weekChange != nil {
			if _, err := tx.Exec(ctx, `INSERT INTO grading_subjectgrade_history (subjectgrade_id, total_score, recorded_at) VALUES ($1, $2, $3)`,
				grade, s.score-*h.weekChange, now.Add(-lastWeekMarks)); err != nil {
				return fmt.Errorf("the %s mark last week: %w", s.name, err)
			}
		}
	}
	return nil
}
