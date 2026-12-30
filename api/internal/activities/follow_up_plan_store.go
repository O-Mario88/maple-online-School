package activities

import (
	"context"
	"errors"
	"fmt"
	"math"
	"net/http"
	"slices"
	"strconv"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/inbox"
	"github.com/O-Mario88/maple-online-School/api/internal/learnerlink"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
	"github.com/O-Mario88/maple-online-School/api/internal/studyrecs"
)

// PlanGap is the learning gap a plan answers, as the records give it. The difficulty and the intervention are the
// teacher's own words, kept on the plan.
type PlanGap struct {
	LearnerName string   `json:"learner_name"`
	Subject     string   `json:"subject"`
	Topics      []string `json:"topics"`
	// Percent is the marks the assessment that stands gave, of what the activity carries; null where it gave none.
	Percent *int `json:"percent"`
	// Outcome is the outcome the work was assessed lowest on; null where no criterion assesses an outcome.
	Outcome *PlanOutcome `json:"outcome"`
}

// PlanOutcome is an outcome with the level the work was given on it.
type PlanOutcome struct {
	CompetencyID int64  `json:"competency_id"`
	Description  string `json:"description"`
	Level        string `json:"level"`
}

// PlanCandidate is something that fits the gap and this learner may use.
type PlanCandidate struct {
	// Ref is what a plan names it by: item:…, exercise:…, squad:… or task:….
	Ref string `json:"ref"`
	// Kind is video, book, exercise, squad or task (the unseen task done alone).
	Kind    string `json:"kind"`
	Title   string `json:"title"`
	Minutes *int32 `json:"minutes"`
	// Why says what ties it to the gap.
	Why string `json:"why"`
}

// PlanItem is one thing a scheduled plan set, with where it stands.
type PlanItem struct {
	Ref   string `json:"ref"`
	Kind  string `json:"kind"`
	Title string `json:"title"`
	// On is the day it is to be done by, or the day the task opens.
	On      string `json:"on"`
	Status  string `json:"status"`
	Minutes *int32 `json:"minutes"`
}

// FollowUpPlan is a plan as the teachers who may assess its work read it.
type FollowUpPlan struct {
	ID     int64  `json:"id"`
	Status string `json:"status"`
	PlanInput
	// Items are what the plan set once scheduled, in the plan's order: the study, the task, the retention review.
	Items        []PlanItem `json:"items"`
	ScheduledAt  *time.Time `json:"scheduled_at"`
	CancelledAt  *time.Time `json:"cancelled_at"`
	CancelReason string     `json:"cancel_reason"`
}

// PlanView is what the Schedule follow-up panel opens with.
type PlanView struct {
	Gap        PlanGap         `json:"gap"`
	Candidates []PlanCandidate `json:"candidates"`
	// Plan is the plan that stands for the work, a draft or a scheduled one; null where there is none.
	Plan *FollowUpPlan `json:"plan"`
}

func dateText(d pgtype.Date) *string {
	if !d.Valid {
		return nil
	}
	s := d.Time.Format(time.DateOnly)
	return &s
}

func dayDate(t *time.Time) pgtype.Date {
	if t == nil {
		return pgtype.Date{}
	}
	return pgtype.Date{Time: *t, Valid: true}
}

func textOr(s []string) []string {
	if s == nil {
		return []string{}
	}
	return s
}

// planItems are what a plan set, read from the records it set them in.
func planItems(ctx context.Context, q *dbgen.Queries, p dbgen.ActivityFollowUpPlan) ([]PlanItem, error) {
	items := []PlanItem{}
	if p.Status == planDraft {
		return items, nil
	}
	study, err := q.PlanStudy(ctx, dbgen.PlanStudyParams{LearnerID: p.LearnerID, PlanID: int8Of(p.ID)})
	if err != nil {
		return nil, fmt.Errorf("plan study: %w", err)
	}
	for _, r := range study {
		items = append(items, studyItem(r))
	}
	tasks, err := q.PlanFollowUps(ctx, int8Of(p.ID))
	if err != nil {
		return nil, fmt.Errorf("plan follow-ups: %w", err)
	}
	second := false
	for _, f := range tasks {
		it := taskItem(f)
		if f.Purpose == PurposeRetention {
			it.Ref, it.Kind, second = retentionRef, retentionRef, true
		}
		items = append(items, it)
	}
	if on := dateText(p.RetentionOn); on != nil && !second {
		status := itemUpcoming
		if p.Status == planCancelled {
			status = itemCancelled
		}
		items = append(items, PlanItem{Ref: retentionRef, Kind: retentionRef, Title: "Retention review", On: *on, Status: status})
	}
	return items, nil
}

