package classsquads

import (
	"context"
	"errors"
	"fmt"
	"net/http"

	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/site"
	"github.com/O-Mario88/maple-online-School/api/internal/squadstudy"
)

// maxGiven is how much one squad is given to study from at a time.
const maxGiven = 30

// Study is what a squad studies from, and what else its teacher may give it.
type Study struct {
	Resources []squadstudy.Resource `json:"resources"`
	Library   []squadstudy.Resource `json:"library"`
}

// Work is a piece of a learner's marked work. Support is alone, helped or unknown: only work done alone shows what
// they can do.
type Work struct {
	Task    string `json:"task"`
	Marks   int    `json:"marks"`
	Max     int    `json:"max"`
	Support string `json:"support"`
}

// Progress is a learner's work on the squad's outcomes: the last before they joined the squad and the latest since;
// nil while there is none. Beside it stands how they took part: their messages, and their own parts of the squad's
// group work. Taking part is never a mark, and time online is not measured.
type Progress struct {
	Face
	Before     *Work `json:"before"`
	After      *Work `json:"after"`
	Messages   int   `json:"messages"`
	PartsDone  int   `json:"parts_done"`
	PartsGiven int   `json:"parts_given"`
}

func (h *Handler) resources(w http.ResponseWriter, r *http.Request) {
	if sq, ok := h.squad(w, r); ok {
		h.study(w, r, sq)
	}
}

