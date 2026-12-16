package studycredits

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"strconv"
	"strings"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
)

// methodsPath is the Billing page's Payment Methods: the mobile money numbers and cards a parent or learner pays
// Maple with. Numbers are added here; a card is saved only from the provider's secure page, never typed into Maple.
const (
	methodsPath     = "/api/v1/payment-methods/"
	ugandaCode      = "256"
	nationalDigits  = 9
	uniqueViolation = "23505"
)

// networkPrefixes are the first two national digits of each network's numbers (mobile/src/lib/billing.ts).
var networkPrefixes = map[string][]string{"mtn": {"76", "77", "78", "79"}, "airtel": {"70", "74", "75"}}

var networkNames = map[string]string{"mtn": "MTN Mobile Money", "airtel": "Airtel Money"}

var networkExamples = map[string]string{"mtn": "0772 123 456", "airtel": "0701 987 654"}

// PaymentMethod is one saved way to pay, labelled as the page shows it.
type PaymentMethod struct {
	ID      string `json:"id"`
	Kind    string `json:"kind"` // mtn, airtel or card
	Label   string `json:"label"`
	Sub     string `json:"sub"`
	Phone   string `json:"phone"`
	Primary bool   `json:"primary"`
}

// nationalNumber is a Ugandan number on the network as its nine national digits, or "".
func nationalNumber(raw, network string) string {
	var b strings.Builder
	for _, r := range raw {
		if r >= '0' && r <= '9' {
			b.WriteRune(r)
		}
	}
	d := b.String()
	switch {
	case strings.HasPrefix(d, ugandaCode) && len(d) == len(ugandaCode)+nationalDigits:
		d = d[len(ugandaCode):]
	case strings.HasPrefix(d, "0") && len(d) == nationalDigits+1:
		d = d[1:]
	default:
		return ""
	}
	for _, p := range networkPrefixes[network] {
		if strings.HasPrefix(d, p) {
			return d
		}
	}
	return ""
}

func methodFrom(id int64, kind, phone, brand, last4, expiry string, primary bool) PaymentMethod {
	m := PaymentMethod{ID: strconv.FormatInt(id, 10), Kind: kind, Phone: phone, Primary: primary}
	if kind == methodCard {
		m.Label = strings.TrimSpace(brand + " ending " + last4)
		if expiry != "" {
			m.Sub = "Expires " + expiry
		}
		return m
	}
	m.Label = networkNames[kind]
	if n := strings.TrimPrefix(phone, "+"+ugandaCode); len(n) == nationalDigits {
		m.Sub = fmt.Sprintf("+%s %s %s %s", ugandaCode, n[:3], n[3:6], n[6:])
	}
	return m
}

const methodColumns = `id, kind, phone, card_brand, card_last4, card_expiry, is_primary`

func scanMethod(row pgx.CollectableRow) (PaymentMethod, error) {
	var id int64
	var kind, phone, brand, last4, expiry string
	var primary bool
	if err := row.Scan(&id, &kind, &phone, &brand, &last4, &expiry, &primary); err != nil {
		return PaymentMethod{}, err
	}
	return methodFrom(id, kind, phone, brand, last4, expiry, primary), nil
}

func (h *Handler) listMethods(w http.ResponseWriter, r *http.Request) {
	rows, err := h.pool.Query(r.Context(), `SELECT `+methodColumns+` FROM payment_methods WHERE holder_id = $1
		ORDER BY is_primary DESC, created_at, id`, identity.UserFrom(r.Context()).ID)
	if err != nil {
		fail(w, fmt.Errorf("list payment methods: %w", err))
		return
	}
	list, err := pgx.CollectRows(rows, scanMethod)
	if err != nil {
		fail(w, fmt.Errorf("list payment methods: %w", err))
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"methods": list})
}

