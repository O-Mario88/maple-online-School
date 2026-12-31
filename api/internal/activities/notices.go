package activities

import (
	"context"
	"fmt"

	"github.com/O-Mario88/maple-online-School/api/internal/inbox"
	"github.com/O-Mario88/maple-online-School/api/internal/learnerlink"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

const (
	assessedKind = "grade"
	// As an assignment handed in (worknotes).
	handedInKind        = "submission"
	activityMarkingLink = "/teach/grading?tab=activities"
	corrected           = "corrected"
	// A parent of several children lands on the child the notice is about, where their assessed work is shown.
	parentProgressLink = "/family/academics?tab=skill-tree&learner="
)

// noticeWords is what each outcome of an assessment says: to the learner, and of them to their parents.
type noticeWords struct{ learnerTitle, learnerBody, parentTitle, parentBody string }

var words = map[string]noticeWords{
	"assessed": {"Assessed: ", " assessed your work. Open it to read the feedback.",
		"'s work is assessed: ", " assessed this work."},
	"returned": {"Returned to improve: ", " sent your work back so you can improve it. Read the feedback, then hand it in again.",
		"'s work was returned to improve: ", " sent this work back with feedback, to improve and hand in again."},
	corrected: {"Assessment changed: ", " corrected the assessment of your work. Open it to read what changed.",
		"'s assessment changed: ", " corrected the assessment of this work."},
}

// workNotice is the work a notice is about.
type workNotice struct {
	kind  string
	tasks bool
	// class is the learner's class the subject is read through; 0 when none of theirs covers it.
	class    int64
	subject  int64
	activity int64
	outcome  string
}

// link opens the work where the learner does it: an activity answered task by task has its own page, and everything
// else opens in its subject.
func (n workNotice) link() string {
	key := fmt.Sprintf("subject-%d", n.subject)
	if n.class != 0 {
		key = fmt.Sprintf("class-%d", n.class)
	}
	w := learnerlink.Work{Kind: n.kind, Tasks: n.tasks, Subject: key, Activity: n.activity}
	if w.HasPage() && n.outcome != "returned" {
		return w.Link() + "?tab=results"
	}
	return w.Link()
}

// tellHandedIn tells whoever marks the work that it is waiting for them (audit A24).
func tellHandedIn(ctx context.Context, q *dbgen.Queries, attempt int64, title, did string) error {
	d, err := q.AssessedWorkDetails(ctx, dbgen.AssessedWorkDetailsParams{Attempt: attempt})
	if err != nil {
		return fmt.Errorf("read the handed-in work: %w", err)
	}
	name, err := q.UserFullName(ctx, d.LearnerID)
	if err != nil {
		return fmt.Errorf("who handed it in: %w", err)
	}
	markers, err := q.WorkMarkers(ctx, attempt)
	if err != nil {
		return fmt.Errorf("who marks the work: %w", err)
	}
	for _, teacher := range markers {
		if err := inbox.Notify(ctx, q, teacher, inbox.Note{Kind: handedInKind, Title: title + d.Title, Body: name + did, Link: activityMarkingLink}); err != nil {
			return err
		}
	}
	return nil
}

// tellMember tells a learner, and nobody else, something about their work.
func tellMember(ctx context.Context, q *dbgen.Queries, attempt, teacher int64, title, body string) error {
	d, err := q.AssessedWorkDetails(ctx, dbgen.AssessedWorkDetailsParams{Attempt: attempt, Teacher: teacher})
	if err != nil {
		return fmt.Errorf("read the work: %w", err)
	}
	n := workNotice{kind: d.Kind, tasks: d.HasTasks, class: d.ClassID, subject: d.SubjectID, activity: d.ActivityID}
	return inbox.Notify(ctx, q, d.LearnerID, inbox.Note{Kind: projectNoticeKind, Title: title + d.Title, Body: d.Teacher + body, Link: n.link()})
}

// tellAssessed tells a learner and their approved parents that a teacher assessed, returned or corrected their work
// (audit F-33). The caller adds it in the transaction that does so. It gives no level, mark or reason: those are read
// on the work itself.
func tellAssessed(ctx context.Context, q *dbgen.Queries, attempt, teacher int64, outcome string) error {
	d, err := q.AssessedWorkDetails(ctx, dbgen.AssessedWorkDetailsParams{Attempt: attempt, Teacher: teacher})
	if err != nil {
		return fmt.Errorf("read the assessed work: %w", err)
	}
	n := workNotice{kind: d.Kind, tasks: d.HasTasks, class: d.ClassID, subject: d.SubjectID, activity: d.ActivityID, outcome: outcome}
	w := words[outcome]
	if err := inbox.Notify(ctx, q, d.LearnerID, inbox.Note{Kind: assessedKind, Title: w.learnerTitle + d.Title, Body: d.Teacher + w.learnerBody, Link: n.link()}); err != nil {
		return err
	}
	return inbox.NotifyParents(ctx, q, d.LearnerID, inbox.Note{Kind: assessedKind, Title: d.Learner + w.parentTitle + d.Title,
		Body: d.Teacher + w.parentBody, Link: fmt.Sprintf("%s%d", parentProgressLink, d.LearnerID)})
}

// reviewWords is what a teacher's review of a team's work under way says to each member.
var reviewWords = map[string]struct{ title, body string }{
	"proposal approved":    {"Proposal approved: ", " approved the proposal. The milestones are open."},
	"proposal returned":    {"Proposal returned: ", " sent the proposal back. Read the feedback, then send it again."},
	"milestone accepted":   {"Milestone accepted: ", " accepted a milestone. Open the project to read the feedback."},
	"milestone needs_work": {"Milestone returned: ", " asked for more work on a milestone. Read the feedback, then hand it in again."},
}

// tellTeam tells every member what a teacher decided about the team's proposal or milestone.
func tellTeam(ctx context.Context, q *dbgen.Queries, team, teacher int64, stage, decision string) error {
	members, err := q.TeamMembers(ctx, team)
	if err != nil {
		return fmt.Errorf("team members: %w", err)
	}
	w := reviewWords[stage+" "+decision]
	for _, m := range members {
		if err := tellMember(ctx, q, m.AttemptID, teacher, w.title, w.body); err != nil {
			return err
		}
	}
	return nil
}

// tellJoined tells each learner newly in a group that they are, which is how a group project reaches them.
func tellJoined(ctx context.Context, q *dbgen.Queries, attempts []int64, teacher int64, group string) error {
	for _, attempt := range attempts {
		if err := tellMember(ctx, q, attempt, teacher, "Group project: ", " put you in “"+group+"”. Your own part is assessed apart from the group's."); err != nil {
			return err
		}
	}
	return nil
}
