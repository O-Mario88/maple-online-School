package schoolperm

import (
	"net/http"
	"net/url"
	"regexp"
	"slices"
	"strconv"
)

// route is one or more API requests a permission covers. The school comes from the path, from ?school=, or by
// looking up the record the path names; when none says, the guard checks every school where the person works.
type route struct {
	methods []string
	pattern *regexp.Regexp
	perm    string
	// lookup names the record whose school the path's id gives (see lookups).
	lookup string
	// action and kind describe a change for the school's activity log; reads have none.
	action, kind string
}

var (
	reads   = []string{http.MethodGet}
	changes = []string{http.MethodPost, http.MethodPut, http.MethodPatch, http.MethodDelete}
	all     = []string{http.MethodGet, http.MethodPost, http.MethodPut, http.MethodPatch, http.MethodDelete}
	post    = []string{http.MethodPost}
)

const (
	finance = `^/api/v1/finance/`
	books   = `^/api/v1/schools/(?P<school>\d+)/books/`
)

func at(methods []string, pattern, perm string, more ...string) route {
	r := route{methods: methods, pattern: regexp.MustCompile(pattern), perm: perm}
	if len(more) > 0 {
		r.action = more[0]
	}
	if len(more) > 1 {
		r.kind = more[1]
	}
	if len(more) > 2 {
		r.lookup = more[2]
	}
	return r
}

