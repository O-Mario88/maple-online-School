package teacherlibrary

import (
	"archive/zip"
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"image"
	"image/png"
	"mime/multipart"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/go-chi/chi/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/library"
	"github.com/O-Mario88/maple-online-School/api/internal/media"
	"github.com/O-Mario88/maple-online-School/api/internal/testkit"
)

var testKey = []byte("teacher-library-test-key-0123456789")

type room struct {
	w                                    *testkit.World
	school, teacher, colleague, outsider int64
	student                              int64
}

func newRoom(t *testing.T) room {
	w := testkit.New(t)
	blobs := media.DiskBlobs{Dir: t.TempDir()}
	signer := media.NewSigner(testKey, time.Hour)
	r := chi.NewRouter()
	links := library.FileSigner(testKey)
	library.NewHandler(library.NewPostgresStore(w.Pool), w.Auth.RequireUser, library.Files{Blobs: blobs, Links: links}).Mount(r)
	NewHandler(w.Pool, Files{Blobs: blobs, Links: links}, media.NewPhotoLinks(w.Pool, signer), w.Auth.RequireUser).Mount(r)
	w.Router = r
	rm := room{w: w, school: w.School("Resource Library School")}
	rm.teacher = w.Person("teacher", "subject_teacher", rm.school)
	rm.colleague = w.Person("teacher", "subject_teacher", rm.school)
	rm.student = w.Person("student", "student", rm.school)
	rm.outsider = w.Person("teacher", "subject_teacher", w.School("Another School"))
	t.Cleanup(func() {
		ctx := context.Background()
		people := []int64{rm.teacher, rm.colleague, rm.student, rm.outsider}
		for _, q := range []string{
			`DELETE FROM teacher_library_collections WHERE owner_id = ANY($1)`,
			`DELETE FROM teacher_library_folders WHERE owner_id = ANY($1)`,
			`DELETE FROM teacher_brought_forward WHERE teacher_id = ANY($1)`,
			`DELETE FROM resources_contentitem WHERE uploaded_by_id = ANY($1)`,
		} {
			if _, err := w.Pool.Exec(ctx, q, people); err != nil {
				t.Errorf("cleanup %q: %v", q, err)
			}
		}
	})
	return rm
}

// docx is a small Word file: a zip, as Word files are, named .docx.
func docx(t *testing.T) []byte {
	t.Helper()
	var buf bytes.Buffer
	z := zip.NewWriter(&buf)
	f, err := z.Create("word/document.xml")
	if err != nil {
		t.Fatal(err)
	}
	_, _ = f.Write([]byte("<w:document>Algebra</w:document>"))
	if err := z.Close(); err != nil {
		t.Fatal(err)
	}
	return buf.Bytes()
}

func (rm room) upload(user int64, fields map[string]string, name string, data []byte) (int, map[string]any) {
	var body bytes.Buffer
	mw := multipart.NewWriter(&body)
	for k, v := range fields {
		_ = mw.WriteField(k, v)
	}
	part, _ := mw.CreateFormFile("file", name)
	_, _ = part.Write(data)
	_ = mw.Close()
	req := httptest.NewRequest(http.MethodPost, pathFiles, &body)
	req.Header.Set("Content-Type", mw.FormDataContentType())
	code, raw := rm.w.Raw(user, req)
	var out map[string]any
	_ = json.Unmarshal([]byte(raw), &out)
	return code, out
}

func (rm room) page(t *testing.T, user int64, query string) map[string]any {
	t.Helper()
	code, res := rm.w.Call(user, http.MethodGet, pathLibrary+query, nil)
	if code != http.StatusOK {
		t.Fatalf("library %q: %d %v", query, code, res)
	}
	return res
}

func list(m map[string]any, key string) []map[string]any {
	raw, _ := m[key].([]any)
	out := make([]map[string]any, 0, len(raw))
	for _, r := range raw {
		row, _ := r.(map[string]any)
		out = append(out, row)
	}
	return out
}

