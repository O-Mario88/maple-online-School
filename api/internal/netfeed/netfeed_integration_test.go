package netfeed

import (
	"context"
	"fmt"
	"net/http"
	"strings"
	"testing"
	"time"

	"github.com/go-chi/chi/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/media"
	"github.com/O-Mario88/maple-online-School/api/internal/testkit"
)

type world struct {
	*testkit.World
	t                       *testing.T
	p5, p6                  int64
	schoolA, schoolB        int64
	teacher, leader, admin  int64
	learner, p6learner, far int64
	classP5                 int64
}

func scalar(t *testing.T, w *testkit.World, q string, args ...any) int64 {
	t.Helper()
	var id int64
	if err := w.Pool.QueryRow(context.Background(), q, args...).Scan(&id); err != nil {
		t.Fatal(err)
	}
	return id
}

func class(t *testing.T, w *testkit.World, school, teacher, level int64) int64 {
	return scalar(t, w, `INSERT INTO classes_class (title, visibility, is_published, created_at, class_level_id, institution_id, teacher_id)
		VALUES ('Network class', 'private', true, now(), $1, $2, $3) RETURNING id`, level, school, teacher)
}

// newWorld: school A with a P5 class (its teacher and a learner), a P6 learner and a leader; school B with
// a P5 learner of its own; and a Maple moderator. School A's network profile is verified.
func newWorld(t *testing.T) *world {
	w := testkit.New(t)
	signer := media.NewSigner([]byte("media-test-key-media-test-key-1234"), time.Hour)
	r := chi.NewRouter()
	NewHandler(NewPostgresStore(w.Pool), media.NewPhotoLinks(w.Pool, signer), w.Auth.RequireUser).Mount(r)
	w.Router = r
	t.Cleanup(func() {
		ctx := context.Background()
		people := `(SELECT id FROM accounts_user WHERE email LIKE '%@testkit.test')`
		posts := `(SELECT id FROM net_posts WHERE author_id IN ` + people + `)`
		for _, q := range []string{
			`DELETE FROM net_shares WHERE post_id IN ` + posts + ` OR user_id IN ` + people,
			`DELETE FROM net_reports WHERE post_id IN ` + posts + ` OR reporter_id IN ` + people,
			`DELETE FROM net_answers WHERE post_id IN ` + posts + ` OR learner_id IN ` + people,
			`DELETE FROM net_reactions WHERE post_id IN ` + posts + ` OR user_id IN ` + people,
			`DELETE FROM net_comments WHERE post_id IN ` + posts + ` OR user_id IN ` + people,
			`DELETE FROM net_posts WHERE author_id IN ` + people,
			`DELETE FROM net_follows WHERE user_id IN ` + people,
		} {
			_, _ = w.Pool.Exec(ctx, q)
		}
	})
	x := &world{World: w, t: t}
	x.p5 = scalar(t, w, `SELECT id FROM curriculum_classlevel ORDER BY id LIMIT 1`)
	x.p6 = scalar(t, w, `SELECT id FROM curriculum_classlevel ORDER BY id OFFSET 1 LIMIT 1`)
	x.schoolA, x.schoolB = w.School("Network A"), w.School("Network B")
	_, err := w.Pool.Exec(context.Background(), `INSERT INTO network_profiles (school_id, slug, town, district, stay, mode, blurb, verified_at, published_at)
		VALUES ($1, $2, 'Kampala', 'Kampala', 'Day', 'Physical', 'A test school.', now(), now())`, x.schoolA, fmt.Sprintf("net-a-%d", x.schoolA))
	if err != nil {
		t.Fatal(err)
	}
	x.teacher = w.Person("teacher", "class_teacher", x.schoolA)
	x.leader = w.Person("teacher", "headteacher", x.schoolA)
	x.admin = w.Person("admin", "", 0)
	x.classP5 = class(t, w, x.schoolA, x.teacher, x.p5)
	classP6 := class(t, w, x.schoolA, x.leader, x.p6)
	x.learner, x.p6learner, x.far = w.Person("student", "", 0), w.Person("student", "", 0), w.Person("student", "", 0)
	w.Enrol(x.classP5, x.learner)
	w.Enrol(classP6, x.p6learner)
	w.Enrol(class(t, w, x.schoolB, w.Person("teacher", "class_teacher", x.schoolB), x.p5), x.far)
	return x
}

