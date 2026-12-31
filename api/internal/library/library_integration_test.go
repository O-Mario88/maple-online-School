package library

import (
	"context"
	"encoding/json"
	"net/http"
	"slices"
	"strconv"
	"testing"

	"github.com/go-chi/chi/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/learnerwork"
	"github.com/O-Mario88/maple-online-School/api/internal/media"
	"github.com/O-Mario88/maple-online-School/api/internal/testkit"
)

// testKey signs file links in tests.
var testKey = []byte("library-test-key")

func decode(raw string) map[string]any {
	var out map[string]any
	_ = json.Unmarshal([]byte(raw), &out)
	return out
}

const (
	itemsURL    = "/api/v1/library/items/"
	progressURL = "/api/v1/library/progress/"
	continueURL = "/api/v1/library/continue/"
)

type shelf struct {
	w                                         *testkit.World
	school, teacher, colleague, head, student int64
	outsider, admin                           int64
	// s1 and biology place items on the curriculum (6c): S1 takes Biology in the seeded curriculum.
	s1, biology int64
}

func newShelf(t *testing.T) shelf {
	w := testkit.New(t)
	r := chi.NewRouter()
	NewHandler(NewPostgresStore(w.Pool), w.Auth.RequireUser, Files{Blobs: media.DiskBlobs{Dir: t.TempDir()}, Links: FileSigner(testKey)}).Mount(r)
	w.Router = r
	s := shelf{w: w, school: w.School("Library School")}
	s.teacher = w.Person("teacher", "subject_teacher", s.school)
	s.colleague = w.Person("teacher", "subject_teacher", s.school)
	s.head = w.Person("teacher", "headteacher", s.school)
	s.student = w.Person("student", "student", s.school)
	s.outsider = w.Person("teacher", "subject_teacher", w.School("Other School"))
	s.admin = w.Person("admin", "", 0)
	ctx := context.Background()
	if err := w.Pool.QueryRow(ctx, `SELECT cl.id, s.id FROM curriculum_classlevel cl
		JOIN curriculum_educationlevel el ON el.id = cl.level_id JOIN curriculum_curriculumtrack tr ON tr.id = el.track_id
		JOIN curriculum_country c ON c.id = tr.country_id
		JOIN curriculum_subjectcombination sc ON sc.class_level_id = cl.id JOIN curriculum_subject s ON s.id = sc.subject_id
		WHERE c.code = 'UG' AND tr.name = 'NCDC' AND cl.name = 'S1' AND s.code = 'BIO'`).Scan(&s.s1, &s.biology); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		ctx := context.Background()
		people := []int64{s.teacher, s.colleague, s.head, s.student, s.outsider, s.admin}
		items := `(SELECT id FROM resources_contentitem WHERE uploaded_by_id = ANY($1))`
		for _, q := range []string{
			`DELETE FROM resources_contentassignment WHERE student_id = ANY($1) OR content_item_id IN ` + items,
			`DELETE FROM resources_contentengagement WHERE student_id = ANY($1) OR content_item_id IN ` + items,
			`DELETE FROM resources_contentauditlog WHERE content_item_id IN ` + items,
			`DELETE FROM resources_contentvisibilityrule WHERE content_item_id IN ` + items,
			`DELETE FROM resources_contentitem WHERE uploaded_by_id = ANY($1)`,
		} {
			_, _ = w.Pool.Exec(ctx, q, people)
		}
	})
	return s
}

func (s shelf) add(t *testing.T, user int64, body map[string]any) map[string]any {
	t.Helper()
	body = s.placed(body)
	code, res := s.w.Call(user, http.MethodPost, itemsURL, body)
	if code != http.StatusCreated {
		t.Fatalf("add %v: %d %v", body, code, res)
	}
	return res
}

