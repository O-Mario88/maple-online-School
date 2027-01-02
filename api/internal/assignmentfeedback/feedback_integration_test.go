package assignmentfeedback

import (
	"bytes"
	"context"
	"fmt"
	"image"
	"image/png"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/go-chi/chi/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/learnerview"
	"github.com/O-Mario88/maple-online-School/api/internal/media"
	"github.com/O-Mario88/maple-online-School/api/internal/messages"
	"github.com/O-Mario88/maple-online-School/api/internal/nextsteps"
	"github.com/O-Mario88/maple-online-School/api/internal/testkit"
)

// marked is a learner's work, handed in and marked by the teacher who set it.
type marked struct {
	*testkit.World
	teacher, learner, outsider, submission, grade int64
	blobs                                         media.DiskBlobs
	path                                          string
}

const practice = `[{"text":"Unit of acceleration?","options":["m/s","m/s²"],"answer":1,"explanation":"Speed each second.","group":"Units"},
	{"text":"6 m/s in 2 s?","options":["3 m/s²","12 m/s²"],"answer":0,"explanation":"Divide.","group":"Units"}]`

func newMarked(t *testing.T) marked {
	t.Helper()
	w := testkit.New(t)
	blobs := media.DiskBlobs{Dir: t.TempDir()}
	links := media.NewPhotoLinks(w.Pool, media.NewSigner([]byte("feedback-test-key-feedback-test-key"), time.Hour))
	r := chi.NewRouter()
	NewHandler(w.Pool, blobs, links, messages.NewPostgresStore(w.Pool), w.Auth.RequireUser).Mount(r)
	w.Router = r
	school := w.School("Garden School")
	m := marked{World: w, blobs: blobs, teacher: w.Person("teacher", "teacher", school), learner: w.Person("student", "student", school), outsider: w.Person("student", "", 0)}
	class := w.Class(school, m.teacher)
	w.Enrol(class, m.learner)
	work := m.id(`INSERT INTO assessments_assessment (title, type, source, instructions, max_score, is_published, created_by_id, created_at)
		VALUES ('Forces', 'assignment', 'teacher', 'Find the acceleration.', 20, true, $1, now()) RETURNING id`, m.teacher)
	m.run(`INSERT INTO assessment_classes (assessment_id, class_id) VALUES ($1, $2)`, work, class)
	m.submission = m.id(`INSERT INTO assessments_submission (status, submitted_at, answers_data, assessment_id, student_id) VALUES ('graded', now() - interval '2 days', '{}', $1, $2) RETURNING id`, work, m.learner)
	m.grade = m.id(`INSERT INTO grading_graderecord (score, teacher_feedback, graded_at, submission_id, rubric_scores)
		VALUES (18, 'Use F = ma.', now(), $1, '{"relevance":5,"accuracy":3,"coherence":5,"excellence":5}') RETURNING id`, m.submission)
	m.path = fmt.Sprintf("/api/v1/learner/assignments/%d/", work)
	t.Cleanup(func() {
		_, _ = w.Pool.Exec(context.Background(), `DELETE FROM media_files WHERE owner_id = $1`, m.teacher)
	})
	return m
}

func (m marked) run(q string, args ...any) {
	m.T.Helper()
	if _, err := m.Pool.Exec(m.T.Context(), q, args...); err != nil {
		m.T.Fatal(err)
	}
}

func (m marked) id(q string, args ...any) int64 {
	m.T.Helper()
	var id int64
	if err := m.Pool.QueryRow(m.T.Context(), q, args...).Scan(&id); err != nil {
		m.T.Fatal(err)
	}
	return id
}

func (m marked) file(name, kind string, data []byte) string {
	m.T.Helper()
	key := fmt.Sprintf("test-%d-%s", m.grade, name)
	if err := m.blobs.Put(m.T.Context(), key, data); err != nil {
		m.T.Fatal(err)
	}
	var id string
	if err := m.Pool.QueryRow(m.T.Context(), `INSERT INTO media_files (owner_id, content_type, size_bytes, sha256, storage_key) VALUES ($1, $2, $3, 'x', $4) RETURNING id::text`,
		m.teacher, kind, len(data), key).Scan(&id); err != nil {
		m.T.Fatal(err)
	}
	return id
}

