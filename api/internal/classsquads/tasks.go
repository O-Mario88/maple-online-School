package classsquads

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"time"

	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/activities"
	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/inbox"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
	"github.com/O-Mario88/maple-online-School/api/internal/roles"
	"github.com/O-Mario88/maple-online-School/api/internal/site"
)

// remindAgain is how long a learner is left alone after being reminded.
const remindAgain = 24 * time.Hour

// Task is a class project a squad was given. Status is draft until it is published, in_progress until the squad hands
// in its report, submitted until every learner is assessed, and marked. Report is empty until it is handed in.
type Task struct {
	Squad     int64      `json:"squad_id"`
	Activity  int64      `json:"activity_id"`
	Team      int64      `json:"team_id"`
	Title     string     `json:"title"`
	Brief     string     `json:"brief"`
	Status    string     `json:"status"`
	Due       *time.Time `json:"due_at"`
	Submitted *time.Time `json:"submitted_at"`
	Report    string     `json:"report"`
	Parts     []Part     `json:"parts"`
}

// Part is what one learner did, in their own words: empty until they write it. Reminded is whether their teacher
// asked for it in the last day.
type Part struct {
	Face
	Role         string `json:"role"`
	Contribution string `json:"contribution"`
	Reminded     bool   `json:"reminded"`
}

// Project is a group project of the class's subject and level that a squad may be given.
type Project struct {
	ID        int64  `json:"id"`
	Title     string `json:"title"`
	Status    string `json:"status"`
	GroupSize int    `json:"group_size"`
}

// tasks is the group work of the squads the caller looks after.
func (h *Handler) tasks(w http.ResponseWriter, r *http.Request) {
	out, err := h.store.tasks(r.Context(), callerOf(r))
	if err != nil {
		fail(w, "read the squads' group work", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"tasks": out})
}

func (s *store) tasks(ctx context.Context, staff int64) ([]Task, error) {
	rows, err := s.pool.Query(ctx, `
		SELECT k.squad_id, a.id, COALESCE(t.id, 0), a.title, a.framing,
		       CASE WHEN t.id IS NULL THEN 'draft' WHEN t.status = 'completed' THEN 'marked'
		            WHEN t.status = 'final_submitted' THEN 'submitted' ELSE 'in_progress' END,
		       a.due_at,
		       CASE WHEN t.status IN ('final_submitted', 'completed') THEN t.final_submitted_at END,
		       CASE WHEN t.status IN ('final_submitted', 'completed') THEN t.final_report ELSE '' END
		  FROM (SELECT s.id`+lookedAfterBy+`) q
		  JOIN study_squad_projects k ON k.squad_id = q.id
		  JOIN learning_activities a ON a.id = k.activity_id
		  LEFT JOIN project_teams t ON t.id = k.team_id
		 WHERE t.id IS NOT NULL OR a.status <> 'archived'
		 ORDER BY a.due_at NULLS LAST, a.id, k.squad_id`, staff, roles.Leaders)
	if err != nil {
		return nil, fmt.Errorf("read group work: %w", err)
	}
	at := map[int64]int{}
	teams := []int64{}
	out, err := pgx.CollectRows(rows, func(r pgx.CollectableRow) (Task, error) {
		k := Task{Parts: []Part{}}
		return k, r.Scan(&k.Squad, &k.Activity, &k.Team, &k.Title, &k.Brief, &k.Status, &k.Due, &k.Submitted, &k.Report)
	})
	if err != nil {
		return nil, fmt.Errorf("read group work: %w", err)
	}
	for i, k := range out {
		if k.Team != 0 {
			at[k.Team], teams = i, append(teams, k.Team)
		}
	}
	return out, s.parts(ctx, teams, func(team int64, p Part) { out[at[team]].Parts = append(out[at[team]].Parts, p) })
}

// parts reads each team's learners, in the order of the responsibilities.
func (s *store) parts(ctx context.Context, teams []int64, add func(team int64, p Part)) error {
	rows, err := s.pool.Query(ctx, `
		SELECT m.team_id, u.id, u.full_name, COALESCE($2 || NULLIF(u.photo_key, ''), ''), m.responsibility, m.contribution,
		       m.contribution = '' AND COALESCE(m.reminded_at > now() - make_interval(secs => $3), false)
		  FROM project_team_members m JOIN accounts_user u ON u.id = m.learner_id
		 WHERE m.team_id = ANY($1)
		 ORDER BY m.team_id, array_position(ARRAY['Coordinator', 'Researcher', 'Analyst', 'Presenter', 'Reviewer'], m.responsibility),
		          u.full_name, u.id`, teams, site.AssetPrefix, remindAgain.Seconds())
	if err != nil {
		return fmt.Errorf("read the learners' parts: %w", err)
	}
	var team int64
	var p Part
	if _, err := pgx.ForEachRow(rows, []any{&team, &p.Learner, &p.Name, &p.Photo, &p.Role, &p.Contribution, &p.Reminded}, func() error {
		add(team, p)
		return nil
	}); err != nil {
		return fmt.Errorf("read the learners' parts: %w", err)
	}
	return nil
}

// suited is the group projects ($1 is the squad) written at the class's school for its subject and level.
const suited = `
	  FROM study_squads s
	  JOIN classes_class c ON c.id = s.class_id
	  JOIN institutions_institutionsubject i ON i.id = c.institution_subject_id
	  JOIN learning_activities a ON a.kind = 'project' AND a.origin = 'school' AND a.institution_id = c.institution_id
	   AND a.class_level_id = c.class_level_id AND a.subject_id = i.subject_id AND a.status IN ('draft', 'published')
	  JOIN project_briefs b ON b.activity_id = a.id AND b.grouping = 'group'
	 WHERE s.id = $1`

