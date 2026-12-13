// Package schoolbooks keeps a school's own books (playbook 11A Tier 2): its chart of accounts and the journal entries
// its bursar writes by hand, on the same immutable ledger the fees post to. Only the school's finance staff read or
// change them, each as far as their finance rights allow (internal/finaccess). Each balance is the account's opening, brought forward from before Maple kept
// the books, plus everything posted.
package schoolbooks

import (
	"log/slog"
	"net/http"
	"strconv"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/O-Mario88/maple-online-School/api/internal/finaccess"
	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/media"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/ledgerlock"
	"github.com/O-Mario88/maple-online-School/api/internal/signup"
)

const prefix = "/api/v1/schools/{school}/books/"

// Handler serves a school's books.
type Handler struct {
	pool        *pgxpool.Pool
	q           *dbgen.Queries
	requireUser func(http.Handler) http.Handler
	// blobs keeps the files attached to journal entries.
	blobs media.Blobs
	// mail sends the school's tax alerts; appURL is where the app is served, for their links.
	mail   signup.Mailer
	appURL string
}

func NewHandler(pool *pgxpool.Pool, requireUser func(http.Handler) http.Handler, blobs media.Blobs) *Handler {
	return &Handler{pool: pool, q: dbgen.New(pool), requireUser: requireUser, blobs: blobs}
}

func (h *Handler) Mount(r chi.Router) {
	r.Group(func(r chi.Router) {
		r.Use(h.requireUser)
		r.Get(prefix+"accounts/", h.chart)
		r.Get(prefix+"tax-profile/", h.getTaxProfile)
		r.Put(prefix+"tax-profile/", h.putTaxProfile)
		r.Post(prefix+"tax-profile/verify/", h.verifyTaxProfile)
		r.Get(prefix+"payroll/preview/", h.payrollPreview)
		r.Get(prefix+"payroll/employees/", h.employees)
		r.Post(prefix+"payroll/employees/", h.addEmployee)
		r.Patch(prefix+"payroll/employees/{id}/", h.editEmployee)
		r.Get(prefix+"payroll/runs/", h.payrollRuns)
		r.Post(prefix+"payroll/runs/", h.preparePayroll)
		r.Get(prefix+"payroll/runs/{id}/", h.payrollRun)
		r.Post(prefix+"payroll/runs/{id}/approve/", h.approvePayroll)
		r.Get(prefix+"payroll/runs/{id}/disbursement.csv", h.disbursement)
		r.Post(prefix+"payroll/runs/{id}/remittance/", h.remitPayroll)
		r.Get(prefix+"payroll/runs/{id}/paye-return.csv", h.payeReturn)
		r.Get(prefix+"payroll/runs/{id}/nssf-schedule.csv", h.nssfSchedule)
		r.Get(prefix+"payroll/runs/{id}/payslips.pdf", h.payslips)
		r.Get(prefix+"payroll/audit/", h.payrollAudit)
		r.Put(prefix+"tax/treatments/", h.setTaxTreatment)
		r.Put(prefix+"tax/allowances/", h.setAllowances)
		r.Get(prefix+"tax/bridge/", h.taxBridge)
		r.Get(prefix+"tax/year-pack.zip", h.yearPackZip)
		r.Post(prefix+"entries/{id}/files/", h.attach)
		r.Get(prefix+"entries/{id}/files/{file}/", h.attachment)
		r.Post(prefix+"accounts/", h.addAccount)
		r.Post(prefix+"accounts/import/", h.importAccounts)
		r.Get(prefix+"accounts/{id}/trend/", h.trend)
		r.Patch(prefix+"accounts/{id}/", h.editAccount)
		r.Delete(prefix+"accounts/{id}/", h.deleteAccount)
		r.Post(prefix+"groups/", h.addGroup)
		r.Get(prefix+"overview/", h.overview)
		r.Get(prefix+"bills/", h.bills)
		r.Get(prefix+"bank/", h.bankStatements)
		r.Post(prefix+"bank/statements/", h.loadStatement)
		r.Post(prefix+"bank/statements/{id}/reconcile/", h.reconcile)
		r.Get(prefix+"budget/", h.budget)
		r.Get(prefix+"reports/{kind}/", h.financialReport)
		r.Put(prefix+"budget/", h.setBudget)
		r.Post(prefix+"bills/", h.createBill)
		r.Post(prefix+"bills/{id}/approve/", h.approveBill)
		r.Post(prefix+"bills/{id}/pay/", h.payBill)
		r.Get(prefix+"entries/", h.entries)
		r.Post(prefix+"entries/", h.createEntry)
		r.Post(prefix+"entries/import/", h.importEntries)
		r.Get(prefix+"entries/{id}/pdf/", h.entryPDF)
		r.Patch(prefix+"entries/{id}/", h.editEntry)
		r.Post(prefix+"entries/{id}/post/", h.postEntry)
		r.Post(prefix+"entries/{id}/reverse/", h.reverseEntry)
		r.Get(prefix+"audit/", h.auditTrail)
		r.Get(prefix+"settings/", h.settings)
		r.Put(prefix+"settings/", h.setSettings)
		r.Post(prefix+"entries/{id}/approve/", h.approveEntry)
		r.Post(prefix+"entries/{id}/reject/", h.rejectEntry)
		r.Get(prefix+"access/me/", h.myAccess)
		r.Get(prefix+"access/", h.access)
		r.Put(prefix+"access/staff/{user}/", h.setStaff)
		r.Get(prefix+"periods/", h.periods)
		r.Post(prefix+"periods/", h.createPeriod)
		r.Get(prefix+"periods/{id}/", h.period)
		r.Post(prefix+"periods/{id}/close/", h.closePeriod)
		r.Post(prefix+"periods/{id}/reopen/", h.reopenPeriod)
		r.Get(prefix+"suppliers/", h.suppliers)
		r.Post(prefix+"suppliers/", h.createSupplier)
		r.Get(prefix+"suppliers/{id}/", h.supplier)
		r.Patch(prefix+"suppliers/{id}/", h.editSupplier)
		r.Get(prefix+"suppliers/{id}/statement/", h.supplierStatement)
		r.Get(prefix+"payables/aging/", h.payablesAging)
		r.Get(prefix+"expenses/", h.expenses)
		r.Post(prefix+"expenses/", h.createExpense)
		r.Post(prefix+"expenses/{id}/approve/", h.approveExpense)
		r.Post(prefix+"expenses/{id}/reject/", h.rejectExpense)
		r.Post(prefix+"expenses/{id}/post/", h.postExpense)
		r.Post(prefix+"expenses/{id}/repeat/", h.repeatExpense)
		r.Post(prefix+"expenses/{id}/receipt/", h.attachReceipt)
		r.Get(prefix+"expenses/{id}/receipt/", h.receipt)
		r.Get(prefix+"authorizations/", h.authorizations)
		r.Post(prefix+"authorizations/", h.authorize)
		r.Get(prefix+"income/", h.income)
		r.Post(prefix+"income/", h.recordIncome)
	})
}

