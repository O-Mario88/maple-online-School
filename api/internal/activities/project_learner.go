package activities

import (
	"context"
	"errors"
	"fmt"
	"strings"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

// projectsFor is the subject's projects the learner may see, with their team's progress.
func (s *store) projectsFor(ctx context.Context, p Place) ([]ProjectSummary, error) {
	schools, err := learnerSchools(ctx, dbgen.New(s.pool), p.Learner)
	if err != nil {
		return nil, err
	}
	rows, err := dbgen.New(s.pool).LearnerProjects(ctx, dbgen.LearnerProjectsParams{LearnerID: p.Learner, ClassLevelID: p.ClassLevel,
		SubjectID: p.Subject, Schools: schools})
	if err != nil {
		return nil, fmt.Errorf("learner projects: %w", err)
	}
	out := make([]ProjectSummary, 0, len(rows))
	for _, r := range rows {
		out = append(out, ProjectSummary{ID: r.ID, Title: r.Title, Framing: r.Framing, Origin: r.Origin, Status: r.Status,
			Type: r.ProjectType, Grouping: r.Grouping, Weeks: int16Ptr(r.Weeks), DueAt: timePtr(r.DueAt), TeamStatus: r.TeamStatus,
			Milestones: r.Milestones, HandedIn: r.HandedIn, OutcomesVerified: r.OutcomesVerified})
	}
	return out, nil
}

// projectView is a project as the learner opens it (never the teacher instructions), with their team and attempt.
func (s *store) projectView(ctx context.Context, q *dbgen.Queries, p Place, id int64) (ProjectView, error) {
	a, err := loadActivity(ctx, q, id)
	if err != nil {
		return ProjectView{}, err
	}
	a = withoutTeachersForm(a)
	out := ProjectView{LearnerID: p.Learner, Activity: a, ContributionQuestions: []ContributionQuestion{}}
	team, err := q.LearnerTeamID(ctx, dbgen.LearnerTeamIDParams{ActivityID: id, LearnerID: p.Learner})
	if errors.Is(err, pgx.ErrNoRows) {
		return out, nil
	}
	if err != nil {
		return ProjectView{}, fmt.Errorf("learner team: %w", err)
	}
	t, err := loadTeam(ctx, q, team, false)
	if err != nil {
		return ProjectView{}, err
	}
	out.Team = &t
	row, err := q.LearnerAttempt(ctx, dbgen.LearnerAttemptParams{ActivityID: id, LearnerID: p.Learner})
	if err != nil {
		return ProjectView{}, fmt.Errorf("learner attempt: %w", err)
	}
	work, err := attemptOf(ctx, q, row)
	if err != nil {
		return ProjectView{}, err
	}
	out.Attempt = &work
	if out.ContributionQuestions, err = contributionQuestions(ctx, q, team, p.Learner); err != nil {
		return ProjectView{}, err
	}
	if out.Defence, err = standingDefence(ctx, q, team, p.Learner, t.FinalSubmissions); err != nil {
		return ProjectView{}, err
	}
	if out.FirstAnswer, out.FirstAnswerDue, err = firstAnswer(ctx, q, a, t.ID, t.Status, p.Learner); err != nil {
		return ProjectView{}, err
	}
	if out.FirstAnswerDue {
		waiting := withoutItsWords(t)
		out.Team = &waiting
	}
	return out, nil
}

func (s *store) openProject(ctx context.Context, p Place, id int64) (ProjectView, error) {
	q := dbgen.New(s.pool)
	if err := mayOpen(ctx, q, p, id, KindProject); err != nil {
		return ProjectView{}, err
	}
	return s.projectView(ctx, q, p, id)
}

// startProject gives the learner a team of their own for an individual project; starting again changes nothing. A
// group project's teams are formed by the teacher.
func (s *store) startProject(ctx context.Context, p Place, id int64) (ProjectView, error) {
	var out ProjectView
	err := pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		q := dbgen.New(tx)
		if err := mayOpen(ctx, q, p, id, KindProject); err != nil {
			return err
		}
		if _, err := q.LockActivity(ctx, id); err != nil {
			return fmt.Errorf("lock project: %w", err)
		}
		a, err := loadActivity(ctx, q, id)
		if err != nil {
			return err
		}
		switch {
		case a.Status != "published":
			return bad("This project is closed. Your work stays here to read.")
		case a.Project.Grouping == "group":
			return bad("Your teacher puts you in a group for this project.")
		}
		_, err = q.LearnerTeamID(ctx, dbgen.LearnerTeamIDParams{ActivityID: id, LearnerID: p.Learner})
		if errors.Is(err, pgx.ErrNoRows) {
			err = startTeam(ctx, q, a, p.Learner)
		}
		if err != nil {
			return err
		}
		out, err = s.projectView(ctx, q, p, id)
		return err
	})
	return out, err
}

