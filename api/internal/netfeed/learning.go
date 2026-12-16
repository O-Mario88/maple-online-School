package netfeed

import (
	"context"
	"fmt"
	"log/slog"
	"net/http"
	"strings"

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

const (
	// peopleShown is how many people "People to Connect With" suggests, learners first then a teacher in turn.
	peopleShown = 3
	trendsShown = 5
)

// Person is someone at the learner's level in another school that Connect can invite to a study group.
// Learners are shown by first name and initial.
type Person struct {
	ID    int64   `json:"id"`
	Name  string  `json:"name"`
	Role  string  `json:"role"`
	Place string  `json:"place"`
	Photo *string `json:"photo"`
}

// Trend is a hashtag and how many posts use it.
type Trend struct {
	Tag   string `json:"tag"`
	Posts int64  `json:"posts"`
}

// Learners at the viewer's own level in other schools, and the teachers of that level there; those with a
// photo first, then the newest to Maple.
const peopleSQL = `
	WITH home AS (
		SELECT c.institution_id, c.class_level_id FROM classes_classenrollment e JOIN classes_class c ON c.id = e.enrolled_class_id
		WHERE e.student_id = $1 AND e.status = 'active' ORDER BY c.class_level_id DESC, c.id LIMIT 1),
	level AS (
		SELECT c.id, c.institution_id, c.teacher_id FROM classes_class c JOIN home h
		  ON c.class_level_id = h.class_level_id AND c.institution_id <> h.institution_id),
	people AS (
		(SELECT DISTINCT ON (e.student_id) e.student_id AS id, 'Learner' AS role, l.institution_id
		 FROM level l JOIN classes_classenrollment e ON e.enrolled_class_id = l.id AND e.status = 'active'
		 ORDER BY e.student_id, l.id)
		UNION ALL
		(SELECT DISTINCT ON (l.teacher_id) l.teacher_id, 'Teacher', l.institution_id FROM level l ORDER BY l.teacher_id, l.id))
	SELECT p.id, u.full_name, p.role, i.name FROM people p
	JOIN accounts_user u ON u.id = p.id AND u.is_active
	JOIN institutions_institution i ON i.id = p.institution_id
	ORDER BY p.role, EXISTS (SELECT 1 FROM profile_photos f WHERE f.user_id = p.id) DESC, p.id DESC`

// People suggests people at the learner's level in other schools: learners and teachers in turn.
func (s *PostgresStore) People(ctx context.Context, user int64, links Links) ([]Person, error) {
	rows, err := s.pool.Query(ctx, peopleSQL, user)
	if err != nil {
		return nil, fmt.Errorf("people to connect with: %w", err)
	}
	var learners, teachers []Person
	for rows.Next() {
		var p Person
		if err := rows.Scan(&p.ID, &p.Name, &p.Role, &p.Place); err != nil {
			rows.Close()
			return nil, fmt.Errorf("people to connect with: %w", err)
		}
		if p.Role == "Learner" {
			p.Name = firstAndInitial(p.Name)
			learners = append(learners, p)
		} else {
			teachers = append(teachers, p)
		}
	}
	rows.Close()
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("people to connect with: %w", err)
	}
	out := inTurn(learners, teachers, peopleShown)
	ids := make([]int64, len(out))
	for i, p := range out {
		ids[i] = p.ID
	}
	photos, err := links.Links(ctx, ids)
	if err != nil {
		return nil, err
	}
	for i := range out {
		if f, ok := photos[out[i].ID]; ok {
			out[i].Photo = &f
		}
	}
	return out, nil
}

// inTurn takes a learner, then a teacher, and so on, up to n; when one list runs out the other fills in.
func inTurn(learners, teachers []Person, n int) []Person {
	out := make([]Person, 0, n)
	for i := 0; len(out) < n && (i < len(learners) || i < len(teachers)); i++ {
		if i < len(learners) {
			out = append(out, learners[i])
		}
		if i < len(teachers) && len(out) < n {
			out = append(out, teachers[i])
		}
	}
	return out
}

// firstAndInitial is "Samuel Nsubuga" as "Samuel N.".
func firstAndInitial(name string) string {
	parts := strings.Fields(name)
	if len(parts) < 2 {
		return name
	}
	last := []rune(parts[len(parts)-1])
	return parts[0] + " " + string(last[0]) + "."
}

// Hashtags in posts everyone at a level or on the network may read (never a class's, a school's or the
// teachers' own), each post counted once a tag, with each tag's posts from before the records.
const trendsSQL = `
	WITH tagged AS (
		SELECT p.id, m[1] AS spelt FROM net_posts p, regexp_matches(p.body, '#[A-Za-z][A-Za-z0-9_]*', 'g') m
		WHERE p.status = 'published' AND p.scope IN ('maple_level', 'public')),
	own AS (SELECT lower(spelt) AS tag, count(DISTINCT id) AS posts, min(spelt) AS spelt FROM tagged GROUP BY lower(spelt))
	SELECT COALESCE(b.tag, own.spelt), COALESCE(b.posts, 0) + COALESCE(own.posts, 0) AS total
	FROM own FULL JOIN net_tags_before b ON lower(b.tag) = own.tag
	ORDER BY total DESC, 1 LIMIT $1`

// Trending is the network's most used hashtags.
func (s *PostgresStore) Trending(ctx context.Context) ([]Trend, error) {
	rows, err := s.pool.Query(ctx, trendsSQL, trendsShown)
	if err != nil {
		return nil, fmt.Errorf("trending: %w", err)
	}
	defer rows.Close()
	out := []Trend{}
	for rows.Next() {
		var t Trend
		if err := rows.Scan(&t.Tag, &t.Posts); err != nil {
			return nil, fmt.Errorf("trending: %w", err)
		}
		out = append(out, t)
	}
	return out, rows.Err()
}

func (h *Handler) people(w http.ResponseWriter, r *http.Request) {
	out, err := h.store.People(r.Context(), identity.UserFrom(r.Context()).ID, h.links)
	if err != nil {
		slog.Error("netfeed: people", "err", err)
		httpx.WriteError(w, http.StatusInternalServerError, "server_error", "Something went wrong. Please try again.")
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"results": out})
}

func (h *Handler) trending(w http.ResponseWriter, r *http.Request) {
	out, err := h.store.Trending(r.Context())
	if err != nil {
		slog.Error("netfeed: trending", "err", err)
		httpx.WriteError(w, http.StatusInternalServerError, "server_error", "Something went wrong. Please try again.")
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"results": out})
}
