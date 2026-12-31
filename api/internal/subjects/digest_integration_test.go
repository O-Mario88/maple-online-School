package subjects

import (
	"context"
	"crypto/rand"
	"encoding/base64"
	"fmt"
	"net/http"
	"strings"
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
	var opened bool
	if err := aw.w.Pool.QueryRow(context.Background(), `SELECT opened_at IS NOT NULL FROM digest_links WHERE token_hash = $1`, HashDigestToken(token)).Scan(&opened); err != nil || !opened {
		t.Errorf("the digest was opened: %v %v", opened, err)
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

// mediaOf stores an upload of the given type as the person's own, as the media upload would.
func (aw activityWorld) mediaOf(t *testing.T, owner int64, contentType string) string {
	t.Helper()
	id := aw.scalarText(`INSERT INTO media_files (owner_id, content_type, size_bytes, sha256, storage_key)
		VALUES ($1, $2, 1, 'x', 'test/' || gen_random_uuid()) RETURNING id::text`, owner, contentType)
	t.Cleanup(func() {
		ctx := context.Background()
		for _, q := range []string{`DELETE FROM digest_voice_notes WHERE media_id = $1::uuid`, `DELETE FROM class_photos WHERE media_id = $1::uuid`,
			`DELETE FROM media_files WHERE id = $1::uuid`} {
			_, _ = aw.w.Pool.Exec(ctx, q, id)
		}
	})
	return id
}

func TestTheDigestCarriesTheTeachersVoiceNoteClassPhotosOutcomesAndMarks(t *testing.T) {
	aw := newActivityWorld(t)
	parent := aw.w.Person("parent", "parent", aw.school)
	aw.w.LinkParent(parent, aw.learner, "approved")
	aw.doWater(t, "demonstrating", "Well reasoned.")
	aw.exec(`UPDATE accounts_user SET photo_key = 'people/learner.png' WHERE id = $1`, aw.learner)
	term := aw.w.Term(aw.school)
	aw.exec(`INSERT INTO grading_subjectgrade (formative_score, summative_score, total_score, finalized_at, assigned_class_id, student_id, term_id)
		VALUES (40, 48, 88, now(), $1, $2, $3)`, aw.class, aw.learner, term)
	monday := thisMonday()

	// The learner's teacher leaves the family a voice note; another teacher of the school can't, nor can a sound
	// they didn't upload or a picture go as one.
	voice := aw.mediaOf(t, aw.teacher, "audio/mp4")
	path := fmt.Sprintf("/api/v1/teacher/learners/%d/digest-voice-note/", aw.learner)
	note := map[string]any{"media": voice, "duration_ms": 20000, "transcript": "A fantastic week. Keep encouraging the practice at home."}
	if code, body := aw.w.Call(aw.outsider, http.MethodPut, path, note); code != http.StatusNotFound {
		t.Errorf("a teacher who doesn't teach the learner = %d %v, want 404", code, body)
	}
	picture := aw.mediaOf(t, aw.teacher, "image/jpeg")
	for name, bad := range map[string]map[string]any{
		"a picture":           {"media": picture, "duration_ms": 20000},
		"another's recording": {"media": aw.mediaOf(t, aw.teacher2, "audio/mp4"), "duration_ms": 20000},
		"a silent note":       {"media": voice, "duration_ms": 0},
	} {
		if code, _ := aw.w.Call(aw.teacher, http.MethodPut, path, bad); code != http.StatusBadRequest {
			t.Errorf("%s as a voice note = %d, want 400", name, code)
		}
	}
	if code, body := aw.w.Call(aw.teacher, http.MethodPut, path, note); code != http.StatusOK {
		t.Fatalf("the voice note = %d %v", code, body)
	}

	// The teacher posts a photo of their class; a teacher of another class can't.
	photos := fmt.Sprintf("/api/v1/teacher/classes/%d/photos/", aw.class)
	photo := map[string]any{"media": picture, "caption": "Measuring the water we use", "taken_on": monday.Format(dateLayout)}
	if code, _ := aw.w.Call(aw.teacher2, http.MethodPost, photos, photo); code != http.StatusNotFound {
		t.Errorf("another teacher's class photo = %d, want 404", code)
	}
	if code, _ := aw.w.Call(aw.teacher, http.MethodPost, photos, map[string]any{"media": voice, "caption": "x", "taken_on": monday.Format(dateLayout)}); code != http.StatusBadRequest {
		t.Errorf("a sound as a class photo = %d, want 400", code)
	}
	code, posted := aw.w.Call(aw.teacher, http.MethodPost, photos, photo)
	if code != http.StatusCreated {
		t.Fatalf("the class photo = %d %v", code, posted)
	}
	if code, listed := aw.w.Call(aw.teacher, http.MethodGet, photos, nil); code != http.StatusOK || len(list(listed["photos"])) != 1 {
		t.Errorf("the class's photos = %d %v", code, listed)
	}

	token := digestToken(t)
	aw.exec(`INSERT INTO digest_links (token_hash, parent_id, student_id, week_start, expires_at) VALUES ($1, $2, $3, $4, now() + interval '1 day')`,
		HashDigestToken(token), parent, aw.learner, monday)
	code, week := aw.w.Call(0, http.MethodGet, "/api/v1/digests/"+token+"/", nil)
	if code != http.StatusOK {
		t.Fatalf("digest = %d %v", code, week)
	}
	if week["learner_photo"] != "/api/v1/site/assets/people/learner.png" {
		t.Errorf("learner_photo = %v", week["learner_photo"])
	}
	v, _ := week["voice"].(map[string]any)
	if v == nil || v["transcript"] != note["transcript"] || num(v["duration_ms"]) != 20000 || v["teacher"] == "" ||
		!strings.Contains(fmt.Sprint(v["audio"]), voice) {
		t.Errorf("voice = %v", week["voice"])
	}
	if ps := list(week["photos"]); len(ps) != 1 || ps[0]["caption"] != "Measuring the water we use" || !strings.Contains(fmt.Sprint(ps[0]["photo"]), picture) {
		t.Errorf("photos = %v", week["photos"])
	}
	if cs := list(week["competencies"]); len(cs) != 1 || cs[0]["title"] != "Compares fractions in a real situation" {
		t.Errorf("competencies = %v, want the outcome assessed at Demonstrating", week["competencies"])
	}
	if ms := list(week["marks"]); len(ms) != 1 || ms[0]["score"] != 88.0 {
		t.Errorf("marks = %v, want the term's mark", week["marks"])
	}

	// A parent who doesn't allow photos of their child: a photo the child may be in leaves every family's digest, and
	// another is posted only when the teacher says the child is not in it.
	classmate := aw.w.Person("student", "student", aw.school)
	aw.w.Enrol(aw.class, classmate)
	refusing := aw.w.Person("parent", "parent", aw.school)
	aw.w.LinkParent(refusing, classmate, "approved")
	aw.exec(`INSERT INTO parent_portal_preferences (user_id, allow_photos) VALUES ($1, false)`, refusing)
	inDigest := func() int {
		t.Helper()
		_, week := aw.w.Call(0, http.MethodGet, "/api/v1/digests/"+token+"/", nil)
		return len(list(week["photos"]))
	}
	if n := inDigest(); n != 0 {
		t.Errorf("%d photos that may show a learner whose parent said no are still in the digest", n)
	}
	if code, body := aw.w.Call(aw.teacher, http.MethodPost, photos, photo); code != http.StatusConflict {
		t.Errorf("a photo they may be in = %d %v, want 409", code, body)
	}
	if _, listed := aw.w.Call(aw.teacher, http.MethodGet, photos, nil); len(list(listed["not_allowed"])) != 1 || int64(num(list(listed["not_allowed"])[0]["id"])) != classmate {
		t.Errorf("the teacher isn't told whose parents don't allow photos: %v", listed["not_allowed"])
	}
	photo["not_shown"] = []int64{classmate}
	code, without := aw.w.Call(aw.teacher, http.MethodPost, photos, photo)
	if code != http.StatusCreated || inDigest() != 1 {
		t.Errorf("a photo without them = %d %v, with %d in the digest; want 201 and 1", code, without, inDigest())
	}
	aw.w.Call(aw.teacher, http.MethodDelete, fmt.Sprintf("%s%d/", photos, int64(num(without["id"]))), nil)

	if code, _ := aw.w.Call(aw.teacher, http.MethodDelete, fmt.Sprintf("%s%d/", photos, int64(num(posted["id"]))), nil); code != http.StatusNoContent {
		t.Errorf("deleting the photo = %d", code)
	}
	if _, after := aw.w.Call(0, http.MethodGet, "/api/v1/digests/"+token+"/", nil); len(list(after["photos"])) != 0 {
		t.Errorf("a deleted photo still shows: %v", after["photos"])
	}
}
