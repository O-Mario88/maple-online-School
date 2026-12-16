package teacherlibrary

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"slices"
	"time"

	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
)

// Sections of the library, in the order the page lists them.
var sections = []string{"mine", "shared", "department", "class", "collections", "favorites"}

var sectionLabels = map[string]string{
	"mine": "My Resources", "shared": "Shared with Me", "department": "School Department",
	"class": "Class Resources", "collections": "Co-Teaching Collections", "favorites": "Favorites",
}

// Categories of file, in the order the page's tiles show them; "other" has no tile but counts in "all".
var categories = []string{"all", "worksheets", "past-papers", "slides", "videos", "docs"}

func category(contentType string) string {
	switch contentType {
	case "worksheet", "assignment", "activity", "project":
		return "worksheets"
	case "mock_exam":
		return "past-papers"
	case "slides":
		return "slides"
	case "video":
		return "videos"
	case "notes", "textbook", "pdf", "document", "teacher_guide", "lesson_attachment", "topic_resource", "class_resource", "library_resource":
		return "docs"
	}
	return "other"
}

var typeLabels = map[string]string{
	"worksheet": "Worksheet", "mock_exam": "Past Paper", "slides": "Slide Deck", "video": "Video", "notes": "Notes",
	"textbook": "Book", "document": "Document", "pdf": "Document", "assignment": "Assignment", "revision": "Revision",
}

func typeLabel(contentType string) string {
	if l, ok := typeLabels[contentType]; ok {
		return l
	}
	return "Resource"
}

type tally struct {
	ID    string `json:"id"`
	Count int64  `json:"count"`
}

type storage struct {
	UsedBytes  int64 `json:"used_bytes"`
	QuotaBytes int64 `json:"quota_bytes"`
}

type place struct {
	Section    string `json:"section"`
	Folder     *int64 `json:"folder_id"`
	Collection *int64 `json:"collection_id"`
	Trash      bool   `json:"trash"`
}

type crumb struct {
	Label      string `json:"label"`
	Section    string `json:"section,omitempty"`
	Folder     *int64 `json:"folder_id,omitempty"`
	Collection *int64 `json:"collection_id,omitempty"`
}

type named struct {
	ID   int64  `json:"id"`
	Name string `json:"name"`
}

type pageView struct {
	Storage     storage      `json:"storage"`
	Categories  []tally      `json:"categories"`
	Sections    []tally      `json:"sections"`
	Place       place        `json:"place"`
	Crumbs      []crumb      `json:"crumbs"`
	Folders     []folder     `json:"folders"`
	Files       []file       `json:"files"`
	Selected    *selected    `json:"selected"`
	Collections []collection `json:"collections"`
	Popular     []file       `json:"popular"`
	TrashCount  int64        `json:"trash_count"`
	// Schools and Classes are where the teacher may make a department or class folder.
	Schools []named `json:"schools"`
	Classes []named `json:"classes"`
}

