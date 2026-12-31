package teachapply

import (
	"bytes"
	"context"
	"encoding/json"
	"mime/multipart"
	"net/http"
	"net/http/httptest"
	"strconv"
	"strings"
	"testing"
	"time"

	"github.com/go-chi/chi/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/media"
	"github.com/O-Mario88/maple-online-School/api/internal/testkit"
)

const (
	mine     = "/api/v1/teacher-application/"
	docsURL  = mine + "documents/"
	queueURL = "/api/v1/teacher-applications/"
)

var (
	testKey = []byte("test-key-test-key-test-key-test-key")
	pdf     = []byte("%PDF-1.4\n1 0 obj << /Type /Catalog >> endobj\ntrailer << /Root 1 0 R >>\n%%EOF\n")
	png     = append([]byte("\x89PNG\r\n\x1a\n"), bytes.Repeat([]byte{0}, 32)...)
)

type desk struct {
	w                              *testkit.World
	teacher, other, learner, admin int64
}

func newDesk(t *testing.T) desk {
	w := testkit.New(t)
	r := chi.NewRouter()
	NewHandler(w.Pool, Files{Blobs: media.DiskBlobs{Dir: t.TempDir()}, Links: DocumentSigner(testKey)}, media.NewPhotoLinks(w.Pool, media.NewSigner(testKey, time.Hour)), w.Auth.RequireUser).Mount(r)
	w.Router = r
	d := desk{w: w, teacher: w.Person("teacher", "", 0), other: w.Person("teacher", "", 0), learner: w.Person("student", "", 0), admin: w.Person("admin", "", 0)}
	// A self-registered teacher starts unverified.
	if _, err := w.Pool.Exec(context.Background(), `UPDATE accounts_user SET verified_at = NULL WHERE id = $1`, d.teacher); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		ctx := context.Background()
		_, _ = w.Pool.Exec(ctx, `DELETE FROM profile_photos WHERE user_id = $1`, d.teacher)
		_, _ = w.Pool.Exec(ctx, `DELETE FROM media_files WHERE owner_id = $1`, d.teacher)
	})
	return d
}

func (d desk) givePhoto(t *testing.T) {
	t.Helper()
	_, err := d.w.Pool.Exec(context.Background(), `WITH m AS (
		INSERT INTO media_files (owner_id, content_type, size_bytes, sha256, storage_key) VALUES ($1, 'image/png', 10, 'x', $2)
		RETURNING id) INSERT INTO profile_photos (user_id, media_id) SELECT $1, id FROM m`, d.teacher, "teachapply-test/"+itoa(d.teacher))
	if err != nil {
		t.Fatal(err)
	}
}

func (d desk) upload(user int64, kind, name string, body []byte) (int, map[string]any) {
	var buf bytes.Buffer
	form := multipart.NewWriter(&buf)
	part, _ := form.CreateFormFile("file", name)
	_, _ = part.Write(body)
	_ = form.Close()
	req := httptest.NewRequest(http.MethodPost, docsURL+"?kind="+kind, &buf)
	req.Header.Set("Content-Type", form.FormDataContentType())
	code, raw := d.w.Raw(user, req)
	var out map[string]any
	_ = json.Unmarshal([]byte(raw), &out)
	return code, out
}

func (d desk) open(link string) *httptest.ResponseRecorder {
	rec := httptest.NewRecorder()
	d.w.Router.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, link, nil))
	return rec
}

func answersJSON() map[string]any {
	raw, _ := json.Marshal(complete())
	var m map[string]any
	_ = json.Unmarshal(raw, &m)
	return m
}

func docs(app map[string]any) []map[string]any {
	list, _ := app["documents"].([]any)
	out := make([]map[string]any, 0, len(list))
	for _, x := range list {
		out = append(out, x.(map[string]any))
	}
	return out
}

