package books

// Reminders and payment links for Maple's own invoices. A reminder is kept in the invoice's history and emailed to
// the customer when Maple has their address, with a fresh payment link. A payment link (/pay/m<token>) lets the
// school or family pay without signing in, by mobile money or card through the same providers as school fees; the
// payment is pending until the provider's signed webhook confirms it (finance hands Maple's references to Confirm),
// when the invoice gets its payment and receipt. Only the token's hash is kept, and a link lasts two weeks.

import (
	"context"
	"crypto/rand"
	"encoding/base64"
	"errors"
	"fmt"
	"net/http"
	"regexp"
	"strconv"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/O-Mario88/maple-online-School/api/internal/finance"
	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
	"github.com/O-Mario88/maple-online-School/api/internal/signup"
)

const (
	linksPath  = "/api/v1/maple-pay/{token}/"
	linkLife   = 14 * 24 * time.Hour
	tokenBytes = 32
	linkLimit  = 30
	linkWindow = time.Minute
	maxIdemKey = 100
	maple      = "Maple Online School"
	dayMonth   = "2 Jan 2006"
)

var (
	// linkToken is a Maple invoice link's token: "m" and 32 random bytes in base64url, one character longer than
	// a school's, so the two never collide.
	linkToken = regexp.MustCompile(`^m[A-Za-z0-9_-]{43}$`)
	phone     = regexp.MustCompile(`^\+?[0-9]{9,15}$`)
	// linkMethods are the methods a link pays by, in the order the page offers them, with the name the invoice
	// records the payment under.
	linkMethods = []string{"mtn_momo", "airtel_money", "card"}
	methodName  = map[string]string{"mtn_momo": "Mobile Money (MoMo)", "airtel_money": "Airtel Money", "card": "Card (Flutterwave)"}
)

func (h *Handler) mountInvoiceLinks(r chi.Router) {
	r.Group(func(r chi.Router) {
		r.Use(httpx.RateLimit(linkLimit, linkWindow), private)
		r.Get(linksPath, h.openInvoiceLink)
		r.Post(linksPath+"checkout/", h.payInvoiceLink)
		r.Get(linksPath+"payments/{payment}/", h.invoiceLinkPayment)
	})
}

// private keeps a link's answers out of caches and search engines.
func private(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "no-store")
		w.Header().Set("X-Robots-Tag", "noindex, nofollow")
		next.ServeHTTP(w, r)
	})
}

// dueWhen says when an invoice falls due, as the design's reminders do: "due in 3 days", "due today", "2 days overdue".
func dueWhen(today time.Time, due string) string {
	d, err := time.Parse(time.DateOnly, due)
	if err != nil {
		return "due " + due
	}
	days := int(today.Sub(d).Hours() / 24)
	plural := func(n int) string {
		if n == 1 {
			return "1 day"
		}
		return strconv.Itoa(n) + " days"
	}
	switch {
	case days > 0:
		return plural(days) + " overdue"
	case days == 0:
		return "due today"
	}
	return "due in " + plural(-days)
}

// owing refuses a step that only makes sense while an issued invoice still owes money.
func owing(i Invoice, what string) error {
	if i.Draft {
		return conflict("draft", "Issue the draft before "+what+".")
	}
	if i.Totals.Balance <= 0 {
		return conflict("paid", i.Number+" is already paid.")
	}
	return nil
}

// issueLink stores a new link for the invoice and returns its token, shown once.
func issueLink(ctx context.Context, q *dbgen.Queries, invoice, by int64, now time.Time) (string, time.Time, error) {
	b := make([]byte, tokenBytes)
	if _, err := rand.Read(b); err != nil {
		return "", time.Time{}, fmt.Errorf("link token: %w", err)
	}
	token := "m" + base64.RawURLEncoding.EncodeToString(b)
	row, err := q.AddMapleInvoiceLink(ctx, dbgen.AddMapleInvoiceLinkParams{
		TokenHash: finance.HashPayLinkToken(token), InvoiceID: invoice,
		IssuedBy: pgtype.Int8{Int64: by, Valid: by != 0}, ExpiresAt: pgtype.Timestamptz{Time: now.Add(linkLife), Valid: true},
	})
	if err != nil {
		return "", time.Time{}, err
	}
	return token, row.ExpiresAt.Time, nil
}

