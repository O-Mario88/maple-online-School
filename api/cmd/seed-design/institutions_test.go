package main

import (
	"testing"
	"time"

	"github.com/O-Mario88/maple-online-School/api/internal/command"
)

const institutionsSample = `{"institutions": {
	"schools": [
		{"n": 1, "id": "sc-1", "name": "Green Valley Academy", "city": "Kampala, Uganda", "flag": "UG", "teachers": 8, "students": 420,
		 "stage": "Active Tenant", "plan": "Pro Plan", "renewal": "Jan 2027", "owner": "Alice K.", "last": "Oct 18, 2026", "color": "#0F7A38"},
		{"n": 2, "id": "sc-2", "name": "Light of Hope School", "city": "Dar es Salaam, Tanzania", "flag": "TZ", "teachers": 1, "students": 60,
		 "stage": "Registered", "plan": "", "owner": "—", "last": "Oct 13, 2026", "color": "#101E45"}
	],
	"quota": 1200,
	"kpiExtras": {
		"Total Registered Schools": {"delta": "24%", "caption": "from last month"},
		"Active Tenants": {"delta": "22%", "caption": "with active subscription"},
		"Bottom-Up Opportunities": {"delta": "35%", "caption": "≥ 3 active teachers"},
		"Enterprise Contracts": {"delta": "15%", "caption": "negotiation / signed"},
		"Onboarding (In Progress)": {"delta": "18%", "caption": "schools in pipeline"}
	},
	"growth": {"months": ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct"],
		"total": [420, 610, 540, 780, 860, 1020, 1130, 1260, 1250, 1380], "active": [220, 300, 280, 360, 440, 560, 610, 690, 760, 880],
		"bottomUp": [60, 110, 120, 150, 200, 260, 280, 310, 330, 350], "enterprise": [18, 22, 24, 28, 30, 34, 38, 40, 43, 46]},
	"funnel": [{"label": "Bottom-Up Qualified", "value": 356}, {"label": "Contacted", "value": 242}, {"label": "In Negotiation", "value": 128},
		{"label": "Contract Signed", "value": 64}, {"label": "Onboarding", "value": 52}, {"label": "Active Tenant", "value": 46}],
	"byRegion": [{"country": "Uganda", "code": "UG", "schools": 98, "growth": "+42%"}, {"country": "Other", "code": "XX", "schools": 20, "growth": "+19%"}]
}}`

func TestTheSampleSchoolsKeepTheirDistanceFromTheSeedsNow(t *testing.T) {
	now := time.Date(2026, 12, 9, 14, 0, 0, 0, eat)
	s, err := institutionsFromExport(commandPagesWith(institutionsSample), now)
	if err != nil {
		t.Fatal(err)
	}
	if len(s.Schools) != 2 || s.Quota != 1200 {
		t.Fatalf("the sample's schools and quota: %+v", s)
	}
	g := s.Schools[0]
	// The sample's now is 31 October; a school last active thirteen days before it was last active thirteen days before the seed's now.
	if g.Reference != "sc-1" || g.Name != "Green Valley Academy" || g.Country != "UG" || g.Teachers != 8 || g.Students != 420 ||
		g.Stage != "Active Tenant" || g.Plan != "Pro Plan" || g.Owner != "Alice K." || g.Colour != "#0F7A38" ||
		g.Renewal.Format(time.DateOnly) != "2027-01-01" || g.LastActivityAt.In(eat).Format(time.DateOnly) != "2026-11-26" {
		t.Errorf("a sample school: %+v", g)
	}
	if l := s.Schools[1]; l.Owner != "" || !l.Renewal.IsZero() || l.Plan != "" {
		t.Errorf("a school with no owner, plan or renewal: %+v", l)
	}
}

func TestTheInstitutionsFiguresBringForwardWhatTheRecordsDoNotHold(t *testing.T) {
	now := time.Date(2026, 12, 9, 14, 0, 0, 0, eat)
	s, err := institutionsFromExport(commandPagesWith(institutionsSample), now)
	if err != nil {
		t.Fatal(err)
	}
	months := []string{"2026-03", "2026-04", "2026-05", "2026-06", "2026-07", "2026-08", "2026-09", "2026-10", "2026-11", "2026-12"}
	rec := command.InstitutionsPage{
		Figures: command.SchoolFigures{Schools: 1262, Active: 903, BottomUp: 246, Enterprise: 59, Onboarding: 63},
		Growth:  command.SchoolGrowth{Months: months},
		Funnel:  []command.FunnelStep{{Step: "qualified", Schools: 2}, {Step: "contacted", Schools: 2}, {Step: "negotiation", Schools: 1}, {Step: "signed"}, {Step: "onboarding"}, {Step: "active"}},
		Regions: []command.RegionSchools{{Code: "UG", Schools: 55}},
	}
	f, err := institutionsForward(s, rec, now)
	if err != nil {
		t.Fatal(err)
	}
	want := map[[2]string]int64{
		// Each tile's change from last month is brought forward as the sample measured it.
		{"change:schools", "all"}: 24, {"change:active", "all"}: 22, {"change:bottom_up", "all"}: 35,
		{"change:enterprise", "all"}: 15, {"change:onboarding", "all"}: 18,
		// Past months are the sample's; this month adds what the records hold.
		{"growth:total", "2026-03"}: 420, {"growth:total", "2026-11"}: 1250, {"growth:total", "2026-12"}: 1380 - 1262,
		{"growth:enterprise", "2026-12"}: 46 - 59,
		// This quarter's funnel, before the stage moves kept since it started.
		{"funnel:qualified", "2026-10"}: 354, {"funnel:negotiation", "2026-10"}: 127, {"funnel:active", "2026-10"}: 46,
		{"region:ug:schools", "all"}: 98 - 55, {"region:ug:growth", "all"}: 42, {"region:xx:schools", "all"}: 20, {"region:xx:growth", "all"}: 19,
	}
	for k, v := range want {
		if f[k] != v {
			t.Errorf("%v: %d, want %d", k, f[k], v)
		}
	}
}
