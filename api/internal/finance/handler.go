package finance

import (
	"context"
	"encoding/csv"
	"encoding/json"
	"errors"
	"github.com/O-Mario88/maple-online-School/api/internal/finaccess"
	"github.com/O-Mario88/maple-online-School/api/internal/finaudit"
	"github.com/jackc/pgx/v5/pgtype"
	"io"
	"log/slog"
	"net/http"
	"slices"
	"strconv"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/ledger"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/ledgerlock"
)

const (
	prefix          = "/api/v1/finance/"
	maxWebhookBytes = 64 << 10
	maxIdemKey      = 100
	webhookLimit    = 120
	webhookWindow   = time.Minute
)

// Store is what the handler needs from the database.
type Store interface {
	Viewer(ctx context.Context, userID int64, role string) (Viewer, error)
	CreateFeeItem(ctx context.Context, f FeeItem) (FeeItem, error)
	FeeItems(ctx context.Context, schools []int64) ([]FeeItem, error)
	FeeItemsByID(ctx context.Context, ids []int64) ([]FeeItem, error)
	ClassSchool(ctx context.Context, classID int64) (int64, error)
	GenerateInvoices(ctx context.Context, g Generate) (created, skipped int, err error)
	Invoices(ctx context.Context, v Viewer, student *int64, status *string, page httpx.Page) ([]Invoice, int64, error)
	Invoice(ctx context.Context, id int64) (Invoice, error)
	VoidInvoice(ctx context.Context, inv Invoice, by int64) error
	RecordPayment(ctx context.Context, p NewPayment) (int64, bool, error)
	SetProviderReference(ctx context.Context, paymentID int64, ref string) error
	FailPayment(ctx context.Context, paymentID int64, reason string) error
	Confirm(ctx context.Context, provider, ref string, succeeded bool, amount int64, currency, reason string) error
	ReversePayment(ctx context.Context, paymentID int64, reason string, by int64) error
	Payment(ctx context.Context, id int64) (Payment, error)
	AddPayLink(ctx context.Context, invoice int64, tokenHash []byte, by int64, expires time.Time) (time.Time, error)
	PayLink(ctx context.Context, tokenHash []byte) (PayLink, error)
	SchoolPayments(ctx context.Context, school int64, page httpx.Page) ([]Payment, int64, error)
	// InvoicePayments are an invoice's settled payments, newest first.
	InvoicePayments(ctx context.Context, invoice int64) ([]Payment, error)
	// StatementNames are the learner and school a printed statement names.
	StatementNames(ctx context.Context, school, student int64) (studentName, schoolName string, err error)
	RemindArrears(ctx context.Context, school int64) (Reminders, error)
	Installments(ctx context.Context, school int64, term *int64) ([]Installment, error)
	SetInstallments(ctx context.Context, school, term int64, items []NewInstallment) ([]Installment, error)
	TermSchool(ctx context.Context, term int64) (int64, error)
	CreateBursary(ctx context.Context, b NewBursary) (int64, error)
	Bursaries(ctx context.Context, school int64) ([]Bursary, error)
	AwardBursary(ctx context.Context, bursary int64, inv Invoice, by int64) (Award, error)
	Statement(ctx context.Context, school, student int64) (Statement, error)
	// Summary is a school's fee totals for a term (nil: the one Fees & Finance opens on) in a currency ("": the
	// school's own).
	Summary(ctx context.Context, school int64, term *int64, currency string) (Summary, error)
	Export(ctx context.Context, school int64) ([]dbgen.JournalExportRow, error)
	BroughtForward(ctx context.Context, school, term int64) (map[string]int64, error)
	Adjust(ctx context.Context, inv Invoice, amount int64, reason string, by int64, at *time.Time) (Adjustment, error)
	AdjustAuthorized(ctx context.Context, inv Invoice, amount int64, reason string, by int64) (Adjustment, error)
	// Audit adds an event to the school's finance audit trail.
	Audit(ctx context.Context, e finaudit.Event) error
	Ledger(ctx context.Context, school, student int64, term *int64, now time.Time) (StudentLedger, error)
	LedgerJournalLines(ctx context.Context, student int64, journals []int64) ([]dbgen.LedgerJournalLinesRow, error)
}

// Handler serves school finance.
type Handler struct {
	store       Store
	requireUser func(http.Handler) http.Handler
	payments    Payments
	photos      Photos
}

// Photos signs links to people's profile photos, for the pages that show a learner's face.
type Photos interface {
	Links(ctx context.Context, users []int64) (map[int64]string, error)
}

func NewHandler(store Store, requireUser func(http.Handler) http.Handler, payments Payments) *Handler {
	return &Handler{store: store, requireUser: requireUser, payments: payments}
}

