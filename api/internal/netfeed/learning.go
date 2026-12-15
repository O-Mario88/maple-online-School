package netfeed

import (
	"context"
	"fmt"
	"log/slog"
	"net/http"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
)

// classFaces is how many classmates' faces the learning space's class card shows.
const classFaces = 5

// Classmates are the other learners at the learner's level in their school: a count and some faces, never names.
type Classmates struct {
	Count int64    `json:"count"`
	Faces []string `json:"faces"`
}

// Today is what the learner did today, in Kampala, for Today's Learning Space.
type Today struct {
	Answered bool `json:"answered"`
	Projects bool `json:"projects"`
	Teachers bool `json:"teachers"`
	Groups   bool `json:"groups"`
}

// Badges the learner has earned on the network.
type Badges struct {
	Active   bool `json:"active"`
	Helpful  bool `json:"helpful"`
	Projects bool `json:"projects"`
}

type Learning struct {
	Classmates Classmates `json:"classmates"`
	Today      Today      `json:"today"`
	Badges     Badges     `json:"badges"`
}

// The learner's own class is the one at their highest level, first listed on a tie (as the app's homeClass);
// their classmates are the other learners in their school's classes at that level.
const classmatesSQL = `
	WITH home AS (
		SELECT c.institution_id, c.class_level_id FROM classes_classenrollment e JOIN classes_class c ON c.id = e.enrolled_class_id
		WHERE e.student_id = $1 AND e.status = 'active' ORDER BY c.class_level_id DESC, c.id LIMIT 1)
	SELECT DISTINCT e.student_id FROM classes_classenrollment e JOIN classes_class c ON c.id = e.enrolled_class_id JOIN home h
	  ON c.institution_id = h.institution_id AND c.class_level_id = h.class_level_id
	WHERE e.status = 'active' AND e.student_id <> $1`

const learningSQL = `
	WITH today AS (SELECT (date_trunc('day', now() AT TIME ZONE 'Africa/Kampala') AT TIME ZONE 'Africa/Kampala') AS start),
	     joins AS (SELECT r.created_at FROM net_reactions r JOIN net_posts p ON p.id = r.post_id
	               WHERE r.user_id = $1 AND r.kind = 'join' AND p.kind = 'project')
	SELECT
	  EXISTS (SELECT 1 FROM net_answers a, today WHERE a.learner_id = $1 AND a.created_at >= today.start),
	  EXISTS (SELECT 1 FROM joins, today WHERE joins.created_at >= today.start),
	  EXISTS (SELECT 1 FROM net_answers a JOIN net_posts p ON p.id = a.post_id JOIN accounts_user u ON u.id = p.author_id, today
	          WHERE a.learner_id = $1 AND a.created_at >= today.start AND u.role = 'teacher'),
	  EXISTS (SELECT 1 FROM study_squad_members m, today WHERE m.user_id = $1 AND m.joined_at >= today.start),
	  EXISTS (SELECT 1 FROM net_answers a WHERE a.learner_id = $1),
	  EXISTS (SELECT 1 FROM net_answers a WHERE a.learner_id = $1 AND a.helpful),
	  EXISTS (SELECT 1 FROM joins)`

// Learning is the learner's class card, today's ticks and their badges.
func (s *PostgresStore) Learning(ctx context.Context, user int64, links Links) (Learning, error) {
	out := Learning{Classmates: Classmates{Faces: []string{}}}
	err := s.pool.QueryRow(ctx, learningSQL, user).Scan(&out.Today.Answered, &out.Today.Projects, &out.Today.Teachers, &out.Today.Groups,
		&out.Badges.Active, &out.Badges.Helpful, &out.Badges.Projects)
	if err != nil {
		return Learning{}, fmt.Errorf("today and badges: %w", err)
	}
	if err := s.pool.QueryRow(ctx, `SELECT count(*) FROM (`+classmatesSQL+`) m`, user).Scan(&out.Classmates.Count); err != nil {
		return Learning{}, fmt.Errorf("count classmates: %w", err)
	}
	rows, err := s.pool.Query(ctx, `SELECT m.student_id FROM (`+classmatesSQL+`) m
		WHERE EXISTS (SELECT 1 FROM profile_photos p WHERE p.user_id = m.student_id) ORDER BY m.student_id LIMIT $2`, user, classFaces)
	if err != nil {
		return Learning{}, fmt.Errorf("classmates' faces: %w", err)
	}
	var pictured []int64
	for rows.Next() {
		var id int64
		if err := rows.Scan(&id); err != nil {
			rows.Close()
			return Learning{}, fmt.Errorf("classmates' faces: %w", err)
		}
		pictured = append(pictured, id)
	}
	rows.Close()
	faces, err := links.Links(ctx, pictured)
	if err != nil {
		return Learning{}, err
	}
	for _, id := range pictured {
		if f, ok := faces[id]; ok {
			out.Classmates.Faces = append(out.Classmates.Faces, f)
		}
	}
	return out, nil
}

func (h *Handler) learning(w http.ResponseWriter, r *http.Request) {
	out, err := h.store.Learning(r.Context(), identity.UserFrom(r.Context()).ID, h.links)
	if err != nil {
		slog.Error("netfeed: learning space", "err", err)
		httpx.WriteError(w, http.StatusInternalServerError, "server_error", "Something went wrong. Please try again.")
		return
	}
	httpx.WriteJSON(w, http.StatusOK, out)
}
