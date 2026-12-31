package family

import (
	"context"
	"errors"
	"fmt"
	"strconv"
	"strings"
	"time"

	"github.com/jackc/pgx/v5/pgtype"

	"github.com/O-Mario88/maple-online-School/api/internal/messages"
)

// The conversations kept in the messages package (msg_threads), in the shape the parent's Messages design draws:
// those from teachers' pages, where parents needn't confirm but see every message between their children and
// teachers (Edwin, 18 Dec 2026), and those the child's school staff and the parent have about the child. Writes go
// back to that package, which checks access and safety.

const (
	directKeyPrefix = "dm-"
	directThreads   = 50
	previewChars    = 42
)

var kampala = func() *time.Location {
	if loc, err := time.LoadLocation("Africa/Kampala"); err == nil {
		return loc
	}
	return time.FixedZone("EAT", 3*60*60)
}()

// directKey is the thread key the parent's Messages page uses for a direct conversation.
func directKey(id int64) string { return directKeyPrefix + strconv.FormatInt(id, 10) }

// directID reads a direct conversation's id from a thread key; ok is false for the design's own threads.
func directID(key string) (int64, bool) {
	if !strings.HasPrefix(key, directKeyPrefix) {
		return 0, false
	}
	id, err := strconv.ParseInt(strings.TrimPrefix(key, directKeyPrefix), 10, 64)
	return id, err == nil && id > 0
}

func timeLabel(t time.Time, now time.Time) string {
	t, now = t.In(kampala), now.In(kampala)
	if t.Year() == now.Year() && t.YearDay() == now.YearDay() {
		return t.Format("3:04 PM")
	}
	return t.Format("2 Jan")
}

func firstName(full string) string {
	if f := strings.Fields(full); len(f) > 0 {
		return f[0]
	}
	return full
}

func shortPreview(text string) string {
	r := []rune(text)
	if len(r) > previewChars {
		return string(r[:previewChars-3]) + "..."
	}
	return text
}

type directThread struct {
	id, student, staff         int64
	child, teacher, photo, lvl string
	subject, topic             string
	unread                     int
}

// childLabel is the child as the parent's Messages design writes them, "Daniel (O-Level)", when the portal knows
// their level; otherwise their name.
func (d directThread) childLabel() string {
	if d.lvl == "" {
		return d.child
	}
	return firstName(d.child) + " (" + d.lvl + ")"
}

// parentsThreads picks, among msg_threads t, parent $1's own direct conversations, those of the children linked to
// them, and what the school's staff and the family write about a child whose link the school has approved: the same
// parents the messages package lets write in each.
const parentsThreads = `((t.kind = 'direct' AND t.student_id = $1) OR EXISTS (
		         SELECT 1 FROM parent_portal_parentstudentlink l
		         JOIN accounts_parentprofile pp ON pp.id = l.parent_profile_id
		         JOIN accounts_studentprofile sp ON sp.id = l.student_profile_id
		         WHERE pp.user_id = $1 AND sp.user_id = t.student_id
		           AND CASE t.kind WHEN 'direct' THEN l.consent_status NOT IN ('revoked', 'declined') ELSE l.consent_status = 'approved' END))`

// taughtSubject is what t's teacher teaches t's learner, and nothing for a head who teaches them no subject. A
// conversation from a teacher's own page is Maple's.
const taughtSubject = `CASE t.kind WHEN 'direct' THEN 'Maple' ELSE COALESCE((
		         SELECT s.name FROM classes_class c
		           JOIN classes_classenrollment e ON e.enrolled_class_id = c.id AND e.student_id = t.student_id AND e.status = 'active'
		           JOIN institutions_institutionsubject i ON i.id = c.institution_subject_id
		           JOIN curriculum_subject s ON s.id = i.subject_id
		          WHERE c.teacher_id = t.staff_id ORDER BY c.id LIMIT 1), '') END`

// unreadMessages counts what the parent hasn't read on their Messages page, in its own threads and in the direct ones.
func (s *PostgresStore) unreadMessages(ctx context.Context, parent int64) (int, error) {
	var n int
	if err := s.pool.QueryRow(ctx, `
		SELECT (SELECT COALESCE(SUM(unread_count), 0) FROM parent_message_threads WHERE parent_user_id = $1)
		     + (SELECT count(*) FROM msg_threads t
		          JOIN msg_messages m ON m.thread_id = t.id AND m.author_id <> $1
		          LEFT JOIN msg_thread_state ts ON ts.thread_id = t.id AND ts.user_id = $1
		         WHERE `+parentsThreads+` AND (ts.last_read_at IS NULL OR m.created_at > ts.last_read_at))`, parent).Scan(&n); err != nil {
		return 0, fmt.Errorf("count unread messages: %w", err)
	}
	return n, nil
}

