package promotion

import (
	"fmt"
	"testing"

	"github.com/go-chi/chi/v5"
)

func (s school) serve() school {
	r := chi.NewRouter()
	NewHandler(s.Pool, s.Auth.RequireUser).Mount(r)
	s.Router = r
	return s
}

func (s school) page(class int64) string {
	return fmt.Sprintf("/api/v1/schools/%d/promotion/classes/%d/", s.id, class)
}

func (s school) call(t *testing.T, user int64, method, path string, body any, want int) map[string]any {
	t.Helper()
	code, out := s.Call(user, method, path, body)
	if code != want {
		t.Fatalf("%s %s: %d %v, want %d", method, path, code, out, want)
	}
	return out
}

func (s school) learnerRow(t *testing.T, page map[string]any, id int64) map[string]any {
	t.Helper()
	for _, x := range page["learners"].([]any) {
		if m := x.(map[string]any); int64(m["id"].(float64)) == id {
			return m
		}
	}
	t.Fatalf("learner %d is not on the page: %v", id, page["learners"])
	return nil
}

func recommend(learner int64, what, why string) map[string]any {
	return map[string]any{"learner_id": learner, "recommend": what, "reason": why}
}

func (s school) recommendAll(t *testing.T) {
	t.Helper()
	s.call(t, s.teacher, "PUT", s.page(s.s1)+"recommendations/", map[string]any{"learners": []any{
		recommend(s.liam, "promote", ""), recommend(s.mark, "repeat", ""), recommend(s.joy, "insufficient", ""),
	}}, 200)
}

func step(what string) map[string]any { return map[string]any{"step": what} }

func TestTheClassTeacherSeesWhatMapleSuggestsAndFromWhat(t *testing.T) {
	s := newSchool(t).serve()
	page := s.call(t, s.teacher, "GET", s.page(s.s1), nil, 200)
	if page["year"] != "2026" || page["level"] != "S1" || page["next"] != "S2" || page["status"] != "draft" {
		t.Errorf("page is %v %v %v %v", page["year"], page["level"], page["next"], page["status"])
	}
	liam, mark, joy := s.learnerRow(t, page, s.liam), s.learnerRow(t, page, s.mark), s.learnerRow(t, page, s.joy)
	if liam["suggested"] != "promote" || liam["band"] != "Good" || liam["average"] != 68.0 {
		t.Errorf("Liam: %v", liam)
	}
	if mark["suggested"] != "repeat" || mark["band"] != "Developing" {
		t.Errorf("Mark: %v", mark)
	}
	if joy["suggested"] != "insufficient" {
		t.Errorf("Joy: %v", joy)
	}
	if got := page["targets"].(map[string]any)["average"]; got != 60.0 {
		t.Errorf("the average needed is %v, want 60", got)
	}
}

func TestThreePeopleDecideInOrder(t *testing.T) {
	s := newSchool(t).serve()
	steps := s.page(s.s1) + "steps/"
	// Each step tells whoever takes the next one, and nobody else.
	told := func(when string, dos, teacher, head int) {
		t.Helper()
		if got := [3]int{s.Notes(s.dos, noteStep), s.Notes(s.teacher, noteStep), s.Notes(s.head, noteStep)}; got != [3]int{dos, teacher, head} {
			t.Errorf("%s the Director of Studies, class teacher and Headteacher have %v notices, want %v", when, got, [3]int{dos, teacher, head})
		}
	}
	// A notice opens the step itself, not the top of a long page.
	leads := func(who int64, want string) {
		t.Helper()
		var link string
		if err := s.Pool.QueryRow(t.Context(), `SELECT link FROM inbox_notifications WHERE user_id = $1 AND kind = $2 ORDER BY id DESC LIMIT 1`, who, noteStep).Scan(&link); err != nil || link != want {
			t.Errorf("the notice opens %q, want %q (%v)", link, want, err)
		}
	}
	s.call(t, s.teacher, "POST", steps, step("send"), 409) // nobody has been recommended yet
	s.call(t, s.dos, "POST", steps, step("agree"), 409)    // nothing was sent
	s.recommendAll(t)
	s.call(t, s.teacher, "POST", steps, step("send"), 200)
	told("once it is sent", 1, 0, 0)
	leads(s.dos, "/admin/academics?check=classes")
	s.call(t, s.teacher, "PUT", s.page(s.s1)+"recommendations/", map[string]any{"learners": []any{recommend(s.liam, "repeat", "x")}}, 409)
	s.call(t, s.teacher, "POST", steps, step("agree"), 403)
	s.call(t, s.dos, "POST", steps, map[string]any{"step": "return", "note": ""}, 400)
	s.call(t, s.dos, "POST", steps, map[string]any{"step": "return", "note": "Look at Joy again."}, 200)
	told("once it is sent back", 1, 1, 0)
	if page := s.call(t, s.teacher, "GET", s.page(s.s1), nil, 200); page["status"] != "returned" || page["returned_note"] != "Look at Joy again." {
		t.Errorf("after it came back: %v %v", page["status"], page["returned_note"])
	}
	s.call(t, s.teacher, "POST", steps, step("send"), 200)
	s.call(t, s.dos, "POST", steps, step("agree"), 200)
	told("once it is agreed", 2, 1, 1)
	leads(s.head, "/admin/academics?check=decide")
	if page := s.call(t, s.head, "GET", s.page(s.s1), nil, 200); page["status"] != "agreed" {
		t.Errorf("status is %v, want agreed", page["status"])
	}
	if n := s.one(t, `SELECT count(*) FROM promotion_events e JOIN promotion_reviews r ON r.id = e.review_id WHERE r.class_id = $1`, s.s1); n != 7 {
		t.Errorf("%d steps are kept, want 7: three recommendations, sent, returned, sent, agreed", n)
	}
}

