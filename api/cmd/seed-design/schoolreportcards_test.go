package main

import (
	"encoding/json"
	"testing"
)

// sampleSchoolReportCards is School admin › Report Cards' sample as the design export writes it, cut down.
const sampleSchoolReportCards = `{"reportCards": {
  "marks": [
    {"n": 1, "name": "Daniel Okello", "adm": "P4A-001", "cls": "P4A", "marks": 86, "grade": "A", "status": "Submitted"},
    {"n": 5, "name": "Peter Atim", "adm": "P4A-005", "cls": "P4A", "marks": 48, "grade": "D", "status": "Needs Review"},
    {"n": 7, "name": "John Otim", "adm": "P4A-007", "cls": "P4A", "marks": 58, "grade": "C", "status": "Pending"}],
  "subjects": ["Mathematics", "English"],
  "preview": {
    "student": [["Student Name:", "Daniel Okello"], ["Admission No:", "P4A-001"]],
    "rows": [["English", "84", "A", "Very good progress"], ["Mathematics", "86", "A", "Consistent and strong"]],
    "comment": "Daniel has shown excellent effort.",
    "teacher": {"name": "Mrs. A. Namaganda", "date": "Oct 18, 2026", "sig": {"$asset": "assets/images/mock/rc-sig-teacher.png"}},
    "head": {"name": "Mr. K. Tumusiime", "date": "Oct 18, 2026", "sig": {"$asset": "assets/images/mock/rc-sig-head.png"}},
    "seal": {"$asset": "assets/images/mock/rc-seal.png"}
  },
  "activity": [{"title": "Primary 4A marks submitted", "when": "Today, 10:24 AM"}]
}}`

func TestTheSampleReportCardsAreReadAsRecords(t *testing.T) {
	rc, err := schoolReportCardsFromExport(json.RawMessage(sampleSchoolReportCards))
	if err != nil {
		t.Fatal(err)
	}
	if rc.subject != "Mathematics" || rc.submitted != "10:24" {
		t.Fatalf("the table is the first subject's, submitted at the activity's time: %q %q", rc.subject, rc.submitted)
	}
	if len(rc.marks) != 3 || rc.marks[0] != (reportMark{"Daniel Okello", "P4A-001", 86, true}) {
		t.Fatalf("the marks: %+v", rc.marks)
	}
	if rc.marks[2].entered {
		t.Fatalf("a Pending learner has no mark entered yet: %+v", rc.marks[2])
	}
	if rc.card.learner != "Daniel Okello" || len(rc.card.rows) != 2 || rc.card.rows[0] != (cardRow{"English", 84, "Very good progress"}) {
		t.Fatalf("the preview card: %+v", rc.card)
	}
	if rc.teacherSignature != "assets/images/mock/rc-sig-teacher.png" || rc.headSignature == "" || rc.seal != "assets/images/mock/rc-seal.png" {
		t.Fatalf("the signatures and seal: %+v", rc)
	}
}
