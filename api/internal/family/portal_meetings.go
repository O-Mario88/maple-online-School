package family

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
)

const (
	bookingWeeks       = 2
	defaultMeetingType = "Parent–Teacher Meeting"
	defaultMeetingMode = "video"
	meetingColumns     = `id, teacher_name, subject, child_label, meeting_type, mode, when_label, status, avatar_asset`
)

// errNoSuchTeacher says the parent named a teacher who doesn't teach their children on Maple.
var errNoSuchTeacher = errors.New("not one of the family's teachers")

var bookingModes = []BookingMode{
	{Key: "video", Label: "Video Call", Icon: "video"},
	{Key: "phone", Label: "Phone Call", Icon: "phone"},
	{Key: "person", Label: "In-Person\n(at school)", Icon: "inPerson"},
}

// weekdaySlots are the times a parent may ask for, Monday to Friday.
var weekdaySlots = [][]string{
	{"10:00 AM", "11:00 AM", "2:00 PM"}, {"3:00 PM", "4:00 PM"}, {"10:00 AM", "1:00 PM"}, {"11:00 AM", "3:00 PM"}, {"10:00 AM", "2:00 PM"},
}

// bookingConfig offers the two school weeks after this one, so every time a parent asks for is still ahead. The
// teacher is filled in from the family's own.
func bookingConfig(now time.Time) ParentBookingConfig {
	monday := now.AddDate(0, 0, 7-(int(now.Weekday())+6)%7)
	weeks := make([]BookingWeek, bookingWeeks)
	for w := range weeks {
		start := monday.AddDate(0, 0, 7*w)
		days := make([]BookingDay, len(weekdaySlots))
		for i, slots := range weekdaySlots {
			at := start.AddDate(0, 0, i)
			days[i] = BookingDay{Dow: at.Format("Mon"), Date: at.Format("2 Jan"), Year: at.Year(), Slots: slots}
		}
		end := start.AddDate(0, 0, len(weekdaySlots)-1)
		weeks[w] = BookingWeek{Range: start.Format("Jan 2") + " – " + end.Format("Jan 2, 2006"), Days: days}
	}
	return ParentBookingConfig{
		Types: []string{defaultMeetingType, "Progress Review", "Wellbeing Check-in"},
		Range: weeks[0].Range, Days: weeks[0].Days, Weeks: weeks, Modes: bookingModes,
	}
}

// teacherThread is the parent's conversation with the named teacher, or the one that starts when they write to them.
func (s *PostgresStore) teacherThread(ctx context.Context, userID int64, teacher string) (ParentMessageThread, error) {
	resp, err := s.ParentMessages(ctx, userID)
	if err != nil {
		return ParentMessageThread{}, err
	}
	for _, t := range resp.Threads {
		if t.Kind == "teacher" && t.Name == teacher {
			return t, nil
		}
	}
	for _, c := range resp.Contacts {
		if c.Name == teacher {
			return ParentMessageThread{ID: c.Thread, Kind: "teacher", Name: c.Name, Avatar: c.Avatar, Subject: c.Detail, Child: c.Child}, nil
		}
	}
	return ParentMessageThread{}, errNoSuchTeacher
}

func scanMeeting(row pgx.Row) (ParentMeeting, error) {
	var m ParentMeeting
	var avatar string
	err := row.Scan(&m.ID, &m.Teacher, &m.Subject, &m.Child, &m.MeetingType, &m.Mode, &m.When, &m.Status, &avatar)
	m.Avatar = assetPath(avatar)
	return m, err
}

func modeLabel(key string) string {
	for _, m := range bookingModes {
		if m.Key == key {
			return strings.ToLower(strings.ReplaceAll(m.Label, "\n", " "))
		}
	}
	return key
}

