package main

import (
	"encoding/json"
	"strings"
	"testing"
	"time"
)

// A cut of the teacher's Study Squads sample as the app exports it, with the class it is made from.
const teacherSquadsExport = `{"markingWorkspace": {"classLabel": "Senior 1 East", "learners": [
    {"id": "learner-1", "name": "Daniel Okello", "status": "assessed", "score": 16},
    {"id": "learner-4", "name": "Grace Nakato", "status": "follow_up", "score": 11},
    {"id": "learner-9", "name": "Joel Kiggundu", "status": "awaiting", "score": null}]},
  "studySquads": {"today": "2026-12-24", "roster": {"coModerators": ["Ms. Sarah Nambasa"], "rules": "Be kind."},
    "members": [{"key": "daniel", "id": "learner-1", "name": "Daniel O."}, {"key": "joel", "id": "learner-9", "name": "Joel K."}, {"key": "grace", "id": "learner-4", "name": "Grace N."}],
    "squads": [{"id": "business-arithmetic", "name": "Business Arithmetic", "chat": "open", "setup": {"moderator": "Mr Daniel Kato"}, "members": [{"name": "Daniel O."}, {"name": "Joel K."}, {"name": "Grace N."}]},
               {"id": "algebra-lab", "name": "Algebra Lab", "chat": "paused", "setup": {"moderator": "Mr Daniel Kato"}, "members": [{"name": "Grace N."}, {"name": "Joel K."}]}],
    "cases": [{"id": "case-1", "kind": "report", "squad": "algebra-lab", "about": "Unkind language", "thread": [{"id": 2, "reported": false}, {"id": 3, "reported": true}]}],
    "tasks": [{"id": "t", "title": "Starting a School Business", "squad": "business-arithmetic", "status": "submitted", "due": "2026-12-28", "brief": "Compare.",
               "parts": [{"by": {"name": "Joel K."}, "role": "Analyst", "evidence": "Cost comparison"}, {"by": {"name": "Grace N."}, "role": "Presenter", "evidence": ""}]}],
    "log": [{"at": "2026-12-24T10:18:00+03:00", "kind": "chat_paused", "squad": "algebra-lab", "by": {"name": "Mr Daniel Kato", "learner": false}, "from": "open", "to": "paused", "reason": "A report.", "case": "case-1"},
            {"at": "2026-12-23T10:32:00+03:00", "kind": "file_shared", "squad": "business-arithmetic", "by": {"name": "Joel K.", "learner": true}, "from": null, "to": null, "reason": "", "case": ""}],
    "library": [{"id": "book-business", "kind": "book", "title": "Business Arithmetic"}],
    "rooms": {
      "business-arithmetic": {"description": "D", "objective": "O", "start": "2026-12-14", "end": "2027-01-29", "coModerator": "Ms. Sarah Nambasa", "roles": {"joel": "Analyst"}, "said": [
          {"id": 101, "by": "teacher", "day": "2026-12-23", "time": "4:05 PM", "text": "Which option?", "pinned": true}], "resources": ["book-business"],
        "checks": {"before": "Check 1", "after": "Check 2", "max": 10}, "marks": {"joel": [4, 6], "grace": [6, 7, true], "daniel": [5, null]}},
      "algebra-lab": {"description": "D", "objective": "O", "start": "2026-12-23", "end": "", "coModerator": "", "roles": {}, "said": [
          {"id": 2, "by": "grace", "time": "3:10 PM", "text": "Why?"}, {"id": 3, "by": "joel", "time": "3:11 PM", "text": "Silly.", "held": true}], "resources": [],
        "checks": {"before": "E1", "after": "E2", "max": 10}, "marks": {"grace": [4, null]}}}}}`

func readSquads(export string) (teacherSquadsSample, error) {
	return teacherSquadsFromExport(pagesExport{Pages: map[string]json.RawMessage{"teacher": json.RawMessage(export)}})
}

func teacherSquadsFixture(t *testing.T) teacherSquadsSample {
	t.Helper()
	s, err := readSquads(teacherSquadsExport)
	if err != nil {
		t.Fatal(err)
	}
	return s
}

func TestTheSquadsMembersAreTheClasssOwnLearners(t *testing.T) {
	s := teacherSquadsFixture(t)
	full := map[string]string{"daniel": "Daniel Okello", "joel": "Joel Kiggundu", "grace": "Grace Nakato"}
	for _, m := range s.Members {
		if m.Full != full[m.Key] {
			t.Errorf("%s is %q in the class, want %q", m.Name, m.Full, full[m.Key])
		}
	}
	keys, err := s.keysOf(s.Squads[0])
	if err != nil || strings.Join(keys, " ") != "daniel joel grace" {
		t.Errorf("the squad's members = %v, %v", keys, err)
	}
}

