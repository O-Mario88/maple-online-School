package course

// The course page's details beyond the topics and lessons (migration 00275): the class's description and
// end, the teacher's guide to each topic, the class's files for each topic, its cohort and study squad,
// the learner's achievements in the class and the class's average progress. Joining the cohort's squad
// is POST /api/v1/learner/course/squad/?class=.

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"strconv"
	"strings"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
	"github.com/O-Mario88/maple-online-School/api/internal/site"
)

// squadFaces is how many of the squad's members the cohort card pictures.
const squadFaces = 6

// Cohort is the class's learners and the cohort's study squad: its slug, whether the learner is in it,
// how many others are, and the pictures of the first few of them.
type Cohort struct {
	Learners int `json:"learners"`
	// Squad is the slug of the class's study squad, or null when it has none.
	Squad   *string  `json:"squad"`
	Joined  bool     `json:"joined"`
	Members int      `json:"members"`
	Faces   []string `json:"faces"`
}

// Badge is an achievement the learner earned in the class.
type Badge struct {
	Title  string `json:"title"`
	Detail string `json:"detail"`
	Icon   *Icon  `json:"icon"`
}

// Icon is one of the app's icons in a tile colour (blue, green, amber, red, teal or slate).
type Icon struct {
	Name string `json:"name"`
	Tone string `json:"tone"`
}

const defaultTone = "blue"

// iconOf is a stored icon, or nil without one.
func iconOf(name, tone pgtype.Text) *Icon {
	if !name.Valid || name.String == "" {
		return nil
	}
	out := Icon{Name: name.String, Tone: defaultTone}
	if tone.Valid && tone.String != "" {
		out.Tone = tone.String
	}
	return &out
}

// Resource is a published file shared with the class for one of its topics; it opens as a library item.
// Kind is the library's kind of item (notes, textbook, worksheet, document...).
type Resource struct {
	ID          string `json:"id"`
	Title       string `json:"title"`
	Kind        string `json:"kind"`
	ContentType string `json:"content_type"`
	SizeBytes   int64  `json:"size_bytes"`
}

func (h *Handler) details(ctx context.Context, learner int64, c *Course) error {
	var ends pgtype.Text
	if err := h.pool.QueryRow(ctx, `SELECT description, to_char(ends_on, 'YYYY-MM-DD') FROM classes_class WHERE id = $1`, c.ID).
		Scan(&c.Description, &ends); err != nil {
		return fmt.Errorf("read the class's details: %w", err)
	}
	if ends.Valid {
		c.EndsOn = &ends.String
	}
	steps := []func(context.Context, int64, *Course) error{h.guides, h.resources, h.average, h.cohort, h.badges}
	for _, step := range steps {
		if err := step(ctx, learner, c); err != nil {
			return err
		}
	}
	return nil
}

// topicIndex finds each topic's module.
func topicIndex(c *Course) map[int64]int {
	at := make(map[int64]int, len(c.Modules))
	for i, m := range c.Modules {
		if m.Topic != nil {
			at[*m.Topic] = i
		}
	}
	return at
}

func (h *Handler) guides(ctx context.Context, _ int64, c *Course) error {
	rows, err := h.pool.Query(ctx, `SELECT topic_id, description, skills, icon, icon_tone FROM class_topic_guides WHERE class_id = $1`, c.ID)
	if err != nil {
		return fmt.Errorf("read the topic guides: %w", err)
	}
	defer rows.Close()
	at := topicIndex(c)
	for rows.Next() {
		var topic int64
		var description string
		var skills []string
		var icon, tone pgtype.Text
		if err := rows.Scan(&topic, &description, &skills, &icon, &tone); err != nil {
			return fmt.Errorf("read the topic guides: %w", err)
		}
		if i, ok := at[topic]; ok {
			c.Modules[i].Description, c.Modules[i].Skills, c.Modules[i].Icon = description, skills, iconOf(icon, tone)
		}
	}
	return rows.Err()
}

