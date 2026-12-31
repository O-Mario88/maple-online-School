package teacherlibrary

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"mime/multipart"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/go-chi/chi/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/assignmentwork"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/learning"
	"github.com/O-Mario88/maple-online-School/api/internal/library"
)

// workRoom is a Resource Library whose files can be attached to work set for a class of two learners.
type workRoom struct {
	room
	class, second int64
}

func newWorkRoom(t *testing.T) workRoom {
	rm := newRoom(t)
	r := rm.w.Router.(chi.Router)
	learning.NewHandler(learning.NewPostgresStore(rm.w.Pool), identity.NewPostgresStore(rm.w.Pool), rm.w.Auth.RequireUser).Mount(r)
	assignmentwork.NewHandler(rm.w.Pool, rm.w.Auth.RequireUser).WithLibrary(library.FileSigner(testKey)).Mount(r)
	wr := workRoom{room: rm, class: rm.w.Class(rm.school, rm.teacher), second: rm.w.Person("student", "student", rm.school)}
	rm.w.Enrol(wr.class, rm.student)
	rm.w.Enrol(wr.class, wr.second)
	return wr
}

func pdf(words string) []byte { return []byte("%PDF-1.4\n" + words + "\n%%EOF") }

func (rm room) file(t *testing.T, title, name string, data []byte) string {
	t.Helper()
	code, made := rm.upload(rm.teacher, map[string]string{"title": title, "content_type": "worksheet"}, name, data)
	if code != http.StatusCreated {
		t.Fatalf("upload: %d %v", code, made)
	}
	return made["id"].(string)
}

func (rm room) newVersion(user int64, id string, fields map[string]string, name string, data []byte) (int, map[string]any) {
	var body bytes.Buffer
	mw := multipart.NewWriter(&body)
	for k, v := range fields {
		_ = mw.WriteField(k, v)
	}
	part, _ := mw.CreateFormFile("file", name)
	_, _ = part.Write(data)
	_ = mw.Close()
	req := httptest.NewRequest(http.MethodPost, pathFiles+id+"/versions/", &body)
	req.Header.Set("Content-Type", mw.FormDataContentType())
	code, raw := rm.w.Raw(user, req)
	var out map[string]any
	_ = json.Unmarshal([]byte(raw), &out)
	return code, out
}

// work sets an assignment for the class with the file attached.
func (wr workRoom) work(t *testing.T, item string) int64 {
	t.Helper()
	code, made := wr.w.Call(wr.teacher, http.MethodPost, "/api/v1/assessments/assessment/", map[string]any{
		"title": "Percentages", "instructions": "Answer the worksheet.", "max_score": "20", "is_published": true,
		"builder_config": map[string]any{"school_class_ids": []int64{wr.class}, "attachments": []map[string]any{{"name": "Worksheet", "meta": "PDF", "item": item}}},
	})
	if code != http.StatusCreated {
		t.Fatalf("set the work: %d %v", code, made)
	}
	return num(made["id"])
}

// reads is what a learner gets when they open the worksheet from the work, or "" when the work no longer gives it.
func (wr workRoom) reads(t *testing.T, learner, work int64) string {
	t.Helper()
	code, page := wr.w.Call(learner, http.MethodGet, fmt.Sprintf("/api/v1/learner/assignments/%d/work/", work), nil)
	if code != http.StatusOK {
		t.Fatalf("open the work: %d %v", code, page)
	}
	res := list(page, "resources")
	if len(res) == 0 {
		return ""
	}
	return wr.fetch(t, res[0]["href"].(string))
}

func (rm room) fetch(t *testing.T, href string) string {
	t.Helper()
	code, body := rm.w.Raw(0, httptest.NewRequest(http.MethodGet, href, nil))
	if code != http.StatusOK {
		t.Fatalf("fetch the file: %d %s", code, body)
	}
	return body
}

// told is every notice a person has about work.
func (rm room) told(t *testing.T, user int64) string {
	t.Helper()
	var all string
	if err := rm.w.Pool.QueryRow(t.Context(), `SELECT COALESCE(string_agg(title || ' ' || body, E'\n'), '') FROM inbox_notifications
		WHERE user_id = $1 AND kind = 'assignment'`, user).Scan(&all); err != nil {
		t.Fatal(err)
	}
	return all
}

func (wr workRoom) handIn(t *testing.T, learner, work int64) {
	t.Helper()
	if _, err := wr.w.Pool.Exec(t.Context(), `INSERT INTO assessments_submission (status, submitted_at, answers_data, assessment_id, student_id)
		VALUES ('submitted', now(), '{}', $1, $2)`, work, learner); err != nil {
		t.Fatal(err)
	}
}