func TestWhoeverSentItCannotAgreeToIt(t *testing.T) {
	s := newSchool(t).serve()
	s.recommendAll(t)
	s.call(t, s.dos, "POST", s.page(s.s1)+"steps/", step("send"), 200) // standing in for the class teacher
	s.call(t, s.dos, "POST", s.page(s.s1)+"steps/", step("agree"), 409)
}

func TestARecommendationAgainstMaplesNeedsAReason(t *testing.T) {
	s := newSchool(t).serve()
	path := s.page(s.s1) + "recommendations/"
	s.call(t, s.teacher, "PUT", path, map[string]any{"learners": []any{recommend(s.mark, "promote_support", "  ")}}, 400)
	s.call(t, s.teacher, "PUT", path, map[string]any{"learners": []any{recommend(s.mark, "promote_support", "Ill for most of Term 2.")}}, 200)
	mark := s.learnerRow(t, s.call(t, s.teacher, "GET", s.page(s.s1), nil, 200), s.mark)
	if mark["recommended"] != "promote_support" || mark["reason"] != "Ill for most of Term 2." || mark["suggested"] != "repeat" {
		t.Errorf("Mark: %v", mark)
	}
	s.call(t, s.teacher, "PUT", path, map[string]any{"learners": []any{recommend(s.mark, "expelled", "x")}}, 400)
	s.call(t, s.teacher, "PUT", path, map[string]any{"learners": []any{recommend(s.outsider, "promote", "")}}, 409)
}

func TestOnlyTheClassTeacherAndLeadersOpenTheReview(t *testing.T) {
	s := newSchool(t).serve()
	other := s.Person("teacher", "subject_teacher", s.id)
	for who, id := range map[string]int64{"another school's head": s.outsider, "another teacher": other, "a learner": s.liam} {
		if code, _ := s.Call(id, "GET", s.page(s.s1), nil); code != 403 {
			t.Errorf("%s opens it: %d, want 403", who, code)
		}
	}
	s.call(t, s.outsider, "GET", fmt.Sprintf("/api/v1/schools/%d/promotion/classes/%d/", s.one(t, `SELECT institution_id FROM institutions_institutionmembership WHERE user_id = $1`, s.outsider), s.s1), nil, 404)
}

func TestASchoolSetsItsOwnTargetsAndEachSaveIsKept(t *testing.T) {
	s := newSchool(t).serve()
	level := s.one(t, `SELECT class_level_id FROM classes_class WHERE id = $1`, s.s1)
	rules := fmt.Sprintf("/api/v1/schools/%d/promotion/rules/%d/", s.id, level)
	mine := map[string]any{"average": 70, "outcomes": 70, "compulsory": 40, "projects": 100, "assessments": 100, "subject_ids": nil}
	s.call(t, s.teacher, "PUT", rules, mine, 403)
	s.call(t, s.dos, "PUT", rules, mine, 200)
	mine["average"] = 101
	s.call(t, s.dos, "PUT", rules, mine, 400)
	mine["average"] = 65
	s.call(t, s.head, "PUT", rules, mine, 200)
	if got := s.call(t, s.head, "GET", rules, nil, 200); got["version"] != 2.0 || got["average"] != 65.0 {
		t.Errorf("the rules are %v", got)
	}
	if n := s.one(t, `SELECT count(*) FROM promotion_policies WHERE school_id = $1`, s.id); n != 2 {
		t.Errorf("%d versions are kept, want 2", n)
	}
	if page := s.call(t, s.teacher, "GET", s.page(s.s1), nil, 200); page["targets"].(map[string]any)["average"] != 65.0 {
		t.Errorf("the review reads %v", page["targets"])
	}
}
