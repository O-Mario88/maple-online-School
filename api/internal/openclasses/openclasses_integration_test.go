package openclasses

import (
	"context"
	"fmt"
	"net/http"
	"testing"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/O-Mario88/maple-online-School/api/internal/access"
	"github.com/O-Mario88/maple-online-School/api/internal/ledger"
	"github.com/O-Mario88/maple-online-School/api/internal/media"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
	"github.com/O-Mario88/maple-online-School/api/internal/testkit"
)

const room = "https://meet.google.com/abc-defg-hij"

func newWorld(t *testing.T) (*testkit.World, *dbgen.Queries) {
	w := testkit.New(t)
	signer := media.NewSigner([]byte("media-test-key-media-test-key-1234"), time.Hour)
	r := chi.NewRouter()
	NewHandler(NewPostgresStore(w.Pool), media.NewPhotoLinks(w.Pool, signer), access.NewLiveAllowance(w.Pool), w.Auth.RequireUser).Mount(r)
	w.Router = r
	// Runs before testkit removes the people (cleanups run last-first).
	t.Cleanup(func() {
		ctx := context.Background()
		people := `(SELECT id FROM accounts_user WHERE email LIKE '%@testkit.test')`
		_, _ = w.Pool.Exec(ctx, `DELETE FROM open_class_saves WHERE learner_id IN `+people)
		_, _ = w.Pool.Exec(ctx, `DELETE FROM open_class_joins WHERE learner_id IN `+people)
		_, _ = w.Pool.Exec(ctx, `DELETE FROM open_classes WHERE host_id IN `+people+` OR title LIKE 'Test open %'`)
	})
	return w, dbgen.New(w.Pool)
}

// openClass stores an open class, for Uganda's curriculum unless it names one or is for any curriculum.
func openClass(t *testing.T, q *dbgen.Queries, p dbgen.CreateOpenClassParams) int64 {
	t.Helper()
	p.MeetingLink = room
	p.Minutes = 60
	if !p.CurriculumID.Valid && !p.CurriculumNeutral {
		p.CurriculumID = curriculum(t, q, "UG_CBC")
	}
	id, err := q.CreateOpenClass(context.Background(), p)
	if err != nil {
		t.Fatal(err)
	}
	return id
}

func after(d time.Duration) pgtype.Timestamptz {
	return pgtype.Timestamptz{Time: time.Now().Add(d), Valid: true}
}

func row(list map[string]any, id int64) map[string]any {
	for _, x := range list["results"].([]any) {
		if r := x.(map[string]any); r["id"] == float64(id) {
			return r
		}
	}
	return nil
}

