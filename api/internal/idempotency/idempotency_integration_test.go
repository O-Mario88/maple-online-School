package idempotency_test

import (
	"bytes"
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strconv"
	"sync"
	"testing"

	"github.com/go-chi/chi/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/idempotency"
	"github.com/O-Mario88/maple-online-School/api/internal/insights"
	"github.com/O-Mario88/maple-online-School/api/internal/learning"
	"github.com/O-Mario88/maple-online-School/api/internal/lessons"
	"github.com/O-Mario88/maple-online-School/api/internal/messages"
	"github.com/O-Mario88/maple-online-School/api/internal/testkit"
	"github.com/O-Mario88/maple-online-School/api/internal/timetable"
)

// classroom is a school with a class teacher, a learner in the class and the learner's confirmed parent,
// behind the same sign-in and idempotency middleware the API uses (cmd/maple-api).
type classroom struct {
	w                            *testkit.World
	school, class, teacher, head int64
	student, parent              int64
	thread                       int64
}

func newClassroom(t *testing.T) classroom {
	w := testkit.New(t)
	signedIn := idempotency.New(w.Pool).After(w.Auth.RequireUser)
	r := chi.NewRouter()
	learning.NewHandler(learning.NewPostgresStore(w.Pool), w.Ids, signedIn).Mount(r)
	messages.NewHandler(messages.NewPostgresStore(w.Pool), signedIn).Mount(r)
	insights.NewHandler(insights.NewPostgresStore(w.Pool), signedIn).Mount(r)
	lessons.NewHandler(lessons.NewPostgresStore(w.Pool), signedIn).Mount(r)
	timetable.NewHandler(timetable.NewPostgresStore(w.Pool), w.Ids, signedIn).Mount(r)
	w.Router = r
	c := classroom{w: w, school: w.School("Idempotency School")}
	c.teacher = w.Person("teacher", "class_teacher", c.school)
	c.head = w.Person("institution", "headteacher", c.school)
	c.student = w.Person("student", "student", c.school)
	c.parent = w.Person("parent", "", 0)
	w.LinkParent(c.parent, c.student, "approved")
	c.class = w.Class(c.school, c.teacher)
	w.Enrol(c.class, c.student)
	return c
}

// post sends a POST with an Idempotency-Key (none when key is empty) and returns the status and raw body.
func (c classroom) post(user int64, path string, body any, key string) (int, string) {
	c.w.T.Helper()
	raw, _ := json.Marshal(body)
	req := httptest.NewRequest(http.MethodPost, path, bytes.NewReader(raw))
	req.Header.Set("Content-Type", "application/json")
	if key != "" {
		req.Header.Set("Idempotency-Key", key)
	}
	return c.w.Raw(user, req)
}

func (c classroom) count(query string, args ...any) int {
	c.w.T.Helper()
	var n int
	if err := c.w.Pool.QueryRow(context.Background(), query, args...).Scan(&n); err != nil {
		c.w.T.Fatalf("count: %v", err)
	}
	return n
}

// create is one of the forms that a double-click used to save twice (audit TC-002), with the query
// that counts what it saved. A unique one (a room or term name) already refused a second copy, but
// a double-click then showed the person a "duplicate" error for the record it had just saved.
type create struct {
	name   string
	unique bool
	user   func(c classroom) int64
	path   func(c classroom) string
	body   func(c classroom, n int) map[string]any
	count  func(c classroom, n int) int
}

