package command_test

import (
	"context"
	"fmt"
	"net/http"
	"strings"
	"testing"
	"time"

	"github.com/go-chi/chi/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/command"
	"github.com/O-Mario88/maple-online-School/api/internal/testkit"
)

const institutionsPath = "/api/v1/command/institutions/"

func commandWorld(t *testing.T) *testkit.World {
	t.Helper()
	w := testkit.New(t)
	r := chi.NewRouter()
	w.Auth.Mount(r)
	command.NewHandler(w.Pool, w.Auth.RequireUser).WithPhotos(photos{}).Mount(r)
	w.Router = r
	return w
}

// photos gives everyone a photo link named after them.
type photos struct{}

func (photos) Links(_ context.Context, users []int64) (map[int64]string, error) {
	out := map[int64]string{}
	for _, u := range users {
		out[u] = fmt.Sprintf("/photo-%d", u)
	}
	return out, nil
}

// sample adds rows for the test and removes them when it ends.
func sample(t *testing.T, w *testkit.World, insert, remove string, args ...any) {
	t.Helper()
	if _, err := w.Pool.Exec(t.Context(), insert, args...); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _, _ = w.Pool.Exec(context.Background(), remove, args...) })
}

// prospect puts a school in the pipeline at a stage and answers its reference.
func prospect(t *testing.T, w *testkit.World, name, stage, plan string, teachers int, owner int64) string {
	t.Helper()
	ref := fmt.Sprintf("sc-9%08d", time.Now().UnixNano()%100_000_000)
	var by any
	if owner != 0 {
		by = owner
	}
	sample(t, w, `INSERT INTO command_school_pipeline (reference, name, city, country_code, teachers, students, stage, plan, owner_id, colour, last_activity_at)
		VALUES ($1, $2, 'Gulu, Uganda', 'UG', $3, 120, $4, $5, $6, '#1D4ED8', now())`,
		`DELETE FROM command_school_pipeline WHERE reference = $1`, ref, name, teachers, stage, plan, by)
	return ref
}

// quota sets the tenant quota for the test and puts the old one back after it.
func quota(t *testing.T, w *testkit.World, seats int) {
	t.Helper()
	var old int
	_ = w.Pool.QueryRow(t.Context(), `SELECT seats FROM command_tenant_quota`).Scan(&old)
	if _, err := w.Pool.Exec(t.Context(), `INSERT INTO command_tenant_quota (seats) VALUES ($1)
		ON CONFLICT (only_row) DO UPDATE SET seats = EXCLUDED.seats`, seats); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		if old == 0 {
			_, _ = w.Pool.Exec(context.Background(), `DELETE FROM command_tenant_quota`)
			return
		}
		_, _ = w.Pool.Exec(context.Background(), `UPDATE command_tenant_quota SET seats = $1`, old)
	})
}

func activeTenants(t *testing.T, w *testkit.World) int {
	t.Helper()
	var n int
	if err := w.Pool.QueryRow(t.Context(), `SELECT (SELECT count(*) FROM command_school_pipeline WHERE stage = 'Active Tenant')
		+ (SELECT count(*) FROM institutions_institution i WHERE i.is_active
		   AND NOT EXISTS (SELECT 1 FROM command_school_pipeline p WHERE p.institution_id = i.id))`).Scan(&n); err != nil {
		t.Fatal(err)
	}
	return n
}

func institutionsPage(t *testing.T, w *testkit.World, admin int64) map[string]any {
	t.Helper()
	code, page := w.Call(admin, http.MethodGet, institutionsPath, nil)
	if code != http.StatusOK {
		t.Fatalf("institutions: %d %v", code, page)
	}
	return page
}

func listed(page map[string]any, key, want string) map[string]any {
	for _, s := range page["schools"].([]any) {
		if s.(map[string]any)[key] == want {
			return s.(map[string]any)
		}
	}
	return nil
}

