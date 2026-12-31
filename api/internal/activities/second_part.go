package activities

import (
	"context"
	"encoding/json"
	"fmt"
	"strings"

	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

// An activity may carry a second part: a changed condition the learner meets only after their first answer is handed
// in (docs/learning-framework.md, section 4, step 6). It is written with the activity, so it is fixed once a learner
// starts, as the task is. The criteria marked for it assess it, in the one assessment of the work.

const (
	maxSecondPart     = 2000
	maxSecondResponse = 8000
)

// SecondPartInput is an activity's second part as a teacher writes it.
type SecondPartInput struct {
	Prompt       string `json:"prompt"`
	TeacherNotes string `json:"teacher_notes"`
	// Detail is the condition that changed and the questions the second part asks, for the activity page; a second
	// part that is its prompt alone sends null.
	Detail *SecondPartDetail `json:"detail"`
}

// SecondPart is an activity's second part. Staff read it whole; a learner gets it without the teacher's notes, and
// only once their first answer has been handed in.
type SecondPart struct {
	Prompt       string `json:"prompt"`
	TeacherNotes string `json:"teacher_notes"`
	// Detail is the condition that changed and the second part's questions; null for one that is its prompt alone.
	Detail *SecondPartDetail `json:"detail"`
}

// checkSecondPart cleans an activity's second part and checks it against the rubric: a second part has criteria of
// its own and leaves some for the first answer, and a criterion is marked for a second part only when there is one.
func checkSecondPart(in ActivityInput, kind string) (ActivityInput, error) {
	marked := 0
	for _, c := range in.Rubric.Criteria {
		if c.SecondPart {
			marked++
		}
	}
	if in.SecondPart == nil {
		if marked > 0 {
			return in, bad("A criterion is marked for a second part the activity doesn't have. Add the second part or unmark the criterion.")
		}
		return in, nil
	}
	part := SecondPartInput{Prompt: strings.TrimSpace(in.SecondPart.Prompt), TeacherNotes: strings.TrimSpace(in.SecondPart.TeacherNotes)}
	switch {
	case kind == KindProject:
		return in, bad("Only an Activity of Integration or a practical has a second part.")
	case part.Prompt == "":
		return in, bad("Say what the second part asks.")
	case len(part.Prompt) > maxSecondPart:
		return in, bad("Keep what the second part asks under %d characters.", maxSecondPart)
	case len(part.TeacherNotes) > maxSecondPart:
		return in, bad("Keep the notes on the second part under %d characters.", maxSecondPart)
	case marked == 0:
		return in, bad("Mark at least one criterion as assessing the second part.")
	case marked == len(in.Rubric.Criteria):
		return in, bad("Keep at least one criterion for the first answer.")
	}
	detail, err := checkDetail(in.SecondPart.Detail)
	if err != nil {
		return in, err
	}
	part.Detail = detail
	in.SecondPart = &part
	return in, nil
}

// secondPartText is the second part as the activity's row holds it: empty for an activity with none.
func secondPartText(in ActivityInput) (prompt, notes string) {
	if in.SecondPart == nil {
		return "", ""
	}
	return in.SecondPart.Prompt, in.SecondPart.TeacherNotes
}

// pageJSON is what the activity's row holds for the learner's activity page: the situation's table and the second
// part's questions, each null where the activity has none.
func pageJSON(in ActivityInput) (situation, detail []byte, err error) {
	if in.Situation != nil {
		if situation, err = json.Marshal(in.Situation); err != nil {
			return nil, nil, fmt.Errorf("encode the situation's table: %w", err)
		}
	}
	if in.SecondPart != nil && in.SecondPart.Detail != nil {
		if detail, err = json.Marshal(in.SecondPart.Detail); err != nil {
			return nil, nil, fmt.Errorf("encode the second part's questions: %w", err)
		}
	}
	return situation, detail, nil
}

// forLearner is the activity as a learner may read it: never the teacher's notes, and the second part with the
// criteria that assess it only once their first answer has been handed in. That it has a second part, and what the
// whole is marked out of, the learner may know from the start (HasSecondPart, TotalMarks): the activity page shows
// a locked Part 2 and the marks. What the second part asks stays out until then.
func forLearner(a Activity, handedIn bool) Activity {
	a = withoutTeachersForm(a)
	if a.SecondPart == nil {
		return a
	}
	if handedIn {
		a.SecondPart = &SecondPart{Prompt: a.SecondPart.Prompt, Detail: a.SecondPart.Detail}
		return a
	}
	a.SecondPart = nil
	first := make([]Criterion, 0, len(a.Rubric.Criteria))
	for _, c := range a.Rubric.Criteria {
		if !c.SecondPart {
			first = append(first, c)
		}
	}
	a.Rubric.Criteria = first
	return a
}

// secondPartOpen says whether the learner may still answer the second part. Before their first answer is handed in
// there is nothing of it they may know, so it is not found, as it is for an activity without one.
func secondPartOpen(a Activity, work dbgen.ActivityAttempt) error {
	switch {
	case a.SecondPart == nil || work.Submissions < 1:
		return errNotFound
	case work.SecondSubmittedAt.Valid:
		return bad("You've handed in the second part, so it can't be changed.")
	case work.Status == "assessed":
		return bad("Your teacher has assessed this work, so the second part is closed.")
	}
	return nil
}

// saveSecondPart keeps the learner's answer to the second part. read is the revision the device last read, as for
// a draft of the first answer.
func (s *store) saveSecondPart(ctx context.Context, p Place, id int64, response string, answers []PartAnswer, read *int32) (LearnerView, error) {
	return s.change(ctx, p, id, func(q *dbgen.Queries, a Activity, work dbgen.ActivityAttempt) error {
		if err := secondPartOpen(a, work); err != nil {
			return err
		}
		if read != nil && *read != work.Revision {
			return errStale
		}
		// A second part that asks questions is answered question by question, and the server writes the answers out
		// in words for the teacher; one that is its prompt alone takes one answer.
		var stored []byte
		if d := a.SecondPart.Detail; d != nil {
			if answers == nil {
				return bad("Answer each of the second part's questions on the activity's page.")
			}
			clean, err := checkAnswers(d.Questions, answers)
			if err != nil {
				return err
			}
			if stored, err = marshal(clean); err != nil {
				return err
			}
			response = secondText(d.Questions, clean)
		}
		response = strings.TrimSpace(response)
		if len(response) > maxSecondResponse {
			return bad("Keep your answer to the second part under %d characters.", maxSecondResponse)
		}
		if err := q.SaveSecondPart(ctx, dbgen.SaveSecondPartParams{ID: work.ID, Response: response, Answers: stored}); err != nil {
			return fmt.Errorf("save the second part: %w", err)
		}
		return nil
	})
}

// submitSecondPart hands in the learner's saved answer to the second part, which locks it.
func (s *store) submitSecondPart(ctx context.Context, p Place, id int64) (LearnerView, error) {
	return s.change(ctx, p, id, func(q *dbgen.Queries, a Activity, work dbgen.ActivityAttempt) error {
		if err := secondPartOpen(a, work); err != nil {
			return err
		}
		if d := a.SecondPart.Detail; d != nil {
			answers, err := answersOf(work.SecondAnswers)
			if err != nil {
				return err
			}
			if err := answersReady(d.Questions, answers); err != nil {
				return err
			}
		} else if strings.TrimSpace(work.SecondResponse) == "" {
			return bad("Write your answer to the second part before you hand it in.")
		}
		if err := q.SubmitSecondPart(ctx, work.ID); err != nil {
			return fmt.Errorf("hand in the second part: %w", err)
		}
		return tellHandedIn(ctx, q, work.ID, "Second part handed in: ", " handed in the second part of this work.")
	})
}
