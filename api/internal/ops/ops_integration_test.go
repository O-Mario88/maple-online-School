package ops

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"testing"
	"time"

	"github.com/go-chi/chi/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/finance"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
	"github.com/O-Mario88/maple-online-School/api/internal/testkit"
	"github.com/O-Mario88/maple-online-School/api/internal/tutoring"
)

const (
	riskURL = "/api/v1/ops/risk/"
	recURL  = "/api/v1/ops/recommendations/"
)

type school struct {
	w                                *testkit.World
	store                            *PostgresStore
	tutors                           *tutoring.PostgresStore
	id, other                        int64
	head, teacher, otherHead, parent int64
	struggling, steady, class        int64
}

func newSchool(t *testing.T) school {
	w := testkit.New(t)
	tutors := tutoring.NewPostgresStore(w.Pool).WithProviders(map[string]finance.Provider{"mtn_momo": finance.Sandbox{}, "airtel_money": finance.Sandbox{}})
	store := NewPostgresStore(w.Pool).WithCharger(tutors)
	r := chi.NewRouter()
	NewHandler(store, w.Auth.RequireUser).Mount(r)
	w.Router = r
	s := school{w: w, store: store, tutors: tutors, id: w.School("Ops School"), other: w.School("Other Ops School")}
	s.head = w.Person("teacher", "headteacher", s.id)
	s.teacher = w.Person("teacher", "subject_teacher", s.id)
	s.otherHead = w.Person("teacher", "headteacher", s.other)
	s.struggling = w.Person("student", "student", s.id)
	s.steady = w.Person("student", "student", s.id)
	s.parent = w.Person("parent", "", 0)
	w.LinkParent(s.parent, s.struggling, "approved")
	class := w.Class(s.id, s.teacher)
	w.Enrol(class, s.struggling)
	w.Enrol(class, s.steady)
	w.Joined(class, s.struggling, time.Now().AddDate(0, -2, 0))
	w.Joined(class, s.steady, time.Now().AddDate(0, -2, 0))
	s.class = class
	return s
}

func (s school) exec(t *testing.T, sql string, args ...any) {
	t.Helper()
	if _, err := s.w.Pool.Exec(context.Background(), sql, args...); err != nil {
		t.Fatalf("%s: %v", sql, err)
	}
}

// recentWork: ten school days of register (the struggling learner absent throughout), and one piece of the
// teacher's work due three days ago that only the steady learner handed in, on time.
func (s school) recentWork(t *testing.T, now time.Time) {
	term := s.w.Term(s.id)
	for d := 1; d <= 10; d++ {
		day := now.AddDate(0, 0, -d)
		for _, who := range []struct {
			id     int64
			status string
		}{{s.struggling, "absent"}, {s.steady, "present"}} {
			s.exec(t, `INSERT INTO attendance_dailyregister (record_date, status, notes, created_at, institution_id, recorded_by_id, student_id, term_id)
				VALUES ($1, $2, '', now(), $3, $4, $5, $6)`, day, who.status, s.id, s.teacher, who.id, term)
		}
	}
	var work int64
	if err := s.w.Pool.QueryRow(context.Background(), `INSERT INTO assessments_assessment (type, source, max_score, created_at, instructions, is_published, title, due_at, created_by_id)
		VALUES ('assignment', 'teacher', 100, $1, '', true, 'Fractions practice', $2, $3) RETURNING id`,
		now.AddDate(0, 0, -7), now.AddDate(0, 0, -3), s.teacher).Scan(&work); err != nil {
		t.Fatal(err)
	}
	s.exec(t, `INSERT INTO assessment_classes (assessment_id, class_id) VALUES ($1, $2)`, work, s.class)
	s.exec(t, `INSERT INTO assessments_submission (status, submitted_at, answers_data, total_score, assessment_id, student_id)
		VALUES ('submitted', $1, '{}', NULL, $2, $3)`, now.AddDate(0, 0, -4), work, s.steady)
}

func (s school) list(t *testing.T, who int64, tier string) []map[string]any {
	t.Helper()
	code, body := s.w.Call(who, http.MethodGet, riskURL+"?tier="+tier, nil)
	if code != http.StatusOK {
		t.Fatalf("list as %d: %d %v", who, code, body)
	}
	out := []map[string]any{}
	for _, r := range body["results"].([]any) {
		out = append(out, r.(map[string]any))
	}
	return out
}

