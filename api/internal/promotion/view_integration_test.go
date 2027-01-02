package promotion

import (
	"context"
	"fmt"
	"slices"
	"testing"

	"github.com/O-Mario88/maple-online-School/api/internal/learnerview"
	"github.com/O-Mario88/maple-online-School/api/internal/nextsteps"
	"github.com/go-chi/chi/v5"
)

func (s school) withSteps() school {
	r := chi.NewRouter()
	NewHandler(s.Pool, s.Auth.RequireUser).WithNextSteps(func(_ context.Context, v learnerview.View, ask nextsteps.Ask) ([]nextsteps.Step, error) {
		steps := []nextsteps.Step{{SubjectID: s.englishID, Subject: "English", Topic: "Reports", Kind: "topic", Title: "Write a report", Link: "/learn/subjects/english"}}
		if slices.Contains(ask.Low, s.mathsID) {
			steps = append(steps, nextsteps.Step{SubjectID: s.mathsID, Subject: "Mathematics", Topic: "Ratios", Kind: "exercise", Ref: "exercise:7", Title: "Ten questions on ratios", Link: "/learn/subjects/mathematics"})
		}
		return steps, nil
	}).Mount(r)
	s.Router = r
	return s
}

// release gives the learners' families both terms' report cards.
func (s school) release(t *testing.T, learners ...int64) {
	t.Helper()
	for _, l := range learners {
		for _, term := range []int64{s.term1, s.term2} {
			s.run(t, `INSERT INTO grading_reportcard (student_id, term_id, class_id, institution_id, is_published, published_at, generated_at) VALUES ($1, $2, $3, $4, true, now(), now())`, l, term, s.s1, s.id)
		}
	}
}

func (s school) decideAll(t *testing.T) {
	t.Helper()
	s.recommendAll(t)
	s.call(t, s.teacher, "POST", s.page(s.s1)+"steps/", step("send"), 200)
	s.call(t, s.dos, "POST", s.page(s.s1)+"steps/", step("agree"), 200)
	tx, err := s.Pool.Begin(t.Context())
	if err != nil {
		t.Fatal(err)
	}
	if err := Approve(t.Context(), tx, Approval{School: s.id, Year: s.year, Class: s.s1, Learner: s.mark, By: s.head, Decision: Repeat}); err != nil {
		t.Fatal(err)
	}
	if err := tx.Commit(t.Context()); err != nil {
		t.Fatal(err)
	}
}

func family(learner int64) string { return fmt.Sprintf("/api/v1/learners/%d/promotion/", learner) }

const own = "/api/v1/learner/promotion/"

func TestALearnerSeesWhereTheyStandFromReleasedMarksOnly(t *testing.T) {
	s := newSchool(t).withSteps()
	before := s.call(t, s.mark, "GET", own, nil, 200)
	if before["average"] != nil || before["standing"] != "not_enough" {
		t.Errorf("before any report card is out: %v %v", before["average"], before["standing"])
	}
	s.release(t, s.mark)
	page := s.call(t, s.mark, "GET", own, nil, 200)
	if page["level"] != "S1" || page["next"] != "S2" || page["average"] != 46.0 || page["standing"] != "below" {
		t.Errorf("Mark's readiness: %v", page)
	}
	if work := page["work"].([]any); len(work) == 0 || work[0].(map[string]any)["subject"] != "Mathematics" {
		t.Errorf("the weakest subject's study comes first: %v", page["work"])
	}
	if page["decision"] != nil {
		t.Errorf("nothing was decided: %v", page["decision"])
	}
	for _, never := range []string{"suggested", "recommended"} {
		if _, leaked := page[never]; leaked {
			t.Errorf("a learner is not shown %s before the school decides", never)
		}
	}
}

func TestAFamilyReadsTheDecisionOnlyOnceItIsApproved(t *testing.T) {
	s := newSchool(t).withSteps()
	parent := s.Person("parent", "", 0)
	s.LinkParent(parent, s.mark, "approved")
	stranger := s.Person("parent", "", 0)
	s.recommendAll(t)
	s.call(t, s.teacher, "POST", s.page(s.s1)+"steps/", step("send"), 200)
	if page := s.call(t, parent, "GET", family(s.mark), nil, 200); page["decision"] != nil {
		t.Errorf("a recommendation on its way is not the family's to read: %v", page["decision"])
	}
	s.call(t, stranger, "GET", family(s.mark), nil, 404)
}

