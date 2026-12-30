package activities

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"slices"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

// PurposeTransfer is a follow-up that asks whether the learner can use what the first work assessed in a new
// setting, on their own.
const PurposeTransfer = "transfer"

const day = 24 * time.Hour

// Maple's window for a follow-up, counted from when the first work was handed in. It opens on day 14 unless the
// teacher says otherwise, never before day 7 (sooner it measures memory of the first task) or after day 60, and stays
// open for a week unless the teacher says otherwise, between a day and two weeks.
const (
	followUpGap    = 14 * day
	followUpMinGap = 7 * day
	followUpMaxGap = 60 * day
	// A retention check asks whether the skill has lasted, so it may come later.
	retentionMaxGap   = 180 * day
	followUpWindow    = 7 * day
	followUpMinWindow = day
	followUpMaxWindow = 14 * day

	maxCancelReason = 500
)

// What a follow-up's status reads as. scheduled, completed, completed_late and cancelled are stored; open and missed
// are a scheduled follow-up inside and after its window.
const (
	followUpScheduled = "scheduled"
	followUpOpen      = "open"
	followUpMissed    = "missed"
	followUpAssessed  = "assessed"
)

// errHeld is a learner opening work they are in the middle of a follow-up of.
var errHeld = errors.New("held during a follow-up")

// uniqueViolation is PostgreSQL's code for a row that breaks a unique index.
const uniqueViolation = "23505"

// FollowUpInput is the follow-up a teacher schedules for a piece of assessed work.
type FollowUpInput struct {
	// ActivityID is the follow-up task: a different activity, written to follow other work.
	ActivityID int64      `json:"activity_id"`
	Purpose    string     `json:"purpose"`
	OpensAt    *time.Time `json:"opens_at"`
	DueAt      *time.Time `json:"due_at"`
}

// FollowUpRef names an activity in a follow-up.
type FollowUpRef struct {
	ID    int64  `json:"id"`
	Title string `json:"title"`
	Kind  string `json:"kind"`
}

// FollowUp is a follow-up as its learner reads it, once it has opened.
type FollowUp struct {
	ID      int64  `json:"id"`
	Purpose string `json:"purpose"`
	// Activity is the task to do, and Source the activity whose work it follows.
	Activity FollowUpRef `json:"activity"`
	Source   FollowUpRef `json:"source"`
	OpensAt  time.Time   `json:"opens_at"`
	DueAt    time.Time   `json:"due_at"`
	// Status is scheduled (not yet open), open, completed, completed_late, missed or cancelled.
	Status      string     `json:"status"`
	CompletedAt *time.Time `json:"completed_at"`
	// Result is how the task was assessed, apart from the first work; null until it is.
	Result *FollowUpResult `json:"result"`
}

// FollowUpResult is a follow-up's own line in a report: the level on each outcome both pieces of work assessed,
// beside the level the first work was given.
type FollowUpResult struct {
	AssessedAt time.Time         `json:"assessed_at"`
	Outcomes   []FollowUpOutcome `json:"outcomes"`
}

// FollowUpOutcome is one outcome in a follow-up's result.
type FollowUpOutcome struct {
	CompetencyID int64  `json:"competency_id"`
	Description  string `json:"description"`
	Level        string `json:"level"`
	FirstLevel   string `json:"first_level"`
}

// StaffFollowUp is a follow-up as the teachers who may assess its first work read it.
type StaffFollowUp struct {
	FollowUp
	SourceAttemptID int64 `json:"source_attempt_id"`
	// AttemptID is the learner's work on the task once they start it.
	AttemptID    *int64     `json:"attempt_id"`
	CancelledAt  *time.Time `json:"cancelled_at"`
	CancelReason string     `json:"cancel_reason"`
	// Planned is true where a teacher's follow-up plan set it: the plan lists it among its items.
	Planned bool `json:"planned"`
	// Comparison sets the task's marks beside the first work's once the task is assessed; null until then and
	// where either assessment gave no marks.
	Comparison *FollowUpComparison `json:"comparison"`
	// Decision is what the teacher decided from the comparison: confirm_proficiency, schedule_retention,
	// continue_intervention, assign_advanced, individual_support or request_evidence; empty until they decide.
	Decision  string     `json:"decision"`
	DecidedAt *time.Time `json:"decided_at"`
}