func TestTheInstitutionsPageListsThePipelineTenantSchoolsAndWhatWasBroughtForward(t *testing.T) {
	w := commandWorld(t)
	admin := w.Person("admin", "", 0)
	owner := w.Person("admin", "", 0)
	if _, err := w.Pool.Exec(t.Context(), `UPDATE accounts_user SET full_name = 'Alice K.' WHERE id = $1`, owner); err != nil {
		t.Fatal(err)
	}
	quota(t, w, 1200)
	ref := prospect(t, w, "Faith Christian School", "Qualified", "", 3, owner)
	tenant := w.School("Kitgum Hill School")
	w.Person("teacher", "subject_teacher", tenant)
	sample(t, w, `INSERT INTO maple_brought_forward (page, measure, period, amount) VALUES ('institutions', 'change:schools', 'all', 24)
		ON CONFLICT (page, measure, period) DO UPDATE SET amount = 24`,
		`DELETE FROM maple_brought_forward WHERE page = 'institutions' AND measure = 'change:schools'`)

	before := institutionsPage(t, w, admin)
	sample(t, w, `INSERT INTO maple_brought_forward (page, measure, period, amount) VALUES ('institutions', 'region:rw:schools', 'all', 40)
		ON CONFLICT (page, measure, period) DO UPDATE SET amount = maple_brought_forward.amount + 40`,
		`UPDATE maple_brought_forward SET amount = amount - 40 WHERE page = 'institutions' AND measure = 'region:rw:schools' AND period = 'all'`)
	page := institutionsPage(t, w, admin)
	rwanda := func(p map[string]any) float64 {
		for _, r := range p["regions"].([]any) {
			if r.(map[string]any)["code"] == "RW" {
				return r.(map[string]any)["schools"].(float64)
			}
		}
		return 0
	}
	if rwanda(page) != rwanda(before)+40 {
		t.Fatalf("a country's opportunities add what was brought forward: %v then %v", rwanda(before), rwanda(page))
	}
	s := listed(page, "reference", ref)
	if s == nil || s["name"] != "Faith Christian School" || s["stage"] != "Qualified" || s["owner"] != "Alice K." ||
		s["teachers"].(float64) != 3 || s["students"].(float64) != 120 || s["country_code"] != "UG" || s["city"] != "Gulu, Uganda" {
		t.Fatalf("the pipeline school: %v", s)
	}
	ts := listed(page, "reference", fmt.Sprintf("tn-%d", tenant))
	if ts == nil || ts["stage"] != "Active Tenant" || ts["teachers"].(float64) != 1 || !strings.HasPrefix(ts["name"].(string), "Kitgum Hill School") {
		t.Fatalf("a tenant school with no pipeline row shows as an active tenant: %v", ts)
	}
	position := func(ref string) int {
		for n, x := range page["schools"].([]any) {
			if x.(map[string]any)["reference"] == ref {
				return n
			}
		}
		return -1
	}
	if position(ref) > position(fmt.Sprintf("tn-%d", tenant)) {
		t.Fatal("the pipeline comes first, in the order of the schools' numbers, then the tenant schools")
	}
	if page["quota"].(float64) != 1200 {
		t.Fatalf("quota: %v", page["quota"])
	}
	// Other packages' tests add and remove schools on the same database while this one runs, so the count is
	// compared with a page read while the number of active tenants held still.
	for try := 0; ; try++ {
		count := activeTenants(t, w)
		used := institutionsPage(t, w, admin)["quota_used"].(float64)
		if activeTenants(t, w) != count && try < 5 {
			continue
		}
		if used != float64(count) {
			t.Fatalf("quota used: %v, active tenants %v", used, count)
		}
		break
	}
	if page["changes"].(map[string]any)["schools"].(float64) != 24 {
		t.Fatalf("the change from last month is what was brought forward: %v", page["changes"])
	}
	if len(page["growth"].(map[string]any)["months"].([]any)) != 10 || len(page["funnel"].([]any)) != 6 {
		t.Fatalf("the growth trend and the funnel: %v %v", page["growth"], page["funnel"])
	}
}

