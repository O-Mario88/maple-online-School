package prospectus

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/media"
	"github.com/O-Mario88/maple-online-School/api/internal/network"
	"github.com/O-Mario88/maple-online-School/api/internal/site"
)

// Submission is what the school last sent Maple, and what Maple said.
type Submission struct {
	Status      string     `json:"status"`
	Note        string     `json:"note"`
	SubmittedAt time.Time  `json:"submitted_at"`
	DecidedAt   *time.Time `json:"decided_at"`
}

// Evidence is the file behind a year's results, with a signed link to it.
type Evidence struct {
	Name string `json:"name"`
	URL  string `json:"url"`
}

// Result is a year's results as they were last sent: waiting for Maple, verified or returned.
type Result struct {
	Exam          string   `json:"exam"`
	Level         string   `json:"level"`
	Year          int      `json:"year"`
	PassRate      int      `json:"pass_rate"`
	Candidates    *int     `json:"candidates"`
	MeanGrade     string   `json:"mean_grade"`
	TransitionPct *float64 `json:"transition_pct"`
	Status        string   `json:"status"`
	Note          string   `json:"note"`
	Evidence      Evidence `json:"evidence"`
}

// Exam is an examination the school can send results for.
type Exam struct {
	Code  string `json:"code"`
	Name  string `json:"name"`
	Level string `json:"level"`
}

// Page is Edit School Prospectus: the draft, or what the profile shows while there is none.
type Page struct {
	School int64 `json:"school"`
	// Listed is false until Maple has put the school on the School Network.
	Listed      bool        `json:"listed"`
	Revision    int         `json:"revision"`
	Content     Content     `json:"content"`
	Levels      []string    `json:"levels"`
	Established *int        `json:"established"`
	Results     []Result    `json:"results"`
	Exams       []Exam      `json:"exams"`
	Submission  *Submission `json:"submission"`
	// Changed is whether there is anything Maple has not been sent.
	Changed bool     `json:"changed"`
	Missing []string `json:"missing"`
}

// state is the page with what it was worked out from.
type state struct {
	Page
	shown Content
	sent  *Content
}

func load(ctx context.Context, tx pgx.Tx, school int64) (state, error) {
	st := state{Page: Page{School: school, Content: bare(Content{}), Levels: []string{}, Results: []Result{}, Exams: []Exam{}, Missing: []string{}}}
	if err := st.loadShown(ctx, tx); err != nil || !st.Listed {
		return st, err
	}
	for _, part := range []func(context.Context, pgx.Tx) error{st.loadDraft, st.loadSubmission, st.loadResults, st.loadExams} {
		if err := part(ctx, tx); err != nil {
			return st, err
		}
	}
	st.Missing = missing(st.Content)
	st.Changed = !same(st.Content, st.shown)
	if st.Submission != nil && st.Submission.Status == "submitted" {
		st.Changed = !same(st.Content, *st.sent)
	}
	return st, nil
}

// loadShown reads what the profile shows now.
func (st *state) loadShown(ctx context.Context, tx pgx.Tx) error {
	c := &st.shown
	var cover *string
	err := tx.QueryRow(ctx, `SELECT i.name, p.tagline, p.blurb, COALESCE(p.cover, p.gallery[1]), p.learners, p.teachers, p.sports, p.clubs, p.levels, p.established::int
		FROM network_profiles p JOIN institutions_institution i ON i.id = p.school_id WHERE p.school_id = $1`, st.School).
		Scan(&c.Name, &c.Tagline, &c.About, &cover, &c.Students, &c.Staff, &c.Sports, &c.Clubs, &st.Levels, &st.Established)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil
	}
	if err != nil {
		return fmt.Errorf("the profile: %w", err)
	}
	st.Listed = true
	c.Cover = assetOf(cover)
	rows, err := tx.Query(ctx, `SELECT title, area, class_label, photo, published_at IS NOT NULL FROM network_projects WHERE school_id = $1 ORDER BY position, id`, st.School)
	if err != nil {
		return fmt.Errorf("its projects: %w", err)
	}
	if c.Projects, err = pgx.CollectRows(rows, func(row pgx.CollectableRow) (Project, error) {
		var p Project
		var photo *string
		err := row.Scan(&p.Title, &p.Area, &p.ClassLabel, &photo, &p.Published)
		p.Photo = assetOf(photo)
		return p, err
	}); err != nil {
		return fmt.Errorf("its projects: %w", err)
	}
	if rows, err = tx.Query(ctx, `SELECT title, photo, available FROM network_campus_spaces WHERE school_id = $1 ORDER BY position, id`, st.School); err != nil {
		return fmt.Errorf("its campus: %w", err)
	}
	if c.Facilities, err = pgx.CollectRows(rows, func(row pgx.CollectableRow) (Facility, error) {
		var f Facility
		var photo *string
		err := row.Scan(&f.Title, &photo, &f.Available)
		f.Photo = assetOf(photo)
		return f, err
	}); err != nil {
		return fmt.Errorf("its campus: %w", err)
	}
	if rows, err = tx.Query(ctx, `SELECT title, media::text, file_name, updated_at FROM network_resources WHERE school_id = $1 ORDER BY position, id`, st.School); err != nil {
		return fmt.Errorf("its files: %w", err)
	}
	if c.Resources, err = pgx.CollectRows(rows, func(row pgx.CollectableRow) (Resource, error) {
		var r Resource
		return r, row.Scan(&r.Title, &r.Media, &r.FileName, &r.UpdatedAt)
	}); err != nil {
		return fmt.Errorf("its files: %w", err)
	}
	st.shown = bare(st.shown)
	st.Content = st.shown
	return nil
}

