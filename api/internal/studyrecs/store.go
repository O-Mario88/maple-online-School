package studyrecs

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"slices"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/O-Mario88/maple-online-School/api/internal/inbox"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

var (
	errNotFound = errors.New("studyrecs: not found")
	errStale    = errors.New("studyrecs: edited since")
	errNobody   = errors.New("studyrecs: no eligible learner")
)

// inputError is a request a teacher can fix; its text is shown to them.
type inputError string

func (e inputError) Error() string { return string(e) }

const (
	maxLearners  = 200
	maxSteps     = 10
	maxEffort    = 600
	maxTextField = 2000
	noteKind     = "study"
	learnerLink  = "/learn/plan?tab=recs"
	parentSeen   = "seen"
	parentTried  = "tried"
)

var (
	purposes       = []string{"support", "consolidation", "challenge", "exam_practice", purposeDiagnostic}
	eventKinds     = []string{"opened", "resumed", "finished", "too_easy", "too_difficult", "already_know", "other_format", "no_data_or_device", "broken_link", "ask_teacher"}
	barrierKinds   = []string{"too_difficult", "other_format", "no_data_or_device", "broken_link", "ask_teacher"}
	tellTeacher    = []string{"ask_teacher", "broken_link", "no_data_or_device"}
	parentActions  = []string{"schedule", "tried", "other_format", "request_help", parentSeen}
	parentToldKind = []string{"other_format", "request_help"}
	states         = []string{"assigned", "started", "attempted", "blocked", "awaiting_marking", "reassessed", "retained", "removed"}
)

// resource is the exact thing to study: a library book's pages, a past-paper question, a video's minutes.
type resource struct {
	Kind         string `json:"kind"`
	ContentItem  string `json:"content_item,omitempty"`
	Ref          string `json:"ref,omitempty"`
	Title        string `json:"title,omitempty"`
	Pages        string `json:"pages,omitempty"`
	Question     string `json:"question,omitempty"`
	Section      string `json:"section,omitempty"`
	StartSeconds *int   `json:"start_seconds,omitempty"`
	EndSeconds   *int   `json:"end_seconds,omitempty"`
}

// Input is a recommendation as a teacher writes it.
type Input struct {
	// Who it is for is one of these: learners chosen one by one, a class of the teacher's, or a squad in one.
	Learners      []int64 `json:"learners"`
	ClassID       *int64  `json:"class_id"`
	SquadID       *int64  `json:"squad_id"`
	Exam          string  `json:"exam"`
	Subject       string  `json:"subject"`
	Skill         string  `json:"skill"`
	Misconception string  `json:"misconception"`
	Goal          string  `json:"goal"`
	Criterion     string  `json:"criterion"`
	Purpose       string  `json:"purpose"`
	Required      bool    `json:"required"`
	// CompetencyID is the learning outcome the study is for, and Check the work that will show whether it helped
	// ("assignment:12" or "activity:3"). Without a check, the next fresh marked work on the outcome shows it.
	CompetencyID *int64 `json:"competency_id"`
	Check        string `json:"check"`
	// Timed is a past paper to be sat once against the clock, its solutions closed until it is handed in and due.
	Timed bool `json:"timed"`
	// Answers is the piece of work the study follows ("attempt:12"), where it is set from one; else it is the latest
	// marked work on the outcome.
	Answers       string   `json:"-"`
	Resource      resource `json:"resource"`
	Steps         []string `json:"steps"`
	EffortMinutes int      `json:"effort_minutes"`
	DueOn         string   `json:"due_on"`
	ReviewOn      string   `json:"review_on"`
	Fallback      string   `json:"fallback"`
	ParentPrompt  string   `json:"parent_prompt"`
	// TellParents is whether the learners' parents are told it was set. They are unless the teacher says not to.
	TellParents *bool `json:"tell_parents"`
	// TeacherNote is the teacher's words to the learner, who reads them in their plan.
	TeacherNote string `json:"teacher_note"`
}

// above is whether work above the learner's class is meant.
func (in Input) above() bool { return in.Purpose == "challenge" || in.Purpose == "exam_practice" }