func TestStudentsNeverReachTheOperationalLayer(t *testing.T) {
	s := newSchool(t)
	for _, c := range []struct{ method, path string }{
		{http.MethodGet, riskURL},
		{http.MethodPost, riskURL + "1/acknowledge/"},
		{http.MethodPost, riskURL + "1/resolve/"},
		{http.MethodGet, recURL},
		{http.MethodPost, recURL + "1/accept/"},
		{http.MethodPost, recURL + "1/dismiss/"},
		{http.MethodGet, "/api/v1/ops/anything-else/"},
		{http.MethodDelete, "/api/v1/ops/"},
	} {
		if code, _ := s.w.Call(s.steady, c.method, c.path, nil); code != http.StatusForbidden {
			t.Errorf("a student, %s %s: want 403, got %d", c.method, c.path, code)
		}
	}
	if code, _ := s.w.Call(s.teacher, http.MethodGet, "/api/v1/ops/anything-else/", nil); code != http.StatusNotFound {
		t.Errorf("a teacher on an unknown path: want 404, got %d", code)
	}
	if code, _ := s.w.Call(0, http.MethodGet, riskURL, nil); code != http.StatusUnauthorized {
		t.Errorf("nobody signed in: want 401, got %d", code)
	}
}

// Work the teacher set another class, or that was due before a learner joined, is not work they are missing
// (acceptance retest, 31 Dec 2026).
func TestOnlyWorkSetForTheLearnerCountsAsMissing(t *testing.T) {
	s := newSchool(t)
	now := time.Now()
	s.recentWork(t, now)
	newcomer := s.w.Person("student", "student", s.id)
	s.w.Enrol(s.class, newcomer)
	elsewhere := s.w.Class(s.id, s.teacher)
	var work int64
	if err := s.w.Pool.QueryRow(t.Context(), `INSERT INTO assessments_assessment (type, source, max_score, created_at, instructions, is_published, title, due_at, created_by_id)
		VALUES ('assignment', 'teacher', 100, $1, '', true, 'Another class''s work', $1, $2) RETURNING id`, now.AddDate(0, 0, -2), s.teacher).Scan(&work); err != nil {
		t.Fatal(err)
	}
	s.exec(t, `INSERT INTO assessment_classes (assessment_id, class_id) VALUES ($1, $2)`, work, elsewhere)
	if _, err := s.store.SweepSchool(t.Context(), s.id, now); err != nil {
		t.Fatal(err)
	}
	want := map[float64]float64{float64(s.struggling): 1, float64(s.steady): 0, float64(newcomer): 0}
	for _, row := range s.list(t, s.head, "low") {
		id := row["student"].(map[string]any)["id"].(float64)
		if missing := row["drivers"].(map[string]any)["submissions"].(map[string]any)["missing"]; missing != want[id] {
			t.Errorf("missing work, want %v: %v", want[id], row)
		}
	}
}

