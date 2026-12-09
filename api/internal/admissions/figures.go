package admissions

import (
	"context"
	"fmt"

	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

// Pipeline is the order an inquiry moves in. A family's inquiry starts at New and reaches Contact Authorized when the
// family authorises contact; the school moves it on from there.
var Pipeline = []string{"New", "Contact Authorized", "Contacted", "Interested", "Applied", "Enrolled"}

// Page is the page name its brought-forward figures are kept under.
const Page = "admissions"

// term is a school term the page can show.
type term struct {
	ID     int64  `json:"id"`
	Name   string `json:"name"`
	Active bool   `json:"active"`
}

// figures are a term's admissions measures: what Maple's records count in the term plus what was brought forward from
// before them (school_brought_forward).
type figures map[string]int64

// Records counts what Maple's own records hold for a term, before anything brought forward is added, and returns the
// term's inquiries with it. The design seeder brings forward the rest of each sample figure from this.
func Records(ctx context.Context, q *dbgen.Queries, school int64, t dbgen.AdmissionsTermsRow) (map[string]int64, []dbgen.SchoolInquiry, error) {
	list, err := q.TermInquiries(ctx, dbgen.TermInquiriesParams{SchoolID: school, Starts: t.StartDate, Ends: t.EndDate})
	if err != nil {
		return nil, nil, fmt.Errorf("term inquiries: %w", err)
	}
	f := map[string]int64{"inquiries": int64(len(list))}
	for _, i := range list {
		f["stage:"+i.Stage]++
	}
	net, err := q.NetworkFiguresInTerm(ctx, dbgen.NetworkFiguresInTermParams{SchoolID: school, Starts: t.StartDate, Ends: t.EndDate})
	if err != nil {
		return nil, nil, fmt.Errorf("network figures: %w", err)
	}
	f["visits"], f["started"], f["submitted"] = net.Views, net.Started, net.Submitted
	enrolled, err := q.EnrolledInTerm(ctx, dbgen.EnrolledInTermParams{SchoolID: school, Starts: t.StartDate, Ends: t.EndDate})
	if err != nil {
		return nil, nil, fmt.Errorf("enrolled: %w", err)
	}
	// Every family the school enrolled was accepted first.
	f["enrolled"], f["accepted"] = enrolled, enrolled
	return f, list, nil
}

// figuresFor is a term's measures, records and brought forward, with the term's inquiries.
func (h *Handler) figuresFor(ctx context.Context, school int64, t dbgen.AdmissionsTermsRow) (figures, []dbgen.SchoolInquiry, error) {
	f, list, err := Records(ctx, h.q, school, t)
	if err != nil {
		return nil, nil, err
	}
	bf, err := h.q.BroughtForward(ctx, dbgen.BroughtForwardParams{SchoolID: school, Page: Page, TermID: t.ID})
	if err != nil {
		return nil, nil, fmt.Errorf("brought forward: %w", err)
	}
	for _, b := range bf {
		f[b.Measure] += b.Amount
	}
	return f, list, nil
}

// kpiKeys are the measures the page compares with the term before.
var kpiKeys = []string{"inquiries", "started", "submitted", "accepted", "enrolled"}

// funnelKeys are the School Network funnel's steps, from being recommended to a confirmed enrolment.
var funnelKeys = []string{"impressions", "visits", "admissions_visits", "started", "submitted", "enrolled"}
