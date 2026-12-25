package activities

import (
	"context"
	"fmt"
	"maps"
	"net/http"
	"slices"
	"strconv"
	"strings"
	"time"

	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/markassist"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

// One teacher may ask for AssistAsks suggestions in AssistWindow: more than a large class in one sitting.
const (
	AssistAsks   = 120
	AssistWindow = time.Hour
)

var errNoAssistant = turnedDown{status: http.StatusServiceUnavailable, code: "no_assistant", msg: "No marking assistant is set up. Mark the work as usual."}

// assistRef names the work as it stands: a hand-in, and its second part once that is in. ActivityClassQueue reads the
// same version.
func assistRef(work Attempt) markassist.Ref {
	version := strconv.Itoa(int(work.Submissions))
	if work.SecondHandedInAt != nil {
		version += "+2"
	}
	return markassist.Ref{Attempt: work.ID, Version: version}
}

// criterionKey is what a criterion is called to the assistant, by its place in the rubric.
func criterionKey(i int) string { return fmt.Sprintf("c%d", i+1) }

// suggest asks the assistant about work waiting to be marked, for a teacher who may mark it, and answers with where
// the suggestion stands. Projects and practicals are judged from what a teacher sees, so it is not asked about them.
func (s *store) suggest(ctx context.Context, user identity.User, id int64) (*markassist.View, error) {
	work, err := s.attempt(ctx, user, id)
	if err != nil {
		return nil, err
	}
	switch {
	case !s.assistant.Available():
		return nil, errNoAssistant
	case work.Activity.Kind != KindIntegration:
		return nil, bad("The assistant reads written work only. Mark this from what you saw.")
	case work.Status != "submitted":
		return nil, bad("This work isn't waiting to be assessed.")
	}
	people, err := markassist.PeopleAround(ctx, dbgen.New(s.pool), work.Learner)
	if err != nil {
		return nil, err
	}
	return s.assistant.Ask(ctx, assistRef(work.Attempt), user.ID, assistWork(work), people)
}

// assistWork is the work as the assistant reads it: the task, the teacher's own guide and the learner's lines, each
// with the place the marking page shows it at. Who did it, and who set it, are not part of it.
func assistWork(work StaffAttempt) markassist.Work {
	a := work.Activity
	out := markassist.Work{Subject: a.SubjectName, Class: a.ClassName, Title: a.Title, Task: nonBlank([]string{a.Scenario, a.SupportingInfo}),
		MarkingGuide: nonBlank([]string{a.TeacherNotes}), Misconceptions: []string{}, Criteria: []markassist.Criterion{}, Lines: []markassist.Line{}, Unread: []string{}}
	out.Task = append(out.Task, situationText(a.Situation)...)
	for i, task := range a.Tasks {
		out.Task = append(out.Task, fmt.Sprintf("Task %d: %s", i+1, task))
	}
	if g := a.TeacherGuide; g != nil {
		for _, step := range stepKeys {
			if text := strings.TrimSpace(g.Expected[step]); text != "" {
				out.MarkingGuide = append(out.MarkingGuide, "Expected at "+step+": "+text)
			}
		}
		for _, r := range g.Results {
			out.MarkingGuide = append(out.MarkingGuide, "Part 2, "+r.Label+": "+r.Value)
		}
		out.MarkingGuide = append(out.MarkingGuide, nonBlank([]string{g.Conclusions})...)
		out.Misconceptions, out.OtherMethods, out.PartMarks = append(out.Misconceptions, g.Misconceptions...), g.OtherMethods, g.PartMarks
	}
	if p := a.SecondPart; p != nil {
		out.Task = append(out.Task, "Part 2: "+p.Prompt)
		out.MarkingGuide = append(out.MarkingGuide, nonBlank([]string{p.TeacherNotes})...)
	}
	for i, c := range a.Rubric.Criteria {
		k := markassist.Criterion{Key: criterionKey(i), Name: c.Name, LooksFor: c.Evidence, Descriptors: map[string]string{
			"further_practice": c.Descriptors.FurtherPractice, "developing": c.Descriptors.Developing, "demonstrating": c.Descriptors.Demonstrating}}
		if c.MaxMarks != nil {
			most := int(*c.MaxMarks)
			k.MaxMarks = &most
		}
		out.Criteria = append(out.Criteria, k)
	}
	add := func(part, place, text string) {
		for _, line := range strings.Split(text, "\n") {
			if line = strings.TrimSpace(line); line != "" {
				out.Lines = append(out.Lines, markassist.Line{Ref: fmt.Sprintf("L%d", len(out.Lines)+1), Part: part, Text: line, Place: place})
			}
		}
	}
	add("Understanding", "understand", work.Understanding)
	add("Plan", "plan", work.Plan)
	for _, l := range work.Working {
		part := "Answer"
		if l.Task != nil {
			part = fmt.Sprintf("Task %d", *l.Task+1)
		}
		add(part, fmt.Sprintf("%s:%d", l.Part, l.Line), l.Text)
	}
	if w := work.Work; w != nil {
		for _, r := range w.Solve.References {
			add(fmt.Sprintf("From the book, page %d", r.Page), "solve", r.Says)
		}
		for _, q := range workReflect {
			add(q.Label, "reflect", w.Reflect[q.Key])
		}
	}
	for _, kind := range slices.Sorted(maps.Keys(work.Evidence)) {
		add("Evidence: "+strings.ReplaceAll(kind, "_", " "), "evidence:"+kind, work.Evidence[kind].Text)
	}
	if work.SecondHandedInAt != nil {
		add("Part 2", "part2", work.SecondResponse)
	}
	for _, f := range work.Files {
		if place := placeName(f.Place); !slices.Contains(out.Unread, place) {
			out.Unread = append(out.Unread, place)
		}
	}
	return out
}

// situationText is the situation's table, a row to a line.
func situationText(s *Situation) []string {
	if s == nil {
		return nil
	}
	var out []string
	for _, r := range s.Rows {
		cells := []string{r.Label}
		for i, c := range r.Cells {
			if i < len(s.Columns) {
				cells = append(cells, s.Columns[i].Label+" "+cellText(c))
			}
		}
		out = append(out, strings.Join(cells, ", "))
	}
	return out
}

func cellText(c Cell) string {
	if c.Amount == nil {
		return c.Text
	}
	return strings.TrimSpace(fmt.Sprintf("%s %d %s", c.Currency, *c.Amount, c.Text))
}

// placeName is a box of the work in the marking page's words.
func placeName(place string) string {
	box, number, _ := boxOf(place)
	switch box {
	case "task":
		return fmt.Sprintf("Task %d", number)
	case "part2":
		return fmt.Sprintf("Part 2, question %d", number)
	}
	return "What information matters"
}

// decideSuggestion records what the teacher did with the suggestion as they mark the work. Work returned for
// improvement carries no marks, so only setting the suggestion aside is a decision there.
func decideSuggestion(ctx context.Context, q *dbgen.Queries, work StaffAttempt, by int64, in AssessmentInput) error {
	if in.Suggestion == nil || in.Outcome != "assessed" && !in.Suggestion.Rejected {
		return nil
	}
	final := make(map[string]int, len(in.Criteria))
	for i, c := range work.Activity.Rubric.Criteria {
		at := slices.IndexFunc(in.Criteria, func(r CriterionResult) bool { return r.CriterionID == c.ID })
		if at >= 0 && in.Criteria[at].Marks != nil {
			final[criterionKey(i)] = int(*in.Criteria[at].Marks)
		}
	}
	return markassist.Decide(ctx, q, assistRef(work.Attempt), by, in.Suggestion, final)
}

func (s *Service) suggest(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(r, "id")
	if !ok {
		notFound(w)
		return
	}
	out, err := s.store.suggest(r.Context(), identity.UserFrom(r.Context()), id)
	write(w, http.StatusAccepted, out, err)
}
