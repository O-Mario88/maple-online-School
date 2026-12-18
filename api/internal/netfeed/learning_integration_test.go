package netfeed

import (
	"context"
	"fmt"
	"net/http"
	"strings"
	"testing"

	"github.com/O-Mario88/maple-online-School/api/internal/testkit"
)

const learningURL = "/api/v1/network/learning/"

// withPhoto gives the person a stored profile photo.
func withPhoto(t *testing.T, x *world, user int64) {
	t.Helper()
	ctx := context.Background()
	var media string
	err := x.Pool.QueryRow(ctx, `INSERT INTO media_files (id, owner_id, content_type, size_bytes, sha256, storage_key, created_at)
		VALUES (gen_random_uuid(), $1, 'image/jpeg', 1, 'x', 'test/face', now()) RETURNING id::text`, user).Scan(&media)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := x.Pool.Exec(ctx, `INSERT INTO profile_photos (user_id, media_id, updated_at) VALUES ($1, $2, now())`, user, media); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		_, _ = x.Pool.Exec(context.Background(), `DELETE FROM profile_photos WHERE user_id = $1`, user)
		_, _ = x.Pool.Exec(context.Background(), `DELETE FROM media_files WHERE id = $1`, media)
	})
}

func flags(t *testing.T, x *world, user int64) (map[string]any, map[string]any, map[string]any) {
	t.Helper()
	code, body := x.Call(user, http.MethodGet, learningURL, nil)
	if code != http.StatusOK {
		t.Fatalf("learning space: %d %v", code, body)
	}
	return body["classmates"].(map[string]any), body["today"].(map[string]any), body["badges"].(map[string]any)
}

func TestTheLearningSpaceCountsTheLearnersLevelAtTheirSchoolWithTheirFaces(t *testing.T) {
	x := newWorld(t)
	other := class(t, x.World, x.schoolA, x.teacher, x.p5)
	pictured, plain := x.Person("student", "", 0), x.Person("student", "", 0)
	x.Enrol(other, pictured)
	x.Enrol(x.classP5, plain)
	withPhoto(t, x, pictured)

	mates, _, _ := flags(t, x, x.learner)
	faces := mates["faces"].([]any)
	if mates["count"] != float64(2) || len(faces) != 1 || !strings.Contains(faces[0].(string), "/api/v1/media/") {
		t.Fatalf("two other P5 learners at school A, one with a photo; the far school and P6 aren't counted: %v", mates)
	}
	if strings.Contains(fmt.Sprint(mates), "name") {
		t.Errorf("classmates are faces and a count, never names: %v", mates)
	}
	teacherMates, _, _ := flags(t, x, x.teacher)
	if teacherMates["count"] != float64(0) {
		t.Errorf("someone with no class of their own has no classmates here: %v", teacherMates)
	}
}

