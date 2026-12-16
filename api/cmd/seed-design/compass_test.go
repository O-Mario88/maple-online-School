package main

import (
	"encoding/json"
	"strings"
	"testing"
)

// A cut-down sample Career Compass in the export's shape (camelCase, pictures as $asset).
const sampleCompass = `{
  "photos": {"hero": {"$asset": "src/mock/images/cc-hero.png"}, "heroPhone": {"$asset": "src/mock/images/cc-hero-phone.png"},
    "assessment": {"$asset": "src/mock/images/cc-assessment.png"}, "interestsHero": {"$asset": "src/mock/images/cc-interests-hero.png"},
    "directoryHero": {"$asset": "src/mock/images/school-network-hero.png"},
    "journey": {"interests": {"$asset": "src/mock/images/cc-journey-interests.png"}},
    "heroes": {"events": {"$asset": "src/mock/images/cc-ev-hero.png"}},
    "art": {"calendar": {"$asset": "src/mock/images/cc-ev-calendar.png"}},
    "interests": {"science": {"$asset": "src/mock/images/cc-interest-science.png"}},
    "careers": {"nurse": {"$asset": "src/mock/images/cc-career-nurse.png"}}},
  "tiles": [{"key": "science", "label": "Science", "photo": {"$asset": "src/mock/images/cc-interest-science.png"}}],
  "areas": [{"id": "health", "label": "Health & Life Sciences", "icon": "pulse"}],
  "learner": {"name": "Aisha", "level": "S.5", "subjects": ["Biology"]},
  "careers": [{"id": "nurse", "title": "Nurse", "field": "Health", "area": "health", "photo": {"$asset": "src/mock/images/cc-career-nurse.png"},
    "icon": "pulse", "overview": "Nurses care for patients.", "responsibilities": ["Monitor patients"], "interests": ["science"],
    "strengths": ["Biology"], "environments": ["hospital"], "essentials": ["Biology"], "oLevel": "Do well in Biology.",
    "pathways": [{"level": "Diploma", "title": "Diploma in Nursing", "years": "3 years"}], "progression": ["Registered nurse"],
    "related": ["Midwife"], "programIds": ["klu-bns"], "market": {"note": "Needed.", "source": "Sample data (illustrative)", "date": "Nov 2026"},
    "advice": {"by": "A nurse (sample)", "text": "Volunteer."}}],
  "universities": [{"id": "kampala-lakes-university", "name": "Kampala Lakes University", "type": "University", "ownership": "Private",
    "students": 18400, "faculties": 7, "town": "Kampala", "photo": {"$asset": "src/mock/images/sn-campus-lakeview.jpg"},
    "crest": {"$asset": "src/mock/images/sn-crest-lakeview.png"}, "about": "Health sciences and engineering.",
    "campuses": ["Main campus, Kampala"], "facilities": ["Library"],
    "verification": {"status": "verified", "source": "NCHE recognised institutions directory", "on": "2026-06-10"}}],
  "programs": [{"id": "klu-bns", "universityId": "kampala-lakes-university", "title": "Bachelor of Nursing Science", "award": "Bachelor",
    "faculty": "Health Sciences", "campus": "Main campus, Kampala", "years": "4 years", "mode": "Full-time", "essentials": ["Biology"],
    "minimum": "Two principal passes at UACE", "feesUGX": 2100000,
    "accreditation": {"status": "accredited", "verifiedOn": "2026-03-01", "evidence": "NCHE program accreditation (sample ref KLU-BNS)"},
    "deadline": "2027-02-28", "scholarshipIds": ["health-futures"]}],
  "scholarships": [{"id": "health-futures", "title": "Health Futures", "provider": "Kampala Lakes University", "amount": "Full tuition",
    "type": "Full tuition", "eligibility": "UACE.", "deadline": "2027-01-31", "level": "Undergraduate", "area": "health",
    "icon": "cap", "tint": "#EAF0F8", "color": "#2D4A6E"}],
  "options": {"interests": ["science"], "strengths": ["Biology"], "environments": ["hospital"]},
  "answers": {"interests": ["science"], "strengths": ["Biology"], "environments": ["hospital"]},
  "preferences": {"real-world": 3, "helping": 2},
  "saved": {"careers": ["nurse"], "programs": ["klu-bns"], "scholarships": ["health-futures"], "scholarshipPlans": ["health-futures"], "communities": ["g1"]},
  "viewed": ["nurse"],
  "actions": [{"id": "a1", "text": "Compare the routes into nursing", "due": "2026-11-20", "done": true}],
  "events": [{"id": "e1", "title": "Open Day", "host": "Kampala Lakes University", "hostKind": "institution", "when": "Sat, Dec 5",
    "date": "2026-12-05", "time": "10:00 AM", "place": "Online", "format": "Virtual", "kind": "Open Day", "area": "health",
    "levels": ["S.5"], "about": "Health programs.", "photo": {"$asset": "src/mock/images/cc-ev-health.png"}, "sponsored": true}],
  "registrations": {"e1": "registered"},
  "communities": [{"id": "g1", "title": "Future Health Workers", "topic": "Healthcare", "field": "Health", "members": 1240,
    "activeThisWeek": 312, "created": "2025-09-01", "mentor": "Sr. Ruth Nansubuga, registered nurse", "about": "Health careers.",
    "tags": ["Nursing"], "latest": "Diploma or degree?", "photo": {"$asset": "src/mock/images/cc-comm-health.png"}, "suggested": false},
    {"id": "g7", "title": "Data & AI Careers", "topic": "Technology", "field": "ICT", "members": 1120, "activeThisWeek": 260,
    "created": "2026-06-01", "mentor": null, "about": "Data.", "tags": [], "latest": "", "photo": null, "suggested": true}],
  "groupSession": {"id": "gs1", "title": "Careers in Healthcare", "host": "Future Health Workers", "date": "2026-11-18",
    "time": "4:00 PM – 5:00 PM", "photo": {"$asset": "src/mock/images/cc-group-session.png"}},
  "counseling": {"included": 2}
}`

