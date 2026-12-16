package site

import (
	"context"
	"fmt"
	"net/http"
	"strings"
	"testing"

	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
	"github.com/O-Mario88/maple-online-School/api/internal/testkit"
)

const schoolsBody = `{
  "eyebrow": "For schools & institutions",
  "title": "Better Learning.\nHigher Results.\nHappier Teachers.",
  "highlight": "Results.",
  "sub": "Live classes, schemes of work, past papers and progress tracking for your school.",
  "promises": ["Built on your national curriculum", "Supports in-class and after-school learning"],
  "photo": "test/schools.png",
  "note": "test/schools-note.png",
  "features": [{"icon": "live", "tint": "blue", "title": "Live Classes", "detail": "Expert teachers for every subject"}],
  "calculator": {"title": "Cost Calculator", "sub": "See what Maple costs for your school", "students_label": "Number of students", "students": 300, "button": "Calculate cost", "note": "Prices per learner, billed by term.", "results_title": "Cost a month", "no_students": "Enter how many students your school has.", "per_learner": "per learner"},
  "preview": {"title": "Curriculum Template Preview", "sub": "A glimpse of the schemes of work on Maple.", "scheme_label": "Scheme of work (sample)", "number": "No.", "topic": "Topic", "objectives": "Learning Objectives"},
  "setup": {"title": "Start 15-Minute School Setup", "sub": "Get your school running in 15 minutes.", "steps": [{"title": "Create school account", "detail": "Basic school details"}], "cta": "Start 15-Minute Setup"},
  "demo": {"label": "Book a demo with our team", "href": "https://example.com/demo"},
  "meta": {"title": "Maple for Schools", "description": "Live classes and schemes of work for your school."},
  "photo_label": "A teacher and learners at a laptop",
  "results": {"title": "Real Results for Schools", "rise": "Rise in marks", "active": "Handed in work", "passed": "Marked work passed", "attendance": "Attendance", "basis": "From {learners} learners in {schools} schools on Maple", "basis_one": "From {learners} learners in one school on Maple"},
  "trusted": {"title": "Trusted by Schools", "sub": "Curricula Maple teaches and schools on Maple.", "view_all": {"label": "View all", "href": "/network"}}
}`

// curriculumWorld is a curriculum of its own: a test country with a primary and a secondary level.
type curriculumWorld struct {
	w   *testkit.World
	ids map[string]int64
}

func (c curriculumWorld) insert(t *testing.T, name, query string, args ...any) int64 {
	t.Helper()
	var id int64
	if err := c.w.Pool.QueryRow(context.Background(), query+" RETURNING id", args...).Scan(&id); err != nil {
		t.Fatalf("%s: %v", name, err)
	}
	c.ids[name] = id
	return id
}

func (c curriculumWorld) clear() {
	ctx := context.Background()
	for _, q := range []string{
		`DELETE FROM curriculum_topiccompetency WHERE topic_id IN (SELECT id FROM curriculum_topic WHERE name LIKE 'Test topic%')`,
		`DELETE FROM curriculum_topic WHERE name LIKE 'Test topic%'`,
		`DELETE FROM curriculum_curriculumversion WHERE version_label LIKE 'test-%'`,
		`DELETE FROM curriculum_classlevel WHERE name LIKE 'TT%'`,
		`DELETE FROM curriculum_educationlevel WHERE name LIKE 'Test %'`,
		`DELETE FROM curriculum_curriculumtrack WHERE name LIKE 'Test Board%'`,
		`DELETE FROM curriculum_country WHERE code IN ('ZZ', 'ZY')`,
		`DELETE FROM curriculum_subject WHERE name LIKE 'Test Subject%'`,
	} {
		_, _ = c.w.Pool.Exec(ctx, q)
	}
}

