package main

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"image"
	"image/draw"
	"image/png"
	"os"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/O-Mario88/maple-online-School/api/internal/classsquads"
	"github.com/O-Mario88/maple-online-School/api/internal/media"
	"github.com/O-Mario88/maple-online-School/api/internal/site"
)

const (
	// squadFacesKey marks the sample squad's strip of faces; it is cut into one picture per member.
	squadFacesKey = "course/squad-faces"
	// squadFaceCount is how many members the strip pictures (the course page shows up to six).
	squadFaceCount  = 6
	courseSquadName = "Cohort Study Squad"
	courseFileType  = "application/pdf"
	// courseFilesBlobDir holds the course's files, apart from the teacher library's (which it resets).
	courseFilesBlobDir = "library/design-learner-course/"
)

func withoutKey(m map[string]string, key string) map[string]string {
	out := make(map[string]string, len(m))
	for k, v := range m {
		if k != key {
			out[k] = v
		}
	}
	return out
}

func storeLearnerCourse(ctx context.Context, tx pgx.Tx, blobs media.Blobs, appRoot string, c learnerCourseSeed, learnerEmail, teacherEmail string, now time.Time) error {
	k, err := findCourseClass(ctx, tx, c, learnerEmail, teacherEmail)
	if err != nil {
		return err
	}
	var ends *time.Time
	if c.figures.endsInWeeks > 0 {
		d := now.AddDate(0, 0, 7*c.figures.endsInWeeks)
		ends = &d
	}
	if err := tx.QueryRow(ctx, `INSERT INTO classes_class (title, visibility, is_published, created_at, class_level_id, institution_id,
		  teacher_id, institution_subject_id, description, ends_on)
		VALUES ($1, 'institution', true, $2, $3, $4, $5, $6, $7, $8::date) RETURNING id`,
		c.title, now, k.level, k.school, k.teacher, k.offered, c.description, ends).Scan(&k.class); err != nil {
		return fmt.Errorf("the class %s: %w", c.title, err)
	}
	if _, err := tx.Exec(ctx, `INSERT INTO classes_classenrollment (status, enrolled_at, enrolled_class_id, student_id) VALUES ('active', $1, $2, $3)`,
		now, k.class, k.learner); err != nil {
		return fmt.Errorf("enrol the design learner: %w", err)
	}
	_, currentTopic, err := storeCourseTopics(ctx, tx, k, c, now)
	if err != nil {
		return err
	}
	if err := storeCourseFiles(ctx, tx, blobs, k, c, currentTopic, now); err != nil {
		return err
	}
	for _, b := range c.badges {
		icon, tone := artColumns(b.icon)
		if _, err := tx.Exec(ctx, `INSERT INTO learner_achievements (learner_id, achievement_code, title, category, description, class_id, icon, icon_tone, awarded_at)
			VALUES ($1, $2, $3, 'course', $4, $5, $6, $7, $8)`, k.learner, "course-"+slugOf(b.title), b.title, b.detail, k.class, icon, tone, now); err != nil {
			return fmt.Errorf("the badge %s: %w", b.title, err)
		}
	}
	return nil
}

// artColumns is an icon's name and tone as stored, both null without one.
func artColumns(a *iconArt) (icon, tone any) {
	if a == nil {
		return nil, nil
	}
	return a.Icon, a.Tone
}

type storedLesson struct {
	id      int64
	seconds int
	at      time.Time
}