func (h *Handler) resources(ctx context.Context, _ int64, c *Course) error {
	rows, err := h.pool.Query(ctx, `
		SELECT i.id::text, i.title, i.content_type, COALESCE(f.content_type, i.mime_type), COALESCE(f.size_bytes, i.file_size, 0)::bigint, i.topic_id
		FROM resources_contentitem i
		LEFT JOIN library_files f ON f.item_id = i.id
		WHERE i.publication_status = 'published' AND i.archived_at IS NULL AND i.topic_id IS NOT NULL
		  AND EXISTS (SELECT 1 FROM resources_contentvisibilityrule r WHERE r.content_item_id = i.id AND r.target_class_id = $1)
		ORDER BY i.created_at, i.id`, c.ID)
	if err != nil {
		return fmt.Errorf("read the class's files: %w", err)
	}
	defer rows.Close()
	at := topicIndex(c)
	for rows.Next() {
		var r Resource
		var topic int64
		if err := rows.Scan(&r.ID, &r.Title, &r.Kind, &r.ContentType, &r.SizeBytes, &topic); err != nil {
			return fmt.Errorf("read the class's files: %w", err)
		}
		if i, ok := at[topic]; ok {
			c.Modules[i].Resources = append(c.Modules[i].Resources, r)
		}
	}
	return rows.Err()
}

// average is the class's actively enrolled learners' mean share of its lessons done, by the same rule
// as a lesson's own done (attended for its recordings' length).
func (h *Handler) average(ctx context.Context, _ int64, c *Course) error {
	var lessons int64
	var mean float64
	err := h.pool.QueryRow(ctx, `
		WITH ls AS (
		  SELECT l.id, COALESCE((SELECT sum(r.duration) FROM lessons_lessonrecording r WHERE r.lesson_id = l.id), 0)::bigint AS secs
		  FROM lessons_lesson l WHERE l.parent_class_id = $1 AND l.access_mode <> 'draft'),
		learners AS (
		  SELECT DISTINCT e.student_id FROM classes_classenrollment e WHERE e.enrolled_class_id = $1 AND e.status = 'active'),
		done AS (
		  SELECT e.student_id, count(*) FILTER (WHERE EXISTS (
		    SELECT 1 FROM lesson_watch_progress w WHERE w.lesson_id = ls.id AND w.user_id = e.student_id AND w.completed) OR EXISTS (
		    SELECT 1 FROM lessons_lessonattendance a
		    WHERE a.lesson_id = ls.id AND a.student_id = e.student_id AND a.status IN ('present', 'late')
		      AND (ls.secs = 0 OR COALESCE(a.duration_minutes, 2147483647)::bigint * 60 >= ls.secs))) AS n
		  FROM learners e CROSS JOIN ls GROUP BY e.student_id)
		SELECT (SELECT count(*) FROM ls), COALESCE((SELECT avg(n) FROM done), 0)::float8`, c.ID).Scan(&lessons, &mean)
	if err != nil {
		return fmt.Errorf("read the class average: %w", err)
	}
	if lessons > 0 {
		pct := int(mean*100/float64(lessons) + 0.5)
		c.ClassAverage = &pct
	}
	return nil
}

