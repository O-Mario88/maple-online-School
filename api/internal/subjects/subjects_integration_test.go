package subjects

import (
	"context"
	"fmt"
	"net/http"
	"testing"
	"time"

	"github.com/go-chi/chi/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/learnerview"
	"github.com/O-Mario88/maple-online-School/api/internal/library"
	"github.com/O-Mario88/maple-online-School/api/internal/media"
	"github.com/O-Mario88/maple-online-School/api/internal/nextsteps"
	"github.com/O-Mario88/maple-online-School/api/internal/testkit"
)

// libraryWorld is a learner at a school with a class of Mathematics (two topics, recorded lessons), a
// set-up of their own choosing Mathematics and Science, and catalogue items around them: some they may
// see and some they may not.
type libraryWorld struct {
	w                                   *testkit.World
	school, teacher, learner, class     int64
	level, track                        int64
	maths, science, english             int64
	topics                              [2]int64
	lessons                             [3]int64
	mathsName, scienceName, englishName string
}

func (l libraryWorld) exec(q string, args ...any) {
	l.w.T.Helper()
	if _, err := l.w.Pool.Exec(context.Background(), q, args...); err != nil {
		l.w.T.Fatalf("fixture: %v", err)
	}
}

func (l libraryWorld) scalar(q string, args ...any) int64 {
	l.w.T.Helper()
	var id int64
	if err := l.w.Pool.QueryRow(context.Background(), q, args...).Scan(&id); err != nil {
		l.w.T.Fatalf("fixture: %v", err)
	}
	return id
}

func (l libraryWorld) scalarText(q string, args ...any) string {
	l.w.T.Helper()
	var v string
	if err := l.w.Pool.QueryRow(context.Background(), q, args...).Scan(&v); err != nil {
		l.w.T.Fatalf("fixture: %v", err)
	}
	return v
}

// item adds a catalogue item and returns its id.
func (l libraryWorld) item(title, kind, scope, status string, subject, level, topic, school any) string {
	var id string
	err := l.w.Pool.QueryRow(context.Background(), `INSERT INTO resources_contentitem (id, title, description, content_type, owner_type,
		school_level, visibility_scope, publication_status, moderation_status, rejection_reason, external_url, mime_type, vimeo_video_id,
		vimeo_upload_status, language, version, is_featured, created_at, updated_at, published_at, class_level_id, owner_institution_id,
		subject_id, topic_id, uploaded_by_id)
		VALUES (gen_random_uuid(), $1::text, 'About '||$1::text, $2, 'teacher', '', $3, $4::text, 'approved', '', 'https://example.com/x', '', '', 'none', 'en', 1,
		        false, now(), now(), CASE WHEN $4::text = 'published' THEN now() END, $5, $6, $7, $8, $9)
		RETURNING id::text`, title, kind, scope, status, level, school, subject, topic, l.teacher).Scan(&id)
	if err != nil {
		l.w.T.Fatalf("fixture item: %v", err)
	}
	return id
}

