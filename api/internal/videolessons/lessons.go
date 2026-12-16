package videolessons

import (
	"context"
	"errors"
	"fmt"

	"github.com/jackc/pgx/v5"
)

// learnerLessons is the recorded lessons (not drafts) of the classes learner $1 is actively enrolled in,
// with each lesson's class, its recordings' length and their first uploader.
const learnerLessons = `
	SELECT l.id, l.title, l.scheduled_at, l.published_at, l.created_at, l.topic_id, c.id AS class_id,
	       c.class_level_id, c.institution_subject_id, c.title AS class_title, c.teacher_id,
	       r.seconds, r.uploader_id, r.board
	FROM classes_classenrollment e
	JOIN classes_class c ON c.id = e.enrolled_class_id
	JOIN lessons_lesson l ON l.parent_class_id = c.id AND l.access_mode <> 'draft'
	JOIN LATERAL (SELECT sum(rec.duration) AS seconds,
	                     (array_agg(rec.uploaded_by_id ORDER BY rec.id) FILTER (WHERE rec.uploaded_by_id IS NOT NULL))[1] AS uploader_id,
	                     COALESCE((array_agg(rec.board ORDER BY rec.id) FILTER (WHERE rec.board <> ''))[1], '') AS board
	              FROM lessons_lessonrecording rec WHERE rec.lesson_id = l.id) r ON r.seconds > 0
	WHERE e.student_id = $1 AND e.status = 'active'`

// lessons is the learner's video lessons by subject and then in class order, with how far they watched each.
func (h *Handler) lessons(ctx context.Context, learner int64) ([]Lesson, error) {
	rows, err := h.pool.Query(ctx, `
		WITH mine AS (`+learnerLessons+`)
		SELECT m.id, m.title,
		       COALESCE(NULLIF(isub.custom_name, ''), cs.name, m.class_title)::text AS subject,
		       cl.name, COALESCE(t.name, '')::text,
		       row_number() OVER (PARTITION BY m.class_id ORDER BY m.scheduled_at, m.id)::bigint AS number,
		       m.seconds::bigint, COALESCE(m.published_at, m.created_at),
		       EXISTS (SELECT 1 FROM lessons_lessonattendance a
		               WHERE a.lesson_id = m.id AND a.student_id = $1 AND a.status IN ('present', 'late'))
		         OR COALESCE(wp.completed, false),
		       COALESCE(wp.seconds, 0)::bigint, wp.watched_at,
		       COALESCE(up.full_name, teacher.full_name, '')::text,
		       COALESCE(bf.views, 0)::bigint + (SELECT count(*) FROM lesson_watch_progress w WHERE w.lesson_id = m.id),
		       COALESCE(bf.likes, 0)::bigint, COALESCE(bf.comments, 0)::bigint, bf.rating::float8, m.board
		FROM mine m
		JOIN curriculum_classlevel cl ON cl.id = m.class_level_id
		LEFT JOIN institutions_institutionsubject isub ON isub.id = m.institution_subject_id
		LEFT JOIN curriculum_subject cs ON cs.id = isub.subject_id
		LEFT JOIN curriculum_topic t ON t.id = m.topic_id
		LEFT JOIN lesson_watch_progress wp ON wp.lesson_id = m.id AND wp.user_id = $1
		LEFT JOIN accounts_user up ON up.id = m.uploader_id
		LEFT JOIN accounts_user teacher ON teacher.id = m.teacher_id
		LEFT JOIN lesson_video_brought_forward bf ON bf.lesson_id = m.id
		ORDER BY subject, m.class_id, number`, learner)
	if err != nil {
		return nil, fmt.Errorf("read the video lessons: %w", err)
	}
	lessons, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (Lesson, error) {
		var l Lesson
		err := row.Scan(&l.ID, &l.Title, &l.Subject, &l.Level, &l.Topic, &l.Number, &l.Seconds, &l.Added,
			&l.Done, &l.Watched, &l.LastWatched, &l.Uploader, &l.Views, &l.Likes, &l.Comments, &l.Rating, &l.Board)
		l.Watched = watchedOf(l)
		return l, err
	})
	if err != nil {
		return nil, fmt.Errorf("read the video lessons: %w", err)
	}
	return lessons, nil
}

// watchedOf is how much of a lesson counts as watched: all of it once done, else the learner's place in it.
func watchedOf(l Lesson) int64 {
	if l.Done {
		return l.Seconds
	}
	return min(l.Watched, l.Seconds)
}

// lessonSeconds is the length of a lesson the learner may watch, or ok false when it isn't one of theirs.
func (h *Handler) lessonSeconds(ctx context.Context, learner, lesson int64) (int64, bool, error) {
	var seconds int64
	err := h.pool.QueryRow(ctx, `SELECT m.seconds::bigint FROM (`+learnerLessons+`) m WHERE m.id = $2 LIMIT 1`, learner, lesson).Scan(&seconds)
	if errors.Is(err, pgx.ErrNoRows) {
		return 0, false, nil
	}
	if err != nil {
		return 0, false, fmt.Errorf("find video lesson %d: %w", lesson, err)
	}
	return seconds, true, nil
}

func (h *Handler) saved(ctx context.Context, learner int64) (Saved, error) {
	out := Saved{Later: []int64{}, Downloaded: []int64{}}
	rows, err := h.pool.Query(ctx, `SELECT lesson_id, list FROM lesson_saves WHERE user_id = $1 ORDER BY saved_at, lesson_id`, learner)
	if err != nil {
		return out, fmt.Errorf("read the saved lessons: %w", err)
	}
	defer rows.Close()
	for rows.Next() {
		var id int64
		var list string
		if err := rows.Scan(&id, &list); err != nil {
			return out, fmt.Errorf("read the saved lessons: %w", err)
		}
		if list == listLater {
			out.Later = append(out.Later, id)
		} else {
			out.Downloaded = append(out.Downloaded, id)
		}
	}
	return out, rows.Err()
}

// quizzes is each of the lessons' subjects' newest published practice paper.
func (h *Handler) quizzes(ctx context.Context, lessons []Lesson) ([]Quiz, error) {
	subjects := make([]string, 0, len(lessons))
	for _, l := range lessons {
		subjects = append(subjects, l.Subject)
	}
	rows, err := h.pool.Query(ctx, `SELECT DISTINCT ON (subject_name) subject_name, id FROM practice_papers
		WHERE published AND subject_name = ANY($1) ORDER BY subject_name, year DESC, id DESC`, subjects)
	if err != nil {
		return nil, fmt.Errorf("read the topic quizzes: %w", err)
	}
	quizzes, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (Quiz, error) {
		var q Quiz
		return q, row.Scan(&q.Subject, &q.Paper)
	})
	if err != nil {
		return nil, fmt.Errorf("read the topic quizzes: %w", err)
	}
	return quizzes, nil
}