func assetOf(key *string) string {
	if key == nil || *key == "" {
		return ""
	}
	return assetRef + *key
}

func (st *state) loadDraft(ctx context.Context, tx pgx.Tx) error {
	var body []byte
	err := tx.QueryRow(ctx, `SELECT content, revision FROM network_prospectus_drafts WHERE school_id = $1`, st.School).Scan(&body, &st.Revision)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil
	}
	if err != nil {
		return fmt.Errorf("the draft: %w", err)
	}
	st.Content, err = read(body)
	return err
}

func read(body []byte) (Content, error) {
	var c Content
	if err := json.Unmarshal(body, &c); err != nil {
		return c, fmt.Errorf("the stored prospectus: %w", err)
	}
	return bare(c), nil
}

func (st *state) loadSubmission(ctx context.Context, tx pgx.Tx) error {
	var x Submission
	var body []byte
	err := tx.QueryRow(ctx, `SELECT status, note, submitted_at, decided_at, content FROM network_prospectus_submissions
		WHERE school_id = $1 ORDER BY id DESC LIMIT 1`, st.School).Scan(&x.Status, &x.Note, &x.SubmittedAt, &x.DecidedAt, &body)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil
	}
	if err != nil {
		return fmt.Errorf("what it sent Maple: %w", err)
	}
	sent, err := read(body)
	st.Submission, st.sent = &x, &sent
	return err
}

// loadResults reads each examination's years once, as they were last sent.
func (st *state) loadResults(ctx context.Context, tx pgx.Tx) error {
	rows, err := tx.Query(ctx, `SELECT * FROM (
		  SELECT DISTINCT ON (s.exam, s.year) s.exam, COALESCE(t.level, ''), s.year::int AS year, s.pass_rate::int, s.candidates, s.mean_grade, s.transition_pct::float8,
		    CASE COALESCE(s.decision, '') WHEN 'approved' THEN 'verified' WHEN 'rejected' THEN 'returned' ELSE 'waiting' END, s.decision_note, s.evidence_name, s.evidence::text
		  FROM network_result_submissions s LEFT JOIN national_exam_types t ON t.code = s.exam
		  WHERE s.school_id = $1 AND s.decision IS DISTINCT FROM 'replaced' ORDER BY s.exam, s.year, s.id DESC
		) x ORDER BY year DESC, exam`, st.School)
	if err != nil {
		return fmt.Errorf("its results: %w", err)
	}
	if st.Results, err = pgx.CollectRows(rows, func(row pgx.CollectableRow) (Result, error) {
		var x Result
		return x, row.Scan(&x.Exam, &x.Level, &x.Year, &x.PassRate, &x.Candidates, &x.MeanGrade, &x.TransitionPct, &x.Status, &x.Note, &x.Evidence.Name, &x.Evidence.URL)
	}); err != nil {
		return fmt.Errorf("its results: %w", err)
	}
	return nil
}

func (st *state) loadExams(ctx context.Context, tx pgx.Tx) error {
	rows, err := tx.Query(ctx, `SELECT t.code, t.name, t.level FROM national_exam_types t WHERE t.country =
		(SELECT COALESCE(NULLIF(p.country, ''), c.name) FROM network_profiles p JOIN institutions_institution i ON i.id = p.school_id
		 LEFT JOIN curriculum_country c ON c.code = i.country_code WHERE p.school_id = $1) ORDER BY t.sort, t.code`, st.School)
	if err != nil {
		return fmt.Errorf("the examinations: %w", err)
	}
	if st.Exams, err = pgx.CollectRows(rows, pgx.RowToStructByPos[Exam]); err != nil {
		return fmt.Errorf("the examinations: %w", err)
	}
	return nil
}

