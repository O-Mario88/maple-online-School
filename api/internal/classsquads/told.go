package classsquads

import (
	"context"
	"errors"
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

// tellSender tells a learner what the teacher decided about the pages they sent, which waited for that look. The
// teacher's private note stays with the moderators. Nobody is told about a link or a report: that would say who wrote it.
func tellSender(ctx context.Context, tx pgx.Tx, sq squadRef, caseID int64, decision string) error {
	var sender int64
	err := tx.QueryRow(ctx, `SELECT g.sender_user_id FROM study_squad_cases k JOIN study_squad_messages g ON g.id = k.message_id
		WHERE k.id = $1 AND k.kind = 'file' AND g.sender_user_id IS NOT NULL`, caseID).Scan(&sender)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil
	}
	if err != nil {
		return fmt.Errorf("find who sent the pages: %w", err)
	}
	note := inbox.Note{Kind: "study", Title: "The squad can see your working", Body: "Your teacher looked at the pages you sent to " + sq.name + ".", Link: sq.learnerLink()}
	if decision == remove {
		note.Title, note.Body = "Your working was not shared", "Your teacher looked at the pages you sent to "+sq.name+" and did not share them. Ask your teacher what to change, then send them again."
	}
	return inbox.Notify(ctx, dbgen.New(tx), sender, note)
}
