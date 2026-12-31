package account

import (
	"context"
	"fmt"
)

// DiscoverSquad is one study squad of a class the learner has a place in: enough to tell the squads of the class
// apart, and whether it is the learner's own. It never says who is in a squad, only how many.
type DiscoverSquad struct {
	ID      string `json:"id"` // the squad's slug, as the learner's own squads are named
	Name    string `json:"name"`
	Level   string `json:"level"`
	Subject string `json:"subject"`
	Icon    string `json:"icon"`
	Members int    `json:"members"`
	Max     int    `json:"max"` // how many learners the squad may hold
	Mine    bool   `json:"mine"`
	Asking  string `json:"asking"` // whether the learner may ask to join, has asked, or was told not now today
}

// discoverSquads lists the squads of the classes the learner has a place in today (Edwin, 24 December 2026: a learner
// in S3 discovers the study squads of S3 and of no other class). A squad that belongs to no class is not listed, and
// neither is one of a class the learner has left.
func (h *Handler) discoverSquads(ctx context.Context, learner int64) ([]DiscoverSquad, error) {
	rows, err := h.pool.Query(ctx, `
		SELECT s.slug, s.name, s.level_label, s.subject, s.icon_asset,
		       (SELECT count(*)::int FROM study_squad_standing_members m WHERE m.squad_id = s.id), s.max_members,
		       EXISTS (SELECT 1 FROM study_squad_standing_members m WHERE m.squad_id = s.id AND m.user_id = $1),
		       squad_asking(s.id, $1)
		  FROM study_squads s
		 WHERE s.ended_at IS NULL AND EXISTS (SELECT 1 FROM classes_classenrollment e
		                WHERE e.enrolled_class_id = s.class_id AND e.student_id = $1 AND e.status = 'active')
		 ORDER BY s.sort_order, s.id`, learner)
	if err != nil {
		return nil, fmt.Errorf("list the squads of the learner's classes: %w", err)
	}
	defer rows.Close()
	out := []DiscoverSquad{}
	for rows.Next() {
		var d DiscoverSquad
		if err := rows.Scan(&d.ID, &d.Name, &d.Level, &d.Subject, &d.Icon, &d.Members, &d.Max, &d.Mine, &d.Asking); err != nil {
			return nil, fmt.Errorf("read a squad of the learner's classes: %w", err)
		}
		out = append(out, d)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("list the squads of the learner's classes: %w", err)
	}
	return out, nil
}