func TestStrugglingLearnersAreFlaggedForTheirTeachersAndLeaders(t *testing.T) {
	s := newSchool(t)
	now := time.Now()
	s.recentWork(t, now)
	ctx := context.Background()

	sum, err := s.store.SweepSchool(ctx, s.id, now)
	if err != nil || sum.Scored != 2 || sum.Raised != 1 {
		t.Fatalf("both learners scored, one raised: %+v %v", sum, err)
	}
	rows := s.list(t, s.teacher, "low")
	if len(rows) != 2 {
		t.Fatalf("the teacher sees both learners in their class: %v", rows)
	}
	top := rows[0]
	if top["student"].(map[string]any)["id"] != float64(s.struggling) || top["score"] != float64(50) || top["tier"] != "high" || top["status"] != "open" {
		t.Errorf("absent every day (30) and the work missing (20): %v", top)
	}
	drivers := top["drivers"].(map[string]any)
	if drivers["attendance"].(map[string]any)["absent"] != float64(10) || drivers["submissions"].(map[string]any)["missing"] != float64(1) {
		t.Errorf("the drivers say why: %v", drivers)
	}
	if rows[1]["score"] != float64(0) || rows[1]["tier"] != "low" {
		t.Errorf("the steady learner: %v", rows[1])
	}
	if got := s.list(t, s.teacher, "watch"); len(got) != 1 {
		t.Errorf("watch and above: %v", got)
	}
	if got := s.list(t, s.head, "low"); len(got) != 2 {
		t.Errorf("the head sees their school: %v", got)
	}
	if got := s.list(t, s.otherHead, "low"); len(got) != 0 {
		t.Errorf("another school's head sees nothing: %v", got)
	}
	if got := s.list(t, s.parent, "low"); len(got) != 1 || got[0]["student"].(map[string]any)["id"] != float64(s.struggling) {
		t.Errorf("a parent sees their own child, and only them: %v", got)
	}
	for _, who := range []int64{s.teacher, s.head} {
		if n := s.w.Notes(who, "risk_alert"); n != 1 {
			t.Errorf("%d told once about the rise to high: %d", who, n)
		}
	}
	if n := s.w.Notes(s.otherHead, "risk_alert"); n != 0 {
		t.Errorf("another school's head isn't told: %d", n)
	}

	// The same inputs again: the same score, and nobody is told twice.
	if sum, err := s.store.SweepSchool(ctx, s.id, now); err != nil || sum.Raised != 0 {
		t.Fatalf("a repeat sweep raises nothing: %+v %v", sum, err)
	}
	if n := s.w.Notes(s.teacher, "risk_alert"); n != 1 {
		t.Errorf("still one alert: %d", n)
	}

	id := int64(top["id"].(float64))
	act := func(who int64, action string) int {
		code, _ := s.w.Call(who, http.MethodPost, fmt.Sprintf("%s%d/%s/", riskURL, id, action), nil)
		return code
	}
	if code := act(s.otherHead, "acknowledge"); code != http.StatusNotFound {
		t.Errorf("another school's head can't touch it: %d", code)
	}
	if code := act(s.parent, "resolve"); code != http.StatusNotFound {
		t.Errorf("a parent sees it but only staff act on it: %d", code)
	}
	if code := act(s.teacher, "acknowledge"); code != http.StatusOK {
		t.Errorf("the teacher acknowledges: %d", code)
	}
	if code := act(s.head, "resolve"); code != http.StatusOK {
		t.Errorf("the head resolves: %d", code)
	}
	if got := s.list(t, s.teacher, "low"); len(got) != 1 {
		t.Errorf("a resolved learner leaves the list: %v", got)
	}

	// A rise to a worse tier reopens it and tells people again.
	s.exec(t, `UPDATE ops.student_risk_snapshots SET risk_tier = 'watch' WHERE id = $1`, id)
	if sum, err := s.store.SweepSchool(ctx, s.id, now); err != nil || sum.Raised != 1 {
		t.Fatalf("watch to high is a rise: %+v %v", sum, err)
	}
	if got := s.list(t, s.teacher, "high"); len(got) != 1 || got[0]["status"] != "open" {
		t.Errorf("reopened: %v", got)
	}
	if n := s.w.Notes(s.teacher, "risk_alert"); n != 2 {
		t.Errorf("told again: %d", n)
	}
}

