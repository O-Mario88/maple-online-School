package activities

import (
	"context"
	"errors"
	"fmt"
	"slices"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

// groupsNeedASchool keeps group projects to schools: their teachers form the groups.
func groupsNeedASchool(in ActivityInput, who owner) error {
	if in.Kind == KindProject && in.Project.Grouping == "group" && who.origin != "school" {
		return bad("A group project belongs to a school, whose teachers form its groups.")
	}
	return nil
}

// writeBrief stores a project's brief and milestones, or a practical's brief (an Activity of Integration has none).
func writeBrief(ctx context.Context, q *dbgen.Queries, id int64, in ActivityInput) error {
	if in.Kind == KindPractical {
		return writePracticalBrief(ctx, q, id, in.Practical)
	}
	if in.Kind != KindProject {
		return nil
	}
	p := in.Project
	if err := q.UpsertProjectBrief(ctx, dbgen.UpsertProjectBriefParams{ActivityID: id, ProjectType: p.Type, Grouping: p.Grouping,
		GroupSize: pgInt2(p.GroupSize), Objectives: p.Objectives, Weeks: pgInt2(p.Weeks), Safety: p.Safety,
		ReflectionPrompt: p.ReflectionPrompt, ProposalRequired: p.NeedsProposal(), DrivingQuestion: p.DrivingQuestion, DefenceQuestion: p.DefenceQuestion,
		FirstQuestion: p.FirstQuestion}); err != nil {
		return fmt.Errorf("project brief: %w", err)
	}
	if err := q.ClearProjectMilestones(ctx, id); err != nil {
		return fmt.Errorf("clear milestones: %w", err)
	}
	for i, m := range p.Milestones {
		if err := q.AddProjectMilestone(ctx, dbgen.AddProjectMilestoneParams{ActivityID: id, Position: int16(i + 1), Title: m.Title,
			Description: m.Description, EvidenceKind: m.EvidenceKind, DueOn: pgDate(m.DueOn)}); err != nil {
			return fmt.Errorf("add milestone: %w", err)
		}
	}
	return nil
}

// firstStage is where a new team starts: writing its proposal, or straight to work when none is asked for.
func firstStage(brief *ProjectBrief) string {
	if brief.ProposalRequired {
		return "planning"
	}
	return "active"
}

// ownPart is whether a member of a group has given something of their own: what they did, their reflection, or an
// answer they gave to a question. The group's shared work says nothing of any one member.
func ownPart(m TeamMember) bool {
	return m.Contribution != "" || (m.Attempt != nil && m.Attempt.Reflection != "") ||
		slices.ContainsFunc(m.Defences, func(d Defence) bool { return d.Mode != defenceNotGiven })
}

// showsOwnPart refuses to assess a member of a group who has given nothing of their own.
func showsOwnPart(ctx context.Context, q *dbgen.Queries, work StaffAttempt) error {
	if work.Activity.Project == nil || work.Activity.Project.Grouping != "group" {
		return nil
	}
	team, err := q.TeamOfAttempt(ctx, work.ID)
	if err != nil {
		return fmt.Errorf("team of attempt: %w", err)
	}
	members, err := loadMembers(ctx, q, team, true)
	if err != nil {
		return err
	}
	if slices.ContainsFunc(members, func(m TeamMember) bool { return m.LearnerID == work.Learner && ownPart(m) }) {
		return nil
	}
	return bad("%s has given nothing of their own yet, and the group's work can't show what they can do. Ask them to write what they did, or ask them a question and write down what they said.", work.LearnerName)
}

// completeIfAssessed completes a member's team once every member is assessed.
func completeIfAssessed(ctx context.Context, q *dbgen.Queries, attempt int64) error {
	team, err := q.TeamOfAttempt(ctx, attempt)
	if err != nil {
		return fmt.Errorf("team of attempt: %w", err)
	}
	return completeTeam(ctx, q, team)
}

// completeTeam completes a team with nobody left to assess.
func completeTeam(ctx context.Context, q *dbgen.Queries, team int64) error {
	done, err := q.AllMembersAssessed(ctx, team)
	if err != nil {
		return fmt.Errorf("members assessed: %w", err)
	}
	if !done {
		return nil
	}
	if err := q.SetTeamStatus(ctx, dbgen.SetTeamStatusParams{ID: team, Status: "completed"}); err != nil {
		return fmt.Errorf("complete team: %w", err)
	}
	return nil
}

// teamsWaiting is the teams waiting for the teacher, oldest first.
func (s *store) teamsWaiting(ctx context.Context, user identity.User) ([]WaitingTeam, error) {
	schools, err := teachingSchools(ctx, dbgen.New(s.pool), user.ID)
	if err != nil {
		return nil, err
	}
	rows, err := dbgen.New(s.pool).TeamsWaiting(ctx, dbgen.TeamsWaitingParams{Schools: schools, Teacher: user.ID})
	if err != nil {
		return nil, fmt.Errorf("teams waiting: %w", err)
	}
	out := make([]WaitingTeam, 0, len(rows))
	for _, r := range rows {
		out = append(out, WaitingTeam{ID: r.ID, Name: r.Name, Status: r.Status, Activity: r.ActivityID, Title: r.Title,
			ClassName: r.ClassName, SubjectName: r.SubjectName, Members: r.Members, MilestonesWaiting: r.MilestonesWaiting,
			WaitingSince: timePtr(r.WaitingSince)})
	}
	return out, nil
}

// reviewable checks the teacher reviews the team; anything else is not found.
func reviewable(ctx context.Context, q *dbgen.Queries, user identity.User, team int64) error {
	schools, err := teachingSchools(ctx, q, user.ID)
	if err != nil {
		return err
	}
	ok, err := q.MayReviewTeam(ctx, dbgen.MayReviewTeamParams{ID: team, Schools: schools, Teacher: user.ID})
	if err != nil {
		return fmt.Errorf("may review team: %w", err)
	}
	if !ok {
		return errNotFound
	}
	return nil
}

func staffTeam(ctx context.Context, q *dbgen.Queries, team int64) (StaffTeam, error) {
	t, err := loadTeam(ctx, q, team, true)
	if err != nil {
		return StaffTeam{}, err
	}
	row, err := q.TeamByID(ctx, team)
	if err != nil {
		return StaffTeam{}, fmt.Errorf("team: %w", err)
	}
	a, err := loadActivity(ctx, q, row.ActivityID)
	if err != nil {
		return StaffTeam{}, err
	}
	for i, m := range t.Members {
		own := a.Project.Grouping != "group" || ownPart(m)
		t.Members[i].OwnPart = &own
	}
	marks, err := teamMarks(ctx, q, team)
	if err != nil {
		return StaffTeam{}, err
	}
	questions, err := contributionQuestions(ctx, q, team, 0)
	if err != nil {
		return StaffTeam{}, err
	}
	changes, err := roleChanges(ctx, q, team)
	if err != nil {
		return StaffTeam{}, err
	}
	return StaffTeam{Team: t, Activity: a, Marks: marks, ContributionQuestions: questions, RoleChanges: changes}, nil
}

// team is a team the teacher reviews, with each member's attempt.
func (s *store) team(ctx context.Context, user identity.User, id int64) (StaffTeam, error) {
	q := dbgen.New(s.pool)
	if err := reviewable(ctx, q, user, id); err != nil {
		return StaffTeam{}, err
	}
	return staffTeam(ctx, q, id)
}

// reviewing runs fn on a team the teacher reviews, locked, and returns it afterwards.
func (s *store) reviewing(ctx context.Context, user identity.User, id int64, fn func(*dbgen.Queries, dbgen.ProjectTeam, pgtype.Int8) error) (StaffTeam, error) {
	var out StaffTeam
	err := pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		q := dbgen.New(tx)
		if err := reviewable(ctx, q, user, id); err != nil {
			return err
		}
		t, err := q.LockTeam(ctx, id)
		if err != nil {
			return fmt.Errorf("lock team: %w", err)
		}
		if err := fn(q, t, pgtype.Int8{Int64: user.ID, Valid: true}); err != nil {
			return err
		}
		out, err = staffTeam(ctx, q, id)
		return err
	})
	return out, err
}

