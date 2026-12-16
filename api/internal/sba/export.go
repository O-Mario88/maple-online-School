package sba

import (
	"encoding/csv"
	"errors"
	"fmt"
	"net/http"
	"regexp"
	"strconv"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

// The KNEC CBA portal export (docs/kenya-assessment-chain.md, A5): GET
// /api/v1/schools/{school}/assessments/knec-export?grade=G10&year=2026[&term=2] answers a CSV of the grade's SBA
// records in the columns of Edwin's specification. subject_code is Maple's code: KNEC's own subject codes are not
// confirmed, so none is invented.

var exportColumns = []string{"knec_assessment_number", "nemis_upi", "subject_code", "assessment_type", "score_percent",
	"rubric_band_code", "evidence_url"}

var gradeParam = regexp.MustCompile(`^G(\d{1,2})$`)

func (h *Handler) export(w http.ResponseWriter, r *http.Request) {
	school, err := strconv.ParseInt(chi.URLParam(r, "school"), 10, 64)
	if err != nil {
		writeError(w, errNoSchool)
		return
	}
	q := dbgen.New(h.pool)
	if err := mayAssess(r.Context(), q, identity.UserFrom(r.Context()).ID, school); err != nil {
		writeError(w, err)
		return
	}
	params, grade, err := exportParams(r, q, school)
	if err != nil {
		writeError(w, err)
		return
	}
	rows, err := q.KNECExport(r.Context(), params)
	if err != nil {
		writeError(w, fmt.Errorf("KNEC export: %w", err))
		return
	}
	w.Header().Set("Content-Type", "text/csv; charset=utf-8")
	w.Header().Set("Content-Disposition", fmt.Sprintf(`attachment; filename="knec-sba-school-%d-grade-%d-%d.csv"`, school, grade, params.AcademicYear))
	out := csv.NewWriter(w)
	_ = out.Write(exportColumns)
	for _, row := range rows {
		_ = out.Write([]string{safeCell(row.KnecAssessmentNumber), safeCell(row.NemisUpi), safeCell(row.SubjectCode),
			safeCell(row.AssessmentType), safeCell(row.ScorePercent), safeCell(row.RubricBandCode), safeCell(row.EvidenceUrl)})
	}
	out.Flush()
}

// exportParams reads ?grade=G10, ?year= and the optional ?term=.
func exportParams(r *http.Request, q *dbgen.Queries, school int64) (dbgen.KNECExportParams, int, error) {
	m := gradeParam.FindStringSubmatch(r.URL.Query().Get("grade"))
	year, yearErr := strconv.ParseInt(r.URL.Query().Get("year"), 10, 32)
	if m == nil || yearErr != nil || year < firstYear || year > lastYear {
		return dbgen.KNECExportParams{}, 0, badInput{"Send the grade and year, such as ?grade=G10&year=2026."}
	}
	grade, _ := strconv.Atoi(m[1])
	class, err := q.KenyanClassForGrade(r.Context(), int32(grade))
	if errors.Is(err, pgx.ErrNoRows) {
		return dbgen.KNECExportParams{}, 0, badInput{fmt.Sprintf("Kenya's CBE has no Grade %d in Maple.", grade)}
	}
	if err != nil {
		return dbgen.KNECExportParams{}, 0, fmt.Errorf("grade: %w", err)
	}
	params := dbgen.KNECExportParams{InstitutionID: school, ClassLevelID: class, AcademicYear: int32(year)}
	if v := r.URL.Query().Get("term"); v != "" {
		term, err := strconv.ParseInt(v, 10, 16)
		if err != nil || term < 1 || term > termsInYear {
			return dbgen.KNECExportParams{}, 0, badInput{"Send term 1, 2 or 3."}
		}
		params.Term = int16(term)
	}
	return params, grade, nil
}

// safeCell stops a spreadsheet from reading a cell as a formula.
func safeCell(s string) string {
	if s != "" && (s[0] == '=' || s[0] == '+' || s[0] == '-' || s[0] == '@' || s[0] == '\t' || s[0] == '\r') {
		return "'" + s
	}
	return s
}
