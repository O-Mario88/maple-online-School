package schoollibrary

import (
	"context"
	"fmt"
	"net/http"
	"slices"
	"strconv"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/library"
	"github.com/O-Mario88/maple-online-School/api/internal/roles"
	"github.com/O-Mario88/maple-online-School/api/internal/schoolplan"
)

// Kinds are the kinds of resource a school library keeps, in the order the page lists them.
var Kinds = []string{"textbook", "past_paper", "lesson_plan", "scheme_of_work", "video", "question_bank"}

// Levels are the school levels a resource may be for.
var Levels = []string{"primary", "lower_secondary", "upper_secondary"}

const (
	recentResources = 8
	maxResources    = 100
)

type School struct {
	ID   int64  `json:"id"`
	Name string `json:"name"`
}

// Counts are the page's figures: the school's resources by kind, those shared with departments and teachers, its
// multimedia and the viewer's own uploads, each with what was brought forward from before Maple's records.
type Counts struct {
	Total              int64 `json:"total"`
	Textbook           int64 `json:"textbook"`
	PastPaper          int64 `json:"past_paper"`
	LessonPlan         int64 `json:"lesson_plan"`
	SchemeOfWork       int64 `json:"scheme_of_work"`
	Department         int64 `json:"department"`
	Multimedia         int64 `json:"multimedia"`
	Uploads            int64 `json:"uploads"`
	SharedWithTeachers int64 `json:"shared_with_teachers"`
}

type Folder struct {
	ID      int64  `json:"id"`
	Name    string `json:"name"`
	Tone    string `json:"tone"`
	Folders int64  `json:"folders"`
}

// Shares is who a resource reaches: every teacher, or the departments, teachers and classes chosen.
type Shares struct {
	AllTeachers bool    `json:"all_teachers"`
	Department  []int64 `json:"department"`
	Teachers    []int64 `json:"teachers"`
	Classes     []int64 `json:"classes"`
	Parents     []int64 `json:"parents"`
}

type Resource struct {
	ID        string    `json:"id"`
	Title     string    `json:"title"`
	Format    string    `json:"format"`
	SizeBytes int64     `json:"size_bytes"`
	Kind      string    `json:"kind"`
	Level     string    `json:"level"`
	SubjectID *int64    `json:"subject_id"`
	FolderID  *int64    `json:"folder_id"`
	Cover     *string   `json:"cover_url"`
	AddedAt   time.Time `json:"added_at"`
	Downloads int64     `json:"downloads"`
	Shares    Shares    `json:"shares"`
}

type Storage struct {
	UsedBytes   int64 `json:"used_bytes"`
	AllowanceGB int64 `json:"allowance_gb"`
}

type Option struct {
	ID   int64  `json:"id"`
	Name string `json:"name"`
}

type ShareOptions struct {
	Departments []Option `json:"departments"`
	Teachers    []Option `json:"teachers"`
	Classes     []Option `json:"classes"`
}

type Filters struct {
	Kinds    []string `json:"kinds"`
	Levels   []string `json:"levels"`
	Subjects []Option `json:"subjects"`
}

type Page struct {
	School       School       `json:"school"`
	Counts       Counts       `json:"counts"`
	Folders      []Folder     `json:"folders"`
	Resources    []Resource   `json:"resources"`
	Matching     int64        `json:"matching"`
	Storage      Storage      `json:"storage"`
	ShareOptions ShareOptions `json:"share_options"`
	Filters      Filters      `json:"filters"`
}

// query is what the page asks for: the filters, the search, the order and the slice of resources.
type query struct {
	kind, level, search, sort   string
	subject, department, folder int64
	limit, offset               int
}

func readQuery(r *http.Request) query {
	q := r.URL.Query()
	in := query{kind: q.Get("kind"), level: q.Get("level"), search: strings.TrimSpace(q.Get("q")), sort: q.Get("sort"), limit: recentResources}
	if !slices.Contains(Kinds, in.kind) {
		in.kind = ""
	}
	if !slices.Contains(Levels, in.level) {
		in.level = ""
	}
	in.subject, _ = strconv.ParseInt(q.Get("subject"), 10, 64)
	in.department, _ = strconv.ParseInt(q.Get("department"), 10, 64)
	in.folder, _ = strconv.ParseInt(q.Get("folder"), 10, 64)
	if n, err := strconv.Atoi(q.Get("limit")); err == nil && n > 0 {
		in.limit = min(n, maxResources)
	}
	if n, err := strconv.Atoi(q.Get("offset")); err == nil && n > 0 {
		in.offset = n
	}
	return in
}

