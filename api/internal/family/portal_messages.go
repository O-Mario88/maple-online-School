package family

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/messages"
)

const messagesPrefix = "/api/v1/family/messages/"

type MessageFile struct {
	Name string `json:"name"`
	Size string `json:"size"`
}

type ParentChatMessage struct {
	ID    int64        `json:"id"`
	From  string       `json:"from"`
	Text  string       `json:"text"`
	Time  string       `json:"time"`
	Voice string       `json:"voice,omitempty"`
	File  *MessageFile `json:"file,omitempty"`
	// By names a writer who is neither the parent nor the teacher (the child, another parent) in a conversation
	// from a teacher's page; From is then "child" or "family".
	By string `json:"by,omitempty"`
}

type ParentMessageThread struct {
	ID          string `json:"id"`
	Kind        string `json:"kind"`
	Name        string `json:"name"`
	Avatar      string `json:"avatar,omitempty"`
	Subject     string `json:"subject,omitempty"`
	Child       string `json:"child,omitempty"`
	Preview     string `json:"preview"`
	PreviewLong string `json:"preview_long"`
	Time        string `json:"time"`
	Unread      int    `json:"unread"`
	Online      bool   `json:"online"`
}

type BookingDay struct {
	Dow   string   `json:"dow"`
	Date  string   `json:"date"`
	Slots []string `json:"slots"`
}

type BookingMode struct {
	Key   string `json:"key"`
	Label string `json:"label"`
	Icon  string `json:"icon"`
}

type ParentBookingConfig struct {
	Teacher string        `json:"teacher"`
	Types   []string      `json:"types"`
	Range   string        `json:"range"`
	Days    []BookingDay  `json:"days"`
	Modes   []BookingMode `json:"modes"`
}

type ParentMeeting struct {
	ID          int64  `json:"id"`
	Teacher     string `json:"teacher"`
	Subject     string `json:"subject"`
	Child       string `json:"child"`
	MeetingType string `json:"meeting_type"`
	Mode        string `json:"mode"`
	When        string `json:"when"`
	Status      string `json:"status"`
	Avatar      string `json:"avatar"`
}

type ParentAnnouncement struct {
	ID    int64  `json:"id"`
	Title string `json:"title"`
	Body  string `json:"body"`
	Date  string `json:"date"`
	Icon  string `json:"icon"`
	Tone  string `json:"tone"`
}

type ParentTeacherSummary struct {
	Name   string `json:"name"`
	Detail string `json:"detail"`
	Avatar string `json:"avatar"`
}

type ParentMessagesResponse struct {
	Me               PortalMe                       `json:"me"`
	Children         []PortalChild                  `json:"children"`
	Threads          []ParentMessageThread          `json:"threads"`
	MessagesByThread map[string][]ParentChatMessage `json:"messages_by_thread"`
	Booking          ParentBookingConfig            `json:"booking"`
	Meetings         []ParentMeeting                `json:"meetings"`
	Announcements    []ParentAnnouncement           `json:"announcements"`
	Teachers         []ParentTeacherSummary         `json:"teachers"`
	HelpArt          string                         `json:"help_art"`
}

type SendParentMessageInput struct {
	Text     string `json:"text"`
	FileName string `json:"file_name,omitempty"`
	FileSize string `json:"file_size,omitempty"`
}

type BookMeetingInput struct {
	Teacher     string `json:"teacher"`
	Subject     string `json:"subject"`
	Child       string `json:"child"`
	MeetingType string `json:"meeting_type"`
	Mode        string `json:"mode"`
	When        string `json:"when"`
}

type MeetingPatch struct {
	When   *string `json:"when"`
	Mode   *string `json:"mode"`
	Status *string `json:"status"`
}

func defaultBookingConfig(teacher string) ParentBookingConfig {
	if teacher == "" {
		teacher = "Ms. Sarah N."
	}
	return ParentBookingConfig{
		Teacher: teacher,
		Types:   []string{"Parent–Teacher Meeting", "Progress Review", "Wellbeing Check-in"},
		Range:   "Oct 27 – Oct 31, 2026",
		Days: []BookingDay{
			{Dow: "Mon", Date: "27 Oct", Slots: []string{"10:00 AM", "11:00 AM", "2:00 PM"}},
			{Dow: "Tue", Date: "28 Oct", Slots: []string{"3:00 PM", "4:00 PM"}},
			{Dow: "Wed", Date: "29 Oct", Slots: []string{"10:00 AM", "1:00 PM"}},
			{Dow: "Thu", Date: "30 Oct", Slots: []string{"11:00 AM", "3:00 PM"}},
			{Dow: "Fri", Date: "31 Oct", Slots: []string{"10:00 AM", "2:00 PM"}},
		},
		Modes: []BookingMode{
			{Key: "video", Label: "Video Call", Icon: "video"},
			{Key: "phone", Label: "Phone Call", Icon: "phone"},
			{Key: "person", Label: "In-Person\n(at school)", Icon: "inPerson"},
		},
	}
}

