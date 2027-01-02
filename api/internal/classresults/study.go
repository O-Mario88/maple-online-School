package classresults

import (
	"context"
	"fmt"
	"net/http"
	"slices"
	"strconv"
	"strings"

	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
)

// What a teacher can set on a topic for the learners a result names: videos, recorded lessons, exercises, activities
// and reading that Maple, their school or they themselves hold. It is set through POST teacher/study-recommendations/.

const (
	forChallenge = "challenge"
	forSupport   = "support"

	// Maple's own guess at how long a thing takes, where nobody recorded it.
	questionMinutes = 3
	exerciseLeast   = 10
	videoUsual      = 15
	readingUsual    = 25
	activityUsual   = 40
	studyMost       = 600

	// eachKind is how many of one kind are offered, so the box stays short.
	eachKind = 2
)

// Topic is a topic of the classes' subject at their level.
type Topic struct {
	ID   int64  `json:"id"`
	Name string `json:"name"`
}

// StudyOption is something that can be set. Kind, Ref and ContentItem are what a study recommendation calls it.
type StudyOption struct {
	Kind        string `json:"kind"`
	Ref         string `json:"ref"`
	ContentItem string `json:"content_item"`
	Title       string `json:"title"`
	What        string `json:"what"`
	Minutes     int    `json:"minutes"`
	// Questions is how many an exercise has, 0 for anything else.
	Questions int `json:"questions"`
	// OnOutcome is whether it is on the very outcome, rather than on its topic.
	OnOutcome bool `json:"on_outcome"`
	// SetFor is how many of the classes' learners have it in their plan already.
	SetFor int `json:"set_for"`
	// Suggested is whether Maple would pick it.
	Suggested bool `json:"suggested"`
}

// StudySquad is a squad in one of the classes.
type StudySquad struct {
	ID       int64  `json:"id"`
	Name     string `json:"name"`
	Learners int    `json:"learners"`
}

// Study is GET pathStudy.
type Study struct {
	Topics  []Topic       `json:"topics"`
	Options []StudyOption `json:"options"`
	Squads  []StudySquad  `json:"squads"`
}

// place gives each question the topic study for it is looked for under: its outcome's, or the work's where it has one.
func (h *Handler) place(ctx context.Context, key string, questions []PartResult) error {
	kind, number, _ := strings.Cut(key, "-")
	rows, err := h.pool.Query(ctx, `
		SELECT o.id, t.id, t.name FROM curriculum_topiccompetency o JOIN curriculum_topic t ON t.id = o.topic_id WHERE o.id = ANY($1)
		UNION ALL
		SELECT 0, min(t.id), min(t.name) FROM curriculum_topic t
		WHERE ($2 = 'work' AND t.id = (SELECT a.topic_id FROM assessments_assessment a WHERE a.id = $3))
		   OR ($2 = 'activity' AND t.id IN (SELECT k.topic_id FROM learning_activity_topics k WHERE k.activity_id = $3))
		HAVING count(*) = 1`, outcomesOf(questions), kind, workID(number))
	if err != nil {
		return fmt.Errorf("the topics of the work: %w", err)
	}
	of := map[int64]Topic{}
	var outcome int64
	var t Topic
	if _, err := pgx.ForEachRow(rows, []any{&outcome, &t.ID, &t.Name}, func() error { of[outcome] = t; return nil }); err != nil {
		return fmt.Errorf("the topics of the work: %w", err)
	}
	for i := range questions {
		q := &questions[i]
		if q.TopicID != nil {
			continue
		}
		found, ok := Topic{}, false
		if q.OutcomeID != nil {
			found, ok = of[*q.OutcomeID]
		}
		if !ok {
			found, ok = of[0]
		}
		if ok {
			q.Topic, q.TopicID = found.Name, &found.ID
		}
	}
	return nil
}

func outcomesOf(questions []PartResult) []int64 {
	out := []int64{}
	for _, q := range questions {
		if q.OutcomeID != nil {
			out = append(out, *q.OutcomeID)
		}
	}
	return out
}

