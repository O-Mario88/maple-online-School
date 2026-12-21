package usergrowth

import (
	"context"
	"fmt"
	"net/http"
	"net/url"
	"slices"
	"strconv"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
)

const (
	termWindow = "term"
	// longestWindow is as far back as a window goes, so the month before its first day is still counted in one read.
	longestWindow = 120
	maxSchools    = 300
)

// cells are the regions of Maple's servers and the countries each serves.
var cells = map[string][]string{
	"ea": {"UG", "KE", "TZ", "RW", "BI", "SS", "ET"},
	"wa": {"NG", "GH", "SL", "LR", "GM"},
	"za": {"ZA", "BW", "NA", "LS", "SZ", "ZM", "ZW", "MW"},
	"eu": {"GB", "IE", "DE", "FR", "NL", "SE"},
}

// classBands are the class filter's groups, by the education levels of every curriculum they take in.
var classBands = map[string][]string{
	"primary": {"Primary", "Upper Primary"},
	"lower":   {"Lower Secondary", "Junior School"},
	"upper":   {"Advanced Secondary", "Senior School"},
}

// segment is the people a page is narrowed to.
type segment struct {
	role, context, curriculum, class, platform, source, plan string
	countries                                                []string
	school                                                   int64
}

func segmentFrom(q url.Values) (segment, error) {
	s := segment{role: q.Get("role"), context: q.Get("context"), curriculum: q.Get("curriculum"), class: q.Get("class"), platform: q.Get("platform"),
		source: q.Get("source"), plan: q.Get("plan")}
	bad := refused{http.StatusBadRequest, "bad_filter", "Choose one of the filters on the page."}
	if s.role != "" && !slices.Contains(roleFilters, s.role) || s.context != "" && !slices.Contains(contextFilters, s.context) ||
		s.platform != "" && !platforms[s.platform] || len(s.curriculum) > 40 ||
		s.source != "" && !slices.Contains(journeySources, s.source) || s.plan != "" && !slices.Contains(planFilters, s.plan) {
		return s, bad
	}
	if _, ok := classBands[s.class]; s.class != "" && !ok {
		return s, bad
	}
	switch region := q.Get("region"); {
	case region == "":
	case cells[region] != nil:
		s.countries = cells[region]
	case len(region) == 2:
		s.countries = []string{strings.ToUpper(region)}
	default:
		return s, bad
	}
	if school := q.Get("school"); school != "" {
		id, err := strconv.ParseInt(school, 10, 64)
		if err != nil || id <= 0 {
			return s, bad
		}
		s.school = id
	}
	return s, nil
}

// arguments collects a query's values and names them.
type arguments struct{ list []any }

func (a *arguments) add(value any) string {
	a.list = append(a.list, value)
	return "$" + strconv.Itoa(len(a.list))
}

// memberOf is whether the account in a column is at a school, itself or through a child it looks after. and narrows the
// membership m.
func memberOf(column, and string) string {
	return fmt.Sprintf(`(EXISTS (SELECT 1 FROM institutions_institutionmembership m WHERE m.user_id = %[1]s AND m.status = 'active'%[2]s)
		OR EXISTS (SELECT 1 FROM accounts_parentprofile pp JOIN parent_portal_parentstudentlink l ON l.parent_profile_id = pp.id AND l.consent_status = 'approved'
			JOIN accounts_studentprofile sp ON sp.id = l.student_profile_id
			JOIN institutions_institutionmembership m ON m.user_id = sp.user_id AND m.status = 'active'%[2]s WHERE pp.user_id = %[1]s))`, column, and)
}

// people is the segment as SQL over a column holding account ids, "" when it is everyone.
func (s segment) people(column string, a *arguments) string {
	var parts []string
	if s.role != "" {
		parts = append(parts, "u.role = "+a.add(s.role))
	}
	if s.countries != nil {
		parts = append(parts, "u.country_code = ANY("+a.add(s.countries)+")")
	}
	switch s.context {
	case "school":
		parts = append(parts, memberOf("u.id", ""))
	case "independent":
		parts = append(parts, "NOT "+memberOf("u.id", ""))
	}
	if s.school != 0 {
		parts = append(parts, memberOf("u.id", " AND m.institution_id = "+a.add(s.school)))
	}
	if s.curriculum != "" || s.class != "" {
		where := "s.account_id = u.id"
		if s.curriculum != "" {
			where += " AND t.code = " + a.add(s.curriculum)
		}
		if s.class != "" {
			where += " AND l.name = ANY(" + a.add(classBands[s.class]) + ")"
		}
		parts = append(parts, `EXISTS (SELECT 1 FROM account_setups s JOIN curriculum_curriculumtrack t ON t.id = s.track_id
			JOIN curriculum_classlevel c ON c.id = s.class_level_id JOIN curriculum_educationlevel l ON l.id = c.level_id WHERE `+where+")")
	}
	if s.source != "" {
		parts = append(parts, "EXISTS (SELECT 1 FROM signup_journeys j WHERE j.user_id = u.id AND j.source = "+a.add(s.source)+")")
	}
	if s.plan != "" {
		parts = append(parts, "EXISTS (SELECT 1 FROM account_directory d WHERE d.id = u.id AND d.plan = "+a.add(s.plan)+")")
	}
	if parts == nil {
		return ""
	}
	return " AND " + column + " IN (SELECT u.id FROM accounts_user u WHERE " + strings.Join(parts, " AND ") + ")"
}

