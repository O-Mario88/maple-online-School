package main

import (
	"encoding/json"
	"testing"
	"time"
)

const rosterSample = `{"roster": {
	"file": {"name": "Primary 4 Students.csv", "size": "12,450 KB", "rows": 320},
	"mapping": [["First Name", "First Name"], ["Last Name", "Last Name"], ["Date of Birth", "Date of Birth"], ["Gender", "Gender"],
	            ["Class", "Class / Grade"], ["Parent Phone", "Parent Phone"], ["Parent Email", "Parent Email"]],
	"summary": {"total": 320, "ready": 280, "review": 32, "duplicates": 8, "missing": 0},
	"rows": [
		{"n": 1, "first": "Daniel", "last": "Okello", "cls": "P4A", "dob": "2015-03-12", "gender": "Male", "phone": "+256 772 123 456", "email": "daniel.okello@gmail.com", "status": "Ready"},
		{"n": 2, "first": "John", "last": "Achieng", "cls": "P4B", "dob": "2015-11-05", "gender": "Male", "phone": "+256 701 234 567", "email": "", "status": "Missing email"},
		{"n": 3, "first": "Peter", "last": "Opio", "cls": "P4C", "dob": "2014-09-14", "gender": "Male", "phone": "+256 700 112 233", "email": "peter.opio@gmail.com", "status": "Duplicate"}
	],
	"recent": [
		{"name": "Primary 4 Students.csv", "when": "Today, 10:24 AM", "status": "Completed", "detail": "120 records"},
		{"name": "New Admissions.csv", "when": "Oct 25, 2026", "status": "Completed", "detail": "45 records"},
		{"name": "Student Updates.csv", "when": "Oct 20, 2026", "status": "Completed (with errors)", "detail": "3 errors"}
	]
}}`

func rosterPagesWith(admin string) pagesExport {
	return pagesExport{Pages: map[string]json.RawMessage{"schoolAdmin": json.RawMessage(admin)}}
}

func TestTheSampleRosterBecomesAnOpenImportWithItsCountsBroughtForward(t *testing.T) {
	now := time.Date(2026, 12, 9, 15, 0, 0, 0, eat)
	r, err := rosterFromExport(rosterPagesWith(rosterSample), now)
	if err != nil {
		t.Fatal(err)
	}
	if r.file != "Primary 4 Students.csv" || r.bytes != 12450*1024 || r.total != 320 {
		t.Fatalf("file: %+v", r)
	}
	if len(r.columns) != 7 || r.columns[4] != "Class" || r.mapping[4] != "Class / Grade" {
		t.Fatalf("columns %v mapping %v", r.columns, r.mapping)
	}
	if len(r.rows) != 3 || r.rows[0][0] != "Daniel" || r.rows[0][4] != "P4A" || r.rows[1][6] != "" || r.rows[2][2] != "2014-09-14" {
		t.Fatalf("rows: %v", r.rows)
	}
	// The held rows are one ready, one missing an email and one duplicate; the rest of the summary is brought forward.
	if r.bfReady != 279 || r.bfReview != 31 || r.bfDuplicates != 7 {
		t.Fatalf("brought forward: ready %d review %d duplicates %d", r.bfReady, r.bfReview, r.bfDuplicates)
	}
	if len(r.duplicates) != 1 || r.duplicates[0].name != "Peter Opio" || r.duplicates[0].birth != "2014-09-14" {
		t.Fatalf("duplicates: %+v", r.duplicates)
	}
	if len(r.recent) != 3 {
		t.Fatalf("recent: %+v", r.recent)
	}
	first, second, third := r.recent[0], r.recent[1], r.recent[2]
	if !first.done.Equal(time.Date(2026, 12, 9, 10, 24, 0, 0, eat)) || first.imported != 120 || first.errors != 0 {
		t.Fatalf("today's import: %+v", first)
	}
	if second.done.Format("2006-01-02") != "2026-10-25" || second.imported != 45 {
		t.Fatalf("second import: %+v", second)
	}
	if third.errors != 3 || third.imported != 0 {
		t.Fatalf("import with errors: %+v", third)
	}
}

func TestARosterWhoseHeldRowsOutnumberItsSummaryIsRefused(t *testing.T) {
	bad := `{"roster": {"file": {"name": "a.csv", "size": "1 KB", "rows": 1}, "mapping": [["First Name", "First Name"]],
		"summary": {"total": 1, "ready": 0, "review": 0, "duplicates": 0, "missing": 0},
		"rows": [{"n": 1, "first": "A", "last": "B", "cls": "", "dob": "", "gender": "", "phone": "", "email": "a@b.co", "status": "Ready"}],
		"recent": []}}`
	if _, err := rosterFromExport(rosterPagesWith(bad), time.Now()); err == nil {
		t.Fatal("a summary smaller than the rows it shows was accepted")
	}
}
