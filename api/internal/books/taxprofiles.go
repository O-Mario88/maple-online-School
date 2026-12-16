package books

import (
	"errors"
	"net/http"
	"strconv"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/ledger"
)

// Teachers' tax profiles waiting for verification (Edwin's audit and WHT spec, 12 Dec 2026; phase 27d). A Maple
// admin checks the TIN and any treaty or exemption evidence, then verifies the profile; no teacher verifies their
// own, and payouts wait until it is verified.

const taxProfilesPath = "/api/v1/command/tax-profiles/"

func (h *Handler) mountTaxProfiles(r chi.Router) {
	r.Get(taxProfilesPath, h.taxProfiles)
	r.Post(taxProfilesPath+"{teacher}/verify/", h.verifyTaxProfile)
}

type waitingProfile struct {
	Teacher          int64      `json:"teacher"`
	Name             string     `json:"name"`
	Class            string     `json:"classification"`
	TIN              string     `json:"tin"`
	VATRegistered    bool       `json:"vat_registered"`
	RateBP           int64      `json:"wht_rate_bp"`
	TreatyCountry    string     `json:"treaty_country"`
	ExemptionURI     string     `json:"exemption_uri"`
	ExemptionExpires *time.Time `json:"exemption_expires_on"`
	SubmittedAt      time.Time  `json:"submitted_at"`
}

func (h *Handler) taxProfiles(w http.ResponseWriter, r *http.Request) {
	rows, err := h.pool.Query(r.Context(), `SELECT p.teacher_id, u.full_name, p.classification, COALESCE(p.tin, ''), p.vat_registered,
			p.wht_rate_bp, COALESCE(p.treaty_country, ''), COALESCE(p.exemption_uri, ''), p.exemption_expires_on, p.submitted_at
		FROM teacher_tax_profiles p JOIN accounts_user u ON u.id = p.teacher_id
		WHERE p.verified_at IS NULL ORDER BY p.submitted_at, p.teacher_id LIMIT 500`)
	if err != nil {
		fail(w, "tax profiles", err)
		return
	}
	waiting, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (waitingProfile, error) {
		var p waitingProfile
		err := row.Scan(&p.Teacher, &p.Name, &p.Class, &p.TIN, &p.VATRegistered, &p.RateBP, &p.TreatyCountry, &p.ExemptionURI,
			&p.ExemptionExpires, &p.SubmittedAt)
		return p, err
	})
	if err != nil {
		fail(w, "tax profiles", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"waiting": waiting})
}

func (h *Handler) verifyTaxProfile(w http.ResponseWriter, r *http.Request) {
	teacher, err := strconv.ParseInt(chi.URLParam(r, "teacher"), 10, 64)
	if err != nil || teacher <= 0 {
		httpx.WriteError(w, http.StatusNotFound, "not_found", "That teacher has no tax profile.")
		return
	}
	admin := identity.UserFrom(r.Context()).ID
	err = pgx.BeginFunc(r.Context(), h.pool, func(tx pgx.Tx) error { return ledger.VerifyTaxProfile(r.Context(), tx, teacher, admin) })
	switch {
	case errors.Is(err, ledger.ErrNoTaxProfile):
		httpx.WriteError(w, http.StatusNotFound, "not_found", "That teacher has no tax profile.")
	case errors.Is(err, ledger.ErrSelfVerified):
		httpx.WriteError(w, http.StatusForbidden, "own_profile", "Someone else verifies your own tax profile.")
	case err != nil:
		fail(w, "verify tax profile", err)
	default:
		httpx.WriteJSON(w, http.StatusOK, map[string]any{"teacher": teacher, "verified": true})
	}
}
