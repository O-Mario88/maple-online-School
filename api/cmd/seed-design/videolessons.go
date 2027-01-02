package main

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"path"
	"slices"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/O-Mario88/maple-online-School/api/internal/videolessons"
)

// The Video Lessons sample (learner.videoHub, /learn/lessons) becomes recorded lessons of the design
// learner's subject classes (the learner home's seed makes them), each on a curriculum topic of its
// subject at the class's level, with a recording of its length uploaded by the sample's teacher and
// writing its chalkboard, attended when the sample has it watched to the end. Where the learner is in
// each lesson they started is their watch progress, and the lessons they downloaded or saved for later
// are their saved lists. The views, likes, comments and rating are brought forward from before Maple
// kept them, less the learner's own view, which their progress counts. The lessons keep the sample's
// spacing, the newest videoNewestDaysAgo days ago, clear of the home's streak and the course's lessons; the
// lesson page's lesson and the one after it then move to that sample's days (lessonpage.go). The learner home
// lists the newest he hasn't watched, so its sample must name them.
// Some of them were live classes first, and one live class's recording was taken down after he began it: Recorded Live
// Lessons lists those beside the hub's.
// The hero becomes a site image under video-lessons/.

const (
	videoNewestDaysAgo = 20
	videoPictureDir    = "video-lessons/"
	sampleDay          = "2006-01-02"
	heldLinkPrefix     = "https://meet.maple.test/held-"
)

type sampleVideoHub struct {
	Hero       *assetRef           `json:"hero"`
	Lessons    []sampleVideoLesson `json:"lessons"`
	Downloaded []string            `json:"downloaded"`
	Later      []string            `json:"later"`
	// WereLive are the lessons that were live classes first, and TakenDown a live class whose recording is gone.
	WereLive  []string `json:"wereLive"`
	TakenDown *struct {
		Title   string `json:"title"`
		Subject string `json:"subject"`
		Seconds int    `json:"seconds"`
		Watched int    `json:"watched"`
		Added   string `json:"added"`
	} `json:"takenDown"`
}

type sampleVideoLesson struct {
	ID          string  `json:"id"`
	Title       string  `json:"title"`
	Subject     string  `json:"subject"`
	Topic       string  `json:"topic"`
	Seconds     int     `json:"seconds"`
	Watched     int     `json:"watched"`
	Added       string  `json:"added"`
	LastWatched string  `json:"lastWatched"`
	Board       string  `json:"board"`
	Uploader    string  `json:"uploader"`
	Views       int     `json:"views"`
	Likes       int     `json:"likes"`
	Comments    int     `json:"comments"`
	Rating      float64 `json:"rating"`
}

type videoLessonSeed struct {
	subject, topic, title, board, uploader string
	seconds, watched                       int
	views, likes, comments                 int
	rating                                 float64
	attended                               bool
	at                                     time.Time
	lastWatched                            *time.Time
}

type videoHubSeed struct {
	hero    string
	assets  map[string]string
	lessons []videoLessonSeed
	// The saved lists and the lessons that were live classes, as places in lessons.
	downloaded, later, wereLive []int
	takenDown                   *videoLessonSeed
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
	moved := func(day time.Time) time.Time { return last.Add(day.Sub(newest)) }
	places := map[string]int{}
	for i, l := range s.Lessons {
		places[l.ID] = i
		seed := videoLessonSeed{
			subject: l.Subject, topic: l.Topic, title: l.Title, seconds: l.Seconds, watched: min(l.Watched, l.Seconds),
			board: l.Board, uploader: l.Uploader, views: l.Views, likes: l.Likes, comments: l.Comments, rating: l.Rating,
			attended: l.Seconds > 0 && l.Watched >= l.Seconds, at: moved(added[i]),
		}
		if l.LastWatched != "" {
			day, err := time.Parse(sampleDay, l.LastWatched)
			if err != nil {
				return videoHubSeed{}, fmt.Errorf("the sample video lesson %q was last watched on %q: %w", l.Title, l.LastWatched, err)
			}
			at := moved(day)
			if at.After(now) {
				at = now
			}
			seed.lastWatched = &at
		}
		out.lessons = append(out.lessons, seed)
	}
	for _, list := range []struct {
		ids  []string
		into *[]int
	}{{s.Downloaded, &out.downloaded}, {s.Later, &out.later}, {s.WereLive, &out.wereLive}} {
		for _, id := range list.ids {
			i, ok := places[id]
			if !ok {
				return videoHubSeed{}, fmt.Errorf("the sample names a video lesson %q it doesn't have", id)
			}
			*list.into = append(*list.into, i)
		}
	}
	if d := s.TakenDown; d != nil {
		day, err := time.Parse(sampleDay, d.Added)
		if err != nil {
			return videoHubSeed{}, fmt.Errorf("the recording taken down was of a class on %q: %w", d.Added, err)
		}
		out.takenDown = &videoLessonSeed{subject: d.Subject, title: d.Title, seconds: d.Seconds, watched: d.Watched, at: moved(day)}
	}
	return out, nil
}