func TestALearnerWhoHandedInKeepsTheVersionTheyWorkedFrom(t *testing.T) {
	wr := newWorkRoom(t)
	id := wr.file(t, "Percentages worksheet", "good.pdf", pdf("total 40"))
	work := wr.work(t, id)
	wr.handIn(t, wr.student, work)

	code, got := wr.newVersion(wr.teacher, id, map[string]string{"what_changed": "Question 4 had the wrong total.", "open_in_work": "true"}, "good-corrected.pdf", pdf("total 45"))
	if code != http.StatusCreated {
		t.Fatalf("add version 2: %d %v", code, got)
	}
	if first := wr.reads(t, wr.student, work); !strings.Contains(first, "total 40") {
		t.Errorf("the learner who handed in opens %q, want version 1", first)
	}
	if second := wr.reads(t, wr.second, work); !strings.Contains(second, "total 45") {
		t.Errorf("the learner still working opens %q, want version 2", second)
	}
	all := list(got, "versions")
	if len(all) != 2 || num(all[0]["version"]) != 2 || num(all[0]["assignments"]) != 1 || all[0]["newest"] != true ||
		all[0]["what_changed"] != "Question 4 had the wrong total." || num(all[1]["assignments"]) != 0 || all[1]["file_name"] != "good.pdf" {
		t.Errorf("the versions, newest first: %v", all)
	}
	if n := wr.told(t, wr.second); !strings.Contains(n, "new version") {
		t.Errorf("the learner still working is told: %v", n)
	}
	if n := wr.told(t, wr.student); strings.Contains(n, "new version") {
		t.Errorf("the learner who handed in is not: %v", n)
	}
}

func TestWorkKeepsItsVersionUntilTheTeacherMovesIt(t *testing.T) {
	wr := newWorkRoom(t)
	id := wr.file(t, "Percentages worksheet", "good.pdf", pdf("one"))
	work := wr.work(t, id)
	add := func(words, open string) {
		t.Helper()
		if code, got := wr.newVersion(wr.teacher, id, map[string]string{"what_changed": "Corrected.", "open_in_work": open}, "good.pdf", pdf(words)); code != http.StatusCreated {
			t.Fatalf("add %s: %d %v", words, code, got)
		}
	}
	add("two", "false")
	if got := wr.reads(t, wr.student, work); !strings.Contains(got, "one") {
		t.Errorf("work left as it was opens %q, want version 1", got)
	}
	later := wr.work(t, id)
	if got := wr.reads(t, wr.student, later); !strings.Contains(got, "two") {
		t.Errorf("work set after version 2 opens %q, want version 2", got)
	}
	wr.handIn(t, wr.student, work)
	add("three", "true")
	if got := wr.reads(t, wr.student, work); !strings.Contains(got, "one") {
		t.Errorf("handed in from version 1, opens %q", got)
	}
	if got := wr.reads(t, wr.second, work); !strings.Contains(got, "three") {
		t.Errorf("still working, opens %q, want version 3", got)
	}
}

func TestOnlyTheOwnerAddsAVersionAndSaysWhatChanged(t *testing.T) {
	rm := newRoom(t)
	id := rm.file(t, "Percentages worksheet", "good.pdf", pdf("one"))
	said := map[string]string{"what_changed": "Corrected."}
	for name, c := range map[string]struct {
		user   int64
		fields map[string]string
		file   string
		data   []byte
		want   int
		says   string
	}{
		"a colleague":        {rm.colleague, said, "b.pdf", pdf("two"), http.StatusNotFound, ""},
		"a learner":          {rm.student, said, "b.pdf", pdf("two"), http.StatusForbidden, ""},
		"no word on changes": {rm.teacher, nil, "b.pdf", pdf("two"), http.StatusBadRequest, "what changed"},
		"an empty file":      {rm.teacher, said, "b.pdf", nil, http.StatusBadRequest, "empty"},
		"a program":          {rm.teacher, said, "b.exe", []byte("MZ\x90\x00"), http.StatusUnsupportedMediaType, ""},
		"the same file":      {rm.teacher, said, "good.pdf", pdf("one"), http.StatusConflict, "already have"},
	} {
		code, got := rm.newVersion(c.user, id, c.fields, c.file, c.data)
		if code != c.want || !strings.Contains(fmt.Sprint(got["detail"]), c.says) {
			t.Errorf("%s: %d %v, want %d saying %q", name, code, got, c.want, c.says)
		}
	}
	if v := list(rm.page(t, rm.teacher, "?file="+id)["selected"].(map[string]any), "versions"); len(v) != 1 {
		t.Errorf("nothing refused is kept: %v", v)
	}
}

