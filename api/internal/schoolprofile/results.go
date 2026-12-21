package schoolprofile

import (
	"context"
	"fmt"
	"math"
	"net/http"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
)

const (
	examMax      = 40
	meanGradeMax = 20
)

// resultsBody is a year's results. The grades come together, with the candidates, or not at all;
// the pass rate is worked out from them.
type resultsBody struct {
	Exam          string   `json:"exam"`
	Year          int      `json:"year"`
	PassRate      *int     `json:"pass_rate"`
	Source        string   `json:"source"`
	Media         string   `json:"media"`
	EvidenceName  string   `json:"evidence_name"`
	Candidates    *int     `json:"candidates"`
	Distinctions  *int     `json:"distinctions"`
	Credits       *int     `json:"credits"`
	Passes        *int     `json:"passes"`
	MeanGrade     string   `json:"mean_grade"`
	TransitionPct *float64 `json:"transition_pct"`
}

// checked is the results ready to store, or what to fix first.
func (b resultsBody) checked(thisYear int) (resultsBody, error) {
	b.Exam, b.Source, b.MeanGrade, b.EvidenceName = strings.TrimSpace(b.Exam), strings.TrimSpace(b.Source), strings.TrimSpace(b.MeanGrade), strings.TrimSpace(b.EvidenceName)
	switch {
	case b.Exam == "" || len(b.Exam) > examMax:
		return b, invalid("Name the exam, such as UCE.")
	case b.Year < firstYear || b.Year > thisYear:
		return b, invalid(fmt.Sprintf("Give a year between %d and %d.", firstYear, thisYear))
	case b.Source == "" || len(b.Source) > shortText:
		return b, invalid("Say where the results come from, such as UNEB UCE 2026 results.")
	case utf8.RuneCountInString(b.MeanGrade) > meanGradeMax:
		return b, invalid(fmt.Sprintf("Keep the mean grade to %d characters, such as C4 (4.0).", meanGradeMax))
	case utf8.RuneCountInString(b.EvidenceName) > shortText:
		return b, invalid(fmt.Sprintf("Keep the file's name to %d characters.", shortText))
	case b.TransitionPct != nil && (*b.TransitionPct < 0 || *b.TransitionPct > 100):
		return b, invalid("Give the share who went on as a percentage from 0 to 100.")
	}
	rate, err := b.rate()
	b.PassRate = &rate
	return b, err
}

// rate is the pass rate the grades make, or the one sent when there are no grades.
func (b resultsBody) rate() (int, error) {
	given := 0
	total := 0
	for _, n := range []*int{b.Distinctions, b.Credits, b.Passes} {
		if n == nil {
			continue
		}
		given++
		total += *n
		if *n < 0 {
			return 0, invalid("The grades can't be below zero.")
		}
	}
	if given == 0 {
		if b.Candidates != nil && *b.Candidates <= 0 {
			return 0, invalid("Give the number of candidates, or leave it out.")
		}
		if b.PassRate == nil || *b.PassRate < 0 || *b.PassRate > 100 {
			return 0, invalid("Give the pass rate as a percentage from 0 to 100.")
		}
		return *b.PassRate, nil
	}
	if b.Candidates == nil || given < 3 || *b.Candidates <= 0 || total > *b.Candidates {
		return 0, invalid("Give the candidates and how many had a distinction, a credit and a pass, adding up to no more than the candidates.")
	}
	rate := int(math.Round(100 * float64(total) / float64(*b.Candidates)))
	if b.PassRate != nil && *b.PassRate != rate {
		return 0, invalid(fmt.Sprintf("Those grades make a pass rate of %d%%. Check them, or leave the rate out.", rate))
	}
	return rate, nil
}

// submitResults sends a year's results, with the official results as evidence, for Maple to check. Sent again before
// Maple decided, they take the place of the earlier ones, which stay on record.
func (h *Handler) submitResults(w http.ResponseWriter, r *http.Request) {
	var b resultsBody
	if err := httpx.DecodeJSON(r, &b); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Send the exam, year, results, source and the official results as a picture or PDF.")
		return
	}
	b, err := b.checked(time.Now().In(kampala).Year())
	if err != nil {
		answer(w, "results", err)
		return
	}
	h.submit(w, r, b.Media, append([]string{"application/pdf"}, pictures...), func(ctx context.Context, tx pgx.Tx, school, user int64) error {
		if _, err := tx.Exec(ctx, `UPDATE network_result_submissions SET decision = 'replaced', decided_by = $4, decided_at = now()
			WHERE school_id = $1 AND exam = $2 AND year = $3 AND decision IS NULL`, school, b.Exam, b.Year, user); err != nil {
			return fmt.Errorf("the earlier results: %w", err)
		}
		_, err := tx.Exec(ctx, `INSERT INTO network_result_submissions (school_id, evidence, exam, year, pass_rate, source, submitted_by, evidence_name,
			  candidates, distinctions, credits, passes, mean_grade, transition_pct) VALUES ($1, $2::uuid, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)`,
			school, b.Media, b.Exam, b.Year, *b.PassRate, b.Source, user, b.EvidenceName, b.Candidates, b.Distinctions, b.Credits, b.Passes, b.MeanGrade, b.TransitionPct)
		return err
	})
}