func (in Input) validate() error {
	for _, f := range []struct{ name, v string }{{"subject", in.Subject}, {"skill", in.Skill}, {"goal", in.Goal}, {"criterion", in.Criterion}} {
		if strings.TrimSpace(f.v) == "" {
			return inputError(fmt.Sprintf("Give the %s.", f.name))
		}
	}
	for _, v := range []string{in.Exam, in.Subject, in.Skill, in.Misconception, in.Goal, in.Criterion, in.Fallback, in.ParentPrompt, in.TeacherNote, in.Resource.Title} {
		if len(v) > maxTextField {
			return inputError("A field is too long.")
		}
	}
	if !slices.Contains(purposes, in.Purpose) {
		return inputError("Choose support, consolidation, challenge, exam practice or a diagnostic.")
	}
	if in.Purpose == purposeDiagnostic && in.Resource.Kind != kindExercise {
		return inputError("Only an exercise can show where a learner starts.")
	}
	if in.Timed && (in.Resource.Kind != kindPaper || in.Resource.Question != "" || in.Resource.Section != "") {
		return inputError("Only a whole past paper can be set to be timed.")
	}
	if err := in.Resource.checkRef(); err != nil {
		return err
	}
	if in.EffortMinutes < 1 || in.EffortMinutes > maxEffort {
		return inputError("Give the time it takes, from 1 to 600 minutes.")
	}
	if in.audiences() != 1 {
		return inputError("Choose a class, a squad or the learners it is for.")
	}
	if len(in.Learners) > maxLearners {
		return inputError("Choose from 1 to 200 learners.")
	}
	if len(in.Steps) > maxSteps {
		return inputError("Use at most 10 steps.")
	}
	for _, d := range []string{in.DueOn, in.ReviewOn} {
		if d != "" {
			if _, err := time.Parse(time.DateOnly, d); err != nil {
				return inputError("Dates are YYYY-MM-DD.")
			}
		}
	}
	return nil
}

func (r resource) segment() ([]byte, error) {
	seg := map[string]any{}
	if r.Pages != "" {
		seg["pages"] = r.Pages
	}
	if r.Question != "" {
		seg["question"] = r.Question
	}
	if r.Section != "" {
		seg["section"] = r.Section
	}
	if r.StartSeconds != nil {
		seg["start_seconds"] = *r.StartSeconds
	}
	if r.EndSeconds != nil {
		seg["end_seconds"] = *r.EndSeconds
	}
	return json.Marshal(seg)
}

func dateOrNil(s string) any {
	if s == "" {
		return nil
	}
	return s
}

// Store keeps study recommendations in Postgres.
type Store struct{ pool *pgxpool.Pool }

// recipient is one learner a teacher chose, and whether they may receive it.
type recipient struct {
	Learner  int64  `json:"learner"`
	Name     string `json:"name"`
	Workload int    `json:"workload_minutes"`
	Reason   string `json:"reason,omitempty"`
	// Before is the learner's level on the outcome, and Answers the title of the work that gave it.
	Before   string `json:"before,omitempty"`
	Answers  string `json:"answers,omitempty"`
	evidence *int64
	class    int64
	school   int64
}

// notInYourClasses is all a teacher is told about an account that is not a learner in a class of theirs, whether it is
// another school's learner, a parent, a member of staff or nobody at all (audit of 24 Dec 2026, F-16).
const notInYourClasses = "Not a learner in your classes."

