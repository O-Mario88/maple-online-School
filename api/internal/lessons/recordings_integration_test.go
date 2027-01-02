package lessons

import (
	"bytes"
	"encoding/json"
	"fmt"
	"mime/multipart"
	"net/http"
	"net/http/httptest"
	"os"
	"testing"

	"github.com/go-chi/chi/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/testkit"
)

// studio is a classroom whose teacher can send films, kept in a folder of the test's own.
type studio struct {
	classroom
	folder string
}

func newStudio(t *testing.T) studio {
	s := studio{classroom: newClassroom(t), folder: t.TempDir()}
	r := chi.NewRouter()
	NewHandler(NewPostgresStore(s.w.Pool), s.w.Auth.RequireUser).WithRecordings(s.folder).Mount(r)
	s.w.Router = r
	return s
}

// liveLesson is a lesson whose live class has been held.
func (s studio) liveLesson(t *testing.T, class int64, title string) int64 {
	t.Helper()
	var id int64
	if err := s.w.Pool.QueryRow(t.Context(), `WITH l AS (INSERT INTO lessons_lesson (title, access_mode, scheduled_at, created_at, parent_class_id)
			VALUES ($2, 'published', now() - interval '3 hours', now(), $1) RETURNING id)
		INSERT INTO live_sessions_livesession (meeting_link, provider, scheduled_start, duration_minutes, capacity, enrolled_count, status, artifact_sync_status, lesson_id)
		SELECT '', 'google_meet', now() - interval '3 hours', 60, 30, 0, 'scheduled', 'none', id FROM l RETURNING lesson_id`, class, title).Scan(&id); err != nil {
		t.Fatal(err)
	}
	return id
}

func (s studio) status(t *testing.T, lesson int64) (status string) {
	t.Helper()
	if err := s.w.Pool.QueryRow(t.Context(), `SELECT status FROM live_sessions_livesession WHERE lesson_id = $1`, lesson).Scan(&status); err != nil {
		t.Fatal(err)
	}
	return status
}

// sends uploads a film as the app does.
func (s studio) sends(t *testing.T, user, lesson int64, film []byte) (int, map[string]any) {
	t.Helper()
	var body bytes.Buffer
	form := multipart.NewWriter(&body)
	part, err := form.CreateFormFile("file", "class.mp4")
	if err != nil {
		t.Fatal(err)
	}
	_, _ = part.Write(film)
	_ = form.Close()
	req := httptest.NewRequest(http.MethodPost, fmt.Sprintf("%supload/?lesson=%d", recordingsURL, lesson), &body)
	req.Header.Set("Content-Type", form.FormDataContentType())
	code, answer := s.w.Raw(user, req)
	out := map[string]any{}
	_ = json.Unmarshal([]byte(answer), &out)
	return code, out
}

func (s studio) saved(t *testing.T, user, lesson int64) []any {
	t.Helper()
	code, body := s.w.Call(user, http.MethodGet, fmt.Sprintf("%ssaved/?lesson=%d", recordingsURL, lesson), nil)
	if code != http.StatusOK {
		t.Fatalf("saved recordings: %d %v", code, body)
	}
	return body["recordings"].([]any)
}

func (s studio) kept(t *testing.T) int {
	t.Helper()
	files, err := os.ReadDir(s.folder)
	if err != nil {
		t.Fatal(err)
	}
	return len(files)
}

func film(seconds uint32) []byte { return testkit.Film(seconds, testkit.FilmTrack("vide", "avc1")) }

func TestATeacherSendsAClassFilmAndItJoinsTheirSavedRecordings(t *testing.T) {
	s := newStudio(t)
	held, later := s.liveLesson(t, s.class, "Fractions"), s.liveLesson(t, s.class, "Fractions again")
	code, rec := s.sends(t, s.teacher, held, film(2700))
	if code != http.StatusCreated || rec["duration"] != float64(2700) || s.kept(t) != 1 {
		t.Fatalf("a film of 45 minutes: %d %v, %d kept", code, rec, s.kept(t))
	}
	if got := s.status(t, held); got != "completed" {
		t.Errorf("the class it is of: %s", got)
	}
	if own := s.saved(t, s.teacher, held); len(own) != 0 {
		t.Errorf("a class is offered its own recording: %v", own)
	}
	list := s.saved(t, s.teacher, later)
	if len(list) != 1 || list[0].(map[string]any)["title"] != "Fractions" || list[0].(map[string]any)["seconds"] != float64(2700) {
		t.Fatalf("the saved recordings: %v", list)
	}

	// Chosen for another class it plays there, but does not say that class was held.
	code, used := s.w.Call(s.teacher, http.MethodPost, recordingsURL, map[string]any{"lesson": later, "recording": list[0].(map[string]any)["id"]})
	if code != http.StatusCreated || used["url"] != rec["url"] || used["lesson"] != float64(later) {
		t.Fatalf("choose it: %d %v", code, used)
	}
	if got := s.status(t, later); got != "scheduled" {
		t.Errorf("a class shown another class's film: %s", got)
	}
	if _, page := s.w.Call(s.student, http.MethodGet, recordingsURL+"?lesson="+itoa(later), nil); len(testkit.IDs(page)) != 1 {
		t.Errorf("the learner's recordings of it: %v", page)
	}
}

