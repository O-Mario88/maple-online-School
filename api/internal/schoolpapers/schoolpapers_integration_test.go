package schoolpapers_test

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
	"time"

	"github.com/go-chi/chi/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/library"
	"github.com/O-Mario88/maple-online-School/api/internal/media"
	"github.com/O-Mario88/maple-online-School/api/internal/schoolpapers"
	"github.com/O-Mario88/maple-online-School/api/internal/teacherlibrary"
	"github.com/O-Mario88/maple-online-School/api/internal/testkit"
)

const (
	uploads      = "/api/v1/teacher/library/files/"
	learnersList = "/api/v1/learner/school-papers/"
	teachersList = "/api/v1/teacher/past-papers/"
)

var testKey = []byte("school-papers-test-key-0123456789ab")

// papersWorld is an S4 Mathematics class with its teacher and a learner, and the people who must not see its papers.
type papersWorld struct {
	w                                    *testkit.World
	school, teacher, colleague           int64
	class, level, subject                int64
	learner, noMaths, elsewhere, younger int64
}

func (p papersWorld) id(q string, args ...any) int64 {
	p.w.T.Helper()
	var id int64
	if err := p.w.Pool.QueryRow(context.Background(), q, args...).Scan(&id); err != nil {
		p.w.T.Fatalf("fixture: %v", err)
	}
	return id
}

// classOf makes a class of a school, level and subject with one learner in it, and returns both.
func (p papersWorld) classOf(school, teacher, level, subject int64) (class, learner int64) {
	p.w.T.Helper()
	offered := p.id(`INSERT INTO institutions_institutionsubject (is_offered, institution_id, subject_id) VALUES (true, $1, $2)
		ON CONFLICT (institution_id, subject_id) DO UPDATE SET is_offered = true RETURNING id`, school, subject)
	class = p.w.Class(school, teacher)
	p.id(`UPDATE classes_class SET class_level_id = $1, institution_subject_id = $2 WHERE id = $3 RETURNING id`, level, offered, class)
	learner = p.w.Person("student", "student", school)
	p.w.Enrol(class, learner)
	return class, learner
}

func newPapersWorld(t *testing.T) papersWorld {
	t.Helper()
	w := testkit.New(t)
	blobs, links := media.DiskBlobs{Dir: t.TempDir()}, library.FileSigner(testKey)
	r := chi.NewRouter()
	library.NewHandler(library.NewPostgresStore(w.Pool), w.Auth.RequireUser, library.Files{Blobs: blobs, Links: links}).Mount(r)
	teacherlibrary.NewHandler(w.Pool, teacherlibrary.Files{Blobs: blobs, Links: links}, media.NewPhotoLinks(w.Pool, media.NewSigner(testKey, time.Hour)), w.Auth.RequireUser).Mount(r)
	schoolpapers.NewHandler(w.Pool, links, w.Auth.RequireUser).Mount(r)
	w.Router = r

	p := papersWorld{w: w, school: w.School("Papers School")}
	p.teacher, p.colleague = w.Person("teacher", "subject_teacher", p.school), w.Person("teacher", "subject_teacher", p.school)
	level := `SELECT cl.id FROM curriculum_classlevel cl JOIN curriculum_educationlevel e ON e.id = cl.level_id JOIN curriculum_curriculumtrack t ON t.id = e.track_id WHERE t.code = 'UG_CBC' AND cl.name = $1`
	p.level = p.id(level, "S4")
	p.subject = p.id(`INSERT INTO curriculum_subject (name) VALUES ($1) RETURNING id`, fmt.Sprintf("Papers Maths %d", p.teacher))
	history := p.id(`INSERT INTO curriculum_subject (name) VALUES ($1) RETURNING id`, fmt.Sprintf("Papers History %d", p.teacher))
	p.class, p.learner = p.classOf(p.school, p.teacher, p.level, p.subject)
	_, p.noMaths = p.classOf(p.school, p.colleague, p.level, history)
	_, p.younger = p.classOf(p.school, p.colleague, p.id(level, "S1"), p.subject)
	other := w.School("Another Papers School")
	_, p.elsewhere = p.classOf(other, w.Person("teacher", "subject_teacher", other), p.level, p.subject)
	t.Cleanup(func() {
		ctx, subjects := context.Background(), []int64{p.subject, history}
		for _, q := range []string{
			`DELETE FROM resources_contentitem WHERE subject_id = ANY($1)`,
			`UPDATE classes_class SET institution_subject_id = NULL WHERE institution_subject_id IN (SELECT id FROM institutions_institutionsubject WHERE subject_id = ANY($1))`,
			`DELETE FROM institutions_institutionsubject WHERE subject_id = ANY($1)`,
			`DELETE FROM curriculum_subject WHERE id = ANY($1)`,
		} {
			if _, err := w.Pool.Exec(ctx, q, subjects); err != nil {
				t.Errorf("cleanup: %v", err)
			}
		}
	})
	return p
}

