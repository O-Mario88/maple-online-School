package schoollearners

import (
	"context"
	"fmt"
	"net/http"
	"strings"
	"testing"

	"github.com/O-Mario88/maple-online-School/api/internal/learnerwork"
)

type yearEnd struct {
	world
	year, term, liam, stella, ruth int64
}

// newYearEnd is a school whose year 2026 has closed its one term, with three learners in S1: Liam (78), Stella (51)
// and Ruth, who has no mark.
func newYearEnd(t *testing.T) yearEnd {
	w := yearEnd{world: newWorld(t)}
	t.Cleanup(func() {
		if _, err := w.Pool.Exec(context.Background(), `DELETE FROM grading_subjectgrade WHERE assigned_class_id IN (SELECT id FROM classes_class WHERE institution_id = $1)`, w.school); err != nil {
			t.Errorf("cleanup: %v", err)
		}
	})
	w.year = w.id(t, `INSERT INTO school_academic_years (institution_id, name, start_date, end_date, is_current) VALUES ($1, '2026', '2026-02-01', '2026-12-10', true) RETURNING id`, w.school)
	w.term = w.id(t, `INSERT INTO scheduling_academicterm (name, start_date, end_date, is_active, institution_id, academic_year_id, closed_at)
		VALUES ('Term 3', '2026-09-01', '2026-12-10', true, $1, $2, now()) RETURNING id`, w.school, w.year)
	w.liam, w.stella, w.ruth = w.learner(t, "Liam Okello", ""), w.learner(t, "Stella Among", ""), w.learner(t, "Ruth Apio", "")
	for _, l := range []int64{w.liam, w.stella, w.ruth} {
		w.Enrol(w.s1, l)
		w.Enrol(w.maths, l)
	}
	w.exec(t, `UPDATE classes_classenrollment SET enrolled_at = now() - interval '100 days' WHERE student_id = ANY($1)`, []int64{w.liam, w.stella, w.ruth})
	for l, mark := range map[int64]float64{w.liam: 78, w.stella: 51} {
		w.exec(t, `INSERT INTO grading_subjectgrade (student_id, assigned_class_id, term_id, formative_score, summative_score, total_score, finalized_at)
			VALUES ($1, $2, $3, 0, $4, $4, now())`, l, w.maths, w.term, mark)
	}
	return w
}

func (w yearEnd) read(t *testing.T) map[string]any {
	t.Helper()
	return w.must(t, w.head, http.MethodGet, w.url("year-move/"), nil, http.StatusOK)
}

func (w yearEnd) move(t *testing.T, want int, rows ...map[string]any) map[string]any {
	t.Helper()
	return w.must(t, w.head, http.MethodPost, w.url("year-move/"), map[string]any{"year_id": w.year, "learners": rows}, want)
}

func to(learner int64, decision string, stream int64) map[string]any {
	return map[string]any{"learner_id": learner, "decision": decision, "stream_id": stream}
}

// agreed has the class teacher recommend something for everyone in the class and the Director of Studies agree.
func (w yearEnd) agreed(t *testing.T, class int64) {
	t.Helper()
	dos := w.Person("institution", "dos", w.school)
	review := w.id(t, `INSERT INTO promotion_reviews (school_id, class_id, year_id, status, sent_by, sent_at, agreed_by, agreed_at)
		VALUES ($1, $2, $3, 'agreed', $4, now(), $5, now()) ON CONFLICT (class_id, year_id) DO UPDATE SET status = 'agreed' RETURNING id`, w.school, class, w.year, w.teacher, dos)
	w.exec(t, `INSERT INTO promotion_decisions (review_id, learner_id, suggested, evidence, recommended, reason)
		SELECT $1, student_id, 'promote', '{}', 'promote_support', 'Keep up the reading.' FROM classes_classenrollment WHERE enrolled_class_id = $2 AND status = 'active'
		ON CONFLICT DO NOTHING`, review, class)
}

// told is the one notice about the year that a person has, and where it leads.
func (w yearEnd) told(t *testing.T, user int64) string {
	t.Helper()
	var said string
	if err := w.Pool.QueryRow(t.Context(), `SELECT title || '|' || link FROM inbox_notifications WHERE user_id = $1 AND kind = 'school_year_move'`, user).Scan(&said); err != nil {
		t.Fatal(err)
	}
	return said
}

