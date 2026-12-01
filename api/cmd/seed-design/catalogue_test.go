package main

import (
	"encoding/json"
	"testing"
)

const sampleCatalogue = `[
  {"id": "k1", "popularity": 12, "photo": {"$asset": "src/mock/images/explore-1.jpg"}, "face": {"$asset": "src/mock/images/explore-teacher-1.png"},
   "kind": "course", "title": "Mathematics Complete Subject", "board": "UNEB", "country": "Uganda", "level": "Upper secondary", "subject": "Mathematics",
   "teacher": "Mr. James Kato", "rating": 4.8, "reviews": 2100, "priceUGX": 120000, "wasUGX": 160000, "meta": "UNEB • S4–S6", "tint": "#223A58"},
  {"id": "k3", "popularity": 10, "photo": {"$asset": "src/mock/images/explore-3.jpg"}, "face": {"$asset": "src/mock/images/explore-teacher-3.png"},
   "kind": "paper", "title": "KCSE Past Papers (2010–2024)", "board": "KCSE", "country": "Kenya", "level": "Upper secondary", "subject": "Mathematics",
   "teacher": "Maple Editorial Team", "rating": 4.7, "reviews": 3200, "priceUGX": 30000, "meta": "Form 4", "tint": "#253553"},
  {"id": "k9", "popularity": 4, "photo": {"$asset": "src/mock/images/explore-3.jpg"}, "face": {"$asset": "src/mock/images/explore-teacher-3.png"},
   "kind": "paper", "title": "KCSE Past Papers (2010–2024)", "board": "UNEB", "country": "Uganda", "level": "Primary", "subject": "Mathematics",
   "teacher": "Maple Editorial Team", "rating": 4.8, "reviews": 2600, "priceUGX": 20000, "meta": "Primary 7", "tint": "#253553"}
]`

func TestTheSampleCatalogueBecomesCatalogueItems(t *testing.T) {
	c, err := catalogueFromExport(json.RawMessage(sampleCatalogue))
	if err != nil {
		t.Fatal(err)
	}
	if len(c.items) != 3 {
		t.Fatalf("every sample item: %+v", c.items)
	}
	a := c.items[0]
	if a.slug != "mathematics-complete-subject" || a.kind != "course" || a.board != "UNEB" || a.teacher != "Mr. James Kato" ||
		a.photo != "explore/explore-1.jpg" || a.face != "explore/explore-teacher-1.png" || a.price != 120000 || a.was == nil || *a.was != 160000 ||
		a.popularity != 12 || a.meta != "UNEB • S4–S6" || a.tint != "#223A58" {
		t.Errorf("an item as the design shows it: %+v", a)
	}
	if c.items[1].was != nil {
		t.Errorf("no old price where the design has none: %+v", c.items[1])
	}
	// Two items with the same title still get their own addresses.
	if c.items[1].slug != "kcse-past-papers-2010-2024" || c.items[2].slug != "kcse-past-papers-2010-2024-2" {
		t.Errorf("unique slugs: %s %s", c.items[1].slug, c.items[2].slug)
	}
	// Images once each; ratings and reviews are counted by the API, so none are stored.
	if len(c.assets) != 4 {
		t.Errorf("every image once: %v", c.assets)
	}
}
