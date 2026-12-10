package finaccess

import (
	"slices"
	"testing"
)

func TestResolve(t *testing.T) {
	cases := []struct {
		name     string
		in       Inputs
		has, not []Right
	}{
		{"no school role, no team", Inputs{Roles: []string{"subject_teacher"}}, nil, []Right{View}},
		{"registrar before a team", Inputs{Roles: []string{"registrar"}}, []Right{View, Create, Post, Refund, Export}, []Right{Approve, Close, Policies}},
		{"deputy before a team", Inputs{Roles: []string{"deputy"}}, []Right{Post, Approve, Close}, []Right{Policies}},
		{"head before a team", Inputs{Roles: []string{"headteacher"}}, AllRights, nil},
		{"head once a team is set up", Inputs{Roles: []string{"headteacher"}, Team: true}, []Right{View, Policies}, []Right{Create, Post, Approve}},
		{"registrar once a team is set up", Inputs{Roles: []string{"registrar"}, Team: true}, nil, []Right{View}},
		{"bursar", Inputs{Roles: []string{"subject_teacher"}, Team: true, Profiles: []string{"bursar"}}, []Right{View, Create, Edit}, []Right{Post, Approve}},
		{"auditor", Inputs{Roles: []string{"class_teacher"}, Team: true, Profiles: []string{"auditor"}}, []Right{View, Export}, []Right{Create, Post}},
		{"two profiles add up", Inputs{Roles: []string{"class_teacher"}, Team: true, Profiles: []string{"cashier", "approver"}}, []Right{Create, Approve}, []Right{Post}},
		{"a school's own bursar", Inputs{Roles: []string{"class_teacher"}, Team: true, Profiles: []string{"bursar"}, Custom: map[string][]Right{"bursar": {View, Post}}}, []Right{Post}, []Right{Create}},
		{"a profile without school staff role", Inputs{Team: true, Profiles: []string{"accountant"}}, nil, []Right{View}},
	}
	for _, c := range cases {
		a := Resolve(c.in)
		for _, r := range c.has {
			if !a.Can(r) {
				t.Errorf("%s: should %s (%v)", c.name, r, a.Rights)
			}
		}
		for _, r := range c.not {
			if a.Can(r) {
				t.Errorf("%s: shouldn't %s (%v)", c.name, r, a.Rights)
			}
		}
	}
}

func TestEveryDefaultProfileAllowsViewing(t *testing.T) {
	if len(Profiles) != 7 {
		t.Fatalf("seven profiles: %d", len(Profiles))
	}
	for _, p := range Profiles {
		if !slices.Contains(p.Defaults, View) {
			t.Errorf("%s can't view", p.Key)
		}
		for _, r := range p.Defaults {
			if !slices.Contains(AllRights, r) {
				t.Errorf("%s has an unknown right %s", p.Key, r)
			}
		}
	}
	if _, err := ParseRights([]string{"view", "fly"}); err == nil {
		t.Error("an unknown right is refused")
	}
	if got, err := ParseRights([]string{"post", "view", "post"}); err != nil || len(got) != 2 || got[0] != View {
		t.Errorf("rights are put in their usual order without repeats: %v %v", got, err)
	}
}