// A condition is the learner's to meet, so they are told it too, not only their parents.
func TestALearnerMovedUpOnAConditionIsToldWhatItIs(t *testing.T) {
	w := newYearEnd(t)
	w.agreed(t, w.s1)
	row := to(w.liam, "conditional", w.s2)
	row["condition"], row["due_on"] = "Finish the 2 projects still to do.", "2027-01-30"
	w.move(t, http.StatusOK, row)
	if got := w.told(t, w.liam); got != "Your place in S2 has one condition|/learn/progress?show=promotion" {
		t.Errorf("told %q", got)
	}
}

// The condition is work of the class they leave, so that work stays theirs to finish, and nothing set there since does.
func TestALearnerMovedUpOnAConditionCanStillFinishTheWork(t *testing.T) {
	w := newYearEnd(t)
	set := func(title, config, made string) int64 {
		a := w.id(t, `INSERT INTO assessments_assessment (type, source, max_score, created_at, instructions, is_published, title, created_by_id, due_at, builder_config)
			VALUES ('assignment', 'teacher', 10, now() + $4::interval, '', true, $1, $2, '2026-11-20', $3::jsonb) RETURNING id`, title, w.teacher, config, made)
		w.exec(t, `INSERT INTO assessment_classes (assessment_id, class_id) VALUES ($1, $2)`, a, w.maths)
		return a
	}
	open, closed := set("Still open", `{}`, "-60 days"), set("Closed on its day", `{"allow_late": false}`, "-60 days")
	w.exec(t, `UPDATE classes_classenrollment SET enrolled_at = '2026-02-02' WHERE student_id = ANY($1)`, []int64{w.liam, w.stella})
	w.agreed(t, w.s1)
	w.exec(t, `UPDATE promotion_decisions SET recommended = 'conditional', evidence = '{"assessments": {"met": 0, "of": 2}}' WHERE learner_id = $1`, w.liam)
	for _, l := range w.read(t)["levels"].([]any)[0].(map[string]any)["learners"].([]any) {
		if m := l.(map[string]any); m["id"] == float64(w.liam) && m["condition"] != "Finish the assessment still to do." {
			t.Errorf("the condition offered leaves out what can't be handed in any more: %q", m["condition"])
		}
	}
	on := func(learner int64) map[string]any {
		row := to(learner, "conditional", w.s2)
		row["condition"], row["due_on"] = "Finish the assessment still to do.", "2027-01-30"
		return row
	}
	w.move(t, http.StatusOK, on(w.liam), to(w.stella, "promote", w.s2))
	since := set("Set to the next S1", `{}`, "1 minute")
	theirs := func(learner, work int64) bool {
		return w.id(t, `SELECT count(*) FROM learner_work(ARRAY[$1::bigint]) w WHERE w.assessment_id = $2`, learner, work) == 1
	}
	if !theirs(w.liam, open) || !theirs(w.liam, closed) || theirs(w.liam, since) {
		t.Errorf("Liam can finish what S1 was set, and not what it is set now: %v %v %v", theirs(w.liam, open), theirs(w.liam, closed), theirs(w.liam, since))
	}
	if theirs(w.stella, open) {
		t.Error("Stella moved up with nothing to finish, and still has last year's work")
	}
	if key := w.id(t, `SELECT count(*) FROM classes_class c JOIN institutions_institutionsubject s ON s.id = c.institution_subject_id
		WHERE c.id = $2 AND learner_subject_key($1, c.class_level_id, s.subject_id) = 'class-' || c.id`, w.liam, w.maths); key != 1 {
		t.Error("the work's links open the class it was set in")
	}
}