func creates() []create {
	return []create{
		{
			name: "assignment",
			user: func(c classroom) int64 { return c.teacher },
			path: func(classroom) string { return "/api/v1/assessments/assessment/" },
			body: func(_ classroom, n int) map[string]any {
				return map[string]any{"title": "Fractions " + strconv.Itoa(n), "instructions": "Questions 1 to 5.", "type": "assignment", "max_score": "100", "is_published": false}
			},
			count: func(c classroom, n int) int {
				return c.count(`SELECT count(*) FROM assessments_assessment WHERE created_by_id = $1 AND title = $2`, c.teacher, "Fractions "+strconv.Itoa(n))
			},
		},
		{
			name: "conversation",
			user: func(c classroom) int64 { return c.teacher },
			path: func(classroom) string { return "/api/v1/messages/threads/" },
			body: func(c classroom, n int) map[string]any {
				return map[string]any{"student": c.student, "subject": "Missed days " + strconv.Itoa(n), "body": "Is all well at home?"}
			},
			count: func(c classroom, n int) int {
				return c.count(`SELECT count(*) FROM msg_threads WHERE created_by = $1 AND subject = $2`, c.teacher, "Missed days "+strconv.Itoa(n))
			},
		},
		{
			name: "reply",
			user: func(c classroom) int64 { return c.teacher },
			path: func(c classroom) string {
				return "/api/v1/messages/threads/" + strconv.FormatInt(c.thread, 10) + "/messages/"
			},
			body: func(_ classroom, n int) map[string]any { return map[string]any{"body": "Thank you " + strconv.Itoa(n)} },
			count: func(c classroom, n int) int {
				return c.count(`SELECT count(*) FROM msg_messages WHERE thread_id = $1 AND body = $2`, c.thread, "Thank you "+strconv.Itoa(n))
			},
		},
		{
			name: "family note",
			user: func(c classroom) int64 { return c.teacher },
			path: func(classroom) string { return "/api/v1/insights/interventions/" },
			body: func(c classroom, n int) map[string]any {
				return map[string]any{"class": c.class, "student": c.student, "kind": "parent_message", "note": "Brian missed three days " + strconv.Itoa(n)}
			},
			count: func(c classroom, n int) int {
				return c.count(`SELECT count(*) FROM insight_interventions WHERE staff_id = $1 AND note = $2`, c.teacher, "Brian missed three days "+strconv.Itoa(n))
			},
		},
		{
			name: "lesson",
			user: func(c classroom) int64 { return c.teacher },
			path: func(classroom) string { return "/api/v1/lessons/lesson/" },
			body: func(c classroom, n int) map[string]any {
				return map[string]any{"parent_class": c.class, "title": "Photosynthesis " + strconv.Itoa(n), "access_mode": "draft", "scheduled_at": "2026-11-02T09:00:00+03:00"}
			},
			count: func(c classroom, n int) int {
				return c.count(`SELECT count(*) FROM lessons_lesson WHERE parent_class_id = $1 AND title = $2`, c.class, "Photosynthesis "+strconv.Itoa(n))
			},
		},
		{
			name:   "room",
			unique: true,
			user:   func(c classroom) int64 { return c.head },
			path:   func(classroom) string { return "/api/v1/scheduling/rooms/" },
			body: func(_ classroom, n int) map[string]any {
				return map[string]any{"name": "Lab " + strconv.Itoa(n), "capacity": 40}
			},
			count: func(c classroom, n int) int {
				return c.count(`SELECT count(*) FROM scheduling_room WHERE institution_id = $1 AND name = $2`, c.school, "Lab "+strconv.Itoa(n))
			},
		},
		{
			name:   "term",
			unique: true,
			user:   func(c classroom) int64 { return c.head },
			path:   func(classroom) string { return "/api/v1/scheduling/terms/" },
			body: func(_ classroom, n int) map[string]any {
				return map[string]any{"name": "Term " + strconv.Itoa(n) + " 2027", "start_date": "2027-02-01", "end_date": "2027-05-01", "is_active": false}
			},
			count: func(c classroom, n int) int {
				return c.count(`SELECT count(*) FROM scheduling_academicterm WHERE institution_id = $1 AND name = $2`, c.school, "Term "+strconv.Itoa(n)+" 2027")
			},
		},
	}
}

// startThread opens the conversation the reply case writes into.
func (c *classroom) startThread(t *testing.T) {
	code, raw := c.post(c.teacher, "/api/v1/messages/threads/", map[string]any{"student": c.student, "subject": "Reading", "body": "Hello"}, "")
	var th map[string]any
	_ = json.Unmarshal([]byte(raw), &th)
	if code != http.StatusCreated {
		t.Fatalf("start a thread: %d %s", code, raw)
	}
	c.thread = testkit.ID(th)
}

func TestTheSameKeyTwiceSavesOnceAndAnswersTheSame(t *testing.T) {
	c := newClassroom(t)
	c.startThread(t)
	for i, k := range creates() {
		t.Run(k.name, func(t *testing.T) {
			n := 100 + i
			key := "same-" + k.name
			code1, first := c.post(k.user(c), k.path(c), k.body(c, n), key)
			if code1 != http.StatusCreated {
				t.Fatalf("first press: %d %s", code1, first)
			}
			code2, second := c.post(k.user(c), k.path(c), k.body(c, n), key)
			if code2 != code1 || second != first {
				t.Errorf("the second press gets the first answer: %d %s, want %d %s", code2, second, code1, first)
			}
			if got := k.count(c, n); got != 1 {
				t.Errorf("one double press saves one record, got %d", got)
			}
		})
	}
}

