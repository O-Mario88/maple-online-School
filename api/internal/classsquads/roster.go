package classsquads

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"strconv"
	"time"

	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/site"
)

// maxGroups is how many squads one request makes: a class of sixty in pairs.
const maxGroups = 30

// UsualRules are Maple's own words for the rules a class's first squad starts with; the teacher may change them.
const UsualRules = "Be kind. Ask any question.\nExplain how you got your answer; do not only give it.\n" +
	"Do not share phone numbers, addresses or photos of people.\nTell your teacher if something worries you."

// Outcome is a learning outcome of a topic.
type Outcome struct {
	ID   int64  `json:"id"`
	Text string `json:"text"`
}

// RosterTopic is a topic a squad of the class may study.
type RosterTopic struct {
	ID       int64     `json:"id"`
	Name     string    `json:"name"`
	Term     int       `json:"term"`
	Outcomes []Outcome `json:"outcomes"`
}

// Colleague is somebody at the school who may help moderate.
type Colleague struct {
	ID   int64  `json:"id"`
	Name string `json:"name"`
}

// Roster is what a teacher makes a squad from: the class's learners, its curriculum's topics, the colleagues who may
// help moderate, and the rules to start from (the class's latest squad's, else Maple's own).
type Roster struct {
	Class       int64         `json:"class_id"`
	Learners    []Face        `json:"learners"`
	Topics      []RosterTopic `json:"topics"`
	CoModerator []Colleague   `json:"co_moderators"`
	Rules       string        `json:"rules"`
}

