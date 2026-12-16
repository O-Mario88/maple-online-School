package teacherlibrary

import (
	"context"
	"net/http"
	"slices"

	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/roles"
)

// maxColleagues bounds the colleagues a teacher can pick from.
const maxColleagues = 200

// colleagueList is the people a teacher may share with: the staff of the schools they work at and
// the members of their co-teaching collections.
func (h *Handler) colleagueList(ctx context.Context, v viewer) ([]person, error) {
	rows, err := h.pool.Query(ctx, `SELECT u.id, u.full_name FROM accounts_user u
		WHERE u.id <> $1 AND u.is_active AND (
			EXISTS (SELECT 1 FROM institutions_institutionmembership m WHERE m.user_id = u.id AND m.status = 'active'
			        AND m.institution_id = ANY($2::bigint[]) AND m.role = ANY($3::text[]))
			OR EXISTS (SELECT 1 FROM teacher_library_collection_members a JOIN teacher_library_collection_members b
			           ON a.collection_id = b.collection_id WHERE a.user_id = $1 AND b.user_id = u.id))
		ORDER BY u.full_name, u.id LIMIT $4`, v.id, v.schools, roles.Staff, maxColleagues)
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, func(row pgx.CollectableRow) (person, error) {
		var p person
		return p, row.Scan(&p.ID, &p.Name)
	})
}

func (h *Handler) colleagues(w http.ResponseWriter, r *http.Request) {
	v, ok := h.teacher(w, r)
	if !ok {
		return
	}
	ctx := r.Context()
	people, err := h.colleagueList(ctx, v)
	if err != nil {
		failed(w, "colleagues", err)
		return
	}
	photos, err := h.photoLinks(ctx, people)
	if err != nil {
		failed(w, "colleague photos", err)
		return
	}
	for i := range people {
		people[i].Photo = photos[people[i].ID]
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"results": people})
}

type shareInput struct {
	Users []int64 `json:"user_ids"`
}

// share sets who a teacher's own file is shared with, by name, among their colleagues.
func (h *Handler) share(w http.ResponseWriter, r *http.Request) {
	v, ok := h.teacher(w, r)
	if !ok {
		return
	}
	ctx, id := r.Context(), fileID(r)
	var mine bool
	if id != "" {
		if err := h.pool.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM resources_contentitem i WHERE i.id = $1::uuid
			AND i.uploaded_by_id = $2 AND i.archived_at IS NULL AND `+notSchoolItem+` AND EXISTS (SELECT 1 FROM library_files lf WHERE lf.item_id = i.id))`, id, v.id).Scan(&mine); err != nil {
			failed(w, "find file", err)
			return
		}
	}
	if !mine {
		notFound(w)
		return
	}
	var in shareInput
	if err := httpx.DecodeJSON(r, &in); err != nil {
		badRequest(w, "Send the colleagues to share with.")
		return
	}
	people, err := h.colleagueList(ctx, v)
	if err != nil {
		failed(w, "colleagues", err)
		return
	}
	for _, u := range in.Users {
		if !slices.ContainsFunc(people, func(p person) bool { return p.ID == u }) {
			badRequest(w, "Share files with your colleagues only.")
			return
		}
	}
	err = pgx.BeginFunc(ctx, h.pool, func(tx pgx.Tx) error {
		if _, err := tx.Exec(ctx, `DELETE FROM teacher_library_item_shares WHERE item_id = $1::uuid AND NOT (user_id = ANY($2::bigint[]))`, id, in.Users); err != nil {
			return err
		}
		_, err := tx.Exec(ctx, `INSERT INTO teacher_library_item_shares (item_id, user_id, shared_by)
			SELECT $1::uuid, u, $3 FROM unnest($2::bigint[]) AS u ON CONFLICT DO NOTHING`, id, in.Users, v.id)
		return err
	})
	if err != nil {
		failed(w, "share", err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}
