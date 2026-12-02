// Package pastpapers serves the public past paper page, /past-papers/{board}/{subject}/{year}: one
// published exam paper with its facts and Question 1, which anyone may answer and mark free; the boards
// and subjects Maple has papers for; and the page's words (site content "past-papers"). The rest of a
// paper needs an account, so it isn't served here.
package pastpapers

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"strconv"
	"strings"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
	"github.com/O-Mario88/maple-online-School/api/internal/site"
)

// ErrNotFound is a paper that isn't published at that address.
var ErrNotFound = errors.New("past paper not found")

const contentKey = "past-papers"

// Store is what the handler needs from the database.
type Store interface {
	Page(ctx context.Context, board, subject string, year int) (Page, error)
}

type PostgresStore struct{ q *dbgen.Queries }

func NewPostgresStore(pool *pgxpool.Pool) *PostgresStore { return &PostgresStore{q: dbgen.New(pool)} }

// Page is a published paper with the page around it; ErrNotFound when there is none.
func (s *PostgresStore) Page(ctx context.Context, board, subject string, year int) (Page, error) {
	row, err := s.q.PublishedPastPaper(ctx, dbgen.PublishedPastPaperParams{Board: board, Subject: subject, Year: int32(year)})
	if errors.Is(err, pgx.ErrNoRows) {
		return Page{}, ErrNotFound
	}
	if err != nil {
		return Page{}, fmt.Errorf("load past paper: %w", err)
	}
	paper, err := paperFrom(row)
	if err != nil {
		return Page{}, err
	}
	words, err := s.words(ctx)
	if err != nil {
		return Page{}, err
	}
	shelf, err := s.q.PastPaperShelf(ctx)
	if err != nil {
		return Page{}, fmt.Errorf("load past paper shelf: %w", err)
	}
	return Page{
		Paper: paper, Sub: words.Sub, HeroURL: assetURL(words.Photo), Benefits: orEmpty(words.Benefits),
		Boards: boardLinks(shelf, words.Boards, board, subject), Subjects: subjectLinks(shelf, board, subject),
	}, nil
}

// words is the page's stored words; none stored yet is an empty page around the paper.
func (s *PostgresStore) words(ctx context.Context) (StoredPage, error) {
	body, err := s.q.SiteContent(ctx, contentKey)
	if errors.Is(err, pgx.ErrNoRows) {
		return StoredPage{}, nil
	}
	if err != nil {
		return StoredPage{}, fmt.Errorf("past paper page words: %w", err)
	}
	var words StoredPage
	if err := json.Unmarshal(body, &words); err != nil {
		return StoredPage{}, fmt.Errorf("past paper page words are not valid: %w", err)
	}
	return words, nil
}

func paperFrom(row dbgen.PublishedPastPaperRow) (Paper, error) {
	var q StoredQuestion
	if err := json.Unmarshal(row.FreeQuestion, &q); err != nil {
		return Paper{}, fmt.Errorf("question 1 of %s/%s/%d is not valid: %w", row.Board, row.Subject, row.Year, err)
	}
	var crest *string
	if row.CrestAsset.Valid {
		crest = &row.CrestAsset.String
	}
	return Paper{
		Board: row.Board, Subject: row.Subject, Year: int(row.Year), Title: row.Title, BoardName: row.BoardName,
		Exam: row.Exam, SubjectName: row.SubjectName, Level: row.Level, CrestURL: assetURL(crest), Flag: row.Flag,
		TotalMarks: int(row.TotalMarks), Duration: row.Duration, Questions: int(row.Questions), Files: row.Files,
		Formulae: orEmpty(row.Formulae),
		Question: Question{
			Marks: q.Marks, Parts: orEmpty(q.Parts), FigureURL: assetURL(q.Figure), FigureLabel: q.FigureLabel,
			Expected: orEmpty(q.Expected), Solution: orEmpty(q.Solution), Hint: q.Hint,
		},
	}, nil
}

// assetURL serves a stored image; a missing or malformed key is no image.
func assetURL(key *string) *string {
	if key == nil || !site.ValidAssetKey(*key) {
		return nil
	}
	u := site.AssetURL(*key)
	return &u
}

func orEmpty[T any](xs []T) []T {
	if xs == nil {
		return []T{}
	}
	return xs
}

// Handler serves the page; it needs no sign-in.
type Handler struct{ store Store }

func NewHandler(store Store) *Handler { return &Handler{store: store} }

func (h *Handler) Mount(r chi.Router) {
	r.Get("/api/v1/site/past-papers/{board}/{subject}/{year}/", h.page)
}

func (h *Handler) page(w http.ResponseWriter, r *http.Request) {
	year, err := strconv.Atoi(chi.URLParam(r, "year"))
	if err != nil {
		notFound(w)
		return
	}
	board, subject := strings.ToLower(chi.URLParam(r, "board")), strings.ToLower(chi.URLParam(r, "subject"))
	page, err := h.store.Page(r.Context(), board, subject, year)
	switch {
	case errors.Is(err, ErrNotFound):
		notFound(w)
	case err != nil:
		slog.Error("pastpapers: page", "err", err)
		httpx.WriteError(w, http.StatusInternalServerError, "server_error", "Something went wrong. Please try again.")
	default:
		httpx.WriteJSON(w, http.StatusOK, page)
	}
}

func notFound(w http.ResponseWriter) {
	httpx.WriteError(w, http.StatusNotFound, "not_found", "We don't have that paper yet.")
}