func startTeam(ctx context.Context, q *dbgen.Queries, a Activity, learner int64) error {
	team, err := q.CreateTeam(ctx, dbgen.CreateTeamParams{ActivityID: a.ID, Status: firstStage(a.Project),
		CreatedBy: pgtype.Int8{Int64: learner, Valid: true}})
	if err != nil {
		return fmt.Errorf("create team: %w", err)
	}
	attempt, err := q.CreateMemberAttempt(ctx, dbgen.CreateMemberAttemptParams{ActivityID: a.ID, LearnerID: learner})
	if err != nil {
		return fmt.Errorf("member attempt: %w", err)
	}
	if err := q.AddTeamMember(ctx, dbgen.AddTeamMemberParams{TeamID: team, LearnerID: learner, AttemptID: attempt}); err != nil {
		return fmt.Errorf("add member: %w", err)
	}
	return nil
}

// teamWork holds what a change to a team's work needs: the project, the team (locked) and the learner's attempt.
type teamWork struct {
	q        *dbgen.Queries
	activity Activity
	team     dbgen.ProjectTeam
	me       dbgen.ActivityAttempt
	learner  int64
}

// changeTeam runs fn on the learner's team for a published project they may open, once they have answered its first
// question alone.
func (s *store) changeTeam(ctx context.Context, p Place, id int64, fn func(teamWork) error) (ProjectView, error) {
	return s.inTeam(ctx, p, id, func(w teamWork) error {
		_, due, err := firstAnswer(ctx, w.q, w.activity, w.team.ID, w.team.Status, w.learner)
		if err != nil {
			return err
		}
		if due {
			return errAnswerFirst
		}
		return fn(w)
	})
}

// inTeam runs fn on the learner's team for a published project they may open.
func (s *store) inTeam(ctx context.Context, p Place, id int64, fn func(teamWork) error) (ProjectView, error) {
	var out ProjectView
	err := pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		q := dbgen.New(tx)
		if err := mayOpen(ctx, q, p, id, KindProject); err != nil {
			return err
		}
		a, err := loadActivity(ctx, q, id)
		if err != nil {
			return err
		}
		if a.Status != "published" {
			return bad("This project is closed. Your work stays here to read.")
		}
		team, err := q.LearnerTeamID(ctx, dbgen.LearnerTeamIDParams{ActivityID: id, LearnerID: p.Learner})
		if errors.Is(err, pgx.ErrNoRows) {
			return bad("Start the project first.")
		}
		if err != nil {
			return fmt.Errorf("learner team: %w", err)
		}
		t, err := q.LockTeam(ctx, team)
		if err != nil {
			return fmt.Errorf("lock team: %w", err)
		}
		me, err := q.LockAttempt(ctx, dbgen.LockAttemptParams{ActivityID: id, LearnerID: p.Learner})
		if err != nil {
			return fmt.Errorf("lock attempt: %w", err)
		}
		if err := fn(teamWork{q: q, activity: a, team: t, me: me, learner: p.Learner}); err != nil {
			return err
		}
		out, err = s.projectView(ctx, q, p, id)
		return err
	})
	return out, err
}

