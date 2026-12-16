// Package nationalids keeps a learner's national identifiers (docs/kenya-assessment-chain.md, A2). In Kenya these
// are the KNEC Assessment Number, issued at Grade 3 and used to track the learner to Grade 12, and the NEMIS UPI.
// They belong to the learner rather than to a class, so a learner moving from Grade 9 to Grade 10 keeps them. The
// learner may give them; only their school's leaders or registrar (roles.Admissions) confirm that they have seen the
// learner's KJSEA Performance Report, which Senior School registration needs.
package nationalids

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"regexp"
	"strconv"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
	"github.com/O-Mario88/maple-online-School/api/internal/roles"
)

// countries are those whose national identifiers Maple keeps.
var countries = map[string]bool{"KE": true}

// identifier is the shape KNEC Assessment Numbers and NEMIS UPIs are kept in: capitals, digits, / and -.
var identifier = regexp.MustCompile(`^[A-Z0-9][A-Z0-9/-]{0,31}$`)

const uniqueViolation = "23505"

// IDs is a learner's identifiers in one country.
type IDs struct {
	Country              string     `json:"country"`
	KNECAssessmentNumber string     `json:"knec_assessment_number"`
	NEMISUPI             string     `json:"nemis_upi"`
	KJSEAReportVerified  bool       `json:"kjsea_report_verified"`
	VerifiedBy           string     `json:"verified_by"`
	VerifiedAt           *time.Time `json:"verified_at"`
}

// Input changes what it names; an empty string clears an identifier.
type Input struct {
	KNECAssessmentNumber *string `json:"knec_assessment_number"`
	NEMISUPI             *string `json:"nemis_upi"`
	KJSEAReportVerified  *bool   `json:"kjsea_report_verified"`
}

var (
	errBad       = errors.New("bad identifiers")
	errTaken     = errors.New("assessment number taken")
	errNoCountry = errors.New("no identifiers kept for the country")
	errForbidden = errors.New("may not register the school's learners")
	errNoLearner = errors.New("not the school's learner")
)

type badInput struct{ msg string }

func (b badInput) Error() string { return b.msg }
func (b badInput) Unwrap() error { return errBad }

type Handler struct {
	pool        *pgxpool.Pool
	requireUser func(http.Handler) http.Handler
}

func NewHandler(pool *pgxpool.Pool, requireUser func(http.Handler) http.Handler) *Handler {
	return &Handler{pool: pool, requireUser: requireUser}
}

func (h *Handler) Mount(r chi.Router) {
	r.Group(func(r chi.Router) {
		r.Use(h.requireUser)
		r.Get("/api/v1/learner/national-ids/{country}/", h.getOwn)
		r.Put("/api/v1/learner/national-ids/{country}/", h.putOwn)
		r.Put("/api/v1/schools/{school}/learners/{learner}/national-ids/{country}/", h.putForSchool)
	})
}