func (h *Handler) page(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	v, err := h.keeper(ctx, r)
	if err != nil {
		answer(w, "page", err)
		return
	}
	p, err := h.build(ctx, v, readQuery(r))
	if err != nil {
		answer(w, "page", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, p)
}

func (h *Handler) build(ctx context.Context, v viewer, q query) (Page, error) {
	p := Page{School: School{ID: v.school}, Filters: Filters{Kinds: Kinds, Levels: Levels}}
	if err := h.pool.QueryRow(ctx, `SELECT name FROM institutions_institution WHERE id = $1`, v.school).Scan(&p.School.Name); err != nil {
		return Page{}, fmt.Errorf("school: %w", err)
	}
	var err error
	if p.Counts, err = h.counts(ctx, v); err != nil {
		return Page{}, err
	}
	if p.Folders, err = h.folders(ctx, v.school); err != nil {
		return Page{}, err
	}
	if p.Resources, p.Matching, err = h.resources(ctx, v.school, q); err != nil {
		return Page{}, err
	}
	if p.Storage.UsedBytes, p.Storage.AllowanceGB, err = schoolplan.Storage(ctx, h.pool, v.school, h.now()); err != nil {
		return Page{}, err
	}
	if p.ShareOptions, err = h.shareOptions(ctx, v.school); err != nil {
		return Page{}, err
	}
	if p.Filters.Subjects, err = h.options(ctx, `SELECT DISTINCT s.id, s.name FROM school_library_items si
		JOIN resources_contentitem i ON i.id = si.item_id JOIN curriculum_subject s ON s.id = i.subject_id
		WHERE si.institution_id = $1 AND i.archived_at IS NULL ORDER BY s.name, s.id`, v.school); err != nil {
		return Page{}, err
	}
	return p, nil
}

func (h *Handler) counts(ctx context.Context, v viewer) (Counts, error) {
	var c Counts
	err := h.pool.QueryRow(ctx, `SELECT count(*),
			count(*) FILTER (WHERE si.kind = 'textbook'), count(*) FILTER (WHERE si.kind = 'past_paper'),
			count(*) FILTER (WHERE si.kind = 'lesson_plan'), count(*) FILTER (WHERE si.kind = 'scheme_of_work'),
			count(*) FILTER (WHERE EXISTS (SELECT 1 FROM school_library_shares s WHERE s.item_id = si.item_id AND s.audience = 'department')),
			count(*) FILTER (WHERE si.kind = 'video'),
			count(*) FILTER (WHERE si.added_by = $2),
			count(*) FILTER (WHERE EXISTS (SELECT 1 FROM school_library_shares s WHERE s.item_id = si.item_id
				AND s.audience IN ('all_teachers', 'teachers', 'department')))
		FROM school_library_items si JOIN resources_contentitem i ON i.id = si.item_id
		WHERE si.institution_id = $1 AND i.archived_at IS NULL`, v.school, v.id).
		Scan(&c.Total, &c.Textbook, &c.PastPaper, &c.LessonPlan, &c.SchemeOfWork, &c.Department, &c.Multimedia, &c.Uploads, &c.SharedWithTeachers)
	if err != nil {
		return Counts{}, fmt.Errorf("counts: %w", err)
	}
	forward := map[string]*int64{
		"total": &c.Total, "textbook": &c.Textbook, "past_paper": &c.PastPaper, "lesson_plan": &c.LessonPlan,
		"scheme_of_work": &c.SchemeOfWork, "department": &c.Department, "multimedia": &c.Multimedia, "uploads": &c.Uploads,
		"shared_with_teachers": &c.SharedWithTeachers,
	}
	return c, h.addForward(ctx, v, forward)
}

// addForward adds the figures brought forward to the records.
func (h *Handler) addForward(ctx context.Context, v viewer, into map[string]*int64) error {
	rows, err := h.pool.Query(ctx, `SELECT measure, amount FROM school_library_brought_forward
		WHERE institution_id = $1 AND (user_id = 0 OR user_id = $2)`, v.school, v.id)
	if err != nil {
		return fmt.Errorf("brought forward: %w", err)
	}
	var measure string
	var amount int64
	_, err = pgx.ForEachRow(rows, []any{&measure, &amount}, func() error {
		if p, ok := into[measure]; ok {
			*p += amount
		}
		return nil
	})
	if err != nil {
		return fmt.Errorf("brought forward: %w", err)
	}
	return nil
}

func (h *Handler) folders(ctx context.Context, school int64) ([]Folder, error) {
	rows, err := h.pool.Query(ctx, `SELECT f.id, f.name, f.tone,
			f.folders_brought_forward + (SELECT count(*) FROM school_library_folders c WHERE c.parent_id = f.id)
		FROM school_library_folders f WHERE f.institution_id = $1 AND f.parent_id IS NULL ORDER BY f.position, f.id`, school)
	if err != nil {
		return nil, fmt.Errorf("folders: %w", err)
	}
	return pgx.CollectRows(rows, func(row pgx.CollectableRow) (Folder, error) {
		var f Folder
		err := row.Scan(&f.ID, &f.Name, &f.Tone, &f.Folders)
		return f, err
	})
}

var orders = map[string]string{
	"latest": `si.added_at DESC, i.id`,
	"az":     `lower(i.title), i.id`,
	"used":   `downloads DESC, si.added_at DESC, i.id`,
}

// resourceColumns are a resource's columns, with how many matched the filters ($1 is the school).
const resourceColumns = `SELECT i.id::text, i.title, lf.content_type, lf.size_bytes, si.kind, si.level, i.subject_id, si.folder_id,
	coalesce(i.thumbnail, ''), si.added_at,
	(SELECT count(*) FROM teacher_library_activity a WHERE a.item_id = i.id AND a.kind = 'download') AS downloads,
	count(*) OVER ()
	FROM school_library_items si JOIN resources_contentitem i ON i.id = si.item_id JOIN library_files lf ON lf.item_id = i.id
	WHERE si.institution_id = $1 AND i.archived_at IS NULL`

func (h *Handler) resources(ctx context.Context, school int64, q query) ([]Resource, int64, error) {
	order, ok := orders[q.sort]
	if !ok {
		order = orders["latest"]
	}
	rows, err := h.pool.Query(ctx, resourceColumns+`
		AND ($2 = '' OR si.kind = $2) AND ($3 = '' OR si.level = $3) AND ($4 = 0 OR i.subject_id = $4)
		AND ($5 = 0 OR EXISTS (SELECT 1 FROM school_library_shares d WHERE d.item_id = si.item_id AND d.audience = 'department' AND d.target_id = $5))
		AND ($6 = '' OR i.title ILIKE '%' || $6 || '%' ESCAPE '\')
		AND ($9 = 0 OR si.folder_id = $9 OR si.folder_id IN (SELECT id FROM school_library_folders WHERE parent_id = $9))
		ORDER BY `+order+` LIMIT $7 OFFSET $8`,
		school, q.kind, q.level, q.subject, q.department, likeEscape(q.search), q.limit, q.offset, q.folder)
	if err != nil {
		return nil, 0, fmt.Errorf("resources: %w", err)
	}
	var matching int64
	list, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (Resource, error) {
		res, err := scanResource(row, &matching)
		return res, err
	})
	if err != nil {
		return nil, 0, fmt.Errorf("resources: %w", err)
	}
	return list, matching, h.withShares(ctx, list)
}