func TestDifferentKeysSaveTwice(t *testing.T) {
	c := newClassroom(t)
	c.startThread(t)
	for i, k := range creates() {
		if k.unique {
			continue
		}
		t.Run(k.name, func(t *testing.T) {
			n := 200 + i
			for _, key := range []string{"first-" + k.name, "second-" + k.name} {
				if code, body := c.post(k.user(c), k.path(c), k.body(c, n), key); code != http.StatusCreated {
					t.Fatalf("press with %s: %d %s", key, code, body)
				}
			}
			if got := k.count(c, n); got != 2 {
				t.Errorf("two deliberate presses save two records, got %d", got)
			}
		})
	}
}

func TestTheFamilyHearsOnceAboutADoublePressedNote(t *testing.T) {
	c := newClassroom(t)
	body := map[string]any{"class": c.class, "student": c.student, "kind": "parent_message", "note": "Please call the school."}
	for range 2 {
		if code, raw := c.post(c.teacher, "/api/v1/insights/interventions/", body, "note-once"); code != http.StatusCreated {
			t.Fatalf("send: %d %s", code, raw)
		}
	}
	if n := c.w.Notes(c.parent, "teacher_message"); n != 1 {
		t.Errorf("the parent gets one note, got %d", n)
	}
}

func TestPressesArrivingTogetherSaveOnce(t *testing.T) {
	c := newClassroom(t)
	pair, err := c.w.Tokens.IssuePair(c.teacher)
	if err != nil {
		t.Fatal(err)
	}
	raw, _ := json.Marshal(map[string]any{"title": "Together", "instructions": "Read page 4.", "type": "assignment", "max_score": "10", "is_published": false})
	const presses = 4
	codes := make([]int, presses)
	bodies := make([]string, presses)
	var wg sync.WaitGroup
	for i := range presses {
		wg.Add(1)
		go func() {
			defer wg.Done()
			req := httptest.NewRequest(http.MethodPost, "/api/v1/assessments/assessment/", bytes.NewReader(raw))
			req.Header.Set("Content-Type", "application/json")
			req.Header.Set("Authorization", "Bearer "+pair.Access)
			req.Header.Set("Idempotency-Key", "together")
			rec := httptest.NewRecorder()
			c.w.Router.ServeHTTP(rec, req)
			codes[i], bodies[i] = rec.Code, rec.Body.String()
		}()
	}
	wg.Wait()
	for i := range presses {
		if codes[i] != http.StatusCreated || bodies[i] != bodies[0] {
			t.Errorf("press %d: %d %s, want the first answer %s", i, codes[i], bodies[i], bodies[0])
		}
	}
	if n := c.count(`SELECT count(*) FROM assessments_assessment WHERE created_by_id = $1 AND title = 'Together'`, c.teacher); n != 1 {
		t.Errorf("presses arriving together save one assignment, got %d", n)
	}
}

func TestAKeyReusedForADifferentRequestIsRefused(t *testing.T) {
	c := newClassroom(t)
	path := "/api/v1/lessons/lesson/"
	lesson := func(title string) map[string]any {
		return map[string]any{"parent_class": c.class, "title": title, "access_mode": "draft", "scheduled_at": "2026-11-02T09:00:00+03:00"}
	}
	if code, raw := c.post(c.teacher, path, lesson("Cells"), "reused"); code != http.StatusCreated {
		t.Fatalf("first: %d %s", code, raw)
	}
	if code, raw := c.post(c.teacher, path, lesson("Atoms"), "reused"); code != http.StatusUnprocessableEntity {
		t.Errorf("the same key with a different lesson is refused: %d %s", code, raw)
	}
	if n := c.count(`SELECT count(*) FROM lessons_lesson WHERE parent_class_id = $1 AND title = 'Atoms'`, c.class); n != 0 {
		t.Errorf("the refused request saves nothing, got %d", n)
	}
}

func TestKeysBelongToOnePerson(t *testing.T) {
	c := newClassroom(t)
	colleague := c.w.Person("teacher", "class_teacher", c.school)
	body := map[string]any{"title": "Shared key", "instructions": "Read.", "type": "assignment", "max_score": "10", "is_published": false}
	for _, user := range []int64{c.teacher, colleague} {
		if code, raw := c.post(user, "/api/v1/assessments/assessment/", body, "same-key"); code != http.StatusCreated {
			t.Fatalf("create: %d %s", code, raw)
		}
	}
	if n := c.count(`SELECT count(*) FROM assessments_assessment WHERE title = 'Shared key' AND created_by_id = ANY($1)`, []int64{c.teacher, colleague}); n != 2 {
		t.Errorf("two people's requests with the same key are separate, got %d", n)
	}
}

