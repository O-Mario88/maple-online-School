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
	"github.com/O-Mario88/maple-online-School/api/internal/media"
)

// The design's learner course (learner.courseOverview, /learn/course) becomes one of the design
// learner's classes: its description and end, its modules the subject's curriculum topics for the class
// level (with the teacher's guide: the current module's description, skills and every module's
// picture), the current module's outcomes that topic's competencies in an active curriculum version,
// its lessons the class's lessons (video lessons with a recording, practices with their questions) and
// the learner's attendance as long as the sample's figures say (learnercourse_plan.go). Its files are
// library items shared with the class, its cohort the teacher's other learners with lessons finished to
// make the class average, its squad the cohort's study squad, and its badges the learner's achievements
// in the class. Every picture becomes a site image under course/.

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

type sampleCourseStat struct {
	Icon  *assetRef `json:"icon"`
	Value string    `json:"value"`
	Label string    `json:"label"`
}

type sampleLearnerCourse struct {
	Title       string             `json:"title"`
	Subject     string             `json:"subject"`
	Level       string             `json:"level"`
	Sub         string             `json:"sub"`
	Progress    float64            `json:"progress"`
	SubjectIcon *assetRef          `json:"subjectIcon"`
	Hero        *assetRef          `json:"hero"`
	HeroPhone   *assetRef          `json:"heroPhone"`
	Stats       []sampleCourseStat `json:"stats"`
	Modules     []struct {
		Title    string    `json:"title"`
		Progress float64   `json:"progress"`
		Icon     *assetRef `json:"icon"`
	} `json:"modules"`
	Current struct {
		Title    string   `json:"title"`
		Sub      string   `json:"sub"`
		Outcomes []string `json:"outcomes"`
		Skills   []string `json:"skills"`
		Lessons  []struct {
			Title  string    `json:"title"`
			Kind   string    `json:"kind"`
			Length string    `json:"length"`
			Status string    `json:"status"`
			Thumb  *assetRef `json:"thumb"`
			Domain string    `json:"domain"`
		} `json:"lessons"`
	} `json:"current"`
	Resources []struct {
		Title string    `json:"title"`
		Meta  string    `json:"meta"`
		Icon  *assetRef `json:"icon"`
	} `json:"resources"`
	ProgressBreakdown struct {
		Completed  int `json:"completed"`
		InProgress int `json:"inProgress"`
		NotStarted int `json:"notStarted"`
	} `json:"progressBreakdown"`
	Squad *struct {
		Learners int       `json:"learners"`
		Faces    *assetRef `json:"faces"`
		More     int       `json:"more"`
	} `json:"squad"`
	Badges []struct {
		Title  string    `json:"title"`
		Detail string    `json:"detail"`
		Icon   *assetRef `json:"icon"`
	} `json:"badges"`
}

// courseLessonSeed is a lesson and how long the learner attended it, in minutes (0 never).
type courseLessonSeed struct {
	title     string
	kind      string
	questions int
	domain    string
	seconds   int
	attended  int
}

type courseTopicSeed struct {
	name        string
	description string
	skills      []string
	icon        *iconArt
	outcomes    []string
	lessons     []courseLessonSeed
}

type learnerFileSeed struct {
	title, kind string
	bytes       int
}

type courseBadgeSeed struct {
	title, detail string
	icon          *iconArt
}

type learnerCourseSeed struct {
	title, subject, level, description string
	figures                            courseFigures
	topics                             []courseTopicSeed
	current                            int
	files                              []learnerFileSeed
	// cohort is how many learners the class has; squadFaces the squad's pictured members (site keys)
	// and squadMembers how many others are in the squad beside them.
	cohort       int
	squadFaces   []string
	squadMembers int
	classmates   []int
	badges       []courseBadgeSeed
	pictures     course.Pictures
	assets       map[string]string
}

// The accounts the Course sample (a Primary 7 course) belongs to: the P7 test learner and the practice school's primary
// Mathematics teacher (levels.go), so the design learner keeps only their own S3 classes.
const (
	courseLearner = "learner_p7"
	courseTeacher = "teacher_pmath"
)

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

// fileKinds is the library kind of a course file by the icon its sample draws: the course page draws
// each kind with that icon again.
var fileKinds = map[string]string{"doc": "notes", "notes": "textbook", "clipboard": "worksheet", "bulb": "document"}