func TestLearnersSeeSaveAndJoinOpenClasses(t *testing.T) {
	w, q := newWorld(t)
	host := w.Person("teacher", "", 0)
	learner := w.Person("student", "", 0)
	// Open classes are for learners at a Maple school (LP-008): this one is enrolled in a class.
	school := w.School("Open Class School")
	w.Enrol(w.Class(school, w.Person("teacher", "class_teacher", school)), learner)
	live := openClass(t, q, dbgen.CreateOpenClassParams{Title: "Test open Fractions in Real Life", Subject: "Mathematics", Kind: "class",
		HostID: pgtype.Int8{Int64: host, Valid: true}, Domain: pgtype.Text{String: "skills", Valid: true}, StartsAt: after(-5 * time.Minute)})
	help := openClass(t, q, dbgen.CreateOpenClassParams{Title: "Test open Q&A: Ask a Teacher", Subject: "General", Kind: "help",
		HostLabel: "Multiple Teachers", StartsAt: after(48 * time.Hour)})

	// A phone's schedule names the help session by its short name.
	if _, err := w.Pool.Exec(context.Background(), `UPDATE open_classes SET short_title = 'CBC Topic Q&A' WHERE id = $1`, help); err != nil {
		t.Fatal(err)
	}

	day := func(d time.Duration) string { return time.Now().Add(d).In(kampala).Format(time.DateOnly) }
	week := "/api/v1/open-classes/?from=" + day(-24*time.Hour) + "&to=" + day(72*time.Hour)
	_, list := w.Call(learner, http.MethodGet, week, nil)
	a, b := row(list, live), row(list, help)
	if a["short_title"] != "" || b["short_title"] != "CBC Topic Q&A" {
		t.Fatalf("short names: %v and %v", a["short_title"], b["short_title"])
	}
	if a == nil || a["kind"] != "class" || a["domain"] != "skills" || a["saved"] != false || a["photo_url"] != nil || a["host"] != float64(host) {
		t.Fatalf("a live open class: %v", a)
	}
	if b == nil || b["host_name"] != "Multiple Teachers" || b["host"] != nil || b["domain"] != nil {
		t.Fatalf("a help session hosted by a team: %v", b)
	}

	save := fmt.Sprintf("/api/v1/open-classes/%d/save/", help)
	if code, res := w.Call(learner, http.MethodPut, save, nil); code != http.StatusOK || res["saved"] != true {
		t.Fatalf("add to calendar: %d %v", code, res)
	}
	_, list = w.Call(learner, http.MethodGet, week, nil)
	if row(list, help)["saved"] != true {
		t.Error("an added class shows as added")
	}
	if code, _ := w.Call(learner, http.MethodDelete, save, nil); code != http.StatusNoContent {
		t.Errorf("take it off the calendar: %d", code)
	}
	_, list = w.Call(learner, http.MethodGet, week, nil)
	if row(list, help)["saved"] != false {
		t.Error("a removed class shows as not added")
	}
	if code, _ := w.Call(host, http.MethodPut, save, nil); code != http.StatusForbidden {
		t.Errorf("calendars are for learners: %d", code)
	}
	if code, _ := w.Call(learner, http.MethodPut, "/api/v1/open-classes/999999999/save/", nil); code != http.StatusNotFound {
		t.Errorf("no such class: %d", code)
	}

	join := func(id int64) (int, map[string]any) {
		return w.Call(learner, http.MethodPost, fmt.Sprintf("/api/v1/open-classes/%d/join/", id), nil)
	}
	if code, res := join(live); code != http.StatusOK || res["meeting_link"] != room {
		t.Errorf("join the class under way: %d %v", code, res)
	}
	if code, _ := join(live); code != http.StatusOK {
		t.Errorf("joining again: %d", code)
	}
	_, list = w.Call(learner, http.MethodGet, week, nil)
	if got := row(list, live)["watching"]; got != float64(1) {
		t.Errorf("a learner in the room is watching, once however often they join: %v", got)
	}
	if got := row(list, help)["watching"]; got != float64(0) {
		t.Errorf("no one is watching a class that hasn't opened: %v", got)
	}
	for role, who := range map[string]int64{
		"self-registered learner with no school": w.Person("student", "", 0),
		"teacher":                                host,
		"parent":                                 w.Person("parent", "", 0),
		"institution":                            w.Person("institution", "", 0),
	} {
		if code, res := w.Call(who, http.MethodPost, fmt.Sprintf("/api/v1/open-classes/%d/join/", live), nil); code != http.StatusForbidden {
			t.Errorf("%s joining open class must be 403, got %d %v", role, code, res)
		}
	}
	if code, _ := join(help); code != http.StatusConflict {
		t.Errorf("a class two days away isn't open yet: %d", code)
	}
	if code, _ := w.Call(learner, http.MethodGet, "/api/v1/open-classes/?from=nope&to="+day(0), nil); code != http.StatusBadRequest {
		t.Errorf("an unreadable range is refused: %d", code)
	}
}

