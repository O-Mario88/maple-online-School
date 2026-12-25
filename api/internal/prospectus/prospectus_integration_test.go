package prospectus

import (
	"context"
	"fmt"
	"net/http"
	"strings"
	"testing"

	"github.com/go-chi/chi/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/media"
	"github.com/O-Mario88/maple-online-School/api/internal/network"
	"github.com/O-Mario88/maple-online-School/api/internal/testkit"
)

type world struct {
	*testkit.World
	school, registrar, teacher int64
}

const about = "A day and boarding school by the lake, known for the sciences, sport and looking after its learners."

// setup is a school listed on the School Network with a picture of its own, one shown project and two campus spaces.
func setup(t *testing.T) world {
	t.Helper()
	w := testkit.New(t)
	links := media.NewPhotoLinks(w.Pool, media.NewSigner([]byte("test"), 1<<40))
	r := chi.NewRouter()
	w.Auth.Mount(r)
	NewHandler(w.Pool, links, network.NewDiscovery(w.Pool, w.Auth.RequireUser).WithFiles(links), w.Auth.RequireUser).Mount(r)
	w.Router = r
	s := world{World: w}
	s.school = w.School("Prospectus School")
	s.registrar = w.Person("teacher", "registrar", s.school)
	s.teacher = w.Person("teacher", "subject_teacher", s.school)
	t.Cleanup(func() {
		_, _ = w.Pool.Exec(context.Background(), `DELETE FROM network_profiles WHERE school_id = $1`, s.school)
		_, _ = w.Pool.Exec(context.Background(), `DELETE FROM network_result_submissions WHERE school_id = $1`, s.school)
		_, _ = w.Pool.Exec(context.Background(), `DELETE FROM media_files WHERE owner_id = ANY($1)`, []int64{s.registrar, s.teacher})
	})
	s.exec(t, `INSERT INTO network_profiles (school_id, slug, town, district, country, levels, stay, mode, blurb, tagline, cover, learners, teachers, established, sports, clubs)
		VALUES ($1, 'prospectus-'||$1::bigint, 'Entebbe', 'Wakiso', 'Uganda', '{O-Level,A-Level}', 'Day', 'Physical', $2, 'By the lake', 'network/cover.jpg', 1240, 87, 2008, '{Football}', '{Debate}')`, s.school, about)
	s.exec(t, `INSERT INTO network_projects (school_id, title, area, class_label, photo, position, published_at) VALUES ($1, 'Solar pump', 'Physics', 'Senior 4', 'network/pump.jpg', 1, now())`, s.school)
	s.exec(t, `INSERT INTO network_campus_spaces (school_id, title, position) VALUES ($1, 'Library', 1), ($1, 'Dining hall', 2)`, s.school)
	return s
}

func (s world) exec(t *testing.T, sql string, args ...any) {
	t.Helper()
	if _, err := s.Pool.Exec(t.Context(), sql, args...); err != nil {
		t.Fatalf("%.50s: %v", sql, err)
	}
}

func (s world) url(rest string) string {
	return fmt.Sprintf("/api/v1/schools/%d/prospectus/%s", s.school, rest)
}

func (s world) file(t *testing.T, owner int64, kind string) string {
	t.Helper()
	var id string
	if err := s.Pool.QueryRow(t.Context(), `INSERT INTO media_files (owner_id, content_type, size_bytes, sha256, storage_key)
		VALUES ($1, $2, 2048, repeat('0', 64), 'test/'||gen_random_uuid()) RETURNING id::text`, owner, kind).Scan(&id); err != nil {
		t.Fatal(err)
	}
	return id
}

func (s world) page(t *testing.T) (map[string]any, map[string]any) {
	t.Helper()
	code, p := s.Call(s.registrar, http.MethodGet, s.url(""), nil)
	if code != http.StatusOK {
		t.Fatalf("the page: %d %v", code, p)
	}
	return p, p["content"].(map[string]any)
}

