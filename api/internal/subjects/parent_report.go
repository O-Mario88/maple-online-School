package subjects

// A parent's report of each approved child's progress (docs/curriculum-cbc.md, 7d; specification §53). It is the
// child's own progress (7c), worked out for them, without what is theirs alone: their reflections, answers and
// portfolio stay with them, and their generic skills are read on their own page. Nothing compares a child with
// another, and the app says each figure in plain words.

import (
	"context"
	"fmt"
	"net/http"
	"slices"
	"time"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

const (
	pathParentProgress = "/api/v1/parent/progress/"
	parentRole         = "parent"
	maxChildWork       = 20
)

// Where handed-in work stands, as a parent reads it; work still to hand in is the report's to_do.
const (
	workHandedIn = "handed_in"
	workAssessed = "assessed"
)

// Person is someone named in a report.
type Person struct {
	ID   int64  `json:"id"`
	Name string `json:"name"`
}

// ChildWork is one of the child's Activities of Integration, projects or practicals and where it stands; once a teacher
// assessed it, the levels its criteria were assessed at.
type ChildWork struct {
	Kind        string     `json:"kind"`
	ActivityID  int64      `json:"activity_id"`
	Title       string     `json:"title"`
	SubjectKey  string     `json:"subject_key"`
	SubjectName string     `json:"subject_name"`
	DueAt       *time.Time `json:"due_at"`
	State       string     `json:"state"`
	AssessedAt  *time.Time `json:"assessed_at"`
	Levels      *Levels    `json:"levels"`
}

// ChildReport is one child's progress as their parent reads it.
type ChildReport struct {
	Learner    Person            `json:"learner"`
	Context    Context           `json:"context"`
	Curriculum string            `json:"curriculum"`
	Subjects   []SubjectProgress `json:"subjects"`
	ToDo       []ToDo            `json:"to_do"`
	Work       []ChildWork       `json:"work"`
	Feedback   []Feedback        `json:"feedback"`
	Support    []Recommendation  `json:"support"`
}

// ParentReport is GET /api/v1/parent/progress/: each child the parent has an approved link to.
type ParentReport struct {
	Children []ChildReport `json:"children"`
}

func (h *Handler) parentProgress(w http.ResponseWriter, r *http.Request) {
	user := identity.UserFrom(r.Context())
	if user.Role != parentRole {
		httpx.WriteError(w, http.StatusForbidden, "forbidden", "Progress reports are for parents.")
		return
	}
	children, err := h.q.ApprovedChildren(r.Context(), user.ID)
	if err != nil {
		serverError(w, "parent progress", err)
		return
	}
	out := ParentReport{Children: make([]ChildReport, 0, len(children))}
	for _, c := range children {
		report, err := h.childReport(r.Context(), c)
		if err != nil {
			serverError(w, "parent progress", err)
			return
		}
		out.Children = append(out.Children, report)
	}
	httpx.WriteJSON(w, http.StatusOK, out)
}

// childReport works the child's progress out as their own page does, as the child sees their library.
func (h *Handler) childReport(ctx context.Context, c dbgen.ApprovedChildrenRow) (ChildReport, error) {
	child := identity.User{ID: c.UserID, Role: learnerRole, FullName: c.FullName}
	lib, viewer, err := h.build(ctx, child, false)
	if err != nil {
		return ChildReport{}, fmt.Errorf("child %d: %w", c.UserID, err)
	}
	in, err := h.gather(ctx, child, viewer, lib.Subjects, true)
	if err != nil {
		return ChildReport{}, fmt.Errorf("child %d: %w", c.UserID, err)
	}
	page := overviewOf(lib.Context, in)
	return ChildReport{Learner: Person{ID: c.UserID, Name: c.FullName}, Context: page.Context, Curriculum: page.Curriculum,
		Subjects: page.Subjects, ToDo: page.ToDo, Work: childWorkOf(in), Feedback: page.Feedback, Support: needsHelp(page.Recommendations)}, nil
}

// childWorkOf is the child's work that reached a teacher: what waits for them first, by due date, then what they
// assessed, newest first. Work still to hand in, returned work included, is the report's to_do.
func childWorkOf(in progressInput) []ChildWork {
	out := []ChildWork{}
	for _, s := range in.subjects {
		v := viewOf(in, s, nil)
		for _, a := range v.activities {
			cw := ChildWork{Kind: a.Kind, ActivityID: a.ID, Title: a.Title, SubjectKey: s.Key, SubjectName: s.Name, DueAt: tsPtr(a.DueAt),
				State: workState(v, a, in)}
			if cw.State == "" {
				continue
			}
			if x, ok := in.assessments[a.AttemptID]; ok && cw.State == workAssessed {
				cw.AssessedAt = tsPtr(x.AssessedAt)
				cw.Levels = &Levels{Demonstrating: int(x.Demonstrating), Developing: int(x.Developing), FurtherPractice: int(x.FurtherPractice)}
			}
			out = append(out, cw)
		}
	}
	slices.SortStableFunc(out, func(a, b ChildWork) int {
		switch {
		case a.State != b.State && a.State == workHandedIn:
			return -1
		case a.State != b.State:
			return 1
		case a.State == workAssessed:
			return compareDue(b.AssessedAt, a.AssessedAt)
		}
		return compareDue(a.DueAt, b.DueAt)
	})
	return out[:min(len(out), maxChildWork)]
}

// workState is whether the child's work on the activity waits for a teacher or was assessed; "" while it is still
// theirs to hand in, or was returned to them.
func workState(v view, a dbgen.ProgressActivitiesRow, in progressInput) string {
	switch x, ok := in.assessments[a.AttemptID]; {
	case a.AttemptStatus == attemptReturned:
		return ""
	case ok && a.AttemptID != 0 && x.Outcome == attemptAssessed:
		return workAssessed
	case v.handedIn(a):
		return workHandedIn
	}
	return ""
}

// needsHelp is the recommendations that ask for support, leaving out harder work on what the child has shown.
func needsHelp(recs []Recommendation) []Recommendation {
	return slices.DeleteFunc(slices.Clone(recs), func(r Recommendation) bool { return r.Reason == reasonGoFurther })
}
