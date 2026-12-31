package curriculum

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"reflect"
	"slices"
	"testing"

	"github.com/O-Mario88/maple-online-School/api/internal/testkit"
)

// schemeFixture is a secondary school with a term, its staff and a learner, S1 Geography with two official topics
// and their outcomes on the class's curriculum version, and resources to attach to a lesson plan: some the school
// may use and some it may not (docs/curriculum-cbc.md phase 6d).
type schemeFixture struct {
	w                                                               *testkit.World
	school, otherSchool, term, otherTerm                            int64
	head, dos, teacher, classTeacher, colleague, registrar, learner int64
	otherHead                                                       int64
	s1, p7, geography, physics, primaryOnly                         int64
	topics                                                          [2]int64
	physicsTopic                                                    int64
	outcomes                                                        [3]int64 // two on topics[0], one on topics[1]
	skill, issue, value                                             int64
	book, otherSchoolBook, physicsBook                              string
	exercise, otherSchoolExercise                                   int64
	activity, otherSchoolActivity, rubric, otherSchoolRubric        int64
}

const schemesPath = "/api/v1/curriculum/schemes/"

func newSchemeFixture(t *testing.T) *schemeFixture {
	t.Helper()
	w := setupWorld(t)
	ctx := context.Background()
	scalar := func(q string, args ...any) int64 {
		t.Helper()
		var id int64
		if err := w.Pool.QueryRow(ctx, q, args...).Scan(&id); err != nil {
			t.Fatalf("%s: %v", q, err)
		}
		return id
	}
	f := &schemeFixture{w: w}
	f.school, f.otherSchool = w.School("Schemes"), w.School("Another school")
	f.term, f.otherTerm = w.Term(f.school), w.Term(f.otherSchool)
	f.head = w.Person("teacher", "headteacher", f.school)
	f.dos = w.Person("teacher", "dos", f.school)
	f.teacher = w.Person("teacher", "subject_teacher", f.school)
	f.classTeacher = w.Person("teacher", "class_teacher", f.school)
	f.colleague = w.Person("teacher", "subject_teacher", f.school)
	f.registrar = w.Person("teacher", "registrar", f.school)
	f.learner = w.Person("student", "student", f.school)
	f.otherHead = w.Person("teacher", "headteacher", f.otherSchool)

	_, s1, s1Subjects, _ := classSubjects(t, w, "S1")
	_, p7, _, _ := classSubjects(t, w, "P7")
	f.s1, f.p7, f.geography, f.physics = s1, p7, s1Subjects["GEO"], s1Subjects["PHY"]
	f.primaryOnly = scalar(`SELECT subject_id FROM curriculum_subjectcombination WHERE class_level_id = $1
		AND subject_id NOT IN (SELECT subject_id FROM curriculum_subjectcombination WHERE class_level_id = $2) ORDER BY 1 LIMIT 1`, p7, s1)
	offered := scalar(`INSERT INTO institutions_institutionsubject (institution_id, subject_id, is_offered) VALUES ($1, $2, true) RETURNING id`, f.school, f.geography)
	for _, who := range []int64{f.teacher, f.classTeacher, f.colleague} {
		scalar(`UPDATE classes_class SET class_level_id = $2, institution_subject_id = $3 WHERE id = $1 RETURNING id`, w.Class(f.school, who), s1, offered)
	}
	version := scalar(`SELECT cv.id FROM curriculum_classlevel cl JOIN curriculum_curriculumversion cv ON cv.education_level_id = cl.level_id
		AND cv.status IN ('approved', 'active') WHERE cl.id = $1 ORDER BY (cv.status = 'active') DESC, cv.is_active DESC, cv.id DESC LIMIT 1`, s1)
	topic := func(name string, order int, subject int64) int64 {
		return scalar(`INSERT INTO curriculum_topic (name, "order", class_level_id, subject_id) VALUES ($1, $2, $3, $4) RETURNING id`,
			name+" (schemes test)", order, s1, subject)
	}
	// Inserted out of order: a scheme from the curriculum follows the topics' order, not their ids.
	f.topics[1] = topic("Weather and Climate", 961, f.geography)
	f.topics[0] = topic("Map Reading", 960, f.geography)
	f.physicsTopic = topic("Measurement", 962, f.physics)
	outcome := func(topic int64, code, text string) int64 {
		return scalar(`INSERT INTO curriculum_topiccompetency (description, code, curriculum_version_id, topic_id)
			VALUES ($1, $2, $3, $4) RETURNING id`, text, code, version, topic)
	}
	f.outcomes[0] = outcome(f.topics[0], "a", "Reads a map's scale")
	f.outcomes[1] = outcome(f.topics[0], "b", "Gives a grid reference")
	f.outcomes[2] = outcome(f.topics[1], "a", "Records the weather")
	outcome(f.physicsTopic, "a", "Measures length")
	element := func(kind string) int64 {
		return scalar(`SELECT id FROM curriculum_framework_elements WHERE version_id = $1 AND kind = $2 ORDER BY position LIMIT 1`, version, kind)
	}
	f.skill, f.issue, f.value = element("generic_skill"), element("cross_cutting_issue"), element("value")

	item := func(title, scope string, owner any, subject int64) string {
		t.Helper()
		var id string
		if err := w.Pool.QueryRow(ctx, `INSERT INTO resources_contentitem (id, title, description, content_type, owner_type, school_level,
			visibility_scope, publication_status, moderation_status, rejection_reason, external_url, mime_type, vimeo_video_id,
			vimeo_upload_status, language, version, is_featured, created_at, updated_at, class_level_id, subject_id,
			owner_institution_id, uploaded_by_id, published_at)
			VALUES (gen_random_uuid(), $1, '', 'notes', 'institution', 'secondary', $2, 'published', 'approved', '', '',
			'application/pdf', '', 'none', 'en', 1, false, now(), now(), $3, $4, $5, $6, now()) RETURNING id::text`,
			title+" (schemes test)", scope, s1, subject, owner, f.head).Scan(&id); err != nil {
			t.Fatal(err)
		}
		return id
	}
	f.book = item("Map Reading Notes", "institution", f.school, f.geography)
	f.otherSchoolBook = item("Another school's map notes", "institution", f.otherSchool, f.geography)
	f.physicsBook = item("Measurement Notes", "global", nil, f.physics)

	origin := func(school any, maple, own string) string {
		if school == nil {
			return maple
		}
		return own
	}
	exercise := func(title string, school any) int64 {
		return scalar(`INSERT INTO exercises (title, curriculum_version_id, class_level_id, subject_id, topic_id, difficulty, origin,
			institution_id, status, published_at) VALUES ($1, $2, $3, $4, $5, 'standard', $6, $7, 'published', now()) RETURNING id`,
			title+" (schemes test)", version, s1, f.geography, f.topics[0], origin(school, "maple", "school"), school)
	}
	f.exercise = exercise("Grid references", f.school)
	f.otherSchoolExercise = exercise("Another school's scales", f.otherSchool)
	rubric := func(school any) int64 {
		return scalar(`INSERT INTO assessment_rubrics (title, origin, institution_id) VALUES ('Schemes test rubric', $1, $2) RETURNING id`,
			origin(school, "maple_formative", "school_formative"), school)
	}
	activity := func(title string, school any, rubric int64) int64 {
		return scalar(`INSERT INTO learning_activities (kind, title, curriculum_version_id, class_level_id, subject_id, rubric_id, origin,
			institution_id, status, published_at) VALUES ('integration', $1, $2, $3, $4, $5, $6, $7, 'published', now()) RETURNING id`,
			title+" (schemes test)", version, s1, f.geography, rubric, origin(school, "maple", "school"), school)
	}
	f.rubric, f.otherSchoolRubric = rubric(nil), rubric(f.otherSchool)
	f.activity = activity("Mapping our school", nil, f.rubric)
	f.otherSchoolActivity = activity("Mapping another school", f.otherSchool, f.otherSchoolRubric)

	// Registered after testkit's, so it runs first, while the schools, terms and people still exist.
	t.Cleanup(func() {
		topics := []int64{f.topics[0], f.topics[1], f.physicsTopic}
		steps := []struct {
			sql  string
			args []any
		}{
			{`DELETE FROM schemes_of_work WHERE institution_id = ANY($1)`, []any{[]int64{f.school, f.otherSchool}}},
			{`UPDATE classes_class SET institution_subject_id = NULL WHERE institution_id = $1`, []any{f.school}},
			{`DELETE FROM institutions_institutionsubject WHERE institution_id = $1`, []any{f.school}},
			{`DELETE FROM learning_activities WHERE id = ANY($1)`, []any{[]int64{f.activity, f.otherSchoolActivity}}},
			{`DELETE FROM assessment_rubrics WHERE id = ANY($1)`, []any{[]int64{f.rubric, f.otherSchoolRubric}}},
			{`DELETE FROM exercises WHERE topic_id = ANY($1)`, []any{topics}},
			{`DELETE FROM resources_contentitem WHERE id::text = ANY($1)`, []any{[]string{f.book, f.otherSchoolBook, f.physicsBook}}},
			{`DELETE FROM curriculum_topiccompetency WHERE topic_id = ANY($1)`, []any{topics}},
			{`DELETE FROM curriculum_topic WHERE id = ANY($1)`, []any{topics}},
		}
		for _, s := range steps {
			if _, err := w.Pool.Exec(ctx, s.sql, s.args...); err != nil {
				t.Errorf("the schemes test's data outlives it (%q): %v", s.sql, err)
			}
		}
	})
	return f
}

