package assignmentwork

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"strconv"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"

	"github.com/O-Mario88/maple-online-School/api/internal/learnerwork"
)

// db is a pool or a transaction.
type db interface {
	Query(ctx context.Context, sql string, args ...any) (pgx.Rows, error)
	QueryRow(ctx context.Context, sql string, args ...any) pgx.Row
	Exec(ctx context.Context, sql string, args ...any) (pgconn.CommandTag, error)
}

const (
	statusDue       = "due"
	statusDraft     = "draft"
	statusSubmitted = "submitted"
	statusGraded    = "graded"

	checkWork = "work"
	checkViva = "viva"
)

// open is which work a learner can open: work they can see in their list, and work they already handed in.
const open = `((` + learnerwork.Visible + `) OR EXISTS (
	SELECT 1 FROM assessments_submission mine WHERE mine.assessment_id = a.id AND mine.student_id = $1))`

// kinds are how the teacher's formats read to a learner.
const kindOf = `CASE COALESCE(a.builder_config ->> 'format', a.type)
	WHEN 'quiz' THEN 'Topic check' WHEN 'homework' THEN 'Homework' WHEN 'project' THEN 'Project' WHEN 'essay' THEN 'Essay'
	WHEN 'presentation' THEN 'Presentation' WHEN 'practical' THEN 'Practical' WHEN 'discussion' THEN 'Discussion' WHEN 'viva' THEN 'Viva'
	ELSE 'Assignment' END`

// Find is the learner's own copy of a piece of work, by its number or its copy's name, made the first time they open
// it and following what the teacher set. pgx.ErrNoRows when it isn't theirs to open.
func Find(ctx context.Context, q db, learnerID int64, ref string) (int64, error) {
	number, err := strconv.ParseInt(ref, 10, 64)
	if err != nil {
		number = 0
	}
	var id int64
	var assessment *int64
	var follows bool
	err = q.QueryRow(ctx, `
		SELECT id, assessment_id, COALESCE(ref_key = assessment_id::text, false)
		FROM learner_assignment_briefs
		WHERE learner_user_id = $1 AND (ref_key = $2 OR assessment_id = $3)
		ORDER BY COALESCE(ref_key = assessment_id::text, false), updated_at DESC, id
		LIMIT 1`, learnerID, ref, number).Scan(&id, &assessment, &follows)
	switch {
	case errors.Is(err, pgx.ErrNoRows):
		if number <= 0 {
			return 0, err
		}
	case err != nil:
		return 0, fmt.Errorf("find the learner's copy: %w", err)
	case assessment == nil:
		return id, nil
	default:
		number = *assessment
	}
	if id != 0 && !follows {
		// Written for this learner; only check it is still theirs to open.
		var one int
		if err := q.QueryRow(ctx, `SELECT 1 FROM assessments_assessment a WHERE a.id = $2 AND `+open, learnerID, number).Scan(&one); err != nil {
			return 0, fmt.Errorf("check the work is theirs: %w", err)
		}
		return id, nil
	}
	return follow(ctx, q, learnerID, number)
}

