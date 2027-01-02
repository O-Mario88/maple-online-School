package classsquads

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"strconv"
	"strings"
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
		for _, g := range in.Groups {
			sq, err := shareOut(ctx, tx, c, teacher, g.Topic, g.Name, in.Max, g.Learners)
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

// shareOut makes a squad of the class on a topic: it works towards all the topic's outcomes, starts today and has the
// class's usual rules.
func shareOut(ctx context.Context, tx pgx.Tx, c taught, teacher, topicID int64, name string, most int, learners []int64) (squadRef, error) {
	var rules, topic string
	var outcomes []int64
	if err := tx.QueryRow(ctx, `SELECT COALESCE((SELECT rules FROM study_squads WHERE class_id = $1 AND rules <> '' ORDER BY id DESC LIMIT 1), $2),
		COALESCE((SELECT name FROM curriculum_topic WHERE id = $3), ''),
		COALESCE((SELECT array_agg(id ORDER BY position, id) FROM curriculum_topiccompetency WHERE topic_id = $3), '{}')::bigint[]`,
		c.class, UsualRules, topicID).Scan(&rules, &topic, &outcomes); err != nil {
		return squadRef{}, fmt.Errorf("read the squad's rules and topic: %w", err)
	}
	squad := NewSquad{Class: c.class, Topic: topicID, Outcomes: outcomes, Learners: learners, Settings: Settings{
		Name: name, Objective: "Every learner can work on " + topic + " alone.", Max: most,
		Starts: time.Now().In(eastAfrica).Format(time.DateOnly), Rules: rules, GroupWork: true}.trimmed()}
	if why := squad.problem(); why != "" {
		return squadRef{}, invalid(why)
	}
	return makeIn(ctx, tx, c, teacher, squad)
}

// Group puts learners together on a topic of a class this teacher teaches, in the caller's transaction: in the class's
// running squad of that name, or in a new one. It answers who joined: one already in the squad did not.
func Group(ctx context.Context, tx pgx.Tx, teacher, class, topic int64, name string, learners []int64) ([]int64, error) {
	c, err := classTaughtBy(ctx, tx, class, teacher)
	if err != nil {
		return nil, err
	}
	var running int64
	err = tx.QueryRow(ctx, `SELECT id FROM study_squads WHERE class_id = $1 AND ended_at IS NULL AND lower(name) = lower($2)`,
		class, strings.Join(strings.Fields(name), " ")).Scan(&running)
	if errors.Is(err, pgx.ErrNoRows) {
		_, err = shareOut(ctx, tx, c, teacher, topic, name, max(len(learners), squadMax), learners)
		return learners, err
	}
	if err != nil {
		return nil, fmt.Errorf("find the squad: %w", err)
	}
	sq, _, err := teachersSquad(ctx, tx, running, teacher)
	if err != nil {
		return nil, err
	}
	return joinSquad(ctx, tx, sq, teacher, learners)
}

// Refused is the status and the teacher's words of a squad that couldn't be made; ok is false for any other failure.
func Refused(err error) (status int, why string, ok bool) {
	var r refused
	switch {
	case errors.As(err, &r):
		return r.status, r.why, true
	case errors.Is(err, errNoSubject):
		return http.StatusConflict, "This class has no subject yet, so it can't have a support group.", true
	case errors.Is(err, errNotInClass):
		return http.StatusBadRequest, "One or more students are not in this class.", true
	case errors.Is(err, errNotFound):
		return http.StatusNotFound, "Not found.", true
	}
	return 0, "", false
}
