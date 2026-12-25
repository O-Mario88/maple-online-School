package classsquads

import (
	"context"
	"fmt"
	"net/http"
	"strings"
	"testing"
	"time"
)

func (r runWorld) row(query string, args ...any) int64 {
	r.t.Helper()
	var id int64
	if err := r.w.Pool.QueryRow(context.Background(), query, args...).Scan(&id); err != nil {
		r.t.Fatal(err)
	}
	return id
}

// after puts right what a test stored, once it ends.
func (r runWorld) after(query string, args ...any) {
	r.t.Cleanup(func() { _, _ = r.w.Pool.Exec(context.Background(), query, args...) })
}

// taughtAt is the squad's class as the curriculum has it: its level, and the subject it teaches.
const taughtAt = `(SELECT c.class_level_id AS level, i.subject_id AS subject FROM classes_class c
	JOIN institutions_institutionsubject i ON i.id = c.institution_subject_id WHERE c.id = $1) p`

// item puts one thing in the library for the class's level and subject, on the squad's topic.
func (r runWorld) item(title, kind, scope string, school *int64) string {
	r.t.Helper()
	var id string
	if err := r.w.Pool.QueryRow(context.Background(), `INSERT INTO resources_contentitem (id, title, description, content_type, owner_type, school_level,
		visibility_scope, publication_status, moderation_status, rejection_reason, external_url, mime_type, vimeo_video_id, vimeo_upload_status,
		language, version, is_featured, created_at, updated_at, published_at, duration_seconds, class_level_id, subject_id, topic_id, owner_institution_id, uploaded_by_id)
		SELECT gen_random_uuid(), $2, '', $3, 'platform', 'secondary', $4, 'published', 'approved', '', '', '', '', 'none', 'en', 1, false, now(), now(), now(),
		       350, p.level, p.subject, $5, $6, $7 FROM `+taughtAt+` RETURNING id::text`, r.class, title, kind, scope, r.topic, school, r.teacher).Scan(&id); err != nil {
		r.t.Fatal(err)
	}
	r.after(`DELETE FROM resources_contentitem WHERE id = $1::uuid`, id)
	return "item:" + id
}

func (r runWorld) lesson(class int64, title string, on time.Time, recorded bool) string {
	r.t.Helper()
	id := r.row(`INSERT INTO lessons_lesson (title, access_mode, scheduled_at, created_at, parent_class_id) VALUES ($1, 'class', $2, now(), $3) RETURNING id`, title, on, class)
	r.after(`DELETE FROM lessons_lesson WHERE id = $1`, id)
	if recorded {
		r.exec(`INSERT INTO lessons_lessonrecording (url, duration, created_at, lesson_id) VALUES ('https://example.org/r', 1900, now(), $1)`, id)
		r.after(`DELETE FROM lessons_lessonrecording WHERE lesson_id = $1`, id)
	}
	return fmt.Sprintf("lesson:%d", id)
}

func (r runWorld) paper(title string) string {
	r.t.Helper()
	id := r.row(`INSERT INTO past_papers (board, subject, year, title, board_name, exam, subject_name, level, total_marks, questions, free_question)
		VALUES ('uneb-uce', $1, 2019, $2, 'UNEB', 'UCE', 'Mathematics', 'UCE (S4)', 100, 10, '{}') RETURNING id`, fmt.Sprintf("squad-%d", r.made), title)
	r.after(`DELETE FROM past_papers WHERE id = $1`, id)
	r.exec(`INSERT INTO resource_curriculum_mappings (past_paper_id, curriculum_version_id, class_level_id, subject_id, topic_id, part_kind)
		SELECT $2, (SELECT min(id) FROM curriculum_curriculumversion), p.level, p.subject, $3, 'whole' FROM `+taughtAt, r.class, id, r.topic)
	return fmt.Sprintf("paper:uneb-uce/squad-%d/2019", r.made)
}