func TestTheSampleCareerCompassBecomesTheDirectory(t *testing.T) {
	s, err := compassFromExport(json.RawMessage(sampleCompass))
	if err != nil {
		t.Fatal(err)
	}
	d := s.directory
	if len(d.Careers) != 1 || d.Careers[0].OLevel != "Do well in Biology." || d.Careers[0].Market.Source != "Sample data (illustrative)" {
		t.Fatalf("the sample careers, facts and their source: %+v", d.Careers)
	}
	if d.Careers[0].Photo == nil || *d.Careers[0].Photo != "careers/cc-career-nurse.png" {
		t.Errorf("a career's picture is a site key: %v", d.Careers[0].Photo)
	}
	if d.Photos.Heroes["events"] != "careers/cc-ev-hero.png" || d.Photos.Interests["science"] != "careers/cc-interest-science.png" || d.Photos.DirectoryHero == nil {
		t.Errorf("the page's pictures: %+v", d.Photos)
	}
	if d.Events[0].HostKind != "institution" || !d.Events[0].Sponsored || d.Events[0].Area == nil || *d.Events[0].Area != "health" {
		t.Errorf("a sponsored institution's event: %+v", d.Events[0])
	}
	// Every picture is stored once, from the app's sample images.
	if s.assets["careers/cc-career-nurse.png"] != "src/mock/images/cc-career-nurse.png" || len(s.assets) != 15 {
		t.Errorf("the pictures to store: %v", s.assets)
	}
	if d.Careers[0].ProgramIDs[0] != "klu-bns" {
		t.Errorf("a career names the programs that lead to it: %v", d.Careers[0].ProgramIDs)
	}
	if len(d.Communities) != 2 || d.Communities[0].Members != 1240 || d.Communities[0].ActiveThisWeek != 312 || *d.Communities[0].Photo != "careers/cc-comm-health.png" ||
		d.Communities[1].Mentor != nil || d.Communities[1].Photo != nil || !d.Communities[1].Suggested {
		t.Errorf("the moderated communities, their member counts brought forward: %+v", d.Communities)
	}
	if gs := d.GroupSession; gs == nil || gs.Title != "Careers in Healthcare" || *gs.Photo != "careers/cc-group-session.png" {
		t.Errorf("the next group session: %+v", gs)
	}
	// The learner keeps their careers, programs, scholarships, communities, steps and events.
	m := s.mine
	if len(m.SavedPrograms) != 1 || m.SavedPrograms[0] != "klu-bns" || len(m.Communities) != 1 || m.Communities[0] != "g1" {
		t.Errorf("the design learner's saved programs and communities: %+v", m)
	}
	if len(m.SavedCareers) != 1 || len(m.ScholarshipPlans) != 1 || m.Registrations["e1"] != "registered" || len(m.Actions) != 1 || !m.Actions[0].Done {
		t.Errorf("the design learner's own Career Compass: %+v", m)
	}
	if m.Preferences["real-world"] != 3 {
		t.Errorf("the agree/disagree answers: %v", m.Preferences)
	}
}

