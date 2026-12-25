package activities

import (
	"context"
	"fmt"
	"slices"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

// A group project keeps what the team made apart from what each member shows (audit F-66). A rubric line of aspect
// "team" is marked once, and every member's assessment carries that mark; correcting it corrects every assessment that
// carried it, and nobody's own lines. A member with nothing of their own stays unassessed whatever the team was given.
const (
	aspectTeam         = "team"
	aspectContribution = "contribution"
)

// checkTeamLines keeps the team's lines to group projects and off learning outcomes: what a team hands in can't show
// what one learner can do.
func checkTeamLines(in ActivityInput) error {
	group := in.Project != nil && in.Project.Grouping == "group"
	for _, c := range in.Rubric.Criteria {
		switch {
		case c.Aspect != aspectTeam && c.Aspect != aspectContribution:
		case !group:
			return bad("Only a group project marks the team's work or a member's contribution to it.")
		case c.Aspect == aspectTeam && c.CompetencyID != nil:
			return bad("Leave the learning outcome off “%s”. The team's work can't show what one learner can do, so assess the outcome on a line for each member.", c.Name)
		}
	}
	return nil
}

// TeamMark is the mark a team shares on one line, as it stands. Reason is why it was changed, "" for a first mark.
type TeamMark struct {
	CriterionResult
	Reason   string    `json:"reason"`
	MarkedBy string    `json:"marked_by"`
	MarkedAt time.Time `json:"marked_at"`
}

// TeamMarkInput gives or changes the marks a team shares. Changing one needs a reason.
type TeamMarkInput struct {
	Criteria []CriterionResult `json:"criteria"`
	Kind     string            `json:"kind"`
	Reason   string            `json:"reason"`
}

func teamLines(rubric []Criterion) []Criterion {
	out := make([]Criterion, 0, 1)
	for _, c := range rubric {
		if c.Aspect == aspectTeam {
			out = append(out, c)
		}
	}
	return out
}

func teamMarks(ctx context.Context, q *dbgen.Queries, team int64) ([]TeamMark, error) {
	rows, err := q.TeamMarksOf(ctx, team)
	if err != nil {
		return nil, fmt.Errorf("team marks: %w", err)
	}
	out := make([]TeamMark, 0, len(rows))
	for _, r := range rows {
		out = append(out, TeamMark{CriterionResult: CriterionResult{CriterionID: r.CriterionID, Level: r.Level, Marks: int16Ptr(r.Marks), Comment: r.Comment},
			Reason: r.Reason, MarkedBy: r.MarkedByName, MarkedAt: r.MarkedAt.Time})
	}
	return out, nil
}

func sameMark(a, b CriterionResult) bool {
	return a.Level == b.Level && (a.Marks == nil) == (b.Marks == nil) && (a.Marks == nil || *a.Marks == *b.Marks)
}

func resultOn(results []CriterionResult, criterion int64) (CriterionResult, bool) {
	i := slices.IndexFunc(results, func(r CriterionResult) bool { return r.CriterionID == criterion })
	if i < 0 {
		return CriterionResult{}, false
	}
	return results[i], true
}

// lockGroup locks the team behind a member's work, before the work itself as everything that changes a team does, so
// two members assessed at once can't give it two marks. It gives 0 for work that no group made.
func lockGroup(ctx context.Context, q *dbgen.Queries, work StaffAttempt) (int64, error) {
	if work.Activity.Project == nil || work.Activity.Project.Grouping != "group" {
		return 0, nil
	}
	team, err := q.TeamOfAttempt(ctx, work.ID)
	if err != nil {
		return 0, fmt.Errorf("team of attempt: %w", err)
	}
	if _, err := q.LockTeam(ctx, team); err != nil {
		return 0, fmt.Errorf("lock team: %w", err)
	}
	return team, nil
}

// withTeamMarks puts the marks of a team (locked by the caller) into a member's assessment. A marker may leave the
// team's lines out, or send them as they stand; the first member assessed with them gives them to the team.
func withTeamMarks(ctx context.Context, q *dbgen.Queries, team int64, rubric []Criterion, given []CriterionResult, teacher int64) ([]CriterionResult, error) {
	lines := teamLines(rubric)
	if team == 0 || len(lines) == 0 {
		return given, nil
	}
	marks, err := teamMarks(ctx, q, team)
	if err != nil {
		return nil, err
	}
	standing := make([]CriterionResult, 0, len(marks))
	for _, m := range marks {
		standing = append(standing, m.CriterionResult)
	}
	out := slices.Clone(given)
	for _, line := range lines {
		stands, marked := resultOn(standing, line.ID)
		sent, named := resultOn(given, line.ID)
		switch {
		case !marked && !named:
			return nil, bad("Mark “%s” first. It is the group's mark, given once for everyone.", line.Name)
		case !marked:
			if _, err := CheckResults([]CriterionResult{sent}, stored([]Criterion{line})); err != nil {
				return nil, err
			}
			if err := giveTeamMark(ctx, q, team, sent, "", teacher); err != nil {
				return nil, err
			}
		case !named:
			out = append(out, stands)
		case !sameMark(sent, stands):
			return nil, bad("“%s” is the group's mark and it is already given. Change it for the group, and it changes for everyone.", line.Name)
		}
	}
	return out, nil
}

func giveTeamMark(ctx context.Context, q *dbgen.Queries, team int64, r CriterionResult, reason string, teacher int64) error {
	if err := q.AddTeamMark(ctx, dbgen.AddTeamMarkParams{TeamID: team, CriterionID: r.CriterionID, Level: r.Level, Marks: pgInt2(r.Marks),
		Comment: strings.TrimSpace(r.Comment), Reason: reason, MarkedBy: teacher}); err != nil {
		return fmt.Errorf("give the team's mark: %w", err)
	}
	return nil
}

// markTeam gives a team the marks it shares, or changes them. A change corrects the assessment of each member already
// assessed, for the reason given; the ones it replaces stay on record.
func (s *store) markTeam(ctx context.Context, user identity.User, id int64, in TeamMarkInput) (StaffTeam, error) {
	var out StaffTeam
	err := pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		q := dbgen.New(tx)
		if err := s.reviewable(ctx, q, user, id); err != nil {
			return err
		}
		t, err := q.LockTeam(ctx, id)
		if err != nil {
			return fmt.Errorf("lock team: %w", err)
		}
		if t.Status != "final_submitted" && t.Status != "completed" {
			return bad("The group is marked once its final report is handed in.")
		}
		a, err := loadActivity(ctx, q, t.ActivityID)
		if err != nil {
			return err
		}
		given, err := checkTeamMarks(in.Criteria, teamLines(a.Rubric.Criteria))
		if err != nil {
			return err
		}
		changed, replaces, err := keepTeamMarks(ctx, q, id, given, in, user.ID)
		if err != nil {
			return err
		}
		if replaces {
			if err := s.correctMembers(ctx, tx, user, id, changed, in); err != nil {
				return err
			}
		}
		out, err = staffTeam(ctx, q, id)
		return err
	})
	return out, err
}