// studyItem is a plan's study with how far its learner has got.
func studyItem(r dbgen.PlanStudyRow) PlanItem {
	it := PlanItem{Ref: r.ResourceRef, Kind: strings.SplitN(r.ResourceRef, ":", 2)[0], Title: r.ResourceTitle,
		Status: studyItemStatus(r.Status, r.State, r.PastDue), Minutes: &r.EffortMinutes}
	if r.ContentItem != "" {
		it.Ref, it.Kind = "item:"+r.ContentItem, itemKind(r.ContentType)
	}
	if on := dateText(r.DueOn); on != nil {
		it.On = *on
	}
	return it
}

// taskItem is a plan's unseen task with how far its learner has got.
func taskItem(f dbgen.PlanFollowUpsRow) PlanItem {
	return PlanItem{Ref: "task:" + strconv.FormatInt(f.ActivityID, 10), Kind: "task", Title: f.Title,
		On: dayOf(f.OpensAt.Time).Format(time.DateOnly), Status: taskItemStatus(f.Status, f.Opened, f.PastDue, f.WorkStatus),
		Minutes: int32Ptr(f.Minutes)}
}

// taskRefOf names a plan's unseen task among its items.
func taskRefOf(f dbgen.PlanFollowUpsRow) string {
	if f.Purpose == PurposeRetention {
		return retentionRef
	}
	return "task:" + strconv.FormatInt(f.ActivityID, 10)
}

// itemKind is how a library item is offered: a video to watch, or a book to read.
func itemKind(contentType string) string {
	if contentType == "video" {
		return "video"
	}
	return "book"
}

func planOut(ctx context.Context, q *dbgen.Queries, p dbgen.ActivityFollowUpPlan) (*FollowUpPlan, error) {
	items, err := planItems(ctx, q, p)
	if err != nil {
		return nil, err
	}
	return &FollowUpPlan{ID: p.ID, Status: p.Status, Items: items, ScheduledAt: timePtr(p.ScheduledAt), CancelledAt: timePtr(p.CancelledAt),
		CancelReason: p.CancelReason, PlanInput: PlanInput{Subtopic: p.Subtopic, Difficulty: p.Difficulty, Intervention: p.Intervention,
			Kinds: textOr(p.Kinds), Priority: p.Priority, Compulsory: p.Compulsory, Resources: textOr(p.Resources),
			StartsOn: dateText(p.StartsOn), DueOn: dateText(p.DueOn), ReassessOn: dateText(p.ReassessOn), RetentionOn: dateText(p.RetentionOn),
			SuccessCriteria: textOr(p.SuccessCriteria), LearnerMessage: p.LearnerMessage, ParentGuidance: p.ParentGuidance,
			Notices: textOr(p.Notices)}}, nil
}

// planOf is the plan that stands for a piece of work, else the last one cancelled; nil where it never had one.
func planOf(ctx context.Context, q *dbgen.Queries, attempt int64) (*FollowUpPlan, error) {
	rows, err := q.FollowUpPlans(ctx, attempt)
	if err != nil {
		return nil, fmt.Errorf("follow-up plans: %w", err)
	}
	if len(rows) == 0 {
		return nil, nil
	}
	return planOut(ctx, q, rows[0])
}

const whyLimit = 200

func clip(s string, limit int) string {
	if s = strings.TrimSpace(s); len(s) <= limit {
		return s
	}
	return strings.TrimSpace(s[:limit]) + "…"
}

// planCandidates are what fits the work's gap and its learner may use: library items on the topic or an outcome
// assessed, exercises on them, the learner's own squad for the subject, and the unseen tasks the work could take.
func planCandidates(ctx context.Context, q *dbgen.Queries, attempt int64, schools []int64) ([]PlanCandidate, error) {
	out := []PlanCandidate{}
	items, err := q.PlanLibraryItems(ctx, attempt)
	if err != nil {
		return nil, fmt.Errorf("plan library items: %w", err)
	}
	for _, i := range items {
		c := PlanCandidate{Ref: "item:" + i.ID, Kind: itemKind(i.ContentType), Title: i.Title, Why: clip(i.Description, whyLimit),
			Minutes: studyMinutes(i.Seconds)}
		if c.Why == "" {
			c.Why = "On a topic of this activity."
			if i.OnOutcome {
				c.Why = "Aligned to an outcome this work was assessed on."
			}
		}
		out = append(out, c)
	}
	exercises, err := q.PlanExercises(ctx, attempt)
	if err != nil {
		return nil, fmt.Errorf("plan exercises: %w", err)
	}
	for _, e := range exercises {
		out = append(out, PlanCandidate{Ref: "exercise:" + strconv.FormatInt(e.ID, 10), Kind: "exercise", Title: e.Title,
			Minutes: exerciseMinutes(e.Questions), Why: "Practice on a topic or outcome of this activity."})
	}
	squads, err := q.PlanSquads(ctx, attempt)
	if err != nil {
		return nil, fmt.Errorf("plan squads: %w", err)
	}
	session := int32(planSquadMinutes)
	for _, s := range squads {
		out = append(out, PlanCandidate{Ref: "squad:" + strconv.FormatInt(s.ID, 10), Kind: "squad", Title: s.Name,
			Minutes: &session, Why: "The learner's own squad for this subject."})
	}
	tasks, err := q.FollowUpTasks(ctx, dbgen.FollowUpTasksParams{SourceAttemptID: attempt, Schools: schools})
	if err != nil {
		return nil, fmt.Errorf("plan tasks: %w", err)
	}
	for _, t := range tasks {
		out = append(out, PlanCandidate{Ref: "task:" + strconv.FormatInt(t.ID, 10), Kind: "task", Title: t.Title, Minutes: int32Ptr(t.Minutes),
			Why: "An unseen task on an outcome this work was assessed on, done without prompts."})
	}
	return out, nil
}