// eligibility splits the chosen learners into those the teacher may send this to and those they may not, with why.
// An account outside the teacher's classes is listed by the id the teacher sent and nothing else.
func eligibility(ctx context.Context, db dbgen.DBTX, teacher int64, in Input) (ok, excluded []recipient, err error) {
	rows, err := db.Query(ctx, `
		SELECT u.id, u.full_name, (u.role = 'student' AND u.is_active),
		       COALESCE(t.class_id, 0), COALESCE(t.school_id, 0),
		       EXISTS (SELECT 1 FROM study_recommendation_recipients rr
		               JOIN study_recommendations r ON r.id = rr.recommendation_id
		               WHERE rr.learner_id = u.id AND r.author_id = $1 AND r.status = 'active' AND rr.state NOT IN ('removed', 'reassessed', 'retained')
		                 AND NOT (r.purpose = 'diagnostic' AND rr.state = 'attempted')
		                 AND r.resource_kind = $3 AND COALESCE(r.content_item_id::text, '') = $4 AND r.resource_ref = $5),
		       `+requiredMinutes+`
		FROM accounts_user u
		-- Only accounts enrolled in a class of this teacher's are read at all: of anyone else the teacher is told
		-- nothing, so an id cannot be turned into a name, a role or a workload.
		JOIN LATERAL (
		    SELECT c.id AS class_id, c.institution_id AS school_id FROM classes_classenrollment e
		    JOIN classes_class c ON c.id = e.enrolled_class_id
		    WHERE e.student_id = u.id AND e.status = 'active' AND c.teacher_id = $1
		    ORDER BY c.id LIMIT 1) t ON true
		WHERE u.id = ANY($2)
		ORDER BY u.id`, teacher, in.Learners, in.Resource.Kind, in.Resource.ContentItem, in.Resource.Ref)
	if err != nil {
		return nil, nil, fmt.Errorf("eligibility: %w", err)
	}
	defer rows.Close()
	seen := map[int64]bool{}
	for rows.Next() {
		var r recipient
		var active, already bool
		if err := rows.Scan(&r.Learner, &r.Name, &active, &r.class, &r.school, &already, &r.Workload); err != nil {
			return nil, nil, fmt.Errorf("eligibility row: %w", err)
		}
		seen[r.Learner] = true
		switch {
		case !active:
			r.Reason = "Not an active learner."
		case already:
			r.Reason = "You already set this for this learner."
		}
		if r.Reason != "" {
			excluded = append(excluded, r)
		} else {
			ok = append(ok, r)
		}
	}
	if err := rows.Err(); err != nil {
		return nil, nil, fmt.Errorf("eligibility rows: %w", err)
	}
	for _, id := range in.Learners {
		if !seen[id] {
			seen[id] = true
			excluded = append(excluded, recipient{Learner: id, Reason: notInYourClasses})
		}
	}
	return ok, excluded, nil
}

// Preview is who would receive the recommendation, who wouldn't and why, and each learner's required workload.
func (s *Store) Preview(ctx context.Context, teacher int64, in Input) (map[string]any, error) {
	if err := in.validate(); err != nil {
		return nil, err
	}
	in, err := in.withLearners(ctx, s.pool, teacher)
	if err != nil {
		return nil, err
	}
	p, err := prepare(ctx, s.pool, teacher, in)
	if err != nil {
		return nil, err
	}
	return map[string]any{"resource_title": p.title, "check_title": p.check, "eligible": nonNil(p.ok), "excluded": nonNil(p.excluded)}, nil
}

func nonNil[T any](v []T) []T {
	if v == nil {
		return []T{}
	}
	return v
}

// snapshot keeps the recommendation's current version as it stands.
func snapshot(ctx context.Context, db dbgen.DBTX, id, by int64) error {
	_, err := db.Exec(ctx, `
		INSERT INTO study_recommendation_versions (recommendation_id, version, snapshot, changed_by)
		SELECT id, version, to_jsonb(r) - 'idempotency_key', $2 FROM study_recommendations r WHERE id = $1`, id, by)
	if err != nil {
		return fmt.Errorf("version: %w", err)
	}
	return nil
}

// published is a recommendation as its publish answers.
type published struct {
	ID         int64       `json:"id"`
	Version    int         `json:"version"`
	Recipients int         `json:"recipients"`
	Excluded   []recipient `json:"excluded"`
}

func (s *Store) existing(ctx context.Context, db dbgen.DBTX, teacher int64, key string) (published, bool, error) {
	var p published
	err := db.QueryRow(ctx, `SELECT r.id, r.version, (SELECT count(*) FROM study_recommendation_recipients WHERE recommendation_id = r.id)::int
		FROM study_recommendations r WHERE r.author_id = $1 AND r.idempotency_key = $2`, teacher, key).Scan(&p.ID, &p.Version, &p.Recipients)
	if errors.Is(err, pgx.ErrNoRows) {
		return published{}, false, nil
	}
	if err != nil {
		return published{}, false, fmt.Errorf("existing: %w", err)
	}
	p.Excluded = []recipient{}
	return p, true, nil
}

