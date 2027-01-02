package storefront

import (
	"context"
	"fmt"
	"net/http"
	"testing"
	"time"

	"github.com/go-chi/chi/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/testkit"
)

func newWorld(t *testing.T) *testkit.World {
	w := testkit.New(t)
	r := chi.NewRouter()
	h := NewHandler(NewPostgresStore(w.Pool))
	h.Mount(r)
	h.MountEditor(r, w.Auth.RequireUser)
	h.MountFollow(r, w.Auth.RequireUser)
	h.MountPresence(r, w.Auth.RequireUser)
	w.Router = r
	t.Cleanup(func() {
		ctx := context.Background()
		_, _ = w.Pool.Exec(ctx, `DELETE FROM catalogue_items WHERE slug LIKE 'teststore-%'`)
		_, _ = w.Pool.Exec(ctx, `DELETE FROM teacher_storefronts WHERE handle LIKE 'teststore-%'`)
		_, _ = w.Pool.Exec(ctx, `DELETE FROM site_assets WHERE key LIKE 'teststore/%'`)
	})
	return w
}

func exec(t *testing.T, w *testkit.World, sql string, args ...any) {
	t.Helper()
	if _, err := w.Pool.Exec(context.Background(), sql, args...); err != nil {
		t.Fatalf("%s: %v", sql, err)
	}
}

// tutored books a finished session with the teacher for a new learner, reviewed when stars > 0.
func tutored(t *testing.T, w *testkit.World, teacher int64, daysAgo, stars int) {
	t.Helper()
	learner := w.Person("student", "", 0)
	var booking int64
	if err := w.Pool.QueryRow(context.Background(), `INSERT INTO tutor_bookings (learner_id, tutor_id, subject, starts_at, minutes, price_minor, currency, status, idempotency_key)
		VALUES ($1, $2, 'Mathematics', $3, 50, 25000, 'UGX', 'done', 'teststore') RETURNING id`,
		learner, teacher, time.Now().Add(-time.Duration(daysAgo)*24*time.Hour)).Scan(&booking); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		ctx := context.Background()
		_, _ = w.Pool.Exec(ctx, `DELETE FROM tutor_reviews WHERE booking_id = $1`, booking)
		_, _ = w.Pool.Exec(ctx, `DELETE FROM tutor_bookings WHERE id = $1`, booking)
	})
	if stars > 0 {
		exec(t, w, `INSERT INTO tutor_reviews (booking_id, rating, comment) VALUES ($1, $2, 'Her explanations are so clear.')`, booking, stars)
	}
}

