package teachergrading

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"fmt"
	"net/http"
	"slices"
	"strings"
	"time"

	"github.com/O-Mario88/maple-online-School/api/internal/assignmentwork"
	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/markassist"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
	"github.com/O-Mario88/maple-online-School/api/internal/solutiontext"
	"github.com/O-Mario88/maple-online-School/api/internal/workrubric"
)

const (
	assistAsks   = 120
	assistWindow = time.Hour
	// wholeWork is the one criterion of work set without a rubric.
	wholeWork = "total"
)

// assistRef names a hand-in as it stands: work handed in again has other answers, so an old suggestion is not its own.
func assistRef(submission int64, answers []byte) markassist.Ref {
	sum := sha256.Sum256(answers)
	return markassist.Ref{Submission: submission, Version: hex.EncodeToString(sum[:16])}
}

// suggest asks the assistant about a hand-in that has no mark yet, for the teacher who set the work.
func (h *Handler) suggest(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	user, sub, ok := h.openedWork(w, r)
	if !ok {
		return
	}
	if !h.assistant.Available() {
		httpx.WriteError(w, http.StatusServiceUnavailable, "no_assistant", "No marking assistant is set up. Mark the work as usual.")
		return
	}
	q := dbgen.New(h.pool)
	set, err := q.AssignmentForAssist(ctx, sub.id)
	if err != nil {
		failed(w, fmt.Errorf("read the work to suggest marks for: %w", err))
		return
	}
	if set.Graded {
		refuse(w, "This work is already marked.")
		return
	}
	lines, err := workrubric.Of(ctx, h.pool, sub.assessment)
	if err != nil {
		failed(w, err)
		return
	}
	people, err := markassist.PeopleAround(ctx, q, set.StudentID)
	if err != nil {
		failed(w, err)
		return
	}
	view, err := h.assistant.Ask(ctx, assistRef(sub.id, set.AnswersData), user.ID, assistWork(set, lines, sub.maxScore), people)
	if err != nil {
		failed(w, err)
		return
	}
	httpx.WriteJSON(w, http.StatusAccepted, view)
}

// assistWork is a hand-in as the assistant reads it. Who did it, and who set it, are not part of it.
func assistWork(set dbgen.AssignmentForAssistRow, rubric []workrubric.Line, maxScore int) markassist.Work {
	out := markassist.Work{Subject: set.Subject, Class: set.ClassName, Title: set.Title, Task: []string{}, MarkingGuide: []string{},
		Misconceptions: []string{}, OtherMethods: true, PartMarks: true, Criteria: []markassist.Criterion{}, Lines: []markassist.Line{}, Unread: []string{}}
	if set.Topic != "" {
		out.Task = append(out.Task, "Topic: "+set.Topic)
	}
	if set.Instructions != "" {
		out.Task = append(out.Task, set.Instructions)
	}
	for _, l := range rubric {
		out.Criteria = append(out.Criteria, markassist.Criterion{Key: l.Key, Name: l.Name, LooksFor: l.Description, MaxMarks: &l.MaxMarks})
	}
	if len(rubric) == 0 {
		out.Criteria = append(out.Criteria, markassist.Criterion{Key: wholeWork, Name: "The whole piece of work", MaxMarks: &maxScore})
	}
	add := func(part, place, text string) {
		for _, line := range strings.Split(text, "\n") {
			if line = strings.TrimSpace(line); line != "" {
				out.Lines = append(out.Lines, markassist.Line{Ref: fmt.Sprintf("L%d", len(out.Lines)+1), Part: part, Text: line, Place: place})
			}
		}
	}
	answer := parseAnswersData(set.AnswersData)
	if answer.solution == "" {
		add("Answer", "answer", answer.answerText)
	}
	add("Solution", "solution", solutiontext.Plain(solutiontext.Parse(answer.solution)))
	for i, s := range answer.steps {
		part, place := fmt.Sprintf("Question %d", i+1), fmt.Sprintf("step:%d", i)
		add(part, place, s.Question)
		add(part, place, s.Working)
		add(part, place, s.Answer)
	}
	add("Code", "code", answer.code)
	add("Final answer", "final_answer", answer.finalAnswer)
	if answer.unread() {
		out.Unread = append(out.Unread, "The hand-in")
	}
	return out
}

// unread reports whether the work holds a picture or a file whose words are not in what is sent. The document made of
// typed work holds the same words, beside any graph drawn.
func (a parsedAnswer) unread() bool {
	if len(a.files) == 0 {
		return a.filename != "" || a.graph != ""
	}
	return a.graph != "" || slices.ContainsFunc(a.files, func(f assignmentwork.File) bool { return !f.OfTypedWords() })
}

// decideSuggestion records what the teacher did with the suggestion as the mark is released.
func decideSuggestion(ctx context.Context, q *dbgen.Queries, teacher int64, sub handIn, in markIn) error {
	if in.Suggestion == nil {
		return nil
	}
	set, err := q.AssignmentForAssist(ctx, sub.id)
	if err != nil {
		return fmt.Errorf("read the work a suggestion was for: %w", err)
	}
	final := in.RubricScores
	if !workrubric.Given(final) {
		final = map[string]int{wholeWork: in.Score}
	}
	return markassist.Decide(ctx, q, assistRef(sub.id, set.AnswersData), teacher, in.Suggestion, final)
}