func TestTodaysTicksAndBadgesComeFromWhatTheLearnerDid(t *testing.T) {
	x := newWorld(t)
	_, today, badges := flags(t, x, x.learner)
	for _, k := range []string{"answered", "projects", "teachers", "groups"} {
		if today[k] != false {
			t.Errorf("nothing done yet: %s %v", k, today)
		}
	}
	for _, k := range []string{"active", "helpful", "projects"} {
		if badges[k] != false {
			t.Errorf("no badge yet: %s %v", k, badges)
		}
	}

	_, q := x.post(x.teacher, map[string]any{"kind": "question", "scope": "maple_level", "level": x.p5, "body": "Why do plants need sunlight?"})
	_, mine := x.Call(x.learner, http.MethodPost, fmt.Sprintf("/api/v1/network/posts/%d/answers/", testkit.ID(q)), map[string]any{"body": "To make food."})
	_, project := x.post(x.teacher, map[string]any{"kind": "project", "scope": "maple_level", "level": x.p5, "title": "Clean school", "body": "Let's plan it."})
	if code, _ := x.Call(x.learner, http.MethodPut, fmt.Sprintf("/api/v1/network/posts/%d/reactions/join/", testkit.ID(project)), nil); code != http.StatusNoContent {
		t.Fatalf("joining the project: %d", code)
	}
	_, today, badges = flags(t, x, x.learner)
	if today["answered"] != true || today["teachers"] != true || today["projects"] != true || today["groups"] != false {
		t.Errorf("answering a teacher's question and joining a project today: %v", today)
	}
	if badges["active"] != true || badges["projects"] != true || badges["helpful"] != false {
		t.Errorf("an answer and a project earn their badges; helpful waits for the teacher: %v", badges)
	}

	if code, _ := x.Call(x.teacher, http.MethodPost, fmt.Sprintf("/api/v1/network/answers/%d/feedback/", testkit.ID(mine)), map[string]any{"feedback": "Good", "helpful": true}); code != http.StatusOK {
		t.Fatalf("feedback: %d", code)
	}
	_, _, badges = flags(t, x, x.learner)
	if badges["helpful"] != true {
		t.Errorf("an answer the teacher found helpful earns Helpful Answerer: %v", badges)
	}

	ctx := context.Background()
	var squad int64
	if err := x.Pool.QueryRow(ctx, `INSERT INTO study_squads (slug, name) VALUES ($1, 'Test squad') RETURNING id`, fmt.Sprintf("net-%d", x.learner)).Scan(&squad); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		_, _ = x.Pool.Exec(context.Background(), `DELETE FROM study_squad_members WHERE squad_id = $1`, squad)
		_, _ = x.Pool.Exec(context.Background(), `DELETE FROM study_squads WHERE id = $1`, squad)
	})
	if _, err := x.Pool.Exec(ctx, `INSERT INTO study_squad_members (squad_id, user_id, member_key, display_name, joined_at) VALUES ($1, $2, 'me', 'Me', now())`, squad, x.learner); err != nil {
		t.Fatal(err)
	}
	if _, today, _ = flags(t, x, x.learner); today["groups"] != true {
		t.Errorf("joining a study group today: %v", today)
	}
}

func TestPeopleToConnectWithAreLearnersAndTeachersAtTheLearnersLevelInOtherSchools(t *testing.T) {
	x := newWorld(t)
	farTeacher := scalar(t, x.World, `SELECT teacher_id FROM classes_class c JOIN classes_classenrollment e ON e.enrolled_class_id = c.id WHERE e.student_id = $1`, x.far)
	withPhoto(t, x, x.far)
	code, body := x.Call(x.learner, http.MethodGet, "/api/v1/network/people/", nil)
	if code != http.StatusOK {
		t.Fatalf("people: %d %v", code, body)
	}
	people := body["results"].([]any)
	if len(people) != 2 {
		t.Fatalf("the P5 learner and teacher at school B, and nobody from school A or P6: %v", people)
	}
	learner, teacher := people[0].(map[string]any), people[1].(map[string]any)
	if learner["role"] != "Learner" || learner["id"] != float64(x.far) || !strings.Contains(learner["photo"].(string), "/api/v1/media/") {
		t.Errorf("a learner first, with their photo: %v", learner)
	}
	if name := learner["name"].(string); !strings.HasPrefix(name, "Test ") || !strings.HasSuffix(name, ".") || len(name) != len("Test S.") {
		t.Errorf("another school's learner is shown by first name and initial: %q", name)
	}
	if teacher["role"] != "Teacher" || teacher["id"] != float64(farTeacher) || teacher["photo"] != nil || !strings.HasPrefix(teacher["place"].(string), "Network B") {
		t.Errorf("then a teacher of that level, with their school: %v", teacher)
	}
	if _, body := x.Call(x.teacher, http.MethodGet, "/api/v1/network/people/", nil); len(body["results"].([]any)) != 0 {
		t.Errorf("only learners get suggestions here: %v", body)
	}
}