// follow makes the learner's copy of a piece of work from what the teacher set, or brings it up to date.
func follow(ctx context.Context, q db, learnerID, assessment int64) (int64, error) {
	checklist, err := json.Marshal([]Check{
		{Key: "read", Title: "Understand the task", Sub: "Read the instructions and what to show."},
		{Key: checkWork, Title: "Complete your solution", Sub: "Show clear workings and state your final answer."},
	})
	if err != nil {
		return 0, fmt.Errorf("write the checklist: %w", err)
	}
	var id int64
	err = q.QueryRow(ctx, `
		INSERT INTO learner_assignment_briefs (learner_user_id, assessment_id, ref_key, title, subject_name, topic_name, subtitle, kind,
			scenario, checklist_json, competency_tags, attempts_used, attempts_max, assessment_label, counts_toward, weight_label, viva_max)
		SELECT $1, a.id, a.id::text, a.title, v.subject, v.topic, concat_ws(' · ', NULLIF(v.level, ''), NULLIF(v.subject, ''), NULLIF(v.topic, '')),
		       `+kindOf+`, trim(a.instructions), $3::jsonb, '{}',
		       (SELECT count(*) FROM assessments_submission s WHERE s.assessment_id = a.id AND s.student_id = $1 AND s.status <> 'in_progress' LIMIT 1),
		       CASE WHEN a.builder_config ->> 'allow_resubmit' = 'true' THEN 2 ELSE 1 END, 'RACE rubric', '', '', $4
		FROM assessments_assessment a
		LEFT JOIN curriculum_topic tp ON tp.id = a.topic_id
		LEFT JOIN LATERAL (
			SELECT l.name AS level, sj.name AS subject
			FROM assessment_classes ac
			LEFT JOIN teacher_class_spaces sp ON sp.id = ac.space_id
			JOIN classes_class c ON c.id = COALESCE(ac.class_id, sp.class_id)
			LEFT JOIN curriculum_classlevel l ON l.id = c.class_level_id
			LEFT JOIN institutions_institutionsubject isub ON isub.id = c.institution_subject_id
			LEFT JOIN curriculum_subject sj ON sj.id = isub.subject_id
			WHERE ac.assessment_id = a.id
			ORDER BY EXISTS (SELECT 1 FROM classes_classenrollment e WHERE e.enrolled_class_id = c.id AND e.status = 'active' AND e.student_id = $1) DESC, ac.id
			LIMIT 1) cls ON true
		CROSS JOIN LATERAL (SELECT
			COALESCE(NULLIF(a.builder_config #>> '{curriculum,class_level_name}', ''), cls.level, '') AS level,
			COALESCE(NULLIF(a.builder_config #>> '{curriculum,subject_name}', ''), cls.subject, '') AS subject,
			COALESCE(NULLIF(a.builder_config #>> '{curriculum,topic_name}', ''), tp.name, '') AS topic) v
		WHERE a.id = $2 AND `+open+`
		ON CONFLICT (learner_user_id, ref_key) DO UPDATE SET
			title = EXCLUDED.title, subject_name = EXCLUDED.subject_name, topic_name = EXCLUDED.topic_name, subtitle = EXCLUDED.subtitle,
			kind = EXCLUDED.kind, scenario = EXCLUDED.scenario, attempts_max = EXCLUDED.attempts_max, viva_max = EXCLUDED.viva_max
		RETURNING id`, learnerID, assessment, string(checklist), vivaSeconds).Scan(&id)
	if err != nil {
		return 0, fmt.Errorf("copy the work for the learner: %w", err)
	}
	return id, nil
}

// brief is the learner's copy of a piece of work with where it stands.
type brief struct {
	id, learner  int64
	assessment   *int64
	ref          string
	work         Work
	graph        string
	vivaRequired bool
	// spoken is work set as a viva: the recording is all of it, so nothing written is asked for.
	spoken    bool
	allowLate bool
	withdrawn bool
	reviewing bool // they have opened a classmate's work
	paper     bool
	guidance  guidance
}

