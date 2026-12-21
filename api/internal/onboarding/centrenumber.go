package onboarding

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"regexp"
	"strings"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
)

// A school's examination centre number, given in step one, is all it takes to be an examination centre: Maple verifies
// the school, not the centre (the database's is_exam_centre()). Its board keeps the register of centre numbers; giving
// one here registers nothing with the board.

var centreNumber = regexp.MustCompile(`^[A-Z0-9/-]{2,16}$`)

// boards is the national examinations board Maple records for a centre, with its examinations by school level.
var boards = map[string]struct {
	name  string
	exams map[string][]string
}{
	"UG": {name: "UNEB", exams: map[string][]string{"primary": {"PLE"}, "secondary": {"UCE", "UACE"}, "mixed": {"PLE", "UCE", "UACE"}}},
	"KE": {name: "KNEC", exams: map[string][]string{"secondary": {"KCSE"}, "mixed": {"KCSE"}}},
}

// tidyNumber is the number as the board writes it, or why it can't be one; empty takes the number off.
func tidyNumber(s string) (string, error) {
	s = strings.ToUpper(strings.TrimSpace(s))
	if s != "" && !centreNumber.MatchString(s) {
		return "", invalid("Enter the exam centre number as your board gave it, like U0421.")
	}
	return s, nil
}

// saveCentreNumber keeps the school's centre number and, as the place its candidates sit, the school itself. levelChanged
// is whether step one just moved the school to another level, whose examinations are different.
func saveCentreNumber(ctx context.Context, tx pgx.Tx, school, user int64, c checked, levelChanged bool) error {
	if c.ExamCentreNumber == nil {
		return nil
	}
	number := *c.ExamCentreNumber
	var was string
	err := tx.QueryRow(ctx, `SELECT COALESCE(centre_number, '') FROM network_exam_centres WHERE school_id = $1 FOR UPDATE`, school).Scan(&was)
	known := !errors.Is(err, pgx.ErrNoRows)
	if known && err != nil {
		return fmt.Errorf("the exam centre: %w", err)
	}
	if number == "" && was == "" {
		return nil
	}
	if was != "" && was != number {
		if err := noCandidates(ctx, tx, school, was); err != nil {
			return err
		}
	}
	if number == "" {
		return takeNumberOff(ctx, tx, school, was)
	}
	board := boards[c.code]
	names, exams := []string{}, append([]string{}, board.exams[c.level]...)
	if board.name != "" {
		names = append(names, board.name)
	}
	_, err = tx.Exec(ctx, `INSERT INTO network_exam_centres AS n (school_id, boards, exams, centre_number) VALUES ($1, $2, $3, $4)
		ON CONFLICT (school_id) DO UPDATE SET centre_number = EXCLUDED.centre_number,
		  boards = CASE WHEN $5 THEN EXCLUDED.boards ELSE n.boards END, exams = CASE WHEN $5 THEN EXCLUDED.exams ELSE n.exams END`,
		school, names, exams, number, levelChanged)
	if err != nil {
		return taken(fmt.Errorf("the exam centre: %w", err))
	}
	return saveMainVenue(ctx, tx, school, user, was, number, c)
}

// saveMainVenue has candidates sit at the school itself, under its own number.
func saveMainVenue(ctx context.Context, tx pgx.Tx, school, user int64, was, number string, c checked) error {
	tag, err := tx.Exec(ctx, `UPDATE exam_sitting_centres SET code = $3, name = $4, address = $5 WHERE school_id = $1 AND kind = 'main' AND code IN ($2, $3)`,
		school, was, number, c.Name, c.Address)
	if err == nil && tag.RowsAffected() == 0 {
		_, err = tx.Exec(ctx, `INSERT INTO exam_sitting_centres (school_id, code, name, kind, address, created_by) VALUES ($1, $2, $3, 'main', $4, $5)`,
			school, number, c.Name, c.Address, user)
	}
	if err != nil {
		return taken(fmt.Errorf("where its candidates sit: %w", err))
	}
	return nil
}

func takeNumberOff(ctx context.Context, tx pgx.Tx, school int64, was string) error {
	if _, err := tx.Exec(ctx, `UPDATE network_exam_centres SET centre_number = NULL WHERE school_id = $1`, school); err != nil {
		return fmt.Errorf("take the centre number off: %w", err)
	}
	if _, err := tx.Exec(ctx, `DELETE FROM exam_sitting_centres WHERE school_id = $1 AND kind = 'main' AND code = $2`, school, was); err != nil {
		return fmt.Errorf("take its venue off: %w", err)
	}
	return nil
}

// noCandidates refuses to change a number candidates have applied under. A draft binds nobody yet.
func noCandidates(ctx context.Context, tx pgx.Tx, school int64, was string) error {
	var held bool
	if err := tx.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM exam_registration_applications WHERE school_id = $1
		AND status NOT IN ('draft', 'rejected', 'withdrawn', 'expired', 'unsuccessful'))`, school).Scan(&held); err != nil {
		return fmt.Errorf("the centre's candidates: %w", err)
	}
	if held {
		return refusal{status: http.StatusConflict, code: "candidates",
			detail: fmt.Sprintf("Candidates have applied to your school under %s. Ask Maple's team to change the exam centre number.", was)}
	}
	return nil
}

// taken words a number that is already another school's.
func taken(err error) error {
	var pg *pgconn.PgError
	if errors.As(err, &pg) && pg.Code == "23505" {
		return invalid("That exam centre number belongs to another school on Maple. Check it, or ask Maple's team.")
	}
	return err
}

func readCentreNumber(ctx context.Context, tx pgx.Tx, school int64) (string, error) {
	var number string
	err := tx.QueryRow(ctx, `SELECT COALESCE((SELECT centre_number FROM network_exam_centres WHERE school_id = $1), '')`, school).Scan(&number)
	if err != nil {
		return "", fmt.Errorf("the exam centre number: %w", err)
	}
	return number, nil
}