// Moving up ends a learner's place in the class the work was set for. What they had done of it is still the year's.
func TestALearnerWhoHasMovedUpKeepsTheWorkTheyWereDecidedOn(t *testing.T) {
	s := newSchool(t).withSteps()
	work := s.one(t, `INSERT INTO assessments_assessment (type, source, max_score, created_at, instructions, is_published, title, due_at, created_by_id)
		VALUES ('assignment', 'teacher', 20, '2026-02-01', '', true, 'Fractions', '2026-03-20', $1) RETURNING id`, s.teacher)
	s.run(t, `INSERT INTO assessment_classes (assessment_id, class_id) VALUES ($1, $2)`, work, s.maths)
	t.Cleanup(func() {
		for _, q := range []string{`DELETE FROM assessments_submission WHERE assessment_id = $1`, `DELETE FROM assessments_assessment WHERE id = $1`} {
			if _, err := s.Pool.Exec(context.Background(), q, work); err != nil {
				t.Errorf("cleanup: %v", err)
			}
		}
	})
	s.call(t, s.teacher, "PUT", s.page(s.s1)+"recommendations/", map[string]any{"learners": []any{
		recommend(s.liam, "promote", "Liam hands it in today."), recommend(s.mark, "repeat", ""), recommend(s.joy, "insufficient", ""),
	}}, 200)
	s.call(t, s.teacher, "POST", s.page(s.s1)+"steps/", step("send"), 200)
	s.call(t, s.dos, "POST", s.page(s.s1)+"steps/", step("agree"), 200)
	// Handed in between the recommendation and the decision, so the decision is the one that counts it.
	s.run(t, `INSERT INTO assessments_submission (status, submitted_at, answers_data, assessment_id, student_id) VALUES ('submitted', now(), '{}', $1, $2)`, work, s.liam)
	tx, err := s.Pool.Begin(t.Context())
	if err != nil {
		t.Fatal(err)
	}
	if err := Approve(t.Context(), tx, Approval{School: s.id, Year: s.year, Class: s.s1, Learner: s.liam, By: s.head, Decision: Promote}); err != nil {
		t.Fatal(err)
	}
	if err := tx.Commit(t.Context()); err != nil {
		t.Fatal(err)
	}
	s.run(t, `UPDATE classes_classenrollment SET status = 'suspended' WHERE student_id = $1`, s.liam)
	s.Enrol(s.s2, s.liam)
	for who, page := range map[string]map[string]any{
		"the teacher": s.learnerRow(t, s.call(t, s.teacher, "GET", s.page(s.s1), nil, 200), s.liam),
		"the learner": s.call(t, s.liam, "GET", own, nil, 200),
	} {
		if got := page["assessments"].(map[string]any); got["met"] != 1.0 || got["of"] != 1.0 {
			t.Errorf("%s reads %v of the year's work, want 1 of 1", who, got)
		}
	}
}

func TestAParentAsksForAReviewAndTheHeadAnswers(t *testing.T) {
	s := newSchool(t).withSteps()
	parent := s.Person("parent", "", 0)
	s.LinkParent(parent, s.mark, "approved")
	ask := family(s.mark) + "review-request/"
	s.call(t, parent, "POST", ask, map[string]any{"reason": "Please look again."}, 409) // nothing to review yet
	s.decideAll(t)
	page := s.call(t, parent, "GET", family(s.mark), nil, 200)
	decision := page["decision"].(map[string]any)
	if decision["decided"] != "repeat" || decision["can_ask"] != true {
		t.Fatalf("the decision: %v", decision)
	}
	s.call(t, parent, "POST", ask, map[string]any{"reason": "  "}, 400)
	s.call(t, s.mark, "POST", ask, map[string]any{"reason": "Me too"}, 404) // a parent asks
	s.call(t, parent, "POST", ask, map[string]any{"reason": "Mark was ill in Term 2."}, 201)
	s.call(t, parent, "POST", ask, map[string]any{"reason": "Again"}, 409)
	requests := fmt.Sprintf("/api/v1/schools/%d/promotion/review-requests/", s.id)
	s.call(t, s.teacher, "GET", requests, nil, 403)
	list := s.call(t, s.head, "GET", requests, nil, 200)["requests"].([]any)
	if len(list) != 1 || list[0].(map[string]any)["reason"] != "Mark was ill in Term 2." {
		t.Fatalf("the head reads the request: %v", list)
	}
	if s.Notes(s.head, noteReview) != 1 {
		t.Error("the head teacher is told")
	}
	answer := fmt.Sprintf("%s%d/", requests, int64(list[0].(map[string]any)["id"].(float64)))
	s.call(t, s.outsider, "PUT", answer, map[string]any{"answer": "No"}, 403)
	s.call(t, s.head, "PUT", answer, map[string]any{"answer": "We met and looked at Term 2 again. Mark repeats S1 with extra Mathematics."}, 200)
	s.call(t, s.head, "PUT", answer, map[string]any{"answer": "Changed"}, 409)
	after := s.call(t, parent, "GET", family(s.mark), nil, 200)["decision"].(map[string]any)["request"].(map[string]any)
	if after["answer"] != "We met and looked at Term 2 again. Mark repeats S1 with extra Mathematics." || s.Notes(parent, noteReview) != 1 {
		t.Errorf("the parent reads the answer and is told: %v", after)
	}
}

