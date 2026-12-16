package curriculum

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"slices"
	"strconv"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
	"github.com/O-Mario88/maple-online-School/api/internal/roles"
)

// A Kenyan Senior School's pathway tier (docs/kenya-assessment-chain.md, A6; Edwin's specification of 16 Dec 2026).
// A triple-pathway school offers all three of KICD's pathways and a dual-pathway school offers STEM and one other.
// The school's staff see it; its leaders set it.

// Pathway is one of KICD's three Senior School pathways.
type Pathway struct {
	Code string `json:"code"`
	Name string `json:"name"`
}

// kicdPathways are KICD's pathways in KICD's order, the order they are kept in.
var kicdPathways = []Pathway{
	{"STEM", "STEM"}, {"SOCIAL_SCIENCES", "Social Sciences"}, {"ARTS_SPORTS_SCIENCE", "Arts and Sports Science"},
}

const (
	dualTier   = "DUAL_PATHWAY"
	tripleTier = "TRIPLE_PATHWAY"
	stem       = "STEM"
	kenya      = "KE"
)

// SeniorPathways is GET /api/v1/curriculum/schools/{school}/senior-pathways/; tier is empty until the school sets it.
type SeniorPathways struct {
	Tier      string     `json:"tier"`
	Pathways  []string   `json:"pathways"`
	Options   []Pathway  `json:"options"`
	UpdatedBy string     `json:"updated_by"`
	UpdatedAt *time.Time `json:"updated_at"`
}

// SeniorPathwaysInput sets the tier and the pathways the school offers.
type SeniorPathwaysInput struct {
	Tier     string   `json:"tier"`
	Pathways []string `json:"pathways"`
}

type seniorPathwaysHandler struct{ pool *pgxpool.Pool }

func newSeniorPathwaysHandler(pool *pgxpool.Pool) *seniorPathwaysHandler {
	return &seniorPathwaysHandler{pool: pool}
}

func (h *seniorPathwaysHandler) mount(r chi.Router) {
	r.Get("/api/v1/curriculum/schools/{school}/senior-pathways/", h.get)
	r.Put("/api/v1/curriculum/schools/{school}/senior-pathways/", h.put)
}

func (h *seniorPathwaysHandler) get(w http.ResponseWriter, r *http.Request) {
	school, err := strconv.ParseInt(chi.URLParam(r, "school"), 10, 64)
	if err != nil {
		writeSeniorPathwaysError(w, errNoSchool)
		return
	}
	q := dbgen.New(h.pool)
	if _, err := schoolFor(r.Context(), q, identity.UserFrom(r.Context()).ID, school, roles.Staff); err != nil {
		writeSeniorPathwaysError(w, err)
		return
	}
	page, err := loadSeniorPathways(r.Context(), q, school)
	if err != nil {
		writeSeniorPathwaysError(w, err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, page)
}

func (h *seniorPathwaysHandler) put(w http.ResponseWriter, r *http.Request) {
	school, err := strconv.ParseInt(chi.URLParam(r, "school"), 10, 64)
	if err != nil {
		writeSeniorPathwaysError(w, errNoSchool)
		return
	}
	var in SeniorPathwaysInput
	if err := httpx.DecodeJSON(r, &in); err != nil {
		writeSeniorPathwaysError(w, errBadSetup{"Send tier and pathways."})
		return
	}
	user := identity.UserFrom(r.Context()).ID
	q := dbgen.New(h.pool)
	s, err := schoolFor(r.Context(), q, user, school, roles.Leaders)
	if err != nil {
		writeSeniorPathwaysError(w, err)
		return
	}
	if s.CountryCode != kenya {
		writeSeniorPathwaysError(w, errBadSetup{"Senior School pathways are Kenya's: this school is not in Kenya."})
		return
	}
	pathways, err := checkSeniorPathways(in)
	if err != nil {
		writeSeniorPathwaysError(w, err)
		return
	}
	if err := q.SaveSchoolSeniorPathways(r.Context(), dbgen.SaveSchoolSeniorPathwaysParams{InstitutionID: school,
		Tier: in.Tier, Pathways: pathways, UpdatedBy: pgtype.Int8{Int64: user, Valid: true}}); err != nil {
		writeSeniorPathwaysError(w, fmt.Errorf("save pathways: %w", err))
		return
	}
	page, err := loadSeniorPathways(r.Context(), q, school)
	if err != nil {
		writeSeniorPathwaysError(w, err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, page)
}

// schoolFor is the school when the user holds one of allowed there, errNotLeader when they work elsewhere.
func schoolFor(ctx context.Context, q *dbgen.Queries, user, school int64, allowed []string) (dbgen.OfferingSchoolRow, error) {
	s, err := q.OfferingSchool(ctx, dbgen.OfferingSchoolParams{UserID: user, LeaderRoles: allowed, School: school})
	if errors.Is(err, pgx.ErrNoRows) {
		return s, errNoSchool
	}
	if err != nil {
		return s, fmt.Errorf("school: %w", err)
	}
	if !s.Leads {
		return s, errNotLeader
	}
	return s, nil
}

// checkSeniorPathways returns the pathways in KICD's order, or why the tier cannot have them.
func checkSeniorPathways(in SeniorPathwaysInput) ([]string, error) {
	var out []string
	for _, p := range kicdPathways {
		switch n := countOf(in.Pathways, p.Code); {
		case n > 1:
			return nil, errBadSetup{"Name each pathway once."}
		case n == 1:
			out = append(out, p.Code)
		}
	}
	if len(out) != len(in.Pathways) {
		return nil, errBadSetup{"The pathways are STEM, SOCIAL_SCIENCES and ARTS_SPORTS_SCIENCE."}
	}
	switch in.Tier {
	case tripleTier:
		if len(out) != len(kicdPathways) {
			return nil, errBadSetup{"A triple-pathway school offers all three pathways."}
		}
	case dualTier:
		if len(out) != 2 || !slices.Contains(out, stem) {
			return nil, errBadSetup{"A dual-pathway school offers STEM and one other pathway."}
		}
	default:
		return nil, errBadSetup{"The tier is DUAL_PATHWAY or TRIPLE_PATHWAY."}
	}
	return out, nil
}

func countOf(list []string, s string) int {
	n := 0
	for _, v := range list {
		if v == s {
			n++
		}
	}
	return n
}

func loadSeniorPathways(ctx context.Context, q *dbgen.Queries, school int64) (SeniorPathways, error) {
	page := SeniorPathways{Pathways: []string{}, Options: kicdPathways}
	row, err := q.SchoolSeniorPathways(ctx, school)
	if errors.Is(err, pgx.ErrNoRows) {
		return page, nil
	}
	if err != nil {
		return page, fmt.Errorf("pathways: %w", err)
	}
	page.Tier, page.Pathways, page.UpdatedBy = row.Tier, row.Pathways, row.UpdatedBy
	if row.UpdatedAt.Valid {
		at := row.UpdatedAt.Time
		page.UpdatedAt = &at
	}
	return page, nil
}

func writeSeniorPathwaysError(w http.ResponseWriter, err error) {
	var bad errBadSetup
	switch {
	case errors.As(err, &bad):
		httpx.WriteError(w, http.StatusBadRequest, "invalid", bad.msg)
	case errors.Is(err, errNoSchool):
		httpx.WriteError(w, http.StatusNotFound, "not_found", "No such school.")
	case errors.Is(err, errNotLeader):
		httpx.WriteError(w, http.StatusForbidden, "forbidden", "Only the school's leaders set its Senior School pathways.")
	default:
		serverError(w, "senior pathways", err)
	}
}