// seed builds TTP7 Test Subject Maths with nine topics (stored out of order), TTP6 Test Subject English
// with one, TTS1 Test Subject English with two, and a closed country whose topics are never shown.
func (c curriculumWorld) seed(t *testing.T) {
	country := c.insert(t, "country", `INSERT INTO curriculum_country (code, name, active) VALUES ('ZZ', 'Testland', true)`)
	closed := c.insert(t, "closed", `INSERT INTO curriculum_country (code, name, active) VALUES ('ZY', 'Closedland', false)`)
	track := c.insert(t, "track", `INSERT INTO curriculum_curriculumtrack (name, country_id) VALUES ('Test Board', $1)`, country)
	closedTrack := c.insert(t, "closedTrack", `INSERT INTO curriculum_curriculumtrack (name, country_id) VALUES ('Test Board Closed', $1)`, closed)
	version := c.insert(t, "version", `INSERT INTO curriculum_curriculumversion (version_label, is_active, release_date, track_id) VALUES ('test-current', true, '2026-01-01', $1)`, track)
	old := c.insert(t, "old", `INSERT INTO curriculum_curriculumversion (version_label, is_active, release_date, track_id) VALUES ('test-old', false, '2020-01-01', $1)`, track)
	// Secondary is stored first; the page still lists Primary first, by its classes' grades.
	secondary := c.insert(t, "secondary", `INSERT INTO curriculum_educationlevel (name, track_id, is_primary) VALUES ('Test Secondary', $1, false)`, track)
	primary := c.insert(t, "primary", `INSERT INTO curriculum_educationlevel (name, track_id, is_primary) VALUES ('Test Primary', $1, true)`, track)
	closedLevel := c.insert(t, "closedLevel", `INSERT INTO curriculum_educationlevel (name, track_id, is_primary) VALUES ('Test Closed', $1, true)`, closedTrack)
	p6 := c.insert(t, "p6", `INSERT INTO curriculum_classlevel (name, level_id, internal_canonical_grade) VALUES ('TTP6', $1, 6)`, primary)
	p7 := c.insert(t, "p7", `INSERT INTO curriculum_classlevel (name, level_id, internal_canonical_grade) VALUES ('TTP7', $1, 7)`, primary)
	s1 := c.insert(t, "s1", `INSERT INTO curriculum_classlevel (name, level_id, internal_canonical_grade) VALUES ('TTS1', $1, 8)`, secondary)
	cl := c.insert(t, "cl", `INSERT INTO curriculum_classlevel (name, level_id, internal_canonical_grade) VALUES ('TTC1', $1, 1)`, closedLevel)
	maths := c.insert(t, "maths", `INSERT INTO curriculum_subject (name, code) VALUES ('Test Subject Maths', 'TSM')`)
	english := c.insert(t, "english", `INSERT INTO curriculum_subject (name, code) VALUES ('Test Subject English', 'TSE')`)

	for order := 9; order >= 1; order-- {
		c.insert(t, fmt.Sprintf("maths%d", order), `INSERT INTO curriculum_topic (name, "order", class_level_id, subject_id) VALUES ($1, $2, $3, $4)`,
			fmt.Sprintf("Test topic maths %d", order), order, p7, maths)
	}
	c.insert(t, "p6english", `INSERT INTO curriculum_topic (name, "order", class_level_id, subject_id) VALUES ('Test topic p6 english', 1, $1, $2)`, p6, english)
	c.insert(t, "s1english2", `INSERT INTO curriculum_topic (name, "order", class_level_id, subject_id) VALUES ('Test topic s1 english 2', 2, $1, $2)`, s1, english)
	c.insert(t, "s1english1", `INSERT INTO curriculum_topic (name, "order", class_level_id, subject_id) VALUES ('Test topic s1 english 1', 1, $1, $2)`, s1, english)
	c.insert(t, "closedTopic", `INSERT INTO curriculum_topic (name, "order", class_level_id, subject_id) VALUES ('Test topic closed', 1, $1, $2)`, cl, maths)

	first := c.ids["maths1"]
	c.insert(t, "obj1", `INSERT INTO curriculum_topiccompetency (description, curriculum_version_id, topic_id) VALUES ('Order whole numbers', $1, $2)`, version, first)
	c.insert(t, "obj2", `INSERT INTO curriculum_topiccompetency (description, curriculum_version_id, topic_id) VALUES ('Round to the nearest ten', $1, $2)`, version, first)
	c.insert(t, "objOld", `INSERT INTO curriculum_topiccompetency (description, curriculum_version_id, topic_id) VALUES ('An outcome from the old version', $1, $2)`, old, first)
}