func (m marked) feedback() map[string]any {
	m.T.Helper()
	code, body := m.Call(m.learner, http.MethodGet, m.path+"feedback/", nil)
	if code != http.StatusOK {
		m.T.Fatalf("feedback = %d %v", code, body)
	}
	return body
}

func TestAMarkReadsFromTheTeachersOwnRecord(t *testing.T) {
	m := newMarked(t)
	f := m.feedback()
	if f["score"] != 18.0 || f["max_score"] != 20.0 || f["percent"] != 90.0 || f["comment"] != "Use F = ma." || f["title"] != "Forces" || f["rubric"] != "RACE" {
		t.Errorf("the mark = %v", f)
	}
	// The words of the class's own scale, here Maple's primary one, never Kenya's.
	if bands := f["bands"].([]any); f["level"] != "Excellent" || f["framework"] != "CBC" || f["verdict"] != "Excellent work" || len(bands) < 5 || len(f["criteria"].([]any)) != 4 {
		t.Errorf("the verdict = %v %v %v", f["framework"], f["level"], f["criteria"])
	}
	// What the teacher didn't send isn't made up.
	if f["voice"] != nil || f["video"] != nil || f["practice"] != nil || len(f["pages"].([]any)) != 0 || len(f["skills"].([]any)) != 0 || f["pdf_path"] != "" || f["thread_id"] != nil {
		t.Errorf("made up: %v", f)
	}
	teacher := f["teacher"].(map[string]any)
	if teacher["id"] != float64(m.teacher) || !strings.HasPrefix(teacher["role"].(string), "Teacher · Garden School") || teacher["handle"] != "" || teacher["photo"] != "" {
		t.Errorf("the teacher = %v", teacher)
	}
	// A new mark is what the learner reads next.
	m.run(`UPDATE grading_graderecord SET score = 10, teacher_feedback = 'Again.', rubric_scores = '{}' WHERE id = $1`, m.grade)
	if f := m.feedback(); f["percent"] != 50.0 || f["verdict"] != "Keep going" || f["comment"] != "Again." || len(f["criteria"].([]any)) != 0 {
		t.Errorf("after the teacher marked it again = %v", f)
	}
}

// Where the teacher wrote no next step, the page gives the one the learner's plan has for an outcome of this work; what a
// teacher wrote always stands, and a step on another outcome is not this work's.
func TestTheNextStepComesFromTheLearnersOwnListWhereTheTeacherWroteNone(t *testing.T) {
	m := newMarked(t)
	topic := m.id(`INSERT INTO curriculum_topic (name, "order", class_level_id, subject_id)
		SELECT 'Forces (feedback test)', 991, (SELECT min(id) FROM curriculum_classlevel), id FROM curriculum_subject ORDER BY id LIMIT 1 RETURNING id`)
	outcome := m.id(`INSERT INTO curriculum_topiccompetency (description, topic_id, curriculum_version_id)
		SELECT 'Use F = ma.', $1, min(id) FROM curriculum_curriculumversion RETURNING id`, topic)
	t.Cleanup(func() {
		_, _ = m.Pool.Exec(context.Background(), `DELETE FROM curriculum_topiccompetency WHERE id = $1`, outcome)
		_, _ = m.Pool.Exec(context.Background(), `DELETE FROM curriculum_topic WHERE id = $1`, topic)
	})
	work := m.id(`SELECT assessment_id FROM assessments_submission WHERE id = $1`, m.submission)
	m.run(`INSERT INTO assessment_outcomes (assessment_id, competency_id) VALUES ($1, $2)`, work, outcome)
	r := chi.NewRouter()
	steps := []nextsteps.Step{{OutcomeID: outcome + 1, Title: "Practise: Diagrams", Why: "Elsewhere."}, {OutcomeID: outcome, Title: "Practise: Acceleration", Why: "Marked work shows this is still developing."}}
	NewHandler(m.Pool, m.blobs, media.NewPhotoLinks(m.Pool, media.NewSigner([]byte("feedback-test-key-feedback-test-key"), time.Hour)), messages.NewPostgresStore(m.Pool), m.Auth.RequireUser).
		WithNextSteps(func(_ context.Context, v learnerview.View) ([]nextsteps.Step, error) {
			if v.Learner.ID != m.learner {
				t.Errorf("asked for learner %d", v.Learner.ID)
			}
			return steps, nil
		}).Mount(r)
	m.Router = r
	if got := m.feedback()["next_steps"]; got != "Practise: Acceleration. Marked work shows this is still developing." {
		t.Errorf("next steps = %q", got)
	}
	m.run(`INSERT INTO grade_feedback (grade_id, next_steps) VALUES ($1, 'Work on units.')`, m.grade)
	if got := m.feedback()["next_steps"]; got != "Work on units." {
		t.Errorf("the teacher's own words = %q", got)
	}
}