// studyMinutes is the time a resource is set for: its own length, held to what a recommendation takes, or Maple's
// usual time where nothing says how long it is.
func studyMinutes(seconds int32) *int32 {
	minutes := int32(planStudyMinutes)
	if seconds > 0 {
		minutes = min(int32(math.Ceil(float64(seconds)/60)), maxStudyMinutes)
	}
	return &minutes
}

// exerciseMinutes is the time an exercise is set for, by its questions.
func exerciseMinutes(questions int32) *int32 {
	minutes := int32(planStudyMinutes)
	if questions > 0 {
		minutes = min(questions*planQuestionMinutes, maxStudyMinutes)
	}
	return &minutes
}

// planGap reads the gap from the work: who, what subject and topics, the marks, and the outcome assessed lowest.
func planGap(ctx context.Context, q *dbgen.Queries, attempt int64) (PlanGap, dbgen.PlanGapRow, error) {
	r, err := q.PlanGap(ctx, attempt)
	if err != nil {
		return PlanGap{}, r, fmt.Errorf("plan gap: %w", err)
	}
	gap := PlanGap{LearnerName: r.LearnerName, Subject: r.SubjectName, Topics: textOr(r.Topics)}
	if r.Score >= 0 && r.MaxMarks > 0 {
		percent := int(math.Round(float64(r.Score) * 100 / float64(r.MaxMarks)))
		gap.Percent = &percent
	}
	levels, err := q.FollowUpLevels(ctx, []int64{attempt})
	if err != nil {
		return PlanGap{}, r, fmt.Errorf("plan levels: %w", err)
	}
	for _, l := range levels {
		if gap.Outcome == nil || l.Level < levelOf(gap.Outcome.Level) {
			gap.Outcome = &PlanOutcome{CompetencyID: l.CompetencyID, Description: l.Description, Level: levelNames[l.Level]}
		}
	}
	return gap, r, nil
}

func levelOf(name string) int32 {
	for n, l := range levelNames {
		if l == name {
			return n
		}
	}
	return 0
}

// plannable is whether a piece of work may have a follow-up plan: assessed work that is not itself a follow-up.
func plannable(kind, status string, followUpOnly bool) error {
	switch {
	case !slices.Contains(followedKinds, kind):
		return bad("A follow-up plan is for an Activity of Integration, a practical or a project.")
	case followUpOnly:
		return bad("This work is itself a follow-up. Plan one for the work it follows.")
	case status != followUpAssessed:
		return bad("A follow-up plan is for assessed work. Assess this work first.")
	}
	return nil
}

// plan answers what the Schedule follow-up panel opens with, for whoever may assess the work.
func (s *store) plan(ctx context.Context, user identity.User, attempt int64) (PlanView, error) {
	schools, err := teachingSchools(ctx, dbgen.New(s.pool), user.ID)
	if err != nil {
		return PlanView{}, err
	}
	q := dbgen.New(s.pool)
	work, err := staffAttempt(ctx, q, attempt, schools, user.ID)
	if err != nil {
		return PlanView{}, err
	}
	if err := plannable(work.Activity.Kind, work.Status, work.Activity.FollowUpOnly); err != nil {
		return PlanView{}, err
	}
	return planView(ctx, q, attempt, schools)
}

func planView(ctx context.Context, q *dbgen.Queries, attempt int64, schools []int64) (PlanView, error) {
	gap, _, err := planGap(ctx, q, attempt)
	if err != nil {
		return PlanView{}, err
	}
	candidates, err := planCandidates(ctx, q, attempt, schools)
	if err != nil {
		return PlanView{}, err
	}
	plan, err := planOf(ctx, q, attempt)
	if err != nil {
		return PlanView{}, err
	}
	if plan != nil && (plan.Status == planCancelled || plan.Status == planFinished) {
		plan = nil
	}
	return PlanView{Gap: gap, Candidates: candidates, Plan: plan}, nil
}

