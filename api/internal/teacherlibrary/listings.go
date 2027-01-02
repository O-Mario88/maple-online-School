package teacherlibrary

import (
	"context"
	"errors"
	"strconv"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/library"
)

type folder struct {
	ID    int64  `json:"id"`
	Name  string `json:"name"`
	Color string `json:"color"`
	Badge string `json:"badge"`
	Files int64  `json:"files"`
}

type file struct {
	ID          string    `json:"id"`
	Title       string    `json:"title"`
	FileName    string    `json:"file_name"`
	Mime        string    `json:"mime"`
	ContentType string    `json:"content_type"`
	Category    string    `json:"category"`
	SizeBytes   int64     `json:"size_bytes"`
	At          time.Time `json:"at"`
	Duration    *int32    `json:"duration_seconds"`
	Thumb       *string   `json:"thumb_url"`
	Favorite    bool      `json:"favorite"`
	Subject     string    `json:"subject"`
	Level       string    `json:"level"`
	Version     int       `json:"version"`
	// FrontFrom is a link to the file for its own teacher's device to draw its front from, until it has one.
	FrontFrom *string `json:"front_from"`

	front, mine bool
}

// fileColumns are what a file row reads; $1 is always the viewer.
const fileColumns = `SELECT i.id::text, i.title, lf.file_name, lf.content_type, i.content_type, lf.size_bytes, lf.created_at,
	i.duration_seconds, COALESCE(i.thumbnail, ''),
	EXISTS (SELECT 1 FROM teacher_library_favorites fv WHERE fv.item_id = i.id AND fv.user_id = $1),
	COALESCE(NULLIF(d.subject, ''), s.name, ''), COALESCE(NULLIF(d.level, ''), l.name, ''), lf.version,
	EXISTS (SELECT 1 FROM library_file_fronts fr WHERE fr.item_id = i.id AND fr.version = lf.version),
	i.uploaded_by_id = $1 AND i.archived_at IS NULL
	FROM resources_contentitem i JOIN library_files lf ON lf.item_id = i.id LEFT JOIN teacher_library_item_details d ON d.item_id = i.id
	LEFT JOIN curriculum_subject s ON s.id = i.subject_id LEFT JOIN curriculum_classlevel l ON l.id = i.class_level_id WHERE `

const fileOrder = ` ORDER BY lf.created_at DESC, i.id LIMIT 200`

func (h *Handler) fileRows(ctx context.Context, where string, args ...any) ([]file, error) {
	return h.filesOrdered(ctx, where, fileOrder, args...)
}

func (h *Handler) filesOrdered(ctx context.Context, where, order string, args ...any) ([]file, error) {
	rows, err := h.pool.Query(ctx, fileColumns+where+order, args...)
	if err != nil {
		return nil, err
	}
	files, err := pgx.CollectRows(rows, scanFile)
	if err != nil {
		return nil, err
	}
	return h.pictures(files, time.Now()), nil
}

// maxOwnPicture is the largest picture file shown on its own card; a larger one would be slow on mobile data.
const maxOwnPicture = 2 << 20

// ownPicture reports whether a file is a picture to show on its own card.
func ownPicture(f file) bool {
	return strings.HasPrefix(f.Mime, "image/") && f.SizeBytes <= maxOwnPicture
}

func scanFile(row pgx.CollectableRow) (file, error) {
	var f file
	var thumb string
	if err := row.Scan(&f.ID, &f.Title, &f.FileName, &f.Mime, &f.ContentType, &f.SizeBytes, &f.At, &f.Duration, &thumb, &f.Favorite,
		&f.Subject, &f.Level, &f.Version, &f.front, &f.mine); err != nil {
		return f, err
	}
	f.Category, f.Thumb, f.At = category(f.ContentType), library.CoverURL(f.ID, thumb), f.At.In(kampala)
	return f, nil
}