// seedVideoLessons stores the sample video lessons in the design learner's subject classes; it returns how many.
// homeRecordedAreNewestVideos checks the learner home's recorded lessons are the sample's newest lessons he hasn't
// watched, newest first and as long: the home lists those, and this seed stores them.
func homeRecordedAreNewestVideos(home sampleLearnerHome, hub sampleVideoHub) error {
	unwatched := slices.DeleteFunc(slices.Clone(hub.Lessons), func(l sampleVideoLesson) bool { return l.Watched > 0 })
	slices.SortStableFunc(unwatched, func(a, b sampleVideoLesson) int { return strings.Compare(b.Added, a.Added) })
	for i, r := range home.Recorded {
		if i >= len(unwatched) {
			return fmt.Errorf("the learner home's recorded lesson %q isn't one the Video Lessons sample has him still to watch", r.Title)
		}
		v := unwatched[i]
		seconds, err := clockSeconds(r.Length)
		if err != nil {
			return fmt.Errorf("the learner home's recorded lesson %q: %w", r.Title, err)
		}
		if v.Title != r.Title || v.Subject != r.Subject || v.Seconds != seconds {
			return fmt.Errorf("the learner home's recorded lesson %d is %s %q (%s), but the newest the Video Lessons sample has him still to watch is %s %q (%d seconds)",
				i+1, r.Subject, r.Title, r.Length, v.Subject, v.Title, v.Seconds)
		}
	}
	return nil
}

func seedVideoLessons(ctx context.Context, pool *pgxpool.Pool, pages pagesExport, appRoot, learnerEmail string, now time.Time) (int, error) {
	var learner struct {
		VideoHub json.RawMessage   `json:"videoHub"`
		Home     sampleLearnerHome `json:"learnerDashboard"`
	}
	if err := json.Unmarshal(pages.Pages["learner"], &learner); err != nil || len(learner.VideoHub) == 0 {
		return 0, fmt.Errorf("the export has no sample video lessons: %v", err)
	}
	var sample sampleVideoHub
	if err := json.Unmarshal(learner.VideoHub, &sample); err != nil {
		return 0, fmt.Errorf("read the sample video lessons: %w", err)
	}
	if err := homeRecordedAreNewestVideos(learner.Home, sample); err != nil {
		return 0, err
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
	ids := make([]int64, 0, len(h.lessons))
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
			if topic, err = sampleTopic(ctx, tx, class.level, class.subject, l.topic); err != nil {
				return err
			}
			topics[key] = topic
		}
		uploader, err := videoUploader(ctx, tx, l.uploader)
		if err != nil {
			return err
		}
		id, err := storeVideoLesson(ctx, tx, learner, class.id, topic, uploader, l)
		if err != nil {
			return err
		}
		ids = append(ids, id)
	}
	for _, i := range h.wereLive {
		if err := storeHeldClass(ctx, tx, ids[i], h.lessons[i]); err != nil {
			return err
		}
	}
	if h.takenDown != nil {
		if err := storeTakenDown(ctx, tx, learner, *h.takenDown); err != nil {
			return err
		}
	}
	for _, list := range []struct {
		name   string
		places []int
	}{{"downloaded", h.downloaded}, {"later", h.later}} {
		for _, i := range list.places {
			if _, err := tx.Exec(ctx, `INSERT INTO lesson_saves (user_id, lesson_id, list) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING`,
				learner, ids[i], list.name); err != nil {
				return fmt.Errorf("save %s to %s: %w", h.lessons[i].title, list.name, err)
			}
		}
	}
	return nil
}

// storeHeldClass is the live class a lesson's recording was made in, held and over.
func storeHeldClass(ctx context.Context, tx pgx.Tx, lesson int64, l videoLessonSeed) error {
	minutes := max(1, l.seconds/60)
	if _, err := tx.Exec(ctx, `INSERT INTO live_sessions_livesession (meeting_link, provider, scheduled_start, duration_minutes, capacity,
		  enrolled_count, status, artifact_sync_status, lesson_id)
		VALUES ($1, $2, $3, $4, 40, 40, 'completed', 'none', $5)`, fmt.Sprintf("%s%d", heldLinkPrefix, lesson), liveProvider, l.at, minutes, lesson); err != nil {
		return fmt.Errorf("the live class of %s: %w", l.title, err)
	}
	return nil
}

