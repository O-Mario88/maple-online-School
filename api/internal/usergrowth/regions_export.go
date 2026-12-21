package usergrowth

import (
	"encoding/csv"
	"fmt"
	"net/http"
	"strconv"
	"strings"

	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/command"
)

// exportRegions answers the page's figures as a CSV with nobody in it, once the export and its reason are in the
// platform's log.
func (h *Handler) exportRegions(w http.ResponseWriter, r *http.Request) {
	reason, err := readReason(r)
	if err != nil {
		fail(w, "regions export", err)
		return
	}
	x, err := h.readRegions(r)
	if err != nil {
		fail(w, "regions export", err)
		return
	}
	if err := h.inTx(r.Context(), func(tx pgx.Tx) error {
		_, err := command.RecordAudit(tx, r, "Report", "Exported regions report", fmt.Sprintf("%d days to %s: %s", x.Days, x.Through, reason))
		return err
	}); err != nil {
		fail(w, "regions export", err)
		return
	}
	w.Header().Set("Content-Type", "text/csv; charset=utf-8")
	w.Header().Set("Content-Disposition", `attachment; filename="maple-regions-`+x.Through+`.csv"`)
	out := csv.NewWriter(w)
	// A failed write means the reader has gone.
	_ = out.WriteAll(regionRows(x))
}

func whole(v *int64) string {
	if v == nil {
		return ""
	}
	return strconv.FormatInt(*v, 10)
}

func yesNo(v bool) string {
	if v {
		return "Yes"
	}
	return "No"
}

// regionRows are the report's lines.
func regionRows(x Regions) [][]string {
	rows := [][]string{{"Section", "Item", "Measure", "Value"}}
	add := func(section, item, measure, value string) {
		rows = append(rows, []string{section, item, measure, value})
	}
	rates := map[string]CountryRates{}
	if x.Rates != nil {
		for _, r := range x.Rates.Countries {
			rates[r.Code] = r
		}
	}
	for _, c := range x.Countries {
		rows = append(rows, countryRows(c, rates[c.Code])...)
	}
	for _, c := range x.Cells {
		add("Regional cells", c.Cell, "Status", c.Status)
		add("Regional cells", c.Cell, "Latency (ms)", whole(c.LatencyMS))
		add("Regional cells", c.Cell, "Failed %", share(c.FailedPct))
		add("Regional cells", c.Cell, "Data-protection laws", strings.Join(c.Laws, "; "))
	}
	for _, l := range x.Launches {
		add("Launch readiness", l.Country, "Stage", l.Stage)
		add("Launch readiness", l.Country, "Waiting", people(l.Waiting))
		add("Launch readiness", l.Country, "Curriculum", l.Curriculum)
		add("Launch readiness", l.Country, "Examining body", l.Board)
		add("Launch readiness", l.Country, "Payments ready", yesNo(l.Payments))
		add("Launch readiness", l.Country, "Tax residency", strings.ReplaceAll(l.Tax, "_", "-"))
		add("Launch readiness", l.Country, "Routing ready", yesNo(l.Routing))
	}
	for _, d := range x.Demand {
		add("Expansion demand", d.Curriculum, "Waiting", people(d.Waiting))
	}
	return rows
}

// countryRows are one country's. Revenue is left out where so few people stand behind it that it could be theirs.
func countryRows(c CountryCounts, r CountryRates) [][]string {
	var rows [][]string
	at := func(measure, value string) { rows = append(rows, []string{"Countries", c.Code, measure, value}) }
	at("Users", people(c.Users))
	at("Active learners", people(c.ActiveLearners))
	at("Verified teachers", people(c.Teachers))
	at("Schools", strconv.FormatInt(c.Schools, 10))
	at("Schools joined in the period", strconv.FormatInt(c.SchoolsJoined, 10))
	at("Growth %", share(r.Growth))
	at("Conversion %", share(r.Conversion))
	at("Day 30 retention %", share(r.Kept))
	if c.Users >= smallGroup {
		at("MRR (UGX)", strconv.FormatInt(c.MRRUGX, 10))
		at("MRR (USD)", whole(c.MRRUSD))
		if c.Currency != "" && c.Currency != "UGX" {
			at("MRR ("+c.Currency+")", whole(c.MRRLocal))
		}
	}
	at("Revenue per user (UGX)", whole(r.ARPUUGX))
	for _, d := range c.Districts {
		rows = append(rows, []string{"Districts", c.Code + " " + d.Name, "Users", people(d.Users)},
			[]string{"Districts", c.Code + " " + d.Name, "Schools", strconv.FormatInt(d.Schools, 10)})
	}
	return rows
}
