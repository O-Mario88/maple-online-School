package library

import (
	"context"
	"errors"
	"fmt"
	"math"
	"net/http"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

// Reading counted by the server. The reader's app says which page the learner is on; the time between two reports, by
// the server's clock, is what the learner spent on the earlier page. A book is finished once they have read nearly all
// its pages, whatever the app says. An item with no pages to count (a web page, a video) is finished on the learner's
// word, once they have opened it, and says so.
const (
	// PageReadSeconds is the time on a page that counts as reading it.
	PageReadSeconds = 10
	// mostSecondsAReport is the most one report adds: the app reports three times a minute while a page is open, so a
	// longer silence is a book left open.
	mostSecondsAReport = 60
	finishedPercent    = 95

	basisPages = "pages"
	basisSaid  = "said"
)

// errNotOpened refuses to finish an item its learner never opened.
var errNotOpened = errors.New("item not opened")

// NotReadError refuses to finish a book most of whose pages were not read.
type NotReadError struct{ Read, Pages int32 }

func (e *NotReadError) Error() string { return fmt.Sprintf("read %d of %d pages", e.Read, e.Pages) }

// ProgressInput is where a learner is in an item. Completion is what the app says of an item with no pages to count.
// Finished is the learner's own word that they are done.
type ProgressInput struct {
	Item       pgtype.UUID
	Completion float64
	Position   int32
	NewVisit   bool
	Finished   bool
}

// Edition is the PDF an item opens: its fingerprint and how many pages it has (0 when that can't be told).
type Edition struct {
	SHA256 string
	Pages  int32
}

func (h *Handler) progress(w http.ResponseWriter, r *http.Request) {
	v, ok := h.viewer(w, r)
	if !ok {
		return
	}
	if v.Role != "student" {
		forbidden(w, "Progress is recorded for learners.")
		return
	}
	var in struct {
		Item       string  `json:"item"`
		Completion float64 `json:"completion"`
		Position   int32   `json:"position"`
		NewVisit   bool    `json:"new_visit"`
		Finished   bool    `json:"finished"`
	}
	if err := httpx.DecodeJSON(r, &in); err != nil || math.IsNaN(in.Completion) || in.Completion < 0 || in.Completion > 100 || in.Position < 0 {
		badRequest(w, "Send the item, completion from 0 to 100, and the position.")
		return
	}
	item, ok := h.visible(w, r, v, in.Item)
	if !ok {
		return
	}
	itemID, _ := parseID(item.ID)
	book, err := h.edition(r.Context(), itemID)
	if err != nil {
		serverError(w, "count the book's pages", err)
		return
	}
	saved, err := h.store.SaveProgress(r.Context(), v.UserID, book, ProgressInput{
		Item: itemID, Completion: in.Completion, Position: in.Position, NewVisit: in.NewVisit, Finished: in.Finished,
	})
	var unread *NotReadError
	switch {
	case errors.As(err, &unread):
		httpx.WriteError(w, http.StatusConflict, "not_read_yet",
			fmt.Sprintf("You have read %d of %d pages. The book is completed once you have read nearly all of it.", unread.Read, unread.Pages))
	case errors.Is(err, errNotOpened):
		httpx.WriteError(w, http.StatusConflict, "not_opened", "Open it first, then mark it as completed.")
	case err != nil:
		serverError(w, "save progress", err)
	default:
		httpx.WriteJSON(w, http.StatusOK, saved)
	}
}

// itemProgress is the signed-in learner's progress on one item they can see.
func (h *Handler) itemProgress(w http.ResponseWriter, r *http.Request) {
	v, ok := h.viewer(w, r)
	if !ok {
		return
	}
	if v.Role != "student" {
		forbidden(w, "Progress is recorded for learners.")
		return
	}
	item, ok := h.visible(w, r, v, chi.URLParam(r, "id"))
	if !ok {
		return
	}
	itemID, _ := parseID(item.ID)
	book, err := h.edition(r.Context(), itemID)
	if err != nil {
		serverError(w, "count the book's pages", err)
		return
	}
	p, err := h.store.ItemProgress(r.Context(), v.UserID, book, itemID)
	if err != nil {
		serverError(w, "item progress", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, p)
}

// edition is the PDF an item opens. A file uploaded before Maple counted pages is counted the first time anyone reads it.
func (h *Handler) edition(ctx context.Context, item pgtype.UUID) (Edition, error) {
	f, err := h.store.BookFile(ctx, item)
	if errors.Is(err, ErrNotFound) {
		return Edition{}, nil
	}
	if err != nil {
		return Edition{}, err
	}
	if f.PageCount.Valid {
		return Edition{SHA256: f.Sha256, Pages: f.PageCount.Int32}, nil
	}
	data, err := h.files.Blobs.Get(ctx, f.StorageKey)
	if err != nil {
		return Edition{}, fmt.Errorf("read the book: %w", err)
	}
	out := Edition{SHA256: f.Sha256, Pages: int32(pdfPages(data))}
	return out, h.store.SetBookPages(ctx, item, out)
}

func (s *PostgresStore) BookFile(ctx context.Context, item pgtype.UUID) (dbgen.BookFileRow, error) {
	f, err := s.q.BookFile(ctx, item)
	if errors.Is(err, pgx.ErrNoRows) {
		return f, ErrNotFound
	}
	if err != nil {
		return f, fmt.Errorf("book file: %w", err)
	}
	return f, nil
}

func (s *PostgresStore) SetBookPages(ctx context.Context, item pgtype.UUID, e Edition) error {
	if err := s.q.SetBookPages(ctx, dbgen.SetBookPagesParams{ItemID: item, Edition: e.SHA256, Pages: e.Pages}); err != nil {
		return fmt.Errorf("keep the book's pages: %w", err)
	}
	return nil
}

// SaveProgress records where the learner is. What they read until now is kept even when finishing is refused.
func (s *PostgresStore) SaveProgress(ctx context.Context, student int64, book Edition, in ProgressInput) (Progress, error) {
	var out Progress
	var refused error
	err := pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		q := s.q.WithTx(tx)
		before, err := q.LockProgress(ctx, dbgen.LockProgressParams{StudentID: student, ItemID: in.Item})
		opened := !errors.Is(err, pgx.ErrNoRows)
		if err != nil && opened {
			return fmt.Errorf("lock progress: %w", err)
		}
		row := dbgen.SaveProgressParams{ItemID: in.Item, StudentID: student, Position: in.Position, NewVisit: in.NewVisit, Basis: basisSaid}
		percent, read := in.Completion, int32(0)
		if in.Finished {
			percent = 100
		}
		if book.Pages > 0 {
			row.Basis = basisPages
			if opened && !in.NewVisit {
				if row.ActiveSeconds, err = keepReading(ctx, q, student, in.Item, book, before); err != nil {
					return err
				}
			}
			if read, err = pagesRead(ctx, q, student, in.Item, book); err != nil {
				return err
			}
			percent = math.Min(100, 100*float64(read)/float64(book.Pages))
			if in.Finished && percent < finishedPercent && !before.IsCompleted {
				refused = &NotReadError{Read: read, Pages: book.Pages}
			}
		} else if percent >= finishedPercent && !opened {
			refused = errNotOpened
		}
		if refused != nil && !opened {
			return nil
		}
		if row.Completion, err = numeric(percent); err != nil {
			return err
		}
		saved, err := q.SaveProgress(ctx, row)
		if err != nil {
			return fmt.Errorf("save progress: %w", err)
		}
		out = toProgress(dbgen.LearnerItemProgressRow(saved), read, book)
		return nil
	})
	if err != nil {
		return Progress{}, err
	}
	return out, refused
}

