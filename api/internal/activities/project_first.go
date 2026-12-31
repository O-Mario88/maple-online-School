package activities

import (
	"context"
	"fmt"
	"net/http"
	"strings"
	"time"

	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

// Think first (audit F-69): "each member privately records a prediction, proposed method or question before seeing peer
// solutions." A group project may ask one question; a member who has not answered it sees who is in the team and
// nothing the team wrote, and adds nothing to it.
const (
	maxFirstQuestion = 1000
	maxFirstAnswer   = 4000
)

var errAnswerFirst = turnedDown{status: http.StatusConflict, code: "answer_first",
	msg: "Answer the first question on your own. Then you can see and add to your group's work."}

// FirstAnswer is a member's own answer, as they first gave it. Only they and the team's teachers read it.
type FirstAnswer struct {
	Text    string    `json:"text"`
	GivenAt time.Time `json:"given_at"`
}

func firstAnswers(ctx context.Context, q *dbgen.Queries, team int64) (map[int64]FirstAnswer, error) {
	rows, err := q.FirstAnswersOf(ctx, team)
	if err != nil {
		return nil, fmt.Errorf("first answers: %w", err)
	}
	out := make(map[int64]FirstAnswer, len(rows))
	for _, r := range rows {
		out[r.LearnerID] = FirstAnswer{Text: r.Body, GivenAt: r.GivenAt.Time}
	}
	return out, nil
}

// firstAnswer is the learner's own answer (nil for none), and whether they still owe one: only while the team is at
// work, since an answer after the report is in was not given first.
func firstAnswer(ctx context.Context, q *dbgen.Queries, a Activity, team int64, status string, learner int64) (*FirstAnswer, bool, error) {
	given, err := firstAnswers(ctx, q, team)
	if err != nil {
		return nil, false, err
	}
	if own, ok := given[learner]; ok {
		return &own, false, nil
	}
	atWork := a.Status == "published" && status != "final_submitted" && status != "completed"
	return nil, a.Project.FirstQuestion != "" && atWork, nil
}

// withoutItsWords is a team with its members and nothing they wrote.
func withoutItsWords(t Team) Team {
	members := make([]TeamMember, len(t.Members))
	for i, m := range t.Members {
		m.Contribution = ""
		members[i] = m
	}
	return Team{ID: t.ID, Name: t.Name, Status: t.Status, Reviewed: t.Reviewed, Members: members, Work: []MilestoneWork{},
		Journal: []JournalEntry{}, Reviews: []Review{}, FinalSubmissions: t.FinalSubmissions, FinalVersions: []WorkVersion{}}
}

// answerFirst keeps the learner's own answer, once: what they thought before they saw the others' work can't be
// written again afterwards.
func (s *store) answerFirst(ctx context.Context, p Place, id int64, text string) (ProjectView, error) {
	return s.inTeam(ctx, p, id, func(w teamWork) error {
		text = strings.TrimSpace(text)
		switch {
		case text == "":
			return bad("Write your own answer first.")
		case len(text) > maxFirstAnswer:
			return bad("Keep your answer under %d characters.", maxFirstAnswer)
		}
		given, due, err := firstAnswer(ctx, w.q, w.activity, w.team.ID, w.team.Status, w.learner)
		switch {
		case err != nil:
			return err
		case given != nil && given.Text == text:
			return nil
		case given != nil:
			return bad("Your first answer is kept as you gave it. Put what you think now in the group's work.")
		case !due:
			return bad("This project has no question to answer first.")
		}
		if _, err := w.q.GiveFirstAnswer(ctx, dbgen.GiveFirstAnswerParams{TeamID: w.team.ID, LearnerID: w.learner, Body: text}); err != nil {
			return fmt.Errorf("keep a first answer: %w", err)
		}
		return nil
	})
}