func count(m map[string]any, key, id string) float64 {
	for _, row := range list(m, key) {
		if row["id"] == id {
			n, _ := row["count"].(float64)
			return n
		}
	}
	return -1
}

func num(v any) int64 { f, _ := v.(float64); return int64(f) }

func TestOnlyTeachersKeepAResourceLibrary(t *testing.T) {
	rm := newRoom(t)
	if code, _ := rm.w.Call(rm.student, http.MethodGet, pathLibrary, nil); code != http.StatusForbidden {
		t.Errorf("a learner has no Resource Library: %d", code)
	}
	if code, _ := rm.w.Call(0, http.MethodGet, pathLibrary, nil); code != http.StatusUnauthorized {
		t.Errorf("signed out: %d", code)
	}
	empty := rm.page(t, rm.teacher, "")
	if count(empty, "categories", "all") != 0 || count(empty, "sections", "mine") != 0 || len(list(empty, "files")) != 0 {
		t.Errorf("a new teacher's library is empty: %v", empty)
	}
	if s, _ := empty["storage"].(map[string]any); num(s["used_bytes"]) != 0 || num(s["quota_bytes"]) != storageQuota {
		t.Errorf("storage: %v", empty["storage"])
	}
}

func TestATeacherFilesWorksheetsInFoldersAndFindsThemAgain(t *testing.T) {
	rm := newRoom(t)
	code, maths := rm.w.Call(rm.teacher, http.MethodPost, pathFolders, map[string]any{"name": "O-Level Mathematics", "section": "mine"})
	if code != http.StatusCreated {
		t.Fatalf("new folder: %d %v", code, maths)
	}
	mathsID := num(maths["id"])
	code, algebra := rm.w.Call(rm.teacher, http.MethodPost, pathFolders, map[string]any{"name": "Algebra Worksheets", "parent_id": mathsID})
	if code != http.StatusCreated || algebra["section"] != "mine" {
		t.Fatalf("a folder inside a folder: %d %v", code, algebra)
	}
	if code, _ := rm.w.Call(rm.colleague, http.MethodPost, pathFolders, map[string]any{"name": "Mine now", "parent_id": mathsID}); code != http.StatusNotFound {
		t.Errorf("a colleague can't add to someone's own folder: %d", code)
	}
	if code, _ := rm.w.Call(rm.teacher, http.MethodPost, pathFolders, map[string]any{"name": "  ", "section": "mine"}); code != http.StatusBadRequest {
		t.Errorf("a folder needs a name: %d", code)
	}

	word := docx(t)
	fields := map[string]string{"title": "Algebra Worksheet 1", "content_type": "worksheet", "folder_id": fmt.Sprint(mathsID)}
	code, file := rm.upload(rm.teacher, fields, "Algebra Worksheet 1.docx", word)
	if code != http.StatusCreated || file["file_name"] != "Algebra Worksheet 1.docx" || file["category"] != "worksheets" {
		t.Fatalf("upload a Word worksheet: %d %v", code, file)
	}
	fileID, _ := file["id"].(string)
	if code, _ := rm.upload(rm.teacher, fields, "notes.txt", []byte("just some words")); code != http.StatusUnsupportedMediaType {
		t.Errorf("only documents, slides, sheets, PDFs, pictures and videos: %d", code)
	}
	if code, _ := rm.upload(rm.colleague, fields, "Algebra Worksheet 1.docx", word); code != http.StatusNotFound {
		t.Errorf("a colleague can't upload into someone's own folder: %d", code)
	}

	inside := rm.page(t, rm.teacher, fmt.Sprintf("?folder=%d", mathsID))
	crumbs := list(inside, "crumbs")
	if len(crumbs) != 2 || crumbs[0]["label"] != "My Resources" || crumbs[1]["label"] != "O-Level Mathematics" {
		t.Errorf("breadcrumb: %v", crumbs)
	}
	folders, files := list(inside, "folders"), list(inside, "files")
	if len(folders) != 1 || folders[0]["name"] != "Algebra Worksheets" || len(files) != 1 || files[0]["id"] != fileID {
		t.Errorf("the folder holds its folder and file: %v %v", folders, files)
	}
	if s, _ := inside["storage"].(map[string]any); num(s["used_bytes"]) != int64(len(word)) {
		t.Errorf("the file uses storage: %v", inside["storage"])
	}
	if count(inside, "categories", "all") != 1 || count(inside, "categories", "worksheets") != 1 || count(inside, "sections", "mine") != 2 {
		t.Errorf("counts: %v %v", inside["categories"], inside["sections"])
	}

	// The page opens where the teacher last was, on the file they opened last.
	code, opened := rm.w.Call(rm.teacher, http.MethodPost, pathFiles+fileID+"/open/", nil)
	if code != http.StatusOK || !strings.HasPrefix(fmt.Sprint(opened["url"]), "/api/v1/library/items/"+fileID+"/file/?exp=") {
		t.Fatalf("open: %d %v", code, opened)
	}
	served := httptest.NewRecorder()
	rm.w.Router.ServeHTTP(served, httptest.NewRequest(http.MethodGet, fmt.Sprint(opened["url"]), nil))
	if served.Code != http.StatusOK || !bytes.Equal(served.Body.Bytes(), word) {
		t.Errorf("the signed link serves the file: %d", served.Code)
	}
	again := rm.page(t, rm.teacher, "")
	if crumbs := list(again, "crumbs"); len(crumbs) != 2 || crumbs[1]["label"] != "O-Level Mathematics" {
		t.Errorf("the page opens in the last folder: %v", crumbs)
	}
	if sel, _ := again["selected"].(map[string]any); sel["id"] != fileID || sel["type_label"] != "Worksheet" {
		t.Errorf("the file opened last is selected: %v", again["selected"])
	}

	// Favourites, downloads and the trash.
	if code, _ := rm.w.Call(rm.teacher, http.MethodPut, pathFiles+fileID+"/favorite/", nil); code != http.StatusNoContent {
		t.Errorf("favourite: %d", code)
	}
	if count(rm.page(t, rm.teacher, "?section=favorites"), "sections", "favorites") != 1 {
		t.Errorf("one favourite")
	}
	if code, _ := rm.w.Call(rm.teacher, http.MethodPost, pathFiles+fileID+"/download/", nil); code != http.StatusOK {
		t.Errorf("download: %d", code)
	}
	if pop := list(rm.page(t, rm.teacher, ""), "popular"); len(pop) != 1 || pop[0]["id"] != fileID {
		t.Errorf("a downloaded file is popular: %v", pop)
	}
	if code, _ := rm.w.Call(rm.colleague, http.MethodDelete, pathFiles+fileID+"/", nil); code != http.StatusNotFound {
		t.Errorf("only its owner deletes a file: %d", code)
	}
	if code, _ := rm.w.Call(rm.teacher, http.MethodDelete, pathFiles+fileID+"/", nil); code != http.StatusNoContent {
		t.Fatalf("delete: %d", code)
	}
	gone := rm.page(t, rm.teacher, fmt.Sprintf("?folder=%d", mathsID))
	if len(list(gone, "files")) != 0 || num(gone["trash_count"]) != 1 || count(gone, "categories", "all") != 0 {
		t.Errorf("a deleted file goes to the trash: %v", gone)
	}
	if trash := list(rm.page(t, rm.teacher, "?trash=1"), "files"); len(trash) != 1 || trash[0]["id"] != fileID {
		t.Errorf("the trash lists it: %v", trash)
	}
	if code, _ := rm.w.Call(rm.teacher, http.MethodPost, pathFiles+fileID+"/restore/", nil); code != http.StatusNoContent {
		t.Errorf("restore: %d", code)
	}
	if len(list(rm.page(t, rm.teacher, fmt.Sprintf("?folder=%d", mathsID)), "files")) != 1 {
		t.Errorf("a restored file is back in its folder")
	}
}

