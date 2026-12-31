package schoolperm

import (
	"net/http"
	"slices"
	"strings"
	"testing"
)

func TestTheCatalogueHoldsTheDesignsSwitches(t *testing.T) {
	areas := map[string]int{}
	for _, p := range Permissions {
		areas[p.Area]++
		if !strings.HasPrefix(p.Key, strings.ToLower(p.Area)+".") {
			t.Errorf("%s isn't keyed under its area %s", p.Key, p.Area)
		}
		if len(p.Ceiling) == 0 {
			t.Errorf("%s reaches no position", p.Key)
		}
		for _, pos := range p.Ceiling {
			if _, ok := PositionOf(pos); !ok {
				t.Errorf("%s names an unknown position %q", p.Key, pos)
			}
		}
	}
	want := map[string]int{"Finance": 8, "Academic": 4, "Students": 3, "Reports": 2, "Communication": 2, "Settings": 2}
	for a, n := range want {
		if areas[a] != n {
			t.Errorf("%s has %d switches, want %d", a, areas[a], n)
		}
	}
	if len(Areas) != 6 || Areas[0] != "Academic" || Areas[1] != "Finance" {
		t.Errorf("areas in the design's order: %v", Areas)
	}
}

func TestOnlyTheBursarOperatesTheBooks(t *testing.T) {
	for _, key := range []string{"finance.payments", "finance.refunds", "finance.payables", "finance.reconcile", "finance.chart", "finance.payroll", "communication.fee_reminders"} {
		p, _ := PermissionOf(key)
		if !slices.Equal(p.Ceiling, []string{"bursar"}) {
			t.Errorf("%s reaches %v, want only the bursar", key, p.Ceiling)
		}
		if why := p.Locked("headteacher"); !strings.Contains(why, "Bursar") {
			t.Errorf("%s locked for the head with %q", key, why)
		}
		if why := p.Locked("bursar"); why != "" {
			t.Errorf("%s locked for the bursar: %q", key, why)
		}
	}
	view, _ := PermissionOf("finance.fees_view")
	if view.Locked("dos") == "" || view.Locked("headteacher") != "" || view.Locked("director") != "" {
		t.Errorf("finance view: dos %q, head %q, director %q", view.Locked("dos"), view.Locked("headteacher"), view.Locked("director"))
	}
	if view.Locked("accounts_clerk") == "" {
		t.Error("the accounts clerk template grants nothing")
	}
}

func TestARequestIsRefusedOnlyWhenEveryPositionThatAllowsItIsOff(t *testing.T) {
	p, _ := PermissionOf("academic.timetable")
	cases := []struct {
		name string
		held []string
		off  []string
		deny bool
	}{
		{"defaults change nothing", []string{"headteacher"}, nil, false},
		{"switched off for the only position", []string{"dos"}, []string{"dos"}, true},
		{"another position still allows it", []string{"dos", "deputy"}, []string{"dos"}, false},
		{"every position switched off", []string{"dos", "deputy"}, []string{"dos", "deputy"}, true},
		{"a position outside the ceiling is left to the handler", []string{"class_teacher"}, []string{"class_teacher"}, false},
		{"no position at the school", nil, nil, false},
	}
	for _, c := range cases {
		if got := refused(p, c.held, c.off); got != c.deny {
			t.Errorf("%s: refused %v, want %v", c.name, got, c.deny)
		}
	}
}

func TestRoutesMatchTheirPermissionAndSchool(t *testing.T) {
	cases := []struct {
		method, path, query string
		key                 string
		school              int64
		lookup              string
	}{
		{http.MethodPost, "/api/v1/finance/payments/", "school=7", "finance.payments", 7, ""},
		{http.MethodGet, "/api/v1/finance/invoices/", "", "finance.fees_view", 0, ""},
		{http.MethodPost, "/api/v1/finance/invoices/12/adjust/", "", "finance.refunds", 0, ""},
		{http.MethodPost, "/api/v1/finance/reminders/", "school=3", "communication.fee_reminders", 3, ""},
		{http.MethodGet, "/api/v1/finance/export.csv", "school=3", "reports.export", 3, ""},
		{http.MethodPost, "/api/v1/schools/9/books/bills/4/pay/", "", "finance.payables", 9, ""},
		{http.MethodPost, "/api/v1/schools/9/books/bank/statements/", "", "finance.reconcile", 9, ""},
		{http.MethodPatch, "/api/v1/schools/9/books/accounts/31/", "", "finance.chart", 9, ""},
		{http.MethodGet, "/api/v1/schools/9/books/payroll/runs/", "", "finance.payroll", 9, ""},
		{http.MethodGet, "/api/v1/schools/9/books/reports/trial-balance/", "", "finance.reports", 9, ""},
		{http.MethodPost, "/api/v1/scheduling/timetable/", "", "academic.timetable", 0, ""},
		{http.MethodDelete, "/api/v1/scheduling/timetable/5/", "", "academic.timetable", 0, "slot"},
		{http.MethodPatch, "/api/v1/grading/reports/8/", "", "academic.publish", 0, "report"},
		{http.MethodGet, "/api/v1/grading/subjects/", "", "academic.view_marks", 0, ""},
		{http.MethodGet, "/api/v1/grading/sheet/", "", "academic.view_marks", 0, ""},
		{http.MethodGet, "/api/v1/classes/4/roster/", "", "students.view", 0, "class"},
		{http.MethodPost, "/api/v1/class-enrollments/", "", "students.edit", 0, ""},
		{http.MethodPost, "/api/v1/schools/2/roster-imports/rows/", "", "students.import", 2, ""},
		{http.MethodPost, "/api/v1/institutions/2/bulk_invite/", "", "settings.users", 2, "invite"},
		{http.MethodPatch, "/api/v1/institution-memberships/40/", "", "settings.users", 0, "membership"},
		{http.MethodPost, "/api/v1/schools/2/subscription/change/", "", "settings.subscription", 2, ""},
		{http.MethodPut, "/api/v1/schools/2/onboarding/plan/", "", "settings.subscription", 2, ""},
		{http.MethodPost, "/api/v1/schools/2/onboarding/classes/", "", "students.import", 2, ""},
	}
	for _, c := range cases {
		m, ok := match(c.method, c.path, c.query)
		if !ok {
			t.Errorf("%s %s matched nothing", c.method, c.path)
			continue
		}
		if m.permission.Key != c.key || m.school != c.school || m.lookup != c.lookup {
			t.Errorf("%s %s: %s school %d lookup %q, want %s %d %q", c.method, c.path, m.permission.Key, m.school, m.lookup, c.key, c.school, c.lookup)
		}
	}
	for _, miss := range [][2]string{
		{http.MethodGet, "/api/v1/scheduling/timetable/"},
		{http.MethodGet, "/api/v1/schools/2/subscription/"},
		{http.MethodPut, "/api/v1/schools/2/onboarding/curriculum/"},
		{http.MethodPost, "/api/v1/finance/payments/checkout/"},
		{http.MethodGet, "/api/v1/learner/home/"},
	} {
		if m, ok := match(miss[0], miss[1], ""); ok {
			t.Errorf("%s %s matched %s", miss[0], miss[1], m.permission.Key)
		}
	}
}