// Audit A71 (SR09): no page moved a class to the next level at the end of a year.
func TestASchoolMovesItsLearnersUpAtTheEndOfAYear(t *testing.T) {
	w := newYearEnd(t)
	parent := w.Person("parent", "", 0)
	w.LinkParent(parent, w.liam, "approved")

	page := w.read(t)
	if page["year"] != "2026" || page["next_year"] != "2027" {
		t.Errorf("the years: %v", page)
	}
	level := page["levels"].([]any)[0].(map[string]any)
	streams := level["streams"].([]any)
	if level["name"] != "S1" || level["next"] != "S2" || len(streams) != 1 || streams[0].(map[string]any)["name"] != "S2 East" {
		t.Fatalf("S1 goes to S2 East: %v", level)
	}
	liam, ruth := row(t, level, w.liam), row(t, level, w.ruth)
	if liam["average"] != 78.0 || ruth["average"] != nil || liam["stream_id"] != float64(w.s2) {
		t.Errorf("averages, and where each would go: %v %v", liam, ruth)
	}

	w.agreed(t, w.s1)
	w.exec(t, `INSERT INTO account_setups (account_id, track_id, class_level_id) SELECT x, el.track_id, c.class_level_id FROM unnest($2::bigint[]) x, classes_class c
		JOIN curriculum_classlevel cl ON cl.id = c.class_level_id JOIN curriculum_educationlevel el ON el.id = cl.level_id WHERE c.id = $1`, w.s1, []int64{w.liam, w.stella})
	t.Cleanup(func() {
		if _, err := w.Pool.Exec(context.Background(), `DELETE FROM account_setups WHERE account_id = ANY($1)`, []int64{w.liam, w.stella}); err != nil {
			t.Error(err)
		}
	})
	w.move(t, http.StatusOK, to(w.liam, "promote", w.s2), to(w.stella, "repeat", 0), to(w.ruth, "leave", 0))
	if in := w.in(t, w.liam); !in[w.s2] || !in[w.science2] || in[w.s1] || in[w.maths] {
		t.Errorf("Liam is in S2 and its Mathematics: %v", in)
	}
	if n := w.id(t, `SELECT count(*) FROM account_setups s JOIN classes_class c ON c.class_level_id = s.class_level_id
		WHERE (s.account_id = $1 AND c.id = $3) OR (s.account_id = $2 AND c.id = $4)`, w.liam, w.stella, w.s2, w.s1); n != 2 {
		t.Errorf("Liam's own set-up goes to S2 with them, and Stella's stays at S1: %d of 2", n)
	}
	if in := w.in(t, w.stella); !in[w.s1] || !in[w.maths] || len(in) != 2 {
		t.Errorf("Stella stays: %v", in)
	}
	if in := w.in(t, w.ruth); len(in) != 0 {
		t.Errorf("Ruth has left: %v", in)
	}
	if n := w.id(t, `SELECT count(*) FROM learner_departures WHERE learner_id = $1 AND kind = 'left' AND ended_at IS NOT NULL`, w.ruth); n != 1 {
		t.Errorf("Ruth's departure is recorded: %d", n)
	}
	if w.Notes(parent, "school_year_move") != 1 || w.Notes(w.stella, "school_year_move") != 1 {
		t.Errorf("Liam's parent and Stella are told")
	}
	for user, want := range map[int64]string{
		parent:   fmt.Sprintf("Liam Okello moves up to S2 in 2027|/family/academics?learner=%d&show=promotion", w.liam),
		w.stella: "You stay in S1 in 2027|/learn/progress?show=promotion",
	} {
		if got := w.told(t, user); got != want {
			t.Errorf("told %q, want %q", got, want)
		}
	}
	if n := w.id(t, `SELECT count(*) FROM grading_subjectgrade WHERE student_id = $1`, w.liam); n != 1 {
		t.Errorf("Liam's marks stay his: %d", n)
	}
	// Each is decided once a year, and the ones decided are off the list.
	for _, l := range w.read(t)["levels"].([]any) {
		if left := l.(map[string]any)["learners"].([]any); len(left) != 0 {
			t.Errorf("nobody is left to move: %v", left)
		}
	}
	w.move(t, http.StatusConflict, to(w.liam, "promote", w.s2))
}