func (h *Handler) cohort(ctx context.Context, learner int64, c *Course) error {
	out := Cohort{Faces: []string{}}
	if err := h.pool.QueryRow(ctx, `
		SELECT count(DISTINCT e.student_id)::int FROM classes_classenrollment e WHERE e.enrolled_class_id = $1 AND e.status = 'active'`,
		c.ID).Scan(&out.Learners); err != nil {
		return fmt.Errorf("read the cohort: %w", err)
	}
	var squad int64
	var slug string
	// The learner's own squad in the class; where they are in none, the class's squad when it has just one. Where
	// the teacher made several, the teacher places the learners, so a learner in none is shown none.
	err := h.pool.QueryRow(ctx, `
		SELECT q.id, q.slug, q.mine, q.others FROM (
		  SELECT s.id, s.slug, EXISTS (SELECT 1 FROM study_squad_standing_members m WHERE m.squad_id = s.id AND m.user_id = $2) AS mine,
		         (SELECT count(*)::int FROM study_squad_standing_members m WHERE m.squad_id = s.id AND m.user_id <> $2) AS others,
		         count(*) OVER () AS squads
		    FROM study_squads s WHERE s.class_id = $1 AND s.ended_at IS NULL) q
		 WHERE q.mine OR q.squads = 1 ORDER BY q.mine DESC, q.id LIMIT 1`, c.ID, learner).Scan(&squad, &slug, &out.Joined, &out.Members)
	if errors.Is(err, pgx.ErrNoRows) {
		c.Cohort = out
		return nil
	}
	if err != nil {
		return fmt.Errorf("read the cohort's squad: %w", err)
	}
	out.Squad = &slug
	rows, err := h.pool.Query(ctx, `
		SELECT avatar_asset FROM study_squad_standing_members
		WHERE squad_id = $1 AND user_id <> $2 AND avatar_asset <> '' ORDER BY sort_order, user_id LIMIT $3`, squad, learner, squadFaces)
	if err != nil {
		return fmt.Errorf("read the squad's pictures: %w", err)
	}
	defer rows.Close()
	for rows.Next() {
		var face string
		if err := rows.Scan(&face); err != nil {
			return fmt.Errorf("read the squad's pictures: %w", err)
		}
		out.Faces = append(out.Faces, face)
	}
	if err := rows.Err(); err != nil {
		return fmt.Errorf("read the squad's pictures: %w", err)
	}
	c.Cohort = out
	return nil
}

func (h *Handler) badges(ctx context.Context, learner int64, c *Course) error {
	c.Badges = []Badge{}
	rows, err := h.pool.Query(ctx, `
		SELECT title, description, icon, icon_tone FROM learner_achievements
		WHERE learner_id = $1 AND class_id = $2 ORDER BY awarded_at, id`, learner, c.ID)
	if err != nil {
		return fmt.Errorf("read the badges: %w", err)
	}
	defer rows.Close()
	for rows.Next() {
		var b Badge
		var icon, tone pgtype.Text
		if err := rows.Scan(&b.Title, &b.Detail, &icon, &tone); err != nil {
			return fmt.Errorf("read the badges: %w", err)
		}
		b.Icon = iconOf(icon, tone)
		c.Badges = append(c.Badges, b)
	}
	return rows.Err()
}

// joinSquad adds the learner to their class's study squad, where the class has one; joining again changes nothing.
func (h *Handler) joinSquad(w http.ResponseWriter, r *http.Request) {
	user := identity.UserFrom(r.Context())
	if user.Role != learnerRole {
		httpx.WriteError(w, http.StatusForbidden, "forbidden", "Study squads are for learners.")
		return
	}
	class, err := strconv.ParseInt(r.URL.Query().Get("class"), 10, 64)
	if err != nil || class <= 0 {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Choose one of your classes.")
		return
	}
	ctx := r.Context()
	q := dbgen.New(h.pool)
	if _, err := q.LearnerCourseClass(ctx, dbgen.LearnerCourseClassParams{LearnerID: user.ID, ClassID: pgtype.Int8{Int64: class, Valid: true}}); err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			httpx.WriteError(w, http.StatusNotFound, "not_found", "You aren't in this class.")
			return
		}
		h.fail(w, "join squad", err)
		return
	}
	var squad int64
	var squads int
	err = h.pool.QueryRow(ctx, `SELECT min(id), count(*)::int FROM study_squads WHERE class_id = $1 AND ended_at IS NULL HAVING count(*) > 0`, class).Scan(&squad, &squads)
	if errors.Is(err, pgx.ErrNoRows) {
		httpx.WriteError(w, http.StatusNotFound, "not_found", "Your class has no study squad yet.")
		return
	}
	if err != nil {
		h.fail(w, "join squad", err)
		return
	}
	// Where the teacher made several squads, the teacher decides who is in which.
	if squads > 1 {
		httpx.WriteError(w, http.StatusConflict, "placed_by_teacher", "Your teacher places learners in this class's study squads. Ask them which one is yours.")
		return
	}
	joined, err := h.enterSquad(ctx, class, squad, user)
	if err != nil {
		h.fail(w, "join squad", err)
		return
	}
	switch joined {
	case takenOut:
		httpx.WriteError(w, http.StatusForbidden, "removed", "Your teacher has taken you out of this squad. Ask them to put you back.")
		return
	case squadFull:
		httpx.WriteError(w, http.StatusConflict, "full", "This squad is full. Ask your teacher for a place.")
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]bool{"joined": true})
}