// weakTopic gives the struggling learner two marked tests on one topic (30% and 40%), a vetted library set
// on that topic, and two tutors in its subject, only one of them verified by Maple.
func (s school) weakTopic(t *testing.T, now time.Time) (topic, verified, unverified int64) {
	ctx := context.Background()
	var subject int64
	name := fmt.Sprintf("Ops Maths %d", s.id)
	if err := s.w.Pool.QueryRow(ctx, `INSERT INTO curriculum_subject (name) VALUES ($1) RETURNING id`, name).Scan(&subject); err != nil {
		t.Fatal(err)
	}
	if err := s.w.Pool.QueryRow(ctx, `INSERT INTO curriculum_topic (name, "order", class_level_id, subject_id)
		VALUES ('Fractions', 1, (SELECT id FROM curriculum_classlevel ORDER BY id LIMIT 1), $1) RETURNING id`, subject).Scan(&topic); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		ctx := context.Background()
		_, _ = s.w.Pool.Exec(ctx, `UPDATE assessments_assessment SET topic_id = NULL WHERE topic_id = $1`, topic)
		_, _ = s.w.Pool.Exec(ctx, `DELETE FROM resources_contentassignment WHERE content_item_id IN (SELECT id FROM resources_contentitem WHERE topic_id = $1)`, topic)
		_, _ = s.w.Pool.Exec(ctx, `DELETE FROM resources_contentitem WHERE topic_id = $1`, topic)
		_, _ = s.w.Pool.Exec(ctx, `DELETE FROM tutor_bookings WHERE tutor_id IN ($1, $2)`, verified, unverified)
		_, _ = s.w.Pool.Exec(ctx, `DELETE FROM wallet_entries WHERE user_id = $1`, s.parent)
		_, _ = s.w.Pool.Exec(ctx, `DELETE FROM tutor_profiles WHERE user_id IN ($1, $2)`, verified, unverified)
		_, _ = s.w.Pool.Exec(ctx, `DELETE FROM curriculum_topic WHERE id = $1`, topic)
		_, _ = s.w.Pool.Exec(ctx, `DELETE FROM curriculum_subject WHERE id = $1`, subject)
	})
	for i, mark := range []int{30, 40} {
		var test, sub int64
		if err := s.w.Pool.QueryRow(ctx, `INSERT INTO assessments_assessment (type, source, max_score, created_at, instructions, is_published, title, topic_id, created_by_id)
			VALUES ('quiz', 'teacher', 100, $1, '', true, 'Fractions check', $2, $3) RETURNING id`, now.AddDate(0, 0, -6+i), topic, s.teacher).Scan(&test); err != nil {
			t.Fatal(err)
		}
		if err := s.w.Pool.QueryRow(ctx, `INSERT INTO assessments_submission (status, submitted_at, answers_data, total_score, assessment_id, student_id)
			VALUES ('graded', $1, '{}', $2, $3, $4) RETURNING id`, now.AddDate(0, 0, -6+i), mark, test, s.struggling).Scan(&sub); err != nil {
			t.Fatal(err)
		}
		s.exec(t, `INSERT INTO grading_graderecord (score, teacher_feedback, graded_at, submission_id) VALUES ($1, '', $2, $3)`, mark, now.AddDate(0, 0, -5+i), sub)
	}
	s.exec(t, `INSERT INTO resources_contentitem (id, title, description, content_type, owner_type, school_level, visibility_scope, publication_status,
		moderation_status, rejection_reason, external_url, mime_type, vimeo_video_id, vimeo_upload_status, language, version, is_featured,
		created_at, updated_at, uploaded_by_id, topic_id, subject_id, published_at)
		VALUES (gen_random_uuid(), 'Fractions practice set', '', 'worksheet', 'platform', 'primary', 'global', 'published', 'approved', '', '', '', '', 'none',
		        'en', 1, false, now(), now(), $1, $2, $3, now())`, s.teacher, topic, subject)
	s.exec(t, `INSERT INTO resources_contentitem (id, title, description, content_type, owner_type, school_level, visibility_scope, publication_status,
		moderation_status, rejection_reason, external_url, mime_type, vimeo_video_id, vimeo_upload_status, language, version, is_featured,
		created_at, updated_at, uploaded_by_id, topic_id, subject_id, published_at)
		VALUES (gen_random_uuid(), 'Unvetted fractions notes', '', 'notes', 'platform', 'primary', 'global', 'published', 'pending', '', '', '', '', 'none',
		        'en', 1, true, now(), now(), $1, $2, $3, now())`, s.teacher, topic, subject)
	verified = s.w.Person("teacher", "", 0)
	unverified = s.w.Person("teacher", "", 0)
	s.exec(t, `UPDATE accounts_user SET verified_at = NULL WHERE id = $1`, unverified)
	for _, tutor := range []int64{verified, unverified} {
		s.exec(t, `INSERT INTO tutor_profiles (user_id, subject, price_minor, currency, session_minutes, meeting_link, available)
			VALUES ($1, $2, 20000, 'UGX', 30, 'https://meet.google.com/abc-defg-hij', true)`, tutor, name)
	}
	return topic, verified, unverified
}

func (s school) recs(t *testing.T, who int64, status string) []map[string]any {
	t.Helper()
	code, body := s.w.Call(who, http.MethodGet, recURL+"?status="+status, nil)
	if code != http.StatusOK {
		t.Fatalf("recommendations as %d: %d %v", who, code, body)
	}
	out := []map[string]any{}
	for _, r := range body["results"].([]any) {
		out = append(out, r.(map[string]any))
	}
	return out
}

func byType(list []map[string]any, kind string) []map[string]any {
	var out []map[string]any
	for _, r := range list {
		if r["type"] == kind {
			out = append(out, r)
		}
	}
	return out
}

