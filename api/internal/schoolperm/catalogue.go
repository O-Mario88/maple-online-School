// Package schoolperm keeps each school's permission switches (School admin › Settings) and checks them on every
// request they cover (docs/school-settings-permissions.md, Edwin's decision of 14 Dec 2026).
//
// A switch belongs to a position at the school: a membership role, or a finance position under the strict finance
// policy (internal/finaccess). Every permission has a ceiling, the positions Maple's own checks already let do it.
// Inside the ceiling a switch starts on and a school may turn it off; outside it the switch is locked off with the
// reason. So the switches only ever take access away, and a school that never changes one keeps today's behaviour.
package schoolperm

import (
	"slices"

	"github.com/O-Mario88/maple-online-School/api/internal/roles"
)

// Position is a post a person holds at a school.
type Position struct {
	Key  string `json:"key"`
	Name string `json:"name"`
	// Finance positions come from the finance policy; the rest are membership roles.
	Finance bool `json:"finance"`
	// Template positions exist in the finance policy but grant nothing yet.
	Template bool `json:"template"`
}

// Positions in the order the page lists them.
var Positions = []Position{
	{Key: "headteacher", Name: "Principal"},
	{Key: "deputy", Name: "Deputy Head"},
	{Key: "dos", Name: "Director of Studies"},
	{Key: "exam_officer", Name: "Examinations Officer"},
	{Key: "ict_admin", Name: "ICT Administrator"},
	{Key: "class_teacher", Name: "Class Teacher"},
	{Key: "subject_teacher", Name: "Subject Teacher"},
	{Key: "librarian", Name: "Librarian"},
	{Key: "counselor", Name: "Counsellor"},
	{Key: "registrar", Name: "Registrar"},
	{Key: "director", Name: "Director", Finance: true},
	{Key: "bursar", Name: "Bursar", Finance: true},
	{Key: "assistant_bursar", Name: "Assistant Bursar", Finance: true, Template: true},
	{Key: "accounts_clerk", Name: "Accounts Assistant", Finance: true, Template: true},
}

// PositionOf answers the named position.
func PositionOf(key string) (Position, bool) {
	i := slices.IndexFunc(Positions, func(p Position) bool { return p.Key == key })
	if i < 0 {
		return Position{}, false
	}
	return Positions[i], true
}

// Permission is one switch on the page.
type Permission struct {
	Key   string `json:"key"`
	Area  string `json:"area"`
	Label string `json:"label"`
	// Ceiling is every position Maple's own checks let do this; no switch can reach further.
	Ceiling []string `json:"-"`
	// why says why a position outside the ceiling can't have it.
	why func(position string) string
	// Pending names what isn't built yet, when nothing in Maple does this today: the switch is kept for when it is.
	Pending string `json:"pending,omitempty"`
}

// Locked answers why the position can't have the permission, or "" when the school may switch it.
func (p Permission) Locked(position string) string {
	if pos, ok := PositionOf(position); ok && pos.Template {
		return "This finance position grants nothing until Maple's finance policy allows it."
	}
	if slices.Contains(p.Ceiling, position) {
		return ""
	}
	return p.why(position)
}

// Areas in the design's order.
var Areas = []string{"Academic", "Finance", "Students", "Reports", "Communication", "Settings"}

var (
	financeReaders = []string{"headteacher", "director", "bursar"}
	bursarOnly     = []string{"bursar"}
	financeOnly    = []string{"director", "bursar", "assistant_bursar", "accounts_clerk"}
)

// readsMoney explains the finance policy's readers.
func readsMoney(string) string {
	return "Under Maple's finance policy only the Director, Principal and Bursar see the school's money."
}

// operatesMoney explains that only the Bursar changes the books.
func operatesMoney(position string) string {
	if position == "headteacher" || position == "director" {
		return "The Director and Principal oversee the books; only the Bursar operates them."
	}
	return "Under Maple's finance policy only the Bursar operates the school's books."
}

// schoolRole explains a school permission a position doesn't reach.
func schoolRole(who string) func(string) string {
	return func(position string) string {
		if slices.Contains(financeOnly, position) {
			return "Finance positions only cover the school's money; this comes with a school role."
		}
		return "Only " + who + " can do this in Maple."
	}
}

func with(lists ...[]string) []string {
	out := []string{}
	for _, l := range lists {
		for _, x := range l {
			if !slices.Contains(out, x) {
				out = append(out, x)
			}
		}
	}
	return out
}

