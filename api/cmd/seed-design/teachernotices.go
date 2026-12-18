package main

import (
	"fmt"
	"time"
)

// teacherBellCount is the unread alerts the teacher designs' bell shows: the shell's 3, which teacherHome.me.notifications
// was aligned to (it said 5).
const teacherBellCount = 3

type teacherNotice struct {
	kind, title, body, link string
	ago                     time.Duration
}

// teacherNotices: the design teacher's unread alerts, drawn from what the teacher home's sample says waits for them.
func teacherNotices() []teacherNotice {
	return []teacherNotice{
		{"submissions", "12 submissions to mark", "3 of them are overdue.", "/teach/grading", 20 * time.Minute},
		{"live_class", "O-Level Mathematics starts soon", "Your live class starts in 25 minutes.", "/teach/host", 35 * time.Minute},
		{"support", "5 learners need support", "Their recent marks dropped in your classes.", "/teach/learners", 5 * time.Hour},
	}
}

// seedTeacherNotices gives the design teacher the bell's unread alerts, once.
func (s *seeder) seedTeacherNotices() error {
	teacher, err := s.user(s.data.Accounts["teacher"].FullName)
	if err != nil {
		return err
	}
	now := time.Now()
	for _, n := range teacherNotices() {
		err := s.exec(`INSERT INTO inbox_notifications (user_id, kind, title, body, link, created_at)
			SELECT $1, $2, $3, $4, $5, $6 WHERE NOT EXISTS (SELECT 1 FROM inbox_notifications WHERE user_id = $1 AND title = $3)`,
			teacher, n.kind, n.title, n.body, n.link, now.Add(-n.ago))
		if err != nil {
			return fmt.Errorf("the teacher's notice %q: %w", n.title, err)
		}
	}
	return nil
}