// FollowUpComparison is a follow-up task read beside the work it follows: each side's marks as the assessment that
// stands gave them, with the support the work was done with, and each criterion both rubrics name. The two are only
// like for like where the support was alike, so the support is always said.
type FollowUpComparison struct {
	First    ComparedWork        `json:"first"`
	FollowUp ComparedWork        `json:"follow_up"`
	Criteria []ComparedCriterion `json:"criteria"`
}

// ComparedWork is one side of a comparison: for group work, only what the learner showed alone. Support is guided,
// independent, exam or unknown, or group for the first work of a group project.
type ComparedWork struct {
	Marks   int32  `json:"marks"`
	Max     int32  `json:"max"`
	Percent int32  `json:"percent"`
	Support string `json:"support"`
}

// ComparedCriterion is a criterion of the same name in both rubrics, each side as a percentage of its marks.
type ComparedCriterion struct {
	Name            string `json:"name"`
	FirstPercent    int32  `json:"first_percent"`
	FollowUpPercent int32  `json:"follow_up_percent"`
}

// Decisions are what a teacher may decide once a follow-up task is assessed.
var Decisions = []string{"confirm_proficiency", "schedule_retention", "continue_intervention", "assign_advanced", "individual_support", "request_evidence"}

// comparedWork totals one side. It is no comparison where a criterion that carries marks was given none, or where
// the rubric carries no marks at all.
func comparedWork(rows []dbgen.FollowUpMarksRow) (ComparedWork, bool) {
	var out ComparedWork
	for _, r := range rows {
		if r.MaxMarks <= 0 {
			continue
		}
		if r.Marks < 0 {
			return out, false
		}
		out.Marks, out.Max, out.Support = out.Marks+r.Marks, out.Max+r.MaxMarks, r.Support
	}
	if out.Max <= 0 {
		return out, false
	}
	out.Percent = *percentOf(out.Marks, out.Max)
	return out, true
}

// followUpComparison sets the task's marks beside the first work's: nil unless both assessments gave marks.
func followUpComparison(first, task []dbgen.FollowUpMarksRow) *FollowUpComparison {
	before, ok := comparedWork(first)
	if !ok {
		return nil
	}
	after, ok := comparedWork(task)
	if !ok {
		return nil
	}
	out := &FollowUpComparison{First: before, FollowUp: after, Criteria: []ComparedCriterion{}}
	for _, f := range first {
		at := slices.IndexFunc(task, func(t dbgen.FollowUpMarksRow) bool {
			return strings.EqualFold(strings.TrimSpace(t.Name), strings.TrimSpace(f.Name))
		})
		if at < 0 || f.MaxMarks <= 0 || task[at].MaxMarks <= 0 {
			continue
		}
		out.Criteria = append(out.Criteria, ComparedCriterion{Name: f.Name,
			FirstPercent: *percentOf(f.Marks, f.MaxMarks), FollowUpPercent: *percentOf(task[at].Marks, task[at].MaxMarks)})
	}
	return out
}

// CheckFollowUp cleans a follow-up and settles its window. handedIn is when the first work was handed in.
func CheckFollowUp(in FollowUpInput, handedIn, now time.Time) (FollowUpInput, error) {
	return checkFollowUp(in, handedIn, now, followUpMinGap)
}

