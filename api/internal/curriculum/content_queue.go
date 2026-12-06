package curriculum

import (
	"slices"

	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

// The content development queue's judgements (docs/curriculum-cbc.md, 7b): which cells of the coverage matrix are
// gaps, and where a task stands, read from the library item that answers it.

// teacherKinds are the kinds a teacher supplies through Maple's library, so the kinds a task asks for. Exercises,
// Activities of Integration, project work and practicals are written by Maple's platform admins, and past-paper
// questions come from UNEB papers.
var teacherKinds = []string{"books", "notes", "videos", "assignments", "assessments"}

// gapStatuses are the cells that need work. Under review and draft are already being worked on; not applicable never is.
var gapStatuses = []string{"missing", "partial", "requires_update"}

// kindLabels name a kind in a sentence.
var kindLabels = map[string]string{
	"books": "books and chapters", "notes": "notes", "videos": "recorded lessons", "exercises": "exercises",
	"assignments": "assignments", "paper_questions": "past-paper questions", "integration": "Activities of Integration",
	"projects": "project work", "practicals": "practicals", "assessments": "assessment resources",
}

// Task stages, from the stored status and the answering item.
const (
	stageAssigned         = "assigned"
	stageInReview         = "in_review"
	stageChangesRequested = "changes_requested"
	stagePublished        = "published"
	stageDeclined         = "declined"
	stageCancelled        = "cancelled"
)

// stageOf is where a task stands: closed as stored, else as its item stands in Maple's academic review (6c). An item
// published but not yet academically approved still waits.
func stageOf(t dbgen.ContentTasksRow) string {
	switch {
	case t.Status == "declined":
		return stageDeclined
	case t.Status == "cancelled":
		return stageCancelled
	case t.ItemID == "":
		return stageAssigned
	case t.ItemStatus == "published" && t.ItemApproved:
		return stagePublished
	case t.ItemStatus == "rejected":
		return stageChangesRequested
	case t.ItemStatus == "under_review", t.ItemStatus == "published":
		return stageInReview
	}
	return stageAssigned
}

// active says a task still holds its topic's kind: open and not yet published.
func active(stage string) bool {
	return stage == stageAssigned || stage == stageInReview || stage == stageChangesRequested
}

// gapRef is one topic's kind.
type gapRef struct {
	topic int64
	kind  string
}

// gapsOf lists a subject's gaps in the matrix's order, each with the outcomes it leaves uncovered and the task working
// on it, if any.
func gapsOf(topics []TopicCoverage, outcomes map[int64][]coverageOutcome, tasks map[gapRef]*ContentTaskBrief) []ContentGap {
	out := []ContentGap{}
	for _, t := range topics {
		for _, c := range t.Cells {
			if !slices.Contains(gapStatuses, c.Status) {
				continue
			}
			out = append(out, ContentGap{TopicID: t.ID, TopicName: t.Name, Kind: c.Kind, Status: c.Status,
				Outcomes: outcomesByID(outcomes[t.ID], c.uncovered), Assignable: slices.Contains(teacherKinds, c.Kind),
				Task: tasks[gapRef{t.ID, c.Kind}]})
		}
	}
	return out
}

func outcomesByID(all []coverageOutcome, ids []int64) []ContentOutcome {
	out := []ContentOutcome{}
	for _, o := range all {
		if slices.Contains(ids, o.ID) {
			out = append(out, ContentOutcome{ID: o.ID, Code: o.Code, Description: o.Description})
		}
	}
	return out
}

// cellFor finds a topic's kind in a subject's matrix.
func cellFor(topics []TopicCoverage, topic int64, kind string) (CoverageCell, bool) {
	for _, t := range topics {
		if t.ID != topic {
			continue
		}
		for _, c := range t.Cells {
			if c.Kind == kind {
				return c, true
			}
		}
	}
	return CoverageCell{}, false
}
