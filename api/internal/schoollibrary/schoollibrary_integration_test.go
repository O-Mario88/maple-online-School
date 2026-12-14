package schoollibrary_test

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"mime/multipart"
	"net/http"
	"net/http/httptest"
	"net/url"
	"strings"
	"testing"
	"time"

	"github.com/go-chi/chi/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/library"
	"github.com/O-Mario88/maple-online-School/api/internal/media"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
	"github.com/O-Mario88/maple-online-School/api/internal/schoollibrary"
	"github.com/O-Mario88/maple-online-School/api/internal/teacherlibrary"
	"github.com/O-Mario88/maple-online-School/api/internal/testkit"
)

var testKey = []byte("school-library-test-key-0123456789")

// A PDF as Maple's upload check knows one: by its opening bytes.
const pdf = "%PDF-1.4\n1 0 obj << >> endobj\ntrailer << >>\n%%EOF\n"

type world struct {
	*testkit.World
	school, head, librarian, teacher, colleague, student, outsider, class int64
	plan                                                                  string
}

func exec(t *testing.T, w *testkit.World, query string, args ...any) {
	t.Helper()
	if _, err := w.Pool.Exec(t.Context(), query, args...); err != nil {
		t.Fatal(err)
	}
}

func scalar[T any](t *testing.T, w *testkit.World, query string, args ...any) T {
	t.Helper()
	var v T
	if err := w.Pool.QueryRow(t.Context(), query, args...).Scan(&v); err != nil {
		t.Fatal(err)
	}
	return v
}

// setup gives a school on a plan with 1 GB of storage, its head, librarian, two teachers and a learner in a class,
// and a teacher at another school.
func setup(t *testing.T) world {
	t.Helper()
	w := testkit.New(t)
	blobs := media.DiskBlobs{Dir: t.TempDir()}
	links := library.FileSigner(testKey)
	r := chi.NewRouter()
	w.Auth.Mount(r)
	schoollibrary.NewHandler(w.Pool, schoollibrary.Files{Blobs: blobs, Links: links}, w.Auth.RequireUser).Mount(r)
	teacherlibrary.NewHandler(w.Pool, teacherlibrary.Files{Blobs: blobs, Links: links}, media.NewPhotoLinks(w.Pool, media.NewSigner(testKey, time.Hour)), w.Auth.RequireUser).Mount(r)
	w.Router = r
	s := world{World: w}
	s.school = w.School("Library School")
	s.head = w.Person("teacher", "headteacher", s.school)
	s.librarian = w.Person("teacher", "librarian", s.school)
	s.teacher = w.Person("teacher", "subject_teacher", s.school)
	s.colleague = w.Person("teacher", "subject_teacher", s.school)
	s.student = w.Person("student", "student", s.school)
	s.outsider = w.Person("teacher", "subject_teacher", w.School("Another Library School"))
	s.class = w.Class(s.school, s.teacher)
	w.Enrol(s.class, s.student)
	s.plan = fmt.Sprintf("lib%d", s.school)
	exec(t, w, `INSERT INTO access_plans (id, payer, name, monthly_minor, per_school, position) VALUES ($1, 'school', 'Library Plan', 1000, true, 1)`, s.plan)
	exec(t, w, `INSERT INTO school_plan_versions (plan_id, version, price_term_minor, learners, live_sessions, storage_gb, streaming_gb, effective)
		VALUES ($1, '2026-11', 1000000, 300, 10, 1, 10, '2026-11-01')`, s.plan)
	exec(t, w, `INSERT INTO access_subscriptions (payer, school_id, trial_start, plan_id, plan_version, paid_until, tier, billing, renews_on)
		VALUES ('school', $1, current_date - 30, $2, '2026-11', current_date + 30, 'premium', 'Termly', current_date + 30)`, s.school, s.plan)
	t.Cleanup(func() {
		ctx := context.Background()
		for _, q := range []string{
			`DELETE FROM resources_contentvisibilityrule WHERE content_item_id IN (SELECT id FROM resources_contentitem WHERE owner_institution_id = $1)`,
			`DELETE FROM resources_contentitem WHERE owner_institution_id = $1`,
			`DELETE FROM teacher_library_folders WHERE institution_id = $1`,
			`DELETE FROM access_subscriptions WHERE school_id = $1`,
		} {
			if _, err := w.Pool.Exec(ctx, q, s.school); err != nil {
				t.Errorf("cleanup %q: %v", q, err)
			}
		}
		for _, q := range []string{`DELETE FROM school_plan_versions WHERE plan_id = $1`, `DELETE FROM access_plans WHERE id = $1`} {
			if _, err := w.Pool.Exec(ctx, q, s.plan); err != nil {
				t.Errorf("cleanup %q: %v", q, err)
			}
		}
	})
	return s
}