// WithPhotos shows learners' profile photos on the Student Ledger.
func (h *Handler) WithPhotos(p Photos) *Handler {
	h.photos = p
	return h
}

// Mount registers the routes. Provider webhooks are public but must carry a
// valid signature; everything else needs a signed-in user.
func (h *Handler) Mount(r chi.Router) {
	r.With(httpx.RateLimit(webhookLimit, webhookWindow)).Post(prefix+"webhooks/{provider}/", h.webhook)
	h.mountPayLinks(r)
	r.Group(func(r chi.Router) {
		r.Use(h.requireUser)
		r.Post(prefix+"invoices/{id}/pay-link/", h.issuePayLink)
		r.Get(prefix+"fee-items/", h.listFeeItems)
		r.Post(prefix+"fee-items/", h.createFeeItem)
		r.Post(prefix+"invoices/generate/", h.generate)
		r.Get(prefix+"invoices/", h.listInvoices)
		r.Get(prefix+"invoices/{id}/", h.getInvoice)
		r.Post(prefix+"invoices/{id}/void/", h.voidInvoice)
		r.Post(prefix+"invoices/{id}/adjust/", h.adjust)
		r.Get(prefix+"payments/", h.listPayments)
		r.Post(prefix+"payments/", h.recordPayment)
		r.Post(prefix+"payments/checkout/", h.checkout)
		r.Get(prefix+"payments/{id}/", h.getPayment)
		r.Post(prefix+"payments/{id}/reverse/", h.reversePayment)
		r.Post(prefix+"reminders/", h.remind)
		r.Get(prefix+"installments/", h.listInstallments)
		r.Put(prefix+"installments/", h.setInstallments)
		r.Get(prefix+"bursaries/", h.listBursaries)
		r.Post(prefix+"bursaries/", h.createBursary)
		r.Post(prefix+"bursaries/{id}/awards/", h.awardBursary)
		r.Get(prefix+"students/{id}/statement/", h.statement)
		r.Get(prefix+"students/{id}/ledger/", h.ledger)
		r.Get(prefix+"students/{id}/ledger/export/", h.ledgerExport)
		h.mountFamilyDocuments(r)
		r.Get(prefix+"summary/", h.summary)
		r.Get(prefix+"brought-forward/", h.broughtForward)
		r.Get(prefix+"export.csv", h.export)
	})
	r.HandleFunc(prefix+"*", func(w http.ResponseWriter, _ *http.Request) {
		httpx.WriteError(w, http.StatusMethodNotAllowed, "method_not_allowed", "This action isn't available.")
	})
}

func (h *Handler) viewer(w http.ResponseWriter, r *http.Request) (Viewer, bool) {
	user := identity.UserFrom(r.Context())
	v, err := h.store.Viewer(r.Context(), user.ID, user.Role)
	if err != nil {
		serverError(w, "load viewer", err)
		return Viewer{}, false
	}
	return v, true
}

// schoolParam reads ?school= and checks the viewer runs that school's fees.
func (h *Handler) schoolParam(w http.ResponseWriter, r *http.Request, v Viewer) (int64, bool) {
	school, err := strconv.ParseInt(r.URL.Query().Get("school"), 10, 64)
	if err != nil || school <= 0 {
		badRequest(w, "Choose a school (?school=).")
		return 0, false
	}
	if !v.runs(school) {
		forbidden(w, "Only the school's finance staff manage its fees.")
		return 0, false
	}
	return school, true
}

// visibleInvoice loads an invoice the viewer may see, writing 404 otherwise.
func (h *Handler) visibleInvoice(w http.ResponseWriter, r *http.Request, v Viewer, invoiceID int64) (Invoice, bool) {
	inv, err := h.store.Invoice(r.Context(), invoiceID)
	if err == nil && !v.sees(inv.School, inv.Student) {
		err = ErrNotFound
	}
	if errors.Is(err, ErrNotFound) {
		notFound(w)
		return Invoice{}, false
	}
	if err != nil {
		serverError(w, "get invoice", err)
		return Invoice{}, false
	}
	return inv, true
}

// ---- fee items and invoices --------------------------------------------------------------

func (h *Handler) listFeeItems(w http.ResponseWriter, r *http.Request) {
	v, ok := h.viewer(w, r)
	if !ok {
		return
	}
	school, ok := h.schoolParam(w, r, v)
	if !ok {
		return
	}
	items, err := h.store.FeeItems(r.Context(), []int64{school})
	if err != nil {
		serverError(w, "list fee items", err)
		return
	}
	writeAll(w, items, len(items))
}

