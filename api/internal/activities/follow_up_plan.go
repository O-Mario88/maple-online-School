package activities

import (
	"slices"
	"strconv"
	"strings"
	"time"
)

// A teacher's follow-up plan for a piece of assessed work (Edwin's marking workspace of 24 December 2026, section
// 10). The plan is the teacher's decision: Maple names the gap from the assessment and offers what fits it, and
// nothing reaches the learner until the teacher schedules the plan.

// What a plan's status reads as.
const (
	planDraft     = "draft"
	planScheduled = "scheduled"
	planCancelled = "cancelled"
	// planFinished is a scheduled plan with nothing left to be done that gave way to the next plan.
	planFinished = "finished"
)

// Where an item of a plan stands, in the words the marking workspace shows.
const (
	itemScheduled  = "scheduled"
	itemInProgress = "in_progress"
	itemSubmitted  = "submitted"
	itemCompleted  = "completed"
	itemAssessed   = "assessed"
	itemCancelled  = "cancelled"
	itemUpcoming   = "upcoming"
	itemOverdue    = "overdue"
)

// retentionRef names a plan's retention review: the unseen task that opens on its day, or the day alone where Maple had
// no task left for it. The teacher is then told on the day.
const retentionRef = "retention"

const (
	maxPlanResources = 12
	maxPlanCriteria  = 10
	maxPlanCriterion = 200
	// maxPlanCriteriaText is the most a study recommendation's criterion holds.
	maxPlanCriteriaText = 2000
	maxPlanWords        = 500
	maxPlanMessage      = 1000
	maxPlanSubtopic     = 200
	// planStudyMinutes is the time a resource is set for where nothing says how long it takes.
	planStudyMinutes = 15
	// planQuestionMinutes is how long a question of an exercise is given.
	planQuestionMinutes = 2
	// planSquadMinutes is how long a squad's session is given.
	planSquadMinutes = 30
	// maxStudyMinutes is the most a study recommendation may ask for.
	maxStudyMinutes = 600
	// planMinGap is the soonest the unseen task opens after the first work was handed in. Inside a plan the learner
	// studies first, so the task may come sooner than a follow-up scheduled on its own; whether it counts as a
	// delayed check is the analytics' rule, by the days between the two hand-ins.
	planMinGap = day
)

// PlanKinds are the kinds of follow-up a teacher may choose, as the design lists them.
var PlanKinds = []string{"video_lesson", "recorded_lesson", "book", "exercise", "assignment", "past_paper", "practical", "study_squad",
	"individual_tutoring", "oral_assessment", "independent_reassessment", "retention_assessment", "real_life_challenge"}

// PlanPriorities are how pressing a plan is.
var PlanPriorities = []string{"low", "normal", "high"}

// What a plan may be asked to tell or add to.
const (
	noticeLearner  = "notify_learner"
	noticeCalendar = "learner_calendar"
	noticePlan     = "learning_plan"
	noticeQueue    = "teacher_queue"
	noticeParent   = "notify_parent"
	noticeSquad    = "squad_session"
)

// PlanNotices are the ticks the design offers, in its order.
var PlanNotices = []string{noticeLearner, noticeCalendar, noticePlan, noticeQueue, noticeParent, noticeSquad}

// PlanInput is a follow-up plan as the teacher writes it.
type PlanInput struct {
	Subtopic     string   `json:"subtopic"`
	Difficulty   string   `json:"difficulty"`
	Intervention string   `json:"intervention"`
	Kinds        []string `json:"kinds"`
	Priority     string   `json:"priority"`
	Compulsory   bool     `json:"compulsory"`
	// Resources are what the learner studies and the unseen task, each by the reference it was offered under.
	Resources       []string `json:"resources"`
	StartsOn        *string  `json:"starts_on"`
	DueOn           *string  `json:"due_on"`
	ReassessOn      *string  `json:"reassess_on"`
	RetentionOn     *string  `json:"retention_on"`
	SuccessCriteria []string `json:"success_criteria"`
	LearnerMessage  string   `json:"learner_message"`
	ParentGuidance  string   `json:"parent_guidance"`
	Notices         []string `json:"notices"`
}

// planDays are a plan's days once read.
type planDays struct {
	starts, due, reassess, retention *time.Time
}