func (f *schemeFixture) call(user int64, method, path string, body any) (int, map[string]any) {
	f.w.T.Helper()
	return f.w.Call(user, method, path, body)
}

func schemePath(id int64, rest string) string { return fmt.Sprintf("%s%d/%s", schemesPath, id, rest) }

func (f *schemeFixture) create(t *testing.T, user int64, fromCurriculum bool) map[string]any {
	t.Helper()
	code, s := f.call(user, http.MethodPost, schemesPath, map[string]any{"term_id": f.term, "class_level_id": f.s1,
		"subject_id": f.geography, "from_curriculum": fromCurriculum})
	if code != http.StatusCreated {
		t.Fatalf("a scheme of work is created: %d %v", code, s)
	}
	return s
}

func (f *schemeFixture) put(user, scheme int64, ws []map[string]any) (int, map[string]any) {
	return f.call(user, http.MethodPut, schemePath(scheme, ""), map[string]any{"weeks": ws})
}

func idOf(v any) int64 { return int64(v.(map[string]any)["id"].(float64)) }

func weeksOf(s map[string]any) []map[string]any {
	var out []map[string]any
	for _, w := range s["weeks"].([]any) {
		out = append(out, w.(map[string]any))
	}
	return out
}

func int64s(v any) []int64 {
	var out []int64
	for _, x := range v.([]any) {
		out = append(out, int64(x.(float64)))
	}
	return out
}