// reviewProposal approves a team's proposal, which opens its milestones, or returns it with feedback.
func (s *store) reviewProposal(ctx context.Context, user identity.User, id int64, in ReviewInput) (StaffTeam, error) {
	return s.reviewing(ctx, user, id, func(q *dbgen.Queries, t dbgen.ProjectTeam, reviewer pgtype.Int8) error {
		if t.Status != "proposal_submitted" {
			return bad("This team's proposal isn't waiting for approval.")
		}
		in, err := CheckReview(in, "proposal")
		if err != nil {
			return err
		}
		if err := q.AddProjectReview(ctx, dbgen.AddProjectReviewParams{TeamID: id, Stage: "proposal", Decision: in.Decision,
			Feedback: in.Feedback, ReviewerID: reviewer}); err != nil {
			return fmt.Errorf("add review: %w", err)
		}
		next := map[string]string{"approved": "active", "returned": "planning"}[in.Decision]
		if err := q.SetTeamStatus(ctx, dbgen.SetTeamStatusParams{ID: id, Status: next}); err != nil {
			return fmt.Errorf("team status: %w", err)
		}
		return tellTeam(ctx, q, id, user.ID, "proposal", in.Decision)
	})
}

// reviewMilestone accepts a team's handed-in milestone or asks for more work on it.
func (s *store) reviewMilestone(ctx context.Context, user identity.User, id, milestone int64, in ReviewInput) (StaffTeam, error) {
	return s.reviewing(ctx, user, id, func(q *dbgen.Queries, t dbgen.ProjectTeam, reviewer pgtype.Int8) error {
		if err := stillOpen(ctx, q, t); err != nil {
			return err
		}
		status, err := q.LockMilestoneWork(ctx, dbgen.LockMilestoneWorkParams{TeamID: id, MilestoneID: milestone})
		if errors.Is(err, pgx.ErrNoRows) || (err == nil && status.Status != "submitted") {
			return bad("This milestone isn't waiting for review.")
		}
		if err != nil {
			return fmt.Errorf("lock milestone work: %w", err)
		}
		in, err := CheckReview(in, "milestone")
		if err != nil {
			return err
		}
		if err := q.AddProjectReview(ctx, dbgen.AddProjectReviewParams{TeamID: id, Stage: "milestone", MilestoneID: pgtype.Int8{Int64: milestone, Valid: true},
			Decision: in.Decision, Feedback: in.Feedback, ReviewerID: reviewer}); err != nil {
			return fmt.Errorf("add review: %w", err)
		}
		if err := q.SetMilestoneWorkStatus(ctx, dbgen.SetMilestoneWorkStatusParams{TeamID: id, MilestoneID: milestone, Status: in.Decision}); err != nil {
			return fmt.Errorf("milestone status: %w", err)
		}
		return tellTeam(ctx, q, id, user.ID, "milestone", in.Decision)
	})
}