func writePlan(ctx context.Context, q *dbgen.Queries, id int64, in PlanInput, days planDays) error {
	err := q.WritePlan(ctx, dbgen.WritePlanParams{ID: id, Subtopic: in.Subtopic, Difficulty: in.Difficulty, Intervention: in.Intervention,
		Kinds: in.Kinds, Priority: in.Priority, Compulsory: in.Compulsory, Resources: in.Resources, StartsOn: dayDate(days.starts),
		DueOn: dayDate(days.due), ReassessOn: dayDate(days.reassess), RetentionOn: dayDate(days.retention), SuccessCriteria: in.SuccessCriteria,
		LearnerMessage: in.LearnerMessage, ParentGuidance: in.ParentGuidance, Notices: in.Notices})
	if err != nil {
		return fmt.Errorf("write plan: %w", err)
	}
	return nil
}

// draftFor is the work's draft plan to write into, made if it has none. A plan already scheduled is in the way.
// leftToDo says whether a scheduled plan still has study or its task to be done. The retention review comes weeks later,
// so it does not keep a plan standing: a next plan that names a day of its own takes its place.
func leftToDo(items []PlanItem) bool {
	return slices.ContainsFunc(items, func(it PlanItem) bool {
		return it.Ref != retentionRef && slices.Contains([]string{itemScheduled, itemInProgress, itemSubmitted, itemOverdue}, it.Status)
	})
}

// draftFor is the draft a plan for this work is written into: the draft that stands, else a new one. One plan
// stands for a piece of work, so a scheduled plan with anything left to be done refuses another; one with
// everything done or called off is kept as finished and gives way.
func draftFor(ctx context.Context, q *dbgen.Queries, src dbgen.FollowUpSourceRow, by int64) (int64, error) {
	live, err := q.LockLivePlan(ctx, src.ID)
	switch {
	case errors.Is(err, pgx.ErrNoRows):
		return addPlan(ctx, q, src, by)
	case err != nil:
		return 0, fmt.Errorf("live plan: %w", err)
	case live.Status != planScheduled:
		return live.ID, nil
	}
	items, err := planItems(ctx, q, live)
	if err != nil {
		return 0, err
	}
	if leftToDo(items) {
		return 0, bad("This work already has a follow-up plan. Cancel it to plan another.")
	}
	if err := q.FinishPlan(ctx, live.ID); err != nil {
		return 0, fmt.Errorf("finish plan: %w", err)
	}
	return addPlan(ctx, q, src, by)
}

func addPlan(ctx context.Context, q *dbgen.Queries, src dbgen.FollowUpSourceRow, by int64) (int64, error) {
	id, err := q.AddPlan(ctx, dbgen.AddPlanParams{SourceAttemptID: src.ID, LearnerID: src.LearnerID, CreatedBy: int8Of(by)})
	// Two teachers starting a plan for the same work at the same moment: one stands.
	var pgErr *pgconn.PgError
	if errors.As(err, &pgErr) && pgErr.Code == uniqueViolation {
		return 0, bad("A colleague has just started a plan for this work. Reload it.")
	}
	if err != nil {
		return 0, fmt.Errorf("add plan: %w", err)
	}
	return id, nil
}

// planSource locks the work a plan is for and checks the person may assess it and it may be planned for.
func planSource(ctx context.Context, q *dbgen.Queries, attempt int64, schools []int64, user int64) (dbgen.FollowUpSourceRow, error) {
	if _, err := staffAttempt(ctx, q, attempt, schools, user); err != nil {
		return dbgen.FollowUpSourceRow{}, err
	}
	src, err := q.FollowUpSource(ctx, attempt)
	if err != nil {
		return src, fmt.Errorf("plan source: %w", err)
	}
	return src, plannable(src.Kind, src.Status, src.FollowUpOnly)
}

// savePlan keeps a plan as a draft. Nothing reaches the learner.
func (s *store) savePlan(ctx context.Context, user identity.User, attempt int64, in PlanInput) (PlanView, error) {
	schools, err := teachingSchools(ctx, dbgen.New(s.pool), user.ID)
	if err != nil {
		return PlanView{}, err
	}
	var out PlanView
	err = pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		q := dbgen.New(tx)
		src, err := planSource(ctx, q, attempt, schools, user.ID)
		if err != nil {
			return err
		}
		in, days, err := CheckPlanDraft(in)
		if err != nil {
			return err
		}
		id, err := draftFor(ctx, q, src, user.ID)
		if err != nil {
			return err
		}
		if err := writePlan(ctx, q, id, in, days); err != nil {
			return err
		}
		out, err = planView(ctx, q, attempt, schools)
		return err
	})
	return out, err
}

