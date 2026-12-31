package teachercourses_test

import (
	"context"
	"fmt"
	"net/http"
	"testing"

	"github.com/go-chi/chi/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/catalogue"
	"github.com/O-Mario88/maple-online-School/api/internal/command"
	"github.com/O-Mario88/maple-online-School/api/internal/media"
	"github.com/O-Mario88/maple-online-School/api/internal/teachercourses"
	"github.com/O-Mario88/maple-online-School/api/internal/testkit"
)

type world struct {
	*testkit.World
	teacher, other, learner, admin int64
}

// setup gives an independent teacher, another teacher and a learner.
func setup(t *testing.T) world {
	t.Helper()
	w := testkit.New(t)
	r := chi.NewRouter()
	w.Auth.Mount(r)
	teachercourses.NewHandler(w.Pool, w.Auth.RequireUser).WithFiles(media.DiskBlobs{Dir: t.TempDir()}, teachercourses.FileSigner([]byte("teacher-courses-test-key-0123456789"))).Mount(r)
	command.NewHandler(w.Pool, w.Auth.RequireUser).Mount(r)
	catalogue.NewHandler(catalogue.NewPostgresStore(w.Pool)).MountLearner(r, w.Auth.RequireUser)
	w.Router = r
	s := world{World: w, teacher: w.Person("teacher", "", 0), other: w.Person("teacher", "", 0), learner: w.Person("student", "", 0),
		admin: w.Person("admin", "", 0)}
	// The quality-check cases the courses opened are Trust & Safety's records, kept apart from the teachers'.
	t.Cleanup(func() {
		_, _ = w.Pool.Exec(context.Background(), `DELETE FROM command_trust_cases WHERE id IN (SELECT case_id FROM teacher_courses WHERE teacher_id = ANY($1))`,
			[]int64{s.teacher, s.other})
	})
	return s
}

const base = "/api/v1/teacher/courses/"

func (s world) call(t *testing.T, who int64, method, path string, body any, want int) map[string]any {
	t.Helper()
	code, out := s.Call(who, method, base+path, body)
	if code != want {
		t.Fatalf("%s %s: want %d, got %d %v", method, path, want, code, out)
	}
	return out
}

func list(t *testing.T, v any) []map[string]any {
	t.Helper()
	raw, ok := v.([]any)
	if !ok {
		t.Fatalf("not a list: %v", v)
	}
	out := make([]map[string]any, len(raw))
	for i, x := range raw {
		out[i], _ = x.(map[string]any)
	}
	return out
}

func id(t *testing.T, m map[string]any) int64 {
	t.Helper()
	f, ok := m["id"].(float64)
	if !ok {
		t.Fatalf("no id: %v", m)
	}
	return int64(f)
}

// titles lists the course's modules, each with its lessons' titles: "Module: Lesson Lesson".
func titles(t *testing.T, course map[string]any) []string {
	t.Helper()
	var out []string
	for _, m := range list(t, course["modules"]) {
		line := fmt.Sprint(m["title"], ":")
		for _, l := range list(t, m["lessons"]) {
			line += fmt.Sprint(" ", l["title"])
		}
		out = append(out, line)
	}
	return out
}

func TestATeacherStartsACourseAndSetsItUp(t *testing.T) {
	s := setup(t)
	s.call(t, s.learner, http.MethodPost, "", map[string]any{"title": "Maths"}, http.StatusForbidden)
	s.call(t, s.teacher, http.MethodPost, "", map[string]any{"title": ""}, http.StatusBadRequest)

	course := s.call(t, s.teacher, http.MethodPost, "", map[string]any{"title": "O-Level Mathematics"}, http.StatusCreated)
	c := id(t, course)
	if course["status"] != "draft" || course["lessons"] != 1.0 {
		t.Fatalf("a new course is a draft with one lesson to start: %v", course)
	}
	if got := titles(t, course); len(got) != 1 || got[0] != "Module 1: Lesson 1" {
		t.Fatalf("the starting module: %v", got)
	}

	path := fmt.Sprintf("%d/", c)
	s.call(t, s.teacher, http.MethodPatch, path, map[string]any{"title": "  "}, http.StatusBadRequest)
	out := s.call(t, s.teacher, http.MethodPatch, path, map[string]any{"title": "O-Level Mathematics", "description": "Complete syllabus.",
		"board": "O-Level (Cambridge)", "subject": "Mathematics"}, http.StatusOK)
	if out["board"] != "O-Level (Cambridge)" || out["subject"] != "Mathematics" || out["description"] != "Complete syllabus." {
		t.Fatalf("the setup: %v", out)
	}

	mine := list(t, s.call(t, s.teacher, http.MethodGet, "", nil, http.StatusOK)["courses"])
	if len(mine) != 1 || id(t, mine[0]) != c {
		t.Fatalf("the teacher's courses: %v", mine)
	}
	if theirs := list(t, s.call(t, s.other, http.MethodGet, "", nil, http.StatusOK)["courses"]); len(theirs) != 0 {
		t.Fatalf("another teacher sees none of them: %v", theirs)
	}
	s.call(t, s.other, http.MethodGet, path, nil, http.StatusNotFound)
	s.call(t, s.other, http.MethodPatch, path, map[string]any{"title": "Mine now"}, http.StatusNotFound)
}

