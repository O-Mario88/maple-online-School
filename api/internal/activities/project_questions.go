package activities

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/inbox"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

// A member who thinks the record of who did what is wrong tells their teacher in private, and nobody in the team is
// assessed until the teacher has answered (audit F-66).
const (
	maxContributionWords = 2000
	projectNoticeKind    = "study"
	projectMarkingLink   = "/teach/grading?tab=projects"
)

// ContributionQuestion is a member's private word to their teacher about who did what, with the answer once there is
// one. Only that member and the team's teachers read it.
type ContributionQuestion struct {
	ID         int64      `json:"id"`
	LearnerID  int64      `json:"learner_id"`
	Name       string     `json:"name"`
	Text       string     `json:"text"`
	AskedAt    time.Time  `json:"asked_at"`
	Answer     string     `json:"answer"`
	AnsweredBy string     `json:"answered_by"`
	AnsweredAt *time.Time `json:"answered_at"`
}

// contributionQuestions are one member's own, or everyone's when learner is 0.
func contributionQuestions(ctx context.Context, q *dbgen.Queries, team, learner int64) ([]ContributionQuestion, error) {
	rows, err := q.ContributionQuestionsOf(ctx, dbgen.ContributionQuestionsOfParams{TeamID: team, LearnerID: learner})
	if err != nil {
		return nil, fmt.Errorf("contribution questions: %w", err)
	}
	out := make([]ContributionQuestion, 0, len(rows))
	for _, r := range rows {
		out = append(out, ContributionQuestion{ID: r.ID, LearnerID: r.LearnerID, Name: r.Name, Text: r.Body, AskedAt: r.AskedAt.Time,
			Answer: r.Answer, AnsweredBy: r.AnsweredByName, AnsweredAt: timePtr(r.AnsweredAt)})
	}
	return out, nil
}

func checkContributionWords(text, empty string) (string, error) {
	text = strings.TrimSpace(text)
	switch {
	case text == "":
		return "", bad("%s", empty)
	case len(text) > maxContributionWords:
		return "", bad("Keep it under %d characters.", maxContributionWords)
	}
	return text, nil
}

// askContribution tells the teacher, and nobody else, that the record of who did what is wrong.
func (s *store) askContribution(ctx context.Context, p Place, id int64, text string) (ProjectView, error) {
	return s.inTeam(ctx, p, id, func(w teamWork) error {
		text, err := checkContributionWords(text, "Say what is wrong about who did what.")
		if err != nil {
			return err
		}
		switch {
		case w.activity.Project.Grouping != "group":
			return bad("You are doing this project on your own.")
		case w.me.Status == "assessed":
			return bad("Your work is assessed already. Speak to your teacher about it.")
		}
		asked, err := w.q.AskContributionQuestion(ctx, dbgen.AskContributionQuestionParams{TeamID: w.team.ID, LearnerID: w.learner, Body: text})
		if err != nil {
			return fmt.Errorf("ask about a contribution: %w", err)
		}
		if asked == 0 {
			return bad("Your teacher has your question. You can ask again once they answer.")
		}
		return tellTeamsTeacher(ctx, w)
	})
}

// tellTeamsTeacher tells whoever marks the project that a member has asked, without saying who or what: a notice can be
// read over a shoulder.
func tellTeamsTeacher(ctx context.Context, w teamWork) error {
	return notifyMarkers(ctx, w, "Who did what: ", "A member of a group asks you to check the record of who did what. Answer before you assess the group.")
}

// tellMarkers tells whoever marks the project that the team has something waiting for them.
func tellMarkers(ctx context.Context, w teamWork, title, did string) error {
	who := w.team.Name
	if w.activity.Project.Grouping != "group" || who == "" {
		name, err := w.q.UserFullName(ctx, w.learner)
		if err != nil {
			return fmt.Errorf("who handed it in: %w", err)
		}
		who = name
	}
	return notifyMarkers(ctx, w, title, who+" "+did)
}

func notifyMarkers(ctx context.Context, w teamWork, title, body string) error {
	markers, err := w.q.ProjectMarkers(ctx, dbgen.ProjectMarkersParams{ActivityID: w.activity.ID, LearnerID: w.learner})
	if err != nil {
		return fmt.Errorf("who marks the project: %w", err)
	}
	for _, teacher := range markers {
		if err := inbox.Notify(ctx, w.q, teacher, inbox.Note{Kind: projectNoticeKind, Title: title + w.activity.Title, Body: body, Link: projectMarkingLink}); err != nil {
			return err
		}
	}
	return nil
}

// answerContribution settles a member's question about who did what.
func (s *store) answerContribution(ctx context.Context, user identity.User, team, question int64, text string) (StaffTeam, error) {
	return s.reviewing(ctx, user, team, func(q *dbgen.Queries, t dbgen.ProjectTeam, _ pgtype.Int8) error {
		text, err := checkContributionWords(text, "Say how you settled it.")
		if err != nil {
			return err
		}
		learner, err := q.AnswerContributionQuestion(ctx, dbgen.AnswerContributionQuestionParams{Answer: text, Teacher: user.ID, ID: question, TeamID: team})
		if errors.Is(err, pgx.ErrNoRows) {
			return errNotFound
		}
		if err != nil {
			return fmt.Errorf("answer about a contribution: %w", err)
		}
		attempt, err := q.LearnerAttempt(ctx, dbgen.LearnerAttemptParams{ActivityID: t.ActivityID, LearnerID: learner})
		if err != nil {
			return fmt.Errorf("the member's attempt: %w", err)
		}
		return tellMember(ctx, q, attempt.ID, user.ID, "Your question about who did what: ", " answered your question. Only you and your teacher can read it.")
	})
}

// contributionsSettled refuses to assess a member of a team while one of them says the record of who did what is wrong.
func contributionsSettled(ctx context.Context, q *dbgen.Queries, team int64) error {
	if team == 0 {
		return nil
	}
	asker, err := q.OpenContributionQuestion(ctx, team)
	if err != nil {
		return fmt.Errorf("open contribution question: %w", err)
	}
	if asker != "" {
		return bad("%s says the record of who did what is wrong. Answer that first, then assess the group.", asker)
	}
	return nil
}
