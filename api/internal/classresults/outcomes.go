package classresults

import (
	"cmp"
	"context"
	"fmt"
	"net/http"
	"slices"
	"strconv"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/bands"
	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
)

// What marked work said of a learner on an outcome, as competency_evidence keeps it.
const (
	levelShown    = "demonstrating"
	levelNearly   = "developing"
	levelPractice = "further_practice"
)

// TopicStanding is how the classes stand on a topic now, by their marked work. A learner with too little marked on it
// isn't counted in Assessed or the average, and fewer than five counted have no average. Tried is everyone with
// anything marked, a level on one of its outcomes included.
type TopicStanding struct {
	ID       int64      `json:"id"`
	Name     string     `json:"name"`
	Strand   string     `json:"strand"`
	Level    string     `json:"level"`
	Subject  string     `json:"subject"`
	Learners int        `json:"learners"`
	Assessed int        `json:"assessed"`
	Tried    int        `json:"tried"`
	Average  *int       `json:"average"`
	Band     bands.Band `json:"band"`
}

// Outcomes is GET pathOutcomes.
type Outcomes struct {
	Topics []TopicStanding `json:"topics"`
}

// OutcomeLearner is what the newest marked work on an outcome said of a learner.
type OutcomeLearner struct {
	ID    int64     `json:"id"`
	Name  string    `json:"name"`
	Level string    `json:"level"`
	Work  string    `json:"work"`
	At    time.Time `json:"at"`
}

// OutcomeStanding is a learning outcome with how many learners show it, nearly do, or need practice. The rest of the
// class are not assessed on it.
type OutcomeStanding struct {
	ID       int64            `json:"id"`
	Name     string           `json:"name"`
	Shown    int              `json:"shown"`
	Nearly   int              `json:"nearly"`
	Practice int              `json:"practice"`
	Learners []OutcomeLearner `json:"learners"`
}

// TopicLearner is a learner's own standing on the topic, null where nothing of theirs is marked.
type TopicLearner struct {
	ID      int64      `json:"id"`
	Name    string     `json:"name"`
	Percent *int       `json:"percent"`
	SoFar   bool       `json:"so_far"`
	Band    bands.Band `json:"band"`
}

// TopicDetail is GET pathTopic.
type TopicDetail struct {
	TopicStanding
	Outcomes []OutcomeStanding `json:"outcomes"`
	Results  []TopicLearner    `json:"results"`
}

func (h *Handler) outcomes(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	teacher, _, chosen, ok := h.scope(w, r)
	if !ok {
		return
	}
	terms, err := h.terms(ctx, chosen)
	if err != nil {
		failed(w, err)
		return
	}
	during, ok := termOf(w, r, terms)
	if !ok {
		return
	}
	topics, err := h.standings(ctx, chosen, 0)
	if err != nil {
		failed(w, err)
		return
	}
	if during != nil {
		worked, err := h.workedOn(ctx, scopeOf{teacher: teacher, classes: chosen}, during)
		if err != nil {
			failed(w, err)
			return
		}
		topics = slices.DeleteFunc(topics, func(t TopicStanding) bool { return !worked[t.ID] })
	}
	httpx.WriteJSON(w, http.StatusOK, Outcomes{Topics: topics})
}

