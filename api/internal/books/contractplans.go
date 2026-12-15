package books

// What the Contracts page shows and does beyond each contract: the platform's figures brought forward from before the
// contracts held here (maple_brought_forward, page "contracts": a measure for "all" adds to today's figures, one for a
// year to that year's revenue, one for a month to that month's trend), the ten months of billed and contracted value,
// and three things an admin does to several contracts at once: emailing renewal notices to the schools' billing
// contacts, taking contracts on as their account manager, and downloading the register as a PDF.

import (
	"context"
	"fmt"
	"math"
	"net/http"
	"slices"
	"strings"
	"time"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/pdfdoc"
	"github.com/O-Mario88/maple-online-School/api/internal/signup"
)

const (
	contractsPage       = "contracts"
	contractTrendMonths = 10
	maxContractsAtOnce  = 200
	monthsAYear         = 12
)

// ContractMonth is one month on the contract value trend.
type ContractMonth struct {
	Period        string `json:"period"`
	BilledUGX     int64  `json:"billed_ugx"`
	ContractedUGX int64  `json:"contracted_ugx"`
}

// ContractYear is what the page compares today's figures with: the same figures a year before.
type ContractYear struct {
	Active     int   `json:"active"`
	ACVUGX     int64 `json:"acv_ugx"`
	RevenueUGX int64 `json:"revenue_ugx"`
}

// typeMeasure names the brought-forward count of a contract type, e.g. "type:school_plan".
func typeMeasure(t string) string { return "type:" + strings.ReplaceAll(strings.ToLower(t), " ", "_") }

// withContractForward adds what the page brought forward to the figures the contracts count.
func withContractForward(g ContractFigures, f forwardOf, year string) ContractFigures {
	active := int(f.get("active", allPeriods))
	g.Active += active
	g.TCVUGX += f.get("tcv", allPeriods)
	g.ACVUGX += f.get("acv", allPeriods)
	g.DiscountsUGX += f.get("discounts", allPeriods)
	g.CommissionsUGX += f.get("commissions", allPeriods)
	g.Lifecycle.Draft += int(f.get("draft", allPeriods))
	g.Lifecycle.Negotiation += int(f.get("negotiation", allPeriods))
	g.Lifecycle.Active += active
	g.Lifecycle.RenewalDue += int(f.get("renewal_due", allPeriods))
	g.Lifecycle.Expired += int(f.get("expired", allPeriods))
	g.ByType = slices.Clone(g.ByType)
	for n, t := range g.ByType {
		g.ByType[n].Count = t.Count + int(f.get(typeMeasure(t.Type), allPeriods))
	}
	g.RevenueUGX += f.get("revenue", year)
	g.LastYear = ContractYear{
		Active: int(f.get("last_year_active", allPeriods)), ACVUGX: f.get("last_year_acv", allPeriods),
		RevenueUGX: f.get("last_year_revenue", allPeriods),
	}
	return g
}

// contractTrend is the ten months to this one: what was billed (brought forward) and the contracted value, a twelfth
// of the annual value of each signed contract running that month on top of what the month brought forward.
func contractTrend(list []Contract, f forwardOf, today time.Time) []ContractMonth {
	first := time.Date(today.Year(), today.Month(), 1, 0, 0, 0, 0, time.UTC).AddDate(0, 1-contractTrendMonths, 0)
	out := make([]ContractMonth, contractTrendMonths)
	for i := range out {
		start := first.AddDate(0, i, 0)
		from, to := start.Format(time.DateOnly), start.AddDate(0, 1, -1).Format(time.DateOnly)
		period := start.Format("2006-01")
		m := ContractMonth{Period: period, BilledUGX: f.get("billed", period), ContractedUGX: f.get("contracted", period)}
		for _, c := range list {
			if c.Stage == "Signed" && c.StartsOn <= to && c.EndsOn >= from {
				m.ContractedUGX += int64(math.Round(float64(c.ACVUGX) / monthsAYear))
			}
		}
		out[i] = m
	}
	return out
}

// RecordedContracts is what Maple's stored contracts count on the given day, before anything the page brings forward.
// The design seeder brings forward the rest.
func RecordedContracts(ctx context.Context, db dbgen.DBTX, today time.Time) (ContractFigures, []ContractMonth, error) {
	q := dbgen.New(db)
	rows, err := q.MapleContracts(ctx)
	if err != nil {
		return ContractFigures{}, nil, err
	}
	list, err := contractsOf(ctx, q, rows, today)
	if err != nil {
		return ContractFigures{}, nil, err
	}
	return contractFigures(list), contractTrend(list, forwardOf{}, today), nil
}

// readNumbers reads the contracts an admin chose.
func readNumbers(w http.ResponseWriter, r *http.Request) ([]string, bool) {
	var in struct {
		Numbers []string `json:"numbers"`
	}
	if err := httpx.DecodeJSON(r, &in); err != nil || len(in.Numbers) == 0 || len(in.Numbers) > maxContractsAtOnce {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Choose the contracts.")
		return nil, false
	}
	slices.Sort(in.Numbers)
	return slices.Compact(in.Numbers), true
}

func renewalNotice(c Contract, to string) signup.Message {
	manager := ""
	if c.AccountManager != "" {
		manager = ", " + c.AccountManager
	}
	return signup.Message{
		To:      to,
		Subject: fmt.Sprintf("%s contract %s is due for renewal", maple, c.Number),
		Body: fmt.Sprintf("Dear %s,\n\nYour %s contract %s (%s, %s billing) ends on %s, in %s. Its annual value is %s.\n\n"+
			"To renew it, reply to this email or speak to your account manager%s.\n\n%s\n",
			c.Institution, maple, c.Number, c.Type, strings.ToLower(c.Billing), longDate(c.EndsOn), plural(c.DaysLeft, "day"),
			money(c.ACVUGX, ugx), manager, maple),
	}
}