// save sends the content back as the page does: all of it, with the revision it was drawn from.
func (s world) save(p, content map[string]any) (int, map[string]any) {
	return s.Call(s.registrar, http.MethodPut, s.url(""), map[string]any{"revision": p["revision"], "content": content})
}

func TestTheEditorStartsFromWhatTheProfileShows(t *testing.T) {
	s := setup(t)
	if code, _ := s.Call(s.teacher, http.MethodGet, s.url(""), nil); code != http.StatusForbidden {
		t.Errorf("a subject teacher: %d, want 403", code)
	}
	p, c := s.page(t)
	if p["listed"] != true || p["revision"] != 0.0 || p["changed"] != false || p["submission"] != nil {
		t.Errorf("nothing is being prepared yet: %v", p)
	}
	if c["tagline"] != "By the lake" || c["about"] != about || c["students"] != 1240.0 || c["staff"] != 87.0 || c["cover"] != "asset:network/cover.jpg" ||
		c["cover_url"] != "/api/v1/site/assets/network/cover.jpg" {
		t.Errorf("the school's own words, people and cover: %v", c)
	}
	project := c["projects"].([]any)[0].(map[string]any)
	if project["title"] != "Solar pump" || project["published"] != true || project["photo_url"] == nil {
		t.Errorf("its project: %v", project)
	}
	if f := c["facilities"].([]any); len(f) != 2 || f[0].(map[string]any)["title"] != "Library" || f[0].(map[string]any)["available"] != true {
		t.Errorf("its campus in order: %v", f)
	}
	if p["established"] != 2008.0 || len(p["levels"].([]any)) != 2 {
		t.Errorf("what School Profile keeps: %v %v", p["established"], p["levels"])
	}
}

func TestSavingKeepsADraftThatLearnersDoNotSee(t *testing.T) {
	s := setup(t)
	p, c := s.page(t)
	photo, guide := s.file(t, s.registrar, "image/png"), s.file(t, s.registrar, "application/zip")
	c["tagline"] = "Science by the lake"
	c["projects"] = append(c["projects"].([]any), map[string]any{"title": "School farm", "area": "Agriculture", "class_label": "Senior 2", "photo": "media:" + photo, "published": false})
	c["resources"] = []any{map[string]any{"title": "Course guides", "media": guide, "file_name": "guides.zip"}}
	code, saved := s.save(p, c)
	if code != http.StatusOK {
		t.Fatalf("save: %d %v", code, saved)
	}
	sc := saved["content"].(map[string]any)
	if saved["revision"] != 1.0 || saved["changed"] != true || sc["tagline"] != "Science by the lake" {
		t.Errorf("the draft: %v", saved)
	}
	if link := sc["projects"].([]any)[1].(map[string]any)["photo_url"]; link == nil || !strings.Contains(link.(string), "sig=") {
		t.Errorf("a picture not yet shown is private: %v", link)
	}
	res := sc["resources"].([]any)[0].(map[string]any)
	if res["size_bytes"] != 2048.0 || res["content_type"] != "application/zip" || res["updated_at"] == nil || !strings.Contains(res["url"].(string), "sig=") {
		t.Errorf("the resource, with its size and the day it was sent: %v", res)
	}
	var tagline string
	if err := s.Pool.QueryRow(t.Context(), `SELECT tagline FROM network_profiles WHERE school_id = $1`, s.school).Scan(&tagline); err != nil || tagline != "By the lake" {
		t.Errorf("the profile changed before Maple saw it: %q %v", tagline, err)
	}

	// Another tab still on the first revision would undo the change.
	if code, out := s.save(p, c); code != http.StatusConflict {
		t.Errorf("a save from an old copy: %d %v", code, out)
	}
}