func TestLearnersAreMovedOnlyWhenTheYearIsOverAndOnlyWhereTheyCanGo(t *testing.T) {
	w := newYearEnd(t)
	for name, user := range map[string]int64{"a teacher": w.teacher, "the registrar": w.registrar, "another head": w.outsider} {
		if code, _ := w.Call(user, http.MethodGet, w.url("year-move/"), nil); code != http.StatusForbidden {
			t.Errorf("%s: %d", name, code)
		}
	}
	w.agreed(t, w.s1)
	w.move(t, http.StatusBadRequest, to(w.liam, "promote", w.s1))
	w.move(t, http.StatusBadRequest, to(w.liam, "sideways", 0))
	w.move(t, http.StatusBadRequest, to(w.liam, "promote", w.s2), to(w.liam, "repeat", 0))
	w.move(t, http.StatusBadRequest)
	// Someone who joined after the year closed is in this year's class already.
	joined := w.learner(t, "New Learner", "")
	w.Enrol(w.s1, joined)
	w.exec(t, `UPDATE classes_classenrollment SET enrolled_at = now() + interval '1 hour' WHERE student_id = $1`, joined)
	if row(t, w.read(t)["levels"].([]any)[0].(map[string]any), joined) != nil {
		t.Errorf("a learner of the new year is not moved up")
	}
	// All or none: with one seat in S2, neither moves.
	w.exec(t, `UPDATE classes_class SET capacity = 1 WHERE id = $1`, w.s2)
	full := w.move(t, http.StatusConflict, to(w.liam, "promote", w.s2), to(w.stella, "promote", w.s2))
	if !strings.Contains(full["detail"].(string), "S2 East") || !w.in(t, w.liam)[w.s1] {
		t.Errorf("full: %v", full)
	}
	w.exec(t, `UPDATE scheduling_academicterm SET closed_at = NULL WHERE id = $1`, w.term)
	if page := w.read(t); page["year"] != "" || len(page["levels"].([]any)) != 0 {
		t.Errorf("a year with a term still open moves nobody: %v", page)
	}
	w.move(t, http.StatusConflict, to(w.liam, "promote", w.s2))
}

// The last class a school teaches has nowhere to go: its learners leave, unless they repeat.
func TestTheLastClassLeaves(t *testing.T) {
	w := newYearEnd(t)
	s4 := w.stream(t, "S4", "S4", 0)
	amos := w.learner(t, "Amos Opio", "")
	w.Enrol(s4, amos)
	w.exec(t, `UPDATE classes_classenrollment SET enrolled_at = now() - interval '100 days' WHERE student_id = $1`, amos)
	levels := w.read(t)["levels"].([]any)
	last := levels[len(levels)-1].(map[string]any)
	if last["name"] != "S4" || last["next"] != "" {
		t.Fatalf("S4 are leavers: %v", last)
	}
	w.agreed(t, s4)
	w.move(t, http.StatusBadRequest, to(amos, "promote", w.s2))
	w.move(t, http.StatusOK, to(amos, "leave", 0))
}

// Liam keeps the work he did in S1, and isn't shown last year's S2 work he was never set.
func TestALearnerMovedUpKeepsTheirWorkAndNotLastYearsOfTheNewClass(t *testing.T) {
	w := newYearEnd(t)
	set := func(title string, class int64, due string) int64 {
		a := w.id(t, `INSERT INTO assessments_assessment (type, source, max_score, created_at, instructions, is_published, title, created_by_id, due_at)
			VALUES ('assignment', 'teacher', 10, now(), '', true, $1, $2, now() + $3::interval) RETURNING id`, title, w.teacher, due)
		w.exec(t, `INSERT INTO assessment_classes (assessment_id, class_id) VALUES ($1, $2)`, a, class)
		return a
	}
	done := set("Done in S1", w.maths, "-30 days")
	set("Not done in S1", w.maths, "-30 days")
	set("Last year's S2 work", w.science2, "-30 days")
	set("This year's S2 work", w.science2, "7 days")
	w.exec(t, `INSERT INTO assessments_submission (assessment_id, student_id, status, submitted_at, answers_data) VALUES ($1, $2, 'submitted', now() - interval '31 days', '{}')`, done, w.liam)
	w.agreed(t, w.s1)
	w.move(t, http.StatusOK, to(w.liam, "promote", w.s2))
	work, err := learnerwork.ForLearner(t.Context(), w.Pool, w.liam)
	if err != nil {
		t.Fatal(err)
	}
	titles := []string{}
	for _, x := range work {
		titles = append(titles, x.Title)
	}
	if got := fmt.Sprint(titles); got != "[This year's S2 work Done in S1]" {
		t.Errorf("Liam's work: %s", got)
	}
}