// teamProposal is a proposal as a member saves it, and as their page last read it.
type teamProposal struct {
	ProposalInput
	Was *ProposalInput `json:"was"`
}

// unseen refuses a save over a teammate's words the page saving never showed: it read was, and now something else
// stands. What stands is no clash when it is what is being saved, sent again because its answer was lost.
func unseen(was *string, stands, saving string) error {
	stands = strings.TrimSpace(stands)
	if was == nil || strings.TrimSpace(*was) == stands || strings.TrimSpace(saving) == stands {
		return nil
	}
	return errTeammateWrote
}

func unseenProposal(in teamProposal, t dbgen.ProjectTeam) error {
	if in.Was == nil {
		return nil
	}
	for _, box := range []struct{ was, stands, saving string }{
		{in.Was.Title, t.ProposalTitle, in.Title}, {in.Was.Aim, t.ProposalAim, in.Aim},
		{in.Was.Method, t.ProposalMethod, in.Method}, {in.Was.Resources, t.ProposalResources, in.Resources},
	} {
		if err := unseen(&box.was, box.stands, box.saving); err != nil {
			return err
		}
	}
	return nil
}

func proposalOpen(w teamWork) error {
	switch {
	case !w.activity.Project.ProposalRequired:
		return bad("This project doesn't ask for a proposal.")
	case w.team.Status != "planning":
		return bad("Your proposal has been sent. You can change it if your teacher returns it.")
	}
	return nil
}

// saveProposal keeps the team's proposal while they write it.
func (s *store) saveProposal(ctx context.Context, p Place, id int64, in teamProposal) (ProjectView, error) {
	return s.changeTeam(ctx, p, id, func(w teamWork) error {
		if err := proposalOpen(w); err != nil {
			return err
		}
		return storeProposal(ctx, w, in, false)
	})
}

// sendProposal sends the proposal for approval. A team no teacher reviews goes straight to work.
func (s *store) sendProposal(ctx context.Context, p Place, id int64, in teamProposal) (ProjectView, error) {
	return s.changeTeam(ctx, p, id, func(w teamWork) error {
		if err := proposalOpen(w); err != nil {
			return err
		}
		if err := storeProposal(ctx, w, in, true); err != nil {
			return err
		}
		reviewed, err := w.q.TeamHasSchool(ctx, w.team.ID)
		if err != nil {
			return fmt.Errorf("team school: %w", err)
		}
		next := "active"
		if reviewed {
			next = "proposal_submitted"
		}
		if err := w.q.SetTeamStatus(ctx, dbgen.SetTeamStatusParams{ID: w.team.ID, Status: next}); err != nil {
			return fmt.Errorf("team status: %w", err)
		}
		if !reviewed {
			return nil
		}
		return tellMarkers(ctx, w, "Proposal to approve: ", "sent a project proposal. They start once you approve it.")
	})
}

func storeProposal(ctx context.Context, w teamWork, sent teamProposal, send bool) error {
	if err := unseenProposal(sent, w.team); err != nil {
		return err
	}
	in, err := CheckProposal(sent.ProposalInput, send)
	if err != nil {
		return err
	}
	if err := w.q.SaveProposal(ctx, dbgen.SaveProposalParams{ID: w.team.ID, Title: in.Title, Aim: in.Aim, Method: in.Method,
		Resources: in.Resources}); err != nil {
		return fmt.Errorf("save proposal: %w", err)
	}
	return nil
}

