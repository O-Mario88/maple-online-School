package teachercourses_test

import (
	"context"
	"fmt"
	"net/http"
	"testing"
)

// studioCurriculum gives a subject at a class level seven curriculum topics, taught by the world's teacher in a class.
func studioCurriculum(t *testing.T, s world) (subject, level int64) {
	t.Helper()
	ctx := context.Background()
	scalar := func(q string, args ...any) int64 {
		t.Helper()
		var id int64
		if err := s.Pool.QueryRow(ctx, q, args...).Scan(&id); err != nil {
			t.Fatalf("fixture: %v", err)
		}
		return id
	}
	school := s.School("Studio School")
	subject = scalar(`INSERT INTO curriculum_subject (name) VALUES ($1) RETURNING id`, fmt.Sprintf("Studio Maths %d", s.teacher))
	offered := scalar(`INSERT INTO institutions_institutionsubject (is_offered, institution_id, subject_id) VALUES (true, $1, $2) RETURNING id`, school, subject)
	level = s.ClassLevel()
	t.Cleanup(func() {
		_, _ = s.Pool.Exec(ctx, `DELETE FROM curriculum_topic WHERE subject_id = $1`, subject)
		_, _ = s.Pool.Exec(ctx, `UPDATE classes_class SET institution_subject_id = NULL WHERE institution_subject_id = $1`, offered)
		_, _ = s.Pool.Exec(ctx, `DELETE FROM institutions_institutionsubject WHERE id = $1`, offered)
		_, _ = s.Pool.Exec(ctx, `DELETE FROM curriculum_subject WHERE id = $1`, subject)
	})
	topics := []struct {
		name, code, competency string
		order, periods         int
	}{
		// Stored out of order: the outline follows the curriculum's order, not the ids.
		{"Fractions", "ma-n2", "Works with fractions, decimals and percentages", 2, 4},
		{"Number Bases", "ma-n1", "Understands number bases and place value", 1, 3},
		{"Algebraic Expressions", "ma-a1", "Simplifies algebraic expressions", 3, 5},
		{"Equations", "ma-a2", "Solves linear equations", 4, 4},
		{"Functions", "ma-f1", "", 5, 2},
		{"Coordinate Geometry", "ma-g1", "Plots and reads graphs", 6, 6},
		{"Trigonometry", "ma-t1", "Uses sine, cosine and tangent", 7, 20},
	}
	for _, x := range topics {
		scalar(`INSERT INTO curriculum_topic (name, code, competency, "order", periods, class_level_id, subject_id) VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id`,
			x.name, x.code, x.competency, x.order, x.periods, level, subject)
	}
	class := s.Class(school, s.teacher)
	if _, err := s.Pool.Exec(ctx, `UPDATE classes_class SET class_level_id = $1, institution_subject_id = $2 WHERE id = $3`, level, offered, class); err != nil {
		t.Fatalf("fixture: %v", err)
	}
	return subject, level
}

