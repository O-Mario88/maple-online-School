package finance

// Pay links: a school's fees staff issue a private link for one invoice, and whoever pays the family's fees opens
// it without signing in (/pay/<token>): the school, the learner, the fees and what is still owed, and a mobile
// money or card payment through the same providers as the signed-in checkout. The token is the only key, so only
// its hash is stored, a link lasts two weeks, and its answers leave out the payer's number and the provider's
// reference.

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"errors"
	"fmt"
	"github.com/O-Mario88/maple-online-School/api/internal/finaccess"
	"net/http"
	"regexp"
	"strconv"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

const (
	payLinkPrefix     = "/api/v1/pay-links/{token}/"
	payLinkLife       = 14 * 24 * time.Hour
	payLinkTokenBytes = 32
	// payLinkLimit is how many requests one address may make to pay links a minute: enough to open a link, pay
	// and watch for the receipt, too few to guess tokens or send a stream of mobile money prompts.
	payLinkLimit  = 30
	payLinkWindow = time.Minute
)

// payLinkToken is a token as issued: 32 random bytes, base64url without padding.
var payLinkToken = regexp.MustCompile(`^[A-Za-z0-9_-]{43}$`)

// PayLink is the invoice a stored link opens, with the names its page shows.
type PayLink struct {
	ID         int64
	Invoice    int64
	ExpiresAt  time.Time
	SchoolName string
	TermName   string
	// What the page says of the learner: the term's academic year, the billed class's level, their photo's key and
	// the guardian the school approved. Each is empty when nothing stores it.
	AcademicYear string
	Level        string
	PhotoKey     string
	Guardian     string
}

// PayLinkView is what a family sees when they open the link.
type PayLinkView struct {
	School        string        `json:"school"`
	Learner       string        `json:"learner"`
	LearnerPhoto  *string       `json:"learner_photo"`
	Level         string        `json:"level"`
	Guardian      string        `json:"guardian"`
	AcademicYear  string        `json:"academic_year"`
	Invoice       string        `json:"invoice"`
	Term          string        `json:"term"`
	Currency      string        `json:"currency"`
	TotalMinor    int64         `json:"total_minor"`
	PaidMinor     int64         `json:"paid_minor"`
	CreditedMinor int64         `json:"credited_minor"`
	BalanceMinor  int64         `json:"balance_minor"`
	Status        string        `json:"status"`
	DueDate       *string       `json:"due_date"`
	Lines         []PayLinkLine `json:"lines"`
	Methods       []string      `json:"methods"`
	ExpiresAt     time.Time     `json:"expires_at"`
}

type PayLinkLine struct {
	Description string `json:"description"`
	AmountMinor int64  `json:"amount_minor"`
}

// PayLinkPayment is a payment as its pay link shows it: no payer number or provider reference.
type PayLinkPayment struct {
	ID            int64      `json:"id"`
	Status        string     `json:"status"`
	AmountMinor   int64      `json:"amount_minor"`
	Currency      string     `json:"currency"`
	Method        string     `json:"method"`
	ReceiptNumber *string    `json:"receipt_number"`
	FailureReason string     `json:"failure_reason"`
	CreatedAt     time.Time  `json:"created_at"`
	CompletedAt   *time.Time `json:"completed_at"`
}

// HashPayLinkToken is how a token is stored and looked up.
func HashPayLinkToken(token string) []byte {
	sum := sha256.Sum256([]byte(token))
	return sum[:]
}

// newPayLinkToken is a fresh token for a link.
func newPayLinkToken() (string, error) {
	b := make([]byte, payLinkTokenBytes)
	if _, err := rand.Read(b); err != nil {
		return "", fmt.Errorf("pay link token: %w", err)
	}
	return base64.RawURLEncoding.EncodeToString(b), nil
}

// ---- store -------------------------------------------------------------------------------

