package library

import (
	"context"
	"fmt"
	"net/http"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
)

// The learner's Digital Library beyond its items (mobile/src/app/(app)/learn/library/index.tsx): each item's views,
// likes, comments and rating, the books a reader keeps in My Books, and the side column's counts of their books,
// bookmarks, notes and what they opened lately, the reading they finished and each subject's resources from before.

const (
	// recentDays is how far back "Recently Viewed" looks.
	recentDays = 30
	// finishedShown is the most finished books the shelf lists, newest first.
	finishedShown = 6
)

// Shelf is one reader's side of the library.
type Shelf struct {
	Saved          int64 `json:"saved"`
	Bookmarks      int64 `json:"bookmarks"`
	Notes          int64 `json:"notes"`
	RecentlyViewed int64 `json:"recently_viewed"`
	// Levels are the class levels of the reader's classes ("S3"), which "Recommended for You" starts from.
	Levels   []string       `json:"levels"`
	Finished []FinishedItem `json:"finished"`
	Subjects []ShelfSubject `json:"subjects"`
}

// FinishedItem is a book the reader finished, and when.
type FinishedItem struct {
	Item       string    `json:"item"`
	FinishedAt time.Time `json:"finished_at"`
}

// ShelfSubject is a subject's resources from before Maple's records and where the library lists it; the page adds the
// items it can see.
type ShelfSubject struct {
	Name           string `json:"name"`
	BroughtForward int64  `json:"brought_forward"`
	Position       int32  `json:"position"`
}

func (h *Handler) mountShelf(r chi.Router) {
	r.Get(prefix+"shelf/", h.shelf)
	r.Put(itemsPrefix+"{id}/save/", h.save(true))
	r.Delete(itemsPrefix+"{id}/save/", h.save(false))
}

func (h *Handler) shelf(w http.ResponseWriter, r *http.Request) {
	v, ok := h.viewer(w, r)
	if !ok {
		return
	}
	out, err := h.store.Shelf(r.Context(), v)
	if err != nil {
		serverError(w, "shelf", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, out)
}

// save adds a book the reader can see to My Books, or takes it out; doing it twice changes nothing.
func (h *Handler) save(saved bool) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		v, itemID, ok := h.book(w, r)
		if !ok {
			return
		}
		if err := h.store.SetSaved(r.Context(), v.UserID, itemID, saved); err != nil {
			serverError(w, "save", err)
			return
		}
		httpx.WriteJSON(w, http.StatusOK, map[string]bool{"saved": saved})
	}
}

func (s *PostgresStore) SetSaved(ctx context.Context, userID int64, item pgtype.UUID, saved bool) error {
	q := `INSERT INTO library_saved (user_id, item_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`
	if !saved {
		q = `DELETE FROM library_saved WHERE user_id = $1 AND item_id = $2`
	}
	if _, err := s.pool.Exec(ctx, q, userID, item); err != nil {
		return fmt.Errorf("set saved: %w", err)
	}
	return nil
}

