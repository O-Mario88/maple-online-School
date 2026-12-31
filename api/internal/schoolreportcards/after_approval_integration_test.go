package schoolreportcards_test

import (
	"fmt"
	"net/http"
	"strings"
	"testing"

	"github.com/go-chi/chi/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/reports"
)

// approve signs the class's three steps for the term.
func (s world) approve(t *testing.T) {
	t.Helper()
	s.signOff(t, s.head, "moderation", http.StatusOK)
	s.signOff(t, s.classTeacher, "class_teacher", http.StatusOK)
	s.signOff(t, s.head, "head_teacher", http.StatusOK)
}

// signed counts the steps the page shows as signed.
func (s world) signed(t *testing.T) int {
	t.Helper()
	page := s.call(t, s.head, http.MethodGet, fmt.Sprintf("?term=%d&class=%d", s.term, s.class), nil, http.StatusOK)
	return len(list(t, page["signoffs"]))
}

func (s world) allMarked(t *testing.T) {
	t.Helper()
	for _, m := range []struct {
		subject, student int64
		mark             float64
	}{{s.maths, s.amy, 92}, {s.eng, s.amy, 84}, {s.maths, s.ben, 60}, {s.eng, s.ben, 70}} {
		s.mark(t, m.subject, m.student, m.mark)
	}
}

// The acceptance audit's A04: a mark changed after the head approved it went out on the card with nobody having
// checked it. A change now takes the approvals back, and they are given again before the class is published.
func TestAMarkChangedAfterApprovalIsApprovedAgain(t *testing.T) {
	s := setup(t)
	s.allMarked(t)
	where := map[string]any{"term": s.term, "class": s.class}
	send := func(who int64, mark float64) map[string]any {
		t.Helper()
		return s.call(t, who, http.MethodPut, "marks/", map[string]any{"term": s.term, "class": s.class, "subject": s.maths,
			"marks": []map[string]any{{"student": s.amy, "mark": mark}}}, http.StatusOK)
	}
	changes := map[string]func() map[string]any{
		"the subject teacher's change": func() map[string]any { return send(s.mathsTeacher, 60) },
		"a moderator's change":         func() map[string]any { return s.moderate(t, s.head, s.maths, s.amy, 71, http.StatusOK) },
		"a spreadsheet": func() map[string]any {
			return s.call(t, s.mathsTeacher, http.MethodPost, "marks/import/", map[string]any{"term": s.term, "class": s.class,
				"subject": s.maths, "csv": fmt.Sprintf("Admission No,Mark\n%s,65\n", s.admAmy)}, http.StatusOK)
		},
	}
	for name, change := range changes {
		send(s.head, 92)
		s.approve(t)
		if again := send(s.mathsTeacher, 92); again["reopened"] != false || s.signed(t) != 3 {
			t.Errorf("before %s: the same mark sent again changes nothing: %v", name, again)
		}
		if out := change(); out["reopened"] != true {
			t.Errorf("%s: whoever made it is told the approvals are needed again: %v", name, out)
		}
		if n := s.signed(t); n != 0 {
			t.Errorf("%s: %d approvals still stand", name, n)
		}
		s.call(t, s.head, http.MethodPost, "publish/", where, http.StatusConflict)
	}
	s.approve(t)
	s.call(t, s.head, http.MethodPost, "publish/", where, http.StatusOK)

	// What was approved before is kept, with who took it back.
	if n := scalar[int](t, s.World, `SELECT count(*) FROM school_report_signoffs WHERE class_id = $1 AND term_id = $2
		AND reopened_at IS NOT NULL AND reopened_by = ANY($3)`, s.class, s.term, []int64{s.head, s.mathsTeacher}); n != 9 {
		t.Errorf("%d approvals taken back are kept, want 9", n)
	}
}

