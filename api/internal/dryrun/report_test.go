package dryrun

import (
	"strings"
	"testing"
	"time"
)

// The report says plainly what passed, names every table by what it holds, gives each §64 status in the
// specification's words and keeps a title's bar from breaking the ambiguous list.
func TestTheReportReadsEachKindOfTableAndStatus(t *testing.T) {
	rep := Report{
		Database: "maple_copy_dryrun", Started: time.Date(2026, 12, 8, 9, 0, 0, 0, time.UTC),
		From: 50, To: 52, Applied: []int64{51, 52}, RolledBack: true,
		Tables: []TableResult{
			{Category: "Learner, parent and teacher accounts", Table: "accounts_user", State: StateKept, Keyed: true,
				Before: 3, Migrated: 3, Changed: 1, AfterRollback: 3, Samples: []string{"(7)"}},
			{Category: "Assessment records", Table: "competency_evidence", State: StateNew},
			{Category: "Teacher pay", Table: "teacher_earning_records", State: StateAbsent},
			{Category: "Subject registrations", Table: "account_setup_subjects", State: StateKept, Before: 2, Migrated: 2},
		},
		Levels:     []LevelStatus{{Level: "Lower Secondary", Counts: map[string]int{"unverified": 4, "aligned": 1}}},
		Ambiguous:  []Ambiguous{{Kind: "items", Ref: "abc", Title: "Maths | Book", Reason: "Marked incorrectly classified"}},
		AmbiguousN: 3,
	}
	text := Render(rep)
	for _, want := range []string{
		"**PASS.** No kept record was lost when migrating, and after rolling back to 50 every kept record was as it was before.",
		"1 kept rows changed when migrating; review them below.",
		"From 50 to 52: 2 applied (51, 52)",
		"| Learner, parent and teacher accounts | accounts_user | 3 | 3 | 0 | 1 | 3 | 0 | 0 |",
		"| competency_evidence | made by these migrations |",
		"| teacher_earning_records | not in this database |",
		"account_setup_subjects (counted only)",
		"- accounts_user, rows lost or changed (first 1): (7)",
		"| Fully aligned | Partially aligned | Supplementary | Legacy curriculum | Unverified | Incorrectly classified | Archived | Total |",
		"| Lower Secondary | 1 | 0 | 0 | 0 | 4 | 0 | 0 | 5 |",
		"3 resources need a reviewer before anything relies on their place (the first 1 are listed)",
		`| items | abc | Maths \| Book | Marked incorrectly classified |`,
		"restore the backup taken in step 1",
	} {
		if !strings.Contains(text, want) {
			t.Errorf("missing %q in\n%s", want, text)
		}
	}
}

// A failed run lists each failure and never reads as a pass; a copy already up to date says so.
func TestAFailedOrEmptyRunSaysSo(t *testing.T) {
	text := Render(Report{From: 89, To: 89, Failures: []string{"2 rows of library_bookmarks were lost when migrating"}})
	for _, want := range []string{"**FAIL.**", "- 2 rows of library_bookmarks were lost when migrating",
		"Nothing to apply: the copy already stands at 89"} {
		if !strings.Contains(text, want) {
			t.Errorf("missing %q in\n%s", want, text)
		}
	}
	if strings.Contains(text, "**PASS.**") {
		t.Errorf("a failed run must not read as a pass:\n%s", text)
	}
}