// storeTakenDown is a live class the learner began watching again before its recording was taken down.
func storeTakenDown(ctx context.Context, tx pgx.Tx, learner int64, l videoLessonSeed) error {
	class, err := learnerSubjectClass(ctx, tx, learner, l.subject)
	if err != nil {
		return err
	}
	var lesson int64
	if err := tx.QueryRow(ctx, `INSERT INTO lessons_lesson (title, access_mode, scheduled_at, published_at, created_at, parent_class_id)
		VALUES ($1, 'published', $2, $2, $2, $3) RETURNING id`, l.title, l.at, class.id).Scan(&lesson); err != nil {
		return fmt.Errorf("the class %s: %w", l.title, err)
	}
	if _, err := tx.Exec(ctx, `INSERT INTO lesson_watch_progress (user_id, lesson_id, seconds, completed, watched_at) VALUES ($1, $2, $3, false, $4)`,
		learner, lesson, l.watched, l.at); err != nil {
		return fmt.Errorf("the design learner's place in %s: %w", l.title, err)
	}
	return storeHeldClass(ctx, tx, lesson, l)
}

// videoUploader is the teacher of that name who uploads sample recordings, made when missing; none for no name.
func videoUploader(ctx context.Context, tx pgx.Tx, name string) (*int64, error) {
	if name == "" {
		return nil, nil
	}
	var id int64
	err := tx.QueryRow(ctx, `SELECT id FROM accounts_user WHERE full_name = $1 AND role = 'teacher' ORDER BY id LIMIT 1`, name).Scan(&id)
	if errors.Is(err, pgx.ErrNoRows) {
		err = tx.QueryRow(ctx, `INSERT INTO accounts_user (password, is_superuser, email, full_name, country_code, role,
			  whatsapp_opt_in, is_active, is_staff, date_joined, email_verified, verified_at)
			VALUES ('!', false, $1, $2, 'UG', 'teacher', false, true, false, now(), true, now()) RETURNING id`,
			"uploader."+slugOf(name)+"@"+designEmailDomain, name).Scan(&id)
	}
	if err != nil {
		return nil, fmt.Errorf("the sample uploader %s: %w", name, err)
	}
	return &id, nil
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

func storeVideoLesson(ctx context.Context, tx pgx.Tx, learner, class, topic int64, uploader *int64, l videoLessonSeed) (int64, error) {
	var lesson int64
	if err := tx.QueryRow(ctx, `INSERT INTO lessons_lesson (title, access_mode, scheduled_at, published_at, created_at, parent_class_id, topic_id)
		VALUES ($1, 'published', $2, $2, $2, $3, $4) RETURNING id`, l.title, l.at, class, topic).Scan(&lesson); err != nil {
		return 0, fmt.Errorf("the video lesson %s: %w", l.title, err)
	}
	if _, err := tx.Exec(ctx, `INSERT INTO lessons_lessonrecording (url, duration, created_at, lesson_id, uploaded_by_id, board) VALUES ($1, $2, $3, $4, $5, $6)`,
		fmt.Sprintf("%slesson-%d.mp4", sampleRecordings, lesson), l.seconds, l.at, lesson, uploader, l.board); err != nil {
		return 0, fmt.Errorf("the recording of %s: %w", l.title, err)
	}
	if l.attended {
		if _, err := tx.Exec(ctx, `INSERT INTO lessons_lessonattendance (status, duration_minutes, recorded_at, lesson_id, student_id)
			VALUES ('present', $1, $2, $3, $4)`, attendedMinutes, l.at, lesson, learner); err != nil {
			return 0, fmt.Errorf("the design learner at %s: %w", l.title, err)
		}
	}
	return lesson, storeVideoWatching(ctx, tx, learner, lesson, l)
}

// storeVideoWatching keeps where the learner is in the lesson and the figures brought forward, less the
// learner's own view, which their progress counts.
func storeVideoWatching(ctx context.Context, tx pgx.Tx, learner, lesson int64, l videoLessonSeed) error {
	views := l.views
	if l.watched > 0 {
		at := l.at
		if l.lastWatched != nil {
			at = *l.lastWatched
		}
		if _, err := tx.Exec(ctx, `INSERT INTO lesson_watch_progress (user_id, lesson_id, seconds, completed, watched_at) VALUES ($1, $2, $3, $4, $5)`,
			learner, lesson, l.watched, l.watched >= l.seconds, at); err != nil {
			return fmt.Errorf("the design learner's place in %s: %w", l.title, err)
		}
		views = max(0, views-1)
	}
	var rating *float64
	if l.rating > 0 {
		rating = &l.rating
	}
	if _, err := tx.Exec(ctx, `INSERT INTO lesson_video_brought_forward (lesson_id, views, likes, comments, rating) VALUES ($1, $2, $3, $4, $5)`,
		lesson, views, l.likes, l.comments, rating); err != nil {
		return fmt.Errorf("the figures of %s: %w", l.title, err)
	}
	return nil
}
