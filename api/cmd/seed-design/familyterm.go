package main

import (
	"fmt"
	"time"
)

// Daniel's term before the designs' own weeks, which his parent's Fees & learning progress page reads (Edwin,
// 18 Dec 2026): the live classes he came to early in term and three more books he finished, so the page reads 18 of
// 20 classes and 6 books. The classes fall before the window the teachers' Earnings counts, so Earnings is unchanged.

const (
	// earningsWindowDays is internal/teacherearnings' impactWindow, in days.
	earningsWindowDays = 42
	// earlyLiveClasses: the live classes Daniel came to early in term, besides the hub's classes already held this term.
	earlyLiveClasses = 16
	// moreBooksFinished: the books he finished besides the library design's.
	moreBooksFinished = 3
	earlyClassMinutes = 40
)

// earlyLiveSlots are up to n class times from the term's second day, at 08:00 and 10:20 on school days, before cutoff.
func earlyLiveSlots(opens, cutoff time.Time, n int) []time.Time {
	var slots []time.Time
	day := time.Date(opens.Year(), opens.Month(), opens.Day()+1, 0, 0, 0, 0, seedZone)
	for len(slots) < n && day.Before(cutoff) {
		if wd := day.Weekday(); wd != time.Saturday && wd != time.Sunday {
			for _, at := range []time.Time{day.Add(8 * time.Hour), day.Add(10*time.Hour + 20*time.Minute)} {
				if len(slots) < n && at.Before(cutoff) {
					slots = append(slots, at)
				}
			}
		}
		day = day.AddDate(0, 0, 1)
	}
	return slots
}

// seedFamilyTerm gives the design learner his earlier term: live classes in his subject classes he came to, his
// attendance at the classes the hub has already held this term, and three more finished books of his level.
func (s *seeder) seedFamilyTerm() error {
	learner, err := s.user(s.data.Accounts["student"].FullName)
	if err != nil {
		return err
	}
	now := time.Now()
	if err := s.earlyLiveClasses(learner, now); err != nil {
		return fmt.Errorf("early live classes: %w", err)
	}
	// He came to the live classes the hub has held this term.
	if err := s.exec(`INSERT INTO lessons_lessonattendance (status, duration_minutes, recorded_at, lesson_id, student_id)
		SELECT 'present', ls.duration_minutes, ls.scheduled_start + make_interval(mins => ls.duration_minutes), ls.lesson_id, $1
		FROM live_sessions_livesession ls JOIN lessons_lesson l ON l.id = ls.lesson_id
		JOIN classes_classenrollment e ON e.enrolled_class_id = l.parent_class_id AND e.student_id = $1 AND e.status = 'active'
		WHERE ls.replay_url IS NOT NULL AND ls.scheduled_start BETWEEN $2 AND $3
		  AND NOT EXISTS (SELECT 1 FROM lessons_lessonattendance a WHERE a.lesson_id = ls.lesson_id AND a.student_id = $1)`,
		learner, termStart(now), now); err != nil {
		return fmt.Errorf("attendance at held classes: %w", err)
	}
	if err := s.moreBooks(learner, now); err != nil {
		return fmt.Errorf("finished books: %w", err)
	}
	return nil
}

type termClass struct {
	id     int64
	title  string
	topics []string
}

// termClasses are the learner's subject classes, with their subject's topics at the class's level in order.
func (s *seeder) termClasses(learner int64) ([]termClass, error) {
	rows, err := s.pool.Query(s.ctx, `
		SELECT c.id, c.title, coalesce(array_agg(t.name ORDER BY t."order", t.id) FILTER (WHERE t.id IS NOT NULL), '{}')
		FROM classes_classenrollment e
		JOIN classes_class c ON c.id = e.enrolled_class_id
		JOIN institutions_institutionsubject i ON i.id = c.institution_subject_id
		LEFT JOIN curriculum_topic t ON t.subject_id = i.subject_id AND t.class_level_id = c.class_level_id
		WHERE e.student_id = $1 AND e.status = 'active'
		GROUP BY c.id, c.title ORDER BY c.id`, learner)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var classes []termClass
	for rows.Next() {
		var c termClass
		if err := rows.Scan(&c.id, &c.title, &c.topics); err != nil {
			return nil, err
		}
		classes = append(classes, c)
	}
	return classes, rows.Err()
}