// loadDirect adds the conversations parentsThreads picks to the top of resp, newest first.
func (s *PostgresStore) loadDirect(ctx context.Context, parent int64, resp *ParentMessagesResponse) error {
	rows, err := s.pool.Query(ctx, `
		SELECT t.id, t.student_id, t.staff_id, su.full_name, st.full_name, COALESCE(st.photo_key, ''),
		       `+taughtSubject+`, CASE t.kind WHEN 'direct' THEN '' ELSE t.subject END,
		       COALESCE((SELECT c.level_label FROM parent_portal_children c
		                  WHERE c.parent_user_id = $1 AND c.student_user_id = t.student_id ORDER BY c.id LIMIT 1), ''),
		       (SELECT count(*) FROM msg_messages m WHERE m.thread_id = t.id AND m.author_id <> $1
		          AND (ts.last_read_at IS NULL OR m.created_at > ts.last_read_at))::int
		  FROM msg_threads t
		  JOIN accounts_user su ON su.id = t.student_id
		  JOIN accounts_user st ON st.id = t.staff_id
		  LEFT JOIN msg_thread_state ts ON ts.thread_id = t.id AND ts.user_id = $1
		 WHERE `+parentsThreads+`
		 ORDER BY t.last_message_at DESC, t.id DESC
		 LIMIT $2`, parent, directThreads)
	if err != nil {
		return fmt.Errorf("load direct threads: %w", err)
	}
	var threads []directThread
	for rows.Next() {
		var d directThread
		if err := rows.Scan(&d.id, &d.student, &d.staff, &d.child, &d.teacher, &d.photo, &d.subject, &d.topic, &d.lvl, &d.unread); err != nil {
			rows.Close()
			return err
		}
		threads = append(threads, d)
	}
	rows.Close()
	if err := rows.Err(); err != nil || len(threads) == 0 {
		return err
	}
	ids := make([]int64, len(threads))
	byID := map[int64]directThread{}
	for i, d := range threads {
		ids[i] = d.id
		byID[d.id] = d
	}
	now := time.Now()
	last := map[int64]ParentChatMessage{}
	mRows, err := s.pool.Query(ctx, `
		SELECT m.id, m.thread_id, m.author_id, u.full_name, m.body, m.created_at,
		       COALESCE(f.media_id::text, ''), COALESCE(f.name, ''), COALESCE(mf.size_bytes, 0)
		  FROM msg_messages m JOIN accounts_user u ON u.id = m.author_id
		  LEFT JOIN msg_message_files f ON f.message_id = m.id
		  LEFT JOIN media_files mf ON mf.id = f.media_id
		 WHERE m.thread_id = ANY($1)
		 ORDER BY m.created_at, m.id`, ids)
	if err != nil {
		return fmt.Errorf("load direct messages: %w", err)
	}
	defer mRows.Close()
	for mRows.Next() {
		var thread, author int64
		var name, media, fileName string
		var bytes int64
		var at pgtype.Timestamptz
		var msg ParentChatMessage
		if err := mRows.Scan(&msg.ID, &thread, &author, &name, &msg.Text, &at, &media, &fileName, &bytes); err != nil {
			return err
		}
		msg.File = s.sentFile(media, fileName, bytes)
		d := byID[thread]
		msg.Time = timeLabel(at.Time, now)
		switch author {
		case parent:
			msg.From = "me"
		case d.staff:
			msg.From = "teacher"
		case d.student:
			msg.From, msg.By = "child", firstName(name)
		default:
			msg.From, msg.By = "family", firstName(name)
		}
		key := directKey(thread)
		resp.MessagesByThread[key] = append(resp.MessagesByThread[key], msg)
		last[thread] = msg
	}
	if err := mRows.Err(); err != nil {
		return err
	}
	list := make([]ParentMessageThread, 0, len(threads)+len(resp.Threads))
	for _, d := range threads {
		t := ParentMessageThread{
			ID: directKey(d.id), Kind: "teacher", Name: d.teacher, Subject: d.subject, Topic: d.topic,
			Preview: shortPreview(last[d.id].Text), PreviewLong: last[d.id].Text, Time: last[d.id].Time, Unread: d.unread,
		}
		if d.student != parent {
			t.Child = d.childLabel()
		}
		if d.photo != "" {
			t.Avatar = assetPath(d.photo)
		}
		if _, ok := resp.MessagesByThread[t.ID]; !ok {
			resp.MessagesByThread[t.ID] = []ParentChatMessage{}
		}
		resp.Me.UnreadMessages += d.unread
		list = append(list, t)
	}
	resp.Threads = append(list, resp.Threads...)
	resp.Teachers = withDirectTeachers(resp.Teachers, list)
	return nil
}

