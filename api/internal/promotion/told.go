package promotion

import (
	"context"
	"fmt"

	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/inbox"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

// Words is a notice, without where it leads.
type Words struct{ Title, Body string }

// Tell tells a learner about their class in words to them, and their parents in words about them. Each notice opens the
// reader's own page that shows the decision, its reason and what to study.
func Tell(ctx context.Context, tx pgx.Tx, learner int64, kind string, toLearner, toParents Words) error {
	if err := inbox.Notify(ctx, dbgen.New(tx), learner, inbox.Note{Kind: kind, Link: learnerLink, Title: toLearner.Title, Body: toLearner.Body}); err != nil {
		return err
	}
	return TellParents(ctx, tx, learner, kind, toParents)
}

// TellParents tells only the learner's parents.
func TellParents(ctx context.Context, tx pgx.Tx, learner int64, kind string, w Words) error {
	return inbox.NotifyParents(ctx, dbgen.New(tx), learner, inbox.Note{Kind: kind, Link: childLink(learner), Title: w.Title, Body: w.Body})
}

// Where a school's staff take their step of a review. The Academic Structure is a long page, so its links open the step's own box.
const (
	checkPage   = "/admin/academics?check=classes"
	decidePage  = "/admin/academics?check=decide"
	parentsPage = "/admin/academics?check=parents"
	teacherPage = "/teach/learners"
)

// tellNext tells whoever takes the review's next step that it waits for them.
func tellNext(ctx context.Context, tx pgx.Tx, r Review, school int64, to, note string, by int64) error {
	switch to {
	case sent:
		n := inbox.Note{Kind: noteStep, Link: checkPage, Title: r.Class + " is ready to check", Body: "The class teacher has sent who should move up to " + r.Next + ". Check it, then agree or send it back."}
		// The deputy stands in only where the school has no Director of Studies.
		told, err := holders(ctx, tx, school, agreers[:1], by)
		if err != nil {
			return err
		}
		if len(told) == 0 {
			return tellStaff(ctx, tx, school, agreers, []int64{by}, n)
		}
		return notify(ctx, tx, told, n)
	case returned:
		return notify(ctx, tx, []int64{r.teacher}, inbox.Note{Kind: noteStep, Link: teacherPage, Title: r.Class + " came back to you", Body: "The Director of Studies asks: " + note})
	case agreed:
		return tellStaff(ctx, tx, school, approvers, []int64{r.sentBy, by}, inbox.Note{Kind: noteStep, Link: decidePage, Title: r.Class + " is ready for your decision", Body: "The class teacher and the Director of Studies agree on who should move up to " + r.Next + ". You decide once the year’s last term is closed."})
	}
	return nil
}

// tellStaff tells everyone at the school in one of the roles, but for those who can't take the step.
func tellStaff(ctx context.Context, tx pgx.Tx, school int64, roles []string, but []int64, n inbox.Note) error {
	people, err := holders(ctx, tx, school, roles, but...)
	if err != nil {
		return err
	}
	return notify(ctx, tx, people, n)
}

func holders(ctx context.Context, tx pgx.Tx, school int64, roles []string, but ...int64) ([]int64, error) {
	rows, err := tx.Query(ctx, `SELECT DISTINCT user_id FROM institutions_institutionmembership WHERE institution_id = $1 AND status = 'active' AND role = ANY($2)
		AND NOT (user_id = ANY(COALESCE($3::bigint[], '{}')))`, school, roles, but)
	if err != nil {
		return nil, fmt.Errorf("who to tell: %w", err)
	}
	people, err := pgx.CollectRows(rows, pgx.RowTo[int64])
	if err != nil {
		return nil, fmt.Errorf("who to tell: %w", err)
	}
	return people, nil
}

func notify(ctx context.Context, tx pgx.Tx, people []int64, n inbox.Note) error {
	for _, id := range people {
		if err := inbox.Notify(ctx, dbgen.New(tx), id, n); err != nil {
			return err
		}
	}
	return nil
}

// learnerLink opens the learner's Progress page at their promotion, which sits at its end.
const learnerLink = "/learn/progress?show=promotion"

// childLink opens the parent's page at the child's promotion.
func childLink(learner int64) string {
	return fmt.Sprintf("/family/academics?learner=%d&show=promotion", learner)
}
