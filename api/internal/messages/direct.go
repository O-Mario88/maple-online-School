package messages

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"slices"
	"strconv"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/inbox"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
	"github.com/O-Mario88/maple-online-School/api/internal/safety"
)

// Messages from a teacher's page (Edwin, 18 Dec 2026). Anyone signed in writes to the teacher from the page's
// Message button. A direct conversation is between the teacher and one other side: the learner it is about
// (msg_threads.student_id), or the adult who wrote when it is about no learner. Every parent linked to that
// learner takes part without confirming first, so parents see everything said between their child and the
// teacher. Every message passes the safety check in safety.go.

const directKind = "direct"

var (
	// ErrOwnPage is a teacher writing to their own page.
	ErrOwnPage = errors.New("own page")
)

// WhichChild is a parent of several children who didn't say which one the message is about; Children are the
// ones they may choose.
type WhichChild struct{ Children []Person }

func (WhichChild) Error() string { return "which child" }

// HeldBack is a message the safety check stopped; Reason is worded for the writer.
type HeldBack struct{ Reason string }

func (h HeldBack) Error() string { return "held back: " + h.Reason }

// PageMessage is a message written from a teacher's page; Student is the child a parent writes about.
type PageMessage struct {
	Body    string `json:"body"`
	Student int64  `json:"student"`
}

// side is who the teacher talks with: the writer, or the child a parent names.
func side(ctx context.Context, q *dbgen.Queries, writer int64, role string, student int64) (int64, error) {
	if role != "parent" {
		return writer, nil
	}
	rows, err := q.LinkedChildren(ctx, writer)
	if err != nil {
		return 0, fmt.Errorf("children: %w", err)
	}
	children := make([]Person, len(rows))
	for i, r := range rows {
		children[i] = Person{ID: r.StudentID, Name: r.FullName}
	}
	named := slices.ContainsFunc(children, func(c Person) bool { return c.ID == student })
	switch {
	case student != 0 && named:
		return student, nil
	case student != 0 || len(children) > 1:
		return 0, WhichChild{children}
	case len(children) == 1:
		return children[0].ID, nil
	}
	return writer, nil
}

// WritePage adds the writer's message to their conversation with the teacher behind handle, starting it if
// need be, and returns the conversation.
func (s *PostgresStore) WritePage(ctx context.Context, writer identity.User, handle string, in PageMessage) (int64, error) {
	if reason := safety.Check(in.Body); reason != "" {
		return 0, HeldBack{reason}
	}
	teacher, err := dbgen.New(s.pool).PageTeacher(ctx, handle)
	if errors.Is(err, pgx.ErrNoRows) {
		return 0, ErrNotFound
	}
	if err != nil {
		return 0, fmt.Errorf("teacher: %w", err)
	}
	if teacher.UserID == writer.ID {
		return 0, ErrOwnPage
	}
	return s.writeDirect(ctx, writer, teacher.UserID, "From "+teacher.FullName+"'s page", in)
}

// WriteTeacher adds a learner's message to their conversation with a teacher they already learn with, starting it if
// need be, and returns the conversation. The caller has checked that the teacher teaches the writer.
func (s *PostgresStore) WriteTeacher(ctx context.Context, writer identity.User, teacher int64, subject, body string) (int64, error) {
	if reason := safety.Check(body); reason != "" {
		return 0, HeldBack{reason}
	}
	var active bool
	err := s.pool.QueryRow(ctx, `SELECT is_active FROM accounts_user WHERE id = $1`, teacher).Scan(&active)
	if errors.Is(err, pgx.ErrNoRows) || (err == nil && !active) {
		return 0, ErrNotFound
	}
	if err != nil {
		return 0, fmt.Errorf("teacher: %w", err)
	}
	return s.writeDirect(ctx, writer, teacher, subject, PageMessage{Body: body})
}