func (s *PostgresStore) ParentMessages(ctx context.Context, userID int64) (ParentMessagesResponse, error) {
	me, _, err := s.loadPortalMeAndPrefs(ctx, userID)
	if err != nil {
		return ParentMessagesResponse{}, err
	}
	children, err := s.loadPortalChildren(ctx, userID)
	if err != nil {
		return ParentMessagesResponse{}, err
	}

	resp := ParentMessagesResponse{
		Me:               me,
		Children:         children,
		Threads:          []ParentMessageThread{},
		MessagesByThread: map[string][]ParentChatMessage{},
		Booking:          defaultBookingConfig("Ms. Sarah N."),
		Meetings:         []ParentMeeting{},
		Announcements:    []ParentAnnouncement{},
		Teachers:         []ParentTeacherSummary{},
		HelpArt:          assetPath("parent/pp-help-art.png"),
	}

	// Threads
	threadIDMap := map[int64]string{}
	tRows, err := s.pool.Query(ctx, `
		SELECT id, thread_key, kind, name, avatar_asset, subject, child_label,
		       preview, preview_long, time_label, unread_count, online
		  FROM parent_message_threads
		 WHERE parent_user_id = $1
		 ORDER BY sort_order, id`, userID)
	if err != nil {
		return resp, fmt.Errorf("load message threads: %w", err)
	}
	defer tRows.Close()

	totalUnread := 0
	for tRows.Next() {
		var dbID int64
		var t ParentMessageThread
		var avatar string
		if err := tRows.Scan(&dbID, &t.ID, &t.Kind, &t.Name, &avatar, &t.Subject, &t.Child,
			&t.Preview, &t.PreviewLong, &t.Time, &t.Unread, &t.Online); err != nil {
			return resp, err
		}
		if avatar != "" {
			t.Avatar = assetPath(avatar)
		}
		totalUnread += t.Unread
		threadIDMap[dbID] = t.ID
		resp.Threads = append(resp.Threads, t)
		resp.MessagesByThread[t.ID] = []ParentChatMessage{}

		if t.Kind == "teacher" {
			detail := t.Subject
			if t.Child != "" {
				if detail != "" {
					detail += " • " + t.Child
				} else {
					detail = t.Child
				}
			}
			resp.Teachers = append(resp.Teachers, ParentTeacherSummary{
				Name:   t.Name,
				Detail: detail,
				Avatar: t.Avatar,
			})
		}
	}
	if err := tRows.Err(); err != nil {
		return resp, err
	}
	resp.Me.UnreadMessages = totalUnread
	if len(resp.Teachers) > 0 {
		resp.Booking.Teacher = resp.Teachers[0].Name
	}

	// Messages per thread
	mRows, err := s.pool.Query(ctx, `
		SELECT m.id, m.thread_id, m.sender_side, m.body, m.time_label, m.voice_duration, m.file_name, m.file_size
		  FROM parent_chat_messages m
		  JOIN parent_message_threads t ON t.id = m.thread_id
		 WHERE t.parent_user_id = $1
		 ORDER BY m.sort_order, m.id`, userID)
	if err != nil {
		return resp, fmt.Errorf("load chat messages: %w", err)
	}
	defer mRows.Close()
	for mRows.Next() {
		var msg ParentChatMessage
		var dbThreadID int64
		var fName, fSize string
		if err := mRows.Scan(&msg.ID, &dbThreadID, &msg.From, &msg.Text, &msg.Time, &msg.Voice, &fName, &fSize); err != nil {
			return resp, err
		}
		if fName != "" {
			msg.File = &MessageFile{Name: fName, Size: fSize}
		}
		if key, ok := threadIDMap[dbThreadID]; ok {
			resp.MessagesByThread[key] = append(resp.MessagesByThread[key], msg)
		}
	}
	if err := mRows.Err(); err != nil {
		return resp, err
	}

	if err := s.loadDirect(ctx, userID, &resp); err != nil {
		return resp, err
	}

	// Meetings
	mtRows, err := s.pool.Query(ctx, `
		SELECT id, teacher_name, subject, child_label, meeting_type, mode, when_label, status, avatar_asset
		  FROM parent_teacher_meetings
		 WHERE parent_user_id = $1 AND status <> 'Cancelled'
		 ORDER BY id DESC`, userID)
	if err != nil {
		return resp, fmt.Errorf("load meetings: %w", err)
	}
	defer mtRows.Close()
	for mtRows.Next() {
		var m ParentMeeting
		var avatar string
		if err := mtRows.Scan(&m.ID, &m.Teacher, &m.Subject, &m.Child, &m.MeetingType, &m.Mode, &m.When, &m.Status, &avatar); err != nil {
			return resp, err
		}
		if avatar == "" {
			avatar = "parent/pp-sarah.png"
		}
		m.Avatar = assetPath(avatar)
		resp.Meetings = append(resp.Meetings, m)
	}
	if err := mtRows.Err(); err != nil {
		return resp, err
	}

	// Announcements
	aRows, err := s.pool.Query(ctx, `
		SELECT id, title, body, date_label, icon, tone
		  FROM parent_school_announcements
		 WHERE parent_user_id = $1
		 ORDER BY sort_order, id`, userID)
	if err != nil {
		return resp, fmt.Errorf("load announcements: %w", err)
	}
	defer aRows.Close()
	for aRows.Next() {
		var a ParentAnnouncement
		if err := aRows.Scan(&a.ID, &a.Title, &a.Body, &a.Date, &a.Icon, &a.Tone); err != nil {
			return resp, err
		}
		resp.Announcements = append(resp.Announcements, a)
	}
	if err := aRows.Err(); err != nil {
		return resp, err
	}

	return resp, nil
}

