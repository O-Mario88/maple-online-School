package recruitment

import (
	"context"
	"fmt"
	"net/http"
	"testing"
)

func (s world) exec(query string, args ...any) {
	s.w.T.Helper()
	if _, err := s.w.Pool.Exec(context.Background(), query, args...); err != nil {
		s.w.T.Fatalf("%s: %v", query, err)
	}
}

func (s world) save(learner int64) {
	s.exec(`INSERT INTO network_saves (user_id, school_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`, learner, s.school)
}

func (s world) get() map[string]any {
	s.w.T.Helper()
	code, page := s.w.Call(s.registrar, http.MethodGet, s.path(""), nil)
	if code != http.StatusOK {
		s.w.T.Fatalf("page: %d %v", code, page)
	}
	return page
}

func (s world) prospect(learner int64) map[string]any {
	for _, v := range s.get()["prospective"].([]any) {
		if row := v.(map[string]any); row["learner"] == float64(learner) {
			return row
		}
	}
	return nil
}

func (s world) invite(who int64, learners ...int64) (int, map[string]any) {
	return s.w.Call(who, http.MethodPost, s.path("invitations/"), map[string]any{"learners": learners})
}

func TestProspectsAreTheLearnersWhoTookAStepTowardsTheSchool(t *testing.T) {
	s := newWorld(t)
	saver, atSchool, own := s.w.Person("student", "", 0), s.w.Person("student", "student", s.other), s.w.Person("student", "student", s.school)
	abroad, returning := s.w.Person("student", "", 0), s.w.Person("student", "student", s.other)
	s.exec(`UPDATE accounts_user SET country_code = 'UG' WHERE id = ANY($1)`, []int64{saver, returning, s.browsing, s.independent})
	s.exec(`UPDATE institutions_institution SET country_code = 'UG' WHERE id = $1`, s.school)
	s.exec(`UPDATE accounts_user SET country_code = 'KE' WHERE id = $1`, abroad)
	s.exec(`UPDATE institutions_institutionmembership SET status = 'inactive' WHERE user_id = $1`, returning)
	for _, l := range []int64{saver, atSchool, own, abroad, returning, s.independent} {
		s.save(l)
	}
	if s.prospect(atSchool) != nil {
		t.Error("another school's learner is not named for saving a school")
	}
	if s.prospect(own) != nil {
		t.Error("the school's own learner is no prospect")
	}
	for _, c := range []struct {
		learner        int64
		stage, context string
	}{
		{saver, "discovery", "independent"}, {abroad, "discovery", "overseas"}, {returning, "discovery", "returning"},
		{s.browsing, "ready", "independent"}, {s.independent, "applied", "independent"}, {s.moving, "applied", "school"},
	} {
		row := s.prospect(c.learner)
		if row == nil || row["stage"] != c.stage || row["context"] != c.context {
			t.Errorf("learner %d should be at %s, %s: %v", c.learner, c.stage, c.context, row)
			continue
		}
		for _, private := range []string{"phone", "email", "date_of_birth"} {
			if _, ok := row[private]; ok {
				t.Errorf("a prospect's %s is never given: %v", private, row)
			}
		}
		if (row["shared"] != nil) != (c.stage == "applied") {
			t.Errorf("only an application that was sent shows what it shares: %v", row)
		}
	}
	if row := s.prospect(s.independent); row["application"] != float64(s.apps[s.independent]) || row["interest"] != "Senior Two (S.2)" {
		t.Errorf("an applicant's application and what they apply for: %v", row)
	}
}

func TestASchoolInvitesAProspectOnceThroughMaple(t *testing.T) {
	s := newWorld(t)
	saver, stranger := s.w.Person("student", "", 0), s.w.Person("student", "", 0)
	s.save(saver)
	if code, _ := s.invite(s.teacher, saver); code != http.StatusForbidden {
		t.Errorf("a teacher can't invite: %d", code)
	}
	for name, who := range map[string][]int64{"nobody": {}, "a learner who took no step": {saver, stranger}, "one who applied": {s.independent}} {
		if code, res := s.invite(s.registrar, who...); code != http.StatusBadRequest {
			t.Errorf("inviting %s is refused: %d %v", name, code, res)
		}
	}
	if s.w.Notes(saver, noteKind)+s.w.Notes(stranger, noteKind) != 0 {
		t.Error("a refused invitation tells nobody")
	}
	if code, res := s.invite(s.registrar, saver, s.browsing); code != http.StatusOK || res["invited"] != float64(2) {
		t.Fatalf("invite: %d %v", code, res)
	}
	if code, res := s.invite(s.registrar, saver); code != http.StatusOK || res["invited"] != float64(0) {
		t.Errorf("a second invitation for the same intake sends nothing: %d %v", code, res)
	}
	if n := s.w.Notes(saver, noteKind); n != 1 {
		t.Errorf("the learner is told once: %d", n)
	}
	var link string
	_ = s.w.Pool.QueryRow(context.Background(), `SELECT link FROM inbox_notifications WHERE user_id = $1 AND kind = $2`, saver, noteKind).Scan(&link)
	if link != fmt.Sprintf("/learn/apply?school=%d", s.school) {
		t.Errorf("the notice opens the school's application: %q", link)
	}
	if row := s.prospect(saver); row["invited_at"] == nil {
		t.Errorf("the page says they were invited: %v", row)
	}
	s.exec(`UPDATE network_profiles SET published_at = NULL WHERE school_id = $1`, s.school)
	other := s.w.Person("student", "", 0)
	s.save(other)
	if code, _ := s.invite(s.registrar, other); code != http.StatusConflict {
		t.Errorf("a school that isn't listed can't invite: %d", code)
	}
}

func TestFiguresAddWhatCameBeforeMaplesRecordsAndCompareTheMonths(t *testing.T) {
	s := newWorld(t)
	s.exec(`INSERT INTO school_recruitment_brought_forward (school_id, day, engaged, applied, offered, declined, enrolled, independent, learners) VALUES
		($1, (now() AT TIME ZONE 'Africa/Kampala')::date, 50, 17, 10, 5, 4, 3, 4), ($1, (now() AT TIME ZONE 'Africa/Kampala')::date - 40, 40, 30, 5, 0, 10, 2, 100), ($1, (now() AT TIME ZONE 'Africa/Kampala')::date - 500, 0, 0, 0, 0, 4, 4, 20)`, s.school)
	s.exec(`INSERT INTO network_profile_views (school_id, day, views) VALUES ($1, (now() AT TIME ZONE 'Africa/Kampala')::date, 100), ($1, (now() AT TIME ZONE 'Africa/Kampala')::date - 40, 50)`, s.school)
	page := s.get()
	funnel, kpis := page["funnel"].(map[string]any), page["kpis"].(map[string]any)
	if funnel["discovery"] != float64(100) || funnel["engaged"] != float64(50) || funnel["applied"] != float64(20) || funnel["admitted"] != float64(10) {
		t.Errorf("the last thirty days, brought forward and recorded together: %v", funnel)
	}
	for key, want := range map[string]float64{
		"external_candidates": 27, "external_candidates_before": 16, "active_enrolments": 124, "active_enrolments_before": 120,
		"conversion_rate": 0.1, "conversion_rate_before": 0.1, "independent_transitions_12m": 5, "independent_transitions_prior_12m": 4,
		"admissions_this_month": 4,
	} {
		if kpis[key] != want {
			t.Errorf("%s: %v, want %v", key, kpis[key], want)
		}
	}
}
