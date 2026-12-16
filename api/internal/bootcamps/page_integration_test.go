package bootcamps

import (
	"context"
	"fmt"
	"net/http"
	"testing"
	"time"

	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

func TestVisitorsOpenABootcampPage(t *testing.T) {
	w, q := newWorld(t)
	ctx := context.Background()
	exec := func(sql string, args ...any) {
		t.Helper()
		if _, err := w.Pool.Exec(ctx, sql, args...); err != nil {
			t.Fatalf("%s: %v", sql, err)
		}
	}
	host := w.Person("teacher", "", 0)
	stamp := time.Now().UnixNano()
	slug := fmt.Sprintf("p7-maths-%d", stamp)
	maths, sessions := camp(t, q, host, slug, 40000, 72*time.Hour)
	exec(`INSERT INTO bootcamp_pages (bootcamp_id, badge, title_accent, sub, level_title, level_detail, was_minor, capacity, access,
	        perks, features, about, about_points, for_who, syllabus)
	      VALUES ($1, 'Live bootcamp', 'Exam Prep', 'Master exam techniques.', 'Primary 7', 'UNEB (Uganda)', 60000, 100,
	        'One-time access · Includes recording + materials',
	        '[{"label": "30-day access to recording", "short": "30-day recording", "icon": "clock"}]',
	        '[{"title": "Live Q&A", "detail": "Ask questions in real time", "icon": "chat", "tone": "blue"}]',
	        'An intensive revision session.', '{"Past paper questions","Exam techniques"}', 'Primary 7 learners.',
	        '[{"title": "Fractions", "detail": "Simplify and compare.", "icon": "sparkle", "tone": "orange", "minutes": 20}]')`, maths)
	for range 2 {
		if err := q.Enrol(ctx, dbgen.EnrolParams{BootcampID: maths, LearnerID: w.Person("student", "", 0)}); err != nil {
			t.Fatal(err)
		}
	}
	other, _ := camp(t, q, host, fmt.Sprintf("english-%d", stamp), 30000, 96*time.Hour)
	exec(`INSERT INTO bootcamp_pages (bootcamp_id) VALUES ($1)`, other)
	camp(t, q, host, fmt.Sprintf("no-page-%d", stamp), 30000, 100*time.Hour)
	held, _ := camp(t, q, host, fmt.Sprintf("held-%d", stamp), 30000, -72*time.Hour)
	exec(`INSERT INTO bootcamp_pages (bootcamp_id) VALUES ($1)`, held)
	hidden, _ := camp(t, q, host, fmt.Sprintf("hidden-%d", stamp), 30000, 120*time.Hour)
	exec(`UPDATE bootcamps SET published = false WHERE id = $1`, hidden)

	code, b := w.Call(0, http.MethodGet, "/api/v1/bootcamps/"+slug+"/", nil)
	if code != http.StatusOK {
		t.Fatalf("a visitor opens the bootcamp page: %d %v", code, b)
	}
	bc := b["bootcamp"].(map[string]any)
	if bc["slug"] != slug || bc["price_minor"] != float64(40000) || bc["status"] != "upcoming" || bc["sessions"] != float64(1) || bc["minutes"] != float64(60) {
		t.Errorf("the bootcamp and its schedule: %v", bc)
	}
	if bc["booked"] != float64(2) {
		t.Errorf("seats booked are counted from enrolments: %v", bc["booked"])
	}
	var first time.Time
	if err := w.Pool.QueryRow(ctx, `SELECT starts_at FROM bootcamp_sessions WHERE id = $1`, sessions[0]).Scan(&first); err != nil {
		t.Fatal(err)
	}
	if got, err := time.Parse(time.RFC3339Nano, bc["starts_at"].(string)); err != nil || !got.Equal(first) {
		t.Errorf("it starts with its first session: %v (want %v)", bc["starts_at"], first)
	}
	p := b["page"].(map[string]any)
	if p["badge"] != "Live bootcamp" || p["title_accent"] != "Exam Prep" || p["capacity"] != float64(100) || p["was_minor"] != float64(60000) {
		t.Errorf("what Maple wrote about it: %v", p)
	}
	if len(p["perks"].([]any)) != 1 || len(p["features"].([]any)) != 1 || len(p["syllabus"].([]any)) != 1 || len(p["about_points"].([]any)) != 2 {
		t.Errorf("its lists as written: %v", p)
	}
	if p["photo_url"] != nil {
		t.Errorf("no photo until one is stored: %v", p["photo_url"])
	}
	if tc := b["teacher"].(map[string]any); tc["name"] == "" || tc["verified"] != true {
		t.Errorf("the host from their account: %v", tc)
	}
	more := b["more"].([]any)
	if len(more) != 1 || more[0].(map[string]any)["id"] != float64(other) || more[0].(map[string]any)["seats_left"] != nil {
		t.Errorf("more: other bootcamps with a page still to come, seats only where there is a capacity: %v", more)
	}

	if code, _ := w.Call(0, http.MethodGet, "/api/v1/bootcamps/no-such-camp/", nil); code != http.StatusNotFound {
		t.Errorf("an unknown bootcamp: %d", code)
	}
	if code, _ := w.Call(0, http.MethodGet, fmt.Sprintf("/api/v1/bootcamps/hidden-%d/", stamp), nil); code != http.StatusNotFound {
		t.Errorf("an unpublished bootcamp: %d", code)
	}
	if code, o := w.Call(0, http.MethodGet, fmt.Sprintf("/api/v1/bootcamps/no-page-%d/", stamp), nil); code != http.StatusOK || o["page"] != nil {
		t.Errorf("a bootcamp Maple hasn't written a page for: %d %v", code, o["page"])
	}
}

func TestABootcampFillsUp(t *testing.T) {
	w, q := newWorld(t)
	host := w.Person("teacher", "", 0)
	slug := fmt.Sprintf("full-%d", time.Now().UnixNano())
	id, _ := camp(t, q, host, slug, 0, 72*time.Hour)
	if _, err := w.Pool.Exec(context.Background(), `INSERT INTO bootcamp_pages (bootcamp_id, capacity) VALUES ($1, 2)`, id); err != nil {
		t.Fatal(err)
	}
	path := fmt.Sprintf("/api/v1/bootcamps/%d/enrol/", id)
	for i := range 2 {
		if code, b := w.Call(w.Person("student", "", 0), http.MethodPost, path, nil); code != http.StatusCreated {
			t.Fatalf("learner %d takes a seat: %d %v", i+1, code, b)
		}
	}
	if code, b := w.Call(w.Person("student", "", 0), http.MethodPost, path, nil); code != http.StatusConflict || b["code"] != "full" {
		t.Errorf("no seat left for a third learner: %d %v", code, b)
	}
	if _, b := w.Call(0, http.MethodGet, "/api/v1/bootcamps/"+slug+"/", nil); b["bootcamp"].(map[string]any)["booked"] != float64(2) {
		t.Errorf("still two booked: %v", b["bootcamp"])
	}
}

func TestVisitorsFindTheNextLiveEvent(t *testing.T) {
	w, q := newWorld(t)
	ctx := context.Background()
	host := w.Person("teacher", "", 0)
	stamp := time.Now().UnixNano()
	soon, _ := camp(t, q, host, fmt.Sprintf("next-soon-%d", stamp), 30000, time.Minute)
	if _, err := w.Pool.Exec(ctx, `INSERT INTO bootcamp_pages (bootcamp_id) VALUES ($1)`, soon); err != nil {
		t.Fatal(err)
	}

	code, b := w.Call(0, http.MethodGet, "/api/v1/bootcamps/next/", nil)
	if code != http.StatusOK {
		t.Fatalf("a visitor asks for the next live event: %d %v", code, b)
	}
	// The soonest published bootcamp with a public page that hasn't ended, whatever else the database holds.
	var want string
	err := w.Pool.QueryRow(ctx, `
		SELECT b.slug FROM bootcamps b
		JOIN bootcamp_sessions s ON s.bootcamp_id = b.id
		JOIN bootcamp_pages p ON p.bootcamp_id = b.id
		WHERE b.published
		GROUP BY b.id
		HAVING max(s.starts_at + make_interval(mins => s.minutes)) > now()
		ORDER BY min(s.starts_at), b.id LIMIT 1`).Scan(&want)
	if err != nil {
		t.Fatal(err)
	}
	if b["slug"] != want {
		t.Errorf("the next live event: got %v, want %v", b["slug"], want)
	}
}

func TestABootcampPageShowsItsIntroductionAndSeatsTakenBeforeMapleKeptRecords(t *testing.T) {
	w, q := newWorld(t)
	ctx := context.Background()
	host := w.Person("teacher", "", 0)
	slug := fmt.Sprintf("intro-%d", time.Now().UnixNano())
	id, _ := camp(t, q, host, slug, 40000, 72*time.Hour)
	if _, err := w.Pool.Exec(ctx, `INSERT INTO bootcamp_pages (bootcamp_id, intro_url, intro_seconds, booked_before) VALUES ($1, 'https://videos.example/intro.mp4', 95, 80)`, id); err != nil {
		t.Fatal(err)
	}
	for range 2 {
		if err := q.Enrol(ctx, dbgen.EnrolParams{BootcampID: id, LearnerID: w.Person("student", "", 0)}); err != nil {
			t.Fatal(err)
		}
	}
	code, b := w.Call(0, http.MethodGet, "/api/v1/bootcamps/"+slug+"/", nil)
	if code != http.StatusOK {
		t.Fatalf("the page: %d %v", code, b)
	}
	if got := b["bootcamp"].(map[string]any)["booked"]; got != float64(82) {
		t.Errorf("seats booked are the enrolments and the seats taken before Maple's records: %v", got)
	}
	p := b["page"].(map[string]any)
	if p["intro_url"] != "https://videos.example/intro.mp4" || p["intro_seconds"] != float64(95) {
		t.Errorf("the page offers its introduction video: %v", p)
	}
}

func TestSignedInPeopleSaveABootcampAndVisitorsCannot(t *testing.T) {
	w, q := newWorld(t)
	host := w.Person("teacher", "", 0)
	id, _ := camp(t, q, host, fmt.Sprintf("save-%d", time.Now().UnixNano()), 40000, 72*time.Hour)
	learner := w.Person("student", "", 0)
	save := fmt.Sprintf("/api/v1/bootcamps/%d/save/", id)

	if code, _ := w.Call(0, http.MethodPut, save, nil); code != http.StatusUnauthorized {
		t.Errorf("a visitor must sign in to save: %d", code)
	}
	if code, b := w.Call(learner, http.MethodPut, save, nil); code != http.StatusNoContent {
		t.Fatalf("a learner saves the bootcamp: %d %v", code, b)
	}
	if code, _ := w.Call(learner, http.MethodPut, save, nil); code != http.StatusNoContent {
		t.Errorf("saving twice is fine: %d", code)
	}
	_, list := w.Call(learner, http.MethodGet, "/api/v1/bootcamps/saved/", nil)
	if ids, _ := list["results"].([]any); len(ids) != 1 || ids[0] != float64(id) {
		t.Errorf("the learner's saved bootcamps: %v", list)
	}
	_, other := w.Call(w.Person("student", "", 0), http.MethodGet, "/api/v1/bootcamps/saved/", nil)
	if ids, _ := other["results"].([]any); len(ids) != 0 {
		t.Errorf("another learner hasn't saved it: %v", other)
	}
	if code, _ := w.Call(learner, http.MethodDelete, save, nil); code != http.StatusNoContent {
		t.Errorf("the learner takes it off their saved list: %d", code)
	}
	_, after := w.Call(learner, http.MethodGet, "/api/v1/bootcamps/saved/", nil)
	if ids, _ := after["results"].([]any); len(ids) != 0 {
		t.Errorf("nothing saved now: %v", after)
	}
	if code, _ := w.Call(learner, http.MethodPut, "/api/v1/bootcamps/999999999/save/", nil); code != http.StatusNotFound {
		t.Errorf("no such bootcamp: %d", code)
	}
}