func TestAFailedRequestCanBeRetriedWithItsKey(t *testing.T) {
	c := newClassroom(t)
	path := "/api/v1/insights/interventions/"
	empty := map[string]any{"class": c.class, "student": c.student, "kind": "parent_message", "note": ""}
	if code, raw := c.post(c.teacher, path, empty, "retry"); code != http.StatusBadRequest {
		t.Fatalf("an empty message is refused: %d %s", code, raw)
	}
	if code, raw := c.post(c.teacher, path, empty, "retry"); code != http.StatusBadRequest {
		t.Errorf("the retry runs again and is refused again, not answered from a store: %d %s", code, raw)
	}
	if n := c.count(`SELECT count(*) FROM idempotent_requests WHERE user_id = $1 AND key = 'retry'`, c.teacher); n != 0 {
		t.Errorf("a refused request leaves no key behind, got %d", n)
	}
}

func TestRequestsWithoutAKeyWorkAsBefore(t *testing.T) {
	c := newClassroom(t)
	body := map[string]any{"title": "No key", "instructions": "Read.", "type": "assignment", "max_score": "10", "is_published": false}
	for range 2 {
		if code, raw := c.post(c.teacher, "/api/v1/assessments/assessment/", body, ""); code != http.StatusCreated {
			t.Fatalf("create: %d %s", code, raw)
		}
	}
	if n := c.count(`SELECT count(*) FROM assessments_assessment WHERE created_by_id = $1 AND title = 'No key'`, c.teacher); n != 2 {
		t.Errorf("without a key every request runs, got %d", n)
	}
}

func TestAnOverlongKeyIsRefused(t *testing.T) {
	c := newClassroom(t)
	body := map[string]any{"name": "Lab X", "capacity": 10}
	if code, raw := c.post(c.head, "/api/v1/scheduling/rooms/", body, string(bytes.Repeat([]byte("k"), 256))); code != http.StatusBadRequest {
		t.Errorf("a key over 255 characters is refused: %d %s", code, raw)
	}
}

// counted is a stand-in handler behind the guard that counts its runs and can panic once.
func counted(t *testing.T, w *testkit.World, panicFirst bool) (http.Handler, *int) {
	t.Helper()
	runs := 0
	h := http.HandlerFunc(func(rw http.ResponseWriter, _ *http.Request) {
		runs++
		if panicFirst && runs == 1 {
			panic("first run fails")
		}
		rw.WriteHeader(http.StatusCreated)
		_, _ = rw.Write([]byte(`{"run":` + strconv.Itoa(runs) + `}`))
	})
	return idempotency.New(w.Pool).After(w.Auth.RequireUser)(h), &runs
}

func TestAKeyIsLetGoWhenTheFirstRequestPanics(t *testing.T) {
	c := newClassroom(t)
	h, runs := counted(t, c.w, true)
	c.w.Router = h
	func() {
		defer func() { _ = recover() }()
		c.post(c.teacher, "/anything/", map[string]any{}, "panics")
	}()
	if code, raw := c.post(c.teacher, "/anything/", map[string]any{}, "panics"); code != http.StatusCreated || *runs != 2 {
		t.Errorf("the retry runs after a panic: %d %s, runs %d", code, raw, *runs)
	}
}

func TestAKeyIsForgottenAfterADay(t *testing.T) {
	c := newClassroom(t)
	h, runs := counted(t, c.w, false)
	c.w.Router = h
	c.post(c.teacher, "/anything/", map[string]any{}, "old")
	if _, err := c.w.Pool.Exec(context.Background(), `UPDATE idempotent_requests SET created_at = now() - interval '25 hours' WHERE user_id = $1 AND key = 'old'`, c.teacher); err != nil {
		t.Fatal(err)
	}
	if code, raw := c.post(c.teacher, "/anything/", map[string]any{}, "old"); code != http.StatusCreated || raw != `{"run":2}` || *runs != 2 {
		t.Errorf("a day-old key starts a new request: %d %s, runs %d", code, raw, *runs)
	}
}

func TestTheQueryStringIsPartOfTheRequest(t *testing.T) {
	c := newClassroom(t)
	h, runs := counted(t, c.w, false)
	c.w.Router = h
	if code, raw := c.post(c.teacher, "/anything/?school=1", map[string]any{}, "query"); code != http.StatusCreated {
		t.Fatalf("first: %d %s", code, raw)
	}
	if code, raw := c.post(c.teacher, "/anything/?school=2", map[string]any{}, "query"); code != http.StatusUnprocessableEntity || *runs != 1 {
		t.Errorf("the same key for another school is refused, not answered from the first: %d %s, runs %d", code, raw, *runs)
	}
}