func TestOnlyFilesTheSchoolSentCanBeUsed(t *testing.T) {
	s := setup(t)
	theirs, voice := s.file(t, s.teacher, "image/png"), s.file(t, s.registrar, "audio/mp4")
	for name, change := range map[string]func(map[string]any){
		"someone else's picture": func(c map[string]any) { c["cover"] = "media:" + theirs },
		"a site picture":         func(c map[string]any) { c["cover"] = "asset:network/someone-else.jpg" },
		"a recording as a cover": func(c map[string]any) { c["cover"] = "media:" + voice },
		"a picture as a resource": func(c map[string]any) {
			c["resources"] = []any{map[string]any{"title": "x", "media": theirs, "file_name": "x.png"}}
		},
		"an address":  func(c map[string]any) { c["cover"] = "https://example.test/x.jpg" },
		"a broken id": func(c map[string]any) { c["cover"] = "media:nothing" },
	} {
		p, c := s.page(t)
		change(c)
		if code, out := s.save(p, c); code != http.StatusBadRequest {
			t.Errorf("%s: %d %v", name, code, out)
		}
	}
}

func TestSubmittingSendsMapleWhatWasSaved(t *testing.T) {
	s := setup(t)
	if code, out := s.Call(s.registrar, http.MethodPost, s.url("submissions/"), nil); code != http.StatusConflict {
		t.Errorf("nothing changed, nothing to review: %d %v", code, out)
	}
	p, c := s.page(t)
	c["about"] = "Too short"
	_, p = s.save(p, c)
	if code, out := s.Call(s.registrar, http.MethodPost, s.url("submissions/"), nil); code != http.StatusBadRequest || len(p["missing"].([]any)) != 1 {
		t.Errorf("a description too short: %d %v, missing %v", code, out, p["missing"])
	}
	c["about"] = about + " It opened in 2008."
	_, p = s.save(p, c)
	code, sent := s.Call(s.registrar, http.MethodPost, s.url("submissions/"), nil)
	if code != http.StatusOK || sent["submission"].(map[string]any)["status"] != "submitted" || sent["changed"] != false {
		t.Fatalf("sent: %d %v", code, sent)
	}
	if code, out := s.Call(s.registrar, http.MethodPost, s.url("submissions/"), nil); code != http.StatusConflict {
		t.Errorf("the same prospectus twice: %d %v", code, out)
	}
	c["tagline"] = "Changed while waiting"
	if _, out := s.save(p, c); out["changed"] != true {
		t.Errorf("a change after sending is still to send: %v", out["changed"])
	}
	if code, _ := s.Call(s.registrar, http.MethodPost, s.url("submissions/"), nil); code != http.StatusOK {
		t.Errorf("sending the newer version: %d", code)
	}
	var waiting int
	var tagline string
	if err := s.Pool.QueryRow(t.Context(), `SELECT count(*), max(content->>'tagline') FROM network_prospectus_submissions WHERE school_id = $1`, s.school).Scan(&waiting, &tagline); err != nil || waiting != 1 || tagline != "Changed while waiting" {
		t.Errorf("Maple reviews one prospectus, the latest: %d %q %v", waiting, tagline, err)
	}
}

func TestAReturnedProspectusSaysWhyAndCanBeSentAgain(t *testing.T) {
	s := setup(t)
	p, c := s.page(t)
	c["tagline"] = "The best school in Uganda"
	s.save(p, c)
	s.Call(s.registrar, http.MethodPost, s.url("submissions/"), nil)
	s.exec(t, `UPDATE network_prospectus_submissions SET status = 'returned', note = 'Say what you can show.', decided_at = now() WHERE school_id = $1`, s.school)
	p, _ = s.page(t)
	if x := p["submission"].(map[string]any); x["status"] != "returned" || x["note"] != "Say what you can show." || p["changed"] != true {
		t.Errorf("why Maple sent it back: %v", p)
	}
	if code, out := s.Call(s.registrar, http.MethodPost, s.url("submissions/"), nil); code != http.StatusOK {
		t.Errorf("sent again: %d %v", code, out)
	}
}