// A picture file is shown as itself on its card, through the signed link that opens it, never a public address.
func TestAPictureFileShowsItsOwnPicture(t *testing.T) {
	rm := newRoom(t)
	var buf bytes.Buffer
	if err := png.Encode(&buf, image.NewRGBA(image.Rect(0, 0, 8, 6))); err != nil {
		t.Fatal(err)
	}
	for name, data := range map[string][]byte{"market.png": buf.Bytes(), "Algebra.docx": docx(t)} {
		if code, res := rm.upload(rm.teacher, map[string]string{"title": "File " + name}, name, data); code != http.StatusCreated {
			t.Fatalf("upload %s: %d %v", name, code, res)
		}
	}
	files := list(rm.page(t, rm.teacher, "?section=mine"), "files")
	if len(files) != 2 {
		t.Fatalf("files: %v", files)
	}
	for _, f := range files {
		link, _ := f["thumb_url"].(string)
		if f["file_name"] != "market.png" {
			if link != "" {
				t.Errorf("a document has no picture of its own: %q", link)
			}
			continue
		}
		if link == "" {
			t.Fatal("the picture file shows nothing")
		}
		rec := httptest.NewRecorder()
		rm.w.Router.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, link, nil))
		if rec.Code != http.StatusOK || !bytes.Equal(rec.Body.Bytes(), buf.Bytes()) {
			t.Errorf("its own picture: %d, %d bytes", rec.Code, rec.Body.Len())
		}
		rec = httptest.NewRecorder()
		rm.w.Router.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, strings.SplitN(link, "?", 2)[0], nil))
		if rec.Code == http.StatusOK {
			t.Error("the picture opened without its signature")
		}
	}
}