func (s world) path(rest string) string {
	return fmt.Sprintf("/api/v1/schools/%d/library/%s", s.school, rest)
}

func (s world) page(t *testing.T, who int64, query string) map[string]any {
	t.Helper()
	code, out := s.Call(who, http.MethodGet, s.path(query), nil)
	if code != http.StatusOK {
		t.Fatalf("library page: %d %v", code, out)
	}
	return out
}

// upload sends a file as the page's Upload Resource does.
func (s world) upload(t *testing.T, who int64, fields map[string]string, name, body string) (int, map[string]any) {
	t.Helper()
	var buf bytes.Buffer
	form := multipart.NewWriter(&buf)
	for k, v := range fields {
		if err := form.WriteField(k, v); err != nil {
			t.Fatal(err)
		}
	}
	part, err := form.CreateFormFile("file", name)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := part.Write([]byte(body)); err != nil {
		t.Fatal(err)
	}
	if err := form.Close(); err != nil {
		t.Fatal(err)
	}
	req := httptest.NewRequest(http.MethodPost, s.path("items/"), &buf)
	req.Header.Set("Content-Type", form.FormDataContentType())
	code, raw := s.Raw(who, req)
	var out map[string]any
	_ = json.Unmarshal([]byte(raw), &out)
	return code, out
}

func (s world) added(t *testing.T, who int64, title, kind string) string {
	t.Helper()
	code, out := s.upload(t, who, map[string]string{"title": title, "kind": kind}, "paper.pdf", pdf)
	if code != http.StatusCreated {
		t.Fatalf("upload %s: %d %v", title, code, out)
	}
	return out["id"].(string)
}

func (s world) share(t *testing.T, item string, body map[string]any) map[string]any {
	t.Helper()
	code, out := s.Call(s.head, http.MethodPut, s.path("items/"+item+"/shares/"), body)
	if code != http.StatusOK {
		t.Fatalf("share %v: %d %v", body, code, out)
	}
	return out
}

func counts(page map[string]any) map[string]any { return page["counts"].(map[string]any) }

func resources(page map[string]any) []any { return page["resources"].([]any) }

func TestOnlyTheSchoolsLeadersAndLibrarianKeepItsLibrary(t *testing.T) {
	s := setup(t)
	for _, who := range []int64{s.head, s.librarian} {
		page := s.page(t, who, "")
		if !strings.HasPrefix(page["school"].(map[string]any)["name"].(string), "Library School") || len(resources(page)) != 0 || counts(page)["total"] != 0.0 {
			t.Fatalf("an empty library: %v", page)
		}
	}
	for _, who := range []int64{s.teacher, s.student, s.outsider} {
		if code, _ := s.Call(who, http.MethodGet, s.path(""), nil); code != http.StatusForbidden {
			t.Errorf("person %d sees the school library: %d", who, code)
		}
		if code, _ := s.upload(t, who, map[string]string{"title": "Notes", "kind": "textbook"}, "a.pdf", pdf); code != http.StatusForbidden {
			t.Errorf("person %d adds to the school library: %d", who, code)
		}
	}
}