// stillOpen refuses a change to a team's milestones once the project has been assessed: the marks stand on the work as it
// was then.
func stillOpen(ctx context.Context, q *dbgen.Queries, t dbgen.ProjectTeam) error {
	members, err := q.TeamMembers(ctx, t.ID)
	if err != nil {
		return fmt.Errorf("team members: %w", err)
	}
	assessed := func(m dbgen.TeamMembersRow) bool { return m.AttemptStatus == "assessed" }
	if t.Status == "completed" || slices.ContainsFunc(members, assessed) {
		return bad("This project has been assessed, so its milestones are closed.")
	}
	return nil
}

// returnFinal sends a team's final report back for improvement, before any member is assessed. Each member's attempt
// records it as returned, with the feedback.
func (s *store) returnFinal(ctx context.Context, user identity.User, id int64, in ReviewInput) (StaffTeam, error) {
	return s.reviewing(ctx, user, id, func(q *dbgen.Queries, t dbgen.ProjectTeam, reviewer pgtype.Int8) error {
		if t.Status != "final_submitted" {
			return bad("This team's final report isn't waiting to be assessed.")
		}
		members, err := q.TeamMembers(ctx, id)
		if err != nil {
			return fmt.Errorf("team members: %w", err)
		}
		for _, m := range members {
			if m.AttemptStatus == "assessed" {
				return bad("You've assessed members of this team already. Assess the rest.")
			}
		}
		in, err := CheckReview(in, "final")
		if err != nil {
			return err
		}
		if err := q.AddProjectReview(ctx, dbgen.AddProjectReviewParams{TeamID: id, Stage: "final", Decision: "returned",
			Feedback: in.Feedback, ReviewerID: reviewer}); err != nil {
			return fmt.Errorf("add review: %w", err)
		}
		if err := q.AddReturnedAssessments(ctx, dbgen.AddReturnedAssessmentsParams{TeamID: id, AssessorID: reviewer, Feedback: in.Feedback}); err != nil {
			return fmt.Errorf("returned assessments: %w", err)
		}
		if err := q.SupersedeTeamMarks(ctx, id); err != nil {
			return fmt.Errorf("supersede the team's marks: %w", err)
		}
		if err := q.SetTeamAttempts(ctx, dbgen.SetTeamAttemptsParams{TeamID: id, Status: "returned"}); err != nil {
			return fmt.Errorf("return attempts: %w", err)
		}
		for _, m := range members {
			if err := tellAssessed(ctx, q, m.AttemptID, reviewer.Int64, "returned"); err != nil {
				return err
			}
		}
		if err := q.SetTeamStatus(ctx, dbgen.SetTeamStatusParams{ID: id, Status: "active"}); err != nil {
			return fmt.Errorf("team status: %w", err)
		}
		return nil
	})
}