// listed is the resources under a key by their reference, each as "kind|title|detail".
func listed(body map[string]any, key string) map[string]string {
	out := map[string]string{}
	rows, _ := body[key].([]any)
	for _, x := range rows {
		m := x.(map[string]any)
		out[m["ref"].(string)] = fmt.Sprint(m["kind"], "|", m["title"], "|", m["detail"])
	}
	return out
}

// Edwin, 24 December 2026: "Assign books, videos, previous lessons and past papers".
func TestATeacherGivesTheirSquadWhatItStudiesFrom(t *testing.T) {
	r := newRunWorld(t)
	other := r.w.School("Another School")
	day := time.Now().Add(-48 * time.Hour)
	book, video := r.item("Business Arithmetic", "textbook", "global", nil), r.item("Percentage profit", "video", "global", nil)
	theirs := r.item("Another school's notes", "notes", "institution", &other)
	guide, private := r.item("Marking guide", "teacher_guide", "global", nil), r.item("My own notes", "notes", "private", nil)
	held, unrecorded := r.lesson(r.class, "Counting every cost", day, true), r.lesson(r.class, "Never recorded", day, false)
	coming := r.lesson(r.class, "Next week", time.Now().Add(96*time.Hour), true)
	elsewhere := r.lesson(r.w.Class(r.school, r.head), "Another class", day, true)
	paper := r.paper("UCE Mathematics Paper 1")

	code, body := r.w.Call(r.teacher, http.MethodGet, r.at("resources/"), nil)
	if code != http.StatusOK {
		t.Fatalf("read the squad's resources = %d %v", code, body)
	}
	library := listed(body, "library")
	if given := listed(body, "resources"); len(given) != 0 {
		t.Errorf("a new squad has been given %v", given)
	}
	for ref, want := range map[string]string{
		book:  "book|Business Arithmetic|",
		video: "video|Percentage profit|6 minutes",
		held:  "lesson|Counting every cost|Recorded on " + time.Now().In(eastAfrica).Format("2 Jan"),
		paper: "paper|UCE Mathematics Paper 1|UNEB, 2019",
	} {
		if !strings.HasPrefix(library[ref], want) {
			t.Errorf("the library offers %q for %s, want %q", library[ref], ref, want)
		}
	}
	for what, ref := range map[string]string{"another school's": theirs, "a marking guide": guide, "private": private, "unrecorded": unrecorded, "to come": coming, "another class's": elsewhere} {
		if got, ok := library[ref]; ok {
			t.Errorf("the library offers %s: %s", what, got)
		}
		if code, _ := r.post(r.teacher, map[string]any{"ref": ref}, "resources/"); code != http.StatusBadRequest {
			t.Errorf("giving what is %s = %d, want 400", what, code)
		}
	}

	// Only the class's teacher gives; giving twice is giving once.
	for _, who := range []int64{r.head, r.amina} {
		if code, _ := r.post(who, map[string]any{"ref": book}, "resources/"); code != http.StatusNotFound {
			t.Errorf("somebody else gives a book = %d, want 404", code)
		}
	}
	if code, _ := r.w.Call(r.amina, http.MethodGet, r.at("resources/"), nil); code != http.StatusNotFound {
		t.Errorf("a learner reads the teacher's list = %d, want 404", code)
	}
	for _, ref := range []string{book, held, paper, book} {
		if code, body = r.post(r.teacher, map[string]any{"ref": ref}, "resources/"); code != http.StatusOK {
			t.Fatalf("the teacher gives %s = %d %v", ref, code, body)
		}
	}
	if given := listed(body, "resources"); len(given) != 3 || given[book] == "" || given[held] == "" || given[paper] == "" {
		t.Errorf("the squad has %v, want the book, the lesson and the paper", given)
	}
	if n, _ := r.events("file_shared"); n != 3 {
		t.Errorf("the squad's log holds %d resources given, want 3", n)
	}

	// The squad's learners see them on their own page, named as the teacher's, with what opens each.
	shared := r.shared(r.amina)
	if len(shared) != 3 || shared[book]["title"] != "Business Arithmetic" || shared[held]["kind"] != "video" || shared[paper]["kind"] != "sheet" {
		t.Fatalf("the learner's page lists %v", shared)
	}

	// What leaves the library leaves the squad; what is taken back is gone for both.
	r.exec(`UPDATE resources_contentitem SET archived_at = now() WHERE id = $1::uuid`, strings.TrimPrefix(book, "item:"))
	if shared = r.shared(r.amina); shared[book] != nil {
		t.Error("an archived book is still on the learner's page")
	}
	if code, body = r.post(r.teacher, map[string]any{"ref": held}, "resources/remove/"); code != http.StatusOK || len(listed(body, "resources")) != 1 {
		t.Errorf("taking the lesson back = %d %v", code, listed(body, "resources"))
	}
	if shared = r.shared(r.amina); len(shared) != 1 || shared[paper] == nil {
		t.Errorf("the learner's page lists %v, want the paper alone", shared)
	}
	if code, _ = r.post(r.teacher, map[string]any{"ref": held}, "resources/remove/"); code != http.StatusNotFound {
		t.Errorf("taking back what is not there = %d, want 404", code)
	}
}