func TestAnUploadIsCountedByKindAndShownNewestFirst(t *testing.T) {
	s := setup(t)
	code, folder := s.Call(s.head, http.MethodPost, s.path("folders/"), map[string]any{"name": "Past Papers", "tone": "red"})
	if code != http.StatusCreated {
		t.Fatalf("new folder: %d %v", code, folder)
	}
	if code, out := s.Call(s.head, http.MethodPost, s.path("folders/"), map[string]any{"name": " past papers "}); code != http.StatusBadRequest {
		t.Errorf("a second folder of the same name: %d %v", code, out)
	}
	code, out := s.upload(t, s.librarian, map[string]string{
		"title": "P7 English Past Paper 2024", "kind": "past_paper", "level": "primary", "folder_id": fmt.Sprint(folder["id"]),
	}, "p7-english.pdf", pdf)
	if code != http.StatusCreated {
		t.Fatalf("upload: %d %v", code, out)
	}
	time.Sleep(10 * time.Millisecond)
	s.added(t, s.head, "Primary 5 Mathematics Learner’s Book", "textbook")

	page := s.page(t, s.head, "")
	c := counts(page)
	if c["total"] != 2.0 || c["past_paper"] != 1.0 || c["textbook"] != 1.0 || c["lesson_plan"] != 0.0 || c["uploads"] != 1.0 {
		t.Errorf("counts: %v", c)
	}
	list := resources(page)
	first := list[0].(map[string]any)
	if first["title"] != "Primary 5 Mathematics Learner’s Book" || first["format"] != "PDF" || first["kind"] != "textbook" {
		t.Errorf("newest first: %v", list)
	}
	second := list[1].(map[string]any)
	if second["folder_id"] != folder["id"] || second["level"] != "primary" || second["size_bytes"] != float64(len(pdf)) {
		t.Errorf("the past paper: %v", second)
	}
	folders := page["folders"].([]any)
	if len(folders) != 1 || folders[0].(map[string]any)["name"] != "Past Papers" || folders[0].(map[string]any)["tone"] != "red" {
		t.Errorf("folders: %v", folders)
	}
	storage := page["storage"].(map[string]any)
	if storage["used_bytes"].(float64) < float64(2*len(pdf)) || storage["allowance_gb"] != 1.0 {
		t.Errorf("storage: %v", storage)
	}
	if only := resources(s.page(t, s.head, "?kind=past_paper")); len(only) != 1 {
		t.Errorf("only past papers: %v", only)
	}
	if found := resources(s.page(t, s.head, "?q=english")); len(found) != 1 {
		t.Errorf("searching for English: %v", found)
	}
	if inFolder := resources(s.page(t, s.head, fmt.Sprintf("?folder=%v", folder["id"]))); len(inFolder) != 1 {
		t.Errorf("opening the Past Papers folder: %v", inFolder)
	}
	if az := resources(s.page(t, s.head, "?sort=az")); az[0].(map[string]any)["title"] != "P7 English Past Paper 2024" {
		t.Errorf("A to Z: %v", az)
	}
}

func TestAnUploadMapleCantKeepIsRefusedWithTheReason(t *testing.T) {
	s := setup(t)
	cases := []struct {
		name           string
		fields         map[string]string
		file, body     string
		code           int
		detailContains string
	}{
		{"no title", map[string]string{"kind": "textbook"}, "a.pdf", pdf, http.StatusBadRequest, "title"},
		{"an unknown kind", map[string]string{"title": "A", "kind": "novel"}, "a.pdf", pdf, http.StatusBadRequest, "kind"},
		{"a text file", map[string]string{"title": "A", "kind": "textbook"}, "a.txt", "just words", http.StatusUnsupportedMediaType, "PDF"},
		{"another school's folder", map[string]string{"title": "A", "kind": "textbook", "folder_id": "999999999"}, "a.pdf", pdf, http.StatusBadRequest, "folder"},
	}
	for _, c := range cases {
		code, out := s.upload(t, s.head, c.fields, c.file, c.body)
		detail, _ := out["detail"].(string)
		if code != c.code || !bytes.Contains([]byte(detail), []byte(c.detailContains)) {
			t.Errorf("%s: %d %v", c.name, code, out)
		}
	}
	exec(t, s.World, `UPDATE school_plan_versions SET storage_gb = 0 WHERE plan_id = $1`, s.plan)
	if code, out := s.upload(t, s.head, map[string]string{"title": "A", "kind": "textbook"}, "a.pdf", pdf); code != http.StatusRequestEntityTooLarge {
		t.Errorf("a full library: %d %v", code, out)
	}
}