// placed gives an item for a school's library or all of Maple a place on the curriculum when the test gives none:
// S1 Biology under a supplementary topic.
func (s shelf) placed(body map[string]any) map[string]any {
	scope, _ := body["visibility_scope"].(string)
	if _, has := body["class_level"]; has || (scope != Institution && scope != Global) {
		return body
	}
	out := map[string]any{"class_level": s.s1, "subject": s.biology, "supplementary_topic": "Reading around the subject"}
	for k, v := range body {
		out[k] = v
	}
	return out
}

func ids(page map[string]any) []string {
	var out []string
	results, _ := page["results"].([]any)
	for _, r := range results {
		if m, ok := r.(map[string]any); ok {
			out = append(out, m["id"].(string))
		}
	}
	return out
}

func idOf(m map[string]any) string { s, _ := m["id"].(string); return s }

func TestWhoSeesWhichLibraryItem(t *testing.T) {
	s := newShelf(t)
	link := "https://example.org/notes"
	private := idOf(s.add(t, s.teacher, map[string]any{"title": "My draft notes", "content_type": "notes", "external_url": link}))
	school := idOf(s.add(t, s.teacher, map[string]any{"title": "Algebra notes", "content_type": "notes", "external_url": link, "visibility_scope": "institution", "owner_institution": s.school}))
	pending := s.add(t, s.teacher, map[string]any{"title": "Algebra for everyone", "content_type": "video", "external_url": link, "visibility_scope": "global"})
	global := idOf(pending)
	if pending["publication_status"] != "under_review" {
		t.Errorf("a teacher's platform-wide item waits for review: %v", pending)
	}
	official := idOf(s.add(t, s.admin, map[string]any{"title": "Maple past paper 2025", "content_type": "mock_exam", "external_url": link, "visibility_scope": "global"}))

	sees := func(user int64) []string { _, page := s.w.Call(user, http.MethodGet, itemsURL, nil); return ids(page) }
	check := func(name string, user int64, want, hide []string) {
		got := sees(user)
		for _, id := range want {
			if !slices.Contains(got, id) {
				t.Errorf("%s should see %s", name, id)
			}
		}
		for _, id := range hide {
			if slices.Contains(got, id) {
				t.Errorf("%s should not see %s", name, id)
			}
		}
	}
	check("uploader", s.teacher, []string{private, school, global, official}, nil)
	check("student of the school", s.student, []string{school, official}, []string{private, global})
	check("another school", s.outsider, []string{official}, []string{private, school, global})
	check("administrator", s.admin, []string{global, official}, []string{private, school})

	if code, _ := s.w.Call(s.teacher, http.MethodPost, itemsURL+global+"/moderate/", map[string]any{"decision": "approve"}); code != http.StatusForbidden {
		t.Errorf("only administrators moderate: %d", code)
	}
	if code, res := s.w.Call(s.admin, http.MethodPost, itemsURL+global+"/moderate/", map[string]any{"decision": "approve", "checks": allChecks}); code != http.StatusOK || res["publication_status"] != "published" {
		t.Fatalf("approve: %d %v", code, res)
	}
	check("another school after approval", s.outsider, []string{global}, nil)

	_, found := s.w.Call(s.student, http.MethodGet, itemsURL+"?q=algebra", nil)
	if got := ids(found); !slices.Contains(got, school) || slices.Contains(got, official) {
		t.Errorf("search matches titles: %v", got)
	}
	_, papers := s.w.Call(s.student, http.MethodGet, itemsURL+"?content_type=mock_exam", nil)
	if got := ids(papers); len(got) == 0 || !slices.Contains(got, official) || slices.Contains(got, school) {
		t.Errorf("filter by type: %v", got)
	}
}