// placeFiles are the files at the place, newest first.
func (h *Handler) placeFiles(ctx context.Context, v viewer, p place) ([]file, error) {
	const live = `i.archived_at IS NULL AND `
	switch {
	case p.Trash:
		return h.fileRows(ctx, `i.archived_at IS NOT NULL AND i.uploaded_by_id = $1 AND `+notSchoolItem, v.id)
	case p.Folder != nil:
		return h.fileRows(ctx, live+`EXISTS (SELECT 1 FROM teacher_library_folder_items fi WHERE fi.item_id = i.id AND fi.folder_id = $2)`, v.id, *p.Folder)
	case p.Collection != nil:
		return h.fileRows(ctx, live+`EXISTS (SELECT 1 FROM teacher_library_collection_items ci WHERE ci.item_id = i.id AND ci.collection_id = $2)`, v.id, *p.Collection)
	}
	switch p.Section {
	case "mine":
		return h.fileRows(ctx, live+`i.uploaded_by_id = $1 AND `+notSchoolItem+`
			AND NOT EXISTS (SELECT 1 FROM teacher_library_folder_items fi WHERE fi.item_id = i.id)
			AND NOT EXISTS (SELECT 1 FROM teacher_library_collection_items ci WHERE ci.item_id = i.id)`, v.id)
	case "shared":
		return h.fileRows(ctx, live+`(EXISTS (SELECT 1 FROM teacher_library_item_shares s WHERE s.item_id = i.id AND s.user_id = $1)
			OR EXISTS (`+sharedBySchool+`))`, v.id, v.schools)
	case "favorites":
		return h.fileRows(ctx, live+`EXISTS (SELECT 1 FROM teacher_library_favorites fv WHERE fv.item_id = i.id AND fv.user_id = $1) AND `+visibleItem,
			v.id, v.schools, v.folders)
	}
	return []file{}, nil
}

const folderColumns = `SELECT f.id, f.name, f.color, f.badge, f.files_brought_forward + (SELECT count(*)
	FROM teacher_library_folder_items fi JOIN resources_contentitem i ON i.id = fi.item_id
	WHERE fi.folder_id = f.id AND i.archived_at IS NULL)
	FROM teacher_library_folders f WHERE `

// folders are the folders at the place, in the order they were made.
func (h *Handler) folders(ctx context.Context, v viewer, p place) ([]folder, error) {
	var where string
	var arg any = v.id
	switch {
	case p.Trash || p.Collection != nil:
		return []folder{}, nil
	case p.Folder != nil:
		where, arg = `f.parent_id = $1`, *p.Folder
	case p.Section == "mine":
		where = `f.owner_id = $1 AND f.section = 'mine' AND f.parent_id IS NULL`
	case p.Section == "shared":
		where = `EXISTS (SELECT 1 FROM teacher_library_folder_shares s WHERE s.folder_id = f.id AND s.user_id = $1)`
	case p.Section == "department":
		where, arg = `f.section = 'department' AND f.parent_id IS NULL AND f.institution_id = ANY($1::bigint[])`, v.schools
	case p.Section == "class":
		where = `f.owner_id = $1 AND f.section = 'class' AND f.parent_id IS NULL`
	default:
		return []folder{}, nil
	}
	rows, err := h.pool.Query(ctx, folderColumns+where+` ORDER BY f.created_at, f.id`, arg)
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, func(row pgx.CollectableRow) (folder, error) {
		var f folder
		return f, row.Scan(&f.ID, &f.Name, &f.Color, &f.Badge, &f.Files)
	})
}

