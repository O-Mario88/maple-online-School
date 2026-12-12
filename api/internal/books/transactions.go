package books

import (
	"context"
	"fmt"
	"net/http"
	"slices"
	"strconv"
	"strings"
	"time"

	"github.com/jackc/pgx/v5/pgtype"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

// Maple Command › Finance › Payment Transactions Centre (mobile/src/features/command/finance/TransactionsViews.tsx):
// Maple's own payments (subscriptions, learner plans, subject purchases, money received outside the gateways)
// beside every school's fee payments in UGX. Its figures cover the 31 days to today, compared with the 31 before;
// what Maple counted before its records is brought forward ('all' period): the window's figures, the previous
// window's ("previous:value"), each provider's value ("provider:<slug>") and the chart's points ("chart:NN:value",
// NN days before today), each of which sums the days since the point before it.

const (
	transactionsPath      = "/api/v1/command/transactions/"
	transactionsPage      = "transactions"
	transactionWindowDays = 31
	transactionsShown     = 100
	chartMeasure          = "chart:"
	providerMeasure       = "provider:"
	previousMeasure       = "previous:"
	// OtherProviders is the chart's last slice: every provider without its own.
	OtherProviders = "Others"
	// chartLabelEvery labels every seventh day of a chart drawn from the records alone.
	chartLabelEvery = 7
	sourceSchool    = "school"
)

// feeProvider is how the page names a school fee's payment method.
var feeProvider = map[string]string{"mtn_momo": "Mobile Money", "airtel_money": "Airtel Money", "card": "Card", "cash": "Cash", "bank": "Bank Transfer"}

// TransactionsBefore is the previous window's figures, for the page's comparisons.
type TransactionsBefore struct {
	ValueUGX   int64 `json:"value_ugx"`
	Count      int64 `json:"count"`
	Successful int64 `json:"successful"`
}

// TransactionFigures counts the window's payments the way the page does: value is every payment that didn't fail.
type TransactionFigures struct {
	ValueUGX      int64              `json:"value_ugx"`
	Count         int64              `json:"count"`
	Successful    int64              `json:"successful"`
	Pending       int64              `json:"pending"`
	Failed        int64              `json:"failed"`
	Refunded      int64              `json:"refunded"`
	RefundedUGX   int64              `json:"refunded_ugx"`
	Chargebacks   int64              `json:"chargebacks"`
	ChargebackUGX int64              `json:"chargeback_ugx"`
	Previous      TransactionsBefore `json:"previous"`
}

// VolumePoint is one point of the chart: the value and count of the days since the point before it.
type VolumePoint struct {
	Day      string `json:"day"`
	Label    bool   `json:"label"`
	ValueUGX int64  `json:"value_ugx"`
	Count    int64  `json:"count"`
}

// ProviderValue is what one provider took in the window, failed payments aside.
type ProviderValue struct {
	Provider string `json:"provider"`
	ValueUGX int64  `json:"value_ugx"`
}

// Transaction is one payment on the page. Key is unique across both sources; ID is the source's own.
type Transaction struct {
	Key            string    `json:"key"`
	ID             int64     `json:"id"`
	Source         string    `json:"source"`
	Reference      string    `json:"reference"`
	At             time.Time `json:"at"`
	Customer       string    `json:"customer"`
	CustomerKind   string    `json:"customer_kind"`
	CustomerRef    string    `json:"customer_ref"`
	PhotoURL       string    `json:"photo_url"`
	Type           string    `json:"type"`
	Provider       string    `json:"provider"`
	AmountUGX      int64     `json:"amount_ugx"`
	RefundedUGX    int64     `json:"refunded_ugx"`
	Status         string    `json:"status"`
	Settled        bool      `json:"settled"`
	HasEmail       bool      `json:"has_email"`
	ThroughGateway bool      `json:"through_gateway"`
	// PendingRefund is a refund one admin asked for, waiting for a second (phase 27f).
	PendingRefund *PendingRefund `json:"pending_refund"`
}

// TransactionsMRR is the subscriptions' recurring revenue, for the page's insight.
type TransactionsMRR struct {
	MRRUGX       int64 `json:"mrr_ugx"`
	LastMonthUGX int64 `json:"last_month_ugx"`
}

type TransactionsPage struct {
	AsOf         string             `json:"as_of"`
	From         string             `json:"from"`
	Figures      TransactionFigures `json:"figures"`
	Volume       []VolumePoint      `json:"volume"`
	ByProvider   []ProviderValue    `json:"by_provider"`
	MRR          TransactionsMRR    `json:"mrr"`
	Transactions []Transaction      `json:"transactions"`
}

// shortName writes a person the way the page does: Grace Akello is Grace A.
func shortName(full string) string {
	parts := strings.Fields(full)
	if len(parts) < 2 {
		return strings.TrimSpace(full)
	}
	last := []rune(parts[len(parts)-1])
	return parts[0] + " " + string(last[0]) + "."
}

// providerSlug is a provider's name in a brought-forward measure: Bank Transfer is bank-transfer.
func providerSlug(name string) string { return strings.ReplaceAll(strings.ToLower(name), " ", "-") }

func providerTitle(slug string) string {
	words := strings.Split(slug, "-")
	for i, w := range words {
		if w != "" {
			words[i] = strings.ToUpper(w[:1]) + w[1:]
		}
	}
	return strings.Join(words, " ")
}

func groupProvider(g dbgen.TransactionGroupsRow) string {
	if g.Source == sourceSchool {
		return feeProvider[g.Provider]
	}
	return g.Provider
}

// tally counts payments the way the page's summary does.
func tally(groups []dbgen.TransactionGroupsRow) TransactionFigures {
	var t TransactionFigures
	for _, g := range groups {
		t.Count += g.N
		t.RefundedUGX += g.Refunded
		if g.Status != "Failed" {
			t.ValueUGX += g.Amount
		}
		switch g.Status {
		case "Successful":
			t.Successful += g.N
		case "Pending":
			t.Pending += g.N
		case "Failed":
			t.Failed += g.N
		case "Refunded":
			t.Refunded += g.N
		case "Chargeback":
			t.Chargebacks += g.N
			t.ChargebackUGX += g.Amount
		}
	}
	return t
}

func withTransactionForward(t TransactionFigures, before TransactionFigures, f forwardOf) TransactionFigures {
	get := func(m string) int64 { return f.get(m, allPeriods) }
	t.ValueUGX += get("value")
	t.Count += get("count")
	t.Successful += get("successful")
	t.Pending += get("pending")
	t.Failed += get("failed")
	t.Refunded += get("refunded")
	t.RefundedUGX += get("refunded_value")
	t.Chargebacks += get("chargebacks")
	t.ChargebackUGX += get("chargeback_value")
	t.Previous = TransactionsBefore{
		ValueUGX: before.ValueUGX + get(previousMeasure+"value"), Count: before.Count + get(previousMeasure+"count"),
		Successful: before.Successful + get(previousMeasure+"successful"),
	}
	return t
}

// chartPoints are the chart's days, as days before today, oldest first, with whether each is labelled: the days
// brought forward, or else every day of the window.
func chartPoints(f forwardOf) ([]int, map[int]bool) {
	labels := map[int]bool{}
	for k, amount := range f {
		rest, ok := strings.CutPrefix(k[0], chartMeasure)
		if !ok || k[1] != allPeriods {
			continue
		}
		day, what, _ := strings.Cut(rest, ":")
		n, err := strconv.Atoi(day)
		if err != nil || n < 0 || n >= transactionWindowDays {
			continue
		}
		labels[n] = labels[n] || (what == "label" && amount > 0)
	}
	if len(labels) == 0 {
		for n := range transactionWindowDays {
			labels[n] = n%chartLabelEvery == 0
		}
	}
	days := make([]int, 0, len(labels))
	for n := range labels {
		days = append(days, n)
	}
	slices.Sort(days)
	slices.Reverse(days)
	return days, labels
}

// volume adds each day's payments to the first point on or after it.
func volume(groups []dbgen.TransactionGroupsRow, f forwardOf, today time.Time) []VolumePoint {
	days, labels := chartPoints(f)
	at := map[int]*VolumePoint{}
	out := make([]VolumePoint, len(days))
	for i, n := range days {
		key := fmt.Sprintf("%s%02d:", chartMeasure, n)
		out[i] = VolumePoint{Day: today.AddDate(0, 0, -n).Format(time.DateOnly), Label: labels[n],
			ValueUGX: f.get(key+"value", allPeriods), Count: f.get(key+"count", allPeriods)}
		at[n] = &out[i]
	}
	for _, g := range groups {
		ago := daysBetween(g.Day.Time, today)
		point := -1
		for _, n := range days {
			if n <= ago {
				point = n
				break
			}
		}
		if point < 0 {
			continue
		}
		at[point].Count += g.N
		if g.Status != "Failed" {
			at[point].ValueUGX += g.Amount
		}
	}
	return out
}

// byProvider is each provider's value, largest first, with Others last.
func byProvider(groups []dbgen.TransactionGroupsRow, f forwardOf) []ProviderValue {
	value, name := map[string]int64{}, map[string]string{}
	for k, amount := range f {
		if slug, ok := strings.CutPrefix(k[0], providerMeasure); ok && k[1] == allPeriods {
			value[slug] += amount
		}
	}
	for _, g := range groups {
		p := groupProvider(g)
		if g.Status == "Failed" || p == "" {
			continue
		}
		value[providerSlug(p)] += g.Amount
		name[providerSlug(p)] = p
	}
	out := make([]ProviderValue, 0, len(value))
	for slug, v := range value {
		out = append(out, ProviderValue{Provider: nonEmpty(name[slug], providerTitle(slug)), ValueUGX: v})
	}
	slices.SortFunc(out, func(a, b ProviderValue) int {
		if (a.Provider == OtherProviders) != (b.Provider == OtherProviders) {
			if a.Provider == OtherProviders {
				return 1
			}
			return -1
		}
		if a.ValueUGX != b.ValueUGX {
			if a.ValueUGX > b.ValueUGX {
				return -1
			}
			return 1
		}
		return strings.Compare(a.Provider, b.Provider)
	})
	return out
}

func transactionOf(x dbgen.TransactionListRow) Transaction {
	t := Transaction{
		Key: x.Source + "-" + strconv.FormatInt(x.ID, 10), ID: x.ID, Source: x.Source, Reference: x.Reference, At: x.At.Time,
		Customer: x.Customer, CustomerKind: x.CustomerKind, CustomerRef: x.CustomerRef, PhotoURL: photo(x.PhotoKey),
		Type: x.Type, Provider: x.Provider, AmountUGX: x.AmountUgx, RefundedUGX: x.RefundedUgx, Status: x.Status,
		Settled: x.Settled, HasEmail: x.HasEmail, ThroughGateway: x.ThroughGateway,
	}
	if x.Source == sourceSchool {
		t.Key = "fee-" + strconv.FormatInt(x.ID, 10)
		t.Customer = shortName(x.Customer)
		if x.CustomerKind == "Parent" {
			t.Customer = "Parent – " + t.Customer
		}
		t.Provider = feeProvider[x.Provider]
	}
	return t
}

func mapleTransaction(m dbgen.MaplePayment) Transaction {
	return transactionOf(dbgen.TransactionListRow{
		Source: "maple", ID: m.ID, Reference: m.Reference, At: m.At, Customer: m.Customer, CustomerKind: m.CustomerKind,
		CustomerRef: m.CustomerRef, PhotoKey: m.PhotoKey, Type: m.Type, Provider: m.Provider, AmountUgx: m.AmountUgx,
		RefundedUgx: m.RefundedUgx, Status: m.Status, Settled: m.Settled, HasEmail: m.Email != "", ThroughGateway: m.Gateway != "",
	})
}

// eatMidnight is the start of a day in East Africa Time.
func eatMidnight(day time.Time) pgtype.Timestamptz {
	return pgtype.Timestamptz{Time: time.Date(day.Year(), day.Month(), day.Day(), 0, 0, 0, 0, eat), Valid: true}
}

func transactionsOn(ctx context.Context, q *dbgen.Queries, f, subs forwardOf, today time.Time) (TransactionsPage, error) {
	from := today.AddDate(0, 0, 1-transactionWindowDays)
	window, err := q.TransactionGroups(ctx, dbgen.TransactionGroupsParams{Since: eatMidnight(from), Until: eatMidnight(today.AddDate(0, 0, 1))})
	if err != nil {
		return TransactionsPage{}, err
	}
	before, err := q.TransactionGroups(ctx, dbgen.TransactionGroupsParams{Since: eatMidnight(from.AddDate(0, 0, -transactionWindowDays)), Until: eatMidnight(from)})
	if err != nil {
		return TransactionsPage{}, err
	}
	rows, err := q.TransactionList(ctx, transactionsShown)
	if err != nil {
		return TransactionsPage{}, err
	}
	s, err := subscriptionsOn(ctx, q, subs, today)
	if err != nil {
		return TransactionsPage{}, err
	}
	page := TransactionsPage{
		AsOf: today.Format(time.DateOnly), From: from.Format(time.DateOnly), Figures: withTransactionForward(tally(window), tally(before), f),
		Volume: volume(window, f, today), ByProvider: byProvider(window, f),
		MRR:          TransactionsMRR{MRRUGX: s.Figures.MRRUGX, LastMonthUGX: s.Figures.LastMonth.MRRUGX},
		Transactions: make([]Transaction, 0, len(rows)),
	}
	for _, x := range rows {
		page.Transactions = append(page.Transactions, transactionOf(x))
	}
	return page, nil
}

// RecordedTransactions is the page as the records alone make it on a day, with nothing brought forward: the design
// seeder brings forward the rest of each sample figure.
func RecordedTransactions(ctx context.Context, db dbgen.DBTX, today time.Time) (TransactionsPage, error) {
	return transactionsOn(ctx, dbgen.New(db), forwardOf{}, forwardOf{}, today)
}

func (h *Handler) transactions(w http.ResponseWriter, r *http.Request) {
	q := dbgen.New(h.pool)
	rows, err := q.MapleBroughtForward(r.Context(), transactionsPage)
	if err != nil {
		fail(w, "transactions forward", err)
		return
	}
	subs, err := q.MapleBroughtForward(r.Context(), subscriptionsPage)
	if err != nil {
		fail(w, "subscriptions forward", err)
		return
	}
	page, err := transactionsOn(r.Context(), q, forwardFrom(rows), forwardFrom(subs), h.today())
	if err != nil {
		fail(w, "transactions", err)
		return
	}
	if err := withPendingRefunds(r.Context(), h.pool, page.Transactions); err != nil {
		fail(w, "transactions' pending refunds", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, page)
}
