package schoollearners

import (
	"context"
	"fmt"
	"net/http"
	"testing"

	"github.com/go-chi/chi/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/testkit"
)

type world struct {
	*testkit.World
	school, other, head, registrar, teacher, outsider int64
	s1, s2, maths, art, science2                      int64
}

func newWorld(t *testing.T) world {
	tw := testkit.New(t)
	w := world{World: tw, school: tw.School("Learners School"), other: tw.School("Other School")}
	w.head = tw.Person("institution", "headteacher", w.school)
	w.registrar = tw.Person("institution", "registrar", w.school)
	w.teacher = tw.Person("teacher", "class_teacher", w.school)
	w.outsider = tw.Person("institution", "headteacher", w.other)
	w.s1, w.s2 = w.stream(t, "S1", "S1", 3), w.stream(t, "S2 East", "S2", 0)
	w.maths = w.subjectClass(t, w.s1, "Mathematics")
	w.art = w.subjectClass(t, w.s1, "Art and Design")
	w.science2 = w.subjectClass(t, w.s2, "Mathematics")
	r := chi.NewRouter()
	NewHandler(tw.Pool, tw.Auth.RequireUser).Mount(r)
	tw.Router = r
	t.Cleanup(func() {
		for _, q := range []string{
			`DELETE FROM classes_classenrollment WHERE enrolled_class_id IN (SELECT id FROM classes_class WHERE institution_id = $1)`,
			`DELETE FROM classes_class WHERE institution_id = $1`,
			`DELETE FROM institutions_institutionsubject WHERE institution_id = $1`,
		} {
			if _, err := tw.Pool.Exec(context.Background(), q, w.school); err != nil {
				t.Errorf("cleanup: %v", err)
			}
		}
	})
	return w
}

func (w world) exec(t *testing.T, sql string, args ...any) {
	t.Helper()
	if _, err := w.Pool.Exec(t.Context(), sql, args...); err != nil {
		t.Fatalf("%s: %v", sql, err)
	}
}

func (w world) id(t *testing.T, sql string, args ...any) int64 {
	t.Helper()
	var id int64
	if err := w.Pool.QueryRow(t.Context(), sql, args...).Scan(&id); err != nil {
		t.Fatalf("%s: %v", sql, err)
	}
	return id
}

func (w world) stream(t *testing.T, name, level string, seats int) int64 {
	return w.id(t, `INSERT INTO classes_class (title, visibility, is_published, created_at, class_level_id, institution_id, teacher_id, description, is_stream, capacity)
		SELECT $1, 'institution', true, now(), l.id, $2, $3, '', true, NULLIF($4::int, 0) FROM curriculum_classlevel l WHERE l.name = $5 RETURNING id`, name, w.school, w.teacher, seats, level)
}

func (w world) subjectClass(t *testing.T, stream int64, subject string) int64 {
	offered := w.id(t, `INSERT INTO institutions_institutionsubject (is_offered, custom_name, institution_id, subject_id)
		SELECT true, '', $1, s.id FROM curriculum_subject s WHERE s.name = $2 AND EXISTS (SELECT 1 FROM curriculum_subjectcombination x JOIN curriculum_classlevel l ON l.id = x.class_level_id WHERE x.subject_id = s.id AND l.name = 'S1') ON CONFLICT (institution_id, subject_id) DO UPDATE SET is_offered = true RETURNING id`, w.school, subject)
	return w.id(t, `INSERT INTO classes_class (title, visibility, is_published, created_at, class_level_id, institution_id, teacher_id, description, is_stream, institution_subject_id, stream_id)
		SELECT $1 || ' ' || title, 'institution', true, now(), class_level_id, institution_id, teacher_id, '', false, $2, id FROM classes_class WHERE id = $3 RETURNING id`, subject, offered, stream)
}

func (w world) learner(t *testing.T, name, admission string) int64 {
	id := w.Person("student", "student", w.school)
	w.exec(t, `UPDATE accounts_user SET full_name = $2 WHERE id = $1`, id, name)
	w.exec(t, `INSERT INTO accounts_studentprofile (onboarding_status, student_id_number, user_id) VALUES ('completed', NULLIF($2, ''), $1)
		ON CONFLICT (user_id) DO UPDATE SET student_id_number = EXCLUDED.student_id_number`, id, admission)
	return id
}

func (w world) url(rest string) string { return fmt.Sprintf("/api/v1/schools/%d/%s", w.school, rest) }