// Publish sends the recommendation to every eligible learner at once: their plan, their library for a book,
// and one notification each. A retry with the same key is the same recommendation.
func (s *Store) Publish(ctx context.Context, teacher int64, teacherName, key string, in Input) (published, error) {
	if err := in.validate(); err != nil {
		return published{}, err
	}
	if p, ok, err := s.existing(ctx, s.pool, teacher, key); err != nil || ok {
		return p, err
	}
	var out published
	err := pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		in, err := in.withLearners(ctx, tx, teacher)
		if err != nil {
			return err
		}
		out, err = publishIn(ctx, tx, teacher, teacherName, key, setting{notify: true, family: true}, in)
		return err
	})
	if errors.Is(err, errRetried) {
		p, _, err := s.existing(ctx, s.pool, teacher, key)
		return p, err
	}
	return out, err
}

// setting is how study is set: the follow-up plan it belongs to, or nil, whether each learner is told, whether their
// parents are told here (a plan and a support action tell them in their own words), and whether it stays off their My
// Plan, on the page of the work it follows.
type setting struct {
	plan                   any
	notify, family, hidden bool
	page                   string
}

// publishIn sets the recommendation inside a transaction: the row, its first version, and each learner's copy.
func publishIn(ctx context.Context, tx pgx.Tx, teacher int64, teacherName, key string, how setting, in Input) (published, error) {
	var out published
	p, err := prepare(ctx, tx, teacher, in)
	if err != nil {
		return out, err
	}
	if len(p.ok) == 0 {
		out.Excluded = p.excluded
		return out, errNobody
	}
	seg, err := in.Resource.segment()
	if err != nil {
		return out, fmt.Errorf("segment: %w", err)
	}
	steps, err := json.Marshal(nonNil(in.Steps))
	if err != nil {
		return out, fmt.Errorf("steps: %w", err)
	}
	var item any
	if in.Resource.ContentItem != "" {
		item = in.Resource.ContentItem
	}
	err = tx.QueryRow(ctx, `
		INSERT INTO study_recommendations (author_id, school_id, idempotency_key, exam, subject, skill, misconception, goal,
		    criterion, purpose, required, resource_kind, content_item_id, resource_ref, resource_title, segment, steps,
		    effort_minutes, due_on, review_on, fallback, parent_prompt, teacher_note, follow_up_plan_id,
		    competency_id, check_task, check_title, class_id, squad_id, timed, in_plan)
		VALUES ($1, NULLIF($2, 0), $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13::uuid, $14, $15, $16, $17, $18, $19::date, $20::date, $21, $22, $23, $24, $25, $26, $27, $28, $29, $30, $31)
		ON CONFLICT (author_id, idempotency_key) DO NOTHING
		RETURNING id`,
		teacher, p.ok[0].school, key, in.Exam, in.Subject, in.Skill, in.Misconception, in.Goal, in.Criterion, in.Purpose,
		in.Required, in.Resource.Kind, item, in.Resource.Ref, p.title, seg, steps, in.EffortMinutes, dateOrNil(in.DueOn),
		dateOrNil(in.ReviewOn), in.Fallback, in.ParentPrompt, in.TeacherNote, how.plan,
		in.CompetencyID, in.Check, p.check, in.ClassID, in.SquadID, in.Timed, !how.hidden).Scan(&out.ID)
	if errors.Is(err, pgx.ErrNoRows) {
		return out, errRetried
	}
	if err != nil {
		return out, fmt.Errorf("recommendation: %w", err)
	}
	out.Version, out.Recipients, out.Excluded = 1, len(p.ok), nonNil(p.excluded)
	if err := snapshot(ctx, tx, out.ID, teacher); err != nil {
		return out, err
	}
	return out, deliver(ctx, tx, teacher, teacherName, out.ID, p.title, in, p.ok, how)
}

var errRetried = errors.New("studyrecs: published by a concurrent retry")

