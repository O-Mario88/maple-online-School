package subjects

import (
	"slices"
	"time"

	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

// kindExercise marks a portfolio entry for an exercise; the others carry their activity's kind.
const kindExercise = "exercise"

// PortfolioOutcome is a learning outcome a piece of work speaks to, with the level a teacher assessed it at there
// ("" for practice, which is never evidence of competency).
type PortfolioOutcome struct {
	Code        string `json:"code"`
	Description string `json:"description"`
	Level       string `json:"level"`
}

// Verification is how a teacher saw a practical carried out (5c).
type Verification struct {
	Method string     `json:"method"`
	By     string     `json:"by"`
	At     *time.Time `json:"at"`
}

// ProjectWork is the learner's team's way through a project (5b).
type ProjectWork struct {
	Team             string     `json:"team"`
	ProposalTitle    string     `json:"proposal_title"`
	ProposalApproved bool       `json:"proposal_approved"`
	Milestones       int        `json:"milestones"`
	Accepted         int        `json:"accepted"`
	Contribution     string     `json:"contribution"`
	FinalSubmittedAt *time.Time `json:"final_submitted_at"`
}

// PortfolioEntry is one piece of the learner's own work: an Activity of Integration, project or practical they
// handed in, or an exercise they tried, with what a teacher said and the outcomes it speaks to.
type PortfolioEntry struct {
	Kind         string             `json:"kind"`
	ID           int64              `json:"id"`
	Title        string             `json:"title"`
	SubjectKey   string             `json:"subject_key"`
	SubjectName  string             `json:"subject_name"`
	Status       string             `json:"status"`
	HandedInAt   *time.Time         `json:"handed_in_at"`
	AssessedAt   *time.Time         `json:"assessed_at"`
	AssessedBy   string             `json:"assessed_by"`
	Feedback     string             `json:"feedback"`
	Reflection   string             `json:"reflection"`
	Outcomes     []PortfolioOutcome `json:"outcomes"`
	Verification *Verification      `json:"verification"`
	Project      *ProjectWork       `json:"project"`
	Best         *int               `json:"best"`
}

// Portfolio is GET /api/v1/learner/portfolio/: the learner's own work, newest first. Only they read it here (§52).
type Portfolio struct {
	Entries []PortfolioEntry `json:"entries"`
}

func portfolioOf(in progressInput) Portfolio {
	out := []PortfolioEntry{}
	for _, a := range in.activities {
		if e, ok := activityEntry(in, a); ok {
			out = append(out, e)
		}
	}
	outcomes := map[int64]dbgen.CoverageOutcomesRow{}
	for _, s := range in.subjects {
		for _, o := range s.outcomes {
			outcomes[o.ID] = o
		}
	}
	for _, e := range in.exercises {
		if e.Attempts > 0 {
			out = append(out, exerciseEntry(in, e, outcomes))
		}
	}
	slices.SortStableFunc(out, func(a, b PortfolioEntry) int { return compareDue(latest(b), latest(a)) })
	return Portfolio{Entries: out}
}

// latest is when an entry last moved: assessed, else handed in.
func latest(e PortfolioEntry) *time.Time {
	if e.AssessedAt != nil {
		return e.AssessedAt
	}
	return e.HandedInAt
}

// activityEntry is an activity the learner handed in, or a project their team has begun.
func activityEntry(in progressInput, a dbgen.ProgressActivitiesRow) (PortfolioEntry, bool) {
	team, onTeam := in.teams[a.ID]
	if !a.SubmittedAt.Valid && !(a.Kind == kindProject && onTeam) {
		return PortfolioEntry{}, false
	}
	s, _ := subjectOf(in, a.ClassLevelID, a.SubjectID)
	e := PortfolioEntry{Kind: a.Kind, ID: a.ID, Title: a.Title, SubjectKey: s.Key, SubjectName: s.Name, Status: a.AttemptStatus,
		HandedInAt: tsPtr(a.SubmittedAt), Reflection: a.Reflection, Outcomes: activityOutcomes(in.evidence, a.ID)}
	if e.Status == "" {
		e.Status = "in_progress"
	}
	if x, ok := in.assessments[a.AttemptID]; ok && a.AttemptID != 0 {
		e.AssessedAt, e.AssessedBy, e.Feedback = tsPtr(x.AssessedAt), x.Assessor, x.Feedback
	}
	if v, ok := in.verifications[a.AttemptID]; ok && a.AttemptID != 0 {
		e.Verification = &Verification{Method: v.Method, By: v.Verifier, At: tsPtr(v.VerifiedAt)}
	}
	if onTeam {
		e.Project = &ProjectWork{Team: team.Name, ProposalTitle: team.ProposalTitle, ProposalApproved: team.ProposalApprovedAt.Valid,
			Milestones: int(team.Milestones), Accepted: int(team.Accepted), Contribution: team.Contribution,
			FinalSubmittedAt: tsPtr(team.FinalSubmittedAt)}
		if e.HandedInAt == nil {
			e.HandedInAt = e.Project.FinalSubmittedAt
		}
	}
	return e, true
}

// activityOutcomes is the outcomes an activity's assessments recorded evidence on, each at its latest level.
func activityOutcomes(evidence []dbgen.ProgressEvidenceRow, activity int64) []PortfolioOutcome {
	out, seen := []PortfolioOutcome{}, map[int64]bool{}
	for _, ev := range evidence {
		if ev.ActivityID != activity || seen[ev.CompetencyID] {
			continue
		}
		seen[ev.CompetencyID] = true
		out = append(out, PortfolioOutcome{Code: ev.Code, Description: ev.Description, Level: ev.Level})
	}
	return out
}

// exerciseEntry is an exercise the learner tried, read by their best checked try.
func exerciseEntry(in progressInput, e dbgen.ProgressExercisesRow, outcomes map[int64]dbgen.CoverageOutcomesRow) PortfolioEntry {
	s, _ := subjectOf(in, e.ClassLevelID, e.SubjectID)
	entry := PortfolioEntry{Kind: kindExercise, ID: e.ID, Title: e.Title, SubjectKey: s.Key, SubjectName: s.Name,
		Status: exerciseReading(e), HandedInAt: tsPtr(e.TriedAt), Outcomes: []PortfolioOutcome{}}
	practised := []int64{}
	for _, b := range in.byOutcome {
		if b.ExerciseID == e.ID {
			practised = append(practised, b.OutcomeID)
		}
	}
	if len(practised) == 0 && e.OutcomeID.Valid {
		practised = append(practised, e.OutcomeID.Int64)
	}
	for _, id := range practised {
		if o, ok := outcomes[id]; ok {
			entry.Outcomes = append(entry.Outcomes, PortfolioOutcome{Code: o.Code, Description: o.Description})
		}
	}
	if e.Best >= 0 {
		best := int(e.Best)
		entry.Best = &best
	}
	return entry
}
