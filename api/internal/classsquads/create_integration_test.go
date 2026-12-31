package classsquads

import (
	"context"
	"fmt"
	"net/http"
	"strings"
	"testing"
)

// makingWorld is a squad world whose class teaches one subject, with a topic of two outcomes, a third learner in
// the class and one who is not.
type makingWorld struct {
	squadWorld
	t              *testing.T
	ruth, outsider int64
	subject        string
	topic          int64
	outcomes       []int64
}

func newMakingWorld(t *testing.T) makingWorld {
	t.Helper()
	m := makingWorld{squadWorld: newSquadWorld(t), t: t}
	ctx := context.Background()
	var offering int64
	if err := m.w.Pool.QueryRow(ctx, `
		WITH made AS (
		  INSERT INTO institutions_institutionsubject (institution_id, subject_id, is_offered, custom_name)
		  SELECT $1, s.id, true, '' FROM curriculum_subject s ORDER BY s.id LIMIT 1 RETURNING id, subject_id)
		SELECT made.id, s.name FROM made JOIN curriculum_subject s ON s.id = made.subject_id`, m.school).Scan(&offering, &m.subject); err != nil {
		t.Fatal(err)
	}
	if _, err := m.w.Pool.Exec(ctx, `UPDATE classes_class SET institution_subject_id = $2 WHERE id = $1`, m.class, offering); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		ctx := context.Background()
		_, _ = m.w.Pool.Exec(ctx, `DELETE FROM study_squads WHERE class_id = $1`, m.class)
		_, _ = m.w.Pool.Exec(ctx, `UPDATE classes_class SET institution_subject_id = NULL WHERE id = $1`, m.class)
		_, _ = m.w.Pool.Exec(ctx, `DELETE FROM institutions_institutionsubject WHERE id = $1`, offering)
	})
	m.ruth = m.w.Person("student", "student", m.school)
	m.w.Enrol(m.class, m.ruth)
	m.outsider = m.w.Person("student", "student", m.school)
	// The world's first squad has Amina and Joel in it: free them so a new squad may take them.
	if _, err := m.w.Pool.Exec(ctx, `DELETE FROM study_squad_members WHERE squad_id = $1`, m.squad); err != nil {
		t.Fatal(err)
	}
	if err := m.w.Pool.QueryRow(ctx, `
		INSERT INTO curriculum_topic (name, "order", class_level_id, subject_id)
		SELECT 'Profit and loss', 900, c.class_level_id, i.subject_id FROM classes_class c
		  JOIN institutions_institutionsubject i ON i.id = c.institution_subject_id WHERE c.id = $1 RETURNING id`, m.class).Scan(&m.topic); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		_, _ = m.w.Pool.Exec(context.Background(), `DELETE FROM curriculum_topiccompetency WHERE topic_id = $1`, m.topic)
		_, _ = m.w.Pool.Exec(context.Background(), `DELETE FROM curriculum_topic WHERE id = $1`, m.topic)
	})
	for i, words := range []string{"Work out a profit", "Compare two suppliers"} {
		var id int64
		if err := m.w.Pool.QueryRow(ctx, `INSERT INTO curriculum_topiccompetency (description, curriculum_version_id, topic_id, position)
			VALUES ($1, (SELECT min(id) FROM curriculum_curriculumversion), $2, $3) RETURNING id`, words, m.topic, i).Scan(&id); err != nil {
			t.Fatal(err)
		}
		m.outcomes = append(m.outcomes, id)
	}
	return m
}

// wanted is a whole squad as the teacher fills it in.
func (m makingWorld) wanted(name string, learners ...int64) map[string]any {
	return map[string]any{"class_id": m.class, "name": name, "topic_id": m.topic, "outcome_ids": m.outcomes, "learner_ids": learners,
		"objective": "Every learner can work out a profit alone.", "description": "Small businesses.", "max_members": 5,
		"starts_on": "2026-12-14", "ends_on": "", "rules": "Be kind.", "allow_files": false, "allow_video": true, "allow_group_work": true}
}

func (m makingWorld) make(staff int64, body map[string]any) (int, map[string]any) {
	return m.w.Call(staff, http.MethodPost, "/api/v1/class-squads/", body)
}

func (m makingWorld) add(staff, squad int64, learners ...int64) (int, map[string]any) {
	return m.w.Call(staff, http.MethodPost, fmt.Sprintf("/api/v1/class-squads/%d/members/", squad), map[string]any{"learner_ids": learners})
}

// said is the reason the API gave for refusing.
func said(body map[string]any) string {
	s, _ := body["detail"].(string)
	return s
}