func newLibraryWorld(t *testing.T) libraryWorld {
	t.Helper()
	w := testkit.New(t)
	r := chi.NewRouter()
	NewHandler(w.Pool, library.NewPostgresStore(w.Pool), w.Auth.RequireUser).
		WithMedia(media.NewPhotoLinks(w.Pool, media.NewSigner([]byte("media-test-key-media-test-key-1234"), time.Hour))).Mount(r)
	w.Router = r
	school := w.School("Subjects School")
	l := libraryWorld{w: w, school: school, teacher: w.Person("teacher", "teacher", school), learner: w.Person("student", "student", school)}
	l.level = w.ClassLevel()
	l.track = l.scalar(`SELECT e.track_id FROM curriculum_classlevel c JOIN curriculum_educationlevel e ON e.id = c.level_id WHERE c.id = $1`, l.level)
	l.mathsName = fmt.Sprintf("Mathematics %d", l.learner)
	l.scienceName = fmt.Sprintf("Science %d", l.learner)
	l.englishName = fmt.Sprintf("English %d", l.learner)
	l.maths = l.scalar(`INSERT INTO curriculum_subject (name) VALUES ($1) RETURNING id`, l.mathsName)
	l.science = l.scalar(`INSERT INTO curriculum_subject (name) VALUES ($1) RETURNING id`, l.scienceName)
	l.english = l.scalar(`INSERT INTO curriculum_subject (name) VALUES ($1) RETURNING id`, l.englishName)
	offered := l.scalar(`INSERT INTO institutions_institutionsubject (is_offered, institution_id, subject_id) VALUES (true, $1, $2) RETURNING id`, school, l.maths)
	l.topics[1] = l.scalar(`INSERT INTO curriculum_topic (name, "order", class_level_id, subject_id) VALUES ('Decimals', 2, $1, $2) RETURNING id`, l.level, l.maths)
	l.topics[0] = l.scalar(`INSERT INTO curriculum_topic (name, "order", class_level_id, subject_id) VALUES ('Fractions', 1, $1, $2) RETURNING id`, l.level, l.maths)
	l.class = w.Class(school, l.teacher)
	l.exec(`UPDATE classes_class SET title = 'P5 Mathematics', class_level_id = $1, institution_subject_id = $2 WHERE id = $3`, l.level, offered, l.class)
	w.Enrol(l.class, l.learner)
	lesson := func(title, mode string, topic int64, day int) int64 {
		return l.scalar(`INSERT INTO lessons_lesson (title, access_mode, scheduled_at, published_at, created_at, parent_class_id, topic_id)
			VALUES ($1, $2, now() + make_interval(days => $3), now(), now(), $4, $5) RETURNING id`, title, mode, day, l.class, topic)
	}
	l.lessons[0] = lesson("Halves and Quarters", "published", l.topics[0], 1)
	l.lessons[1] = lesson("Adding Decimals", "published", l.topics[1], 2)
	l.lessons[2] = lesson("A draft no learner sees", "draft", l.topics[1], 3)
	l.exec(`INSERT INTO lessons_lessonrecording (url, duration, created_at, lesson_id) VALUES ('https://example.com/r', 600, now(), $1)`, l.lessons[0])
	l.exec(`INSERT INTO lessons_lessonattendance (status, duration_minutes, recorded_at, lesson_id, student_id) VALUES ('present', 30, now(), $1, $2)`, l.lessons[0], l.learner)
	l.exec(`INSERT INTO account_setups (account_id, track_id, class_level_id) VALUES ($1, $2, $3)`, l.learner, l.track, l.level)
	l.exec(`INSERT INTO account_setup_subjects (account_id, subject_id) VALUES ($1, $2), ($1, $3)`, l.learner, l.maths, l.science)
	t.Cleanup(func() {
		ctx, subjects := context.Background(), []int64{l.maths, l.science, l.english}
		_, _ = w.Pool.Exec(ctx, `DELETE FROM resources_contentitem WHERE subject_id = ANY($1)`, subjects)
		_, _ = w.Pool.Exec(ctx, `DELETE FROM account_setup_subjects WHERE subject_id = ANY($1)`, subjects)
		_, _ = w.Pool.Exec(ctx, `DELETE FROM account_setups WHERE account_id = $1`, l.learner)
		_, _ = w.Pool.Exec(ctx, `DELETE FROM curriculum_subjectcombination WHERE subject_id = ANY($1)`, subjects)
		_, _ = w.Pool.Exec(ctx, `UPDATE lessons_lesson SET topic_id = NULL WHERE topic_id = ANY($1)`, l.topics[:])
		_, _ = w.Pool.Exec(ctx, `DELETE FROM curriculum_topic WHERE id = ANY($1)`, l.topics[:])
		_, _ = w.Pool.Exec(ctx, `UPDATE classes_class SET institution_subject_id = NULL WHERE institution_subject_id = $1`, offered)
		_, _ = w.Pool.Exec(ctx, `DELETE FROM institutions_institutionsubject WHERE id = $1`, offered)
		_, _ = w.Pool.Exec(ctx, `DELETE FROM curriculum_subject WHERE id = ANY($1)`, subjects)
	})
	return l
}

func (l libraryWorld) get(user int64, path string) (int, map[string]any) {
	return l.w.Call(user, http.MethodGet, "/api/v1/learner/subjects/"+path, nil)
}