func TestStudioBuildsAThreeLevelDraftFromTheCurriculum(t *testing.T) {
	s := setup(t)
	subject, level := studioCurriculum(t, s)

	// The subjects a teacher can build from: their own classes' subjects first, each with its curriculum's topics.
	s.call(t, s.learner, http.MethodGet, "studio/", nil, http.StatusForbidden)
	choices := list(t, s.call(t, s.teacher, http.MethodGet, "studio/", nil, http.StatusOK)["choices"])
	if len(choices) == 0 || id(t, map[string]any{"id": choices[0]["subject_id"]}) != subject || choices[0]["mine"] != true || choices[0]["topics"] != 7.0 {
		t.Fatalf("the teacher's own subject comes first, with its seven topics: %v", choices)
	}
	theirs := list(t, s.call(t, s.other, http.MethodGet, "studio/", nil, http.StatusOK)["choices"])
	for _, c := range theirs {
		if c["mine"] == true && id(t, map[string]any{"id": c["subject_id"]}) == subject {
			t.Fatalf("another teacher doesn't teach it: %v", c)
		}
	}

	s.call(t, s.learner, http.MethodPost, "studio/", map[string]any{"subject_id": subject, "class_level_id": level}, http.StatusForbidden)
	s.call(t, s.teacher, http.MethodPost, "studio/", map[string]any{"subject_id": subject, "class_level_id": level + 100000}, http.StatusBadRequest)

	course := s.call(t, s.teacher, http.MethodPost, "studio/", map[string]any{"subject_id": subject, "class_level_id": level}, http.StatusCreated)
	if course["status"] != "draft" || course["lessons"] != 7.0 || course["subject"] == "" {
		t.Fatalf("a draft with one lesson for each topic: %v", course)
	}
	got := titles(t, course)
	want := []string{
		"Level 1: Foundation: Number Bases Fractions Algebraic Expressions",
		"Level 2: Core Concepts: Equations Functions",
		"Level 3: Exam Mastery: Coordinate Geometry Trigonometry",
	}
	if fmt.Sprint(got) != fmt.Sprint(want) {
		t.Fatalf("the topics in order, in three levels:\n got %v\nwant %v", got, want)
	}
	objectives, _ := course["objectives"].([]any)
	if len(objectives) != 4 || objectives[0] != "Understands number bases and place value" {
		t.Fatalf("the first four competencies are the objectives: %v", objectives)
	}

	// Each lesson keeps its topic, so the review shows its competency tag; its length comes from the topic's periods.
	first := list(t, list(t, course["modules"])[0]["lessons"])[0]
	topic, _ := first["topic"].(map[string]any)
	if first["type"] != "reading" || first["minutes"] != 120.0 {
		t.Fatalf("the outline shows each lesson's type and length: %v", first)
	}
	if topic["code"] != "ma-n1" || topic["competency"] != "Understands number bases and place value" {
		t.Fatalf("the lesson's topic: %v", first)
	}
	lesson := s.call(t, s.teacher, http.MethodGet, fmt.Sprintf("lessons/%d/", id(t, first)), nil, http.StatusOK)
	if lesson["minutes"] != 120.0 || lesson["type"] != "reading" || lesson["done_rule"] != "open" {
		t.Fatalf("three 40-minute periods, read and marked done when opened: %v", lesson)
	}
	last := list(t, list(t, course["modules"])[2]["lessons"])[1]
	if l := s.call(t, s.teacher, http.MethodGet, fmt.Sprintf("lessons/%d/", id(t, last)), nil, http.StatusOK); l["minutes"] != 600.0 {
		t.Fatalf("a lesson's length stops at ten hours: %v", l)
	}

	// A copy keeps each lesson's topic.
	copied := s.call(t, s.teacher, http.MethodPost, fmt.Sprintf("%d/duplicate/", id(t, course)), nil, http.StatusCreated)
	if l := list(t, list(t, copied["modules"])[0]["lessons"])[0]; l["topic"] == nil {
		t.Fatalf("the copy's lesson lost its topic: %v", l)
	}

	// It is the teacher's own draft, like any other.
	mine := list(t, s.call(t, s.teacher, http.MethodGet, "", nil, http.StatusOK)["courses"])
	if len(mine) != 2 {
		t.Fatalf("the draft is in the teacher's courses: %v", mine)
	}
	s.call(t, s.other, http.MethodGet, fmt.Sprintf("%d/", id(t, course)), nil, http.StatusNotFound)
}

// TestStudioInASchoolOffersThatSchoolsCurriculum checks the X-Maple-School header: with a school chosen,
// Subject Builder lists only the subjects that school offers, and builds from no other.
func TestStudioInASchoolOffersThatSchoolsCurriculum(t *testing.T) {
	s := setup(t)
	subject, level := studioCurriculum(t, s) // offered at "Studio School"
	ctx := context.Background()
	var offering int64
	if err := s.Pool.QueryRow(ctx, `SELECT institution_id FROM institutions_institutionsubject WHERE subject_id = $1`, subject).Scan(&offering); err != nil {
		t.Fatal(err)
	}
	other := s.School("Studio Other School")
	for _, school := range []int64{offering, other} {
		if _, err := s.Pool.Exec(ctx, `INSERT INTO institutions_institutionmembership (role, status, joined_at, institution_id, user_id)
			VALUES ('subject_teacher', 'active', now(), $1, $2)`, school, s.teacher); err != nil {
			t.Fatal(err)
		}
	}
	has := func(school int64) bool {
		t.Helper()
		code, out := s.CallWithHeaders(s.teacher, http.MethodGet, base+"studio/", nil, map[string]string{"X-Maple-School": fmt.Sprint(school)})
		if code != http.StatusOK {
			t.Fatalf("studio in %d: %d %v", school, code, out)
		}
		for _, c := range list(t, out["choices"]) {
			if id(t, map[string]any{"id": c["subject_id"]}) == subject {
				return true
			}
		}
		return false
	}
	if !has(offering) {
		t.Fatal("the school that offers the subject lists it")
	}
	if has(other) {
		t.Fatal("a school that doesn't offer the subject leaves it out")
	}
	code, _ := s.CallWithHeaders(s.teacher, http.MethodPost, base+"studio/", map[string]any{"subject_id": subject, "class_level_id": level},
		map[string]string{"X-Maple-School": fmt.Sprint(other)})
	if code != http.StatusBadRequest {
		t.Fatalf("building a subject the chosen school doesn't offer: %d, want 400", code)
	}
}