func TestTheSchoolsPageComesFromTheDatabase(t *testing.T) {
	w := newWorld(t)
	ctx := context.Background()
	q := dbgen.New(w.Pool)
	cw := curriculumWorld{w: w, ids: map[string]int64{}}
	clear := func() {
		c := context.Background()
		_, _ = w.Pool.Exec(c, `DELETE FROM site_content WHERE key = 'schools'`)
		_, _ = w.Pool.Exec(c, `DELETE FROM access_plans WHERE id LIKE 'test-%'`)
		cw.clear()
	}
	clear()
	t.Cleanup(clear)

	if code, _ := w.Call(0, http.MethodGet, "/api/v1/site/schools/", nil); code != http.StatusNotFound {
		t.Fatalf("no schools page written yet: want 404, got %d", code)
	}

	for i, p := range []dbgen.UpsertAccessPlanParams{
		{ID: "test-school-plus", Payer: "school", Name: "School Plus", MonthlyMinor: 5000, Blurb: "Live classes for every class."},
		{ID: "test-school-standard", Payer: "school", Name: "School Standard", MonthlyMinor: 3000, Blurb: "Lessons, past papers and tracking."},
		{ID: "test-learner", Payer: "learner", Name: "Basic", MonthlyMinor: 60000},
	} {
		p.Currency = "UGX"
		p.Features = []string{}
		p.Position = int32(-100 + 2 - i) // Standard before Plus, ahead of any plans already in the database
		if err := q.UpsertAccessPlan(ctx, p); err != nil {
			t.Fatal(err)
		}
	}
	cw.seed(t)
	if _, err := w.Pool.Exec(ctx, `INSERT INTO site_content (key, body) VALUES ('schools', $1)`, schoolsBody); err != nil {
		t.Fatal(err)
	}

	code, page := w.Call(0, http.MethodGet, "/api/v1/site/schools/", nil)
	if code != http.StatusOK {
		t.Fatalf("a visitor reads the schools page without signing in: %d %v", code, page)
	}
	if page["highlight"] != "Results." || page["photo_url"] != AssetPrefix+"test/schools.png" || page["note_url"] != AssetPrefix+"test/schools-note.png" {
		t.Errorf("the hero, its pictures as URLs: %v", page)
	}
	if ps := page["promises"].([]any); len(ps) != 2 {
		t.Errorf("the hero's promises: %v", ps)
	}
	if fs := page["features"].([]any); len(fs) != 1 || fs[0].(map[string]any)["title"] != "Live Classes" {
		t.Errorf("the feature tiles: %v", fs)
	}
	if c := page["calculator"].(map[string]any); c["students"] != float64(300) || c["title"] != "Cost Calculator" {
		t.Errorf("the calculator's words and starting number: %v", c)
	}
	if s := page["setup"].(map[string]any); s["cta"] != "Start 15-Minute Setup" || len(s["steps"].([]any)) != 1 {
		t.Errorf("the setup card: %v", s)
	}
	if page["demo"] != nil {
		t.Errorf("a demo link only ever opens a Maple page: %v", page["demo"])
	}
	if m := page["meta"].(map[string]any); m["title"] != "Maple for Schools" || m["description"] == "" || page["photo_label"] != "A teacher and learners at a laptop" {
		t.Errorf("the page's title, description and the photo's label come from its stored words: %v %v", m, page["photo_label"])
	}
	if c := page["calculator"].(map[string]any); c["results_title"] != "Cost a month" || c["no_students"] == "" || c["per_learner"] != "per learner" {
		t.Errorf("the calculator's result words: %v", c)
	}
	if pv := page["preview"].(map[string]any); pv["scheme_label"] != "Scheme of work (sample)" || pv["number"] != "No." || pv["topic"] != "Topic" || pv["objectives"] != "Learning Objectives" {
		t.Errorf("the preview's table words: %v", pv)
	}

	plans := page["plans"].([]any)
	if len(plans) < 2 {
		t.Fatalf("the school plans on sale: %v", plans)
	}
	standard, plus := plans[0].(map[string]any), plans[1].(map[string]any)
	if standard["id"] != "test-school-standard" || standard["monthly_minor"] != float64(3000) || standard["currency"] != "UGX" || standard["blurb"] != "Lessons, past papers and tracking." {
		t.Errorf("each plan's price per learner comes from the plan on sale, in its order: %v", standard)
	}
	if plus["id"] != "test-school-plus" || plus["monthly_minor"] != float64(5000) {
		t.Errorf("the second plan: %v", plus)
	}
	for _, x := range plans {
		if x.(map[string]any)["id"] == "test-learner" {
			t.Errorf("only school plans are shown: %v", x)
		}
	}

	var mine []map[string]any
	for _, x := range page["schemes"].([]any) {
		s := x.(map[string]any)
		if s["track"] == "Test Board Closed" {
			t.Errorf("a closed country's curriculum is never shown: %v", s)
		}
		if s["track"] == "Test Board" {
			mine = append(mine, s)
		}
	}
	if len(mine) != 2 {
		t.Fatalf("one sample scheme for each level with topics: %v", mine)
	}
	primary, secondary := mine[0], mine[1]
	if primary["classes"] != "TTP6–TTP7" || secondary["classes"] != "TTS1" {
		t.Errorf("each level names its first and last class: %v, %v", primary["classes"], secondary["classes"])
	}
	if primary["level"] != "Test Primary" || primary["country"] != "Testland" || primary["class"] != "TTP7" || primary["subject"] != "Test Subject Maths" {
		t.Errorf("a level's sample is its class and subject with the most topics, levels in grade order: %v", primary)
	}
	topics := primary["topics"].([]any)
	if len(topics) != 8 {
		t.Fatalf("a sample shows at most eight topics: %d", len(topics))
	}
	for i, x := range topics {
		tp := x.(map[string]any)
		if tp["position"] != float64(i+1) || tp["title"] != fmt.Sprintf("Test topic maths %d", i+1) {
			t.Errorf("topics in the curriculum's order: %v", tp)
		}
	}
	if obj := topics[0].(map[string]any)["objectives"].([]any); len(obj) != 2 || obj[0] != "Order whole numbers" || obj[1] != "Round to the nearest ten" {
		t.Errorf("a topic's objectives are its competencies in the current version: %v", obj)
	}
	if obj := topics[1].(map[string]any)["objectives"].([]any); len(obj) != 0 {
		t.Errorf("a topic without competencies lists none: %v", obj)
	}
	if secondary["level"] != "Test Secondary" || secondary["class"] != "TTS1" || secondary["subject"] != "Test Subject English" {
		t.Errorf("the secondary sample: %v", secondary)
	}
	if st := secondary["topics"].([]any); len(st) != 2 || st[0].(map[string]any)["title"] != "Test topic s1 english 1" {
		t.Errorf("the secondary sample's topics: %v", st)
	}
}