// catalogue adds the items the tests count: three the learner may see and four they may not.
func (l libraryWorld) catalogue() (book, notes, video string) {
	other := l.w.School("Another School")
	otherLevel := l.scalar(`SELECT id FROM curriculum_classlevel WHERE id <> $1 ORDER BY id LIMIT 1`, l.level)
	book = l.item("Fractions Made Easy", "textbook", "global", "published", l.maths, l.level, l.topics[0], nil)
	notes = l.item("Decimals Notes", "notes", "institution", "published", l.maths, l.level, l.topics[1], l.school)
	video = l.item("Living Things", "video", "global", "published", l.science, l.level, nil, nil)
	l.item("A draft book", "textbook", "global", "draft", l.maths, l.level, nil, nil)
	l.item("A book for another class", "textbook", "global", "published", l.maths, otherLevel, nil, nil)
	l.item("Another school's notes", "notes", "institution", "published", l.science, l.level, nil, other)
	l.item("An English book they didn't choose", "textbook", "global", "published", l.english, l.level, nil, nil)
	return book, notes, video
}

func list(v any) []map[string]any {
	raw, _ := v.([]any)
	out := make([]map[string]any, len(raw))
	for i, x := range raw {
		out[i], _ = x.(map[string]any)
	}
	return out
}

// The library's figure and the subject's own page answer the same question, so they use one rule: a lesson is done once
// its recording was watched to the end, or it was attended live for as long as its recording lasts.
func TestALearnersLibraryCountsALessonWatchedToTheEnd(t *testing.T) {
	l := newLibraryWorld(t)
	same := func(want float64, why string) {
		t.Helper()
		_, body := l.get(l.learner, "")
		if got := list(body["subjects"])[0]["done"]; got != want {
			t.Errorf("%s: the library says %v lessons done, want %v", why, got, want)
		}
		_, page := l.get(l.learner, fmt.Sprintf("class-%d/", l.class))
		done := 0.0
		for _, lesson := range list(page["lessons"]) {
			if lesson["done"] == true {
				done++
			}
		}
		if done != want {
			t.Errorf("%s: the subject's page says %v lessons done, want %v", why, done, want)
		}
	}
	same(1, "one attended")

	l.exec(`UPDATE lessons_lessonattendance SET status = 'absent' WHERE lesson_id = $1 AND student_id = $2`, l.lessons[0], l.learner)
	same(0, "marked absent")

	l.exec(`INSERT INTO lesson_watch_progress (user_id, lesson_id, seconds, completed, watched_at) VALUES ($1, $2, 300, false, now())`, l.learner, l.lessons[0])
	same(0, "half watched")

	l.exec(`UPDATE lesson_watch_progress SET seconds = 600, completed = true WHERE lesson_id = $1 AND user_id = $2`, l.lessons[0], l.learner)
	same(1, "watched to the end")

	l.exec(`DELETE FROM lesson_watch_progress WHERE lesson_id = $1 AND user_id = $2`, l.lessons[0], l.learner)
	l.exec(`UPDATE lessons_lessonattendance SET status = 'present', duration_minutes = 2 WHERE lesson_id = $1 AND student_id = $2`, l.lessons[0], l.learner)
	same(0, "left a ten-minute lesson after two")
}

