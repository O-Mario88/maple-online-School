package network

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/site"
)

const (
	discoverLimit   = 50
	maxSponsored    = 3
	minCompared     = 2
	maxCompared     = 4
	maxSponsorDays  = 366
	discoverTimeout = 5 * time.Second
)

// Discovery ranks and compares the schools on the School Network, from evidence on Maple.
type Discovery struct {
	pool        *pgxpool.Pool
	requireUser func(http.Handler) http.Handler
	files       FileLinks
}

// FileLinks signs links to the files schools share.
type FileLinks interface{ File(id string) string }

// WithFiles lets a prospectus link to the school's files.
func (d *Discovery) WithFiles(files FileLinks) *Discovery {
	d.files = files
	return d
}

// NewDiscovery serves discovery from pool.
func NewDiscovery(pool *pgxpool.Pool, requireUser func(http.Handler) http.Handler) *Discovery {
	return &Discovery{pool: pool, requireUser: requireUser}
}

// Mount adds the routes.
func (d *Discovery) Mount(r chi.Router) {
	r.Group(func(r chi.Router) {
		r.Use(d.requireUser)
		r.Get("/api/v1/network/discover/", d.discover)
		r.Get("/api/v1/network/compare/", d.compare)
		r.Get("/api/v1/network/prospectus/{slug}/", d.prospectus)
		r.Put("/api/v1/network/sponsored/", d.sponsor)
	})
}

// schoolFacts is a school's profile facts shown beside its ranking.
type schoolFacts struct {
	RankedSchool
	Slug       string         `json:"slug"`
	Town       string         `json:"town"`
	District   string         `json:"district"`
	Stay       string         `json:"stay"`
	Mode       string         `json:"mode"`
	Levels     []string       `json:"levels"`
	Curricula  []string       `json:"curricula"`
	Fees       map[string]any `json:"fees"`
	Pass       map[string]any `json:"pass"`
	ExamCentre map[string]any `json:"exam_centre"`
	// DistanceKm is the straight line from the learner's district, nil when either place isn't known.
	DistanceKm *float64 `json:"distance_km"`
	// Learners and Teachers are nil until the school records them.
	Learners *int     `json:"learners"`
	Teachers *int     `json:"teachers"`
	Sports   []string `json:"sports"`
	// Projects are the titles of the first projects the school published.
	Projects []string `json:"projects"`
	Photo    *string  `json:"photo"`
}