func (h *Handler) createFeeItem(w http.ResponseWriter, r *http.Request) {
	v, ok := h.viewer(w, r)
	if !ok {
		return
	}
	var in struct {
		School      int64   `json:"school"`
		Name        string  `json:"name"`
		AmountMinor int64   `json:"amount_minor"`
		Currency    string  `json:"currency"`
		Term        *int64  `json:"term"`
		ClassLevel  *int64  `json:"class_level"`
		AppliesTo   string  `json:"applies_to"`
		GradeGroup  *string `json:"grade_group"`
	}
	if err := httpx.DecodeJSON(r, &in); err != nil {
		badRequest(w, "Send school, name, amount_minor and currency.")
		return
	}
	if !v.can(in.School, finaccess.Create) {
		forbidden(w, "Only the school's finance staff manage its fees.")
		return
	}
	in.Name = strings.TrimSpace(in.Name)
	if in.AppliesTo == "" {
		in.AppliesTo = "all"
	}
	in.Currency = strings.ToUpper(strings.TrimSpace(in.Currency))
	if in.Currency == "" {
		in.Currency = defaultCurrency
	}
	switch {
	case in.Name == "" || len(in.Name) > maxName:
		badRequest(w, "Name the fee, for example Tuition.")
		return
	case !validAmount(in.AmountMinor):
		badRequest(w, "amount_minor must be a positive whole number (for UGX, shillings).")
		return
	case !currencyCode.MatchString(in.Currency):
		badRequest(w, "currency must be a three-letter code such as UGX.")
		return
	case !slices.Contains(feeAudiences, in.AppliesTo):
		badRequest(w, "applies_to is all, boarding or day.")
		return
	case in.GradeGroup != nil && !slices.Contains(feeGroups, *in.GradeGroup):
		badRequest(w, "grade_group is Primary or Secondary.")
		return
	}
	item, err := h.store.CreateFeeItem(r.Context(), FeeItem{
		School: in.School, Name: in.Name, AmountMinor: in.AmountMinor, Currency: in.Currency, Term: in.Term, ClassLevel: in.ClassLevel,
		AppliesTo: in.AppliesTo, GradeGroup: in.GradeGroup,
	})
	if err != nil {
		serverError(w, "create fee item", err)
		return
	}
	httpx.WriteJSON(w, http.StatusCreated, item)
}

func (h *Handler) generate(w http.ResponseWriter, r *http.Request) {
	v, ok := h.viewer(w, r)
	if !ok {
		return
	}
	var in struct {
		Class    int64   `json:"class"`
		Term     *int64  `json:"term"`
		FeeItems []int64 `json:"fee_items"`
		DueDate  *string `json:"due_date"`
	}
	if err := httpx.DecodeJSON(r, &in); err != nil || in.Class <= 0 || len(in.FeeItems) == 0 {
		badRequest(w, "Send the class and at least one fee item.")
		return
	}
	school, err := h.store.ClassSchool(r.Context(), in.Class)
	if errors.Is(err, ErrNotFound) {
		badRequest(w, "That class doesn't exist.")
		return
	}
	if err != nil {
		serverError(w, "load class", err)
		return
	}
	if !v.can(school, finaccess.Create) {
		forbidden(w, "Only the school's finance staff issue invoices.")
		return
	}
	items, msg := h.checkItems(r.Context(), school, in.FeeItems)
	if msg != "" {
		badRequest(w, msg)
		return
	}
	g := Generate{School: school, Class: in.Class, Term: in.Term, Items: items, By: v.UserID}
	if in.DueDate != nil {
		due, err := time.Parse(time.DateOnly, *in.DueDate)
		if err != nil {
			badRequest(w, "due_date must look like 2026-12-01.")
			return
		}
		g.Due = &due
	}
	created, skipped, err := h.store.GenerateInvoices(r.Context(), g)
	if err != nil {
		serverError(w, "generate invoices", err)
		return
	}
	httpx.WriteJSON(w, http.StatusCreated, map[string]any{"created": created, "skipped": skipped})
}

// checkItems loads the fee items and checks they belong to the school and
// share one currency. It returns a message for a 400.
func (h *Handler) checkItems(ctx context.Context, school int64, ids []int64) ([]FeeItem, string) {
	items, err := h.store.FeeItemsByID(ctx, ids)
	if err != nil {
		return nil, "Could not load the fee items."
	}
	if len(items) != len(ids) {
		return nil, "One of those fee items doesn't exist."
	}
	for _, item := range items {
		if item.School != school {
			return nil, "Those fee items belong to another school."
		}
		if item.Currency != items[0].Currency {
			return nil, "An invoice can't mix currencies."
		}
	}
	return items, ""
}