// editable turns a scheme's weeks back into what PUT takes.
func editable(s map[string]any) []map[string]any {
	var out []map[string]any
	for _, w := range weeksOf(s) {
		out = append(out, map[string]any{"id": w["id"], "week": w["week"], "topic_id": w["topic_id"],
			"supplementary_topic": w["supplementary_topic"], "subtopic": w["subtopic"], "competency": w["competency"],
			"learning_activities": w["learning_activities"], "teaching_resources": w["teaching_resources"],
			"assessment_methods": w["assessment_methods"], "periods": w["periods"], "reflection": w["reflection"],
			"outcome_ids": w["outcome_ids"], "element_ids": w["element_ids"]})
	}
	return out
}

// A school's class teachers, subject teachers, headteacher, deputy and director of studies write schemes of work
// for its terms, for a class at a level it teaches and a subject of that class; nobody else does, and a scheme is
// read only by its author and the school's approvers (§47).
func TestASchoolsTeachersWriteSchemesForItsTermsClassesAndSubjects(t *testing.T) {
	f := newSchemeFixture(t)

	for name, user := range map[string]int64{"a learner": f.learner, "the registrar": f.registrar} {
		if code, b := f.call(user, http.MethodGet, schemesPath, nil); code != http.StatusForbidden {
			t.Errorf("%s does not write schemes of work: %d %v", name, code, b)
		}
		if code, b := f.call(user, http.MethodPost, schemesPath, map[string]any{"term_id": f.term, "class_level_id": f.s1,
			"subject_id": f.geography}); code != http.StatusForbidden {
			t.Errorf("%s cannot create a scheme of work: %d %v", name, code, b)
		}
	}

	code, page := f.call(f.teacher, http.MethodGet, schemesPath, nil)
	if code != http.StatusOK {
		t.Fatalf("a subject teacher reads their schemes: %d %v", code, page)
	}
	if page["can_approve"] != false {
		t.Errorf("a subject teacher approves no schemes: %v", page["can_approve"])
	}
	choices := page["choices"].([]any)
	if len(choices) != 1 {
		t.Fatalf("a teacher writes for their own school only: %v", choices)
	}
	school := choices[0].(map[string]any)
	if int64(school["school_id"].(float64)) != f.school {
		t.Errorf("the school to write for is the teacher's: %v", school["school_id"])
	}
	if terms := school["terms"].([]any); len(terms) != 1 || idOf(terms[0]) != f.term {
		t.Errorf("the school's terms are offered: %v", terms)
	}
	var classes, s1Subjects []int64
	for _, c := range school["classes"].([]any) {
		classes = append(classes, idOf(c))
		if idOf(c) == f.s1 {
			for _, s := range c.(map[string]any)["subjects"].([]any) {
				s1Subjects = append(s1Subjects, idOf(s))
			}
		}
	}
	if !slices.Contains(classes, f.s1) || slices.Contains(classes, f.p7) {
		t.Errorf("a secondary school writes for its secondary classes: %v", classes)
	}
	if !slices.Contains(s1Subjects, f.geography) || slices.Contains(s1Subjects, f.primaryOnly) {
		t.Errorf("S1's subjects are offered: %v", s1Subjects)
	}

	for name, body := range map[string]map[string]any{
		"a class the school does not teach": {"term_id": f.term, "class_level_id": f.p7, "subject_id": f.primaryOnly},
		"a subject the class does not take": {"term_id": f.term, "class_level_id": f.s1, "subject_id": f.primaryOnly},
		"no term":                           {"class_level_id": f.s1, "subject_id": f.geography},
	} {
		if code, b := f.call(f.teacher, http.MethodPost, schemesPath, body); code != http.StatusBadRequest {
			t.Errorf("%s is refused: %d %v", name, code, b)
		}
	}
	if code, b := f.call(f.teacher, http.MethodPost, schemesPath, map[string]any{"term_id": f.otherTerm, "class_level_id": f.s1,
		"subject_id": f.geography}); code != http.StatusForbidden {
		t.Errorf("a teacher does not write for another school's term: %d %v", code, b)
	}

	s := f.create(t, f.teacher, false)
	if s["status"] != "draft" || len(weeksOf(s)) != 0 || s["can_edit"] != true || s["can_review"] != false {
		t.Errorf("a new scheme is the author's empty draft: %v", s)
	}
	if s["subject_name"] != "Geography" || s["class_name"] != "S1" || s["term_name"] != "Term 3" || s["author_name"] == "" {
		t.Errorf("a scheme says what it is for and whose it is: %v", s)
	}
	if code, b := f.call(f.teacher, http.MethodPost, schemesPath, map[string]any{"term_id": f.term, "class_level_id": f.s1,
		"subject_id": f.geography}); code != http.StatusConflict {
		t.Errorf("an author writes one scheme per term, class and subject: %d %v", code, b)
	}
	f.create(t, f.colleague, false) // another teacher may write their own

	path := schemePath(idOf(s), "")
	for name, user := range map[string]int64{"a colleague": f.colleague, "another school's head": f.otherHead, "a learner": f.learner} {
		if code, b := f.call(user, http.MethodGet, path, nil); code != http.StatusNotFound {
			t.Errorf("%s does not read the teacher's scheme: %d %v", name, code, b)
		}
	}
	code, read := f.call(f.head, http.MethodGet, path, nil)
	if code != http.StatusOK || read["can_edit"] != false || read["can_review"] != false {
		t.Errorf("the headteacher reads a draft but neither edits nor reviews it: %d %v", code, read)
	}
	_, headPage := f.call(f.head, http.MethodGet, schemesPath, nil)
	var listed []int64
	for _, x := range headPage["schemes"].([]any) {
		m := x.(map[string]any)
		listed = append(listed, idOf(m))
		if idOf(m) == idOf(s) && (m["mine"] != false || m["author_name"] == "" || m["status"] != "draft") {
			t.Errorf("the head sees whose scheme it is and where it stands: %v", m)
		}
	}
	if len(listed) != 2 || !slices.Contains(listed, idOf(s)) || headPage["can_approve"] != true {
		t.Errorf("the headteacher sees every scheme of the school: %v %v", listed, headPage["can_approve"])
	}
	_, colleaguePage := f.call(f.colleague, http.MethodGet, schemesPath, nil)
	if got := colleaguePage["schemes"].([]any); len(got) != 1 || idOf(got[0]) == idOf(s) {
		t.Errorf("a colleague sees only their own schemes: %v", got)
	}
}