func TestVisitorsSeeATeachersStorefront(t *testing.T) {
	w := newWorld(t)
	teacher := w.Person("teacher", "", 0)
	handle := fmt.Sprintf("teststore-%d", teacher)
	exec(t, w, `INSERT INTO site_assets (key, content_type, bytes) VALUES ('teststore/banner.jpg', 'image/jpeg', '\x01')
		ON CONFLICT (key) DO NOTHING`)
	exec(t, w, `INSERT INTO teacher_storefronts (user_id, handle, title, banner_asset, quotes, tags, about, highlights, badges, credentials)
		VALUES ($1, $2, 'Mathematics Teacher', 'teststore/banner.jpg', '{"Better students."}', '{Mathematics,STEM}', '{"Hi, I teach maths."}',
		        '{"Clear explanations"}', '[{"label": "MSc Education", "icon": "school"}]', '[{"title": "MSc", "detail": "University of Nairobi", "icon": "school"}]')`, teacher, handle)
	exec(t, w, `INSERT INTO tutor_profiles (user_id, subject, short, levels, price_minor, currency, session_minutes, meeting_link, available,
		group_price_minor, group_minutes, group_seats)
		VALUES ($1, 'Mathematics', 'Maths', 'Primary', 25000, 'UGX', 50, 'https://meet.google.com/abc-defg-hij', true, 12000, 60, 6)`, teacher)
	t.Cleanup(func() {
		_, _ = w.Pool.Exec(context.Background(), `DELETE FROM tutor_profiles WHERE user_id = $1`, teacher)
	})
	// Tutoring hours of 9 AM to noon every day: the page offers 9, 10 and 11 AM on each of the next five days.
	exec(t, w, `UPDATE teacher_storefronts SET editor_config = jsonb_build_object('tutoring_hours', (SELECT jsonb_agg(jsonb_build_object(
		'day', d, 'start', '9:00 AM', 'end', '12:00 PM', 'available', true)) FROM unnest('{Mon,Tue,Wed,Thu,Fri,Sat,Sun}'::text[]) d))
		WHERE user_id = $1`, teacher)
	// Two learners tutored, one of them reviewing: two students taught, rating 4.0 from one review.
	tutored(t, w, teacher, 1, 4)
	tutored(t, w, teacher, 2, 0)
	exec(t, w, `INSERT INTO catalogue_items (slug, kind, title, meta, teacher_id, popularity) VALUES ($1, 'course', 'Fractions', 'UNEB · P7', $2, 5)`, handle+"-course", teacher)

	code, s := w.Call(0, http.MethodGet, "/api/v1/storefronts/"+handle+"/", nil)
	if code != http.StatusOK {
		t.Fatalf("a visitor opens the storefront: %d %v", code, s)
	}
	if s["handle"] != handle || s["title"] != "Mathematics Teacher" || s["banner_url"] != "/api/v1/site/assets/teststore/banner.jpg" || s["name"] == "" {
		t.Errorf("who the teacher is: %v", s)
	}
	if s["avatar_url"] != nil || s["intro_video_url"] != nil {
		t.Errorf("no avatar or intro video until one is stored: %v %v", s["avatar_url"], s["intro_video_url"])
	}
	if b := s["badges"].([]any); len(b) != 1 || b[0].(map[string]any)["label"] != "MSc Education" {
		t.Errorf("badges as written: %v", b)
	}
	if fig := s["figures"].(map[string]any); fig["students"] != float64(2) || fig["rating"] != float64(4) || fig["reviews"] != float64(1) {
		t.Errorf("counted figures: %v", fig)
	}
	if r := s["reviews"].([]any); len(r) != 1 || r[0].(map[string]any)["text"] != "Her explanations are so clear." {
		t.Errorf("reviews with words: %v", r)
	}
	if b := s["tutoring"].(map[string]any); b["price_minor"] != float64(25000) || b["minutes"] != float64(50) || b["available"] != true ||
		b["tutor_id"] != float64(teacher) {
		t.Errorf("the tutoring offer: %v", b)
	}
	tutoring := s["tutoring"].(map[string]any)
	if g, _ := tutoring["group"].(map[string]any); g["price_minor"] != float64(12000) || g["minutes"] != float64(60) || g["seats"] != float64(6) {
		t.Errorf("the group class: %v", tutoring["group"])
	}
	if days, _ := tutoring["days"].([]any); len(days) != 5 || len(days[0].(map[string]any)["times"].([]any)) != 3 {
		t.Errorf("five days of times from the tutoring hours: %v", tutoring["days"])
	}
	if c := s["courses"].([]any); len(c) != 1 || c[0].(map[string]any)["title"] != "Fractions" {
		t.Errorf("the teacher's courses: %v", c)
	}

	exec(t, w, `UPDATE teacher_storefronts SET published = false WHERE handle = $1`, handle)
	for _, h := range []string{handle, "teststore-nobody", "Not_A_Handle"} {
		if code, _ := w.Call(0, http.MethodGet, "/api/v1/storefronts/"+h+"/", nil); code != http.StatusNotFound {
			t.Errorf("%s: want 404, got %d", h, code)
		}
	}
}

func TestAStorefrontWithoutTutoringHasNoOffer(t *testing.T) {
	w := newWorld(t)
	teacher := w.Person("teacher", "", 0)
	handle := fmt.Sprintf("teststore-%d", teacher)
	exec(t, w, `INSERT INTO teacher_storefronts (user_id, handle, title) VALUES ($1, $2, 'Teacher')`, teacher, handle)

	code, s := w.Call(0, http.MethodGet, "/api/v1/storefronts/"+handle+"/", nil)
	if code != http.StatusOK {
		t.Fatalf("%d %v", code, s)
	}
	if s["tutoring"] != nil {
		t.Errorf("no tutoring offer for a teacher who doesn't tutor: %v", s["tutoring"])
	}
	if fig := s["figures"].(map[string]any); fig["students"] != float64(0) || fig["reviews"] != float64(0) {
		t.Errorf("nothing counted yet: %v", fig)
	}
	if len(s["reviews"].([]any)) != 0 || len(s["courses"].([]any)) != 0 || len(s["badges"].([]any)) != 0 {
		t.Errorf("empty lists, not null: %v", s)
	}
}

