package main

import (
	"encoding/json"
	"testing"
	"time"

	"github.com/O-Mario88/maple-online-School/api/internal/books"
)

const commercialSample = `{"platformFinance":{"commercial":{
	"conStats":[
		{"label":"Active Contracts","value":"142","delta":"12.7%"},
		{"label":"Total Contract Value","value":"UGX 8,760,000,000"},
		{"label":"Annual Contract Value (ACV)","value":"UGX 4,920,000,000","delta":"14.8%"},
		{"label":"Revenue (YTD)","value":"UGX 3,486,750,000","delta":"18.2%"},
		{"label":"Discounts Given","value":"UGX 312,000,000"},
		{"label":"Commissions Due","value":"UGX 148,600,000"}],
	"conTotals":{"contracts":142,"tcv":8760000000,"acv":4920000000,"discounts":312000000,"commissions":148600000,
		"lifecycle":{"Draft":8,"Negotiation":12,"Active":142,"Renewal Due":18,"Expired":6}},
	"conByType":[{"label":"School Subscription","value":58},{"label":"Enterprise / Multi-School","value":34},
		{"label":"Content & Marketplace","value":28},{"label":"Service / Implementation","value":22}],
	"conTrend":{"labels":["Sep","Oct"],"billed":[380,400],"contracted":[450,490]}}}}`

func TestTheContractsPagesFiguresComeFromTheSample(t *testing.T) {
	pages := pagesExport{Pages: map[string]json.RawMessage{"commandCenter": json.RawMessage(commercialSample)}}
	p, err := contractPlansFromExport(pages, time.Date(2026, 12, 9, 9, 0, 0, 0, eat))
	if err != nil {
		t.Fatal(err)
	}
	if p.Totals["active"] != 142 || p.Totals["tcv"] != 8_760_000_000 || p.Totals["renewal_due"] != 18 || p.Totals["draft"] != 8 {
		t.Errorf("totals: %v", p.Totals)
	}
	if p.ByType["School Plan"] != 58 || p.ByType["Service"] != 22 {
		t.Errorf("by type: %v", p.ByType)
	}
	// The trend's last month is the sample's today's (October), moved to the seed's (December).
	if len(p.Months) != 2 || p.Months[1].Period != "2026-12" || p.Months[0].Period != "2026-11" || p.Months[1].Billed != 400_000_000 {
		t.Errorf("months: %+v", p.Months)
	}
	if p.Year != "2026" || p.Revenue != 3_486_750_000 {
		t.Errorf("revenue: %s %d", p.Year, p.Revenue)
	}
	// Last year's figures reproduce the sample's changes: 142 against 126 is up 12.7%.
	if p.LastYear["last_year_active"] != 126 || p.LastYear["last_year_acv"] != 4_285_714_286 || p.LastYear["last_year_revenue"] != 2_949_873_096 {
		t.Errorf("last year: %v", p.LastYear)
	}
}

func TestTheContractsPageBringsForwardWhatTheContractsDontCount(t *testing.T) {
	pages := pagesExport{Pages: map[string]json.RawMessage{"commandCenter": json.RawMessage(commercialSample)}}
	p, err := contractPlansFromExport(pages, time.Date(2026, 12, 9, 9, 0, 0, 0, eat))
	if err != nil {
		t.Fatal(err)
	}
	rec := books.ContractFigures{
		Active: 7, TCVUGX: 4_000_000_000, ACVUGX: 2_000_000_000, DiscountsUGX: 100_000_000, CommissionsUGX: 120_000_000,
		Lifecycle: books.Lifecycle{Draft: 1, Negotiation: 1, Active: 7, RenewalDue: 3},
		ByType:    []books.TypeCount{{Type: "Enterprise", Count: 3}, {Type: "School Plan", Count: 3}, {Type: "Content License", Count: 2}, {Type: "Service", Count: 1}},
	}
	trend := []books.ContractMonth{{Period: "2026-11", ContractedUGX: 150_000_000}, {Period: "2026-12", ContractedUGX: 160_000_000}}
	f := contractForward(p, rec, trend)
	all := f["all"]
	if all["active"] != 135 || all["tcv"] != 4_760_000_000 || all["renewal_due"] != 15 || all["expired"] != 6 || all["draft"] != 7 {
		t.Errorf("all: %v", all)
	}
	if all["type:school_plan"] != 55 || all["type:service"] != 21 || all["last_year_active"] != 126 {
		t.Errorf("types and last year: %v", all)
	}
	if f["2026-12"]["contracted"] != 330_000_000 || f["2026-12"]["billed"] != 400_000_000 || f["2026"]["revenue"] != 3_486_750_000 {
		t.Errorf("months and the year: %v", f)
	}
}
