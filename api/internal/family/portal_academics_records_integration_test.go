package family

import (
	"context"
	"fmt"
	"net/http"
	"strings"
	"testing"
	"time"
)

// academicsOf is a parent's Academics page, for a term when one is named.
func (f families) academicsOf(t *testing.T, parent int64, query string) map[string]any {
	t.Helper()
	code, page := f.w.Call(parent, http.MethodGet, academicsURL+query, nil)
	if code != http.StatusOK {
		t.Fatalf("academics%s: %d %v", query, code, page)
	}
	return page
}

func (f families) exec(t *testing.T, query string, args ...any) {
	t.Helper()
	if _, err := f.w.Pool.Exec(context.Background(), query, args...); err != nil {
		t.Fatalf("%.60s: %v", query, err)
	}
}

func (f families) id(t *testing.T, query string, args ...any) int64 {
	t.Helper()
	var id int64
	if err := f.w.Pool.QueryRow(context.Background(), query, args...).Scan(&id); err != nil {
		t.Fatalf("%.60s: %v", query, err)
	}
	return id
}

// work sets a piece of work for the class, due so many hours from now, about a subject.
func (f families) work(t *testing.T, class int64, title, subject string, dueIn time.Duration) int64 {
	t.Helper()
	id := f.id(t, `INSERT INTO assessments_assessment (type, source, max_score, created_at, created_by_id, instructions, is_published, title, due_at, builder_config)
		VALUES ('assignment', 'manual_school_test', 20, now(), $1, 'Show your working.', true, $2, $3, jsonb_build_object('curriculum', jsonb_build_object('subject_name', $4::text)))
		RETURNING id`, f.teacher, title, time.Now().Add(dueIn), subject)
	f.exec(t, `INSERT INTO assessment_classes (assessment_id, class_id) VALUES ($1, $2)`, id, class)
	return id
}

// mark hands the work in for the student and marks it so many days ago.
func (f families) mark(t *testing.T, work int64, score float64, daysAgo int, said string) int64 {
	t.Helper()
	sub := f.id(t, `INSERT INTO assessments_submission (status, submitted_at, answers_data, assessment_id, student_id)
		VALUES ('graded', now(), '{}', $1, $2) RETURNING id`, work, f.student)
	return f.id(t, `INSERT INTO grading_graderecord (score, teacher_feedback, graded_at, submission_id)
		VALUES ($1, $2, now() - make_interval(days => $3), $4) RETURNING id`, score, said, daysAgo, sub)
}

func rowsOf(page map[string]any, key string) []map[string]any {
	out := []map[string]any{}
	for _, v := range page[key].([]any) {
		out = append(out, v.(map[string]any))
	}
	return out
}