func TestALearnersLibraryListsTheirClassesThenTheirSetUpsOtherSubjects(t *testing.T) {
	l := newLibraryWorld(t)
	l.catalogue()

	code, body := l.get(l.learner, "")
	if code != http.StatusOK {
		t.Fatalf("GET subjects = %d %v", code, body)
	}
	ctx, _ := body["context"].(map[string]any)
	if ctx["ready"] != true || ctx["curriculum"] != "Uganda CBC" {
		t.Errorf("a learner with a class and a set-up has an academic context, its curriculum by its own name: %v", ctx)
	}
	if levels := list(ctx["levels"]); len(levels) != 1 || testkit.ID(levels[0]) != l.level {
		t.Errorf("one class level, the class's and the set-up's: %v", ctx["levels"])
	}
	school := l.scalarText(`SELECT name FROM institutions_institution WHERE id = $1`, l.school)
	if schools, _ := ctx["schools"].([]any); len(schools) != 1 || schools[0] != school {
		t.Errorf("the school of their classes: %v", ctx["schools"])
	}
	subjects := list(body["subjects"])
	if len(subjects) != 2 {
		t.Fatalf("the class's subject once, then Science from the set-up; English wasn't chosen: %v", subjects)
	}
	maths, science := subjects[0], subjects[1]
	if maths["key"] != fmt.Sprintf("class-%d", l.class) || maths["name"] != l.mathsName || maths["class"] != float64(l.class) {
		t.Errorf("the class's subject, keyed by the class: %v", maths)
	}
	if maths["topics"] != float64(2) || maths["resources"] != float64(2) || maths["lessons"] != float64(2) || maths["done"] != float64(1) {
		t.Errorf("two topics, the two items they may see, two lessons (no draft), one attended: %v", maths)
	}
	if science["key"] != fmt.Sprintf("subject-%d", l.science) || science["class"] != nil || science["resources"] != float64(1) || science["lessons"] != float64(0) {
		t.Errorf("Science from the set-up, without another school's notes: %v", science)
	}
	if kinds, _ := maths["kinds"].(map[string]any); len(kinds) != 2 || kinds["textbook"] != float64(1) || kinds["notes"] != float64(1) {
		t.Errorf("the class's items counted by type: %v", maths["kinds"])
	}
	if maths["slug"] != fmt.Sprintf("mathematics-%d", l.learner) || science["slug"] != fmt.Sprintf("science-%d", l.learner) {
		t.Errorf("each subject's curriculum name as a past paper subject: %v %v", maths["slug"], science["slug"])
	}
	board := l.scalarText(`SELECT COALESCE((SELECT x.board FROM education_level_exams x JOIN curriculum_classlevel c ON c.level_id = x.education_level_id WHERE c.id = $1), '')`, l.level)
	if level, _ := maths["level"].(map[string]any); level["board"] != board {
		t.Errorf("the class level's exam board %q: %v", board, level)
	}
	totals, _ := body["totals"].(map[string]any)
	if totals["subjects"] != float64(2) || totals["resources"] != float64(3) || totals["lessons"] != float64(2) {
		t.Errorf("the totals add up the subjects: %v", totals)
	}
}

// A class's stream, such as Senior 1 East, is where a learner is registered. It is a subject of theirs only when
// lessons are taught in it, as a primary class teacher does.
func TestAStreamIsNoSubjectUntilLessonsAreTaughtInIt(t *testing.T) {
	l := newLibraryWorld(t)
	stream := l.w.Class(l.school, l.teacher)
	l.exec(`UPDATE classes_class SET title = 'Senior 1 East', class_level_id = $1, is_stream = true WHERE id = $2`, l.level, stream)
	l.w.Enrol(stream, l.learner)
	listed := func() bool {
		_, body := l.get(l.learner, "")
		for _, s := range list(body["subjects"]) {
			if s["key"] == fmt.Sprintf("class-%d", stream) {
				return true
			}
		}
		return false
	}
	if listed() {
		t.Error("a stream with nothing taught in it is listed as a subject")
	}
	l.exec(`INSERT INTO lessons_lesson (title, access_mode, scheduled_at, published_at, created_at, parent_class_id)
		VALUES ('Reading aloud', 'published', now(), now(), now(), $1)`, stream)
	if !listed() {
		t.Error("lessons taught in the stream can't be reached")
	}
}

