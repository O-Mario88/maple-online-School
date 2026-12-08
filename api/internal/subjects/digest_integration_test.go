package subjects

import (
	"crypto/rand"
	"encoding/base64"
	"net/http"
	"testing"
	"time"
)

// A family's weekly digest link (/p/digest/<token>), opened without signing in.

func digestToken(t *testing.T) string {
	t.Helper()
	b := make([]byte, 32)
	if _, err := rand.Read(b); err != nil {
		t.Fatal(err)
	}
	return base64.RawURLEncoding.EncodeToString(b)
}

// thisMonday is the Monday of the school week now falls in.
func thisMonday() time.Time {
	now := time.Now().In(digestZone)
	back := (int(now.Weekday()) + 6) % 7
	return time.Date(now.Year(), now.Month(), now.Day()-back, 0, 0, 0, 0, digestZone)
}

func TestAFamilyOpensTheirChildsWeekFromTheDigestLink(t *testing.T) {
	aw := newActivityWorld(t)
	parent := aw.w.Person("parent", "parent", aw.school)
	aw.w.LinkParent(parent, aw.learner, "approved")
	aw.doWater(t, "further_practice", "Compare with a common denominator first.")
	monday := thisMonday()
	term := aw.w.Term(aw.school)
	aw.exec(`INSERT INTO attendance_dailyregister (record_date, status, created_at, institution_id, student_id, term_id)
		VALUES ($1, 'present', now(), $2, $3, $4), ($5, 'late', now(), $2, $3, $4)`,
		monday, aw.school, aw.learner, term, monday.AddDate(0, 0, 1))
	link := func(student int64, expires time.Duration) string {
		token := digestToken(t)
		aw.exec(`INSERT INTO digest_links (token_hash, parent_id, student_id, week_start, expires_at, created_at)
			VALUES ($1, $2, $3, $4, now() + $5::interval, now() - interval '20 days')`,
			HashDigestToken(token), parent, student, monday, expires.String())
		return token
	}
	token := link(aw.learner, 14*24*time.Hour)

	code, week := aw.w.Call(0, http.MethodGet, "/api/v1/digests/"+token+"/", nil)
	if code != http.StatusOK {
		t.Fatalf("digest = %d %v", code, week)
	}
	if num(week["learner"].(map[string]any)["id"]) != aw.learner || week["week_start"] != monday.Format(dateLayout) {
		t.Errorf("the digest is for %v, week %v", week["learner"], week["week_start"])
	}
	days := list(week["days"])
	if len(days) != schoolDays || days[0]["status"] != "present" || days[1]["status"] != "late" || days[2]["status"] != "" {
		t.Errorf("days = %v, want Monday present, Tuesday late and Wednesday unmarked", days)
	}
	if assessed := list(week["assessed"]); len(assessed) != 1 || assessed[0]["state"] != "assessed" {
		t.Errorf("assessed = %v, want the water activity", assessed)
	}
	if fb := list(week["feedback"]); len(fb) != 1 || fb[0]["feedback"] != "Compare with a common denominator first." {
		t.Errorf("feedback = %v", fb)
	}
	if week["fees"] != nil {
		t.Errorf("fees = %v, want none for a child with no invoice", week["fees"])
	}
	if _, says := week["mastered"]; says {
		t.Errorf("the digest claims mastery: %v", week)
	}

	expired := link(aw.learner, -time.Hour)
	if code, body := aw.w.Call(0, http.MethodGet, "/api/v1/digests/"+expired+"/", nil); code != http.StatusGone || body["code"] != "expired" {
		t.Errorf("an expired link = %d %v", code, body)
	}
	for name, path := range map[string]string{
		"an unknown token": "/api/v1/digests/" + digestToken(t) + "/",
		"a token's shape":  "/api/v1/digests/not-a-token/",
		"another's child":  "/api/v1/digests/" + link(aw.w.Person("student", "student", aw.school), time.Hour) + "/",
	} {
		if code, _ := aw.w.Call(0, http.MethodGet, path, nil); code != http.StatusNotFound {
			t.Errorf("%s = %d, want 404", name, code)
		}
	}
	aw.exec(`UPDATE parent_portal_parentstudentlink SET consent_status = 'revoked'
		WHERE parent_profile_id = (SELECT id FROM accounts_parentprofile WHERE user_id = $1)`, parent)
	if code, _ := aw.w.Call(0, http.MethodGet, "/api/v1/digests/"+token+"/", nil); code != http.StatusNotFound {
		t.Errorf("a link whose parent is no longer approved = %d, want 404", code)
	}
}

func TestGuessingDigestLinksIsSlowedDown(t *testing.T) {
	aw := newActivityWorld(t)
	last := 0
	for range digestAttempts + 1 {
		last, _ = aw.w.Call(0, http.MethodGet, "/api/v1/digests/"+digestToken(t)+"/", nil)
	}
	if last != http.StatusTooManyRequests {
		t.Errorf("after %d tries: want 429, got %d", digestAttempts, last)
	}
}