// Audit finding F-015: a real child's Academics page holds their own work, marks and report cards.
func TestAParentsAcademicsAreBuiltFromTheirChildsRecords(t *testing.T) {
	f := newFamilies(t)
	f.w.Router = familyRouter(f.w, NewPostgresStore(f.w.Pool).WithPhotos(photoOf{f.teacher: true}))
	parent := f.w.Person("parent", "", 0)
	f.w.LinkParent(parent, f.student, "approved")
	class := f.w.Class(f.school, f.teacher)
	f.w.Enrol(class, f.student)

	empty := f.academicsOf(t, parent, "")
	if empty["term"] != "" || len(rowsOf(empty, "subjects"))+len(rowsOf(empty, "homework"))+len(rowsOf(empty, "grades"))+len(rowsOf(empty, "past_reports")) != 0 {
		t.Errorf("a child with no records has none: %v", empty)
	}
	if fb, card := empty["feedback"].(map[string]any), empty["report_card"].(map[string]any); fb["paper"] != "" || fb["grade_id"] != 0.0 || card["file"] != "" || card["year"] != "" {
		t.Errorf("nothing is invented: %v %v", fb, card)
	}

	now := f.w.Term(f.school)
	f.exec(t, `UPDATE scheduling_academicterm SET name = 'Term 3 2026' WHERE id = $1`, now)
	earlier := f.id(t, `INSERT INTO scheduling_academicterm (start_date, end_date, is_active, institution_id, name)
		VALUES (current_date - 150, current_date - 60, false, $1, 'Term 2 2026') RETURNING id`, f.school)

	f.work(t, class, "Later essay", "English", 72*time.Hour)
	f.work(t, class, "Next worksheet", "Mathematics", 26*time.Hour)
	f.work(t, class, "Missed worksheet", "Mathematics", -time.Hour)
	f.mark(t, f.work(t, class, "Quick check", "", -time.Hour), 16, 0, "")
	f.mark(t, f.work(t, class, "Algebra test", "Mathematics", -time.Hour), 16, 1, "Good working.")
	f.mark(t, f.work(t, class, "Fractions test", "Mathematics", -time.Hour), 12, 3, "Check question 4.")
	f.mark(t, f.work(t, class, "Old test", "Mathematics", -time.Hour), 10, 100, "Practise more.")

	page := f.academicsOf(t, parent, "")
	if page["term"] != "Term 3, 2026" || fmt.Sprint(page["available_terms"]) != "[Term 3, 2026 Term 2, 2026]" {
		t.Errorf("the school's terms so far: %v %v", page["term"], page["available_terms"])
	}
	if s := rowsOf(page, "subjects"); len(s) != 1 || s[0]["subject"] != "Mathematics" || s[0]["score"] != 70.0 || s[0]["delta"] != 20.0 {
		t.Errorf("28 of 40, up from 10 of 20 the term before: %v", s)
	}
	h := rowsOf(page, "homework")
	if len(h) != 2 || h[0]["title"] != "Next worksheet" || h[1]["title"] != "Later essay" || h[0]["instructions"] != "Show your working." || h[0]["status"] == "Due Today" {
		t.Errorf("work still to hand in, soonest first: %v", h)
	}
	g := rowsOf(page, "grades")
	if len(g) != 3 || g[0]["assessment"] != "Quick check" || g[1]["assessment"] != "Algebra test" || g[1]["score"] != 80.0 || g[1]["comment"] != "Good working." || g[1]["grade"] == "" {
		t.Errorf("this term's marks, newest first: %v", g)
	}
	if fb := page["feedback"].(map[string]any); fb["title"] != "Algebra test" || fb["score"] != "80%" || fb["text"] != "Good working." || fb["paper"] != "" || fb["duration"] != "" {
		t.Errorf("the newest mark the teacher wrote about, with no picture or recording the teacher didn't send: %v", fb)
	}

	past := f.academicsOf(t, parent, "?term=Term%202,%202026")
	if g, h, s := rowsOf(past, "grades"), rowsOf(past, "homework"), rowsOf(past, "subjects"); len(g) != 1 || g[0]["title"] != "Old test" || len(h) != 0 ||
		len(s) != 1 || s[0]["delta"] != nil {
		t.Errorf("a past term has its own marks, nothing to do and nothing to compare with: %v %v %v", g, h, s)
	}

	f.exec(t, `INSERT INTO grading_reportcard (institution_id, student_id, term_id, overall_score, is_published, published_at, generated_at)
		VALUES ($1, $2, $3, 70, false, NULL, now()), ($1, $2, $4, 61, true, now(), now())`, f.school, f.student, now, earlier)
	t.Cleanup(func() {
		if _, err := f.w.Pool.Exec(context.Background(), `DELETE FROM grading_reportcard WHERE student_id = $1`, f.student); err != nil {
			t.Errorf("cleanup report cards: %v", err)
		}
	})
	page = f.academicsOf(t, parent, "")
	if card := page["report_card"].(map[string]any); card["id"] != 0.0 || card["title"] != "Term 3, 2026 Report Card" || card["status"] != "Not published yet" || card["file"] != "" {
		t.Errorf("a draft card isn't shown: %v", card)
	}
	if p := rowsOf(page, "past_reports"); len(p) != 1 || p[0]["term"] != "Term 2, 2026" || !strings.HasPrefix(p[0]["file"].(string), "/api/v1/family/report-cards/") {
		t.Errorf("the card the school published: %v", p)
	}
}

