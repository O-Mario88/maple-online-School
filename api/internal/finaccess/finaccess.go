// Package finaccess decides what a person may do with a school's money, under Maple's strict finance policy
// (institutional roles spec §6–7, which replaces the configurable profiles of spec part O §62):
//
//   - the Director (proprietor) and the Head Teacher read the books, the reports and the audit trail, record the
//     independent authorization high-risk items need, and decide who the Bursar is; they never change accounting
//     records, execute transactions or post;
//   - the Bursar/Accountant is the only operating finance position: fees, invoices, payments, receipts, income and
//     expenses, payables, reconciliation, budgets, journals, the chart of accounts, payroll, reports and period
//     closing, but never the authorization of their own high-risk items;
//   - every other position, however senior (deputies, Director of Studies, registrar, HR, ICT, teachers), has no
//     finance access at all. Assistant Bursar and Accounts Clerk exist as templates that grant nothing until a
//     revised finance policy is approved.
//
// A person can't hold both an oversight position and the Bursar's: the combination is refused.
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
	View   Right = "view"
	Create Right = "create"
	Edit   Right = "edit"
	// Approve records the independent authorization a high-risk item needs; it changes no accounting record.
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

// Operating are the Bursar's rights: everything that changes the books, except authorizing and policies.
var Operating = []Right{View, Create, Edit, Post, Refund, Reconcile, Close, Payroll, Export}

// Oversight are the Director's and Head Teacher's rights: read, export, authorize, decide who the Bursar is.
var Oversight = []Right{View, Export, Approve, Policies}

// Profile is a finance position a school gives one of its staff.
type Profile struct {
	Key       string
	Name      string
	Rights    []Right
	Grantable bool
}

// Profiles are the finance positions; the disabled templates grant nothing and can't be given.
var Profiles = []Profile{
	{"director", "School Director / Proprietor", Oversight, true},
	{"bursar", "Bursar / Accountant", Operating, true},
	{"assistant_bursar", "Assistant Bursar", nil, false},
	{"accounts_clerk", "Accounts Clerk", nil, false},
}

// ProfileOf answers the named profile.
func ProfileOf(key string) (Profile, bool) {
	i := slices.IndexFunc(Profiles, func(p Profile) bool { return p.Key == key })
	if i < 0 {
		return Profile{}, false
	}
	return Profiles[i], true
}

// Conflict answers why a person with these school roles can't hold these finance profiles together, or "".
func Conflict(schoolRoles, profiles []string) string {
	if !slices.Contains(profiles, "bursar") {
		return ""
	}
	switch {
	case slices.Contains(schoolRoles, "headteacher"):
		return "The head teacher oversees the books and can't also be the Bursar."
	case slices.Contains(profiles, "director"):
		return "The Director oversees the books and can't also be the Bursar."
	}
	return ""
}

// Access is what one person may do with one school's money.
type Access struct {
	School   int64    `json:"-"`
	Profiles []string `json:"profiles"`
	Rights   []Right  `json:"rights"`
	// Conflict says why the person's positions were refused together; they then only read.
	Conflict string `json:"conflict"`
}

// Can reports whether the access allows the right.
func (a Access) Can(r Right) bool { return slices.Contains(a.Rights, r) }

// Inputs are the facts Resolve decides from.
type Inputs struct {
	// Roles the person holds at the school.
	Roles []string
	// Profiles are the finance positions the person holds there.
	Profiles []string
}

// Resolve works out a person's rights at a school. Only the school's own staff hold any, and by default none.
func Resolve(in Inputs) Access {
	a := Access{Profiles: []string{}, Rights: []Right{}}
	if !slices.ContainsFunc(in.Roles, func(r string) bool { return slices.Contains(roles.Staff, r) }) {
		return a
	}
	a.Profiles = append(a.Profiles, in.Profiles...)
	if a.Conflict = Conflict(in.Roles, in.Profiles); a.Conflict != "" {
		a.Rights = []Right{View}
		return a
	}
	held := map[Right]bool{}
	if slices.Contains(in.Roles, "headteacher") {
		for _, r := range Oversight {
			held[r] = true
		}
	}
	for _, key := range in.Profiles {
		if p, ok := ProfileOf(key); ok && p.Grantable {
			for _, r := range p.Rights {
				held[r] = true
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

// Load reads what the person may do with the school's money.
func Load(ctx context.Context, q *dbgen.Queries, school, user int64) (Access, error) {
	held, err := q.AttendanceViewerRoles(ctx, dbgen.AttendanceViewerRolesParams{InstitutionID: school, UserID: user})
	if err != nil {
		return Access{}, fmt.Errorf("school roles: %w", err)
	}
	in := Inputs{Roles: held}
	if in.Profiles, err = q.FinanceProfilesOf(ctx, dbgen.FinanceProfilesOfParams{SchoolID: school, UserID: user}); err != nil {
		return Access{}, fmt.Errorf("finance profiles: %w", err)
	}
	a := Resolve(in)
	a.School = school
	return a, nil
}