func (h *Handler) topic(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	teacher, _, chosen, ok := h.scope(w, r)
	if !ok {
		return
	}
	id, _ := strconv.ParseInt(chi.URLParam(r, "topic"), 10, 64) // a word is no topic's number
	found := []TopicStanding{}
	var err error
	if id > 0 {
		if found, err = h.standings(ctx, chosen, id); err != nil {
			failed(w, err)
			return
		}
	}
	if len(found) == 0 {
		httpx.WriteError(w, http.StatusNotFound, "not_found", "That topic isn't one of the class's.")
		return
	}
	d := TopicDetail{TopicStanding: found[0]}
	if d.Results, err = h.onTopic(ctx, chosen, id); err != nil {
		failed(w, err)
		return
	}
	if d.Outcomes, err = h.onOutcomes(ctx, teacher, chosen, id); err != nil {
		failed(w, err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, d)
}

// standing is each learner of the classes ($1) with each topic of theirs, and what their marked work on it was given, on
// average. A learner with fewer than $3 pieces marked has too little to be judged by. Work not done yet is in neither:
// that is the Skill Tree's score, which asks for all the evidence of mastery. $2 is one topic, 0 every one.
const standing = `
	l AS MATERIALIZED (
	    SELECT DISTINCT c.class_level_id AS level, o.subject_id AS subject, u.id AS learner, u.full_name AS name
	    FROM classes_class c JOIN institutions_institutionsubject o ON o.id = c.institution_subject_id
	    JOIN classes_classenrollment e ON e.enrolled_class_id = c.id AND e.status = 'active' JOIN accounts_user u ON u.id = e.student_id AND u.is_active
	    WHERE c.id = ANY($1)
	), standing AS MATERIALIZED (
	    SELECT t.id AS topic, l.learner, l.name, m.marked_average::float8 AS percent, COALESCE(m.marked_pieces < $3, false) AS so_far
	    FROM l JOIN curriculum_topic t ON t.class_level_id = l.level AND t.subject_id = l.subject AND ($2::bigint = 0 OR t.id = $2)
	    LEFT JOIN learner_skill_mastery m ON m.learner_id = l.learner AND m.skill_code = 'skill-subject-' || t.subject_id || '-t' || t.id
	)`

func (h *Handler) standings(ctx context.Context, classes []int64, topic int64) ([]TopicStanding, error) {
	rows, err := h.pool.Query(ctx, `WITH `+standing+`
		SELECT t.id, t.name, t.strand, v.name, s.name, count(*)::int,
		       (count(*) FILTER (WHERE d.percent IS NOT NULL OR EXISTS (SELECT 1 FROM competency_evidence e
		           JOIN curriculum_topiccompetency o ON o.id = e.competency_id WHERE o.topic_id = t.id AND e.learner_id = d.learner AND e.superseded_at IS NULL)))::int,
		       COALESCE(array_agg(d.percent) FILTER (WHERE d.percent IS NOT NULL AND NOT d.so_far), '{}')::float8[]
		FROM standing d JOIN curriculum_topic t ON t.id = d.topic JOIN curriculum_classlevel v ON v.id = t.class_level_id JOIN curriculum_subject s ON s.id = t.subject_id
		GROUP BY t.id, v.id, s.id ORDER BY v.internal_canonical_grade, s.name, t."order", t.id`, classes, topic, bands.MinPieces)
	if err != nil {
		return nil, fmt.Errorf("the classes' standing on each topic: %w", err)
	}
	out, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (TopicStanding, error) {
		var s TopicStanding
		var percents []float64
		if err := row.Scan(&s.ID, &s.Name, &s.Strand, &s.Level, &s.Subject, &s.Learners, &s.Tried, &percents); err != nil {
			return s, err
		}
		s.Assessed, s.Band = len(percents), bands.OfClass(percents)
		if s.Band != bands.Unknown {
			s.Average = summarise(percents).Average
		}
		return s, nil
	})
	if err != nil {
		return nil, fmt.Errorf("the classes' standing on each topic: %w", err)
	}
	return out, nil
}

func (h *Handler) onTopic(ctx context.Context, classes []int64, topic int64) ([]TopicLearner, error) {
	rows, err := h.pool.Query(ctx, `WITH `+standing+` SELECT learner, name, percent, so_far FROM standing ORDER BY name, learner`, classes, topic, bands.MinPieces)
	if err != nil {
		return nil, fmt.Errorf("the learners on the topic: %w", err)
	}
	out, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (TopicLearner, error) {
		l := TopicLearner{Band: bands.Unknown}
		var percent *float64
		if err := row.Scan(&l.ID, &l.Name, &percent, &l.SoFar); err != nil {
			return l, err
		}
		if percent != nil {
			l.Percent = whole(*percent)
			if !l.SoFar {
				l.Band = bands.Of(*percent)
			}
		}
		return l, nil
	})
	if err != nil {
		return nil, fmt.Errorf("the learners on the topic: %w", err)
	}
	return out, nil
}