func learnerCourseFromExport(raw json.RawMessage, art map[string]iconArt) (learnerCourseSeed, error) {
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
	figures, err := readCourseFigures(s.Stats)
	if err != nil {
		return learnerCourseSeed{}, err
	}
	topics, err := planCourse(s, figures)
	if err != nil {
		return learnerCourseSeed{}, err
	}
	out := learnerCourseSeed{title: s.Title, subject: s.Subject, level: level, description: s.Sub, figures: figures, topics: topics,
		assets: map[string]string{}, squadFaces: []string{}}
	picture := func(a *assetRef) *string {
		if a == nil || a.Path == "" {
			return nil
		}
		key := coursePictureKey(a.Path)
		out.assets[key] = a.Path
		return &key
	}
	artOf := func(a *assetRef) *iconArt {
		if a == nil {
			return nil
		}
		if v, ok := art[a.Path]; ok {
			return &v
		}
		return nil
	}
	out.pictures = course.Pictures{
		Subjects: map[string]course.SubjectPictures{s.Subject: {Hero: picture(s.Hero), HeroPhone: picture(s.HeroPhone)}},
		Lessons:  []string{},
	}
	for i, m := range s.Modules {
		out.topics[i].icon = artOf(m.Icon)
		if strings.HasSuffix(s.Current.Title, ": "+m.Title) {
			out.current = i
			out.topics[i].description, out.topics[i].skills = s.Current.Sub, s.Current.Skills
		}
	}
	for _, l := range s.Current.Lessons {
		if key := picture(l.Thumb); key != nil {
			out.pictures.Lessons = append(out.pictures.Lessons, *key)
		}
	}
	for _, r := range s.Resources {
		size, err := fileSize(r.Meta)
		if err != nil {
			return learnerCourseSeed{}, err
		}
		kind := "document"
		if a := artOf(r.Icon); a != nil && fileKinds[a.Icon] != "" {
			kind = fileKinds[a.Icon]
		}
		out.files = append(out.files, learnerFileSeed{title: r.Title, kind: kind, bytes: size})
	}
	for _, b := range s.Badges {
		out.badges = append(out.badges, courseBadgeSeed{title: b.Title, detail: b.Detail, icon: artOf(b.Icon)})
	}
	out.cohort = 1
	if s.Squad != nil {
		out.cohort = s.Squad.Learners
		if s.Squad.Faces != nil && s.Squad.Faces.Path != "" {
			out.assets[squadFacesKey] = s.Squad.Faces.Path
		}
		out.squadMembers = s.Squad.More
		// The squad's members are learners of the class: one who is not in the class cannot read its squad.
		if _, pictured := out.assets[squadFacesKey]; pictured && squadFaceCount+out.squadMembers > out.cohort-1 {
			return learnerCourseSeed{}, fmt.Errorf("the course's squad has %d members and the class only %d other learners",
				squadFaceCount+out.squadMembers, out.cohort-1)
		}
	}
	out.classmates, err = classmateLessons(figures, out.cohort, s.ProgressBreakdown.Completed)
	if err != nil {
		return learnerCourseSeed{}, err
	}
	return out, nil
}

var fileMeta = regexp.MustCompile(`(\d+(?:\.\d+)?)\s*(KB|MB)$`)

// fileSize is a file's size from its line in the sample ("PDF • 2 MB").
func fileSize(meta string) (int, error) {
	m := fileMeta.FindStringSubmatch(strings.TrimSpace(meta))
	if m == nil {
		return 0, fmt.Errorf("the file size in %q", meta)
	}
	n, _ := strconv.ParseFloat(m[1], 64)
	unit := 1 << 10
	if m[2] == "MB" {
		unit = 1 << 20
	}
	return int(n * float64(unit)), nil
}

// seedLearnerCourse makes the sample course one of the design learner's classes, taught by the design
// teacher at the learner's school that offers its subject; it returns the class's title.
func seedLearnerCourse(ctx context.Context, pool *pgxpool.Pool, blobs media.Blobs, pages pagesExport, appRoot, learnerEmail, teacherEmail string, now time.Time) (string, error) {
	var learner struct {
		CourseOverview json.RawMessage `json:"courseOverview"`
	}
	if err := json.Unmarshal(pages.Pages["learner"], &learner); err != nil || len(learner.CourseOverview) == 0 {
		return "", fmt.Errorf("the export has no sample learner course: %v", err)
	}
	c, err := learnerCourseFromExport(learner.CourseOverview, pages.Art)
	if err != nil {
		return "", err
	}
	pictures, err := json.Marshal(c.pictures)
	if err != nil {
		return "", fmt.Errorf("the course pictures: %w", err)
	}
	err = pgx.BeginFunc(ctx, pool, func(tx pgx.Tx) error {
		if err := storeSiteAssets(ctx, tx, appRoot, withoutKey(c.assets, squadFacesKey)); err != nil {
			return err
		}
		if _, err := tx.Exec(ctx, `INSERT INTO site_content (key, body) VALUES ($1, $2)
			ON CONFLICT (key) DO UPDATE SET body = EXCLUDED.body, updated_at = now()`, course.PicturesKey, pictures); err != nil {
			return fmt.Errorf("the course pictures: %w", err)
		}
		return storeLearnerCourse(ctx, tx, blobs, appRoot, c, learnerEmail, teacherEmail, now)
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