func TestOnlyTheLearnerWhoseWorkWasMarkedReadsIt(t *testing.T) {
	m := newMarked(t)
	for name, tt := range map[string]struct {
		user int64
		want int
	}{"another learner": {m.outsider, http.StatusNotFound}, "the teacher": {m.teacher, http.StatusForbidden}, "nobody": {0, http.StatusUnauthorized}} {
		for _, path := range []string{"feedback/", "feedback/pages.pdf"} {
			if code, _ := m.Call(tt.user, http.MethodGet, m.path+path, nil); code != tt.want {
				t.Errorf("%s reading %s = %d, want %d", name, path, code, tt.want)
			}
		}
	}
	m.run(`DELETE FROM grading_graderecord WHERE id = $1`, m.grade)
	m.run(`UPDATE assessments_submission SET status = 'submitted' WHERE id = $1`, m.submission)
	if code, body := m.Call(m.learner, http.MethodGet, m.path+"feedback/", nil); code != http.StatusNotFound || body["code"] != "not_marked" {
		t.Errorf("work not marked yet = %d %v", code, body)
	}
}

func TestAllTheTeacherSentIsThere(t *testing.T) {
	m := newMarked(t)
	var page bytes.Buffer
	if err := png.Encode(&page, image.NewRGBA(image.Rect(0, 0, 40, 30))); err != nil {
		t.Fatal(err)
	}
	voice, video, first := m.file("voice", "audio/mp4", []byte("voice")), m.file("video", "video/mp4", []byte("video")), m.file("page", "image/png", page.Bytes())
	m.run(`INSERT INTO grade_feedback (grade_id, summary, criterion_notes, skills, next_steps, voice_media, voice_seconds, video_media, video_seconds, video_title, video_text,
		video_chapters, video_transcript, practice_topic, practice)
		VALUES ($1, 'Clear reasoning.', '{"accuracy":"A units error."}', '[{"label":"Newton''s laws","icon":"flask"}]', 'Work on units.', $2::uuid, 42, $3::uuid, 318, 'Walkthrough', 'Step by step.',
		'[{"at":0,"title":"F = ma"}]', '[{"at":0,"text":"Well done."}]', 'Units', $4)`, m.grade, voice, video, practice)
	m.run(`INSERT INTO grade_feedback_pages (grade_id, position, media_id, note) VALUES ($1, 1, $2::uuid, 'Page 1')`, m.grade, first)
	f := m.feedback()
	if f["summary"] != "Clear reasoning." || f["next_steps"] != "Work on units." || f["criteria"].([]any)[1].(map[string]any)["note"] != "A units error." {
		t.Errorf("the words = %v", f)
	}
	v, w := f["voice"].(map[string]any), f["video"].(map[string]any)
	if v["seconds"] != 42.0 || !strings.Contains(v["url"].(string), voice) || !strings.Contains(v["url"].(string), "sig=") || !strings.Contains(w["url"].(string), video) || len(w["chapters"].([]any)) != 1 || len(w["transcript"].([]any)) != 1 {
		t.Errorf("the recordings = %v %v", v, w)
	}
	if p := f["pages"].([]any)[0].(map[string]any); !strings.Contains(p["image"].(string), first) || p["note"] != "Page 1" {
		t.Errorf("the page = %v", p)
	}
	req := httptest.NewRequest(http.MethodGet, f["pdf_path"].(string), nil)
	if code, body := m.Raw(m.learner, req); code != http.StatusOK || !strings.HasPrefix(body, "%PDF-") || !strings.Contains(body, "/Count 1") {
		t.Errorf("the PDF of the pages = %d %.40q", code, body)
	}
}

