// Package books keeps Maple's own books for Maple Command › Finance: what Maple itself spends and owes,
// never a school's money. Only platform admins read or change them, and nothing here is cached.
package books

import (
	"context"
	"errors"
	"log/slog"
	"net/http"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/O-Mario88/maple-online-School/api/internal/finance"
	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
	"github.com/O-Mario88/maple-online-School/api/internal/signup"
)

const (
	adminRole    = "admin"
	expensesPath = "/api/v1/command/expenses/"
)

// eat is East Africa Time, the day Maple's books are kept in.
var eat = time.FixedZone("EAT", 3*60*60)

type Handler struct {
	pool        *pgxpool.Pool
	requireUser func(http.Handler) http.Handler
	now         func() time.Time
	// providers collect payments made from Maple's payment links, by method (mtn_momo, airtel_money, card).
	providers map[string]finance.Provider
	// mail sends invoice reminders; appURL is where the app is served, for the links in them.
	mail   signup.Mailer
	appURL string
}

// Option sets up an optional part of the handler.
type Option func(*Handler)

// WithPayments lets payers pay Maple's invoices from a payment link through these providers.
func WithPayments(providers map[string]finance.Provider) Option {
	return func(h *Handler) { h.providers = providers }
}

// WithMailer emails invoice reminders, with links into the app at appURL.
func WithMailer(m signup.Mailer, appURL string) Option {
	return func(h *Handler) { h.mail, h.appURL = m, strings.TrimSuffix(appURL, "/") }
}

func NewHandler(pool *pgxpool.Pool, requireUser func(http.Handler) http.Handler, opts ...Option) *Handler {
	h := &Handler{pool: pool, requireUser: requireUser, now: time.Now, providers: map[string]finance.Provider{}}
	for _, o := range opts {
		o(h)
	}
	return h
}

