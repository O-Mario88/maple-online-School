package command

// What an admin does on Institutions & School Onboarding: add a school to the pipeline, and move a school one stage
// on. Each move is kept for this quarter's funnel; activating a tenant takes a seat from the tenant quota.

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"net/mail"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

const (
	maxSchoolName = 255
	maxCity       = 120
	maxEmail      = 254
	defaultPlan   = "Standard"
	// tenantRef starts the reference of a tenant school that has no pipeline row.
	tenantRef = "tn-"
)

var (
	plans       = []string{"", "Standard", "Pro Plan", "Enterprise"}
	countryCode = regexp.MustCompile(`^[A-Z]{2}$`)
	// logoColours are the round logo badges' colours, taken in turn by new schools.
	logoColours = []string{"#0F7A38", "#2D4A6E", "#D97706", "#0EA5E9", "#DC3545", "#0F766E"}
)

func pgTime(t time.Time) pgtype.Timestamptz { return pgtype.Timestamptz{Time: t, Valid: true} }

// nextStage moves a school one stage on, as the design's pipeline does, or says why it can't.
func nextStage(s dbgen.LockPipelineSchoolRow, used, quota int32) (stage, plan string, err error) {
	if s.Stage == activeTenant {
		return "", "", refused{http.StatusConflict, "already_active", s.Name + " is already an active tenant."}
	}
	if s.Stage == "Registered" && s.Teachers < minTeachers {
		return "", "", refused{http.StatusConflict, "too_few_teachers", fmt.Sprintf(
			"%s has %d of %d active teachers. Invite teachers before sales outreach.", s.Name, s.Teachers, minTeachers)}
	}
	next := stages[slices.Index(stages, s.Stage)+1]
	if next != activeTenant {
		return next, s.Plan, nil
	}
	if quota == 0 {
		return "", "", refused{http.StatusConflict, "no_quota", "The tenant quota isn't set. Set it before activating schools."}
	}
	if used >= quota {
		return "", "", refused{http.StatusConflict, "quota_full", fmt.Sprintf(
			"Tenant quota is full (%d / %d). Raise the quota before activating more schools.", used, quota)}
	}
	if s.Plan == "" {
		return next, defaultPlan, nil
	}
	return next, s.Plan, nil
}

// onPage is one school as the page lists it.
func onPage(ctx context.Context, q *dbgen.Queries, ref string) (PipelineSchool, error) {
	rows, err := q.SchoolPipeline(ctx)
	if err != nil {
		return PipelineSchool{}, fmt.Errorf("pipeline: %w", err)
	}
	for _, r := range rows {
		if r.Reference == ref {
			return schoolOf(r), nil
		}
	}
	return PipelineSchool{}, fmt.Errorf("school %s not listed", ref)
}

func (h *Handler) advanceSchool(w http.ResponseWriter, r *http.Request) {
	ref := chi.URLParam(r, "ref")
	if strings.HasPrefix(ref, tenantRef) {
		httpx.WriteError(w, http.StatusConflict, "already_active", "That school is already an active tenant.")
		return
	}
	by := identity.UserFrom(r.Context()).ID
	var out PipelineSchool
	var used int32
	err := h.inTx(r.Context(), func(q *dbgen.Queries) error {
		s, err := q.LockPipelineSchool(r.Context(), ref)
		if errors.Is(err, pgx.ErrNoRows) {
			return refused{http.StatusNotFound, "not_found", "There is no such school."}
		}
		if err != nil {
			return fmt.Errorf("lock: %w", err)
		}
		if used, err = q.ActiveTenantCount(r.Context()); err != nil {
			return fmt.Errorf("seats: %w", err)
		}
		quota, err := q.TenantQuota(r.Context())
		if err != nil {
			return fmt.Errorf("quota: %w", err)
		}
		stage, plan, err := nextStage(s, used, quota)
		if err != nil {
			return err
		}
		if err := q.MovePipelineSchool(r.Context(), dbgen.MovePipelineSchoolParams{ID: s.ID, Stage: stage, Plan: plan}); err != nil {
			return fmt.Errorf("move: %w", err)
		}
		if err := q.AddStageEvent(r.Context(), dbgen.AddStageEventParams{
			PipelineID: s.ID, Stage: stage, ByUserID: pgtype.Int8{Int64: by, Valid: true}, At: pgTime(h.now()),
		}); err != nil {
			return fmt.Errorf("event: %w", err)
		}
		if stage == activeTenant {
			used++
		}
		out, err = onPage(r.Context(), q, ref)
		return err
	})
	if err != nil {
		fail(w, "advance school", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"school": out, "quota_used": used})
}