// The public homepage lists open classes for visitors who haven't signed in: what, when and who
// hosts it, never the room link, the host's account or photo, or anyone's calendar.
func TestVisitorsSeeUpcomingOpenClasses(t *testing.T) {
	w, q := newWorld(t)
	host := w.Person("teacher", "", 0)
	live := openClass(t, q, dbgen.CreateOpenClassParams{Title: "Test open Public Algebra", Subject: "Mathematics", Kind: "class",
		HostID: pgtype.Int8{Int64: host, Valid: true}, StartsAt: after(-5 * time.Minute)})
	soon := openClass(t, q, dbgen.CreateOpenClassParams{Title: "Test open Public Q&A", Subject: "General", Kind: "help",
		HostLabel: "Multiple Teachers", StartsAt: after(2 * time.Hour)})
	ended := openClass(t, q, dbgen.CreateOpenClassParams{Title: "Test open Public Ended", Subject: "History", Kind: "class",
		HostLabel: "Ms. Past", StartsAt: after(-5 * time.Hour)})

	code, list := w.Call(0, http.MethodGet, "/api/v1/open-classes/public/", nil)
	if code != http.StatusOK {
		t.Fatalf("visitors list open classes: %d %v", code, list)
	}
	a, b := row(list, live), row(list, soon)
	if a == nil || b == nil {
		t.Fatalf("the class under way and the one coming up are listed: %v", list)
	}
	if row(list, ended) != nil {
		t.Errorf("a class that has ended isn't listed")
	}
	for _, r := range []map[string]any{a, b} {
		for _, hidden := range []string{"meeting_link", "host", "photo_url", "saved"} {
			if _, ok := r[hidden]; ok {
				t.Errorf("a visitor's list has no %q: %v", hidden, r)
			}
		}
	}
	if a["title"] != "Test open Public Algebra" || a["subject"] != "Mathematics" || a["starts_at"] == nil || a["ends_at"] == nil {
		t.Errorf("what, when: %v", a)
	}
	if b["host_name"] != "Multiple Teachers" {
		t.Errorf("who hosts it: %v", b)
	}

	// The homepage card's details: curriculum, level and the class's and host's photos (site images),
	// and how many learners added the class to their calendar, counted.
	ctx := context.Background()
	for _, key := range []string{"testopen/class.png", "testopen/face.png"} {
		if _, err := w.Pool.Exec(ctx, `INSERT INTO site_assets (key, content_type, bytes) VALUES ($1, 'image/png', '\x89')`, key); err != nil {
			t.Fatal(err)
		}
	}
	// The class still points at these images when this runs (its own cleanup comes later), so let go of them first.
	t.Cleanup(func() {
		ctx := context.Background()
		_, _ = w.Pool.Exec(ctx, `UPDATE open_classes SET photo_asset = NULL, host_photo_asset = NULL
			WHERE photo_asset LIKE 'testopen/%' OR host_photo_asset LIKE 'testopen/%'`)
		_, _ = w.Pool.Exec(ctx, `DELETE FROM site_assets WHERE key LIKE 'testopen/%'`)
	})
	if _, err := w.Pool.Exec(ctx, `UPDATE open_classes SET board = 'IGCSE', level = 'Year 10', photo_asset = 'testopen/class.png', host_photo_asset = 'testopen/face.png' WHERE id = $1`, live); err != nil {
		t.Fatal(err)
	}
	for range 2 {
		if _, err := w.Pool.Exec(ctx, `INSERT INTO open_class_saves (class_id, learner_id) VALUES ($1, $2)`, live, w.Person("student", "", 0)); err != nil {
			t.Fatal(err)
		}
	}
	_, list = w.Call(0, http.MethodGet, "/api/v1/open-classes/public/", nil)
	a = row(list, live)
	if a["board"] != "IGCSE" || a["level"] != "Year 10" || a["class_photo_url"] != "/api/v1/site/assets/testopen/class.png" || a["host_photo_url"] != "/api/v1/site/assets/testopen/face.png" || a["learners"] != float64(2) {
		t.Errorf("the card's curriculum, level, photos and learners: %v", a)
	}
	if b = row(list, soon); b["class_photo_url"] != nil || b["host_photo_url"] != nil || b["learners"] != float64(0) {
		t.Errorf("a class with no photos and no learners yet: %v", b)
	}
}

// After the free month, a learner whose plan and school's plan have no live classes joins two live
// classes a week, open classes included (access.LiveAllowance); joining the same one again is free.
func TestOpenClassesCountTowardTheWeeksFreeLiveClasses(t *testing.T) {
	w, q := newWorld(t)
	learner := w.Person("student", "", 0)
	school := w.School("Open Week School")
	w.Enrol(w.Class(school, w.Person("teacher", "class_teacher", school)), learner)
	ctx := context.Background()
	t.Cleanup(func() {
		_, _ = w.Pool.Exec(ctx, `DELETE FROM access_subscriptions WHERE user_id = $1 OR school_id = $2`, learner, school)
	})
	ended := pgtype.Date{Time: time.Now().AddDate(0, -2, 0), Valid: true}
	if err := q.UpsertPersonSubscription(ctx, dbgen.UpsertPersonSubscriptionParams{Payer: "learner", UserID: pgtype.Int8{Int64: learner, Valid: true}, TrialStart: ended}); err != nil {
		t.Fatal(err)
	}
	if err := q.UpsertSchoolSubscription(ctx, dbgen.UpsertSchoolSubscriptionParams{SchoolID: pgtype.Int8{Int64: school, Valid: true}, TrialStart: ended}); err != nil {
		t.Fatal(err)
	}
	classes := make([]int64, 3)
	for i := range classes {
		classes[i] = openClass(t, q, dbgen.CreateOpenClassParams{Title: fmt.Sprintf("Test open week %d", i), Subject: "Mathematics", Kind: "class",
			HostLabel: "Maple Teachers", StartsAt: after(-5 * time.Minute)})
	}
	join := func(id int64) (int, map[string]any) {
		return w.Call(learner, http.MethodPost, fmt.Sprintf("/api/v1/open-classes/%d/join/", id), nil)
	}
	for _, id := range []int64{classes[0], classes[1], classes[0]} {
		if code, res := join(id); code != http.StatusOK {
			t.Fatalf("the week's two free live classes, one joined twice: %d %v", code, res)
		}
	}
	if code, res := join(classes[2]); code != http.StatusForbidden || res["code"] != "live_limit" {
		t.Errorf("a third open class in the week: want 403 live_limit, got %d %v", code, res)
	}
}

