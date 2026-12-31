package subjects

import (
	"fmt"
	"net/http"
	"testing"
)

// The teacher's activity form is filled from one read of the class it is for (Edwin's specification of 24 December
// 2026): the curriculum's own records, the class's squads and learners, and what a task may carry.

func (aw activityWorld) formClass(t *testing.T, user, class int64) map[string]any {
	t.Helper()
	code, out := aw.staff(user, http.MethodGet, fmt.Sprintf("form/classes/%d/", class), nil)
	if code != http.StatusOK {
		t.Fatalf("the form's choices for the class = %d %v", code, out)
	}
	return out
}

// takes gives the class to teacher2 and answers with a colleague at the same school.
func (aw activityWorld) takes() int64 {
	aw.exec(`UPDATE classes_class SET teacher_id = $1 WHERE id = $2`, aw.teacher2, aw.class)
	return aw.w.Person("teacher", "subject_teacher", aw.school)
}

func ids(rows []map[string]any) map[int64]map[string]any {
	out := map[int64]map[string]any{}
	for _, r := range rows {
		out[num(r["id"])] = r
	}
	return out
}

func TestTheActivityFormListsTheClassesATeacherWritesFor(t *testing.T) {
	aw := newActivityWorld(t)
	colleague := aw.takes()
	stream := aw.w.Class(aw.school, aw.teacher2)
	aw.exec(`UPDATE classes_class SET title = 'Primary 5 East', class_level_id = $1, is_stream = true WHERE id = $2`, aw.level, stream)
	aw.w.Enrol(stream, aw.learner)

	code, out := aw.staff(aw.teacher2, http.MethodGet, "form/classes/", nil)
	if code != http.StatusOK {
		t.Fatalf("the form's classes = %d %v", code, out)
	}
	rows := list(out["results"])
	if len(rows) != 1 {
		t.Fatalf("a class with a subject is offered and a stream is not, got %v", rows)
	}
	c := rows[0]
	if num(c["id"]) != aw.class || c["title"] != "P5 Mathematics" || c["stream"] != "Primary 5 East" || num(c["subject_id"]) != aw.maths ||
		c["subject"] != aw.mathsName || num(c["class_level_id"]) != aw.level || num(c["institution_id"]) != aw.school || num(c["learners"]) != 1 {
		t.Errorf("the class = %v", c)
	}
	// The form holds no bases of assessment, so it is told which subjects are scored on them.
	if c["by_constructs"] != false {
		t.Errorf("a subject without constructs = %v", c)
	}
	aw.byConstructs()
	if _, out := aw.staff(aw.teacher2, http.MethodGet, "form/classes/", nil); list(out["results"])[0]["by_constructs"] != true {
		t.Errorf("a subject assessed by constructs = %v", out["results"])
	}
	if c["country"] == "" || c["education_level"] == "" {
		t.Errorf("the class names its programme, got %v", c)
	}

	// A second learner outside the stream: the class is no longer one stream's.
	aw.classmate(t)
	_, out = aw.staff(aw.teacher2, http.MethodGet, "form/classes/", nil)
	if got := list(out["results"])[0]["stream"]; got != "" {
		t.Errorf("a class of more than one stream names %v", got)
	}

	if _, out := aw.staff(colleague, http.MethodGet, "form/classes/", nil); len(list(out["results"])) != 0 {
		t.Errorf("a teacher is offered a colleague's class: %v", out)
	}
	if code, _ := aw.staff(aw.learner, http.MethodGet, "form/classes/", nil); code != http.StatusForbidden {
		t.Errorf("a learner reads the form's classes = %d", code)
	}
}

