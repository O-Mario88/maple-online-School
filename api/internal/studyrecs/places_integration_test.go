package studyrecs

import (
	"context"
	"fmt"
	"net/http"
	"strings"
	"testing"

	"github.com/go-chi/chi/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/library"
)

// placeWorld is a study world with one thing of every kind a teacher can set for the learner's class.
type placeWorld struct {
	loopWorld
	subject, otherLevel                       int64
	exercise, assignment, activity, lesson    int64
	unrecorded, paper, squad, otherAssignment int64
}

func newPlaces(t *testing.T) placeWorld {
	p := placeWorld{loopWorld: newLoop(t)}
	p.subject = p.id(t, `SELECT subject_id FROM curriculum_topic WHERE id = $1`, p.topic)
	p.otherLevel = p.id(t, `SELECT cl.id FROM curriculum_classlevel cl JOIN curriculum_educationlevel el ON el.id = cl.level_id
		JOIN curriculum_classlevel mine ON mine.id = $1 JOIN curriculum_educationlevel mel ON mel.id = mine.level_id AND mel.track_id = el.track_id
		WHERE cl.internal_canonical_grade > mine.internal_canonical_grade ORDER BY cl.internal_canonical_grade LIMIT 1`, p.level)
	offered := p.id(t, `INSERT INTO institutions_institutionsubject (is_offered, institution_id, subject_id) VALUES (true, $1, $2) RETURNING id`, p.school, p.subject)
	p.run(t, `UPDATE classes_class SET institution_subject_id = $2 WHERE id = $1`, p.class, offered)
	p.exercise = p.id(t, `INSERT INTO exercises (title, curriculum_version_id, class_level_id, subject_id, topic_id, difficulty, origin, status, published_at)
		VALUES ('Profit practice', $1, $2, $3, $4, 'standard', 'maple', 'published', now()) RETURNING id`, p.version, p.level, p.subject, p.topic)
	work := `INSERT INTO assessments_assessment (type, source, max_score, created_at, created_by_id, instructions, is_published, title)
		VALUES ('assignment', 'teacher', 20, now(), $1, 'x', true, $2) RETURNING id`
	p.assignment = p.id(t, work, p.teacher, "Last week's work")
	p.run(t, `INSERT INTO assessment_classes (assessment_id, class_id) VALUES ($1, $2)`, p.assignment, p.class)
	p.otherAssignment = p.id(t, work, p.other, "Another teacher's work")
	rubric := p.id(t, `INSERT INTO assessment_rubrics (title, origin) VALUES ('Places', 'maple_formative') RETURNING id`)
	p.activity = p.id(t, `INSERT INTO learning_activities (kind, title, curriculum_version_id, class_level_id, subject_id, rubric_id, origin, status, published_at, tasks, framing, scenario)
		VALUES ('integration', 'Maize or beans?', $1, $2, $3, $4, 'maple', 'published', now(), ARRAY['Compare the two.'], 'x', 'x') RETURNING id`, p.version, p.level, p.subject, rubric)
	lesson := `INSERT INTO lessons_lesson (title, access_mode, scheduled_at, published_at, created_at, parent_class_id) VALUES ($2, 'published', now(), now(), now(), $1) RETURNING id`
	p.lesson, p.unrecorded = p.id(t, lesson, p.class, "Profit and loss"), p.id(t, lesson, p.class, "Not recorded")
	p.run(t, `INSERT INTO lessons_lessonrecording (url, duration, created_at, lesson_id) VALUES ('https://example.com/r.mp4', 1080, now(), $1)`, p.lesson)
	p.paper = p.id(t, `INSERT INTO practice_papers (board, subject, year, paper, exam, subject_name, subject_short, section, minutes)
		VALUES ('uneb', $1, 2024, '1', 'UCE', 'Mathematics', 'Maths', 'Section A', 60) RETURNING id`, fmt.Sprintf("study-%d", p.learner))
	p.run(t, `INSERT INTO practice_questions (paper_id, n, text, options, answer, domain, scheme, topic)
		VALUES ($1, 3, 'Find the profit.', ARRAY['1', '2'], 1, 'skills', '{}', '{}')`, p.paper)
	slug := fmt.Sprintf("study-%d", p.learner)
	p.squad = p.id(t, `INSERT INTO study_squads (slug, name, join_code, class_id) VALUES ($1, 'Profit squad', $1, $2) RETURNING id`, slug, p.class)
	p.run(t, `INSERT INTO study_squad_members (squad_id, user_id, member_key, display_name) VALUES ($1, $2, 'me', 'Me')`, p.squad, p.learner)
	t.Cleanup(func() {
		for _, q := range []struct {
			sql string
			arg int64
		}{
			{`DELETE FROM study_squads WHERE id = $1`, p.squad}, {`DELETE FROM practice_papers WHERE id = $1`, p.paper},
			{`DELETE FROM learning_activities WHERE id = $1`, p.activity}, {`DELETE FROM assessment_rubrics WHERE id = $1`, rubric},
			{`DELETE FROM exercises WHERE id = $1`, p.exercise}, {`DELETE FROM lessons_lessonrecording WHERE lesson_id = $1`, p.lesson},
			{`DELETE FROM lessons_lesson WHERE parent_class_id = $1`, p.class},
			{`UPDATE classes_class SET institution_subject_id = NULL WHERE id = $1`, p.class},
			{`DELETE FROM institutions_institutionsubject WHERE id = $1`, offered},
		} {
			if _, err := p.w.Pool.Exec(context.Background(), q.sql, q.arg); err != nil {
				t.Errorf("clean up: %v", err)
			}
		}
	})
	return p
}