func TestASquadsMarksAreReadWithTheHelpTheyWereDoneWith(t *testing.T) {
	marks := teacherSquadsFixture(t).Rooms["business-arithmetic"].Marks
	grace, daniel := marks["grace"], marks["daniel"]
	if grace.Before == nil || *grace.Before != 6 || grace.After == nil || *grace.After != 7 || !grace.Helped {
		t.Errorf("grace = %+v", grace)
	}
	if daniel.Before == nil || *daniel.Before != 5 || daniel.After != nil || daniel.Helped {
		t.Errorf("daniel = %+v", daniel)
	}
}

func TestASquadsSampleThatCannotBeStoredIsRefused(t *testing.T) {
	for name, change := range map[string][2]string{
		"a member who is not in the class":  {`"id": "learner-9", "name": "Joel K."`, `"id": "learner-77", "name": "Joel K."`},
		"a squad with a stranger":           {`{"name": "Grace N."}, {"name": "Joel K."}]}`, `{"name": "Grace N."}, {"name": "Peter X."}]}`},
		"a squad with no room":              {`"algebra-lab": {"description"`, `"another": {"description"`},
		"a case about a message never said": {`{"id": 3, "reported": true}`, `{"id": 33, "reported": true}`},
		"a resource the library lacks":      {`"resources": ["book-business"]`, `"resources": ["book-fractions"]`},
		"an event of an unknown squad":      {`"kind": "file_shared", "squad": "business-arithmetic"`, `"kind": "file_shared", "squad": "nobody"`},
	} {
		if strings.Count(teacherSquadsExport, change[0]) != 1 {
			t.Fatalf("%s: the fixture has %q %d times", name, change[0], strings.Count(teacherSquadsExport, change[0]))
		}
		if _, err := readSquads(strings.Replace(teacherSquadsExport, change[0], change[1], 1)); err == nil {
			t.Errorf("%s is accepted", name)
		}
	}
}

// The sample's day becomes the latest day whose every clock time has passed, and its other days keep their distance.
func TestTheSquadsDaysMoveTogether(t *testing.T) {
	s := teacherSquadsFixture(t)
	zone, err := time.LoadLocation(sampleZone)
	if err != nil {
		t.Fatal(err)
	}
	for name, c := range map[string]struct {
		now         time.Time
		today, said string
	}{
		"in the evening":              {time.Date(2027, 1, 6, 19, 0, 0, 0, zone), "2027-01-06", "2027-01-05 16:05"},
		"before the last message was": {time.Date(2027, 1, 6, 11, 0, 0, 0, zone), "2027-01-05", "2027-01-04 16:05"},
	} {
		days, err := s.days(c.now)
		if err != nil {
			t.Fatal(err)
		}
		if got := days.date(s.Today); got != c.today {
			t.Errorf("%s: today = %s, want %s", name, got, c.today)
		}
		at, err := days.clock("2026-12-23", "4:05 PM")
		if err != nil || at.Format("2006-01-02 15:04") != c.said {
			t.Errorf("%s: yesterday's message = %v, %v, want %s", name, at, err, c.said)
		}
		if got := days.at(s.Log[0].At).Format("2006-01-02 15:04"); got != c.today+" 10:18" {
			t.Errorf("%s: the log's first line = %s", name, got)
		}
	}
	if days, err := s.days(time.Date(2027, 1, 6, 19, 0, 0, 0, zone)); err != nil || days.date("") != "" {
		t.Errorf("no day stays no day: %q, %v", days.date(""), err)
	}
}

func TestACheckIsAnActivityOnTheSquadsOutcomes(t *testing.T) {
	body := squadCheck("Check 1", 20, activityPlace{level: 5, subject: 7, topics: []int64{13}, outcomes: []int64{64, 65}, elements: []int64{1}})
	criteria, _ := body["rubric"].(map[string]any)["criteria"].([]map[string]any)
	var total int16
	for _, c := range criteria {
		total += c["max_marks"].(int16)
	}
	if total != 20 || criteria[0]["competency_id"] != int64(64) || body["discussion"] != "closed" || body["publish"] != true {
		t.Errorf("the check carries %d marks: %v", total, body)
	}
}

// A learner who has most of a check's marks has shown the outcome: 8 of 10 is not "still developing".
func TestACheckMostlyRightShowsTheOutcome(t *testing.T) {
	six, four := int16(6), int16(4)
	for mark, want := range map[int16]string{8: levelDemo, 6: levelDev, 2: levelFurther} {
		body, err := squadCheckAssessment([]pilotCriterion{{id: 1, marks: &six}, {id: 2, marks: &four}}, mark)
		if err != nil {
			t.Fatal(err)
		}
		if got := body["criteria"].([]map[string]any)[0]["level"]; got != want {
			t.Errorf("%d of 10 is %v, want %s", mark, got, want)
		}
	}
}