func TestTheActivityFormsChoicesComeFromTheClass(t *testing.T) {
	aw := newActivityWorld(t)
	colleague := aw.takes()
	aw.exec(`UPDATE curriculum_topic SET term = 2, version_id = $1 WHERE id = $2`, aw.version, aw.topics[0])
	aw.exec(`INSERT INTO curriculum_topic_elements (topic_id, element_id) VALUES ($1, $2)`, aw.topics[0], aw.skill)
	subtopic := aw.scalar(`INSERT INTO curriculum_subtopic (name, topic_id) VALUES ('Halves', $1) RETURNING id`, aw.topics[0])
	aw.exec(`UPDATE curriculum_topiccompetency SET subtopic_id = $1 WHERE id = $2`, subtopic, aw.outcomes[0])
	left := aw.classmate(t)
	aw.exec(`UPDATE classes_classenrollment SET status = 'withdrawn' WHERE enrolled_class_id = $1 AND student_id = $2`, aw.class, left)
	squad := func(name string, class any, ended string) int64 {
		return aw.scalar(`INSERT INTO study_squads (slug, name, class_id, created_by, ended_at) VALUES ($1, $2, $3, $4, `+ended+`) RETURNING id`,
			fmt.Sprintf("%s-%d", name, aw.learner), name, class, aw.teacher)
	}
	open := squad("open", aw.class, "NULL")
	over := squad("over", aw.class, "now()")

	out := aw.formClass(t, aw.teacher2, aw.class)

	topics := ids(list(out["topics"]))
	fractions, decimals := topics[aw.topics[0]], topics[aw.topics[1]]
	if len(topics) != 2 || fractions["name"] != "Fractions" || num(fractions["term"]) != 2 || fractions["verified"] != true || decimals["verified"] != false {
		t.Errorf("the topics = %v", out["topics"])
	}
	if got := list(fractions["outcomes"]); len(got) != 1 || num(got[0]["id"]) != aw.outcomes[0] || num(got[0]["subtopic_id"]) != subtopic {
		t.Errorf("a topic's outcomes = %v", got)
	}
	if got := list(fractions["subtopics"]); len(got) != 1 || num(got[0]["id"]) != subtopic {
		t.Errorf("a topic's subtopics = %v", got)
	}
	if got := fractions["skills"].([]any); len(got) != 1 || num(got[0]) != aw.skill {
		t.Errorf("the skills a topic builds = %v", got)
	}
	if got := ids(list(out["skills"])); len(got) != 1 || got[aw.skill] == nil {
		t.Errorf("generic skills are offered and values are not, got %v", out["skills"])
	}
	if got := ids(list(out["squads"])); got[open] == nil || got[over] != nil {
		t.Errorf("the class's squads that still meet = %v", out["squads"])
	}
	if got := ids(list(out["learners"])); got[aw.learner] == nil || got[left] != nil {
		t.Errorf("the class's learners today = %v", out["learners"])
	}
	if code, _ := aw.staff(colleague, http.MethodGet, fmt.Sprintf("form/classes/%d/", aw.class), nil); code != http.StatusNotFound {
		t.Errorf("a colleague reads the class = %d", code)
	}
	if code, _ := aw.staff(aw.outsider, http.MethodGet, fmt.Sprintf("form/classes/%d/", aw.class), nil); code != http.StatusNotFound {
		t.Errorf("another school's teacher reads the class = %d", code)
	}
}

// What is offered is what saving accepts: a resource its learners can open, and a follow-up task the rule can name.
func TestTheActivityFormOffersOnlyWhatSavingAccepts(t *testing.T) {
	fw := newFollowUpWorld(t)
	fw.takes()
	resource := func(title, kind, scope string, school any) string {
		return fw.item(title, kind, scope, "published", fw.maths, fw.level, nil, school)
	}
	want := resource("Halves explained", "notes", "global", nil)
	ours := resource("Our own notes", "notes", "institution", fw.school)
	resource("The teacher's guide", "teacher_guide", "global", nil)
	resource("Private notes", "notes", "private", fw.school)
	resource("Another school's notes", "notes", "institution", fw.w.School("Next door"))

	out := fw.formClass(t, fw.teacher2, fw.class)

	got := map[string]bool{}
	for _, r := range list(out["resources"]) {
		got[r["id"].(string)] = true
	}
	if len(got) != 2 || !got[want] || !got[ours] {
		t.Errorf("the resources a task may carry = %v", out["resources"])
	}
	task := ids(list(out["follow_up_tasks"]))[fw.task]
	if task == nil || task["title"] == "" || len(task["outcomes"].([]any)) == 0 {
		t.Errorf("the follow-up tasks = %v", out["follow_up_tasks"])
	}
	if ids(list(out["follow_up_tasks"]))[fw.source] != nil {
		t.Errorf("an ordinary activity is offered as a follow-up task")
	}
}