func (p placeWorld) preview(t *testing.T, who int64, learners []int64, res map[string]any, extra map[string]any) (int, map[string]any) {
	t.Helper()
	body := p.rec(learners, map[string]any{"resource": res})
	for k, v := range extra {
		body[k] = v
	}
	return p.w.Call(who, http.MethodPost, teacherURL+"preview/", body)
}

func TestEveryKindOfStudyOpensItsExactPlace(t *testing.T) {
	p := newPlaces(t)
	for i, c := range []struct {
		name, title, link string
		res               map[string]any
	}{
		{"a book at its page", "Algebra in Context", "/learn/library/" + p.item + "?page=18", map[string]any{"kind": "library_item", "content_item": p.item, "pages": "18-19"}},
		{"an exercise", "Profit practice", fmt.Sprintf("/learn/subjects/class-%d?tab=exercises&exercise=%d", p.class, p.exercise), map[string]any{"kind": "exercise", "ref": fmt.Sprintf("exercise:%d", p.exercise)}},
		{"an earlier assignment", "Last week's work", fmt.Sprintf("/learn/assignments/%d", p.assignment), map[string]any{"kind": "assignment", "ref": fmt.Sprintf("assignment:%d", p.assignment)}},
		{"an activity", "Maize or beans?", fmt.Sprintf("/learn/assignments/activity/class-%d/%d", p.class, p.activity), map[string]any{"kind": "activity", "ref": fmt.Sprintf("activity:%d", p.activity)}},
		{"an earlier lesson", "Profit and loss", fmt.Sprintf("/learn/lesson?id=%d", p.lesson), map[string]any{"kind": "lesson", "ref": fmt.Sprintf("lesson:%d", p.lesson)}},
		{"a class's recording at its minute", "Profit and loss", fmt.Sprintf("/learn/lesson?id=%d&t=240", p.lesson), map[string]any{"kind": "recording", "ref": fmt.Sprintf("recording:%d", p.lesson), "start_seconds": 240, "end_seconds": 600}},
		{"a past paper's question", "UCE 2024 Mathematics 1", fmt.Sprintf("/learn/paper?id=%d&question=3", p.paper), map[string]any{"kind": "past_paper", "ref": fmt.Sprintf("paper:%d", p.paper), "question": "3"}},
		{"their squad", "Profit squad", fmt.Sprintf("/learn/squads/study-%d", p.learner), map[string]any{"kind": "squad", "ref": fmt.Sprintf("squad:%d", p.squad)}},
	} {
		t.Run(c.name, func(t *testing.T) {
			code, out := p.publish(t, p.teacher, fmt.Sprintf("kind-%d", i), p.rec([]int64{p.learner}, map[string]any{"resource": c.res}))
			if code != http.StatusCreated {
				t.Fatalf("publish: %d %v", code, out)
			}
			got := p.next(t, p.learner)["resource"].(map[string]any)
			if got["title"] != c.title || got["link"] != c.link || got["available"] != true {
				t.Errorf("resource = %v, want %q at %s", got, c.title, c.link)
			}
			if code, _ := p.w.Call(p.teacher, http.MethodPatch, fmt.Sprintf("%s%d/", teacherURL, num(out["id"])), map[string]any{"version": 1, "status": "withdrawn"}); code != http.StatusOK {
				t.Errorf("withdraw: %d", code)
			}
		})
	}
}