func TestATeacherKeepsADraftAndItsDocumentsArePrivate(t *testing.T) {
	d := newDesk(t)

	if code, _ := d.w.Call(0, http.MethodGet, mine, nil); code != http.StatusUnauthorized {
		t.Errorf("signed out: %d", code)
	}
	if code, res := d.w.Call(d.learner, http.MethodGet, mine, nil); code != http.StatusForbidden || res["code"] != "not_teacher" {
		t.Errorf("only teacher accounts apply: %d %v", code, res)
	}

	code, app := d.w.Call(d.teacher, http.MethodGet, mine, nil)
	if code != http.StatusOK || app["status"] != "draft" || app["email"] == "" || app["photo_url"] != nil || len(docs(app)) != 0 {
		t.Fatalf("a teacher who hasn't started sees an empty draft with their account's name and email: %d %v", code, app)
	}

	if code, res := d.w.Call(d.teacher, http.MethodPut, mine, map[string]any{"answers": map[string]any{"gender": "robot"}}); code != http.StatusBadRequest {
		t.Errorf("a draft can't hold a choice the form doesn't offer: %d %v", code, res)
	}
	code, app = d.w.Call(d.teacher, http.MethodPut, mine, map[string]any{"answers": map[string]any{"city": " Kampala ", "subjects": []string{"Mathematics"}}})
	if code != http.StatusOK || app["answers"].(map[string]any)["city"] != "Kampala" {
		t.Fatalf("a partial draft is kept, tidied: %d %v", code, app)
	}
	if missing, _ := app["missing"].([]any); len(missing) == 0 {
		t.Errorf("the draft says what is still missing: %v", app)
	}

	if code, _ := d.upload(d.teacher, "passport", "id.pdf", pdf); code != http.StatusBadRequest {
		t.Errorf("an unknown kind of document: %d", code)
	}
	if code, _ := d.upload(d.teacher, "government_id", "notes.txt", []byte("just text")); code != http.StatusUnsupportedMediaType {
		t.Errorf("only PDF, JPG or PNG: %d", code)
	}
	if code, _ := d.upload(d.teacher, "government_id", "big.pdf", append(append([]byte{}, pdf...), bytes.Repeat([]byte(" "), maxDocBytes)...)); code != http.StatusRequestEntityTooLarge {
		t.Errorf("a document over 10 MB: %d", code)
	}
	if code, _ := d.upload(d.learner, "government_id", "id.pdf", pdf); code != http.StatusForbidden {
		t.Errorf("a learner can't upload: %d", code)
	}
	code, doc := d.upload(d.teacher, "government_id", "../National ID.pdf", pdf)
	if code != http.StatusCreated || doc["file_name"] != "National ID.pdf" || doc["kind"] != "government_id" {
		t.Fatalf("upload: %d %v", code, doc)
	}
	link, _ := doc["url"].(string)
	if !strings.HasPrefix(link, docsURL+doc["id"].(string)+"/file/?exp=") {
		t.Fatalf("a signed link comes back: %v", doc)
	}
	rec := d.open(link)
	if rec.Code != http.StatusOK || !bytes.Equal(rec.Body.Bytes(), pdf) {
		t.Fatalf("the signed link opens the document: %d", rec.Code)
	}
	for header, want := range map[string]string{"Content-Type": "application/pdf", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff", "Content-Disposition": "inline"} {
		if !strings.Contains(rec.Header().Get(header), want) {
			t.Errorf("%s: want %q, got %q", header, want, rec.Header().Get(header))
		}
	}
	if rec := d.open(docsURL + doc["id"].(string) + "/file/"); rec.Code != http.StatusForbidden {
		t.Errorf("without its signature the document doesn't open: %d", rec.Code)
	}

	if code, _ := d.w.Call(d.other, http.MethodDelete, docsURL+doc["id"].(string)+"/", nil); code != http.StatusNotFound {
		t.Errorf("another teacher can't remove it: %d", code)
	}
	if _, other := d.w.Call(d.other, http.MethodGet, mine, nil); len(docs(other)) != 0 {
		t.Errorf("another teacher doesn't see it: %v", other)
	}
	code, extra := d.upload(d.teacher, "other", "extra.png", png)
	if code != http.StatusCreated {
		t.Fatalf("a PNG is kept too: %d %v", code, extra)
	}
	if code, _ := d.w.Call(d.teacher, http.MethodDelete, docsURL+extra["id"].(string)+"/", nil); code != http.StatusNoContent {
		t.Errorf("the teacher removes their own: %d", code)
	}
	if rec := d.open(extra["url"].(string)); rec.Code != http.StatusNotFound {
		t.Errorf("a removed document no longer opens, even by a link handed out before: %d", rec.Code)
	}
	_, app = d.w.Call(d.teacher, http.MethodGet, mine, nil)
	if list := docs(app); len(list) != 1 || list[0]["kind"] != "government_id" {
		t.Errorf("the application lists its documents: %v", app["documents"])
	}
}