// checkFollowUp is CheckFollowUp with the soonest the task may open after the first hand-in. A follow-up scheduled
// on its own waits a week; one inside a teacher's plan follows the plan's study, so it may come sooner.
func checkFollowUp(in FollowUpInput, handedIn, now time.Time, minGap time.Duration) (FollowUpInput, error) {
	if in.Purpose = strings.TrimSpace(in.Purpose); in.Purpose == "" {
		in.Purpose = PurposeTransfer
	}
	switch {
	case in.ActivityID <= 0:
		return in, bad("Choose the follow-up task.")
	case !slices.Contains(followUpPurposes, in.Purpose):
		return in, bad("Choose what the follow-up is for: independent reassessment, knowledge transfer or a retention check.")
	}
	opens := handedIn.Add(followUpGap)
	if opens.Before(now) {
		opens = now
	}
	if in.OpensAt != nil {
		opens = *in.OpensAt
	}
	due := opens.Add(followUpWindow)
	if in.DueAt != nil {
		due = *in.DueAt
	}
	switch gap, window := opens.Sub(handedIn), due.Sub(opens); {
	case gap < minGap && minGap < followUpMinGap:
		return in, bad("The reassessment comes at least a day after the work was handed in.")
	case gap < minGap:
		return in, bad("A follow-up opens at least %d days after the work was handed in.", int(minGap/day))
	case gap > longestGap(in.Purpose):
		return in, bad("A follow-up opens within %d days of the work being handed in.", int(longestGap(in.Purpose)/day))
	case window < followUpMinWindow || window > followUpMaxWindow:
		return in, bad("A follow-up stays open for between 1 and %d days.", int(followUpMaxWindow/day))
	case !due.After(now):
		return in, bad("That window has already closed.")
	}
	in.OpensAt, in.DueAt = &opens, &due
	return in, nil
}

// longestGap is how long after the work was handed in a follow-up of the purpose may open.
func longestGap(purpose string) time.Duration {
	if purpose == PurposeRetention {
		return retentionMaxGap
	}
	return followUpMaxGap
}

// checkCancelReason needs words for why a follow-up is cancelled.
func checkCancelReason(reason string) (string, error) {
	reason = strings.TrimSpace(reason)
	switch {
	case reason == "":
		return "", bad("Say why the follow-up is cancelled.")
	case len(reason) > maxCancelReason:
		return "", bad("Keep the reason under %d characters.", maxCancelReason)
	}
	return reason, nil
}

// followUpStatus reads a stored status with the window: a scheduled follow-up is open inside it and missed after it.
func followUpStatus(stored string, opened, pastDue bool) string {
	switch {
	case stored != followUpScheduled:
		return stored
	case pastDue:
		return followUpMissed
	case opened:
		return followUpOpen
	}
	return followUpScheduled
}

var levelNames = map[int32]string{1: "further_practice", 2: "developing", 3: "demonstrating"}

// loadFollowUps reads the follow-ups the filter picks, each with its result once its task is assessed.
func loadFollowUps(ctx context.Context, q *dbgen.Queries, filter dbgen.FollowUpsParams) ([]StaffFollowUp, error) {
	rows, err := q.FollowUps(ctx, filter)
	if err != nil {
		return nil, fmt.Errorf("follow-ups: %w", err)
	}
	var assessed []int64
	for _, r := range rows {
		if r.WorkStatus == followUpAssessed {
			assessed = append(assessed, r.WorkID, r.SourceAttemptID)
		}
	}
	levels := map[int64][]dbgen.FollowUpLevelsRow{}
	marks := map[int64][]dbgen.FollowUpMarksRow{}
	if len(assessed) > 0 {
		found, err := q.FollowUpLevels(ctx, assessed)
		if err != nil {
			return nil, fmt.Errorf("follow-up levels: %w", err)
		}
		for _, l := range found {
			levels[l.AttemptID] = append(levels[l.AttemptID], l)
		}
		given, err := q.FollowUpMarks(ctx, assessed)
		if err != nil {
			return nil, fmt.Errorf("follow-up marks: %w", err)
		}
		for _, m := range given {
			marks[m.AttemptID] = append(marks[m.AttemptID], m)
		}
	}
	out := make([]StaffFollowUp, 0, len(rows))
	for _, r := range rows {
		f := StaffFollowUp{SourceAttemptID: r.SourceAttemptID, CancelledAt: timePtr(r.CancelledAt), CancelReason: r.CancelReason, Planned: r.Planned,
			Decision: r.Decision, DecidedAt: timePtr(r.DecidedAt),
			FollowUp: FollowUp{ID: r.ID, Purpose: r.Purpose, Activity: FollowUpRef{ID: r.TaskID, Title: r.TaskTitle, Kind: r.TaskKind},
				Source: FollowUpRef{ID: r.SourceID, Title: r.SourceTitle, Kind: r.SourceKind}, OpensAt: r.OpensAt.Time, DueAt: r.DueAt.Time,
				Status: followUpStatus(r.Status, r.Opened, r.PastDue), CompletedAt: timePtr(r.CompletedAt)}}
		if r.WorkID != 0 {
			f.AttemptID = &r.WorkID
		}
		if r.WorkStatus == followUpAssessed {
			f.Result = followUpResult(levels[r.WorkID], levels[r.SourceAttemptID])
			f.Comparison = followUpComparison(marks[r.SourceAttemptID], marks[r.WorkID])
		}
		out = append(out, f)
	}
	return out, nil
}