const loadBrief = `
	SELECT b.id, b.learner_user_id, b.assessment_id, b.ref_key, b.title, b.subject_name, b.subtitle, b.kind, b.scenario, b.competency,
	       b.competency_tag, b.steps_json, b.checklist_json, b.diagram_asset, b.graph_asset, b.editor_draft, b.final_answer, b.code_draft,
	       b.code_language, b.code_filename, b.expected_output, b.expected_output_hint, b.viva_frame_asset, b.viva_max, b.viva_tips,
	       b.attempts_used, b.attempts_max + (SELECT count(*) FROM work_returns t WHERE t.submission_id = sub.id), b.assessment_label, b.weight_label,
	       b.receipt_code, COALESCE(back.hand_in_by, a.due_at), a.withdrawn_at IS NOT NULL, a.practice_paper_id IS NOT NULL, back.note, back.hand_in_by, back.returned_at,
	       COALESCE(a.builder_config ->> 'require_viva' = 'true', false),
	       COALESCE(a.builder_config ->> 'require_viva' = 'true' AND a.builder_config ->> 'format' = 'viva', false), COALESCE(a.builder_config ->> 'allow_late' <> 'false', true),
	       d.saved_at, COALESCE(sub.submitted_at, own.submitted_at),
	       COALESCE(a.peer_review, false),
	       EXISTS (SELECT 1 FROM peer_reviews p JOIN assessments_submission ps ON ps.id = p.submission_id WHERE ps.assessment_id = b.assessment_id AND p.reviewer_id = b.learner_user_id),
	       a.time_limit_minutes, sit.started_at, sit.ends_at, COALESCE(b.guidance, a.builder_config -> 'guidance', '{}'), fw.labels, b.understanding, b.plan, b.reflection,
	       CASE WHEN g.id IS NOT NULL OR sub.status = 'graded' OR (b.assessment_id IS NULL AND b.status = 'graded') THEN 'graded'
	            WHEN sub.status = 'returned' THEN 'draft'
	            WHEN sub.status <> 'in_progress' OR own.id IS NOT NULL THEN 'submitted'
	            WHEN d.saved_at IS NOT NULL OR (b.assessment_id IS NULL AND b.status = 'draft') THEN 'draft' ELSE 'due' END
	FROM learner_assignment_briefs b
	LEFT JOIN assessments_assessment a ON a.id = b.assessment_id
	LEFT JOIN work_sittings sit ON sit.assessment_id = b.assessment_id AND sit.student_id = b.learner_user_id
	LEFT JOIN learner_work_drafts d ON d.assessment_id = b.assessment_id AND d.student_id = b.learner_user_id
	LEFT JOIN LATERAL (SELECT id, status, submitted_at FROM assessments_submission s
	                   WHERE s.assessment_id = b.assessment_id AND s.student_id = b.learner_user_id ORDER BY s.id DESC LIMIT 1) sub ON true
	LEFT JOIN LATERAL (SELECT id, submitted_at FROM learner_work_submissions s
	                   WHERE b.assessment_id IS NULL AND s.learner_user_id = b.learner_user_id AND s.assignment_ref = b.ref_key ORDER BY s.id DESC LIMIT 1) own ON true
	LEFT JOIN grading_graderecord g ON g.submission_id = sub.id
	LEFT JOIN work_returns back ON back.submission_id = sub.id AND back.came_back_at IS NULL
	CROSS JOIN LATERAL (SELECT ARRAY(SELECT unnest(ARRAY[f.understand_label, f.plan_label, f.solve_label, f.reflect_label])
	                    FROM (SELECT * FROM learning_frameworks WHERE institution_id IS NULL AND key = 'maple-think' AND status = 'published'
	                          ORDER BY version DESC LIMIT 1) f) AS labels) fw
	WHERE b.id = $1`

