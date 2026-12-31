package reports

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"time"

	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/activities"
	"github.com/O-Mario88/maple-online-School/api/internal/cocurricular"
	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

// cardMarks is a card's subjects read in one go.
var cardMarks = httpx.Page{Number: 1, Limit: 100}

// kept is what a card went out with besides its marks, so nothing written later changes a published card (acceptance
// audit, A89).
type kept struct {
	CoCurricular []cocurricular.TermRecord `json:"co_curricular"`
	// Constructs are the learner's construct records by class.
	Constructs map[int64]activities.ConstructRecord `json:"constructs"`
}

// Keep stores what the card is being published with. It belongs in the transaction that publishes it.
func Keep(ctx context.Context, tx pgx.Tx, card int64) error {
	q := dbgen.New(tx)
	var student, term, school int64
	if err := tx.QueryRow(ctx, `SELECT student_id, term_id, institution_id FROM grading_reportcard WHERE id = $1`, card).Scan(&student, &term, &school); err != nil {
		return fmt.Errorf("the card to keep: %w", err)
	}
	marks, _, err := listMarks(ctx, q, Reader{Leads: []int64{school}}, Filter{Term: &term, Student: &student}, cardMarks)
	if err != nil {
		return err
	}
	now := kept{Constructs: map[int64]activities.ConstructRecord{}}
	for _, m := range marks {
		records, _, err := classRecords(ctx, q, m.AssignedClass, []int64{student})
		if err != nil {
			return err
		}
		if record, ok := records[student]; ok {
			now.Constructs[m.AssignedClass] = record
		}
	}
	if now.CoCurricular, err = cocurricular.LearnerTermRecords(ctx, q, student, &term); err != nil {
		return fmt.Errorf("report co-curricular record: %w", err)
	}
	body, err := json.Marshal(now)
	if err != nil {
		return fmt.Errorf("what the card is published with: %w", err)
	}
	if _, err := tx.Exec(ctx, `UPDATE grading_reportcard SET kept = $2 WHERE id = $1`, card, string(body)); err != nil {
		return fmt.Errorf("keep what the card is published with: %w", err)
	}
	return nil
}

// keptWith is what a published card went out with, nil for one published before cards kept it.
func (s *PostgresStore) keptWith(ctx context.Context, card int64) (*kept, error) {
	var body *string
	err := s.pool.QueryRow(ctx, `SELECT kept::text FROM grading_reportcard WHERE id = $1 AND is_published`, card).Scan(&body)
	if err != nil && !errors.Is(err, pgx.ErrNoRows) {
		return nil, fmt.Errorf("what the card was published with: %w", err)
	}
	if body == nil {
		return nil, nil
	}
	var k kept
	if err := json.Unmarshal([]byte(*body), &k); err != nil {
		return nil, fmt.Errorf("what the card was published with: %w", err)
	}
	return &k, nil
}

// writtenBy leaves out the words written after the card went out.
func writtenBy(records []cocurricular.TermRecord, out *time.Time) []cocurricular.TermRecord {
	if out == nil {
		return records
	}
	then := make([]cocurricular.TermRecord, 0, len(records))
	for _, r := range records {
		if !r.AssessedAt.After(*out) {
			then = append(then, r)
		}
	}
	return then
}