func TestASchoolMovesOneStageOnAsTheDesignSays(t *testing.T) {
	w := commandWorld(t)
	admin := w.Person("admin", "", 0)
	move := func(ref string) (int, map[string]any) {
		return w.Call(admin, http.MethodPost, institutionsPath+ref+"/advance/", nil)
	}

	thin := prospect(t, w, "Unity Primary School", "Registered", "", 2, 0)
	if code, body := move(thin); code != http.StatusConflict || !strings.Contains(fmt.Sprint(body), "has 2 of 3 active teachers") {
		t.Fatalf("a school with too few teachers isn't contacted yet: %d %v", code, body)
	}

	ref := prospect(t, w, "Cornerstone Academy", "Qualified", "Pro Plan", 6, 0)
	negotiating := func() float64 {
		for _, s := range institutionsPage(t, w, admin)["funnel"].([]any) {
			if s.(map[string]any)["step"] == "negotiation" {
				return s.(map[string]any)["schools"].(float64)
			}
		}
		return -1
	}
	before := negotiating()
	code, body := move(ref)
	if code != http.StatusOK || body["school"].(map[string]any)["stage"] != "In Negotiation" {
		t.Fatalf("schedule demo: %d %v", code, body)
	}
	var events int
	if err := w.Pool.QueryRow(t.Context(), `SELECT count(*) FROM command_school_stage_events e JOIN command_school_pipeline p ON p.id = e.pipeline_id
		WHERE p.reference = $1 AND e.stage = 'In Negotiation' AND e.by_user_id = $2`, ref, admin).Scan(&events); err != nil || events != 1 {
		t.Fatalf("the move is kept for the funnel: %d %v", events, err)
	}
	t.Cleanup(func() {
		_, _ = w.Pool.Exec(context.Background(), `DELETE FROM command_school_stage_events WHERE by_user_id = $1`, admin)
	})
	if after := negotiating(); after != before+1 {
		t.Fatalf("this quarter's funnel counts the move: %v then %v", before, after)
	}

	onboarding := prospect(t, w, "New Life Academy", "Onboarding", "", 4, 0)
	prospect(t, w, "Green Valley Academy", "Active Tenant", "Pro Plan", 8, 0)
	// Other packages' tests open and close schools in the same database, so the quota is plainly full, then plainly not.
	quota(t, w, 1)
	if code, body := move(onboarding); code != http.StatusConflict || !strings.Contains(fmt.Sprint(body), "Tenant quota is full") {
		t.Fatalf("no seat, no activation: %d %v", code, body)
	}
	quota(t, w, activeTenants(t, w)+1000)
	code, body = move(onboarding)
	if code != http.StatusOK || body["school"].(map[string]any)["stage"] != "Active Tenant" || body["school"].(map[string]any)["plan"] != "Standard" {
		t.Fatalf("activation starts the school on Standard: %d %v", code, body)
	}
	if code, body := move(onboarding); code != http.StatusConflict || !strings.Contains(fmt.Sprint(body), "is already an active tenant") {
		t.Fatalf("an active tenant goes no further: %d %v", code, body)
	}
	if code, _ := move("sc-0"); code != http.StatusNotFound {
		t.Fatalf("no such school: %d", code)
	}
}

func TestAnAdminAddsASchoolToThePipeline(t *testing.T) {
	w := commandWorld(t)
	admin := w.Person("admin", "", 0)
	code, body := w.Call(admin, http.MethodPost, institutionsPath, map[string]any{
		"name": "  Mount Elgon Academy ", "city": "Mbale, Uganda", "country_code": "UG", "contact_email": "head@mountelgon.example",
	})
	if code != http.StatusCreated {
		t.Fatalf("add: %d %v", code, body)
	}
	s := body["school"].(map[string]any)
	ref := s["reference"].(string)
	t.Cleanup(func() {
		_, _ = w.Pool.Exec(context.Background(), `DELETE FROM command_school_pipeline WHERE reference = $1`, ref)
	})
	if !strings.HasPrefix(ref, "sc-") || s["name"] != "Mount Elgon Academy" || s["stage"] != "Registered" || s["teachers"].(float64) != 0 || s["owner"] == "—" {
		t.Fatalf("a new school starts registered, owned by whoever added it: %v", s)
	}
	for _, bad := range []map[string]any{
		{"name": " ", "country_code": "UG"},
		{"name": "X School", "country_code": "Uganda"},
		{"name": "X School", "country_code": "UG", "contact_email": "not an email"},
		{"name": "X School", "country_code": "UG", "plan": "Gold"},
	} {
		if code, body := w.Call(admin, http.MethodPost, institutionsPath, bad); code != http.StatusBadRequest {
			t.Fatalf("%v: %d %v", bad, code, body)
		}
	}
}

func TestOnlyMaplesAdminsSeeThePipeline(t *testing.T) {
	w := commandWorld(t)
	teacher := w.Person("teacher", "", 0)
	if code, _ := w.Call(teacher, http.MethodGet, institutionsPath, nil); code != http.StatusForbidden {
		t.Fatalf("a teacher: %d", code)
	}
}
