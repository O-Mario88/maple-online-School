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

	"github.com/O-Mario88/maple-online-School/api/internal/course"
)

// The design's learner course (learner.courseOverview, /learn/course) becomes one of the design
// learner's classes: its modules the subject's curriculum topics for the class level, the current
// module's outcomes that topic's competencies in an active curriculum version, its lessons the class's
// lessons (video lessons with a recording of their length), and what the sample learner finished their
// attendance. Every other module gets one lesson of its name. The hero and lesson pictures become site
// images under course/; the stats, badges, squad, files and skills the page hides stay out.

const (
	// The curriculum version the sample's outcomes belong to, when the level's track has no active one.
	sampleCurriculum = "Sample curriculum (design)"
	// Where the sample lessons' recordings would play; .test never resolves.
	sampleRecordings = "https://recordings.design.maple.test/"
	attendedMinutes  = 30
	// How long ago the sample course's last lesson ran.
	courseEndedDaysAgo = 10
)

var (
	lessonNumber = regexp.MustCompile(`^\d+\.\s*`)
	lessonLength = regexp.MustCompile(`^(\d+)\s*min`)
	levelName    = regexp.MustCompile(`^(Primary|Senior)\s+(\d+)$`)
)

type sampleLearnerCourse struct {
	Title     string    `json:"title"`
	Subject   string    `json:"subject"`
	Level     string    `json:"level"`
	Hero      *assetRef `json:"hero"`
	HeroPhone *assetRef `json:"heroPhone"`
	Modules   []struct {
		Title    string  `json:"title"`
		Progress float64 `json:"progress"`
	} `json:"modules"`
	Current struct {
		Title    string   `json:"title"`
		Outcomes []string `json:"outcomes"`
		Lessons  []struct {
			Title  string    `json:"title"`
			Kind   string    `json:"kind"`
			Length string    `json:"length"`
			Status string    `json:"status"`
			Thumb  *assetRef `json:"thumb"`
		} `json:"lessons"`
	} `json:"current"`
}

type courseLessonSeed struct {
	title    string
	seconds  int
	attended bool
}

type courseTopicSeed struct {
	name     string
	outcomes []string
	lessons  []courseLessonSeed
}

type learnerCourseSeed struct {
	title, subject, level string
	topics                []courseTopicSeed
	pictures              course.Pictures
	assets                map[string]string
}

func coursePictureKey(p string) string { return "course/" + strings.ToLower(path.Base(p)) }

// curriculumLevel is the class level's curriculum name: "Primary 7" is P7, "Senior 2" is S2.
func curriculumLevel(level string) (string, error) {
	m := levelName.FindStringSubmatch(strings.TrimSpace(level))
	if m == nil {
		return "", fmt.Errorf("the sample course's level %q isn't a Primary or Senior class", level)
	}
	return m[1][:1] + m[2], nil
}

// recordedSeconds is a video lesson's length ("12 min"); anything else has no recording.
func recordedSeconds(length string) int {
	m := lessonLength.FindStringSubmatch(strings.TrimSpace(length))
	if m == nil {
		return 0
	}
	minutes, _ := strconv.Atoi(m[1])
	return minutes * 60
}

func learnerCourseFromExport(raw json.RawMessage) (learnerCourseSeed, error) {
	var s sampleLearnerCourse
	if err := json.Unmarshal(raw, &s); err != nil {
		return learnerCourseSeed{}, fmt.Errorf("read the sample learner course: %w", err)
	}
	if strings.TrimSpace(s.Title) == "" || strings.TrimSpace(s.Subject) == "" {
		return learnerCourseSeed{}, errors.New("the sample learner course has no title or subject")
	}
	if len(s.Modules) == 0 {
		return learnerCourseSeed{}, errors.New("the sample learner course has no modules")
	}
	level, err := curriculumLevel(s.Level)
	if err != nil {
		return learnerCourseSeed{}, err
	}
	out := learnerCourseSeed{title: s.Title, subject: s.Subject, level: level, assets: map[string]string{}}
	picture := func(a *assetRef) *string {
		if a == nil || a.Path == "" {
			return nil
		}
		key := coursePictureKey(a.Path)
		out.assets[key] = a.Path
		return &key
	}
	out.pictures = course.Pictures{
		Subjects: map[string]course.SubjectPictures{s.Subject: {Hero: picture(s.Hero), HeroPhone: picture(s.HeroPhone)}},
		Lessons:  []string{},
	}
	for _, m := range s.Modules {
		topic := courseTopicSeed{name: m.Title, outcomes: []string{}}
		if strings.HasSuffix(s.Current.Title, ": "+m.Title) {
			topic.outcomes = s.Current.Outcomes
			for _, l := range s.Current.Lessons {
				topic.lessons = append(topic.lessons, courseLessonSeed{
					title: lessonNumber.ReplaceAllString(l.Title, ""), seconds: recordedSeconds(l.Length), attended: l.Status == "done",
				})
				if key := picture(l.Thumb); key != nil {
					out.pictures.Lessons = append(out.pictures.Lessons, *key)
				}
			}
		} else {
			topic.lessons = []courseLessonSeed{{title: m.Title, attended: m.Progress >= 1}}
		}
		out.topics = append(out.topics, topic)
	}
	return out, nil
}