// link is where a picture is served: the site's own for one on the profile, a signed link for one only the school has.
func link(links *media.PhotoLinks, ref string) *string {
	if ref == "" {
		return nil
	}
	if key, ok := strings.CutPrefix(ref, assetRef); ok {
		url := site.AssetURL(key)
		return &url
	}
	url := links.File(strings.TrimPrefix(ref, mediaRef))
	return &url
}

// dress fills in the links, sizes and kinds of what the content names.
func dress(ctx context.Context, tx pgx.Tx, links *media.PhotoLinks, c Content) (Content, error) {
	files, err := filesOf(ctx, tx, c.files())
	if err != nil {
		return c, err
	}
	c.CoverURL = link(links, c.Cover)
	c.Projects = each(c.Projects, func(p Project) Project { p.PhotoURL = link(links, p.Photo); return p })
	c.Facilities = each(c.Facilities, func(f Facility) Facility { f.PhotoURL = link(links, f.Photo); return f })
	c.Resources = each(c.Resources, func(r Resource) Resource {
		r.URL, r.Type, r.Size = links.File(r.Media), files[r.Media].kind, files[r.Media].size
		return r
	})
	return c, nil
}

// view is the page as it is sent, with every link.
func (h *Handler) view(ctx context.Context, tx pgx.Tx, st state) (Page, error) {
	p := st.Page
	var err error
	if p.Content, err = dress(ctx, tx, h.links, p.Content); err != nil {
		return p, err
	}
	p.Results = each(p.Results, func(x Result) Result { x.Evidence.URL = h.links.File(x.Evidence.URL); return x })
	return p, nil
}

func (h *Handler) read(r *http.Request, fn func(context.Context, pgx.Tx) error) error {
	return pgx.BeginTxFunc(r.Context(), h.pool, pgx.TxOptions{AccessMode: pgx.ReadOnly}, func(tx pgx.Tx) error { return fn(r.Context(), tx) })
}

func (h *Handler) page(w http.ResponseWriter, r *http.Request) {
	school, ok := h.school(w, r)
	if !ok {
		return
	}
	var out Page
	if err := h.read(r, func(ctx context.Context, tx pgx.Tx) error {
		st, err := load(ctx, tx, school)
		if err == nil {
			out, err = h.view(ctx, tx, st)
		}
		return err
	}); err != nil {
		answer(w, "page", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, out)
}

// preview is the public profile with the draft on it, for the school alone.
func (h *Handler) preview(w http.ResponseWriter, r *http.Request) {
	school, ok := h.school(w, r)
	if !ok {
		return
	}
	var c Content
	if err := h.read(r, func(ctx context.Context, tx pgx.Tx) error {
		st, err := load(ctx, tx, school)
		if err != nil {
			return err
		}
		if !st.Listed {
			return errNotListed
		}
		c, err = dress(ctx, tx, h.links, st.Content)
		return err
	}); err != nil {
		answer(w, "preview", err)
		return
	}
	p, err := h.public.Preview(r.Context(), identity.UserFrom(r.Context()).ID, school)
	if err != nil {
		answer(w, "preview", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, over(p, c))
}

// over is the profile with the school's draft on it.
func over(p network.Prospectus, c Content) network.Prospectus {
	p.Name, p.Tagline, p.Cover, p.Sports, p.Clubs = c.Name, c.Tagline, c.CoverURL, c.Sports, c.Clubs
	p.Learners, p.Teachers = recount(p.Learners, c.Students), recount(p.Teachers, c.Staff)
	p.Projects = []network.ProspectusProject{}
	for _, x := range c.Projects {
		if x.Published {
			p.Projects = append(p.Projects, network.ProspectusProject{Title: x.Title, Area: x.Area, ClassLabel: x.ClassLabel, Photo: x.PhotoURL})
		}
	}
	p.Campus = []network.ProspectusSpace{}
	for _, x := range c.Facilities {
		p.Campus = append(p.Campus, network.ProspectusSpace{Title: x.Title, Photo: x.PhotoURL, Available: x.Available})
	}
	p.Files = []network.ProspectusFile{}
	for _, x := range c.Resources {
		p.Files = append(p.Files, network.ProspectusFile{Title: x.Title, FileName: x.FileName, Type: x.Type, Size: x.Size, UpdatedAt: x.UpdatedAt, URL: x.URL})
	}
	return p
}

// recount keeps the change since last year only while the number is the one it was worked out from.
func recount(was *network.PeopleCount, now int) *network.PeopleCount {
	if was != nil && was.Count == now {
		return was
	}
	return network.People(now, nil)
}