func TestTheSameFilmSentAgainIsKeptAndCountedOnce(t *testing.T) {
	s := newStudio(t)
	first, second := s.liveLesson(t, s.class, "Ratio"), s.liveLesson(t, s.class, "Proportion")
	_, one := s.sends(t, s.teacher, first, film(2400))
	code, again := s.sends(t, s.teacher, first, film(2400))
	if code != http.StatusCreated || again["id"] != one["id"] {
		t.Errorf("sent twice to one class: %d %v, first %v", code, again, one)
	}
	code, other := s.sends(t, s.teacher, second, film(2400))
	if code != http.StatusCreated || other["url"] != one["url"] || s.kept(t) != 1 {
		t.Errorf("sent to another class: %d %v, %d kept", code, other, s.kept(t))
	}
	if got := s.status(t, second); got != "scheduled" {
		t.Errorf("one film completed two classes: %s", got)
	}
}

func TestARecordingStaysWithItsTeacherAndSchool(t *testing.T) {
	s := newStudio(t)
	lesson := s.liveLesson(t, s.class, "Algebra")
	_, rec := s.sends(t, s.teacher, lesson, film(1900))
	theirs := s.liveLesson(t, s.w.Class(s.school, s.colleague), "Chemistry")
	elsewhere := s.w.School("Elsewhere School")
	away := s.liveLesson(t, s.w.Class(elsewhere, s.teacher), "Algebra elsewhere")
	if _, err := s.w.Pool.Exec(t.Context(), `INSERT INTO institutions_institutionmembership (role, status, joined_at, institution_id, user_id)
		VALUES ('subject_teacher', 'active', now(), $1, $2)`, elsewhere, s.teacher); err != nil {
		t.Fatal(err)
	}

	for name, c := range map[string]struct{ user, lesson int64 }{"a colleague": {s.colleague, theirs}, "the teacher's other school": {s.teacher, away}} {
		if list := s.saved(t, c.user, c.lesson); len(list) != 0 {
			t.Errorf("%s is offered %v", name, list)
		}
		if code, body := s.w.Call(c.user, http.MethodPost, recordingsURL, map[string]any{"lesson": c.lesson, "recording": rec["id"]}); code != http.StatusNotFound {
			t.Errorf("%s takes it: %d %v", name, code, body)
		}
	}
	for name, user := range map[string]int64{"a colleague": s.colleague, "a learner": s.student, "another school": s.outsider} {
		if code, _ := s.w.Call(user, http.MethodGet, fmt.Sprintf("%ssaved/?lesson=%d", recordingsURL, lesson), nil); code != http.StatusForbidden && code != http.StatusNotFound {
			t.Errorf("%s reads the teacher's saved recordings: %d", name, code)
		}
		if code, _ := s.sends(t, user, lesson, film(1800)); (code != http.StatusForbidden && code != http.StatusNotFound) || s.kept(t) != 1 {
			t.Errorf("%s sends a film: %d, %d kept", name, code, s.kept(t))
		}
	}
	if list := s.saved(t, s.head, s.liveLesson(t, s.class, "Algebra two")); len(list) != 1 {
		t.Errorf("the headteacher, for that teacher's class: %v", list)
	}
}

func TestAFileThatIsNotAPlayableFilmIsRefusedInWords(t *testing.T) {
	s := newStudio(t)
	lesson := s.liveLesson(t, s.class, "Sets")
	for name, c := range map[string]struct {
		file []byte
		code string
	}{
		"words":              {[]byte("only words"), "not_a_film"},
		"an iPhone's format": {testkit.Film(2000, testkit.FilmTrack("vide", "hvc1")), "codec"},
	} {
		if code, body := s.sends(t, s.teacher, lesson, c.file); code != http.StatusUnsupportedMediaType || body["code"] != c.code || s.kept(t) != 0 {
			t.Errorf("%s: %d %v, %d kept", name, code, body, s.kept(t))
		}
	}
	if got := s.status(t, lesson); got != "scheduled" {
		t.Errorf("after refusals: %s", got)
	}
}
