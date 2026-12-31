package library

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

// A reader's own notes and bookmarks in a book they can see, by page. Nobody else sees, changes or
// removes them; they go with the book or the person.

const (
	notesPrefix = prefix + "notes/"
	// maxNoteChars is the most a note may say (the database checks it too).
	maxNoteChars = 2000
	// maxPage is the highest page a note or bookmark may point at (the database checks it too).
	maxPage = 100000
	// maxNotes and maxBookmarks are the most one person keeps in one book.
	maxNotes     = 500
	maxBookmarks = 500
)

// ErrFull means the person already keeps the most notes a book may hold.
var ErrFull = errors.New("library: too many notes")

// NoteChangedError means the note was changed on another device after it was opened; Current is what it says now.
type NoteChangedError struct{ Current string }

func (NoteChangedError) Error() string { return "library: the note was changed on another device" }

// Note is one of a reader's notes on a page of a book.
type Note struct {
	ID        string    `json:"id"`
	Page      int32     `json:"page"`
	Body      string    `json:"body"`
	CreatedAt time.Time `json:"created_at"`
	UpdatedAt time.Time `json:"updated_at"`
}

// Bookmark is a page a reader marked in a book.
type Bookmark struct {
	Page      int32     `json:"page"`
	CreatedAt time.Time `json:"created_at"`
}

func (h *Handler) mountNotes(r chi.Router) {
	r.Get(itemsPrefix+"{id}/notes/", h.notes)
	r.Post(itemsPrefix+"{id}/notes/", h.addNote)
	r.Patch(notesPrefix+"{note}/", h.editNote)
	r.Delete(notesPrefix+"{note}/", h.deleteNote)
	r.Get(itemsPrefix+"{id}/bookmarks/", h.bookmarks)
	r.Put(itemsPrefix+"{id}/bookmarks/{page}/", h.addBookmark)
	r.Delete(itemsPrefix+"{id}/bookmarks/{page}/", h.deleteBookmark)
}

// noteBody is the words of a note without the spaces around them, or "" when they don't fit.
func noteBody(s string) string {
	s = strings.TrimSpace(s)
	if !utf8.ValidString(s) || utf8.RuneCountInString(s) > maxNoteChars {
		return ""
	}
	return s
}

func validPage(p int64) bool { return p >= 1 && p <= maxPage }

func writeList[T any](w http.ResponseWriter, rows []T) {
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"count": len(rows), "next": nil, "previous": nil, "results": rows})
}

// book is the item in the path when the signed-in person can see it, writing 404 otherwise.
func (h *Handler) book(w http.ResponseWriter, r *http.Request) (Viewer, pgtype.UUID, bool) {
	v, ok := h.viewer(w, r)
	if !ok {
		return Viewer{}, pgtype.UUID{}, false
	}
	item, ok := h.visible(w, r, v, chi.URLParam(r, "id"))
	if !ok {
		return Viewer{}, pgtype.UUID{}, false
	}
	itemID, _ := parseID(item.ID)
	return v, itemID, true
}

func (h *Handler) notes(w http.ResponseWriter, r *http.Request) {
	v, itemID, ok := h.book(w, r)
	if !ok {
		return
	}
	rows, err := h.store.Notes(r.Context(), v.UserID, itemID)
	if err != nil {
		serverError(w, "list notes", err)
		return
	}
	writeList(w, rows)
}

func (h *Handler) addNote(w http.ResponseWriter, r *http.Request) {
	v, itemID, ok := h.book(w, r)
	if !ok {
		return
	}
	var in struct {
		Page *int64 `json:"page"`
		Body string `json:"body"`
	}
	err := httpx.DecodeJSON(r, &in)
	body := noteBody(in.Body)
	if err != nil || in.Page == nil || !validPage(*in.Page) || body == "" {
		badRequest(w, fmt.Sprintf("Send the page and the note, up to %d characters.", maxNoteChars))
		return
	}
	note, err := h.store.AddNote(r.Context(), v.UserID, itemID, int32(*in.Page), body)
	switch {
	case errors.Is(err, ErrFull):
		httpx.WriteError(w, http.StatusConflict, "full", fmt.Sprintf("A book holds up to %d notes. Delete one to add another.", maxNotes))
	case err != nil:
		serverError(w, "add note", err)
	default:
		httpx.WriteJSON(w, http.StatusCreated, note)
	}
}

