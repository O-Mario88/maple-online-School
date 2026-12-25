package activities

import (
	"context"
	"fmt"
	"time"

	"github.com/jackc/pgx/v5/pgtype"

	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

// RoleChange is one change to the part a member has in the team's work.
type RoleChange struct {
	LearnerID int64     `json:"learner_id"`
	Name      string    `json:"name"`
	Was       string    `json:"was"`
	Became    string    `json:"became"`
	ChangedBy string    `json:"changed_by"`
	ChangedAt time.Time `json:"changed_at"`
}

func roleChanges(ctx context.Context, q *dbgen.Queries, team int64) ([]RoleChange, error) {
	rows, err := q.RoleChangesOf(ctx, team)
	if err != nil {
		return nil, fmt.Errorf("role changes: %w", err)
	}
	out := make([]RoleChange, 0, len(rows))
	for _, r := range rows {
		out = append(out, RoleChange{LearnerID: r.LearnerID, Name: r.Name, Was: r.Was, Became: r.Became, ChangedBy: r.ChangedByName, ChangedAt: r.ChangedAt.Time})
	}
	return out, nil
}

// setRole gives a member their part and says whether it changed.
func setRole(ctx context.Context, q *dbgen.Queries, team, learner, by int64, role string) (bool, error) {
	n, err := q.SetMemberResponsibility(ctx, dbgen.SetMemberResponsibilityParams{TeamID: team, LearnerID: learner, Responsibility: role, ChangedBy: by})
	if err != nil {
		return false, fmt.Errorf("responsibility: %w", err)
	}
	return n > 0, nil
}

// rotateRoles moves every part on to the next member, so nobody is always the one who writes or presents.
func (s *store) rotateRoles(ctx context.Context, user identity.User, team int64) (StaffTeam, error) {
	return s.reviewing(ctx, user, team, func(q *dbgen.Queries, t dbgen.ProjectTeam, _ pgtype.Int8) error {
		if t.Status == "final_submitted" || t.Status == "completed" {
			return bad("This group has handed in its final report, so its parts can't change.")
		}
		members, err := q.TeamMembers(ctx, team)
		if err != nil {
			return fmt.Errorf("team members: %w", err)
		}
		moved := false
		for i, m := range members {
			role := members[(i+len(members)-1)%len(members)].Responsibility
			changed, err := setRole(ctx, q, team, m.LearnerID, user.ID, role)
			if err != nil {
				return err
			}
			if !changed {
				continue
			}
			moved = true
			what := " gave you a new part in your group's work: " + role + "."
			if role == "" {
				what = " passed your part in your group's work to another member. You have no named part just now."
			}
			if err := tellMember(ctx, q, m.AttemptID, user.ID, "Your part has changed: ", what); err != nil {
				return err
			}
		}
		if !moved {
			return bad("Give the members different parts first, then they can take turns.")
		}
		return nil
	})
}