func scanResource(row pgx.Row, matching *int64) (Resource, error) {
	var res Resource
	var mime, thumb string
	err := row.Scan(&res.ID, &res.Title, &mime, &res.SizeBytes, &res.Kind, &res.Level, &res.SubjectID, &res.FolderID, &thumb,
		&res.AddedAt, &res.Downloads, matching)
	res.Format, res.Cover = formatOf(mime), library.CoverURL(res.ID, thumb)
	res.Shares = Shares{Department: []int64{}, Teachers: []int64{}, Classes: []int64{}, Parents: []int64{}}
	return res, err
}

// resource reads one resource with its shares.
func (h *Handler) resource(ctx context.Context, school int64, id string) (Resource, error) {
	var matching int64
	res, err := scanResource(h.pool.QueryRow(ctx, resourceColumns+` AND i.id = $2::uuid`, school, id), &matching)
	if err != nil {
		return Resource{}, fmt.Errorf("resource: %w", err)
	}
	list := []Resource{res}
	if err := h.withShares(ctx, list); err != nil {
		return Resource{}, err
	}
	return list[0], nil
}

// withShares fills in who each resource is shared with.
func (h *Handler) withShares(ctx context.Context, list []Resource) error {
	if len(list) == 0 {
		return nil
	}
	ids := make([]string, len(list))
	at := map[string]int{}
	for i, res := range list {
		ids[i], at[res.ID] = res.ID, i
	}
	rows, err := h.pool.Query(ctx, `SELECT item_id::text, audience, target_id FROM school_library_shares
		WHERE item_id = ANY($1::uuid[]) ORDER BY shared_at, target_id`, ids)
	if err != nil {
		return fmt.Errorf("shares: %w", err)
	}
	var id, audience string
	var target int64
	_, err = pgx.ForEachRow(rows, []any{&id, &audience, &target}, func() error {
		s := &list[at[id]].Shares
		switch audience {
		case "all_teachers":
			s.AllTeachers = true
		case "department":
			s.Department = append(s.Department, target)
		case "teachers":
			s.Teachers = append(s.Teachers, target)
		case "classes":
			s.Classes = append(s.Classes, target)
		case "parents":
			s.Parents = append(s.Parents, target)
		}
		return nil
	})
	if err != nil {
		return fmt.Errorf("shares: %w", err)
	}
	return nil
}