// shared is what a learner's own page lists for the squad, by reference.
func (r runWorld) shared(learner int64) map[string]map[string]any {
	r.t.Helper()
	_, body := r.w.Call(learner, http.MethodGet, "/api/v1/learner/squads/", nil)
	out := map[string]map[string]any{}
	people, _ := body["people"].(map[string]any)
	squads, _ := body["squads"].([]any)
	for _, q := range squads {
		squad := q.(map[string]any)
		if squad["id"] != r.madeSlug {
			continue
		}
		for _, x := range squad["resources"].([]any) {
			m := x.(map[string]any)
			if who, _ := people[m["by"].(string)].(map[string]any); who == nil || who["name"] == "" {
				r.t.Errorf("the page can't say who added %v", m)
			}
			out[m["id"].(string)] = m
		}
	}
	return out
}

// check is a task for the class on the squad's two outcomes, ten marks. mode is how its guidance has it done.
func (r runWorld) check(title, mode, discussion string) (activity, guidance int64) {
	r.t.Helper()
	rubric := r.row(`INSERT INTO assessment_rubrics (title, origin, institution_id) VALUES ($1, 'school_formative', $2) RETURNING id`, title, r.school)
	r.after(`DELETE FROM assessment_rubrics WHERE id = $1`, rubric)
	for i, outcome := range r.outcomes {
		r.exec(`INSERT INTO assessment_rubric_criteria (rubric_id, position, name, competency_id, descriptor_further_practice, descriptor_developing, descriptor_demonstrating, max_marks)
			VALUES ($1, $2, $3, $4, 'a', 'b', 'c', 5)`, rubric, i+1, fmt.Sprintf("Part %d", i+1), outcome)
	}
	activity = r.row(`INSERT INTO learning_activities (kind, title, curriculum_version_id, class_level_id, subject_id, rubric_id, origin, institution_id, discussion, status, published_at)
		SELECT 'integration', $2, (SELECT min(id) FROM curriculum_curriculumversion), p.level, p.subject, $3, 'school', $4, $5, 'published', now() FROM `+taughtAt+` RETURNING id`,
		r.class, title, rubric, r.school, discussion)
	r.after(`DELETE FROM learning_activities WHERE id = $1`, activity)
	guidance = r.row(`INSERT INTO activity_guidance (activity_id, version, framework_id, mode, playbook_allowed)
		VALUES ($1, 1, (SELECT min(id) FROM learning_frameworks), $2, false) RETURNING id`, activity, mode)
	return activity, guidance
}