func TestAReviewedSchoolFileIsNotSwappedAfterItsReview(t *testing.T) {
	rm := newRoom(t)
	id := rm.file(t, "Percentages worksheet", "good.pdf", pdf("one"))
	if _, err := rm.w.Pool.Exec(t.Context(), `UPDATE resources_contentitem SET visibility_scope = 'institution', owner_institution_id = $2, moderation_status = 'approved' WHERE id = $1::uuid`, id, rm.school); err != nil {
		t.Fatal(err)
	}
	if code, got := rm.newVersion(rm.teacher, id, map[string]string{"what_changed": "Corrected."}, "b.pdf", pdf("two")); code != http.StatusConflict {
		t.Errorf("swap a reviewed file: %d %v", code, got)
	}
}

func TestAnOldVersionStillOpensForWhoeverSeesTheFile(t *testing.T) {
	rm := newRoom(t)
	id := rm.file(t, "Percentages worksheet", "good.pdf", pdf("one"))
	if code, got := rm.newVersion(rm.teacher, id, map[string]string{"what_changed": "Corrected."}, "b.pdf", pdf("two")); code != http.StatusCreated {
		t.Fatalf("add: %d %v", code, got)
	}
	for v, words := range map[int]string{1: "one", 2: "two"} {
		code, got := rm.w.Call(rm.teacher, http.MethodPost, fmt.Sprintf("%s%s/versions/%d/open/", pathFiles, id, v), nil)
		if code != http.StatusOK || !strings.Contains(rm.fetch(t, got["url"].(string)), words) {
			t.Errorf("open version %d: %d %v", v, code, got)
		}
	}
	path := fmt.Sprintf("%s%s/versions/1/open/", pathFiles, id)
	if code, _ := rm.w.Call(rm.outsider, http.MethodPost, path, nil); code != http.StatusNotFound {
		t.Errorf("another school's teacher: %d", code)
	}
	if code, _ := rm.w.Call(rm.teacher, http.MethodPost, strings.Replace(path, "/1/", "/3/", 1), nil); code != http.StatusNotFound {
		t.Errorf("a version there never was: %d", code)
	}
	// A link to one version opens no other.
	_, got := rm.w.Call(rm.teacher, http.MethodPost, path, nil)
	if code, _ := rm.w.Raw(0, httptest.NewRequest(http.MethodGet, strings.Replace(got["url"].(string), "v=1", "v=2", 1), nil)); code != http.StatusForbidden {
		t.Errorf("a link changed to another version: %d", code)
	}
	if used := num(rm.page(t, rm.teacher, "")["storage"].(map[string]any)["used_bytes"]); used != int64(len(pdf("one"))+len(pdf("two"))) {
		t.Errorf("both versions take storage: %d", used)
	}
}

func TestTakingAFileAwayTellsTheLearnersWhoStillNeedIt(t *testing.T) {
	wr := newWorkRoom(t)
	id := wr.file(t, "Percentages worksheet", "good.pdf", pdf("one"))
	work := wr.work(t, id)
	wr.handIn(t, wr.student, work)
	sel := wr.page(t, wr.teacher, "?file="+id)["selected"].(map[string]any)
	if used, _ := sel["used_in"].(map[string]any); num(used["assignments"]) != 1 {
		t.Fatalf("the page says where the file is used: %v", sel["used_in"])
	}
	if code, _ := wr.w.Call(wr.teacher, http.MethodDelete, pathFiles+id+"/", nil); code != http.StatusNoContent {
		t.Fatalf("trash: %d", code)
	}
	if got := wr.reads(t, wr.second, work); got != "" {
		t.Errorf("a file in the trash still opens: %q", got)
	}
	if n := wr.told(t, wr.second); !strings.Contains(n, "took “Percentages worksheet” out of this work") {
		t.Errorf("the learner still working is told: %s", n)
	}
	if n := wr.told(t, wr.student); strings.Contains(n, "took “") {
		t.Errorf("the learner who handed in is not: %s", n)
	}
	if code, _ := wr.w.Call(wr.teacher, http.MethodPost, pathFiles+id+"/restore/", nil); code != http.StatusNoContent {
		t.Fatal("restore")
	}
	if n := wr.told(t, wr.second); !strings.Contains(n, "put “Percentages worksheet” back") {
		t.Errorf("and told when it is back: %s", n)
	}
}