// storeCourseTopics stores the topics, their guides and their lessons in order, one a day, ending
// courseEndedDaysAgo days ago so the learner home's sample week (learnerhome.go) stands apart from them.
func storeCourseTopics(ctx context.Context, tx pgx.Tx, k courseClass, c learnerCourseSeed, now time.Time) ([]storedLesson, int64, error) {
	total := 0
	for _, t := range c.topics {
		total += len(t.lessons)
	}
	day := now.AddDate(0, 0, -total-courseEndedDaysAgo+1)
	out := []storedLesson{}
	var current int64
	for i, t := range c.topics {
		var topic int64
		if err := tx.QueryRow(ctx, `INSERT INTO curriculum_topic (name, "order", class_level_id, subject_id) VALUES ($1, $2, $3, $4) RETURNING id`,
			t.name, i+1, k.level, k.subject).Scan(&topic); err != nil {
			return nil, 0, fmt.Errorf("the topic %s: %w", t.name, err)
		}
		if i == c.current {
			current = topic
		}
		icon, tone := artColumns(t.icon)
		if _, err := tx.Exec(ctx, `INSERT INTO class_topic_guides (class_id, topic_id, description, skills, icon, icon_tone) VALUES ($1, $2, $3, $4, $5, $6)`,
			k.class, topic, t.description, t.skills, icon, tone); err != nil {
			return nil, 0, fmt.Errorf("the guide to %s: %w", t.name, err)
		}
		for _, o := range t.outcomes {
			if _, err := tx.Exec(ctx, `INSERT INTO curriculum_topiccompetency (description, curriculum_version_id, topic_id) VALUES ($1, $2, $3)`,
				o, k.version, topic); err != nil {
				return nil, 0, fmt.Errorf("an outcome of %s: %w", t.name, err)
			}
		}
		for _, l := range t.lessons {
			id, err := storeCourseLesson(ctx, tx, k, topic, l, day)
			if err != nil {
				return nil, 0, err
			}
			out = append(out, storedLesson{id: id, seconds: l.seconds, at: day})
			day = day.AddDate(0, 0, 1)
		}
	}
	return out, current, nil
}

func storeCourseLesson(ctx context.Context, tx pgx.Tx, k courseClass, topic int64, l courseLessonSeed, at time.Time) (int64, error) {
	var lesson int64
	var questions, domain any
	if l.questions > 0 {
		questions = l.questions
	}
	if l.domain != "" {
		domain = l.domain
	}
	if err := tx.QueryRow(ctx, `INSERT INTO lessons_lesson (title, access_mode, scheduled_at, published_at, created_at, parent_class_id, topic_id,
		  kind, question_count, domain)
		VALUES ($1, 'published', $2, $2, $2, $3, $4, $5, $6, $7) RETURNING id`, l.title, at, k.class, topic, l.kind, questions, domain).Scan(&lesson); err != nil {
		return 0, fmt.Errorf("the lesson %s: %w", l.title, err)
	}
	if l.seconds > 0 {
		if _, err := tx.Exec(ctx, `INSERT INTO lessons_lessonrecording (url, duration, created_at, lesson_id) VALUES ($1, $2, $3, $4)`,
			fmt.Sprintf("%slesson-%d.mp4", sampleRecordings, lesson), l.seconds, at, lesson); err != nil {
			return 0, fmt.Errorf("the recording of %s: %w", l.title, err)
		}
	}
	if l.attended > 0 {
		if _, err := tx.Exec(ctx, `INSERT INTO lessons_lessonattendance (status, duration_minutes, recorded_at, lesson_id, student_id)
			VALUES ('present', $1, $2, $3, $4)`, l.attended, at, lesson, k.learner); err != nil {
			return 0, fmt.Errorf("the design learner at %s: %w", l.title, err)
		}
	}
	return lesson, nil
}

