package subjects

import (
	"fmt"
	"net/http"
	"sync"
	"testing"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/go-chi/chi/v5/middleware"

	"github.com/O-Mario88/maple-online-School/api/internal/library"
	"github.com/O-Mario88/maple-online-School/api/internal/media"
	"github.com/O-Mario88/maple-online-School/api/internal/testkit"
)

// smallPool serves the world's requests from a pool of a few connections, as a small server has, and gives up on a
// request that waits longer than any of these should.
func (aw activityWorld) smallPool(connections int) {
	aw.w.T.Helper()
	pool := testkit.SmallPool(aw.w.T, connections)
	r := chi.NewRouter()
	r.Use(middleware.Timeout(8 * time.Second))
	NewHandler(pool, library.NewPostgresStore(pool), aw.w.Auth.RequireUser).
		WithMedia(media.NewPhotoLinks(pool, media.NewSigner([]byte("media-test-key-media-test-key-1234"), time.Hour))).Mount(r)
	before := aw.w.Router
	aw.w.Router = r
	aw.w.T.Cleanup(func() { aw.w.Router = before })
}

// together runs n calls at once and answers with their codes.
func together(n int, call func(i int) int) []int {
	codes := make([]int, n)
	var wait sync.WaitGroup
	for i := range n {
		wait.Add(1)
		go func() { defer wait.Done(); codes[i] = call(i) }()
	}
	wait.Wait()
	return codes
}

func allOK(t *testing.T, what string, codes []int) {
	t.Helper()
	for _, code := range codes {
		if code != http.StatusOK {
			t.Errorf("%s at once = %v", what, codes)
			return
		}
	}
}

// Acceptance audit A01: twelve learners saving at once stopped the server for everyone for 30 seconds, and the
// answers were lost. Each save held one connection and waited for a second.
func TestAClassSavesItsAnswersAtOnceOnASmallServer(t *testing.T) {
	aw := newActivityWorld(t)
	const class, connections = 16, 4
	learners := []int64{aw.learner}
	for len(learners) < class {
		one := aw.w.Person("student", "student", aw.school)
		aw.w.Enrol(aw.class, one)
		learners = append(learners, one)
	}
	_, water := aw.staff(aw.teacher2, http.MethodPost, "", aw.water(true))
	_, garden := aw.staff(aw.teacher2, http.MethodPost, "", aw.garden("individual", true))
	_, grouped := aw.staff(aw.teacher2, http.MethodPost, "", aw.garden("group", true))
	activity, project, groups := num(water["id"]), num(garden["id"]), num(grouped["id"])
	if activity == 0 || project == 0 || groups == 0 {
		t.Fatalf("the class's work = %v %v %v", water, garden, grouped)
	}
	aw.smallPool(connections)

	answer := func(i int) string { return fmt.Sprintf("Learner %d shares by family size.", i) }
	allOK(t, "saving an answer", together(class, func(i int) int {
		code, _ := aw.w.Call(learners[i], http.MethodPut, fmt.Sprintf("/api/v1/learner/subjects/class-%d/activities/%d/attempt/", aw.class, activity),
			map[string]any{"plan": "Count the families.", "response": answer(i)})
		return code
	}))
	for i, learner := range learners {
		var kept string
		if err := aw.w.Pool.QueryRow(t.Context(), `SELECT response FROM activity_attempts WHERE activity_id = $1 AND learner_id = $2`, activity, learner).Scan(&kept); err != nil || kept != answer(i) {
			t.Errorf("learner %d's answer = %q %v", i, kept, err)
		}
	}
	allOK(t, "starting a project", together(class, func(i int) int {
		code, _ := aw.projectCall(learners[i], http.MethodPost, project, "start/", nil)
		return code
	}))
	allOK(t, "saving a proposal", together(class, func(i int) int {
		code, _ := aw.projectCall(learners[i], http.MethodPut, project, "proposal/", map[string]string{"aim": answer(i)})
		return code
	}))
	allOK(t, "opening a project's groups", together(class, func(int) int {
		code, _ := aw.staff(aw.teacher2, http.MethodGet, fmt.Sprintf("%d/groups/", groups), nil)
		return code
	}))
}