// followUpResult sets the task's level on each outcome beside the first work's, for the outcomes both assessed.
func followUpResult(task, first []dbgen.FollowUpLevelsRow) *FollowUpResult {
	if len(task) == 0 {
		return nil
	}
	out := &FollowUpResult{AssessedAt: task[0].AssessedAt.Time, Outcomes: []FollowUpOutcome{}}
	for _, l := range task {
		at := slices.IndexFunc(first, func(f dbgen.FollowUpLevelsRow) bool { return f.CompetencyID == l.CompetencyID })
		if at < 0 {
			continue
		}
		out.Outcomes = append(out.Outcomes, FollowUpOutcome{CompetencyID: l.CompetencyID, Description: l.Description,
			Level: levelNames[l.Level], FirstLevel: levelNames[first[at].Level]})
	}
	return out
}

func int8Of(v int64) pgtype.Int8 { return pgtype.Int8{Int64: v, Valid: true} }

// scheduleFollowUp gives a piece of assessed work its follow-up. Whoever may assess the work may schedule it. Go
// checks the work is assessed, the task is a published follow-up task of the same class and subject that assesses an
// outcome the work was assessed on, the learner has not met it, it is done without prompts, and the window.
func (s *store) scheduleFollowUp(ctx context.Context, user identity.User, attempt int64, in FollowUpInput) (StaffAttempt, error) {
	schools, err := teachingSchools(ctx, dbgen.New(s.pool), user.ID)
	if err != nil {
		return StaffAttempt{}, err
	}
	var out StaffAttempt
	err = pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		q := dbgen.New(tx)
		if _, err := staffAttempt(ctx, q, attempt, schools, user.ID); err != nil {
			return err
		}
		src, err := q.FollowUpSource(ctx, attempt)
		if err != nil {
			return fmt.Errorf("follow-up source: %w", err)
		}
		if _, err := placeFollowUp(ctx, q, user, schools, src, in, followUpMinGap); err != nil {
			return err
		}
		out, err = staffAttempt(ctx, q, attempt, schools, user.ID)
		return err
	})
	return out, err
}

// placeFollowUp gives assessed work a follow-up and answers its id. minGap is the soonest the task may open after
// the work was handed in.
func placeFollowUp(ctx context.Context, q *dbgen.Queries, user identity.User, schools []int64, src dbgen.FollowUpSourceRow, in FollowUpInput,
	minGap time.Duration) (int64, error) {
	switch {
	case !slices.Contains(followedKinds, src.Kind):
		return 0, bad("A follow-up is for an Activity of Integration, a practical or a project.")
	case src.FollowUpOnly:
		return 0, bad("This work is itself a follow-up. Schedule one for the work it follows.")
	case src.Status != followUpAssessed:
		return 0, bad("A follow-up is for assessed work. Assess this work first.")
	}
	in, err := checkFollowUp(in, src.SubmittedAt.Time, time.Now(), minGap)
	if err != nil {
		return 0, err
	}
	if live, err := q.LiveFollowUp(ctx, dbgen.LiveFollowUpParams{SourceAttemptID: src.ID, Purpose: in.Purpose}); err != nil {
		return 0, fmt.Errorf("live follow-up: %w", err)
	} else if live {
		return 0, bad("This work already has a follow-up. Cancel it to schedule another.")
	}
	if err := fitsAsFollowUp(ctx, q, src, in.ActivityID, schools); err != nil {
		return 0, err
	}
	id, err := q.AddFollowUp(ctx, dbgen.AddFollowUpParams{SourceAttemptID: src.ID, LearnerID: src.LearnerID, Purpose: in.Purpose,
		ActivityID: in.ActivityID, OpensAt: pgtype.Timestamptz{Time: *in.OpensAt, Valid: true},
		DueAt: pgtype.Timestamptz{Time: *in.DueAt, Valid: true}, ScheduledBy: int8Of(user.ID)})
	if err != nil {
		// Two teachers giving the learner the same task at the same moment for different work: one stands.
		var pgErr *pgconn.PgError
		if errors.As(err, &pgErr) && pgErr.Code == uniqueViolation {
			return 0, bad("The learner has just been given this task. Choose another.")
		}
		return 0, fmt.Errorf("add follow-up: %w", err)
	}
	return id, nil
}