// resourceRef reads a reference a resource was offered under: its kind and the id after the colon.
func resourceRef(ref string) (kind, id string, ok bool) {
	kind, id, ok = strings.Cut(ref, ":")
	if !ok || id == "" || !slices.Contains([]string{"item", "exercise", "squad", "task"}, kind) {
		return "", "", false
	}
	if kind != "item" {
		if n, err := strconv.ParseInt(id, 10, 64); err != nil || n <= 0 {
			return "", "", false
		}
	}
	return kind, id, true
}

// taskOf is the unseen task among a plan's resources, or 0.
func taskOf(resources []string) int64 {
	for _, ref := range resources {
		if kind, id, ok := resourceRef(ref); ok && kind == "task" {
			n, _ := strconv.ParseInt(id, 10, 64)
			return n
		}
	}
	return 0
}

func trimmed(words []string) []string {
	out := make([]string, 0, len(words))
	for _, w := range words {
		if w = strings.TrimSpace(w); w != "" {
			out = append(out, w)
		}
	}
	return out
}

func subsetOf(chosen, offered []string) bool {
	for _, c := range chosen {
		if !slices.Contains(offered, c) {
			return false
		}
	}
	return true
}

// CheckPlanDraft cleans a plan and checks what must hold even of a draft: its words fit, its choices are ones the
// design offers, and its days are days. A draft may be unfinished.
func CheckPlanDraft(in PlanInput) (PlanInput, planDays, error) {
	in.Subtopic, in.Difficulty, in.Intervention = strings.TrimSpace(in.Subtopic), strings.TrimSpace(in.Difficulty), strings.TrimSpace(in.Intervention)
	in.LearnerMessage, in.ParentGuidance = strings.TrimSpace(in.LearnerMessage), strings.TrimSpace(in.ParentGuidance)
	in.Kinds, in.Notices, in.Resources = trimmed(in.Kinds), trimmed(in.Notices), trimmed(in.Resources)
	in.SuccessCriteria = trimmed(in.SuccessCriteria)
	if in.Priority = strings.TrimSpace(in.Priority); in.Priority == "" {
		in.Priority = "normal"
	}
	var days planDays
	switch {
	case len(in.Subtopic) > maxPlanSubtopic:
		return in, days, bad("Keep the subtopic under %d characters.", maxPlanSubtopic)
	case len(in.Difficulty) > maxPlanWords || len(in.Intervention) > maxPlanWords:
		return in, days, bad("Keep the difficulty and the intervention under %d characters each.", maxPlanWords)
	case len(in.LearnerMessage) > maxPlanMessage || len(in.ParentGuidance) > maxPlanMessage:
		return in, days, bad("Keep each message under %d characters.", maxPlanMessage)
	case !subsetOf(in.Kinds, PlanKinds):
		return in, days, bad("Choose the follow-up types from the list.")
	case !slices.Contains(PlanPriorities, in.Priority):
		return in, days, bad("Choose a priority: low, normal or high.")
	case !subsetOf(in.Notices, PlanNotices):
		return in, days, bad("Choose the notifications from the list.")
	case len(in.SuccessCriteria) > maxPlanCriteria:
		return in, days, bad("Use at most %d success criteria.", maxPlanCriteria)
	case len(in.Resources) > maxPlanResources:
		return in, days, bad("Choose at most %d resources.", maxPlanResources)
	}
	for _, c := range in.SuccessCriteria {
		if len(c) > maxPlanCriterion {
			return in, days, bad("Keep each success criterion under %d characters.", maxPlanCriterion)
		}
	}
	// The criteria travel with each thing to study as one text, which has its own limit.
	if len(strings.Join(in.SuccessCriteria, " ")) > maxPlanCriteriaText {
		return in, days, bad("Keep the success criteria under %d characters in all.", maxPlanCriteriaText)
	}
	tasks := 0
	for i, ref := range in.Resources {
		kind, _, ok := resourceRef(ref)
		if !ok || slices.Contains(in.Resources[:i], ref) {
			return in, days, bad("Choose the resources from those offered, each once.")
		}
		if kind == "task" {
			tasks++
		}
	}
	if tasks > 1 {
		return in, days, bad("A plan has one independent task. Choose one.")
	}
	for _, d := range []struct {
		text *string
		into **time.Time
	}{{in.StartsOn, &days.starts}, {in.DueOn, &days.due}, {in.ReassessOn, &days.reassess}, {in.RetentionOn, &days.retention}} {
		if d.text == nil || strings.TrimSpace(*d.text) == "" {
			continue
		}
		on, err := time.Parse(time.DateOnly, strings.TrimSpace(*d.text))
		if err != nil {
			return in, days, bad("Dates are YYYY-MM-DD.")
		}
		*d.into = &on
	}
	return in, days, nil
}

