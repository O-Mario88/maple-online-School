package subjects

import (
	"fmt"
	"net/http"
	"slices"
	"testing"
)

// A learner with a class in Mathematics who chose Mathematics and Science for themselves (audit A77).

func keyOf(kind string, id int64) string { return fmt.Sprintf("%s-%d", kind, id) }

func (l libraryWorld) keysFor(work string) []string {
	l.w.T.Helper()
	headers := map[string]string{}
	if work != "" {
		headers["X-Maple-School"] = work
	}
	code, body := l.w.CallWithHeaders(l.learner, http.MethodGet, pathLibrary, nil, headers)
	if code != http.StatusOK {
		l.w.T.Fatalf("subjects for %q = %d %v", work, code, body)
	}
	keys := []string{}
	for _, raw := range body["subjects"].([]any) {
		keys = append(keys, raw.(map[string]any)["key"].(string))
	}
	slices.Sort(keys)
	return keys
}

func TestSchoolWorkAndOwnStudyEachListTheirOwnSubjects(t *testing.T) {
	l := newLibraryWorld(t)
	class, maths, science := keyOf("class", l.class), keyOf("subject", l.maths), keyOf("subject", l.science)
	for work, want := range map[string][]string{"": {class, science}, "school": {class}, "personal": {maths, science}, "7": {class, science}} {
		slices.Sort(want)
		if got := l.keysFor(work); !slices.Equal(got, want) {
			t.Errorf("subjects for %q = %v, want %v", work, got, want)
		}
	}

	// A school that has the learner in no subject yet has nothing of its own to list, so their subjects stay.
	l.exec(`UPDATE classes_classenrollment SET status = 'dropped' WHERE student_id = $1`, l.learner)
	if got := l.keysFor("school"); !slices.Equal(got, l.keysFor("personal")) {
		t.Errorf("school work with no subject class lists %v", got)
	}
}

// The link to a subject somebody practised by themselves goes on opening once a school teaches it to them.
func TestAPersonalSubjectsLinkOpensAfterASchoolTeachesIt(t *testing.T) {
	l := newLibraryWorld(t)
	for _, work := range []string{"", "school", "personal"} {
		for _, k := range []string{keyOf("subject", l.maths), keyOf("class", l.class), keyOf("subject", l.science)} {
			if code, body := l.w.CallWithHeaders(l.learner, http.MethodGet, pathLibrary+k+"/", nil, map[string]string{"X-Maple-School": work}); code != http.StatusOK {
				t.Errorf("%s for %q = %d %v", k, work, code, body)
			}
		}
	}
	if code, _ := l.w.Call(l.learner, http.MethodGet, pathLibrary+keyOf("subject", l.english)+"/", nil); code != http.StatusNotFound {
		t.Errorf("a subject that isn't theirs = %d", code)
	}
}

func TestOwnStudyShowsMaplesPracticeAndNotTheSchools(t *testing.T) {
	aw := newActivityWorld(t)
	code, made := aw.staff(aw.teacher2, http.MethodPost, "", aw.water(true))
	if code != http.StatusCreated {
		t.Fatalf("create an activity = %d %v", code, made)
	}
	count := func(work, key string) int {
		code, page := aw.w.CallWithHeaders(aw.learner, http.MethodGet, pathLibrary+key+"/", nil, map[string]string{"X-Maple-School": work})
		if code != http.StatusOK {
			t.Fatalf("page of %s = %d %v", key, code, page)
		}
		return len(page["activities"].([]any))
	}
	if n := count("school", keyOf("class", aw.class)); n != 1 {
		t.Errorf("the class lists %d activities, not its teacher's one", n)
	}
	if n := count("personal", keyOf("subject", aw.maths)); n != 0 {
		t.Errorf("own study lists %d of the school's activities", n)
	}
	aw.exec(`UPDATE learning_activities SET origin = 'maple', institution_id = NULL WHERE id = $1`, int64(made["id"].(float64)))
	if n := count("personal", keyOf("subject", aw.maths)); n != 1 {
		t.Errorf("own study lists %d of Maple's activities", n)
	}
}