// seedLearnerCourseCohort enrols the course's classmates (the design teacher's other learners, so it
// runs once they are stored) with their share of the lessons finished, and makes the cohort's squad.
func seedLearnerCourseCohort(ctx context.Context, pool *pgxpool.Pool, pages pagesExport, appRoot, learnerEmail string, now time.Time) (int, error) {
	var learner struct {
		CourseOverview json.RawMessage `json:"courseOverview"`
	}
	if err := json.Unmarshal(pages.Pages["learner"], &learner); err != nil || len(learner.CourseOverview) == 0 {
		return 0, fmt.Errorf("the export has no sample learner course: %v", err)
	}
	c, err := learnerCourseFromExport(learner.CourseOverview, pages.Art)
	if err != nil {
		return 0, err
	}
	err = pgx.BeginFunc(ctx, pool, func(tx pgx.Tx) error {
		var k courseClass
		if err := tx.QueryRow(ctx, `SELECT c.id, c.teacher_id, c.institution_id, c.class_level_id, e.student_id
			FROM classes_class c JOIN classes_classenrollment e ON e.enrolled_class_id = c.id
			JOIN accounts_user u ON u.id = e.student_id AND u.email = $2
			WHERE c.title = $1 ORDER BY c.id DESC LIMIT 1`, c.title, learnerEmail).Scan(&k.class, &k.teacher, &k.school, &k.level, &k.learner); err != nil {
			return fmt.Errorf("the course %s: %w", c.title, err)
		}
		rows, err := tx.Query(ctx, `SELECT l.id, COALESCE((SELECT sum(r.duration) FROM lessons_lessonrecording r WHERE r.lesson_id = l.id), 0)::int, l.scheduled_at
			FROM lessons_lesson l WHERE l.parent_class_id = $1 ORDER BY l.scheduled_at, l.id`, k.class)
		if err != nil {
			return fmt.Errorf("the course's lessons: %w", err)
		}
		lessons, err := pgx.CollectRows(rows, func(r pgx.CollectableRow) (storedLesson, error) {
			var l storedLesson
			return l, r.Scan(&l.id, &l.seconds, &l.at)
		})
		if err != nil {
			return fmt.Errorf("the course's lessons: %w", err)
		}
		mates, err := courseClassmates(ctx, tx, k, max(len(c.classmates), squadFaceCount+c.squadMembers))
		if err != nil {
			return err
		}
		if err := storeClassmates(ctx, tx, k, c, mates, lessons, now); err != nil {
			return err
		}
		return storeCourseSquad(ctx, tx, appRoot, k, c, mates)
	})
	if err != nil {
		return 0, err
	}
	return len(c.classmates), nil
}

// courseClassmates are n learners of the class's level at the school, the course teacher's own first: learners
// see strictly their own classes, so none from another level joins. Where the school has too few at that level,
// the rest join it as new learners of the level, who don't sign in.
func courseClassmates(ctx context.Context, tx pgx.Tx, k courseClass, n int) ([]int64, error) {
	rows, err := tx.Query(ctx, `
		SELECT m.user_id FROM institutions_institutionmembership m
		WHERE m.institution_id = $2 AND m.role = 'student' AND m.user_id <> $4
		  AND EXISTS (SELECT 1 FROM classes_classenrollment e JOIN classes_class c ON c.id = e.enrolled_class_id
		              WHERE e.student_id = m.user_id AND e.status = 'active' AND c.institution_id = $2 AND c.class_level_id = $6 AND c.id <> $3)
		ORDER BY EXISTS (SELECT 1 FROM classes_classenrollment e JOIN classes_class c ON c.id = e.enrolled_class_id
		                 WHERE e.student_id = m.user_id AND e.status = 'active' AND c.teacher_id = $1 AND c.id <> $3) DESC, m.user_id
		LIMIT $5`, k.teacher, k.school, k.class, k.learner, n, k.level)
	if err != nil {
		return nil, fmt.Errorf("the course's classmates: %w", err)
	}
	out, err := pgx.CollectRows(rows, pgx.RowTo[int64])
	if err != nil {
		return nil, fmt.Errorf("the course's classmates: %w", err)
	}
	for i := len(out); i < n; i++ {
		mate, err := newCourseClassmate(ctx, tx, k.school, i)
		if err != nil {
			return nil, err
		}
		out = append(out, mate)
	}
	return out, nil
}