func workID(s string) int64 {
	n, _ := strconv.ParseInt(s, 10, 64) // a key that is no number names no work
	return n
}

func (h *Handler) study(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	teacher, _, chosen, ok := h.scope(w, r)
	if !ok {
		return
	}
	purpose := r.URL.Query().Get("purpose")
	if purpose == "" {
		purpose = forSupport
	}
	topic, err1 := idOr0(r.URL.Query().Get("topic"))
	outcome, err2 := idOr0(r.URL.Query().Get("outcome"))
	if err1 != nil || err2 != nil || (purpose != forSupport && purpose != forChallenge) {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Choose a topic from the list.")
		return
	}
	var out Study
	var err error
	if out.Topics, err = h.topics(ctx, chosen); err != nil {
		failed(w, err)
		return
	}
	if out.Squads, err = h.squads(ctx, chosen); err != nil {
		failed(w, err)
		return
	}
	out.Options = []StudyOption{}
	if topic != 0 {
		if !slices.ContainsFunc(out.Topics, func(t Topic) bool { return t.ID == topic }) {
			httpx.WriteError(w, http.StatusNotFound, "not_found", "That topic isn't one of the class's.")
			return
		}
		if out.Options, err = h.options(ctx, teacher, chosen, topic, outcome, purpose); err != nil {
			failed(w, err)
			return
		}
	}
	httpx.WriteJSON(w, http.StatusOK, out)
}

func idOr0(raw string) (int64, error) {
	if raw == "" {
		return 0, nil
	}
	return strconv.ParseInt(raw, 10, 64)
}

func (h *Handler) topics(ctx context.Context, classes []int64) ([]Topic, error) {
	rows, err := h.pool.Query(ctx, `SELECT t.id, t.name FROM curriculum_topic t WHERE EXISTS (
		    SELECT 1 FROM classes_class c JOIN institutions_institutionsubject o ON o.id = c.institution_subject_id
		    WHERE c.id = ANY($1) AND c.class_level_id = t.class_level_id AND o.subject_id = t.subject_id)
		ORDER BY t.subject_id, t."order", t.id`, classes)
	if err != nil {
		return nil, fmt.Errorf("the classes' topics: %w", err)
	}
	out, err := pgx.CollectRows(rows, pgx.RowToStructByPos[Topic])
	if err != nil {
		return nil, fmt.Errorf("the classes' topics: %w", err)
	}
	return out, nil
}

func (h *Handler) squads(ctx context.Context, classes []int64) ([]StudySquad, error) {
	rows, err := h.pool.Query(ctx, `SELECT s.id, s.name, count(m.*)::int FROM study_squads s JOIN study_squad_standing_members m ON m.squad_id = s.id
		WHERE s.class_id = ANY($1) AND s.ended_at IS NULL GROUP BY s.id, s.name ORDER BY s.name, s.id`, classes)
	if err != nil {
		return nil, fmt.Errorf("the classes' squads: %w", err)
	}
	out, err := pgx.CollectRows(rows, pgx.RowToStructByPos[StudySquad])
	if err != nil {
		return nil, fmt.Errorf("the classes' squads: %w", err)
	}
	return out, nil
}