func (h *Handler) roster(w http.ResponseWriter, r *http.Request) {
	class, err := strconv.ParseInt(r.URL.Query().Get("class"), 10, 64)
	if err != nil || class <= 0 {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Choose one of your classes.")
		return
	}
	out, err := h.store.roster(r.Context(), callerOf(r), class)
	if errors.Is(err, errNotFound) {
		httpx.WriteError(w, http.StatusNotFound, "not_found", "No such class of yours.")
		return
	}
	if err != nil {
		fail(w, "read a class's roster", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, out)
}

func (s *store) roster(ctx context.Context, teacher, class int64) (Roster, error) {
	out := Roster{Class: class}
	var school int64
	err := s.pool.QueryRow(ctx, `SELECT c.institution_id, COALESCE((SELECT s.rules FROM study_squads s
		WHERE s.class_id = c.id AND s.rules <> '' ORDER BY s.id DESC LIMIT 1), $3)
		FROM classes_class c WHERE c.id = $1 AND c.teacher_id = $2`, class, teacher, UsualRules).Scan(&school, &out.Rules)
	if errors.Is(err, pgx.ErrNoRows) {
		return Roster{}, errNotFound
	}
	if err != nil {
		return Roster{}, fmt.Errorf("find the class: %w", err)
	}
	learners, err := s.pool.Query(ctx, `SELECT DISTINCT u.id, u.full_name, COALESCE($2 || NULLIF(u.photo_key, ''), '')
		FROM classes_classenrollment e JOIN accounts_user u ON u.id = e.student_id
		WHERE e.enrolled_class_id = $1 AND e.status = 'active' ORDER BY u.full_name, u.id`, class, site.AssetPrefix)
	if err != nil {
		return Roster{}, fmt.Errorf("read the class's learners: %w", err)
	}
	if out.Learners, err = pgx.CollectRows(learners, pgx.RowToStructByPos[Face]); err != nil {
		return Roster{}, fmt.Errorf("read the class's learners: %w", err)
	}
	staff, err := s.pool.Query(ctx, `SELECT DISTINCT u.id, u.full_name FROM institutions_institutionmembership m
		JOIN accounts_user u ON u.id = m.user_id
		WHERE m.institution_id = $1 AND m.status = 'active' AND m.role = ANY($2) AND u.id <> $3 ORDER BY u.full_name, u.id`, school, coModerators, teacher)
	if err != nil {
		return Roster{}, fmt.Errorf("read the school's teachers: %w", err)
	}
	if out.CoModerator, err = pgx.CollectRows(staff, pgx.RowToStructByPos[Colleague]); err != nil {
		return Roster{}, fmt.Errorf("read the school's teachers: %w", err)
	}
	out.Topics, err = s.topics(ctx, class)
	return out, err
}

// topics are those of the class's subject at its level that have outcomes, in the curriculum's order.
func (s *store) topics(ctx context.Context, class int64) ([]RosterTopic, error) {
	rows, err := s.pool.Query(ctx, `
		SELECT t.id, t.name, COALESCE(t.term, 0)::int, o.id, o.description
		  FROM classes_class c
		  JOIN institutions_institutionsubject i ON i.id = c.institution_subject_id
		  JOIN curriculum_topic t ON t.class_level_id = c.class_level_id AND t.subject_id = i.subject_id
		  JOIN curriculum_topiccompetency o ON o.topic_id = t.id
		 WHERE c.id = $1 ORDER BY t."order", t.id, o.position, o.id`, class)
	if err != nil {
		return nil, fmt.Errorf("read the class's topics: %w", err)
	}
	out := []RosterTopic{}
	var t RosterTopic
	var o Outcome
	if _, err := pgx.ForEachRow(rows, []any{&t.ID, &t.Name, &t.Term, &o.ID, &o.Text}, func() error {
		if n := len(out); n == 0 || out[n-1].ID != t.ID {
			out = append(out, RosterTopic{ID: t.ID, Name: t.Name, Term: t.Term})
		}
		last := &out[len(out)-1]
		last.Outcomes = append(last.Outcomes, o)
		return nil
	}); err != nil {
		return nil, fmt.Errorf("read the class's topics: %w", err)
	}
	return out, nil
}

// createGroups is the class's teacher sharing the class out: every group becomes a squad, or none does. Each works
// towards all its topic's outcomes, starts today and has the class's usual rules; the teacher changes any of it in
// the squad's settings.
func (h *Handler) createGroups(w http.ResponseWriter, r *http.Request) {
	var in struct {
		Class  int64 `json:"class_id"`
		Max    int   `json:"max_members"`
		Groups []struct {
			Name     string  `json:"name"`
			Topic    int64   `json:"topic_id"`
			Learners []int64 `json:"learner_ids"`
		} `json:"groups"`
	}
	if err := httpx.DecodeJSON(r, &in); err != nil || in.Class <= 0 || len(in.Groups) == 0 || len(in.Groups) > maxGroups {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Send the class and from 1 to 30 groups.")
		return
	}
	for _, g := range in.Groups {
		if !learnersOK(w, g.Learners) {
			return
		}
	}
	ctx, teacher := r.Context(), callerOf(r)
	made := make([]int64, 0, len(in.Groups))
	err := pgx.BeginFunc(ctx, h.store.pool, func(tx pgx.Tx) error {
		c, err := classTaughtBy(ctx, tx, in.Class, teacher)
		if err != nil {
			return err
		}
		var rules string
		if err := tx.QueryRow(ctx, `SELECT COALESCE((SELECT rules FROM study_squads WHERE class_id = $1 AND rules <> '' ORDER BY id DESC LIMIT 1), $2)`,
			c.class, UsualRules).Scan(&rules); err != nil {
			return fmt.Errorf("read the class's rules: %w", err)
		}
		for _, g := range in.Groups {
			var topic string
			var outcomes []int64
			if err := tx.QueryRow(ctx, `SELECT COALESCE((SELECT name FROM curriculum_topic WHERE id = $1), ''),
				COALESCE((SELECT array_agg(id ORDER BY position, id) FROM curriculum_topiccompetency WHERE topic_id = $1), '{}')::bigint[]`, g.Topic).
				Scan(&topic, &outcomes); err != nil {
				return fmt.Errorf("read a group's topic: %w", err)
			}
			squad := NewSquad{Class: c.class, Topic: g.Topic, Outcomes: outcomes, Learners: g.Learners, Settings: Settings{
				Name: g.Name, Objective: "Every learner can work on " + topic + " alone.", Max: in.Max,
				Starts: time.Now().In(eastAfrica).Format(time.DateOnly), Rules: rules, GroupWork: true}.trimmed()}
			if why := squad.problem(); why != "" {
				return invalid(why)
			}
			sq, err := makeIn(ctx, tx, c, teacher, squad)
			if err != nil {
				return err
			}
			made = append(made, sq.id)
		}
		return nil
	})
	if err != nil {
		h.made(w, 0, Detail{}, err)
		return
	}
	httpx.WriteJSON(w, http.StatusCreated, map[string]any{"squad_ids": made})
}