// noteParam is the note in the path, writing 404 when it isn't one.
func noteParam(w http.ResponseWriter, r *http.Request) (pgtype.UUID, bool) {
	noteID, err := parseID(chi.URLParam(r, "note"))
	if err != nil {
		notFound(w)
		return pgtype.UUID{}, false
	}
	return noteID, true
}

func (h *Handler) editNote(w http.ResponseWriter, r *http.Request) {
	noteID, ok := noteParam(w, r)
	if !ok {
		return
	}
	var in struct {
		Body string  `json:"body"`
		Was  *string `json:"was"`
	}
	err := httpx.DecodeJSON(r, &in)
	body := noteBody(in.Body)
	if err != nil || body == "" {
		badRequest(w, fmt.Sprintf("Send the note, up to %d characters.", maxNoteChars))
		return
	}
	note, err := h.store.EditNote(r.Context(), identity.UserFrom(r.Context()).ID, noteID, body, in.Was)
	var changed NoteChangedError
	switch {
	case errors.As(err, &changed):
		httpx.WriteJSON(w, http.StatusConflict, map[string]string{"code": "changed", "current": changed.Current,
			"detail": "You changed this note on another device. What it says now is below. Save again to put these words in its place."})
	case errors.Is(err, ErrNotFound):
		notFound(w)
	case err != nil:
		serverError(w, "edit note", err)
	default:
		httpx.WriteJSON(w, http.StatusOK, note)
	}
}

func (h *Handler) deleteNote(w http.ResponseWriter, r *http.Request) {
	noteID, ok := noteParam(w, r)
	if !ok {
		return
	}
	switch err := h.store.DeleteNote(r.Context(), identity.UserFrom(r.Context()).ID, noteID); {
	case errors.Is(err, ErrNotFound):
		notFound(w)
	case err != nil:
		serverError(w, "delete note", err)
	default:
		w.WriteHeader(http.StatusNoContent)
	}
}

func (h *Handler) bookmarks(w http.ResponseWriter, r *http.Request) {
	v, itemID, ok := h.book(w, r)
	if !ok {
		return
	}
	rows, err := h.store.Bookmarks(r.Context(), v.UserID, itemID)
	if err != nil {
		serverError(w, "list bookmarks", err)
		return
	}
	writeList(w, rows)
}

// bookmarkPage is the page in the path, writing 400 when it isn't one.
func bookmarkPage(w http.ResponseWriter, r *http.Request) (int32, bool) {
	p, err := strconv.ParseInt(chi.URLParam(r, "page"), 10, 32)
	if err != nil || !validPage(p) {
		badRequest(w, fmt.Sprintf("Bookmark a page from 1 to %d.", maxPage))
		return 0, false
	}
	return int32(p), true
}