// options is what there is on the topic, Maple's picks first. A challenge leaves out the easiest exercises and begins
// with an activity; support begins with the kinds the classes' marks have risen after, then something to watch, then
// practice, questions most of the class has met after those it hasn't. Only what the class's own rules open is offered: a published item, Maple's, their school's or the
// teacher's.
func (h *Handler) options(ctx context.Context, teacher int64, classes []int64, topic, outcome int64, purpose string) ([]StudyOption, error) {
	rows, err := h.pool.Query(ctx, `
		WITH schools AS (SELECT DISTINCT institution_id AS id FROM classes_class WHERE id = ANY($1)),
		-- Those the teacher teaches the topic's own subject. Another of their classes may hold more of its learners.
		learners AS (SELECT DISTINCT e.student_id AS id FROM classes_class c JOIN institutions_institutionsubject o ON o.id = c.institution_subject_id
		    JOIN curriculum_topic t ON t.id = $3 AND t.subject_id = o.subject_id JOIN classes_classenrollment e ON e.enrolled_class_id = c.id AND e.status = 'active' WHERE c.id = ANY($1)),
		found AS (
		    SELECT 'exercise' AS kind, 'exercise:' || e.id AS ref, '' AS item, e.title, 'Exercise' AS what, 0 AS seconds, n.questions,
		           $4::bigint <> 0 AND (COALESCE(e.outcome_id, 0) = $4 OR n.named) AS on_outcome, CASE WHEN $5 = 'challenge' THEN 1 ELSE 2 END AS place,
		           CASE WHEN $5 = 'challenge' THEN 3 - array_position(ARRAY['foundation', 'standard', 'advanced'], e.difficulty)
		                ELSE array_position(ARRAY['foundation', 'standard', 'advanced'], e.difficulty) END AS fit,
		           (SELECT count(*) FROM learners l WHERE EXISTS (SELECT 1 FROM exercise_attempts x WHERE x.exercise_id = e.id AND x.learner_id = l.id)) * 2 > (SELECT count(*) FROM learners) AS met
		    FROM exercises e CROSS JOIN LATERAL (SELECT count(*)::int AS questions, COALESCE(bool_or(q.outcome_id = $4), false) AS named FROM exercise_questions q WHERE q.exercise_id = e.id) n
		    WHERE e.topic_id = $3 AND e.status = 'published' AND (e.origin = 'maple' OR e.institution_id IN (SELECT id FROM schools))
		      AND NOT ($5 = 'challenge' AND e.difficulty = 'foundation') AND n.questions > 0
		    UNION ALL
		    SELECT 'recording', 'recording:' || l.id, '', l.title, 'Recorded lesson', r.duration, 0, false, 1, 2, false
		    FROM lessons_lesson l JOIN LATERAL (SELECT d.duration FROM lessons_lessonrecording d WHERE d.lesson_id = l.id ORDER BY d.created_at DESC, d.id DESC LIMIT 1) r ON r.duration > 0
		    WHERE l.topic_id = $3 AND l.access_mode <> 'draft' AND l.parent_class_id = ANY($1) AND $5 <> 'challenge'
		    UNION ALL
		    SELECT CASE i.content_type WHEN 'video' THEN 'video' ELSE 'library_item' END, '', i.id::text, i.title,
		           CASE i.content_type WHEN 'video' THEN 'Video lesson' WHEN 'textbook' THEN 'Textbook' WHEN 'notes' THEN 'Notes' WHEN 'worksheet' THEN 'Worksheet'
		                WHEN 'slides' THEN 'Slides' ELSE 'Reading' END,
		           COALESCE(i.duration_seconds, 0), 0, false, CASE i.content_type WHEN 'video' THEN 1 ELSE 4 END, CASE i.content_type WHEN 'textbook' THEN 1 ELSE 2 END, false
		    FROM resources_contentitem i
		    WHERE i.topic_id = $3 AND i.content_type IN ('video', 'textbook', 'notes', 'worksheet', 'slides', 'document') AND i.publication_status = 'published' AND i.archived_at IS NULL
		      AND (i.visibility_scope = 'global' OR (i.visibility_scope = 'institution' AND i.owner_institution_id IN (SELECT id FROM schools)) OR i.uploaded_by_id = $2)
		      AND NOT (i.content_type = 'video' AND EXISTS (SELECT 1 FROM library_files f WHERE f.item_id = i.id AND f.content_type <> 'application/pdf'))
		    UNION ALL
		    SELECT 'activity', 'activity:' || a.id, '', a.title, CASE a.kind WHEN 'practical' THEN 'Practical' ELSE 'Activity' END, COALESCE(a.minutes, 0) * 60, 0,
		           $4::bigint <> 0 AND EXISTS (SELECT 1 FROM assessment_rubric_criteria k WHERE k.rubric_id = a.rubric_id AND k.competency_id = $4), CASE WHEN $5 = 'challenge' THEN 0 ELSE 3 END, 1, false
		    FROM learning_activities a JOIN learning_activity_topics k ON k.activity_id = a.id AND k.topic_id = $3
		    WHERE a.status = 'published' AND a.kind IN ('integration', 'practical') AND NOT a.follow_up_only AND (a.origin = 'maple' OR a.institution_id IN (SELECT id FROM schools))
		      AND NOT EXISTS (SELECT 1 FROM activity_attempts t JOIN learners n ON n.id = t.learner_id WHERE t.activity_id = a.id AND t.submitted_at IS NOT NULL)
		), ranked AS (SELECT f.*, row_number() OVER (PARTITION BY f.what ORDER BY f.on_outcome DESC, f.met, f.fit, f.title, f.ref, f.item) AS n FROM found f)
		SELECT r.kind, r.ref, r.item, r.title, r.what, r.seconds, r.questions, r.on_outcome,
		       (SELECT count(DISTINCT rr.learner_id) FROM study_recommendations s JOIN study_recommendation_recipients rr ON rr.recommendation_id = s.id AND rr.state <> 'removed'
		        JOIN learners e ON e.id = rr.learner_id
		        WHERE s.status = 'active' AND s.resource_ref = r.ref AND COALESCE(s.content_item_id::text, '') = r.item)::int
		FROM ranked r WHERE r.n <= $6 ORDER BY r.place, r.on_outcome DESC, r.met, r.fit, r.title, r.ref, r.item`, classes, teacher, topic, outcome, purpose, eachKind)
	if err != nil {
		return nil, fmt.Errorf("what there is to study on the topic: %w", err)
	}
	out, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (StudyOption, error) {
		var o StudyOption
		var seconds int
		err := row.Scan(&o.Kind, &o.Ref, &o.ContentItem, &o.Title, &o.What, &seconds, &o.Questions, &o.OnOutcome, &o.SetFor)
		o.Minutes = minutesOf(o, seconds)
		return o, err
	})
	if err != nil {
		return nil, fmt.Errorf("what there is to study on the topic: %w", err)
	}
	if purpose == forChallenge {
		return suggest(out, purpose, nil), nil
	}
	kinds, err := h.afterStudy(ctx, classes, 0, nil)
	if err != nil {
		return nil, err
	}
	rise := rises(kinds)
	return suggest(wentWell(out, rise), purpose, rise), nil
}