// A scheme may start from the curriculum, is checked against it, and goes from draft to submitted to approved,
// or back with a note; changing it after submitting returns it to draft, a reflection after teaching does not.
func TestASchemeIsWrittenFromTheCurriculumAndApproved(t *testing.T) {
	f := newSchemeFixture(t)
	s := f.create(t, f.teacher, true)
	ws := weeksOf(s)
	if len(ws) != 2 {
		t.Fatalf("a scheme from the curriculum has a week per official topic: %v", ws)
	}
	if int64(ws[0]["topic_id"].(float64)) != f.topics[0] || ws[0]["week"].(float64) != 1 ||
		int64(ws[1]["topic_id"].(float64)) != f.topics[1] || ws[1]["week"].(float64) != 2 {
		t.Errorf("the weeks follow the curriculum's order: %v", ws)
	}
	if got := int64s(ws[0]["outcome_ids"]); !slices.Equal(got, []int64{f.outcomes[0], f.outcomes[1]}) {
		t.Errorf("a week covers its topic's outcomes: %v", got)
	}
	var topicIDs []int64
	for _, x := range s["topics"].([]any) {
		topicIDs = append(topicIDs, idOf(x))
	}
	if !slices.Equal(topicIDs, []int64{f.topics[0], f.topics[1]}) {
		t.Errorf("the scheme offers the class's topics in the subject: %v", topicIDs)
	}
	var elementKinds []string
	for _, x := range s["elements"].([]any) {
		elementKinds = append(elementKinds, x.(map[string]any)["kind"].(string))
	}
	if !slices.Contains(elementKinds, "generic_skill") || !slices.Contains(elementKinds, "cross_cutting_issue") || slices.Contains(elementKinds, "value") {
		t.Errorf("a week may name generic skills and cross-cutting issues: %v", elementKinds)
	}

	sid := idOf(s)
	week := func(change map[string]any) []map[string]any {
		out := editable(s)
		for k, v := range change {
			out[0][k] = v
		}
		return out
	}
	for name, ws := range map[string][]map[string]any{
		"a topic of another subject":        week(map[string]any{"topic_id": f.physicsTopic, "outcome_ids": []int64{}}),
		"an outcome of another topic":       week(map[string]any{"outcome_ids": []int64{f.outcomes[2]}}),
		"a value as a skill":                week(map[string]any{"element_ids": []int64{f.value}}),
		"week 21":                           week(map[string]any{"week": 21}),
		"neither topic nor supplementary":   week(map[string]any{"topic_id": nil, "outcome_ids": []int64{}}),
		"both topic and supplementary":      week(map[string]any{"supplementary_topic": "Our district"}),
		"outcomes on a supplementary topic": week(map[string]any{"topic_id": nil, "supplementary_topic": "Our district"}),
		"forty-one periods":                 week(map[string]any{"periods": 41}),
	} {
		if code, b := f.put(f.teacher, sid, ws); code != http.StatusBadRequest {
			t.Errorf("%s is refused: %d %v", name, code, b)
		}
	}
	plan := week(map[string]any{"subtopic": "Scale", "competency": "Uses a map to find places", "element_ids": []int64{f.skill, f.issue},
		"learning_activities": "Measure distances on the school map in pairs", "teaching_resources": "Topographic map sheet",
		"assessment_methods": "Observation and a short oral question", "periods": 4})
	plan = append(plan, map[string]any{"week": 3, "supplementary_topic": "Our district's landmarks", "outcome_ids": []int64{},
		"element_ids": []int64{}, "periods": 2})
	code, s := f.put(f.teacher, sid, plan)
	if code != http.StatusOK || len(weeksOf(s)) != 3 {
		t.Fatalf("the author saves the weeks: %d %v", code, s)
	}
	if w := weeksOf(s)[0]; w["subtopic"] != "Scale" || !slices.Equal(int64s(w["element_ids"]), []int64{f.skill, f.issue}) || w["periods"].(float64) != 4 {
		t.Errorf("a week keeps what the author wrote: %v", w)
	}
	if w := weeksOf(s)[2]; w["supplementary_topic"] != "Our district's landmarks" || w["topic_id"] != nil {
		t.Errorf("a supplementary topic is kept apart from the official ones: %v", w)
	}
	if code, b := f.put(f.head, sid, editable(s)); code != http.StatusForbidden {
		t.Errorf("only the author edits a scheme: %d %v", code, b)
	}

	submit := func(user int64) (int, map[string]any) {
		return f.call(user, http.MethodPost, schemePath(sid, "submit/"), nil)
	}
	review := func(user int64, decision, note string) (int, map[string]any) {
		return f.call(user, http.MethodPost, schemePath(sid, "review/"), map[string]any{"decision": decision, "note": note})
	}
	if code, b := submit(f.head); code != http.StatusForbidden {
		t.Errorf("only the author submits a scheme: %d %v", code, b)
	}
	if code, b := review(f.head, "approve", ""); code != http.StatusConflict {
		t.Errorf("a draft is not reviewed: %d %v", code, b)
	}
	if code, s = submit(f.teacher); code != http.StatusOK || s["status"] != "submitted" {
		t.Fatalf("the author submits the scheme: %d %v", code, s)
	}
	// Each person is told when it is their turn (audit A24).
	told := func(who int64, want int) {
		t.Helper()
		if n := f.w.Notes(who, "planning"); n != want {
			t.Errorf("told %d times about the scheme, want %d", n, want)
		}
	}
	told(f.head, 1)
	told(f.dos, 1)
	told(f.teacher, 0)
	if code, b := submit(f.teacher); code != http.StatusConflict {
		t.Errorf("a submitted scheme is not submitted again: %d %v", code, b)
	}
	if _, read := f.call(f.head, http.MethodGet, schemePath(sid, ""), nil); read["can_review"] != true {
		t.Errorf("the headteacher may review a submitted scheme: %v", read["can_review"])
	}
	if code, b := review(f.colleague, "approve", ""); code != http.StatusNotFound {
		t.Errorf("a colleague does not review: %d %v", code, b)
	}
	if code, b := review(f.teacher, "approve", ""); code != http.StatusForbidden {
		t.Errorf("nobody approves their own scheme: %d %v", code, b)
	}
	if code, b := review(f.head, "request_changes", "  "); code != http.StatusBadRequest {
		t.Errorf("changes are requested with a note: %d %v", code, b)
	}
	if code, b := review(f.head, "maybe", ""); code != http.StatusBadRequest {
		t.Errorf("a review approves or requests changes: %d %v", code, b)
	}
	code, s = review(f.head, "request_changes", "Add a practical week on contours.")
	if code != http.StatusOK || s["status"] != "changes_requested" {
		t.Fatalf("the headteacher asks for changes: %d %v", code, s)
	}
	told(f.teacher, 1)
	last := s["review"].(map[string]any)
	if last["note"] != "Add a practical week on contours." || last["decision"] != "request_changes" || last["by"] == "" || last["at"] == nil {
		t.Errorf("the author reads who asked for what and when: %v", last)
	}
	if code, s = submit(f.teacher); code != http.StatusOK || s["status"] != "submitted" {
		t.Fatalf("the author resubmits: %d %v", code, s)
	}
	if code, s = review(f.dos, "approve", ""); code != http.StatusOK || s["status"] != "approved" {
		t.Fatalf("the director of studies approves: %d %v", code, s)
	}
	told(f.teacher, 2)
	if last := s["review"].(map[string]any); last["decision"] != "approve" || last["note"] != "" {
		t.Errorf("the approval is recorded: %v", last)
	}

	reflected := editable(s)
	reflected[0]["reflection"] = "Learners needed more time on scale."
	if code, s = f.put(f.teacher, sid, reflected); code != http.StatusOK || s["status"] != "approved" {
		t.Errorf("a reflection after teaching keeps the approval: %d %v", code, s["status"])
	}
	if weeksOf(s)[0]["reflection"] != "Learners needed more time on scale." {
		t.Errorf("the reflection is saved: %v", weeksOf(s)[0])
	}
	changed := editable(s)
	changed[0]["subtopic"] = "Scale and direction"
	if code, s = f.put(f.teacher, sid, changed); code != http.StatusOK || s["status"] != "draft" {
		t.Errorf("changing an approved scheme returns it to draft: %d %v", code, s["status"])
	}

	// An approver's own scheme is approved when they submit it; an empty one is not submitted.
	own := f.create(t, f.dos, true)
	code, own = f.call(f.dos, http.MethodPost, schemePath(idOf(own), "submit/"), nil)
	if code != http.StatusOK || own["status"] != "approved" {
		t.Errorf("an approver's own scheme is approved on submitting: %d %v", code, own)
	}
	empty := f.create(t, f.classTeacher, false)
	if code, b := f.call(f.classTeacher, http.MethodPost, schemePath(idOf(empty), "submit/"), nil); code != http.StatusBadRequest {
		t.Errorf("a scheme without weeks is not submitted: %d %v", code, b)
	}
}