func (h *Handler) addBookmark(w http.ResponseWriter, r *http.Request) {
	v, itemID, ok := h.book(w, r)
	if !ok {
		return
	}
	page, ok := bookmarkPage(w, r)
	if !ok {
		return
	}
	mark, err := h.store.AddBookmark(r.Context(), v.UserID, itemID, page)
	if err != nil {
		serverError(w, "add bookmark", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, mark)
}

func (h *Handler) deleteBookmark(w http.ResponseWriter, r *http.Request) {
	v, itemID, ok := h.book(w, r)
	if !ok {
		return
	}
	page, ok := bookmarkPage(w, r)
	if !ok {
		return
	}
	if err := h.store.DeleteBookmark(r.Context(), v.UserID, itemID, page); err != nil {
		serverError(w, "delete bookmark", err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

// ---- store --------------------------------------------------------------------

func toNote(id pgtype.UUID, page int32, body string, created, updated pgtype.Timestamptz) Note {
	return Note{ID: uuidString(id), Page: page, Body: body, CreatedAt: created.Time, UpdatedAt: updated.Time}
}

func (s *PostgresStore) Notes(ctx context.Context, user int64, item pgtype.UUID) ([]Note, error) {
	rows, err := s.q.LibraryNotes(ctx, dbgen.LibraryNotesParams{UserID: user, ItemID: item, MaxRows: maxNotes})
	if err != nil {
		return nil, fmt.Errorf("list notes: %w", err)
	}
	out := make([]Note, 0, len(rows))
	for _, n := range rows {
		out = append(out, toNote(n.ID, n.Page, n.Body, n.CreatedAt, n.UpdatedAt))
	}
	return out, nil
}

func (s *PostgresStore) AddNote(ctx context.Context, user int64, item pgtype.UUID, page int32, body string) (Note, error) {
	n, err := s.q.AddLibraryNote(ctx, dbgen.AddLibraryNoteParams{ItemID: item, UserID: user, Page: page, Body: body, MaxNotes: maxNotes})
	if errors.Is(err, pgx.ErrNoRows) {
		return Note{}, ErrFull
	}
	if err != nil {
		return Note{}, fmt.Errorf("add note: %w", err)
	}
	return toNote(n.ID, n.Page, n.Body, n.CreatedAt, n.UpdatedAt), nil
}

func (s *PostgresStore) EditNote(ctx context.Context, user int64, note pgtype.UUID, body string, was *string) (Note, error) {
	opened := pgtype.Text{}
	if was != nil {
		opened = pgtype.Text{String: *was, Valid: true}
	}
	n, err := s.q.EditLibraryNote(ctx, dbgen.EditLibraryNoteParams{Body: body, ID: note, UserID: user, Was: opened})
	if errors.Is(err, pgx.ErrNoRows) {
		return Note{}, s.whyUnchanged(ctx, user, note)
	}
	if err != nil {
		return Note{}, fmt.Errorf("edit note: %w", err)
	}
	return toNote(n.ID, n.Page, n.Body, n.CreatedAt, n.UpdatedAt), nil
}

// whyUnchanged tells a note that says something else now from one the person doesn't have.
func (s *PostgresStore) whyUnchanged(ctx context.Context, user int64, note pgtype.UUID) error {
	now, err := s.q.LibraryNoteBody(ctx, dbgen.LibraryNoteBodyParams{ID: note, UserID: user})
	switch {
	case errors.Is(err, pgx.ErrNoRows):
		return ErrNotFound
	case err != nil:
		return fmt.Errorf("read note: %w", err)
	}
	return NoteChangedError{Current: now}
}

func (s *PostgresStore) DeleteNote(ctx context.Context, user int64, note pgtype.UUID) error {
	gone, err := s.q.DeleteLibraryNote(ctx, dbgen.DeleteLibraryNoteParams{ID: note, UserID: user})
	if err != nil {
		return fmt.Errorf("delete note: %w", err)
	}
	if gone == 0 {
		return ErrNotFound
	}
	return nil
}

func (s *PostgresStore) Bookmarks(ctx context.Context, user int64, item pgtype.UUID) ([]Bookmark, error) {
	rows, err := s.q.LibraryBookmarks(ctx, dbgen.LibraryBookmarksParams{UserID: user, ItemID: item, MaxRows: maxBookmarks})
	if err != nil {
		return nil, fmt.Errorf("list bookmarks: %w", err)
	}
	out := make([]Bookmark, 0, len(rows))
	for _, b := range rows {
		out = append(out, Bookmark{Page: b.Page, CreatedAt: b.CreatedAt.Time})
	}
	return out, nil
}

func (s *PostgresStore) AddBookmark(ctx context.Context, user int64, item pgtype.UUID, page int32) (Bookmark, error) {
	b, err := s.q.AddLibraryBookmark(ctx, dbgen.AddLibraryBookmarkParams{ItemID: item, UserID: user, Page: page})
	if err != nil {
		return Bookmark{}, fmt.Errorf("add bookmark: %w", err)
	}
	return Bookmark{Page: b.Page, CreatedAt: b.CreatedAt.Time}, nil
}

func (s *PostgresStore) DeleteBookmark(ctx context.Context, user int64, item pgtype.UUID, page int32) error {
	if err := s.q.DeleteLibraryBookmark(ctx, dbgen.DeleteLibraryBookmarkParams{UserID: user, ItemID: item, Page: page}); err != nil {
		return fmt.Errorf("delete bookmark: %w", err)
	}
	return nil
}