// keepReading adds the time since the last report to the page the learner was on, and answers how much it was.
func keepReading(ctx context.Context, q *dbgen.Queries, student int64, item pgtype.UUID, book Edition, before dbgen.LockProgressRow) (int32, error) {
	seconds := int32(math.Min(before.Seconds, mostSecondsAReport))
	if seconds <= 0 || before.LastPosition < 1 || before.LastPosition > book.Pages {
		return 0, nil
	}
	if err := q.AddPageTime(ctx, dbgen.AddPageTimeParams{StudentID: student, ItemID: item, Edition: book.SHA256, Page: before.LastPosition,
		Seconds: seconds}); err != nil {
		return 0, fmt.Errorf("add time to the page: %w", err)
	}
	return seconds, nil
}

func pagesRead(ctx context.Context, q *dbgen.Queries, student int64, item pgtype.UUID, book Edition) (int32, error) {
	n, err := q.PagesRead(ctx, dbgen.PagesReadParams{StudentID: student, ItemID: item, Edition: book.SHA256, Least: PageReadSeconds})
	if err != nil {
		return 0, fmt.Errorf("pages read: %w", err)
	}
	return n, nil
}

// ItemProgress is the learner's progress on the item; an item never opened is not started.
func (s *PostgresStore) ItemProgress(ctx context.Context, student int64, book Edition, item pgtype.UUID) (Progress, error) {
	r, err := s.q.LearnerItemProgress(ctx, dbgen.LearnerItemProgressParams{StudentID: student, ItemID: item})
	if errors.Is(err, pgx.ErrNoRows) {
		return Progress{CompletionPercentage: notStartedPercent, Status: notStarted, Pages: book.Pages}, nil
	}
	if err != nil {
		return Progress{}, fmt.Errorf("item progress: %w", err)
	}
	read, err := pagesRead(ctx, s.q, student, item, book)
	if err != nil {
		return Progress{}, err
	}
	return toProgress(r, read, book), nil
}

func toProgress(r dbgen.LearnerItemProgressRow, read int32, book Edition) Progress {
	return Progress{
		ViewCount: r.ViewCount, ActiveTimeSeconds: r.ActiveTimeSeconds, CompletionPercentage: decimal(r.CompletionPercentage),
		LastPosition: r.LastPosition, IsCompleted: r.IsCompleted, Status: r.Status, FirstAccessed: optTime(r.FirstAccessed),
		LastAccessed: optTime(r.LastAccessed), CompletedAt: optTime(r.CompletedAt), CompletionBasis: r.CompletionBasis,
		PagesRead: read, Pages: book.Pages,
	}
}
