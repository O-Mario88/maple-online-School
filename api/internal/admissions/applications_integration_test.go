package admissions_test

import (
	"fmt"
	"testing"
)

// Fault A67: Admissions counted a School Network application and its Applications list stayed empty.
func TestApplicationsSentToTheSchoolAreListed(t *testing.T) {
	s := setup(t)
	exec(t, s.World, `INSERT INTO network_profiles (school_id, slug, town, district, curricula, levels, stay, mode, blurb, verified_at, published_at)
		VALUES ($1, $2, 'Town', 'Wakiso', '{UNEB}', '{O-Level}', 'Day', 'Physical', 'A test school.', now(), now())`, s.school, fmt.Sprintf("admissions-%d", s.school))
	send := func(status, when string) int64 {
		return scalar(t, s.World, `INSERT INTO network_applications (school_id, user_id, status, shared, consent_text, consented_at, submitted_at, decided_at, decided_by)
			VALUES ($1, $2, $3::text, '{"applying_for":"Senior Two (S.2)","applicant":{"first":"Amara","last":"Okot"}}', 'I agree', now(), now() + $4::text::interval,
				CASE WHEN $3::text <> 'submitted' THEN now() END, CASE WHEN $3::text <> 'submitted' THEN $5::bigint END) RETURNING id`,
			s.school, s.Person("student", "", 0), status, when, s.head)
	}
	offered, waiting := send("admitted", "0 days"), send("submitted", "-100 days")
	answered := send("declined", "-100 days")
	exec(t, s.World, `INSERT INTO network_applications (school_id, user_id) VALUES ($1, $2)`, s.school, s.Person("student", "", 0))

	list := s.page(t, s.head, "")["applications"].([]any)
	got := map[int64]map[string]any{}
	for _, x := range list {
		a := x.(map[string]any)
		got[int64(a["id"].(float64))] = a
	}
	if len(got) != 2 || got[answered] != nil {
		t.Fatalf("this term's applications and those still waiting are listed, never one only started: %v", list)
	}
	if a := got[offered]; a["status"] != "admitted" || a["name"] != "Amara Okot" || a["applying_for"] != "Senior Two (S.2)" || a["reference"] != fmt.Sprintf("AD-%05d", offered) {
		t.Errorf("application = %v", a)
	}
	if got[waiting]["status"] != "submitted" {
		t.Errorf("an application from before the term still waits for its answer: %v", got[waiting])
	}
}