// fitsAsFollowUp checks a task against the work it would follow and the learner who would do it.
func fitsAsFollowUp(ctx context.Context, q *dbgen.Queries, src dbgen.FollowUpSourceRow, task int64, schools []int64) error {
	t, err := q.FollowUpTask(ctx, dbgen.FollowUpTaskParams{ID: task, LearnerID: src.LearnerID, SourceRubricID: src.RubricID})
	if errors.Is(err, pgx.ErrNoRows) {
		return bad("Choose the follow-up task.")
	}
	if err != nil {
		return fmt.Errorf("follow-up task: %w", err)
	}
	theirs := t.Origin == "maple"
	if !theirs && slices.Contains(schools, t.InstitutionID.Int64) {
		in, err := q.LearnerSchoolIDs(ctx, src.LearnerID)
		if err != nil {
			return fmt.Errorf("learner schools: %w", err)
		}
		theirs = slices.Contains(in, t.InstitutionID.Int64)
	}
	switch {
	case !theirs || t.Status != "published" || !t.FollowUpOnly || t.ID == src.ActivityID:
		return bad("Choose a published follow-up task: one written to follow other work, which learners don't find in their lists.")
	case t.ClassLevelID != src.ClassLevelID || t.SubjectID != src.SubjectID:
		return bad("Choose a follow-up task of the same class and subject.")
	case !t.SharesOutcome:
		return bad("Choose a follow-up task that assesses an outcome this work was assessed on.")
	case t.Attempted || t.Scheduled:
		return bad("This learner has met that task already. Choose one that is new to them.")
	case prompted(t.Support):
		return bad("That task gives guided support. A follow-up is done without prompts.")
	}
	return nil
}

// cancelFollowUp calls off a follow-up that is still to be done, saying why. Whoever may assess its first work may.
func (s *store) cancelFollowUp(ctx context.Context, user identity.User, id int64, reason string) (StaffAttempt, error) {
	schools, err := teachingSchools(ctx, dbgen.New(s.pool), user.ID)
	if err != nil {
		return StaffAttempt{}, err
	}
	var out StaffAttempt
	err = pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		q := dbgen.New(tx)
		f, err := q.LockFollowUp(ctx, id)
		if errors.Is(err, pgx.ErrNoRows) {
			return errNotFound
		}
		if err != nil {
			return fmt.Errorf("lock follow-up: %w", err)
		}
		if _, err := staffAttempt(ctx, q, f.SourceAttemptID, schools, user.ID); err != nil {
			return err
		}
		reason, err := checkCancelReason(reason)
		if err != nil {
			return err
		}
		if f.Status != followUpScheduled {
			return bad("Only a follow-up that is still to be done can be cancelled.")
		}
		if err := q.CancelFollowUp(ctx, dbgen.CancelFollowUpParams{ID: id, CancelledBy: int8Of(user.ID), Reason: reason}); err != nil {
			return fmt.Errorf("cancel follow-up: %w", err)
		}
		out, err = staffAttempt(ctx, q, f.SourceAttemptID, schools, user.ID)
		return err
	})
	return out, err
}