func TestATeacherSubmitsOnlyACompleteApplicationAndAnAdministratorDecides(t *testing.T) {
	d := newDesk(t)
	if code, res := d.w.Call(d.teacher, http.MethodPut, mine, map[string]any{"answers": answersJSON()}); code != http.StatusOK {
		t.Fatalf("save: %d %v", code, res)
	}
	confirm := map[string]any{"confirm_accurate": true, "accept_terms": true}
	code, res := d.w.Call(d.teacher, http.MethodPost, mine+"submit/", confirm)
	if code != http.StatusBadRequest || !strings.Contains(res["detail"].(string), "government ID") {
		t.Errorf("not ready without documents and a photo: %d %v", code, res)
	}
	d.givePhoto(t)
	for _, kind := range []string{"government_id", "academic"} {
		if code, res := d.upload(d.teacher, kind, kind+".pdf", pdf); code != http.StatusCreated {
			t.Fatalf("upload %s: %d %v", kind, code, res)
		}
	}
	if code, _ := d.w.Call(d.teacher, http.MethodPost, mine+"submit/", map[string]any{"confirm_accurate": true}); code != http.StatusBadRequest {
		t.Errorf("the terms must be accepted: %d", code)
	}
	code, app := d.w.Call(d.teacher, http.MethodPost, mine+"submit/", confirm)
	if code != http.StatusOK || app["status"] != "submitted" || app["submitted_at"] == nil {
		t.Fatalf("submit: %d %v", code, app)
	}
	if code, _ := d.w.Call(d.teacher, http.MethodPut, mine, map[string]any{"answers": answersJSON()}); code != http.StatusConflict {
		t.Errorf("a submitted application can't be changed: %d", code)
	}
	if code, _ := d.upload(d.teacher, "other", "late.pdf", pdf); code != http.StatusConflict {
		t.Errorf("nor have documents added: %d", code)
	}

	if code, _ := d.w.Call(d.teacher, http.MethodGet, queueURL, nil); code != http.StatusForbidden {
		t.Errorf("only administrators see the queue: %d", code)
	}
	code, page := d.w.Call(d.admin, http.MethodGet, queueURL, nil)
	results, _ := page["results"].([]any)
	found := false
	for _, r := range results {
		m := r.(map[string]any)
		if int64(m["user"].(float64)) == d.teacher {
			found = m["status"] == "submitted" && m["subjects"] != nil && m["country"] == "UG"
			levels, _ := m["levels"].([]any)
			kinds, _ := m["documents"].([]any)
			photo, _ := m["photo_url"].(string)
			if len(levels) == 0 || len(kinds) != 2 || kinds[0] != "academic" || kinds[1] != "government_id" || photo == "" {
				t.Errorf("each row carries the levels, the kinds of document uploaded and the photo: %v", m)
			}
		}
	}
	if code != http.StatusOK || !found {
		t.Fatalf("the queue lists the submitted application: %d %v", code, page)
	}
	one := queueURL + itoa(d.teacher) + "/"
	code, full := d.w.Call(d.admin, http.MethodGet, one, nil)
	if code != http.StatusOK || len(docs(full)) != 2 || d.open(docs(full)[0]["url"].(string)).Code != http.StatusOK {
		t.Fatalf("an administrator opens the application and its documents: %d %v", code, full)
	}

	if code, _ := d.w.Call(d.admin, http.MethodPost, one+"decline/", map[string]any{"reason": ""}); code != http.StatusBadRequest {
		t.Errorf("declining needs a reason: %d", code)
	}
	code, declined := d.w.Call(d.admin, http.MethodPost, one+"decline/", map[string]any{"reason": "The ID copy is unreadable."})
	if code != http.StatusOK || declined["status"] != "declined" || d.w.Notes(d.teacher, "teacher_application") != 1 {
		t.Fatalf("decline tells the teacher: %d %v", code, declined)
	}
	_, mineNow := d.w.Call(d.teacher, http.MethodGet, mine, nil)
	if mineNow["decline_reason"] != "The ID copy is unreadable." {
		t.Errorf("the teacher sees why: %v", mineNow)
	}
	if code, app := d.w.Call(d.teacher, http.MethodPut, mine, map[string]any{"answers": answersJSON()}); code != http.StatusOK || app["status"] != "draft" {
		t.Errorf("editing a declined application makes it a draft again: %d %v", code, app)
	}
	if code, _ := d.w.Call(d.admin, http.MethodPost, one+"approve/", nil); code != http.StatusConflict {
		t.Errorf("only a submitted application is decided: %d", code)
	}
	if code, _ := d.w.Call(d.teacher, http.MethodPost, mine+"submit/", confirm); code != http.StatusOK {
		t.Fatalf("resubmit: %d", code)
	}
	// Nobody has opened the ID or the certificate yet (acceptance audit A92).
	if code, out := d.w.Call(d.admin, http.MethodPost, one+"approve/", nil); code != http.StatusConflict || out["code"] != "unchecked" {
		t.Fatalf("approved with papers nobody opened: %d %v", code, out)
	}
	opening := func(who int64, doc map[string]any) (int, map[string]any) {
		return d.w.Call(who, http.MethodPost, one+"documents/"+doc["id"].(string)+"/open/", nil)
	}
	papers := docs(full)
	if code, _ := opening(d.teacher, papers[0]); code != http.StatusForbidden {
		t.Errorf("only an administrator's opening counts: %d", code)
	}
	if code, _ := d.w.Call(d.admin, http.MethodPost, queueURL+itoa(d.other)+"/documents/"+papers[0]["id"].(string)+"/open/", nil); code != http.StatusNotFound {
		t.Errorf("a paper of another application: %d", code)
	}
	if code, out := opening(d.admin, papers[0]); code != http.StatusOK || d.open(out["url"].(string)).Code != http.StatusOK {
		t.Fatalf("an administrator opens a paper: %d %v", code, out)
	}
	if code, out := d.w.Call(d.admin, http.MethodPost, one+"approve/", nil); code != http.StatusConflict || out["code"] != "unchecked" {
		t.Fatalf("approved with one paper still unopened: %d %v", code, out)
	}
	if code, _ := opening(d.admin, papers[1]); code != http.StatusOK {
		t.Fatalf("the second paper: %d", code)
	}
	code, approved := d.w.Call(d.admin, http.MethodPost, one+"approve/", nil)
	if code != http.StatusOK || approved["status"] != "approved" || d.w.Notes(d.teacher, "teacher_application") != 2 {
		t.Fatalf("approve: %d %v", code, approved)
	}
	var verified bool
	if err := d.w.Pool.QueryRow(context.Background(), `SELECT verified_at IS NOT NULL FROM accounts_user WHERE id = $1`, d.teacher).Scan(&verified); err != nil || !verified {
		t.Errorf("approving verifies the teacher's account: %v %v", verified, err)
	}
	if code, _ := d.w.Call(d.admin, http.MethodGet, queueURL+itoa(d.other)+"/", nil); code != http.StatusNotFound {
		t.Errorf("someone who never applied: %d", code)
	}
}