func TestRiskTurnsIntoRecommendationsForTeachersAndParents(t *testing.T) {
	s := newSchool(t)
	now := time.Now()
	s.recentWork(t, now)
	_, verified, unverified := s.weakTopic(t, now)
	ctx := context.Background()

	sum, err := s.store.SweepSchool(ctx, s.id, now)
	if err != nil || sum.Recommended == 0 {
		t.Fatalf("an at-risk learner gets recommendations: %+v %v", sum, err)
	}

	teacher := s.recs(t, s.teacher, "pending")
	remedial := byType(teacher, "remedial_set")
	if len(remedial) != 1 {
		t.Fatalf("one remedial set for the weak topic: %v", teacher)
	}
	r := remedial[0]
	p := r["payload"].(map[string]any)
	if r["student"].(map[string]any)["id"] != float64(s.struggling) || p["topic"] != "Fractions" || p["average"] != float64(35) {
		t.Errorf("which learner, which topic, how weak: %v", r)
	}
	items := p["items"].([]any)
	if len(items) != 1 || items[0].(map[string]any)["title"] != "Fractions practice set" {
		t.Errorf("only vetted library items: %v", items)
	}
	if r["risk"].(map[string]any)["tier"] != "high" {
		t.Errorf("the learner's current risk comes with it: %v", r["risk"])
	}
	intervention := byType(teacher, "intervention")
	if len(intervention) != 1 || intervention[0]["payload"].(map[string]any)["reason"] != "attendance" {
		t.Errorf("absent every day: an attendance check-in: %v", intervention)
	}
	for _, x := range teacher {
		if x["student"].(map[string]any)["id"] == float64(s.steady) {
			t.Errorf("nothing for a learner at low risk: %v", x)
		}
	}

	parent := s.recs(t, s.parent, "pending")
	tutors := byType(parent, "marketplace_tutor")
	if len(tutors) != 1 {
		t.Fatalf("one tutor suggestion for the weak subject: %v", parent)
	}
	list := tutors[0]["payload"].(map[string]any)["tutors"].([]any)
	if len(list) != 1 || list[0].(map[string]any)["id"] != float64(verified) {
		t.Errorf("only tutors Maple has verified (not %d): %v", unverified, list)
	}
	if got := s.recs(t, s.head, "pending"); len(got) != 0 {
		t.Errorf("the head isn't sent class suggestions: %v", got)
	}

	// Nobody is offered the same thing twice.
	if sum, err := s.store.SweepSchool(ctx, s.id, now); err != nil || sum.Recommended != 0 {
		t.Fatalf("a repeat sweep adds nothing: %+v %v", sum, err)
	}
	decide := func(who int64, id any, action string) int {
		code, _ := s.w.Call(who, http.MethodPost, fmt.Sprintf("%s%d/%s/", recURL, int64(id.(float64)), action), nil)
		return code
	}
	if code := decide(s.parent, r["id"], "accept"); code != http.StatusNotFound {
		t.Errorf("someone else's suggestion: want 404, got %d", code)
	}
	if code := decide(s.teacher, r["id"], "dismiss"); code != http.StatusOK {
		t.Errorf("the teacher dismisses it: %d", code)
	}
	if code := decide(s.teacher, r["id"], "accept"); code != http.StatusNotFound {
		t.Errorf("a decided suggestion stays decided: %d", code)
	}
	if code, _ := s.accept(s.parent, tutors[0]["id"], map[string]any{"tutor": verified, "method": "mtn_momo", "phone": "+256772000222"}); code != http.StatusOK {
		t.Errorf("the parent books one of the tutors: %d", code)
	}
	if sum, err := s.store.SweepSchool(ctx, s.id, now); err != nil || sum.Recommended != 0 {
		t.Fatalf("a dismissed suggestion doesn't come back: %+v %v", sum, err)
	}
	if got := byType(s.recs(t, s.teacher, "pending"), "remedial_set"); len(got) != 0 {
		t.Errorf("no longer pending: %v", got)
	}
	if got := s.recs(t, s.teacher, "dismissed"); len(got) != 1 {
		t.Errorf("listed as dismissed: %v", got)
	}
	if got := s.recs(t, s.parent, "accepted"); len(got) != 1 {
		t.Errorf("listed as accepted: %v", got)
	}
}

