package schoolapproval

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"time"

	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/prospectus"
)

// Results are a year's results as a school sent them, with the official results as evidence.
type Results struct {
	ID            int64    `json:"id"`
	School        School   `json:"school"`
	Sent          Sent     `json:"sent"`
	Exam          string   `json:"exam"`
	Level         string   `json:"level"`
	Board         string   `json:"board"`
	Year          int      `json:"year"`
	PassRate      int      `json:"pass_rate"`
	Candidates    *int     `json:"candidates"`
	Distinctions  *int     `json:"distinctions"`
	Credits       *int     `json:"credits"`
	Passes        *int     `json:"passes"`
	MeanGrade     string   `json:"mean_grade"`
	TransitionPct *float64 `json:"transition_pct"`
	Source        string   `json:"source"`
	// Before is the pass rate Maple verified for the year before, when it did.
	Before   *int    `json:"pass_rate_before"`
	Evidence File    `json:"evidence"`
	Rounds   []Round `json:"rounds"`
}

func (h *Handler) loadResults(ctx context.Context, tx pgx.Tx) ([]Results, error) {
	type row struct {
		x              Results
		school, sender int64
		at             time.Time
	}
	rows, err := tx.Query(ctx, `SELECT s.id, s.school_id, COALESCE(s.submitted_by, 0), s.submitted_at, s.exam, COALESCE(t.level, ''), COALESCE(t.board, ''), s.year::int, s.pass_rate::int,
		       s.candidates, s.distinctions, s.credits, s.passes, s.mean_grade, s.transition_pct::float8, s.source,
		       (SELECT b.pass_rate::int FROM network_result_submissions b WHERE b.school_id = s.school_id AND b.exam = s.exam AND b.year = s.year - 1 AND b.decision = 'approved' ORDER BY b.decided_at DESC LIMIT 1),
		       s.evidence_name, m.content_type, m.size_bytes, s.evidence::text
		FROM network_result_submissions s JOIN media_files m ON m.id = s.evidence LEFT JOIN national_exam_types t ON t.code = s.exam
		WHERE s.decision IS NULL ORDER BY s.submitted_at, s.id LIMIT $1`, queueLimit)
	if err != nil {
		return nil, fmt.Errorf("the results: %w", err)
	}
	list, err := pgx.CollectRows(rows, func(r pgx.CollectableRow) (row, error) {
		var o row
		x := &o.x
		var media string
		err := r.Scan(&x.ID, &o.school, &o.sender, &o.at, &x.Exam, &x.Level, &x.Board, &x.Year, &x.PassRate, &x.Candidates, &x.Distinctions, &x.Credits, &x.Passes, &x.MeanGrade,
			&x.TransitionPct, &x.Source, &x.Before, &x.Evidence.Name, &x.Evidence.Type, &x.Evidence.Size, &media)
		x.Evidence.URL = h.links.File(media)
		return o, err
	})
	if err != nil {
		return nil, fmt.Errorf("the results: %w", err)
	}
	out := make([]Results, 0, len(list))
	for _, o := range list {
		x := o.x
		if x.School, x.Sent, err = schoolOf(ctx, tx, o.school, o.sender, o.at); err != nil {
			return nil, err
		}
		if x.Rounds, err = roundsOf(ctx, tx, `SELECT CASE s.decision WHEN 'approved' THEN 'approved' ELSE 'returned' END, s.decision_note, s.submitted_at, s.decided_at, COALESCE(u.full_name, '')
			FROM network_result_submissions s LEFT JOIN accounts_user u ON u.id = s.decided_by
			WHERE s.school_id = $1 AND s.exam = $2 AND s.year = $3 AND s.decision IN ('approved', 'rejected') ORDER BY s.id DESC LIMIT 5`, o.school, x.Exam, x.Year); err != nil {
			return nil, err
		}
		out = append(out, x)
	}
	return out, nil
}