// How a learner's own request to join their class's squad ends.
const (
	inSquad = iota
	takenOut
	squadFull
)

// enterSquad puts a learner in their class's squad by their own choice, so they may leave it again. The class is held
// meanwhile, as it is by every change to who is in its squads, so two learners cannot take the last place.
func (h *Handler) enterSquad(ctx context.Context, class, squad int64, user identity.User) (int, error) {
	end := inSquad
	err := pgx.BeginFunc(ctx, h.pool, func(tx pgx.Tx) error {
		if _, err := tx.Exec(ctx, `SELECT 1 FROM classes_class WHERE id = $1 FOR UPDATE`, class); err != nil {
			return fmt.Errorf("hold the class: %w", err)
		}
		// A learner their teacher took out of the squad does not let themselves back in; one who left may.
		var in, out, room bool
		if err := tx.QueryRow(ctx, `SELECT COALESCE(m.user_id IS NOT NULL AND m.removed_at IS NULL, false),
			COALESCE(m.removed_at IS NOT NULL AND m.removed_by IS DISTINCT FROM m.user_id, false),
			(SELECT count(*) FROM study_squad_standing_members o WHERE o.squad_id = s.id) < s.max_members
			FROM study_squads s LEFT JOIN study_squad_members m ON m.squad_id = s.id AND m.user_id = $2 WHERE s.id = $1`, squad, user.ID).Scan(&in, &out, &room); err != nil {
			return fmt.Errorf("read the learner's place: %w", err)
		}
		switch {
		case in:
			return nil
		case out:
			end = takenOut
			return nil
		case !room:
			end = squadFull
			return nil
		}
		_, err := tx.Exec(ctx, `
			INSERT INTO study_squad_members (squad_id, user_id, member_key, display_name, avatar_asset, optional, sort_order)
			SELECT $1, u.id, 'u' || u.id, $3, COALESCE($4 || NULLIF(u.photo_key, ''), ''), true,
			       COALESCE((SELECT max(m.sort_order) + 1 FROM study_squad_members m WHERE m.squad_id = $1), 0)
			FROM accounts_user u WHERE u.id = $2
			ON CONFLICT (squad_id, user_id) DO UPDATE SET removed_at = NULL, removed_by = NULL, removed_reason = '', optional = true`,
			squad, user.ID, shortName(user.FullName), site.AssetPrefix)
		if err != nil {
			return fmt.Errorf("join a squad: %w", err)
		}
		return nil
	})
	return end, err
}

func (h *Handler) fail(w http.ResponseWriter, what string, err error) {
	if !errors.Is(err, context.Canceled) {
		slog.Error(what, "err", err)
	}
	httpx.WriteError(w, http.StatusInternalServerError, "server_error", "Something went wrong. Please try again.")
}

// shortName is how a squad lists a member: their first name and last initial ("Grace K.").
func shortName(full string) string {
	parts := strings.Fields(full)
	switch len(parts) {
	case 0:
		return "Learner"
	case 1:
		return parts[0]
	}
	last := []rune(parts[len(parts)-1])
	return parts[0] + " " + string(last[0]) + "."
}
