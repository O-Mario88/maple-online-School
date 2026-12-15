package teacherearnings

import (
	"errors"
	"net/http"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/ledger"
)

// A teacher's tax profile (Edwin's audit and WHT spec, 12 Dec 2026; phase 27d): the teacher states their
// classification, TIN and any treaty or exemption evidence; a Maple admin verifies it before payouts go.

const taxProfilePath = "/api/v1/teacher/earnings/tax-profile/"

type taxProfileInput struct {
	Classification   string `json:"classification"`
	TIN              string `json:"tin"`
	VATRegistered    bool   `json:"vat_registered"`
	TreatyCountry    string `json:"treaty_country"`
	TreatyRateBP     int64  `json:"treaty_rate_bp"`
	ExemptionURI     string `json:"exemption_uri"`
	ExemptionExpires string `json:"exemption_expires_on"`
}

func (h *Handler) getTaxProfile(w http.ResponseWriter, r *http.Request) {
	user := identity.UserFrom(r.Context())
	if user.Role != "teacher" {
		httpx.WriteError(w, http.StatusForbidden, "forbidden", "Only teachers keep a tax profile.")
		return
	}
	h.writeTaxProfile(w, r, user.ID)
}

func (h *Handler) putTaxProfile(w http.ResponseWriter, r *http.Request) {
	user := identity.UserFrom(r.Context())
	if user.Role != "teacher" {
		httpx.WriteError(w, http.StatusForbidden, "forbidden", "Only teachers keep a tax profile.")
		return
	}
	var in taxProfileInput
	if err := httpx.DecodeJSON(r, &in); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Send your tax classification and TIN.")
		return
	}
	p := ledger.TaxProfile{Teacher: user.ID, Class: strings.TrimSpace(in.Classification), TIN: in.TIN, VATRegistered: in.VATRegistered,
		TreatyCountry: in.TreatyCountry, TreatyBP: in.TreatyRateBP, ExemptionURI: in.ExemptionURI}
	if in.ExemptionExpires != "" {
		day, err := time.Parse(time.DateOnly, in.ExemptionExpires)
		if err != nil {
			httpx.WriteError(w, http.StatusBadRequest, "invalid", "Give the exemption's expiry as a date.")
			return
		}
		p.ExemptionExpires = &day
	}
	err := pgx.BeginFunc(r.Context(), h.pool, func(tx pgx.Tx) error { return ledger.SubmitTaxProfile(r.Context(), tx, p) })
	if errors.Is(err, ledger.ErrTaxProfile) {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", taxProfileProblem(err))
		return
	}
	if err != nil {
		httpx.WriteError(w, http.StatusInternalServerError, "server_error", "Could not save your tax profile.")
		return
	}
	h.writeTaxProfile(w, r, user.ID)
}

// taxProfileProblem is the reason after "the tax profile isn't complete: ", capitalised for the teacher.
func taxProfileProblem(err error) string {
	why := strings.TrimPrefix(err.Error(), ledger.ErrTaxProfile.Error()+": ")
	if why == "" || why == err.Error() {
		return "Your tax profile isn't complete."
	}
	return strings.ToUpper(why[:1]) + why[1:] + "."
}

func (h *Handler) writeTaxProfile(w http.ResponseWriter, r *http.Request, teacher int64) {
	var p ledger.TaxProfile
	err := pgx.BeginFunc(r.Context(), h.pool, func(tx pgx.Tx) (err error) { p, err = ledger.TaxProfileOf(r.Context(), tx, teacher); return })
	switch {
	case errors.Is(err, ledger.ErrNoTaxProfile):
		httpx.WriteJSON(w, http.StatusOK, map[string]any{"profile": nil})
	case err != nil:
		httpx.WriteError(w, http.StatusInternalServerError, "server_error", "Could not load your tax profile.")
	default:
		httpx.WriteJSON(w, http.StatusOK, map[string]any{"profile": p})
	}
}