func (h *Handler) study(w http.ResponseWriter, r *http.Request, sq squadRef) {
	given, err := squadstudy.Of(r.Context(), h.store.pool, sq.id)
	if err != nil {
		fail(w, "read a squad's resources", err)
		return
	}
	out := Study{Resources: make([]squadstudy.Resource, len(given))}
	for i, g := range given {
		out.Resources[i] = g.Resource
	}
	if out.Library, err = squadstudy.Library(r.Context(), h.store.pool, sq.id); err != nil {
		fail(w, "read a squad's library", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, out)
}

// giveResource is the class's teacher giving the squad something from its class's library.
func (h *Handler) giveResource(w http.ResponseWriter, r *http.Request) {
	h.studies(w, r, func(ctx context.Context, tx pgx.Tx, sq squadRef, teacher int64, ref string) error {
		var has int
		if err := tx.QueryRow(ctx, `SELECT count(*)::int FROM study_squad_resources WHERE squad_id = $1 AND ref_key <> $2`, sq.id, ref).Scan(&has); err != nil {
			return fmt.Errorf("count a squad's resources: %w", err)
		}
		if has >= maxGiven {
			return conflict(fmt.Sprintf("The squad has %d resources. Take one away before giving another.", has))
		}
		title, found, added, err := squadstudy.Give(ctx, tx, sq.id, teacher, ref)
		if err != nil {
			return err
		}
		if !found {
			return invalid("That isn't in this class's library.")
		}
		if !added {
			return nil
		}
		if err := (event{kind: "file_shared", reason: title}).write(ctx, tx, sq.id, teacher); err != nil {
			return err
		}
		return record(ctx, tx, sq, teacher, "Gave a study squad a resource", sq.name+" · "+title)
	})
}

// takeResource is the class's teacher taking something back.
func (h *Handler) takeResource(w http.ResponseWriter, r *http.Request) {
	h.studies(w, r, func(ctx context.Context, tx pgx.Tx, sq squadRef, teacher int64, ref string) error {
		var title string
		err := tx.QueryRow(ctx, `DELETE FROM study_squad_resources WHERE squad_id = $1 AND ref_key = $2 RETURNING title`, sq.id, ref).Scan(&title)
		if errors.Is(err, pgx.ErrNoRows) {
			return errNotFound
		}
		if err != nil {
			return fmt.Errorf("take a resource back: %w", err)
		}
		return record(ctx, tx, sq, teacher, "Took a resource back from a study squad", sq.name+" · "+title)
	})
}

// studies changes what the squad studies from, for the class's teacher, and answers with it as it then is.
func (h *Handler) studies(w http.ResponseWriter, r *http.Request, do func(ctx context.Context, tx pgx.Tx, sq squadRef, teacher int64, ref string) error) {
	squad, ok := pathID(r, "squad")
	if !ok {
		notFound(w)
		return
	}
	var in struct {
		Ref string `json:"ref"`
	}
	if err := httpx.DecodeJSON(r, &in); err != nil || in.Ref == "" || len(in.Ref) > 80 {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Choose something from the library.")
		return
	}
	var sq squadRef
	err := pgx.BeginFunc(r.Context(), h.store.pool, func(tx pgx.Tx) error {
		var err error
		if sq, _, err = teachersSquad(r.Context(), tx, squad, callerOf(r)); err != nil {
			return err
		}
		return do(r.Context(), tx, sq, callerOf(r), in.Ref)
	})
	switch {
	case errors.Is(err, errNotFound):
		notFound(w)
	case err != nil:
		h.made(w, 0, Detail{}, err)
	default:
		h.study(w, r, sq)
	}
}

func (h *Handler) progress(w http.ResponseWriter, r *http.Request) {
	sq, ok := h.squad(w, r)
	if !ok {
		return
	}
	learners, err := h.store.progress(r.Context(), sq.id)
	if err != nil {
		fail(w, "read a squad's progress", err)
		return
	}
	reach, err := h.store.reach(r.Context(), sq.id, learners)
	if err != nil {
		fail(w, "read a squad's progress", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"learners": learners, "reach": reach})
}

// progress sets each learner's work before the squad beside their latest since (Edwin, 24 December 2026: "Maple
// should evaluate whether participating in a squad actually improves each learner's independent understanding"). It
// compares marked activity work on the squad's outcomes, or on its topic's where it names none; never a group's mark.
// How each took part is counted apart from it (Edwin, the same day: "include messages, not time online ... include
// study squad participation"): the messages that stand, and the parts of published group work. The squad begins for a
// learner on the day they joined it. Work done alone is taken over later work done with help; work whose discussion was
// open while it was done was not done alone.
func (s *store) progress(ctx context.Context, squad int64) ([]Progress, error) {
	rows, err := s.pool.Query(ctx, `
		WITH outcomes AS (
		  SELECT competency_id AS id FROM study_squad_outcomes WHERE squad_id = $1
		  UNION
		  SELECT o.id FROM study_squads s JOIN curriculum_topiccompetency o ON o.topic_id = s.topic_id
		   WHERE s.id = $1 AND NOT EXISTS (SELECT 1 FROM study_squad_outcomes WHERE squad_id = $1)
		), tasks AS (
		  SELECT a.id, a.title, a.discussion, a.follow_up_only,
		         (SELECT sum(c.max_marks) FROM assessment_rubric_criteria c WHERE c.rubric_id = a.rubric_id)::int AS most
		    FROM learning_activities a
		    JOIN study_squads s ON s.id = $1 JOIN classes_class k ON k.id = s.class_id
		   WHERE a.kind IN ('integration', 'practical') AND (a.institution_id IS NULL OR a.institution_id = k.institution_id)
		     AND EXISTS (SELECT 1 FROM assessment_rubric_criteria c JOIN outcomes o ON o.id = c.competency_id WHERE c.rubric_id = a.rubric_id)
		), members AS (
		  SELECT m.user_id, m.display_name, m.avatar_asset, m.sort_order,
		         GREATEST(s.starts_on, (m.joined_at AT TIME ZONE 'Africa/Kampala')::date) AS began
		    FROM study_squad_standing_members m JOIN study_squads s ON s.id = m.squad_id WHERE m.squad_id = $1
		), work AS (
		  SELECT m.user_id, (at.submitted_at AT TIME ZONE 'Africa/Kampala')::date >= m.began AS since, t.title, g.marks, t.most, at.submitted_at, at.id,
		         CASE WHEN t.discussion = 'open' OR gd.mode IN ('guided', 'light', 'structured') THEN 'helped'
		              WHEN gd.mode IN ('independent', 'exam') OR t.follow_up_only THEN 'alone' ELSE 'unknown' END AS support
		    FROM members m
		    JOIN activity_attempts at ON at.learner_id = m.user_id AND at.status = 'assessed'
		    JOIN tasks t ON t.id = at.activity_id AND t.most > 0
		    LEFT JOIN activity_guidance gd ON gd.id = at.guidance_id
		    JOIN LATERAL (SELECT sum(ac.marks)::int AS marks FROM activity_assessments x JOIN activity_assessment_criteria ac ON ac.assessment_id = x.id
		                   WHERE x.attempt_id = at.id AND x.outcome = 'assessed' AND x.superseded_at IS NULL) g ON g.marks IS NOT NULL
		), latest AS (
		  SELECT DISTINCT ON (user_id, since) * FROM work ORDER BY user_id, since, (support = 'alone') DESC, submitted_at DESC, id DESC
		)
		SELECT m.user_id, m.display_name, COALESCE($2 || NULLIF(u.photo_key, ''), m.avatar_asset), said.n, parts.done, parts.given,
		       l.since, l.title, l.marks, l.most, l.support
		  FROM members m JOIN accounts_user u ON u.id = m.user_id
		  CROSS JOIN LATERAL (SELECT count(*)::int AS n FROM study_squad_messages x
		                       WHERE x.squad_id = $1 AND x.sender_user_id = m.user_id AND NOT x.from_staff AND x.removed_at IS NULL AND x.held_at IS NULL) said
		  CROSS JOIN LATERAL (SELECT count(*)::int AS given, count(*) FILTER (WHERE p.contribution <> '')::int AS done
		                        FROM study_squad_projects k JOIN project_team_members p ON p.team_id = k.team_id
		                       WHERE k.squad_id = $1 AND p.learner_id = m.user_id) parts
		  LEFT JOIN latest l ON l.user_id = m.user_id
		 ORDER BY m.sort_order, m.user_id, l.since`, squad, site.AssetPrefix)
	if err != nil {
		return nil, fmt.Errorf("read a squad's progress: %w", err)
	}
	out := []Progress{}
	var f Face
	var since *bool
	var task, support *string
	var marks, most *int
	var said, done, given int
	if _, err := pgx.ForEachRow(rows, []any{&f.Learner, &f.Name, &f.Photo, &said, &done, &given, &since, &task, &marks, &most, &support}, func() error {
		if n := len(out); n == 0 || out[n-1].Learner != f.Learner {
			out = append(out, Progress{Face: f, Messages: said, PartsDone: done, PartsGiven: given})
		}
		if since == nil {
			return nil
		}
		work, p := &Work{Task: *task, Marks: *marks, Max: *most, Support: *support}, &out[len(out)-1]
		if *since {
			p.After = work
		} else {
			p.Before = work
		}
		return nil
	}); err != nil {
		return nil, fmt.Errorf("read a squad's progress: %w", err)
	}
	return out, nil
}
