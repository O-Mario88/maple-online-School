package main

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"path"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/O-Mario88/maple-online-School/api/internal/videolessons"
)

// The Video Lessons sample (learner.videoHub, /learn/lessons) becomes recorded lessons of the design
// learner's subject classes (the learner home's seed makes them), each on a curriculum topic of its
// subject at the class's level, with a recording of its length, attended when the sample has it watched
// to the end. The lessons keep the sample's spacing, the newest videoNewestDaysAgo days ago, clear of the
// home's streak and the course's lessons. The hero becomes a site image under video-lessons/. Views,
// ratings, uploaders, saves and part-watched progress have no record in Maple and stay out.

const (
	videoNewestDaysAgo = 20
	videoPictureDir    = "video-lessons/"
	sampleDay          = "2006-01-02"
)

type sampleVideoHub struct {
	Hero    *assetRef `json:"hero"`
	Lessons []struct {
		Title   string `json:"title"`
		Subject string `json:"subject"`
		Topic   string `json:"topic"`
		Seconds int    `json:"seconds"`
		Watched int    `json:"watched"`
		Added   string `json:"added"`
	} `json:"lessons"`
}

type videoLessonSeed struct {
	subject, topic, title string
	seconds               int
	attended              bool
	at                    time.Time
}

type videoHubSeed struct {
	hero    string
	assets  map[string]string
	lessons []videoLessonSeed
}

func videoHubFromExport(raw json.RawMessage, now time.Time) (videoHubSeed, error) {
	var s sampleVideoHub
	if err := json.Unmarshal(raw, &s); err != nil {
		return videoHubSeed{}, fmt.Errorf("read the sample video lessons: %w", err)
	}
	if len(s.Lessons) == 0 {
		return videoHubSeed{}, errors.New("the sample video lessons have no lessons")
	}
	out := videoHubSeed{assets: map[string]string{}}
	if s.Hero != nil && s.Hero.Path != "" {
		out.hero = videoPictureDir + strings.ToLower(path.Base(s.Hero.Path))
		out.assets[out.hero] = s.Hero.Path
	}
	added := make([]time.Time, len(s.Lessons))
	var newest time.Time
	for i, l := range s.Lessons {
		day, err := time.Parse(sampleDay, l.Added)
		if err != nil {
			return videoHubSeed{}, fmt.Errorf("the sample video lesson %q was added on %q: %w", l.Title, l.Added, err)
		}
		added[i] = day
		if day.After(newest) {
			newest = day
		}
	}
	last := now.AddDate(0, 0, -videoNewestDaysAgo)
	for i, l := range s.Lessons {
		daysBefore := int(newest.Sub(added[i]).Hours() / 24)
		out.lessons = append(out.lessons, videoLessonSeed{
			subject: l.Subject, topic: l.Topic, title: l.Title, seconds: l.Seconds,
			attended: l.Seconds > 0 && l.Watched >= l.Seconds, at: last.AddDate(0, 0, -daysBefore),
		})
	}
	return out, nil
}

// seedVideoLessons stores the sample video lessons in the design learner's subject classes; it returns how many.
func seedVideoLessons(ctx context.Context, pool *pgxpool.Pool, pages pagesExport, appRoot, learnerEmail string, now time.Time) (int, error) {
	var learner struct {
		VideoHub json.RawMessage `json:"videoHub"`
	}
	if err := json.Unmarshal(pages.Pages["learner"], &learner); err != nil || len(learner.VideoHub) == 0 {
		return 0, fmt.Errorf("the export has no sample video lessons: %v", err)
	}
	h, err := videoHubFromExport(learner.VideoHub, now)
	if err != nil {
		return 0, err
	}
	pictures, err := json.Marshal(videolessons.Pictures{Hero: &h.hero})
	if err != nil {
		return 0, fmt.Errorf("the video lesson pictures: %w", err)
	}
	err = pgx.BeginFunc(ctx, pool, func(tx pgx.Tx) error {
		if err := storeSiteAssets(ctx, tx, appRoot, h.assets); err != nil {
			return err
		}
		if _, err := tx.Exec(ctx, `INSERT INTO site_content (key, body) VALUES ($1, $2)
			ON CONFLICT (key) DO UPDATE SET body = EXCLUDED.body, updated_at = now()`, videolessons.PicturesKey, pictures); err != nil {
			return fmt.Errorf("the video lesson pictures: %w", err)
		}
		return storeVideoLessons(ctx, tx, h, learnerEmail)
	})
	if err != nil {
		return 0, err
	}
	return len(h.lessons), nil
}