// seedLearnerCourse makes the sample course one of the design learner's classes, taught by the design
// teacher at the learner's school that offers its subject; it returns the class's title.
func seedLearnerCourse(ctx context.Context, pool *pgxpool.Pool, pages pagesExport, appRoot, learnerEmail, teacherEmail string, now time.Time) (string, error) {
	var learner struct {
		CourseOverview json.RawMessage `json:"courseOverview"`
	}
	if err := json.Unmarshal(pages.Pages["learner"], &learner); err != nil || len(learner.CourseOverview) == 0 {
		return "", fmt.Errorf("the export has no sample learner course: %v", err)
	}
	c, err := learnerCourseFromExport(learner.CourseOverview)
	if err != nil {
		return "", err
	}
	pictures, err := json.Marshal(c.pictures)
	if err != nil {
		return "", fmt.Errorf("the course pictures: %w", err)
	}
	err = pgx.BeginFunc(ctx, pool, func(tx pgx.Tx) error {
		if err := storeSiteAssets(ctx, tx, appRoot, c.assets); err != nil {
			return err
		}
		if _, err := tx.Exec(ctx, `INSERT INTO site_content (key, body) VALUES ($1, $2)
			ON CONFLICT (key) DO UPDATE SET body = EXCLUDED.body, updated_at = now()`, course.PicturesKey, pictures); err != nil {
			return fmt.Errorf("the course pictures: %w", err)
		}
		return storeLearnerCourse(ctx, tx, c, learnerEmail, teacherEmail, now)
	})
	if err != nil {
		return "", err
	}
	return c.title, nil
}

type courseClass struct {
	learner, teacher, level, track, subject, offered, school, version, class int64
}

func findCourseClass(ctx context.Context, tx pgx.Tx, c learnerCourseSeed, learnerEmail, teacherEmail string) (courseClass, error) {
	var k courseClass
	if err := tx.QueryRow(ctx, `SELECT id FROM accounts_user WHERE email = $1`, learnerEmail).Scan(&k.learner); err != nil {
		return k, fmt.Errorf("the design learner %s: %w", learnerEmail, err)
	}
	if err := tx.QueryRow(ctx, `SELECT id FROM accounts_user WHERE email = $1`, teacherEmail).Scan(&k.teacher); err != nil {
		return k, fmt.Errorf("the design teacher %s: %w", teacherEmail, err)
	}
	if err := tx.QueryRow(ctx, `SELECT l.id, e.track_id FROM curriculum_classlevel l JOIN curriculum_educationlevel e ON e.id = l.level_id
		WHERE l.name = $1`, c.level).Scan(&k.level, &k.track); err != nil {
		return k, fmt.Errorf("the class level %s: %w", c.level, err)
	}
	if err := tx.QueryRow(ctx, `SELECT isub.subject_id, isub.id, isub.institution_id
		FROM institutions_institutionsubject isub
		JOIN curriculum_subject s ON s.id = isub.subject_id AND s.name = $1
		JOIN institutions_institutionmembership m ON m.institution_id = isub.institution_id AND m.user_id = $2
		ORDER BY isub.id LIMIT 1`, c.subject, k.learner).Scan(&k.subject, &k.offered, &k.school); err != nil {
		if err2 := tx.QueryRow(ctx, `SELECT isub.subject_id, isub.id, isub.institution_id
			FROM institutions_institutionsubject isub
			JOIN curriculum_subject s ON s.id = isub.subject_id AND s.name = $1
			ORDER BY isub.id LIMIT 1`, c.subject).Scan(&k.subject, &k.offered, &k.school); err2 != nil {
			// Ensure the primary school offers this subject if hub did not seed it earlier.
			if err3 := tx.QueryRow(ctx, `SELECT id FROM curriculum_subject WHERE name = $1 ORDER BY id LIMIT 1`, c.subject).Scan(&k.subject); err3 != nil {
				return k, fmt.Errorf("no curriculum subject %s: %w", c.subject, err3)
			}
			if err4 := tx.QueryRow(ctx, `SELECT institution_id FROM institutions_institutionmembership WHERE user_id = $1 ORDER BY id LIMIT 1`, k.learner).Scan(&k.school); err4 != nil {
				if err5 := tx.QueryRow(ctx, `SELECT id FROM institutions_institution ORDER BY id LIMIT 1`).Scan(&k.school); err5 != nil {
					return k, fmt.Errorf("no school for %s: %w", c.subject, err5)
				}
			}
			if err6 := tx.QueryRow(ctx, `
				INSERT INTO institutions_institutionsubject (is_offered, custom_name, institution_id, subject_id)
				VALUES (true, '', $1, $2) RETURNING id`, k.school, k.subject).Scan(&k.offered); err6 != nil {
				return k, fmt.Errorf("offer %s at school %d: %w", c.subject, k.school, err6)
			}
		}
	}
	err := tx.QueryRow(ctx, `SELECT id FROM curriculum_curriculumversion WHERE track_id = $1 AND is_active AND education_level_id IS NULL ORDER BY id LIMIT 1`, k.track).Scan(&k.version)
	if errors.Is(err, pgx.ErrNoRows) {
		err = tx.QueryRow(ctx, `INSERT INTO curriculum_curriculumversion (version_label, is_active, release_date, track_id)
			VALUES ($1, true, current_date, $2) RETURNING id`, sampleCurriculum, k.track).Scan(&k.version)
	}
	if err != nil {
		return k, fmt.Errorf("the curriculum version: %w", err)
	}
	return k, nil
}