// page is the whole Resource Library as the teacher sees it at one place: ?folder=, ?collection=,
// ?section= or ?trash=1, and with no place the folder they were last in. ?file= picks the file shown
// on the right; without it, the file they opened last.
func (h *Handler) page(w http.ResponseWriter, r *http.Request) {
	v, ok := h.teacher(w, r)
	if !ok {
		return
	}
	ctx := r.Context()
	q := r.URL.Query()
	pl, err := h.place(ctx, v, q.Get("section"), q.Get("folder"), q.Get("collection"), q.Get("trash") == "1")
	if errors.Is(err, errNotFound) {
		notFound(w)
		return
	}
	if errors.Is(err, errBadSection) {
		badRequest(w, "Choose one of the library's sections.")
		return
	}
	if err != nil {
		failed(w, "place", err)
		return
	}
	out := pageView{Place: pl, Storage: storage{QuotaBytes: storageQuota}}
	if err := h.fill(ctx, v, &out, q.Get("file")); err != nil {
		failed(w, "page", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, out)
}

var errBadSection = errors.New("unknown section")

// place works out where the teacher is, remembering the folder they open.
func (h *Handler) place(ctx context.Context, v viewer, section, rawFolder, rawCollection string, trash bool) (place, error) {
	if trash {
		return place{Section: "mine", Trash: true}, nil
	}
	if id, ok := int64Param(rawCollection); ok {
		var member bool
		if err := h.pool.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM teacher_library_collection_members WHERE collection_id = $1 AND user_id = $2)`, id, v.id).Scan(&member); err != nil {
			return place{}, err
		}
		if !member {
			return place{}, errNotFound
		}
		return place{Section: "collections", Collection: &id}, nil
	}
	folder, ok := int64Param(rawFolder)
	if !ok && rawFolder == "" && section == "" {
		err := h.pool.QueryRow(ctx, `SELECT folder_id FROM teacher_library_last_folder WHERE user_id = $1`, v.id).Scan(&folder)
		if err != nil && !errors.Is(err, pgx.ErrNoRows) {
			return place{}, err
		}
		ok = err == nil && slices.Contains(v.folders, folder)
	}
	if ok {
		if !slices.Contains(v.folders, folder) {
			return place{}, errNotFound
		}
		var owner int64
		var fs string
		var school *int64
		if err := h.pool.QueryRow(ctx, `SELECT owner_id, section, institution_id FROM teacher_library_folders WHERE id = $1`, folder).Scan(&owner, &fs, &school); err != nil {
			return place{}, err
		}
		if _, err := h.pool.Exec(ctx, `INSERT INTO teacher_library_last_folder (user_id, folder_id) VALUES ($1, $2)
			ON CONFLICT (user_id) DO UPDATE SET folder_id = EXCLUDED.folder_id, at = now()`, v.id, folder); err != nil {
			return place{}, err
		}
		switch {
		case fs == "department" && school != nil && v.staffAt(*school):
		case owner == v.id:
		default:
			fs = "shared"
		}
		return place{Section: fs, Folder: &folder}, nil
	}
	if section == "" {
		section = "mine"
	}
	if !slices.Contains(sections, section) {
		return place{}, errBadSection
	}
	return place{Section: section}, nil
}

// fill gathers everything the page shows at its place.
func (h *Handler) fill(ctx context.Context, v viewer, out *pageView, pick string) error {
	var err error
	if out.Crumbs, err = h.crumbs(ctx, v, out.Place); err != nil {
		return fmt.Errorf("crumbs: %w", err)
	}
	if out.Folders, err = h.folders(ctx, v, out.Place); err != nil {
		return fmt.Errorf("folders: %w", err)
	}
	if out.Files, err = h.placeFiles(ctx, v, out.Place); err != nil {
		return fmt.Errorf("files: %w", err)
	}
	if err = h.counts(ctx, v, out); err != nil {
		return fmt.Errorf("counts: %w", err)
	}
	if out.Collections, err = h.collections(ctx, v); err != nil {
		return fmt.Errorf("collections: %w", err)
	}
	if out.Popular, err = h.popular(ctx, v); err != nil {
		return fmt.Errorf("popular: %w", err)
	}
	if out.Selected, err = h.selected(ctx, v, out, pick); err != nil {
		return fmt.Errorf("selected: %w", err)
	}
	if out.Schools, err = h.named(ctx, `SELECT id, name FROM institutions_institution WHERE id = ANY($1::bigint[]) ORDER BY name, id`, v.schools); err != nil {
		return fmt.Errorf("schools: %w", err)
	}
	out.Classes, err = h.named(ctx, `SELECT id, title FROM teacher_class_spaces WHERE teacher_id = $1 AND status <> 'archived' ORDER BY created_at, id`, v.id)
	return err
}

func (h *Handler) named(ctx context.Context, query string, arg any) ([]named, error) {
	rows, err := h.pool.Query(ctx, query, arg)
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, func(row pgx.CollectableRow) (named, error) {
		var n named
		return n, row.Scan(&n.ID, &n.Name)
	})
}

// crumbs is the path to the place: its section, then each folder down to it the teacher can see.
func (h *Handler) crumbs(ctx context.Context, v viewer, p place) ([]crumb, error) {
	if p.Trash {
		return []crumb{{Label: "Trash"}}, nil
	}
	out := []crumb{{Label: sectionLabels[p.Section], Section: p.Section}}
	if p.Collection != nil {
		var title string
		if err := h.pool.QueryRow(ctx, `SELECT title FROM teacher_library_collections WHERE id = $1`, *p.Collection).Scan(&title); err != nil {
			return nil, err
		}
		return append(out, crumb{Label: title, Collection: p.Collection}), nil
	}
	if p.Folder == nil {
		return out, nil
	}
	rows, err := h.pool.Query(ctx, `WITH RECURSIVE up(id, parent_id, name, depth) AS (
			SELECT id, parent_id, name, 0 FROM teacher_library_folders WHERE id = $1
			UNION ALL
			SELECT f.id, f.parent_id, f.name, up.depth + 1 FROM teacher_library_folders f JOIN up ON f.id = up.parent_id)
		SELECT id, name FROM up ORDER BY depth`, *p.Folder)
	if err != nil {
		return nil, err
	}
	chain, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (named, error) {
		var n named
		return n, row.Scan(&n.ID, &n.Name)
	})
	if err != nil {
		return nil, err
	}
	var path []crumb
	for _, f := range chain {
		if !slices.Contains(v.folders, f.ID) {
			break
		}
		id := f.ID
		path = append([]crumb{{Label: f.Name, Folder: &id}}, path...)
	}
	return append(out, path...), nil
}

// kampala is the zone the page's dates are in.
var kampala = time.FixedZone("EAT", 3*60*60)
