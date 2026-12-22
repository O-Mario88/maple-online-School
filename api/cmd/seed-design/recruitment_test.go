package main

import (
	"encoding/json"
	"net/http"
	"strings"
	"testing"
	"time"

	"github.com/O-Mario88/maple-online-School/api/internal/recruitment"
)

const recruitmentSample = `{"slug":"lakeview","savedAt":"2026-12-13T05:00:00Z",
	"visits":[1,2,3,4,5,6,7,8,9,10,11,12],
	"history":{"thisMonth":{"engaged":5,"applied":4,"offered":3,"declined":1,"enrolled":2,"independent":1,"learners":2},
	  "lastMonth":{"applied":2},"thisYear":{"applied":3},"yearBefore":{"learners":90}},
	"people":[
	  {"name":"A","country":"UG","classLevel":"S2","step":"saved","daysAgo":0,"returning":false,"shared":null},
	  {"name":"B","country":"UG","classLevel":"S4","step":"offered","daysAgo":4,"returning":true,"shared":{"applying_for":"Senior Five (S.5)"}}]}`

func TestTheRecruitmentSampleAgreesWithItself(t *testing.T) {
	for name, c := range map[string]struct{ was, is, wrong string }{
		"agrees":                      {"", "", ""},
		"not twelve months":           {`,11,12]`, `,11]`, "12 months"},
		"the same person twice":       {`"name":"B"`, `"name":"A"`, "twice"},
		"an unknown step":             {`"step":"saved"`, `"step":"rang"`, "rang"},
		"an offer with nothing given": {`{"applying_for":"Senior Five (S.5)"}`, `null`, "shared"},
		"more independent than all":   {`"independent":1`, `"independent":3`, "independent"},
	} {
		raw := strings.Replace(recruitmentSample, c.was, c.is, 1)
		if c.was != "" && raw == recruitmentSample {
			t.Fatalf("%s: nothing to replace", name)
		}
		_, err := recruitmentFromExport(json.RawMessage(raw))
		if (err == nil) != (c.wrong == "") || (err != nil && !strings.Contains(err.Error(), c.wrong)) {
			t.Errorf("%s: %v", name, err)
		}
	}
}

func TestTheVisitsFallInTheirMonths(t *testing.T) {
	for _, now := range []time.Time{
		time.Date(2026, 12, 21, 9, 0, 0, 0, time.UTC),
		time.Date(2027, 1, 31, 9, 0, 0, 0, time.UTC),
		time.Date(2027, 3, 31, 9, 0, 0, 0, time.UTC),
	} {
		days := visitDays(now, 12)
		if last := days[11]; last != now.Format(time.DateOnly) {
			t.Errorf("%s: this month's visits are on %s", now, last)
		}
		seen := map[string]bool{}
		for i, d := range days {
			want := time.Date(now.Year(), now.Month()-time.Month(11-i), 1, 0, 0, 0, 0, time.UTC).Format("2006-01")
			if d[:7] != want || seen[d] {
				t.Errorf("%s: month %d is on %s, not in %s", now, i, d, want)
			}
			seen[d] = true
		}
		// The month before is compared over the thirty days before the last thirty.
		if d := days[10]; d <= now.AddDate(0, 0, -60).Format(time.DateOnly) || d > now.AddDate(0, 0, -30).Format(time.DateOnly) {
			t.Errorf("%s: last month's visits, on %s, are outside the days they are compared over", now, d)
		}
	}
}

func TestWhatTheRecordsHoldIsNotBroughtForwardTwice(t *testing.T) {
	total := sampleRecruitmentCounts{Engaged: 10, Applied: 8, Offered: 4, Declined: 1, Enrolled: 3, Independent: 2, Learners: 5}
	got, err := total.without(recruitment.Counts{Engaged: 4, Applied: 2, Offered: 1, Enrolled: 1, Independent: 1}, 2)
	if err != nil {
		t.Fatal(err)
	}
	if want := (sampleRecruitmentCounts{Engaged: 6, Applied: 6, Offered: 3, Declined: 1, Enrolled: 2, Independent: 1, Learners: 3}); got != want {
		t.Errorf("%+v, want %+v", got, want)
	}
	if _, err := total.without(recruitment.Counts{Applied: 9}, 0); err == nil {
		t.Error("records beyond the design's total should be refused")
	}
}

// D-22: each document a sample applicant sent is a real file of the kind its name says, so the school can open it.
func TestASampleApplicantsDocumentsAreFilesOfTheirKind(t *testing.T) {
	for name, want := range map[string]string{"report-2026.pdf": "application/pdf", "passport-photo.jpg": "image/jpeg", "scan.png": "image/png"} {
		data, mime := sampleApplicationFile("Hope Nansamba", "Latest report", name)
		if mime != want || http.DetectContentType(data) != want {
			t.Errorf("%s: stored as %s, reads as %s; want %s", name, mime, http.DetectContentType(data), want)
		}
	}
}