func TestTeacherEditsAndPublishesOwnStorefront(t *testing.T) {
	w := newWorld(t)
	teacher := w.Person("teacher", "", 0)
	other := w.Person("teacher", "", 0)
	handle := fmt.Sprintf("teststore-ed-%d", teacher)
	t.Cleanup(func() {
		_, _ = w.Pool.Exec(context.Background(), `DELETE FROM tutor_profiles WHERE user_id IN ($1, $2)`, teacher, other)
	})

	// Initial GET returns sensible defaults before saving.
	code, initial := w.Call(teacher, http.MethodGet, "/api/v1/teacher/storefront/", nil)
	if code != http.StatusOK || initial["handle"] == "" {
		t.Fatalf("get initial storefront: %d %v", code, initial)
	}
	// It has no public page until it is saved, so it must not say it is published.
	if initial["published"] != false {
		t.Errorf("a storefront nobody has saved says published: %v", initial["published"])
	}
	if code, _ := w.Call(0, http.MethodGet, fmt.Sprintf("/api/v1/storefronts/%v/", initial["handle"]), nil); code != http.StatusNotFound {
		t.Errorf("an unsaved storefront's public page: %d, want 404", code)
	}

	// Teacher saves handle, bio, tutoring rate, and editor_config.
	code, saved := w.Call(teacher, http.MethodPut, "/api/v1/teacher/storefront/", map[string]any{
		"handle":    handle,
		"title":     "Mathematics Teacher & Online Tutor",
		"about":     []string{"Making mathematics simple and engaging."},
		"tags":      []string{"O-Level", "Exam Prep"},
		"published": true,
		"editor_config": map[string]any{
			"timezone": "East Africa Time (EAT)",
			"subjects": []map[string]any{{"id": "s1", "title": "O-Level Mathematics", "featured": true}},
		},
		"tutoring": map[string]any{
			"subject":     "O-Level Mathematics",
			"price_minor": 40000,
			"currency":    "UGX",
			"minutes":     60,
			"available":   true,
		},
	})
	if code != http.StatusOK || saved["handle"] != handle || saved["title"] != "Mathematics Teacher & Online Tutor" {
		t.Fatalf("save storefront: %d %v", code, saved)
	}
	if cfg := saved["editor_config"].(map[string]any); cfg["timezone"] != "East Africa Time (EAT)" {
		t.Errorf("editor_config persisted: %v", cfg)
	}

	// Public storefront immediately serves the saved profile.
	code, pub := w.Call(0, http.MethodGet, "/api/v1/storefronts/"+handle+"/", nil)
	if code != http.StatusOK || pub["title"] != "Mathematics Teacher & Online Tutor" {
		t.Fatalf("public storefront after save: %d %v", code, pub)
	}

	// Another teacher cannot claim the same handle.
	if code, _ := w.Call(other, http.MethodPut, "/api/v1/teacher/storefront/", map[string]any{
		"handle": handle, "title": "Other", "published": true,
	}); code != http.StatusConflict {
		t.Errorf("duplicate handle: want 409, got %d", code)
	}
}