func (h *Handler) listInvoices(w http.ResponseWriter, r *http.Request) {
	v, ok := h.viewer(w, r)
	if !ok {
		return
	}
	q := r.URL.Query()
	var status *string
	if s := q.Get("status"); s != "" {
		status = &s
	}
	page := httpx.ParsePage(r)
	invoices, count, err := h.store.Invoices(r.Context(), v, queryID(q.Get("student")), status, page)
	if err != nil {
		serverError(w, "list invoices", err)
		return
	}
	httpx.WritePage(w, r, page, count, invoices)
}

func (h *Handler) getInvoice(w http.ResponseWriter, r *http.Request) {
	v, ok := h.viewer(w, r)
	if !ok {
		return
	}
	if inv, ok := h.visibleInvoice(w, r, v, pathID(r)); ok {
		httpx.WriteJSON(w, http.StatusOK, inv)
	}
}

func (h *Handler) voidInvoice(w http.ResponseWriter, r *http.Request) {
	v, ok := h.viewer(w, r)
	if !ok {
		return
	}
	inv, ok := h.visibleInvoice(w, r, v, pathID(r))
	if !ok {
		return
	}
	if !v.can(inv.School, finaccess.Create) {
		forbidden(w, "Only the school's finance staff cancel invoices.")
		return
	}
	err := h.store.VoidInvoice(r.Context(), inv, v.UserID)
	if errors.Is(err, ErrHasPayments) {
		httpx.WriteError(w, http.StatusConflict, "has_payments", "This invoice has payments. Refund or adjust instead of cancelling it.")
		return
	}
	if err != nil {
		serverError(w, "void invoice", err)
		return
	}
	inv, ok = h.visibleInvoice(w, r, v, inv.ID)
	if ok {
		httpx.WriteJSON(w, http.StatusOK, inv)
	}
}

// ---- payments -------------------------------------------------------------------------------

type paymentInput struct {
	Invoice     int64  `json:"invoice"`
	AmountMinor int64  `json:"amount_minor"`
	Method      string `json:"method"`
	Phone       string `json:"phone"`
	ReceivedOn  string `json:"received_on"`
	// Reference is the slip's or mobile money transaction's own reference; mobile money the bursar records needs one.
	Reference string `json:"reference"`
	// ConfirmDuplicate records a cash or bank payment that matches one entered on the invoice a
	// moment ago (the bursar has said it is a second payment, not a slip).
	ConfirmDuplicate bool `json:"confirm_duplicate"`
}

// schoolZone is Kampala's clock (UTC+3 all year, no daylight saving): the day a bursar means.
var schoolZone = time.FixedZone("EAT", 3*60*60)

// receivedAt reads the day cash or a deposit reached the bursar: empty or today means now; an
// earlier day is recorded at midday on it; a future day, or one before the invoice, is refused.
func receivedAt(day string, issued, now time.Time) (*time.Time, string) {
	if day == "" {
		return nil, ""
	}
	d, err := time.ParseInLocation(time.DateOnly, day, schoolZone)
	if err != nil {
		return nil, "received_on must look like 2026-11-07."
	}
	today := now.In(schoolZone).Format(time.DateOnly)
	switch {
	case day > today:
		return nil, "Money can't be received on a day that hasn't come yet."
	case day < issued.In(schoolZone).Format(time.DateOnly):
		return nil, "That day is before the invoice was issued."
	case day == today:
		return nil, ""
	}
	at := d.Add(12 * time.Hour)
	return &at, ""
}

// idempotencyKey reads the required Idempotency-Key header (playbook section 15).
func idempotencyKey(w http.ResponseWriter, r *http.Request) (string, bool) {
	key := strings.TrimSpace(r.Header.Get("Idempotency-Key"))
	if key == "" || len(key) > maxIdemKey {
		badRequest(w, "Send an Idempotency-Key header so a retry can't take the money twice.")
		return "", false
	}
	return key, true
}