// counts fills the storage used, the category tiles, the sections and the trash, adding what the
// teacher held before Maple kept their records.
func (h *Handler) counts(ctx context.Context, v viewer, out *pageView) error {
	forward, err := h.broughtForward(ctx, v.id)
	if err != nil {
		return err
	}
	if err := h.pool.QueryRow(ctx, `SELECT COALESCE(sum(size_bytes), 0)::bigint FROM (
			SELECT item_id, uploaded_by, size_bytes FROM library_files UNION ALL SELECT item_id, uploaded_by, size_bytes FROM library_file_versions) lf
		WHERE lf.uploaded_by = $1
		AND NOT EXISTS (SELECT 1 FROM school_library_items si WHERE si.item_id = lf.item_id)`, v.id).Scan(&out.Storage.UsedBytes); err != nil {
		return err
	}
	out.Storage.UsedBytes += forward["library_storage_bytes"]

	byCategory := map[string]int64{}
	rows, err := h.pool.Query(ctx, `SELECT i.content_type, count(*) FROM resources_contentitem i JOIN library_files lf ON lf.item_id = i.id
		WHERE i.uploaded_by_id = $1 AND i.archived_at IS NULL AND `+notSchoolItem+` GROUP BY i.content_type`, v.id)
	if err != nil {
		return err
	}
	for rows.Next() {
		var ct string
		var n int64
		if err := rows.Scan(&ct, &n); err != nil {
			rows.Close()
			return err
		}
		byCategory[category(ct)] += n
	}
	rows.Close()
	if err := rows.Err(); err != nil {
		return err
	}
	var all int64
	for _, c := range append(categories[1:], "other") {
		byCategory[c] += forward["library_files:"+c]
		all += byCategory[c]
	}
	out.Categories = []tally{{ID: "all", Count: all}}
	for _, c := range categories[1:] {
		out.Categories = append(out.Categories, tally{ID: c, Count: byCategory[c]})
	}

	n := make([]int64, len(sections))
	if err := h.pool.QueryRow(ctx, `SELECT
		(SELECT count(*) FROM teacher_library_folders WHERE owner_id = $1 AND section = 'mine'),
		(SELECT count(DISTINCT folder_id) FROM teacher_library_folder_shares WHERE user_id = $1),
		(SELECT count(*) FROM teacher_library_folders WHERE section = 'department' AND institution_id = ANY($2::bigint[])),
		(SELECT count(*) FROM teacher_library_folders WHERE owner_id = $1 AND section = 'class'),
		(SELECT count(*) FROM teacher_library_collection_members WHERE user_id = $1),
		(SELECT count(*) FROM teacher_library_favorites fv JOIN resources_contentitem i ON i.id = fv.item_id
		 WHERE fv.user_id = $1 AND i.archived_at IS NULL AND `+visibleItem+`),
		(SELECT count(*) FROM resources_contentitem i WHERE i.uploaded_by_id = $1 AND i.archived_at IS NOT NULL AND `+notSchoolItem+`
		 AND EXISTS (SELECT 1 FROM library_files lf WHERE lf.item_id = i.id))`,
		v.id, v.schools, v.folders).Scan(&n[0], &n[1], &n[2], &n[3], &n[4], &n[5], &out.TrashCount); err != nil {
		return err
	}
	for i, s := range sections {
		out.Sections = append(out.Sections, tally{ID: s, Count: n[i] + forward["library_folders:"+s]})
	}
	return nil
}

// broughtForward is what the teacher's library held before Maple kept its records (teacher_brought_forward).
func (h *Handler) broughtForward(ctx context.Context, teacher int64) (map[string]int64, error) {
	rows, err := h.pool.Query(ctx, `SELECT measure, amount FROM teacher_brought_forward
		WHERE teacher_id = $1 AND period = 'all' AND measure LIKE 'library\_%'`, teacher)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := map[string]int64{}
	for rows.Next() {
		var m string
		var n int64
		if err := rows.Scan(&m, &n); err != nil {
			return nil, err
		}
		out[m] = n
	}
	return out, rows.Err()
}

type person struct {
	ID    int64   `json:"id"`
	Name  string  `json:"name"`
	Photo *string `json:"photo_url"`
}

