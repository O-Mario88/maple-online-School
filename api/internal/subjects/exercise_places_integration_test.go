package subjects

import (
	"fmt"
	"net/http"
	"testing"
)

// newTeachingWorld is the activity world whose subject teacher takes the learner's class.
func newTeachingWorld(t *testing.T) activityWorld {
	t.Helper()
	aw := newActivityWorld(t)
	aw.exec(`UPDATE classes_class SET teacher_id = $1 WHERE id = $2`, aw.teacher2, aw.class)
	return aw
}

// after is the fractions exercise placed after a lesson, published.
func (aw activityWorld) after(lesson int64) map[string]any {
	in := aw.fractions(true)
	in["lesson_id"] = lesson
	return in
}

func TestAnExercisePlacedAfterALessonLeavesTheEndOfItsSubTopic(t *testing.T) {
	aw := newTeachingWorld(t)

	code, made := aw.staff(aw.teacher2, http.MethodPost, "exercises/", aw.after(aw.lessons[0]))
	if code != http.StatusCreated || num(made["lesson_id"]) != aw.lessons[0] || made["lesson_title"] != "Halves and Quarters" {
		t.Fatalf("placed after a lesson = %d %v", code, made)
	}
	if code, made = aw.staff(aw.teacher2, http.MethodPost, "exercises/", aw.fractions(true)); code != http.StatusCreated || made["lesson_id"] != nil {
		t.Fatalf("placed after its sub-topic = %d %v", code, made)
	}

	if all := aw.subjectExercises(); len(all) != 2 || num(all[0]["lesson"]) != aw.lessons[0] || all[1]["lesson"] != nil {
		t.Errorf("the Exercises page lists %v, not both with where each is placed", all)
	}
	if end := aw.topicExercises(aw.topics[0]); len(end) != 1 || num(end[0]["id"]) != num(made["id"]) {
		t.Errorf("the end of the sub-topic lists %v", end)
	}
}

func TestATeacherPlacesAnExerciseOnlyAfterALessonTheyTeachInItsSubject(t *testing.T) {
	aw := newTeachingWorld(t)
	elsewhere := aw.w.Class(aw.w.School("A third school"), aw.outsider)
	foreign := aw.scalar(`INSERT INTO lessons_lesson (title, access_mode, scheduled_at, created_at, parent_class_id) VALUES ('Theirs', 'published', now(), now(), $1) RETURNING id`, elsewhere)
	science := aw.w.Class(aw.school, aw.teacher2)
	other := aw.scalar(`INSERT INTO lessons_lesson (title, access_mode, scheduled_at, created_at, parent_class_id) VALUES ('Another subject', 'published', now(), now(), $1) RETURNING id`, science)

	for why, lesson := range map[string]int64{"of another school": foreign, "of another subject": other, "that isn't there": 987654321} {
		if code, body := aw.staff(aw.teacher2, http.MethodPost, "exercises/", aw.after(lesson)); code != http.StatusBadRequest {
			t.Errorf("after a lesson %s = %d %v", why, code, body)
		}
	}
	colleague := aw.w.Person("teacher", "subject_teacher", aw.school)
	// Another teacher of the school writes exercises for the level, but this lesson isn't theirs to add to.
	if code, body := aw.staff(colleague, http.MethodPost, "exercises/", aw.after(aw.lessons[0])); code != http.StatusBadRequest {
		t.Errorf("after a colleague's lesson = %d %v", code, body)
	}

	_, draft := aw.staff(aw.teacher2, http.MethodPost, "exercises/", aw.fractions(false))
	path := fmt.Sprintf("exercises/%d/", num(draft["id"]))
	if code, body := aw.staff(aw.teacher2, http.MethodPut, path, aw.after(foreign)); code != http.StatusBadRequest {
		t.Errorf("moved after another school's lesson = %d %v", code, body)
	}
	if code, body := aw.staff(aw.teacher2, http.MethodPut, path, aw.after(aw.lessons[1])); code != http.StatusOK || num(body["lesson_id"]) != aw.lessons[1] {
		t.Errorf("moved after a lesson = %d %v", code, body)
	}
	if code, body := aw.staff(aw.teacher2, http.MethodPut, path, aw.fractions(true)); code != http.StatusOK || body["lesson_id"] != nil {
		t.Errorf("moved back to its sub-topic = %d %v", code, body)
	}
}

func TestTheFormSaysWhichLessonsAndSubTopicsHaveNoExerciseYet(t *testing.T) {
	aw := newTeachingWorld(t)
	if code, body := aw.staff(aw.teacher2, http.MethodPost, "exercises/", aw.after(aw.lessons[0])); code != http.StatusCreated {
		t.Fatalf("write one = %d %v", code, body)
	}
	draft := aw.fractions(false)
	if code, body := aw.staff(aw.teacher2, http.MethodPost, "exercises/", draft); code != http.StatusCreated {
		t.Fatalf("write a draft = %d %v", code, body)
	}

	path := fmt.Sprintf("exercises/places/?class_level_id=%d&subject_id=%d", aw.level, aw.maths)
	code, body := aw.staff(aw.teacher2, http.MethodGet, path, nil)
	lessons, topics := list(body["lessons"]), list(body["topics"])
	if code != http.StatusOK || len(lessons) != 3 || len(topics) != 2 {
		t.Fatalf("places = %d %v", code, body)
	}
	counts := map[int64]int64{}
	for _, l := range lessons {
		counts[num(l["id"])] = num(l["exercises"])
		if num(l["id"]) == aw.lessons[0] && (l["recorded"] != true || num(l["topic_id"]) != aw.topics[0] || l["class_title"] != "P5 Mathematics") {
			t.Errorf("the recorded lesson reads %v", l)
		}
	}
	if counts[aw.lessons[0]] != 1 || counts[aw.lessons[1]] != 0 {
		t.Errorf("exercises after each lesson = %v", counts)
	}
	for _, topic := range topics {
		if num(topic["exercises"]) != 0 {
			t.Errorf("a draft, or one placed after a lesson, counts for the sub-topic: %v", topic)
		}
	}
	if _, body := aw.staff(aw.outsider, http.MethodGet, path, nil); len(list(body["lessons"])) != 0 {
		t.Errorf("another school's teacher is shown the lessons: %v", body["lessons"])
	}
}
