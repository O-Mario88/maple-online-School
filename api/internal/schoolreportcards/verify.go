package schoolreportcards

import (
	"crypto/ed25519"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"net/http"
	"regexp"
	"strings"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
)

const verifyPath = "/api/v1/verify/report-cards/{id}/"

// verifyLimit is how many checks one address makes a minute: enough for a school checking a pile of cards.
const verifyLimit = 60

var idShape = regexp.MustCompile(`^MLP-[A-Z0-9-]{4,40}$`)

var errNoCard = refusal{status: http.StatusNotFound, code: "not_found", detail: "No Maple report card has that ID."}

// checkJSON is what anyone checking a card sees: whether Maple's signature holds, and the results as issued.
type checkJSON struct {
	Valid        bool   `json:"valid"`
	Verification string `json:"verification"`
	// Replaced is the day a corrected card took this one's place, absent while this is the card in force.
	Replaced string `json:"replaced,omitempty"`
	*passport
}

// verify is the public GET /api/v1/verify/report-cards/{id}/: the card's Learning Passport, if its signature holds.
func (h *Handler) verify(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	id := strings.ToUpper(strings.TrimSpace(chi.URLParam(r, "id")))
	if !idShape.MatchString(id) {
		answer(w, "verify", errNoCard)
		return
	}
	var body, signature, replaced string
	err := h.pool.QueryRow(r.Context(), `SELECT passport, signature, '' FROM grading_reportcard
		WHERE verification_id = $1 AND is_published AND passport IS NOT NULL AND signature IS NOT NULL
		UNION ALL SELECT passport, signature, (replaced_at AT TIME ZONE 'Africa/Kampala')::date::text
		FROM school_report_card_editions WHERE verification_id = $1`, id).Scan(&body, &signature, &replaced)
	if err == pgx.ErrNoRows {
		answer(w, "verify", errNoCard)
		return
	}
	if err != nil {
		answer(w, "verify", fmt.Errorf("the card: %w", err))
		return
	}
	out := checkJSON{Verification: id}
	if h.holds([]byte(body), signature) {
		var p passport
		if err := json.Unmarshal([]byte(body), &p); err == nil && p.Verification == id {
			out.Valid, out.Replaced, out.passport = true, replaced, &p
		}
	}
	httpx.WriteJSON(w, http.StatusOK, out)
}

// holds is whether Maple signed body.
func (h *Handler) holds(body []byte, signature string) bool {
	if h.passport == nil {
		return false
	}
	sig, err := base64.StdEncoding.DecodeString(signature)
	if err != nil {
		return false
	}
	return ed25519.Verify(h.passport.Public().(ed25519.PublicKey), body, sig)
}