func TestStudyThatWouldNotOpenIsRefusedWhenItIsSet(t *testing.T) {
	p := newPlaces(t)
	ref := func(kind, prefix string, id int64) map[string]any {
		return map[string]any{"kind": kind, "ref": fmt.Sprintf("%s:%d", prefix, id)}
	}
	for _, c := range []struct {
		name string
		res  map[string]any
	}{
		{"a title and nothing else", map[string]any{"kind": "other", "title": "A sheet"}},
		{"an exercise named in words", map[string]any{"kind": "exercise", "ref": "profit practice"}},
		{"one kind named as another", ref("exercise", "assignment", p.assignment)},
		{"an exercise that doesn't exist", ref("exercise", "exercise", 987654321)},
		{"another teacher's assignment", ref("assignment", "assignment", p.otherAssignment)},
		{"an activity set as a project", ref("project", "activity", p.activity)},
		{"a recording nobody made", ref("recording", "recording", p.unrecorded)},
		{"minutes past the recording's end", map[string]any{"kind": "recording", "ref": fmt.Sprintf("recording:%d", p.lesson), "start_seconds": 60, "end_seconds": 4000}},
		{"a question the paper doesn't have", map[string]any{"kind": "past_paper", "ref": fmt.Sprintf("paper:%d", p.paper), "question": "40"}},
		{"a library item that isn't there", map[string]any{"kind": "library_item", "content_item": "00000000-0000-0000-0000-000000000000"}},
	} {
		t.Run(c.name, func(t *testing.T) {
			if code, out := p.preview(t, p.teacher, []int64{p.learner}, c.res, nil); code != http.StatusBadRequest {
				t.Errorf("preview: %d %v", code, out)
			}
		})
	}
	// Someone else's classroom is not this teacher's to set from.
	if code, _ := p.preview(t, p.other, []int64{p.learner}, ref("lesson", "lesson", p.lesson), nil); code != http.StatusBadRequest {
		t.Errorf("another teacher's lesson: %d", code)
	}
	// Open for one learner is not open for all: only the squad's own member is sent to it.
	code, out := p.preview(t, p.teacher, []int64{p.learner, p.classmate}, ref("squad", "squad", p.squad), nil)
	if code != http.StatusOK || len(out["eligible"].([]any)) != 1 || len(out["excluded"].([]any)) != 1 {
		t.Errorf("the squad: %d %v", code, out)
	}
}

func TestABookSuitsTheLearnersClassAndOpensForThemOnceSet(t *testing.T) {
	p := newPlaces(t)
	book := map[string]any{"kind": "library_item", "content_item": p.item, "pages": "18"}
	eligible := func(extra map[string]any) int {
		t.Helper()
		code, out := p.preview(t, p.teacher, []int64{p.learner}, book, extra)
		if code != http.StatusOK {
			t.Fatalf("preview: %d %v", code, out)
		}
		return len(out["eligible"].([]any))
	}
	p.run(t, `UPDATE resources_contentitem SET class_level_id = $2 WHERE id = $1::uuid`, p.item, p.otherLevel)
	if eligible(nil) != 0 {
		t.Error("a book for a class above is no support")
	}
	if eligible(map[string]any{"purpose": "challenge"}) != 1 {
		t.Error("a book for a class above can be a challenge")
	}
	// A teacher's own private notes, set for a learner, open for that learner and nobody else (F-27).
	p.run(t, `UPDATE resources_contentitem SET class_level_id = $2, visibility_scope = 'private' WHERE id = $1::uuid`, p.item, p.level)
	shelf := func(who int64, method, path string, body any) (int, map[string]any) {
		t.Helper()
		router := p.w.Router
		defer func() { p.w.Router = router }()
		r := chi.NewRouter()
		library.NewHandler(library.NewPostgresStore(p.w.Pool), p.w.Auth.RequireUser, library.Files{}).Mount(r)
		p.w.Router = r
		return p.w.Call(who, method, "/api/v1/library/"+path, body)
	}
	reads := func(who int64) int {
		t.Helper()
		code, _ := shelf(who, http.MethodGet, "items/"+p.item+"/", nil)
		return code
	}
	listed := func(path string) []any {
		t.Helper()
		_, page := shelf(p.learner, http.MethodGet, path, nil)
		rows, _ := page["results"].([]any)
		return rows
	}
	if code := reads(p.learner); code != http.StatusNotFound {
		t.Fatalf("before it is set: %d", code)
	}
	code, out := p.publish(t, p.teacher, "notes", p.rec([]int64{p.learner}, map[string]any{"resource": book, "required": true}))
	if code != http.StatusCreated {
		t.Fatalf("publish: %d %v", code, out)
	}
	// Once started it is listed to continue, and its set reading is as required as the teacher made it (A55).
	p.run(t, `INSERT INTO resources_contentengagement (id, view_count, active_time_seconds, completion_percentage, last_position, is_completed, last_accessed, content_item_id, student_id, status, completion_basis)
		VALUES (gen_random_uuid(), 1, 60, 40, 6, false, now(), $1::uuid, $2, 'in_progress', '')`, p.item, p.learner)
	t.Cleanup(func() { p.run(t, `DELETE FROM resources_contentengagement WHERE content_item_id = $1::uuid`, p.item) })
	if rows := listed("continue/"); len(rows) != 1 {
		t.Errorf("the started book is not listed to continue: %v", rows)
	}
	if rows := listed("assigned/"); len(rows) != 1 || rows[0].(map[string]any)["required"] != true {
		t.Errorf("the set reading is not required: %v", rows)
	}
	if mine, theirs := reads(p.learner), reads(p.classmate); mine != http.StatusOK || theirs != http.StatusNotFound {
		t.Errorf("once set: learner %d, classmate %d", mine, theirs)
	}
	// It stops opening when that teacher no longer teaches them, and opens again if they do.
	p.run(t, `UPDATE classes_classenrollment SET status = 'left' WHERE enrolled_class_id = $1 AND student_id = $2`, p.class, p.learner)
	if code := reads(p.learner); code != http.StatusNotFound || p.next(t, p.learner)["resource"].(map[string]any)["available"] != false {
		t.Errorf("after leaving the class: %d", code)
	}
	p.run(t, `UPDATE classes_classenrollment SET status = 'active' WHERE enrolled_class_id = $1 AND student_id = $2`, p.class, p.learner)
	if code, _ := p.w.Call(p.teacher, http.MethodPatch, fmt.Sprintf("%s%d/", teacherURL, num(out["id"])), map[string]any{"version": 1, "status": "withdrawn"}); code != http.StatusOK {
		t.Fatalf("withdraw: %d", code)
	}
	if code := reads(p.learner); code != http.StatusNotFound {
		t.Errorf("once withdrawn: %d", code)
	}
	if rows := listed("continue/"); len(rows) != 0 {
		t.Errorf("a withdrawn book is still listed to continue: %v", rows)
	}
}