// deliver adds each learner as a recipient, puts a book in their library under this teacher's name, and tells them.
func deliver(ctx context.Context, tx pgx.Tx, teacher int64, teacherName string, id int64, title string, in Input, to []recipient, how setting) error {
	q := dbgen.New(tx)
	kind := "Suggested"
	if in.Required {
		kind = "Required"
	}
	where, link := "in your plan", learnerLink
	if how.hidden {
		where, link = "with the work it follows", how.page
	}
	for _, r := range to {
		if _, err := tx.Exec(ctx, `INSERT INTO study_recommendation_recipients (recommendation_id, learner_id, evidence_id, before_level)
			VALUES ($1, $2, $3, $4)`, id, r.Learner, r.evidence, r.Before); err != nil {
			return fmt.Errorf("recipient: %w", err)
		}
		if in.Resource.ContentItem != "" {
			var item pgtype.UUID
			if err := item.Scan(in.Resource.ContentItem); err != nil {
				return inputError("Choose the library item.")
			}
			note := "Study for " + in.Skill
			assignment, err := q.AssignStudyItem(ctx, dbgen.AssignStudyItemParams{
				Note: note, Teacher: pgtype.Int8{Int64: teacher, Valid: true}, ItemID: item, Student: r.Learner,
				ClassID: pgtype.Int8{Int64: r.class, Valid: true},
			})
			if err != nil {
				return fmt.Errorf("library: %w", err)
			}
			if err := q.RecordStudyAttribution(ctx, dbgen.RecordStudyAttributionParams{
				AssignmentID: assignment, Teacher: teacher, ClassID: pgtype.Int8{Int64: r.class, Valid: true}, Note: note,
			}); err != nil {
				return fmt.Errorf("attribution: %w", err)
			}
		}
		if !how.notify {
			continue
		}
		if err := inbox.Notify(ctx, q, r.Learner, inbox.Note{
			Kind: noteKind, Title: kind + " study: " + unended(in.Skill), Link: link,
			Body: fmt.Sprintf("%s set you %s for %s, about %d minutes. It's %s.", teacherName, title, unended(in.Skill), in.EffortMinutes, where),
		}); err != nil {
			return err
		}
	}
	if how.family && (in.TellParents == nil || *in.TellParents) {
		return tellFamilies(ctx, q, teacherName, title, in, to)
	}
	return nil
}

// Patch is an edit the author makes to the version they last saw.
type Patch struct {
	Version       int      `json:"version"`
	Status        string   `json:"status"`
	EffortMinutes *int     `json:"effort_minutes"`
	DueOn         *string  `json:"due_on"`
	ReviewOn      *string  `json:"review_on"`
	TeacherNote   *string  `json:"teacher_note"`
	ParentPrompt  *string  `json:"parent_prompt"`
	Fallback      *string  `json:"fallback"`
	Required      *bool    `json:"required"`
	Steps         []string `json:"steps"`
}