func TestLibraryWriteRules(t *testing.T) {
	s := newShelf(t)
	refused := []struct {
		name string
		user int64
		body map[string]any
		want int
	}{
		{"a student adding", s.student, map[string]any{"title": "x", "content_type": "notes", "external_url": "https://a.org"}, http.StatusForbidden},
		{"no title", s.teacher, map[string]any{"title": " ", "content_type": "notes", "external_url": "https://a.org"}, http.StatusBadRequest},
		{"unknown type", s.teacher, map[string]any{"title": "x", "content_type": "meme", "external_url": "https://a.org"}, http.StatusBadRequest},
		{"unsafe link", s.teacher, map[string]any{"title": "x", "content_type": "notes", "external_url": "javascript:alert(1)"}, http.StatusBadRequest},
		{"another school's library", s.outsider, map[string]any{"title": "x", "content_type": "notes", "external_url": "https://a.org", "visibility_scope": "institution", "owner_institution": s.school}, http.StatusForbidden},
	}
	for _, r := range refused {
		if code, res := s.w.Call(r.user, http.MethodPost, itemsURL, r.body); code != r.want {
			t.Errorf("%s: want %d, got %d %v", r.name, r.want, code, res)
		}
	}

	id := idOf(s.add(t, s.teacher, map[string]any{"title": "Cells", "content_type": "notes", "external_url": "https://a.org", "visibility_scope": "institution", "owner_institution": s.school}))
	path := itemsURL + id + "/"
	if code, _ := s.w.Call(s.colleague, http.MethodPatch, path, map[string]any{"title": "Mine"}); code != http.StatusForbidden {
		t.Errorf("a colleague editing: %d", code)
	}
	if code, res := s.w.Call(s.teacher, http.MethodPatch, path, map[string]any{"title": "Cells and tissues"}); code != http.StatusOK || res["title"] != "Cells and tissues" {
		t.Errorf("uploader edits: %d %v", code, res)
	}
	if code, _ := s.w.Call(s.colleague, http.MethodDelete, path, nil); code != http.StatusForbidden {
		t.Errorf("a colleague archiving: %d", code)
	}
	if code, _ := s.w.Call(s.head, http.MethodDelete, path, nil); code != http.StatusNoContent {
		t.Errorf("the school's leader archives: %d", code)
	}
	if code, _ := s.w.Call(s.student, http.MethodGet, path, nil); code != http.StatusNotFound {
		t.Errorf("an archived item is gone: %d", code)
	}
}

func TestProgressAndContinue(t *testing.T) {
	s := newShelf(t)
	item := idOf(s.add(t, s.teacher, map[string]any{"title": "Photosynthesis video", "content_type": "video", "external_url": "https://v.org/1", "visibility_scope": "institution", "owner_institution": s.school}))
	hidden := idOf(s.add(t, s.outsider, map[string]any{"title": "Elsewhere", "content_type": "notes", "external_url": "https://v.org/2"}))

	save := func(body map[string]any) (int, map[string]any) {
		return s.w.Call(s.student, http.MethodPost, progressURL, body)
	}
	if code, res := save(map[string]any{"item": item, "completion": 40, "position": 120, "new_visit": true}); code != http.StatusOK || res["status"] != "in_progress" {
		t.Fatalf("first progress: %d %v", code, res)
	}
	code, res := save(map[string]any{"item": item, "completion": 30, "position": 90})
	if code != http.StatusOK || res["completion_percentage"] != "40.00" || res["view_count"] != float64(1) {
		t.Errorf("progress never goes backwards: %d %v", code, res)
	}
	_, cont := s.w.Call(s.student, http.MethodGet, continueURL, nil)
	if results, _ := cont["results"].([]any); len(results) != 1 {
		t.Errorf("continue lists the unfinished item: %v", cont)
	}
	if _, res := save(map[string]any{"item": item, "completion": 96, "position": 600}); res["status"] != "completed" || res["completed_at"] == nil {
		t.Errorf("95%% or more counts as finished: %v", res)
	}
	_, cont = s.w.Call(s.student, http.MethodGet, continueURL, nil)
	if results, _ := cont["results"].([]any); len(results) != 0 {
		t.Errorf("finished items leave the continue list: %v", cont)
	}
	if code, _ := save(map[string]any{"item": hidden, "completion": 10}); code != http.StatusNotFound {
		t.Errorf("progress on an item you can't see: %d", code)
	}
	if code, _ := save(map[string]any{"item": item, "completion": 140}); code != http.StatusBadRequest {
		t.Errorf("completion is a percentage: %d", code)
	}
}