func (s school) accept(who int64, id any, body any) (int, map[string]any) {
	return s.w.Call(who, http.MethodPost, fmt.Sprintf("%s%d/accept/", recURL, int64(id.(float64))), body)
}

func TestAcceptingAssignsTheSetAndBooksTheTutor(t *testing.T) {
	s := newSchool(t)
	now := time.Now()
	s.recentWork(t, now)
	_, verified, unverified := s.weakTopic(t, now)
	ctx := context.Background()
	if _, err := s.store.SweepSchool(ctx, s.id, now); err != nil {
		t.Fatal(err)
	}
	teacher := s.recs(t, s.teacher, "pending")

	// The teacher accepts the remedial set: its items become the learner's assigned reading.
	set := byType(teacher, "remedial_set")[0]
	code, res := s.accept(s.teacher, set["id"], nil)
	if code != http.StatusOK || res["outcome"].(map[string]any)["assigned"] != float64(1) {
		t.Fatalf("accepting assigns the set: %d %v", code, res)
	}
	var title, by, kind string
	if err := s.w.Pool.QueryRow(ctx, `SELECT i.title, a.assigned_by_id::text, a.assignment_type FROM resources_contentassignment a
		JOIN resources_contentitem i ON i.id = a.content_item_id WHERE a.student_id = $1 AND a.is_active`, s.struggling).Scan(&title, &by, &kind); err != nil {
		t.Fatalf("the learner's assigned reading: %v", err)
	}
	if title != "Fractions practice set" || by != fmt.Sprint(s.teacher) || kind != "recommended" {
		t.Errorf("assigned by their teacher: %s %s %s", title, by, kind)
	}
	if n := s.w.Notes(s.struggling, "reading"); n != 1 {
		t.Errorf("the learner is told what to practise: %d", n)
	}

	// A check-in is simply marked done.
	check := byType(teacher, "intervention")[0]
	if code, res := s.accept(s.teacher, check["id"], nil); code != http.StatusOK || res["outcome"].(map[string]any)["done"] != true {
		t.Errorf("a check-in is marked done: %d %v", code, res)
	}

	// The parent books one of the suggested tutors and pays by mobile money; once it is paid the tutor sets the time.
	tutors := byType(s.recs(t, s.parent, "pending"), "marketplace_tutor")[0]
	if code, _ := s.accept(s.parent, tutors["id"], nil); code != http.StatusBadRequest {
		t.Errorf("which tutor: want 400, got %d", code)
	}
	if code, _ := s.accept(s.parent, tutors["id"], map[string]any{"tutor": unverified}); code != http.StatusBadRequest {
		t.Errorf("only a tutor the suggestion lists: want 400, got %d", code)
	}
	if code, res := s.accept(s.parent, tutors["id"], map[string]any{"tutor": verified}); code != http.StatusBadRequest {
		t.Errorf("how to pay: want 400, got %d %v", code, res)
	}
	if got := byType(s.recs(t, s.parent, "pending"), "marketplace_tutor"); len(got) != 1 {
		t.Errorf("still waiting after a refused booking: %v", got)
	}
	code, res = s.accept(s.parent, tutors["id"], map[string]any{"tutor": verified, "method": "airtel_money", "phone": "+256701000222"})
	if code != http.StatusOK {
		t.Fatalf("the parent books the tutor: %d %v", code, res)
	}
	booking := int64(res["outcome"].(map[string]any)["booking"].(float64))
	var status string
	var learner, payer int64
	if err := s.w.Pool.QueryRow(ctx, `SELECT status, learner_id, payer_id FROM tutor_bookings WHERE id = $1`, booking).Scan(&status, &learner, &payer); err != nil {
		t.Fatal(err)
	}
	if status != "awaiting_payment" || learner != s.struggling || payer != s.parent {
		t.Errorf("a session for the child, paid by the parent, waiting for the payment: %s %d %d", status, learner, payer)
	}
	var ref string
	var amount int64
	if err := s.w.Pool.QueryRow(ctx, `SELECT provider_reference, amount_minor FROM tutoring_payments WHERE booking_id = $1 AND payer_id = $2`,
		booking, s.parent).Scan(&ref, &amount); err != nil || ref == "" || amount != 20000 {
		t.Fatalf("the tutor's price (20,000) is charged to the parent's number: %q %d %v", ref, amount, err)
	}
	if n := s.w.Notes(verified, "tutoring_request"); n != 0 {
		t.Errorf("the tutor isn't asked before it is paid: %d", n)
	}
	if err := s.tutors.Confirm(ctx, "sandbox", ref, true, 20000, "UGX", ""); err != nil {
		t.Fatal(err)
	}
	var walletRows int
	if err := s.w.Pool.QueryRow(ctx, `SELECT count(*) FROM wallet_entries WHERE user_id = $1`, s.parent).Scan(&walletRows); err != nil || walletRows != 0 {
		t.Errorf("nothing passes through the parent's wallet: %d %v", walletRows, err)
	}
	if n := s.w.Notes(verified, "tutoring_request"); n != 1 {
		t.Errorf("the tutor is asked to set a time: %d", n)
	}
	if got := s.recs(t, s.parent, "accepted"); len(got) != 1 {
		t.Errorf("listed as accepted: %v", got)
	}
}