func (h *Handler) linkURL(token string) string {
	if h.appURL == "" {
		return ""
	}
	return h.appURL + "/pay/" + token
}

func (h *Handler) remindInvoice(w http.ResponseWriter, r *http.Request) {
	h.changeInvoice(w, r, "remind", func(q *dbgen.Queries, id int64, i Invoice, me int64) error {
		if err := owing(i, "sending a reminder"); err != nil {
			return err
		}
		when := dueWhen(h.today(), i.DueOn)
		c, err := q.MapleCustomerByName(r.Context(), i.Customer)
		if err != nil && !errors.Is(err, pgx.ErrNoRows) {
			return err
		}
		if c.Email == "" || h.mail == nil {
			return invoiceEvent(r.Context(), q, id, me, "reminder", fmt.Sprintf("Reminder noted (%s); %s has no email address on file", when, i.Customer))
		}
		token, _, err := issueLink(r.Context(), q, id, me, h.now())
		if err != nil {
			return err
		}
		msg := signup.Message{
			To:      c.Email,
			Subject: fmt.Sprintf("%s invoice %s: %s %s", maple, i.Number, money(i.Totals.Balance, i.Currency), when),
			Body: fmt.Sprintf("Dear %s,\n\n%s for %s: %s %s (%s).\n\nPay online: %s\n\n%s\n", nonEmpty(i.Contact, i.Customer),
				i.Number, i.Customer, money(i.Totals.Balance, i.Currency), when, i.Description, nonEmpty(h.linkURL(token), "/pay/"+token), maple),
		}
		if err := h.mail.Send(r.Context(), msg); err != nil {
			return refused{status: http.StatusBadGateway, code: "mail_failed", detail: "The reminder couldn't be emailed. Please try again."}
		}
		return invoiceEvent(r.Context(), q, id, me, "reminder", fmt.Sprintf("Reminder emailed to %s (%s)", c.Email, when))
	})
}

func nonEmpty(s, otherwise string) string {
	if s == "" {
		return otherwise
	}
	return s
}

func (h *Handler) linkInvoice(w http.ResponseWriter, r *http.Request) {
	me := identity.UserFrom(r.Context()).ID
	var token string
	var expires time.Time
	err := h.inTx(r.Context(), func(q *dbgen.Queries) error {
		id, i, err := h.lockedInvoice(r.Context(), q, chi.URLParam(r, "number"))
		if err != nil {
			return err
		}
		if err := owing(i, "sending a payment link"); err != nil {
			return err
		}
		if token, expires, err = issueLink(r.Context(), q, id, me, h.now()); err != nil {
			return err
		}
		return invoiceEvent(r.Context(), q, id, me, "link", "Payment link created, open until "+expires.In(eat).Format(dayMonth))
	})
	if err != nil {
		fail(w, "payment link", err)
		return
	}
	httpx.WriteJSON(w, http.StatusCreated, map[string]any{"token": token, "path": "/pay/" + token, "url": h.linkURL(token), "expires_at": expires})
}

type openLink struct {
	ID        int64
	InvoiceID int64
	ExpiresAt time.Time
	Invoice   Invoice
}

// openedLink loads the link a token names and its invoice, answering for itself when it can't be used.
func (h *Handler) openedLink(w http.ResponseWriter, r *http.Request) (openLink, bool) {
	token := chi.URLParam(r, "token")
	missing := func() (openLink, bool) {
		httpx.WriteError(w, http.StatusNotFound, "not_found", "There is no such payment link.")
		return openLink{}, false
	}
	if !linkToken.MatchString(token) {
		return missing()
	}
	q := dbgen.New(h.pool)
	link, err := q.MapleInvoiceLink(r.Context(), finance.HashPayLinkToken(token))
	if errors.Is(err, pgx.ErrNoRows) {
		return missing()
	}
	if err != nil {
		fail(w, "open payment link", err)
		return openLink{}, false
	}
	if !h.now().Before(link.ExpiresAt.Time) {
		httpx.WriteError(w, http.StatusGone, "expired", "This payment link has expired. Ask Maple for a new one.")
		return openLink{}, false
	}
	i, err := h.oneInvoice(r.Context(), q, link.Number)
	if err != nil {
		fail(w, "open payment link", err)
		return openLink{}, false
	}
	return openLink{ID: link.ID, InvoiceID: link.InvoiceID, ExpiresAt: link.ExpiresAt.Time, Invoice: i}, true
}