func TestSharingReachesTeachersAndClassesAndCanBeTakenBack(t *testing.T) {
	s := setup(t)
	item := s.added(t, s.head, "CRE Lesson Plans Primary 4 – 7", "lesson_plan")
	teacherDownload := func(who int64) int {
		code, _ := s.Call(who, http.MethodPost, "/api/v1/teacher/library/files/"+item+"/download/", nil)
		return code
	}
	if code := teacherDownload(s.teacher); code != http.StatusNotFound {
		t.Fatalf("a teacher opens an unshared school resource: %d", code)
	}

	s.share(t, item, map[string]any{"audience": "all_teachers", "on": true})
	if code := teacherDownload(s.teacher); code != http.StatusOK {
		t.Errorf("shared with all teachers: %d", code)
	}
	if code := teacherDownload(s.outsider); code != http.StatusNotFound {
		t.Errorf("another school's teacher: %d", code)
	}
	s.share(t, item, map[string]any{"audience": "all_teachers", "on": false})
	if code := teacherDownload(s.teacher); code != http.StatusNotFound {
		t.Errorf("unshared from all teachers: %d", code)
	}

	out := s.share(t, item, map[string]any{"audience": "teachers", "targets": []int64{s.colleague}})
	if teachers := out["shares"].(map[string]any)["teachers"].([]any); len(teachers) != 1 || teachers[0] != float64(s.colleague) {
		t.Errorf("shares after choosing a teacher: %v", out)
	}
	if teacherDownload(s.colleague) != http.StatusOK || teacherDownload(s.teacher) != http.StatusNotFound {
		t.Errorf("only the chosen teacher opens it")
	}
	if code, body := s.Call(s.head, http.MethodPut, s.path("items/"+item+"/shares/"), map[string]any{"audience": "teachers", "targets": []int64{s.outsider}}); code != http.StatusBadRequest {
		t.Errorf("sharing with another school's teacher: %d %v", code, body)
	}

	s.share(t, item, map[string]any{"audience": "classes", "targets": []int64{s.class}})
	if n := scalar[int64](t, s.World, `SELECT count(*) FROM resources_contentvisibilityrule WHERE content_item_id = $1::uuid AND target_class_id = $2`, item, s.class); n != 1 {
		t.Errorf("the class's learners see it: %d rules", n)
	}
	if scope := scalar[string](t, s.World, `SELECT visibility_scope FROM resources_contentitem WHERE id = $1::uuid`, item); scope != "class" {
		t.Errorf("visibility after sharing with a class: %s", scope)
	}
	s.share(t, item, map[string]any{"audience": "classes", "targets": []int64{}})
	if n := scalar[int64](t, s.World, `SELECT count(*) FROM resources_contentvisibilityrule WHERE content_item_id = $1::uuid`, item); n != 0 {
		t.Errorf("rules left after unsharing the class: %d", n)
	}
	if scope := scalar[string](t, s.World, `SELECT visibility_scope FROM resources_contentitem WHERE id = $1::uuid`, item); scope != "private" {
		t.Errorf("visibility after unsharing: %s", scope)
	}

	dept := scalar[int64](t, s.World, `INSERT INTO teacher_library_folders (owner_id, section, institution_id, name) VALUES ($1, 'department', $2, 'Sciences') RETURNING id`, s.head, s.school)
	s.share(t, item, map[string]any{"audience": "department", "targets": []int64{dept}})
	if teacherDownload(s.teacher) != http.StatusOK {
		t.Errorf("a department share reaches the school's teachers")
	}
	page := s.page(t, s.head, "")
	if c := counts(page); c["department"] != 1.0 || c["shared_with_teachers"] != 1.0 {
		t.Errorf("counts after sharing: %v", c)
	}
	options := page["share_options"].(map[string]any)
	if len(options["departments"].([]any)) != 1 || len(options["classes"].([]any)) != 1 || len(options["teachers"].([]any)) < 2 {
		t.Errorf("share options: %v", options)
	}
}