func (s *PostgresStore) SendParentMessage(ctx context.Context, userID int64, threadKey string, in SendParentMessageInput) (ParentChatMessage, error) {
	if id, ok := directID(threadKey); ok {
		return s.sendDirect(ctx, userID, id, in.Text)
	}
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return ParentChatMessage{}, err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	var threadID int64
	err = tx.QueryRow(ctx, `SELECT id FROM parent_message_threads WHERE parent_user_id = $1 AND thread_key = $2`, userID, threadKey).Scan(&threadID)
	if errors.Is(err, pgx.ErrNoRows) {
		return ParentChatMessage{}, ErrNotFound
	}
	if err != nil {
		return ParentChatMessage{}, err
	}

	nowLbl := time.Now().Format("3:04 PM")
	text := strings.TrimSpace(in.Text)
	fName := strings.TrimSpace(in.FileName)
	fSize := strings.TrimSpace(in.FileSize)
	if fName != "" && fSize == "" {
		fSize = "PDF"
	}

	var msg ParentChatMessage
	err = tx.QueryRow(ctx, `
		INSERT INTO parent_chat_messages (thread_id, sender_side, body, time_label, file_name, file_size, sort_order)
		VALUES ($1, 'me', $2, $3, $4, $5,
		        COALESCE((SELECT MAX(sort_order) + 1 FROM parent_chat_messages WHERE thread_id = $1), 1))
		RETURNING id, sender_side, body, time_label`,
		threadID, text, nowLbl, fName, fSize,
	).Scan(&msg.ID, &msg.From, &msg.Text, &msg.Time)
	if err != nil {
		return ParentChatMessage{}, fmt.Errorf("insert chat message: %w", err)
	}
	if fName != "" {
		msg.File = &MessageFile{Name: fName, Size: fSize}
	}

	shortPreview := text
	if len(shortPreview) > 42 {
		shortPreview = shortPreview[:39] + "..."
	}
	if _, err := tx.Exec(ctx, `
		UPDATE parent_message_threads
		   SET preview = $2, preview_long = $3, time_label = $4, unread_count = 0, updated_at = NOW()
		 WHERE id = $1`, threadID, shortPreview, text, nowLbl); err != nil {
		return ParentChatMessage{}, err
	}

	if err := tx.Commit(ctx); err != nil {
		return ParentChatMessage{}, err
	}
	return msg, nil
}

func (s *PostgresStore) MarkParentThreadRead(ctx context.Context, userID int64, threadKey string) error {
	if id, ok := directID(threadKey); ok {
		return s.readDirect(ctx, userID, id)
	}
	tag, err := s.pool.Exec(ctx, `
		UPDATE parent_message_threads
		   SET unread_count = 0, updated_at = NOW()
		 WHERE parent_user_id = $1 AND thread_key = $2`, userID, threadKey)
	if err != nil {
		return err
	}
	if tag.RowsAffected() == 0 {
		return ErrNotFound
	}
	return nil
}