func (x *world) post(user int64, body map[string]any) (int, map[string]any) {
	return x.Call(user, http.MethodPost, "/api/v1/network/posts/", body)
}

func (x *world) sees(user, post int64, tab string) bool {
	_, feed := x.Call(user, http.MethodGet, "/api/v1/network/feed/?tab="+tab, nil)
	for _, p := range feed["results"].([]any) {
		if p.(map[string]any)["id"] == float64(post) {
			return true
		}
	}
	return false
}

func TestAQuestionReachesItsLevelAndNoOtherLevel(t *testing.T) {
	x := newWorld(t)
	code, q := x.post(x.teacher, map[string]any{"kind": "question", "scope": "maple_level", "level": x.p5, "subject": "Science",
		"title": "Why do plants need sunlight to grow?", "body": "Write a short explanation in 3–5 sentences.", "answers_visible": "after_answer"})
	if code != http.StatusCreated || q["status"] != "published" {
		t.Fatalf("a teacher asks P5 on Maple: %d %v", code, q)
	}
	id := testkit.ID(q)
	if !x.sees(x.learner, id, "all") || !x.sees(x.far, id, "all") {
		t.Error("P5 learners at both schools see the question")
	}
	if x.sees(x.p6learner, id, "all") {
		t.Error("a P6 learner never sees a P5 question")
	}
	if code, _ := x.Call(x.p6learner, http.MethodGet, fmt.Sprintf("/api/v1/network/posts/%d/", id), nil); code != http.StatusNotFound {
		t.Errorf("guessing the link doesn't help: %d", code)
	}
	if code, _ := x.post(x.teacher, map[string]any{"kind": "question", "scope": "maple_level", "level": x.p6, "body": "Not my level"}); code != http.StatusForbidden {
		t.Errorf("a teacher can't reach a level they don't teach: %d", code)
	}
	if code, _ := x.post(x.teacher, map[string]any{"kind": "question", "scope": "maple_level", "level": x.p5, "body": ""}); code != http.StatusBadRequest {
		t.Errorf("a post needs words: %d", code)
	}
}