func TestAResourceIsDownloadedRenamedMovedAndTrashed(t *testing.T) {
	s := setup(t)
	item := s.added(t, s.head, "Primary School Schemes of Work", "scheme_of_work")
	code, out := s.Call(s.librarian, http.MethodPost, s.path("items/"+item+"/download/"), nil)
	if code != http.StatusOK || out["url"] == nil {
		t.Fatalf("download: %d %v", code, out)
	}
	if code, _ := s.Call(s.outsider, http.MethodPost, s.path("items/"+item+"/download/"), nil); code != http.StatusForbidden {
		t.Errorf("another school downloads: %d", code)
	}
	_, folder := s.Call(s.head, http.MethodPost, s.path("folders/"), map[string]any{"name": "Schemes of Work", "tone": "red"})
	code, out = s.Call(s.head, http.MethodPatch, s.path("items/"+item+"/"), map[string]any{"title": "Schemes of Work P4–P7", "folder_id": folder["id"]})
	if code != http.StatusOK || out["title"] != "Schemes of Work P4–P7" || out["folder_id"] != folder["id"] {
		t.Fatalf("rename and move: %d %v", code, out)
	}
	if code, _ := s.Call(s.head, http.MethodPatch, s.path("items/"+item+"/"), map[string]any{"title": "  "}); code != http.StatusBadRequest {
		t.Errorf("an empty title: %d", code)
	}
	if res := resources(s.page(t, s.head, "?sort=used")); res[0].(map[string]any)["downloads"] != 1.0 {
		t.Errorf("most used: %v", res)
	}
	if code, _ := s.Call(s.head, http.MethodDelete, s.path("items/"+item+"/"), nil); code != http.StatusNoContent {
		t.Fatalf("trash: %d", code)
	}
	if page := s.page(t, s.head, ""); len(resources(page)) != 0 || counts(page)["total"] != 0.0 {
		t.Errorf("a trashed resource stays: %v", page)
	}
}

func TestFiguresBroughtForwardAddToTheRecords(t *testing.T) {
	s := setup(t)
	s.added(t, s.head, "LS Science Textbook Form 1", "textbook")
	exec(t, s.World, `INSERT INTO school_library_brought_forward (institution_id, measure, user_id, amount)
		VALUES ($1, 'total', 0, 1841), ($1, 'textbook', 0, 431), ($1, 'uploads', $2, 66), ($1, 'multimedia', 0, 89)`, s.school, s.head)
	c := counts(s.page(t, s.head, ""))
	if c["total"] != 1842.0 || c["textbook"] != 432.0 || c["uploads"] != 67.0 || c["multimedia"] != 89.0 || c["matching"] != nil {
		t.Errorf("counts: %v", c)
	}
	if c := counts(s.page(t, s.librarian, "")); c["uploads"] != 0.0 {
		t.Errorf("the librarian's uploads: %v", c)
	}
}

func TestTheSchoolsFilesStayOutOfTheUploadersOwnResourceLibrary(t *testing.T) {
	s := setup(t)
	item := s.added(t, s.librarian, "S4 Physics Revision Notes", "textbook")
	files := func(who int64, query string) []any {
		t.Helper()
		code, out := s.Call(who, http.MethodGet, "/api/v1/teacher/library/"+query, nil)
		if code != http.StatusOK {
			t.Fatalf("teacher library %s: %d %v", query, code, out)
		}
		return out["files"].([]any)
	}
	if mine := files(s.librarian, "?section=mine"); len(mine) != 0 {
		t.Errorf("the school's file in the librarian's own resources: %v", mine)
	}
	if code, _ := s.Call(s.librarian, http.MethodDelete, "/api/v1/teacher/library/files/"+item+"/", nil); code != http.StatusNotFound {
		t.Errorf("the librarian trashes the school's file from their Resource Library: %d", code)
	}
	if shared := files(s.teacher, "?section=shared"); len(shared) != 0 {
		t.Fatalf("shared before sharing: %v", shared)
	}
	s.share(t, item, map[string]any{"audience": "all_teachers", "on": true})
	if shared := files(s.teacher, "?section=shared"); len(shared) != 1 {
		t.Errorf("shared with every teacher, in Shared with Me: %v", shared)
	}
}