func TestTheLearnersPlanStandsBesideTheMark(t *testing.T) {
	m := newMarked(t)
	if got := m.feedback()["thinking"]; got != nil {
		t.Errorf("work that asked for no steps shows some: %v", got)
	}
	m.run(`UPDATE learner_assignment_briefs SET guidance = '{"mode":"guided","prompts":{"reflect":"What would you check?"}}', plan = 'Use F = ma.' WHERE learner_user_id = $1`, m.learner)
	got, _ := m.feedback()["thinking"].(map[string]any)
	if got["plan"] != "Use F = ma." {
		t.Fatalf("thinking = %v", got)
	}
	if last := got["steps"].([]any)[3].(map[string]any); last["open"] != true || last["prompt"] != "What would you check?" {
		t.Errorf("looking back = %v", last)
	}
}

func TestPracticeIsMarkedHereAndNeverChangesTheMark(t *testing.T) {
	m := newMarked(t)
	if code, _ := m.Call(m.learner, http.MethodPost, m.path+"practice/", map[string]any{"picks": []int{1, 0}}); code != http.StatusNotFound {
		t.Errorf("practice the teacher never set = %d", code)
	}
	m.run(`INSERT INTO grade_feedback (grade_id, practice_topic, practice) VALUES ($1, 'Units', $2)`, m.grade, practice)
	for name, picks := range map[string][]int{"too few": {1}, "not an option": {1, 7}, "none": {}} {
		if code, _ := m.Call(m.learner, http.MethodPost, m.path+"practice/", map[string]any{"picks": picks}); code != http.StatusBadRequest {
			t.Errorf("%s = %d", name, code)
		}
	}
	if code, _ := m.Call(m.learner, http.MethodPost, m.path+"practice/", map[string]any{"picks": []int{1, 1}, "correct": 2}); code != http.StatusBadRequest {
		t.Errorf("a learner marking their own practice = %d", code)
	}
	code, body := m.Call(m.learner, http.MethodPost, m.path+"practice/", map[string]any{"picks": []int{1, 1}})
	if code != http.StatusOK || body["correct"] != 1.0 || body["total"] != 2.0 {
		t.Fatalf("one right of two = %d %v", code, body)
	}
	if code, body := m.Call(m.learner, http.MethodPost, m.path+"practice/", map[string]any{"picks": []int{1, 0}}); code != http.StatusOK || body["correct"] != 2.0 {
		t.Fatalf("trying again = %d %v", code, body)
	}
	f := m.feedback()
	p := f["practice"].(map[string]any)
	if res := p["result"].(map[string]any); res["correct"] != 2.0 || p["topic"] != "Units" || len(p["questions"].([]any)) != 2 || f["score"] != 18.0 {
		t.Errorf("kept = %v, score %v", p, f["score"])
	}
}

func TestALearnerWritesToTheTeacherWhoMarkedTheirWork(t *testing.T) {
	m := newMarked(t)
	if code, _ := m.Call(m.outsider, http.MethodPost, m.path+"feedback/messages/", map[string]any{"body": "Hello"}); code != http.StatusNotFound {
		t.Errorf("another learner = %d", code)
	}
	if code, _ := m.Call(m.learner, http.MethodPost, m.path+"feedback/messages/", map[string]any{"body": "  "}); code != http.StatusBadRequest {
		t.Errorf("nothing written = %d", code)
	}
	if code, body := m.Call(m.learner, http.MethodPost, m.path+"feedback/messages/", map[string]any{"body": "See www.example.com"}); code != http.StatusBadRequest || body["code"] != "held_back" {
		t.Errorf("the safety check = %d %v", code, body)
	}
	code, body := m.Call(m.learner, http.MethodPost, m.path+"feedback/messages/", map[string]any{"body": "Why is the unit squared?"})
	if code != http.StatusCreated || body["thread_id"] == nil {
		t.Fatalf("writing = %d %v", code, body)
	}
	if m.Notes(m.teacher, "message") != 1 {
		t.Error("the teacher wasn't told")
	}
	if f := m.feedback(); f["thread_id"] != body["thread_id"] {
		t.Errorf("the conversation = %v, want %v", f["thread_id"], body["thread_id"])
	}
}