// A learner's subjects come from one curriculum at a time (docs/global-curriculum-spec.md §5): their own set-up's
// unless they choose another of theirs, never one they don't study.
func TestALearnersLibraryShowsOneCurriculumAtATime(t *testing.T) {
	l := newLibraryWorld(t)
	l.exec(`UPDATE account_setups SET track_id = t.id, class_level_id = cl.id
		FROM curriculum_curriculumtrack t JOIN curriculum_educationlevel el ON el.track_id = t.id
		JOIN curriculum_classlevel cl ON cl.level_id = el.id
		WHERE account_setups.account_id = $1 AND t.code = 'KE_KICD_CBE' AND cl.name = 'Grade 4'`, l.learner)
	l.exec(`DELETE FROM account_setup_subjects WHERE account_id = $1`, l.learner)

	names := func(body map[string]any) []string {
		var out []string
		for _, s := range list(body["subjects"]) {
			out = append(out, s["name"].(string))
		}
		return out
	}
	code, body := l.get(l.learner, "")
	if code != http.StatusOK {
		t.Fatalf("GET subjects = %d %v", code, body)
	}
	if ctx, _ := body["context"].(map[string]any); ctx["curriculum"] != "Kenya CBE" {
		t.Errorf("their own set-up's curriculum by default: %v", ctx)
	}
	for _, n := range names(body) {
		if n == l.mathsName {
			t.Errorf("their Uganda class is not among Kenya's learning areas: %v", names(body))
		}
	}
	if got := names(body); len(got) == 0 {
		t.Errorf("Kenya Grade 4's learning areas, none chosen yet: %v", got)
	}

	code, body = l.w.CallWithHeaders(l.learner, http.MethodGet, "/api/v1/learner/subjects/", nil, map[string]string{"X-Maple-Curriculum": "UG_CBC"})
	if code != http.StatusOK {
		t.Fatalf("their school's curriculum: %d %v", code, body)
	}
	if ctx, _ := body["context"].(map[string]any); ctx["curriculum"] != "Uganda CBC" {
		t.Errorf("Uganda's curriculum when they choose it: %v", ctx)
	}
	if got := names(body); len(got) != 1 || got[0] != l.mathsName {
		t.Errorf("only their Uganda class: %v", got)
	}
	if code, _ := l.get(l.learner, "?curriculum=IB"); code != http.StatusForbidden {
		t.Errorf("a curriculum they don't study is refused: %d", code)
	}
}

func TestAnEducationLevelsExamBoardReachesItsSubjects(t *testing.T) {
	l := newLibraryWorld(t)
	education := l.scalar(`SELECT level_id FROM curriculum_classlevel WHERE id = $1`, l.level)
	var before string
	_ = l.w.Pool.QueryRow(context.Background(), `SELECT board FROM education_level_exams WHERE education_level_id = $1`, education).Scan(&before)
	l.exec(`INSERT INTO education_level_exams (education_level_id, board) VALUES ($1, 'test-exam') ON CONFLICT (education_level_id) DO UPDATE SET board = 'test-exam'`, education)
	t.Cleanup(func() {
		ctx := context.Background()
		if before == "" {
			_, _ = l.w.Pool.Exec(ctx, `DELETE FROM education_level_exams WHERE education_level_id = $1`, education)
			return
		}
		_, _ = l.w.Pool.Exec(ctx, `UPDATE education_level_exams SET board = $2 WHERE education_level_id = $1`, education, before)
	})

	_, body := l.get(l.learner, "")
	ctx, _ := body["context"].(map[string]any)
	for _, s := range list(body["subjects"]) {
		if level, _ := s["level"].(map[string]any); level["board"] != "test-exam" {
			t.Errorf("a class's and a set-up subject's level carry the exam board: %v", s)
		}
	}
	if levels := list(ctx["levels"]); len(levels) != 1 || levels[0]["board"] != "test-exam" {
		t.Errorf("the context's level carries it too: %v", ctx["levels"])
	}
}