// groupProject is a group project the person manages, locked.
func groupProject(ctx context.Context, q *dbgen.Queries, user identity.User, id int64) (Activity, error) {
	if _, err := lockManaged(ctx, q, user, id); err != nil {
		return Activity{}, err
	}
	a, err := loadActivity(ctx, q, id)
	if err != nil {
		return Activity{}, err
	}
	if a.Kind != KindProject || a.Project.Grouping != "group" {
		return Activity{}, bad("Only a group project has groups.")
	}
	return a, nil
}

// groups is a group project's groups and the learners who may join them.
func (s *store) groups(ctx context.Context, user identity.User, id int64) (Groups, error) {
	var out Groups
	err := pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		q := dbgen.New(tx)
		a, err := groupProject(ctx, q, user, id)
		if err != nil {
			return err
		}
		out, err = loadGroups(ctx, q, a)
		return err
	})
	return out, err
}

func loadGroups(ctx context.Context, q *dbgen.Queries, a Activity) (Groups, error) {
	teams, err := q.TeamsOfActivity(ctx, a.ID)
	if err != nil {
		return Groups{}, fmt.Errorf("teams: %w", err)
	}
	out := Groups{Groups: make([]Group, 0, len(teams)), Learners: []Candidate{}}
	for _, t := range teams {
		members, err := loadMembers(ctx, q, t.ID, false)
		if err != nil {
			return Groups{}, err
		}
		out.Groups = append(out.Groups, Group{ID: t.ID, Name: t.Name, Status: t.Status, Members: members})
	}
	candidates, err := candidatesOf(ctx, q, a)
	if err != nil {
		return Groups{}, err
	}
	for _, c := range candidates {
		var group *int64
		if c.TeamID != 0 {
			group = &c.TeamID
		}
		out.Learners = append(out.Learners, Candidate{ID: c.ID, Name: c.Name, Group: group})
	}
	return out, nil
}

func candidatesOf(ctx context.Context, q *dbgen.Queries, a Activity) ([]dbgen.GroupCandidatesRow, error) {
	rows, err := q.GroupCandidates(ctx, dbgen.GroupCandidatesParams{ActivityID: a.ID, SchoolID: *a.SchoolID, ClassLevelID: a.ClassLevelID})
	if err != nil {
		return nil, fmt.Errorf("group candidates: %w", err)
	}
	return rows, nil
}

// addMembers puts learners in a team: each must be a learner the teacher may group and in no other group. It returns
// the attempts of those who were not in it before.
func addMembers(ctx context.Context, q *dbgen.Queries, a Activity, team, by int64, members []MemberInput) ([]int64, error) {
	candidates, err := candidatesOf(ctx, q, a)
	if err != nil {
		return nil, err
	}
	var joined []int64
	for _, m := range members {
		i := slices.IndexFunc(candidates, func(c dbgen.GroupCandidatesRow) bool { return c.ID == m.LearnerID })
		switch {
		case i < 0:
			return nil, bad("Choose learners of your school in the project's class.")
		case candidates[i].TeamID == team:
			if _, err := setRole(ctx, q, team, m.LearnerID, by, m.Responsibility); err != nil {
				return nil, err
			}
			continue
		case candidates[i].TeamID != 0:
			return nil, bad("%s is in another group already.", candidates[i].Name)
		}
		attempt, err := q.CreateMemberAttempt(ctx, dbgen.CreateMemberAttemptParams{ActivityID: a.ID, LearnerID: m.LearnerID})
		if err != nil {
			return nil, fmt.Errorf("member attempt: %w", err)
		}
		if err := q.AddTeamMember(ctx, dbgen.AddTeamMemberParams{TeamID: team, LearnerID: m.LearnerID, AttemptID: attempt,
			Responsibility: m.Responsibility}); err != nil {
			return nil, fmt.Errorf("add member: %w", err)
		}
		joined = append(joined, attempt)
	}
	return joined, nil
}