// Permissions are the page's switches, area by area as the design lists them.
var Permissions = []Permission{
	{Key: "finance.fees_view", Area: "Finance", Label: "View fee structures and collection reports", Ceiling: financeReaders, why: readsMoney},
	{Key: "finance.payments", Area: "Finance", Label: "Record and confirm student payments", Ceiling: bursarOnly, why: operatesMoney},
	{Key: "finance.refunds", Area: "Finance", Label: "Process refunds and adjustments", Ceiling: bursarOnly, why: operatesMoney},
	{Key: "finance.payables", Area: "Finance", Label: "Manage vendor payments (accounts payable)", Ceiling: bursarOnly, why: operatesMoney},
	{Key: "finance.reports", Area: "Finance", Label: "Access accounting reports", Ceiling: financeReaders, why: readsMoney},
	{Key: "finance.reconcile", Area: "Finance", Label: "Manage bank reconciliation", Ceiling: bursarOnly, why: operatesMoney},
	{Key: "finance.chart", Area: "Finance", Label: "Edit chart of accounts", Ceiling: bursarOnly, why: operatesMoney},
	{Key: "finance.payroll", Area: "Finance", Label: "Manage staff payroll", Ceiling: bursarOnly, why: operatesMoney},

	{Key: "academic.view_marks", Area: "Academic", Label: "View marks and report cards", Ceiling: with(roles.Staff), why: schoolRole("the school's staff")},
	{Key: "academic.moderate", Area: "Academic", Label: "Moderate and approve marks", Ceiling: []string{"headteacher", "deputy", "dos", "exam_officer"}, why: schoolRole("the Principal, Deputy Head, Director of Studies and Examinations Officer"), Pending: "Takes effect when Report Cards' moderation is built."},
	{Key: "academic.timetable", Area: "Academic", Label: "Edit the timetable", Ceiling: with(roles.Leaders), why: schoolRole("the school's leaders")},
	{Key: "academic.publish", Area: "Academic", Label: "Publish report cards", Ceiling: with(roles.Leaders), why: schoolRole("the school's leaders")},

	{Key: "students.view", Area: "Students", Label: "View student profiles", Ceiling: with(roles.Leaders, []string{"class_teacher", "subject_teacher"}), why: schoolRole("class teachers and the school's leaders")},
	{Key: "students.edit", Area: "Students", Label: "Edit student records", Ceiling: with(roles.Leaders), why: schoolRole("the school's leaders")},
	{Key: "students.import", Area: "Students", Label: "Import rosters", Ceiling: with(roles.Leaders, roles.Office), why: schoolRole("the school's leaders and registrar")},

	{Key: "reports.finance_view", Area: "Reports", Label: "View finance reports", Ceiling: financeReaders, why: readsMoney},
	{Key: "reports.export", Area: "Reports", Label: "Export reports", Ceiling: financeReaders, why: readsMoney},

	{Key: "communication.fee_reminders", Area: "Communication", Label: "Send fee reminders to parents", Ceiling: bursarOnly, why: operatesMoney},
	{Key: "communication.announcements", Area: "Communication", Label: "Send school announcements", Ceiling: with(roles.Leaders), why: schoolRole("the school's leaders"), Pending: "Takes effect when school-wide announcements are built."},

	{Key: "settings.users", Area: "Settings", Label: "Manage users", Ceiling: with(roles.Leaders), why: schoolRole("the school's leaders")},
	{Key: "settings.subscription", Area: "Settings", Label: "Change school subscription", Ceiling: []string{"headteacher", "deputy"}, why: schoolRole("the Principal and Deputy Head")},
}

// PermissionOf answers the permission with this key.
func PermissionOf(key string) (Permission, bool) {
	i := slices.IndexFunc(Permissions, func(p Permission) bool { return p.Key == key })
	if i < 0 {
		return Permission{}, false
	}
	return Permissions[i], true
}

// refused reports whether a person holding these positions is refused the permission, given the positions the
// school switched it off for: only when every position they hold that reaches it is off. A person with no such
// position is left to the handler's own check.
func refused(p Permission, held, off []string) bool {
	reaching := 0
	for _, pos := range held {
		if p.Locked(pos) != "" {
			continue
		}
		if !slices.Contains(off, pos) {
			return false
		}
		reaching++
	}
	return reaching > 0
}