func (s *PostgresStore) AddPayLink(ctx context.Context, invoice int64, tokenHash []byte, by int64, expires time.Time) (time.Time, error) {
	row, err := s.q.AddPayLink(ctx, dbgen.AddPayLinkParams{
		TokenHash: tokenHash, InvoiceID: invoice, IssuedBy: person(by), ExpiresAt: pgtype.Timestamptz{Time: expires, Valid: true},
	})
	if err != nil {
		return time.Time{}, fmt.Errorf("add pay link: %w", err)
	}
	return row.ExpiresAt.Time, nil
}

func (s *PostgresStore) PayLink(ctx context.Context, tokenHash []byte) (PayLink, error) {
	row, err := s.q.PayLinkByHash(ctx, tokenHash)
	if errors.Is(err, pgx.ErrNoRows) {
		return PayLink{}, ErrNotFound
	}
	if err != nil {
		return PayLink{}, fmt.Errorf("pay link: %w", err)
	}
	return PayLink{ID: row.ID, Invoice: row.InvoiceID, ExpiresAt: row.ExpiresAt.Time, SchoolName: row.SchoolName, TermName: row.TermName,
		AcademicYear: row.AcademicYear, Level: row.LevelName, PhotoKey: row.LearnerPhotoKey, Guardian: row.GuardianName}, nil
}

// ---- handlers ----------------------------------------------------------------------------

func (h *Handler) mountPayLinks(r chi.Router) {
	r.Group(func(r chi.Router) {
		r.Use(httpx.RateLimit(payLinkLimit, payLinkWindow), private)
		r.Get(payLinkPrefix, h.openPayLink)
		r.Post(payLinkPrefix+"checkout/", h.payFromLink)
		r.Get(payLinkPrefix+"payments/{payment}/", h.payLinkPayment)
	})
}

// private keeps a pay link's answers out of caches and search engines.
func private(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "no-store")
		w.Header().Set("X-Robots-Tag", "noindex, nofollow")
		next.ServeHTTP(w, r)
	})
}

// issuePayLink makes a link for an invoice at a school whose fees the viewer runs. The token is shown once.
func (h *Handler) issuePayLink(w http.ResponseWriter, r *http.Request) {
	v, ok := h.viewer(w, r)
	if !ok {
		return
	}
	inv, ok := h.visibleInvoice(w, r, v, pathID(r))
	if !ok {
		return
	}
	if !v.can(inv.School, finaccess.Create) {
		forbidden(w, "Only the school's finance staff send payment links.")
		return
	}
	if inv.Status == "void" || inv.Status == "paid" {
		badRequest(w, "That invoice owes nothing.")
		return
	}
	token, err := newPayLinkToken()
	if err != nil {
		serverError(w, "pay link token", err)
		return
	}
	expires, err := h.store.AddPayLink(r.Context(), inv.ID, HashPayLinkToken(token), v.UserID, time.Now().Add(payLinkLife))
	if err != nil {
		serverError(w, "issue pay link", err)
		return
	}
	httpx.WriteJSON(w, http.StatusCreated, map[string]any{"token": token, "path": "/pay/" + token, "expires_at": expires})
}

// openLink loads the link a token names and its invoice, answering for itself when it can't be used:
// not found for a token Maple didn't issue, gone when it has expired or its invoice was cancelled.
func (h *Handler) openLink(w http.ResponseWriter, r *http.Request) (PayLink, Invoice, bool) {
	token := chi.URLParam(r, "token")
	if !payLinkToken.MatchString(token) {
		notFound(w)
		return PayLink{}, Invoice{}, false
	}
	link, err := h.store.PayLink(r.Context(), HashPayLinkToken(token))
	if errors.Is(err, ErrNotFound) {
		notFound(w)
		return PayLink{}, Invoice{}, false
	}
	if err != nil {
		serverError(w, "open pay link", err)
		return PayLink{}, Invoice{}, false
	}
	if !time.Now().Before(link.ExpiresAt) {
		httpx.WriteError(w, http.StatusGone, "expired", "This payment link has expired. Ask the school for a new one.")
		return PayLink{}, Invoice{}, false
	}
	inv, err := h.store.Invoice(r.Context(), link.Invoice)
	if err != nil {
		serverError(w, "pay link invoice", err)
		return PayLink{}, Invoice{}, false
	}
	if inv.Status == "void" {
		httpx.WriteError(w, http.StatusGone, "cancelled", "The school cancelled this invoice.")
		return PayLink{}, Invoice{}, false
	}
	return link, inv, true
}