// feedPost finds one post in the viewer's feed.
func feedPost(t *testing.T, x *world, viewer, id int64) map[string]any {
	t.Helper()
	_, feed := x.Call(viewer, http.MethodGet, "/api/v1/network/feed/?tab=all", nil)
	for _, p := range feed["results"].([]any) {
		if row := p.(map[string]any); row["id"] == float64(id) {
			return row
		}
	}
	t.Fatalf("post %d isn't in the feed", id)
	return nil
}

func TestAPostCountsItsSharesAndWhatItBroughtFromBefore(t *testing.T) {
	x := newWorld(t)
	_, p := x.post(x.teacher, map[string]any{"kind": "resource", "scope": "maple_level", "level": x.p5, "body": "Revision tip"})
	id := testkit.ID(p)
	if _, err := x.Pool.Exec(context.Background(), `UPDATE net_posts SET likes_before = 250, comments_before = 40, shares_before = 30 WHERE id = $1`, id); err != nil {
		t.Fatal(err)
	}
	share := fmt.Sprintf("/api/v1/network/posts/%d/share/", id)
	if code, _ := x.Call(x.learner, http.MethodPost, share, nil); code != http.StatusNoContent {
		t.Fatalf("a learner who can see it shares it: %d", code)
	}
	if code, _ := x.Call(x.p6learner, http.MethodPost, share, nil); code != http.StatusNotFound {
		t.Errorf("another level can't share what it can't see: %d", code)
	}
	if code, _ := x.Call(x.learner, http.MethodPut, fmt.Sprintf("/api/v1/network/posts/%d/reactions/like/", id), nil); code != http.StatusNoContent {
		t.Fatalf("like: %d", code)
	}
	got := feedPost(t, x, x.learner, id)
	if got["likes"] != float64(251) || got["comments"] != float64(40) || got["shares"] != float64(31) {
		t.Errorf("counts with those from before: %v %v %v", got["likes"], got["comments"], got["shares"])
	}
}

func TestAQuestionCountsTheAnswersItBroughtFromBefore(t *testing.T) {
	x := newWorld(t)
	_, p := x.post(x.teacher, map[string]any{"kind": "question", "scope": "maple_level", "level": x.p5, "subject": "Science", "body": "Why do leaves fall?"})
	id := testkit.ID(p)
	if _, err := x.Pool.Exec(context.Background(), `UPDATE net_posts SET answers_before = 40 WHERE id = $1`, id); err != nil {
		t.Fatal(err)
	}
	if code, _ := x.Call(x.learner, http.MethodPost, fmt.Sprintf("/api/v1/network/posts/%d/answers/", id), map[string]any{"body": "Less light in autumn."}); code != http.StatusCreated {
		t.Fatalf("a learner answers: %d", code)
	}
	if got := feedPost(t, x, x.teacher, id); got["answers"] != float64(41) {
		t.Errorf("answers with those from before: %v", got["answers"])
	}
}

func TestAClassQuestionNamesItsClass(t *testing.T) {
	x := newWorld(t)
	_, q := x.post(x.teacher, map[string]any{"kind": "question", "scope": "class", "class": x.classP5, "subject": "Science", "body": "Why do leaves fall?"})
	if got := feedPost(t, x, x.teacher, testkit.ID(q)); got["class"] != float64(x.classP5) {
		t.Errorf("a class's question names the class it was asked in: %v", got["class"])
	}
	_, open := x.post(x.teacher, map[string]any{"kind": "question", "scope": "maple_level", "level": x.p5, "subject": "Science", "body": "Why is the sky blue?"})
	if got := feedPost(t, x, x.teacher, testkit.ID(open)); got["class"] != nil {
		t.Errorf("a level's question names no class: %v", got["class"])
	}
}

