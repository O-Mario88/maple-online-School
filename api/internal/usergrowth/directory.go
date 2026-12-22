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

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
)

const (
	pageSize  = 8
	maxSearch = 100
	// maxPicked is how many ticked accounts one export takes.
	maxPicked = 200
	allDates  = ""
)

var (
	// pageSizes are the rows a page may hold: eight on a computer, five on a phone or tablet.
	pageSizes      = []int64{5, pageSize}
	roleFilters    = []string{"student", "teacher", "parent", "institution", "admin"}
	contextFilters = []string{"school", "independent"}
	statusFilters  = []string{"active", "pending", "flagged", "suspended", "deactivated"}
	planFilters    = []string{"trial", "free", "premium", "school"}
	// joinedDays are the ages of account the Joined filter offers, in days.
	joinedDays = map[string]int{"7d": 7, "30d": 30, "90d": 90, "365d": 365}
	// sortColumns are the columns the table sorts on. The first page is whoever signed in last.
	sortColumns = map[string]string{
		"recent": "d.last_login", "name": "lower(d.full_name)", "role": "d.role", "status": "d.status", "country": "d.country",
		"plan": "d.plan", "joined": "d.date_joined",
		"context": "(SELECT i.name FROM institutions_institution i WHERE i.id = d.school_id)",
	}
)

// UserRow is one account in the directory.
type UserRow struct {
	ID       int64  `json:"id"`
	Ref      string `json:"ref"`
	Name     string `json:"name"`
	Email    string `json:"email"`
	Role     string `json:"role"`
	School   string `json:"school"`
	Status   string `json:"status"`
	Country  string `json:"country"`
	Plan     string `json:"plan"`
	PlanName string `json:"plan_name"`
	Joined   string `json:"joined"`
}

// UserPage is one page of the directory.
type UserPage struct {
	Results   []UserRow `json:"results"`
	Total     int64     `json:"total"`
	Page      int64     `json:"page"`
	Pages     int64     `json:"pages"`
	Countries []string  `json:"countries"`
}

// userFilter is what the directory is narrowed to.
type userFilter struct {
	search, role, context, status, country, plan, joined string
	sort                                                 string
	desc                                                 bool
	ids                                                  []int64
}

func filterFrom(q url.Values) (userFilter, error) {
	f := userFilter{
		search: strings.TrimSpace(q.Get("q")), role: q.Get("role"), context: q.Get("context"), status: q.Get("status"),
		country: strings.ToUpper(q.Get("country")), plan: q.Get("plan"), joined: q.Get("joined"),
		sort: q.Get("sort"), desc: q.Get("dir") == "desc",
	}
	if f.sort == "" {
		f.sort, f.desc = "recent", true
	}
	for _, c := range []struct {
		value   string
		allowed []string
	}{{f.role, roleFilters}, {f.context, contextFilters}, {f.status, statusFilters}, {f.plan, planFilters}} {
		if c.value != "" && !slices.Contains(c.allowed, c.value) {
			return f, refused{http.StatusBadRequest, "bad_filter", "Choose one of the filters on the page."}
		}
	}
	if _, ok := joinedDays[f.joined]; f.joined != allDates && !ok {
		return f, refused{http.StatusBadRequest, "bad_filter", "Choose one of the filters on the page."}
	}
	if _, ok := sortColumns[f.sort]; !ok {
		return f, refused{http.StatusBadRequest, "bad_sort", "Sort by one of the table's columns."}
	}
	if len([]rune(f.search)) > maxSearch || len(f.country) > 10 {
		return f, refused{http.StatusBadRequest, "bad_filter", "Keep the search under 100 characters."}
	}
	ids, err := pickedFrom(q.Get("ids"))
	f.ids = ids
	return f, err
}