func TestLearnersAnswerInTheirOwnWordsFirst(t *testing.T) {
	x := newWorld(t)
	_, q := x.post(x.teacher, map[string]any{"kind": "question", "scope": "maple_level", "level": x.p5, "body": "Why do plants need sunlight?", "answers_visible": "after_answer"})
	answers := fmt.Sprintf("/api/v1/network/posts/%d/answers/", testkit.ID(q))
	if _, res := x.Call(x.learner, http.MethodGet, answers, nil); res["shown"] != "none" || len(res["results"].([]any)) != 0 {
		t.Errorf("others' answers are hidden before answering: %v", res)
	}
	if code, _ := x.Call(x.far, http.MethodPost, answers, map[string]any{"body": "They make food from sunlight."}); code != http.StatusCreated {
		t.Errorf("a P5 learner at another school answers: %d", code)
	}
	code, mine := x.Call(x.learner, http.MethodPost, answers, map[string]any{"body": "Sunlight gives plants energy for photosynthesis."})
	if code != http.StatusCreated {
		t.Fatalf("answer: %d %v", code, mine)
	}
	if code, _ := x.Call(x.learner, http.MethodPost, answers, map[string]any{"body": "Again"}); code != http.StatusConflict {
		t.Errorf("one answer each: %d", code)
	}
	if _, res := x.Call(x.learner, http.MethodGet, answers, nil); len(res["results"].([]any)) != 2 {
		t.Errorf("after answering, the learner sees both: %v", res)
	}
	if code, _ := x.Call(x.p6learner, http.MethodPost, answers, map[string]any{"body": "Sneaking in"}); code != http.StatusNotFound {
		t.Errorf("another level can't answer: %d", code)
	}
	if code, _ := x.Call(x.teacher, http.MethodPost, answers, map[string]any{"body": "Teachers don't"}); code != http.StatusForbidden {
		t.Errorf("teachers don't answer their own questions: %d", code)
	}
	feedback := fmt.Sprintf("/api/v1/network/answers/%d/feedback/", testkit.ID(mine))
	if code, _ := x.Call(x.far, http.MethodPost, feedback, map[string]any{"feedback": "Nice", "helpful": true}); code != http.StatusForbidden {
		t.Errorf("only the asking teacher gives feedback: %d", code)
	}
	if code, _ := x.Call(x.teacher, http.MethodPost, feedback, map[string]any{"feedback": "Good — say where the energy goes.", "helpful": true}); code != http.StatusOK {
		t.Errorf("teacher feedback: %d", code)
	}
	_, res := x.Call(x.learner, http.MethodGet, answers, nil)
	for _, a := range res["results"].([]any) {
		if row := a.(map[string]any); row["id"] == float64(testkit.ID(mine)) && (row["feedback"] != "Good — say where the energy goes." || row["helpful"] != true || row["mine"] != true) {
			t.Errorf("the learner sees the teacher's feedback: %v", row)
		}
	}
	_, farRes := x.Call(x.far, http.MethodGet, answers, nil)
	for _, a := range farRes["results"].([]any) {
		if row := a.(map[string]any); row["id"] == float64(testkit.ID(mine)) && (row["feedback"] != "" || row["helpful"] != false || row["feedback_at"] != nil) {
			t.Errorf("another learner must not see private teacher feedback on a peer's answer: %v", row)
		}
	}
}

func TestALearnersPostWaitsForAModerator(t *testing.T) {
	x := newWorld(t)
	code, p := x.post(x.learner, map[string]any{"kind": "post", "scope": "school_level", "school": x.schoolA, "level": x.p5, "body": "Here are my notes on the water cycle."})
	if code != http.StatusCreated || p["status"] != "pending" {
		t.Fatalf("a learner's post is held: %d %v", code, p)
	}
	id := testkit.ID(p)
	if !x.sees(x.learner, id, "all") || x.sees(x.far, id, "all") || x.sees(x.p6learner, id, "all") {
		t.Error("until it's approved only its writer sees it")
	}
	_, queue := x.Call(x.leader, http.MethodGet, "/api/v1/network/moderation/", nil)
	found := false
	for _, it := range queue["results"].([]any) {
		found = found || it.(map[string]any)["id"] == float64(id)
	}
	if !found {
		t.Errorf("the school's leader sees it waiting: %v", queue)
	}
	moderate := fmt.Sprintf("/api/v1/network/posts/%d/moderate/", id)
	if code, _ := x.Call(x.learner, http.MethodPost, moderate, map[string]any{"decision": "publish"}); code != http.StatusForbidden {
		t.Errorf("learners don't moderate: %d", code)
	}
	if code, _ := x.Call(x.leader, http.MethodPost, moderate, map[string]any{"decision": "publish"}); code != http.StatusOK {
		t.Errorf("the leader approves it: %d", code)
	}
	if n := x.Notes(x.learner, "network_post"); n != 1 {
		t.Errorf("its writer is told %d times that it is approved, want once", n)
	}
	if code, _ := x.Call(x.leader, http.MethodPost, moderate, map[string]any{"decision": "publish"}); code != http.StatusOK || x.Notes(x.learner, "network_post") != 1 {
		t.Errorf("a post kept as it was tells its writer nothing: %d", code)
	}
	if !x.sees(x.teacher, id, "all") || x.sees(x.far, id, "all") {
		t.Error("approved, it reaches P5 at its school only")
	}
	p6Teacher := x.Person("teacher", "class_teacher", x.schoolA)
	class(t, x.World, x.schoolA, p6Teacher, x.p6)
	if x.sees(p6Teacher, id, "all") {
		t.Error("a P6 teacher at the same school doesn't see P5 learners' posts")
	}
	if code, _ := x.post(x.learner, map[string]any{"kind": "post", "scope": "maple_level", "level": x.p6, "body": "Hello P6"}); code != http.StatusForbidden {
		t.Errorf("a learner can't post to another level: %d", code)
	}
}