// fields is the upload of UCE 2023 Paper 1 for the class.
func (p papersWorld) fields() map[string]string {
	return map[string]string{"title": "UCE Mathematics 2023 Paper 1", "content_type": "mock_exam", "paper_class_id": fmt.Sprint(p.class),
		"paper_kind": "national", "paper_year": "2023", "paper_name": "Paper 1", "paper_minutes": "150", "paper_marks": "100"}
}

func (p papersWorld) upload(user int64, fields map[string]string, name string, data []byte) (int, map[string]any) {
	var body bytes.Buffer
	mw := multipart.NewWriter(&body)
	for k, v := range fields {
		_ = mw.WriteField(k, v)
	}
	part, _ := mw.CreateFormFile("file", name)
	_, _ = part.Write(data)
	_ = mw.Close()
	req := httptest.NewRequest(http.MethodPost, uploads, &body)
	req.Header.Set("Content-Type", mw.FormDataContentType())
	code, raw := p.w.Raw(user, req)
	var out map[string]any
	_ = json.Unmarshal([]byte(raw), &out)
	return code, out
}

func pdf(words string) []byte { return []byte("%PDF-1.4\n" + words + "\n%%EOF") }

func (p papersWorld) list(user int64, path string) []map[string]any {
	p.w.T.Helper()
	code, body := p.w.Call(user, http.MethodGet, path, nil)
	rows, ok := body["results"].([]any)
	if code != http.StatusOK || !ok {
		p.w.T.Fatalf("GET %s = %d %v", path, code, body)
	}
	out := []map[string]any{}
	for _, r := range rows {
		out = append(out, r.(map[string]any))
	}
	return out
}

func (p papersWorld) with(change map[string]string) map[string]string {
	out := p.fields()
	for k, v := range change {
		out[k] = v
	}
	return out
}

func TestAPastPaperATeacherUploadsReachesTheirLearnersPastPapersPage(t *testing.T) {
	p := newPapersWorld(t)
	if code, body := p.upload(p.teacher, p.fields(), "uce-2023.pdf", pdf("Question 1")); code != http.StatusCreated {
		t.Fatalf("upload = %d %v", code, body)
	}

	got := p.list(p.learner, learnersList)
	if len(got) != 1 {
		t.Fatalf("the learner's papers = %v", got)
	}
	for key, want := range map[string]any{"exam": "UCE", "board": "UNEB", "kind": "national", "year": float64(2023), "paper": "Paper 1", "minutes": float64(150),
		"marks": float64(100), "level": "S4", "file": "PDF", "saved": false} {
		if got[0][key] != want {
			t.Errorf("%s = %v, want %v", key, got[0][key], want)
		}
	}
	if got[0]["teacher"] == "" || !strings.HasPrefix(got[0]["subject_name"].(string), "Papers Maths") {
		t.Errorf("the paper reads %v", got[0])
	}

	open := fmt.Sprintf("%s%d/open/", learnersList, testkit.ID(got[0]))
	code, body := p.w.Call(p.learner, http.MethodPost, open, nil)
	if code != http.StatusOK {
		t.Fatalf("open = %d %v", code, body)
	}
	if code, file := p.w.Raw(0, httptest.NewRequest(http.MethodGet, body["url"].(string), nil)); code != http.StatusOK || !strings.Contains(file, "Question 1") {
		t.Errorf("the file = %d %.60s", code, file)
	}

	for who, user := range map[string]int64{"a learner of the school not taking the subject": p.noMaths, "a learner of another class level": p.younger, "a learner of another school": p.elsewhere} {
		if rows := p.list(user, learnersList); len(rows) != 0 {
			t.Errorf("%s is shown %v", who, rows)
		}
		if code, _ := p.w.Call(user, http.MethodPost, open, nil); code != http.StatusNotFound {
			t.Errorf("%s opened it = %d", who, code)
		}
	}
	if code, _ := p.w.Call(p.teacher, http.MethodGet, learnersList, nil); code != http.StatusForbidden {
		t.Errorf("a teacher read the learners' list = %d", code)
	}
}