// routes are matched in order; the first that fits decides.
var routes = []route{
	// Fees and payments (internal/finance).
	at(reads, finance+`(fee-items|invoices|payments|installments|bursaries|brought-forward)/$`, "finance.fees_view"),
	at(reads, finance+`(invoices|payments)/\d+/$`, "finance.fees_view"),
	at(reads, finance+`students/\d+/(statement|ledger)/$`, "finance.fees_view"),
	at(post, finance+`payments/$`, "finance.payments", "Recorded a payment", "payments"),
	at(post, finance+`invoices/\d+/pay-link/$`, "finance.payments", "Sent a payment link", "payments"),
	at(post, finance+`invoices/\d+/adjust/$`, "finance.refunds", "Adjusted an invoice", "payments"),
	at(post, finance+`invoices/\d+/void/$`, "finance.refunds", "Voided an invoice", "payments"),
	at(post, finance+`payments/\d+/reverse/$`, "finance.refunds", "Reversed a payment", "payments"),
	at(post, finance+`reminders/$`, "communication.fee_reminders", "Sent fee reminders", "payments"),
	at(reads, finance+`summary/$`, "reports.finance_view"),
	at(reads, finance+`(export\.csv|students/\d+/ledger/export/)$`, "reports.export"),

	// The school's books (internal/schoolbooks).
	at(all, books+`(bills|suppliers|payables)(/.*)?$`, "finance.payables", "Updated supplier bills", "payments"),
	at(all, books+`bank(/.*)?$`, "finance.reconcile", "Updated the bank reconciliation", "payments"),
	at(changes, books+`(accounts|groups)(/.*)?$`, "finance.chart", "Changed the chart of accounts", "payments"),
	at(all, books+`payroll(/.*)?$`, "finance.payroll", "Updated the payroll", "payments"),
	at(reads, books+`tax/year-pack\.zip$`, "reports.export"),
	at(reads, books+`(reports/[a-z-]+|overview)/$`, "finance.reports"),

	// Timetable, marks and report cards (internal/timetable, internal/reports).
	at(post, `^/api/v1/scheduling/timetable/$`, "academic.timetable", "Updated the timetable", "records"),
	at([]string{http.MethodDelete}, `^/api/v1/scheduling/timetable/(?P<id>\d+)/$`, "academic.timetable", "Updated the timetable", "records", "slot"),
	at(changes, `^/api/v1/schools/(?P<school>\d+)/timetable/`, "academic.timetable", "Updated the timetable", "records"),
	at(reads, `^/api/v1/grading/(subjects|reports|constructs|sheet)/$`, "academic.view_marks"),
	at(reads, `^/api/v1/grading/reports/(?P<id>\d+)/$`, "academic.view_marks", "", "", "report"),
	at([]string{http.MethodPatch}, `^/api/v1/grading/reports/(?P<id>\d+)/$`, "academic.publish", "Updated a report card", "records", "report"),
	at(reads, `^/api/v1/schools/(?P<school>\d+)/report-cards/(marks\.csv|cards/\d+(/|\.pdf))?$`, "academic.view_marks"),
	at([]string{http.MethodPut}, `^/api/v1/schools/(?P<school>\d+)/report-cards/stamps/$`, "academic.view_marks", "Set a report card signature or seal", "records"),
	at([]string{http.MethodPut, http.MethodPost}, `^/api/v1/schools/(?P<school>\d+)/report-cards/marks/(import/)?$`, "academic.view_marks", "Entered marks", "records"),
	at(post, `^/api/v1/schools/(?P<school>\d+)/report-cards/moderations/$`, "academic.moderate", "Moderated a mark", "records"),
	at(post, `^/api/v1/schools/(?P<school>\d+)/report-cards/corrections/$`, "academic.publish", "Corrected a published report card", "records"),
	at(post, `^/api/v1/schools/(?P<school>\d+)/report-cards/signoffs/$`, "academic.view_marks", "Signed off a class's marks", "records"),
	at(post, `^/api/v1/schools/(?P<school>\d+)/report-cards/publish/$`, "academic.publish", "Published report cards", "records"),

	// Learners (internal/school, internal/rosterimport).
	at(reads, `^/api/v1/classes/(?P<id>\d+)/roster/$`, "students.view", "", "", "class"),
	at(reads, `^/api/v1/class-enrollments/$`, "students.view"),
	at(post, `^/api/v1/class-enrollments/$`, "students.edit", "Enrolled a student", "records"),
	at([]string{http.MethodDelete}, `^/api/v1/class-enrollments/(?P<id>\d+)/$`, "students.edit", "Removed a student from a class", "records", "enrollment"),
	at(reads, `^/api/v1/schools/(?P<school>\d+)/learners/$`, "students.view"),
	at([]string{http.MethodPut}, `^/api/v1/schools/(?P<school>\d+)/learners/\d+/class/$`, "students.edit", "Put a student in a class", "records"),
	at(post, `^/api/v1/schools/(?P<school>\d+)/learners/\d+/departure/$`, "students.edit", "Recorded a student's last day", "records"),
	at([]string{http.MethodDelete}, `^/api/v1/schools/(?P<school>\d+)/learners/\d+/departure/$`, "students.edit", "Kept a student at the school", "records"),
	at(reads, `^/api/v1/schools/(?P<school>\d+)/learners/\d+/transfer-letter\.pdf$`, "students.view"),
	at(post, `^/api/v1/schools/(?P<school>\d+)/learner-invitations/$`, "students.edit", "Invited a student", "records"),
	at(reads, `^/api/v1/schools/(?P<school>\d+)/learner-plans/$`, "students.view"),
	at([]string{http.MethodPut}, `^/api/v1/schools/(?P<school>\d+)/learner-plans/phones/\d+/$`, "students.edit", "Changed a parent's phone number", "records"),
	at(post, `^/api/v1/schools/(?P<school>\d+)/learner-plans/requests/$`, "students.edit", "Asked for payment of learners' plans", "payments"),
	at(reads, `^/api/v1/schools/(?P<school>\d+)/year-move/$`, "students.view"),
	at(post, `^/api/v1/schools/(?P<school>\d+)/year-move/$`, "students.edit", "Moved students up a class", "records"),
	at(reads, `^/api/v1/schools/(?P<school>\d+)/promotion/(classes/\d+/(learners/\d+/study/)?|rules/\d+/|review-requests/)?$`, "students.view"),
	at([]string{http.MethodPut}, `^/api/v1/schools/(?P<school>\d+)/promotion/classes/\d+/recommendations/$`, "students.view", "Recommended what happens to students at the end of the year", "records"),
	at(post, `^/api/v1/schools/(?P<school>\d+)/promotion/classes/\d+/steps/$`, "students.view", "Took a step in a class's promotion review", "records"),
	at([]string{http.MethodPut}, `^/api/v1/schools/(?P<school>\d+)/promotion/rules/\d+/$`, "students.edit", "Set a class's promotion rules", "records"),
	at([]string{http.MethodPut}, `^/api/v1/schools/(?P<school>\d+)/later-checks/$`, "students.edit", "Set when learners show a skill again", "records"),
	at([]string{http.MethodPut}, `^/api/v1/schools/(?P<school>\d+)/promotion/review-requests/\d+/$`, "students.edit", "Answered a parent's request for a review", "records"),
	at(post, `^/api/v1/schools/(?P<school>\d+)/sign-in-badges/$`, "students.edit", "Made sign-in badges", "records"),
	at(all, `^/api/v1/schools/(?P<school>\d+)/roster-imports/`, "students.import", "Imported a roster", "records"),
	at(post, `^/api/v1/schools/(?P<school>\d+)/onboarding/classes/$`, "students.import", "Imported classes", "records"),

	// People and the plan (internal/institutions, internal/schoolplan, internal/onboarding).
	at(post, `^/api/v1/institutions/(?P<school>\d+)/bulk_invite/$`, "settings.users", "Added new users", "settings", "invite"),
	at([]string{http.MethodPatch}, `^/api/v1/institution-memberships/(?P<id>\d+)/$`, "settings.users", "Changed a person's access", "settings", "membership"),
	at(post, `^/api/v1/schools/(?P<school>\d+)/subscription/change/$`, "settings.subscription", "Changed the school's plan", "settings"),
	at([]string{http.MethodPut}, `^/api/v1/schools/(?P<school>\d+)/onboarding/plan/$`, "settings.subscription", "Chose the school's plan while setting up", "settings"),
	// The Settings page itself; its changes write their own, more exact, entries.
	at(all, `^/api/v1/schools/(?P<school>\d+)/settings/`, "settings.users"),
}