func (h *Handler) openInvoiceLink(w http.ResponseWriter, r *http.Request) {
	link, ok := h.openedLink(w, r)
	if !ok {
		return
	}
	i := link.Invoice
	lines := make([]finance.PayLinkLine, 0, len(i.Lines))
	for _, l := range i.Lines {
		lines = append(lines, finance.PayLinkLine{Description: l.Description, AmountMinor: int64(l.Qty) * l.UnitPriceMinor})
	}
	methods := []string{}
	for _, m := range linkMethods {
		if _, ok := h.providers[m]; ok {
			methods = append(methods, m)
		}
	}
	due := i.DueOn
	httpx.WriteJSON(w, http.StatusOK, finance.PayLinkView{
		School: maple, Learner: i.Customer, Invoice: i.Number, Term: i.Description, Currency: i.Currency,
		TotalMinor: i.Totals.Total, PaidMinor: i.Totals.Paid, CreditedMinor: i.Totals.Credited, BalanceMinor: i.Totals.Balance,
		Status: strings.ToLower(i.Status), DueDate: &due, Lines: lines, Methods: methods, ExpiresAt: link.ExpiresAt,
	})
}

// payInvoiceLink starts a mobile money or card payment on the link's invoice. The same idempotency key within a
// link returns the first payment and charges nothing again.
func (h *Handler) payInvoiceLink(w http.ResponseWriter, r *http.Request) {
	link, ok := h.openedLink(w, r)
	if !ok {
		return
	}
	key := strings.TrimSpace(r.Header.Get("Idempotency-Key"))
	if key == "" || len(key) > maxIdemKey {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Send an Idempotency-Key header so a retry can't take the money twice.")
		return
	}
	var in struct {
		AmountMinor int64  `json:"amount_minor"`
		Method      string `json:"method"`
		Phone       string `json:"phone"`
	}
	if err := httpx.DecodeJSON(r, &in); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Send amount_minor, a method of mtn_momo, airtel_money or card, and the phone number.")
		return
	}
	provider, known := h.providers[in.Method]
	in.Phone = strings.ReplaceAll(strings.TrimSpace(in.Phone), " ", "")
	i := link.Invoice
	switch {
	case !known:
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Choose mobile money or a card.")
		return
	case in.Method != "card" && !phone.MatchString(in.Phone):
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Enter the mobile money number, for example +256772000111.")
		return
	case in.AmountMinor <= 0 || in.AmountMinor > i.Totals.Balance:
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Pay up to the invoice's balance of "+money(i.Totals.Balance, i.Currency)+".")
		return
	}
	q := dbgen.New(h.pool)
	started, err := q.AddMapleLinkPayment(r.Context(), dbgen.AddMapleLinkPaymentParams{
		LinkID: link.ID, InvoiceID: link.InvoiceID, AmountMinor: in.AmountMinor, Currency: i.Currency, Method: in.Method,
		PayerPhone: in.Phone, Provider: provider.Name(), IdempotencyKey: key,
	})
	if err != nil {
		fail(w, "link payment", err)
		return
	}
	if started.Created {
		ref, err := provider.Charge(r.Context(), finance.Charge{PaymentID: started.ID, AmountMinor: in.AmountMinor, Currency: i.Currency, Phone: in.Phone, Method: in.Method})
		if err != nil {
			_ = q.FailMapleLinkPayment(r.Context(), dbgen.FailMapleLinkPaymentParams{ID: started.ID, FailureReason: "The provider couldn't start the payment."})
			httpx.WriteError(w, http.StatusBadGateway, "provider_failed", "The payment couldn't be started. Please try again.")
			return
		}
		if err := q.SetMapleLinkPaymentReference(r.Context(), dbgen.SetMapleLinkPaymentReferenceParams{ID: started.ID, ProviderReference: pgtype.Text{String: ref, Valid: true}}); err != nil {
			fail(w, "link payment", err)
			return
		}
	}
	h.respondLinkPayment(w, r, link.ID, started.ID, http.StatusAccepted)
}

