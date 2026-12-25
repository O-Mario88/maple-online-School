package main

import (
	"encoding/json"
	"slices"
	"testing"
)

const profileSampleJSON = `{
	"basic": {"name": "Riverside High School", "type": "Secondary School", "ownership": "Private", "established": "2012",
		"registration": "PSS/3421/2012", "country": "Uganda", "district": "Wakiso", "town": "Entebbe",
		"address": "Plot 45, Airport Road, Entebbe", "description": "A school."},
	"exams": {"centre": true, "boards": ["UNEB"], "exams": ["UCE", "UACE"], "external": false, "centreNumber": "U0405"},
	"contact": {"phone": "+256 414 320 112", "email": "admissions@riverside.example", "website": "riverside.maple.school"},
	"preview": {"crest": {"$asset": "assets/images/mock/sn-crest-riverside.png"}}
}`

func TestTheProfileSampleGivesTheListingItsDetailsCentreAndCrest(t *testing.T) {
	var p profileSample
	if err := json.Unmarshal([]byte(profileSampleJSON), &p); err != nil {
		t.Fatal(err)
	}
	d, err := listingDetails(p)
	if err != nil {
		t.Fatal(err)
	}
	if d.schoolType != "Secondary School" || d.ownership != "Private" || d.registration != "PSS/3421/2012" ||
		d.country != "Uganda" || d.address != "Plot 45, Airport Road, Entebbe" {
		t.Errorf("details %+v", d)
	}
	if d.phone != "+256 414 320 112" || d.website != "riverside.maple.school" {
		t.Errorf("contact %+v", d)
	}
	if d.crestKey != "network/sn-crest-riverside.png" || d.crestPath != "assets/images/mock/sn-crest-riverside.png" {
		t.Errorf("crest %q from %q", d.crestKey, d.crestPath)
	}
	if !slices.Equal(d.boards, []string{"UNEB"}) || !slices.Equal(d.exams, []string{"UCE", "UACE"}) || d.external || d.centreNumber != "U0405" {
		t.Errorf("centre %v %v %v %q", d.boards, d.exams, d.external, d.centreNumber)
	}
}

func TestACentreWithoutBoardsIsRefused(t *testing.T) {
	var p profileSample
	if err := json.Unmarshal([]byte(profileSampleJSON), &p); err != nil {
		t.Fatal(err)
	}
	p.Exams.Boards = nil
	if _, err := listingDetails(p); err == nil {
		t.Fatal("an exam centre with no boards was accepted")
	}
}