// Edwin, 24 December 2026: "class squad is created by the teacher and each group should be for a specific subject not
// all or random subject."
func TestTheClassTeacherMakesASquadForTheClassSubject(t *testing.T) {
	m := newMakingWorld(t)
	code, made := m.make(m.teacher, m.wanted("  Profit and loss  ", m.amina, m.joel))
	if code != http.StatusCreated {
		t.Fatalf("the class's teacher makes a squad = %d %v", code, made)
	}
	members, _ := made["members"].([]any)
	if made["name"] != "Profit and loss" || made["subject"] != m.subject || made["class_id"] != float64(m.class) || len(members) != 2 ||
		byID(made["members"], "learner_id", m.amina) == nil {
		t.Errorf("the new squad = %v, want its name, the class's subject %q and both learners", made, m.subject)
	}
	id := int64(made["id"].(float64))
	m.add(m.teacher, id, m.amina)
	for _, learner := range []int64{m.amina, m.joel} {
		if n := m.w.Notes(learner, "study"); n != 1 {
			t.Errorf("a learner put in the squad was told %d times, want once", n)
		}
	}
	var subject string
	var by, class int64
	if err := m.w.Pool.QueryRow(context.Background(), `SELECT subject, COALESCE(created_by, 0), class_id FROM study_squads WHERE id = $1`, id).Scan(&subject, &by, &class); err != nil {
		t.Fatal(err)
	}
	if subject != m.subject || by != m.teacher || class != m.class {
		t.Errorf("stored subject %q by %d for class %d, want %q by %d for %d", subject, by, class, m.subject, m.teacher, m.class)
	}
	if n, detail := m.logged(t, "Made a study squad"); n != 1 || !strings.Contains(detail, "Profit and loss") {
		t.Errorf("the school's log holds %d entries (%q), want one naming the squad", n, detail)
	}

	// It is among the squads the teacher looks after, with its subject, and each learner reads it as theirs.
	_, list := m.w.Call(m.teacher, http.MethodGet, "/api/v1/class-squads/", nil)
	if row := byID(list["squads"], "id", id); row == nil || row["subject"] != m.subject || row["members"] != float64(2) {
		t.Errorf("the teacher's list = %v", list)
	}
	_, mine := m.w.Call(m.amina, http.MethodGet, "/api/v1/learner/squads/", nil)
	found := false
	for _, one := range mine["squads"].([]any) {
		if sq := one.(map[string]any); sq["id"] == made["slug"] {
			found = sq["subject"] == m.subject
		}
	}
	if !found {
		t.Errorf("the learner's squads = %v, want the new squad with its subject", mine["squads"])
	}

	// The teacher adds a learner of the class later.
	code, after := m.add(m.teacher, id, m.ruth)
	if list, _ := after["members"].([]any); code != http.StatusOK || len(list) != 3 {
		t.Fatalf("adding a learner = %d %v", code, after)
	}
	if code, again := m.add(m.teacher, id, m.ruth); code != http.StatusOK || len(again["members"].([]any)) != 3 {
		t.Errorf("adding the same learner again = %d %v, want no change", code, again)
	}
}

func TestOnlyTheClassTeacherMakesASquadAndOnlyForASubjectClass(t *testing.T) {
	m := newMakingWorld(t)
	good := func() map[string]any {
		return m.wanted("Profit and loss", m.amina, m.joel)
	}
	other := m.w.Person("teacher", "subject_teacher", m.school)
	for name, who := range map[string]int64{"another teacher": other, "the headteacher": m.head, "a learner": m.amina} {
		if code, body := m.make(who, good()); code != http.StatusNotFound {
			t.Errorf("%s makes a squad = %d %v, want Not found", name, code, body)
		}
	}
	for name, change := range map[string]func(map[string]any){
		"no name":                    func(b map[string]any) { b["name"] = "   " },
		"a name too long":            func(b map[string]any) { b["name"] = strings.Repeat("a", 81) },
		"a name with a phone number": func(b map[string]any) { b["name"] = "Call 0772 123 456" },
		"a learner not in the class": func(b map[string]any) { b["learner_ids"] = []int64{m.amina, m.outsider} },
		"the same learner twice":     func(b map[string]any) { b["learner_ids"] = []int64{m.amina, m.amina} },
	} {
		body := good()
		change(body)
		if code, refused := m.make(m.teacher, body); code != http.StatusBadRequest || said(refused) == "" {
			t.Errorf("%s = %d %v, want 400 with the reason", name, code, refused)
		}
	}
	code, made := m.make(m.teacher, m.wanted("Simple interest", m.amina, m.joel))
	if code != http.StatusCreated {
		t.Fatalf("a squad = %d %v", code, made)
	}
	id := int64(made["id"].(float64))
	if code, body := m.add(m.head, id, m.ruth); code != http.StatusNotFound {
		t.Errorf("the headteacher adds a learner = %d %v, want Not found", code, body)
	}
	if code, body := m.add(m.teacher, id, m.outsider); code != http.StatusBadRequest {
		t.Errorf("adding a learner not in the class = %d %v, want 400", code, body)
	}

	// A class that teaches no one subject (a stream, say) has no study squad.
	if _, err := m.w.Pool.Exec(context.Background(), `UPDATE classes_class SET institution_subject_id = NULL WHERE id = $1`, m.class); err != nil {
		t.Fatal(err)
	}
	if code, refused := m.make(m.teacher, good()); code != http.StatusBadRequest || !strings.Contains(said(refused), "one subject") {
		t.Errorf("a squad for a class with no subject = %d %v, want 400 saying a squad is for one subject", code, refused)
	}
}
