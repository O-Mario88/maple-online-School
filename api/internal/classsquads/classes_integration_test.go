package classsquads

import (
	"context"
	"net/http"
	"testing"
)

// The Study Squads page is for one class and one subject at a time. The list says which there are: the classes the
// caller teaches one subject to, and those whose squads they look after. A class is named as the school names it: the
// stream all its learners are in, else its level.
func TestTheSquadsListNamesTheClassesAndSubjects(t *testing.T) {
	m := newMakingWorld(t)
	ctx := context.Background()
	classes := func(staff int64) []map[string]any {
		t.Helper()
		code, body := m.w.Call(staff, http.MethodGet, "/api/v1/class-squads/", nil)
		list, ok := body["classes"].([]any)
		if code != http.StatusOK || !ok {
			t.Fatalf("the squads = %d, classes %v", code, body["classes"])
		}
		out := make([]map[string]any, len(list))
		for i, one := range list {
			out[i] = one.(map[string]any)
		}
		return out
	}
	var level, teacher string
	if err := m.w.Pool.QueryRow(ctx, `SELECT l.name, u.full_name FROM classes_class c JOIN curriculum_classlevel l ON l.id = c.class_level_id
		JOIN accounts_user u ON u.id = c.teacher_id WHERE c.id = $1`, m.class).Scan(&level, &teacher); err != nil {
		t.Fatal(err)
	}

	// A class of theirs that teaches no one subject can hold no squad, so it is not offered.
	noSubject := m.w.Class(m.school, m.teacher)
	got := classes(m.teacher)
	if len(got) != 1 {
		t.Fatalf("the teacher is offered %v, want their one subject class (not %d)", got, noSubject)
	}
	if c := got[0]; int64(c["id"].(float64)) != m.class || c["name"] != level || c["subject"] != m.subject || c["own"] != true || c["teacher"] != teacher {
		t.Errorf("class = %v, want %d named %q for %q, their own", c, m.class, level, m.subject)
	}

	// Every learner of the class is in one stream: the class goes by that name.
	stream := m.w.Class(m.school, m.teacher)
	if _, err := m.w.Pool.Exec(ctx, `UPDATE classes_class s SET is_stream = true, title = 'Senior 1 East', class_level_id = c.class_level_id FROM classes_class c WHERE s.id = $1 AND c.id = $2`, stream, m.class); err != nil {
		t.Fatal(err)
	}
	for _, learner := range []int64{m.amina, m.joel} {
		m.w.Enrol(stream, learner)
	}
	if c := classes(m.teacher)[0]; c["name"] != level {
		t.Errorf("Ruth is in no stream, so the class is %v, want its level %q", c["name"], level)
	}
	m.w.Enrol(stream, m.ruth)
	if c := classes(m.teacher)[0]; c["name"] != "Senior 1 East" {
		t.Errorf("a class all of one stream is %v, want Senior 1 East", c["name"])
	}

	// A leader looks after the class's squads and makes none; a teacher of nothing here is offered nothing.
	head := m.w.Person("institution", "headteacher", m.school)
	if got := classes(head); len(got) != 1 || got[0]["own"] != false || int64(got[0]["id"].(float64)) != m.class {
		t.Errorf("the headteacher is offered %v, want the class with a squad, not their own", got)
	}
	if got := classes(m.w.Person("teacher", "class_teacher", m.school)); len(got) != 0 {
		t.Errorf("a teacher of no class is offered %v", got)
	}
}