func TestReactionsReportsAndSchools(t *testing.T) {
	x := newWorld(t)
	_, q := x.post(x.teacher, map[string]any{"kind": "idea", "scope": "teachers", "title": "Think-Pair-Share", "body": "It works in large classes."})
	idea := testkit.ID(q)
	if x.sees(x.learner, idea, "all") || !x.sees(x.leader, idea, "all") {
		t.Error("the teacher network is for teachers")
	}
	like := fmt.Sprintf("/api/v1/network/posts/%d/reactions/like/", idea)
	if code, _ := x.Call(x.leader, http.MethodPut, like, nil); code != http.StatusNoContent {
		t.Errorf("like: %d", code)
	}
	_, one := x.Call(x.leader, http.MethodGet, fmt.Sprintf("/api/v1/network/posts/%d/", idea), nil)
	if one["likes"] != float64(1) || one["liked"] != true {
		t.Errorf("the like counts: %v", one)
	}
	if code, _ := x.Call(x.leader, http.MethodPut, fmt.Sprintf("/api/v1/network/posts/%d/reactions/cheer/", idea), nil); code != http.StatusBadRequest {
		t.Errorf("unknown reaction: %d", code)
	}
	if code, _ := x.Call(x.leader, http.MethodPost, fmt.Sprintf("/api/v1/network/posts/%d/report/", idea), map[string]any{"reason": "Spam or not about learning"}); code != http.StatusNoContent {
		t.Errorf("report: %d", code)
	}
	if x.sees(x.leader, idea, "all") {
		t.Error("a reported post leaves the reporter's feed")
	}
	if _, queue := x.Call(x.admin, http.MethodGet, "/api/v1/network/moderation/", nil); len(queue["results"].([]any)) == 0 {
		t.Error("Maple's moderators see the report")
	}

	code, ev := x.post(x.leader, map[string]any{"kind": "event", "scope": "public", "as_school": x.schoolA, "title": "Open Day", "body": "Tour our campus on 12 November."})
	if code != http.StatusCreated {
		t.Fatalf("a verified school posts: %d %v", code, ev)
	}
	if code, _ := x.post(x.teacher, map[string]any{"kind": "event", "scope": "public", "as_school": x.schoolA, "body": "Not my school to speak for"}); code != http.StatusForbidden {
		t.Errorf("only leaders post for the school: %d", code)
	}
	if code, _ := x.post(x.leader, map[string]any{"kind": "event", "scope": "public", "as_school": x.schoolB, "body": "Another school"}); code != http.StatusForbidden {
		t.Errorf("a leader can't post for another school: %d", code)
	}
	event := testkit.ID(ev)
	parent := x.Person("parent", "", 0)
	if !x.sees(parent, event, "schools") || x.sees(parent, event, "following") {
		t.Error("everyone sees a school's public post, under Schools")
	}
	if code, _ := x.Call(parent, http.MethodPut, fmt.Sprintf("/api/v1/network/schools/%d/follow/", x.schoolA), nil); code != http.StatusNoContent {
		t.Errorf("follow: %d", code)
	}
	if !x.sees(parent, event, "following") {
		t.Error("a followed school's posts are under Following")
	}

	comments := fmt.Sprintf("/api/v1/network/posts/%d/comments/", event)
	if code, c := x.Call(x.learner, http.MethodPost, comments, map[string]any{"body": "Can I come with my parents?"}); code != http.StatusCreated || c["status"] != "pending" {
		t.Errorf("a learner's comment waits for a moderator: %d %v", code, c)
	}
	if _, list := x.Call(parent, http.MethodGet, comments, nil); len(list["results"].([]any)) != 0 {
		t.Errorf("others don't see a waiting comment: %v", list)
	}
}