func (s *PostgresStore) Shelf(ctx context.Context, v Viewer) (Shelf, error) {
	out, userID := Shelf{}, v.UserID
	err := s.pool.QueryRow(ctx, `SELECT
		  (SELECT count(*) FROM library_saved x JOIN resources_contentitem i ON i.id = x.item_id
		    WHERE x.user_id = $1 AND i.archived_at IS NULL),
		  (SELECT count(*) FROM library_bookmarks WHERE user_id = $1),
		  (SELECT count(*) FROM library_notes WHERE user_id = $1) + (SELECT count(*) FROM library_highlights WHERE user_id = $1),
		  (SELECT count(DISTINCT e.content_item_id) FROM resources_contentengagement e
		    WHERE e.student_id = $1 AND e.last_accessed >= now() - make_interval(days => $2))`,
		userID, recentDays).Scan(&out.Saved, &out.Bookmarks, &out.Notes, &out.RecentlyViewed)
	if err != nil {
		return Shelf{}, fmt.Errorf("shelf counts: %w", err)
	}
	rows, err := s.pool.Query(ctx, `SELECT e.content_item_id::text, COALESCE(e.completed_at, e.last_accessed, e.first_accessed)
		FROM resources_contentengagement e JOIN resources_contentitem i ON i.id = e.content_item_id
		WHERE e.student_id = $1 AND e.is_completed AND i.archived_at IS NULL
		ORDER BY 2 DESC LIMIT $2`, userID, finishedShown)
	if err != nil {
		return Shelf{}, fmt.Errorf("finished reading: %w", err)
	}
	if out.Finished, err = pgx.CollectRows(rows, func(r pgx.CollectableRow) (FinishedItem, error) {
		var f FinishedItem
		return f, r.Scan(&f.Item, &f.FinishedAt)
	}); err != nil {
		return Shelf{}, fmt.Errorf("finished reading: %w", err)
	}
	rows, err = s.pool.Query(ctx, `SELECT DISTINCT cl.name FROM classes_class c
		JOIN curriculum_classlevel cl ON cl.id = c.class_level_id WHERE c.id = ANY($1::bigint[]) ORDER BY cl.name`, v.Classes)
	if err != nil {
		return Shelf{}, fmt.Errorf("levels: %w", err)
	}
	if out.Levels, err = pgx.CollectRows(rows, pgx.RowTo[string]); err != nil {
		return Shelf{}, fmt.Errorf("levels: %w", err)
	}
	rows, err = s.pool.Query(ctx, `SELECT s.name, b.resources, b.position FROM library_subject_brought_forward b
		JOIN curriculum_subject s ON s.id = b.subject_id ORDER BY b.position, s.name`)
	if err != nil {
		return Shelf{}, fmt.Errorf("subjects: %w", err)
	}
	if out.Subjects, err = pgx.CollectRows(rows, func(r pgx.CollectableRow) (ShelfSubject, error) {
		var x ShelfSubject
		return x, r.Scan(&x.Name, &x.BroughtForward, &x.Position)
	}); err != nil {
		return Shelf{}, fmt.Errorf("subjects: %w", err)
	}
	return out, nil
}

type usage struct {
	views, month, likes, comments int64
	rating                        *float64
	saved                         bool
}

// withUsage gives items their views (from before Maple's records and recorded since), likes, comments and rating,
// and whether the viewer saved them.
func (s *PostgresStore) withUsage(ctx context.Context, v Viewer, items []Item) ([]Item, error) {
	if len(items) == 0 {
		return items, nil
	}
	ids := make([]string, len(items))
	for i, item := range items {
		ids[i] = item.ID
	}
	rows, err := s.pool.Query(ctx, `SELECT i.id::text,
		  COALESCE(b.views, 0) + COALESCE((SELECT sum(e.view_count) FROM resources_contentengagement e WHERE e.content_item_id = i.id), 0),
		  COALESCE(b.month_views, 0) + COALESCE((SELECT sum(e.view_count) FROM resources_contentengagement e
		    WHERE e.content_item_id = i.id AND e.last_accessed >= date_trunc('month', now())), 0),
		  COALESCE(b.likes, 0), COALESCE(b.comments, 0), b.rating::float8,
		  EXISTS (SELECT 1 FROM library_saved x WHERE x.item_id = i.id AND x.user_id = $2)
		FROM resources_contentitem i LEFT JOIN library_item_brought_forward b ON b.item_id = i.id
		WHERE i.id = ANY($1::uuid[])`, ids, v.UserID)
	if err != nil {
		return nil, fmt.Errorf("usage: %w", err)
	}
	byID, err := pgx.CollectRows(rows, func(r pgx.CollectableRow) (struct {
		id string
		u  usage
	}, error) {
		var x struct {
			id string
			u  usage
		}
		return x, r.Scan(&x.id, &x.u.views, &x.u.month, &x.u.likes, &x.u.comments, &x.u.rating, &x.u.saved)
	})
	if err != nil {
		return nil, fmt.Errorf("usage: %w", err)
	}
	found := make(map[string]usage, len(byID))
	for _, x := range byID {
		found[x.id] = x.u
	}
	for i := range items {
		u := found[items[i].ID]
		items[i].Views, items[i].ViewsThisMonth, items[i].Likes, items[i].Comments = u.views, u.month, u.likes, u.comments
		items[i].Rating, items[i].Saved = u.rating, u.saved
	}
	return items, nil
}
