package schoolapproval

// Maple Command's School approvals (Edwin's mockup 19): Maple alone verifies a year's results and a school's public
// profile, each on what the school sent, and a school hears what to put right.

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"strings"
	"testing"

	"github.com/go-chi/chi/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/media"
	"github.com/O-Mario88/maple-online-School/api/internal/testkit"
)

const (
	base  = "/api/v1/command/school-approvals/"
	about = "A day and boarding school by the lake, known for the sciences, sport and looking after its learners."
)

type world struct {
	*testkit.World
	blobs                    media.Blobs
	admin, registrar, school int64
	number                   string
}

func setup(t *testing.T) world {
	t.Helper()
	w := testkit.New(t)
	s := world{World: w, blobs: media.DiskBlobs{Dir: t.TempDir()}}
	r := chi.NewRouter()
	w.Auth.Mount(r)
	NewHandler(w.Pool, s.blobs, media.NewPhotoLinks(w.Pool, media.NewSigner([]byte("test"), 1<<40)), w.Auth.RequireUser).Mount(r)
	w.Router = r
	s.school = w.School("Lakeside High")
	s.admin, s.registrar = w.Person("admin", "", 0), w.Person("teacher", "registrar", s.school)
	s.number = fmt.Sprintf("U%d", s.school)
	t.Cleanup(func() {
		ctx := context.Background()
		for _, q := range []string{
			`DELETE FROM network_result_submissions WHERE school_id = $1`,
			`DELETE FROM network_profiles WHERE school_id = $1`} {
			if _, err := w.Pool.Exec(ctx, q, s.school); err != nil {
				t.Errorf("clean up: %v", err)
			}
		}
		_, _ = w.Pool.Exec(ctx, `DELETE FROM site_assets WHERE key IN (SELECT 'school-media/'||id FROM media_files WHERE owner_id = $1)`, s.registrar)
		_, _ = w.Pool.Exec(ctx, `DELETE FROM media_files WHERE owner_id = $1`, s.registrar)
	})
	s.exec(t, `INSERT INTO network_profiles (school_id, slug, town, district, country, levels, stay, mode, blurb, tagline, cover, learners, teachers, sports, clubs, contact_phone, contact_email)
		VALUES ($1, 'lakeside-'||$1::bigint, 'Entebbe', 'Wakiso', 'Uganda', '{O-Level}', 'Day', 'Physical', $2, 'By the lake', 'network/cover.jpg', 400, 30, '{Football}', '{Debate}', '+256700000001', 'exams@lakeside.example')`, s.school, about)
	s.exec(t, `INSERT INTO network_projects (school_id, title, area, class_label, position, published_at) VALUES ($1, 'Solar pump', 'Physics', 'Senior 4', 1, now())`, s.school)
	return s
}

func (s world) exec(t *testing.T, sql string, args ...any) {
	t.Helper()
	if _, err := s.Pool.Exec(t.Context(), sql, args...); err != nil {
		t.Fatalf("%.60s: %v", sql, err)
	}
}

func (s world) number1(t *testing.T, sql string, args ...any) int64 {
	t.Helper()
	var n int64
	if err := s.Pool.QueryRow(t.Context(), sql, args...).Scan(&n); err != nil {
		t.Fatalf("%.60s: %v", sql, err)
	}
	return n
}

func (s world) file(t *testing.T, kind string, data []byte) string {
	t.Helper()
	var id, key string
	if err := s.Pool.QueryRow(t.Context(), `INSERT INTO media_files (owner_id, content_type, size_bytes, sha256, storage_key)
		VALUES ($1, $2, $3, repeat('0', 64), 'test/'||gen_random_uuid()) RETURNING id::text, storage_key`, s.registrar, kind, len(data)).Scan(&id, &key); err != nil {
		t.Fatal(err)
	}
	if err := s.blobs.Put(t.Context(), key, data); err != nil {
		t.Fatal(err)
	}
	return id
}

func (s world) page(t *testing.T) map[string]any {
	t.Helper()
	code, res := s.Call(s.admin, http.MethodGet, base, nil)
	if code != http.StatusOK {
		t.Fatalf("the page: %d %v", code, res)
	}
	return res
}

// waiting is the school's own item in one of the page's queues, or nil.
func (s world) waiting(t *testing.T, queue string) map[string]any {
	t.Helper()
	for _, x := range s.page(t)[queue].([]any) {
		item := x.(map[string]any)
		if item["school"].(map[string]any)["id"] == float64(s.school) {
			return item
		}
	}
	return nil
}

func (s world) post(part string, body map[string]any) (int, map[string]any) {
	return s.Call(s.admin, http.MethodPost, base+part, body)
}

func TestOnlyMaplesAdminsVerify(t *testing.T) {
	s := setup(t)
	if code, _ := s.Call(s.registrar, http.MethodGet, base, nil); code != http.StatusForbidden {
		t.Errorf("a registrar reads the queue: %d", code)
	}
	id := s.results(t, "UCE", 2025, 91)
	if code, _ := s.Call(s.registrar, http.MethodPost, fmt.Sprintf(base+"results/%d/approve/", id), nil); code != http.StatusForbidden {
		t.Errorf("a school approves its own results: %d", code)
	}
}

