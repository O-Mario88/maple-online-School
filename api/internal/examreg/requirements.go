package examreg

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
)

var categories = []string{"private", "school", "resit"}

// docSpec is one document a sitting asks for.
type docSpec struct {
	Key      string `json:"key"`
	Label    string `json:"label"`
	Required bool   `json:"required"`
}

// requirementIn is a sitting's requirements as a Maple administrator verified them against the board's notice.
type requirementIn struct {
	Exam             string `json:"exam"`
	Year             int    `json:"year"`
	Category         string `json:"category"`
	OpensOn          string `json:"opens_on"`
	ClosesOn         string `json:"closes_on"`
	LateClosesOn     string `json:"late_closes_on"`
	LateSurchargePct int    `json:"late_surcharge_pct"`
	BoardFeeUGX      int64  `json:"board_fee_ugx"`
	// RegistrationFeeUGX is the part of the board's fee its notice calls the registration fee; the rest is the
	// examination fee.
	RegistrationFeeUGX int64     `json:"registration_fee_ugx"`
	Eligibility        []string  `json:"eligibility"`
	Documents          []docSpec `json:"documents"`
	GuardianRequired   bool      `json:"guardian_required"`
	// PracticalSubjects are the curriculum codes of the sitting's subjects that have a practical paper.
	PracticalSubjects []string `json:"practical_subjects"`
	// ExamsStartOn is the day of the sitting's first paper, once the board has published it.
	ExamsStartOn string `json:"exams_start_on"`
	SourceURL    string `json:"source_url"`
	VerifiedOn   string `json:"verified_on"`
}

func (in requirementIn) check() error {
	if !strings.HasPrefix(in.SourceURL, "https://") {
		return bad("Give the https address of the board's notice you checked.")
	}
	if in.Year < 2020 || in.Year > 2100 || !contains(categories, in.Category) || in.BoardFeeUGX < 0 {
		return bad("Give the examination year, candidate category and the board's fee.")
	}
	if in.RegistrationFeeUGX < 0 || in.RegistrationFeeUGX > in.BoardFeeUGX {
		return bad("The registration fee is part of the board's fee, so it can't be more than it.")
	}
	for _, d := range []string{in.OpensOn, in.ClosesOn, in.VerifiedOn} {
		if _, err := time.Parse(time.DateOnly, d); err != nil {
			return bad("Dates are YYYY-MM-DD.")
		}
	}
	for _, d := range []string{in.LateClosesOn, in.ExamsStartOn} {
		if d == "" {
			continue
		}
		if _, err := time.Parse(time.DateOnly, d); err != nil {
			return bad("Dates are YYYY-MM-DD.")
		}
	}
	if in.ClosesOn < in.OpensOn || (in.LateClosesOn != "" && in.LateClosesOn < in.ClosesOn) {
		return bad("The window must close after it opens.")
	}
	if in.ExamsStartOn != "" && in.ExamsStartOn < in.ClosesOn {
		return bad("The papers start after registration closes.")
	}
	for _, d := range in.Documents {
		if strings.TrimSpace(d.Key) == "" || strings.TrimSpace(d.Label) == "" {
			return bad("Every document needs a key and a label.")
		}
	}
	return nil
}

func contains(list []string, v string) bool {
	for _, x := range list {
		if x == v {
			return true
		}
	}
	return false
}

func optDate(s string) any {
	if s == "" {
		return nil
	}
	return s
}