// createGroup forms a group for a published group project.
func (s *store) createGroup(ctx context.Context, user identity.User, id int64, in GroupInput) (Groups, error) {
	var out Groups
	err := pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		q := dbgen.New(tx)
		a, err := groupProject(ctx, q, user, id)
		if err != nil {
			return err
		}
		if a.Status != "published" {
			return bad("Publish the project before forming its groups.")
		}
		in, err := CheckGroup(in, *a.Project.GroupSize)
		if err != nil {
			return err
		}
		team, err := q.CreateTeam(ctx, dbgen.CreateTeamParams{ActivityID: id, Name: in.Name, Status: firstStage(a.Project),
			CreatedBy: pgtype.Int8{Int64: user.ID, Valid: true}})
		if err != nil {
			return fmt.Errorf("create team: %w", err)
		}
		joined, err := addMembers(ctx, q, a, team, user.ID, in.Members)
		if err != nil {
			return err
		}
		if err := tellJoined(ctx, q, joined, user.ID, in.Name); err != nil {
			return err
		}
		out, err = loadGroups(ctx, q, a)
		return err
	})
	return out, err
}

// updateGroup renames a group and changes its members. A member leaves only before the group has handed in any
// milestone or its final report, so nobody's shared work disappears.
func (s *store) updateGroup(ctx context.Context, user identity.User, id, team int64, in GroupInput) (Groups, error) {
	var out Groups
	err := pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		q := dbgen.New(tx)
		a, err := groupProject(ctx, q, user, id)
		if err != nil {
			return err
		}
		t, err := q.LockTeam(ctx, team)
		if errors.Is(err, pgx.ErrNoRows) || (err == nil && t.ActivityID != id) {
			return errNotFound
		}
		if err != nil {
			return fmt.Errorf("lock team: %w", err)
		}
		if t.Status == "final_submitted" || t.Status == "completed" {
			return bad("This group has handed in its final report, so it can't change.")
		}
		in, err := CheckGroup(in, *a.Project.GroupSize)
		if err != nil {
			return err
		}
		if err := removeLeavers(ctx, q, team, in.Members); err != nil {
			return err
		}
		if err := q.RenameTeam(ctx, dbgen.RenameTeamParams{ID: team, Name: in.Name}); err != nil {
			return fmt.Errorf("rename team: %w", err)
		}
		joined, err := addMembers(ctx, q, a, team, user.ID, in.Members)
		if err != nil {
			return err
		}
		if err := tellJoined(ctx, q, joined, user.ID, in.Name); err != nil {
			return err
		}
		out, err = loadGroups(ctx, q, a)
		return err
	})
	return out, err
}

func removeLeavers(ctx context.Context, q *dbgen.Queries, team int64, keep []MemberInput) error {
	current, err := q.TeamMembers(ctx, team)
	if err != nil {
		return fmt.Errorf("team members: %w", err)
	}
	work, err := q.MilestoneWorkOf(ctx, team)
	if err != nil {
		return fmt.Errorf("milestone work: %w", err)
	}
	handedIn := slices.ContainsFunc(work, func(w dbgen.MilestoneWorkOfRow) bool { return w.Status != "in_progress" })
	for _, m := range current {
		if slices.ContainsFunc(keep, func(k MemberInput) bool { return k.LearnerID == m.LearnerID }) {
			continue
		}
		if handedIn {
			return bad("%s can't leave: the group has handed in work together.", m.Name)
		}
		if err := q.RemoveTeamMember(ctx, dbgen.RemoveTeamMemberParams{TeamID: team, LearnerID: m.LearnerID}); err != nil {
			return fmt.Errorf("remove member: %w", err)
		}
	}
	return nil
}