// moveFollowUp gives a follow-up that is still to be done another day to open on. It keeps the length of its window
// and the wait after the hand-in: a week on its own, a day inside a plan, where the learner studies first.
func moveFollowUp(ctx context.Context, q *dbgen.Queries, id int64, on, now time.Time) error {
	f, err := q.FollowUpToMove(ctx, id)
	if errors.Is(err, pgx.ErrNoRows) {
		return errNotFound
	}
	if err != nil {
		return fmt.Errorf("follow-up to move: %w", err)
	}
	switch {
	case f.Status != followUpScheduled:
		return bad("Only a follow-up that is still to be done can be moved.")
	case f.Started:
		return bad("The learner has started this task, so its day cannot be moved.")
	}
	minGap := followUpMinGap
	if f.Planned {
		minGap = planMinGap
	}
	opens := startOf(on)
	due := opens.Add(f.DueAt.Time.Sub(f.OpensAt.Time))
	if _, err := checkFollowUp(FollowUpInput{ActivityID: 1, Purpose: f.Purpose, OpensAt: &opens, DueAt: &due}, f.SubmittedAt.Time, now, minGap); err != nil {
		return err
	}
	if err := q.MoveFollowUp(ctx, dbgen.MoveFollowUpParams{ID: id, OpensAt: pgtype.Timestamptz{Time: opens, Valid: true},
		DueAt: pgtype.Timestamptz{Time: due, Valid: true}}); err != nil {
		return fmt.Errorf("move follow-up: %w", err)
	}
	return nil
}

// rescheduleFollowUp moves a follow-up scheduled on its own to another day, for whoever may assess the first work.
func (s *store) rescheduleFollowUp(ctx context.Context, user identity.User, id int64, on string) (StaffAttempt, error) {
	schools, err := teachingSchools(ctx, dbgen.New(s.pool), user.ID)
	if err != nil {
		return StaffAttempt{}, err
	}
	var out StaffAttempt
	err = pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		q := dbgen.New(tx)
		f, err := q.LockFollowUp(ctx, id)
		if errors.Is(err, pgx.ErrNoRows) {
			return errNotFound
		}
		if err != nil {
			return fmt.Errorf("lock follow-up: %w", err)
		}
		if _, err := staffAttempt(ctx, q, f.SourceAttemptID, schools, user.ID); err != nil {
			return err
		}
		day, err := time.Parse(time.DateOnly, strings.TrimSpace(on))
		if err != nil {
			return bad("Give the new day as YYYY-MM-DD.")
		}
		if err := moveFollowUp(ctx, q, id, day, time.Now()); err != nil {
			return err
		}
		out, err = staffAttempt(ctx, q, f.SourceAttemptID, schools, user.ID)
		return err
	})
	return out, err
}

// decideFollowUp records what the teacher decides once a follow-up task is assessed, for whoever may assess the
// first work. It is made once, so the history says what was decided and by whom.
func (s *store) decideFollowUp(ctx context.Context, user identity.User, id int64, decision string) (StaffAttempt, error) {
	schools, err := teachingSchools(ctx, dbgen.New(s.pool), user.ID)
	if err != nil {
		return StaffAttempt{}, err
	}
	var out StaffAttempt
	err = pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		q := dbgen.New(tx)
		f, err := q.LockFollowUp(ctx, id)
		if errors.Is(err, pgx.ErrNoRows) {
			return errNotFound
		}
		if err != nil {
			return fmt.Errorf("lock follow-up: %w", err)
		}
		if _, err := staffAttempt(ctx, q, f.SourceAttemptID, schools, user.ID); err != nil {
			return err
		}
		switch {
		case !slices.Contains(Decisions, decision):
			return bad("Choose one of the decisions.")
		case f.Decision != "":
			return bad("A decision is already recorded for this follow-up.")
		}
		made, err := q.DecideFollowUp(ctx, dbgen.DecideFollowUpParams{ID: id, Decision: decision, DecidedBy: int8Of(user.ID)})
		if err != nil {
			return fmt.Errorf("decide follow-up: %w", err)
		}
		if made == 0 {
			return bad("A decision is made once the follow-up task is assessed.")
		}
		out, err = staffAttempt(ctx, q, f.SourceAttemptID, schools, user.ID)
		return err
	})
	return out, err
}