// refusals say who may do each thing, once a person can see the books but not do it.
var refusals = map[finaccess.Right]string{
	finaccess.Create:    "Only the Bursar records transactions.",
	finaccess.Edit:      "Only the Bursar edits drafts and budgets.",
	finaccess.Approve:   "Only the Director or Head Teacher authorizes.",
	finaccess.Post:      "Only the Bursar posts to the ledger.",
	finaccess.Refund:    "Only the Bursar processes refunds.",
	finaccess.Reconcile: "Only the Bursar reconciles accounts.",
	finaccess.Close:     "Only the Bursar closes and reopens periods.",
	finaccess.Payroll:   "Only the Bursar runs payroll.",
	finaccess.Export:    "Only the Director, Head Teacher or Bursar exports the books.",
	finaccess.Policies:  "Only the Director or Head Teacher decides who keeps the books.",
}

// finance answers the school in the path when the signed-in person may see its books and do this; otherwise it
// writes the refusal.
func (h *Handler) finance(w http.ResponseWriter, r *http.Request, right finaccess.Right) (int64, bool) {
	school, err := strconv.ParseInt(chi.URLParam(r, "school"), 10, 64)
	if err != nil || school <= 0 {
		httpx.WriteError(w, http.StatusNotFound, "not_found", "Not found.")
		return 0, false
	}
	a, err := finaccess.Load(r.Context(), h.q, school, identity.UserFrom(r.Context()).ID)
	if err != nil {
		serverError(w, "finance access", err)
		return 0, false
	}
	if !a.Can(finaccess.View) || !a.Can(right) {
		// Every refused attempt is kept on the school's audit trail (spec §21).
		h.record(r, school, "access_denied", "right", 0, string(right), nil, map[string]any{"method": r.Method, "path": r.URL.Path})
		detail := refusals[right]
		if !a.Can(finaccess.View) {
			detail = "Only the school's Director, Head Teacher and Bursar see its books."
		}
		httpx.WriteError(w, http.StatusForbidden, "permission_denied", detail)
		return 0, false
	}
	return school, true
}

func pathID(r *http.Request) (int64, bool) {
	id, err := strconv.ParseInt(chi.URLParam(r, "id"), 10, 64)
	return id, err == nil && id > 0
}

func serverError(w http.ResponseWriter, action string, err error) {
	if ledgerlock.Closed(err) {
		httpx.WriteError(w, http.StatusConflict, ledgerlock.Code, ledgerlock.Detail)
		return
	}
	slog.Error("school books: "+action, "err", err)
	httpx.WriteError(w, http.StatusInternalServerError, "server_error", "Something went wrong. Please try again.")
}

func badRequest(w http.ResponseWriter, detail string) {
	httpx.WriteError(w, http.StatusBadRequest, "invalid", detail)
}

func conflict(w http.ResponseWriter, detail string) {
	httpx.WriteError(w, http.StatusConflict, "conflict", detail)
}

func actor(r *http.Request) pgtype.Int8 {
	return pgtype.Int8{Int64: identity.UserFrom(r.Context()).ID, Valid: true}
}

// balance is an account's balance on its normal side: assets and expenses grow with debits, the rest with credits.
func balance(kind string, opening, debit, credit int64) int64 {
	if kind == "asset" || kind == "expense" {
		return opening + debit - credit
	}
	return opening + credit - debit
}