func TestTheMineTabHasAllOfTheViewersOwnPostsAndNoOneElses(t *testing.T) {
	x := newWorld(t)
	for i := range 35 {
		if code, p := x.post(x.teacher, map[string]any{"kind": "question", "scope": "maple_level", "level": x.p5, "subject": "Science", "body": fmt.Sprintf("Question %d", i)}); code != http.StatusCreated {
			t.Fatalf("post %d: %d %v", i, code, p)
		}
	}
	_, theirs := x.post(x.learner, map[string]any{"kind": "question", "scope": "maple_level", "level": x.p5, "subject": "Science", "body": "A learner's question"})
	_, mine := x.Call(x.teacher, http.MethodGet, "/api/v1/network/feed/?tab=mine", nil)
	rows := mine["results"].([]any)
	if len(rows) != 35 {
		t.Errorf("all 35 of the teacher's own posts, past the feed's page: %d", len(rows))
	}
	for _, r := range rows {
		if r.(map[string]any)["id"] == float64(testkit.ID(theirs)) {
			t.Errorf("someone else's post is on the teacher's own tab")
		}
	}
}

func TestATeachersConceptMapIsKeptWithTheirResource(t *testing.T) {
	x := newWorld(t)
	concept := map[string]any{"centre": "Ecosystems", "nodes": []map[string]any{{"label": "Food Chains", "tone": "rose"}, {"label": "Energy Flow", "tone": "amber"}}}
	code, p := x.post(x.teacher, map[string]any{"kind": "resource", "scope": "maple_level", "level": x.p5, "body": "Concept maps", "concept": concept})
	if code != http.StatusCreated {
		t.Fatalf("a teacher posts a concept map: %d %v", code, p)
	}
	got := feedPost(t, x, x.learner, testkit.ID(p))["concept"].(map[string]any)
	if got["centre"] != "Ecosystems" || len(got["nodes"].([]any)) != 2 || got["nodes"].([]any)[1].(map[string]any)["tone"] != "amber" {
		t.Errorf("the learner sees the map: %v", got)
	}
	bad := map[string]any{"centre": "Ecosystems", "nodes": []map[string]any{{"label": "Food Chains", "tone": "neon"}}}
	if code, _ := x.post(x.teacher, map[string]any{"kind": "resource", "scope": "maple_level", "level": x.p5, "body": "Bad map", "concept": bad}); code != http.StatusBadRequest {
		t.Errorf("a map needs two to eight nodes in the app's colours: %d", code)
	}
	_, plain := x.post(x.teacher, map[string]any{"kind": "post", "scope": "maple_level", "level": x.p5, "body": "No map"})
	if feedPost(t, x, x.learner, testkit.ID(plain))["concept"] != nil {
		t.Error("a post without a map has none")
	}
}

func TestTrendingCountsEachHashtagsPostsWithThoseFromBefore(t *testing.T) {
	x := newWorld(t)
	tag := fmt.Sprintf("#Trend%d", x.learner)
	if _, err := x.Pool.Exec(context.Background(), `INSERT INTO net_tags_before (tag, posts) VALUES ($1, 100000)`, tag); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _, _ = x.Pool.Exec(context.Background(), `DELETE FROM net_tags_before WHERE tag = $1`, tag) })
	for range 2 {
		if code, _ := x.post(x.teacher, map[string]any{"kind": "post", "scope": "maple_level", "level": x.p5, "body": "Great week " + strings.ToLower(tag) + " " + tag}); code != http.StatusCreated {
			t.Fatalf("post: %d", code)
		}
	}
	// A post only teachers may see doesn't show its tags to learners.
	if code, _ := x.post(x.teacher, map[string]any{"kind": "post", "scope": "teachers", "body": "Staff only " + tag}); code != http.StatusCreated {
		t.Fatalf("teachers' post: %d", code)
	}
	_, body := x.Call(x.learner, http.MethodGet, "/api/v1/network/trending/", nil)
	top := body["results"].([]any)[0].(map[string]any)
	if top["tag"] != tag || top["posts"] != float64(100002) {
		t.Errorf("the tag keeps its spelling and counts each post once, with those from before: %v", top)
	}
}