// decideResults answers a year's results once.
func decideResults(ctx context.Context, tx pgx.Tx, id, by int64, decision, note string) (school int64, exam string, year int, err error) {
	err = tx.QueryRow(ctx, `UPDATE network_result_submissions SET decision = $2, decision_note = $3, decided_by = $4, decided_at = now()
		WHERE id = $1 AND decision IS NULL RETURNING school_id, exam, year::int`, id, decision, note, by).Scan(&school, &exam, &year)
	if errors.Is(err, pgx.ErrNoRows) {
		return 0, "", 0, errDecided
	}
	if err != nil {
		return 0, "", 0, fmt.Errorf("the results: %w", err)
	}
	return school, exam, year, nil
}

func (h *Handler) approveResults(w http.ResponseWriter, r *http.Request) {
	h.decide(w, r, "approve results", nil, func(ctx context.Context, tx pgx.Tx, id, by int64) error {
		school, exam, year, err := decideResults(ctx, tx, id, by, "approved", "")
		if err != nil {
			return err
		}
		// The profile leads with its latest year of the examination it already shows.
		if _, err := tx.Exec(ctx, `UPDATE network_profiles p SET pass_rate = s.pass_rate, pass_exam = s.exam, pass_year = s.year, pass_source = s.source,
			  pass_board = COALESCE((SELECT board FROM national_exam_types WHERE code = s.exam), p.pass_board), updated_at = now()
			FROM network_result_submissions s WHERE s.id = $1 AND p.school_id = s.school_id
			  AND (p.pass_rate IS NULL OR (p.pass_exam = s.exam AND p.pass_year <= s.year))`, id); err != nil {
			return fmt.Errorf("the profile's results: %w", err)
		}
		return tell(ctx, tx, school, "Maple verified your results", fmt.Sprintf("Your %s %d results are on your public profile.", exam, year), prospectusLink)
	})
}

func (h *Handler) returnResults(w http.ResponseWriter, r *http.Request) {
	var in struct {
		Note string `json:"note"`
	}
	h.decide(w, r, "return results", &in, func(ctx context.Context, tx pgx.Tx, id, by int64) error {
		note, err := noteOf(in.Note)
		if err != nil {
			return err
		}
		school, exam, year, err := decideResults(ctx, tx, id, by, "rejected", note)
		if err != nil {
			return err
		}
		return tell(ctx, tx, school, fmt.Sprintf("Maple needs a correction to your %s %d results", exam, year), note, prospectusLink)
	})
}

// profileProblem turns what stopped a profile's decision into words the reviewer can act on.
func profileProblem(err error) error {
	switch {
	case errors.Is(err, prospectus.ErrDecided):
		return errDecided
	case errors.Is(err, prospectus.ErrReplaced):
		return conflict("sent_again", "The school has sent a newer version. Here it is; read it before you decide.")
	case errors.Is(err, prospectus.ErrNameTaken):
		return conflict("name_taken", "Another school on Maple already has that name. Request a correction instead.")
	}
	return err
}

func (h *Handler) approveProfile(w http.ResponseWriter, r *http.Request) {
	var in struct {
		// SubmittedAt is the version that was read, so a newer one isn't approved unread.
		SubmittedAt time.Time `json:"submitted_at"`
	}
	h.decide(w, r, "approve profile", &in, func(ctx context.Context, tx pgx.Tx, id, by int64) error {
		school, err := prospectus.Approve(ctx, tx, h.blobs, id, by, in.SubmittedAt)
		if err != nil {
			return profileProblem(err)
		}
		return tell(ctx, tx, school, "Maple approved your prospectus", "Your public profile now shows the changes you sent.", prospectusLink)
	})
}

func (h *Handler) returnProfile(w http.ResponseWriter, r *http.Request) {
	var in struct {
		Note string `json:"note"`
	}
	h.decide(w, r, "return profile", &in, func(ctx context.Context, tx pgx.Tx, id, by int64) error {
		note, err := noteOf(in.Note)
		if err != nil {
			return err
		}
		school, err := prospectus.Return(ctx, tx, id, by, note)
		if err != nil {
			return profileProblem(err)
		}
		return tell(ctx, tx, school, "Maple needs a correction to your prospectus", note, prospectusLink)
	})
}