// withDirectTeachers adds the teachers of the direct conversations to those the parent can message or meet, once each.
func withDirectTeachers(teachers []ParentTeacherSummary, direct []ParentMessageThread) []ParentTeacherSummary {
	seen := map[string]bool{}
	for _, t := range teachers {
		seen[t.Name] = true
	}
	out := append([]ParentTeacherSummary{}, teachers...)
	for _, t := range direct {
		if !seen[t.Name] {
			seen[t.Name] = true
			out = append(out, ParentTeacherSummary{Name: t.Name, Detail: t.Child, Avatar: t.Avatar})
		}
	}
	return out
}

// sentFile is a file sent in a direct conversation, with a link to it.
func (s *PostgresStore) sentFile(media, name string, bytes int64) *MessageFile {
	if media == "" || s.photos == nil {
		return nil
	}
	return &MessageFile{Name: name, Size: sizeLabel(bytes), URL: s.photos.File(media)}
}

// sizeLabel writes a size as the page shows it: "240 KB", "1.2 MB".
func sizeLabel(bytes int64) string {
	const kb, mb = 1000, 1000 * 1000
	if bytes >= mb {
		return fmt.Sprintf("%.1f MB", float64(bytes)/mb)
	}
	return fmt.Sprintf("%d KB", max(1, (bytes+kb/2)/kb))
}

// sendDirect writes the parent's message, and the file sent with it, into a direct conversation through the messages
// package.
func (s *PostgresStore) sendDirect(ctx context.Context, parent, id int64, in SendParentMessageInput) (ParentChatMessage, error) {
	var name string
	if err := s.pool.QueryRow(ctx, `SELECT full_name FROM accounts_user WHERE id = $1`, parent).Scan(&name); err != nil {
		return ParentChatMessage{}, fmt.Errorf("load name: %w", err)
	}
	err := messages.NewPostgresStore(s.pool).ReplyWithFile(ctx, parent, name, id, strings.TrimSpace(in.Text), in.file())
	if errors.Is(err, messages.ErrNotFound) || errors.Is(err, messages.ErrReadOnly) {
		return ParentChatMessage{}, ErrNotFound
	}
	if err != nil {
		return ParentChatMessage{}, err
	}
	return s.lastSent(ctx, parent, id)
}

// lastSent is the message the parent has just sent in a conversation.
func (s *PostgresStore) lastSent(ctx context.Context, parent, id int64) (ParentChatMessage, error) {
	msg := ParentChatMessage{From: "me", Thread: directKey(id)}
	var at pgtype.Timestamptz
	var media, fileName string
	var bytes int64
	if err := s.pool.QueryRow(ctx, `SELECT m.id, m.body, m.created_at, COALESCE(f.media_id::text, ''), COALESCE(f.name, ''), COALESCE(mf.size_bytes, 0)
		FROM msg_messages m LEFT JOIN msg_message_files f ON f.message_id = m.id LEFT JOIN media_files mf ON mf.id = f.media_id
		WHERE m.thread_id = $1 AND m.author_id = $2 ORDER BY m.id DESC LIMIT 1`, id, parent).Scan(&msg.ID, &msg.Text, &at, &media, &fileName, &bytes); err != nil {
		return ParentChatMessage{}, fmt.Errorf("reload message: %w", err)
	}
	msg.File = s.sentFile(media, fileName, bytes)
	msg.Time = timeLabel(at.Time, time.Now())
	return msg, nil
}

// readDirect marks a direct conversation read for the parent.
func (s *PostgresStore) readDirect(ctx context.Context, parent, id int64) error {
	_, err := messages.NewPostgresStore(s.pool).UpdateState(ctx, parent, id, messages.ThreadStateInput{MarkRead: true})
	if errors.Is(err, messages.ErrNotFound) {
		return ErrNotFound
	}
	return err
}