// evidenceSelect gathers each listed school's evidence. $1 is the learner's district, empty when unknown.
const evidenceSelect = `
	SELECT p.school_id, i.name, p.slug, p.town, p.district, p.stay, p.mode, p.levels, p.curricula, p.fee_min_ugx, p.fee_max_ugx,
	       p.pass_rate, COALESCE(p.pass_exam, ''), p.pass_year, COALESCE(p.pass_source, ''), p.learners, p.teachers,
	       cardinality(p.facilities), p.scholarships,
	       (SELECT count(DISTINCT o.subject_id) FROM school_subject_offerings o WHERE o.institution_id = p.school_id)::int,
	       (SELECT count(DISTINCT t.id) FROM project_teams t JOIN project_team_members m ON m.team_id = t.id
	          JOIN institutions_institutionmembership im ON im.user_id = m.learner_id AND im.institution_id = p.school_id
	        WHERE t.status = 'completed' AND t.updated_at > now() - interval '1 year')::int,
	       (SELECT count(*) FROM school_library_items l WHERE l.institution_id = p.school_id)::int,
	       (SELECT count(DISTINCT c.kind) FROM co_curricular_activities c WHERE c.institution_id = p.school_id AND c.archived_at IS NULL)::int,
	       EXISTS (SELECT 1 FROM school_accommodations a WHERE a.institution_id = p.school_id AND a.withdrawn_at IS NULL),
	       (SELECT (a.pass_rate - b.pass_rate)::int FROM network_result_submissions a
	          JOIN network_result_submissions b ON b.school_id = a.school_id AND b.exam = a.exam AND b.decision = 'approved' AND b.year < a.year
	        WHERE a.school_id = p.school_id AND a.decision = 'approved' ORDER BY a.year DESC, b.year DESC LIMIT 1),
	       CASE WHEN $1 = '' THEN NULL
	            WHEN lower(p.district) = lower($1) THEN 0::float8
	            ELSE (SELECT 12742 * asin(sqrt(power(sin(radians((y.lat - x.lat)::float8) / 2), 2)
	                    + cos(radians(x.lat::float8)) * cos(radians(y.lat::float8)) * power(sin(radians((y.lng - x.lng)::float8) / 2), 2)))
	                  FROM network_district_centres x, network_district_centres y
	                  WHERE lower(x.district) = lower(p.district) AND lower(y.district) = lower($1)) END,
	       COALESCE(is_exam_centre(p.school_id) AND ec.external, false), COALESCE(ec.exams, '{}'), COALESCE(ec.centre_number, ''),
	       p.sports, COALESCE(p.gallery[1], ''),
	       ARRAY(SELECT n.title FROM network_projects n WHERE n.school_id = p.school_id AND n.published_at IS NOT NULL
	             ORDER BY n.position, n.id LIMIT 3)
	FROM network_profiles p
	JOIN institutions_institution i ON i.id = p.school_id
	LEFT JOIN network_exam_centres ec ON ec.school_id = p.school_id
	WHERE p.verified_at IS NOT NULL AND p.published_at IS NOT NULL AND i.is_active`

func scanFacts(rows pgx.Rows) (schoolFacts, error) {
	var f schoolFacts
	var e Evidence
	var feeMin, feeMax *int64
	var passExam, passSource string
	var passYear *int16
	var centre bool
	var exams []string
	var number, photo string
	if err := rows.Scan(&f.School, &f.Name, &f.Slug, &f.Town, &f.District, &f.Stay, &f.Mode, &f.Levels, &f.Curricula,
		&feeMin, &feeMax, &e.PassRate, &passExam, &passYear, &passSource, &e.Learners, &e.Teachers, &e.Facilities,
		&e.Scholarships, &e.Subjects, &e.ProjectsDone, &e.Resources, &e.CoKinds, &e.Accommodations, &e.PassChange,
		&e.DistanceKm, &centre, &exams, &number, &f.Sports, &photo, &f.Projects); err != nil {
		return f, fmt.Errorf("school evidence: %w", err)
	}
	f.Ranking = rank(e)
	f.DistanceKm = e.DistanceKm
	f.Fees = map[string]any{"min_ugx": feeMin, "max_ugx": feeMax}
	f.Pass = map[string]any{"rate": e.PassRate, "exam": passExam, "year": passYear, "source": passSource}
	f.ExamCentre = map[string]any{"verified": centre, "exams": exams, "number": number}
	f.Learners, f.Teachers = known(e.Learners), known(e.Teachers)
	if photo != "" {
		link := site.AssetURL(photo)
		f.Photo = &link
	}
	return f, nil
}

// known is a count the school has recorded, or nil: none recorded is not a school of nobody.
func known(n int) *int {
	if n <= 0 {
		return nil
	}
	return &n
}

// District is the district to measure distance from: the one asked for, or the learner's saved preference.
func District(ctx context.Context, pool *pgxpool.Pool, user int64, asked string) (string, error) {
	if near := strings.TrimSpace(asked); near != "" {
		return near, nil
	}
	var district string
	err := pool.QueryRow(ctx, `SELECT COALESCE(district, '') FROM network_prefs WHERE user_id = $1`, user).Scan(&district)
	if errors.Is(err, pgx.ErrNoRows) {
		return "", nil
	}
	if err != nil {
		return "", fmt.Errorf("the learner's district: %w", err)
	}
	return district, nil
}