// A teacher writes schemes for the classes and subjects they teach; the school's approvers for any it teaches.
func TestATeacherWritesSchemesOnlyForWhatTheyTeach(t *testing.T) {
	f := newSchemeFixture(t)
	offeredTo := func(user int64) map[int64][]int64 {
		_, page := f.call(user, http.MethodGet, schemesPath, nil)
		out := map[int64][]int64{}
		for _, c := range page["choices"].([]any)[0].(map[string]any)["classes"].([]any) {
			for _, s := range c.(map[string]any)["subjects"].([]any) {
				out[idOf(c)] = append(out[idOf(c)], idOf(s))
			}
		}
		return out
	}
	if got := offeredTo(f.teacher); len(got) != 1 || !slices.Equal(got[f.s1], []int64{f.geography}) {
		t.Errorf("a Geography teacher is offered their class's Geography: %v", got)
	}
	if got := offeredTo(f.head); len(got) < 2 || !slices.Contains(got[f.s1], f.physics) {
		t.Errorf("the headteacher is offered every class and subject of the school: %v", got)
	}
	physics := map[string]any{"term_id": f.term, "class_level_id": f.s1, "subject_id": f.physics}
	if code, b := f.call(f.teacher, http.MethodPost, schemesPath, physics); code != http.StatusBadRequest {
		t.Errorf("a teacher starts no scheme for a subject they do not teach: %d %v", code, b)
	}
	if code, b := f.call(f.head, http.MethodPost, schemesPath, physics); code != http.StatusCreated {
		t.Errorf("the headteacher may: %d %v", code, b)
	}
	newcomer := f.w.Person("teacher", "subject_teacher", f.school)
	if got := offeredTo(newcomer); len(got) != 0 {
		t.Errorf("a teacher with no class yet is offered none: %v", got)
	}
}