func (w world) must(t *testing.T, user int64, method, path string, body any, want int) map[string]any {
	t.Helper()
	code, out := w.Call(user, method, path, body)
	if code != want {
		t.Fatalf("%s %s: %d %v, want %d", method, path, code, out, want)
	}
	return out
}

func row(t *testing.T, page map[string]any, learner int64) map[string]any {
	t.Helper()
	for _, r := range page["learners"].([]any) {
		if m := r.(map[string]any); int64(m["id"].(float64)) == learner {
			return m
		}
	}
	return nil
}

func (w world) in(t *testing.T, learner int64) map[int64]bool {
	t.Helper()
	rows, err := w.Pool.Query(t.Context(), `SELECT enrolled_class_id FROM classes_classenrollment WHERE student_id = $1 AND status = 'active'`, learner)
	if err != nil {
		t.Fatal(err)
	}
	defer rows.Close()
	out := map[int64]bool{}
	for rows.Next() {
		var id int64
		if err := rows.Scan(&id); err != nil {
			t.Fatal(err)
		}
		out[id] = true
	}
	return out
}

// Audit J01e, WDR-screen: no page listed the school's learners, and one the school had could not be put in a class.
func TestASchoolSeesItsLearnersAndPutsOneInAClass(t *testing.T) {
	w := newWorld(t)
	tag := fmt.Sprint(w.school)
	moses, sarah := w.learner(t, "Moses Kato", "LS-1-"+tag), w.learner(t, "Sarah Nambi", "LS-2-"+tag)
	w.Enrol(w.s1, sarah)
	parent := w.Person("parent", "", 0)
	w.LinkParent(parent, sarah, "approved")
	gone := w.learner(t, "Gone Learner", "")
	w.exec(t, `UPDATE institutions_institutionmembership SET status = 'inactive' WHERE user_id = $1`, gone)

	page := w.must(t, w.registrar, http.MethodGet, w.url("learners/"), nil, http.StatusOK)
	counts := page["counts"].(map[string]any)
	if counts["learners"] != 2.0 || counts["no_class"] != 1.0 || counts["no_badge"] != 2.0 {
		t.Errorf("counts are of the learners at the school now: %v", counts)
	}
	m, s := row(t, page, moses), row(t, page, sarah)
	if m["class"] != "" || m["admission"] != "LS-1-"+tag || m["badge"] != false || len(m["parents"].([]any)) != 0 {
		t.Errorf("a learner with no class says so: %v", m)
	}
	if s["class"] != "S1" || len(s["parents"].([]any)) != 1 || row(t, page, gone) != nil {
		t.Errorf("a learner's class and parents: %v", s)
	}
	stream := page["streams"].([]any)[0].(map[string]any)
	if stream["name"] != "S1" || stream["enrolled"] != 1.0 || stream["capacity"] != 3.0 || stream["teacher"] == "" || len(stream["subject_classes"].([]any)) != 2 {
		t.Errorf("what the box offers for a class: %v", stream)
	}
	for _, c := range stream["subject_classes"].([]any) {
		if m := c.(map[string]any); m["core"] != (m["name"] == "Mathematics S1") {
			t.Errorf("core subjects are the class's own: %v", m)
		}
	}

	w.must(t, w.registrar, http.MethodPut, w.url(fmt.Sprintf("learners/%d/class/", moses)), map[string]any{"stream_id": w.s1, "subject_classes": []int64{w.maths}}, http.StatusOK)
	if in := w.in(t, moses); !in[w.s1] || !in[w.maths] || in[w.art] {
		t.Errorf("Moses is in S1 and the subject classes ticked: %v", in)
	}
	if n := w.Notes(moses, "class_joined"); n != 1 {
		t.Errorf("Moses is told once: %d", n)
	}
	// Moving to another class leaves the old one and its subjects; the record of having been there stays.
	w.must(t, w.head, http.MethodPut, w.url(fmt.Sprintf("learners/%d/class/", moses)), map[string]any{"stream_id": w.s2, "subject_classes": []int64{w.science2}}, http.StatusOK)
	if in := w.in(t, moses); !in[w.s2] || !in[w.science2] || in[w.s1] || in[w.maths] {
		t.Errorf("Moses moved to S2 East: %v", in)
	}
	if n := w.id(t, `SELECT count(*) FROM classes_classenrollment WHERE student_id = $1 AND status <> 'active'`, moses); n != 2 {
		t.Errorf("the classes left are kept on record: %d", n)
	}
}