// videoClass is the learner's class in a subject, with the subject and class level its topics belong to.
type videoClass struct{ id, subject, level int64 }

func storeVideoLessons(ctx context.Context, tx pgx.Tx, h videoHubSeed, learnerEmail string) error {
	var learner int64
	if err := tx.QueryRow(ctx, `SELECT id FROM accounts_user WHERE email = $1`, learnerEmail).Scan(&learner); err != nil {
		return fmt.Errorf("the design learner %s: %w", learnerEmail, err)
	}
	classes, topics := map[string]videoClass{}, map[string]int64{}
	for _, l := range h.lessons {
		class, ok := classes[l.subject]
		if !ok {
			var err error
			if class, err = learnerSubjectClass(ctx, tx, learner, l.subject); err != nil {
				return err
			}
			classes[l.subject] = class
		}
		key := l.subject + "\x00" + l.topic
		topic, ok := topics[key]
		if !ok {
			var err error
			if topic, err = videoTopic(ctx, tx, class, l.topic); err != nil {
				return err
			}
			topics[key] = topic
		}
		if err := storeVideoLesson(ctx, tx, learner, class.id, topic, l); err != nil {
			return err
		}
	}
	return nil
}

// learnerSubjectClass is the learner's class named after the subject, as the learner home's seed makes it.
func learnerSubjectClass(ctx context.Context, tx pgx.Tx, learner int64, subject string) (videoClass, error) {
	var c videoClass
	err := tx.QueryRow(ctx, `SELECT c.id, isub.subject_id, c.class_level_id
		FROM classes_classenrollment e
		JOIN classes_class c ON c.id = e.enrolled_class_id AND c.title = $2
		JOIN institutions_institutionsubject isub ON isub.id = c.institution_subject_id
		JOIN curriculum_subject s ON s.id = isub.subject_id AND s.name = $2
		WHERE e.student_id = $1 AND e.status = 'active'
		ORDER BY c.id DESC LIMIT 1`, learner, subject).Scan(&c.id, &c.subject, &c.level)
	if err != nil {
		return c, fmt.Errorf("the design learner's %s class (the learner home's seed makes it): %w", subject, err)
	}
	return c, nil
}

// videoTopic is the subject's curriculum topic of that name at the class's level, added after its others when missing.
func videoTopic(ctx context.Context, tx pgx.Tx, c videoClass, name string) (int64, error) {
	var id int64
	err := tx.QueryRow(ctx, `SELECT id FROM curriculum_topic WHERE name = $1 AND subject_id = $2 AND class_level_id = $3 ORDER BY id LIMIT 1`,
		name, c.subject, c.level).Scan(&id)
	if errors.Is(err, pgx.ErrNoRows) {
		err = tx.QueryRow(ctx, `INSERT INTO curriculum_topic (name, "order", class_level_id, subject_id)
			SELECT $1, COALESCE(max("order"), 0) + 1, $3, $2 FROM curriculum_topic WHERE subject_id = $2 AND class_level_id = $3
			RETURNING id`, name, c.subject, c.level).Scan(&id)
	}
	if err != nil {
		return 0, fmt.Errorf("the topic %s: %w", name, err)
	}
	return id, nil
}

func storeVideoLesson(ctx context.Context, tx pgx.Tx, learner, class, topic int64, l videoLessonSeed) error {
	var lesson int64
	if err := tx.QueryRow(ctx, `INSERT INTO lessons_lesson (title, access_mode, scheduled_at, published_at, created_at, parent_class_id, topic_id)
		VALUES ($1, 'published', $2, $2, $2, $3, $4) RETURNING id`, l.title, l.at, class, topic).Scan(&lesson); err != nil {
		return fmt.Errorf("the video lesson %s: %w", l.title, err)
	}
	if _, err := tx.Exec(ctx, `INSERT INTO lessons_lessonrecording (url, duration, created_at, lesson_id) VALUES ($1, $2, $3, $4)`,
		fmt.Sprintf("%slesson-%d.mp4", sampleRecordings, lesson), l.seconds, l.at, lesson); err != nil {
		return fmt.Errorf("the recording of %s: %w", l.title, err)
	}
	if l.attended {
		if _, err := tx.Exec(ctx, `INSERT INTO lessons_lessonattendance (status, duration_minutes, recorded_at, lesson_id, student_id)
			VALUES ('present', $1, $2, $3, $4)`, attendedMinutes, l.at, lesson, learner); err != nil {
			return fmt.Errorf("the design learner at %s: %w", l.title, err)
		}
	}
	return nil
}