// projects are those a squad may still be given, the latest first.
func (h *Handler) projects(w http.ResponseWriter, r *http.Request) {
	sq, ok := h.squad(w, r)
	if !ok {
		return
	}
	rows, err := h.store.pool.Query(r.Context(), `SELECT a.id, a.title, a.status, b.group_size::int`+suited+`
		AND NOT EXISTS (SELECT 1 FROM study_squad_projects k WHERE k.squad_id = s.id AND k.activity_id = a.id)
		ORDER BY a.created_at DESC, a.id DESC LIMIT 100`, sq.id)
	if err != nil {
		fail(w, "read a class's projects", err)
		return
	}
	out, err := pgx.CollectRows(rows, pgx.RowToStructByPos[Project])
	if err != nil {
		fail(w, "read a class's projects", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"projects": out})
}

// giveTask is the class's teacher giving the squad one of the class's group projects. The squad's learners of that
// day are its team; if it is still a draft, those of the day it is published.
func (h *Handler) giveTask(w http.ResponseWriter, r *http.Request) {
	var in struct {
		Activity int64 `json:"activity_id"`
	}
	h.run(w, r, &in, "Choose a group project.", func(ctx context.Context, tx pgx.Tx, sq squadRef, _ taught, teacher int64) error {
		var on bool
		if err := tx.QueryRow(ctx, `SELECT allow_group_work FROM study_squads WHERE id = $1`, sq.id).Scan(&on); err != nil {
			return fmt.Errorf("read a squad's settings: %w", err)
		}
		if !on {
			return conflict("Group work is switched off in this squad's settings.")
		}
		var title string
		err := tx.QueryRow(ctx, `SELECT a.title`+suited+` AND a.id = $2 FOR UPDATE OF a`, sq.id, in.Activity).Scan(&title)
		if errors.Is(err, pgx.ErrNoRows) {
			return invalid("Choose one of this class's group projects.")
		}
		if err != nil {
			return fmt.Errorf("find the project: %w", err)
		}
		added, err := tx.Exec(ctx, `INSERT INTO study_squad_projects (squad_id, activity_id, given_by) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING`, sq.id, in.Activity, teacher)
		if err != nil {
			return fmt.Errorf("give a squad group work: %w", err)
		}
		if added.RowsAffected() == 0 {
			return conflict("The squad has this project already.")
		}
		err = activities.FormSquadTeams(ctx, tx, in.Activity)
		var no activities.ErrBad
		if errors.As(err, &no) {
			return invalid(no.Msg)
		}
		if err != nil {
			return err
		}
		return record(ctx, tx, sq, teacher, "Gave a study squad group work", sq.name+" · "+title)
	})
}

// remind asks a learner for their own part of the squad's work, at most once a day.
func (h *Handler) remind(w http.ResponseWriter, r *http.Request) {
	activity, ok := pathID(r, "activity")
	if !ok {
		notFound(w)
		return
	}
	var in struct {
		Learner int64 `json:"learner_id"`
	}
	h.run(w, r, &in, "Choose a learner.", func(ctx context.Context, tx pgx.Tx, sq squadRef, _ taught, teacher int64) error {
		var team int64
		var name, title string
		var written, waiting, assessed, inClass bool
		err := tx.QueryRow(ctx, `
			SELECT m.team_id, u.full_name, a.title, m.contribution <> '',
			       COALESCE(m.reminded_at > now() - make_interval(secs => $4), false), at.status = 'assessed',
			       EXISTS (SELECT 1 FROM classes_classenrollment e WHERE e.enrolled_class_id = $5 AND e.student_id = m.learner_id AND e.status = 'active')
			  FROM study_squad_projects k
			  JOIN project_team_members m ON m.team_id = k.team_id AND m.learner_id = $3
			  JOIN activity_attempts at ON at.id = m.attempt_id
			  JOIN accounts_user u ON u.id = m.learner_id
			  JOIN learning_activities a ON a.id = k.activity_id
			 WHERE k.squad_id = $1 AND k.activity_id = $2 FOR UPDATE OF m`, sq.id, activity, in.Learner, remindAgain.Seconds(), sq.class).
			Scan(&team, &name, &title, &written, &waiting, &assessed, &inClass)
		if errors.Is(err, pgx.ErrNoRows) {
			return errNotFound
		}
		if err != nil {
			return fmt.Errorf("find a learner's part: %w", err)
		}
		switch {
		case written || assessed:
			return conflict(name + "'s part is in already.")
		case waiting:
			return conflict(name + " was reminded in the last day.")
		case !inClass:
			return conflict(name + " has no place in the class today.")
		}
		if _, err := tx.Exec(ctx, `UPDATE project_team_members SET reminded_at = now() WHERE team_id = $1 AND learner_id = $2`, team, in.Learner); err != nil {
			return fmt.Errorf("remind a learner: %w", err)
		}
		if err := inbox.Notify(ctx, dbgen.New(tx), in.Learner, inbox.Note{Kind: "squad_work_reminder", Title: "Your part of the group work is missing",
			Body: fmt.Sprintf("Write what you did for “%s” with %s.", title, sq.name), Link: activities.SquadWorkLink(sq.class, activity)}); err != nil {
			return err
		}
		return record(ctx, tx, sq, teacher, "Reminded a learner about group work", sq.name+" · "+title)
	})
}
