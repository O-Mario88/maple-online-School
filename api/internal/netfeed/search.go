package netfeed

import (
	"context"
	"fmt"
	"net/http"
	"slices"
	"strings"
	"unicode/utf8"

	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

// The search box on every School Network page (acceptance audit A115). It finds what the viewer could already open:
// listed schools, teachers with a public page, and the posts and vacancies their own network shows them.

const (
	searchLimit   = 60
	minSearch     = 2
	maxSearch     = 80
	foundEach     = 5
	foundTitleMax = 90
)

// likeWords keeps the signs that mean something to LIKE as plain characters.
var likeWords = strings.NewReplacer(`\`, `\\`, `%`, `\%`, `_`, `\_`)

type FoundSchool struct {
	Slug   string   `json:"slug"`
	Name   string   `json:"name"`
	Town   string   `json:"town"`
	Levels []string `json:"levels"`
}

type FoundTeacher struct {
	Handle  string `json:"handle"`
	Name    string `json:"name"`
	Subject string `json:"subject"`
	School  string `json:"school"`
}

type FoundPost struct {
	ID     int64  `json:"id"`
	Kind   string `json:"kind"`
	Title  string `json:"title"`
	By     string `json:"by"`
	School string `json:"school"`
}

// FoundOpportunity is a school's vacancy (Slug opens the school) or a post about one (Post opens it).
type FoundOpportunity struct {
	Title  string `json:"title"`
	School string `json:"school"`
	Slug   string `json:"slug"`
	Post   int64  `json:"post"`
}

type Found struct {
	Schools       []FoundSchool      `json:"schools"`
	Teachers      []FoundTeacher     `json:"teachers"`
	Posts         []FoundPost        `json:"posts"`
	Opportunities []FoundOpportunity `json:"opportunities"`
}

const listedSchool = `i.is_active AND p.verified_at IS NOT NULL AND p.published_at IS NOT NULL`

const foundSchoolsSQL = `SELECT p.slug, i.name, p.town, p.levels
	FROM network_profiles p JOIN institutions_institution i ON i.id = p.school_id
	WHERE ` + listedSchool + ` AND (i.name ILIKE $1 OR p.town ILIKE $1 OR p.district ILIKE $1)
	ORDER BY (i.name ILIKE $1) DESC, i.name LIMIT $2`

const foundTeachersSQL = `SELECT s.handle, u.full_name, COALESCE(NULLIF(t.subject, ''), s.title), COALESCE(at.name, '')
	FROM teacher_storefronts s JOIN accounts_user u ON u.id = s.user_id
	LEFT JOIN tutor_profiles t ON t.user_id = s.user_id
	LEFT JOIN LATERAL (SELECT i.name FROM institutions_institutionmembership m JOIN institutions_institution i ON i.id = m.institution_id
		WHERE m.user_id = s.user_id AND m.status = 'active' AND i.is_active ORDER BY m.id LIMIT 1) at ON true
	WHERE s.published AND u.is_active AND u.role = 'teacher'
	  AND (u.full_name ILIKE $1 OR s.title ILIKE $1 OR t.subject ILIKE $1 OR at.name ILIKE $1)
	ORDER BY (u.full_name ILIKE $1) DESC, u.full_name LIMIT $2`

const foundVacanciesSQL = `SELECT n.title, i.name, p.slug, 0::bigint
	FROM network_vacancies n JOIN network_profiles p ON p.school_id = n.school_id JOIN institutions_institution i ON i.id = p.school_id
	WHERE ` + listedSchool + ` AND n.closes_on >= current_date
	  AND (n.title ILIKE $1 OR i.name ILIKE $1 OR p.town ILIKE $1 OR EXISTS (SELECT 1 FROM unnest(n.subjects) x WHERE x ILIKE $1))
	ORDER BY n.closes_on, n.id LIMIT $2`

func found[T any](ctx context.Context, s *PostgresStore, sql, words string) ([]T, error) {
	rows, err := s.pool.Query(ctx, sql, words, foundEach)
	if err != nil {
		return nil, fmt.Errorf("network search: %w", err)
	}
	out, err := pgx.AppendRows([]T{}, rows, pgx.RowToStructByPos[T])
	if err != nil {
		return nil, fmt.Errorf("network search: %w", err)
	}
	return out, nil
}

// headline is a post's title, or the start of what it says.
func headline(r dbgen.VisiblePostsRow) string {
	text := strings.Join(strings.Fields(r.Title), " ")
	if text == "" {
		text = strings.Join(strings.Fields(r.Body), " ")
	}
	if utf8.RuneCountInString(text) <= foundTitleMax {
		return text
	}
	return strings.TrimSpace(string([]rune(text)[:foundTitleMax])) + "…"
}

func foundPost(r dbgen.VisiblePostsRow) FoundPost {
	school := r.SchoolName
	if school == "" {
		school = r.AuthorPlace
	}
	return FoundPost{ID: r.ID, Kind: r.Kind, Title: headline(r), By: r.AuthorName, School: school}
}

// Search is what the viewer may open that has the words in it, up to foundEach of each kind.
func (s *PostgresStore) Search(ctx context.Context, v Viewer, words string) (Found, error) {
	like := "%" + likeWords.Replace(words) + "%"
	var out Found
	var err error
	if out.Schools, err = found[FoundSchool](ctx, s, foundSchoolsSQL, like); err != nil {
		return Found{}, err
	}
	if out.Teachers, err = found[FoundTeacher](ctx, s, foundTeachersSQL, like); err != nil {
		return Found{}, err
	}
	out.Opportunities = []FoundOpportunity{}
	if IsTeacher(v) || len(v.Staff) > 0 {
		if out.Opportunities, err = found[FoundOpportunity](ctx, s, foundVacanciesSQL, like); err != nil {
			return Found{}, err
		}
	}
	p := FeedParams(v)
	p.LookFor = like
	p.Tab, p.PageLimit = "opportunities", foundEach
	jobs, err := s.q.VisiblePosts(ctx, p)
	if err != nil {
		return Found{}, fmt.Errorf("network search: opportunities: %w", err)
	}
	for _, r := range jobs[:min(len(jobs), foundEach-len(out.Opportunities))] {
		f := foundPost(r)
		out.Opportunities = append(out.Opportunities, FoundOpportunity{Title: f.Title, School: f.School, Post: f.ID})
	}
	p.Tab, p.PageLimit = "all", feedLimit
	rows, err := s.q.VisiblePosts(ctx, p)
	if err != nil {
		return Found{}, fmt.Errorf("network search: posts: %w", err)
	}
	rows = slices.DeleteFunc(rows, func(r dbgen.VisiblePostsRow) bool { return r.Kind == "vacancy" })
	out.Posts = make([]FoundPost, 0, foundEach)
	for _, r := range rows[:min(len(rows), foundEach)] {
		out.Posts = append(out.Posts, foundPost(r))
	}
	return out, nil
}

func (h *Handler) search(w http.ResponseWriter, r *http.Request) {
	words := strings.Join(strings.Fields(r.URL.Query().Get("q")), " ")
	if n := utf8.RuneCountInString(words); n < minSearch || n > maxSearch {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Search with 2 to 80 characters.")
		return
	}
	v, err := h.viewer(r)
	if err != nil {
		fail(w, err)
		return
	}
	out, err := h.store.Search(r.Context(), v, words)
	if err != nil {
		fail(w, err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, out)
}