func TestAPaperNeedsWhatItsPageShowsAndAClassTheTeacherTeaches(t *testing.T) {
	p := newPapersWorld(t)
	for why, change := range map[string]map[string]string{
		"a class that isn't a number": {"paper_class_id": "x"},
		"an unknown kind":             {"paper_kind": "official"},
		"a year to come":              {"paper_year": fmt.Sprint(time.Now().Year() + 2)},
		"no year":                     {"paper_year": ""},
		"no paper name":               {"paper_name": "  "},
		"no time":                     {"paper_minutes": "0"},
		"no marks":                    {"paper_marks": ""},
		"another kind of upload":      {"content_type": "notes"},
	} {
		if code, body := p.upload(p.teacher, p.with(change), "p.pdf", pdf("x")); code != http.StatusBadRequest {
			t.Errorf("%s = %d %v", why, code, body)
		}
	}
	if code, body := p.upload(p.colleague, p.fields(), "p.pdf", pdf("x")); code != http.StatusBadRequest {
		t.Errorf("for a colleague's class = %d %v", code, body)
	}
	if code, body := p.upload(p.teacher, p.fields(), "p.mp4", []byte("\x00\x00\x00\x18ftypmp42\x00\x00\x00\x00mp42isom")); code != http.StatusBadRequest {
		t.Errorf("a video as a paper = %d %v", code, body)
	}
	if n := p.id(`SELECT count(*) FROM resources_contentitem WHERE uploaded_by_id = ANY($1)`, []int64{p.teacher, p.colleague}); n != 0 {
		t.Errorf("%d refused uploads were kept", n)
	}

	if code, body := p.upload(p.teacher, p.fields(), "p.pdf", pdf("x")); code != http.StatusCreated {
		t.Fatalf("upload = %d %v", code, body)
	}
	if code, body := p.upload(p.teacher, p.with(map[string]string{"paper_name": "paper 1"}), "again.pdf", pdf("y")); code != http.StatusConflict {
		t.Errorf("the same paper again = %d %v", code, body)
	}
	if code, body := p.upload(p.teacher, p.with(map[string]string{"paper_kind": "mock"}), "mock.pdf", pdf("z")); code != http.StatusCreated {
		t.Errorf("the school's mock of that year = %d %v", code, body)
	}
}

func TestATeacherTakesAPaperOffThePageAndALearnerSavesOne(t *testing.T) {
	p := newPapersWorld(t)
	_, first := p.upload(p.teacher, p.fields(), "a.pdf", pdf("a"))
	_, second := p.upload(p.teacher, p.with(map[string]string{"paper_name": "Paper 2"}), "b.pdf", pdf("b"))
	mine := p.list(p.teacher, teachersList)
	if len(mine) != 2 || len(p.list(p.colleague, teachersList)) != 0 {
		t.Fatalf("the teacher's papers = %v", mine)
	}

	paper := testkit.ID(p.list(p.learner, learnersList)[0])
	save := fmt.Sprintf("%s%d/saved/", learnersList, paper)
	for range 2 {
		if code, _ := p.w.Call(p.learner, http.MethodPut, save, nil); code != http.StatusNoContent {
			t.Fatalf("save = %d", code)
		}
	}
	if got := p.list(p.learner, learnersList); got[0]["saved"] != true || got[1]["saved"] != false {
		t.Errorf("after saving one: %v", got)
	}
	if code, _ := p.w.Call(p.elsewhere, http.MethodPut, save, nil); code != http.StatusNotFound {
		t.Errorf("a learner it doesn't reach saved it = %d", code)
	}
	if code, _ := p.w.Call(p.learner, http.MethodDelete, save, nil); code != http.StatusNoContent || p.list(p.learner, learnersList)[0]["saved"] != false {
		t.Errorf("unsave = %d", code)
	}

	take := func(item any) string {
		for _, m := range mine {
			if m["item"] == item {
				return fmt.Sprintf("%s%d/", teachersList, testkit.ID(m))
			}
		}
		t.Fatalf("no paper for the file %v in %v", item, mine)
		return ""
	}
	if code, _ := p.w.Call(p.colleague, http.MethodDelete, take(first["id"]), nil); code != http.StatusNotFound {
		t.Errorf("a colleague took it off = %d", code)
	}
	if code, _ := p.w.Call(p.teacher, http.MethodDelete, take(first["id"]), nil); code != http.StatusNoContent || len(p.list(p.learner, learnersList)) != 1 {
		t.Errorf("take off = %d, leaving %v", code, p.list(p.learner, learnersList))
	}
	// The file in the trash takes the other away; back out of it, the paper is back.
	file := uploads + second["id"].(string) + "/"
	if code, _ := p.w.Call(p.teacher, http.MethodDelete, file, nil); code != http.StatusNoContent || len(p.list(p.learner, learnersList)) != 0 {
		t.Errorf("trash = %d, leaving %v", code, p.list(p.learner, learnersList))
	}
	if code, _ := p.w.Call(p.teacher, http.MethodPost, file+"restore/", nil); code != http.StatusNoContent || len(p.list(p.learner, learnersList)) != 1 {
		t.Errorf("restore = %d, leaving %v", code, p.list(p.learner, learnersList))
	}
}
