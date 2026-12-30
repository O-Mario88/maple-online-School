package onboarding_test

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

	"github.com/O-Mario88/maple-online-School/api/internal/media"
	"github.com/O-Mario88/maple-online-School/api/internal/onboarding"
	"github.com/O-Mario88/maple-online-School/api/internal/testkit"
)

type world struct {
	*testkit.World
	school, head, teacher, founder int64
	plans                          []string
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

// setup gives an existing school with a headteacher and a teacher, a verified school-admin account with no school
// yet, and three school plans with their pricing cards.
func setup(t *testing.T) world {
	t.Helper()
	w := testkit.New(t)
	r := chi.NewRouter()
	w.Auth.Mount(r)
	onboarding.NewHandler(w.Pool, media.NewPhotoLinks(w.Pool, media.NewSigner([]byte("test-signing-key"), time.Hour)), w.Auth.RequireUser).Mount(r)
	w.Router = r
	s := world{World: w}
	s.school = w.School("Onboard School")
	s.head = w.Person("teacher", "headteacher", s.school)
	s.teacher = w.Person("teacher", "class_teacher", s.school)
	s.founder = w.Person("institution", "", 0)
	for n, name := range []string{"Launch", "Growth", "Enterprise"} {
		id := fmt.Sprintf("o%d-%s", s.school, strings.ToLower(name))
		s.plans = append(s.plans, id)
		exec(t, w, `INSERT INTO access_plans (id, payer, name, monthly_minor, per_school, position, blurb, features, popular)
			VALUES ($1, 'school', $2, 1000, true, $3, $4, $5, $6)`,
			id, "Maple "+name, n+1, name+" for schools.", []string{"One", "Two", "Three", "Four", "Five", "Six"}, name == "Growth")
		exec(t, w, `INSERT INTO school_plan_versions (plan_id, version, price_term_minor, learners, live_sessions, storage_gb, streaming_gb, effective)
			VALUES ($1, '2026-11', $2, $3, 10, 10, 10, '2026-11-01')`, id, int64(n+1)*1_000_000, (n+1)*300)
	}
	t.Cleanup(func() {
		ctx := context.Background()
		if _, err := w.Pool.Exec(ctx, `DELETE FROM school_onboarding WHERE plan_id = ANY($1)`, s.plans); err != nil {
			t.Errorf("cleanup onboarding: %v", err)
		}
		for _, q := range []string{`DELETE FROM school_plan_versions WHERE plan_id = ANY($1)`, `DELETE FROM access_plans WHERE id = ANY($1)`} {
			if _, err := w.Pool.Exec(ctx, q, s.plans); err != nil {
				t.Errorf("cleanup plans: %v", err)
			}
		}
	})
	return s
}

func (s world) picture(t *testing.T, owner int64) string {
	t.Helper()
	id := scalar[string](t, s.World, `INSERT INTO media_files (owner_id, content_type, size_bytes, sha256, storage_key)
		VALUES ($1, 'image/png', 10, md5(random()::text), 'onboarding-test-'||md5(random()::text)) RETURNING id::text`, owner)
	t.Cleanup(func() {
		if _, err := s.Pool.Exec(context.Background(), `DELETE FROM media_files WHERE id::text = $1`, id); err != nil {
			t.Errorf("cleanup picture: %v", err)
		}
	})
	return id
}

func (s world) page(t *testing.T, who int64, query string) map[string]any {
	t.Helper()
	code, out := s.Call(who, http.MethodGet, "/api/v1/schools/onboarding/"+query, nil)
	if code != http.StatusOK {
		t.Fatalf("onboarding page: %d %v", code, out)
	}
	return out
}

func profile(over map[string]any) map[string]any {
	p := map[string]any{
		"name": "Green Valley Primary School", "type": "Primary & Secondary", "country": "Uganda", "city": "Kampala",
		"address": "123 Acacia Road, Kampala", "motto": "Learning Today, Leading Tomorrow",
		"website": "https://www.greenvalley.edu.ug", "primary": "#223A58", "secondary": "#D97706",
	}
	for k, v := range over {
		p[k] = v
	}
	return p
}

func steps(t *testing.T, page map[string]any) string {
	t.Helper()
	st := page["steps"].(map[string]any)
	return fmt.Sprintf("profile=%v curriculum=%v import=%v plan=%v", st["profile"], st["curriculum"], st["import"], st["plan"])
}

func TestAnAccountWithNoSchoolCreatesOneFromStepOne(t *testing.T) {
	s := setup(t)
	page := s.page(t, s.founder, "")
	if page["school"] != nil || page["can_create"] != true {
		t.Fatalf("no school yet, and the account may create one: %v %v", page["school"], page["can_create"])
	}
	if got := steps(t, page); got != "profile=false curriculum=false import=false plan=false" {
		t.Errorf("nothing done yet: %s", got)
	}
	code, out := s.Call(s.founder, http.MethodPost, "/api/v1/schools/onboarding/profile/", profile(nil))
	if code != http.StatusOK {
		t.Fatalf("step one: %d %v", code, out)
	}
	school := int64(out["school"].(map[string]any)["id"].(float64))
	s.TrackSchool(school)
	var level, motto, primary, secondary, country, role string
	if err := s.Pool.QueryRow(t.Context(), `SELECT i.school_level, i.motto, i.primary_color, i.secondary_color, i.country_code, m.role
		FROM institutions_institution i JOIN institutions_institutionmembership m ON m.institution_id = i.id AND m.user_id = $2
		WHERE i.id = $1`, school, s.founder).Scan(&level, &motto, &primary, &secondary, &country, &role); err != nil {
		t.Fatal(err)
	}
	if level != "both" || motto != "Learning Today, Leading Tomorrow" || primary != "#223A58" || secondary != "#D97706" || country != "UG" || role != "headteacher" {
		t.Errorf("the school: %s %q %s %s %s, founder is %s", level, motto, primary, secondary, country, role)
	}
	if n := s.Notes(s.founder, "school_awaiting_check"); n != 1 {
		t.Errorf("the founder is told Maple is checking the school: %d notices", n)
	}
	draft := scalar[string](t, s.World, `SELECT form->>'type' || '|' || (form->>'town') || '|' || (form->>'address') || '|' || (form->'contact'->>'website')
		FROM network_profile_drafts WHERE school_id = $1`, school)
	if draft != "Primary & Secondary|Kampala|123 Acacia Road, Kampala|https://www.greenvalley.edu.ug" {
		t.Errorf("the School Profile draft gets the same details: %s", draft)
	}
	page = s.page(t, s.founder, "")
	if got := steps(t, page); got != "profile=true curriculum=false import=false plan=false" {
		t.Errorf("step one done: %s", got)
	}
	p := page["profile"].(map[string]any)
	if p["name"] != "Green Valley Primary School" || p["city"] != "Kampala" || p["type"] != "Primary & Secondary" {
		t.Errorf("the profile reads back: %v", p)
	}
	code, out = s.Call(s.founder, http.MethodPost, "/api/v1/schools/onboarding/profile/", profile(map[string]any{"school": school, "motto": "Onward"}))
	if code != http.StatusOK || int64(out["school"].(map[string]any)["id"].(float64)) != school {
		t.Fatalf("saving again edits the same school: %d %v", code, out)
	}
	if n := scalar[int64](t, s.World, `SELECT count(*) FROM institutions_institutionmembership WHERE user_id = $1`, s.founder); n != 1 {
		t.Errorf("saving again makes no second school: %d memberships", n)
	}
}

func TestStepOneRefusesWhatMapleCantTake(t *testing.T) {
	s := setup(t)
	for _, c := range []struct {
		over map[string]any
		want string
	}{
		{map[string]any{"type": "Nursery School"}, "Primary 4"},
		{map[string]any{"country": "Tanzania"}, "isn’t open to schools in Tanzania yet"},
		{map[string]any{"name": " "}, "school’s name"},
		{map[string]any{"city": ""}, "city or town"},
		{map[string]any{"primary": "blue"}, "colour"},
		{map[string]any{"website": "greenvalley"}, "website"},
		{map[string]any{"motto": strings.Repeat("a", 121)}, "motto"},
	} {
		code, out := s.Call(s.founder, http.MethodPost, "/api/v1/schools/onboarding/profile/", profile(c.over))
		if code != http.StatusBadRequest || !strings.Contains(fmt.Sprint(out["detail"]), c.want) {
			t.Errorf("%v: %d %v", c.over, code, out["detail"])
		}
	}
	if n := scalar[int64](t, s.World, `SELECT count(*) FROM institutions_institutionmembership WHERE user_id = $1`, s.founder); n != 0 {
		t.Errorf("a refused step one creates no school: %d", n)
	}
	unverified := s.Person("institution", "", 0)
	exec(t, s.World, `UPDATE accounts_user SET verified_at = NULL WHERE id = $1`, unverified)
	if code, _ := s.Call(unverified, http.MethodPost, "/api/v1/schools/onboarding/profile/", profile(nil)); code != http.StatusForbidden {
		t.Errorf("an account Maple hasn't verified creates a school: %d", code)
	}
	if page := s.page(t, s.teacher, ""); page["can_create"] != false || page["school"] != nil {
		t.Errorf("a teacher leads no school and can't create one here: %v %v", page["can_create"], page["school"])
	}
	if code, _ := s.Call(s.teacher, http.MethodPost, "/api/v1/schools/onboarding/profile/", profile(map[string]any{"school": s.school})); code != http.StatusForbidden {
		t.Errorf("a teacher edits the school's profile: %d", code)
	}
}

func TestALeaderSetsTheLogoAndBannerTheyUploaded(t *testing.T) {
	s := setup(t)
	logo, banner, theirs := s.picture(t, s.head), s.picture(t, s.head), s.picture(t, s.teacher)
	code, out := s.Call(s.head, http.MethodPost, "/api/v1/schools/onboarding/profile/", profile(map[string]any{"school": s.school, "logo": logo, "banner": banner}))
	if code != http.StatusOK {
		t.Fatalf("a leader saves step one: %d %v", code, out)
	}
	got := scalar[string](t, s.World, `SELECT logo || '|' || banner::text FROM institutions_institution WHERE id = $1`, s.school)
	if got != logo+"|"+banner {
		t.Errorf("the logo and banner: %s", got)
	}
	p := s.page(t, s.head, "")["profile"].(map[string]any)
	if !strings.Contains(fmt.Sprint(p["logo_url"]), logo) || !strings.Contains(fmt.Sprint(p["banner_url"]), banner) {
		t.Errorf("signed links to the pictures: %v %v", p["logo_url"], p["banner_url"])
	}
	code, out = s.Call(s.head, http.MethodPost, "/api/v1/schools/onboarding/profile/", profile(map[string]any{"school": s.school, "country": "Kenya"}))
	if code != http.StatusBadRequest || !strings.Contains(fmt.Sprint(out["detail"]), "another country") {
		t.Errorf("a school moves country only through Maple: %d %v", code, out)
	}
	code, out = s.Call(s.head, http.MethodPost, "/api/v1/schools/onboarding/profile/", profile(map[string]any{"school": s.school, "logo": theirs}))
	if code != http.StatusBadRequest || !strings.Contains(fmt.Sprint(out["detail"]), "Upload the picture first") {
		t.Errorf("someone else's picture: %d %v", code, out)
	}
}

func TestTheCurriculumImportAndPlanStepsAreRecorded(t *testing.T) {
	s := setup(t)
	put := func(who int64, step string, body any) (int, map[string]any) {
		return s.Call(who, http.MethodPut, fmt.Sprintf("/api/v1/schools/%d/onboarding/%s/", s.school, step), body)
	}
	page := s.page(t, s.head, "")
	if fmt.Sprint(page["class_columns"]) != "[Class Name Level Class Teacher Email]" {
		t.Errorf("the Classes template's headings: %v", page["class_columns"])
	}
	cur := page["curricula"].([]any)
	if len(cur) != 6 || cur[0].(map[string]any)["key"] != "uneb" || cur[0].(map[string]any)["ready"] != true || cur[1].(map[string]any)["ready"] != false {
		t.Errorf("six templates, UNEB ready: %v", cur)
	}
	if cur[0].(map[string]any)["name"] != "Uganda CBC" {
		t.Errorf("Uganda's curriculum goes by its own name, not its examining body's: %v", cur[0])
	}
	var growth map[string]any
	for _, p := range page["plans"].([]any) {
		if p.(map[string]any)["key"] == s.plans[1] {
			growth = p.(map[string]any)
		}
	}
	if growth == nil || growth["recommended"] != true || growth["body"] != "Growth for schools." || len(growth["features"].([]any)) != 5 || growth["price_ugx"] != 2_000_000.0 {
		t.Errorf("the plans as their pricing cards show them: %v", growth)
	}
	if code, _ := put(s.teacher, "curriculum", map[string]any{"curriculum": "uneb"}); code != http.StatusForbidden {
		t.Errorf("a teacher chooses the curriculum: %d", code)
	}
	if code, out := put(s.head, "curriculum", map[string]any{"curriculum": "gcse"}); code != http.StatusBadRequest {
		t.Errorf("an unknown template: %d %v", code, out)
	}
	// D-21: a template the page marks as not ready isn't stored; the school keeps no curriculum until it picks a ready one.
	if code, out := put(s.head, "curriculum", map[string]any{"curriculum": "kcse"}); code != http.StatusBadRequest || !strings.Contains(fmt.Sprint(out["detail"]), "isn't ready") {
		t.Errorf("a template that isn't ready: %d %v", code, out)
	}
	var stored string
	_ = s.Pool.QueryRow(context.Background(), `SELECT coalesce(curriculum, '') FROM school_onboarding WHERE school_id = $1`, s.school).Scan(&stored)
	if stored == "kcse" {
		t.Errorf("a template that isn't ready was stored")
	}
	if code, out := put(s.head, "curriculum", map[string]any{"curriculum": "uneb"}); code != http.StatusOK {
		t.Errorf("UNEB: %d %v", code, out)
	}
	if code, out := put(s.head, "import", map[string]any{}); code != http.StatusOK {
		t.Errorf("finishing the import step: %d %v", code, out)
	}
	dos := s.Person("teacher", "dos", s.school)
	if code, _ := put(dos, "plan", map[string]any{"plan": s.plans[1]}); code != http.StatusForbidden {
		t.Errorf("the Principal and Deputy Head choose the plan, not the Director of Studies: %d", code)
	}
	if code, out := put(s.head, "plan", map[string]any{"plan": "nope"}); code != http.StatusBadRequest {
		t.Errorf("an unknown plan: %d %v", code, out)
	}
	if code, out := put(s.head, "plan", map[string]any{"plan": s.plans[1]}); code != http.StatusOK {
		t.Errorf("choosing Growth: %d %v", code, out)
	}
	page = s.page(t, s.head, "")
	if got := steps(t, page); got != "profile=false curriculum=true import=true plan=true" {
		t.Errorf("the steps: %s", got)
	}
	if page["curriculum"] != "uneb" || page["plan"] != s.plans[1] {
		t.Errorf("the choices read back: %v %v", page["curriculum"], page["plan"])
	}
	if n := scalar[int64](t, s.World, `SELECT count(*) FROM access_subscriptions WHERE school_id = $1`, s.school); n != 0 {
		t.Errorf("choosing a plan charges nothing and starts no subscription: %d", n)
	}
	imported := page["imported"].(map[string]any)
	if imported["teachers"] != 1.0 || imported["students"] != 0.0 {
		t.Errorf("what the school has: %v", imported)
	}
}

// upload sends a roster file of classes as the onboarding page does.
func (s world) upload(t *testing.T, who int64, name, body string) (int, map[string]any) {
	t.Helper()
	var buf bytes.Buffer
	form := multipart.NewWriter(&buf)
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
	req := httptest.NewRequest(http.MethodPost, fmt.Sprintf("/api/v1/schools/%d/onboarding/classes/", s.school), &buf)
	req.Header.Set("Content-Type", form.FormDataContentType())
	code, raw := s.Raw(who, req)
	var out map[string]any
	_ = json.Unmarshal([]byte(raw), &out)
	return code, out
}

func TestTheClassesTabCreatesTheClassesItCan(t *testing.T) {
	s := setup(t)
	email := scalar[string](t, s.World, `SELECT email FROM accounts_user WHERE id = $1`, s.teacher)
	t.Cleanup(func() {
		if _, err := s.Pool.Exec(context.Background(), `DELETE FROM classes_class WHERE institution_id = $1`, s.school); err != nil {
			t.Errorf("cleanup classes: %v", err)
		}
	})
	file := "Class Name,Level,Class Teacher Email\n" +
		"P5 Blue,P5," + email + "\n" +
		"S1 East,Senior 1,\n" +
		"Baby A,Baby Class,\n" +
		"P6 Red,P6,nobody@example.com\n" +
		"P5 Blue,P5,\n" +
		",P7,\n"
	if code, _ := s.upload(t, s.teacher, "classes.csv", file); code != http.StatusForbidden {
		t.Errorf("a teacher imports classes: %d", code)
	}
	code, out := s.upload(t, s.head, "classes.csv", file)
	if code != http.StatusOK {
		t.Fatalf("the classes import: %d %v", code, out)
	}
	if out["created"] != 2.0 {
		t.Errorf("two classes created: %v", out["created"])
	}
	var problems []string
	for _, p := range out["skipped"].([]any) {
		m := p.(map[string]any)
		problems = append(problems, fmt.Sprintf("%v:%v", m["row"], m["problem"]))
	}
	want := []string{"4:Maple teaches P4 to S6", "5:No one at the school has the email nobody@example.com", "6:The school already has a class called P5 Blue", "7:Give the class a name"}
	if len(problems) != len(want) {
		t.Fatalf("the rows left out: %v", problems)
	}
	for i, w := range want {
		if !strings.HasPrefix(problems[i], w) {
			t.Errorf("row left out: %s, want %s…", problems[i], w)
		}
	}
	var teachers string
	if err := s.Pool.QueryRow(t.Context(), `SELECT string_agg(c.title || '=' || (c.teacher_id = $2)::text || '/' || l.name, ',' ORDER BY c.title)
		FROM classes_class c JOIN curriculum_classlevel l ON l.id = c.class_level_id WHERE c.institution_id = $1`, s.school, s.teacher).Scan(&teachers); err != nil {
		t.Fatal(err)
	}
	if teachers != "P5 Blue=true/P5,S1 East=false/S1" {
		t.Errorf("the classes, their teachers and levels: %s", teachers)
	}
	if n := s.page(t, s.head, "")["imported"].(map[string]any)["classes"]; n != 2.0 {
		t.Errorf("the page counts the classes: %v", n)
	}
	if code, out := s.upload(t, s.head, "classes.pdf", "x"); code != http.StatusBadRequest || !strings.Contains(fmt.Sprint(out["detail"]), "CSV") {
		t.Errorf("a file Maple can't read: %d %v", code, out)
	}
}