func learnerDistrict(ctx context.Context, d *Discovery, r *http.Request) (string, error) {
	return District(ctx, d.pool, identity.UserFrom(ctx).ID, r.URL.Query().Get("near"))
}

// Standing is a listed school's place in discovery: its score, and how far it is from the learner's district.
type Standing struct {
	Score      float64
	DistanceKm *float64
}

// Standings are the standings of the listed schools among ids, by the same evidence and weights as discovery.
func Standings(ctx context.Context, pool *pgxpool.Pool, near string, ids []int64) (map[int64]Standing, error) {
	list, err := facts(ctx, pool, near, " AND p.school_id = ANY($2)", ids)
	if err != nil {
		return nil, err
	}
	out := make(map[int64]Standing, len(list))
	for _, f := range list {
		out[f.School] = Standing{Score: f.Score, DistanceKm: f.DistanceKm}
	}
	return out, nil
}

func facts(ctx context.Context, pool *pgxpool.Pool, near, where string, args ...any) ([]schoolFacts, error) {
	rows, err := pool.Query(ctx, evidenceSelect+where, append([]any{near}, args...)...)
	if err != nil {
		return nil, fmt.Errorf("discover: %w", err)
	}
	defer rows.Close()
	out := []schoolFacts{}
	for rows.Next() {
		f, err := scanFacts(rows)
		if err != nil {
			return nil, err
		}
		out = append(out, f)
	}
	return out, rows.Err()
}

func failed(w http.ResponseWriter, r *http.Request, err error) {
	slog.ErrorContext(r.Context(), "network discovery", "err", err)
	httpx.WriteError(w, http.StatusInternalServerError, "server_error", "Something went wrong. Please try again.")
}

// discover ranks the listed schools that match the filters, with live sponsored placements shown apart.
func (d *Discovery) discover(w http.ResponseWriter, r *http.Request) {
	ctx, cancel := context.WithTimeout(r.Context(), discoverTimeout)
	defer cancel()
	q := r.URL.Query()
	where, args := "", []any{}
	for _, f := range []struct{ param, clause string }{
		{"district", " AND lower(p.district) = lower($%d)"},
		{"level", " AND $%d = ANY(p.levels)"},
		{"curriculum", " AND $%d = ANY(p.curricula)"},
		{"exam", " AND is_exam_centre(p.school_id) AND ec.external AND upper($%d) = ANY(ec.exams)"},
	} {
		v := strings.TrimSpace(q.Get(f.param))
		if v == "" {
			continue
		}
		if utf8.RuneCountInString(v) > maxFilter {
			httpx.WriteError(w, http.StatusBadRequest, "invalid", "Filters can be up to 120 characters.")
			return
		}
		args = append(args, v)
		where += fmt.Sprintf(f.clause, len(args)+1)
	}
	near, err := learnerDistrict(ctx, d, r)
	if err != nil {
		failed(w, r, err)
		return
	}
	list, err := facts(ctx, d.pool, near, where, args...)
	if err != nil {
		failed(w, r, err)
		return
	}
	ranked := make([]RankedSchool, len(list))
	byID := make(map[int64]schoolFacts, len(list))
	for i, f := range list {
		ranked[i] = f.RankedSchool
		byID[f.School] = f
	}
	sortRanked(ranked)
	results := make([]schoolFacts, 0, min(len(ranked), discoverLimit))
	for _, s := range ranked[:min(len(ranked), discoverLimit)] {
		results = append(results, byID[s.School])
	}
	sponsored, err := d.sponsoredAmong(ctx, byID)
	if err != nil {
		failed(w, r, err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"results": results, "count": len(ranked), "sponsored": sponsored,
		"near": near, "method": rankMethod()})
}

