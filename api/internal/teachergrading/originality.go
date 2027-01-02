package teachergrading

import (
	"context"
	"fmt"

	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/O-Mario88/maple-online-School/api/internal/originality"
	"github.com/O-Mario88/maple-online-School/api/internal/solutiontext"
)

// compareWording fills in what each piece of work shares with the others, where its teacher asked for that.
func compareWording(ctx context.Context, pool *pgxpool.Pool, assessment int64, list []SubmissionItem) error {
	var wanted bool
	var given string
	err := pool.QueryRow(ctx, `SELECT originality_check, concat_ws(E'\n', title, instructions, model_answer, builder_config ->> 'steps')
		FROM assessments_assessment WHERE id = $1`, assessment).Scan(&wanted, &given)
	if err != nil {
		return fmt.Errorf("whether the work is compared: %w", err)
	}
	if !wanted {
		return nil
	}
	works := make([]originality.Work, len(list))
	for i, s := range list {
		works[i] = originality.Work{ID: s.ID, Name: s.StudentName, Text: typed(s)}
	}
	found := originality.Compare(works, given)
	for i := range list {
		r := found[list[i].ID]
		list[i].Originality = &r
	}
	return nil
}

// typed is everything a learner typed for the work, without its marks.
func typed(s SubmissionItem) string {
	if s.Solution == "" && s.FinalAnswer == "" && s.Code == "" {
		return s.AnswerText
	}
	return solutiontext.Plain(solutiontext.Parse(s.Solution)) + "\n" + solutiontext.Plain(solutiontext.Parse(s.FinalAnswer)) + "\n" + s.Code
}