// onOutcomes is the topic's outcomes in the curriculum's order, each with what the newest marked work said of each
// learner, those who need practice first. A project's title is only for the teacher who made it or set it.
func (h *Handler) onOutcomes(ctx context.Context, teacher int64, classes []int64, topic int64) ([]OutcomeStanding, error) {
	rows, err := h.pool.Query(ctx, `WITH `+standing+`, newest AS (
		    SELECT DISTINCT ON (e.learner_id, e.competency_id) e.learner_id, d.name, e.competency_id, e.level, e.worked_at,
		           CASE WHEN e.source_kind <> 'project' OR EXISTS (
		               SELECT 1 FROM learning_activities a WHERE 'activity:' || a.id = e.task AND (a.created_by = $4
		                   OR EXISTS (SELECT 1 FROM project_settings p WHERE p.activity_id = a.id AND p.class_id = ANY($1) AND p.set_by = $4)))
		           THEN e.title ELSE '' END AS title
		    FROM standing d JOIN competency_evidence_work e ON e.learner_id = d.learner AND e.superseded_at IS NULL
		    JOIN curriculum_topiccompetency o ON o.id = e.competency_id AND o.topic_id = d.topic
		    ORDER BY e.learner_id, e.competency_id, e.recorded_at DESC, e.id DESC
		)
		SELECT o.id, o.description, COALESCE(n.learner_id, 0), COALESCE(n.name, ''), COALESCE(n.level, ''), COALESCE(n.title, ''), COALESCE(n.worked_at, now())
		FROM curriculum_topiccompetency o LEFT JOIN newest n ON n.competency_id = o.id WHERE o.topic_id = $2
		ORDER BY o.position, o.id, n.name, n.learner_id`, classes, topic, bands.MinPieces, teacher)
	if err != nil {
		return nil, fmt.Errorf("the topic's outcomes: %w", err)
	}
	out := []OutcomeStanding{}
	var id int64
	var name string
	var l OutcomeLearner
	if _, err := pgx.ForEachRow(rows, []any{&id, &name, &l.ID, &l.Name, &l.Level, &l.Work, &l.At}, func() error {
		if len(out) == 0 || out[len(out)-1].ID != id {
			out = append(out, OutcomeStanding{ID: id, Name: name, Learners: []OutcomeLearner{}})
		}
		if l.ID != 0 {
			out[len(out)-1].add(l)
		}
		return nil
	}); err != nil {
		return nil, fmt.Errorf("the topic's outcomes: %w", err)
	}
	for _, o := range out {
		slices.SortStableFunc(o.Learners, func(a, b OutcomeLearner) int { return cmp.Compare(need[b.Level], need[a.Level]) })
	}
	return out, nil
}

// need is how much practice a level asks for, the most the highest.
var need = map[string]int{levelPractice: 2, levelNearly: 1}

func (o *OutcomeStanding) add(l OutcomeLearner) {
	o.Learners = append(o.Learners, l)
	switch l.Level {
	case levelShown:
		o.Shown++
	case levelNearly:
		o.Nearly++
	case levelPractice:
		o.Practice++
	}
}

// workedOn is the topics the classes' work in a term was on.
func (h *Handler) workedOn(ctx context.Context, in scopeOf, during *Term) (map[int64]bool, error) {
	works, err := h.assessments(ctx, in, during)
	if err != nil {
		return nil, err
	}
	out := map[int64]bool{}
	for _, w := range works {
		for _, t := range w.topicIDs {
			out[t] = true
		}
	}
	return out, nil
}