// recordPayment is finance staff recording cash or a bank deposit.
func (h *Handler) recordPayment(w http.ResponseWriter, r *http.Request) {
	v, ok := h.viewer(w, r)
	if !ok {
		return
	}
	key, ok := idempotencyKey(w, r)
	if !ok {
		return
	}
	var in paymentInput
	if err := httpx.DecodeJSON(r, &in); err != nil || !validAmount(in.AmountMinor) || !slices.Contains(staffMethods, in.Method) {
		badRequest(w, "Send the invoice, amount_minor and a method of cash, bank, mtn_momo or airtel_money.")
		return
	}
	reference := strings.TrimSpace(in.Reference)
	if len(reference) > maxReferenceLen || (reference == "" && slices.Contains(mobileMethods, in.Method)) {
		badRequest(w, "Give the mobile money transaction's reference (up to 60 characters).")
		return
	}
	inv, ok := h.visibleInvoice(w, r, v, in.Invoice)
	if !ok {
		return
	}
	if !v.can(inv.School, finaccess.Create) {
		forbidden(w, "Only the school's finance staff record payments.")
		return
	}
	if inv.Status == "void" {
		badRequest(w, "That invoice was cancelled.")
		return
	}
	if inv.Status == "paid" || in.AmountMinor > inv.BalanceMinor {
		badRequest(w, "Pay up to the invoice's balance.")
		return
	}
	at, problem := receivedAt(strings.TrimSpace(in.ReceivedOn), inv.CreatedAt, time.Now())
	if problem != "" {
		badRequest(w, problem)
		return
	}
	paymentID, created, err := h.store.RecordPayment(r.Context(), NewPayment{
		Invoice: inv, AmountMinor: in.AmountMinor, Method: in.Method, Status: statusSucceeded, IdempotencyKey: key, By: v.UserID,
		ReceivedAt: at, ConfirmDuplicate: in.ConfirmDuplicate, Reference: reference,
	})
	var dup *DuplicateError
	if errors.As(err, &dup) {
		possibleDuplicate(w, dup, money(in.AmountMinor, inv.Currency))
		return
	}
	if errors.Is(err, ErrExceedsBalance) {
		badRequest(w, "Pay up to the invoice's balance.")
		return
	}
	if errors.Is(err, ErrDuplicateReference) {
		httpx.WriteError(w, http.StatusConflict, "duplicate_reference", "A payment with reference "+reference+" is already recorded.")
		return
	}
	if err != nil {
		serverError(w, "record payment", err)
		return
	}
	status := http.StatusOK
	if created {
		status = http.StatusCreated
		h.audit(inv.School, v.UserID, "payment_recorded", "payment", paymentID, inv.Number, nil,
			map[string]any{"invoice": inv.Number, "amount_minor": in.AmountMinor, "method": in.Method, "reference": reference})
	}
	h.respondPayment(w, r, paymentID, status)
}

// checkout starts a mobile money or card payment from a parent, student or
// finance staff. It completes when the provider's signed webhook confirms it.
func (h *Handler) checkout(w http.ResponseWriter, r *http.Request) {
	v, ok := h.viewer(w, r)
	if !ok {
		return
	}
	key, ok := idempotencyKey(w, r)
	if !ok {
		return
	}
	in, ok := decodeCharge(w, r, "Send the invoice, amount_minor and a method of mtn_momo, airtel_money or card.")
	if !ok {
		return
	}
	inv, ok := h.visibleInvoice(w, r, v, in.Invoice)
	if !ok {
		return
	}
	paymentID, ok := h.startCharge(w, r, inv, in, key, v.UserID)
	if !ok {
		return
	}
	h.respondPayment(w, r, paymentID, http.StatusAccepted)
}

// decodeCharge reads a mobile money or card payment's amount, method and number; it answers for itself
// (with ask) when they can't be paid.
func decodeCharge(w http.ResponseWriter, r *http.Request, ask string) (paymentInput, bool) {
	var in paymentInput
	if err := httpx.DecodeJSON(r, &in); err != nil || !validAmount(in.AmountMinor) || !slices.Contains(providerMethods, in.Method) {
		badRequest(w, ask)
		return paymentInput{}, false
	}
	in.Phone = strings.ReplaceAll(strings.TrimSpace(in.Phone), " ", "")
	if in.Method != "card" && !phoneNumber.MatchString(in.Phone) {
		badRequest(w, "Enter the mobile money number, for example +256772000111.")
		return paymentInput{}, false
	}
	return in, true
}

// startCharge records a pending payment on the invoice and asks the method's provider to collect it.
// The same idempotency key returns the first payment and charges nothing again. by is who started it,
// or 0 for a family paying from a pay link without signing in. It answers for itself when it can't.
func (h *Handler) startCharge(w http.ResponseWriter, r *http.Request, inv Invoice, in paymentInput, key string, by int64) (int64, bool) {
	if inv.Status == "void" || inv.Status == "paid" || in.AmountMinor > inv.BalanceMinor {
		badRequest(w, "Pay up to the invoice's balance.")
		return 0, false
	}
	provider, ok := h.payments.Providers[in.Method]
	if !ok {
		httpx.WriteError(w, http.StatusServiceUnavailable, "not_configured", "This payment method isn't connected yet. Pay at the school or try another method.")
		return 0, false
	}
	paymentID, created, err := h.store.RecordPayment(r.Context(), NewPayment{
		Invoice: inv, AmountMinor: in.AmountMinor, Method: in.Method, Status: statusPending, Phone: in.Phone,
		Provider: provider.Name(), IdempotencyKey: key, By: by,
	})
	if errors.Is(err, ErrExceedsBalance) {
		badRequest(w, "Pay up to the invoice's balance.")
		return 0, false
	}
	if err != nil {
		serverError(w, "start payment", err)
		return 0, false
	}
	if created {
		ref, err := provider.Charge(r.Context(), Charge{PaymentID: paymentID, AmountMinor: in.AmountMinor, Currency: inv.Currency, Phone: in.Phone, Method: in.Method})
		if err == nil {
			err = h.store.SetProviderReference(r.Context(), paymentID, ref)
		}
		if err != nil {
			slog.Error("finance: charge", "payment", paymentID, "err", err)
			_ = h.store.FailPayment(r.Context(), paymentID, "The payment provider didn't accept the request.")
		}
	}
	return paymentID, true
}

