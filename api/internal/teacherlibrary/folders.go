package teacherlibrary

import (
	"context"
	"errors"
	"net/http"
	"slices"
	"strings"
	"unicode/utf8"

	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
)

const (
	maxFolderName = 120
	maxCollection = 120
)

var (
	folderColors      = []string{"blue", "yellow"}
	folderBadges      = []string{"notes", "slides", "pdf", "revision"}
	collectionIcons   = []string{"people", "book", "upload", "sparkle"}
	collectionColours = []string{"blue", "green", "amber"}
)

type folderInput struct {
	Name        string `json:"name"`
	Section     string `json:"section"`
	Parent      *int64 `json:"parent_id"`
	Institution *int64 `json:"institution_id"`
	ClassSpace  *int64 `json:"class_space_id"`
	Color       string `json:"color"`
	Badge       string `json:"badge"`
}

type folderRow struct {
	ID          int64  `json:"id"`
	Name        string `json:"name"`
	Section     string `json:"section"`
	Parent      *int64 `json:"parent_id"`
	Institution *int64 `json:"institution_id"`
	ClassSpace  *int64 `json:"class_space_id"`
	Color       string `json:"color"`
	Badge       string `json:"badge"`
}

// writableFolder loads a folder the teacher may add to: their own, or their school department's.
// A folder they can't see is errNotFound; one they can see but not change is errReadOnly.
func (h *Handler) writableFolder(ctx context.Context, v viewer, id int64) (folderRow, error) {
	if !slices.Contains(v.folders, id) {
		return folderRow{}, errNotFound
	}
	var f folderRow
	var owner int64
	err := h.pool.QueryRow(ctx, `SELECT id, name, section, parent_id, institution_id, class_space_id, color, badge, owner_id
		FROM teacher_library_folders WHERE id = $1`, id).
		Scan(&f.ID, &f.Name, &f.Section, &f.Parent, &f.Institution, &f.ClassSpace, &f.Color, &f.Badge, &owner)
	if errors.Is(err, pgx.ErrNoRows) {
		return folderRow{}, errNotFound
	}
	if err != nil {
		return folderRow{}, err
	}
	if owner == v.id || (f.Section == "department" && f.Institution != nil && v.staffAt(*f.Institution)) {
		return f, nil
	}
	return folderRow{}, errReadOnly
}

var errReadOnly = errors.New("read only")

// createFolder makes a folder: inside one the teacher may add to (taking its section), or at the top
// of My Resources, a department of a school they work at, or one of their classes.
func (h *Handler) createFolder(w http.ResponseWriter, r *http.Request) {
	v, ok := h.teacher(w, r)
	if !ok {
		return
	}
	var in folderInput
	if err := httpx.DecodeJSON(r, &in); err != nil {
		badRequest(w, "Send the folder's name.")
		return
	}
	in.Name = strings.TrimSpace(in.Name)
	if in.Name == "" || utf8.RuneCountInString(in.Name) > maxFolderName {
		badRequest(w, "Give the folder a name of up to 120 characters.")
		return
	}
	in.Color = pick(in.Color, folderColors, "yellow")
	in.Badge = pick(in.Badge, folderBadges, "notes")
	ctx := r.Context()
	if in.Parent != nil {
		parent, err := h.writableFolder(ctx, v, *in.Parent)
		switch {
		case errors.Is(err, errNotFound):
			notFound(w)
			return
		case errors.Is(err, errReadOnly):
			httpx.WriteError(w, http.StatusForbidden, "forbidden", "You can open this folder but not add to it.")
			return
		case err != nil:
			failed(w, "parent folder", err)
			return
		}
		in.Section, in.Institution, in.ClassSpace = parent.Section, parent.Institution, parent.ClassSpace
	} else if msg, status := h.checkTop(ctx, v, &in); status != 0 {
		httpx.WriteError(w, status, "invalid", msg)
		return
	}
	out := folderRow{Name: in.Name, Section: in.Section, Parent: in.Parent, Institution: in.Institution, ClassSpace: in.ClassSpace, Color: in.Color, Badge: in.Badge}
	if err := h.pool.QueryRow(ctx, `INSERT INTO teacher_library_folders (owner_id, parent_id, section, institution_id, class_space_id, name, color, badge)
		VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING id`, v.id, in.Parent, in.Section, in.Institution, in.ClassSpace, in.Name, in.Color, in.Badge).Scan(&out.ID); err != nil {
		failed(w, "create folder", err)
		return
	}
	httpx.WriteJSON(w, http.StatusCreated, out)
}

// checkTop checks a folder at the top of a section, returning a message and status when it can't be made.
func (h *Handler) checkTop(ctx context.Context, v viewer, in *folderInput) (string, int) {
	switch in.Section {
	case "mine":
		in.Institution, in.ClassSpace = nil, nil
	case "department":
		in.ClassSpace = nil
		if in.Institution == nil {
			return "Choose the school whose department keeps this folder.", http.StatusBadRequest
		}
		if !v.staffAt(*in.Institution) {
			return "Only a school's staff keep its department folders.", http.StatusForbidden
		}
	case "class":
		in.Institution = nil
		if in.ClassSpace == nil {
			return "Choose the class this folder is for.", http.StatusBadRequest
		}
		var mine bool
		if err := h.pool.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM teacher_class_spaces WHERE id = $1 AND teacher_id = $2)`, *in.ClassSpace, v.id).Scan(&mine); err != nil || !mine {
			return "Choose one of your classes.", http.StatusForbidden
		}
	default:
		return "New folders go in My Resources, a School Department or Class Resources.", http.StatusBadRequest
	}
	return "", 0
}

func pick(v string, allowed []string, fallback string) string {
	if slices.Contains(allowed, v) {
		return v
	}
	return fallback
}

type collectionInput struct {
	Title string `json:"title"`
	Icon  string `json:"icon"`
	Color string `json:"color"`
}

// createCollection starts a co-teaching collection with the teacher as its first member.
func (h *Handler) createCollection(w http.ResponseWriter, r *http.Request) {
	v, ok := h.teacher(w, r)
	if !ok {
		return
	}
	var in collectionInput
	if err := httpx.DecodeJSON(r, &in); err != nil {
		badRequest(w, "Send the collection's title.")
		return
	}
	in.Title = strings.TrimSpace(in.Title)
	if in.Title == "" || utf8.RuneCountInString(in.Title) > maxCollection {
		badRequest(w, "Give the collection a title of up to 120 characters.")
		return
	}
	in.Icon, in.Color = pick(in.Icon, collectionIcons, "people"), pick(in.Color, collectionColours, "blue")
	ctx := r.Context()
	var id int64
	err := pgx.BeginFunc(ctx, h.pool, func(tx pgx.Tx) error {
		if err := tx.QueryRow(ctx, `INSERT INTO teacher_library_collections (owner_id, title, icon, color) VALUES ($1, $2, $3, $4) RETURNING id`,
			v.id, in.Title, in.Icon, in.Color).Scan(&id); err != nil {
			return err
		}
		_, err := tx.Exec(ctx, `INSERT INTO teacher_library_collection_members (collection_id, user_id) VALUES ($1, $2)`, id, v.id)
		return err
	})
	if err != nil {
		failed(w, "create collection", err)
		return
	}
	httpx.WriteJSON(w, http.StatusCreated, map[string]any{"id": id, "title": in.Title, "icon": in.Icon, "color": in.Color})
}