func TestModulesAndLessonsAreBuiltInOrder(t *testing.T) {
	s := setup(t)
	course := s.call(t, s.teacher, http.MethodPost, "", map[string]any{"title": "O-Level Mathematics"}, http.StatusCreated)
	c := id(t, course)
	first := list(t, course["modules"])[0]
	m1 := id(t, first)
	l1 := id(t, list(t, first["lessons"])[0])

	s.call(t, s.teacher, http.MethodPatch, fmt.Sprintf("modules/%d/", m1), map[string]any{"title": "Number Systems"}, http.StatusOK)
	s.call(t, s.teacher, http.MethodPatch, fmt.Sprintf("lessons/%d/", l1), map[string]any{"title": "Place Value and Rounding"}, http.StatusOK)
	l2 := id(t, s.call(t, s.teacher, http.MethodPost, fmt.Sprintf("modules/%d/lessons/", m1), map[string]any{"title": "Factors and Multiples"}, http.StatusCreated))
	quiz := s.call(t, s.teacher, http.MethodPost, fmt.Sprintf("modules/%d/lessons/", m1), map[string]any{"title": "Module Quiz", "kind": "quiz"}, http.StatusCreated)
	if quiz["kind"] != "quiz" {
		t.Fatalf("a quiz lesson: %v", quiz)
	}
	m2 := id(t, s.call(t, s.teacher, http.MethodPost, fmt.Sprintf("%d/modules/", c), map[string]any{"title": "Algebra"}, http.StatusCreated))
	s.call(t, s.other, http.MethodPost, fmt.Sprintf("modules/%d/lessons/", m2), map[string]any{"title": "Not mine"}, http.StatusNotFound)

	// Algebra first, and Factors before Place Value.
	s.call(t, s.teacher, http.MethodPost, fmt.Sprintf("%d/order/", c), map[string]any{"modules": []map[string]any{
		{"id": m2, "lessons": []int64{}},
		{"id": m1, "lessons": []int64{l2, l1, id(t, quiz)}},
	}}, http.StatusOK)
	got := titles(t, s.call(t, s.teacher, http.MethodGet, fmt.Sprintf("%d/", c), nil, http.StatusOK))
	want := []string{"Algebra:", "Number Systems: Factors and Multiples Place Value and Rounding Module Quiz"}
	if fmt.Sprint(got) != fmt.Sprint(want) {
		t.Fatalf("in order: got %v, want %v", got, want)
	}
	// An order that leaves a lesson out is refused.
	s.call(t, s.teacher, http.MethodPost, fmt.Sprintf("%d/order/", c), map[string]any{"modules": []map[string]any{
		{"id": m1, "lessons": []int64{l1}}, {"id": m2, "lessons": []int64{}},
	}}, http.StatusBadRequest)

	s.call(t, s.teacher, http.MethodDelete, fmt.Sprintf("lessons/%d/", l2), nil, http.StatusNoContent)
	s.call(t, s.teacher, http.MethodDelete, fmt.Sprintf("lessons/%d/", id(t, quiz)), nil, http.StatusNoContent)
	s.call(t, s.teacher, http.MethodDelete, fmt.Sprintf("lessons/%d/", l1), nil, http.StatusConflict) // the course's last lesson
	s.call(t, s.teacher, http.MethodDelete, fmt.Sprintf("modules/%d/", m2), nil, http.StatusNoContent)
	s.call(t, s.teacher, http.MethodDelete, fmt.Sprintf("modules/%d/", m1), nil, http.StatusConflict) // it holds the last lesson
	if c := s.call(t, s.teacher, http.MethodGet, fmt.Sprintf("%d/", c), nil, http.StatusOK); c["lessons"] != 1.0 {
		t.Fatalf("one lesson left: %v", c)
	}
}

func TestDuplicatingACourseCopiesItAsANewDraft(t *testing.T) {
	s := setup(t)
	course := s.call(t, s.teacher, http.MethodPost, "", map[string]any{"title": "O-Level Mathematics"}, http.StatusCreated)
	c := id(t, course)
	m1 := id(t, list(t, course["modules"])[0])
	s.call(t, s.teacher, http.MethodPost, fmt.Sprintf("modules/%d/lessons/", m1), map[string]any{"title": "Factors and Multiples"}, http.StatusCreated)

	s.call(t, s.other, http.MethodPost, fmt.Sprintf("%d/duplicate/", c), nil, http.StatusNotFound)
	dup := s.call(t, s.teacher, http.MethodPost, fmt.Sprintf("%d/duplicate/", c), nil, http.StatusCreated)
	if id(t, dup) == c || dup["title"] != "O-Level Mathematics (copy)" || dup["status"] != "draft" || dup["lessons"] != 2.0 {
		t.Fatalf("the copy: %v", dup)
	}
	if fmt.Sprint(titles(t, dup)) != fmt.Sprint(titles(t, s.call(t, s.teacher, http.MethodGet, fmt.Sprintf("%d/", c), nil, http.StatusOK))) {
		t.Fatalf("the copy's modules and lessons match: %v", titles(t, dup))
	}
}