func TestClassReadingLists(t *testing.T) {
	s := newShelf(t)
	class := s.w.Class(s.school, s.teacher)
	classmate := s.w.Person("student", "student", s.school)
	parent := s.w.Person("parent", "", 0)
	s.w.Enrol(class, s.student)
	s.w.Enrol(class, classmate)
	s.w.LinkParent(parent, s.student, "approved")

	item := idOf(s.add(t, s.teacher, map[string]any{"title": "Cell division reading", "content_type": "notes", "external_url": "https://r.org/1"}))
	elsewhere := idOf(s.add(t, s.outsider, map[string]any{"title": "Other school notes", "content_type": "notes", "external_url": "https://r.org/2"}))
	share := itemsURL + item + "/share/"
	due := "2026-11-20T17:00:00+03:00"

	refused := []struct {
		name string
		user int64
		path string
		want int
	}{
		{"a student", s.student, share, http.StatusForbidden},
		{"a colleague who doesn't teach the class", s.colleague, share, http.StatusForbidden},
		{"another school's teacher with their own item", s.outsider, itemsURL + elsewhere + "/share/", http.StatusForbidden},
	}
	for _, r := range refused {
		if code, res := s.w.Call(r.user, http.MethodPost, r.path, map[string]any{"class": class, "due_date": due}); code != r.want {
			t.Errorf("%s: want %d, got %d %v", r.name, r.want, code, res)
		}
	}
	code, res := s.w.Call(s.teacher, http.MethodPost, share, map[string]any{"class": class, "due_date": due, "note": "Read before Friday"})
	if code != http.StatusOK || res["assigned"] != float64(2) {
		t.Fatalf("share: %d %v", code, res)
	}
	// The class and the parents of its learners are told, and sharing it again on the same terms tells nobody.
	s.w.Call(s.teacher, http.MethodPost, share, map[string]any{"class": class, "due_date": due, "note": "Read before Friday"})
	for name, user := range map[string]int64{"the learner": s.student, "a classmate": classmate, "the learner's parent": parent} {
		if n := s.w.Notes(user, "assignment"); n != 1 {
			t.Errorf("%s was told %d times that the class has reading, want once", name, n)
		}
	}
	listed, err := learnerwork.Everything(context.Background(), s.w.Pool, s.student)
	if err != nil || len(listed) != 1 || listed[0].Kind != "reading" || listed[0].DueAt == nil || listed[0].Link != "/learn/library/"+item {
		t.Errorf("required reading is on the learner's list with its day: %+v %v", listed, err)
	}

	if code, _ := s.w.Call(s.student, http.MethodGet, itemsURL+item+"/", nil); code != http.StatusOK {
		t.Errorf("a shared item is visible to the class: %d", code)
	}
	for name, user := range map[string]int64{"student": s.student, "parent": parent} {
		_, page := s.w.Call(user, http.MethodGet, "/api/v1/library/assigned/", nil)
		results, _ := page["results"].([]any)
		if len(results) != 1 || results[0].(map[string]any)["due_date"] == nil {
			t.Errorf("%s sees the assigned reading with its due date: %v", name, page)
		}
	}

	finished := map[string]any{"item": item, "completion": 100, "finished": true}
	if code, res := s.w.Call(s.student, http.MethodPost, progressURL, finished); code != http.StatusConflict || res["code"] != "not_opened" {
		t.Errorf("finishing reading never opened: %d %v", code, res)
	}
	s.w.Call(s.student, http.MethodPost, progressURL, map[string]any{"item": item, "completion": 0, "new_visit": true})
	if code, res := s.w.Call(s.student, http.MethodPost, progressURL, finished); code != http.StatusOK || res["completion_basis"] != "said" {
		t.Errorf("a web page the learner says they finished: %d %v", code, res)
	}
	if left, err := learnerwork.Everything(context.Background(), s.w.Pool, s.student); err != nil || len(left) != 0 {
		t.Errorf("reading that is finished is still to do: %+v %v", left, err)
	}
	_, list := s.w.Call(s.teacher, http.MethodGet, "/api/v1/library/classes/"+itoa(class)+"/reading-list/", nil)
	rows, _ := list["results"].([]any)
	if len(rows) != 1 || rows[0].(map[string]any)["completed"] != float64(1) || rows[0].(map[string]any)["assigned"] != float64(2) || rows[0].(map[string]any)["said"] != float64(1) {
		t.Errorf("the teacher sees 1 of 2 finished, on their word: %v", list)
	}
	if code, _ := s.w.Call(s.student, http.MethodGet, "/api/v1/library/classes/"+itoa(class)+"/reading-list/", nil); code != http.StatusForbidden {
		t.Errorf("class completion is for staff: %d", code)
	}

	if code, _ := s.w.Call(s.teacher, http.MethodDelete, share+itoa(class)+"/", nil); code != http.StatusNoContent {
		t.Fatalf("unshare: %d", code)
	}
	if code, _ := s.w.Call(classmate, http.MethodGet, itemsURL+item+"/", nil); code != http.StatusNotFound {
		t.Errorf("after unsharing the class no longer sees it: %d", code)
	}
	_, page := s.w.Call(classmate, http.MethodGet, "/api/v1/library/assigned/", nil)
	if results, _ := page["results"].([]any); len(results) != 0 {
		t.Errorf("and it leaves their assigned reading: %v", page)
	}
}