// addMethod saves a mobile money number; the holder's first method becomes their primary.
func (h *Handler) addMethod(w http.ResponseWriter, r *http.Request) {
	var in struct {
		Kind  string `json:"kind"`
		Phone string `json:"phone"`
	}
	if err := httpx.DecodeJSON(r, &in); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Choose the network and enter the number.")
		return
	}
	kind := strings.ToLower(strings.TrimSpace(in.Kind))
	if _, ok := networkNames[kind]; !ok {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Cards are saved on the secure payment page the next time you pay.")
		return
	}
	national := nationalNumber(in.Phone, kind)
	if national == "" {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", fmt.Sprintf("Enter an %s number, for example %s.", networkNames[kind], networkExamples[kind]))
		return
	}
	holder := identity.UserFrom(r.Context()).ID
	var out PaymentMethod
	err := pgx.BeginFunc(r.Context(), h.pool, func(tx pgx.Tx) error {
		if err := lockMethods(r.Context(), tx, holder); err != nil {
			return err
		}
		rows, err := tx.Query(r.Context(), `INSERT INTO payment_methods (holder_id, kind, phone, is_primary)
			VALUES ($1, $2, $3, NOT EXISTS (SELECT 1 FROM payment_methods WHERE holder_id = $1)) RETURNING `+methodColumns,
			holder, kind, "+"+ugandaCode+national)
		if err != nil {
			return err
		}
		out, err = pgx.CollectExactlyOneRow(rows, scanMethod)
		return err
	})
	var pgErr *pgconn.PgError
	if errors.As(err, &pgErr) && pgErr.Code == uniqueViolation {
		httpx.WriteError(w, http.StatusConflict, "exists", "That number is already saved.")
		return
	}
	if err != nil {
		fail(w, fmt.Errorf("save a payment method: %w", err))
		return
	}
	httpx.WriteJSON(w, http.StatusCreated, map[string]any{"method": out})
}

// lockMethods takes one holder's methods one change at a time, so there is never more or less than one primary.
func lockMethods(ctx context.Context, tx pgx.Tx, holder int64) error {
	if _, err := tx.Exec(ctx, `SELECT pg_advisory_xact_lock(hashtextextended('payment_methods', $1))`, holder); err != nil {
		return fmt.Errorf("lock the payment methods: %w", err)
	}
	return nil
}

var errNoMethod = errors.New("no such payment method")

// ownMethod is the id in the path if it is one of the holder's methods.
func ownMethod(ctx context.Context, tx pgx.Tx, r *http.Request, holder int64) (int64, error) {
	id, err := strconv.ParseInt(chi.URLParam(r, "id"), 10, 64)
	if err != nil {
		return 0, errNoMethod
	}
	var found bool
	if err := tx.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM payment_methods WHERE id = $1 AND holder_id = $2)`, id, holder).Scan(&found); err != nil {
		return 0, fmt.Errorf("find the payment method: %w", err)
	}
	if !found {
		return 0, errNoMethod
	}
	return id, nil
}

// changeMethod runs change on one of the holder's own methods, under the holder's lock.
func (h *Handler) changeMethod(w http.ResponseWriter, r *http.Request, change func(context.Context, pgx.Tx, int64, int64) error) bool {
	holder := identity.UserFrom(r.Context()).ID
	err := pgx.BeginFunc(r.Context(), h.pool, func(tx pgx.Tx) error {
		if err := lockMethods(r.Context(), tx, holder); err != nil {
			return err
		}
		id, err := ownMethod(r.Context(), tx, r, holder)
		if err != nil {
			return err
		}
		return change(r.Context(), tx, holder, id)
	})
	if errors.Is(err, errNoMethod) {
		httpx.WriteError(w, http.StatusNotFound, "not_found", "That payment method isn't saved.")
		return false
	}
	if err != nil {
		fail(w, fmt.Errorf("change a payment method: %w", err))
		return false
	}
	return true
}

func makePrimary(ctx context.Context, tx pgx.Tx, holder, id int64) error {
	if _, err := tx.Exec(ctx, `UPDATE payment_methods SET is_primary = false WHERE holder_id = $1 AND is_primary`, holder); err != nil {
		return fmt.Errorf("clear the primary: %w", err)
	}
	if _, err := tx.Exec(ctx, `UPDATE payment_methods SET is_primary = true WHERE id = $1`, id); err != nil {
		return fmt.Errorf("set the primary: %w", err)
	}
	return nil
}

func (h *Handler) primaryMethod(w http.ResponseWriter, r *http.Request) {
	if h.changeMethod(w, r, makePrimary) {
		h.listMethods(w, r)
	}
}

// removeMethod deletes a method; when it was the primary, the oldest one left takes its place.
func (h *Handler) removeMethod(w http.ResponseWriter, r *http.Request) {
	ok := h.changeMethod(w, r, func(ctx context.Context, tx pgx.Tx, holder, id int64) error {
		if _, err := tx.Exec(ctx, `DELETE FROM payment_methods WHERE id = $1`, id); err != nil {
			return fmt.Errorf("remove the method: %w", err)
		}
		_, err := tx.Exec(ctx, `UPDATE payment_methods SET is_primary = true WHERE id = (SELECT id FROM payment_methods WHERE holder_id = $1
			ORDER BY created_at, id LIMIT 1) AND NOT EXISTS (SELECT 1 FROM payment_methods WHERE holder_id = $1 AND is_primary)`, holder)
		if err != nil {
			return fmt.Errorf("choose a new primary: %w", err)
		}
		return nil
	})
	if ok {
		w.WriteHeader(http.StatusNoContent)
	}
}
