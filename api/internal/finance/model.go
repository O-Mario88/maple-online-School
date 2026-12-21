// Package finance is school finance, Tier 1 (playbook section 11A): fee
// items, invoices, payments (cash, bank, mobile money, card) and receipts,
// all posted to an immutable double-entry ledger.
package finance

import (
	"errors"
	"github.com/O-Mario88/maple-online-School/api/internal/finaccess"
	"regexp"
	"slices"
	"time"
)

var (
	ErrNotFound        = errors.New("not found")
	ErrHasPayments     = errors.New("invoice has payments")
	ErrMismatch        = errors.New("confirmation doesn't match the payment")
	ErrExceedsBalance  = errors.New("amount exceeds the invoice balance")
	ErrAlreadyReversed = errors.New("payment already reversed")
	ErrCannotReverse   = errors.New("only settled payments can be reversed")
)

// Ledger account roles: Maple posts to whichever of the school's accounts holds each (see EnsureSchoolAccounts).
const (
	acctCash       = "cash"
	acctBank       = "bank"
	acctMobile     = "mobile"
	acctCard       = "card"
	acctReceivable = "receivable"
	acctFeeIncome  = "fee_income"
	acctBursary    = "bursary"
)

const (
	defaultCurrency = "UGX"
	maxName         = 200
	maxAmountMinor  = 1_000_000_000_000 // a trillion minor units is far beyond any school fee
	statusPending   = "pending"
	statusSucceeded = "successful"
	statusFailed    = "failed"
	statusReversed  = "reversed"
)

var (
	staffMethods = []string{"cash", "bank", "mtn_momo", "airtel_money"}
	// mobileMethods recorded by the bursar carry the transaction's reference.
	mobileMethods   = []string{"mtn_momo", "airtel_money"}
	maxReferenceLen = 60
	providerMethods = []string{"mtn_momo", "airtel_money", "card"}
	currencyCode    = regexp.MustCompile(`^[A-Z]{3}$`)
	phoneNumber     = regexp.MustCompile(`^\+?[0-9]{9,15}$`)
)

// accountFor is where money received by a method lands.
func accountFor(method string) string {
	switch method {
	case "cash":
		return acctCash
	case "bank":
		return acctBank
	case "card":
		return acctCard
	}
	return acctMobile
}

type FeeItem struct {
	ID          int64  `json:"id"`
	School      int64  `json:"school"`
	Name        string `json:"name"`
	AmountMinor int64  `json:"amount_minor"`
	Currency    string `json:"currency"`
	Term        *int64 `json:"term"`
	ClassLevel  *int64 `json:"class_level"`
	// AppliesTo is who pays it: "all" learners, "boarding" or "day" scholars.
	AppliesTo string `json:"applies_to"`
	// GradeGroup, for an item without a class level, is "Primary" or "Secondary" when it is for one of them only.
	GradeGroup *string   `json:"grade_group"`
	CreatedAt  time.Time `json:"created_at"`
}

// The audiences a fee item can apply to, and the groups of classes it can cover.
var (
	feeAudiences  = []string{"all", "boarding", "day"}
	feeGroups     = []string{"Primary", "Secondary"}
	feesPage      = "fees"
	errNoFeesTerm = errors.New("term is not the school's")
)

type Line struct {
	ID          int64  `json:"id"`
	FeeItem     *int64 `json:"fee_item"`
	Description string `json:"description"`
	AmountMinor int64  `json:"amount_minor"`
}

type Invoice struct {
	ID          int64  `json:"id"`
	School      int64  `json:"school"`
	Student     int64  `json:"student"`
	StudentName string `json:"student_name"`
	Term        *int64 `json:"term"`
	Class       *int64 `json:"class"`
	Number      string `json:"number"`
	Currency    string `json:"currency"`
	TotalMinor  int64  `json:"total_minor"`
	PaidMinor   int64  `json:"paid_minor"`
	// CreditedMinor is what bursaries and scholarships have waived.
	CreditedMinor int64      `json:"credited_minor"`
	BalanceMinor  int64      `json:"balance_minor"`
	Status        string     `json:"status"`
	DueDate       *string    `json:"due_date"`
	CreatedAt     time.Time  `json:"created_at"`
	VoidedAt      *time.Time `json:"voided_at"`
	Lines         []Line     `json:"lines"`
}

type Payment struct {
	ID                int64      `json:"id"`
	School            int64      `json:"school"`
	SchoolName        string     `json:"school_name"`
	Student           int64      `json:"student"`
	StudentName       string     `json:"student_name"`
	Invoice           *int64     `json:"invoice"`
	InvoiceNumber     string     `json:"invoice_number"`
	AmountMinor       int64      `json:"amount_minor"`
	Currency          string     `json:"currency"`
	Method            string     `json:"method"`
	Status            string     `json:"status"`
	PayerPhone        string     `json:"payer_phone"`
	Provider          string     `json:"provider"`
	ProviderReference string     `json:"provider_reference"`
	FailureReason     string     `json:"failure_reason"`
	ReceiptNumber     *string    `json:"receipt_number"`
	CreatedAt         time.Time  `json:"created_at"`
	CompletedAt       *time.Time `json:"completed_at"`
}

type StatementLine struct {
	Date         time.Time `json:"date"`
	Kind         string    `json:"kind"`
	Reference    string    `json:"reference"`
	Memo         string    `json:"memo"`
	Currency     string    `json:"currency"`
	DebitMinor   int64     `json:"debit_minor"`
	CreditMinor  int64     `json:"credit_minor"`
	BalanceMinor int64     `json:"balance_minor"`
}

type Statement struct {
	School       int64           `json:"school"`
	Student      int64           `json:"student"`
	BalanceMinor int64           `json:"balance_minor"`
	Lines        []StatementLine `json:"lines"`
}

type Summary struct {
	School int64 `json:"school"`
	// Term is the term they are for; nil when the school has no terms.
	Term             *int64 `json:"term"`
	Currency         string `json:"currency"`
	BilledMinor      int64  `json:"billed_minor"`
	CollectedMinor   int64  `json:"collected_minor"`
	OutstandingMinor int64  `json:"outstanding_minor"`
	PendingPayments  int64  `json:"pending_payments"`
}

// Viewer is the signed-in person: the schools whose fees they run, and the
// learners whose fees they may see (themselves, or a parent's children).
type Viewer struct {
	UserID int64
	// Finance are the schools whose fees the viewer sees; Access says what else they may do at each.
	Finance  []int64
	Access   map[int64]finaccess.Access
	Learners []int64
}

func (v Viewer) runs(school int64) bool { return slices.Contains(v.Finance, school) }

// can reports whether the viewer may do this with the school's money.
func (v Viewer) can(school int64, right finaccess.Right) bool { return v.Access[school].Can(right) }

// sees reports whether the viewer may see a student's fees at a school.
func (v Viewer) sees(school, student int64) bool {
	return v.runs(school) || slices.Contains(v.Learners, student)
}

func validAmount(n int64) bool { return n > 0 && n <= maxAmountMinor }

// Reminders says how many families a reminder run reached, and how many it
// left alone because they were reminded within the last day.
type Reminders struct {
	Reminded int `json:"reminded"`
	Skipped  int `json:"skipped"`
}