func TestColleaguesSeeOnlyWhatIsSharedWithThem(t *testing.T) {
	rm := newRoom(t)
	code, file := rm.upload(rm.teacher, map[string]string{"title": "Functions Worksheet 3", "content_type": "worksheet"}, "Functions Worksheet 3.docx", docx(t))
	if code != http.StatusCreated {
		t.Fatalf("upload: %d %v", code, file)
	}
	id, _ := file["id"].(string)
	if code, _ := rm.w.Call(rm.colleague, http.MethodPost, pathFiles+id+"/open/", nil); code != http.StatusNotFound {
		t.Errorf("a colleague can't open a file not shared with them: %d", code)
	}

	code, mates := rm.w.Call(rm.teacher, http.MethodGet, pathColleagues, nil)
	people := list(mates, "results")
	if code != http.StatusOK || len(people) != 1 || num(people[0]["id"]) != rm.colleague {
		t.Fatalf("colleagues are the teacher's school's staff: %d %v", code, mates)
	}
	if code, _ := rm.w.Call(rm.teacher, http.MethodPut, pathFiles+id+"/shares/", map[string]any{"user_ids": []int64{rm.outsider}}); code != http.StatusBadRequest {
		t.Errorf("a file is shared with colleagues only: %d", code)
	}
	if code, _ := rm.w.Call(rm.colleague, http.MethodPut, pathFiles+id+"/shares/", map[string]any{"user_ids": []int64{rm.colleague}}); code != http.StatusNotFound {
		t.Errorf("only its owner shares a file: %d", code)
	}
	if code, _ := rm.w.Call(rm.teacher, http.MethodPut, pathFiles+id+"/shares/", map[string]any{"user_ids": []int64{rm.colleague}}); code != http.StatusNoContent {
		t.Fatalf("share: %d", code)
	}
	sel, _ := rm.page(t, rm.teacher, "?file="+id)["selected"].(map[string]any)
	if shared := list(sel, "shared"); len(shared) != 2 || num(shared[0]["id"]) != rm.teacher || num(shared[1]["id"]) != rm.colleague || sel["can_manage"] != true {
		t.Errorf("shared with: its owner, then the colleague: %v", sel)
	}

	theirs := rm.page(t, rm.colleague, "?section=shared")
	if files := list(theirs, "files"); len(files) != 1 || files[0]["id"] != id {
		t.Errorf("the colleague finds it under Shared with Me: %v", theirs)
	}
	if code, _ := rm.w.Call(rm.colleague, http.MethodPost, pathFiles+id+"/download/", nil); code != http.StatusOK {
		t.Errorf("the colleague downloads it: %d", code)
	}
	if sel, _ := rm.page(t, rm.colleague, "?file="+id)["selected"].(map[string]any); sel["can_manage"] != false {
		t.Errorf("a colleague doesn't manage someone's file: %v", sel)
	}
	if count(theirs, "categories", "all") != 0 {
		t.Errorf("a shared file isn't counted in the colleague's own files: %v", theirs["categories"])
	}
}