// renewalNotices emails a renewal notice to the billing contact of each chosen contract that is due for renewal.
func (h *Handler) renewalNotices(w http.ResponseWriter, r *http.Request) {
	numbers, ok := readNumbers(w, r)
	if !ok {
		return
	}
	me := identity.UserFrom(r.Context()).ID
	sent, noEmail := []string{}, []string{}
	err := h.inTx(r.Context(), func(q *dbgen.Queries) error {
		for _, number := range numbers {
			x, c, err := h.lockedContract(r.Context(), q, number)
			if err != nil {
				return err
			}
			if c.Status != "Renewal Due" && c.Status != "Expiring" {
				return conflict("not_due", c.Number+" is not due for renewal; it is "+strings.ToLower(c.Status)+".")
			}
			if x.ContactEmail == "" || h.mail == nil {
				noEmail = append(noEmail, c.Institution)
				continue
			}
			if err := h.mail.Send(r.Context(), renewalNotice(c, x.ContactEmail)); err != nil {
				return refused{status: http.StatusBadGateway, code: "mail_failed", detail: "The renewal notices couldn't be emailed. Please try again."}
			}
			sent = append(sent, c.Institution)
			if err := contractEvent(r.Context(), q, x.ID, me, "notice", "Renewal notice emailed to "+x.ContactEmail); err != nil {
				return err
			}
		}
		return nil
	})
	if err != nil {
		fail(w, "renewal notices", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"sent": sent, "no_email": noEmail})
}

// takeOnContracts makes the signed-in admin the account manager of each chosen contract.
func (h *Handler) takeOnContracts(w http.ResponseWriter, r *http.Request) {
	numbers, ok := readNumbers(w, r)
	if !ok {
		return
	}
	me := identity.UserFrom(r.Context()).ID
	var name string
	err := h.inTx(r.Context(), func(q *dbgen.Queries) error {
		var err error
		if name, err = q.MapleAdminName(r.Context(), me); err != nil {
			return err
		}
		for _, number := range numbers {
			x, _, err := h.lockedContract(r.Context(), q, number)
			if err != nil {
				return err
			}
			if err := q.SetMapleContractManager(r.Context(), dbgen.SetMapleContractManagerParams{ID: x.ID, AccountManager: name}); err != nil {
				return err
			}
			if err := contractEvent(r.Context(), q, x.ID, me, "manager", "Account manager: "+name); err != nil {
				return err
			}
		}
		return nil
	})
	if err != nil {
		fail(w, "assign account manager", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"assigned": len(numbers), "manager": name})
}

// contractsDocument lays out the contract register.
func contractsDocument(list []Contract, today time.Time) []byte {
	const colInstitution, colType, colValue, colEnds, colStatus = marginX + 82, marginX + 230, marginX + 310, marginX + 395, marginX + 460
	p := pdfdoc.New()
	p.Text(marginX, maple, true, 20)
	p.Next(26)
	p.Text(marginX, "Contract register, "+today.Format(dayMonth), true, 12)
	p.Next(28)
	head := [][2]any{{marginX, "Contract"}, {colInstitution, "Institution"}, {colType, "Type"}, {colValue, "Value (UGX)"}, {colEnds, "Ends"}, {colStatus, "Status"}}
	for _, h := range head {
		p.Text(h[0].(int), h[1].(string), true, 9)
	}
	p.Next(lineGap)
	p.Rule()
	for _, c := range list {
		p.Text(marginX, c.Number, false, 9)
		p.Text(colInstitution, c.Institution, false, 9)
		p.Text(colType, c.Type, false, 9)
		p.Text(colValue, grouped(c.ValueUGX), false, 9)
		p.Text(colEnds, c.EndsOn, false, 9)
		p.Text(colStatus, c.Status, false, 9)
		p.Next(lineGap)
	}
	p.Rule()
	p.Text(marginX, plural(len(list), "contract"), true, 9)
	return p.Bytes()
}

// contractsPDF downloads the chosen contracts, or every one when none is chosen, as a PDF register.
func (h *Handler) contractsPDF(w http.ResponseWriter, r *http.Request) {
	numbers := r.URL.Query()["number"]
	if len(numbers) > maxContractsAtOnce {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Choose fewer contracts.")
		return
	}
	q := dbgen.New(h.pool)
	rows, err := q.MapleContracts(r.Context())
	if err != nil {
		fail(w, "contracts pdf", err)
		return
	}
	today := h.today()
	list, err := contractsOf(r.Context(), q, rows, today)
	if err != nil {
		fail(w, "contracts pdf", err)
		return
	}
	chosen := list
	if len(numbers) > 0 {
		chosen = make([]Contract, 0, len(numbers))
		for _, n := range numbers {
			at := slices.IndexFunc(list, func(c Contract) bool { return c.Number == n })
			if at < 0 {
				fail(w, "contracts pdf", errNoContract)
				return
			}
			chosen = append(chosen, list[at])
		}
	}
	w.Header().Set("Content-Type", "application/pdf")
	w.Header().Set("Content-Disposition", `attachment; filename="maple-contracts-`+today.Format(time.DateOnly)+`.pdf"`)
	_, _ = w.Write(contractsDocument(chosen, today))
}