// Edit applies the author's change as a new version; withdrawing takes it out of every learner's plan.
func (s *Store) Edit(ctx context.Context, teacher, id int64, p Patch) (int, error) {
	if p.Status != "" && p.Status != "withdrawn" {
		return 0, inputError("A recommendation can only be withdrawn.")
	}
	if p.EffortMinutes != nil && (*p.EffortMinutes < 1 || *p.EffortMinutes > maxEffort) {
		return 0, inputError("Give the time it takes, from 1 to 600 minutes.")
	}
	for _, d := range []*string{p.DueOn, p.ReviewOn} {
		if d != nil && *d != "" {
			if _, err := time.Parse(time.DateOnly, *d); err != nil {
				return 0, inputError("Dates are YYYY-MM-DD.")
			}
		}
	}
	var version int
	err := pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		var current int
		var status string
		err := tx.QueryRow(ctx, `SELECT version, status FROM study_recommendations WHERE id = $1 AND author_id = $2 FOR UPDATE`, id, teacher).Scan(&current, &status)
		if errors.Is(err, pgx.ErrNoRows) {
			return errNotFound
		}
		if err != nil {
			return fmt.Errorf("load: %w", err)
		}
		if current != p.Version || status != "active" {
			return errStale
		}
		var steps []byte
		if p.Steps != nil {
			if len(p.Steps) > maxSteps {
				return inputError("Use at most 10 steps.")
			}
			if steps, err = json.Marshal(p.Steps); err != nil {
				return fmt.Errorf("steps: %w", err)
			}
		}
		newStatus := status
		if p.Status != "" {
			newStatus = p.Status
		}
		err = tx.QueryRow(ctx, `
			UPDATE study_recommendations SET version = version + 1, updated_at = now(), status = $3, closed_told_at = NULL,
			    effort_minutes = COALESCE($4, effort_minutes),
			    due_on = CASE WHEN $5::text IS NULL THEN due_on ELSE NULLIF($5, '')::date END,
			    review_on = CASE WHEN $6::text IS NULL THEN review_on ELSE NULLIF($6, '')::date END,
			    teacher_note = COALESCE($7, teacher_note), parent_prompt = COALESCE($8, parent_prompt),
			    fallback = COALESCE($9, fallback), required = COALESCE($10, required), steps = COALESCE($11, steps)
			WHERE id = $1 AND author_id = $2 RETURNING version`,
			id, teacher, newStatus, p.EffortMinutes, p.DueOn, p.ReviewOn, p.TeacherNote, p.ParentPrompt, p.Fallback, p.Required, steps).Scan(&version)
		if err != nil {
			return fmt.Errorf("edit: %w", err)
		}
		if newStatus == "withdrawn" {
			if err := takeBack(ctx, tx, id); err != nil {
				return err
			}
		} else if p.answersBarrier() {
			if err := unblock(ctx, tx, id); err != nil {
				return err
			}
		}
		return snapshot(ctx, tx, id, teacher)
	})
	return version, err
}

// answersBarrier is whether the change can help a learner something stood in the way of: other steps, another way to do
// it, or a word from the teacher. Another day or a shorter time is no answer to having no data.
func (p Patch) answersBarrier() bool {
	return p.Steps != nil || p.Fallback != nil || p.TeacherNote != nil
}

// unblock lets the learners who were waiting for the teacher's answer go on from where they were, and tells them. What
// stood in the way stays among the recommendation's events.
func unblock(ctx context.Context, tx pgx.Tx, id int64) error {
	rows, err := tx.Query(ctx, `
		UPDATE study_recommendation_recipients rr SET blocked_reason = '', updated_at = now(),
		    state = CASE WHEN EXISTS (SELECT 1 FROM study_recommendation_events e WHERE e.recommendation_id = rr.recommendation_id
		                               AND e.learner_id = rr.learner_id AND e.kind IN ('opened', 'resumed')) THEN 'started' ELSE 'assigned' END
		FROM study_recommendations r JOIN accounts_user u ON u.id = r.author_id
		WHERE rr.recommendation_id = $1 AND r.id = rr.recommendation_id AND rr.state = 'blocked'
		RETURNING rr.learner_id, r.skill, u.full_name`, id)
	if err != nil {
		return fmt.Errorf("answer the barrier: %w", err)
	}
	type waiting struct {
		Learner        int64
		Skill, Teacher string
	}
	told, err := pgx.CollectRows(rows, pgx.RowToStructByPos[waiting])
	if err != nil {
		return fmt.Errorf("answer the barrier: %w", err)
	}
	q := dbgen.New(tx)
	for _, l := range told {
		if err := inbox.Notify(ctx, q, l.Learner, inbox.Note{Kind: noteKind, Title: "Your teacher answered about your study", Link: learnerLink,
			Body: fmt.Sprintf("%s has changed your study on %s so you can go on. It's in your plan.", l.Teacher, unended(l.Skill))}); err != nil {
			return fmt.Errorf("tell the learner of the answer: %w", err)
		}
	}
	return nil
}

