package activities

import (
	"context"
	"fmt"
	"strings"
	"time"

	"github.com/jackc/pgx/v5/pgtype"

	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

// A project's final defence: the question a teacher ends it with, which every member answers for themselves once the
// team's final report is in, in writing or aloud to the teacher. It is what each member shows on their own, so other
// members never read it, and nobody is assessed on a shared report alone.
const (
	maxDefenceQuestion = 1000
	maxDefence         = 4000
	defenceWritten     = "written"
	defenceSpoken      = "spoken"
	defenceNotGiven    = "not_given"
	// ownPartQuestion is what a teacher asks a member of a project that ends in no question of its own.
	ownPartQuestion = "What was your own part in this project?"
)

// Defence is one member's defence of one hand-in of the final report. RecordedBy names the teacher who heard a spoken
// one or recorded that none was given (Answer is then their reason), and is "" for a written one.
type Defence struct {
	Submission int32     `json:"submission"`
	Question   string    `json:"question"`
	Mode       string    `json:"mode"`
	Answer     string    `json:"answer"`
	RecordedBy string    `json:"recorded_by"`
	CreatedAt  time.Time `json:"created_at"`
}

// DefenceNote is a teacher's note on a member's defence: what they said, or, with Given false, why there is none.
type DefenceNote struct {
	Text  string `json:"text"`
	Given *bool  `json:"given"`
}

// CheckDefence cleans a defence, or a teacher's note of one they heard.
func CheckDefence(text, empty string) (string, error) {
	text = strings.TrimSpace(text)
	switch {
	case text == "":
		return text, bad("%s", empty)
	case len(text) > maxDefence:
		return text, bad("Keep the defence under %d characters.", maxDefence)
	}
	return text, nil
}

// memberDefences are a member's defences, the latest hand-in's first.
func memberDefences(ctx context.Context, q *dbgen.Queries, team, learner int64) ([]Defence, error) {
	rows, err := q.DefencesOf(ctx, dbgen.DefencesOfParams{TeamID: team, LearnerID: learner})
	if err != nil {
		return nil, fmt.Errorf("defences: %w", err)
	}
	out := make([]Defence, 0, len(rows))
	for _, d := range rows {
		out = append(out, Defence{Submission: d.Submission, Question: d.Question, Mode: d.Mode, Answer: d.Answer,
			RecordedBy: d.RecordedByName, CreatedAt: d.CreatedAt.Time})
	}
	return out, nil
}

// standingDefence is the member's defence of the final report as last handed in, or nil.
func standingDefence(ctx context.Context, q *dbgen.Queries, team, learner int64, submission int32) (*Defence, error) {
	all, err := memberDefences(ctx, q, team, learner)
	if err != nil {
		return nil, err
	}
	for _, d := range all {
		if d.Submission == submission {
			return &d, nil
		}
	}
	return nil, nil
}

// keepDefence keeps a member's defence of the report the team has handed in. The team is locked by the caller. A
// teacher may ask any project's member about their own part; learners answer in writing only what the project asks.
func keepDefence(ctx context.Context, q *dbgen.Queries, brief *ProjectBrief, team dbgen.ProjectTeam, learner int64, attempt string, d Defence, teacher pgtype.Int8) error {
	question := brief.DefenceQuestion
	if question == "" && teacher.Valid {
		question = ownPartQuestion
	}
	finished := team.Status == "final_submitted" || team.Status == "completed"
	switch {
	case question == "":
		return bad("This project doesn't end in a defence.")
	case !finished || attempt != "submitted":
		return bad("The defence opens once the final report is handed in, until the member is assessed.")
	}
	kept, err := q.AddDefence(ctx, dbgen.AddDefenceParams{TeamID: team.ID, LearnerID: learner, Submission: team.FinalSubmissions,
		Question: question, Mode: d.Mode, Answer: d.Answer, RecordedBy: teacher})
	if err != nil {
		return fmt.Errorf("keep defence: %w", err)
	}
	if kept == 0 {
		return bad("This defence is in already, so it can't change.")
	}
	if d.Mode == defenceNotGiven {
		return completeTeam(ctx, q, team.ID)
	}
	if err := q.ReopenTeam(ctx, team.ID); err != nil {
		return fmt.Errorf("reopen the team: %w", err)
	}
	return nil
}

// defend hands in the learner's own written defence.
func (s *store) defend(ctx context.Context, p Place, id int64, text string) (ProjectView, error) {
	return s.changeTeam(ctx, p, id, func(w teamWork) error {
		text, err := CheckDefence(text, "Write your answer before you hand it in.")
		if err != nil {
			return err
		}
		return keepDefence(ctx, w.q, w.activity.Project, w.team, w.learner, w.me.Status, Defence{Mode: defenceWritten, Answer: text}, pgtype.Int8{})
	})
}

// hearDefence keeps a teacher's note of a defence a member gave aloud, which counts as a written one does, or their
// reason for a member giving none, so that one learner who is away never holds up the rest of the team.
func (s *store) hearDefence(ctx context.Context, user identity.User, id, learner int64, in DefenceNote) (StaffTeam, error) {
	return s.reviewing(ctx, user, id, func(q *dbgen.Queries, t dbgen.ProjectTeam, teacher pgtype.Int8) error {
		members, err := q.TeamMembers(ctx, id)
		if err != nil {
			return fmt.Errorf("team members: %w", err)
		}
		attempt := ""
		for _, m := range members {
			if m.LearnerID == learner {
				attempt = m.AttemptStatus
			}
		}
		if attempt == "" {
			return errNotFound
		}
		mode, empty := defenceSpoken, "Write what the learner said."
		if in.Given != nil && !*in.Given {
			mode, empty = defenceNotGiven, "Say why there is no defence."
		}
		text, err := CheckDefence(in.Text, empty)
		if err != nil {
			return err
		}
		brief, err := loadBrief(ctx, q, t.ActivityID)
		if err != nil {
			return err
		}
		return keepDefence(ctx, q, brief, t, learner, attempt, Defence{Mode: mode, Answer: text}, teacher)
	})
}

// defended refuses to assess a member who has not defended the report their team handed in, when the project asks
// for a defence.
func defended(ctx context.Context, q *dbgen.Queries, work StaffAttempt) error {
	if work.Activity.Project == nil || work.Activity.Project.DefenceQuestion == "" {
		return nil
	}
	id, err := q.TeamOfAttempt(ctx, work.ID)
	if err != nil {
		return fmt.Errorf("team of attempt: %w", err)
	}
	team, err := q.TeamByID(ctx, id)
	if err != nil {
		return fmt.Errorf("team: %w", err)
	}
	standing, err := standingDefence(ctx, q, id, work.Learner, team.FinalSubmissions)
	if err != nil {
		return err
	}
	if standing == nil {
		return bad("%s hasn't given their defence yet. Wait for their answer, write down what they said aloud, or say why there is none.", work.LearnerName)
	}
	return nil
}