type collection struct {
	ID        int64    `json:"id"`
	Title     string   `json:"title"`
	Icon      string   `json:"icon"`
	Color     string   `json:"color"`
	Resources int64    `json:"resources"`
	Teachers  int64    `json:"teachers"`
	Faces     []person `json:"faces"`
}

// facesShown is how many faces a collection or file shows before "+N".
const facesShown = 3

// collections are those the teacher belongs to, each with its first members' faces (its owner first).
func (h *Handler) collections(ctx context.Context, v viewer) ([]collection, error) {
	rows, err := h.pool.Query(ctx, `SELECT c.id, c.title, c.icon, c.color,
		c.resources_brought_forward + (SELECT count(*) FROM teacher_library_collection_items ci
			JOIN resources_contentitem i ON i.id = ci.item_id WHERE ci.collection_id = c.id AND i.archived_at IS NULL),
		(SELECT count(*) FROM teacher_library_collection_members m WHERE m.collection_id = c.id)
		FROM teacher_library_collections c
		WHERE EXISTS (SELECT 1 FROM teacher_library_collection_members m WHERE m.collection_id = c.id AND m.user_id = $1)
		ORDER BY c.created_at, c.id`, v.id)
	if err != nil {
		return nil, err
	}
	out, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (collection, error) {
		c := collection{Faces: []person{}}
		return c, row.Scan(&c.ID, &c.Title, &c.Icon, &c.Color, &c.Resources, &c.Teachers)
	})
	if err != nil || len(out) == 0 {
		return out, err
	}
	ids := make([]int64, len(out))
	for i, c := range out {
		ids[i] = c.ID
	}
	frows, err := h.pool.Query(ctx, `SELECT m.collection_id, u.id, u.full_name FROM teacher_library_collection_members m
		JOIN teacher_library_collections c ON c.id = m.collection_id JOIN accounts_user u ON u.id = m.user_id
		WHERE m.collection_id = ANY($1::bigint[]) ORDER BY m.collection_id, (u.id = c.owner_id) DESC, m.joined_at, u.id`, ids)
	if err != nil {
		return nil, err
	}
	type face struct {
		collection int64
		p          person
	}
	faces, err := pgx.CollectRows(frows, func(row pgx.CollectableRow) (face, error) {
		var f face
		return f, row.Scan(&f.collection, &f.p.ID, &f.p.Name)
	})
	if err != nil {
		return nil, err
	}
	people := make([]person, 0, len(faces))
	for i := range out {
		for _, f := range faces {
			if f.collection == out[i].ID && len(out[i].Faces) < facesShown {
				out[i].Faces = append(out[i].Faces, f.p)
			}
		}
		people = append(people, out[i].Faces...)
	}
	photos, err := h.photoLinks(ctx, people)
	if err != nil {
		return nil, err
	}
	for i := range out {
		for j := range out[i].Faces {
			out[i].Faces[j].Photo = photos[out[i].Faces[j].ID]
		}
	}
	return out, nil
}

func (h *Handler) photoLinks(ctx context.Context, people []person) (map[int64]*string, error) {
	ids := make([]int64, 0, len(people))
	for _, p := range people {
		ids = append(ids, p.ID)
	}
	links, err := h.photos.Links(ctx, ids)
	if err != nil {
		return nil, err
	}
	out := make(map[int64]*string, len(links))
	for id, l := range links {
		out[id] = &l
	}
	return out, nil
}

// popularShown is how many files Popular Resources lists.
const popularShown = 4

// popular are the most downloaded files the teacher can open.
func (h *Handler) popular(ctx context.Context, v viewer) ([]file, error) {
	return h.filesOrdered(ctx, `i.archived_at IS NULL AND `+visibleItem+`
		AND EXISTS (SELECT 1 FROM teacher_library_activity a WHERE a.item_id = i.id AND a.kind = 'download')`,
		` ORDER BY (SELECT count(*) FROM teacher_library_activity a WHERE a.item_id = i.id AND a.kind = 'download') DESC,
		lf.created_at DESC, i.id LIMIT `+strconv.Itoa(popularShown), v.id, v.schools, v.folders)
}