// schedulePlan sets a plan going: each resource in the learner's study plan and the unseen task as the work's
// independent follow-up, in one step with the plan itself.
func (s *store) schedulePlan(ctx context.Context, user identity.User, attempt int64, in PlanInput) (StaffAttempt, error) {
	schools, err := teachingSchools(ctx, dbgen.New(s.pool), user.ID)
	if err != nil {
		return StaffAttempt{}, err
	}
	var out StaffAttempt
	err = pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		q := dbgen.New(tx)
		src, err := planSource(ctx, q, attempt, schools, user.ID)
		if err != nil {
			return err
		}
		in, days, err := CheckPlanDraft(in)
		if err != nil {
			return err
		}
		now := time.Now()
		if err := CheckPlan(in, days, src.SubmittedAt.Time, dayOf(now)); err != nil {
			return err
		}
		if days.retention != nil {
			if err := q.EndEarlierRetention(ctx, dbgen.EndEarlierRetentionParams{SourceAttemptID: attempt, CancelledBy: int8Of(user.ID)}); err != nil {
				return fmt.Errorf("an earlier plan's second check: %w", err)
			}
		}
		offered, err := planCandidates(ctx, q, attempt, schools)
		if err != nil {
			return err
		}
		if slices.Contains(in.Notices, noticeSquad) && !slices.ContainsFunc(offered, func(c PlanCandidate) bool { return c.Kind == "squad" }) {
			return bad("This learner is in no squad for this subject, so there is no squad session to schedule. Untick it.")
		}
		gap, row, err := planGap(ctx, q, attempt)
		if err != nil {
			return err
		}
		id, err := draftFor(ctx, q, src, user.ID)
		if err != nil {
			return err
		}
		if err := writePlan(ctx, q, id, in, days); err != nil {
			return err
		}
		page, err := workPage(ctx, tx, row)
		if err != nil {
			return err
		}
		set := studyrecs.Planned{Tx: tx, Teacher: user.ID, TeacherName: user.FullName, Plan: id, Notify: slices.Contains(in.Notices, noticeLearner),
			InPlan: slices.Contains(in.Notices, noticePlan), Page: page}
		for _, ref := range in.Resources {
			at := slices.IndexFunc(offered, func(c PlanCandidate) bool { return c.Ref == ref })
			if at < 0 {
				return bad("Choose the resources from those offered: one of them is no longer available to this learner.")
			}
			c := offered[at]
			if c.Kind == "task" {
				if err := planTask(ctx, q, user, schools, src, id, taskOf(in.Resources), PurposeTransfer, *days.reassess, now); err != nil {
					return err
				}
				continue
			}
			if _, err := studyrecs.PublishPlanned(ctx, set, fmt.Sprintf("follow-up-plan-%d-%s", id, ref), planStudy(in, days, gap, row, attempt, c)); err != nil {
				var refusal studyrecs.Refusal
				if errors.As(err, &refusal) {
					return bad("%s: %s", c.Title, string(refusal))
				}
				return err
			}
		}
		if days.retention != nil {
			if err := planRetention(ctx, q, user, schools, src, id, offered, taskOf(in.Resources), *days.retention, now); err != nil {
				return err
			}
		}
		if err := q.SchedulePlan(ctx, id); err != nil {
			return fmt.Errorf("schedule plan: %w", err)
		}
		if slices.Contains(in.Notices, noticeParent) {
			if err := tellParents(ctx, q, user, in, days, gap, row); err != nil {
				return err
			}
		}
		out, err = staffAttempt(ctx, q, attempt, schools, user.ID)
		return err
	})
	return out, err
}

// planTask gives the work an unseen task as part of a plan: it opens on its day, the reassessment's or the retention
// review's, and stays open for Maple's usual window.
func planTask(ctx context.Context, q *dbgen.Queries, user identity.User, schools []int64, src dbgen.FollowUpSourceRow, plan, task int64,
	purpose string, on, now time.Time) error {
	opens := startOf(on)
	due := opens.Add(followUpWindow)
	if !due.After(now) {
		return bad("The reassessment day has passed.")
	}
	id, err := placeFollowUp(ctx, q, user, schools, src, FollowUpInput{ActivityID: task, Purpose: purpose, OpensAt: &opens, DueAt: &due}, planMinGap)
	if err != nil {
		return err
	}
	if err := q.SetFollowUpPlan(ctx, dbgen.SetFollowUpPlanParams{ID: id, PlanID: int8Of(plan)}); err != nil {
		return fmt.Errorf("follow-up plan: %w", err)
	}
	return nil
}

