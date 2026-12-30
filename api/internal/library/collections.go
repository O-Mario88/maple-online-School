package library

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
)

// Study collections (Edwin's library audit, 23 December 2026, section 7): a reader groups the books they can see under
// names of their own. A collection is its owner's alone: anyone else gets 404, as if it did not exist.

const (
	// maxCollections is the most collections one reader keeps.
	maxCollections = 30
	// maxCollectionItems is the most books one collection holds.
	maxCollectionItems = 100
	// maxCollectionName is the longest a collection's name may be, in characters.
	maxCollectionName = 60
	pgUniqueViolation = "23505"
)

var (
	errTooMany   = errors.New("too many")
	errNameTaken = errors.New("name taken")
)

// Collection is one of a reader's study collections, its books latest added first. Books since archived are left out.
type Collection struct {
	ID        int64     `json:"id"`
	Name      string    `json:"name"`
	Items     []string  `json:"items"`
	UpdatedAt time.Time `json:"updated_at"`
}

func (h *Handler) mountCollections(r chi.Router) {
	r.Get(prefix+"collections/", h.collections)
	r.Post(prefix+"collections/", h.makeCollection)
	r.Patch(prefix+"collections/{collection}/", h.renameCollection)
	r.Delete(prefix+"collections/{collection}/", h.deleteCollection)
	r.Put(prefix+"collections/{collection}/items/{id}/", h.collect(true))
	r.Delete(prefix+"collections/{collection}/items/{id}/", h.collect(false))
}

// collectionName is the name sent, trimmed, or false when it is empty or too long.
func collectionName(r *http.Request) (string, bool) {
	var in struct {
		Name string `json:"name"`
	}
	if err := httpx.DecodeJSON(r, &in); err != nil {
		return "", false
	}
	name := strings.TrimSpace(in.Name)
	n := len([]rune(name))
	return name, n > 0 && n <= maxCollectionName
}

func collectionID(r *http.Request) (int64, bool) {
	id, err := strconv.ParseInt(chi.URLParam(r, "collection"), 10, 64)
	return id, err == nil && id > 0
}

func badName(w http.ResponseWriter) {
	badRequest(w, fmt.Sprintf("Give the collection a name of up to %d characters.", maxCollectionName))
}

func (h *Handler) collections(w http.ResponseWriter, r *http.Request) {
	v, ok := h.viewer(w, r)
	if !ok {
		return
	}
	rows, err := h.store.Collections(r.Context(), v.UserID)
	if err != nil {
		serverError(w, "collections", err)
		return
	}
	writeList(w, rows)
}

func (h *Handler) makeCollection(w http.ResponseWriter, r *http.Request) {
	v, ok := h.viewer(w, r)
	if !ok {
		return
	}
	name, ok := collectionName(r)
	if !ok {
		badName(w)
		return
	}
	c, err := h.store.MakeCollection(r.Context(), v.UserID, name)
	if !collectionWritten(w, "make collection", err) {
		return
	}
	httpx.WriteJSON(w, http.StatusCreated, c)
}

func (h *Handler) renameCollection(w http.ResponseWriter, r *http.Request) {
	v, ok := h.viewer(w, r)
	if !ok {
		return
	}
	id, ok := collectionID(r)
	if !ok {
		notFound(w)
		return
	}
	name, ok := collectionName(r)
	if !ok {
		badName(w)
		return
	}
	c, err := h.store.RenameCollection(r.Context(), v.UserID, id, name)
	if !collectionWritten(w, "rename collection", err) {
		return
	}
	httpx.WriteJSON(w, http.StatusOK, c)
}

func (h *Handler) deleteCollection(w http.ResponseWriter, r *http.Request) {
	v, ok := h.viewer(w, r)
	if !ok {
		return
	}
	id, ok := collectionID(r)
	if !ok {
		notFound(w)
		return
	}
	if err := h.store.DeleteCollection(r.Context(), v.UserID, id); !collectionWritten(w, "delete collection", err) {
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

// collect puts a book the reader can see into their collection, or takes it out; doing it twice changes nothing.
func (h *Handler) collect(in bool) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		id, ok := collectionID(r)
		if !ok {
			notFound(w)
			return
		}
		v, item, ok := h.book(w, r)
		if !ok {
			return
		}
		if err := h.store.SetCollected(r.Context(), v.UserID, id, item, in); !collectionWritten(w, "collect", err) {
			return
		}
		httpx.WriteJSON(w, http.StatusOK, map[string]bool{"collected": in})
	}
}

// collectionWritten answers a store error, reporting whether there was none.
func collectionWritten(w http.ResponseWriter, action string, err error) bool {
	switch {
	case err == nil:
		return true
	case errors.Is(err, ErrNotFound):
		notFound(w)
	case errors.Is(err, errNameTaken):
		httpx.WriteError(w, http.StatusConflict, "name_taken", "You already have a collection with that name.")
	case errors.Is(err, errTooMany):
		httpx.WriteError(w, http.StatusConflict, "too_many",
			fmt.Sprintf("You can keep up to %d collections of up to %d books each.", maxCollections, maxCollectionItems))
	default:
		serverError(w, action, err)
	}
	return false
}