type selected struct {
	file
	TypeLabel    string   `json:"type_label"`
	Description  string   `json:"description"`
	Tags         []string `json:"tags"`
	PreviewLines []string `json:"preview_lines"`
	Shared       []person `json:"shared"`
	CanManage    bool     `json:"can_manage"`
	Archived     bool     `json:"archived"`
	// Versions are newest first.
	Versions []version `json:"versions"`
	UsedIn   usedIn    `json:"used_in"`
}

// selected is the file shown on the right: the one asked for, else the one the teacher opened last,
// else the first at the place.
func (h *Handler) selected(ctx context.Context, v viewer, out *pageView, pick string) (*selected, error) {
	id := ""
	switch {
	case len(pick) == 36:
		id = pick
	case !out.Place.Trash:
		err := h.pool.QueryRow(ctx, `SELECT a.item_id::text FROM teacher_library_activity a JOIN resources_contentitem i ON i.id = a.item_id
			WHERE a.user_id = $1 AND a.kind = 'open' AND i.archived_at IS NULL AND `+visibleItem+`
			ORDER BY a.at DESC, a.id DESC LIMIT 1`, v.id, v.schools, v.folders).Scan(&id)
		if err != nil && !errors.Is(err, pgx.ErrNoRows) {
			return nil, err
		}
	}
	if id == "" && len(out.Files) > 0 {
		id = out.Files[0].ID
	}
	if id == "" {
		return nil, nil
	}
	found, err := h.filesOrdered(ctx, `i.id = $4::uuid AND (
		(i.archived_at IS NULL AND `+visibleItem+`) OR (i.archived_at IS NOT NULL AND i.uploaded_by_id = $1 AND `+notSchoolItem+`))`, "",
		v.id, v.schools, v.folders, id)
	if err != nil || len(found) == 0 {
		return nil, err
	}
	s := &selected{file: found[0], TypeLabel: typeLabel(found[0].ContentType)}
	var owner int64
	if err := h.pool.QueryRow(ctx, `SELECT i.description, i.uploaded_by_id, i.archived_at IS NOT NULL,
		COALESCE(d.tags, '{}'), COALESCE(d.preview_lines, '{}')
		FROM resources_contentitem i LEFT JOIN teacher_library_item_details d ON d.item_id = i.id WHERE i.id = $1::uuid`, id).
		Scan(&s.Description, &owner, &s.Archived, &s.Tags, &s.PreviewLines); err != nil {
		return nil, err
	}
	s.CanManage = owner == v.id
	if s.Shared, err = h.sharedWith(ctx, id, owner); err != nil {
		return nil, err
	}
	if s.Versions, s.UsedIn, err = h.versions(ctx, id, owner); err != nil {
		return nil, err
	}
	return s, nil
}

// sharedWith is everyone a file reaches by name: its owner, then each colleague it was shared with.
func (h *Handler) sharedWith(ctx context.Context, item string, owner int64) ([]person, error) {
	rows, err := h.pool.Query(ctx, `SELECT u.id, u.full_name FROM accounts_user u WHERE u.id = $2
		UNION ALL
		(SELECT u.id, u.full_name FROM teacher_library_item_shares s JOIN accounts_user u ON u.id = s.user_id
		 WHERE s.item_id = $1::uuid ORDER BY s.shared_at, u.id)`, item, owner)
	if err != nil {
		return nil, err
	}
	people, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (person, error) {
		var p person
		return p, row.Scan(&p.ID, &p.Name)
	})
	if err != nil {
		return nil, err
	}
	photos, err := h.photoLinks(ctx, people)
	if err != nil {
		return nil, err
	}
	for i := range people {
		people[i].Photo = photos[people[i].ID]
	}
	return people, nil
}