func (h *Handler) Mount(r chi.Router) {
	h.mountInvoiceLinks(r)
	r.Group(func(r chi.Router) {
		r.Use(h.requireUser, noStore, adminsOnly)
		r.Get(expensesPath, h.expenses)
		r.Post(expensesPath, h.record)
		r.Post(expensesPath+"{ref}/approve/", h.approve)
		r.Post(expensesPath+"{ref}/pay/", h.pay)
		r.Post(expensesPath+"{ref}/reject/", h.reject)
		r.Get(payrollPath, h.payroll)
		r.Post(payrollPath+"staff/{ref}/salary/", h.salary)
		r.Post(payrollPath+"runs/", h.newRun)
		r.Post(payrollPath+"runs/{period}/submit/", h.submitRun)
		r.Post(payrollPath+"runs/{period}/approve/", h.approveRun)
		r.Post(payrollPath+"runs/{period}/pay/", h.payRun)
		r.Post(payrollPath+"statutory/", h.statutory)
		r.Post(payrollPath+"access/", h.access)
		r.Post(payrollPath+"staff/{ref}/payslip/", h.sendPayslip)
		r.Get(invoicesPath, h.invoices)
		r.Post(invoicesPath, h.raise)
		r.Post(invoicesPath+"{number}/issue/", h.issueInvoice)
		r.Post(invoicesPath+"{number}/payments/", h.payInvoice)
		r.Post(invoicesPath+"{number}/credits/", h.creditInvoice)
		r.Post(invoicesPath+"{number}/remind/", h.remindInvoice)
		r.Post(invoicesPath+"{number}/link/", h.linkInvoice)
		r.Get(invoicesPath+"{number}/pdf/", h.invoicePDF)
		r.Get(contractsPath, h.contracts)
		r.Post(contractsPath, h.draftContract)
		r.Post(contractsPath+"notices/", h.renewalNotices)
		r.Post(contractsPath+"manager/", h.takeOnContracts)
		r.Get(contractsPath+"pdf/", h.contractsPDF)
		r.Post(contractsPath+"{number}/advance/", h.advanceContract)
		r.Post(contractsPath+"{number}/renew/", h.renewContract)
		r.Post(contractsPath+"{number}/discount/", h.discountContract)
		r.Post(contractsPath+"{number}/end/", h.endContract)
		r.Get(subscriptionsPath, h.subscriptions)
		r.Post(subscriptionsPath, h.createSubscription)
		r.Post(subscriptionsPath+"plans/", h.createPlan)
		r.Post(subscriptionsPath+"reminders/", h.subscriptionReminders)
		r.Post(subscriptionsPath+"retries/", h.retrySubscriptions)
		r.Post(subscriptionsPath+"{id}/plan/", h.changePlan)
		r.Post(subscriptionsPath+"{id}/cancel/", h.cancelSubscription)
		r.Post(subscriptionsPath+"{id}/renew/", h.renewSubscription)
		r.Post(subscriptionsPath+"{id}/retry/", h.retrySubscription)
		r.Get(transactionsPath, h.transactions)
		r.Post(transactionsPath, h.recordPayment)
		r.Post(transactionsPath+"{id}/refund/", h.refundPayment)
		r.Post(transactionsPath+"{id}/retry/", h.retryTransaction)
		r.Post(transactionsPath+"{id}/receipt/", h.emailReceipt)
		r.Get(teacherPayablesPath, h.teacherPayables)
		r.Post(teacherPayablesPath+"payouts/", h.payTeacherBatch)
		r.Post(teacherPayablesPath+"{id}/earnings/", h.recordTeacherEarning)
		r.Post(teacherPayablesPath+"{id}/adjustments/", h.adjustTeacherEarnings)
		r.Post(teacherPayablesPath+"{id}/payouts/", h.payTeacher)
		r.Post(teacherPayablesPath+"{id}/disputes/", h.openTeacherDispute)
		r.Post(teacherPayablesPath+"{id}/disputes/resolve/", h.resolveTeacherDispute)
		r.Post(teacherPayablesPath+"{id}/hold/clear/", h.clearTeacherHold)
		r.Get(receivablesPath, h.receivables)
		r.Post(receivablesPath+"{number}/payments/", h.recordReceivablePayment)
		r.Post(receivablesPath+"{number}/commitments/", h.promiseReceivable)
		r.Post(receivablesPath+"{number}/reminders/", h.remindReceivable)
		r.Post(receivablesPath+"{number}/followups/", h.followupReceivable)
		r.Get(recognitionPath, h.recognition)
		r.Post(recognitionPath+"{code}/cancel/", h.cancelRecognitionItem)
		r.Post(recognitionPath+"{code}/deliver/", h.deliverRecognitionItem)
		r.Put(recognitionPath+"rules/", h.updateRecognitionRules)
		r.Get(accountingPath, h.accounting)
		r.Post(accountingPath+"journals/", h.createJournal)
		r.Post(accountingPath+"journals/{no}/post/", h.postJournal)
		r.Post(accountingPath+"journals/{no}/reverse/", h.reverseJournal)
		r.Post(accountingPath+"bank-reconciliation/book/", h.bookBankItems)
		r.Post(accountingPath+"periods/{name}/request-close/", h.requestPeriodClose)
		r.Post(accountingPath+"periods/{name}/approve-close/", h.approvePeriodClose)
		r.Get(reportsPath, h.reports)
		r.Post(reportsPath, h.generateFinancialReport)
		r.Get(profitabilityPath, h.profitability)
		r.Get(forecastPath, h.forecast)
		r.Put(forecastPath+"custom-scenario/", h.updateForecastCustomScenario)
		r.Put(forecastPath+"assumptions/", h.updateForecastAssumptions)
		r.Post(forecastPath+"runs/", h.runForecast)
		r.Get(revenuePath, h.revenue)
		r.Post(revenuePath+"batches/{id}/reconcile/", h.reconcileRevenueBatch)
		r.Post(revenuePath+"reconcile-latest/", h.reconcileLatestRevenueBatch)
		r.Get(taxPath, h.tax)
		r.Post(taxPath+"transactions/{id}/efris/", h.resendTaxEfris)
		r.Post(taxPath+"filings/{id}/file/", h.fileTaxReturn)
		r.Post(taxPath+"efris/sync/", h.syncTaxEfris)
		r.Get(settlementsPath, h.settlements)
		r.Post(settlementsPath+"batches/{id}/match/", h.matchSettlementBatch)
		r.Post(settlementsPath+"batches/{id}/resolve/", h.resolveSettlementBatch)
		r.Post(settlementsPath+"batches/{id}/escalate/", h.escalateSettlementBatch)
		r.Post(settlementsPath+"sync/", h.syncSettlements)
		r.Get(integrationsPath, h.integrations)
		r.Post(integrationsPath, h.createIntegration)
		r.Post(integrationsPath+"sync/", h.syncIntegrations)
		r.Post(integrationsPath+"{id}/status/", h.updateIntegrationStatus)
		r.Post(integrationsPath+"{id}/rotate/", h.rotateIntegrationCredential)
		r.Post(integrationsPath+"exceptions/{id}/action/", h.actOnIntegrationException)
		r.Put(integrationsPath+"schedule/", h.updateIntegrationSchedule)
		r.Post(integrationsPath+"health/", h.integrationHealthCheck)
		r.Post(teacherPayablesPath+"{id}/reserve/release/", h.releaseTeacherReserve)
		r.Get(payoutsPath, h.payouts)
		r.Post(payoutsPath+"approve/", h.approvePayouts)
		r.Post(payoutsPath+"disburse/", h.scheduleDisbursement)
		r.Post(payoutsPath+"retries/{txn}/", h.retryTransfer)
		r.Post(payoutsPath+"disputes/{ref}/advance/", h.advanceDispute)
		r.Post(payoutsPath+"{ref}/approve/", h.approvePayout)
		r.Post(payoutsPath+"{ref}/hold/", h.holdPayout)
		r.Post(payoutsPath+"{ref}/reject/", h.rejectPayout)
	})
}

func noStore(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "no-store")
		next.ServeHTTP(w, r)
	})
}

func adminsOnly(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if identity.UserFrom(r.Context()).Role != adminRole {
			httpx.WriteError(w, http.StatusForbidden, "forbidden", "Only Maple's admins keep Maple's books.")
			return
		}
		next.ServeHTTP(w, r)
	})
}

// today is the date in East Africa Time.
func (h *Handler) today() time.Time {
	y, m, d := h.now().In(eat).Date()
	return time.Date(y, m, d, 0, 0, 0, 0, time.UTC)
}

// inTx runs fn in one transaction with the queries bound to it.
func (h *Handler) inTx(ctx context.Context, fn func(q *dbgen.Queries) error) error {
	return pgx.BeginFunc(ctx, h.pool, func(tx pgx.Tx) error { return fn(dbgen.New(tx)) })
}

// refused is a rule the request broke; it answers with its own status and code.
type refused struct {
	status int
	code   string
	detail string
}

func (e refused) Error() string { return e.detail }

func fail(w http.ResponseWriter, what string, err error) {
	var no refused
	if errors.As(err, &no) {
		httpx.WriteError(w, no.status, no.code, no.detail)
		return
	}
	slog.Error("books: "+what, "err", err)
	httpx.WriteError(w, http.StatusInternalServerError, "server_error", "Something went wrong. Please try again.")
}