// BookParentMeeting asks one of the family's teachers for a meeting: the request goes into their conversation, where
// the teacher answers it, and waits in the parent's meetings as Requested.
func (s *PostgresStore) BookParentMeeting(ctx context.Context, userID int64, in BookMeetingInput) (ParentMeeting, error) {
	thread, err := s.teacherThread(ctx, userID, strings.TrimSpace(in.Teacher))
	if err != nil {
		return ParentMeeting{}, err
	}
	kind, mode, when := strings.TrimSpace(in.MeetingType), strings.TrimSpace(in.Mode), strings.TrimSpace(in.When)
	if kind == "" {
		kind = defaultMeetingType
	}
	if mode == "" {
		mode = defaultMeetingMode
	}
	ask := fmt.Sprintf("Meeting request: %s (%s) on %s. Does this time work for you?", kind, modeLabel(mode), when)
	if _, err := s.SendParentMessage(ctx, userID, thread.ID, SendParentMessageInput{Text: ask}); err != nil {
		return ParentMeeting{}, err
	}
	m, err := scanMeeting(s.pool.QueryRow(ctx, `
		INSERT INTO parent_teacher_meetings (parent_user_id, teacher_name, subject, child_label, meeting_type, mode, when_label, status, avatar_asset)
		VALUES ($1, $2, $3, $4, $5, $6, $7, 'Requested', $8)
		ON CONFLICT (parent_user_id, teacher_name, when_label) DO UPDATE SET
			meeting_type = EXCLUDED.meeting_type,
			mode = EXCLUDED.mode,
			status = 'Requested',
			updated_at = NOW()
		RETURNING `+meetingColumns, userID, thread.Name, thread.Subject, thread.Child, kind, mode, when, thread.Avatar))
	if err != nil {
		return ParentMeeting{}, fmt.Errorf("book meeting: %w", err)
	}
	return m, nil
}

// UpdateParentMeeting moves or cancels the parent's own meeting and tells the teacher.
func (s *PostgresStore) UpdateParentMeeting(ctx context.Context, userID, meetingID int64, patch MeetingPatch) (ParentMeeting, error) {
	was, err := s.parentMeeting(ctx, userID, meetingID)
	if err != nil {
		return ParentMeeting{}, err
	}
	m, err := scanMeeting(s.pool.QueryRow(ctx, `
		UPDATE parent_teacher_meetings
		   SET when_label = COALESCE($3, when_label),
		       mode = COALESCE($4, mode),
		       status = COALESCE($5, status),
		       updated_at = NOW()
		 WHERE id = $1 AND parent_user_id = $2
		 RETURNING `+meetingColumns, meetingID, userID, patch.When, patch.Mode, patch.Status))
	if err != nil {
		return ParentMeeting{}, fmt.Errorf("update meeting: %w", err)
	}
	switch {
	case m.Status == "Cancelled" && was.Status != "Cancelled":
		err = s.tellTeacher(ctx, userID, m.Teacher, cancelledText(was))
	case m.When != was.When:
		err = s.tellTeacher(ctx, userID, m.Teacher, fmt.Sprintf("Could we move our meeting from %s to %s?", was.When, m.When))
	}
	return m, err
}

// DeleteParentMeeting cancels the parent's own meeting and tells the teacher.
func (s *PostgresStore) DeleteParentMeeting(ctx context.Context, userID, meetingID int64) error {
	was, err := s.parentMeeting(ctx, userID, meetingID)
	if err != nil {
		return err
	}
	if _, err := s.pool.Exec(ctx, `DELETE FROM parent_teacher_meetings WHERE id = $1 AND parent_user_id = $2`, meetingID, userID); err != nil {
		return fmt.Errorf("delete meeting: %w", err)
	}
	return s.tellTeacher(ctx, userID, was.Teacher, cancelledText(was))
}

func cancelledText(m ParentMeeting) string {
	return fmt.Sprintf("I have cancelled our meeting on %s.", m.When)
}

func (s *PostgresStore) parentMeeting(ctx context.Context, userID, meetingID int64) (ParentMeeting, error) {
	m, err := scanMeeting(s.pool.QueryRow(ctx, `SELECT `+meetingColumns+` FROM parent_teacher_meetings
		WHERE id = $1 AND parent_user_id = $2`, meetingID, userID))
	if errors.Is(err, pgx.ErrNoRows) {
		return ParentMeeting{}, ErrNotFound
	}
	if err != nil {
		return ParentMeeting{}, fmt.Errorf("load meeting: %w", err)
	}
	return m, nil
}

// tellTeacher writes into the parent's conversation with the teacher; a teacher the family no longer has isn't told.
func (s *PostgresStore) tellTeacher(ctx context.Context, userID int64, teacher, text string) error {
	thread, err := s.teacherThread(ctx, userID, teacher)
	if errors.Is(err, errNoSuchTeacher) {
		return nil
	}
	if err != nil {
		return err
	}
	_, err = s.SendParentMessage(ctx, userID, thread.ID, SendParentMessageInput{Text: text})
	return err
}
