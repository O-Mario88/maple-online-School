package examreg

import (
	"context"
	"fmt"
	"net/http"
	"testing"
)

func (s world) directoryOf(t *testing.T, user int64) map[string]any {
	t.Helper()
	code, res := s.w.Call(user, http.MethodGet, examsURL+"directory/", nil)
	if code != http.StatusOK {
		t.Fatalf("directory: %d %v", code, res)
	}
	return res
}

func directoryEntry(res map[string]any, school int64) map[string]any {
	for _, c := range res["centres"].([]any) {
		if c := c.(map[string]any); id(c["school"]) == school {
			return c
		}
	}
	return nil
}

func TestTheDirectoryListsVerifiedCentresOfEveryCountryWithTheirNumberAndSittingVenue(t *testing.T) {
	s := newWorld(t)
	s.requirement(t)
	ctx := context.Background()
	number := fmt.Sprintf("%08d", s.other)
	for _, q := range []struct {
		sql  string
		args []any
	}{
		{`UPDATE network_profiles SET country = 'Kenya' WHERE school_id = $1`, []any{s.other}},
		{`UPDATE network_exam_centres SET boards = '{KNEC}', exams = '{KCSE}', centre_number = $2 WHERE school_id = $1`, []any{s.other, number}},
		{`INSERT INTO exam_sitting_centres (school_id, code, name, kind, hall, capacity, verified_at)
			VALUES ($1, $2, 'Annex', 'annex', 'Block B', 100, now()), ($1, $3, 'Main Building', 'main', 'Examination Hall B', 300, now())`,
			[]any{s.other, fmt.Sprintf("DA%d", s.other), number}},
	} {
		if _, err := s.w.Pool.Exec(ctx, q.sql, q.args...); err != nil {
			t.Fatalf("%s: %v", q.sql, err)
		}
	}

	res := s.directoryOf(t, s.learner)
	kenyan := directoryEntry(res, s.other)
	if kenyan == nil || kenyan["country"] != "Kenya" || kenyan["board"] != "KNEC" || kenyan["centre_number"] != number || kenyan["slug"] == "" {
		t.Fatalf("the Kenyan centre with its board and number: %v", kenyan)
	}
	if v, _ := kenyan["venue"].(map[string]any); v == nil || v["name"] != "Main Building" || v["hall"] != "Examination Hall B" || v["code"] != number {
		t.Errorf("its main venue: %v", kenyan["venue"])
	}
	ugandan := directoryEntry(res, s.centre)
	if ugandan == nil || ugandan["country"] != "Uganda" || ugandan["board"] != "UNEB" || ugandan["venue"] != nil {
		t.Errorf("the Ugandan centre, its venue null until recorded: %v", ugandan)
	}
	if directoryEntry(res, s.unverified) != nil {
		t.Error("a centre Maple hasn't verified is never listed")
	}
	if year, _ := res["year"].(float64); year <= 0 || int(year) > s.year {
		t.Errorf("the nearest year open for registration: %v", res["year"])
	}
}

func TestTheDirectoryLeavesOutCentresThatAreNotListedOrTakeNoExternalCandidates(t *testing.T) {
	s := newWorld(t)
	ctx := context.Background()
	if directoryEntry(s.directoryOf(t, s.learner), s.centre) == nil {
		t.Fatal("listed to begin with")
	}
	for _, set := range []string{
		`UPDATE network_exam_centres SET external = false WHERE school_id = $1`,
		`UPDATE network_profiles SET published_at = NULL WHERE school_id = $1`,
	} {
		if _, err := s.w.Pool.Exec(ctx, set, s.centre); err != nil {
			t.Fatalf("%s: %v", set, err)
		}
		if c := directoryEntry(s.directoryOf(t, s.learner), s.centre); c != nil {
			t.Errorf("after %q: %v", set, c)
		}
		if _, err := s.w.Pool.Exec(ctx, `UPDATE network_exam_centres SET external = true WHERE school_id = $1`, s.centre); err != nil {
			t.Fatal(err)
		}
	}
	if code, _ := s.w.Call(0, http.MethodGet, examsURL+"directory/", nil); code != http.StatusUnauthorized {
		t.Errorf("signed out: %d", code)
	}
}