func TestASubjectPageHasItsTopicsLessonsAndResources(t *testing.T) {
	l := newLibraryWorld(t)
	book, notes, video := l.catalogue()
	l.exec(`UPDATE curriculum_topic SET term = 2 WHERE id = $1`, l.topics[1])

	code, body := l.get(l.learner, fmt.Sprintf("class-%d/", l.class))
	if code != http.StatusOK {
		t.Fatalf("GET class subject = %d %v", code, body)
	}
	topics := list(body["topics"])
	if len(topics) != 2 || topics[0]["name"] != "Fractions" || topics[1]["name"] != "Decimals" {
		t.Errorf("the curriculum's topics in their order: %v", topics)
	} else if topics[0]["term"] != nil || topics[1]["term"] != float64(2) {
		t.Errorf("a topic's term as the syllabus gives it, and none where it gives none: %v", topics)
	}
	lessons := list(body["lessons"])
	if len(lessons) != 2 || lessons[0]["title"] != "Halves and Quarters" || lessons[0]["seconds"] != float64(600) || lessons[0]["done"] != true ||
		lessons[0]["topic"] != float64(l.topics[0]) || lessons[1]["done"] != false {
		t.Errorf("the class's lessons, no draft, with length, topic and attendance: %v", lessons)
	}
	resources := list(body["resources"])
	ids := map[any]map[string]any{}
	for _, r := range resources {
		ids[r["id"]] = r
	}
	if len(resources) != 2 || ids[book] == nil || ids[notes] == nil {
		t.Fatalf("the two items the learner may see: %v", resources)
	}
	if ids[book]["content_type"] != "textbook" || ids[book]["topic"] != float64(l.topics[0]) || ids[book]["topic_name"] != "Fractions" {
		t.Errorf("an item with its type and topic: %v", ids[book])
	}

	code, body = l.get(l.learner, fmt.Sprintf("subject-%d/", l.science))
	if code != http.StatusOK {
		t.Fatalf("GET set-up subject = %d %v", code, body)
	}
	if r := list(body["resources"]); len(r) != 1 || r[0]["id"] != video || len(list(body["lessons"])) != 0 {
		t.Errorf("Science has its one item and no lessons: %v", body)
	}
	subject, _ := body["subject"].(map[string]any)
	if subject["name"] != l.scienceName {
		t.Errorf("the page names its subject: %v", subject)
	}
}

func TestASubjectTheLearnerDoesNotHaveIsNotFound(t *testing.T) {
	l := newLibraryWorld(t)
	strangers := l.w.Class(l.school, l.teacher)
	for _, path := range []string{fmt.Sprintf("subject-%d/", l.english), fmt.Sprintf("class-%d/", strangers), "class-0/", "maths/", "subject-x/"} {
		if code, body := l.get(l.learner, path); code != http.StatusNotFound {
			t.Errorf("GET %s = %d %v, want 404", path, code, body)
		}
	}
}

// A learner their school moved up goes on opening what they missed in the class they left, for a year and no longer.
func TestTheClassALearnerMovedUpFromStaysOpenToStudy(t *testing.T) {
	l := newLibraryWorld(t)
	next := l.scalar(`SELECT id FROM curriculum_classlevel WHERE level_id = (SELECT level_id FROM curriculum_classlevel WHERE id = $1) AND id <> $1 ORDER BY id LIMIT 1`, l.level)
	l.exec(`UPDATE account_setups SET class_level_id = $2 WHERE account_id = $1`, l.learner, next)
	l.exec(`DELETE FROM account_setup_subjects WHERE account_id = $1`, l.learner)
	l.exec(`UPDATE classes_classenrollment SET status = 'suspended' WHERE student_id = $1`, l.learner)
	page := fmt.Sprintf("class-%d/", l.class)
	if code, _ := l.get(l.learner, page); code != http.StatusNotFound {
		t.Errorf("a class they only left = %d, want 404", code)
	}
	year := l.scalar(`INSERT INTO school_academic_years (institution_id, name, start_date, end_date) VALUES ($1, '2026', '2026-02-01', '2026-12-10') RETURNING id`, l.school)
	l.exec(`INSERT INTO learner_year_moves (school_id, learner_id, year_id, outcome, from_class_id, year_closed) VALUES ($1, $2, $3, 'up', $4, now())`, l.school, l.learner, year, l.class)
	code, body := l.get(l.learner, page)
	if code != http.StatusOK || body["subject"].(map[string]any)["class"] != nil {
		t.Errorf("the class they moved up from = %d %v", code, body["subject"])
	}
	_, all := l.get(l.learner, "")
	for _, s := range list(all["subjects"]) {
		if s["key"] == fmt.Sprintf("class-%d", l.class) {
			t.Errorf("it is not one of this year's subjects: %v", s)
		}
	}
	h := NewHandler(l.w.Pool, library.NewPostgresStore(l.w.Pool), l.w.Auth.RequireUser)
	steps, err := h.StepsToLift(t.Context(), learnerview.View{Learner: identity.User{ID: l.learner, Role: "student"}}, nextsteps.Ask{Low: []int64{l.maths}, LastClass: true})
	if err != nil || len(steps) != 1 || steps[0].Link != fmt.Sprintf("/learn/subjects/class-%d", l.class) {
		t.Errorf("its study, %v: %+v", err, steps)
	}
	l.exec(`UPDATE learner_year_moves SET decided_at = now() - interval '13 months' WHERE learner_id = $1`, l.learner)
	if code, _ := l.get(l.learner, page); code != http.StatusNotFound {
		t.Errorf("more than a year on = %d, want 404", code)
	}
}

