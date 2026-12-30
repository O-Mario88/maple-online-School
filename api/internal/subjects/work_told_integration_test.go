package subjects

import (
	"context"
	"fmt"
	"net/http"
	"strings"
	"testing"
	"time"

	"github.com/O-Mario88/maple-online-School/api/internal/learnerwork"
	"github.com/O-Mario88/maple-online-School/api/internal/worknotes"
)

// lastNote is the newest notification of a kind: its title, words and link.
func (aw activityWorld) lastNote(t *testing.T, user int64) (title, body, link string) {
	t.Helper()
	if err := aw.w.Pool.QueryRow(context.Background(), `SELECT title, body, link FROM inbox_notifications
		WHERE user_id = $1 AND kind = 'assignment' ORDER BY id DESC LIMIT 1`, user).Scan(&title, &body, &link); err != nil {
		t.Fatalf("read the note: %v", err)
	}
	return title, body, link
}

func (aw activityWorld) listedWork(t *testing.T, learner, activity int64) *learnerwork.Work {
	t.Helper()
	all, err := learnerwork.Everything(context.Background(), aw.w.Pool, learner)
	if err != nil {
		t.Fatal(err)
	}
	for _, w := range all {
		if w.ID == -activity {
			return &w
		}
	}
	return nil
}

// Publishing an activity tells each learner it is for and their approved parents, once: not while it is a draft, and
// not again when it is saved again (acceptance audit, A23).
func TestPublishingAnActivityTellsItsLearnersAndTheirParentsOnce(t *testing.T) {
	aw := newActivityWorld(t)
	other := aw.classmate(t)
	parent, waiting := aw.w.Person("parent", "", 0), aw.w.Person("parent", "", 0)
	aw.w.LinkParent(parent, aw.learner, "approved")
	aw.w.LinkParent(waiting, aw.learner, "pending")
	told := func(when string, want map[int64]int) {
		t.Helper()
		for who, n := range want {
			if got := aw.w.Notes(who, "assignment"); got != n {
				t.Errorf("%s: %d was told %d times, want %d", when, who, got, n)
			}
		}
	}

	body := aw.water(false)
	body["settings"] = settings(map[string]any{"to": "learners", "class_id": aw.class, "learner_ids": []int64{aw.learner}})
	_, out := aw.staff(aw.teacher2, http.MethodPost, "", body)
	id := num(out["id"])
	told("a draft", map[int64]int{aw.learner: 0, parent: 0})

	body["publish"], body["due_at"] = true, time.Now().Add(72*time.Hour)
	for range 2 {
		if code, out := aw.staff(aw.teacher2, http.MethodPut, fmt.Sprintf("%d/", id), body); code != http.StatusOK {
			t.Fatalf("publish = %d %v", code, out)
		}
	}
	told("published, then saved again", map[int64]int{aw.learner: 1, parent: 1, waiting: 0, other: 0})
	title, words, link := aw.lastNote(t, aw.learner)
	if title != "New work: Sharing water fairly" || !strings.Contains(words, "set this activity. Hand it in by ") ||
		link != fmt.Sprintf("/learn/assignments/activity/class-%d/%d", aw.class, id) {
		t.Errorf("the learner reads %q, %q at %s", title, words, link)
	}
	if title, _, link := aw.lastNote(t, parent); !strings.HasPrefix(title, "New work for ") || link != fmt.Sprintf("/family/academics?tab=assignments&learner=%d", aw.learner) {
		t.Errorf("the parent reads %q at %s", title, link)
	}

	// Given to one more learner, only they hear of it.
	body["settings"] = settings(map[string]any{"to": "learners", "class_id": aw.class, "learner_ids": []int64{aw.learner, other}})
	aw.staff(aw.teacher2, http.MethodPut, fmt.Sprintf("%d/", id), body)
	told("given to one more", map[int64]int{aw.learner: 1, parent: 1, other: 1})
}