func itoa(n int64) string { return strconv.FormatInt(n, 10) }

func TestItemsNameTheirClassLevel(t *testing.T) {
	s := newShelf(t)
	var p6 int64
	if err := s.w.Pool.QueryRow(context.Background(), `SELECT id FROM curriculum_classlevel WHERE name = 'P6' LIMIT 1`).Scan(&p6); err != nil {
		t.Skipf("no P6 class level in this database: %v", err)
	}
	item := s.add(t, s.teacher, map[string]any{"title": "Fractions for P6", "content_type": "notes", "external_url": "https://example.org/f", "class_level": p6})
	if item["class_level_name"] != "P6" {
		t.Errorf("a new item names its class level: %v", item["class_level_name"])
	}
	_, page := s.w.Call(s.teacher, http.MethodGet, itemsURL+"?q=fractions", nil)
	results, _ := page["results"].([]any)
	if len(results) == 0 || results[0].(map[string]any)["class_level_name"] != "P6" {
		t.Errorf("the list names each item's class level: %v", results)
	}
	general := s.add(t, s.teacher, map[string]any{"title": "Study tips", "content_type": "notes", "external_url": "https://example.org/t"})
	if general["class_level_name"] != "" {
		t.Errorf("an item for every level has an empty class level name: %v", general["class_level_name"])
	}
}

const studyNextURL = "/api/v1/library/study-next/"

