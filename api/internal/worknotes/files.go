package worknotes

import (
	"context"
	"fmt"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

// FileChange is what a teacher did to a file that work gives learners.
type FileChange int

const (
	// FileCorrected is a new version the work now opens.
	FileCorrected FileChange = iota
	// FileTaken is a file that no longer opens.
	FileTaken
	// FileBack is one put back after it was taken.
	FileBack
)

func (c FileChange) says(file string) string {
	switch c {
	case FileTaken:
		return " took “" + file + "” out of this work."
	case FileBack:
		return " put “" + file + "” back in this work."
	default:
		return " added a new version of “" + file + "” to this work. Use the new one."
	}
}

// FileChanged tells the learners who still have the work to do, and their parents, what happened to a file in it.
func FileChanged(ctx context.Context, tx pgx.Tx, assessment int64, what FileChange, file string) error {
	q := dbgen.New(tx)
	d, err := q.WorkSetDetails(ctx, assessment)
	if err != nil {
		return fmt.Errorf("worknotes: read the work with the file: %w", err)
	}
	rows, err := tx.Query(ctx, `SELECT DISTINCT student_id FROM assessments_submission WHERE assessment_id = $1 AND status NOT IN ('in_progress', 'returned')`, assessment)
	if err != nil {
		return fmt.Errorf("worknotes: read who has handed in: %w", err)
	}
	done, err := pgx.CollectRows(rows, pgx.RowTo[int64])
	if err != nil {
		return fmt.Errorf("worknotes: read who has handed in: %w", err)
	}
	return tellWork(ctx, q, dbgen.TellWorkLearnersParams{AssessmentID: assessment, ExceptLearners: listed(done), Work: d.Title,
		LearnerTitle: "Work changed: ", ParentTitle: "Work changed for ", Body: byline(d.Teacher) + what.says(file),
		LearnerLink: workLink(assessment), ParentLink: parentWorkLink})
}

// ReadingChanged tells the learners a file was given to as reading, and haven't finished it, that it was taken or put
// back; and their parents where it is required.
func ReadingChanged(ctx context.Context, q *dbgen.Queries, item string, what FileChange, file, teacher string) error {
	id, err := itemID(item)
	if err != nil {
		return err
	}
	in := dbgen.TellReadingChangedParams{ItemID: id, ParentLink: parentWorkLink, Heading: "Reading withdrawn: ", LearnerLink: "/learn/library",
		ParentHeading: "Reading withdrawn for ", File: file, Body: byline(teacher) + " took this out of the library, so there is nothing to read."}
	if what == FileBack {
		in.Heading, in.ParentHeading, in.Body = "Reading is back: ", "Reading is back for ", byline(teacher)+" put this back in the library."
		in.LearnerLink = "/learn/library/" + item
	}
	if err := q.TellReadingChanged(ctx, in); err != nil {
		return fmt.Errorf("worknotes: tell the readers of a file: %w", err)
	}
	return nil
}

func itemID(raw string) (pgtype.UUID, error) {
	var id pgtype.UUID
	if err := id.Scan(raw); err != nil {
		return id, fmt.Errorf("worknotes: read the item: %w", err)
	}
	return id, nil
}
