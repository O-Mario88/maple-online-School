package books

import (
	"context"
	"errors"
	"fmt"
	"math"
	"net/http"
	"slices"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

// Contracts: Maple's agreements with schools, in UGX. A contract is drafted, sent for negotiation and signed; a signed
// one can be renewed or ended (always with a reason), and its discount changed (above 15% only with a named approver,
// never above 25%). Its status is worked out, never stored: Draft, Negotiation, Terminated, or for a signed contract
// Active, Renewal Due (90 days or fewer left), Expiring (30 or fewer) or Expired.

const (
	contractsPath    = "/api/v1/command/contracts/"
	renewalDays      = 90
	expiringDays     = 30
	approvalDiscount = 15
	maxDiscount      = 25
	maxYears         = 5
	maxRenewYears    = 3
	maxUplift        = 20
	serviceComm      = 4
	standardComm     = 3
	contractsAYear   = 9999
)

var (
	ContractTypes = []string{"Enterprise", "School Plan", "Content License", "Service"}
	BillingModes  = []string{"Annual", "Termly", "Milestone"}
	// The changes to a contract's terms; a renewal notice or a new account manager isn't one.
	amendments = []string{"renewed", "discount", "ended"}
)

type ContractEvent struct {
	By     string    `json:"by"`
	Kind   string    `json:"kind"`
	Action string    `json:"action"`
	At     time.Time `json:"at"`
}

type Contract struct {
	Number             string          `json:"number"`
	Institution        string          `json:"institution"`
	Reference          string          `json:"reference"`
	Type               string          `json:"type"`
	ValueUGX           int64           `json:"value_ugx"`
	ACVUGX             int64           `json:"acv_ugx"`
	DiscountPct        int16           `json:"discount_pct"`
	DiscountUGX        int64           `json:"discount_ugx"`
	DiscountApprovedBy string          `json:"discount_approved_by"`
	CommissionPct      int16           `json:"commission_pct"`
	CommissionUGX      int64           `json:"commission_ugx"`
	StartsOn           string          `json:"starts_on"`
	EndsOn             string          `json:"ends_on"`
	DaysLeft           int             `json:"days_left"`
	Billing            string          `json:"billing"`
	Stage              string          `json:"stage"`
	Status             string          `json:"status"`
	Milestone          string          `json:"milestone"`
	MilestoneOn        string          `json:"milestone_on"`
	EndReason          string          `json:"end_reason"`
	AccountManager     string          `json:"account_manager"`
	ContactEmail       string          `json:"contact_email"`
	Amended            bool            `json:"amended"`
	Events             []ContractEvent `json:"events"`
}

type TypeCount struct {
	Type  string `json:"type"`
	Count int    `json:"count"`
}

type Lifecycle struct {
	Draft       int `json:"draft"`
	Negotiation int `json:"negotiation"`
	Active      int `json:"active"`
	RenewalDue  int `json:"renewal_due"`
	Expired     int `json:"expired"`
}

type ContractFigures struct {
	Active         int         `json:"active"`
	TCVUGX         int64       `json:"tcv_ugx"`
	ACVUGX         int64       `json:"acv_ugx"`
	DiscountsUGX   int64       `json:"discounts_ugx"`
	CommissionsUGX int64       `json:"commissions_ugx"`
	Lifecycle      Lifecycle   `json:"lifecycle"`
	ByType         []TypeCount `json:"by_type"`
	// This year's revenue, and the figures a year before to compare with.
	RevenueUGX int64        `json:"revenue_ugx"`
	LastYear   ContractYear `json:"last_year"`
}

type ContractsPage struct {
	AsOf      string          `json:"as_of"`
	Contracts []Contract      `json:"contracts"`
	Figures   ContractFigures `json:"figures"`
	Trend     []ContractMonth `json:"trend"`
}

// termMonths counts whole months from the start to the day after the end.
func termMonths(start, end time.Time) int64 {
	after := end.AddDate(0, 0, 1)
	months := int64(after.Year()-start.Year())*12 + int64(after.Month()-start.Month())
	return max(1, months)
}

func percentOf(n int64, pct int16) int64 { return int64(math.Round(float64(n) * float64(pct) / 100)) }

func contractStatus(stage string, daysLeft int) string {
	switch {
	case stage != "Signed":
		return stage
	case daysLeft < 0:
		return "Expired"
	case daysLeft <= expiringDays:
		return "Expiring"
	case daysLeft <= renewalDays:
		return "Renewal Due"
	}
	return "Active"
}

func contractOf(x dbgen.MapleContractsRow, today time.Time) Contract {
	start, end := x.StartsOn.Time, x.EndsOn.Time
	acv := int64(math.Round(float64(x.ValueUgx) * 12 / float64(termMonths(start, end))))
	left := int(end.Sub(today).Hours() / 24)
	c := Contract{
		Number: x.Number, Institution: x.Institution, Reference: x.Reference, Type: x.Type, ValueUGX: x.ValueUgx, ACVUGX: acv,
		DiscountPct: x.DiscountPct, DiscountUGX: percentOf(acv, x.DiscountPct), DiscountApprovedBy: x.DiscountApprovedBy,
		CommissionPct: x.CommissionPct, CommissionUGX: percentOf(x.ValueUgx, x.CommissionPct),
		StartsOn: day(x.StartsOn), EndsOn: day(x.EndsOn), DaysLeft: left, Billing: x.Billing, Stage: x.Stage,
		Status: contractStatus(x.Stage, left), Milestone: x.Milestone, EndReason: x.EndReason, AccountManager: x.AccountManager,
		ContactEmail: x.ContactEmail, Events: []ContractEvent{},
	}
	if x.MilestoneOn.Valid {
		c.MilestoneOn = day(x.MilestoneOn)
	}
	return c
}

func contractsOf(ctx context.Context, q *dbgen.Queries, rows []dbgen.MapleContractsRow, today time.Time) ([]Contract, error) {
	out := make([]Contract, len(rows))
	ids := make([]int64, len(rows))
	at := make(map[int64]int, len(rows))
	for n, x := range rows {
		out[n], ids[n], at[x.ID] = contractOf(x, today), x.ID, n
	}
	events, err := q.MapleContractEvents(ctx, ids)
	if err != nil {
		return nil, err
	}
	for _, e := range events {
		c := &out[at[e.ContractID]]
		c.Events = append(c.Events, ContractEvent{By: e.ByName, Kind: e.Kind, Action: e.Action, At: e.At.Time})
		c.Amended = c.Amended || slices.Contains(amendments, e.Kind)
	}
	return out, nil
}

func contractFigures(list []Contract) ContractFigures {
	f := ContractFigures{ByType: make([]TypeCount, len(ContractTypes))}
	for n, t := range ContractTypes {
		f.ByType[n].Type = t
	}
	for _, c := range list {
		if c.Status != "Terminated" {
			f.ByType[slices.Index(ContractTypes, c.Type)].Count++
		}
		switch c.Status {
		case "Draft":
			f.Lifecycle.Draft++
		case "Negotiation":
			f.Lifecycle.Negotiation++
		case "Expired":
			f.Lifecycle.Expired++
		case "Active", "Renewal Due", "Expiring":
			f.Lifecycle.Active++
			if c.Status != "Active" {
				f.Lifecycle.RenewalDue++
			}
			f.Active++
			f.TCVUGX += c.ValueUGX
			f.ACVUGX += c.ACVUGX
			f.DiscountsUGX += c.DiscountUGX
			f.CommissionsUGX += c.CommissionUGX
		}
	}
	return f
}

func (h *Handler) contracts(w http.ResponseWriter, r *http.Request) {
	q := dbgen.New(h.pool)
	rows, err := q.MapleContracts(r.Context())
	if err != nil {
		fail(w, "contracts", err)
		return
	}
	today := h.today()
	list, err := contractsOf(r.Context(), q, rows, today)
	if err != nil {
		fail(w, "contracts", err)
		return
	}
	forward, err := q.MapleBroughtForward(r.Context(), contractsPage)
	if err != nil {
		fail(w, "contracts", err)
		return
	}
	f := forwardFrom(forward)
	httpx.WriteJSON(w, http.StatusOK, ContractsPage{
		AsOf: today.Format(time.DateOnly), Contracts: list,
		Figures: withContractForward(contractFigures(list), f, today.Format("2006")), Trend: contractTrend(list, f, today),
	})
}

type newContract struct {
	Institution string `json:"institution"`
	Reference   string `json:"reference"`
	Type        string `json:"type"`
	ValueUGX    int64  `json:"value_ugx"`
	DiscountPct int16  `json:"discount_pct"`
	Approved    bool   `json:"approved"`
	StartsOn    string `json:"starts_on"`
	Years       int    `json:"years"`
	Billing     string `json:"billing"`
}

func checkDiscount(pct int16) error {
	if pct < 0 || pct > maxDiscount {
		return badRequest(fmt.Sprintf("The discount must be between 0 and %d%%.", maxDiscount))
	}
	return nil
}

// approver names who approved a discount above 15%, or refuses one nobody approved.
func approver(ctx context.Context, q *dbgen.Queries, pct int16, approved bool, me int64) (string, error) {
	if pct <= approvalDiscount {
		return "", nil
	}
	if !approved {
		return "", conflict("needs_approval", fmt.Sprintf("A discount above %d%% needs the Finance Director's approval.", approvalDiscount))
	}
	return q.MapleAdminName(ctx, me)
}

// check validates a new contract in the words the page shows and returns its start.
func (n *newContract) check() (time.Time, error) {
	n.Institution, n.Reference = strings.TrimSpace(n.Institution), strings.TrimSpace(n.Reference)
	start, err := time.Parse(time.DateOnly, strings.TrimSpace(n.StartsOn))
	switch {
	case n.Institution == "" || len(n.Institution) > 120:
		return start, badRequest("Enter the institution.")
	case len(n.Reference) > 40:
		return start, badRequest("Keep the reference shorter.")
	case !slices.Contains(ContractTypes, n.Type):
		return start, badRequest("Choose the contract type.")
	case !slices.Contains(BillingModes, n.Billing):
		return start, badRequest("Choose how it is billed.")
	case n.ValueUGX <= 0 || n.ValueUGX > 100_000_000_000:
		return start, badRequest("Enter the contract value.")
	case n.Years < 1 || n.Years > maxYears:
		return start, badRequest("The term must be 1 to 5 years.")
	case err != nil || start.Year() < 2000 || start.Year() > 2100:
		return start, badRequest("Enter the start date as YYYY-MM-DD.")
	}
	return start, checkDiscount(n.DiscountPct)
}

func endOf(start time.Time, years int) time.Time { return start.AddDate(years, 0, -1) }

func plural(n int, word string) string {
	if n == 1 {
		return fmt.Sprintf("1 %s", word)
	}
	return fmt.Sprintf("%d %ss", n, word)
}

func (h *Handler) draftContract(w http.ResponseWriter, r *http.Request) {
	var in newContract
	if err := httpx.DecodeJSON(r, &in); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Send the contract's details.")
		return
	}
	start, err := in.check()
	if err != nil {
		fail(w, "draft contract", err)
		return
	}
	me := identity.UserFrom(r.Context()).ID
	today := h.today()
	commission := int16(standardComm)
	if in.Type == "Service" {
		commission = serviceComm
	}
	var out Contract
	err = h.inTx(r.Context(), func(q *dbgen.Queries) error {
		by, err := approver(r.Context(), q, in.DiscountPct, in.Approved, me)
		if err != nil {
			return err
		}
		if err := q.LockMapleContractNumbers(r.Context()); err != nil {
			return err
		}
		prefix := "CON-" + today.Format("2006") + "-"
		last, err := q.LastMapleContractNumber(r.Context(), prefix)
		if err != nil {
			return err
		}
		if last >= contractsAYear {
			return conflict("numbers_used", "Maple has drafted 9,999 contracts this year.")
		}
		number := fmt.Sprintf("%s%04d", prefix, last+1)
		id, err := q.AddMapleContract(r.Context(), dbgen.AddMapleContractParams{
			Number: number, Institution: in.Institution, Reference: in.Reference, Type: in.Type, ValueUgx: in.ValueUGX,
			DiscountPct: in.DiscountPct, DiscountApprovedBy: by, CommissionPct: commission, StartsOn: pgDate(start),
			EndsOn: pgDate(endOf(start, in.Years)), Billing: in.Billing, Milestone: "Send proposal", MilestoneOn: pgDate(today),
		})
		if err != nil {
			return err
		}
		action := fmt.Sprintf("Drafted: %s, %s over %s", in.Type, money(in.ValueUGX, ugx), plural(in.Years, "year"))
		if err := contractEvent(r.Context(), q, id, me, "created", action); err != nil {
			return err
		}
		out, err = h.oneContract(r.Context(), q, number)
		return err
	})
	if err != nil {
		fail(w, "draft contract", err)
		return
	}
	httpx.WriteJSON(w, http.StatusCreated, out)
}