// Work that opens on a later day is announced on that day, and it is on nobody's list before.
func TestAnActivityThatOpensLaterIsAnnouncedWhenItOpens(t *testing.T) {
	aw := newActivityWorld(t)
	ctx := context.Background()
	body := aw.water(true)
	body["settings"] = settings(map[string]any{"to": "class", "class_id": aw.class}, map[string]any{"opens_at": time.Now().Add(48 * time.Hour)})
	_, out := aw.staff(aw.teacher2, http.MethodPost, "", body)
	id := num(out["id"])
	pass := func() {
		t.Helper()
		if _, err := worknotes.TellOpened(ctx, aw.w.Pool, time.Now()); err != nil {
			t.Fatal(err)
		}
	}
	pass()
	if n := aw.w.Notes(aw.learner, "assignment"); n != 0 || aw.listedWork(t, aw.learner, id) != nil {
		t.Errorf("before its day the learner was told %d times, listed %v", n, aw.listedWork(t, aw.learner, id))
	}
	aw.exec(`UPDATE learning_activities SET opens_at = now() - interval '1 minute' WHERE id = $1`, id)
	pass()
	pass()
	if n := aw.w.Notes(aw.learner, "assignment"); n != 1 || aw.listedWork(t, aw.learner, id) == nil {
		t.Errorf("on its day the learner was told %d times", n)
	}
}

// An activity is on the learner's Assignments list from the day it is set to the day it is marked, and Maple's own
// practice only once they begin it.
func TestActivitiesAreOnTheAssignmentsList(t *testing.T) {
	fw := newFollowUpWorld(t)
	page := fmt.Sprintf("/learn/assignments/activity/class-%d/%d", fw.class, fw.source)
	state := func(when, want, link string) *learnerwork.Work {
		t.Helper()
		w := fw.listedWork(t, fw.learner, fw.source)
		if w == nil || w.State != want || w.Link != link || w.Kind != "activity" {
			t.Fatalf("%s it is listed as %+v, want %s at %s", when, w, want, link)
		}
		return w
	}
	if w := state("set", "due", page); w.Subject == "" || w.Level == "" || w.Topic == nil {
		t.Errorf("its level, subject and topic: %+v", w)
	}
	fw.as(fw.learner, http.MethodPut, fmt.Sprintf("activities/%d/attempt/", fw.source), map[string]any{"plan": "Count first."})
	state("begun", "draft", page)
	attempt := fw.does(t, fw.learner, fw.source)
	state("handed in", "submitted", page)
	fw.assess(t, attempt, fw.criteria, "developing")
	if w := state("marked", "graded", page+"?tab=results"); w.MarkedAt == nil {
		t.Error("marked work says when")
	}

	// The follow-up task stays out of the list until its check opens for this learner, who is told once.
	if fw.listedWork(t, fw.learner, fw.task) != nil {
		t.Error("a follow-up task is listed before anyone scheduled it")
	}
	code, made := fw.schedule(attempt, map[string]any{"activity_id": fw.task})
	if code != http.StatusCreated {
		t.Fatalf("schedule the check = %d %v", code, made)
	}
	check := fw.scalar(`SELECT id FROM activity_follow_ups WHERE source_attempt_id = $1`, attempt)
	before := fw.w.Notes(fw.learner, "assignment")
	for _, opened := range []bool{false, true, true} {
		if opened {
			fw.window(check, "-1 minute", "2 days")
		}
		if _, err := worknotes.TellOpened(context.Background(), fw.w.Pool, time.Now()); err != nil {
			t.Fatal(err)
		}
		if got := fw.listedWork(t, fw.learner, fw.task); (got != nil) != opened || (opened && got.DueAt == nil) {
			t.Errorf("opened %v: listed as %+v (%v)", opened, got, made["id"])
		}
	}
	if n := fw.w.Notes(fw.learner, "assignment") - before; n != 1 {
		t.Errorf("told %d times that the check opened, want once", n)
	}
}
