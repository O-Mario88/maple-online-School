package studycredits

import (
	"fmt"
	"net/http"
	"time"

	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
)

// purchasesPath is the Billing page's Recent Purchases (mobile/src/features/learner/billing): what a parent or
// learner paid Maple for, newest first.
const (
	purchasesPath  = "/api/v1/purchases/"
	purchasesShown = 50
	creditsMethod  = "study_credits"
)

// kampala dates each purchase as the learner saw it (East Africa Time has no daylight saving).
var kampala = time.FixedZone("EAT", 3*60*60)

// methodNames are how the page names each way of paying; anything else is the provider's own name.
var methodNames = map[string]string{
	"mtn_momo": "MTN Mobile Money", "airtel_money": "Airtel Money", "mpesa": "M-Pesa", methodCard: "Card", creditsMethod: "Study Credits",
}

// Purchase is one thing bought: a study pass (paid through a provider or with Study Credits), Study Credits
// themselves, or a bootcamp paid with them. Top-ups still waiting for the provider are not purchases yet.
type Purchase struct {
	ID        string `json:"id"`
	Kind      string `json:"kind"` // pass, credits or bootcamp
	Title     string `json:"title"`
	AmountUGX int64  `json:"amount_ugx"`
	// Currency and Amount are what was really paid, in whole shillings: a parent in Kenya pays Kenyan shillings.
	Currency string `json:"currency"`
	Amount   int64  `json:"amount"`
	Date     string `json:"date"`
	Method   string `json:"method"`
	Status   string `json:"status"` // Successful or Refunded
}

// The study passes a learner paid for through a provider, the Study Credits they bought, and what they spent
// those credits on (2005 debits naming them).
const purchasesSQL = `SELECT id, kind, title, amount, currency, CASE WHEN currency = 'UGX' THEN amount ELSE paid_minor / 100 END, at, method, status FROM (
	SELECT 'payment:' || p.id AS id, 'pass' AS kind, COALESCE(ap.name, 'Study Pass') || ' (' || s.billing || ')' AS title,
		p.amount_ugx AS amount, p.charged_currency AS currency, COALESCE(p.charged_minor, 0) AS paid_minor, p.at, CASE WHEN p.method <> '' THEN p.method ELSE p.provider END AS method, p.status
	FROM maple_payments p
	JOIN access_subscriptions s ON s.id = p.subscription_id
	LEFT JOIN access_plans ap ON ap.id = s.plan_id
	WHERE s.user_id = $1 AND p.status IN ('Successful', 'Refunded')
	UNION ALL
	SELECT 'topup:' || t.id, 'credits', 'Study Credits top-up', t.amount_ugx, 'UGX', 0, COALESCE(t.settled_at, t.created_at), t.method, 'Successful'
	FROM study_credit_topups t
	WHERE t.holder_id = $1 AND t.status = 'succeeded'
	UNION ALL
	SELECT 'credits:' || e.id,
		CASE WHEN e.source_type = 'bootcamp_enrolment' THEN 'bootcamp' ELSE 'pass' END,
		COALESCE(b.title, e.description), l.debit_minor, 'UGX', 0, e.posted_at, '` + creditsMethod + `', 'Successful'
	FROM journal_lines l
	JOIN journal_entries e ON e.id = l.entry_id
	LEFT JOIN bootcamps b ON e.source_type = 'bootcamp_enrolment' AND b.id::text = split_part(e.source_id, ':', 1)
	WHERE l.account_code = '2005' AND l.entity_type = 'parent' AND l.entity_id = $1 AND l.debit_minor > 0
		AND e.source_type <> 'wallet_refund' AND e.reverses_id IS NULL
) bought ORDER BY at DESC, id DESC LIMIT $2`

func (h *Handler) purchases(w http.ResponseWriter, r *http.Request) {
	rows, err := h.pool.Query(r.Context(), purchasesSQL, identity.UserFrom(r.Context()).ID, purchasesShown)
	if err != nil {
		fail(w, fmt.Errorf("list purchases: %w", err))
		return
	}
	out, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (Purchase, error) {
		var p Purchase
		var at time.Time
		if err := row.Scan(&p.ID, &p.Kind, &p.Title, &p.AmountUGX, &p.Currency, &p.Amount, &at, &p.Method, &p.Status); err != nil {
			return p, err
		}
		p.Date = at.In(kampala).Format(time.DateOnly)
		if name, ok := methodNames[p.Method]; ok {
			p.Method = name
		}
		return p, nil
	})
	if err != nil {
		fail(w, fmt.Errorf("list purchases: %w", err))
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"purchases": out})
}