func TestResultsShowEachYearOnceWithItsEvidence(t *testing.T) {
	s := setup(t)
	pdf := s.file(t, s.registrar, "application/pdf")
	insert := `INSERT INTO network_result_submissions (school_id, exam, year, pass_rate, source, evidence, evidence_name, mean_grade, transition_pct, decision, decided_at, decision_note, candidates, distinctions, credits, passes)
		VALUES ($1, 'UCE', $2, $3, 'UNEB', $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)`
	at := "2026-02-19T08:00:00Z"
	s.exec(t, insert, s.school, 2024, 94, pdf, "UCE_2024.pdf", "C4 (4.0)", 91.5, "approved", at, "", 452, 144, 235, 46)
	s.exec(t, insert, s.school, 2025, 90, pdf, "wrong.pdf", "", nil, "replaced", at, "", nil, nil, nil, nil)
	s.exec(t, insert, s.school, 2025, 98, pdf, "UCE_2025.pdf", "", nil, nil, nil, "", nil, nil, nil, nil)
	s.exec(t, insert, s.school, 2023, 91, pdf, "UCE_2023.pdf", "", nil, "rejected", at, "The scan is cut off.", nil, nil, nil, nil)
	p, _ := s.page(t)
	rows := p["results"].([]any)
	if len(rows) != 3 {
		t.Fatalf("one row a year: %v", rows)
	}
	first, second, third := rows[0].(map[string]any), rows[1].(map[string]any), rows[2].(map[string]any)
	if first["year"] != 2025.0 || first["status"] != "waiting" || first["evidence"].(map[string]any)["name"] != "UCE_2025.pdf" || first["candidates"] != nil {
		t.Errorf("the newest year, waiting for Maple: %v", first)
	}
	if second["status"] != "verified" || second["mean_grade"] != "C4 (4.0)" || second["transition_pct"] != 91.5 || second["candidates"] != 452.0 || second["level"] != "O-Level" {
		t.Errorf("a verified year: %v", second)
	}
	if third["status"] != "returned" || third["note"] != "The scan is cut off." {
		t.Errorf("a year sent back, with why: %v", third)
	}
	if exams := p["exams"].([]any); len(exams) == 0 || exams[0].(map[string]any)["code"] == "" {
		t.Errorf("the examinations a result can be for: %v", exams)
	}
}

func TestThePreviewIsTheProfileWithTheDraftOnIt(t *testing.T) {
	s := setup(t)
	p, c := s.page(t)
	c["tagline"] = "Only in the draft"
	c["students"] = 1300
	c["projects"].([]any)[0].(map[string]any)["published"] = false
	s.save(p, c)
	code, v := s.Call(s.registrar, http.MethodGet, s.url("preview/"), nil)
	if code != http.StatusOK {
		t.Fatalf("a school not published yet still previews: %d %v", code, v)
	}
	if v["tagline"] != "Only in the draft" || v["learners"].(map[string]any)["count"] != 1300.0 || len(v["projects"].([]any)) != 0 || v["town"] != "Entebbe" {
		t.Errorf("the draft over the profile: %v", v)
	}
	if code, _ := s.Call(s.teacher, http.MethodGet, s.url("preview/"), nil); code != http.StatusForbidden {
		t.Errorf("a subject teacher: %d", code)
	}
}

func TestASchoolNotOnTheNetworkIsToldSo(t *testing.T) {
	s := setup(t)
	s.exec(t, `DELETE FROM network_profiles WHERE school_id = $1`, s.school)
	p, _ := s.page(t)
	if p["listed"] != false {
		t.Errorf("listed: %v", p["listed"])
	}
	if code, out := s.Call(s.registrar, http.MethodPut, s.url(""), map[string]any{"revision": 0, "content": p["content"]}); code != http.StatusConflict {
		t.Errorf("saving: %d %v", code, out)
	}
}