// Two teachers who set the same library item for the same learner both keep their own attribution: the
// second never takes over the first one's assignment, and each teacher's note and class are kept.
func TestTwoTeachersSettingTheSameItemKeepTheirOwnAttribution(t *testing.T) {
	s := newSchool(t)
	ctx := context.Background()
	second := s.w.Person("teacher", "subject_teacher", s.id)
	s.w.Enrol(s.w.Class(s.id, second), s.struggling)
	var item string
	if err := s.w.Pool.QueryRow(ctx, `INSERT INTO resources_contentitem (id, title, description, content_type, owner_type, school_level, visibility_scope, publication_status,
		moderation_status, rejection_reason, external_url, mime_type, vimeo_video_id, vimeo_upload_status, language, version, is_featured,
		created_at, updated_at, uploaded_by_id, published_at)
		VALUES (gen_random_uuid(), 'Brackets worked examples', '', 'worksheet', 'platform', 'primary', 'global', 'published', 'approved', '', '', '', '', 'none',
		        'en', 1, false, now(), now(), $1, now()) RETURNING id::text`, s.teacher).Scan(&item); err != nil {
		t.Fatalf("library item: %v", err)
	}
	t.Cleanup(func() {
		_, _ = s.w.Pool.Exec(ctx, `DELETE FROM resources_contentassignment WHERE content_item_id = $1::uuid`, item)
		_, _ = s.w.Pool.Exec(ctx, `DELETE FROM resources_contentitem WHERE id = $1::uuid`, item)
	})
	q := dbgen.New(s.w.Pool)
	for _, teacher := range []int64{s.teacher, second} {
		payload, _ := json.Marshal(map[string]any{"topic": fmt.Sprintf("Brackets (%d)", teacher),
			"items": []map[string]string{{"id": item, "title": "Brackets worked examples"}}})
		rec := dbgen.PendingRecommendationRow{TenantID: s.id, RecType: "remedial_set", PayloadJson: payload, StudentID: s.struggling}
		if _, err := assignSet(ctx, q, teacher, rec); err != nil {
			t.Fatalf("teacher %d sets the item: %v", teacher, err)
		}
	}
	var rows int
	var first int64
	if err := s.w.Pool.QueryRow(ctx, `SELECT count(*), min(assigned_by_id) FROM resources_contentassignment
		WHERE student_id = $1 AND is_active`, s.struggling).Scan(&rows, &first); err != nil {
		t.Fatal(err)
	}
	if rows != 1 || first != s.teacher {
		t.Errorf("one item in the learner's library, still credited to the first teacher: %d rows, by %d", rows, first)
	}
	got := map[int64]string{}
	r, err := s.w.Pool.Query(ctx, `SELECT a.teacher_id, a.note FROM study_assignment_attributions a
		JOIN resources_contentassignment c ON c.id = a.assignment_id WHERE c.student_id = $1 ORDER BY a.teacher_id`, s.struggling)
	if err != nil {
		t.Fatalf("attributions: %v", err)
	}
	for r.Next() {
		var who int64
		var note string
		if err := r.Scan(&who, &note); err != nil {
			t.Fatal(err)
		}
		got[who] = note
	}
	if len(got) != 2 || got[s.teacher] != fmt.Sprintf("Practice for Brackets (%d)", s.teacher) || got[second] != fmt.Sprintf("Practice for Brackets (%d)", second) {
		t.Errorf("both teachers keep their own note: %v", got)
	}
}
