package netfeed

import (
	"fmt"
	"net/http"
	"net/url"
	"testing"
)

func names(body map[string]any, list, key string) map[string]bool {
	out := map[string]bool{}
	for _, x := range body[list].([]any) {
		out[fmt.Sprint(x.(map[string]any)[key])] = true
	}
	return out
}

// Acceptance audit A115: the box on every School Network page asked the server nothing. It finds only what the person
// could already open.
func TestTheNetworkIsSearched(t *testing.T) {
	x := newWorld(t)
	word := fmt.Sprintf("Zawadi%d", x.schoolA)
	exec := func(q string, args ...any) {
		t.Helper()
		if _, err := x.Pool.Exec(t.Context(), q, args...); err != nil {
			t.Fatal(err)
		}
	}
	exec(`UPDATE institutions_institution SET name = $2 WHERE id = $1`, x.schoolA, word+" School")
	exec(`UPDATE institutions_institution SET name = $2 WHERE id = $1`, x.schoolB, word+" Unlisted")
	exec(`UPDATE accounts_user SET full_name = $2 WHERE id = $1`, x.learner, word+" Learner")
	exec(`INSERT INTO teacher_storefronts (user_id, handle, title) VALUES ($1, $2, 'Mathematics')`, x.teacher, fmt.Sprintf("z-%d", x.teacher))
	exec(`INSERT INTO teacher_storefronts (user_id, handle, title, published) VALUES ($1, $2, 'Mathematics', false)`, x.leader, fmt.Sprintf("z-%d", x.leader))
	exec(`INSERT INTO network_vacancies (school_id, title, kind, closes_on) VALUES ($1, 'Mathematics Teacher', 'Full time', current_date + 9), ($1, 'Old post', 'Full time', current_date - 1)`, x.schoolA)
	exec(`INSERT INTO net_posts (author_id, kind, scope, title, body, status) VALUES ($1, 'idea', 'teachers', $2, 'For teachers', 'published')`, x.teacher, word+" in large classes")
	exec(`INSERT INTO net_posts (author_id, author_school_id, kind, scope, title, body, status) VALUES ($1, $3, 'post', 'public', '', $2, 'published')`, x.leader, "Everyone reads "+word, x.schoolA)

	search := func(user int64, q string) map[string]any {
		t.Helper()
		code, body := x.Call(user, http.MethodGet, "/api/v1/network/search/?q="+url.QueryEscape(q), nil)
		if code != http.StatusOK {
			t.Fatalf("search %q: %d %v", q, code, body)
		}
		return body
	}

	got := search(x.teacher, word)
	if s := names(got, "schools", "name"); !s[word+" School"] || len(s) != 1 {
		t.Errorf("schools: %v", s)
	}
	if s := names(got, "teachers", "handle"); !s[fmt.Sprintf("z-%d", x.teacher)] || len(s) != 1 {
		t.Errorf("teachers: %v", s)
	}
	if s := names(got, "opportunities", "title"); !s["Mathematics Teacher"] || len(s) != 1 {
		t.Errorf("opportunities: %v", s)
	}
	if s := names(got, "posts", "title"); len(s) != 2 || !s[word+" in large classes"] {
		t.Errorf("a teacher's posts: %v", s)
	}
	got = search(x.learner, word)
	if s := names(got, "posts", "title"); len(s) != 1 || !s["Everyone reads "+word] {
		t.Errorf("a learner was shown the teachers' posts: %v", s)
	}
	if s := names(got, "opportunities", "title"); len(s) != 0 {
		t.Errorf("a learner was shown teaching jobs: %v", s)
	}
	// A percent sign is a character, not "anything".
	if s := names(search(x.teacher, "%%"), "schools", "name"); len(s) != 0 {
		t.Errorf("%%%% matched %v", s)
	}
	for _, q := range []string{"a", ""} {
		if code, _ := x.Call(x.teacher, http.MethodGet, "/api/v1/network/search/?q="+q, nil); code != http.StatusBadRequest {
			t.Errorf("search %q: %d", q, code)
		}
	}
}