// dayWindow is the days a page is about: through is the last full day in East Africa, so a day still going never reads as
// a fall.
type dayWindow struct {
	through time.Time
	days    int
}

func (d dayWindow) from() time.Time { return d.through.AddDate(0, 0, 1-d.days) }

func (h *Handler) window(ctx context.Context, key string) (dayWindow, error) {
	now := h.now().In(eat)
	out := dayWindow{through: time.Date(now.Year(), now.Month(), now.Day()-1, 0, 0, 0, 0, time.UTC)}
	if key == "" {
		key = defaultWindow
	}
	if key != termWindow {
		days, ok := windows[key]
		if !ok {
			return out, refused{http.StatusBadRequest, "bad_window", "Choose 7, 30 or 90 days, or this term."}
		}
		out.days = days
		return out, nil
	}
	// Terms are the schools' own: this term began when most schools' did.
	var began time.Time
	err := h.pool.QueryRow(ctx, `SELECT COALESCE((SELECT start_date FROM scheduling_academicterm WHERE $1::date BETWEEN start_date AND end_date
		GROUP BY start_date ORDER BY count(*) DESC, start_date DESC LIMIT 1), $1::date - 89)`, out.through).Scan(&began)
	if err != nil {
		return out, fmt.Errorf("this term: %w", err)
	}
	out.days = min(max(int(out.through.Sub(began).Hours()/24)+1, windows["7d"]), longestWindow)
	return out, nil
}

// SegmentChoices are what the page's filters offer.
type SegmentChoices struct {
	Countries  []string           `json:"countries"`
	Schools    []SchoolChoice     `json:"schools"`
	Curricula  []CurriculumChoice `json:"curricula"`
	TermOffers bool               `json:"term"`
}

// SchoolChoice is a school with people on Maple.
type SchoolChoice struct {
	ID   int64  `json:"id"`
	Name string `json:"name"`
}

// CurriculumChoice is a curriculum learners follow on Maple.
type CurriculumChoice struct {
	Code    string `json:"code"`
	Name    string `json:"name"`
	Country string `json:"country"`
}

// countries are where Maple's accounts are.
func (h *Handler) countries(ctx context.Context) ([]string, error) {
	rows, err := h.pool.Query(ctx, `SELECT DISTINCT country_code FROM accounts_user WHERE country_code <> '' ORDER BY 1`)
	if err != nil {
		return nil, fmt.Errorf("countries: %w", err)
	}
	list, err := pgx.CollectRows(rows, pgx.RowTo[string])
	if err != nil {
		return nil, fmt.Errorf("countries: %w", err)
	}
	return list, nil
}

func (h *Handler) choices(ctx context.Context) (SegmentChoices, error) {
	out := SegmentChoices{Countries: []string{}, Schools: []SchoolChoice{}, Curricula: []CurriculumChoice{}}
	var err error
	if out.Countries, err = h.countries(ctx); err != nil {
		return out, err
	}
	rows, err := h.pool.Query(ctx, `SELECT i.id, i.name FROM institutions_institution i WHERE i.is_active
		AND EXISTS (SELECT 1 FROM institutions_institutionmembership m WHERE m.institution_id = i.id AND m.status = 'active') ORDER BY i.name, i.id LIMIT $1`, maxSchools)
	if err == nil {
		out.Schools, err = pgx.CollectRows(rows, pgx.RowToStructByPos[SchoolChoice])
	}
	if err != nil {
		return out, fmt.Errorf("schools: %w", err)
	}
	rows, err = h.pool.Query(ctx, `SELECT t.code, t.name, COALESCE(c.code, '') FROM curriculum_curriculumtrack t LEFT JOIN curriculum_country c ON c.id = t.country_id
		WHERE t.status = 'published' AND t.code IS NOT NULL ORDER BY t.id`)
	if err == nil {
		out.Curricula, err = pgx.CollectRows(rows, pgx.RowToStructByPos[CurriculumChoice])
	}
	if err != nil {
		return out, fmt.Errorf("curricula: %w", err)
	}
	err = h.pool.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM scheduling_academicterm WHERE $1::date BETWEEN start_date AND end_date)`, h.now().In(eat)).Scan(&out.TermOffers)
	if err != nil {
		return out, fmt.Errorf("terms: %w", err)
	}
	return out, nil
}
