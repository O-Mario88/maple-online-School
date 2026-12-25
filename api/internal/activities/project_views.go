package activities

import (
	"context"
	"fmt"
	"time"

	"github.com/jackc/pgx/v5/pgtype"

	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

// evidenceSource is how competency evidence names the kind of activity it came from.
var evidenceSource = map[string]string{KindIntegration: "activity_of_integration", KindProject: "project", KindPractical: "practical"}

// Milestone is one of a project's milestones.
type Milestone struct {
	ID           int64   `json:"id"`
	Position     int16   `json:"position"`
	Title        string  `json:"title"`
	Description  string  `json:"description"`
	EvidenceKind string  `json:"evidence_kind"`
	DueOn        *string `json:"due_on"`
}

// ProjectBrief is a project's brief and milestones.
type ProjectBrief struct {
	// DrivingQuestion is the open question the project answers, or "" if the teacher has not written one.
	DrivingQuestion  string   `json:"driving_question"`
	Type             string   `json:"type"`
	Grouping         string   `json:"grouping"`
	GroupSize        *int16   `json:"group_size"`
	Objectives       []string `json:"objectives"`
	Weeks            *int16   `json:"weeks"`
	Safety           string   `json:"safety"`
	ReflectionPrompt string   `json:"reflection_prompt"`
	ProposalRequired bool     `json:"proposal_required"`
	// DefenceQuestion is what every member answers for themselves once the final report is in; "" asks for no defence.
	DefenceQuestion string `json:"defence_question"`
	// FirstQuestion is what every member of a group answers alone before they see the team's work; "" asks nothing.
	FirstQuestion string      `json:"first_question"`
	Milestones    []Milestone `json:"milestones"`
}

// ProjectSummary is a project in a subject's list, with the learner's team status ("" before they have a team) and
// how many milestones the team has handed in.
type ProjectSummary struct {
	ID         int64      `json:"id"`
	Title      string     `json:"title"`
	Framing    string     `json:"framing"`
	Origin     string     `json:"origin"`
	Status     string     `json:"status"`
	Type       string     `json:"type"`
	Grouping   string     `json:"grouping"`
	Weeks      *int16     `json:"weeks"`
	DueAt      *time.Time `json:"due_at"`
	TeamStatus string     `json:"team_status"`
	Milestones int32      `json:"milestones"`
	HandedIn   int32      `json:"handed_in"`
	// OutcomesVerified says its outcomes come from a syllabus Maple holds, so a Maple project is not illustrative.
	OutcomesVerified bool `json:"outcomes_verified"`
}

// TeamMember is a member of a team. Staff also see each member's attempt: their view of each criterion, their
// reflection and their assessment.
type TeamMember struct {
	LearnerID      int64    `json:"learner_id"`
	Name           string   `json:"name"`
	Responsibility string   `json:"responsibility"`
	Contribution   string   `json:"contribution"`
	AttemptStatus  string   `json:"attempt_status"`
	Attempt        *Attempt `json:"attempt"`
	// Defences are the member's own, the latest hand-in's first. Staff only: null for a learner.
	Defences []Defence `json:"defences"`
	// OwnPart is whether the member has given something of their own to assess (ownPart). Staff only: null for a learner.
	OwnPart *bool `json:"own_part"`
	// FirstAnswer is what the member answered alone before the team worked together. Staff only: null for a learner, and
	// for a member who gave none.
	FirstAnswer *FirstAnswer `json:"first_answer"`
}

// Proposal is a team's proposal.
type Proposal struct {
	Title       string     `json:"title"`
	Aim         string     `json:"aim"`
	Method      string     `json:"method"`
	Resources   string     `json:"resources"`
	SubmittedAt *time.Time `json:"submitted_at"`
	ApprovedAt  *time.Time `json:"approved_at"`
}

// MilestoneWork is a team's work on a milestone.
type MilestoneWork struct {
	MilestoneID int64      `json:"milestone_id"`
	Status      string     `json:"status"`
	Evidence    string     `json:"evidence"`
	SavedBy     string     `json:"saved_by"`
	SavedAt     time.Time  `json:"saved_at"`
	SubmittedAt *time.Time `json:"submitted_at"`
	// Versions are the milestone as the team handed it in each time, the first one first.
	Versions []WorkVersion `json:"versions"`
}

// WorkVersion is a milestone or final report as the team handed it in. HandedInBy is "" where it was not recorded.
type WorkVersion struct {
	Version    int32     `json:"version"`
	Text       string    `json:"text"`
	HandedInBy string    `json:"handed_in_by"`
	HandedInAt time.Time `json:"handed_in_at"`
}

// JournalEntry is an entry in a team's project journal.
type JournalEntry struct {
	ID        int64     `json:"id"`
	LearnerID int64     `json:"learner_id"`
	Author    string    `json:"author"`
	Body      string    `json:"body"`
	CreatedAt time.Time `json:"created_at"`
}

// Review is a teacher's review of a proposal, a milestone or a final report.
type Review struct {
	Stage       string    `json:"stage"`
	MilestoneID *int64    `json:"milestone_id"`
	Decision    string    `json:"decision"`
	Feedback    string    `json:"feedback"`
	Reviewer    string    `json:"reviewer"`
	ReviewedAt  time.Time `json:"reviewed_at"`
}

// Team is a team's work on a project. Reviewed says whether a teacher reviews it: a team none of whose members is in
// a school carries on without approval, and nothing it does is assessed.
type Team struct {
	ID               int64           `json:"id"`
	Name             string          `json:"name"`
	Status           string          `json:"status"`
	Reviewed         bool            `json:"reviewed"`
	Proposal         Proposal        `json:"proposal"`
	Members          []TeamMember    `json:"members"`
	Work             []MilestoneWork `json:"work"`
	Journal          []JournalEntry  `json:"journal"`
	Reviews          []Review        `json:"reviews"`
	FinalReport      string          `json:"final_report"`
	FinalSubmittedAt *time.Time      `json:"final_submitted_at"`
	FinalSubmissions int32           `json:"final_submissions"`
	// FinalVersions are the final report as the team handed it in each time, the first one first.
	FinalVersions []WorkVersion `json:"final_versions"`
}

// ProjectView is a project as a learner opens it: the project, their team (null before they have one) and their
// own attempt.
type ProjectView struct {
	// LearnerID is the learner reading it, so they find themselves among the team's members.
	LearnerID int64    `json:"learner_id"`
	Activity  Activity `json:"activity"`
	Team      *Team    `json:"team"`
	Attempt   *Attempt `json:"attempt"`
	// Defence is the learner's own defence of the final report as last handed in, or null.
	Defence *Defence `json:"defence"`
	// ContributionQuestions are the learner's own questions about who did what. No other member is told of them.
	ContributionQuestions []ContributionQuestion `json:"contribution_questions"`
	// FirstAnswer is the learner's own answer to the project's first question, or null.
	FirstAnswer *FirstAnswer `json:"first_answer"`
	// FirstAnswerDue is whether they still owe it. While they do, the team is given without anything it wrote.
	FirstAnswerDue bool `json:"first_answer_due"`
}

// StaffTeam is a team as a teacher reviews it, beside the project.
type StaffTeam struct {
	Team
	Activity Activity `json:"activity"`
	// Marks are the marks the team shares, as they stand; empty until one is given.
	Marks []TeamMark `json:"marks"`
	// ContributionQuestions are what members have asked about who did what, the first one first.
	ContributionQuestions []ContributionQuestion `json:"contribution_questions"`
	// RoleChanges are the changes to who does which part, the first one first.
	RoleChanges []RoleChange `json:"role_changes"`
}

// WaitingTeam is a team waiting for a teacher, and what for.
type WaitingTeam struct {
	ID                int64      `json:"id"`
	Name              string     `json:"name"`
	Status            string     `json:"status"`
	Activity          int64      `json:"activity"`
	Title             string     `json:"title"`
	ClassName         string     `json:"class_name"`
	SubjectName       string     `json:"subject_name"`
	Members           string     `json:"members"`
	MilestonesWaiting int32      `json:"milestones_waiting"`
	WaitingSince      *time.Time `json:"waiting_since"`
}

// Group is a group a teacher formed, with its members.
type Group struct {
	ID      int64        `json:"id"`
	Name    string       `json:"name"`
	Status  string       `json:"status"`
	Members []TeamMember `json:"members"`
}

// Candidate is a learner a teacher may put in a group, with the group they are in (null for none).
type Candidate struct {
	ID    int64  `json:"id"`
	Name  string `json:"name"`
	Group *int64 `json:"group"`
}

// Groups is a group project's groups and the learners who may join them.
type Groups struct {
	Groups   []Group     `json:"groups"`
	Learners []Candidate `json:"learners"`
}

func dateString(d pgtype.Date) *string {
	if !d.Valid {
		return nil
	}
	s := d.Time.Format(dateLayout)
	return &s
}

func pgDate(s *string) pgtype.Date {
	if s == nil {
		return pgtype.Date{}
	}
	t, err := time.Parse(dateLayout, *s)
	if err != nil {
		return pgtype.Date{}
	}
	return pgtype.Date{Time: t, Valid: true}
}

// loadBrief reads a project's brief and milestones.
func loadBrief(ctx context.Context, q *dbgen.Queries, id int64) (*ProjectBrief, error) {
	b, err := q.ProjectBriefOf(ctx, id)
	if err != nil {
		return nil, fmt.Errorf("project brief: %w", err)
	}
	rows, err := q.ProjectMilestonesOf(ctx, id)
	if err != nil {
		return nil, fmt.Errorf("project milestones: %w", err)
	}
	out := &ProjectBrief{DrivingQuestion: b.DrivingQuestion, Type: b.ProjectType, Grouping: b.Grouping, GroupSize: int16Ptr(b.GroupSize), Objectives: b.Objectives,
		Weeks: int16Ptr(b.Weeks), Safety: b.Safety, ReflectionPrompt: b.ReflectionPrompt, ProposalRequired: b.ProposalRequired,
		DefenceQuestion: b.DefenceQuestion, FirstQuestion: b.FirstQuestion,
		Milestones: make([]Milestone, 0, len(rows))}
	for _, m := range rows {
		out.Milestones = append(out.Milestones, Milestone{ID: m.ID, Position: m.Position, Title: m.Title, Description: m.Description,
			EvidenceKind: m.EvidenceKind, DueOn: dateString(m.DueOn)})
	}
	return out, nil
}

// loadTeam reads a team's work; staff also get each member's attempt.
func loadTeam(ctx context.Context, q *dbgen.Queries, id int64, staff bool) (Team, error) {
	t, err := q.TeamByID(ctx, id)
	if err != nil {
		return Team{}, fmt.Errorf("team: %w", err)
	}
	reviewed, err := q.TeamHasSchool(ctx, id)
	if err != nil {
		return Team{}, fmt.Errorf("team school: %w", err)
	}
	out := Team{ID: t.ID, Name: t.Name, Status: t.Status, Reviewed: reviewed, FinalReport: t.FinalReport,
		FinalSubmittedAt: timePtr(t.FinalSubmittedAt), FinalSubmissions: t.FinalSubmissions,
		Proposal: Proposal{Title: t.ProposalTitle, Aim: t.ProposalAim, Method: t.ProposalMethod, Resources: t.ProposalResources,
			SubmittedAt: timePtr(t.ProposalSubmittedAt), ApprovedAt: timePtr(t.ProposalApprovedAt)}}
	if out.Members, err = loadMembers(ctx, q, id, staff); err != nil {
		return Team{}, err
	}
	if out.Work, err = loadWork(ctx, q, id); err != nil {
		return Team{}, err
	}
	if err := loadVersions(ctx, q, id, &out); err != nil {
		return Team{}, err
	}
	if out.Journal, err = loadJournal(ctx, q, id); err != nil {
		return Team{}, err
	}
	if out.Reviews, err = loadReviews(ctx, q, id); err != nil {
		return Team{}, err
	}
	return out, nil
}

func loadMembers(ctx context.Context, q *dbgen.Queries, team int64, staff bool) ([]TeamMember, error) {
	rows, err := q.TeamMembers(ctx, team)
	if err != nil {
		return nil, fmt.Errorf("team members: %w", err)
	}
	var alone map[int64]FirstAnswer
	if staff {
		if alone, err = firstAnswers(ctx, q, team); err != nil {
			return nil, err
		}
	}
	out := make([]TeamMember, 0, len(rows))
	for _, m := range rows {
		member := TeamMember{LearnerID: m.LearnerID, Name: m.Name, Responsibility: m.Responsibility, Contribution: m.Contribution,
			AttemptStatus: m.AttemptStatus}
		if staff {
			row, err := q.AttemptByID(ctx, m.AttemptID)
			if err != nil {
				return nil, fmt.Errorf("member attempt: %w", err)
			}
			work, err := attemptOf(ctx, q, row)
			if err != nil {
				return nil, err
			}
			member.Attempt = &work
			if given, ok := alone[m.LearnerID]; ok {
				member.FirstAnswer = &given
			}
			if member.Defences, err = memberDefences(ctx, q, team, m.LearnerID); err != nil {
				return nil, err
			}
		}
		out = append(out, member)
	}
	return out, nil
}

func loadWork(ctx context.Context, q *dbgen.Queries, team int64) ([]MilestoneWork, error) {
	rows, err := q.MilestoneWorkOf(ctx, team)
	if err != nil {
		return nil, fmt.Errorf("milestone work: %w", err)
	}
	out := make([]MilestoneWork, 0, len(rows))
	for _, w := range rows {
		out = append(out, MilestoneWork{MilestoneID: w.MilestoneID, Status: w.Status, Evidence: w.Evidence, SavedBy: w.SavedByName,
			SavedAt: w.SavedAt.Time, SubmittedAt: timePtr(w.SubmittedAt), Versions: []WorkVersion{}})
	}
	return out, nil
}

// loadVersions puts every version a team handed in beside the work it is of.
func loadVersions(ctx context.Context, q *dbgen.Queries, team int64, out *Team) error {
	rows, err := q.WorkVersionsOf(ctx, team)
	if err != nil {
		return fmt.Errorf("work versions: %w", err)
	}
	out.FinalVersions = []WorkVersion{}
	at := make(map[int64]int, len(out.Work))
	for i, w := range out.Work {
		at[w.MilestoneID] = i
	}
	for _, r := range rows {
		v := WorkVersion{Version: r.Version, Text: r.Body, HandedInBy: r.HandedInByName, HandedInAt: r.HandedInAt.Time}
		if !r.MilestoneID.Valid {
			out.FinalVersions = append(out.FinalVersions, v)
			continue
		}
		if i, ok := at[r.MilestoneID.Int64]; ok {
			out.Work[i].Versions = append(out.Work[i].Versions, v)
		}
	}
	return nil
}

func loadJournal(ctx context.Context, q *dbgen.Queries, team int64) ([]JournalEntry, error) {
	rows, err := q.JournalOf(ctx, team)
	if err != nil {
		return nil, fmt.Errorf("journal: %w", err)
	}
	out := make([]JournalEntry, 0, len(rows))
	for _, j := range rows {
		out = append(out, JournalEntry{ID: j.ID, LearnerID: j.LearnerID, Author: j.Author, Body: j.Body, CreatedAt: j.CreatedAt.Time})
	}
	return out, nil
}

func loadReviews(ctx context.Context, q *dbgen.Queries, team int64) ([]Review, error) {
	rows, err := q.ReviewsOf(ctx, team)
	if err != nil {
		return nil, fmt.Errorf("reviews: %w", err)
	}
	out := make([]Review, 0, len(rows))
	for _, r := range rows {
		out = append(out, Review{Stage: r.Stage, MilestoneID: int64Ptr(r.MilestoneID), Decision: r.Decision, Feedback: r.Feedback,
			Reviewer: r.Reviewer, ReviewedAt: r.ReviewedAt.Time})
	}
	return out, nil
}