// newCourseClassmate is a new learner at the school, with no password to sign in with, for the course's cohort.
func newCourseClassmate(ctx context.Context, tx pgx.Tx, school int64, i int) (int64, error) {
	name := practiceFirstNames[(i*7+3)%len(practiceFirstNames)] + " " + practiceLastNames[(i*3+1)%len(practiceLastNames)]
	var id int64
	if err := tx.QueryRow(ctx, `INSERT INTO accounts_user (password, is_superuser, email, full_name, country_code, role,
		  whatsapp_opt_in, is_active, is_staff, date_joined, email_verified, verified_at)
		VALUES ('!', false, $1, $2, 'UG', 'student', false, true, false, now(), true, now()) RETURNING id`,
		emailFor(fmt.Sprintf("%s course %d", name, i)), name).Scan(&id); err != nil {
		return 0, fmt.Errorf("a classmate for the course: %w", err)
	}
	if _, err := tx.Exec(ctx, `INSERT INTO accounts_studentprofile (user_id, onboarding_status) VALUES ($1, 'active')`, id); err != nil {
		return 0, fmt.Errorf("a classmate's learner profile: %w", err)
	}
	if _, err := tx.Exec(ctx, `INSERT INTO institutions_institutionmembership (role, status, joined_at, institution_id, user_id)
		VALUES ('student', 'active', now(), $1, $2)`, school, id); err != nil {
		return 0, fmt.Errorf("a classmate at the school: %w", err)
	}
	return id, nil
}

// storeClassmates enrols the cohort and has each classmate finish their share of the lessons, in order.
func storeClassmates(ctx context.Context, tx pgx.Tx, k courseClass, c learnerCourseSeed, mates []int64, lessons []storedLesson, now time.Time) error {
	for i, done := range c.classmates {
		mate := mates[i]
		if _, err := tx.Exec(ctx, `INSERT INTO classes_classenrollment (status, enrolled_at, enrolled_class_id, student_id) VALUES ('active', $1, $2, $3)`,
			now, k.class, mate); err != nil {
			return fmt.Errorf("enrol a classmate: %w", err)
		}
		for _, l := range lessons[:done] {
			if _, err := tx.Exec(ctx, `INSERT INTO lessons_lessonattendance (status, duration_minutes, recorded_at, lesson_id, student_id)
				VALUES ('present', $1, $2, $3, $4)`, max(minutesUp(l.seconds), attendedMinutes), l.at, l.id, mate); err != nil {
				return fmt.Errorf("a classmate at a lesson: %w", err)
			}
		}
	}
	return nil
}

// storeCourseFiles shares the sample's files with the class for the current topic, as library items.
func storeCourseFiles(ctx context.Context, tx pgx.Tx, blobs media.Blobs, k courseClass, c learnerCourseSeed, topic int64, now time.Time) error {
	for _, f := range c.files {
		data := placeholderDocument(f.title)
		sum := sha256.Sum256(data)
		key := courseFilesBlobDir + hex.EncodeToString(sum[:16])
		if err := blobs.Put(ctx, key, data); err != nil {
			return fmt.Errorf("store %s: %w", f.title, err)
		}
		var id string
		if err := tx.QueryRow(ctx, `INSERT INTO resources_contentitem (id, title, description, content_type, owner_type, school_level,
			  visibility_scope, publication_status, moderation_status, rejection_reason, external_url, mime_type, vimeo_video_id,
			  vimeo_upload_status, language, version, is_featured, created_at, updated_at, published_at, uploaded_by_id, topic_id,
			  subject_id, class_level_id, file_size)
			VALUES (gen_random_uuid(), $1, '', $9, 'teacher', '', 'class', 'published', '', '', '', $2, '', 'none', 'en', 1, false,
			  $3, $3, $3, $4, $5, $6, $7, $8)
			RETURNING id::text`, f.title, courseFileType, now, k.teacher, topic, k.subject, k.level, f.bytes, f.kind).Scan(&id); err != nil {
			return fmt.Errorf("the file %s: %w", f.title, err)
		}
		if _, err := tx.Exec(ctx, `INSERT INTO resources_contentvisibilityrule (created_at, content_item_id, target_class_id) VALUES ($1, $2::uuid, $3)`,
			now, id, k.class); err != nil {
			return fmt.Errorf("share %s with the class: %w", f.title, err)
		}
		if _, err := tx.Exec(ctx, `INSERT INTO library_files (item_id, content_type, size_bytes, sha256, storage_key, uploaded_by, created_at, file_name)
			VALUES ($1::uuid, $2, $3, $4, $5, $6, $7, $8)`, id, courseFileType, f.bytes, hex.EncodeToString(sum[:]), key, k.teacher, now,
			slugOf(f.title)+".pdf"); err != nil {
			return fmt.Errorf("the file %s: %w", f.title, err)
		}
	}
	return nil
}