// Mine is the teacher's own recommendations, newest first, with how far their learners have got.
func (s *Store) Mine(ctx context.Context, teacher int64) ([]map[string]any, error) {
	rows, err := s.pool.Query(ctx, `
		SELECT r.id, r.version, r.status, r.subject, r.skill, r.resource_title, r.required, r.effort_minutes,
		       COALESCE(to_char(r.due_on, 'YYYY-MM-DD'), ''), COALESCE(to_char(r.review_on, 'YYYY-MM-DD'), ''),
		       (SELECT count(*) FROM study_recommendation_recipients rr WHERE rr.recommendation_id = r.id AND rr.state <> 'removed')::int
		FROM study_recommendations r WHERE r.author_id = $1 ORDER BY r.id DESC LIMIT 200`, teacher)
	if err != nil {
		return nil, fmt.Errorf("mine: %w", err)
	}
	defer rows.Close()
	out := []map[string]any{}
	for rows.Next() {
		var id int64
		var version, effort, recipients int
		var status, subject, skill, title, due, review string
		var required bool
		if err := rows.Scan(&id, &version, &status, &subject, &skill, &title, &required, &effort, &due, &review, &recipients); err != nil {
			return nil, fmt.Errorf("mine row: %w", err)
		}
		out = append(out, map[string]any{"id": id, "version": version, "status": status, "subject": subject, "skill": skill,
			"resource_title": title, "required": required, "effort_minutes": effort, "due_on": due, "review_on": review, "recipients": recipients})
	}
	return out, rows.Err()
}

// Outcomes is how the recommendation's learners stand, each count apart, and the barriers they raised.
func (s *Store) Outcomes(ctx context.Context, teacher, id int64) (map[string]any, error) {
	var skill string
	if err := s.pool.QueryRow(ctx, `SELECT skill FROM study_recommendations WHERE id = $1 AND author_id = $2`, id, teacher).Scan(&skill); err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, errNotFound
		}
		return nil, fmt.Errorf("outcomes: %w", err)
	}
	counts := map[string]int{}
	for _, st := range states {
		counts[st] = 0
	}
	rows, err := s.pool.Query(ctx, `SELECT state, count(*)::int FROM study_recommendation_recipients WHERE recommendation_id = $1 GROUP BY state`, id)
	if err != nil {
		return nil, fmt.Errorf("counts: %w", err)
	}
	for rows.Next() {
		var st string
		var n int
		if err := rows.Scan(&st, &n); err != nil {
			rows.Close()
			return nil, fmt.Errorf("count row: %w", err)
		}
		counts[st] = n
	}
	rows.Close()
	barriers, err := s.listed(ctx, `
		SELECT e.learner_id, u.full_name, e.kind, COALESCE(e.detail->>'note', ''), to_char(e.created_at, 'YYYY-MM-DD"T"HH24:MI:SSOF')
		FROM study_recommendation_events e JOIN accounts_user u ON u.id = e.learner_id
		WHERE e.recommendation_id = $1 AND e.kind = ANY($2) ORDER BY e.id`, id, barrierKinds)
	if err != nil {
		return nil, err
	}
	support, err := s.listed(ctx, `
		SELECT a.learner_id, u.full_name, a.action, a.note, to_char(a.created_at, 'YYYY-MM-DD"T"HH24:MI:SSOF')
		FROM study_support_actions a JOIN accounts_user u ON u.id = a.learner_id
		WHERE a.recommendation_id = $1 ORDER BY a.id`, id, nil)
	if err != nil {
		return nil, err
	}
	learners, err := s.standings(ctx, id)
	if err != nil {
		return nil, err
	}
	byOutcome, err := s.readByOutcome(ctx, id)
	if err != nil {
		return nil, err
	}
	return map[string]any{"id": id, "skill": skill, "exercise_outcomes": byOutcome, "counts": counts, "barriers": barriers, "parent_support": support, "learners": learners}, nil
}

// listed is rows of (learner, name, kind, note, at).
func (s *Store) listed(ctx context.Context, query string, id int64, kinds []string) ([]map[string]any, error) {
	args := []any{id}
	if kinds != nil {
		args = append(args, kinds)
	}
	rows, err := s.pool.Query(ctx, query, args...)
	if err != nil {
		return nil, fmt.Errorf("list: %w", err)
	}
	defer rows.Close()
	out := []map[string]any{}
	for rows.Next() {
		var learner int64
		var name, kind, note, at string
		if err := rows.Scan(&learner, &name, &kind, &note, &at); err != nil {
			return nil, fmt.Errorf("list row: %w", err)
		}
		out = append(out, map[string]any{"learner": learner, "name": name, "kind": kind, "note": note, "at": at})
	}
	return out, rows.Err()
}