func (s *PostgresStore) Collections(ctx context.Context, owner int64) ([]Collection, error) {
	rows, err := s.pool.Query(ctx, `SELECT c.id, c.name, c.updated_at,
		  COALESCE(array_agg(x.item_id::text ORDER BY x.added_at DESC, x.item_id) FILTER (WHERE i.id IS NOT NULL), '{}')
		FROM library_collections c
		LEFT JOIN library_collection_items x ON x.collection_id = c.id
		LEFT JOIN resources_contentitem i ON i.id = x.item_id AND i.archived_at IS NULL
		WHERE c.owner_id = $1 GROUP BY c.id ORDER BY c.updated_at DESC, c.id DESC`, owner)
	if err != nil {
		return nil, fmt.Errorf("collections: %w", err)
	}
	out, err := pgx.CollectRows(rows, func(r pgx.CollectableRow) (Collection, error) {
		var c Collection
		return c, r.Scan(&c.ID, &c.Name, &c.UpdatedAt, &c.Items)
	})
	if err != nil {
		return nil, fmt.Errorf("collections: %w", err)
	}
	return out, nil
}

func (s *PostgresStore) MakeCollection(ctx context.Context, owner int64, name string) (Collection, error) {
	c := Collection{Name: name, Items: []string{}}
	err := pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		// One maker at a time per reader, so two quick taps can't pass the limit together.
		if _, err := tx.Exec(ctx, `SELECT pg_advisory_xact_lock(hashtext('library_collections'), hashtext($1::bigint::text))`, owner); err != nil {
			return err
		}
		var n int
		if err := tx.QueryRow(ctx, `SELECT count(*) FROM library_collections WHERE owner_id = $1`, owner).Scan(&n); err != nil {
			return err
		}
		if n >= maxCollections {
			return errTooMany
		}
		return tx.QueryRow(ctx, `INSERT INTO library_collections (owner_id, name) VALUES ($1, $2) RETURNING id, updated_at`,
			owner, name).Scan(&c.ID, &c.UpdatedAt)
	})
	if err != nil {
		return Collection{}, collectionError("make collection", err)
	}
	return c, nil
}

func (s *PostgresStore) RenameCollection(ctx context.Context, owner, id int64, name string) (Collection, error) {
	var at time.Time
	err := s.pool.QueryRow(ctx, `UPDATE library_collections SET name = $3, updated_at = now()
		WHERE id = $1 AND owner_id = $2 RETURNING updated_at`, id, owner, name).Scan(&at)
	if err != nil {
		return Collection{}, collectionError("rename collection", err)
	}
	all, err := s.Collections(ctx, owner)
	if err != nil {
		return Collection{}, err
	}
	for _, x := range all {
		if x.ID == id {
			return x, nil
		}
	}
	return Collection{ID: id, Name: name, Items: []string{}, UpdatedAt: at}, nil
}

func (s *PostgresStore) DeleteCollection(ctx context.Context, owner, id int64) error {
	tag, err := s.pool.Exec(ctx, `DELETE FROM library_collections WHERE id = $1 AND owner_id = $2`, id, owner)
	if err != nil {
		return fmt.Errorf("delete collection: %w", err)
	}
	if tag.RowsAffected() == 0 {
		return ErrNotFound
	}
	return nil
}

func (s *PostgresStore) SetCollected(ctx context.Context, owner, id int64, item pgtype.UUID, in bool) error {
	err := pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		// The owner's collection, locked so two adds can't pass the limit together.
		if err := tx.QueryRow(ctx, `SELECT id FROM library_collections WHERE id = $1 AND owner_id = $2 FOR UPDATE`, id, owner).Scan(&id); err != nil {
			return err
		}
		if !in {
			_, err := tx.Exec(ctx, `DELETE FROM library_collection_items WHERE collection_id = $1 AND item_id = $2`, id, item)
			return touched(ctx, tx, id, err)
		}
		var there bool
		var count int
		if err := tx.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM library_collection_items WHERE collection_id = $1 AND item_id = $2),
			(SELECT count(*) FROM library_collection_items WHERE collection_id = $1)`, id, item).Scan(&there, &count); err != nil {
			return err
		}
		if there {
			return nil
		}
		if count >= maxCollectionItems {
			return errTooMany
		}
		_, err := tx.Exec(ctx, `INSERT INTO library_collection_items (collection_id, item_id) VALUES ($1, $2)`, id, item)
		return touched(ctx, tx, id, err)
	})
	return collectionError("collect", err)
}

// touched marks the collection changed once the change itself succeeded.
func touched(ctx context.Context, tx pgx.Tx, id int64, err error) error {
	if err != nil {
		return err
	}
	_, err = tx.Exec(ctx, `UPDATE library_collections SET updated_at = now() WHERE id = $1`, id)
	return err
}

func collectionError(action string, err error) error {
	var pg *pgconn.PgError
	switch {
	case err == nil:
		return nil
	case errors.Is(err, pgx.ErrNoRows):
		return ErrNotFound
	case errors.Is(err, errTooMany):
		return errTooMany
	case errors.As(err, &pg) && pg.Code == pgUniqueViolation:
		return errNameTaken
	default:
		return fmt.Errorf("%s: %w", action, err)
	}
}