func itoa(id int64) string { return strconv.FormatInt(id, 10) }

func TestSubjectsComeFromTheCurriculaAndAnApprovedApplicationSaysItIsClosed(t *testing.T) {
	d := newDesk(t)
	save := func(subjects ...string) (int, map[string]any) {
		return d.w.Call(d.teacher, http.MethodPut, mine, map[string]any{"answers": map[string]any{"subjects": subjects}})
	}
	if code, res := save("Mathematics", "Wizardry"); code != http.StatusBadRequest || !strings.Contains(res["detail"].(string), "Wizardry") {
		t.Errorf("a word that is no subject: %d %v", code, res)
	}
	if code, res := save("Mathematics", "Core Mathematics"); code != http.StatusOK {
		t.Errorf("subjects of a curriculum: %d %v", code, res)
	}
	exec := func(q string) {
		if _, err := d.w.Pool.Exec(context.Background(), q, d.teacher); err != nil {
			t.Fatal(err)
		}
	}
	// A draft from before the list was kept to still saves.
	exec(`UPDATE teacher_applications SET answers = '{"subjects": ["Wizardry"]}' WHERE user_id = $1`)
	if code, res := save("Mathematics", "Wizardry"); code != http.StatusOK {
		t.Errorf("a subject the draft already held: %d %v", code, res)
	}
	for status, says := range map[string]string{"submitted": "while Maple reviews it", "approved": "Maple has approved your application"} {
		if _, err := d.w.Pool.Exec(context.Background(), `UPDATE teacher_applications SET status = $2, submitted_at = now(),
			decided_at = CASE WHEN $2 = 'approved' THEN now() END WHERE user_id = $1`, d.teacher, status); err != nil {
			t.Fatal(err)
		}
		if code, res := save("Mathematics"); code != http.StatusConflict || !strings.Contains(res["detail"].(string), says) {
			t.Errorf("%s: %d %v", status, code, res)
		}
		if code, res := d.upload(d.teacher, "academic", "degree.pdf", pdf); code != http.StatusConflict || !strings.Contains(res["detail"].(string), says) {
			t.Errorf("%s, a document: %d %v", status, code, res)
		}
	}
}
