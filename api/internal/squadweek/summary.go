package squadweek

import (
	"context"
	"fmt"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/O-Mario88/maple-online-School/api/internal/inbox"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/schoolday"
)

const (
	// evening is the hour on Sunday, in Uganda, from which the week's summary is sent.
	evening = 18
	// atOnce is how many learners one pass tells.
	atOnce = 200
)

// Tell sends the week's summary on Sunday evening, once, to every learner who asked for it, and says how many it told.
func Tell(ctx context.Context, pool *pgxpool.Pool, now time.Time) (int, error) {
	local := now.In(schoolday.Zone)
	if local.Weekday() != time.Sunday || local.Hour() < evening {
		return 0, nil
	}
	told := 0
	err := pgx.BeginFunc(ctx, pool, func(tx pgx.Tx) error {
		rows, err := tx.Query(ctx, `
			UPDATE study_squad_members m SET goal_told_on = $1::date FROM study_squads s
			 WHERE s.id = m.squad_id AND (m.squad_id, m.user_id) IN (
			       SELECT x.squad_id, x.user_id FROM study_squad_members x
			         JOIN study_squad_standing_members st ON st.squad_id = x.squad_id AND st.user_id = x.user_id
			         JOIN study_squads q ON q.id = x.squad_id AND q.ended_at IS NULL
			        WHERE x.tell_goal AND x.goal_told_on IS DISTINCT FROM $1::date LIMIT $2 FOR UPDATE OF x SKIP LOCKED)
			RETURNING m.user_id, s.id, s.name, s.slug`, local.Format(time.DateOnly), atOnce)
		if err != nil {
			return fmt.Errorf("claim the squads' summaries: %w", err)
		}
		type reader struct {
			User, Squad int64
			Name, Slug  string
		}
		readers, err := pgx.CollectRows(rows, pgx.RowToStructByPos[reader])
		if err != nil {
			return fmt.Errorf("claim the squads' summaries: %w", err)
		}
		weeks := map[int64]Week{}
		for _, r := range readers {
			week, read := weeks[r.Squad]
			if !read {
				if week, err = Of(ctx, tx, r.Squad, now); err != nil {
					return err
				}
				weeks[r.Squad] = week
			}
			if err := inbox.Notify(ctx, dbgen.New(tx), r.User, inbox.Note{Kind: "study", Title: r.Name + ": your squad's week",
				Body: fmt.Sprintf("Together you solved %d of %d practice questions. You solved %d of them.", week.Total(), week.Target, week.Solved[r.User].Week),
				Link: "/learn/squads/" + r.Slug}); err != nil {
				return err
			}
		}
		told = len(readers)
		return nil
	})
	return told, err
}