func TestALearnerIsPutOnlyWhereTheyFit(t *testing.T) {
	w := newWorld(t)
	moses := w.learner(t, "Moses Kato", "")
	stranger := w.Person("student", "student", w.other)
	put := func(learner int64) string { return w.url(fmt.Sprintf("learners/%d/class/", learner)) }
	w.must(t, w.head, http.MethodPut, put(stranger), map[string]any{"stream_id": w.s1}, http.StatusNotFound)
	w.must(t, w.head, http.MethodPut, put(moses), map[string]any{"stream_id": 0}, http.StatusBadRequest)
	w.must(t, w.head, http.MethodPut, put(moses), map[string]any{"stream_id": w.maths}, http.StatusBadRequest)
	w.must(t, w.head, http.MethodPut, put(moses), map[string]any{"stream_id": w.s1, "subject_classes": []int64{w.science2}}, http.StatusBadRequest)
	for range 3 {
		w.Enrol(w.s1, w.learner(t, "Another", ""))
	}
	w.must(t, w.head, http.MethodPut, put(moses), map[string]any{"stream_id": w.s1}, http.StatusConflict)
	for name, user := range map[string]int64{"a teacher": w.teacher, "another school's head": w.outsider, "the learner": moses} {
		for _, call := range []struct{ method, path string }{{http.MethodGet, w.url("learners/")}, {http.MethodPut, put(moses)}, {http.MethodPost, w.url("sign-in-badges/")}} {
			if code, _ := w.Call(user, call.method, call.path, map[string]any{"stream_id": w.s2}); code != http.StatusForbidden {
				t.Errorf("%s %s by %s: %d", call.method, call.path, name, code)
			}
		}
	}
}

func TestTheLearnersListIsSearchedFilteredAndPaged(t *testing.T) {
	w := newWorld(t)
	tag := fmt.Sprint(w.school)
	ruth := w.learner(t, "Ruth Apio", "FIND-"+tag)
	w.Enrol(w.s1, ruth)
	gone := w.learner(t, "Gone Learner", "")
	w.exec(t, `UPDATE institutions_institutionmembership SET status = 'inactive' WHERE user_id = $1`, gone)
	for range pageSize {
		w.learner(t, "Many Learner", "")
	}
	for query, want := range map[string]int64{"?q=apio": 1, "?q=find-" + tag: 1, "?q=100%25": 0, "?class=" + fmt.Sprint(w.s1): 1, "?class=none": pageSize, "?status=left": 1, "?page=2": pageSize + 1} {
		page := w.must(t, w.head, http.MethodGet, w.url("learners/"+query), nil, http.StatusOK)
		if page["count"] != float64(want) {
			t.Errorf("%s found %v, want %d", query, page["count"], want)
		}
		if query == "?page=2" && len(page["learners"].([]any)) != 1 {
			t.Errorf("the second page holds the rest: %d", len(page["learners"].([]any)))
		}
	}
}

// The badges made together are for learners who have none: a badge already given out keeps working.
func TestBadgesAreMadeForLearnersWithNone(t *testing.T) {
	w := newWorld(t)
	stella, liam := w.learner(t, "Stella Among", ""), w.learner(t, "Liam Okello", "")
	w.Enrol(w.s1, stella)
	w.exec(t, `INSERT INTO learner_badges (learner_id, institution_id, code_hash, pin_hash) VALUES ($1, $2, decode(md5(random()::text) || md5(random()::text), 'hex'), 'x')`, liam, w.school)
	made := w.must(t, w.registrar, http.MethodPost, w.url("sign-in-badges/"), map[string]any{}, http.StatusCreated)
	badges := made["badges"].([]any)
	if len(badges) != 1 || made["left"] != 0.0 {
		t.Fatalf("one learner had no badge: %v", made)
	}
	b := badges[0].(map[string]any)
	if int64(b["learner_id"].(float64)) != stella || b["name"] != "Stella Among" || b["class"] != "S1" || len(b["badge"].(string)) != 12 || len(b["pin"].(string)) != 4 {
		t.Errorf("a badge to print")
	}
	if row(t, w.must(t, w.head, http.MethodGet, w.url("learners/"), nil, http.StatusOK), stella)["badge"] != true {
		t.Error("the list says the badge is ready")
	}
	if n := w.id(t, `SELECT count(*) FROM learner_badges WHERE learner_id = $1 AND revoked_at IS NULL`, liam); n != 1 {
		t.Errorf("Liam's badge is left alone: %d", n)
	}
}
