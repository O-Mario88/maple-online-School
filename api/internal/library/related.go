package library

// Related resources (GET /api/v1/library/items/{id}/related/, docs/curriculum-cbc.md phase 4): the items that
// share an outcome or a topic with the one being read, as the curriculum review placed them, that the reader may
// see. An item placed nowhere has none, and the reader falls back to its own subject.

import (
	"context"
	"fmt"
	"net/http"
	"slices"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

const (
	// maxRelated is how many related items are given; the reader shows the first few.
	maxRelated = 12
	// relatedCandidates is how many ranked candidates are checked for the reader's sight, so items they may
	// not see don't crowd out ones they may.
	relatedCandidates = 100
)

func (h *Handler) mountRelated(r chi.Router) {
	r.Get(itemsPrefix+"{id}/related/", h.related)
}

func (h *Handler) related(w http.ResponseWriter, r *http.Request) {
	v, ok := h.viewer(w, r)
	if !ok {
		return
	}
	item, ok := h.visible(w, r, v, chi.URLParam(r, "id"))
	if !ok {
		return
	}
	itemID, _ := parseID(item.ID)
	items, err := h.store.Related(r.Context(), v, itemID)
	if err != nil {
		serverError(w, "related items", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"count": len(items), "next": nil, "previous": nil, "results": items})
}

// Related is the items sharing the most outcomes, then topics, with an item, of those the viewer may see.
func (s *PostgresStore) Related(ctx context.Context, v Viewer, item pgtype.UUID) ([]Item, error) {
	ranked, err := s.q.CurriculumRelatedItems(ctx, dbgen.CurriculumRelatedItemsParams{ItemID: item, PageLimit: relatedCandidates})
	if err != nil {
		return nil, fmt.Errorf("rank related: %w", err)
	}
	if len(ranked) == 0 {
		return []Item{}, nil
	}
	ids := make([]string, len(ranked))
	for i, row := range ranked {
		ids[i] = row.ItemID
	}
	seen, _, err := s.List(ctx, v, Filter{IDs: ids}, httpx.Page{Number: 1, Limit: relatedCandidates})
	if err != nil {
		return nil, fmt.Errorf("related items: %w", err)
	}
	slices.SortFunc(seen, func(a, b Item) int { return slices.Index(ids, a.ID) - slices.Index(ids, b.ID) })
	return seen[:min(len(seen), maxRelated)], nil
}