func (h *Handler) getOwn(w http.ResponseWriter, r *http.Request) {
	country := chi.URLParam(r, "country")
	if !countries[country] {
		writeError(w, errNoCountry)
		return
	}
	ids, err := load(r.Context(), dbgen.New(h.pool), identity.UserFrom(r.Context()).ID, country)
	if err != nil {
		writeError(w, err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, ids)
}

func (h *Handler) putOwn(w http.ResponseWriter, r *http.Request) {
	var in Input
	if err := httpx.DecodeJSON(r, &in); err != nil {
		writeError(w, badInput{"Send knec_assessment_number or nemis_upi."})
		return
	}
	if in.KJSEAReportVerified != nil {
		writeError(w, badInput{"Your school confirms your KJSEA report."})
		return
	}
	h.save(w, r, identity.UserFrom(r.Context()).ID, in, 0)
}

func (h *Handler) putForSchool(w http.ResponseWriter, r *http.Request) {
	school, err1 := strconv.ParseInt(chi.URLParam(r, "school"), 10, 64)
	learner, err2 := strconv.ParseInt(chi.URLParam(r, "learner"), 10, 64)
	if err1 != nil || err2 != nil {
		writeError(w, errNoLearner)
		return
	}
	var in Input
	if err := httpx.DecodeJSON(r, &in); err != nil {
		writeError(w, badInput{"Send knec_assessment_number, nemis_upi or kjsea_report_verified."})
		return
	}
	user := identity.UserFrom(r.Context()).ID
	if err := mayRegister(r.Context(), dbgen.New(h.pool), user, school, learner); err != nil {
		writeError(w, err)
		return
	}
	h.save(w, r, learner, in, user)
}

// mayRegister checks the user leads or keeps the school's register and the learner is one of its active learners.
func mayRegister(ctx context.Context, q *dbgen.Queries, user, school, learner int64) error {
	s, err := q.OfferingSchool(ctx, dbgen.OfferingSchoolParams{UserID: user, LeaderRoles: roles.Admissions, School: school})
	if errors.Is(err, pgx.ErrNoRows) {
		return errNoLearner
	}
	if err != nil {
		return fmt.Errorf("school: %w", err)
	}
	if !s.Leads {
		return errForbidden
	}
	ok, err := q.IsSchoolLearner(ctx, dbgen.IsSchoolLearnerParams{InstitutionID: school, UserID: learner})
	if err != nil {
		return fmt.Errorf("school learner: %w", err)
	}
	if !ok {
		return errNoLearner
	}
	return nil
}

// save applies in to the learner's identifiers; by is the school staff member making the change, 0 for the learner.
func (h *Handler) save(w http.ResponseWriter, r *http.Request, learner int64, in Input, by int64) {
	country := chi.URLParam(r, "country")
	if !countries[country] {
		writeError(w, errNoCountry)
		return
	}
	var out IDs
	err := pgx.BeginFunc(r.Context(), h.pool, func(tx pgx.Tx) error {
		q := dbgen.New(tx)
		before, err := load(r.Context(), q, learner, country)
		if err != nil {
			return err
		}
		after, err := apply(before, in, by != 0, time.Now())
		if err != nil {
			return err
		}
		if err := q.SaveLearnerNationalIDs(r.Context(), params(learner, after, by)); err != nil {
			var pgErr *pgconn.PgError
			if errors.As(err, &pgErr) && pgErr.Code == uniqueViolation {
				return errTaken
			}
			return fmt.Errorf("save identifiers: %w", err)
		}
		out, err = load(r.Context(), q, learner, country)
		return err
	})
	if err != nil {
		writeError(w, err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, out)
}

// apply works out the identifiers after in. A new Assessment Number is a new identity to check, so it clears the
// school's confirmation unless the school confirms again in the same change.
func apply(before IDs, in Input, school bool, now time.Time) (IDs, error) {
	after := before
	if in.KNECAssessmentNumber != nil {
		n, err := clean(*in.KNECAssessmentNumber, "KNEC Assessment Number")
		if err != nil {
			return IDs{}, err
		}
		if n != before.KNECAssessmentNumber {
			after.KNECAssessmentNumber, after.KJSEAReportVerified, after.VerifiedAt = n, false, nil
		}
	}
	if in.NEMISUPI != nil {
		n, err := clean(*in.NEMISUPI, "NEMIS UPI")
		if err != nil {
			return IDs{}, err
		}
		after.NEMISUPI = n
	}
	if school && in.KJSEAReportVerified != nil {
		after.KJSEAReportVerified, after.VerifiedAt = *in.KJSEAReportVerified, nil
		if *in.KJSEAReportVerified {
			after.VerifiedAt = &now
		}
	}
	return after, nil
}

func clean(raw, what string) (string, error) {
	v := strings.ToUpper(strings.TrimSpace(raw))
	if v != "" && !identifier.MatchString(v) {
		return "", badInput{fmt.Sprintf("A %s has up to 32 letters, digits, / or -, with no spaces.", what)}
	}
	return v, nil
}

// params is the row to save. The query keeps who confirmed a confirmation that still stands and names by as the
// author of a new one.
func params(learner int64, ids IDs, by int64) dbgen.SaveLearnerNationalIDsParams {
	p := dbgen.SaveLearnerNationalIDsParams{
		AccountID:            learner,
		CountryCode:          ids.Country,
		KnecAssessmentNumber: pgtype.Text{String: ids.KNECAssessmentNumber, Valid: ids.KNECAssessmentNumber != ""},
		NemisUpi:             pgtype.Text{String: ids.NEMISUPI, Valid: ids.NEMISUPI != ""},
		KjseaReportVerified:  ids.KJSEAReportVerified,
		VerifiedBy:           pgtype.Int8{Int64: by, Valid: by != 0},
	}
	if ids.VerifiedAt != nil {
		p.VerifiedAt = pgtype.Timestamptz{Time: *ids.VerifiedAt, Valid: true}
	}
	return p
}

func load(ctx context.Context, q *dbgen.Queries, learner int64, country string) (IDs, error) {
	row, err := q.LearnerNationalIDs(ctx, dbgen.LearnerNationalIDsParams{AccountID: learner, CountryCode: country})
	if errors.Is(err, pgx.ErrNoRows) {
		return IDs{Country: country}, nil
	}
	if err != nil {
		return IDs{}, fmt.Errorf("identifiers: %w", err)
	}
	ids := IDs{Country: country, KNECAssessmentNumber: row.KnecAssessmentNumber.String, NEMISUPI: row.NemisUpi.String,
		KJSEAReportVerified: row.KjseaReportVerified, VerifiedBy: row.VerifiedByName}
	if row.VerifiedAt.Valid {
		at := row.VerifiedAt.Time
		ids.VerifiedAt = &at
	}
	return ids, nil
}

func writeError(w http.ResponseWriter, err error) {
	var bad badInput
	switch {
	case errors.As(err, &bad):
		httpx.WriteError(w, http.StatusBadRequest, "invalid", bad.msg)
	case errors.Is(err, errTaken):
		httpx.WriteError(w, http.StatusConflict, "taken", "That KNEC Assessment Number belongs to another learner. Check it with the learner's school.")
	case errors.Is(err, errNoCountry):
		httpx.WriteError(w, http.StatusNotFound, "not_found", "Maple keeps national identifiers for Kenya only.")
	case errors.Is(err, errForbidden):
		httpx.WriteError(w, http.StatusForbidden, "forbidden", "Only the school's leaders and registrar register its learners.")
	case errors.Is(err, errNoLearner):
		httpx.WriteError(w, http.StatusNotFound, "not_found", "No such learner at this school.")
	default:
		slog.Error("national identifiers", "err", err)
		httpx.WriteError(w, http.StatusInternalServerError, "server_error", "Something went wrong. Please try again.")
	}
}
