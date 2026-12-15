package site

import (
	"context"
	"net/http"
	"strings"
	"testing"

	"github.com/jackc/pgx/v5/pgtype"

	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

const billingBody = `{
  "plans": [
    {"id": "test-pro", "title": "Maple Pro Study Pass", "long": "Everything in Basic, plus live classes.", "icon": "billing/pro.png",
     "features": [{"label": "All Basic features", "on": true}, {"label": "Private tutor", "on": false}],
     "included": ["All core subjects", "Live classes"]},
    {"id": "test-gone", "title": "Gone", "long": "No longer sold.", "features": [{"label": "Nothing", "on": true}]}
  ],
  "packs": [20000, 50000, 100000],
  "icons": {"trophy": "billing/trophy.png", "wallet": "billing/wallet.png", "credits": "billing/credits.png", "pass": "billing/pass.png",
            "bootcamp": "billing/bootcamp.png", "gift": "billing/gift.png", "bolt": "billing/bolt.png", "basic": "billing/basic.png"},
  "logos": {"card": "billing/visa.png", "mtn": "billing/mtn.png", "airtel": "billing/airtel.png"}
}`

func TestTheBillingPagesWordsComeFromTheDatabaseWithTodaysPrices(t *testing.T) {
	w := newWorld(t)
	ctx := context.Background()
	q := dbgen.New(w.Pool)
	clear := func() {
		c := context.Background()
		_, _ = w.Pool.Exec(c, `DELETE FROM site_content WHERE key = 'billing'`)
		_, _ = w.Pool.Exec(c, `DELETE FROM access_plans WHERE id LIKE 'test-%'`)
	}
	clear()
	t.Cleanup(clear)

	if code, _ := w.Call(0, http.MethodGet, "/api/v1/site/billing/", nil); code != http.StatusNotFound {
		t.Fatalf("no billing words yet: want 404, got %d", code)
	}
	for i, p := range []dbgen.UpsertAccessPlanParams{
		{ID: "test-basic", Payer: "learner", Name: "Basic", Tier: pgtype.Text{String: "basic", Valid: true}, MonthlyMinor: 60000, Blurb: "Recorded lessons.", Features: []string{"Recorded lessons", "Past papers"}},
		{ID: "test-pro", Payer: "learner", Name: "Pro Study Pass", Tier: pgtype.Text{String: "pro", Valid: true}, MonthlyMinor: 90000, Popular: true, Blurb: "Live classes.", Features: []string{"Unused"}},
		{ID: "test-school", Payer: "school", Name: "School Standard", MonthlyMinor: 3000, Features: []string{}},
	} {
		p.Currency = "UGX"
		p.Position = int32(-100 + i)
		if err := q.UpsertAccessPlan(ctx, p); err != nil {
			t.Fatal(err)
		}
	}
	if _, err := w.Pool.Exec(ctx, `INSERT INTO site_content (key, body) VALUES ('billing', $1)`, billingBody); err != nil {
		t.Fatal(err)
	}

	code, page := w.Call(0, http.MethodGet, "/api/v1/site/billing/", nil)
	if code != http.StatusOK {
		t.Fatalf("the billing words: %d %v", code, page)
	}
	var plans []map[string]any
	for _, p := range page["plans"].([]any) {
		if strings.HasPrefix(p.(map[string]any)["id"].(string), "test-") {
			plans = append(plans, p.(map[string]any))
		}
	}
	if len(plans) != 2 {
		t.Fatalf("the learner passes on sale, not the school's or one no longer sold: %v", plans)
	}
	basic, pro := plans[0], plans[1]
	if basic["name"] != "Basic" || basic["monthly_ugx"] != 60000.0 || basic["title"] != "Basic" || basic["long"] != "Recorded lessons." || basic["tier"] != "basic" ||
		basic["icon_url"] != AssetPrefix+"billing/basic.png" {
		t.Errorf("a pass without the page's words keeps its own, with its tier's icon: %v", basic)
	}
	if f := basic["features"].([]any); len(f) != 2 || f[0].(map[string]any)["on"] != true {
		t.Errorf("its features, all included: %v", f)
	}
	if inc := basic["included"].([]any); len(inc) != 2 || inc[0] != "Recorded lessons" {
		t.Errorf("what it includes falls back to its features: %v", inc)
	}
	if pro["title"] != "Maple Pro Study Pass" || pro["monthly_ugx"] != 90000.0 || pro["popular"] != true || pro["icon_url"] != AssetPrefix+"billing/pro.png" {
		t.Errorf("a pass with the page's words: %v", pro)
	}
	if f := pro["features"].([]any); len(f) != 2 || f[1].(map[string]any)["label"] != "Private tutor" || f[1].(map[string]any)["on"] != false {
		t.Errorf("the page's feature list, with what isn't included: %v", f)
	}
	if p := page["packs"].([]any); len(p) != 3 || p[0] != 20000.0 {
		t.Errorf("the Study Credits top-ups: %v", p)
	}
	if page["icons"].(map[string]any)["credits"] != AssetPrefix+"billing/credits.png" || page["logos"].(map[string]any)["mtn"] != AssetPrefix+"billing/mtn.png" {
		t.Errorf("the pictures as URLs: %v %v", page["icons"], page["logos"])
	}
}