func (s *PostgresStore) BookParentMeeting(ctx context.Context, userID int64, in BookMeetingInput) (ParentMeeting, error) {
	teacher := strings.TrimSpace(in.Teacher)
	if teacher == "" {
		teacher = "Ms. Sarah N."
	}
	subject := strings.TrimSpace(in.Subject)
	child := strings.TrimSpace(in.Child)
	mType := strings.TrimSpace(in.MeetingType)
	if mType == "" {
		mType = "Parent–Teacher Meeting"
	}
	mode := strings.TrimSpace(in.Mode)
	if mode == "" {
		mode = "video"
	}
	when := strings.TrimSpace(in.When)

	// Look up teacher avatar/subject/child from threads if omitted.
	var avatar string
	_ = s.pool.QueryRow(ctx, `
		SELECT avatar_asset, COALESCE(NULLIF($3, ''), subject), COALESCE(NULLIF($4, ''), child_label)
		  FROM parent_message_threads
		 WHERE parent_user_id = $1 AND name = $2
		 LIMIT 1`, userID, teacher, subject, child).Scan(&avatar, &subject, &child)
	if avatar == "" {
		avatar = "parent/pp-sarah.png"
	}
	if subject == "" {
		subject = "Mathematics"
	}
	if child == "" {
		child = "Daniel (O-Level)"
	}

	var m ParentMeeting
	err := s.pool.QueryRow(ctx, `
		INSERT INTO parent_teacher_meetings (parent_user_id, teacher_name, subject, child_label, meeting_type, mode, when_label, status, avatar_asset)
		VALUES ($1, $2, $3, $4, $5, $6, $7, 'Confirmed', $8)
		ON CONFLICT (parent_user_id, teacher_name, when_label) DO UPDATE SET
			meeting_type = EXCLUDED.meeting_type,
			mode = EXCLUDED.mode,
			status = 'Confirmed',
			updated_at = NOW()
		RETURNING id, teacher_name, subject, child_label, meeting_type, mode, when_label, status, avatar_asset`,
		userID, teacher, subject, child, mType, mode, when, avatar,
	).Scan(&m.ID, &m.Teacher, &m.Subject, &m.Child, &m.MeetingType, &m.Mode, &m.When, &m.Status, &avatar)
	if err != nil {
		return ParentMeeting{}, fmt.Errorf("book meeting: %w", err)
	}
	m.Avatar = assetPath(avatar)
	return m, nil
}

func (s *PostgresStore) UpdateParentMeeting(ctx context.Context, userID, meetingID int64, patch MeetingPatch) (ParentMeeting, error) {
	var m ParentMeeting
	var avatar string
	err := s.pool.QueryRow(ctx, `
		UPDATE parent_teacher_meetings
		   SET when_label = COALESCE($3, when_label),
		       mode = COALESCE($4, mode),
		       status = COALESCE($5, status),
		       updated_at = NOW()
		 WHERE id = $1 AND parent_user_id = $2
		 RETURNING id, teacher_name, subject, child_label, meeting_type, mode, when_label, status, avatar_asset`,
		meetingID, userID, patch.When, patch.Mode, patch.Status,
	).Scan(&m.ID, &m.Teacher, &m.Subject, &m.Child, &m.MeetingType, &m.Mode, &m.When, &m.Status, &avatar)
	if errors.Is(err, pgx.ErrNoRows) {
		return ParentMeeting{}, ErrNotFound
	}
	if err != nil {
		return ParentMeeting{}, fmt.Errorf("update meeting: %w", err)
	}
	if avatar == "" {
		avatar = "parent/pp-sarah.png"
	}
	m.Avatar = assetPath(avatar)
	return m, nil
}

func (s *PostgresStore) DeleteParentMeeting(ctx context.Context, userID, meetingID int64) error {
	tag, err := s.pool.Exec(ctx, `DELETE FROM parent_teacher_meetings WHERE id = $1 AND parent_user_id = $2`, meetingID, userID)
	if err != nil {
		return fmt.Errorf("delete meeting: %w", err)
	}
	if tag.RowsAffected() == 0 {
		return ErrNotFound
	}
	return nil
}

// ---- HTTP handlers for Parent Messages & Meeting Booker ---------------------