// A learner paying for their own plan who joins a live class is recorded as a B2C attendee, which weighs the
// class's teacher's share of the live teacher pool; a learner in their free month is not.
func TestPaidLearnersJoiningALiveClassAreRecordedForTheTeacherPool(t *testing.T) {
	w, q := newWorld(t)
	ctx := context.Background()
	host := w.Person("teacher", "", 0)
	paid, trial := w.Person("student", "", 0), w.Person("student", "", 0)
	school := w.School("Open Attendance School")
	homeroom := w.Class(school, w.Person("teacher", "class_teacher", school))
	w.Enrol(homeroom, paid)
	w.Enrol(homeroom, trial)
	t.Cleanup(func() {
		_, _ = w.Pool.Exec(ctx, `DELETE FROM access_subscriptions WHERE user_id = ANY($1)`, []int64{paid, trial})
	})
	today := pgtype.Date{Time: time.Now(), Valid: true}
	if err := q.UpsertPersonSubscription(ctx, dbgen.UpsertPersonSubscriptionParams{Payer: "learner", UserID: pgtype.Int8{Int64: paid, Valid: true},
		TrialStart: pgtype.Date{Time: time.Now().AddDate(0, -3, 0), Valid: true}, PaidUntil: pgtype.Date{Time: time.Now().AddDate(0, 1, 0), Valid: true},
		Tier: pgtype.Text{String: "pro", Valid: true}}); err != nil {
		t.Fatal(err)
	}
	if err := q.UpsertPersonSubscription(ctx, dbgen.UpsertPersonSubscriptionParams{Payer: "learner", UserID: pgtype.Int8{Int64: trial, Valid: true}, TrialStart: today}); err != nil {
		t.Fatal(err)
	}
	class := openClass(t, q, dbgen.CreateOpenClassParams{Title: "Test open attendance", Subject: "Mathematics", Kind: "class",
		HostID: pgtype.Int8{Int64: host, Valid: true}, StartsAt: after(-5 * time.Minute)})
	for _, learner := range []int64{paid, trial, paid} {
		if code, res := w.Call(learner, http.MethodPost, fmt.Sprintf("/api/v1/open-classes/%d/join/", class), nil); code != http.StatusOK {
			t.Fatalf("join: %d %v", code, res)
		}
	}
	var attendees []int64
	rows, err := w.Pool.Query(ctx, `SELECT user_id FROM b2c_live_attendance WHERE kind = 'open' AND class_id = $1`, class)
	if err != nil {
		t.Fatal(err)
	}
	defer rows.Close()
	for rows.Next() {
		var id int64
		_ = rows.Scan(&id)
		attendees = append(attendees, id)
	}
	if len(attendees) != 1 || attendees[0] != paid {
		t.Errorf("only the paying learner is recorded, once: %v", attendees)
	}
	var weights map[int64]int64
	if err := pgx.BeginFunc(ctx, w.Pool, func(tx pgx.Tx) error {
		var err error
		weights, err = ledger.LiveWeights(ctx, tx, testkit.UgandaNow())
		return err
	}); err != nil {
		t.Fatal(err)
	}
	if weights[host] != 1 {
		t.Errorf("the host's live weight this month is one B2C attendee: %v", weights[host])
	}
	var last map[int64]int64
	_ = pgx.BeginFunc(ctx, w.Pool, func(tx pgx.Tx) error {
		var err error
		last, err = ledger.LiveWeights(ctx, tx, testkit.UgandaNow().AddDate(0, 0, -testkit.UgandaNow().Day()))
		return err
	})
	if last[host] != 0 {
		t.Errorf("nothing counts toward last month: %v", last[host])
	}
}