// planRetention sets the unseen task that checks on the retention day whether the skill has lasted: the first offered
// that the plan does not already use. With none left the day stands alone, and the teacher is told when it comes.
func planRetention(ctx context.Context, q *dbgen.Queries, user identity.User, schools []int64, src dbgen.FollowUpSourceRow, plan int64,
	offered []PlanCandidate, used int64, on, now time.Time) error {
	live, err := q.LiveFollowUp(ctx, dbgen.LiveFollowUpParams{SourceAttemptID: src.ID, Purpose: PurposeRetention})
	if err != nil {
		return fmt.Errorf("live retention check: %w", err)
	}
	if live {
		return bad("This work already has a retention check. Leave the retention review out, or cancel that check first.")
	}
	at := slices.IndexFunc(offered, func(c PlanCandidate) bool { return c.Kind == "task" && taskOf([]string{c.Ref}) != used })
	if at < 0 {
		return nil
	}
	return planTask(ctx, q, user, schools, src, plan, taskOf([]string{offered[at].Ref}), PurposeRetention, on, now)
}

// workPage is where the learner reads the activity a plan follows, and the plan with it.
func workPage(ctx context.Context, tx pgx.Tx, row dbgen.PlanGapRow) (string, error) {
	w := learnerlink.Work{Activity: row.ActivityID}
	if err := tx.QueryRow(ctx, `SELECT a.kind, cardinality(a.tasks) > 0, COALESCE(learner_subject_key($2, a.class_level_id, a.subject_id), 'subject-' || a.subject_id)
		FROM learning_activities a WHERE a.id = $1`, row.ActivityID, row.LearnerID).Scan(&w.Kind, &w.Tasks, &w.Subject); err != nil {
		return "", fmt.Errorf("the activity's page: %w", err)
	}
	return w.Link(), nil
}

// parentFollowUpLink opens a parent's page of their child's work; the learner's account follows.
const parentFollowUpLink = "/family/academics?tab=assignments&learner="

// tellParents tells the learner's confirmed parents that work follows up what was assessed, with the teacher's guidance.
func tellParents(ctx context.Context, q *dbgen.Queries, user identity.User, in PlanInput, days planDays, gap PlanGap, row dbgen.PlanGapRow) error {
	first, _, _ := strings.Cut(gap.LearnerName, " ")
	body := fmt.Sprintf("%s set %s follow-up work after \u201c%s\u201d, to finish by %s.", user.FullName, first, row.Title, days.due.Format("Mon 2 Jan"))
	if in.ParentGuidance != "" {
		body += " How you can help: " + in.ParentGuidance
	}
	return inbox.NotifyParents(ctx, q, row.LearnerID, inbox.Note{Kind: "assignment", Title: "Follow-up work for " + first + ": " + gap.Subject,
		Body: body, Link: parentFollowUpLink + strconv.FormatInt(row.LearnerID, 10)})
}

// planStudy is a plan's resource as a study recommendation for its learner, answering the attempt it follows.
func planStudy(in PlanInput, days planDays, gap PlanGap, row dbgen.PlanGapRow, attempt int64, c PlanCandidate) studyrecs.Input {
	skill := in.Subtopic
	if skill == "" && len(gap.Topics) > 0 {
		skill = gap.Topics[0]
	}
	if skill == "" {
		skill = gap.Subject
	}
	goal := in.Intervention
	if goal == "" {
		goal = "Follow-up to " + row.Title
	}
	minutes := planStudyMinutes
	if c.Minutes != nil && *c.Minutes >= 1 {
		minutes = int(min(*c.Minutes, maxStudyMinutes))
	}
	out := studyrecs.Input{Learners: []int64{row.LearnerID}, Subject: gap.Subject, Skill: skill, Misconception: in.Difficulty, Goal: goal,
		Criterion: strings.Join(in.SuccessCriteria, " "), Purpose: "support", Required: in.Compulsory, EffortMinutes: minutes,
		DueOn: days.due.Format(time.DateOnly), ParentPrompt: in.ParentGuidance, TeacherNote: in.LearnerMessage}
	if gap.Outcome != nil {
		out.CompetencyID, out.Answers = &gap.Outcome.CompetencyID, fmt.Sprintf("attempt:%d", attempt)
		if gap.Outcome.Level == levelNames[3] {
			// Even the lowest outcome was reached, so there is no gap to close: the study keeps it.
			out.Purpose = "consolidation"
		}
	}
	if !slices.Contains(in.Notices, noticeParent) {
		out.ParentPrompt = ""
	}
	if days.retention != nil {
		out.ReviewOn = days.retention.Format(time.DateOnly)
	}
	kind, id, _ := resourceRef(c.Ref)
	switch kind {
	case "item":
		out.Resource = studyrecs.Resource{Kind: "library_item", ContentItem: id}
	case "squad":
		out.Resource = studyrecs.Resource{Kind: "squad", Ref: c.Ref}
	default:
		out.Resource = studyrecs.Resource{Kind: "exercise", Ref: c.Ref}
	}
	return out
}