// matched is what a request is for: its permission, and its school or how to find it.
type matched struct {
	permission   Permission
	school       int64
	lookup       string
	id           int64
	action, kind string
}

// match finds the permission a request needs, if any.
func match(method, path, rawQuery string) (matched, bool) {
	for _, r := range routes {
		if !slices.Contains(r.methods, method) {
			continue
		}
		groups := r.pattern.FindStringSubmatch(path)
		if groups == nil {
			continue
		}
		p, _ := PermissionOf(r.perm)
		m := matched{permission: p, lookup: r.lookup}
		if method != http.MethodGet {
			m.action, m.kind = r.action, r.kind
		}
		if i := r.pattern.SubexpIndex("school"); i > 0 {
			m.school, _ = strconv.ParseInt(groups[i], 10, 64)
		} else if q, err := url.ParseQuery(rawQuery); err == nil && q.Get("school") != "" {
			m.school, _ = strconv.ParseInt(q.Get("school"), 10, 64)
		}
		if i := r.pattern.SubexpIndex("id"); i > 0 {
			m.id, _ = strconv.ParseInt(groups[i], 10, 64)
		}
		return m, true
	}
	return matched{}, false
}

// lookups find the school of the record a path names.
var lookups = map[string]string{
	"slot":       `SELECT institution_id FROM scheduling_timetableslot WHERE id = $1`,
	"report":     `SELECT institution_id FROM grading_reportcard WHERE id = $1`,
	"class":      `SELECT institution_id FROM classes_class WHERE id = $1`,
	"enrollment": `SELECT c.institution_id FROM classes_classenrollment e JOIN classes_class c ON c.id = e.enrolled_class_id WHERE e.id = $1`,
	"membership": `SELECT institution_id FROM institutions_institutionmembership WHERE id = $1`,
}