func TestSchemesKeepCountriesApartWhenTracksAndLevelsShareNames(t *testing.T) {
	row := func(country, topic string, position int32) dbgen.SiteSchemeTopicsRow {
		return dbgen.SiteSchemeTopicsRow{Track: "IGCSE", Country: country, Level: "Secondary", ClassName: "Year 10", Subject: "Maths", Topic: topic, Position: position}
	}
	got := schemes([]dbgen.SiteSchemeTopicsRow{row("Kenya", "Sets", 1), row("Kenya", "Ratio", 2), row("Uganda", "Vectors", 1)})
	if len(got) != 2 {
		t.Fatalf("schemes = %d, want one for each country: %+v", len(got), got)
	}
	if got[0].Country != "Kenya" || len(got[0].Topics) != 2 || got[1].Country != "Uganda" || len(got[1].Topics) != 1 {
		t.Fatalf("schemes mixed the countries' topics: %+v", got)
	}
	if got[1].Topics[0].Objectives == nil {
		t.Fatal("a topic with no objectives should list none, not null")
	}
}

// networkSchool lists a school on the School Network: open or closed, verified or not, published or not.
func networkSchool(t *testing.T, w *testkit.World, name, town string, learners int, open, verified, published bool) {
	t.Helper()
	ctx := context.Background()
	slug := "test-trusted-" + strings.ToLower(town)
	var id int64
	if err := w.Pool.QueryRow(ctx, `INSERT INTO institutions_institution (name, slug, logo, primary_color, secondary_color, country_code, curriculum_track,
		  subscription_plan, is_active, created_at, grade_offerings, school_level, in_grace_period)
		VALUES ($1, $2, '', '', '', 'UG', '', 'basic', $3, now(), '[]', '', false) RETURNING id`, name, slug, open).Scan(&id); err != nil {
		t.Fatal(err)
	}
	if _, err := w.Pool.Exec(ctx, `INSERT INTO network_profiles (school_id, slug, town, district, stay, mode, blurb, learners, verified_at, published_at)
		VALUES ($1, $2, $3, '', 'Day', 'Physical', '', $4, CASE WHEN $5::bool THEN now() END, CASE WHEN $6::bool THEN now() END)`,
		id, slug, town, learners, verified, published); err != nil {
		t.Fatal(err)
	}
}

