package finaccess

import (
	"slices"
	"testing"
)

// The strict finance policy (institutional roles spec §6–7): the Director and Headteacher read the books and may
// authorize high-risk items but never change accounting records; the Bursar/Accountant is the only operating role;
// every other position has no finance access at all, whatever its seniority.
func TestResolve(t *testing.T) {
	changing := []Right{Create, Edit, Post, Refund, Reconcile, Close, Payroll}
	cases := []struct {
		name     string
		in       Inputs
		has, not []Right
	}{
		{"a teacher", Inputs{Roles: []string{"subject_teacher"}}, nil, []Right{View}},
		{"the registrar", Inputs{Roles: []string{"registrar"}}, nil, []Right{View, Export}},
		{"a deputy", Inputs{Roles: []string{"deputy"}}, nil, []Right{View}},
		{"the head teacher", Inputs{Roles: []string{"headteacher"}}, []Right{View, Export, Approve, Policies}, changing},
		{"the director", Inputs{Roles: []string{"class_teacher"}, Profiles: []string{"director"}}, []Right{View, Export, Approve, Policies}, changing},
		{"the bursar", Inputs{Roles: []string{"class_teacher"}, Profiles: []string{"bursar"}}, Operating, []Right{Approve, Policies}},
		{"a disabled template", Inputs{Roles: []string{"class_teacher"}, Profiles: []string{"accounts_clerk", "assistant_bursar"}}, nil, []Right{View}},
		{"a bursar without a school staff role", Inputs{Profiles: []string{"bursar"}}, nil, []Right{View}},
		{"the head teacher can't also be the bursar", Inputs{Roles: []string{"headteacher"}, Profiles: []string{"bursar"}}, []Right{View}, append([]Right{Approve, Policies}, changing...)},
		{"the director can't also be the bursar", Inputs{Roles: []string{"class_teacher"}, Profiles: []string{"director", "bursar"}}, []Right{View}, append([]Right{Approve, Policies}, changing...)},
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

func TestProfilesAndConflicts(t *testing.T) {
	for _, key := range []string{"director", "bursar"} {
		if p, ok := ProfileOf(key); !ok || !p.Grantable {
			t.Errorf("%s is given to staff", key)
		}
	}
	for _, key := range []string{"assistant_bursar", "accounts_clerk"} {
		if p, ok := ProfileOf(key); !ok || p.Grantable {
			t.Errorf("%s exists as a template but isn't given", key)
		}
	}
	if _, ok := ProfileOf("cashier"); ok {
		t.Error("the old cashier profile is gone")
	}
	if msg := Conflict([]string{"headteacher"}, []string{"bursar"}); msg == "" {
		t.Error("the head teacher made bursar is refused")
	}
	if msg := Conflict([]string{"class_teacher"}, []string{"director", "bursar"}); msg == "" {
		t.Error("the director made bursar is refused")
	}
	if msg := Conflict([]string{"class_teacher"}, []string{"bursar"}); msg != "" {
		t.Errorf("a teacher made bursar is fine: %s", msg)
	}
	for _, r := range Operating {
		if !slices.Contains(AllRights, r) {
			t.Errorf("unknown right %s", r)
		}
	}
}