func minutesOf(o StudyOption, seconds int) int {
	switch {
	case o.Kind == "exercise":
		return min(max(o.Questions*questionMinutes, exerciseLeast), studyMost)
	case seconds > 0:
		return min((seconds+59)/60, studyMost)
	case o.Kind == "video":
		return videoUsual
	case o.Kind == "activity":
		return activityUsual
	default:
		return readingUsual
	}
}

// suggest marks Maple's picks: for support, one exercise and one thing to learn from first, which is the kind marks
// have risen after, else something to watch, or one thing to read where there is none of these; for a challenge, the
// first of what there is.
func suggest(options []StudyOption, purpose string, rise map[string]int) []StudyOption {
	out := slices.Clone(options)
	if len(out) == 0 {
		return out
	}
	if purpose == forChallenge {
		out[0].Suggested = true
		return out
	}
	picked := false
	exercise := func(o StudyOption) bool { return o.Kind == "exercise" }
	risen := func(o StudyOption) bool { return !exercise(o) && rise[helpOf(o)] > 0 }
	watched := func(o StudyOption) bool { return o.Kind == "video" || o.Kind == "recording" }
	first := slices.IndexFunc(out, risen)
	if first < 0 {
		first = slices.IndexFunc(out, watched)
	}
	for _, i := range []int{first, slices.IndexFunc(out, exercise)} {
		if i >= 0 {
			out[i].Suggested, picked = true, true
		}
	}
	if !picked {
		out[0].Suggested = true
	}
	return out
}