type newSchool struct {
	Name         string `json:"name"`
	City         string `json:"city"`
	CountryCode  string `json:"country_code"`
	ContactEmail string `json:"contact_email"`
	Plan         string `json:"plan"`
}

// check tidies what was sent and says what is wrong with it, if anything.
func (n *newSchool) check() string {
	n.Name, n.City, n.ContactEmail = strings.TrimSpace(n.Name), strings.TrimSpace(n.City), strings.TrimSpace(n.ContactEmail)
	n.CountryCode = strings.ToUpper(strings.TrimSpace(n.CountryCode))
	switch {
	case n.Name == "" || len(n.Name) > maxSchoolName:
		return "Give the school's name."
	case !countryCode.MatchString(n.CountryCode):
		return "Choose the school's country."
	case len(n.City) > maxCity:
		return "The town is too long."
	case n.ContactEmail != "" && (len(n.ContactEmail) > maxEmail || !validEmail(n.ContactEmail)):
		return "The admin's email doesn't look right."
	case !slices.Contains(plans, n.Plan):
		return "Choose Standard, Pro Plan or Enterprise."
	}
	return ""
}

func validEmail(s string) bool {
	a, err := mail.ParseAddress(s)
	return err == nil && a.Address == s
}

func (h *Handler) addSchool(w http.ResponseWriter, r *http.Request) {
	var in newSchool
	if err := httpx.DecodeJSON(r, &in); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Send the school's name, country, town, admin email and plan.")
		return
	}
	if problem := in.check(); problem != "" {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", problem)
		return
	}
	by := identity.UserFrom(r.Context()).ID
	var out PipelineSchool
	err := h.inTx(r.Context(), func(q *dbgen.Queries) error {
		if err := q.LockPipelineNumbers(r.Context()); err != nil {
			return fmt.Errorf("lock numbers: %w", err)
		}
		n, err := q.NextPipelineNumber(r.Context())
		if err != nil {
			return fmt.Errorf("number: %w", err)
		}
		ref := "sc-" + strconv.FormatInt(n, 10)
		id, err := q.AddPipelineSchool(r.Context(), dbgen.AddPipelineSchoolParams{
			Reference: ref, Name: in.Name, City: in.City, CountryCode: in.CountryCode, ContactEmail: in.ContactEmail,
			Stage: stages[0], Plan: in.Plan, OwnerID: pgtype.Int8{Int64: by, Valid: true},
			Colour: logoColours[int(n)%len(logoColours)], LastActivityAt: pgTime(h.now()),
		})
		if err != nil {
			return fmt.Errorf("add: %w", err)
		}
		if err := q.AddStageEvent(r.Context(), dbgen.AddStageEventParams{
			PipelineID: id, Stage: stages[0], ByUserID: pgtype.Int8{Int64: by, Valid: true}, At: pgTime(h.now()),
		}); err != nil {
			return fmt.Errorf("event: %w", err)
		}
		out, err = onPage(r.Context(), q, ref)
		return err
	})
	if err != nil {
		fail(w, "add school", err)
		return
	}
	httpx.WriteJSON(w, http.StatusCreated, map[string]any{"school": out})
}
