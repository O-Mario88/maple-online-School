package classresults

import (
	"cmp"
	"context"
	"fmt"
	"net/http"
	"slices"
	"strings"

	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/bands"
	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
)

// What helps is how learners' marks stood before and after each kind of study a teacher set them, for teachers only. It
// says what came after a kind of study, never what caused it, and nothing of any one learner.

// The kinds of study, by what a teacher calls them.
const (
	helpPractice  = "practice"
	helpVideo     = "video"
	helpRecording = "recording"
	helpActivity  = "activity"
	helpPractical = "practical"
	helpTextbook  = "textbook"
	helpNotes     = "notes"
	helpReading   = "reading"
)

// Help is one kind of study: how many learners finished it and were marked on the outcome before and after it, and the
// average of those marks. Before, After and Change are null for fewer than five learners.
type Help struct {
	Kind     string `json:"kind"`
	Learners int    `json:"learners"`
	Before   *int   `json:"before"`
	After    *int   `json:"after"`
	Change   *int   `json:"change"`
}

// Helps is GET pathHelps.
type Helps struct {
	Kinds []Help `json:"kinds"`
}

func (h *Handler) helps(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	_, _, chosen, ok := h.scope(w, r)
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
	topic, err := idOr0(r.URL.Query().Get("topic"))
	if err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Choose a topic from the list.")
		return
	}
	kinds, err := h.afterStudy(ctx, chosen, topic, during)
	if err != nil {
		failed(w, err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, Helps{Kinds: kinds})
}

// percentOn is the percentage a piece of evidence's work was given on its outcome, as it stands now if a mark was
// corrected: on the criteria that name the outcome, or for an assignment with none of those, on the whole of it. Null
// where the work was judged by a level alone.
func percentOn(evidence string) string {
	return strings.ReplaceAll(`CASE WHEN EV.source_kind = 'assignment' THEN (
		SELECT least(100, COALESCE((
		           SELECT sum((g.rubric_scores ->> ('c' || n.n))::float8) * 100 / NULLIF(sum(n.weight) / max(n.total) * w.max_score, 0)
		           FROM (SELECT row_number() OVER (ORDER BY x.position) AS n, x.weight, sum(x.weight) OVER () AS total, x.competency_id FROM assessment_rubric_lines x WHERE x.assessment_id = w.id) n
		           WHERE n.competency_id = EV.competency_id AND jsonb_typeof(g.rubric_scores -> ('c' || n.n)) = 'number'), g.score * 100.0 / w.max_score))::float8
		FROM assessments_submission b JOIN assessments_assessment w ON w.id = b.assessment_id AND w.max_score > 0 JOIN grading_graderecord g ON g.submission_id = b.id
		WHERE b.id = EV.source_id)
	ELSE (
		SELECT (sum(k.marks) * 100.0 / sum(c.max_marks))::float8
		FROM activity_assessments old JOIN activity_assessments x ON x.attempt_id = old.attempt_id AND x.outcome = 'assessed' AND x.superseded_at IS NULL
		JOIN activity_assessment_criteria k ON k.assessment_id = x.id AND k.marks IS NOT NULL
		JOIN assessment_rubric_criteria c ON c.id = k.criterion_id AND c.competency_id = EV.competency_id AND c.max_marks > 0
		WHERE old.id = EV.source_id) END`, "EV", evidence)
}