func TestALearnerWithNoClassOrSetUpIsAskedToSetUp(t *testing.T) {
	l := newLibraryWorld(t)
	alone := l.w.Person("student", "", 0)
	code, body := l.get(alone, "")
	if code != http.StatusOK {
		t.Fatalf("GET subjects = %d %v", code, body)
	}
	ctx, _ := body["context"].(map[string]any)
	if ctx["ready"] != false || len(list(body["subjects"])) != 0 {
		t.Errorf("no context, no subjects: %v", body)
	}
}

func TestASetUpWithoutChosenSubjectsHasEverySubjectItsClassOffers(t *testing.T) {
	l := newLibraryWorld(t)
	l.exec(`INSERT INTO curriculum_subjectcombination (is_core, class_level_id, subject_id) VALUES (true, $1, $2)`, l.level, l.english)
	solo := l.w.Person("student", "", 0)
	l.exec(`INSERT INTO account_setups (account_id, track_id, class_level_id) VALUES ($1, $2, $3)`, solo, l.track, l.level)
	t.Cleanup(func() {
		_, _ = l.w.Pool.Exec(context.Background(), `DELETE FROM account_setups WHERE account_id = $1`, solo)
	})

	code, body := l.get(solo, "")
	if code != http.StatusOK {
		t.Fatalf("GET subjects = %d %v", code, body)
	}
	found := false
	for _, s := range list(body["subjects"]) {
		if s["key"] == fmt.Sprintf("subject-%d", l.english) && s["name"] == l.englishName {
			found = true
		}
	}
	if !found {
		t.Errorf("the class offers English, so it is listed: %v", body["subjects"])
	}
	if code, _ := l.get(solo, fmt.Sprintf("subject-%d/", l.english)); code != http.StatusOK {
		t.Errorf("and its page opens: %d", code)
	}
}

func TestOnlyLearnersHaveASubjectLibrary(t *testing.T) {
	l := newLibraryWorld(t)
	if code, _ := l.get(l.teacher, ""); code != http.StatusForbidden {
		t.Errorf("a teacher's GET subjects = %d, want 403", code)
	}
}

// The Assignments page's subject cards count the activities and exercises the learner may open in each subject and
// name the topic the newest of them is on.
func TestALibrarySubjectCountsItsActivitiesAndExercises(t *testing.T) {
	l := newLibraryWorld(t)
	version := l.scalar(`SELECT id FROM curriculum_curriculumversion ORDER BY id LIMIT 1`)
	rubric := l.scalar(`INSERT INTO assessment_rubrics (title, objective, origin) VALUES ('Rubric', 'Objective', 'maple_formative') RETURNING id`)
	elsewhere := l.w.School("Another School")
	t.Cleanup(func() {
		_, _ = l.w.Pool.Exec(context.Background(), `DELETE FROM learning_activities WHERE subject_id = $1`, l.maths)
		_, _ = l.w.Pool.Exec(context.Background(), `DELETE FROM exercises WHERE subject_id = $1`, l.maths)
		_, _ = l.w.Pool.Exec(context.Background(), `DELETE FROM assessment_rubrics WHERE id = $1`, rubric)
	})
	activity := func(status string, school any, topic int64, daysAgo int) {
		id := l.scalar(`INSERT INTO learning_activities (kind, title, curriculum_version_id, class_level_id, subject_id, rubric_id, origin, institution_id, status, published_at)
			VALUES ('integration', 'Activity', $1, $2, $3, $4, CASE WHEN $5::bigint IS NULL THEN 'maple' ELSE 'school' END, $5, $6, now() - make_interval(days => $7)) RETURNING id`,
			version, l.level, l.maths, rubric, school, status, daysAgo)
		l.exec(`INSERT INTO learning_activity_topics (activity_id, topic_id) VALUES ($1, $2)`, id, topic)
	}
	exercise := func(status string, school any) {
		l.exec(`INSERT INTO exercises (title, curriculum_version_id, class_level_id, subject_id, topic_id, difficulty, origin, institution_id, status, published_at)
			VALUES ('Exercise', $1, $2, $3, $4, 'standard', CASE WHEN $5::bigint IS NULL THEN 'maple' ELSE 'school' END, $5, $6, now() - interval '9 days')`,
			version, l.level, l.maths, l.topics[0], school, status)
	}
	activity("published", nil, l.topics[0], 5)
	activity("published", l.school, l.topics[1], 2)
	activity("published", elsewhere, l.topics[0], 1)
	activity("draft", nil, l.topics[0], 0)
	exercise("published", nil)
	exercise("published", elsewhere)
	exercise("draft", nil)

	_, body := l.get(l.learner, "")

	for _, s := range list(body["subjects"]) {
		got := fmt.Sprint(s["activities"], "|", s["exercises"], "|", s["latest_topic"])
		switch s["subject"] {
		case float64(l.science):
			if got != "0|0|" {
				t.Errorf("a subject with no practice: %q", got)
			}
		case float64(l.maths):
			if got != "2|1|Decimals" {
				t.Errorf("the activities and exercises the learner may open, and the newest one's topic: %q", got)
			}
		}
	}
}

