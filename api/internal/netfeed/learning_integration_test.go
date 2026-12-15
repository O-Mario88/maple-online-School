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