func (s *PostgresStore) writeDirect(ctx context.Context, writer identity.User, teacher int64, subject string, in PageMessage) (int64, error) {
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return 0, fmt.Errorf("begin: %w", err)
	}
	defer func() { _ = tx.Rollback(ctx) }()
	q := dbgen.New(tx)
	other, err := side(ctx, q, writer.ID, writer.Role, in.Student)
	if err != nil {
		return 0, err
	}
	id, err := q.CreateDirectThread(ctx, dbgen.CreateDirectThreadParams{Student: other, Staff: teacher, Subject: subject, CreatedBy: writer.ID})
	if err != nil {
		return 0, fmt.Errorf("thread: %w", err)
	}
	if err := post(ctx, q, id, writer.ID, writer.FullName, in.Body, nil); err != nil {
		return 0, err
	}
	if err := q.MarkThreadRead(ctx, dbgen.MarkThreadReadParams{ThreadID: id, UserID: writer.ID}); err != nil {
		return 0, fmt.Errorf("mark read: %w", err)
	}
	return id, tx.Commit(ctx)
}

// directAccess is what the viewer may do with a direct conversation: the teacher, the other side and every
// parent linked to them take part; nobody else sees it.
func directAccess(ctx context.Context, q *dbgen.Queries, viewer int64, t dbgen.GetThreadRow) (access, error) {
	if viewer == t.StaffID || viewer == t.StudentID {
		return participant, nil
	}
	linked, err := q.IsLinkedParent(ctx, dbgen.IsLinkedParentParams{Parent: viewer, Student: t.StudentID})
	if err != nil || !linked {
		return noAccess, err
	}
	return participant, nil
}

// notifyDirect tells everyone in a direct conversation but the author about a new message.
func notifyDirect(ctx context.Context, q *dbgen.Queries, t dbgen.GetThreadRow, author int64, authorName string, note inbox.Note) error {
	parents, err := q.LinkedParents(ctx, t.StudentID)
	if err != nil {
		return fmt.Errorf("parents: %w", err)
	}
	for i, who := range append([]int64{t.StaffID, t.StudentID}, parents...) {
		if who == author {
			continue
		}
		if parent := i > 1; parent {
			takes, err := q.ParentTakes(ctx, dbgen.ParentTakesParams{Parent: who, Kind: note.Kind})
			if err != nil {
				return fmt.Errorf("does the parent take messages: %w", err)
			}
			if !takes {
				continue
			}
		}
		told := note
		told.Title = directTitle(t, author, who, authorName)
		if err := inbox.Notify(ctx, q, who, told); err != nil {
			return err
		}
	}
	return nil
}

// directTitle says who wrote, and to whom: a parent reads their child's conversation, so what is written there was not
// written to them, and what a parent writes is for the teacher.
func directTitle(t dbgen.GetThreadRow, author, reader int64, authorName string) string {
	switch {
	case reader == t.StaffID, reader == t.StudentID && author == t.StaffID:
		return authorName + " wrote to you on Maple"
	case reader == t.StudentID:
		return authorName + " wrote to " + t.StaffName + " on Maple"
	default:
		return authorName + " wrote in " + t.StudentName + "’s messages on Maple"
	}
}

func (h *Handler) writePage(w http.ResponseWriter, r *http.Request) {
	var in PageMessage
	if err := httpx.DecodeJSON(r, &in); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Send body (and student, for a parent).")
		return
	}
	user := identity.UserFrom(r.Context())
	id, err := h.store.WritePage(r.Context(), user, chi.URLParam(r, "handle"), in)
	var held HeldBack
	var which WhichChild
	switch {
	case errors.As(err, &held):
		httpx.WriteError(w, http.StatusBadRequest, "held_back", held.Reason)
	case errors.As(err, &which):
		httpx.WriteJSON(w, http.StatusBadRequest, map[string]any{
			"code": "which_child", "detail": "Choose which of your children this is about.", "children": which.Children,
		})
	case errors.Is(err, ErrNotFound):
		httpx.WriteError(w, http.StatusNotFound, "not_found", "Not found.")
	case errors.Is(err, ErrOwnPage):
		httpx.WriteError(w, http.StatusBadRequest, "own_page", "This is your own page.")
	case errors.Is(err, ErrMessagingOff):
		messagingOff(w)
	case err != nil:
		serverError(w, "write page", err)
	default:
		h.respond(w, r, id, http.StatusCreated)
	}
}

func threadLink(id int64) string { return "/messages/" + strconv.FormatInt(id, 10) }