// pickedFrom reads the accounts ticked in the table, as "784310,784311".
func pickedFrom(text string) ([]int64, error) {
	if text == "" {
		return nil, nil
	}
	parts := strings.Split(text, ",")
	if len(parts) > maxPicked {
		return nil, refused{http.StatusBadRequest, "too_many", fmt.Sprintf("Choose at most %d accounts.", maxPicked)}
	}
	ids := make([]int64, 0, len(parts))
	for _, p := range parts {
		id, err := strconv.ParseInt(p, 10, 64)
		if err != nil || id <= 0 {
			return nil, refused{http.StatusBadRequest, "bad_filter", "Choose accounts from the page."}
		}
		ids = append(ids, id)
	}
	return ids, nil
}

// where is the filter as SQL over account_directory d, with its arguments.
func (f userFilter) where(now time.Time) (string, []any) {
	parts, args := []string{"true"}, []any{}
	add := func(clause string, value any) {
		args = append(args, value)
		parts = append(parts, strings.ReplaceAll(clause, "?", "$"+strconv.Itoa(len(args))))
	}
	if f.role != "" {
		add("d.role = ?", f.role)
	}
	switch f.context {
	case "school":
		parts = append(parts, "d.school_id IS NOT NULL")
	case "independent":
		parts = append(parts, "d.school_id IS NULL")
	}
	if f.status != "" {
		add("d.status = ?", f.status)
	}
	if f.country != "" {
		add("d.country = ?", f.country)
	}
	if f.plan != "" {
		add("d.plan = ?", f.plan)
	}
	if days, ok := joinedDays[f.joined]; ok {
		add("d.date_joined >= ?", now.AddDate(0, 0, -days))
	}
	if len(f.ids) > 0 {
		add("d.id = ANY(?::bigint[])", f.ids)
	}
	if f.search != "" {
		add(`(d.full_name ILIKE ? OR d.email ILIKE ? OR (d.phone <> '' AND d.phone ILIKE ?)
			OR d.id IN (`+schoolSearch+`)`+idClause(f.search)+`)`,
			"%"+likeSafe(f.search)+"%")
	}
	return strings.Join(parts, " AND "), args
}

// schoolSearch finds the accounts whose school's name matches (D-20). The directory's school is worked out per
// account, which took seconds over every account, so only the members of matching schools, and the parents of
// their learners, are looked at, and the directory's own school then decides as before.
const schoolSearch = `SELECT x.id FROM account_directory x WHERE x.id IN (
		SELECT m.user_id FROM institutions_institutionmembership m JOIN institutions_institution i ON i.id = m.institution_id
		WHERE i.name ILIKE ? AND m.status IN ('active', 'pending')
		UNION
		SELECT pp.user_id FROM accounts_parentprofile pp
		JOIN parent_portal_parentstudentlink l ON l.parent_profile_id = pp.id AND l.consent_status = 'approved'
		JOIN accounts_studentprofile sp ON sp.id = l.student_profile_id
		JOIN institutions_institutionmembership m ON m.user_id = sp.user_id AND m.status = 'active'
		JOIN institutions_institution i ON i.id = m.institution_id WHERE i.name ILIKE ?)
	AND x.school_id IN (SELECT i.id FROM institutions_institution i WHERE i.name ILIKE ?)`

// idClause also matches an account's id, typed as 784310 or U-784310. It holds digits only.
func idClause(search string) string {
	id, err := strconv.ParseInt(strings.TrimPrefix(strings.ToUpper(search), "U-"), 10, 64)
	if err != nil || id <= 0 {
		return ""
	}
	return " OR d.id = " + strconv.FormatInt(id, 10)
}