// load reads the learner's copy; in a transaction that changes it, lock keeps two presses of a button apart.
func load(ctx context.Context, q db, id int64, lock bool) (brief, error) {
	query := loadBrief
	if lock {
		query += ` FOR UPDATE OF b`
	}
	var b brief
	var steps, checks, support []byte
	var labels []string
	var said Thinking
	var note *string
	var by, at, started, ends *time.Time
	var minutes *int
	w := &b.work
	err := q.QueryRow(ctx, query, id).Scan(&b.id, &b.learner, &b.assessment, &b.ref, &w.Title, &w.Subject, &w.Subtitle, &w.Kind, &w.Scenario, &w.Competency,
		&w.CompetencyTag, &steps, &checks, &w.Diagram, &b.graph, &w.Solution, &w.FinalAnswer, &w.Code,
		&w.CodeLanguage, &w.CodeFilename, &w.ExpectedOutput, &w.ExpectedOutputHint, &w.Viva.Frame, &w.Viva.MaxSeconds, &w.Viva.Tips,
		&w.AttemptsUsed, &w.AttemptsMax, &w.AssessmentLabel, &w.Weight, &w.ReceiptCode, &w.DueAt, &b.withdrawn, &b.paper, &note, &by, &at,
		&b.vivaRequired, &b.spoken, &b.allowLate, &w.SavedAt, &w.SubmittedAt, &w.PeerReview, &b.reviewing, &minutes, &started, &ends, &support, &labels, &said.Understanding, &said.Plan, &said.Reflection, &w.Status)
	if err != nil {
		return b, fmt.Errorf("read the learner's copy: %w", err)
	}
	if err := json.Unmarshal(steps, &w.Steps); err != nil {
		return b, fmt.Errorf("read the steps: %w", err)
	}
	if err := json.Unmarshal(checks, &w.Checklist); err != nil {
		return b, fmt.Errorf("read the checklist: %w", err)
	}
	if err := json.Unmarshal(support, &b.guidance); err != nil {
		return b, fmt.Errorf("read the support: %w", err)
	}
	if t := b.guidance.thinking(labels, w.Status == statusGraded); t != nil {
		t.Understanding, t.Plan, t.Reflection = said.Understanding, said.Plan, said.Reflection
		w.Thinking = t
	}
	if note != nil && by != nil && at != nil {
		w.Returned = &Returned{Note: *note, HandInBy: *by, ReturnedAt: *at}
	}
	w.Ref, w.AssessmentID, w.Graph, w.Viva.Required, w.Viva.Alone = b.ref, b.assessment, b.graph, b.vivaRequired, b.spoken
	w.Timed = timedOf(minutes, started, ends, time.Now())
	if !b.allowLate && w.DueAt != nil {
		w.Timed = w.Timed.before(*w.DueAt, time.Now())
	}
	// A sitting begun before the due time has its own end, which is never later than that.
	w.Closed = (b.paper || !b.allowLate) && w.DueAt != nil && time.Now().After(*w.DueAt) && (started == nil || w.Returned != nil)
	w.Editable = b.refuses() == nil
	return b, nil
}

// refuses is why the learner can't change the work now; nil when they can.
func (b brief) refuses() error {
	if err := b.ended(); err != nil {
		return err
	}
	return b.outOfTime(time.Now())
}

// ended is why the work takes no more changes whatever its clock says; nil when it does.
func (b brief) ended() error {
	switch {
	case b.work.Status == statusGraded:
		return errMarked
	case b.withdrawn:
		return errWithdrawn
	case b.paper:
		return errPaper
	case b.reviewing && b.work.Returned == nil:
		return errReviewing
	case b.work.AttemptsUsed >= b.work.AttemptsMax:
		return errNoAttempts
	}
	return nil
}

// checklist is the learner's own list with done applied to it. The viva's step is there when the teacher asked for
// one, and is ticked by recording it, never by hand. Work that is spoken has no written solution to complete.
func (b brief) checklist(done map[string]bool, recorded bool) []Check {
	out := make([]Check, 0, len(b.work.Checklist)+1)
	seen := false
	for _, c := range b.work.Checklist {
		if b.spoken && c.Key == checkWork {
			continue
		}
		if v, ok := done[c.Key]; ok {
			c.Done = v
		}
		if c.Key == checkViva {
			seen, c.Done = true, recorded
		}
		out = append(out, c)
	}
	if b.vivaRequired && !seen {
		out = append(out, Check{Key: checkViva, Title: "Record viva", Sub: "Explain your approach in your own words.", Done: recorded})
	}
	return out
}

// touch records that the learner has a draft, so their list shows the work as started.
func (b brief) touch(ctx context.Context, q db) error {
	if b.assessment != nil && (b.work.Status == statusDue || b.work.Status == statusDraft) {
		if _, err := q.Exec(ctx, `INSERT INTO learner_work_drafts (assessment_id, student_id, saved_at) VALUES ($1, $2, now())
			ON CONFLICT (assessment_id, student_id) DO UPDATE SET saved_at = now()`, *b.assessment, b.learner); err != nil {
			return fmt.Errorf("note the draft: %w", err)
		}
	}
	return nil
}