// A scheme from the curriculum covers the chosen term's topics, over the weeks their periods take, each with the
// topic's competency.
func TestASchemeCoversTheChosenTerm(t *testing.T) {
	f := newSchemeFixture(t)
	exec := func(q string, args ...any) {
		t.Helper()
		if _, err := f.w.Pool.Exec(context.Background(), q, args...); err != nil {
			t.Fatal(err)
		}
	}
	exec(`UPDATE scheduling_academicterm SET name = 'Term 2', start_date = '2026-05-25', end_date = '2026-08-16' WHERE id = $1`, f.term)
	exec(`UPDATE curriculum_topic SET term = 1, periods = 12 WHERE id = $1`, f.topics[0])
	exec(`UPDATE curriculum_topic SET term = 2, periods = 30, competency = 'Reads and records the weather.' WHERE id = $1`, f.topics[1])
	ws := weeksOf(f.create(t, f.teacher, true))
	if len(ws) != 10 {
		t.Fatalf("30 periods over 12 weeks are 3 a week for 10 weeks: %d %v", len(ws), ws)
	}
	for i, x := range ws {
		if int64(x["topic_id"].(float64)) != f.topics[1] || x["week"] != float64(i+1) || x["periods"] != float64(3) ||
			x["competency"] != "Reads and records the weather." || !slices.Equal(int64s(x["outcome_ids"]), []int64{f.outcomes[2]}) {
			t.Errorf("week %d: %v", i+1, x)
		}
	}

	// The calendar decides over the term's name, and the name stands where the calendar holds no such year.
	exec(`UPDATE scheduling_academicterm SET name = 'Second sitting', start_date = '2026-02-10', end_date = '2026-05-01' WHERE id = $1`, f.term)
	if ws = weeksOf(f.create(t, f.colleague, true)); int64(ws[0]["topic_id"].(float64)) != f.topics[0] {
		t.Errorf("February to May is Term 1: %v", ws[0])
	}
	exec(`UPDATE scheduling_academicterm SET name = 'Term 1 2041', start_date = '2041-02-10', end_date = '2041-05-01' WHERE id = $1`, f.term)
	if ws = weeksOf(f.create(t, f.classTeacher, true)); int64(ws[0]["topic_id"].(float64)) != f.topics[0] || len(ws) != 12 {
		t.Errorf("a year the calendar does not hold goes by the term's name: %v", ws)
	}
}