// A case study is worked and marked as an Activity of Integration and called what the teacher calls it.
func TestAnActivityKeepsWhatItIsSetAs(t *testing.T) {
	aw := newActivityWorld(t)
	body := aw.water(true)
	body["format"], body["evidence_kinds"] = "case_study", []string{"comparison_table", "research_report"}
	code, out := aw.staff(aw.teacher2, http.MethodPost, "", body)
	if code != http.StatusCreated || out["format"] != "case_study" {
		t.Fatalf("a case study = %d %v", code, out)
	}
	path := fmt.Sprintf("%d/", num(out["id"]))
	delete(body, "format")
	if code, out = aw.staff(aw.teacher2, http.MethodPut, path, body); code != http.StatusOK || out["format"] != "case_study" {
		t.Errorf("an edit that doesn't name the format = %d %v", code, out["format"])
	}
	if code, page := aw.learnerCall(http.MethodGet, "activities/"+path, nil); code != http.StatusOK || page["activity"].(map[string]any)["format"] != "case_study" {
		t.Errorf("the learner reads it as %d %v", code, page)
	}
	body["format"] = "podcast"
	if code, _ := aw.staff(aw.teacher2, http.MethodPut, path, body); code != http.StatusBadRequest {
		t.Errorf("an unknown format = %d", code)
	}
	body["format"] = ""
	if _, out = aw.staff(aw.teacher2, http.MethodPut, path, body); out["format"] != "" {
		t.Errorf("an Activity of Integration again = %v", out["format"])
	}
}

// Only papers a class can sit are offered: of its subject and curriculum, published, and with a question Maple marks.
func TestTheActivityFormOffersThePapersAClassCanSit(t *testing.T) {
	aw := newActivityWorld(t)
	aw.takes()
	board := fmt.Sprintf("form-%d", aw.learner)
	aw.exec(`INSERT INTO curriculum_board_links (board, track_id, neutral) VALUES ($1, NULL, true)`, board)
	t.Cleanup(func() {
		aw.exec(`DELETE FROM practice_papers WHERE board = $1`, board)
		aw.exec(`DELETE FROM curriculum_board_links WHERE board = $1`, board)
	})
	paper := func(year int, subject string, published bool) int64 {
		return aw.scalar(`INSERT INTO practice_papers (board, subject, year, paper, exam, subject_name, subject_short, section, minutes, label, published)
			VALUES ($1, 'maths', $2, 'Paper 1', 'PLE', $3, 'Math', 'Section A', 90, 'maple_practice', $4) RETURNING id`, board, year, subject, published)
	}
	question := func(paper int64, n int, kind string, marks int) {
		if kind == "written" {
			aw.exec(`INSERT INTO practice_questions (paper_id, n, text, options, answer, domain, scheme, topic, kind, marks, guide)
				VALUES ($1, $2, 'Explain', '{}', 0, 'skills', '{}', '{"title": "", "meta": ""}', 'written', $3, jsonb_build_array(jsonb_build_object('says', 'Explains', 'marks', $3::int)))`, paper, n, marks)
			return
		}
		aw.exec(`INSERT INTO practice_questions (paper_id, n, text, options, answer, domain, scheme, topic, kind, marks)
			VALUES ($1, $2, 'Choose', ARRAY['a', 'b'], 0, 'knowledge', '{}', '{"title": "", "meta": ""}', 'choice', $3)`, paper, n, marks)
	}
	sat := paper(2025, aw.mathsName, true)
	question(sat, 1, "choice", 1)
	question(sat, 2, "written", 4)
	for i, other := range []int64{paper(2024, aw.mathsName, false), paper(2023, "Another subject", true)} {
		question(other, i+1, "choice", 1)
	}
	paper(2022, aw.mathsName, true) // no questions
	written := paper(2021, aw.mathsName, true)
	question(written, 1, "written", 4)

	rows := []map[string]any{}
	for _, r := range list(aw.formClass(t, aw.teacher2, aw.class)["papers"]) {
		if id := num(r["id"]); id >= sat {
			rows = append(rows, r)
		}
	}
	if len(rows) != 1 || num(rows[0]["id"]) != sat {
		t.Fatalf("the papers offered = %v", rows)
	}
	if p := rows[0]; num(p["minutes"]) != 90 || num(p["marks"]) != 5 || num(p["questions"]) != 2 || num(p["written"]) != 1 || p["label"] != "maple_practice" || p["name"] == "" {
		t.Errorf("the paper = %v", p)
	}
}
