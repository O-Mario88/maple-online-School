package classsquads

import (
	"context"
	"fmt"
)

// Reach is how far a squad reached, as counts of learners and never names (audit of 24 December 2026, section 7A.6).
// Invited is out of Eligible, Declined and Waiting are out of Invited, and the rest are out of Joined. It says who the
// squad got to, not that the squad caused anything: a learner who did well may have done so without it.
type Reach struct {
	// Eligible have a place in the class today.
	Eligible int `json:"eligible"`
	Invited  int `json:"invited"`
	Declined int `json:"declined"`
	Waiting  int `json:"waiting"`
	Joined   int `json:"joined"`
	// TookPart wrote a message that stands or their own part of the group work; HandedIn are in a team that handed in.
	TookPart int `json:"took_part"`
	HandedIn int `json:"handed_in"`
	// Blocked said that something stands in the way of study given through the squad.
	Blocked int `json:"blocked"`
	// Assessed have marked work of their own since they joined, and Alone did such work without help.
	Assessed int `json:"assessed"`
	Alone    int `json:"alone"`
}

// reach counts them; learners is the squad's progress, which already says whose own work was marked since they joined.
func (s *store) reach(ctx context.Context, squad int64, learners []Progress) (Reach, error) {
	out := Reach{Joined: len(learners)}
	for _, p := range learners {
		if p.Messages > 0 || p.PartsDone > 0 {
			out.TookPart++
		}
		if p.After != nil {
			out.Assessed++
			if p.After.Support == "alone" {
				out.Alone++
			}
		}
	}
	// A learner asked twice counts once, by the latest answer. An invitation taken back was never theirs to answer.
	err := s.pool.QueryRow(ctx, `
		WITH enrolled AS (
		  SELECT e.student_id AS id FROM study_squads s JOIN classes_classenrollment e ON e.enrolled_class_id = s.class_id AND e.status = 'active' WHERE s.id = $1
		), asked AS (
		  SELECT DISTINCT ON (i.learner_id) i.learner_id, i.status, i.respond_by >= (now() AT TIME ZONE 'Africa/Kampala')::date AS open
		    FROM study_squad_invitations i JOIN enrolled ON enrolled.id = i.learner_id
		   WHERE i.squad_id = $1 AND i.status <> 'withdrawn' ORDER BY i.learner_id, i.id DESC
		), members AS (SELECT user_id FROM study_squad_standing_members WHERE squad_id = $1)
		SELECT (SELECT count(*) FROM enrolled), (SELECT count(*) FROM asked), (SELECT count(*) FROM asked WHERE status = 'declined'),
		       (SELECT count(*) FROM asked WHERE status = 'open' AND open),
		       (SELECT count(DISTINCT p.learner_id) FROM study_squad_projects k JOIN project_teams t ON t.id = k.team_id AND t.status IN ('final_submitted', 'completed')
		          JOIN project_team_members p ON p.team_id = t.id JOIN members m ON m.user_id = p.learner_id WHERE k.squad_id = $1),
		       (SELECT count(DISTINCT c.learner_id) FROM study_recommendations q JOIN study_recommendation_recipients c ON c.recommendation_id = q.id AND c.state = 'blocked'
		          JOIN members m ON m.user_id = c.learner_id WHERE q.squad_id = $1 AND q.status = 'active')`, squad).
		Scan(&out.Eligible, &out.Invited, &out.Declined, &out.Waiting, &out.HandedIn, &out.Blocked)
	if err != nil {
		return Reach{}, fmt.Errorf("count whom a squad reached: %w", err)
	}
	return out, nil
}