func TestDepartmentFoldersAndCollectionsAreShared(t *testing.T) {
	rm := newRoom(t)
	code, dept := rm.w.Call(rm.teacher, http.MethodPost, pathFolders, map[string]any{"name": "Mathematics Department", "section": "department", "institution_id": rm.school})
	if code != http.StatusCreated {
		t.Fatalf("department folder: %d %v", code, dept)
	}
	if code, _ := rm.w.Call(rm.outsider, http.MethodPost, pathFolders, map[string]any{"name": "Not my school", "section": "department", "institution_id": rm.school}); code != http.StatusForbidden {
		t.Errorf("only the school's staff keep its department folders: %d", code)
	}
	deptID := fmt.Sprint(num(dept["id"]))
	code, file := rm.upload(rm.colleague, map[string]string{"title": "Schemes of Work", "content_type": "notes", "folder_id": deptID}, "Schemes of Work.pdf", []byte("%PDF-1.4\n%%EOF\n"))
	if code != http.StatusCreated {
		t.Fatalf("a colleague adds to the department folder: %d %v", code, file)
	}
	inside := rm.page(t, rm.teacher, "?folder="+deptID)
	if files := list(inside, "files"); len(files) != 1 || files[0]["id"] != file["id"] {
		t.Errorf("staff see the department's files: %v", inside)
	}
	if code, _ := rm.w.Call(rm.outsider, http.MethodGet, pathLibrary+"?folder="+deptID, nil); code != http.StatusNotFound {
		t.Errorf("another school's teacher doesn't: %d", code)
	}

	code, col := rm.w.Call(rm.teacher, http.MethodPost, pathCollections, map[string]any{"title": "O-Level Exam Prep"})
	if code != http.StatusCreated {
		t.Fatalf("new collection: %d %v", code, col)
	}
	cols := list(rm.page(t, rm.teacher, ""), "collections")
	if len(cols) != 1 || cols[0]["title"] != "O-Level Exam Prep" || num(cols[0]["teachers"]) != 1 || num(cols[0]["resources"]) != 0 {
		t.Errorf("the collection, with its owner as its one teacher: %v", cols)
	}
	colID := fmt.Sprint(num(col["id"]))
	if code, _ := rm.upload(rm.teacher, map[string]string{"title": "Mock 1", "content_type": "mock_exam", "collection_id": colID}, "Mock 1.pdf", []byte("%PDF-1.4\n%%EOF\n")); code != http.StatusCreated {
		t.Errorf("upload into a collection: %d", code)
	}
	if code, _ := rm.upload(rm.colleague, map[string]string{"title": "Mock 2", "content_type": "mock_exam", "collection_id": colID}, "Mock 2.pdf", []byte("%PDF-1.4\n%%EOF\n")); code != http.StatusNotFound {
		t.Errorf("only a collection's members add to it: %d", code)
	}
	inCol := rm.page(t, rm.teacher, "?collection="+colID)
	if crumbs := list(inCol, "crumbs"); len(crumbs) != 2 || crumbs[0]["label"] != "Co-Teaching Collections" || len(list(inCol, "files")) != 1 {
		t.Errorf("a collection's files: %v", inCol)
	}
}