type webhookBody struct {
	Reference   string `json:"reference"`
	Status      string `json:"status"`
	AmountMinor int64  `json:"amount_minor"`
	Currency    string `json:"currency"`
	Reason      string `json:"reason"`
}

// webhook applies a provider's confirmation. The signature covers the raw body; each signed delivery is counted.
func (h *Handler) webhook(w http.ResponseWriter, r *http.Request) {
	body, err := io.ReadAll(io.LimitReader(r.Body, maxWebhookBytes))
	if err != nil || !validSignature(h.payments.WebhookSecret, body, r.Header.Get(signatureHeader)) {
		httpx.WriteError(w, http.StatusUnauthorized, "bad_signature", "Signature check failed.")
		return
	}
	start := time.Now()
	var in webhookBody
	_ = json.Unmarshal(body, &in)
	issue := h.applyWebhook(w, r, in)
	if h.payments.Deliveries == nil {
		return
	}
	provider := chi.URLParam(r, "provider")
	source, event := ledger.ProviderFor(provider), "payment.succeeded"
	if source == "" {
		source = provider
	}
	if in.Status == statusFailed {
		event = "payment.failed"
	}
	h.payments.Deliveries(r.Context(), source, event, issue != "", time.Since(start).Milliseconds(), issue)
}

// applyWebhook settles the confirmation and answers the provider; it returns what went wrong, or "".
func (h *Handler) applyWebhook(w http.ResponseWriter, r *http.Request, in webhookBody) string {
	if in.Reference == "" || (in.Status != statusSucceeded && in.Status != statusFailed) {
		badRequest(w, "Send reference, status (successful or failed), amount_minor and currency.")
		return "Missing reference ID or status"
	}
	provider, ok := chi.URLParam(r, "provider"), in.Status == statusSucceeded
	err := h.store.Confirm(r.Context(), provider, in.Reference, ok, in.AmountMinor, strings.ToUpper(in.Currency), in.Reason)
	for _, other := range h.payments.Others {
		if !errors.Is(err, ErrNotFound) {
			break
		}
		err = other.Confirm(r.Context(), provider, in.Reference, ok, in.AmountMinor, strings.ToUpper(in.Currency), in.Reason)
	}
	switch {
	case errors.Is(err, ErrNotFound):
		notFound(w)
		return "Unknown reference (Ref: " + in.Reference + ")"
	case errors.Is(err, ErrMismatch):
		slog.Warn("finance: webhook amount mismatch", "reference", in.Reference)
		httpx.WriteError(w, http.StatusConflict, "mismatch", "The amount or currency doesn't match the payment.")
		return "Amount or currency mismatch (Ref: " + in.Reference + ")"
	case errors.Is(err, ErrExceedsBalance):
		httpx.WriteError(w, http.StatusConflict, "over_settled", "The invoice no longer owes this amount.")
		return "Invoice no longer owes this amount (Ref: " + in.Reference + ")"
	case err != nil:
		serverError(w, "confirm payment", err)
		return "Not applied: server error (Ref: " + in.Reference + ")"
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"ok": true})
	return ""
}

func (h *Handler) getPayment(w http.ResponseWriter, r *http.Request) {
	v, ok := h.viewer(w, r)
	if !ok {
		return
	}
	p, err := h.store.Payment(r.Context(), pathID(r))
	if err == nil && !v.sees(p.School, p.Student) {
		err = ErrNotFound
	}
	switch {
	case errors.Is(err, ErrNotFound):
		notFound(w)
	case err != nil:
		serverError(w, "get payment", err)
	default:
		httpx.WriteJSON(w, http.StatusOK, p)
	}
}