// shareOptions are who the school may share with: its department folders, its staff and its classes.
func (h *Handler) shareOptions(ctx context.Context, school int64) (ShareOptions, error) {
	var o ShareOptions
	var err error
	if o.Departments, err = h.options(ctx, `SELECT id, name FROM teacher_library_folders
		WHERE section = 'department' AND institution_id = $1 AND parent_id IS NULL ORDER BY lower(name), id`, school); err != nil {
		return ShareOptions{}, err
	}
	if o.Teachers, err = h.options(ctx, `SELECT DISTINCT ON (lower(coalesce(nullif(u.full_name, ''), u.email)), u.id)
			u.id, coalesce(nullif(u.full_name, ''), u.email)
		FROM institutions_institutionmembership m JOIN accounts_user u ON u.id = m.user_id
		WHERE m.institution_id = $1 AND m.status = 'active' AND m.role = ANY($2)
		ORDER BY lower(coalesce(nullif(u.full_name, ''), u.email)), u.id`, school, roles.Staff); err != nil {
		return ShareOptions{}, err
	}
	if o.Classes, err = h.options(ctx, `SELECT id, title FROM classes_class WHERE institution_id = $1 ORDER BY lower(title), id`, school); err != nil {
		return ShareOptions{}, err
	}
	return o, nil
}

func (h *Handler) options(ctx context.Context, query string, args ...any) ([]Option, error) {
	rows, err := h.pool.Query(ctx, query, args...)
	if err != nil {
		return nil, fmt.Errorf("options: %w", err)
	}
	return pgx.CollectRows(rows, func(row pgx.CollectableRow) (Option, error) {
		var o Option
		err := row.Scan(&o.ID, &o.Name)
		return o, err
	})
}

var formats = map[string]string{
	"application/pdf": "PDF",
	"application/vnd.openxmlformats-officedocument.wordprocessingml.document":   "DOC",
	"application/vnd.openxmlformats-officedocument.presentationml.presentation": "PPT",
	"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet":         "XLSX",
	"video/mp4":  "MP4",
	"image/png":  "PNG",
	"image/jpeg": "JPG",
}

// formatOf is the short name the page shows for a file's type.
func formatOf(mime string) string {
	if f, ok := formats[mime]; ok {
		return f
	}
	return "FILE"
}

// likeEscape keeps a search's % and _ literal.
func likeEscape(s string) string {
	return strings.NewReplacer(`\`, `\\`, `%`, `\%`, `_`, `\_`).Replace(s)
}