// storeCourseSquad makes the cohort's study squad: the first members pictured from the sample's strip
// of faces, then the rest; the design learner hasn't joined. Its members are the class's enrolled classmates
// (learnerCourseFromExport refuses a squad bigger than the class).
func storeCourseSquad(ctx context.Context, tx pgx.Tx, appRoot string, k courseClass, c learnerCourseSeed, mates []int64) error {
	if _, ok := c.assets[squadFacesKey]; ok && len(mates) < squadFaceCount+c.squadMembers {
		return fmt.Errorf("the squad needs %d members, there are %d", squadFaceCount+c.squadMembers, len(mates))
	}
	strip, ok := c.assets[squadFacesKey]
	if !ok {
		return nil
	}
	faces, err := cutFaces(appRoot, strip, squadFaceCount)
	if err != nil {
		return err
	}
	slug := slugOf(c.title) + "-cohort"
	var squad int64
	if err := tx.QueryRow(ctx, `INSERT INTO study_squads (slug, name, join_code, class_id, subject, level_label, max_members, rules, chat, moderator_id)
		SELECT $1, $2, $1, $3, $4, $5, $6, $7, 'open', teacher_id FROM classes_class WHERE id = $3 RETURNING id`,
		slug, courseSquadName, k.class, c.subject, c.level, squadFaceCount+c.squadMembers, classsquads.UsualRules).Scan(&squad); err != nil {
		return fmt.Errorf("the course's squad: %w", err)
	}
	members := squadFaceCount + c.squadMembers
	for i, mate := range mates[:members] {
		avatar := ""
		if i < len(faces) {
			key := fmt.Sprintf("course/squad-face-%d.png", i+1)
			if _, err := tx.Exec(ctx, `INSERT INTO site_assets (key, content_type, bytes) VALUES ($1, 'image/png', $2)
				ON CONFLICT (key) DO UPDATE SET bytes = EXCLUDED.bytes, updated_at = now()`, key, faces[i]); err != nil {
				return fmt.Errorf("a squad face: %w", err)
			}
			avatar = site.AssetURL(key)
		}
		// Test scores, so the squad's leaderboard has something to rank (see testSquadScore).
		week, month, goal := testSquadScore(i)
		if _, err := tx.Exec(ctx, `INSERT INTO study_squad_members (squad_id, user_id, member_key, display_name, avatar_asset, sort_order,
			    week_score, month_score, goal_contribution)
			SELECT $1, u.id, 'u' || u.id, split_part(u.full_name, ' ', 1), $3, $4, $5, $6, $7 FROM accounts_user u WHERE u.id = $2`,
			squad, mate, avatar, i, week, month, goal); err != nil {
			return fmt.Errorf("a squad member: %w", err)
		}
	}
	return nil
}

// cutFaces cuts a strip of faces into n equal pictures, left to right.
func cutFaces(appRoot, p string, n int) ([][]byte, error) {
	file, err := assetFile(appRoot, p)
	if err != nil {
		return nil, err
	}
	data, err := os.ReadFile(file)
	if err != nil {
		return nil, fmt.Errorf("the squad's faces %s: %w", p, err)
	}
	img, err := png.Decode(bytes.NewReader(data))
	if err != nil {
		return nil, fmt.Errorf("the squad's faces %s: %w", p, err)
	}
	b := img.Bounds()
	out := make([][]byte, 0, n)
	for i := 0; i < n; i++ {
		x0, x1 := b.Min.X+b.Dx()*i/n, b.Min.X+b.Dx()*(i+1)/n
		tile := image.NewRGBA(image.Rect(0, 0, x1-x0, b.Dy()))
		draw.Draw(tile, tile.Bounds(), img, image.Pt(x0, b.Min.Y), draw.Src)
		var buf bytes.Buffer
		if err := png.Encode(&buf, tile); err != nil {
			return nil, err
		}
		out = append(out, buf.Bytes())
	}
	return out, nil
}