// CheckPlan is what must hold of a plan that is scheduled: something to do, days in order, and how the teacher will
// know it worked. handedIn is when the first work was handed in and today the school's day.
func CheckPlan(in PlanInput, days planDays, handedIn, today time.Time) error {
	task := taskOf(in.Resources) != 0
	switch {
	case len(in.Resources) == 0:
		return bad("Choose at least one resource or the independent task.")
	case len(in.SuccessCriteria) == 0:
		return bad("Say how you will know the follow-up worked: give at least one success criterion.")
	case days.starts == nil || days.due == nil:
		return bad("Give the start date and the completion deadline.")
	case days.starts.Before(today):
		return bad("The start date has passed.")
	case days.due.Before(*days.starts):
		return bad("The completion deadline comes on or after the start date.")
	case task && days.reassess == nil:
		return bad("Give the day of the independent reassessment.")
	case !task && days.reassess != nil:
		return bad("Choose the independent task for the reassessment day, or leave the day out.")
	case task && days.reassess.Before(*days.due):
		return bad("The reassessment comes on or after the completion deadline, once the learner has studied.")
	case task && days.reassess.Before(dayOf(handedIn.Add(planMinGap))):
		return bad("The reassessment comes at least a day after the work was handed in.")
	case days.retention != nil && !days.retention.After(latest(*days.due, days.reassess)):
		return bad("The retention review comes after the rest of the plan.")
	case days.retention != nil && days.retention.After(dayOf(handedIn.Add(retentionMaxGap))):
		return bad("The retention review comes within %d days of the work being handed in.", int(retentionMaxGap/day))
	}
	return nil
}

func latest(a time.Time, b *time.Time) time.Time {
	if b != nil && b.After(a) {
		return *b
	}
	return a
}

// dayOf is the calendar day a moment falls on in the school's time, as a date.
func dayOf(at time.Time) time.Time {
	y, m, d := at.In(schoolTime).Date()
	return time.Date(y, m, d, 0, 0, 0, 0, time.UTC)
}

// startOf is when a calendar day begins in the school's time.
func startOf(on time.Time) time.Time {
	return time.Date(on.Year(), on.Month(), on.Day(), 0, 0, 0, 0, schoolTime)
}

// schoolTime is the time the schools Maple serves today keep (East Africa Time).
var schoolTime = time.FixedZone("EAT", 3*60*60)

// studyItemStatus reads a plan's recommendation as the workspace shows it. Study the learner says they finished is
// completed: nothing of it is handed in, so nothing waits for the teacher. Whether it helped is what the unseen task
// shows, not the study.
func studyItemStatus(status, state string, pastDue bool) string {
	switch {
	case status != "active" || state == "removed":
		return itemCancelled
	case slices.Contains([]string{"attempted", "awaiting_marking", "reassessed", "retained"}, state):
		return itemCompleted
	case state == "started" || state == "blocked":
		return itemInProgress
	case pastDue:
		return itemOverdue
	}
	return itemScheduled
}

// taskItemStatus reads a plan's unseen task as the workspace shows it. A window that closed with nothing handed in
// is overdue, which is not a failed assessment.
func taskItemStatus(stored string, opened, pastDue bool, workStatus string) string {
	switch followUpStatus(stored, opened, pastDue) {
	case planCancelled:
		return itemCancelled
	case followUpMissed:
		return itemOverdue
	case "completed", "completed_late":
		if workStatus == followUpAssessed {
			return itemAssessed
		}
		return itemSubmitted
	case followUpOpen:
		if workStatus != "" {
			return itemInProgress
		}
	}
	return itemScheduled
}
