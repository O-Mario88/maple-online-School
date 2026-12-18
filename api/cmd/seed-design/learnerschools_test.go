package main

import (
	"encoding/json"
	"math"
	"testing"
)

const sampleSchoolNetworkJSON = `{
  "schools": [
    {"id": "lakeview", "name": "Lakeview International School", "district": "Kampala", "km": 12, "rating": 4.8, "reviews": 286,
     "levels": ["O-Level", "A-Level"], "stay": "Day & Boarding", "mode": "Physical", "programs": ["Sciences", "Arts"], "views": 5200,
     "photo": {"$asset": "assets/images/mock/sn-school-lakeview.png"}, "crest": {"$asset": "assets/images/mock/sn-crest-lakeview.png"}},
    {"id": "maple-online", "name": "Maple Online Academy", "district": "Kampala", "km": 0, "rating": 4.6, "reviews": 521,
     "levels": ["O-Level", "A-Level"], "stay": "Day", "mode": "Online", "programs": ["STEM", "ICT"], "views": 6100,
     "photo": {"$asset": "assets/images/mock/sn-school-online.png"}, "crest": {"$asset": "assets/images/maple-leaf.png"}}
  ],
  "prefs": {"district": "Kampala", "curriculum": "UNEB", "level": "A-Level", "stay": "Day & Boarding", "subjects": ["STEM"]},
  "saved": ["lakeview"]
}`

func haversine(a, b latLng) float64 {
	rad := func(d float64) float64 { return d * math.Pi / 180 }
	dLat, dLng := rad(b.lat-a.lat), rad(b.lng-a.lng)
	h := math.Sin(dLat/2)*math.Sin(dLat/2) + math.Cos(rad(a.lat))*math.Cos(rad(b.lat))*math.Sin(dLng/2)*math.Sin(dLng/2)
	return 2 * earthRadiusKm * math.Asin(math.Sqrt(h))
}

func TestTheSampleSchoolCardsKeepTheDesignsReviewsPicturesAndDistances(t *testing.T) {
	net, err := schoolCardsFromExport(json.RawMessage(sampleSchoolNetworkJSON))
	if err != nil {
		t.Fatal(err)
	}
	if len(net.Schools) != 2 || net.Saved[0] != "lakeview" || *net.Prefs.District != "Kampala" || net.Prefs.Subjects[0] != "STEM" {
		t.Fatalf("the schools, the learner's choices and saves: %+v", net)
	}
	lake := net.Schools[0]
	if lake.ratingPoints() != 1373 || math.Round(float64(lake.ratingPoints())/float64(lake.Reviews)*10)/10 != 4.8 {
		t.Errorf("the stars add up to the design's rating: %d", lake.ratingPoints())
	}
	if lake.photoKey() != "network/sn-school-lakeview.png" || lake.crestKey() != "network/sn-crest-lakeview.png" {
		t.Errorf("the pictures' keys: %s %s", lake.photoKey(), lake.crestKey())
	}
	centre := latLng{0.3136, 32.5811}
	toward := latLng{-1.2486, 29.9899}
	for _, km := range []float64{12, 38, 82, 266, 410} {
		at := placeFrom(centre, toward, km)
		if got := math.Round(haversine(centre, at)); got != km {
			t.Errorf("a campus placed %v km away is %v km away", km, got)
		}
	}
	if net.Schools[1].placed() {
		t.Errorf("an online school has no campus to place")
	}
}

// The directory lists the network profile's school too, but its record is the profile's (profileschool.go): the
// directory's sample card for it is the profile school as the directory draws it, so the cards leave it alone.
func TestTheProfileSchoolsCardLeavesItsRecordAlone(t *testing.T) {
	raw := json.RawMessage(`{"schools": [
	  {"id": "lakeview", "district": "Kampala", "km": 12, "rating": 4.8, "reviews": 286, "mode": "Physical"},
	  {"id": "riverside-secondary", "district": "Kampala", "km": null, "rating": null, "reviews": 0, "mode": "Physical"}],
	  "prefs": {}, "saved": []}`)
	net, err := schoolCardsFromExport(raw)
	if err != nil {
		t.Fatal(err)
	}
	if len(net.Schools) != 1 || net.Schools[0].ID != "lakeview" {
		t.Errorf("only the directory's own schools: %+v", net.Schools)
	}
}