// sponsoredAmong is the live sponsored placements among the matching schools, each labelled and with its own score.
func (d *Discovery) sponsoredAmong(ctx context.Context, byID map[int64]schoolFacts) ([]map[string]any, error) {
	rows, err := d.pool.Query(ctx, `SELECT DISTINCT ON (school_id) school_id FROM network_sponsored_placements
		WHERE current_date BETWEEN starts_on AND ends_on ORDER BY school_id, id`)
	if err != nil {
		return nil, fmt.Errorf("sponsored: %w", err)
	}
	ids, err := pgx.CollectRows(rows, pgx.RowTo[int64])
	if err != nil {
		return nil, fmt.Errorf("sponsored: %w", err)
	}
	out := []map[string]any{}
	for _, id := range ids {
		f, ok := byID[id]
		if !ok || len(out) == maxSponsored {
			continue
		}
		out = append(out, map[string]any{"school": f.School, "name": f.Name, "slug": f.Slug, "town": f.Town,
			"district": f.District, "score": f.Score, "evidenced": f.Evidenced, "label": "Sponsored"})
	}
	return out, nil
}

// compare shows two to four listed schools side by side, in the order asked.
func (d *Discovery) compare(w http.ResponseWriter, r *http.Request) {
	ctx, cancel := context.WithTimeout(r.Context(), discoverTimeout)
	defer cancel()
	parts := strings.Split(r.URL.Query().Get("ids"), ",")
	ids := make([]int64, 0, len(parts))
	for _, p := range parts {
		id, err := strconv.ParseInt(strings.TrimSpace(p), 10, 64)
		if err != nil || id <= 0 {
			continue
		}
		ids = append(ids, id)
	}
	if len(ids) < minCompared || len(ids) > maxCompared || len(parts) > maxCompared {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Compare two to four schools.")
		return
	}
	near, err := learnerDistrict(ctx, d, r)
	if err != nil {
		failed(w, r, err)
		return
	}
	list, err := facts(ctx, d.pool, near, " AND p.school_id = ANY($2)", ids)
	if err != nil {
		failed(w, r, err)
		return
	}
	byID := make(map[int64]schoolFacts, len(list))
	for _, f := range list {
		byID[f.School] = f
	}
	results := make([]schoolFacts, 0, len(ids))
	for _, id := range ids {
		f, ok := byID[id]
		if !ok {
			httpx.WriteError(w, http.StatusNotFound, "not_found", "One of those schools isn't listed on the School Network.")
			return
		}
		results = append(results, f)
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"results": results, "near": near, "method": rankMethod()})
}

// sponsor places a school's sponsored listing for a period. Only Maple's administrators place them.
func (d *Discovery) sponsor(w http.ResponseWriter, r *http.Request) {
	u := identity.UserFrom(r.Context())
	if u.Role != "admin" {
		httpx.WriteError(w, http.StatusForbidden, "permission_denied", "Only Maple's administrators place sponsored listings.")
		return
	}
	var in struct {
		School   int64  `json:"school"`
		StartsOn string `json:"starts_on"`
		EndsOn   string `json:"ends_on"`
	}
	if err := httpx.DecodeJSON(r, &in); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "The request couldn't be read.")
		return
	}
	starts, err1 := time.Parse(time.DateOnly, in.StartsOn)
	ends, err2 := time.Parse(time.DateOnly, in.EndsOn)
	if err1 != nil || err2 != nil || ends.Before(starts) || ends.Sub(starts) > maxSponsorDays*24*time.Hour {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Give a start and end date (YYYY-MM-DD), at most a year apart.")
		return
	}
	var id int64
	err := d.pool.QueryRow(r.Context(), `INSERT INTO network_sponsored_placements (school_id, starts_on, ends_on, created_by)
		SELECT school_id, $2, $3, $4 FROM network_profiles WHERE school_id = $1 AND verified_at IS NOT NULL RETURNING id`,
		in.School, in.StartsOn, in.EndsOn, u.ID).Scan(&id)
	if errors.Is(err, pgx.ErrNoRows) {
		httpx.WriteError(w, http.StatusNotFound, "not_found", "Only a verified school can be sponsored.")
		return
	}
	if err != nil {
		failed(w, r, err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"id": id})
}