func (s world) results(t *testing.T, exam string, y, rate int) int64 {
	t.Helper()
	return s.number1(t, `INSERT INTO network_result_submissions (school_id, exam, year, pass_rate, source, evidence, evidence_name, submitted_by)
		VALUES ($1, $2, $3, $4, 'UNEB results', $5::uuid, 'results.pdf', $6) RETURNING id`, s.school, exam, y, rate, s.file(t, "application/pdf", []byte("%PDF-1.4")), s.registrar)
}

func TestResultsReachTheProfileOnlyOnceMapleApprovesThem(t *testing.T) {
	s := setup(t)
	old, latest, back := s.results(t, "UCE", 2024, 88), s.results(t, "UCE", 2025, 91), s.results(t, "UCE", 2023, 99)
	item := s.waiting(t, "results")
	if item == nil || item["evidence"].(map[string]any)["url"] == "" {
		t.Fatalf("results wait with their evidence: %v", item)
	}
	rate := func() int64 {
		return s.number1(t, `SELECT COALESCE(pass_rate, 0) FROM network_profiles WHERE school_id = $1`, s.school)
	}
	if code, res := s.post(fmt.Sprintf("results/%d/approve/", latest), nil); code != http.StatusOK || rate() != 91 {
		t.Errorf("the latest year is the profile's: %d %v %d", code, res, rate())
	}
	if code, _ := s.post(fmt.Sprintf("results/%d/approve/", old), nil); code != http.StatusOK || rate() != 91 {
		t.Errorf("an earlier year leaves the profile's as it is: %d %d", code, rate())
	}
	if code, _ := s.post(fmt.Sprintf("results/%d/return/", back), map[string]any{"note": ""}); code != http.StatusBadRequest {
		t.Errorf("returned without a reason: %d", code)
	}
	if code, _ := s.post(fmt.Sprintf("results/%d/return/", back), map[string]any{"note": "The slip is for another school."}); code != http.StatusOK {
		t.Errorf("returned: %d", code)
	}
	if n := s.number1(t, `SELECT count(*) FROM network_result_submissions WHERE id = $1 AND decision = 'rejected' AND decision_note = 'The slip is for another school.'`, back); n != 1 {
		t.Error("why the results came back is on record")
	}
	if code, _ := s.post(fmt.Sprintf("results/%d/approve/", back), nil); code != http.StatusConflict {
		t.Errorf("decided twice: %d", code)
	}
	if s.waiting(t, "results") != nil {
		t.Error("decided results still wait")
	}
}

// profile sends the school's prospectus with a new tagline, a picture, a file and one project fewer.
func (s world) profile(t *testing.T, content map[string]any) int64 {
	t.Helper()
	body, err := json.Marshal(content)
	if err != nil {
		t.Fatal(err)
	}
	s.exec(t, `INSERT INTO network_prospectus_drafts (school_id, content, saved_by) VALUES ($1, $2, $3)`, s.school, body, s.registrar)
	return s.number1(t, `INSERT INTO network_prospectus_submissions (school_id, content, submitted_by) VALUES ($1, $2, $3) RETURNING id`, s.school, body, s.registrar)
}

func (s world) newContent(t *testing.T) (map[string]any, string) {
	photo := s.file(t, "image/png", []byte("a picture"))
	return map[string]any{
		"name": "Lakeside High School " + s.number, "tagline": "Science by the lake", "about": about + " Now with a farm.", "cover": "media:" + photo, "students": 420, "staff": 33,
		"projects":   []any{map[string]any{"title": "School farm", "area": "Agriculture", "class_label": "Senior 2", "photo": "media:" + photo, "published": true}},
		"resources":  []any{map[string]any{"title": "Course guide", "media": s.file(t, "application/pdf", []byte("%PDF-1.4")), "file_name": "guide.pdf", "updated_at": "2026-12-20T08:00:00Z"}},
		"facilities": []any{map[string]any{"title": "Library", "photo": "", "available": true}},
		"sports":     []any{"Netball"}, "clubs": []any{"Debate", "Chess"},
	}, photo
}