// setRequirement saves a new version of a sitting's requirements; the earlier version stays with the
// applications made under it.
func (h *Handler) setRequirement(w http.ResponseWriter, r *http.Request) {
	u := identity.UserFrom(r.Context())
	if u.Role != "admin" {
		httpx.WriteError(w, http.StatusForbidden, "permission_denied", "Only Maple's administrators set examination requirements.")
		return
	}
	var in requirementIn
	if !decode(w, r, &in) {
		return
	}
	in.Exam = strings.ToUpper(strings.TrimSpace(in.Exam))
	if err := in.check(); err != nil {
		fail(w, r, err)
		return
	}
	docs, err := json.Marshal(in.Documents)
	if err != nil {
		fail(w, r, err)
		return
	}
	var id int64
	var version int
	err = pgx.BeginFunc(r.Context(), h.pool, func(tx pgx.Tx) error {
		if _, err := tx.Exec(r.Context(), `SELECT 1 FROM national_exam_types WHERE code = $1 FOR UPDATE`, in.Exam); err != nil {
			return fmt.Errorf("lock: %w", err)
		}
		if _, err := tx.Exec(r.Context(), `UPDATE national_exam_requirements SET active = false
			WHERE exam_code = $1 AND exam_year = $2 AND candidate_category = $3 AND active`, in.Exam, in.Year, in.Category); err != nil {
			return fmt.Errorf("retire: %w", err)
		}
		err := tx.QueryRow(r.Context(), `
			INSERT INTO national_exam_requirements (exam_code, exam_year, candidate_category, version, opens_on, closes_on,
			    late_closes_on, late_surcharge_pct, board_fee_ugx, eligibility, documents, guardian_required, source_url,
			    verified_on, verified_by, registration_fee_ugx, practical_subjects, exams_start_on)
			SELECT $1, $2, $3, COALESCE(MAX(version), 0) + 1, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17
			FROM national_exam_requirements WHERE exam_code = $1 AND exam_year = $2 AND candidate_category = $3
			RETURNING id, version`,
			in.Exam, in.Year, in.Category, in.OpensOn, in.ClosesOn, optDate(in.LateClosesOn), in.LateSurchargePct,
			in.BoardFeeUGX, nonNil(in.Eligibility), docs, in.GuardianRequired, in.SourceURL, in.VerifiedOn, u.ID,
			in.RegistrationFeeUGX, subjectCodes(in.PracticalSubjects), optDate(in.ExamsStartOn)).Scan(&id, &version)
		if err != nil {
			return fmt.Errorf("requirement: %w", err)
		}
		return nil
	})
	if err != nil {
		if strings.Contains(err.Error(), "national_exam_requirements_exam_code_fkey") {
			fail(w, r, bad("Maple doesn't know that examination."))
			return
		}
		fail(w, r, err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"id": id, "version": version})
}

func nonNil[T any](v []T) []T {
	if v == nil {
		return []T{}
	}
	return v
}

// windowState says where today falls in a sitting's registration window.
func windowState(today, opens, closes, late string) string {
	switch {
	case today < opens:
		return "upcoming"
	case today <= closes:
		return "open"
	case late != "" && today <= late:
		return "late"
	}
	return "closed"
}

// exams lists the examinations with each sitting's live requirements, where they come from and when Maple
// last checked them.
func (h *Handler) exams(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	today := time.Now().Format(time.DateOnly)
	rows, err := h.pool.Query(ctx, `
		SELECT t.code, t.board, t.name, t.level,
		       COALESCE(jsonb_agg(jsonb_build_object(
		           'id', q.id, 'year', q.exam_year, 'category', q.candidate_category, 'version', q.version,
		           'opens_on', q.opens_on, 'closes_on', q.closes_on, 'late_closes_on', q.late_closes_on,
		           'exams_start_on', q.exams_start_on, 'late_surcharge_pct', q.late_surcharge_pct, 'board_fee_ugx', q.board_fee_ugx,
		           'eligibility', q.eligibility, 'documents', q.documents, 'guardian_required', q.guardian_required,
		           'source_url', q.source_url, 'verified_on', q.verified_on) ORDER BY q.exam_year, q.candidate_category)
		         FILTER (WHERE q.id IS NOT NULL), '[]'::jsonb)
		FROM national_exam_types t
		LEFT JOIN national_exam_requirements q ON q.exam_code = t.code AND q.active
		    AND COALESCE(q.late_closes_on, q.closes_on) >= current_date - 30
		GROUP BY t.code ORDER BY min(t.sort)`)
	if err != nil {
		fail(w, r, err)
		return
	}
	defer rows.Close()
	out := []map[string]any{}
	for rows.Next() {
		var code, board, name, level string
		var reqs []map[string]any
		if err := rows.Scan(&code, &board, &name, &level, &reqs); err != nil {
			fail(w, r, err)
			return
		}
		for _, q := range reqs {
			late, _ := q["late_closes_on"].(string)
			q["window"] = windowState(today, str(q["opens_on"]), str(q["closes_on"]), late)
		}
		out = append(out, map[string]any{"code": code, "board": board, "name": name, "level": level, "requirements": nonNil(reqs),
			"note": "Maple helps you apply through a verified school. Only the examination board registers candidates."})
	}
	if err := rows.Err(); err != nil {
		fail(w, r, err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"results": out})
}

