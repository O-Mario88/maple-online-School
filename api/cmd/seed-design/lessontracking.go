package main

import (
	"fmt"
	"time"
)

// What the school's Lessons page reads (Edwin, 21 Dec 2026) that no design stored: when each teacher came to the live
// lessons the sample already holds, most on time and a few late, and a lesson one teacher missed and one they
// cancelled. The missed and cancelled ones belong to a class no design draws, so no other page's figures change.

const (
	trackedClass   = "S3 East"
	trackedMinutes = 40
)

// hostArrivals are the minutes after the start at which the sample's teachers came, taken in turn by its held lessons.
var hostArrivals = []int32{-6, -3, 0, -8, 2, 9, -4, -2, 1, -5, 14, -7}

// trackedLessons are the lessons added to trackedClass, by how many days before today they were scheduled.
var trackedLessons = []struct {
	title, status string
	daysAgo, hour int
}{
	{"Reading Maps and Scale", "scheduled", 4, 9},
	{"Weather and Climate", "cancelled", 11, 9},
}

// seedLessonTracking runs once every held live lesson of the design's school is stored.
func (s *seeder) seedLessonTracking(school int64, now time.Time) error {
	if err := s.exec(`INSERT INTO live_session_hosts (session_id, teacher_id, joined_at, source)
		SELECT id, teacher_id, scheduled_start + make_interval(mins => ($2::int[])[1 + (n % $3)::int]), 'maple'
		FROM (SELECT ls.id, c.teacher_id, ls.scheduled_start, row_number() OVER (ORDER BY ls.scheduled_start, ls.id) - 1 AS n
		  FROM live_sessions_livesession ls JOIN lessons_lesson l ON l.id = ls.lesson_id JOIN classes_class c ON c.id = l.parent_class_id
		  WHERE c.institution_id = $1 AND ls.scheduled_start IS NOT NULL
		    AND (ls.status = 'completed' OR ls.replay_url IS NOT NULL OR EXISTS (SELECT 1 FROM lessons_lessonattendance a
		      WHERE a.lesson_id = l.id AND a.status IN ('present', 'late')))) held
		ON CONFLICT (session_id) DO NOTHING`, school, hostArrivals, len(hostArrivals)); err != nil {
		return fmt.Errorf("when teachers came to their lessons: %w", err)
	}
	for _, l := range trackedLessons {
		at := time.Date(now.Year(), now.Month(), now.Day()-l.daysAgo, l.hour, 0, 0, 0, seedZone)
		if err := s.exec(`WITH lesson AS (
			  INSERT INTO lessons_lesson (title, access_mode, scheduled_at, created_at, parent_class_id)
			  SELECT $3::text, 'published', $4::timestamptz, $4::timestamptz - interval '7 days', c.id FROM classes_class c
			  WHERE c.institution_id = $1 AND c.title = $2
			    AND NOT EXISTS (SELECT 1 FROM lessons_lesson o WHERE o.parent_class_id = c.id AND o.title = $3::text)
			  RETURNING id)
			INSERT INTO live_sessions_livesession (meeting_link, provider, scheduled_start, duration_minutes, capacity, enrolled_count,
			  status, artifact_sync_status, lesson_id)
			SELECT $5, $6, $4::timestamptz, $7, $8, 0, $9, 'none', id FROM lesson`,
			school, trackedClass, l.title, at, hubRoom, liveProvider, trackedMinutes, hubCapacity, l.status); err != nil {
			return fmt.Errorf("the lesson %s: %w", l.title, err)
		}
	}
	return nil
}
