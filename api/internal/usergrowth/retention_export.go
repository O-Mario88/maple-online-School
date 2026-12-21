package usergrowth

import (
	"encoding/csv"
	"fmt"
	"net/http"
	"strconv"

	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/command"
)

var (
	cohortMarks = []string{"Day 1", "Day 7", "Day 14", "Day 30", "Day 60", "Day 90", "Second term"}
	reasonNames = map[string]string{
		"class": "Never joined a class", "assignment": "Stalled assignment", "checkout": "Checkout (payment)", "access": "Connectivity (access)", "": "Not known",
	}
)

// exportRetention answers the page's figures, as it is filtered, as a CSV with nobody in it, once the export and its
// reason are in the platform's log.
func (h *Handler) exportRetention(w http.ResponseWriter, r *http.Request) {
	reason, err := readReason(r)
	if err != nil {
		fail(w, "retention export", err)
		return
	}
	x, err := h.readRetention(r)
	if err != nil {
		fail(w, "retention export", err)
		return
	}
	if err := h.inTx(r.Context(), func(tx pgx.Tx) error {
		_, err := command.RecordAudit(tx, r, "Report", "Exported retention report", fmt.Sprintf("%d days to %s: %s", x.Days, x.Through, reason))
		return err
	}); err != nil {
		fail(w, "retention export", err)
		return
	}
	w.Header().Set("Content-Type", "text/csv; charset=utf-8")
	w.Header().Set("Content-Disposition", `attachment; filename="maple-retention-`+x.Through+`.csv"`)
	out := csv.NewWriter(w)
	// A failed write means the reader has gone.
	_ = out.WriteAll(retentionRows(x))
}

// share is a rate as an export gives it, blank while it isn't known.
func share(v *float64) string {
	if v == nil {
		return ""
	}
	return strconv.FormatFloat(*v, 'f', -1, 64)
}

// retentionRows are the report's lines. The analytics service gives no rate for a group too small to count.
func retentionRows(x Retention) [][]string {
	rows := [][]string{{"Section", "Item", "Measure", "Value"}}
	add := func(section, item, measure, value string) {
		rows = append(rows, []string{section, item, measure, value})
	}
	period := fmt.Sprintf("%d days to %s", x.Days, x.Through)
	add("Growth", period, "New", people(x.New))
	add("Growth", period, "Resurrected", people(x.Returned))
	add("Growth", period, "Lost", people(x.Lost))
	add("Growth", period, "Net growth", strconv.FormatInt(x.Net, 10))
	r := x.Rates
	if r == nil {
		return rows
	}
	add("Growth", period, "Churn %", share(r.Churn))
	for _, k := range r.Kept {
		add("Retention", period, fmt.Sprintf("Day %d %%", k.Day), share(k.Pct))
	}
	for _, c := range r.Cohorts {
		item := c.Start + " to " + c.End
		add("Cohorts", item, "People", people(c.Size))
		for i, v := range c.Kept {
			if i < len(cohortMarks) {
				add("Cohorts", item, cohortMarks[i]+" %", share(v))
			}
		}
	}
	for _, c := range r.Curves {
		add("Curves", c.Key, "People", people(c.People))
		for i, v := range c.Kept {
			if i < len(cohortMarks) {
				add("Curves", c.Key, cohortMarks[i]+" %", share(v))
			}
		}
	}
	add("Trial conversion", period, "Paid %", share(r.Trial.Value))
	for _, p := range r.Trial.Points {
		add("Trial conversion", p.Day, "People", people(p.People))
		add("Trial conversion", p.Day, "Paid %", share(&p.Pct))
	}
	for _, t := range r.Renewal.Terms {
		add("School term renewal", fmt.Sprintf("Term %d %d", t.Term, t.Year), "Returned %", share(t.Pct))
	}
	for _, c := range r.Reasons {
		add("Why people left", reasonNames[c.Key], "People", people(c.People))
		add("Why people left", reasonNames[c.Key], "Share %", share(c.Pct))
	}
	return rows
}