func TestStudyThatStopsOpeningSaysSoAndOffersTheFallback(t *testing.T) {
	p := newPlaces(t)
	code, out := p.publish(t, p.teacher, "gone", p.rec([]int64{p.learner}, map[string]any{"resource": map[string]any{"kind": "exercise", "ref": fmt.Sprintf("exercise:%d", p.exercise)}}))
	if code != http.StatusCreated {
		t.Fatalf("publish: %d %v", code, out)
	}
	p.run(t, `UPDATE exercises SET status = 'draft' WHERE id = $1`, p.exercise)
	next := p.next(t, p.learner)
	res := next["resource"].(map[string]any)
	if res["available"] != false || res["link"] != nil || !strings.Contains(next["fallback"].(string), "Printable") {
		t.Errorf("the plan: %v", next)
	}
	if got := p.stands(t, num(out["id"])); got["opens"] != false || got["state"] != "assigned" {
		t.Errorf("its teacher sees it no longer opens, and nothing counts against the learner: %v", got)
	}
}

// The audit's T03: a class's recording is taken down. The learner is sent another way, and the teacher is told once.
func TestAnExpiredRecordingSendsTheLearnerAnotherWayAndTellsTheTeacher(t *testing.T) {
	p := newPlaces(t)
	code, out := p.publish(t, p.teacher, "expired", p.rec([]int64{p.learner}, map[string]any{
		"resource": map[string]any{"kind": "recording", "ref": fmt.Sprintf("recording:%d", p.lesson), "start_seconds": 240}}))
	if code != http.StatusCreated {
		t.Fatalf("publish: %d %v", code, out)
	}
	if res := p.next(t, p.learner)["resource"].(map[string]any); res["available"] != true || p.w.Notes(p.teacher, "study") != 0 {
		t.Fatalf("while it opens there is nothing to tell: %v", res)
	}
	p.run(t, `DELETE FROM lessons_lessonrecording WHERE lesson_id = $1`, p.lesson)
	for range 2 {
		next := p.next(t, p.learner)
		if res := next["resource"].(map[string]any); res["available"] != false || res["link"] != nil || !strings.Contains(next["fallback"].(string), "Printable") {
			t.Errorf("the plan offers the other way: %v", next)
		}
	}
	if n := p.w.Notes(p.teacher, "study"); n != 1 {
		t.Errorf("the teacher has %d notices, want one however often the plan is opened", n)
	}
	if got := p.stands(t, num(out["id"])); got["state"] != "assigned" {
		t.Errorf("nothing counts against the learner: %v", got)
	}
	// Once the teacher has changed it and it still doesn't open, they are told again.
	if code, body := p.w.Call(p.teacher, http.MethodPatch, fmt.Sprintf("%s%d/", teacherURL, num(out["id"])), map[string]any{"version": 1, "fallback": "Printable notes, page 4"}); code != http.StatusOK {
		t.Fatalf("change it: %d %v", code, body)
	}
	p.next(t, p.learner)
	if n := p.w.Notes(p.teacher, "study"); n != 2 {
		t.Errorf("after a change that didn't help the teacher has %d notices, want 2", n)
	}
}