func (h *Handler) reversePayment(w http.ResponseWriter, r *http.Request) {
	v, ok := h.viewer(w, r)
	if !ok {
		return
	}
	p, err := h.store.Payment(r.Context(), pathID(r))
	if errors.Is(err, ErrNotFound) {
		notFound(w)
		return
	}
	if err != nil {
		serverError(w, "load payment", err)
		return
	}
	if !v.can(p.School, finaccess.Refund) {
		forbidden(w, "Only the Bursar processes refunds.")
		return
	}
	var in struct {
		Reason string `json:"reason"`
	}
	if err := httpx.DecodeJSON(r, &in); err != nil {
		badRequest(w, "Give the reason for reversing this payment.")
		return
	}
	reason := strings.TrimSpace(in.Reason)
	if reason == "" || len(reason) > maxName {
		badRequest(w, "Give the reason for reversing this payment.")
		return
	}
	err = h.store.ReversePayment(r.Context(), p.ID, reason, v.UserID)
	switch {
	case errors.Is(err, ErrAlreadyReversed):
		httpx.WriteError(w, http.StatusConflict, "already_reversed", "This payment was already reversed.")
	case errors.Is(err, ErrCannotReverse):
		badRequest(w, "Only a settled payment can be reversed.")
	case errors.Is(err, finaccess.ErrNotAuthorized):
		httpx.WriteError(w, http.StatusConflict, "authorization_needed", "A refund needs the Director's or Head Teacher's authorization first.")
	case errors.Is(err, finaccess.ErrOwnAuthorization):
		forbidden(w, "Someone other than the person refunding authorizes it.")
	case err != nil:
		serverError(w, "reverse payment", err)
	default:
		h.audit(p.School, v.UserID, "payment_reversed", "payment", p.ID, "", map[string]any{"amount_minor": p.AmountMinor, "status": "successful"}, map[string]any{"status": "reversed", "reason": reason})
		h.respondPayment(w, r, p.ID, http.StatusOK)
	}
}

// listPayments is a school's payments, newest first, for its finance staff.
func (h *Handler) listPayments(w http.ResponseWriter, r *http.Request) {
	v, ok := h.viewer(w, r)
	if !ok {
		return
	}
	school, ok := h.schoolParam(w, r, v)
	if !ok {
		return
	}
	page := httpx.ParsePage(r)
	payments, count, err := h.store.SchoolPayments(r.Context(), school, page)
	if err != nil {
		serverError(w, "list payments", err)
		return
	}
	httpx.WritePage(w, r, page, count, payments)
}

func (h *Handler) respondPayment(w http.ResponseWriter, r *http.Request, paymentID int64, status int) {
	p, err := h.store.Payment(r.Context(), paymentID)
	if err != nil {
		serverError(w, "reload payment", err)
		return
	}
	httpx.WriteJSON(w, status, p)
}

