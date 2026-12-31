package activities

import (
	"context"
	"fmt"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/O-Mario88/maple-online-School/api/internal/inbox"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

// FormSquadTeams makes a team of every study squad a published group project was given to that has none yet: the
// learners in it today, with the responsibilities their teacher gave. A draft waits until it is published. What the
// project's rules refuse is an ErrBad.
func FormSquadTeams(ctx context.Context, tx pgx.Tx, activity int64) error {
	return formSquadTeams(ctx, dbgen.New(tx), activity)
}

func formSquadTeams(ctx context.Context, q *dbgen.Queries, activity int64) error {
	squads, err := q.SquadsWithoutTeam(ctx, activity)
	if err != nil {
		return fmt.Errorf("squads without a team: %w", err)
	}
	if len(squads) == 0 {
		return nil
	}
	a, err := loadActivity(ctx, q, activity)
	if err != nil {
		return err
	}
	if a.Status != "published" {
		return nil
	}
	for _, s := range squads {
		if err := formSquadTeam(ctx, q, a, s); err != nil {
			return err
		}
	}
	return nil
}

func formSquadTeam(ctx context.Context, q *dbgen.Queries, a Activity, s dbgen.SquadsWithoutTeamRow) error {
	learners, err := q.SquadLearners(ctx, s.SquadID)
	if err != nil {
		return fmt.Errorf("squad learners: %w", err)
	}
	size := int(*a.Project.GroupSize)
	switch {
	case len(learners) == 0:
		return bad("“%s” has no learners in its class today.", s.Name)
	case len(learners) > size:
		return bad("“%s” has %d learners, and a group for this project has at most %d.", s.Name, len(learners), size)
	}
	team, err := q.CreateTeam(ctx, dbgen.CreateTeamParams{ActivityID: a.ID, Name: s.Name, Status: firstStage(a.Project), CreatedBy: s.GivenBy})
	if err != nil {
		return fmt.Errorf("create the squad's team: %w", err)
	}
	members := make([]MemberInput, len(learners))
	for i, l := range learners {
		members[i] = MemberInput{LearnerID: l.LearnerID, Responsibility: l.Role}
	}
	if _, err := addMembers(ctx, q, a, team, s.GivenBy.Int64, members); err != nil {
		return err
	}
	if err := q.SetSquadTeam(ctx, dbgen.SetSquadTeamParams{TeamID: team, SquadID: s.SquadID, ActivityID: a.ID}); err != nil {
		return fmt.Errorf("set the squad's team: %w", err)
	}
	if err := q.LogSquadWork(ctx, dbgen.LogSquadWorkParams{ActorID: s.GivenBy, Kind: "task_assigned", TeamID: team}); err != nil {
		return fmt.Errorf("log the squad's work: %w", err)
	}
	for _, l := range learners {
		if err := inbox.Notify(ctx, q, l.LearnerID, inbox.Note{Kind: "squad_work", Title: "Your squad has group work",
			Body: fmt.Sprintf("“%s” is for %s. Your own part is assessed apart from the squad's.", a.Title, s.Name),
			Link: SquadWorkLink(s.ClassID, a.ID)}); err != nil {
			return err
		}
	}
	return nil
}

// SquadWorkLink opens a project in a learner's class.
func SquadWorkLink(class, activity int64) string {
	return fmt.Sprintf("/learn/subjects/class-%d?tab=projects&subtab=projects&project=%d", class, activity)
}

// keepsSquads refuses to turn a project that study squads were given into work they can't do.
func keepsSquads(ctx context.Context, q *dbgen.Queries, cur Activity, in ActivityInput) error {
	n, err := q.SquadsGiven(ctx, cur.ID)
	if err != nil {
		return fmt.Errorf("squads given: %w", err)
	}
	if n > 0 && (in.Project == nil || in.Project.Grouping != "group" || in.ClassLevelID != cur.ClassLevelID || in.SubjectID != cur.SubjectID) {
		return bad("A study squad was given this project, so it stays a group project for the same class and subject.")
	}
	return nil
}

// missingPart lets a member whose own part is still missing write it after the team has handed in, until they are
// assessed. A part that was handed in can't be changed.
func missingPart(ctx context.Context, w teamWork, in ContributionInput) error {
	members, err := w.q.TeamMembers(ctx, w.team.ID)
	if err != nil {
		return fmt.Errorf("team members: %w", err)
	}
	for _, m := range members {
		if m.LearnerID != w.learner || m.Contribution != "" || w.me.Status != "submitted" {
			continue
		}
		if in.Contribution == "" {
			return bad("Write what you did.")
		}
		if err := w.q.SaveContribution(ctx, dbgen.SaveContributionParams{TeamID: w.team.ID, LearnerID: w.learner, Contribution: in.Contribution}); err != nil {
			return fmt.Errorf("save a late contribution: %w", err)
		}
		if err := w.q.ReopenTeam(ctx, w.team.ID); err != nil {
			return fmt.Errorf("reopen the team: %w", err)
		}
		return nil
	}
	return editable(w.me)
}

// logHandIn adds the hand-in to the log of the squad whose team this is, if it is one's.
func logHandIn(ctx context.Context, w teamWork) error {
	if err := w.q.LogSquadWork(ctx, dbgen.LogSquadWorkParams{ActorID: pgtype.Int8{Int64: w.learner, Valid: true}, Kind: "task_submitted", TeamID: w.team.ID}); err != nil {
		return fmt.Errorf("log the squad's hand-in: %w", err)
	}
	return nil
}