func TestFiguresFromBeforeMapleAreBroughtForward(t *testing.T) {
	rm := newRoom(t)
	ctx := context.Background()
	if _, err := rm.w.Pool.Exec(ctx, `INSERT INTO teacher_brought_forward (teacher_id, measure, period, amount) VALUES
		($1, 'library_storage_bytes', 'all', 3000000000), ($1, 'library_files:worksheets', 'all', 61),
		($1, 'library_files:other', 'all', 24), ($1, 'library_folders:department', 'all', 8)`, rm.teacher); err != nil {
		t.Fatal(err)
	}
	if _, err := rm.w.Pool.Exec(ctx, `INSERT INTO teacher_library_folders (owner_id, section, name, files_brought_forward) VALUES ($1, 'mine', 'Past Papers', 24)`, rm.teacher); err != nil {
		t.Fatal(err)
	}
	p := rm.page(t, rm.teacher, "")
	if s, _ := p["storage"].(map[string]any); num(s["used_bytes"]) != 3000000000 {
		t.Errorf("storage brought forward: %v", p["storage"])
	}
	if count(p, "categories", "worksheets") != 61 || count(p, "categories", "all") != 85 || count(p, "sections", "department") != 8 {
		t.Errorf("counts brought forward: %v %v", p["categories"], p["sections"])
	}
	if folders := list(p, "folders"); len(folders) != 1 || num(folders[0]["files"]) != 24 {
		t.Errorf("a folder's files brought forward: %v", folders)
	}
}

// TestTheChosenSchoolLimitsTheSchoolShelves checks that with the X-Maple-School header a
// two-school teacher sees and adds to only that school's department folders, while their
// own files stay theirs in every workspace.
func TestTheChosenSchoolLimitsTheSchoolShelves(t *testing.T) {
	rm := newRoom(t)
	other := rm.w.School("Second Library School")
	if _, err := rm.w.Pool.Exec(context.Background(), `INSERT INTO institutions_institutionmembership
		(role, status, joined_at, institution_id, user_id) VALUES ('subject_teacher', 'active', now(), $1, $2)`, other, rm.teacher); err != nil {
		t.Fatal(err)
	}
	code, dept := rm.w.Call(rm.teacher, http.MethodPost, pathFolders, map[string]any{"name": "Second School Science", "section": "department", "institution_id": other})
	if code != http.StatusCreated {
		t.Fatalf("department folder at the second school: %d %v", code, dept)
	}
	deptID := fmt.Sprint(num(dept["id"]))
	code, own := rm.w.Call(rm.teacher, http.MethodPost, pathFolders, map[string]any{"name": "My worksheets", "section": "mine"})
	if code != http.StatusCreated {
		t.Fatalf("own folder: %d %v", code, own)
	}
	in := func(v string) map[string]string { return map[string]string{"X-Maple-School": v} }
	first := fmt.Sprint(rm.school)

	if code, _ := rm.w.CallWithHeaders(rm.teacher, http.MethodGet, pathLibrary+"?folder="+deptID, nil, in(first)); code != http.StatusNotFound {
		t.Errorf("the second school's department from the first: %d, want 404", code)
	}
	if code, _ := rm.w.CallWithHeaders(rm.teacher, http.MethodGet, pathLibrary+"?folder="+deptID, nil, in(fmt.Sprint(other))); code != http.StatusOK {
		t.Errorf("the second school's department from itself: %d, want 200", code)
	}
	if code, _ := rm.w.CallWithHeaders(rm.teacher, http.MethodGet, pathLibrary+"?folder="+fmt.Sprint(num(own["id"])), nil, in(first)); code != http.StatusOK {
		t.Errorf("own folder from a school: %d, want 200", code)
	}
	code, page := rm.w.CallWithHeaders(rm.teacher, http.MethodGet, pathLibrary, nil, in(first))
	if schools := list(page, "schools"); code != http.StatusOK || len(schools) != 1 || num(schools[0]["id"]) != rm.school {
		t.Errorf("the first school's library names only it: %d %v", code, page["schools"])
	}
	if code, _ := rm.w.CallWithHeaders(rm.teacher, http.MethodPost, pathFolders, map[string]any{"name": "Wrong school", "section": "department", "institution_id": other}, in(first)); code != http.StatusForbidden {
		t.Errorf("a department folder for the second school from the first: %d, want 403", code)
	}
}