// maplePublic adds an item to Maple's public library, as Maple's team publishes one.
func maplePublic(t *testing.T, s world, title, contentType string) string {
	t.Helper()
	uid, err := dbgen.New(s.Pool).CreateLibraryItem(t.Context(), dbgen.CreateLibraryItemParams{
		Title: title, ContentType: contentType, OwnerType: "platform", VisibilityScope: "global", PublicationStatus: "published",
		ModerationStatus: "approved", ExternalUrl: "https://example.org/fractions", Language: "en", UploadedByID: s.head,
	})
	if err != nil {
		t.Fatal(err)
	}
	b := uid.Bytes
	id := fmt.Sprintf("%x-%x-%x-%x-%x", b[0:4], b[4:6], b[6:8], b[8:10], b[10:16])
	t.Cleanup(func() {
		ctx := context.Background()
		for _, q := range []string{
			`DELETE FROM resources_contentassignment WHERE content_item_id = $1::uuid`,
			`DELETE FROM resources_contentitem WHERE id = $1::uuid`,
		} {
			if _, err := s.Pool.Exec(ctx, q, id); err != nil {
				t.Errorf("cleanup %q: %v", q, err)
			}
		}
	})
	return id
}

func TestASchoolRecommendsMaplesPublicResourcesToAClass(t *testing.T) {
	s := setup(t)
	title := fmt.Sprintf("Fractions Made Simple %d", s.school)
	item := maplePublic(t, s, title, "video")
	public := func(who int64) (int, map[string]any) {
		t.Helper()
		return s.Call(who, http.MethodGet, s.path("public/?q="+url.QueryEscape(title)), nil)
	}
	if code, _ := public(s.teacher); code != http.StatusForbidden {
		t.Errorf("a teacher opens the school's Maple Public Library tab: %d", code)
	}
	code, out := public(s.librarian)
	if code != http.StatusOK {
		t.Fatalf("public library: %d %v", code, out)
	}
	list := out["resources"].([]any)
	if len(list) != 1 || out["matching"].(float64) != 1 {
		t.Fatalf("searching the public library: %v", out)
	}
	r := list[0].(map[string]any)
	if r["id"] != item || r["kind"] != "video" || len(r["recommended_to"].([]any)) != 0 {
		t.Errorf("a public resource: %v", r)
	}
	if classes := out["classes"].([]any); len(classes) != 1 {
		t.Errorf("classes to recommend to: %v", classes)
	}

	recommend := func(who int64, classes []int64) (int, map[string]any) {
		t.Helper()
		return s.Call(who, http.MethodPut, s.path("public/"+item+"/recommendations/"), map[string]any{"classes": classes})
	}
	if code, _ := recommend(s.teacher, []int64{s.class}); code != http.StatusForbidden {
		t.Errorf("a teacher recommends for the school: %d", code)
	}
	other := s.Class(s.School("Recommending Elsewhere"), s.outsider)
	if code, _ := recommend(s.head, []int64{other}); code != http.StatusBadRequest {
		t.Errorf("recommending to another school's class: %d", code)
	}
	code, out = recommend(s.head, []int64{s.class})
	if code != http.StatusOK || len(out["recommended_to"].([]any)) != 1 {
		t.Fatalf("recommend: %d %v", code, out)
	}
	assigned := func() (bool, string) {
		t.Helper()
		var active bool
		var note string
		if err := s.Pool.QueryRow(t.Context(), `SELECT is_active, note FROM resources_contentassignment
			WHERE content_item_id = $1::uuid AND student_id = $2 AND assigned_by_type = 'institution'`, item, s.student).Scan(&active, &note); err != nil {
			t.Fatal(err)
		}
		return active, note
	}
	if active, note := assigned(); !active || note != "Recommended by your school" {
		t.Errorf("the class's learner gets the recommendation: %v %q", active, note)
	}
	if code, out = recommend(s.head, []int64{}); code != http.StatusOK || len(out["recommended_to"].([]any)) != 0 {
		t.Fatalf("taking the recommendation back: %d %v", code, out)
	}
	if active, _ := assigned(); active {
		t.Error("the recommendation stays in the learner's library after it is taken back")
	}

	own := s.added(t, s.librarian, "Our own notes", "textbook")
	if code, _ := s.Call(s.head, http.MethodPut, s.path("public/"+own+"/recommendations/"), map[string]any{"classes": []int64{s.class}}); code != http.StatusNotFound {
		t.Errorf("recommending a school file as a public resource: %d", code)
	}
}