// weakTopic gives the shelf's learner two marked tests on one topic (30% and 40%) and puts a vetted and an
// unvetted library item on that topic.
func (s shelf) weakTopic(t *testing.T) {
	ctx := context.Background()
	var subject, topic int64
	if err := s.w.Pool.QueryRow(ctx, `INSERT INTO curriculum_subject (name) VALUES ($1) RETURNING id`, "Study Maths "+strconv.FormatInt(s.school, 10)).Scan(&subject); err != nil {
		t.Fatal(err)
	}
	if err := s.w.Pool.QueryRow(ctx, `INSERT INTO curriculum_topic (name, "order", class_level_id, subject_id)
		VALUES ('Fractions', 1, (SELECT id FROM curriculum_classlevel ORDER BY id LIMIT 1), $1) RETURNING id`, subject).Scan(&topic); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		ctx := context.Background()
		_, _ = s.w.Pool.Exec(ctx, `UPDATE assessments_assessment SET topic_id = NULL WHERE topic_id = $1`, topic)
		_, _ = s.w.Pool.Exec(ctx, `DELETE FROM resources_contentitem WHERE topic_id = $1`, topic)
		_, _ = s.w.Pool.Exec(ctx, `DELETE FROM curriculum_topic WHERE id = $1`, topic)
		_, _ = s.w.Pool.Exec(ctx, `DELETE FROM curriculum_subject WHERE id = $1`, subject)
	})
	for _, mark := range []int{30, 40} {
		var test, sub int64
		if err := s.w.Pool.QueryRow(ctx, `INSERT INTO assessments_assessment (type, source, max_score, created_at, instructions, is_published, title, topic_id, created_by_id)
			VALUES ('quiz', 'teacher', 100, now() - interval '5 days', '', true, 'Fractions check', $1, $2) RETURNING id`, topic, s.teacher).Scan(&test); err != nil {
			t.Fatal(err)
		}
		if err := s.w.Pool.QueryRow(ctx, `INSERT INTO assessments_submission (status, submitted_at, answers_data, total_score, assessment_id, student_id)
			VALUES ('graded', now() - interval '5 days', '{}', $1, $2, $3) RETURNING id`, mark, test, s.student).Scan(&sub); err != nil {
			t.Fatal(err)
		}
		if _, err := s.w.Pool.Exec(ctx, `INSERT INTO grading_graderecord (score, teacher_feedback, graded_at, submission_id) VALUES ($1, '', now() - interval '4 days', $2)`, mark, sub); err != nil {
			t.Fatal(err)
		}
	}
	for _, it := range []struct{ title, moderation string }{{"Fractions practice set", "approved"}, {"Unvetted fractions notes", "pending"}} {
		if _, err := s.w.Pool.Exec(ctx, `INSERT INTO resources_contentitem (id, title, description, content_type, owner_type, school_level, visibility_scope,
			publication_status, moderation_status, rejection_reason, external_url, mime_type, vimeo_video_id, vimeo_upload_status, language, version,
			is_featured, created_at, updated_at, uploaded_by_id, topic_id, subject_id, published_at)
			VALUES (gen_random_uuid(), $1, '', 'worksheet', 'platform', 'primary', 'global', 'published', $2, '', '', '', '', 'none', 'en', 1, false,
			        now(), now(), $3, $4, $5, now())`, it.title, it.moderation, s.teacher, topic, subject); err != nil {
			t.Fatal(err)
		}
	}
}

func TestLearnersSeeStudyMaterialForTheirWeakestTopics(t *testing.T) {
	s := newShelf(t)
	code, body := s.w.Call(s.student, http.MethodGet, studyNextURL, nil)
	if code != http.StatusOK || len(body["results"].([]any)) != 0 {
		t.Fatalf("nothing marked yet, nothing suggested: %d %v", code, body)
	}

	s.weakTopic(t)
	code, body = s.w.Call(s.student, http.MethodGet, studyNextURL, nil)
	if code != http.StatusOK {
		t.Fatalf("%d %v", code, body)
	}
	results := body["results"].([]any)
	if len(results) != 1 {
		t.Fatalf("one weak topic: %v", results)
	}
	topic := results[0].(map[string]any)
	items := topic["items"].([]any)
	if topic["topic"] != "Fractions" || len(items) != 1 || items[0].(map[string]any)["title"] != "Fractions practice set" {
		t.Errorf("the vetted item for the weak topic, nothing unvetted: %v", topic)
	}
	for _, key := range []string{"average", "risk", "score", "tier"} {
		if _, shown := topic[key]; shown {
			t.Errorf("a learner is shown what to study, not marks or risk (%s): %v", key, topic)
		}
	}
	if code, _ := s.w.Call(s.teacher, http.MethodGet, studyNextURL, nil); code != http.StatusForbidden {
		t.Errorf("study suggestions are a learner's own: want 403, got %d", code)
	}
}

