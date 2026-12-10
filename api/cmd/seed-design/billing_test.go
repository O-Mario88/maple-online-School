package main

import (
	"encoding/json"
	"testing"
)

const sampleBilling = `{
  "learner": "Daniel", "today": "31 Oct 2026",
  "current": {"plan": "pro", "cycle": "monthly", "renews": "15 Nov 2026", "autoRenew": true},
  "plans": [
    {"id": "basic", "name": "Basic", "title": "Maple Basic", "monthly": 60000, "blurb": "Recorded lessons.", "long": "Recorded lessons and more.",
     "popular": false, "icon": {"$asset": "src/mock/images/billing/Basic.png"},
     "features": [{"label": "Recorded lessons", "on": true}, {"label": "Live classes", "on": false}]},
    {"id": "pro", "name": "Pro Study Pass", "title": "Maple Pro Study Pass", "monthly": 90000, "blurb": "Live classes.", "long": "Everything in Basic.",
     "popular": true, "icon": {"$asset": "src/mock/images/billing/pro.png"}, "features": [{"label": "Live classes", "on": true}]}
  ],
  "included": ["All core subjects", "Live classes"],
  "credits": {"balance": 75000, "cap": 500000, "packs": [{"amount": 20000}, {"amount": 50000}]},
  "methods": [
    {"id": "visa", "kind": "card", "label": "Visa ending 4242", "sub": "Expires 08/2028", "logo": {"$asset": "src/mock/images/billing/visa.png"}, "primary": true},
    {"id": "mtn", "kind": "mtn", "label": "MTN Mobile Money", "sub": "+256 772 123 456", "logo": {"$asset": "src/mock/images/billing/mtn.png"}, "primary": false}
  ],
  "purchases": [
    {"id": "r-1042", "title": "Pro Study Pass (Monthly)", "amount": 90000, "date": "15 Oct 2026", "method": "Visa", "icon": {"$asset": "src/mock/images/billing/buy-pass.png"}},
    {"id": "r-1024", "title": "Live Bootcamp – Science", "amount": 25000, "date": "15 Sep 2026", "method": "Visa", "icon": {"$asset": "src/mock/images/billing/buy-bootcamp.png"}}
  ],
  "referral": {"reward": 10000, "code": "DANIEL-10K"},
  "icons": {"trophy": {"$asset": "src/mock/images/billing/trophy.png"}, "credits": {"$asset": "src/mock/images/billing/buy-credits.png"}}
}`

func TestTheSampleBillingPageBecomesItsStoredWords(t *testing.T) {
	b, assets, err := billingFromExport(json.RawMessage(sampleBilling), "pro")
	if err != nil {
		t.Fatal(err)
	}
	if len(b.Plans) != 2 || b.Plans[0].ID != "basic" || b.Plans[0].Title != "Maple Basic" || b.Plans[0].Long != "Recorded lessons and more." {
		t.Fatalf("each pass's words, by its plan's id: %+v", b.Plans)
	}
	if f := b.Plans[0].Features; len(f) != 2 || f[1].Label != "Live classes" || f[1].On {
		t.Errorf("the pass's features, with what it leaves out: %+v", f)
	}
	if b.Plans[0].Icon == nil || *b.Plans[0].Icon != "billing/basic.png" || assets["billing/basic.png"] != "src/mock/images/billing/Basic.png" {
		t.Errorf("the pass's icon becomes a site image: %v %v", b.Plans[0].Icon, assets)
	}
	if len(b.Plans[1].Included) != 2 || len(b.Plans[0].Included) != 0 {
		t.Errorf("what the current plan card lists belongs to the sample's current pass: %+v", b.Plans)
	}
	if len(b.Packs) != 2 || b.Packs[1] != 50000 {
		t.Errorf("the top-ups: %v", b.Packs)
	}
	for name, key := range map[string]string{"trophy": "billing/trophy.png", "credits": "billing/buy-credits.png", "pass": "billing/buy-pass.png", "bootcamp": "billing/buy-bootcamp.png"} {
		if b.Icons[name] == nil || *b.Icons[name] != key || assets[key] == "" {
			t.Errorf("icon %s: %v", name, b.Icons[name])
		}
	}
	if b.Logos["card"] == nil || *b.Logos["card"] != "billing/visa.png" || b.Logos["mtn"] == nil || *b.Logos["mtn"] != "billing/mtn.png" {
		t.Errorf("each kind of method's logo: %v", b.Logos)
	}
}