// A teacher who taught and was reviewed before Maple holds their records shows those figures too:
// Maple stores what it brings forward and adds what it counts.
func TestAStorefrontAddsTheFiguresBroughtForward(t *testing.T) {
	w := newWorld(t)
	teacher := w.Person("teacher", "", 0)
	handle := fmt.Sprintf("teststore-%d", teacher)
	exec(t, w, `INSERT INTO teacher_storefronts (user_id, handle, title) VALUES ($1, $2, 'Mathematics Teacher')`, teacher, handle)
	exec(t, w, `INSERT INTO teacher_brought_forward (teacher_id, measure, period, amount)
		VALUES ($1, 'students', 'all', 100), ($1, 'reviews', 'all', 125), ($1, 'review_stars', 'all', 612),
		  ($1, 'exam_sitters', 'all', 50), ($1, 'exam_passes', 'all', 48), ($1, 'countries', 'all', 14), ($1, 'courses', 'all', 5),
		  ($1, 'shorts', 'all', 39)`, teacher)
	exec(t, w, `INSERT INTO tutor_profiles (user_id, subject, short, levels, price_minor, currency, session_minutes, meeting_link, available)
		VALUES ($1, 'Mathematics', 'Maths', 'O-Level', 40000, 'UGX', 60, 'https://meet.google.com/abc-defg-hij', true)`, teacher)
	t.Cleanup(func() {
		ctx := context.Background()
		_, _ = w.Pool.Exec(ctx, `DELETE FROM tutor_profiles WHERE user_id = $1`, teacher)
		_, _ = w.Pool.Exec(ctx, `DELETE FROM teacher_brought_forward WHERE teacher_id = $1`, teacher)
	})
	tutored(t, w, teacher, 1, 5)

	code, s := w.Call(0, http.MethodGet, "/api/v1/storefronts/"+handle+"/", nil)
	if code != http.StatusOK {
		t.Fatalf("a visitor opens the storefront: %d %v", code, s)
	}
	// 100 + 1 learners; 125 + 1 reviews; (612 + 5) stars over 126 reviews is 4.9.
	if fig := s["figures"].(map[string]any); fig["students"] != float64(101) || fig["reviews"] != float64(126) || fig["rating"] != 4.9 {
		t.Errorf("figures with those brought forward: %v", fig)
	}
	// 48 of 50 passed: 96%. The learner tutored here is from a country the 14 brought forward don't count.
	if fig := s["figures"].(map[string]any); fig["pass_rate"] != float64(96) || fig["countries"] != float64(15) || fig["courses"] != float64(5) ||
		fig["shorts"] != float64(39) {
		t.Errorf("the pass rate, countries, subjects and shorts with those brought forward: %v", fig)
	}
}

// A teacher with no exam results, countries or subjects shows none: no pass rate is made up.
func TestAStorefrontWithNoResultsHasNoPassRate(t *testing.T) {
	w := newWorld(t)
	teacher := w.Person("teacher", "", 0)
	handle := fmt.Sprintf("teststore-%d", teacher)
	exec(t, w, `INSERT INTO teacher_storefronts (user_id, handle, title) VALUES ($1, $2, 'Mathematics Teacher')`, teacher, handle)
	_, s := w.Call(0, http.MethodGet, "/api/v1/storefronts/"+handle+"/", nil)
	if fig := s["figures"].(map[string]any); fig["pass_rate"] != nil || fig["countries"] != float64(0) || fig["courses"] != float64(0) || fig["shorts"] != float64(0) {
		t.Errorf("an empty storefront's figures: %v", fig)
	}
}

// A signed-in visitor follows a teacher from their page, and can stop; a visitor must sign in first. The follows go
// with the people (teacher_follows cascades), so the world's own clean-up removes them.
func TestAVisitorFollowsATeacher(t *testing.T) {
	w := newWorld(t)
	teacher := w.Person("teacher", "", 0)
	learner := w.Person("student", "", 0)
	handle := fmt.Sprintf("teststore-%d", teacher)
	exec(t, w, `INSERT INTO teacher_storefronts (user_id, handle, title) VALUES ($1, $2, 'Mathematics Teacher')`, teacher, handle)
	path := "/api/v1/storefronts/" + handle + "/follow/"

	if code, _ := w.Call(0, http.MethodPut, path, nil); code != http.StatusUnauthorized {
		t.Errorf("a visitor who isn't signed in: want 401, got %d", code)
	}
	if code, got := w.Call(learner, http.MethodGet, path, nil); code != http.StatusOK || got["following"] != false {
		t.Errorf("before following: %d %v", code, got)
	}
	for range 2 { // following twice is still following once
		if code, got := w.Call(learner, http.MethodPut, path, nil); code != http.StatusOK || got["following"] != true {
			t.Errorf("follow: %d %v", code, got)
		}
	}
	if _, got := w.Call(learner, http.MethodGet, path, nil); got["following"] != true {
		t.Errorf("after following: %v", got)
	}
	if code, got := w.Call(learner, http.MethodDelete, path, nil); code != http.StatusOK || got["following"] != false {
		t.Errorf("unfollow: %d %v", code, got)
	}
	if code, _ := w.Call(teacher, http.MethodPut, path, nil); code != http.StatusBadRequest {
		t.Errorf("a teacher can't follow themselves: want 400, got %d", code)
	}
	if code, _ := w.Call(learner, http.MethodPut, "/api/v1/storefronts/no-such-teacher-x/follow/", nil); code != http.StatusNotFound {
		t.Errorf("an unknown teacher: want 404, got %d", code)
	}
}