func (h *Handler) getMessages(w http.ResponseWriter, r *http.Request) {
	userID := identity.UserFrom(r.Context()).ID
	resp, err := h.store.ParentMessages(r.Context(), userID)
	if err != nil {
		serverError(w, "load parent messages", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, resp)
}

func (h *Handler) postMessage(w http.ResponseWriter, r *http.Request) {
	threadKey := strings.TrimSpace(chi.URLParam(r, "threadKey"))
	if threadKey == "" {
		httpx.WriteError(w, http.StatusNotFound, "not_found", "Conversation not found.")
		return
	}
	var in SendParentMessageInput
	if err := json.NewDecoder(r.Body).Decode(&in); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid_json", "Please provide a message.")
		return
	}
	if strings.TrimSpace(in.Text) == "" {
		httpx.WriteError(w, http.StatusBadRequest, "empty_message", "Message text is required.")
		return
	}
	userID := identity.UserFrom(r.Context()).ID
	msg, err := h.store.SendParentMessage(r.Context(), userID, threadKey, in)
	var held messages.HeldBack
	switch {
	case errors.As(err, &held):
		httpx.WriteError(w, http.StatusBadRequest, "held_back", held.Reason)
	case errors.Is(err, ErrNotFound):
		httpx.WriteError(w, http.StatusNotFound, "not_found", "Conversation not found.")
	case err != nil:
		serverError(w, "send parent message", err)
	default:
		httpx.WriteJSON(w, http.StatusCreated, msg)
	}
}

func (h *Handler) postThreadRead(w http.ResponseWriter, r *http.Request) {
	threadKey := strings.TrimSpace(chi.URLParam(r, "threadKey"))
	userID := identity.UserFrom(r.Context()).ID
	err := h.store.MarkParentThreadRead(r.Context(), userID, threadKey)
	switch {
	case errors.Is(err, ErrNotFound):
		httpx.WriteError(w, http.StatusNotFound, "not_found", "Conversation not found.")
	case err != nil:
		serverError(w, "mark thread read", err)
	default:
		httpx.WriteJSON(w, http.StatusOK, map[string]any{"read": true})
	}
}

func (h *Handler) postMeeting(w http.ResponseWriter, r *http.Request) {
	var in BookMeetingInput
	if err := json.NewDecoder(r.Body).Decode(&in); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid_json", "Please provide meeting details.")
		return
	}
	if strings.TrimSpace(in.When) == "" {
		httpx.WriteError(w, http.StatusBadRequest, "invalid_when", "Please pick a date and time slot.")
		return
	}
	userID := identity.UserFrom(r.Context()).ID
	m, err := h.store.BookParentMeeting(r.Context(), userID, in)
	if err != nil {
		serverError(w, "book meeting", err)
		return
	}
	httpx.WriteJSON(w, http.StatusCreated, m)
}

func (h *Handler) patchMeeting(w http.ResponseWriter, r *http.Request) {
	id, err := strconv.ParseInt(chi.URLParam(r, "id"), 10, 64)
	if err != nil || id <= 0 {
		httpx.WriteError(w, http.StatusNotFound, "not_found", "Meeting not found.")
		return
	}
	var in MeetingPatch
	if err := json.NewDecoder(r.Body).Decode(&in); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid_json", "Please provide valid meeting updates.")
		return
	}
	if in.Status != nil && *in.Status != "Confirmed" && *in.Status != "Rescheduled" && *in.Status != "Cancelled" {
		httpx.WriteError(w, http.StatusBadRequest, "invalid_status", "Invalid meeting status.")
		return
	}
	userID := identity.UserFrom(r.Context()).ID
	m, err := h.store.UpdateParentMeeting(r.Context(), userID, id, in)
	switch {
	case errors.Is(err, ErrNotFound):
		httpx.WriteError(w, http.StatusNotFound, "not_found", "Meeting not found.")
	case err != nil:
		serverError(w, "update meeting", err)
	default:
		httpx.WriteJSON(w, http.StatusOK, m)
	}
}

func (h *Handler) deleteMeeting(w http.ResponseWriter, r *http.Request) {
	id, err := strconv.ParseInt(chi.URLParam(r, "id"), 10, 64)
	if err != nil || id <= 0 {
		httpx.WriteError(w, http.StatusNotFound, "not_found", "Meeting not found.")
		return
	}
	userID := identity.UserFrom(r.Context()).ID
	err = h.store.DeleteParentMeeting(r.Context(), userID, id)
	switch {
	case errors.Is(err, ErrNotFound):
		httpx.WriteError(w, http.StatusNotFound, "not_found", "Meeting not found.")
	case err != nil:
		serverError(w, "delete meeting", err)
	default:
		w.WriteHeader(http.StatusNoContent)
	}
}