func TestTheTrustedStripListsCurriculaThenListedNetworkSchools(t *testing.T) {
	w := newWorld(t)
	ctx := context.Background()
	cw := curriculumWorld{w: w, ids: map[string]int64{}}
	clear := func() {
		c := context.Background()
		_, _ = w.Pool.Exec(c, `DELETE FROM network_profiles WHERE slug LIKE 'test-trusted-%'`)
		_, _ = w.Pool.Exec(c, `DELETE FROM institutions_institution WHERE slug LIKE 'test-trusted-%'`)
		cw.clear()
	}
	clear()
	t.Cleanup(clear)
	cw.seed(t)
	networkSchool(t, w, "Test Trusted Listed", "Listedtown", 900000, true, true, true)
	networkSchool(t, w, "Test Trusted Smaller", "Smalltown", 800000, true, true, true)
	networkSchool(t, w, "Test Trusted Unverified", "Unverifiedtown", 950000, true, false, true)
	networkSchool(t, w, "Test Trusted Unpublished", "Unpublishedtown", 950000, true, true, false)
	networkSchool(t, w, "Test Trusted Closed", "Closedtown", 950000, false, true, true)

	rows, err := dbgen.New(w.Pool).SiteTrusted(ctx, trustedItems)
	if err != nil {
		t.Fatal(err)
	}
	var names []string
	board, listed, smaller := -1, -1, -1
	for i, r := range rows {
		names = append(names, r.Name)
		switch {
		case r.Kind == "curriculum" && r.Name == "Test Board" && r.Detail == "Testland":
			board = i
		case r.Kind == "school" && r.Name == "Test Trusted Listed" && r.Detail == "Listedtown":
			listed = i
		case r.Kind == "school" && r.Name == "Test Trusted Smaller":
			smaller = i
		case r.Name == "Test Board Closed" || strings.HasPrefix(r.Name, "Test Trusted U") || r.Name == "Test Trusted Closed":
			t.Errorf("%s is not open, verified and published: %v", r.Name, names)
		}
	}
	if board < 0 || listed < 0 || smaller < 0 {
		t.Fatalf("the open country's board and the listed schools: %v", names)
	}
	if board > listed || listed > smaller {
		t.Errorf("curricula first, then schools with the most learners first: %v", names)
	}
	if len(rows) > trustedItems {
		t.Errorf("at most %d items: %d", trustedItems, len(rows))
	}
}

func TestTrustedStripNeedsItsWordsAndAnItem(t *testing.T) {
	words := StoredTrusted{Title: "Trusted by Schools", Sub: "Schools on Maple.", ViewAll: &SiteLink{Label: "View all", Href: "/network"}}
	rows := []dbgen.SiteTrustedRow{{Kind: "curriculum", Name: "NCDC", Detail: "Uganda"}, {Kind: "school", Name: "Greenhill Academy", Detail: "Jinja"}}
	got := trusted(words, rows)
	if got == nil || got.Title != "Trusted by Schools" || len(got.Items) != 2 || got.Items[1] != (TrustedItem{Kind: "school", Name: "Greenhill Academy", Detail: "Jinja"}) {
		t.Fatalf("the strip with its items: %+v", got)
	}
	if got.ViewAll == nil || got.ViewAll.Href != "/network" {
		t.Errorf("view all opens the network: %+v", got.ViewAll)
	}
	if away := trusted(StoredTrusted{Title: "T", ViewAll: &SiteLink{Label: "View all", Href: "https://example.com"}}, rows); away.ViewAll != nil {
		t.Errorf("view all only ever opens a Maple page: %+v", away.ViewAll)
	}
	if trusted(StoredTrusted{}, rows) != nil || trusted(words, nil) != nil {
		t.Error("no strip without its title or without an item")
	}
}

func TestResultsBasisNamesTheLearnersAndSchoolsBehindTheFigures(t *testing.T) {
	words := StoredResults{Title: "Real Results", Basis: "From {learners} learners in {schools} schools on Maple", BasisOne: "From {learners} learners in one school on Maple"}
	if got := schoolResults(words, dbgen.SiteSchoolResultsRow{Learners: 1200, Schools: 6}); got == nil || got.Basis != "From 1,200 learners in 6 schools on Maple" {
		t.Errorf("basis = %+v", got)
	}
	if got := schoolResults(words, dbgen.SiteSchoolResultsRow{Learners: 40, Schools: 1}); got == nil || got.Basis != "From 40 learners in one school on Maple" {
		t.Errorf("one school's basis = %+v", got)
	}
}