func (h *Handler) openPayLink(w http.ResponseWriter, r *http.Request) {
	link, inv, ok := h.openLink(w, r)
	if !ok {
		return
	}
	lines := make([]PayLinkLine, 0, len(inv.Lines))
	for _, l := range inv.Lines {
		lines = append(lines, PayLinkLine{Description: l.Description, AmountMinor: l.AmountMinor})
	}
	httpx.WriteJSON(w, http.StatusOK, PayLinkView{
		School: link.SchoolName, Learner: inv.StudentName, LearnerPhoto: sitePhoto(link.PhotoKey), Level: link.Level,
		Guardian: link.Guardian, AcademicYear: link.AcademicYear, Invoice: inv.Number, Term: link.TermName, Currency: inv.Currency,
		TotalMinor: inv.TotalMinor, PaidMinor: inv.PaidMinor, CreditedMinor: inv.CreditedMinor, BalanceMinor: inv.BalanceMinor,
		Status: inv.Status, DueDate: inv.DueDate, Lines: lines, Methods: h.connectedMethods(), ExpiresAt: link.ExpiresAt,
	})
}

// sitePhoto is where the site serves a stored photo, or nil when there is none.
func sitePhoto(key string) *string {
	if key == "" {
		return nil
	}
	u := "/api/v1/site/assets/" + key
	return &u
}

// connectedMethods are the payment methods a provider collects, in the order the page offers them.
func (h *Handler) connectedMethods() []string {
	out := []string{}
	for _, m := range providerMethods {
		if _, ok := h.payments.Providers[m]; ok {
			out = append(out, m)
		}
	}
	return out
}

// payFromLink starts a mobile money or card payment on the link's invoice. Its idempotency key counts within
// the link only, so one family's key can't return another's payment.
func (h *Handler) payFromLink(w http.ResponseWriter, r *http.Request) {
	link, inv, ok := h.openLink(w, r)
	if !ok {
		return
	}
	key, ok := idempotencyKey(w, r)
	if !ok {
		return
	}
	in, ok := decodeCharge(w, r, "Send amount_minor and a method of "+strings.Join(providerMethods, ", ")+".")
	if !ok {
		return
	}
	paymentID, ok := h.startCharge(w, r, inv, in, "link-"+strconv.FormatInt(link.ID, 10)+":"+key, 0)
	if !ok {
		return
	}
	h.respondLinkPayment(w, r, link, paymentID, http.StatusAccepted)
}

// payLinkPayment is a payment on the link's invoice, so the page can show the receipt once the provider confirms.
func (h *Handler) payLinkPayment(w http.ResponseWriter, r *http.Request) {
	link, _, ok := h.openLink(w, r)
	if !ok {
		return
	}
	id, err := strconv.ParseInt(chi.URLParam(r, "payment"), 10, 64)
	if err != nil || id <= 0 {
		notFound(w)
		return
	}
	h.respondLinkPayment(w, r, link, id, http.StatusOK)
}

func (h *Handler) respondLinkPayment(w http.ResponseWriter, r *http.Request, link PayLink, paymentID int64, status int) {
	p, err := h.store.Payment(r.Context(), paymentID)
	if errors.Is(err, ErrNotFound) || (err == nil && (p.Invoice == nil || *p.Invoice != link.Invoice)) {
		notFound(w)
		return
	}
	if err != nil {
		serverError(w, "pay link payment", err)
		return
	}
	httpx.WriteJSON(w, status, PayLinkPayment{
		ID: p.ID, Status: p.Status, AmountMinor: p.AmountMinor, Currency: p.Currency, Method: p.Method,
		ReceiptNumber: p.ReceiptNumber, FailureReason: p.FailureReason, CreatedAt: p.CreatedAt, CompletedAt: p.CompletedAt,
	})
}