// lockedPlan locks a plan for whoever may assess the work it is for.
func lockedPlan(ctx context.Context, q *dbgen.Queries, id int64, schools []int64, user int64) (dbgen.ActivityFollowUpPlan, error) {
	p, err := q.LockPlan(ctx, id)
	if errors.Is(err, pgx.ErrNoRows) {
		return p, errNotFound
	}
	if err != nil {
		return p, fmt.Errorf("lock plan: %w", err)
	}
	_, err = staffAttempt(ctx, q, p.SourceAttemptID, schools, user)
	return p, err
}

// cancelPlan calls off what is left of a plan, or one item of it, saying why. What the learner has done stays on
// record, and nothing cancelled is counted against them.
func (s *store) cancelPlan(ctx context.Context, user identity.User, id int64, ref, reason string) (StaffAttempt, error) {
	schools, err := teachingSchools(ctx, dbgen.New(s.pool), user.ID)
	if err != nil {
		return StaffAttempt{}, err
	}
	var out StaffAttempt
	err = pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		q := dbgen.New(tx)
		p, err := lockedPlan(ctx, q, id, schools, user.ID)
		if err != nil {
			return err
		}
		reason, err := checkCancelReason(reason)
		if err != nil {
			return err
		}
		switch p.Status {
		case planCancelled:
			return bad("This plan is already cancelled.")
		case planDraft:
			return bad("This plan is a draft: nothing of it is scheduled, so there is nothing to cancel.")
		case planFinished:
			return bad("This plan is finished: nothing of it is left to cancel.")
		}
		ref = strings.TrimSpace(ref)
		found, err := cancelItems(ctx, tx, q, p, user.ID, ref, reason)
		if err != nil {
			return err
		}
		switch {
		case ref != "" && !found:
			return bad("That is not something of this plan still to be done.")
		case ref == "":
			if err := q.CancelPlan(ctx, dbgen.CancelPlanParams{ID: id, CancelledBy: int8Of(user.ID), Reason: reason}); err != nil {
				return fmt.Errorf("cancel plan: %w", err)
			}
		}
		out, err = staffAttempt(ctx, q, p.SourceAttemptID, schools, user.ID)
		return err
	})
	return out, err
}

// cancelItems calls off a plan's items that are still to be done: all of them, or the one ref names. It answers
// whether anything was called off.
func cancelItems(ctx context.Context, tx pgx.Tx, q *dbgen.Queries, p dbgen.ActivityFollowUpPlan, by int64, ref, reason string) (bool, error) {
	items, err := planItems(ctx, q, p)
	if err != nil {
		return false, err
	}
	left := map[string]bool{}
	for _, it := range items {
		left[it.Ref] = slices.Contains([]string{itemScheduled, itemInProgress, itemOverdue, itemUpcoming}, it.Status)
	}
	wanted := func(r string) bool { return left[r] && (ref == "" || ref == r) }
	found := false
	study, err := q.PlanStudy(ctx, dbgen.PlanStudyParams{LearnerID: p.LearnerID, PlanID: int8Of(p.ID)})
	if err != nil {
		return false, fmt.Errorf("plan study: %w", err)
	}
	for _, r := range study {
		itemRef := r.ResourceRef
		if r.ContentItem != "" {
			itemRef = "item:" + r.ContentItem
		}
		if !wanted(itemRef) {
			continue
		}
		if err := studyrecs.WithdrawPlanned(ctx, tx, r.ID, by, reason); err != nil {
			return false, err
		}
		found = true
	}
	tasks, err := q.PlanFollowUps(ctx, int8Of(p.ID))
	if err != nil {
		return false, fmt.Errorf("plan follow-ups: %w", err)
	}
	for _, f := range tasks {
		if !wanted(taskRefOf(f)) || f.Status != followUpScheduled {
			continue
		}
		if err := q.CancelFollowUp(ctx, dbgen.CancelFollowUpParams{ID: f.ID, CancelledBy: int8Of(by), Reason: reason}); err != nil {
			return false, fmt.Errorf("cancel follow-up: %w", err)
		}
		found = true
	}
	if ref == retentionRef && wanted(retentionRef) {
		if err := q.MovePlanRetention(ctx, dbgen.MovePlanRetentionParams{ID: p.ID}); err != nil {
			return false, fmt.Errorf("retention: %w", err)
		}
		found = true
	}
	return found, nil
}