// milestoneOpen checks the milestone is the project's and the team may work on it: after approval, before it is
// handed in (or once the teacher asks for more), and that no teammate's words would be replaced unseen.
func milestoneOpen(ctx context.Context, w teamWork, milestone int64, in teamText) error {
	known := false
	for _, m := range w.activity.Project.Milestones {
		known = known || m.ID == milestone
	}
	if !known {
		return errNotFound
	}
	if w.team.Status != "active" {
		return bad("Your milestones open once your teacher approves your proposal, until you hand in the final report.")
	}
	stands, err := w.q.LockMilestoneWork(ctx, dbgen.LockMilestoneWorkParams{TeamID: w.team.ID, MilestoneID: milestone})
	if errors.Is(err, pgx.ErrNoRows) {
		return unseen(in.Was, "", in.Text)
	}
	if err != nil {
		return fmt.Errorf("lock milestone work: %w", err)
	}
	if stands.Status != "in_progress" && stands.Status != "needs_work" {
		return bad("You've handed in this milestone. You can change it if your teacher asks for more.")
	}
	return unseen(in.Was, stands.Evidence, in.Text)
}

// saveMilestone keeps the team's evidence for a milestone.
func (s *store) saveMilestone(ctx context.Context, p Place, id, milestone int64, in teamText) (ProjectView, error) {
	return s.changeTeam(ctx, p, id, func(w teamWork) error {
		if err := milestoneOpen(ctx, w, milestone, in); err != nil {
			return err
		}
		return storeMilestone(ctx, w, milestone, in.Text, false)
	})
}

// sendMilestone hands in the milestone's evidence for review.
func (s *store) sendMilestone(ctx context.Context, p Place, id, milestone int64, in teamText) (ProjectView, error) {
	return s.changeTeam(ctx, p, id, func(w teamWork) error {
		if err := milestoneOpen(ctx, w, milestone, in); err != nil {
			return err
		}
		if err := storeMilestone(ctx, w, milestone, in.Text, true); err != nil {
			return err
		}
		if err := w.q.SetMilestoneWorkStatus(ctx, dbgen.SetMilestoneWorkStatusParams{TeamID: w.team.ID, MilestoneID: milestone,
			Status: "submitted"}); err != nil {
			return fmt.Errorf("milestone status: %w", err)
		}
		if err := w.q.KeepMilestoneVersion(ctx, dbgen.KeepMilestoneVersionParams{TeamID: w.team.ID, MilestoneID: milestone,
			Body: strings.TrimSpace(in.Text), HandedInBy: w.learner}); err != nil {
			return fmt.Errorf("keep the milestone's version: %w", err)
		}
		return tellMarkers(ctx, w, "Milestone to review: ", "handed in a milestone of this project.")
	})
}

func storeMilestone(ctx context.Context, w teamWork, milestone int64, text string, send bool) error {
	text, err := CheckMilestoneWork(text, send)
	if err != nil {
		return err
	}
	if err := w.q.SaveMilestoneWork(ctx, dbgen.SaveMilestoneWorkParams{TeamID: w.team.ID, MilestoneID: milestone, Evidence: text,
		SavedBy: pgtype.Int8{Int64: w.learner, Valid: true}}); err != nil {
		return fmt.Errorf("save milestone work: %w", err)
	}
	return nil
}

// addJournal adds an entry to the team's journal while the project is under way.
func (s *store) addJournal(ctx context.Context, p Place, id int64, text string) (ProjectView, error) {
	return s.changeTeam(ctx, p, id, func(w teamWork) error {
		if w.team.Status == "final_submitted" || w.team.Status == "completed" {
			return bad("Your final report is handed in, so the journal is closed.")
		}
		text, err := CheckJournal(text)
		if err != nil {
			return err
		}
		if err := w.q.AddJournalEntry(ctx, dbgen.AddJournalEntryParams{TeamID: w.team.ID, LearnerID: w.learner, Body: text}); err != nil {
			return fmt.Errorf("journal entry: %w", err)
		}
		return nil
	})
}