func storeLearnerCourse(ctx context.Context, tx pgx.Tx, c learnerCourseSeed, learnerEmail, teacherEmail string, now time.Time) error {
	k, err := findCourseClass(ctx, tx, c, learnerEmail, teacherEmail)
	if err != nil {
		return err
	}
	if err := tx.QueryRow(ctx, `INSERT INTO classes_class (title, visibility, is_published, created_at, class_level_id, institution_id, teacher_id, institution_subject_id)
		VALUES ($1, 'institution', true, $2, $3, $4, $5, $6) RETURNING id`, c.title, now, k.level, k.school, k.teacher, k.offered).Scan(&k.class); err != nil {
		return fmt.Errorf("the class %s: %w", c.title, err)
	}
	if _, err := tx.Exec(ctx, `INSERT INTO classes_classenrollment (status, enrolled_at, enrolled_class_id, student_id) VALUES ('active', $1, $2, $3)`,
		now, k.class, k.learner); err != nil {
		return fmt.Errorf("enrol the design learner: %w", err)
	}
	total := 0
	for _, t := range c.topics {
		total += len(t.lessons)
	}
	// The lessons ran one a day, in order, ending courseEndedDaysAgo days ago, so the learner home's
	// sample week (its streak and recorded lessons, learnerhome.go) stands apart from them.
	day := now.AddDate(0, 0, -total-courseEndedDaysAgo+1)
	for i, t := range c.topics {
		var topic int64
		if err := tx.QueryRow(ctx, `INSERT INTO curriculum_topic (name, "order", class_level_id, subject_id) VALUES ($1, $2, $3, $4) RETURNING id`,
			t.name, i+1, k.level, k.subject).Scan(&topic); err != nil {
			return fmt.Errorf("the topic %s: %w", t.name, err)
		}
		for _, o := range t.outcomes {
			if _, err := tx.Exec(ctx, `INSERT INTO curriculum_topiccompetency (description, curriculum_version_id, topic_id) VALUES ($1, $2, $3)`,
				o, k.version, topic); err != nil {
				return fmt.Errorf("an outcome of %s: %w", t.name, err)
			}
		}
		for _, l := range t.lessons {
			if err := storeCourseLesson(ctx, tx, k, topic, l, day); err != nil {
				return err
			}
			day = day.AddDate(0, 0, 1)
		}
	}
	return nil
}

func storeCourseLesson(ctx context.Context, tx pgx.Tx, k courseClass, topic int64, l courseLessonSeed, at time.Time) error {
	var lesson int64
	if err := tx.QueryRow(ctx, `INSERT INTO lessons_lesson (title, access_mode, scheduled_at, published_at, created_at, parent_class_id, topic_id)
		VALUES ($1, 'published', $2, $2, $2, $3, $4) RETURNING id`, l.title, at, k.class, topic).Scan(&lesson); err != nil {
		return fmt.Errorf("the lesson %s: %w", l.title, err)
	}
	if l.seconds > 0 {
		if _, err := tx.Exec(ctx, `INSERT INTO lessons_lessonrecording (url, duration, created_at, lesson_id) VALUES ($1, $2, $3, $4)`,
			fmt.Sprintf("%slesson-%d.mp4", sampleRecordings, lesson), l.seconds, at, lesson); err != nil {
			return fmt.Errorf("the recording of %s: %w", l.title, err)
		}
	}
	if l.attended {
		if _, err := tx.Exec(ctx, `INSERT INTO lessons_lessonattendance (status, duration_minutes, recorded_at, lesson_id, student_id)
			VALUES ('present', $1, $2, $3, $4)`, attendedMinutes, at, lesson, k.learner); err != nil {
			return fmt.Errorf("the design learner at %s: %w", l.title, err)
		}
	}
	return nil
}
