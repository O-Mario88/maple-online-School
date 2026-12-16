package sba

import (
	"encoding/csv"
	"net/http"
	"net/http/httptest"
	"strconv"
	"strings"
	"testing"
)

// The KNEC CBA portal export (docs/kenya-assessment-chain.md, A5): one row per SBA record for a grade and year, with
// the learner's KNEC Assessment Number and NEMIS UPI, so a school uploads its termly SBA without retyping it.

func (k kenya) export(t *testing.T, user int64, query string) (int, string) {
	t.Helper()
	req := httptest.NewRequest(http.MethodGet, "/api/v1/schools/"+strconv.FormatInt(k.school, 10)+"/assessments/knec-export"+query, nil)
	return k.w.Raw(user, req)
}

func TestASchoolExportsAGradesSBAForKNEC(t *testing.T) {
	k := setUp(t)
	k.exec(t, `INSERT INTO learner_national_ids (account_id, country_code, knec_assessment_number, nemis_upi)
		VALUES ($1, 'KE', 'KE-3001', 'UPI-9')`, k.learner)
	if code, b := k.w.Call(k.teacher, http.MethodPost, k.path(), k.task(k.grade10, k.chemistry, 72.5)); code != http.StatusCreated {
		t.Fatalf("record: %d %v", code, b)
	}
	if code, b := k.w.Call(k.teacher, http.MethodPost, k.path(), with(with(k.task(k.grade10, k.chemistry, 41), "assessment_type", "WRITTEN"), "evidence_url", "")); code != http.StatusCreated {
		t.Fatalf("record: %d %v", code, b)
	}
	if code, b := k.w.Call(k.teacher, http.MethodPost, k.path(), with(k.task(k.grade8, k.scalar(t, `SELECT id FROM curriculum_subject WHERE code = 'KE_INT_SCI'`), 80), "rubric_band_code", "")); code != http.StatusCreated {
		t.Fatalf("record: %d %v", code, b)
	}

	code, body := k.export(t, k.teacher, "?grade=G10&year=2026")
	if code != http.StatusOK {
		t.Fatalf("export: %d %s", code, body)
	}
	rows, err := csv.NewReader(strings.NewReader(body)).ReadAll()
	if err != nil {
		t.Fatal(err)
	}
	want := []string{"knec_assessment_number", "nemis_upi", "subject_code", "assessment_type", "score_percent", "rubric_band_code", "evidence_url"}
	if len(rows) != 3 || strings.Join(rows[0], ",") != strings.Join(want, ",") {
		t.Fatalf("a header and Grade 10's two records only: %q", rows)
	}
	practical := strings.Join([]string{"KE-3001", "UPI-9", "KE_CHEM", "PRACTICAL", "72.50", "ME", "https://evidence.example.test/titration.jpg"}, ",")
	written := strings.Join([]string{"KE-3001", "UPI-9", "KE_CHEM", "WRITTEN", "41.00", "ME", ""}, ",")
	if got := strings.Join(rows[1], ",") + "|" + strings.Join(rows[2], ","); got != practical+"|"+written && got != written+"|"+practical {
		t.Errorf("each record with the learner's numbers: %q", rows[1:])
	}
	if _, body := k.export(t, k.teacher, "?grade=G10&year=2026&term=1"); strings.Count(body, "\n") != 1 {
		t.Errorf("a term narrows the export: %q", body)
	}

	for name, query := range map[string]string{"no year": "?grade=G10", "a grade Kenya lacks": "?grade=G13&year=2026", "no grade": "?year=2026"} {
		if code, _ := k.export(t, k.teacher, query); code != http.StatusBadRequest {
			t.Errorf("%s is refused: %d", name, code)
		}
	}
	if code, _ := k.export(t, k.w.Person("teacher", "registrar", k.school), "?grade=G10&year=2026"); code != http.StatusForbidden {
		t.Errorf("only the school's assessors export: %d", code)
	}
}

func TestExportedCellsCannotRunAsSpreadsheetFormulas(t *testing.T) {
	for in, want := range map[string]string{"=1+1": "'=1+1", "+A1": "'+A1", "-2": "'-2", "@x": "'@x", "KE-1": "KE-1", "": ""} {
		if got := safeCell(in); got != want {
			t.Errorf("%q: want %q, got %q", in, want, got)
		}
	}
}