// saveContribution keeps the learner's own record of what they did and their view of each criterion.
func (s *store) saveContribution(ctx context.Context, p Place, id int64, in ContributionInput) (ProjectView, error) {
	return s.changeTeam(ctx, p, id, func(w teamWork) error {
		in, err := CheckContribution(in, criterionIDs(w.activity.Rubric.Criteria))
		if err != nil {
			return err
		}
		if editable(w.me) != nil {
			return missingPart(ctx, w, in)
		}
		views, err := marshal(in.SelfAssessment)
		if err != nil {
			return err
		}
		if err := w.q.SaveContribution(ctx, dbgen.SaveContributionParams{TeamID: w.team.ID, LearnerID: w.learner, Contribution: in.Contribution}); err != nil {
			return fmt.Errorf("save contribution: %w", err)
		}
		if err := w.q.SaveAttempt(ctx, dbgen.SaveAttemptParams{ID: w.me.ID, Plan: w.me.Plan, Response: w.me.Response, Evidence: w.me.Evidence,
			SelfAssessment: views}); err != nil {
			return fmt.Errorf("save view: %w", err)
		}
		return nil
	})
}

func finalOpen(w teamWork) error {
	if w.team.Status != "active" {
		return bad("The final report opens once your proposal is approved, until it is handed in.")
	}
	return nil
}

// saveFinal keeps the team's final report.
func (s *store) saveFinal(ctx context.Context, p Place, id int64, in teamText) (ProjectView, error) {
	return s.changeTeam(ctx, p, id, func(w teamWork) error {
		if err := finalOpen(w); err != nil {
			return err
		}
		return storeFinal(ctx, w, in)
	})
}

// sendFinal hands in the final report once every milestone is handed in; every member's attempt goes with it.
func (s *store) sendFinal(ctx context.Context, p Place, id int64, in teamText) (ProjectView, error) {
	return s.changeTeam(ctx, p, id, func(w teamWork) error {
		if err := finalOpen(w); err != nil {
			return err
		}
		if err := storeFinal(ctx, w, in); err != nil {
			return err
		}
		work, err := loadWork(ctx, w.q, w.team.ID)
		if err != nil {
			return err
		}
		statuses := make([]string, 0, len(w.activity.Project.Milestones))
		for _, m := range w.activity.Project.Milestones {
			status := ""
			for _, x := range work {
				if x.MilestoneID == m.ID {
					status = x.Status
				}
			}
			statuses = append(statuses, status)
		}
		if err := ReadyForFinal(in.Text, statuses); err != nil {
			return err
		}
		if err := w.q.SetTeamStatus(ctx, dbgen.SetTeamStatusParams{ID: w.team.ID, Status: "final_submitted"}); err != nil {
			return fmt.Errorf("team status: %w", err)
		}
		if err := w.q.SetTeamAttempts(ctx, dbgen.SetTeamAttemptsParams{TeamID: w.team.ID, Status: "submitted"}); err != nil {
			return fmt.Errorf("hand in attempts: %w", err)
		}
		if err := w.q.KeepFinalVersion(ctx, dbgen.KeepFinalVersionParams{TeamID: w.team.ID, HandedInBy: w.learner}); err != nil {
			return fmt.Errorf("keep the report's version: %w", err)
		}
		if err := logHandIn(ctx, w); err != nil {
			return err
		}
		return tellMarkers(ctx, w, "Project handed in: ", "handed in the final report.")
	})
}

func storeFinal(ctx context.Context, w teamWork, in teamText) error {
	if err := unseen(in.Was, w.team.FinalReport, in.Text); err != nil {
		return err
	}
	text, err := CheckFinalReport(in.Text)
	if err != nil {
		return err
	}
	if err := w.q.SaveFinalReport(ctx, dbgen.SaveFinalReportParams{ID: w.team.ID, Report: text}); err != nil {
		return fmt.Errorf("save final report: %w", err)
	}
	return nil
}

// reflectOnProject keeps the learner's reflection once a teacher has given feedback.
func (s *store) reflectOnProject(ctx context.Context, p Place, id int64, text string) (ProjectView, error) {
	var out ProjectView
	err := pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		q := dbgen.New(tx)
		if err := mayOpen(ctx, q, p, id, KindProject); err != nil {
			return err
		}
		if err := saveReflection(ctx, q, id, p.Learner, text); err != nil {
			return err
		}
		var err error
		out, err = s.projectView(ctx, q, p, id)
		return err
	})
	return out, err
}