func contractEvent(ctx context.Context, q *dbgen.Queries, contract, by int64, kind, action string) error {
	name, err := q.MapleAdminName(ctx, by)
	if err != nil {
		return err
	}
	return q.AddMapleContractEvent(ctx, dbgen.AddMapleContractEventParams{
		ContractID: contract, ByUserID: pgtype.Int8{Int64: by, Valid: true}, ByName: name, Kind: kind, Action: action,
	})
}

var errNoContract = refused{status: http.StatusNotFound, code: "not_found", detail: "There is no such contract."}

// lockedContract reads one contract for change, with its history.
func (h *Handler) lockedContract(ctx context.Context, q *dbgen.Queries, number string) (dbgen.MapleContractsRow, Contract, error) {
	x, err := q.MapleContractByNumber(ctx, number)
	if errors.Is(err, pgx.ErrNoRows) {
		return dbgen.MapleContractsRow{}, Contract{}, errNoContract
	}
	if err != nil {
		return dbgen.MapleContractsRow{}, Contract{}, err
	}
	row := dbgen.MapleContractsRow(x)
	list, err := contractsOf(ctx, q, []dbgen.MapleContractsRow{row}, h.today())
	if err != nil {
		return row, Contract{}, err
	}
	return row, list[0], nil
}

func (h *Handler) oneContract(ctx context.Context, q *dbgen.Queries, number string) (Contract, error) {
	_, c, err := h.lockedContract(ctx, q, number)
	return c, err
}

