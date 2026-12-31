package classsquads

import (
	"context"
	"fmt"

	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/inbox"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

func (sq squadRef) learnerLink() string { return "/learn/squads/" + sq.slug }

// tellPlaced tells learners their teacher put them in the squad. One who joined by their own choice already knows.
func tellPlaced(ctx context.Context, tx pgx.Tx, sq squadRef, learners []int64) error {
	q := dbgen.New(tx)
	for _, learner := range learners {
		if err := inbox.Notify(ctx, q, learner, inbox.Note{Kind: "study", Title: "You are in a study squad: " + sq.name,
			Body: "Your " + sq.subject + " teacher put you in it. Open it to see who is in it and what it works on.", Link: sq.learnerLink()}); err != nil {
			return err
		}
	}
	return nil
}

// tellRole tells a learner what they now look after in the squad, or that they no longer do.
func tellRole(ctx context.Context, tx pgx.Tx, sq squadRef, learner int64, role string) error {
	note := inbox.Note{Kind: "study", Title: "You are the " + role + " of " + sq.name, Body: "Your " + sq.subject + " teacher chose you.", Link: sq.learnerLink()}
	if role == "" {
		note.Title, note.Body = "Your role in "+sq.name+" has ended", "You are still in the squad."
	}
	return inbox.Notify(ctx, dbgen.New(tx), learner, note)
}

// tellLeft tells the class's teacher that a learner who chose to be in a squad has left it.
func tellLeft(ctx context.Context, tx pgx.Tx, sq squadRef, teacher int64, learner string) error {
	return inbox.Notify(ctx, dbgen.New(tx), teacher, inbox.Note{Kind: "squad_left", Title: learner + " left " + sq.name,
		Body: "They chose to be in it, so they may leave. Work they were given in the squad is still theirs.",
		Link: fmt.Sprintf("/teach/squads?squad=%d&tab=members", sq.id)})
}