func str(v any) string { s, _ := v.(string); return s }

// liveRequirement is the sitting's current requirements: its id, board fee and documents.
func liveRequirement(ctx context.Context, q pgx.Tx, exam string, year int, category string) (int64, int64, []docSpec, error) {
	var id, fee int64
	var docs []docSpec
	err := q.QueryRow(ctx, `SELECT id, board_fee_ugx, documents FROM national_exam_requirements
		WHERE exam_code = $1 AND exam_year = $2 AND candidate_category = $3 AND active`, exam, year, category).Scan(&id, &fee, &docs)
	if err == pgx.ErrNoRows {
		return 0, 0, nil, conflict("Maple hasn't verified the requirements for that sitting yet.")
	}
	return id, fee, docs, err
}

// centres lists the verified centres that take external candidates for a sitting, with their places left and
// the full fee: the board's fee and the centre's own approved charge.
func (h *Handler) centres(w http.ResponseWriter, r *http.Request) {
	q := r.URL.Query()
	exam := strings.ToUpper(q.Get("exam"))
	year, err := strconv.Atoi(q.Get("year"))
	category := q.Get("category")
	if category == "" {
		category = "private"
	}
	if exam == "" || err != nil || !contains(categories, category) {
		fail(w, r, bad("Choose the examination and year."))
		return
	}
	rows, err := h.pool.Query(r.Context(), `
		SELECT i.id, i.name, p.town, p.district, p.slug, o.capacity, o.centre_charge_ugx,
		       COALESCE(to_char(o.register_by, 'YYYY-MM-DD'), ''), q.board_fee_ugx,
		       (SELECT count(*) FROM exam_registration_applications a WHERE a.school_id = o.school_id
		          AND a.exam_code = o.exam_code AND a.exam_year = o.exam_year AND a.status = ANY($4))::int
		FROM exam_centre_offers o
		JOIN network_exam_centres c ON c.school_id = o.school_id
		JOIN network_profiles p ON p.school_id = o.school_id
		JOIN institutions_institution i ON i.id = o.school_id
		LEFT JOIN national_exam_requirements q ON q.exam_code = o.exam_code AND q.exam_year = o.exam_year
		    AND q.candidate_category = $3 AND q.active
		WHERE o.exam_code = $1 AND o.exam_year = $2 AND c.verified_at IS NOT NULL AND c.external AND $1 = ANY(c.exams)
		  AND p.verified_at IS NOT NULL AND p.published_at IS NOT NULL AND i.is_active
		ORDER BY i.name, i.id`, exam, year, category, holdsPlace)
	if err != nil {
		fail(w, r, err)
		return
	}
	defer rows.Close()
	out := []map[string]any{}
	for rows.Next() {
		var school int64
		var name, town, district, slug, registerBy string
		var capacity, taken int
		var charge int64
		var boardFee *int64
		if err := rows.Scan(&school, &name, &town, &district, &slug, &capacity, &charge, &registerBy, &boardFee, &taken); err != nil {
			fail(w, r, err)
			return
		}
		c := map[string]any{"school": school, "name": name, "town": town, "district": district, "slug": slug,
			"verified": true, "capacity": capacity, "places_left": max(capacity-taken, 0), "centre_charge_ugx": charge,
			"register_by": registerBy, "board_fee_ugx": boardFee, "total_fee_ugx": nil}
		if boardFee != nil {
			c["total_fee_ugx"] = *boardFee + charge
		}
		out = append(out, c)
	}
	if err := rows.Err(); err != nil {
		fail(w, r, err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"results": out})
}