// curriculum is the curriculum with the code.
func curriculum(t *testing.T, q *dbgen.Queries, code string) pgtype.Int8 {
	t.Helper()
	c, err := q.CurriculumByCode(context.Background(), code)
	if err != nil {
		t.Fatalf("curriculum %s: %v", code, err)
	}
	return pgtype.Int8{Int64: c.ID, Valid: true}
}

// A learner sees, saves and joins only their own curriculum's open classes and those for any curriculum; a class
// tied to no curriculum is on no learner's list, though the public homepage still shows Maple's classes
// (docs/global-curriculum.md, G4).
func TestALearnerSeesOnlyTheirCurriculumsOpenClasses(t *testing.T) {
	w, q := newWorld(t)
	school := w.School("Open Curriculum School")
	uganda := w.Person("student", "", 0)
	w.Enrol(w.Class(school, w.Person("teacher", "class_teacher", school)), uganda)
	kenyan := w.Person("student", "", 0)
	w.Enrol(w.Class(school, w.Person("teacher", "class_teacher", school)), kenyan)
	if _, err := w.Pool.Exec(context.Background(), `INSERT INTO account_setups (account_id, track_id, class_level_id)
		SELECT $1, t.id, cl.id FROM curriculum_curriculumtrack t JOIN curriculum_educationlevel el ON el.track_id = t.id
		JOIN curriculum_classlevel cl ON cl.level_id = el.id WHERE t.code = 'KE_KICD_CBE' AND cl.name = 'Grade 7'`, kenyan); err != nil {
		t.Fatal(err)
	}
	ug := openClass(t, q, dbgen.CreateOpenClassParams{Title: "Test open Uganda", Subject: "Mathematics", Kind: "class", HostLabel: "Maple", StartsAt: after(-5 * time.Minute)})
	ke := openClass(t, q, dbgen.CreateOpenClassParams{Title: "Test open Kenya", Subject: "Mathematics", Kind: "class", HostLabel: "Maple",
		StartsAt: after(-5 * time.Minute), CurriculumID: curriculum(t, q, "KE_KICD_CBE")})
	anyone := openClass(t, q, dbgen.CreateOpenClassParams{Title: "Test open Study Skills", Subject: "General", Kind: "help", HostLabel: "Maple",
		StartsAt: after(time.Hour), CurriculumNeutral: true})
	unmapped, err := q.CreateOpenClass(context.Background(), dbgen.CreateOpenClassParams{Title: "Test open Unmapped", Subject: "Chemistry", Kind: "class",
		HostLabel: "Maple", StartsAt: after(time.Hour), Minutes: 60, MeetingLink: room})
	if err != nil {
		t.Fatal(err)
	}

	day := func(d time.Duration) string { return time.Now().Add(d).In(kampala).Format(time.DateOnly) }
	week := "/api/v1/open-classes/?from=" + day(-24*time.Hour) + "&to=" + day(72*time.Hour)
	sees := func(who int64) map[int64]bool {
		code, list := w.Call(who, http.MethodGet, week, nil)
		if code != http.StatusOK {
			t.Fatalf("list: %d %v", code, list)
		}
		out := map[int64]bool{}
		for _, id := range []int64{ug, ke, anyone, unmapped} {
			out[id] = row(list, id) != nil
		}
		return out
	}
	if got := sees(uganda); !got[ug] || got[ke] || !got[anyone] || got[unmapped] {
		t.Errorf("a Ugandan learner sees Uganda's class and the one for anyone: %v", got)
	}
	if got := sees(kenyan); got[ug] || !got[ke] || !got[anyone] || got[unmapped] {
		t.Errorf("a Kenyan learner sees Kenya's class and the one for anyone: %v", got)
	}
	if code, _ := w.Call(uganda, http.MethodPut, fmt.Sprintf("/api/v1/open-classes/%d/save/", ke), nil); code != http.StatusNotFound {
		t.Errorf("another curriculum's class can't be saved: %d", code)
	}
	if code, _ := w.Call(uganda, http.MethodPost, fmt.Sprintf("/api/v1/open-classes/%d/join/", ke), nil); code != http.StatusNotFound {
		t.Errorf("nor joined: %d", code)
	}
	if code, _ := w.Call(uganda, http.MethodGet, week+"&curriculum=KE_KICD_CBE", nil); code != http.StatusForbidden {
		t.Errorf("a curriculum they don't study is refused: %d", code)
	}
	_, public := w.Call(0, http.MethodGet, "/api/v1/open-classes/public/", nil)
	if row(public, ug) == nil || row(public, unmapped) == nil {
		t.Errorf("the homepage lists Maple's classes whatever their curriculum")
	}
}