func likeSafe(s string) string {
	return strings.NewReplacer(`\`, `\\`, `%`, `\%`, `_`, `\_`).Replace(s)
}

func (f userFilter) order() string {
	dir := "ASC"
	if f.desc {
		dir = "DESC"
	}
	return sortColumns[f.sort] + " " + dir + " NULLS LAST, d.id DESC"
}

func (h *Handler) directory(w http.ResponseWriter, r *http.Request) {
	f, err := filterFrom(r.URL.Query())
	if err != nil {
		fail(w, "directory", err)
		return
	}
	page, err := strconv.ParseInt(r.URL.Query().Get("page"), 10, 64)
	if err != nil || page < 1 {
		page = 1
	}
	size := int64(pageSize)
	if text := r.URL.Query().Get("size"); text != "" {
		if size, err = strconv.ParseInt(text, 10, 64); err != nil || !slices.Contains(pageSizes, size) {
			httpx.WriteError(w, http.StatusBadRequest, "bad_size", "A page holds 5 or 8 accounts.")
			return
		}
	}
	out, err := h.users(r.Context(), f, page, size)
	if err != nil {
		fail(w, "directory", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, out)
}

func (h *Handler) users(ctx context.Context, f userFilter, page, size int64) (UserPage, error) {
	where, args := f.where(h.now())
	out := UserPage{Page: page, Results: []UserRow{}}
	if err := h.pool.QueryRow(ctx, "SELECT count(*) FROM account_directory d WHERE "+where, args...).Scan(&out.Total); err != nil {
		return out, fmt.Errorf("count accounts: %w", err)
	}
	out.Pages = max(1, (out.Total+size-1)/size)
	out.Page = min(page, out.Pages)
	rows, err := h.pool.Query(ctx, userRowSQL+where+" ORDER BY "+f.order()+
		fmt.Sprintf(" LIMIT %d OFFSET %d", size, (out.Page-1)*size)+userRowEnd, args...)
	if err != nil {
		return out, fmt.Errorf("list accounts: %w", err)
	}
	if out.Results, err = pgx.CollectRows(rows, scanUser); err != nil {
		return out, fmt.Errorf("list accounts: %w", err)
	}
	out.Countries, err = h.countries(ctx)
	return out, err
}

// userRowSQL reads directory rows. The page is chosen first, so names and plans are looked up for its rows only.
const (
	userRowSQL = `WITH page AS MATERIALIZED (
			SELECT row_number() OVER () AS n, d.id, d.full_name, d.email, d.role, d.school_id, d.status, d.country, d.plan, d.date_joined
			FROM (SELECT d.* FROM account_directory d WHERE `
	userRowEnd = `) d)
		SELECT p.id, p.full_name, p.email, p.role, COALESCE(i.name, ''), p.status, p.country, p.plan,
			COALESCE(CASE p.plan
				WHEN 'premium' THEN (SELECT a.name FROM access_subscriptions s JOIN access_plans a ON a.id = s.plan_id
					WHERE s.user_id = p.id ORDER BY s.paid_until DESC NULLS LAST LIMIT 1)
				WHEN 'school' THEN (SELECT a.name FROM access_subscriptions s JOIN access_plans a ON a.id = s.plan_id
					JOIN institutions_institutionmembership m ON m.institution_id = s.school_id AND m.status = 'active'
					WHERE m.user_id = p.id ORDER BY s.paid_until DESC NULLS LAST LIMIT 1) END, ''),
			p.date_joined
		FROM page p LEFT JOIN institutions_institution i ON i.id = p.school_id ORDER BY p.n`
)

func scanUser(row pgx.CollectableRow) (UserRow, error) {
	var u UserRow
	var joined time.Time
	err := row.Scan(&u.ID, &u.Name, &u.Email, &u.Role, &u.School, &u.Status, &u.Country, &u.Plan, &u.PlanName, &joined)
	u.Ref, u.Email, u.Joined = userRef(u.ID), maskEmail(u.Email), joined.In(eat).Format(time.DateOnly)
	return u, err
}

func userRef(id int64) string { return "U-" + strconv.FormatInt(id, 10) }

// maskEmail keeps enough of an address to recognise it: "grace.n***@kampalaedu.ug".
func maskEmail(email string) string {
	local, domain, ok := strings.Cut(email, "@")
	if !ok || local == "" {
		return "***"
	}
	runes := []rune(local)
	keep := min(3, max(1, len(runes)-2))
	if dot := slices.Index(runes, '.'); dot > 0 && dot+2 < len(runes) {
		keep = dot + 2
	}
	return string(runes[:keep]) + "***@" + domain
}

// maskPhone keeps a number's country code and its last two digits.
func maskPhone(phone string) string {
	const head, tail = 4, 2
	if len(phone) < head+tail+2 {
		return ""
	}
	return phone[:head] + strings.Repeat("*", len(phone)-head-tail) + phone[len(phone)-tail:]
}