func checkTeamMarks(given []CriterionResult, lines []Criterion) ([]CriterionResult, error) {
	if len(lines) == 0 {
		return nil, bad("This project has no line for the group's work, so there is no mark to share.")
	}
	if len(given) == 0 {
		return nil, bad("Send a level for each line of the group's work.")
	}
	return CheckResults(given, stored(lines))
}

// keepTeamMarks stores the marks that differ from those standing and says which they are, and whether any replaced one.
func keepTeamMarks(ctx context.Context, q *dbgen.Queries, team int64, given []CriterionResult, in TeamMarkInput, teacher int64) ([]CriterionResult, bool, error) {
	marks, err := teamMarks(ctx, q, team)
	if err != nil {
		return nil, false, err
	}
	changed, replaces := make([]CriterionResult, 0, len(given)), false
	for _, r := range given {
		i := slices.IndexFunc(marks, func(m TeamMark) bool { return m.CriterionID == r.CriterionID })
		if i >= 0 && sameMark(marks[i].CriterionResult, r) && marks[i].Comment == r.Comment {
			continue
		}
		reason := ""
		if i >= 0 {
			if reason, err = CheckReason(in.Reason); err != nil {
				return nil, false, err
			}
			if err := q.SupersedeTeamMark(ctx, dbgen.SupersedeTeamMarkParams{TeamID: team, CriterionID: r.CriterionID}); err != nil {
				return nil, false, fmt.Errorf("supersede the team's mark: %w", err)
			}
			replaces = true
		}
		if err := giveTeamMark(ctx, q, team, r, reason, teacher); err != nil {
			return nil, false, err
		}
		changed = append(changed, r)
	}
	return changed, replaces, nil
}

// correctMembers puts the team's changed marks into the assessment of every member already assessed.
func (s *store) correctMembers(ctx context.Context, tx pgx.Tx, user identity.User, team int64, changed []CriterionResult, in TeamMarkInput) error {
	q := dbgen.New(tx)
	schools, err := s.teachingSchools(ctx, user.ID)
	if err != nil {
		return err
	}
	members, err := q.TeamMembers(ctx, team)
	if err != nil {
		return fmt.Errorf("team members: %w", err)
	}
	for _, m := range members {
		if m.AttemptStatus != "assessed" {
			continue
		}
		work, err := staffAttempt(ctx, q, m.AttemptID, schools, user.ID)
		if err != nil {
			return err
		}
		stands := work.Assessment
		if stands == nil {
			return fmt.Errorf("attempt %d is assessed and has no assessment", m.AttemptID)
		}
		criteria := slices.Clone(stands.Criteria)
		for i, c := range criteria {
			if r, ok := resultOn(changed, c.CriterionID); ok {
				criteria[i] = r
			}
		}
		if err := correctWork(ctx, tx, user, work, CorrectionInput{Kind: in.Kind, Reason: in.Reason, Feedback: stands.Feedback, Criteria: criteria,
			Scores: stands.Scores, BasisScores: stands.BasisScores}); err != nil {
			return err
		}
	}
	return nil
}