// A lesson is planned from a week of an approved scheme, prefilled from it, and attaches only resources of the
// class and subject that the school may use (§48). A scheme with lesson plans is not deleted.
func TestALessonIsPlannedFromAnApprovedWeek(t *testing.T) {
	f := newSchemeFixture(t)
	s := f.create(t, f.teacher, true)
	sid := idOf(s)
	ws := editable(s)
	ws[0]["subtopic"] = "Scale"
	ws[0]["learning_activities"] = "Measure distances on the school map in pairs"
	ws[0]["assessment_methods"] = "Observation"
	if code, b := f.put(f.teacher, sid, ws); code != http.StatusOK {
		t.Fatalf("the weeks are saved: %d %v", code, b)
	}
	_, s = f.call(f.teacher, http.MethodPost, schemePath(sid, "submit/"), nil)
	entry := idOf(weeksOf(s)[0])
	lessons := schemePath(sid, fmt.Sprintf("entries/%d/lessons/", entry))
	if code, b := f.call(f.teacher, http.MethodPost, lessons, nil); code != http.StatusConflict {
		t.Errorf("a lesson is planned only from an approved scheme: %d %v", code, b)
	}
	if code, b := f.call(f.head, http.MethodPost, schemePath(sid, "review/"), map[string]any{"decision": "approve"}); code != http.StatusOK {
		t.Fatalf("the head approves: %d %v", code, b)
	}
	if code, b := f.call(f.head, http.MethodPost, lessons, nil); code != http.StatusForbidden {
		t.Errorf("only the author plans their lessons: %d %v", code, b)
	}
	if code, b := f.call(f.teacher, http.MethodPost, schemePath(sid, "entries/999999999/lessons/"), nil); code != http.StatusNotFound {
		t.Errorf("a week of another scheme is not found: %d %v", code, b)
	}
	code, p := f.call(f.teacher, http.MethodPost, lessons, nil)
	if code != http.StatusCreated {
		t.Fatalf("the author plans a lesson from the week: %d %v", code, p)
	}
	if p["title"] != "Map Reading (schemes test): Scale" || p["activities"] != "Measure distances on the school map in pairs" ||
		p["assessment"] != "Observation" || !slices.Equal(int64s(p["outcome_ids"]), []int64{f.outcomes[0], f.outcomes[1]}) {
		t.Errorf("the plan starts from the week: %v", p)
	}
	if got := p["week_outcomes"].([]any); len(got) != 2 {
		t.Errorf("the plan offers the week's outcomes: %v", got)
	}
	var available []string
	for _, r := range p["available_resources"].([]any) {
		m := r.(map[string]any)
		available = append(available, m["kind"].(string)+":"+m["id"].(string))
	}
	for _, w := range []string{"library_item:" + f.book, fmt.Sprintf("exercise:%d", f.exercise), fmt.Sprintf("activity:%d", f.activity)} {
		if !slices.Contains(available, w) {
			t.Errorf("%s may be attached: %v", w, available)
		}
	}
	for _, w := range []string{"library_item:" + f.otherSchoolBook, "library_item:" + f.physicsBook,
		fmt.Sprintf("exercise:%d", f.otherSchoolExercise), fmt.Sprintf("activity:%d", f.otherSchoolActivity)} {
		if slices.Contains(available, w) {
			t.Errorf("%s is not offered: %v", w, available)
		}
	}

	planPath := fmt.Sprintf("/api/v1/curriculum/lesson-plans/%d/", idOf(p))
	body := func(change map[string]any) map[string]any {
		b := map[string]any{"title": "Reading a map's scale", "strategies": []string{"demonstration", "group_work"}, "minutes": 80,
			"prior_learning": "Learners have drawn a sketch map of the school.", "introduction": "Show two maps of different scales.",
			"activities": "Pairs measure three distances.", "facilitation": "Move between pairs and ask how they converted.",
			"application": "Plan a walk to the trading centre.", "assessment": "Observe and ask two learners to explain.",
			"reflection": "", "follow_up": "Find the distance home on the district map.", "outcome_ids": []int64{f.outcomes[0]},
			"resources": []map[string]any{{"kind": "library_item", "id": f.book}, {"kind": "exercise", "id": fmt.Sprint(f.exercise)},
				{"kind": "activity", "id": fmt.Sprint(f.activity)}}}
		for k, v := range change {
			b[k] = v
		}
		return b
	}
	only := func(kind, id string) map[string]any {
		return map[string]any{"resources": []map[string]any{{"kind": kind, "id": id}}}
	}
	for name, b := range map[string]map[string]any{
		"an outcome of another week":  body(map[string]any{"outcome_ids": []int64{f.outcomes[2]}}),
		"an unknown strategy":         body(map[string]any{"strategies": []string{"lecture marathon"}}),
		"another school's notes":      body(only("library_item", f.otherSchoolBook)),
		"another subject's notes":     body(only("library_item", f.physicsBook)),
		"another school's exercise":   body(only("exercise", fmt.Sprint(f.otherSchoolExercise))),
		"another school's activity":   body(only("activity", fmt.Sprint(f.otherSchoolActivity))),
		"an unknown kind of resource": body(only("video", "1")),
		"a lesson of 500 minutes":     body(map[string]any{"minutes": 500}),
		"no title":                    body(map[string]any{"title": " "}),
	} {
		if code, b := f.call(f.teacher, http.MethodPut, planPath, b); code != http.StatusBadRequest {
			t.Errorf("%s is refused: %d %v", name, code, b)
		}
	}
	if code, b := f.call(f.head, http.MethodPut, planPath, body(nil)); code != http.StatusForbidden {
		t.Errorf("only the author edits a lesson plan: %d %v", code, b)
	}
	code, p = f.call(f.teacher, http.MethodPut, planPath, body(nil))
	if code != http.StatusOK || p["title"] != "Reading a map's scale" || !slices.Equal(int64s(p["outcome_ids"]), []int64{f.outcomes[0]}) ||
		len(p["resources"].([]any)) != 3 || p["minutes"].(float64) != 80 || len(p["strategies"].([]any)) != 2 {
		t.Fatalf("the author saves the plan: %d %v", code, p)
	}
	for _, r := range p["resources"].([]any) {
		if r.(map[string]any)["title"] == "" {
			t.Errorf("an attached resource is named: %v", r)
		}
	}
	if code, read := f.call(f.head, http.MethodGet, planPath, nil); code != http.StatusOK || read["can_edit"] != false {
		t.Errorf("the headteacher reads the plan: %d %v", code, read)
	}
	for name, user := range map[string]int64{"a colleague": f.colleague, "a learner": f.learner} {
		if code, b := f.call(user, http.MethodGet, planPath, nil); code != http.StatusNotFound {
			t.Errorf("%s does not read the plan: %d %v", name, code, b)
		}
	}
	_, s = f.call(f.teacher, http.MethodGet, schemePath(sid, ""), nil)
	if got := weeksOf(s)[0]["lessons"].([]any); len(got) != 1 || got[0].(map[string]any)["title"] != "Reading a map's scale" {
		t.Errorf("the week lists its lesson plans: %v", got)
	}

	if code, b := f.put(f.teacher, sid, editable(s)[1:]); code != http.StatusConflict {
		t.Errorf("a week with lesson plans is not removed: %d %v", code, b)
	}
	if code, b := f.call(f.teacher, http.MethodDelete, schemePath(sid, ""), nil); code != http.StatusConflict {
		t.Errorf("a scheme with lesson plans is not deleted: %d %v", code, b)
	}
	if code, b := f.call(f.head, http.MethodDelete, planPath, nil); code != http.StatusForbidden {
		t.Errorf("only the author deletes a plan: %d %v", code, b)
	}
	if code, b := f.call(f.teacher, http.MethodDelete, planPath, nil); code != http.StatusNoContent {
		t.Fatalf("the author deletes the plan: %d %v", code, b)
	}
	if code, b := f.call(f.head, http.MethodDelete, schemePath(sid, ""), nil); code != http.StatusForbidden {
		t.Errorf("only the author deletes a scheme: %d %v", code, b)
	}
	if code, b := f.call(f.teacher, http.MethodDelete, schemePath(sid, ""), nil); code != http.StatusNoContent {
		t.Fatalf("a scheme without lesson plans is deleted: %d %v", code, b)
	}
	if code, _ := f.call(f.teacher, http.MethodGet, schemePath(sid, ""), nil); code != http.StatusNotFound {
		t.Errorf("a deleted scheme is gone: %d", code)
	}
}