func TestAMarkUnderTheTeachersOwnRubricReadsByItsCriteria(t *testing.T) {
	m := newMarked(t)
	m.run(`INSERT INTO assessment_rubric_lines (assessment_id, position, name, weight, levels)
		SELECT assessment_id, 1, 'Method', 60, 4 FROM assessments_submission WHERE id = $1
		UNION ALL SELECT assessment_id, 2, 'Answer', 40, 4 FROM assessments_submission WHERE id = $1`, m.submission)
	if f := m.feedback(); f["rubric"] != "RACE" {
		t.Errorf("work marked under RACE now reads %v", f["rubric"])
	}
	m.run(`UPDATE grading_graderecord SET rubric_scores = '{"c1": 12, "c2": 6}' WHERE id = $1`, m.grade)
	f := m.feedback()
	criteria := f["criteria"].([]any)
	if f["rubric"] != "Rubric" || len(criteria) != 2 {
		t.Fatalf("the breakdown = %v %v", f["rubric"], criteria)
	}
	if c := criteria[1].(map[string]any); c["label"] != "Answer" || c["score"] != 6.0 || c["max"] != 8.0 {
		t.Errorf("second criterion = %v", c)
	}
}

// The model answer comes with a learner's released mark, and never while classmates can still hand the work in.
func TestTheModelAnswerComesWithTheMarkOnceTheWorkIsOver(t *testing.T) {
	m := newMarked(t)
	if f := m.feedback(); f["model_answer"] != "" {
		t.Errorf("work with no model answer shows %v", f["model_answer"])
	}
	m.run(`UPDATE assessments_assessment a SET model_answer = 'a = 6 / 2 = 3 m/s²', due_at = now() + interval '1 day' FROM assessments_submission s WHERE s.id = $1 AND a.id = s.assessment_id`, m.submission)
	if f := m.feedback(); f["model_answer"] != "" {
		t.Errorf("before the work is due it shows %v", f["model_answer"])
	}
	m.run(`UPDATE assessments_assessment a SET due_at = now() - interval '1 hour' FROM assessments_submission s WHERE s.id = $1 AND a.id = s.assessment_id`, m.submission)
	if f := m.feedback(); f["model_answer"] != "a = 6 / 2 = 3 m/s²" {
		t.Errorf("once the work is over it shows %v", f["model_answer"])
	}
	// A classmate has theirs back to put right.
	back := m.id(`INSERT INTO assessments_submission (status, submitted_at, answers_data, assessment_id, student_id)
		SELECT 'returned', now(), '{}', assessment_id, $2 FROM assessments_submission WHERE id = $1 RETURNING id`, m.submission, m.outsider)
	m.run(`INSERT INTO work_returns (submission_id, note, hand_in_by, returned_by_id, answers) VALUES ($1, 'Show your working.', now() + interval '1 day', $2, '{}')`, back, m.teacher)
	if f := m.feedback(); f["model_answer"] != "" {
		t.Errorf("with a classmate's work still out it shows %v", f["model_answer"])
	}
	m.run(`UPDATE work_returns SET came_back_at = now() WHERE submission_id = $1`, back)
	if f := m.feedback(); f["model_answer"] == "" {
		t.Error("it stayed hidden after the last work came back")
	}
	// Nothing of it before the mark.
	m.run(`DELETE FROM grading_graderecord WHERE id = $1`, m.grade)
	if code, out := m.Call(m.learner, http.MethodGet, m.path+"feedback/", nil); code != http.StatusNotFound || strings.Contains(fmt.Sprint(out), "m/s²") {
		t.Errorf("unmarked work answers %d %v", code, out)
	}
}