func TestAnUploadKeepsItsTitleSubjectAndLevel(t *testing.T) {
	wr := newWorkRoom(t)
	var subject, level string
	if _, err := wr.w.Pool.Exec(t.Context(), `WITH n AS (INSERT INTO curriculum_subject (name) VALUES ('Versions Subject ' || $1::bigint) RETURNING id),
		s AS (INSERT INTO institutions_institutionsubject (institution_id, subject_id, is_offered) SELECT $1, id, true FROM n RETURNING id) UPDATE classes_class SET institution_subject_id = s.id FROM s WHERE classes_class.id = $2`, wr.school, wr.class); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		ctx := context.Background() // the test's own has ended
		_, _ = wr.w.Pool.Exec(ctx, `UPDATE classes_class SET institution_subject_id = NULL WHERE id = $1`, wr.class)
		_, _ = wr.w.Pool.Exec(ctx, `UPDATE resources_contentitem SET subject_id = NULL WHERE uploaded_by_id = $1`, wr.teacher)
		_, _ = wr.w.Pool.Exec(ctx, `WITH gone AS (DELETE FROM institutions_institutionsubject WHERE institution_id = $1 RETURNING subject_id) DELETE FROM curriculum_subject WHERE id IN (SELECT subject_id FROM gone)`, wr.school)
	})
	if err := wr.w.Pool.QueryRow(t.Context(), `SELECT s.name, l.name FROM classes_class c JOIN curriculum_classlevel l ON l.id = c.class_level_id
		JOIN institutions_institutionsubject i ON i.id = c.institution_subject_id JOIN curriculum_subject s ON s.id = i.subject_id WHERE c.id = $1`, wr.class).Scan(&subject, &level); err != nil {
		t.Fatal(err)
	}
	first := wr.file(t, "Percentages worksheet", "good.pdf", pdf("one"))
	second := wr.file(t, "Percentages worksheet", "good.pdf", pdf("one"))
	for id, title := range map[string]string{first: "Percentages worksheet", second: "Percentages worksheet (2)"} {
		sel := wr.page(t, wr.teacher, "?file="+id)["selected"].(map[string]any)
		if sel["title"] != title || sel["subject"] != subject || sel["level"] != level {
			t.Errorf("kept as %v, %v, %v; want %s, %s, %s", sel["title"], sel["subject"], sel["level"], title, subject, level)
		}
	}
	if code, got := wr.upload(wr.teacher, map[string]string{"title": "Nothing"}, "empty.pdf", nil); code != http.StatusBadRequest || !strings.Contains(fmt.Sprint(got["detail"]), "empty") {
		t.Errorf("an empty file says so: %d %v", code, got)
	}
}

func TestAClassIsToldWhenItsReadingIsTakenAway(t *testing.T) {
	wr := newWorkRoom(t)
	id := wr.file(t, "Percentages reader", "good.pdf", pdf("one"))
	t.Cleanup(func() {
		ctx := context.Background() // the test's own has ended
		for _, table := range []string{"resources_contentassignment", "resources_contentvisibilityrule", "resources_contentauditlog"} {
			if _, err := wr.w.Pool.Exec(ctx, `DELETE FROM `+table+` WHERE content_item_id = $1::uuid`, id); err != nil {
				t.Errorf("cleanup %s: %v", table, err)
			}
		}
	})
	code, got := wr.w.Call(wr.teacher, http.MethodPost, "/api/v1/library/items/"+id+"/share/", map[string]any{"class": wr.class, "required": true})
	if code != http.StatusOK && code != http.StatusCreated && code != http.StatusNoContent {
		t.Fatalf("set the reading: %d %v", code, got)
	}
	if used, _ := wr.page(t, wr.teacher, "?file="+id)["selected"].(map[string]any)["used_in"].(map[string]any); num(used["classes"]) != 1 {
		t.Errorf("the page says one class reads it: %v", used)
	}
	if code, _ := wr.w.Call(wr.teacher, http.MethodDelete, pathFiles+id+"/", nil); code != http.StatusNoContent {
		t.Fatalf("trash: %d", code)
	}
	if n := wr.told(t, wr.second); !strings.Contains(n, "Reading withdrawn: Percentages reader") {
		t.Errorf("the class is told: %s", n)
	}
}