func (h *Handler) invoiceLinkPayment(w http.ResponseWriter, r *http.Request) {
	link, ok := h.openedLink(w, r)
	if !ok {
		return
	}
	id, err := strconv.ParseInt(chi.URLParam(r, "payment"), 10, 64)
	if err != nil || id <= 0 {
		httpx.WriteError(w, http.StatusNotFound, "not_found", "There is no such payment.")
		return
	}
	h.respondLinkPayment(w, r, link.ID, id, http.StatusOK)
}

func (h *Handler) respondLinkPayment(w http.ResponseWriter, r *http.Request, link, id int64, status int) {
	p, err := dbgen.New(h.pool).MapleLinkPayment(r.Context(), id)
	if errors.Is(err, pgx.ErrNoRows) || (err == nil && p.LinkID != link) {
		httpx.WriteError(w, http.StatusNotFound, "not_found", "There is no such payment.")
		return
	}
	if err != nil {
		fail(w, "link payment", err)
		return
	}
	out := finance.PayLinkPayment{ID: p.ID, Status: p.Status, AmountMinor: p.AmountMinor, Currency: p.Currency, Method: p.Method,
		FailureReason: p.FailureReason, CreatedAt: p.CreatedAt.Time}
	if p.Receipt.Valid {
		out.ReceiptNumber = &p.Receipt.String
	}
	if p.CompletedAt.Valid {
		out.CompletedAt = &p.CompletedAt.Time
	}
	httpx.WriteJSON(w, status, out)
}

// Confirm settles a payment started from one of Maple's links, or a subscription's failed payment collected again,
// when its provider's signed webhook arrives. It answers finance.ErrNotFound for a reference that isn't Maple's, so finance can try its own payments first.
// A confirmation that already arrived changes nothing.
func (h *Handler) Confirm(ctx context.Context, provider, ref string, ok bool, amount int64, currency, reason string) error {
	return pgx.BeginFunc(ctx, h.pool, func(tx pgx.Tx) error {
		q := dbgen.New(tx)
		p, err := q.MapleLinkPaymentByReference(ctx, dbgen.MapleLinkPaymentByReferenceParams{Provider: provider, ProviderReference: pgtype.Text{String: ref, Valid: true}})
		if errors.Is(err, pgx.ErrNoRows) {
			// Not a link payment: perhaps a subscription's failed payment collected again.
			return h.confirmRetry(ctx, tx, q, provider, ref, ok, amount, currency, reason)
		}
		if err != nil {
			return err
		}
		if p.Status != "pending" {
			return nil
		}
		if !ok {
			return q.CompleteMapleLinkPayment(ctx, dbgen.CompleteMapleLinkPaymentParams{ID: p.ID, Status: "failed", FailureReason: nonEmpty(reason, "The payment didn't go through.")})
		}
		if amount != p.AmountMinor || !strings.EqualFold(currency, p.Currency) {
			return finance.ErrMismatch
		}
		id, i, err := h.lockedInvoice(ctx, q, p.Number)
		if err != nil {
			return err
		}
		if amount > i.Totals.Balance {
			return finance.ErrExceedsBalance
		}
		receipt := receiptFor(i)
		method := methodName[p.Method]
		if err := q.AddMapleInvoicePayment(ctx, dbgen.AddMapleInvoicePaymentParams{InvoiceID: id, Receipt: receipt, AmountMinor: amount, Method: method, PaidOn: pgDate(h.today())}); err != nil {
			return err
		}
		if err := q.AddMapleInvoiceEvent(ctx, dbgen.AddMapleInvoiceEventParams{InvoiceID: id, ByName: "Payment link (" + provider + ")", Kind: "payment",
			Action: fmt.Sprintf("Payment of %s received (%s), receipt %s", money(amount, i.Currency), method, receipt)}); err != nil {
			return err
		}
		return q.CompleteMapleLinkPayment(ctx, dbgen.CompleteMapleLinkPaymentParams{ID: p.ID, Status: "successful", Receipt: pgtype.Text{String: receipt, Valid: true}})
	})
}