// Audit A09: an assignment on Fractions was marked 15 out of 20 and released, and the topic still read "not started"
// with nothing to do next.
func TestAMarkedAssignmentStartsItsTopicAndLeadsToANextStep(t *testing.T) {
	l := newLibraryWorld(t)
	assessment := l.scalar(`INSERT INTO assessments_assessment (type, source, max_score, created_at, instructions, is_published, title, builder_config, topic_id, created_by_id)
		VALUES ('assignment', 'teacher', 20, now(), '', true, 'Decimals homework', '{}', $1, $2) RETURNING id`, l.topics[1], l.teacher)
	submission := l.scalar(`INSERT INTO assessments_submission (status, answers_data, assessment_id, student_id, submitted_at) VALUES ('graded', '{}', $1, $2, now()) RETURNING id`, assessment, l.learner)
	t.Cleanup(func() {
		ctx := context.Background()
		_, _ = l.w.Pool.Exec(ctx, `DELETE FROM grading_graderecord WHERE submission_id = $1`, submission)
		_, _ = l.w.Pool.Exec(ctx, `DELETE FROM assessments_submission WHERE id = $1`, submission)
		_, _ = l.w.Pool.Exec(ctx, `DELETE FROM assessments_assessment WHERE id = $1`, assessment)
	})
	next := func() []string {
		code, body := l.w.Call(l.learner, http.MethodGet, "/api/v1/learner/progress/", nil)
		if code != http.StatusOK {
			t.Fatalf("progress = %d %v", code, body)
		}
		out := []string{}
		for _, r := range list(body["recommendations"]) {
			out = append(out, fmt.Sprint(r["topic_name"], " ", r["reason"]))
		}
		return out
	}

	_, page := l.get(l.learner, fmt.Sprintf("class-%d/", l.class))
	if topics := list(page["topics"]); topics[0]["started"] != nil || topics[1]["started"] != true {
		t.Errorf("handed-in work starts its own topic only: %v", topics)
	}
	if got := next(); len(got) != 0 {
		t.Errorf("before it is marked: %v", got)
	}
	l.exec(`INSERT INTO grading_graderecord (score, graded_at, submission_id, rubric_scores, quick_comments) VALUES (15, now(), $1, '{}', '{}')`, submission)
	if got := next(); len(got) != 1 || got[0] != "Decimals marked_below" {
		t.Errorf("after 15 out of 20: %v", got)
	}
	l.exec(`UPDATE grading_graderecord SET score = 18 WHERE submission_id = $1`, submission)
	if got := next(); len(got) != 1 || got[0] != "Fractions move_on" {
		t.Errorf("after 18 out of 20 that topic needs nothing, and the next one not started follows: %v", got)
	}
}