// A learner who joins late is marked after the others' cards are out. Their mark needs approving; the published cards
// still say who approved them.
func TestAPublishedCardStillNamesWhoApprovedItWhenALaterMarkReopensTheClass(t *testing.T) {
	s := setup(t)
	s.allMarked(t)
	s.approve(t)
	s.call(t, s.head, http.MethodPost, "publish/", map[string]any{"term": s.term, "class": s.class}, http.StatusOK)
	before := s.card(t, s.head, s.amy, http.StatusOK)

	late := s.Person("student", "student", s.school)
	s.Enrol(s.class, late)
	s.mark(t, s.maths, late, 77)
	s.mark(t, s.eng, late, 66)
	if n := s.signed(t); n != 0 {
		t.Errorf("a late learner's marks are approved too, but %d approvals stand", n)
	}
	after := s.card(t, s.head, s.amy, http.StatusOK)
	for _, who := range []string{"teacher", "head"} {
		was, _ := before[who].(map[string]any)
		if was["date"] == "" || fmt.Sprint(after[who]) != fmt.Sprint(before[who]) {
			t.Errorf("Amy's card names its %s as approved: was %v, now %v", who, before[who], after[who])
		}
	}
}

// The acceptance audit's A89: a patron's words written after a card was published appeared on it at once. A card keeps
// the words it went out with, and a correction carries the later ones in its new edition.
func TestAPublishedCardKeepsTheWordsItWentOutWith(t *testing.T) {
	s := setup(t)
	r := s.Router.(chi.Router)
	reports.NewHandler(reports.NewPostgresStore(s.Pool), s.Ids, s.Auth.RequireUser).Mount(r)
	club := func(name, comment string) {
		t.Helper()
		id := scalar[int64](t, s.World, `INSERT INTO co_curricular_activities (institution_id, kind, club_area, name) VALUES ($1, 'club', 'environment', $2) RETURNING id`, s.school, name)
		if _, err := s.Pool.Exec(t.Context(), `INSERT INTO co_curricular_records
			(activity_id, learner_id, term_id, attendance, participation, interest, teamwork, initiative, skills, conduct, comment, assessed_by)
			VALUES ($1, $2, $3, 'excellent', 'active', 'high', 'outstanding', 'frequently', 'good', 'exemplary', $4, $5)`, id, s.amy, s.term, comment, s.classTeacher); err != nil {
			t.Fatal(err)
		}
	}
	club("Environment Club", "Led the tree planting.")
	s.allMarked(t)
	s.approve(t)
	s.call(t, s.head, http.MethodPost, "publish/", map[string]any{"term": s.term, "class": s.class}, http.StatusOK)
	id := scalar[int64](t, s.World, `SELECT id FROM grading_reportcard WHERE student_id = $1 AND term_id = $2`, s.amy, s.term)
	words := func() string {
		t.Helper()
		code, card := s.Call(s.head, http.MethodGet, fmt.Sprintf("/api/v1/grading/reports/%d/", id), nil)
		if code != http.StatusOK {
			t.Fatalf("the card: %d %v", code, card)
		}
		return fmt.Sprint(card["co_curricular"])
	}
	club("Debate Club", "Spoke for the motion.")
	if _, err := s.Pool.Exec(t.Context(), `UPDATE co_curricular_records SET comment = 'Changed afterwards.' WHERE learner_id = $1 AND comment = 'Led the tree planting.'`, s.amy); err != nil {
		t.Fatal(err)
	}
	if got := words(); !strings.Contains(got, "Led the tree planting.") || strings.Contains(got, "Debate") || strings.Contains(got, "Changed") {
		t.Errorf("the published card's words changed: %s", got)
	}
	s.call(t, s.head, http.MethodPost, "corrections/", map[string]any{"term": s.term, "class": s.class, "subject": s.maths,
		"student": s.amy, "mark": 95, "reason": "Page two was not added up."}, http.StatusOK)
	if got := words(); !strings.Contains(got, "Debate Club") || !strings.Contains(got, "Changed afterwards.") {
		t.Errorf("the corrected edition carries the record as it is now: %s", got)
	}
	if kept := scalar[string](t, s.World, `SELECT kept::text FROM school_report_card_editions WHERE card_id = $1`, id); !strings.Contains(kept, "Led the tree planting.") || strings.Contains(kept, "Debate") {
		t.Errorf("the edition it replaced keeps its own words: %s", kept)
	}
}
