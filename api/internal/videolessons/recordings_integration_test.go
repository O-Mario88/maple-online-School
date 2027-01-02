package videolessons

import (
	"fmt"
	"net/http"
	"net/url"
	"strings"
	"testing"
)

const pathRecordings = "/api/v1/learner/video-lessons/recordings/"

// held makes a lesson's live class, `days` ago and 40 minutes long, with a replay link of its own unless it is "".
func (v videoWorld) held(lesson int64, days int, replay string) int64 {
	return v.scalar(`INSERT INTO live_sessions_livesession (meeting_link, replay_url, provider, scheduled_start, duration_minutes, capacity, enrolled_count, status, artifact_sync_status, lesson_id)
		VALUES ('https://meet.example/private', NULLIF($3, ''), 'google_meet', now() - make_interval(days => $2), 40, 40, 1, 'scheduled', 'none', $1) RETURNING id`, lesson, days, replay)
}

func (v videoWorld) recordings(user int64, query string) map[string]any {
	v.w.T.Helper()
	code, body := v.w.Call(user, http.MethodGet, pathRecordings+query, nil)
	if code != http.StatusOK {
		v.w.T.Fatalf("GET recordings%s = %d %v", query, code, body)
	}
	return body
}

func titles(body map[string]any) []string {
	out := []string{}
	for _, x := range body["recordings"].([]any) {
		out = append(out, x.(map[string]any)["title"].(string))
	}
	return out
}

func wantTitles(t *testing.T, what string, body map[string]any, want ...string) {
	t.Helper()
	if got := titles(body); fmt.Sprint(got) != fmt.Sprint(want) {
		t.Errorf("%s: %v, want %v", what, got, want)
	}
}

func TestRecordedLiveLessonsAreTheLearnersPastClassesNewestFirst(t *testing.T) {
	v := newVideoWorld(t)
	older := v.lesson(v.maths, "Older class", "published", v.topic, 1, 2400)
	v.held(older, 40, "")
	newer := v.lesson(v.science, "Newer class", "published", 0, 20, 1200)
	v.held(newer, 2, "")
	linked := v.lesson(v.maths, "Class with a link", "published", 0, 10, 0)
	v.held(linked, 20, "https://videos.example/linked")
	v.lesson(v.maths, "A recorded lesson that was never live", "published", 0, 5, 600)
	v.held(v.lesson(v.maths, "Not recorded", "published", 0, 6, 0), 3, "")
	v.held(v.lesson(v.maths, "A draft", "draft", 0, 7, 600), 4, "")
	v.held(v.lesson(v.maths, "Next week's class", "published", 0, 8, 600), -7, "")
	cancelled := v.held(v.lesson(v.maths, "Cancelled", "published", 0, 9, 600), 5, "")
	v.exec(`UPDATE live_sessions_livesession SET status = 'cancelled' WHERE id = $1`, cancelled)
	v.exec(`INSERT INTO lesson_watch_progress (user_id, lesson_id, seconds) VALUES ($1, $2, 1085)`, v.learner, older)
	// Attending a class is not watching its recording.
	v.attended(newer, "present")

	body := v.recordings(v.learner, "")
	wantTitles(t, "newest first", body, "Newer class", "Class with a link", "Older class")
	if body["total"] != float64(3) || body["page"] != float64(1) || body["page_size"] != float64(20) {
		t.Errorf("the count: %v %v %v", body["total"], body["page"], body["page_size"])
	}
	items := body["recordings"].([]any)
	first, link, last := items[0].(map[string]any), items[1].(map[string]any), items[2].(map[string]any)
	if first["lesson"] != float64(newer) || first["subject"] != v.scienceName || first["seconds"] != float64(1200) || first["watched"] != float64(0) ||
		first["done"] != false || first["available"] != true || first["teacher"] == "" || first["held_at"] == "" || first["url"] != nil {
		t.Errorf("a recorded class plays on its lesson's page: %v", first)
	}
	if link["lesson"] != nil || link["url"] != "https://videos.example/linked" || link["seconds"] != float64(2400) {
		t.Errorf("a class with only a link opens the link, as long as the class was: %v", link)
	}
	if last["watched"] != float64(1085) || last["done"] != false {
		t.Errorf("where the learner stopped: %v", last)
	}
	if s := fmt.Sprint(body); strings.Contains(s, "meet.example") {
		t.Error("the meeting link is not for the recordings list")
	}
	if got := fmt.Sprint(body["subjects"]); got != fmt.Sprint([]any{v.mathsName, v.scienceName}) {
		t.Errorf("the subjects to choose from: %v", got)
	}

	wantTitles(t, "one subject", v.recordings(v.learner, "?subject="+url.QueryEscape(v.mathsName)), "Class with a link", "Older class")
	wantTitles(t, "the last 30 days", v.recordings(v.learner, "?days=30"), "Newer class", "Class with a link")
	wantTitles(t, "words in the title", v.recordings(v.learner, "?q=OLDER"), "Older class")
	wantTitles(t, "a percent sign is a character", v.recordings(v.learner, "?q=%25"))
	wantTitles(t, "a page past the end", v.recordings(v.learner, "?page=9"))
	if code, _ := v.w.Call(v.learner, http.MethodGet, pathRecordings+"?days=soon", nil); code != http.StatusBadRequest {
		t.Errorf("days that are no number = %d, want 400", code)
	}
}