func TestTheClassTeacherSeesWhatAWeakLearnerShouldStudy(t *testing.T) {
	s := newSchool(t).withSteps()
	study := s.page(s.s1) + fmt.Sprintf("learners/%d/study/", s.mark)
	steps := s.call(t, s.teacher, "GET", study, nil, 200)["steps"].([]any)
	if len(steps) == 0 || steps[0].(map[string]any)["title"] != "Ten questions on ratios" {
		t.Errorf("Mathematics, at 38, comes first: %v", steps)
	}
	if steps[0].(map[string]any)["set"] != false {
		t.Errorf("nobody set it yet: %v", steps[0])
	}
	t.Cleanup(func() {
		// The test's own context is over by now.
		if _, err := s.Pool.Exec(context.Background(), `DELETE FROM study_recommendation_recipients WHERE learner_id = $1`, s.mark); err != nil {
			t.Error(err)
		}
		if _, err := s.Pool.Exec(context.Background(), `DELETE FROM study_recommendations WHERE author_id = $1`, s.teacher); err != nil {
			t.Error(err)
		}
	})
	s.run(t, `WITH r AS (INSERT INTO study_recommendations (author_id, school_id, idempotency_key, subject, skill, goal, criterion, purpose, resource_kind, resource_ref, resource_title, effort_minutes)
		VALUES ($1, $2, 'promotion-test', 'Mathematics', 'Ratios', 'Ratios', 'Shown', 'support', 'exercise', 'exercise:7', 'Ten questions', 15) RETURNING id)
		INSERT INTO study_recommendation_recipients (recommendation_id, learner_id, state) SELECT id, $3, 'assigned' FROM r`, s.teacher, s.id, s.mark)
	if again := s.call(t, s.teacher, "GET", study, nil, 200)["steps"].([]any); again[0].(map[string]any)["set"] != true {
		t.Errorf("work already set says so, so it isn't set twice: %v", again[0])
	}
	s.call(t, s.teacher, "GET", s.page(s.s1)+fmt.Sprintf("learners/%d/study/", s.outsider), nil, 404)
}

func TestTheOverviewShowsATeacherTheirClassAndLeadersEveryOne(t *testing.T) {
	s := newSchool(t).withSteps()
	path := fmt.Sprintf("/api/v1/schools/%d/promotion/", s.id)
	s.run(t, `UPDATE classes_class SET teacher_id = $2 WHERE id = $1`, s.s2, s.dos)
	mine := s.call(t, s.teacher, "GET", path, nil, 200)
	if got := mine["reviews"].([]any); len(got) != 1 || got[0].(map[string]any)["status"] != "draft" || mine["can_agree"] != false {
		t.Errorf("the class teacher's: %v", mine)
	}
	s.recommendAll(t)
	s.call(t, s.teacher, "POST", s.page(s.s1)+"steps/", step("send"), 200)
	all := s.call(t, s.dos, "GET", path, nil, 200)
	sent := 0
	for _, c := range all["reviews"].([]any) {
		if c.(map[string]any)["status"] == "sent" {
			sent++
		}
	}
	if sent != 1 || all["can_agree"] != true || all["can_approve"] != false {
		t.Errorf("the Director of Studies': %v", all)
	}
	s.call(t, s.outsider, "GET", path, nil, 403)
}

func TestALearnerStudyingAloneReadsHowTheirYearEnded(t *testing.T) {
	a := newAlone(t)
	r := chi.NewRouter()
	NewHandler(a.Pool, a.Auth.RequireUser).Mount(r)
	a.Router = r
	a.marked(t, "quiz", 14, "2026-03-10")
	a.marked(t, "assignment", 14, "2026-07-01")
	a.check(t, "2026-12-05")
	page := school{World: a.World}.call(t, a.learner, "GET", own, nil, 200)
	p, _ := page["progression"].(map[string]any)
	if page["kind"] != "independent" || page["level"] != "S3" || p == nil || p["moved"] != true || p["from"] != "S2" || p["to"] != "S3" || p["average"] != 70.0 {
		t.Errorf("the year that ended: %v", page)
	}
}
