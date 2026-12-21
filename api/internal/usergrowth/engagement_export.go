package usergrowth

import (
	"encoding/csv"
	"fmt"
	"net/http"
	"strconv"

	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/command"
)

const (
	// smallGroup is the fewest people an export counts: fewer could tell someone who they are.
	smallGroup = 5
	withheld   = "<5"
)

// exportEngagement answers the page's figures, as it is filtered, as a CSV with nobody in it, once the export and its
// reason are in the platform's log.
func (h *Handler) exportEngagement(w http.ResponseWriter, r *http.Request) {
	reason, err := readReason(r)
	if err != nil {
		fail(w, "engagement export", err)
		return
	}
	e, err := h.readEngagement(r)
	if err != nil {
		fail(w, "engagement export", err)
		return
	}
	if err := h.inTx(r.Context(), func(tx pgx.Tx) error {
		_, err := command.RecordAudit(tx, r, "Report", "Exported engagement report", fmt.Sprintf("%d days to %s: %s", e.Days, e.Through, reason))
		return err
	}); err != nil {
		fail(w, "engagement export", err)
		return
	}
	w.Header().Set("Content-Type", "text/csv; charset=utf-8")
	w.Header().Set("Content-Disposition", `attachment; filename="maple-engagement-`+e.Through+`.csv"`)
	out := csv.NewWriter(w)
	// A failed write means the reader has gone.
	_ = out.WriteAll(engagementRows(e))
}

// people is a count of people as an export gives it.
func people(n int64) string {
	if n > 0 && n < smallGroup {
		return withheld
	}
	return strconv.FormatInt(n, 10)
}

// engagementRows are the report's lines. A rate is left out where the people it is about are too few to count.
func engagementRows(e Engagement) [][]string {
	rows := [][]string{{"Section", "Item", "Measure", "Value"}}
	add := func(section, item, measure, value string) {
		rows = append(rows, []string{section, item, measure, value})
	}
	rate := func(section, item, measure string, of int64, v *float64) {
		switch {
		case of > 0 && of < smallGroup:
			add(section, item, measure, withheld)
		case v == nil:
			add(section, item, measure, "")
		default:
			add(section, item, measure, strconv.FormatFloat(*v, 'f', -1, 64))
		}
	}
	period := fmt.Sprintf("%d days to %s", e.Days, e.Through)
	add("Active people", e.Through, "Daily", people(e.Daily))
	add("Active people", "7 days to "+e.Through, "Weekly", people(e.Weekly))
	add("Active people", "30 days to "+e.Through, "Monthly", people(e.Monthly))
	if r := e.Rates; r != nil {
		rate("Engagement", period, "Stickiness %", e.Monthly, r.Stickiness)
		rate("Engagement", period, "Median study minutes a day", e.Monthly, r.StudyMinutes)
		rate("Engagement", "7 days to "+e.Through, "Active days a week", e.Weekly, r.ActiveDays)
		rate("Engagement", period, "Live attendance %", e.Monthly, r.LiveAttendance)
		for _, b := range r.Frequency {
			rate("Days active in the week", b.Key+" days", "People %", e.Weekly, b.Pct)
		}
		if r.Mastery.Learners != nil && r.Mastery.Flagged != nil {
			add("Engagement and mastery", period, "Assessed learners", people(int64(*r.Mastery.Learners)))
			add("Engagement and mastery", period, "High effort, low mastery", people(int64(*r.Mastery.Flagged)))
		}
	}
	for i, p := range e.Products {
		add("Product usage", p.Key, "People", people(p.Users))
		if e.Rates == nil || i >= len(e.Rates.Products) {
			continue
		}
		x := e.Rates.Products[i]
		rate("Product usage", p.Key, "Usage rate %", p.Users, x.UsageRate)
		rate("Product usage", p.Key, "Minutes a visit", p.Users, x.Minutes)
		rate("Product usage", p.Key, "Visits a person", p.Users, x.Visits)
		rate("Product usage", p.Key, "Change in people %", p.Users, x.Change)
	}
	add("Teachers and parents", period, "Lessons hosted", strconv.FormatInt(e.Lessons, 10))
	add("Teachers and parents", period, "Parent replies", people(e.Replies))
	if r := e.Rates; r != nil {
		rate("Teachers and parents", period, "Grading turnaround hours", 0, r.GradingHours.Value)
		rate("Teachers and parents", period, "Digest opens %", 0, r.DigestOpens.Value)
	}
	for _, d := range e.Trend {
		add("Activity by day", d.Day, "Daily", people(d.Daily))
		add("Activity by day", d.Day, "Weekly", people(d.Weekly))
		add("Activity by day", d.Day, "Monthly", people(d.Monthly))
	}
	return rows
}