// reschedulePlan moves one item of a scheduled plan to another day.
func (s *store) reschedulePlan(ctx context.Context, user identity.User, id int64, ref, on string) (StaffAttempt, error) {
	schools, err := teachingSchools(ctx, dbgen.New(s.pool), user.ID)
	if err != nil {
		return StaffAttempt{}, err
	}
	var out StaffAttempt
	err = pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		q := dbgen.New(tx)
		p, err := lockedPlan(ctx, q, id, schools, user.ID)
		if err != nil {
			return err
		}
		day, err := time.Parse(time.DateOnly, strings.TrimSpace(on))
		now := time.Now()
		switch {
		case err != nil:
			return bad("Give the new day as YYYY-MM-DD.")
		case p.Status != planScheduled:
			return bad("Only a scheduled plan's items can be moved.")
		case day.Before(dayOf(now)):
			return bad("That day has passed.")
		}
		if err := moveItem(ctx, tx, q, p, user.ID, strings.TrimSpace(ref), day, now); err != nil {
			return err
		}
		out, err = staffAttempt(ctx, q, p.SourceAttemptID, schools, user.ID)
		return err
	})
	return out, err
}

func moveItem(ctx context.Context, tx pgx.Tx, q *dbgen.Queries, p dbgen.ActivityFollowUpPlan, by int64, ref string, day, now time.Time) error {
	notLeft := bad("That is not something of this plan still to be done.")
	if ref == retentionRef {
		if !p.RetentionOn.Valid {
			return notLeft
		}
		if err := q.MovePlanRetention(ctx, dbgen.MovePlanRetentionParams{ID: p.ID, RetentionOn: dayDate(&day)}); err != nil {
			return fmt.Errorf("retention day: %w", err)
		}
	}
	study, err := q.PlanStudy(ctx, dbgen.PlanStudyParams{LearnerID: p.LearnerID, PlanID: int8Of(p.ID)})
	if err != nil {
		return fmt.Errorf("plan study: %w", err)
	}
	for _, r := range study {
		itemRef := r.ResourceRef
		if r.ContentItem != "" {
			itemRef = "item:" + r.ContentItem
		}
		if itemRef != ref {
			continue
		}
		if status := studyItemStatus(r.Status, r.State, r.PastDue); status == itemCancelled || status == itemCompleted {
			return notLeft
		}
		err := studyrecs.MovePlanned(ctx, tx, r.ID, by, day)
		var refusal studyrecs.Refusal
		if errors.As(err, &refusal) {
			return bad("%s", string(refusal))
		}
		return err
	}
	tasks, err := q.PlanFollowUps(ctx, int8Of(p.ID))
	if err != nil {
		return fmt.Errorf("plan follow-ups: %w", err)
	}
	for _, f := range tasks {
		if taskRefOf(f) != ref {
			continue
		}
		return moveFollowUp(ctx, q, f.ID, day, now)
	}
	if ref == retentionRef {
		return nil // a day with no task yet
	}
	return notLeft
}

func (s *Service) plan(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(r, "id")
	if !ok {
		notFound(w)
		return
	}
	out, err := s.store.plan(r.Context(), identity.UserFrom(r.Context()), id)
	write(w, http.StatusOK, out, err)
}

const planHelp = "Send the plan: what to study, the days, the success criteria and the messages."

func (s *Service) savePlan(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(r, "id")
	if !ok {
		notFound(w)
		return
	}
	var in PlanInput
	if err := httpx.DecodeJSON(r, &in); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", planHelp)
		return
	}
	out, err := s.store.savePlan(r.Context(), identity.UserFrom(r.Context()), id, in)
	write(w, http.StatusOK, out, err)
}

func (s *Service) schedulePlan(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(r, "id")
	if !ok {
		notFound(w)
		return
	}
	var in PlanInput
	if err := httpx.DecodeJSON(r, &in); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", planHelp)
		return
	}
	out, err := s.store.schedulePlan(r.Context(), identity.UserFrom(r.Context()), id, in)
	write(w, http.StatusCreated, out, err)
}

func (s *Service) cancelPlan(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(r, "id")
	if !ok {
		notFound(w)
		return
	}
	var in struct {
		Reason string `json:"reason"`
		// Ref is one item to cancel; left out, everything of the plan still to be done is cancelled with it.
		Ref string `json:"ref"`
	}
	if err := httpx.DecodeJSON(r, &in); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Send the reason, and the item to cancel if not the whole plan.")
		return
	}
	out, err := s.store.cancelPlan(r.Context(), identity.UserFrom(r.Context()), id, in.Ref, in.Reason)
	write(w, http.StatusOK, out, err)
}

func (s *Service) reschedulePlan(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(r, "id")
	if !ok {
		notFound(w)
		return
	}
	var in struct {
		Ref string `json:"ref"`
		On  string `json:"on"`
	}
	if err := httpx.DecodeJSON(r, &in); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Send the item and its new day.")
		return
	}
	out, err := s.store.reschedulePlan(r.Context(), identity.UserFrom(r.Context()), id, in.Ref, in.On)
	write(w, http.StatusOK, out, err)
}