func TestRecordedLiveLessonsComeInPages(t *testing.T) {
	v := newVideoWorld(t)
	for i := range 23 {
		v.held(v.lesson(v.maths, fmt.Sprintf("Class %02d", i), "published", 0, 1, 600), i+1, "")
	}
	one, two := v.recordings(v.learner, ""), v.recordings(v.learner, "?page=2")
	if len(titles(one)) != 20 || len(titles(two)) != 3 || one["total"] != float64(23) || two["total"] != float64(23) {
		t.Fatalf("pages of 20: %d and %d of %v", len(titles(one)), len(titles(two)), one["total"])
	}
	if titles(two)[0] != "Class 20" {
		t.Errorf("the second page goes on from the first: %v", titles(two))
	}
}

func TestARecordingTakenDownSaysSoOnlyToThoseWhoHadIt(t *testing.T) {
	v := newVideoWorld(t)
	watched := v.lesson(v.maths, "Watched before it went", "published", 0, 1, 0)
	v.held(watched, 3, "")
	v.exec(`INSERT INTO lesson_watch_progress (user_id, lesson_id, seconds) VALUES ($1, $2, 300)`, v.learner, watched)
	synced := v.held(v.lesson(v.maths, "Recorded by Teams, then removed", "published", 0, 2, 0), 4, "")
	v.exec(`UPDATE live_sessions_livesession SET artifact_sync_status = 'completed', recording_synced_at = now() WHERE id = $1`, synced)
	body := v.recordings(v.learner, "")
	wantTitles(t, "taken down", body, "Watched before it went", "Recorded by Teams, then removed")
	for _, x := range body["recordings"].([]any) {
		if r := x.(map[string]any); r["available"] != false || r["lesson"] != nil || r["url"] != nil {
			t.Errorf("nothing to open: %v", r)
		}
	}
}

func TestBootcampRecordingsAreForThoseEnrolled(t *testing.T) {
	v := newVideoWorld(t)
	camp := v.scalar(`INSERT INTO bootcamps (slug, title, subject, host_id) VALUES ($1, 'Construct Prep', 'Mathematics', $2) RETURNING id`, fmt.Sprintf("camp-%d", v.learner), v.teacher)
	t.Cleanup(func() {
		v.exec(`DELETE FROM bootcamp_enrolments WHERE bootcamp_id = $1`, camp)
		v.exec(`DELETE FROM bootcamp_sessions WHERE bootcamp_id = $1`, camp)
		v.exec(`DELETE FROM bootcamps WHERE id = $1`, camp)
	})
	session := `INSERT INTO bootcamp_sessions (bootcamp_id, position, title, starts_at, minutes, meeting_link, replay_url)
		VALUES ($1, $2, $3, now() + make_interval(days => $4), 40, 'https://meet.example/camp', $5)`
	v.exec(session, camp, 1, "Session 1", -8, "https://videos.example/camp-1")
	v.exec(session, camp, 2, "Session 2", -1, nil)
	v.exec(session, camp, 3, "Session 3", 6, "https://videos.example/camp-3")
	wantTitles(t, "before enrolling", v.recordings(v.learner, ""))
	v.exec(`INSERT INTO bootcamp_enrolments (bootcamp_id, learner_id) VALUES ($1, $2)`, camp, v.learner)
	body := v.recordings(v.learner, "")
	wantTitles(t, "only the recorded session that has been held", body, "Construct Prep: Session 1")
	if r := body["recordings"].([]any)[0].(map[string]any); r["url"] != "https://videos.example/camp-1" || r["subject"] != "Mathematics" {
		t.Errorf("a bootcamp's recording: %v", r)
	}
}

func TestRecordedLiveLessonsAreTheLearnersOwn(t *testing.T) {
	v := newVideoWorld(t)
	v.held(v.lesson(v.maths, "Our class", "published", 0, 1, 600), 2, "")
	other := v.w.Person("student", "student", v.w.School("Another school"))
	wantTitles(t, "a learner of another school", v.recordings(other, ""))
	if code, _ := v.w.Call(v.teacher, http.MethodGet, pathRecordings, nil); code != http.StatusForbidden {
		t.Errorf("a teacher = %d, want 403", code)
	}
	v.exec(`UPDATE classes_classenrollment SET status = 'removed' WHERE student_id = $1 AND enrolled_class_id = $2`, v.learner, v.maths)
	wantTitles(t, "after leaving the class", v.recordings(v.learner, ""))
}

func TestALearnerWithNoPlanIsNotHandedARecordingsLink(t *testing.T) {
	v := newVideoWorld(t)
	v.held(v.lesson(v.maths, "Only a link", "published", 0, 1, 0), 2, "https://videos.example/link")
	lesson := v.lesson(v.maths, "On its page", "published", 0, 2, 600)
	v.held(lesson, 3, "")
	v.exec(`UPDATE accounts_user SET date_joined = now() - interval '90 days' WHERE id = $1`, v.learner)
	items := v.recordings(v.learner, "")["recordings"].([]any)
	link, page := items[0].(map[string]any), items[1].(map[string]any)
	if link["locked"] != true || link["url"] != nil || link["available"] != true {
		t.Errorf("a link without a plan: %v", link)
	}
	if page["locked"] != false || page["lesson"] != float64(lesson) {
		t.Errorf("a lesson's page answers for itself: %v", page)
	}
}