func TestTheSampleCareerCompassMustHoldTogether(t *testing.T) {
	broken := strings.Replace(sampleCompass, `"careers": ["nurse"]`, `"careers": ["astronaut"]`, 1)
	if _, err := compassFromExport(json.RawMessage(broken)); err == nil {
		t.Error("a saved career that isn't in the directory: want an error")
	}
	if _, err := compassFromExport(json.RawMessage(`{"careers": []}`)); err == nil {
		t.Error("no careers: want an error")
	}
}

func TestTheSampleUniversitiesBecomeTheDirectorysInstitutions(t *testing.T) {
	s, err := compassFromExport(json.RawMessage(sampleCompass))
	if err != nil {
		t.Fatal(err)
	}
	d := s.directory
	if len(d.Universities) != 1 || d.Universities[0].Name != "Kampala Lakes University" || d.Universities[0].Verification.Status != "verified" {
		t.Fatalf("the sample institutions and their recognition checks: %+v", d.Universities)
	}
	u := d.Universities[0]
	if u.Photo == nil || *u.Photo != "careers/sn-campus-lakeview.jpg" || u.Crest == nil || *u.Crest != "careers/sn-crest-lakeview.png" {
		t.Errorf("an institution's pictures are site keys: %v %v", u.Photo, u.Crest)
	}
	if s.assets["careers/sn-crest-lakeview.png"] != "src/mock/images/sn-crest-lakeview.png" {
		t.Errorf("the crest is stored from the app's sample images: %v", s.assets)
	}
	if len(d.Programs) != 1 {
		t.Fatalf("the sample programs: %+v", d.Programs)
	}
	p := d.Programs[0]
	if p.UniversityID != "kampala-lakes-university" || p.FeesMinor != 210_000_000 || p.Currency != "UGX" || p.ScholarshipIDs[0] != "health-futures" {
		t.Errorf("a program, its fees in minor units and its scholarships: %+v", p)
	}
	if p.Accreditation.VerifiedOn == nil || *p.Accreditation.VerifiedOn != "2026-03-01" {
		t.Errorf("a program's accreditation date: %+v", p.Accreditation)
	}
}

func TestASampleProgramNeedsItsInstitution(t *testing.T) {
	broken := strings.Replace(sampleCompass, `"universityId": "kampala-lakes-university"`, `"universityId": "nowhere"`, 1)
	if _, err := compassFromExport(json.RawMessage(broken)); err == nil {
		t.Error("a program at an institution the sample doesn't list: want an error")
	}
}