func TestAProfileChangesOnlyWhenMapleApprovesIt(t *testing.T) {
	s := setup(t)
	content, photo := s.newContent(t)
	id := s.profile(t, content)
	item := s.waiting(t, "profiles")
	if item == nil || item["content"].(map[string]any)["tagline"] != "Science by the lake" || item["shown"].(map[string]any)["tagline"] != "By the lake" {
		t.Fatalf("what was sent beside what is shown: %v", item)
	}
	if link, _ := item["content"].(map[string]any)["cover_url"].(string); !strings.Contains(link, "sig=") {
		t.Errorf("the new picture opens for Maple: %q", link)
	}
	path := fmt.Sprintf("profiles/%d/approve/", id)
	if code, _ := s.post(path, map[string]any{"submitted_at": "2026-01-01T00:00:00Z"}); code != http.StatusConflict {
		t.Errorf("approved a version the school has since replaced: %d", code)
	}
	if code, res := s.post(path, map[string]any{"submitted_at": item["sent"].(map[string]any)["at"]}); code != http.StatusOK {
		t.Fatalf("approve: %d %v", code, res)
	}
	key := "school-media/" + photo
	if n := s.number1(t, `SELECT count(*) FROM network_profiles p JOIN institutions_institution i ON i.id = p.school_id WHERE p.school_id = $1 AND p.tagline = 'Science by the lake'
		AND p.cover = $2 AND p.learners = 420 AND p.teachers = 33 AND p.sports = '{Netball}' AND i.name = 'Lakeside High School '||$3`, s.school, key, s.number); n != 1 {
		t.Error("the profile shows what was approved")
	}
	if n := s.number1(t, `SELECT count(*) FROM network_projects WHERE school_id = $1 AND title = 'School farm' AND photo = $2 AND published_at IS NOT NULL
		AND NOT EXISTS (SELECT 1 FROM network_projects WHERE school_id = $1 AND title = 'Solar pump')`, s.school, key); n != 1 {
		t.Error("its projects are the ones sent")
	}
	if n := s.number1(t, `SELECT count(*) FROM site_assets WHERE key = $1 AND bytes = 'a picture'::bytea AND content_type = 'image/png'`, key); n != 1 {
		t.Error("the picture is now the site's")
	}
	if n := s.number1(t, `SELECT (SELECT count(*) FROM network_resources WHERE school_id = $1 AND title = 'Course guide') + (SELECT count(*) FROM network_campus_spaces WHERE school_id = $1 AND title = 'Library')`, s.school); n != 2 {
		t.Error("its files and campus")
	}
	if n := s.number1(t, `SELECT count(*) FROM network_prospectus_drafts WHERE school_id = $1`, s.school); n != 0 {
		t.Error("the draft is done with")
	}
	if s.waiting(t, "profiles") != nil || s.Notes(s.registrar, noteKind) != 1 {
		t.Error("decided, and the school told once")
	}
}

func TestEditsMadeWhileMapleReadStayADraft(t *testing.T) {
	s := setup(t)
	content, photo := s.newContent(t)
	id := s.profile(t, content)
	content["tagline"] = "Typed after sending"
	later, _ := json.Marshal(content)
	s.exec(t, `UPDATE network_prospectus_drafts SET content = $2, revision = 2 WHERE school_id = $1`, s.school, later)
	at := s.waiting(t, "profiles")["sent"].(map[string]any)["at"]
	if code, res := s.post(fmt.Sprintf("profiles/%d/approve/", id), map[string]any{"submitted_at": at}); code != http.StatusOK {
		t.Fatalf("approve: %d %v", code, res)
	}
	if n := s.number1(t, `SELECT count(*) FROM network_prospectus_drafts WHERE school_id = $1 AND content->>'tagline' = 'Typed after sending' AND content->>'cover' = 'asset:school-media/'||$2`, s.school, photo); n != 1 {
		t.Error("the later words are kept, on the picture as the profile now has it")
	}
}

func TestAReturnedProfileLeavesTheOldOne(t *testing.T) {
	s := setup(t)
	content, _ := s.newContent(t)
	id := s.profile(t, content)
	if code, res := s.post(fmt.Sprintf("profiles/%d/return/", id), map[string]any{"note": "Show learners only with their families' agreement."}); code != http.StatusOK {
		t.Fatalf("return: %d %v", code, res)
	}
	if n := s.number1(t, `SELECT count(*) FROM network_profiles p JOIN network_prospectus_drafts d USING (school_id) JOIN network_prospectus_submissions x USING (school_id)
		WHERE school_id = $1 AND p.tagline = 'By the lake' AND x.status = 'returned' AND x.note <> ''`, s.school); n != 1 {
		t.Error("the profile is as it was, and the draft is still there to change")
	}
}

func TestTwoSchoolsCannotTakeOneName(t *testing.T) {
	s := setup(t)
	other := s.School("Taken")
	content, _ := s.newContent(t)
	var name string
	if err := s.Pool.QueryRow(t.Context(), `SELECT name FROM institutions_institution WHERE id = $1`, other).Scan(&name); err != nil {
		t.Fatal(err)
	}
	content["name"] = name
	id := s.profile(t, content)
	at := s.waiting(t, "profiles")["sent"].(map[string]any)["at"]
	if code, res := s.post(fmt.Sprintf("profiles/%d/approve/", id), map[string]any{"submitted_at": at}); code != http.StatusConflict || !strings.Contains(fmt.Sprint(res["detail"]), "name") {
		t.Errorf("another school's name: %d %v", code, res)
	}
}