// scored is a learner's work on it, handed in some days ago and marked.
func (r runWorld) scored(learner, activity, guidance int64, daysAgo, first, second int) {
	r.t.Helper()
	attempt := r.row(`INSERT INTO activity_attempts (activity_id, learner_id, status, submissions, submitted_at, guidance_id)
		VALUES ($1, $2, 'assessed', 1, now() - make_interval(days => $3), $4) RETURNING id`, activity, learner, daysAgo, guidance)
	assessment := r.row(`INSERT INTO activity_assessments (attempt_id, assessor_id, outcome) VALUES ($1, $2, 'assessed') RETURNING id`, attempt, r.teacher)
	r.exec(`INSERT INTO activity_assessment_criteria (assessment_id, criterion_id, level, marks)
		SELECT $1, c.id, 'developing', CASE c.position WHEN 1 THEN $3::int ELSE $4::int END FROM assessment_rubric_criteria c
		  JOIN learning_activities a ON a.rubric_id = c.rubric_id WHERE a.id = $2`, assessment, activity, first, second)
}

// Edwin, 24 December 2026: "Maple should evaluate whether participating in a squad actually improves each learner's
// independent understanding."
func TestASquadsProgressComparesWorkEachLearnerDidAlone(t *testing.T) {
	r := newRunWorld(t)
	r.exec(`UPDATE study_squads SET starts_on = current_date - 10 WHERE id = $1`, r.made)
	r.exec(`UPDATE study_squad_members SET joined_at = now() - interval '10 days' WHERE squad_id = $1`, r.made)
	before, alone := r.check("Costs and profit check", "independent", "closed")
	since, sinceAlone := r.check("Comparing Printing Suppliers", "independent", "closed")
	guided, withHelp := r.check("Worked through together", "guided", "closed")
	talked, talkedMode := r.check("Discussed while it was done", "independent", "open")

	r.scored(r.amina, before, alone, 30, 3, 3)
	r.scored(r.amina, since, sinceAlone, 3, 4, 4)
	// Work done with help later on does not hide what she did alone.
	r.scored(r.amina, guided, withHelp, 1, 5, 5)
	r.scored(r.joel, before, alone, 20, 2, 2)
	r.scored(r.joel, talked, talkedMode, 2, 5, 5)

	code, body := r.w.Call(r.teacher, http.MethodGet, r.at("progress/"), nil)
	if code != http.StatusOK {
		t.Fatalf("read the squad's progress = %d %v", code, body)
	}
	learners := func() map[int64]map[string]any {
		rows := map[int64]map[string]any{}
		list, _ := body["learners"].([]any)
		for _, x := range list {
			m := x.(map[string]any)
			rows[int64(m["learner_id"].(float64))] = m
		}
		return rows
	}
	says := func(learner int64, side string) string {
		m, _ := learners()[learner][side].(map[string]any)
		if m == nil {
			return "none"
		}
		return fmt.Sprint(m["task"], " ", m["marks"], "/", m["max"], " ", m["support"])
	}
	for _, c := range []struct {
		name, side string
		who        int64
		want       string
	}{
		{"Amina", "before", r.amina, "Costs and profit check 6/10 alone"},
		{"Amina", "after", r.amina, "Comparing Printing Suppliers 8/10 alone"},
		{"Joel", "before", r.joel, "Costs and profit check 4/10 alone"},
		{"Joel", "after", r.joel, "Discussed while it was done 10/10 helped"},
	} {
		if got := says(c.who, c.side); got != c.want {
			t.Errorf("%s %s the squad = %q, want %q", c.name, c.side, got, c.want)
		}
	}
	if n := len(learners()); n != 2 {
		t.Errorf("%d learners listed, want the squad's two", n)
	}

	// A learner who joined later is compared from the day they joined, not the day the squad began.
	r.exec(`UPDATE study_squad_members SET joined_at = now() - interval '1 day' WHERE squad_id = $1 AND user_id = $2`, r.made, r.joel)
	if code, body = r.w.Call(r.head, http.MethodGet, r.at("progress/"), nil); code != http.StatusOK {
		t.Fatalf("the headteacher reads the squad's progress = %d", code)
	}
	if got := says(r.joel, "after"); got != "none" {
		t.Errorf("work from before Joel joined counts as since: %s", got)
	}
	// Learners never read each other's marks.
	if code, _ := r.w.Call(r.amina, http.MethodGet, r.at("progress/"), nil); code != http.StatusNotFound {
		t.Errorf("a learner reads the squad's marks = %d, want 404", code)
	}
}