func TestLearnersJoinAProjectButNotOtherPosts(t *testing.T) {
	x := newWorld(t)
	_, p := x.post(x.teacher, map[string]any{"kind": "project", "scope": "maple_level", "level": x.p5, "title": "Our Local Plants", "body": "Find three plants near your home."})
	project := testkit.ID(p)
	join := fmt.Sprintf("/api/v1/network/posts/%d/reactions/join/", project)
	if code, _ := x.Call(x.learner, http.MethodPut, join, nil); code != http.StatusNoContent {
		t.Fatalf("a P5 learner joins: %d", code)
	}
	_, one := x.Call(x.learner, http.MethodGet, fmt.Sprintf("/api/v1/network/posts/%d/", project), nil)
	if one["joined"] != true || one["joins"] != float64(1) {
		t.Errorf("the join shows: %v", one)
	}
	if code, _ := x.Call(x.p6learner, http.MethodPut, join, nil); code != http.StatusNotFound {
		t.Errorf("a P6 learner can't join a P5 project: %d", code)
	}
	_, q := x.post(x.teacher, map[string]any{"kind": "question", "scope": "maple_level", "level": x.p5, "body": "Why do plants need sunlight?"})
	if code, _ := x.Call(x.learner, http.MethodPut, fmt.Sprintf("/api/v1/network/posts/%d/reactions/join/", testkit.ID(q)), nil); code != http.StatusBadRequest {
		t.Errorf("only projects can be joined: %d", code)
	}
}

func TestUnverifiedSelfRegisteredTeacherCannotPost(t *testing.T) {
	x := newWorld(t)
	selfTeacher := x.Person("teacher", "", 0)
	if _, err := x.Pool.Exec(t.Context(), `UPDATE accounts_user SET verified_at = NULL WHERE id = $1`, selfTeacher); err != nil {
		t.Fatalf("unverify selfTeacher: %v", err)
	}
	if code, _ := x.post(selfTeacher, map[string]any{"kind": "idea", "scope": "teachers", "title": "Unverified", "body": "Should be blocked"}); code != http.StatusForbidden {
		t.Fatalf("unverified self-registered teacher must not post to teacher network: got %d", code)
	}
}

// A teacher at two schools is named by the school the learner knows them from, not the one they joined first.
func TestAPostNamesTheAuthorsSchoolTheViewerShares(t *testing.T) {
	x := newWorld(t)
	twoSchools := x.Person("teacher", "class_teacher", x.schoolB)
	if _, err := x.Pool.Exec(context.Background(), `INSERT INTO institutions_institutionmembership (role, status, joined_at, institution_id, user_id)
		VALUES ('class_teacher', 'active', now(), $1, $2)`, x.schoolA, twoSchools); err != nil {
		t.Fatal(err)
	}
	class(t, x.World, x.schoolA, twoSchools, x.p5)
	code, q := x.post(twoSchools, map[string]any{"kind": "question", "scope": "maple_level", "level": x.p5, "subject": "Science",
		"title": "Why do plants need sunlight to grow?", "body": "Explain in your own words."})
	if code != http.StatusCreated {
		t.Fatalf("post: %d %v", code, q)
	}
	_, got := x.Call(x.learner, http.MethodGet, fmt.Sprintf("/api/v1/network/posts/%d/", testkit.ID(q)), nil)
	author, _ := got["author"].(map[string]any)
	if place, _ := author["place"].(string); !strings.HasPrefix(place, "Network A") {
		t.Fatalf("a school A learner sees the teacher as school A's: %v", author)
	}
	_, far := x.Call(x.far, http.MethodGet, fmt.Sprintf("/api/v1/network/posts/%d/", testkit.ID(q)), nil)
	a, _ := far["author"].(map[string]any)
	if place, _ := a["place"].(string); !strings.HasPrefix(place, "Network B") {
		t.Fatalf("a school B learner sees the teacher as school B's: %v", a)
	}
}
