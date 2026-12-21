package prospectus

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"slices"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
)

var errNotListed = conflict("not_listed", "Your school isn't on the School Network yet. Ask Maple to list it first.")

type mediaFile struct {
	kind  string
	size  int
	owner int64
}

// filesOf looks up uploaded files by id. An id that isn't one is simply not found.
func filesOf(ctx context.Context, tx pgx.Tx, ids []string) (map[string]mediaFile, error) {
	out := map[string]mediaFile{}
	if len(ids) == 0 {
		return out, nil
	}
	rows, err := tx.Query(ctx, `SELECT id::text, content_type, size_bytes, COALESCE(owner_id, 0) FROM media_files WHERE id::text = ANY($1)`, ids)
	if err != nil {
		return nil, fmt.Errorf("the files: %w", err)
	}
	var id string
	var f mediaFile
	if _, err := pgx.ForEachRow(rows, []any{&id, &f.kind, &f.size, &f.owner}, func() error { out[id] = f; return nil }); err != nil {
		return nil, fmt.Errorf("the files: %w", err)
	}
	return out, nil
}

// checkFiles refuses a picture or a file that isn't the school's: it is on the prospectus already, or the person
// saving it uploaded it, as what it is used for.
func checkFiles(ctx context.Context, tx pgx.Tx, user int64, c Content, had ...Content) error {
	var pictures, files []string
	for _, x := range had {
		pictures, files = append(pictures, x.photos()...), append(files, x.files()...)
	}
	uploaded := func(ref string) string { return strings.TrimPrefix(ref, mediaRef) }
	kept, err := filesOf(ctx, tx, append(names(c.photos(), uploaded), c.files()...))
	if err != nil {
		return err
	}
	for _, ref := range c.photos() {
		f, ok := kept[uploaded(ref)]
		sent := ok && strings.HasPrefix(ref, mediaRef) && f.owner == user && strings.HasPrefix(f.kind, "image/")
		if !sent && !slices.Contains(pictures, ref) {
			return invalid("Upload the picture first, then add it.")
		}
	}
	for _, id := range c.files() {
		f, ok := kept[id]
		if sent := ok && f.owner == user && (f.kind == "application/pdf" || f.kind == "application/zip"); !sent && !slices.Contains(files, id) {
			return invalid("Upload the PDF or ZIP file first, then add it.")
		}
	}
	return nil
}

// dated gives each resource the day its file was sent: as it was for a file already there, now for a new one.
func dated(c Content, now time.Time, had ...Content) Content {
	when := map[string]time.Time{}
	for _, x := range had {
		for _, r := range x.Resources {
			when[r.Media] = r.UpdatedAt
		}
	}
	c.Resources = each(c.Resources, func(r Resource) Resource {
		if at, ok := when[r.Media]; ok {
			r.UpdatedAt = at
		} else {
			r.UpdatedAt = now
		}
		return r
	})
	return c
}

// change runs fn on the school's prospectus, one person at a time, and answers with the page as it then stands.
func (h *Handler) change(w http.ResponseWriter, r *http.Request, action string, fn func(context.Context, pgx.Tx, state) error) {
	school, ok := h.school(w, r)
	if !ok {
		return
	}
	var out Page
	err := pgx.BeginFunc(r.Context(), h.pool, func(tx pgx.Tx) error {
		ctx := r.Context()
		if _, err := tx.Exec(ctx, `SELECT 1 FROM network_profiles WHERE school_id = $1 FOR UPDATE`, school); err != nil {
			return fmt.Errorf("hold the profile: %w", err)
		}
		st, err := load(ctx, tx, school)
		if err != nil {
			return err
		}
		if !st.Listed {
			return errNotListed
		}
		if err := fn(ctx, tx, st); err != nil {
			return err
		}
		if st, err = load(ctx, tx, school); err != nil {
			return err
		}
		out, err = h.view(ctx, tx, st)
		return err
	})
	if err != nil {
		answer(w, action, err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, out)
}

// save keeps the whole draft. It is refused when someone saved since the page was drawn.
func (h *Handler) save(w http.ResponseWriter, r *http.Request) {
	var in struct {
		Revision int     `json:"revision"`
		Content  Content `json:"content"`
	}
	if err := httpx.DecodeJSON(r, &in); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Send the prospectus and the revision it came from.")
		return
	}
	user := identity.UserFrom(r.Context()).ID
	h.change(w, r, "save", func(ctx context.Context, tx pgx.Tx, st state) error {
		if in.Revision != st.Revision {
			return conflict("changed", "Someone else changed the prospectus. Here it is as it stands now; make your change again.")
		}
		c, err := tidy(in.Content)
		if err != nil {
			return err
		}
		if err := checkFiles(ctx, tx, user, c, st.shown, st.Content); err != nil {
			return err
		}
		body, err := json.Marshal(bare(dated(c, time.Now().UTC().Truncate(time.Second), st.shown, st.Content)))
		if err != nil {
			return fmt.Errorf("the draft: %w", err)
		}
		if _, err := tx.Exec(ctx, `INSERT INTO network_prospectus_drafts (school_id, content, saved_by) VALUES ($1, $2, $3)
			ON CONFLICT (school_id) DO UPDATE SET content = EXCLUDED.content, revision = network_prospectus_drafts.revision + 1,
			  saved_by = EXCLUDED.saved_by, saved_at = now()`, st.School, body, user); err != nil {
			return fmt.Errorf("save the draft: %w", err)
		}
		return nil
	})
}

// submit sends Maple the draft. A newer draft takes the place of one Maple has not decided on.
func (h *Handler) submit(w http.ResponseWriter, r *http.Request) {
	user := identity.UserFrom(r.Context()).ID
	h.change(w, r, "submit", func(ctx context.Context, tx pgx.Tx, st state) error {
		if len(st.Missing) > 0 {
			return invalid(strings.Join(st.Missing, " "))
		}
		waiting := st.Submission != nil && st.Submission.Status == "submitted"
		switch {
		case !st.Changed && waiting:
			return conflict("waiting", "Maple is already reviewing this prospectus.")
		case !st.Changed:
			return conflict("unchanged", "Your public profile already shows this. Change something first, then send it.")
		}
		body, err := json.Marshal(st.Content)
		if err != nil {
			return fmt.Errorf("the prospectus: %w", err)
		}
		if waiting {
			_, err = tx.Exec(ctx, `UPDATE network_prospectus_submissions SET content = $2, submitted_by = $3, submitted_at = now()
				WHERE school_id = $1 AND status = 'submitted'`, st.School, body, user)
		} else {
			_, err = tx.Exec(ctx, `INSERT INTO network_prospectus_submissions (school_id, content, submitted_by) VALUES ($1, $2, $3)`, st.School, body, user)
		}
		if err != nil {
			return fmt.Errorf("send it: %w", err)
		}
		return nil
	})
}
