package site

import (
	"context"
	"net/http"
	"testing"

	"github.com/jackc/pgx/v5/pgtype"

	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

const pricingBody = `{
  "eyebrow": "Pricing",
  "title": "Simple study passes for every",
  "highlight": "learner.",
  "sub": "Start free with sample lessons, then pick a pass.",
  "photo": "test/pricing.png",
  "points": [{"icon": "graduation", "title": "Flexible & affordable", "detail": "Plans for every learner"}],
  "passes": {"title": "Study passes", "sub": "Every pass includes the full catalogue for your curriculum."},
  "free": {"name": "Free", "blurb": "Try Maple with a limited selection of lessons.", "included": ["5 video lessons a month", "Shows ads"]},
  "plans": [
    {"id": "test-pro", "blurb": "Everything you need to learn.", "included": ["All Basic features", "Live classes"], "excluded": ["Private tutor"]},
    {"id": "test-gone", "blurb": "A pass Maple no longer sells.", "included": ["Nothing"]}
  ],
  "also": [
    {"icon": "school", "title": "For schools", "text": "Per-learner pricing.", "href": "/schools", "link": "See school plans"},
    {"icon": "people", "title": "Family discount", "text": "15% off a second child."},
    {"icon": "live", "title": "A script", "text": "Not a page.", "href": "javascript:alert(1)", "link": "Open"}
  ],
  "questions": [{"question": "Can I try before I pay?", "answer": "Yes. Start free."}]
}`

func TestThePricingPageComesFromTheDatabase(t *testing.T) {
	w := newWorld(t)
	ctx := context.Background()
	q := dbgen.New(w.Pool)
	clear := func() {
		c := context.Background()
		_, _ = w.Pool.Exec(c, `DELETE FROM site_content WHERE key = 'pricing'`)
		_, _ = w.Pool.Exec(c, `DELETE FROM access_plans WHERE id LIKE 'test-%'`)
	}
	clear()
	t.Cleanup(clear)

	if code, _ := w.Call(0, http.MethodGet, "/api/v1/site/pricing/", nil); code != http.StatusNotFound {
		t.Fatalf("no pricing written yet: want 404, got %d", code)
	}

	for i, p := range []dbgen.UpsertAccessPlanParams{
		{ID: "test-basic", Payer: "learner", Name: "Basic", Tier: pgtype.Text{String: "basic", Valid: true}, MonthlyMinor: 60000, Blurb: "Its own blurb.", Features: []string{"Recorded lessons"}},
		{ID: "test-pro", Payer: "learner", Name: "Pro Study Pass", Tier: pgtype.Text{String: "pro", Valid: true}, MonthlyMinor: 90000, Popular: true, Features: []string{"Unused"}},
		{ID: "test-school", Payer: "school", Name: "School Standard", MonthlyMinor: 3000},
	} {
		p.Currency = "UGX"
		p.Position = int32(-100 + i) // ahead of any plans already in the database
		if p.Features == nil {
			p.Features = []string{}
		}
		if err := q.UpsertAccessPlan(ctx, p); err != nil {
			t.Fatal(err)
		}
	}
	if _, err := w.Pool.Exec(ctx, `INSERT INTO site_content (key, body) VALUES ('pricing', $1)`, pricingBody); err != nil {
		t.Fatal(err)
	}

	code, page := w.Call(0, http.MethodGet, "/api/v1/site/pricing/", nil)
	if code != http.StatusOK {
		t.Fatalf("a visitor reads the pricing page without signing in: %d %v", code, page)
	}
	if page["title"] != "Simple study passes for every" || page["highlight"] != "learner." || page["photo_url"] != AssetPrefix+"test/pricing.png" {
		t.Errorf("the hero, its picture as a URL: %v", page)
	}
	if pts := page["points"].([]any); len(pts) != 1 || pts[0].(map[string]any)["title"] != "Flexible & affordable" {
		t.Errorf("the value points: %v", pts)
	}
	if p := page["passes"].(map[string]any); p["title"] != "Study passes" {
		t.Errorf("the passes heading: %v", p)
	}

	plans := page["plans"].([]any)
	if len(plans) < 3 {
		t.Fatalf("the free card and the learner passes: %v", plans)
	}
	free := plans[0].(map[string]any)
	if free["id"] != "free" || free["name"] != "Free" || free["monthly_minor"] != float64(0) || free["currency"] != "UGX" || free["popular"] != false {
		t.Errorf("the free card comes first at no cost: %v", free)
	}
	if in := free["included"].([]any); len(in) != 2 || in[1] != "Shows ads" || len(free["excluded"].([]any)) != 0 {
		t.Errorf("what the free card lists: %v", free)
	}
	basic := plans[1].(map[string]any)
	if basic["id"] != "test-basic" || basic["monthly_minor"] != float64(60000) || basic["blurb"] != "Its own blurb." {
		t.Errorf("a pass with no copy of its own keeps the plan's blurb: %v", basic)
	}
	if in := basic["included"].([]any); len(in) != 1 || in[0] != "Recorded lessons" || len(basic["excluded"].([]any)) != 0 {
		t.Errorf("…and lists the plan's features: %v", basic)
	}
	pro := plans[2].(map[string]any)
	if pro["id"] != "test-pro" || pro["name"] != "Pro Study Pass" || pro["monthly_minor"] != float64(90000) || pro["popular"] != true || pro["blurb"] != "Everything you need to learn." {
		t.Errorf("the price comes from the plan on sale, the words from the page: %v", pro)
	}
	if in, out := pro["included"].([]any), pro["excluded"].([]any); len(in) != 2 || len(out) != 1 || out[0] != "Private tutor" {
		t.Errorf("what the pass includes and leaves out: %v", pro)
	}
	for _, x := range plans {
		if id := x.(map[string]any)["id"]; id == "test-gone" || id == "test-school" {
			t.Errorf("only learner passes on sale are shown: %v", id)
		}
	}

	also := page["also"].([]any)
	if len(also) != 3 {
		t.Fatalf("the also-on-Maple cards: %v", also)
	}
	if a := also[0].(map[string]any); a["href"] != "/schools" || a["link"] != "See school plans" {
		t.Errorf("a card that opens a Maple page: %v", a)
	}
	if a := also[1].(map[string]any); a["href"] != nil || a["link"] != nil {
		t.Errorf("a card with no page to open: %v", a)
	}
	if a := also[2].(map[string]any); a["href"] != nil || a["link"] != nil {
		t.Errorf("a card only ever opens a Maple page: %v", a)
	}
	if qs := page["questions"].([]any); len(qs) != 1 || qs[0].(map[string]any)["answer"] != "Yes. Start free." {
		t.Errorf("the questions about paying: %v", qs)
	}
}