// Online now (Edwin, 18 Dec 2026): only while the teacher has Maple open. The app reports every 30 seconds while
// it is open and in front, and says it is leaving when it goes to the background or the teacher signs out.
func TestTheTeachersPageSaysOnlineOnlyWhileTheyHaveMapleOpen(t *testing.T) {
	w := newWorld(t)
	teacher := w.Person("teacher", "", 0)
	handle := fmt.Sprintf("teststore-%d", teacher)
	exec(t, w, `INSERT INTO teacher_storefronts (user_id, handle, title) VALUES ($1, $2, 'Mathematics Teacher')`, teacher, handle)
	page, presence := "/api/v1/storefronts/"+handle+"/", "/api/v1/storefronts/"+handle+"/presence/"
	online := func() (any, any) {
		_, s := w.Call(0, http.MethodGet, page, nil)
		_, p := w.Call(0, http.MethodGet, presence, nil)
		return s["online"], p["online"]
	}

	if s, p := online(); s != false || p != false {
		t.Errorf("before the teacher opens Maple: %v %v", s, p)
	}
	if code, _ := w.Call(0, http.MethodPut, "/api/v1/presence/", nil); code != http.StatusUnauthorized {
		t.Errorf("only a signed-in person reports: %d", code)
	}
	if code, _ := w.Call(teacher, http.MethodPut, "/api/v1/presence/", nil); code != http.StatusNoContent {
		t.Fatalf("the app reports: %d", code)
	}
	if s, p := online(); s != true || p != true {
		t.Errorf("while Maple is open: %v %v", s, p)
	}
	exec(t, w, `UPDATE user_presence SET seen_at = now() - interval '76 seconds' WHERE user_id = $1`, teacher)
	if s, p := online(); s != false || p != false {
		t.Errorf("no report for over 75 seconds: %v %v", s, p)
	}
	w.Call(teacher, http.MethodPut, "/api/v1/presence/", nil)
	if code, _ := w.Call(teacher, http.MethodDelete, "/api/v1/presence/", nil); code != http.StatusNoContent {
		t.Fatalf("the app leaves: %d", code)
	}
	if s, p := online(); s != false || p != false {
		t.Errorf("after leaving: %v %v", s, p)
	}
	if code, _ := w.Call(0, http.MethodGet, "/api/v1/storefronts/teststore-nobody/presence/", nil); code != http.StatusNotFound {
		t.Errorf("no such teacher: %d", code)
	}
}