// afterStudy reads the marks before and after each kind of study set for learners of the classes on the classes' own
// subjects, whoever in the school set it. Only study the learner finished before the later work counts, never what they
// only opened; and only study set to close a gap, as harder work is meant to be marked lower.
func (h *Handler) afterStudy(ctx context.Context, classes []int64, topic int64, during *Term) ([]Help, error) {
	var starts, ends *string
	if during != nil {
		starts, ends = &during.Starts, &during.Ends
	}
	rows, err := h.pool.Query(ctx, `
		WITH l AS MATERIALIZED (
		    SELECT DISTINCT e.student_id AS learner, lower(s.name) AS subject, c.institution_id AS school
		    FROM classes_class c JOIN institutions_institutionsubject o ON o.id = c.institution_subject_id JOIN curriculum_subject s ON s.id = o.subject_id
		    JOIN classes_classenrollment e ON e.enrolled_class_id = c.id AND e.status = 'active' WHERE c.id = ANY($1)
		), pair AS (
		    SELECT CASE WHEN r.resource_kind = 'exercise' THEN 'practice' WHEN r.resource_kind = 'lesson' THEN 'recording'
		                WHEN r.resource_kind <> 'library_item' THEN r.resource_kind WHEN i.content_type IN ('textbook', 'notes') THEN i.content_type ELSE 'reading' END AS kind,
		           rr.learner_id AS learner, `+percentOn("first")+` AS before, `+percentOn("later")+` AS after
		    FROM study_recommendations r JOIN study_recommendation_recipients rr ON rr.recommendation_id = r.id AND rr.state IN ('reassessed', 'retained')
		         AND rr.own_state IN ('attempted', 'awaiting_marking')
		    JOIN accounts_user u ON u.id = rr.learner_id AND u.is_active
		    JOIN curriculum_topiccompetency o ON o.id = r.competency_id AND ($2::bigint = 0 OR o.topic_id = $2)
		    JOIN competency_evidence first ON first.id = rr.evidence_id JOIN competency_evidence_work later ON later.id = rr.result_id
		    LEFT JOIN resources_contentitem i ON i.id = r.content_item_id
		    WHERE r.status = 'active' AND r.purpose NOT IN ('challenge', 'diagnostic')
		      AND CASE WHEN r.resource_kind = 'exercise' THEN EXISTS (SELECT 1 FROM exercise_attempts x
		                    WHERE x.learner_id = rr.learner_id AND 'exercise:' || x.exercise_id = r.resource_ref AND x.submitted_at BETWEEN r.created_at AND later.worked_at)
		               ELSE EXISTS (SELECT 1 FROM study_recommendation_events v
		                    WHERE v.recommendation_id = r.id AND v.learner_id = rr.learner_id AND v.kind = 'finished' AND v.created_at <= later.worked_at)
		                 OR r.resource_kind = 'past_paper' AND EXISTS (SELECT 1 FROM practice_attempts p WHERE p.user_id = rr.learner_id
		                    AND 'paper:' || p.paper_id = r.resource_ref AND p.completed AND p.created_at BETWEEN r.created_at AND later.worked_at) END
		      AND EXISTS (SELECT 1 FROM l WHERE l.learner = rr.learner_id AND l.subject = lower(r.subject) AND l.school IS NOT DISTINCT FROM r.school_id)
		      AND ($3::date IS NULL OR (r.created_at AT TIME ZONE 'Africa/Kampala')::date BETWEEN $3::date AND $4::date)
		), each AS (
		    -- A learner who had a kind of study several times counts once, by the average of their own.
		    SELECT kind, learner, avg(before) AS before, avg(after) AS after FROM pair WHERE before IS NOT NULL AND after IS NOT NULL GROUP BY kind, learner
		)
		SELECT kind, count(*)::int, avg(before)::float8, avg(after)::float8 FROM each GROUP BY kind ORDER BY count(*) DESC, kind`, classes, topic, starts, ends)
	if err != nil {
		return nil, fmt.Errorf("marks before and after study: %w", err)
	}
	out, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (Help, error) {
		var k Help
		var before, after float64
		if err := row.Scan(&k.Kind, &k.Learners, &before, &after); err != nil {
			return k, err
		}
		if k.Learners >= bands.ClassMinimum {
			k.Before, k.After = whole(before), whole(after)
			change := *k.After - *k.Before
			k.Change = &change
		}
		return k, nil
	})
	if err != nil {
		return nil, fmt.Errorf("marks before and after study: %w", err)
	}
	return out, nil
}

// rises is how far marks have risen after each kind of study, for the kinds they rose after.
func rises(kinds []Help) map[string]int {
	out := map[string]int{}
	for _, k := range kinds {
		if k.Change != nil && *k.Change > 0 {
			out[k.Kind] = *k.Change
		}
	}
	return out
}

// wentWell puts the kinds of study marks have risen after first, the largest rise leading. Every other kind stays on
// the list, in its own order.
func wentWell(options []StudyOption, rise map[string]int) []StudyOption {
	out := slices.Clone(options)
	slices.SortStableFunc(out, func(a, b StudyOption) int { return cmp.Compare(rise[helpOf(b)], rise[helpOf(a)]) })
	return out
}

func helpOf(o StudyOption) string {
	switch o.Kind {
	case "exercise":
		return helpPractice
	case "activity":
		if o.What == "Practical" {
			return helpPractical
		}
		return helpActivity
	case "video":
		return helpVideo
	case "recording":
		return helpRecording
	}
	switch o.What {
	case "Textbook":
		return helpTextbook
	case "Notes":
		return helpNotes
	}
	return helpReading
}