// followUpTasks are the tasks a piece of work could take as its follow-up, for whoever may assess it.
func (s *store) followUpTasks(ctx context.Context, user identity.User, attempt int64) ([]FollowUpRef, error) {
	schools, err := teachingSchools(ctx, dbgen.New(s.pool), user.ID)
	if err != nil {
		return nil, err
	}
	q := dbgen.New(s.pool)
	if _, err := staffAttempt(ctx, q, attempt, schools, user.ID); err != nil {
		return nil, err
	}
	rows, err := q.FollowUpTasks(ctx, dbgen.FollowUpTasksParams{SourceAttemptID: attempt, Schools: schools})
	if err != nil {
		return nil, fmt.Errorf("follow-up tasks: %w", err)
	}
	out := make([]FollowUpRef, 0, len(rows))
	for _, r := range rows {
		out = append(out, FollowUpRef{ID: r.ID, Title: r.Title, Kind: r.Kind})
	}
	return out, nil
}

// learnerFollowUps are the learner's follow-ups in a subject that have opened, the oldest first.
func (s *store) learnerFollowUps(ctx context.Context, p Place) ([]FollowUp, error) {
	rows, err := loadFollowUps(ctx, dbgen.New(s.pool), dbgen.FollowUpsParams{LearnerID: int8Of(p.Learner),
		ClassLevelID: int8Of(p.ClassLevel), SubjectID: int8Of(p.Subject)})
	if err != nil {
		return nil, err
	}
	out := make([]FollowUp, 0, len(rows))
	for _, r := range rows {
		out = append(out, r.FollowUp)
	}
	return out, nil
}

func (s *Service) scheduleFollowUp(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(r, "id")
	if !ok {
		notFound(w)
		return
	}
	var in FollowUpInput
	if err := httpx.DecodeJSON(r, &in); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Send the follow-up task and, if you wish, when it opens and is due.")
		return
	}
	out, err := s.store.scheduleFollowUp(r.Context(), identity.UserFrom(r.Context()), id, in)
	write(w, http.StatusCreated, out, err)
}

func (s *Service) cancelFollowUp(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(r, "id")
	if !ok {
		notFound(w)
		return
	}
	var in struct {
		Reason string `json:"reason"`
	}
	if err := httpx.DecodeJSON(r, &in); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Send the reason the follow-up is cancelled.")
		return
	}
	out, err := s.store.cancelFollowUp(r.Context(), identity.UserFrom(r.Context()), id, in.Reason)
	write(w, http.StatusOK, out, err)
}

func (s *Service) decideFollowUp(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(r, "id")
	if !ok {
		notFound(w)
		return
	}
	var in struct {
		Decision string `json:"decision"`
	}
	if err := httpx.DecodeJSON(r, &in); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Send the decision.")
		return
	}
	out, err := s.store.decideFollowUp(r.Context(), identity.UserFrom(r.Context()), id, strings.TrimSpace(in.Decision))
	write(w, http.StatusOK, out, err)
}

func (s *Service) rescheduleFollowUp(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(r, "id")
	if !ok {
		notFound(w)
		return
	}
	var in struct {
		On string `json:"on"`
	}
	if err := httpx.DecodeJSON(r, &in); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Send the day the follow-up moves to.")
		return
	}
	out, err := s.store.rescheduleFollowUp(r.Context(), identity.UserFrom(r.Context()), id, in.On)
	write(w, http.StatusOK, out, err)
}

func (s *Service) followUpTasks(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(r, "id")
	if !ok {
		notFound(w)
		return
	}
	out, err := s.store.followUpTasks(r.Context(), identity.UserFrom(r.Context()), id)
	write(w, http.StatusOK, map[string]any{"results": out}, err)
}

// learnerFollowUps answers a learner's follow-ups in one of their subjects.
func (s *Service) learnerFollowUps(resolve Resolve) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		p, ok := resolve(w, r)
		if !ok {
			return
		}
		out, err := s.store.learnerFollowUps(r.Context(), p)
		write(w, http.StatusOK, map[string]any{"results": out}, err)
	}
}