// The page lists what's coming up that a visitor can join (Edwin's teacher page mockup, 18 Dec 2026): the
// teacher's open group tutoring sessions with seats left and the live classes they host, soonest first. A
// session for one learner, one closed to registrations, a full one, an unpublished class and anything already
// over are left out. Each course card says how many lessons its outline has.
func TestTheTeachersPageListsUpcomingSessionsAndLessonsPerCourse(t *testing.T) {
	w := newWorld(t)
	teacher := w.Person("teacher", "", 0)
	handle := fmt.Sprintf("teststore-%d", teacher)
	exec(t, w, `INSERT INTO teacher_storefronts (user_id, handle, title) VALUES ($1, $2, 'Mathematics Teacher')`, teacher, handle)
	exec(t, w, `INSERT INTO tutor_profiles (user_id, subject, short, levels, price_minor, currency, session_minutes, meeting_link, available)
		VALUES ($1, 'Mathematics', 'Maths', 'Primary', 40000, 'UGX', 60, 'https://meet.google.com/abc-defg-hij', true)`, teacher)
	t.Cleanup(func() {
		ctx := context.Background()
		_, _ = w.Pool.Exec(ctx, `DELETE FROM tutor_bookings WHERE tutor_id = $1`, teacher)
		_, _ = w.Pool.Exec(ctx, `DELETE FROM tutoring_sessions WHERE tutor_id = $1`, teacher)
		_, _ = w.Pool.Exec(ctx, `DELETE FROM open_classes WHERE host_id = $1`, teacher)
		_, _ = w.Pool.Exec(ctx, `DELETE FROM tutor_profiles WHERE user_id = $1`, teacher)
	})
	day := time.Now().Truncate(time.Hour).Add(24 * time.Hour)
	session := func(title, kind string, at time.Time, seats int, open bool) int64 {
		var id int64
		if err := w.Pool.QueryRow(context.Background(), `INSERT INTO tutoring_sessions (tutor_id, title, kind, starts_at, minutes, seats, price_minor, open)
			VALUES ($1, $2, $3, $4, 60, $5, 15000, $6) RETURNING id`, teacher, title, kind, at, seats, open).Scan(&id); err != nil {
			t.Fatal(err)
		}
		return id
	}
	clinic := session("Fractions clinic", "group", day, 6, true)
	session("Algebra one-to-one", "one", day.Add(2*time.Hour), 1, true)
	session("Closed clinic", "group", day.Add(3*time.Hour), 6, false)
	session("Yesterday's clinic", "group", day.Add(-48*time.Hour), 6, true)
	full := session("Full clinic", "group", day.Add(4*time.Hour), 2, true)
	for range 2 {
		learner := w.Person("student", "", 0)
		exec(t, w, `INSERT INTO tutor_bookings (learner_id, tutor_id, subject, starts_at, minutes, price_minor, currency, status, idempotency_key, session_id)
			VALUES ($1, $2, 'Mathematics', $3, 60, 15000, 'UGX', 'booked', 'teststore', $4)`, learner, teacher, day.Add(4*time.Hour), full)
	}
	class := func(title string, at time.Time, published bool) int64 {
		var id int64
		if err := w.Pool.QueryRow(context.Background(), `INSERT INTO open_classes (title, subject, host_id, starts_at, minutes, meeting_link, published)
			VALUES ($1, 'Mathematics', $2, $3, 45, 'https://meet.google.com/abc-defg-hij', $4) RETURNING id`, title, teacher, at, published).Scan(&id); err != nil {
			t.Fatal(err)
		}
		return id
	}
	linear := class("Solving linear equations", day.Add(48*time.Hour), true)
	class("Unpublished class", day.Add(5*time.Hour), false)
	class("Last week's class", day.Add(-7*24*time.Hour), true)

	exec(t, w, `INSERT INTO catalogue_items (slug, kind, title, meta, teacher_id, popularity) VALUES ($1, 'course', 'Algebra essentials', 'All levels', $2, 9)`, handle+"-algebra", teacher)
	exec(t, w, `INSERT INTO catalogue_course_pages (item_id, outline) SELECT id, '[{"title": "Expressions", "lesson_count": 5}, {"title": "Equations", "lesson_count": 7}]'
		FROM catalogue_items WHERE slug = $1`, handle+"-algebra")
	exec(t, w, `INSERT INTO catalogue_items (slug, kind, title, meta, teacher_id, popularity) VALUES ($1, 'course', 'Geometry', 'All levels', $2, 1)`, handle+"-geometry", teacher)

	code, s := w.Call(0, http.MethodGet, "/api/v1/storefronts/"+handle+"/", nil)
	if code != http.StatusOK {
		t.Fatalf("a visitor opens the page: %d %v", code, s)
	}
	up, _ := s["upcoming"].([]any)
	if len(up) != 2 {
		t.Fatalf("the open group session and the published class to come: %v", up)
	}
	first, second := up[0].(map[string]any), up[1].(map[string]any)
	if first["kind"] != "group" || first["id"] != float64(clinic) || first["title"] != "Fractions clinic" || first["minutes"] != float64(60) ||
		first["price_minor"] != float64(15000) || first["currency"] != "UGX" {
		t.Errorf("the group session: %v", first)
	}
	if at, err := time.Parse(time.RFC3339, first["starts_at"].(string)); err != nil || !at.Equal(day) {
		t.Errorf("the session's start: %v", first["starts_at"])
	}
	if second["kind"] != "live" || second["id"] != float64(linear) || second["title"] != "Solving linear equations" || second["minutes"] != float64(45) ||
		second["price_minor"] != float64(0) {
		t.Errorf("the live class, free: %v", second)
	}
	courses := s["courses"].([]any)
	if len(courses) != 2 || courses[0].(map[string]any)["lessons"] != float64(12) || courses[1].(map[string]any)["lessons"] != float64(0) {
		t.Errorf("lessons per course from its outline: %v", courses)
	}
}