// Edwin, 1 January 2027: the class teacher recommends, the Director of Studies agrees and the Headteacher approves.
func TestNobodyMovesBeforeTheirReviewIsAgreed(t *testing.T) {
	w := newYearEnd(t)
	w.move(t, http.StatusConflict, to(w.liam, "promote", w.s2))
	w.move(t, http.StatusConflict, to(w.stella, "repeat", 0))
	w.agreed(t, w.s1)
	registry := w.Person("institution", "ict_admin", w.school)
	w.must(t, registry, http.MethodPost, w.url("year-move/"), map[string]any{"year_id": w.year, "learners": []any{to(w.liam, "promote", w.s2)}}, http.StatusForbidden)
	level := w.read(t)["levels"].([]any)[0].(map[string]any)
	liam := row(t, level, w.liam)
	if liam["recommended"] != "promote_support" || liam["reason"] != "Keep up the reading." {
		t.Errorf("the Headteacher reads what the class teacher recommended: %v", liam)
	}
	if r := level["reviews"].([]any)[0].(map[string]any); r["status"] != "agreed" || r["agreed_by"] == "" {
		t.Errorf("and who agreed: %v", r)
	}
	w.move(t, http.StatusOK, to(w.liam, "promote_enrichment", w.s2))
	if got := w.text(t, `SELECT d.decided FROM promotion_decisions d WHERE d.learner_id = $1`, w.liam); got != "promote_enrichment" {
		t.Errorf("the decision kept is %q", got)
	}
}

func TestWhoeverAgreedCannotAlsoApprove(t *testing.T) {
	w := newYearEnd(t)
	w.agreed(t, w.s1)
	w.exec(t, `UPDATE promotion_reviews SET agreed_by = $2 WHERE class_id = $1`, w.s1, w.head)
	w.move(t, http.StatusConflict, to(w.liam, "promote", w.s2))
}

func TestALearnerWaitingIsNotMoved(t *testing.T) {
	w := newYearEnd(t)
	w.agreed(t, w.s1)
	w.move(t, http.StatusBadRequest, to(w.stella, "remedial", 0)) // what they must do, and by when
	first := to(w.stella, "remedial", 0)
	first["condition"], first["due_on"] = "Sit the Mathematics assessment again.", "2099-01-18"
	w.move(t, http.StatusOK, first)
	if in := w.in(t, w.stella); !in[w.s1] {
		t.Errorf("Stella is still in S1: %v", in)
	}
	stella := row(t, w.read(t)["levels"].([]any)[0].(map[string]any), w.stella)
	if stella == nil || stella["decided"] != "remedial" || stella["condition"] != "Sit the Mathematics assessment again." {
		t.Fatalf("Stella is still to decide, with what was asked: %v", stella)
	}
	w.move(t, http.StatusOK, to(w.stella, "promote", w.s2))
	w.move(t, http.StatusOK, to(w.liam, "repeat", 0), to(w.ruth, "leave", 0))
	if got := w.text(t, `SELECT status FROM promotion_reviews WHERE class_id = $1`, w.s1); got != "approved" {
		t.Errorf("with everyone decided the review is %q, want approved", got)
	}
}

func (w yearEnd) text(t *testing.T, sql string, args ...any) string {
	t.Helper()
	var s string
	if err := w.Pool.QueryRow(t.Context(), sql, args...).Scan(&s); err != nil {
		t.Fatalf("%s: %v", sql, err)
	}
	return s
}

func TestAConditionEndsItsOwnSentence(t *testing.T) {
	for typed, want := range map[string]string{" Sit the paper ": "Sit the paper.", "Sit the paper.": "Sit the paper.", "Ready?": "Ready?", "  ": ""} {
		if got := sentence(typed); got != want {
			t.Errorf("%q becomes %q, want %q", typed, got, want)
		}
	}
}