// earlyLiveClasses are live classes in the learner's subject classes in turn, each on the next topic of its subject,
// held and attended. No recording of them is posted, so they aren't complete (lessoncompletion).
func (s *seeder) earlyLiveClasses(learner int64, now time.Time) error {
	classes, err := s.termClasses(learner)
	if err != nil {
		return err
	}
	if len(classes) == 0 {
		return fmt.Errorf("the learner has no subject classes")
	}
	cutoff := time.Date(now.Year(), now.Month(), now.Day(), 0, 0, 0, 0, seedZone).AddDate(0, 0, -earningsWindowDays-1)
	for i, at := range earlyLiveSlots(termStart(now), cutoff, earlyLiveClasses) {
		c := classes[i%len(classes)]
		title := c.title + " live class"
		if n := i / len(classes); n < len(c.topics) {
			title = c.topics[n]
		}
		var held bool
		if err := s.pool.QueryRow(s.ctx, `SELECT EXISTS (SELECT 1 FROM lessons_lesson WHERE parent_class_id = $1 AND scheduled_at = $2)`,
			c.id, at).Scan(&held); err != nil {
			return fmt.Errorf("lesson %s: %w", title, err)
		}
		if held { // seeded before
			continue
		}
		lesson, err := s.scalar(`INSERT INTO lessons_lesson (title, access_mode, scheduled_at, published_at, created_at, parent_class_id)
			VALUES ($1, 'published', $2, $2, $2, $3) RETURNING id`, title, at, c.id)
		if err != nil {
			return fmt.Errorf("lesson %s: %w", title, err)
		}
		if err := s.exec(`INSERT INTO live_sessions_livesession (meeting_link, provider, scheduled_start, duration_minutes, capacity,
			  enrolled_count, status, artifact_sync_status, lesson_id)
			VALUES ($1, $2, $3, $4, $5, 0, 'scheduled', 'none', $6)`, hubRoom, liveProvider, at, earlyClassMinutes, hubCapacity, lesson); err != nil {
			return fmt.Errorf("live class %s: %w", title, err)
		}
		if err := s.exec(`INSERT INTO lessons_lessonattendance (status, duration_minutes, recorded_at, lesson_id, student_id)
			VALUES ('present', $1, $2, $3, $4)`, earlyClassMinutes, at.Add(earlyClassMinutes*time.Minute), lesson, learner); err != nil {
			return fmt.Errorf("attendance at %s: %w", title, err)
		}
	}
	return nil
}

// moreBooks marks books of the learner's level, in his subjects, that he hasn't opened as finished early in term, and
// takes their views off the library's figures brought forward, so each book's views stay the design's.
func (s *seeder) moreBooks(learner int64, now time.Time) error {
	return s.exec(`
		WITH mine AS (
		  SELECT c.class_level_id, si.subject_id FROM classes_classenrollment e
		  JOIN classes_class c ON c.id = e.enrolled_class_id
		  JOIN institutions_institutionsubject si ON si.id = c.institution_subject_id
		  WHERE e.student_id = $1 AND e.status = 'active'),
		picked AS (
		  SELECT i.id, row_number() OVER (ORDER BY i.title) AS n FROM resources_contentitem i
		  WHERE i.content_type = 'textbook'
		    AND i.class_level_id IN (SELECT class_level_id FROM mine) AND i.subject_id IN (SELECT subject_id FROM mine)
		    AND NOT EXISTS (SELECT 1 FROM resources_contentengagement g WHERE g.content_item_id = i.id AND g.student_id = $1)
		  ORDER BY i.title LIMIT $2),
		read AS (
		  INSERT INTO resources_contentengagement (id, view_count, active_time_seconds, completion_percentage, last_position,
		    is_completed, first_accessed, last_accessed, completed_at, content_item_id, student_id, status, completion_basis)
		  SELECT gen_random_uuid(), 4, 5400, 100, 0, true, $3::timestamptz + make_interval(days => 4 * n::int),
		    $3::timestamptz + make_interval(days => 4 * n::int + 3), $3::timestamptz + make_interval(days => 4 * n::int + 3), id, $1, 'completed', 'pages'
		  FROM picked RETURNING content_item_id, view_count)
		-- The library's views stay the design's: what the records now hold is no longer brought forward.
		UPDATE library_item_brought_forward b SET views = GREATEST(b.views - read.view_count, 0)
		FROM read WHERE b.item_id = read.content_item_id`, learner, moreBooksFinished, termStart(now))
}