func TestAParentsAcademicsShowWhatTeachersSentBack(t *testing.T) {
	f := newFamilies(t)
	f.w.Router = familyRouter(f.w, NewPostgresStore(f.w.Pool).WithPhotos(photoOf{f.teacher: true}))
	parent := f.w.Person("parent", "", 0)
	f.w.LinkParent(parent, f.student, "approved")
	class := f.w.Class(f.school, f.teacher)
	f.w.Enrol(class, f.student)
	grade := f.mark(t, f.work(t, class, "Essay", "English", -time.Hour), 15, 0, "")
	var media string
	if err := f.w.Pool.QueryRow(t.Context(), `INSERT INTO media_files (owner_id, content_type, size_bytes, sha256, storage_key)
		VALUES ($1, 'image/png', 10, md5(random()::text), md5(random()::text)) RETURNING id::text`, f.teacher).Scan(&media); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		ctx := context.Background()
		if _, err := f.w.Pool.Exec(ctx, `DELETE FROM grade_feedback WHERE grade_id = $1`, grade); err != nil {
			t.Errorf("cleanup feedback: %v", err)
		}
		if _, err := f.w.Pool.Exec(ctx, `DELETE FROM grade_feedback_pages WHERE grade_id = $1`, grade); err != nil {
			t.Errorf("cleanup pages: %v", err)
		}
		if _, err := f.w.Pool.Exec(ctx, `DELETE FROM media_files WHERE id = $1::uuid`, media); err != nil {
			t.Errorf("cleanup media: %v", err)
		}
	})
	f.exec(t, `INSERT INTO grade_feedback (grade_id, summary, voice_media, voice_seconds) VALUES ($1, 'Clear writing.', $2::uuid, 75)`, grade, media)
	f.exec(t, `INSERT INTO grade_feedback_pages (grade_id, position, media_id) VALUES ($1, 1, $2::uuid)`, grade, media)
	thread := f.id(t, `INSERT INTO msg_threads (kind, student_id, staff_id, subject, category, created_by) VALUES ('direct', $1, $2, 'Essay', 'academic', $1) RETURNING id`, f.student, f.teacher)
	f.exec(t, `INSERT INTO msg_messages (thread_id, author_id, body, created_at) VALUES ($1, $2, 'First words.', now() - interval '1 hour'),
		($1, $2, 'Last words.', now() - interval '1 minute'), ($1, $3, 'Thank you.', now())`, thread, f.teacher, f.student)

	page := f.academicsOf(t, parent, "")
	fb := page["feedback"].(map[string]any)
	if fb["text"] != "Clear writing." || fb["paper"] != "/media/"+media || fb["voice"] != "/media/"+media || fb["duration"] != "1:15" {
		t.Errorf("the marked page and the recording: %v", fb)
	}
	notes := rowsOf(page, "teacher_notes")
	if len(notes) != 1 || notes[0]["text"] != "Last words." || notes[0]["avatar"] == "" || notes[0]["duration"] != "" {
		t.Errorf("the last thing the teacher wrote: %v", notes)
	}
	if other := f.academicsOf(t, f.outsiderParent, ""); len(rowsOf(other, "grades"))+len(rowsOf(other, "teacher_notes")) != 0 {
		t.Errorf("another parent sees none of it: %v", other)
	}
}