// changeContract applies one step to a contract in one transaction and answers with it.
func (h *Handler) changeContract(w http.ResponseWriter, r *http.Request, what string, apply func(q *dbgen.Queries, x dbgen.MapleContractsRow, c Contract, me int64) error) {
	number := chi.URLParam(r, "number")
	me := identity.UserFrom(r.Context()).ID
	var out Contract
	err := h.inTx(r.Context(), func(q *dbgen.Queries) error {
		x, c, err := h.lockedContract(r.Context(), q, number)
		if err != nil {
			return err
		}
		if err := apply(q, x, c, me); err != nil {
			return err
		}
		out, err = h.oneContract(r.Context(), q, number)
		return err
	})
	if err != nil {
		fail(w, what, err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, out)
}

func (h *Handler) advanceContract(w http.ResponseWriter, r *http.Request) {
	h.changeContract(w, r, "advance contract", func(q *dbgen.Queries, x dbgen.MapleContractsRow, c Contract, me int64) error {
		next := dbgen.SetMapleContractStageParams{ID: x.ID}
		action := ""
		switch c.Stage {
		case "Draft":
			next.Stage, next.Milestone, action = "Negotiation", "Agree terms", "Sent for negotiation"
		case "Negotiation":
			next.Stage, next.Milestone, next.MilestoneOn, action = "Signed", "First invoice", x.StartsOn, "Signed"
		default:
			return conflict("not_open", c.Number+" is already "+strings.ToLower(c.Stage)+".")
		}
		if err := q.SetMapleContractStage(r.Context(), next); err != nil {
			return err
		}
		return contractEvent(r.Context(), q, x.ID, me, "stage", action)
	})
}

func signedOnly(c Contract, what string) error {
	if c.Stage != "Signed" {
		return conflict("not_signed", "Only a signed contract can be "+what+"; "+c.Number+" is "+strings.ToLower(c.Status)+".")
	}
	return nil
}

func (h *Handler) renewContract(w http.ResponseWriter, r *http.Request) {
	var in struct {
		Years     int     `json:"years"`
		UpliftPct float64 `json:"uplift_pct"`
	}
	if err := httpx.DecodeJSON(r, &in); err != nil || in.Years < 1 || in.Years > maxRenewYears {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Renew for 1 to 3 years.")
		return
	}
	if in.UpliftPct < 0 || in.UpliftPct > maxUplift {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Use an uplift between 0 and 20%.")
		return
	}
	h.changeContract(w, r, "renew contract", func(q *dbgen.Queries, x dbgen.MapleContractsRow, c Contract, me int64) error {
		if err := signedOnly(c, "renewed"); err != nil {
			return err
		}
		start := x.EndsOn.Time.AddDate(0, 0, 1)
		end := endOf(start, in.Years)
		value := int64(math.Round(float64(c.ACVUGX) * (1 + in.UpliftPct/100) * float64(in.Years)))
		if err := q.RenewMapleContract(r.Context(), dbgen.RenewMapleContractParams{
			ID: x.ID, StartsOn: pgDate(start), EndsOn: pgDate(end), ValueUgx: value, Milestone: "First renewal invoice",
		}); err != nil {
			return err
		}
		action := fmt.Sprintf("Renewed for %s to %s at %s (%g%% uplift)", plural(in.Years, "year"), end.Format(time.DateOnly), money(value, ugx), in.UpliftPct)
		return contractEvent(r.Context(), q, x.ID, me, "renewed", action)
	})
}

func (h *Handler) discountContract(w http.ResponseWriter, r *http.Request) {
	var in struct {
		DiscountPct int16 `json:"discount_pct"`
		Approved    bool  `json:"approved"`
	}
	if err := httpx.DecodeJSON(r, &in); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Send the new discount.")
		return
	}
	if err := checkDiscount(in.DiscountPct); err != nil {
		fail(w, "change discount", err)
		return
	}
	h.changeContract(w, r, "change discount", func(q *dbgen.Queries, x dbgen.MapleContractsRow, c Contract, me int64) error {
		if c.Stage == "Terminated" {
			return conflict("ended", c.Number+" has ended.")
		}
		by, err := approver(r.Context(), q, in.DiscountPct, in.Approved, me)
		if err != nil {
			return err
		}
		if err := q.SetMapleContractDiscount(r.Context(), dbgen.SetMapleContractDiscountParams{ID: x.ID, DiscountPct: in.DiscountPct, DiscountApprovedBy: by}); err != nil {
			return err
		}
		action := fmt.Sprintf("Discount changed from %d%% to %d%%", c.DiscountPct, in.DiscountPct)
		if by != "" {
			action += ", approved by " + by
		}
		return contractEvent(r.Context(), q, x.ID, me, "discount", action)
	})
}

func (h *Handler) endContract(w http.ResponseWriter, r *http.Request) {
	var in struct {
		Reason string `json:"reason"`
	}
	if err := httpx.DecodeJSON(r, &in); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Give the reason for ending the contract.")
		return
	}
	in.Reason = strings.TrimSpace(in.Reason)
	if in.Reason == "" || len(in.Reason) > maxReason {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Give the reason for ending the contract.")
		return
	}
	h.changeContract(w, r, "end contract", func(q *dbgen.Queries, x dbgen.MapleContractsRow, c Contract, me int64) error {
		if err := signedOnly(c, "ended"); err != nil {
			return err
		}
		if err := q.EndMapleContract(r.Context(), dbgen.EndMapleContractParams{ID: x.ID, EndReason: in.Reason}); err != nil {
			return err
		}
		return contractEvent(r.Context(), q, x.ID, me, "ended", "Ended: "+in.Reason)
	})
}