// remind sends an in-app fees reminder to the family of each learner in arrears.
func (h *Handler) remind(w http.ResponseWriter, r *http.Request) {
	v, ok := h.viewer(w, r)
	if !ok {
		return
	}
	var in struct {
		School int64 `json:"school"`
	}
	if err := httpx.DecodeJSON(r, &in); err != nil || in.School <= 0 {
		badRequest(w, "Choose a school.")
		return
	}
	if !v.can(in.School, finaccess.Create) {
		forbidden(w, "Only the school's finance staff send fee reminders.")
		return
	}
	sent, err := h.store.RemindArrears(r.Context(), in.School)
	if err != nil {
		serverError(w, "remind arrears", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, sent)
}

// ---- statements and reports -------------------------------------------------------------------

func (h *Handler) statement(w http.ResponseWriter, r *http.Request) {
	v, ok := h.viewer(w, r)
	if !ok {
		return
	}
	student := pathID(r)
	school, err := strconv.ParseInt(r.URL.Query().Get("school"), 10, 64)
	if err != nil || school <= 0 {
		badRequest(w, "Choose a school (?school=).")
		return
	}
	if !v.sees(school, student) {
		notFound(w)
		return
	}
	st, err := h.store.Statement(r.Context(), school, student)
	if err != nil {
		serverError(w, "statement", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, st)
}

func (h *Handler) summary(w http.ResponseWriter, r *http.Request) {
	v, ok := h.viewer(w, r)
	if !ok {
		return
	}
	school, ok := h.schoolParam(w, r, v)
	if !ok {
		return
	}
	currency := strings.ToUpper(r.URL.Query().Get("currency"))
	if !currencyCode.MatchString(currency) {
		currency = ""
	}
	var term *int64
	if raw := r.URL.Query().Get("term"); raw != "" {
		id, err := strconv.ParseInt(raw, 10, 64)
		if err != nil || id <= 0 {
			badRequest(w, "Choose a term (?term=).")
			return
		}
		term = &id
	}
	sum, err := h.store.Summary(r.Context(), school, term, currency)
	if errors.Is(err, errNoFeesTerm) {
		badRequest(w, "That term isn't this school's.")
		return
	}
	if err != nil {
		serverError(w, "summary", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, sum)
}

// broughtForward answers a term's Fees & Finance figures from before the school's records (?school=&term=); the page
// adds them to what the records count.
func (h *Handler) broughtForward(w http.ResponseWriter, r *http.Request) {
	v, ok := h.viewer(w, r)
	if !ok {
		return
	}
	school, ok := h.schoolParam(w, r, v)
	if !ok {
		return
	}
	term, err := strconv.ParseInt(r.URL.Query().Get("term"), 10, 64)
	if err != nil || term <= 0 {
		badRequest(w, "Choose a term (?term=).")
		return
	}
	figures, err := h.store.BroughtForward(r.Context(), school, term)
	if errors.Is(err, errNoFeesTerm) {
		badRequest(w, "That term isn't this school's.")
		return
	}
	if err != nil {
		serverError(w, "brought-forward figures", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"school": school, "term": term, "figures": figures})
}

// export writes the school's journal as CSV for QuickBooks or Xero.
func (h *Handler) export(w http.ResponseWriter, r *http.Request) {
	v, ok := h.viewer(w, r)
	if !ok {
		return
	}
	school, ok := h.schoolParam(w, r, v)
	if !ok {
		return
	}
	if !v.can(school, finaccess.Export) {
		forbidden(w, "Only the school's finance staff allowed to export reports download them.")
		return
	}
	rows, err := h.store.Export(r.Context(), school)
	if err != nil {
		serverError(w, "export", err)
		return
	}
	w.Header().Set("Content-Type", "text/csv; charset=utf-8")
	w.Header().Set("Content-Disposition", `attachment; filename="maple-ledger.csv"`)
	out := csv.NewWriter(w)
	_ = out.Write([]string{"journal", "date", "kind", "reference", "memo", "account_code", "account_name", "student", "currency", "debit", "credit"})
	for _, row := range rows {
		_ = out.Write([]string{
			strconv.FormatInt(row.JournalID, 10), row.CreatedAt.Time.Format(time.DateOnly), row.Kind, row.Reference, row.Memo,
			row.AccountCode, row.AccountName, row.StudentName, row.Currency,
			strconv.FormatInt(row.DebitMinor, 10), strconv.FormatInt(row.CreditMinor, 10),
		})
	}
	out.Flush()
}

// ---- helpers ------------------------------------------------------------------------------------

func writeAll(w http.ResponseWriter, results any, n int) {
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"count": n, "next": nil, "previous": nil, "results": results})
}

func pathID(r *http.Request) int64 {
	n, _ := strconv.ParseInt(chi.URLParam(r, "id"), 10, 64)
	return n
}

func queryID(s string) *int64 {
	n, err := strconv.ParseInt(s, 10, 64)
	if err != nil || n <= 0 {
		return nil
	}
	return &n
}

// possibleDuplicate answers 409 for a payment held for confirmation, naming the earlier receipt and
// when it was entered, so the app can ask "Record it again?" and resend with confirm_duplicate.
func possibleDuplicate(w http.ResponseWriter, dup *DuplicateError, amount string) {
	httpx.WriteJSON(w, http.StatusConflict, map[string]any{
		"code":           "possible_duplicate",
		"detail":         amount + " was recorded for this invoice at " + dup.RecordedAt.In(schoolZone).Format("15:04") + " (" + dup.Receipt + "). Send it again with confirm_duplicate to record a second payment.",
		"receipt_number": dup.Receipt,
		"recorded_at":    dup.RecordedAt,
	})
}

func badRequest(w http.ResponseWriter, msg string) {
	httpx.WriteError(w, http.StatusBadRequest, "invalid", msg)
}

func forbidden(w http.ResponseWriter, msg string) {
	httpx.WriteError(w, http.StatusForbidden, "forbidden", msg)
}

func notFound(w http.ResponseWriter) {
	httpx.WriteError(w, http.StatusNotFound, "not_found", "Not found.")
}

// audit adds what a member of staff just did to the school's finance audit trail. The change itself is already kept,
// so a trail that can't be written is logged rather than undoing it.
func (h *Handler) audit(school, user int64, action, object string, id int64, ref string, before, after any) {
	e := finaudit.Event{School: school, Actor: pgtype.Int8{Int64: user, Valid: user > 0}, Action: action, Object: object, ObjectID: id, Reference: ref, Before: before, After: after}
	if err := h.store.Audit(context.Background(), e); err != nil {
		slog.Error("finance: audit trail", "school", school, "action", action, "err", err)
	}
}

func serverError(w http.ResponseWriter, action string, err error) {
	if ledgerlock.Closed(err) {
		httpx.WriteError(w, http.StatusConflict, ledgerlock.Code, ledgerlock.Detail)
		return
	}
	slog.Error("finance: "+action, "err", err)
	httpx.WriteError(w, http.StatusInternalServerError, "server_error", "Something went wrong. Please try again.")
}