// A school that keeps its own grading scale for the child's level grades the child's work on it; a scale the school
// has not put in use and another school's scale change nothing, and a class the child joins at another school later
// does not take their own school's scale away.
func TestAParentSeesGradesOnTheSchoolsOwnScale(t *testing.T) {
	f := newFamilies(t)
	parent := f.w.Person("parent", "", 0)
	f.w.LinkParent(parent, f.student, "approved")
	class := f.w.Class(f.school, f.teacher)
	f.w.Enrol(class, f.student)
	f.w.Term(f.school)
	f.mark(t, f.work(t, class, "Algebra test", "Mathematics", -time.Hour), 18, 0, "")  // 90%
	f.mark(t, f.work(t, class, "Fractions test", "Mathematics", -time.Hour), 9, 1, "") // 45%

	level := f.id(t, `SELECT cl.level_id FROM classes_class c JOIN curriculum_classlevel cl ON cl.id = c.class_level_id WHERE c.id = $1`, class)
	scale := func(school int64, inUse bool, top, middle string) {
		id := f.id(t, `INSERT INTO school_grading_scales (institution_id, education_level_id, name, kind, pass_mark, is_active)
			VALUES ($1, $2, $3, 'descriptors', 40, $4) RETURNING id`, school, level, fmt.Sprintf("Scale %d %t", school, inUse), inUse)
		f.exec(t, `INSERT INTO school_grading_bands (scale_id, position, label, min_score, max_score) VALUES
			($1, 1, $2, 85, 100), ($1, 2, $3, 45, 84), ($1, 3, 'Working', 0, 44)`, id, top, middle)
	}
	grades := func() string {
		g := rowsOf(f.academicsOf(t, parent, ""), "grades")
		if len(g) != 2 {
			t.Fatalf("two marks this term: %v", g)
		}
		return fmt.Sprint(g[0]["grade"], " ", g[1]["grade"])
	}

	onMaples := grades()
	scale(f.school, false, "Draft", "Draft")
	scale(f.other, true, "Gold", "Silver")
	if got := grades(); got != onMaples {
		t.Fatalf("a scale not in use, and another school's, change nothing: %s, was %s", got, onMaples)
	}
	scale(f.school, true, "Distinction", "Credit")
	if got := grades(); got != "Distinction Credit" {
		t.Fatalf("90%% and 45%% on the school's own scale: %s", got)
	}

	f.w.Enrol(f.w.Class(f.other, f.otherHead), f.student)
	if got := grades(); got != "Distinction Credit" {
		t.Fatalf("their own school's scale still grades once the child joins a class elsewhere: %s", got)
	}
}

// A school's academic conversation about the child is one their parents take part in, so its teacher's words are a note
// here; one about fees or admissions is not.
func TestTheSchoolsAcademicConversationIsATeachersNote(t *testing.T) {
	f := newFamilies(t)
	f.w.Router = familyRouter(f.w, NewPostgresStore(f.w.Pool))
	parent := f.w.Person("parent", "", 0)
	f.w.LinkParent(parent, f.student, "approved")
	for category, staff := range map[string]int64{"academic": f.teacher, "admissions": f.head} {
		thread := f.id(t, `INSERT INTO msg_threads (kind, school_id, student_id, staff_id, subject, category, created_by) VALUES ('school', $1, $2, $3, 'About the child', $4, $3) RETURNING id`,
			f.school, f.student, staff, category)
		f.exec(t, `INSERT INTO msg_messages (thread_id, author_id, body) VALUES ($1, $2, $3), ($1, $4, 'Thank you.')`, thread, staff, "About "+category, parent)
	}
	notes := rowsOf(f.academicsOf(t, parent, ""), "teacher_notes")
	if len(notes) != 1 || notes[0]["text"] != "About academic" {
		t.Errorf("the teacher's words only: %v", notes)
	}
}

// The conversations of the parent's Messages page count too (acceptance audit A106): the last thing the teacher wrote in
// each about this child, and not what the parent wrote or what another child's teacher did.
func TestATeachersMessageToTheParentIsANoteWhereverItIsKept(t *testing.T) {
	f := newFamilies(t)
	parent := f.w.Person("parent", "", 0)
	f.w.LinkParent(parent, f.student, "approved")
	f.exec(t, `UPDATE accounts_user SET full_name = 'Liam Okot' WHERE id = $1`, f.student)
	for key, child := range map[string]string{"sarah": "Liam (O-Level)", "james": "Stella (Primary)"} {
		thread := f.id(t, `INSERT INTO parent_message_threads (parent_user_id, thread_key, kind, name, subject, child_label) VALUES ($1, $2, 'teacher', 'Teacher ' || $2, 'Mathematics', $3) RETURNING id`, parent, key, child)
		f.exec(t, `INSERT INTO parent_chat_messages (thread_id, sender_side, body, time_label, sort_order) VALUES
			($1, 'teacher', 'First.', '9:00 AM', 1), ($1, 'teacher', 'He is doing well.', '10:12 AM', 2), ($1, 'me', 'Thank you.', '10:20 AM', 3)`, thread)
	}
	notes := rowsOf(f.academicsOf(t, parent, ""), "teacher_notes")
	if len(notes) != 1 || notes[0]["text"] != "He is doing well." || notes[0]["teacher"] != "Teacher sarah" || notes[0]["date"] != "10:12 AM" || notes[0]["role"] != "Mathematics "+noteRole {
		t.Errorf("the teacher's last words about Liam: %v", notes)
	}
}