func TestALearnersProgressOnOneItem(t *testing.T) {
	s := newShelf(t)
	item := idOf(s.add(t, s.teacher, map[string]any{"title": "Our Environment", "content_type": "textbook", "external_url": "https://v.org/env", "visibility_scope": "institution", "owner_institution": s.school}))
	hidden := idOf(s.add(t, s.outsider, map[string]any{"title": "Elsewhere", "content_type": "notes", "external_url": "https://v.org/2"}))
	url := func(id string) string { return itemsURL + id + "/progress/" }

	code, res := s.w.Call(s.student, http.MethodGet, url(item), nil)
	if code != http.StatusOK || res["status"] != "not_started" || res["completion_percentage"] != "0.00" || res["view_count"] != float64(0) || res["last_accessed"] != nil {
		t.Fatalf("an item never opened: %d %v", code, res)
	}
	if code, res := s.w.Call(s.student, http.MethodPost, progressURL, map[string]any{"item": item, "completion": 68, "position": 12, "new_visit": true}); code != http.StatusOK {
		t.Fatalf("save progress: %d %v", code, res)
	}
	code, res = s.w.Call(s.student, http.MethodGet, url(item), nil)
	if code != http.StatusOK || res["status"] != "in_progress" || res["completion_percentage"] != "68.00" || res["last_position"] != float64(12) || res["last_accessed"] == nil || res["is_completed"] != false {
		t.Errorf("the learner's saved progress: %d %v", code, res)
	}
	if code, _ := s.w.Call(s.student, http.MethodGet, url(hidden), nil); code != http.StatusNotFound {
		t.Errorf("progress on an item the learner can't see: %d", code)
	}
	if code, _ := s.w.Call(s.teacher, http.MethodGet, url(item), nil); code != http.StatusForbidden {
		t.Errorf("progress is a learner's: %d", code)
	}
}

func TestItemsCarryTheirCover(t *testing.T) {
	s := newShelf(t)
	plain := idOf(s.add(t, s.teacher, map[string]any{"title": "No cover", "content_type": "notes", "external_url": "https://v.org/a", "visibility_scope": "institution", "owner_institution": s.school}))
	covered := idOf(s.add(t, s.teacher, map[string]any{"title": "With cover", "content_type": "textbook", "external_url": "https://v.org/b", "visibility_scope": "institution", "owner_institution": s.school}))
	if _, err := s.w.Pool.Exec(context.Background(), `UPDATE resources_contentitem SET thumbnail = 'library/our-environment.png' WHERE id = $1`, covered); err != nil {
		t.Fatal(err)
	}
	_, got := s.w.Call(s.student, http.MethodGet, itemsURL+covered+"/", nil)
	if got["cover"] != "/api/v1/site/assets/library/our-environment.png" {
		t.Errorf("an item's cover is served as a site picture: %v", got["cover"])
	}
	_, got = s.w.Call(s.student, http.MethodGet, itemsURL+plain+"/", nil)
	if v, ok := got["cover"]; !ok || v != nil {
		t.Errorf("an item without a cover has a null cover: %v", got)
	}
	_, page := s.w.Call(s.student, http.MethodGet, itemsURL, nil)
	results, _ := page["results"].([]any)
	for _, r := range results {
		if m := r.(map[string]any); m["id"] == covered && m["cover"] != "/api/v1/site/assets/library/our-environment.png" {
			t.Errorf("the list carries the cover too: %v", m)
		}
	}
}
