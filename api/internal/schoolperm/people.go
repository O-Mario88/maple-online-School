package schoolperm

import (
	"context"
	"encoding/csv"
	"fmt"
	"net/http"
	"slices"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/O-Mario88/maple-online-School/api/internal/roles"
)

// person is someone who works at the school: their school roles and finance positions together.
type person struct {
	User  int64  `json:"user"`
	Name  string `json:"name"`
	Email string `json:"email"`
	// Positions are in the page's order; Memberships are the school-role rows, which invite, role and suspend act on.
	Positions   []string     `json:"positions"`
	Memberships []membership `json:"memberships"`
	// Status is active when any position is, else pending (invited), else suspended.
	Status    string     `json:"status"`
	LastLogin *time.Time `json:"last_login"`
	// Since is when they first joined or were invited.
	Since *time.Time `json:"since"`
	Photo *string    `json:"photo_url"`
}

type membership struct {
	ID     int64  `json:"id"`
	Role   string `json:"role"`
	Status string `json:"status"`
}

// people lists everyone with a school role or a finance position at the school.
func (h *Handler) people(ctx context.Context, school int64) ([]person, error) {
	rows, err := h.pool.Query(ctx, `
		SELECT u.id, COALESCE(NULLIF(u.full_name, ''), u.email), u.email, u.last_login, LEAST(m.since, f.since),
		       COALESCE(m.list, '[]'::jsonb), COALESCE(f.profiles, '{}')
		FROM accounts_user u
		LEFT JOIN LATERAL (
			SELECT jsonb_agg(jsonb_build_object('id', id, 'role', role, 'status', status) ORDER BY id) AS list, min(joined_at) AS since
			FROM institutions_institutionmembership WHERE institution_id = $1 AND user_id = u.id AND role = ANY($2)
		) m ON true
		LEFT JOIN LATERAL (
			SELECT array_agg(profile ORDER BY profile) AS profiles, min(granted_at) AS since FROM fin_staff WHERE school_id = $1 AND user_id = u.id
		) f ON true
		WHERE u.id IN (SELECT user_id FROM institutions_institutionmembership WHERE institution_id = $1 AND role = ANY($2)
		               UNION SELECT user_id FROM fin_staff WHERE school_id = $1)
		ORDER BY u.id`, school, roles.Staff)
	if err != nil {
		return nil, fmt.Errorf("people: %w", err)
	}
	return pgx.CollectRows(rows, func(row pgx.CollectableRow) (person, error) {
		var p person
		var finance []string
		if err := row.Scan(&p.User, &p.Name, &p.Email, &p.LastLogin, &p.Since, &p.Memberships, &finance); err != nil {
			return p, err
		}
		held := finance
		statuses := []string{}
		for _, m := range p.Memberships {
			held = append(held, m.Role)
			statuses = append(statuses, m.Status)
		}
		for _, pos := range Positions {
			if slices.Contains(held, pos.Key) {
				p.Positions = append(p.Positions, pos.Key)
			}
		}
		p.Status = "suspended"
		switch {
		case len(finance) > 0 || slices.Contains(statuses, "active"):
			p.Status = "active"
		case slices.Contains(statuses, "pending"):
			p.Status = "pending"
		}
		return p, nil
	})
}

func (h *Handler) addPhotos(ctx context.Context, people []person) error {
	ids := make([]int64, 0, len(people))
	for _, p := range people {
		ids = append(ids, p.User)
	}
	links, err := h.photos.Links(ctx, ids)
	if err != nil {
		return fmt.Errorf("photos: %w", err)
	}
	for i := range people {
		if l, ok := links[people[i].User]; ok {
			people[i].Photo = &l
		}
	}
	return nil
}

func (h *Handler) peopleCSV(w http.ResponseWriter, r *http.Request) {
	school, ok := h.leads(w, r)
	if !ok {
		return
	}
	people, err := h.people(r.Context(), school)
	if err != nil {
		serverError(w, "export people", err)
		return
	}
	rows := [][]string{{"Name", "Email", "Role", "Status", "Last Login"}}
	for _, p := range people {
		names := make([]string, 0, len(p.Positions))
		for _, key := range p.Positions {
			pos, _ := PositionOf(key)
			names = append(names, pos.Name)
		}
		last := ""
		if p.LastLogin != nil {
			last = p.LastLogin.In(eat).Format("Jan 2, 2006 3:04 PM")
		}
		rows = append(rows, []string{p.Name, p.Email, strings.Join(names, "; "), capital(p.Status), last})
	}
	writeCSV(w, fmt.Sprintf("school-%d-users.csv", school), rows)
}

func writeCSV(w http.ResponseWriter, name string, rows [][]string) {
	w.Header().Set("Content-Type", "text/csv; charset=utf-8")
	w.Header().Set("Content-Disposition", `attachment; filename="`+name+`"`)
	out := csv.NewWriter(w)
	for _, row := range rows {
		for i, cell := range row {
			row[i] = safeCell(cell)
		}
		_ = out.Write(row)
	}
	out.Flush()
}

// safeCell keeps a spreadsheet from reading a cell as a formula.
func safeCell(s string) string {
	if s != "" && strings.ContainsRune("=+-@\t\r", rune(s[0])) {
		return "'" + s
	}
	return s
}

func capital(s string) string {
	if s == "" {
		return s
	}
	return strings.ToUpper(s[:1]) + s[1:]
}

// SignedIn answers what Maple does when someone signs in: it keeps their last sign-in, and logs it at each school
// where they work.
func SignedIn(pool *pgxpool.Pool) func(ctx context.Context, user int64, ip string) {
	return func(ctx context.Context, user int64, ip string) {
		var name string
		if err := pool.QueryRow(ctx, `UPDATE accounts_user SET last_login = now() WHERE id = $1
			RETURNING COALESCE(NULLIF(full_name, ''), email)`, user).Scan(&name); err != nil {
			serverLog("keep sign-in", err)
			return
		}
		schools, err := workplaces(ctx, pool, user)
		if err != nil {
			serverLog("sign-in schools", err)
			return
		}
		for _, school := range schools {
			e := Entry{School: school, User: user, Actor: "System", Kind: "logins", Action: "Login successful", Detail: ShortName(name), IP: ip}
			if err := Record(ctx, pool, e); err != nil {
				serverLog("log sign-in", err)
			}
		}
	}
}

// ShortName is how the log names a person: their first name and the initial of their last, "Mary N.".
func ShortName(full string) string {
	parts := strings.Fields(full)
	if len(parts) < 2 {
		return full
	}
	last := []rune(parts[len(parts)-1])
	return parts[0] + " " + string(last[0]) + "."
}
