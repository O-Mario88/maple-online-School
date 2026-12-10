// Package finaccess decides what a person may do with a school's money (spec part O §62): view the books, create
// and edit transactions, approve, post, refund, reconcile, close periods, see payroll, export reports and manage
// the finance team's access.
//
// Until a school gives anyone a finance profile, its rights follow the school roles as Maple always did: the head
// teacher, deputy and registrar keep the books. Once it has a finance team, only profiles grant rights; the head
// teacher keeps sight of the books and of who may do what, and does more only with a profile that allows it.
package finaccess

import (
	"context"
	"fmt"
	"slices"

	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
	"github.com/O-Mario88/maple-online-School/api/internal/roles"
)

// Right is one thing a person may do with a school's money.
type Right string

const (
	View      Right = "view"
	Create    Right = "create"
	Edit      Right = "edit"
	Approve   Right = "approve"
	Post      Right = "post"
	Refund    Right = "refund"
	Reconcile Right = "reconcile"
	Close     Right = "close"
	Payroll   Right = "payroll"
	Export    Right = "export"
	Policies  Right = "policies"
)

// AllRights in the order they are shown.
var AllRights = []Right{View, Create, Edit, Approve, Post, Refund, Reconcile, Close, Payroll, Export, Policies}

// Profile is a set of rights a school gives its finance staff.
type Profile struct {
	Key      string
	Name     string
	Defaults []Right
}

// Profiles are the seven a school may give, with what each allows until the school changes it (the spec's
// recommended matrix).
var Profiles = []Profile{
	{"director", "School Owner or Director", []Right{View, Approve, Close, Payroll, Export, Policies}},
	{"finance_manager", "Finance Manager", []Right{View, Create, Edit, Approve, Post, Refund, Reconcile, Close, Payroll, Export}},
	{"accountant", "Accountant", []Right{View, Create, Edit, Post, Refund, Reconcile, Close, Payroll, Export}},
	{"bursar", "Bursar", []Right{View, Create, Edit, Export}},
	{"cashier", "Cashier", []Right{View, Create}},
	{"approver", "Financial Approver", []Right{View, Approve}},
	{"auditor", "Auditor", []Right{View, Export}},
}

// ProfileOf answers the named profile.
func ProfileOf(key string) (Profile, bool) {
	i := slices.IndexFunc(Profiles, func(p Profile) bool { return p.Key == key })
	if i < 0 {
		return Profile{}, false
	}
	return Profiles[i], true
}

// Before a finance team is set up, the school roles' rights.
var legacy = map[string][]Right{
	"headteacher": AllRights,
	"deputy":      {View, Create, Edit, Approve, Post, Refund, Reconcile, Close, Payroll, Export},
	"registrar":   {View, Create, Edit, Post, Refund, Reconcile, Payroll, Export},
}

// What the head teacher always keeps once a team is set up.
var headKeeps = []Right{View, Policies}

// Access is what one person may do with one school's money.
type Access struct {
	School   int64    `json:"-"`
	Team     bool     `json:"team"`
	Profiles []string `json:"profiles"`
	Rights   []Right  `json:"rights"`
}

// Can reports whether the access allows the right.
func (a Access) Can(r Right) bool { return slices.Contains(a.Rights, r) }

// Inputs are the facts Resolve decides from.
type Inputs struct {
	// Roles the person holds at the school.
	Roles []string
	// Team is true once the school has given anyone a finance profile.
	Team bool
	// Profiles the person holds there.
	Profiles []string
	// Custom is the school's own version of a profile's rights.
	Custom map[string][]Right
}

// Resolve works out a person's rights at a school. Only the school's own staff hold any.
func Resolve(in Inputs) Access {
	a := Access{Team: in.Team, Profiles: []string{}, Rights: []Right{}}
	if !slices.ContainsFunc(in.Roles, func(r string) bool { return slices.Contains(roles.Staff, r) }) {
		return a
	}
	a.Profiles = append(a.Profiles, in.Profiles...)
	held := map[Right]bool{}
	add := func(rs []Right) {
		for _, r := range rs {
			held[r] = true
		}
	}
	if !in.Team {
		for _, role := range in.Roles {
			add(legacy[role])
		}
	} else {
		if slices.Contains(in.Roles, "headteacher") {
			add(headKeeps)
		}
		for _, key := range in.Profiles {
			if rs, ok := in.Custom[key]; ok {
				add(rs)
			} else if p, ok := ProfileOf(key); ok {
				add(p.Defaults)
			}
		}
	}
	for _, r := range AllRights {
		if held[r] {
			a.Rights = append(a.Rights, r)
		}
	}
	return a
}

// ParseRights checks names of rights and answers them in their usual order, each once.
func ParseRights(names []string) ([]Right, error) {
	seen := map[Right]bool{}
	for _, n := range names {
		r := Right(n)
		if !slices.Contains(AllRights, r) {
			return nil, fmt.Errorf("unknown right %q", n)
		}
		seen[r] = true
	}
	out := []Right{}
	for _, r := range AllRights {
		if seen[r] {
			out = append(out, r)
		}
	}
	return out, nil
}

// Custom answers the school's own versions of its profiles.
func Custom(ctx context.Context, q *dbgen.Queries, school int64) (map[string][]Right, error) {
	rows, err := q.FinanceProfileRights(ctx, school)
	if err != nil {
		return nil, fmt.Errorf("profile rights: %w", err)
	}
	out := map[string][]Right{}
	for _, c := range rows {
		rs, _ := ParseRights(c.Rights)
		out[c.Profile] = rs
	}
	return out, nil
}

// Load reads what the person may do with the school's money.
func Load(ctx context.Context, q *dbgen.Queries, school, user int64) (Access, error) {
	held, err := q.AttendanceViewerRoles(ctx, dbgen.AttendanceViewerRolesParams{InstitutionID: school, UserID: user})
	if err != nil {
		return Access{}, fmt.Errorf("school roles: %w", err)
	}
	in := Inputs{Roles: held}
	if in.Team, err = q.FinanceTeamSetUp(ctx, school); err != nil {
		return Access{}, fmt.Errorf("finance team: %w", err)
	}
	if in.Team {
		if in.Profiles, err = q.FinanceProfilesOf(ctx, dbgen.FinanceProfilesOfParams{SchoolID: school, UserID: user}); err != nil {
			return Access{}, fmt.Errorf("finance profiles: %w", err)
		}
		if in.Custom, err = Custom(ctx, q, school); err != nil {
			return Access{}, err
		}
	}
	a := Resolve(in)
	a.School = school
	return a, nil
}
