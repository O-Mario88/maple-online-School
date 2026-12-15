package main

import (
	"fmt"
	"time"
)

const (
	libraryLanguage = "en"
	libraryKind     = "textbook" // the fake API's "book"
)

// seedLibrary publishes the fake API's books to the first school, uploaded by its teacher.
func (s *seeder) seedLibrary() error {
	items, err := apiList[apiLibraryItem](s.data, "/api/v1/library/items/")
	if err != nil {
		return err
	}
	uploader, err := s.user(s.data.Accounts["teacher"].FullName)
	if err != nil {
		return err
	}
	for _, it := range items {
		level, err := s.level(it.ClassLevelName)
		if err != nil {
			return err
		}
		var subject any
		if id := s.subject(it.SubjectName); id != 0 {
			subject = id
		}
		err = s.exec(`INSERT INTO resources_contentitem (
			  id, title, description, content_type, owner_type, school_level, visibility_scope, publication_status,
			  moderation_status, rejection_reason, external_url, mime_type, vimeo_video_id, vimeo_upload_status, language,
			  version, is_featured, created_at, updated_at, published_at, class_level_id, owner_institution_id, subject_id, uploaded_by_id)
			VALUES (gen_random_uuid(), $1, $2, $3, 'institution', '', 'institution', 'published',
			  'approved', '', $4, '', '', 'none', $5, 1, false, now(), now(), now(), $6, $7, $8, $9)`,
			it.Title, fmt.Sprintf("%s for %s.", it.SubjectName, it.ClassLevelName), libraryKind, it.URL, libraryLanguage,
			level, s.schools[1], subject, uploader)
		if err != nil {
			return fmt.Errorf("library item %s: %w", it.Title, err)
		}
	}
	return nil
}

// seedMessages: the fake API's conversations between a teacher and a learner or their parent.
func (s *seeder) seedMessages() error {
	if s.data.ExportedAt.IsZero() {
		return fmt.Errorf("the sample data has no export time, so its messages cannot be placed relative to now: export it again")
	}
	threads, err := apiList[apiThread](s.data, "/api/v1/messages/threads/")
	if err != nil {
		return err
	}
	for _, t := range threads {
		full, err := apiOne[apiThread](s.data, fmt.Sprintf("/api/v1/messages/threads/%d/", t.ID))
		if err != nil {
			return err
		}
		// The list carries the teacher's view of the conversation; the conversation itself, its messages.
		full.Category, full.Starred, full.Archived, full.Unread = t.Category, t.Starred, t.Archived, t.Unread
		if err := s.thread(full); err != nil {
			return fmt.Errorf("conversation %q: %w", t.Subject, err)
		}
	}
	return nil
}

// thread seeds one conversation. Its learner is made if no other sample names them, as the
// conversations name learners of the teacher's other classes.
func (s *seeder) thread(t apiThread) error {
	student, err := s.person(t.Student.Name, "student", "")
	if err != nil {
		return err
	}
	staff, err := s.user(t.Staff.Name)
	if err != nil {
		return err
	}
	category, err := threadCategory(t.Category)
	if err != nil {
		return err
	}
	// Each message is as long ago now as it was when the samples were exported.
	sent := make([]time.Time, len(t.Messages))
	for i, m := range t.Messages {
		if sent[i], err = asLongAgo(m.CreatedAt, s.data.ExportedAt, time.Now()); err != nil {
			return err
		}
	}
	var last any
	if n := len(sent); n > 0 {
		last = sent[n-1]
	}
	id, err := s.scalar(`INSERT INTO msg_threads (school_id, student_id, staff_id, subject, created_by, created_at, last_message_at, category)
		VALUES ($1, $2, $3, $4, $3, COALESCE($5::timestamptz, now()), $5, $6) RETURNING id`, s.schools[1], student, staff, t.Subject, last, category)
	if err != nil {
		return err
	}
	if n := len(t.Messages); n > 0 {
		if err := s.exec(`INSERT INTO msg_thread_state (thread_id, user_id, starred, archived, last_read_at) VALUES ($1, $2, $3, $4, $5)`,
			id, staff, t.Starred, t.Archived, readUpTo(t, sent[n-1])); err != nil {
			return fmt.Errorf("the teacher's view: %w", err)
		}
	}
	for i, m := range t.Messages {
		author, err := s.user(m.Author.Name)
		if err != nil {
			return err
		}
		if err := s.exec(`INSERT INTO msg_messages (thread_id, author_id, body, created_at) VALUES ($1, $2, $3, $4)`, id, author, m.Body, sent[i]); err != nil {
			return err
		}
	}
	return nil
}

// asLongAgo moves a sample time so that it is as long before now as it was before the export.
func asLongAgo(at string, exported, now time.Time) (time.Time, error) {
	t, err := time.Parse(time.RFC3339, at)
	if err != nil {
		return time.Time{}, fmt.Errorf("unreadable time %q: %w", at, err)
	}
	return now.Add(t.Sub(exported)), nil
}

// threadCategories are the inbox's folders a conversation can be filed in.
var threadCategories = map[string]bool{"academic": true, "events": true, "announcements": true, "admissions": true}

// threadCategory is a sample conversation's folder; one without a category is academic.
func threadCategory(c string) (string, error) {
	if c == "" {
		return "academic", nil
	}
	if !threadCategories[c] {
		return "", fmt.Errorf("no inbox folder %q", c)
	}
	return c, nil
}

// readUpTo is when the teacher last read the conversation: never while it is unread, else at its last message.
func readUpTo(t apiThread, last time.Time) any {
	if t.Unread {
		return nil
	}
	return last
}

// seedNotices: the learner account's notifications, as the fake inbox shows them.
func (s *seeder) seedNotices() error {
	notes, err := apiList[apiNote](s.data, "/api/v1/inbox/")
	if err != nil {
		return err
	}
	learner, err := s.user(s.data.Accounts["student"].FullName)
	if err != nil {
		return err
	}
	for _, n := range notes {
		err := s.exec(`INSERT INTO inbox_notifications (user_id, kind, title, body, link, created_at, read_at) VALUES ($1, $2, $3, $4, $5, $6, $7)`,
			learner, n.Kind, n.Title, n.Body, n.Link, n.CreatedAt, n.ReadAt)
		if err != nil {
			return fmt.Errorf("notification %q: %w", n.Title, err)
		}
	}
	return nil
}
