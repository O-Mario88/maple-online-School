package bootcamps

// Saving a bootcamp with the heart on its page: a signed-in person keeps a list of the bootcamps they saved.

import (
	"context"
	"errors"
	"fmt"
	"net/http"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
)

// Saved is the ids of the published bootcamps the person has saved, the newest first.
func (s *PostgresStore) Saved(ctx context.Context, user int64) ([]int64, error) {
	rows, err := s.pool.Query(ctx, `SELECT v.bootcamp_id FROM bootcamp_saves v JOIN bootcamps b ON b.id = v.bootcamp_id AND b.published
		WHERE v.user_id = $1 ORDER BY v.saved_at DESC, v.bootcamp_id`, user)
	if err != nil {
		return nil, fmt.Errorf("saved bootcamps: %w", err)
	}
	defer rows.Close()
	out := []int64{}
	for rows.Next() {
		var id int64
		if err := rows.Scan(&id); err != nil {
			return nil, fmt.Errorf("saved bootcamp: %w", err)
		}
		out = append(out, id)
	}
	return out, rows.Err()
}

// Save puts a published bootcamp on the person's saved list (saving it again changes nothing), or errNotFound.
func (s *PostgresStore) Save(ctx context.Context, user, bootcamp int64) error {
	tag, err := s.pool.Exec(ctx, `INSERT INTO bootcamp_saves (user_id, bootcamp_id)
		SELECT $1, b.id FROM bootcamps b WHERE b.id = $2 AND b.published
		ON CONFLICT (user_id, bootcamp_id) DO UPDATE SET saved_at = bootcamp_saves.saved_at`, user, bootcamp)
	if err != nil {
		return fmt.Errorf("save bootcamp %d: %w", bootcamp, err)
	}
	if tag.RowsAffected() == 0 {
		return errNotFound
	}
	return nil
}

// Unsave takes a bootcamp off the person's saved list; one that isn't on it is left as it is.
func (s *PostgresStore) Unsave(ctx context.Context, user, bootcamp int64) error {
	if _, err := s.pool.Exec(ctx, `DELETE FROM bootcamp_saves WHERE user_id = $1 AND bootcamp_id = $2`, user, bootcamp); err != nil {
		return fmt.Errorf("unsave bootcamp %d: %w", bootcamp, err)
	}
	return nil
}

func (h *Handler) saved(w http.ResponseWriter, r *http.Request) {
	ids, err := h.store.Saved(r.Context(), identity.UserFrom(r.Context()).ID)
	if err != nil {
		serverError(w, err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"results": ids})
}

func (h *Handler) save(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(r)
	if !ok {
		httpx.WriteError(w, http.StatusNotFound, "not_found", "No such live class.")
		return
	}
	user := identity.UserFrom(r.Context()).ID
	var err error
	if r.Method == http.MethodDelete {
		err = h.store.Unsave(r.Context(), user, id)
	} else {
		err = h.store.Save(r.Context(), user, id)
	}
	if errors.Is(err, errNotFound) {
		httpx.WriteError(w, http.StatusNotFound, "not_found", "No such live class.")
		return
	}
	if err != nil {
		serverError(w, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}