// Topics of the school's choice (migration 00076) are offered with their group, so the author adds the ones the
// school teaches; a scheme from the curriculum leaves them out rather than picking for the school. The coverage
// matrix shows the same choice, since Maple covers every option a school may pick.
func TestASchemeLeavesTheSchoolsChoiceToItsAuthor(t *testing.T) {
	f := newSchemeFixture(t)
	ctx := context.Background()
	var options []int64
	for i, name := range []string{"Fieldwork in a town", "Fieldwork on a farm"} {
		var id int64
		if err := f.w.Pool.QueryRow(ctx, `INSERT INTO curriculum_topic (name, "order", class_level_id, subject_id, choice_group, choice_name, choice_pick)
			VALUES ($1, $2, $3, $4, 's1-geo-fieldwork', 'One fieldwork study', 1) RETURNING id`, name+" (schemes test)", 970+i, f.s1, f.geography).Scan(&id); err != nil {
			t.Fatal(err)
		}
		options = append(options, id)
	}
	t.Cleanup(func() {
		if _, err := f.w.Pool.Exec(ctx, `DELETE FROM curriculum_topic WHERE id = ANY($1)`, options); err != nil {
			t.Errorf("the choice topics outlive the test: %v", err)
		}
	})

	s := f.create(t, f.teacher, true)
	var weekTopics []int64
	for _, w := range weeksOf(s) {
		weekTopics = append(weekTopics, int64(w["topic_id"].(float64)))
	}
	if !slices.Equal(weekTopics, []int64{f.topics[0], f.topics[1]}) {
		t.Errorf("a scheme from the curriculum leaves the school's choice out: %v", weekTopics)
	}
	offered := map[int64]any{}
	for _, x := range s["topics"].([]any) {
		offered[idOf(x)] = x.(map[string]any)["choice"]
	}
	if offered[f.topics[0]] != nil {
		t.Errorf("a topic every school teaches leaves nothing to choose: %v", offered[f.topics[0]])
	}
	want := map[string]any{"kind": "topic", "name": "One fieldwork study", "pick": float64(1),
		"options": []any{"Fieldwork in a town (schemes test)", "Fieldwork on a farm (schemes test)"}}
	for _, id := range options {
		if !reflect.DeepEqual(offered[id], want) {
			t.Errorf("topic %d is offered with its group: %v", id, offered[id])
		}
	}

	matrix, err := (&coverageStore{pool: f.w.Pool}).subject(ctx, f.s1, f.geography)
	if err != nil {
		t.Fatal(err)
	}
	for _, row := range matrix.Topics {
		if slices.Contains(options, row.ID) && (row.Choice == nil || row.Choice.Name != "One fieldwork study" || len(row.Choice.Options) != 2) {
			t.Errorf("the coverage matrix shows %s's group: %+v", row.Name, row.Choice)
		}
	}
}

// A scheme's topics and the coverage matrix name the end-of-cycle assessment constructs each topic counts towards, or
// how many its subject has while Maple awaits its assessment guidelines (phase N5b of docs/curriculum-ncdc.md).
func TestASchemeAndCoverageNameEachTopicsConstructs(t *testing.T) {
	f := newSchemeFixture(t)
	ctx := context.Background()
	exec := func(q string, args ...any) {
		t.Helper()
		if _, err := f.w.Pool.Exec(ctx, q, args...); err != nil {
			t.Fatalf("%s: %v", q, err)
		}
	}
	// The test links a fixture topic to a Biology construct only to see a link carried; the importer links a topic
	// to its own subject's constructs.
	exec(`INSERT INTO curriculum_topic_constructs (topic_id, construct_id) SELECT $1, k.id FROM curriculum_assessment_constructs k
		JOIN curriculum_subject s ON s.id = k.subject_id WHERE s.code = 'BIO' AND k.number = 2`, f.topics[0])
	// On the 2025 Advanced Secondary curriculum, Geography's four constructs await its guidelines.
	exec(`UPDATE curriculum_topic SET version_id = (SELECT version_id FROM curriculum_assessment_constructs LIMIT 1) WHERE id = $1`, f.topics[1])

	want := map[int64]*TopicConstructs{
		f.topics[0]: {Items: []TopicConstruct{{Number: 2, Name: "Plant physiology and adaptation"}}},
		f.topics[1]: {Items: []TopicConstruct{}, Awaiting: 4},
	}
	s := f.create(t, f.teacher, true)
	got := map[int64]any{}
	for _, x := range s["topics"].([]any) {
		got[idOf(x)] = x.(map[string]any)["constructs"]
	}
	for id, w := range want {
		raw, _ := json.Marshal(w)
		var asJSON any
		_ = json.Unmarshal(raw, &asJSON)
		if !reflect.DeepEqual(got[id], asJSON) {
			t.Errorf("the scheme offers topic %d with its constructs: got %v, want %v", id, got[id], asJSON)
		}
	}

	matrix, err := (&coverageStore{pool: f.w.Pool}).subject(ctx, f.s1, f.geography)
	if err != nil {
		t.Fatal(err)
	}
	for _, row := range matrix.Topics {
		w, ok := want[row.ID]
		if ok && !reflect.DeepEqual(row.Constructs, w) {
			t.Errorf("the coverage matrix names %s's constructs: got %+v, want %+v", row.Name, row.Constructs, w)
		}
	}
}
