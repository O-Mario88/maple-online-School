package main

import (
	"encoding/json"
	"errors"
	"fmt"
	"slices"
	"time"
)

// The teacher's Study Squads sample (mobile/src/mock/teacher-squads.ts and teacher-squad-rooms.ts, Edwin's design of 24
// December 2026) in the database: the class's five squads. This file has what is read from the sample and what is
// sent; teachersquads_seed.go has the teacher and the learners do their part through Maple's API.

const squadTeacherKey = "teacher"

type squadPerson struct {
	Name    string `json:"name"`
	Learner bool   `json:"learner"`
}

// squadMember is a learner of the squads: Key is what the sample's rooms call them, Full their name in the class.
type squadMember struct {
	Key  string `json:"key"`
	ID   string `json:"id"`
	Name string `json:"name"`
	Full string `json:"-"`
	Face *assetRef
}

type squadDrawn struct {
	ID    string `json:"id"`
	Name  string `json:"name"`
	Chat  string `json:"chat"`
	Setup struct {
		Moderator string `json:"moderator"`
	} `json:"setup"`
	Members []squadPerson `json:"members"`
}

type squadSaid struct {
	ID         int    `json:"id"`
	By         string `json:"by"`
	Day        string `json:"day"`
	Time       string `json:"time"`
	Text       string `json:"text"`
	Pinned     bool   `json:"pinned"`
	Verified   bool   `json:"verified"`
	Correction string `json:"correction"`
}

// squadMarks are a learner's marks in the squad's two checks, nil where a check is not done. Helped is whether the
// second was not done alone.
type squadMarks struct {
	Before, After *int16
	Helped        bool
}

func (m *squadMarks) UnmarshalJSON(raw []byte) error {
	parts := []any{&m.Before, &m.After, &m.Helped}
	if err := json.Unmarshal(raw, &parts); err != nil {
		return fmt.Errorf("a learner's marks: %w", err)
	}
	return nil
}

type squadRoom struct {
	Description string            `json:"description"`
	Objective   string            `json:"objective"`
	Start       string            `json:"start"`
	End         string            `json:"end"`
	CoModerator string            `json:"coModerator"`
	Roles       map[string]string `json:"roles"`
	Said        []squadSaid       `json:"said"`
	Asking      []struct {
		By   string `json:"by"`
		Time string `json:"time"`
	} `json:"asking"`
	Resources []string `json:"resources"`
	Checks    struct {
		Before string `json:"before"`
		After  string `json:"after"`
		Max    int16  `json:"max"`
	} `json:"checks"`
	Marks map[string]squadMarks `json:"marks"`
}

type squadCase struct {
	ID     string `json:"id"`
	Kind   string `json:"kind"`
	Squad  string `json:"squad"`
	About  string `json:"about"`
	Thread []struct {
		ID       int  `json:"id"`
		Reported bool `json:"reported"`
	} `json:"thread"`
}

// message is the message the case is about.
func (c squadCase) message() int {
	for _, m := range c.Thread {
		if m.Reported {
			return m.ID
		}
	}
	return 0
}

type squadTask struct {
	Title  string `json:"title"`
	Squad  string `json:"squad"`
	Status string `json:"status"`
	Due    string `json:"due"`
	Brief  string `json:"brief"`
	Parts  []struct {
		By       squadPerson `json:"by"`
		Role     string      `json:"role"`
		Evidence string      `json:"evidence"`
	} `json:"parts"`
}

type squadEvent struct {
	At     time.Time   `json:"at"`
	Kind   string      `json:"kind"`
	Squad  string      `json:"squad"`
	By     squadPerson `json:"by"`
	From   *string     `json:"from"`
	To     *string     `json:"to"`
	Reason string      `json:"reason"`
	Case   string      `json:"case"`
}

type squadItem struct {
	ID    string `json:"id"`
	Kind  string `json:"kind"`
	Title string `json:"title"`
}

type teacherSquadsSample struct {
	// Today is the day the sample is drawn on; its other days are read as days from it.
	Today  string `json:"today"`
	Roster struct {
		CoModerators []string `json:"coModerators"`
		Rules        string   `json:"rules"`
	} `json:"roster"`
	Members []squadMember        `json:"members"`
	Squads  []squadDrawn         `json:"squads"`
	Offers  []classOffer         `json:"offers"`
	Cases   []squadCase          `json:"cases"`
	Tasks   []squadTask          `json:"tasks"`
	Log     []squadEvent         `json:"log"`
	Library []squadItem          `json:"library"`
	Rooms   map[string]squadRoom `json:"rooms"`
}

// teacherSquadsFromExport reads the sample and refuses one the squads could not be stored from.
func teacherSquadsFromExport(pages pagesExport) (teacherSquadsSample, error) {
	var teacher struct {
		StudySquads      *teacherSquadsSample `json:"studySquads"`
		MarkingWorkspace *struct {
			Learners []struct {
				ID   string    `json:"id"`
				Name string    `json:"name"`
				Face *assetRef `json:"face"`
			} `json:"learners"`
		} `json:"markingWorkspace"`
	}
	if err := json.Unmarshal(pages.Pages["teacher"], &teacher); err != nil {
		return teacherSquadsSample{}, fmt.Errorf("the study squads sample: %w", err)
	}
	if teacher.StudySquads == nil || teacher.MarkingWorkspace == nil {
		return teacherSquadsSample{}, errors.New("the sample pages have no study squads, or no class for them (run npm run design:export in mobile/)")
	}
	s := *teacher.StudySquads
	for i, m := range s.Members {
		for _, l := range teacher.MarkingWorkspace.Learners {
			if l.ID == m.ID {
				s.Members[i].Full, s.Members[i].Face = l.Name, l.Face
			}
		}
		if s.Members[i].Full == "" {
			return s, fmt.Errorf("the squads' %s is not in the class", m.Name)
		}
	}
	return s, s.check()
}

func (s teacherSquadsSample) check() error {
	if len(s.Squads) == 0 {
		return errors.New("the study squads sample has no squads")
	}
	for _, q := range s.Squads {
		if _, err := s.keysOf(q); err != nil {
			return err
		}
		room, ok := s.Rooms[q.ID]
		if !ok {
			return fmt.Errorf("the squad %s has no room", q.Name)
		}
		for _, id := range room.Resources {
			if !slices.ContainsFunc(s.Library, func(x squadItem) bool { return x.ID == id }) {
				return fmt.Errorf("the squad %s has %s, which the library lacks", q.Name, id)
			}
		}
	}
	for _, c := range s.Cases {
		if !slices.ContainsFunc(s.Rooms[c.Squad].Said, func(m squadSaid) bool { return m.ID == c.message() }) {
			return fmt.Errorf("the case %s is about a message its squad never wrote", c.ID)
		}
	}
	for _, e := range s.Log {
		if _, ok := s.Rooms[e.Squad]; !ok {
			return fmt.Errorf("the log names a squad %q the sample has not", e.Squad)
		}
	}
	return nil
}

// keyOf is what the rooms call the learner the squads list by this short name.
func (s teacherSquadsSample) keyOf(name string) (string, error) {
	for _, m := range s.Members {
		if m.Name == name {
			return m.Key, nil
		}
	}
	return "", fmt.Errorf("%q is not one of the squads' learners", name)
}

func (s teacherSquadsSample) keysOf(q squadDrawn) ([]string, error) {
	out := make([]string, len(q.Members))
	for i, m := range q.Members {
		key, err := s.keyOf(m.Name)
		if err != nil {
			return nil, fmt.Errorf("%s: %w", q.Name, err)
		}
		out[i] = key
	}
	return out, nil
}

// sampleDays moves the sample's days to the days the database is made on.
type sampleDays struct {
	by   int
	zone *time.Location
}

// days makes the sample's day the latest one whose every message and event has already happened.
func (s teacherSquadsSample) days(now time.Time) (sampleDays, error) {
	zone, err := time.LoadLocation(sampleZone)
	if err != nil {
		return sampleDays{}, fmt.Errorf("the sample's time zone: %w", err)
	}
	drawn, err := time.Parse(time.DateOnly, s.Today)
	if err != nil {
		return sampleDays{}, fmt.Errorf("the sample's day: %w", err)
	}
	now = now.In(zone)
	d := sampleDays{by: int(time.Date(now.Year(), now.Month(), now.Day(), 0, 0, 0, 0, time.UTC).Sub(drawn).Hours() / 24), zone: zone}
	for _, room := range s.Rooms {
		for _, m := range room.Said {
			at, err := d.clock(s.dayOf(m), m.Time)
			if err != nil {
				return d, err
			}
			if at.After(now) {
				d.by--
			}
		}
	}
	for _, e := range s.Log {
		if d.at(e.At).After(now) {
			d.by--
		}
	}
	return d, nil
}

func (s teacherSquadsSample) dayOf(m squadSaid) string {
	if m.Day == "" {
		return s.Today
	}
	return m.Day
}

func (d sampleDays) at(t time.Time) time.Time { return t.In(d.zone).AddDate(0, 0, d.by) }

// date is a day of the sample as a day of the database, "" for none.
func (d sampleDays) date(day string) string {
	t, err := time.Parse(time.DateOnly, day)
	if err != nil {
		return ""
	}
	return t.AddDate(0, 0, d.by).Format(time.DateOnly)
}

func (d sampleDays) clock(day, clock string) (time.Time, error) {
	t, err := time.ParseInLocation(time.DateOnly+" "+threadClock, day+" "+clock, d.zone)
	if err != nil {
		return t, fmt.Errorf("the message time %s %s: %w", day, clock, err)
	}
	return t.AddDate(0, 0, d.by), nil
}

// squadCheck is a short check on what a squad studies, which each learner does alone: three marks in five for the
// working and the rest for the reasons.
func squadCheck(title string, most int16, at activityPlace) map[string]any {
	working := most * 3 / 5
	return at.into(map[string]any{
		"title": title, "framing": "A short check on what you can do on your own.",
		"scenario":        "Work through these questions on your own. Your teacher uses your answers to choose what you study next.",
		"tasks":           []string{"Answer the questions on the board and show your working.", "Say how you checked one of your answers."},
		"minutes":         20,
		"expected_output": "Your working and one checked answer.", "materials": "Paper and a pencil.",
		"evidence_kinds": []string{"data_calculations"}, "teacher_notes": "Done alone, without the squad's help.",
		"learning_goals": []string{"See what I can do on my own"}, "discussion": "closed",
		"rubric": rubric("Works alone on the topic and explains the answers.", []sampleCriterion{
			{Name: "Calculations", Marks: working, Look: "Correct working for each question."},
			{Name: "Justification", Marks: most - working, Look: "A reason or a check for an answer."},
		}, at.outcomes),
		"publish": true,
	})
}

// squadCheckAssessment is the teacher's assessment of a check: the marks shared among its criteria, and a level read
// from the whole mark. Three quarters of it shows the outcomes; under a third needs further practice.
func squadCheckAssessment(criteria []pilotCriterion, mark int16) (map[string]any, error) {
	body, err := scoredAssessment(criteria, mark)
	if err != nil {
		return nil, err
	}
	var most int16
	for _, c := range criteria {
		most += *c.marks
	}
	level := levelDev
	switch {
	case mark*4 >= most*3:
		level = levelDemo
	case mark*3 < most:
		level = levelFurther
	}
	for _, c := range body["criteria"].([]map[string]any) {
		c["level"] = level
	}
	return body, nil
}

// squadCheckWork is what a learner hands in for a check.
var squadCheckWork = json.RawMessage(`{"step": "reflect",
	"understand": {"task": "Answer the questions on my own and check one of them.", "information": "The questions on the board."},
	"plan": {"strategies": [], "why": "", "steps": ["Read each question.", "Show my working."], "prediction": ""},
	"solve": {"answers": ["My working for each question is in my exercise book, pages 14 and 15.", "I worked one answer backwards and got the numbers I started with."], "changes": [], "checks": ["calculations"]},
	"reflect": {"sense": "Yes. My check gave the same numbers."}}`)

// squadParts says more of each learner's own part than the sample's table has room for. Its first line is the table's.
var squadParts = map[string]string{
	"Project plan":     "I listed the jobs, who does each one and the day it is due.",
	"Price survey":     "I asked three sellers at the market for the price of a bag of maize and a bag of beans.",
	"Cost comparison":  "I added transport to the price of each bag and compared the total costs.",
	"Summary":          "I wrote our recommendation on one page and read it to the squad.",
	"Three situations": "Sharing bus fares, buying exercise books and saving for a trip.",
	"Worked steps":     "I wrote each step beside its reason, for a learner who missed the lesson.",
	"Sketch plan":      "I drew the four beds and marked where the paths meet.",
}

// squadProject is a squad's group work as its teacher writes it.
func (t squadTask) project(at activityPlace, due string) map[string]any {
	defence := ""
	if t.Title == defenceProject {
		defence = defenceQuestion
	}
	body := at.into(map[string]any{
		"kind": "project", "title": t.Title, "framing": t.Brief, "scenario": t.Brief,
		"expected_output": "One report from the squad, and each learner's own part.", "materials": "Paper, a ruler and a calculator.",
		"teacher_notes": "Mark each learner's own part apart from the squad's report.",
		"project": map[string]any{
			"type": "research", "grouping": "group", "group_size": 6, "weeks": 1, "proposal_required": false,
			"objectives":        []string{"Do your own part and explain it to the squad."},
			"reflection_prompt": "What did you find out from another learner's part?",
			"defence_question":  defence,
			"milestones":        []map[string]any{{"title": "Share out the work", "evidence_kind": "progress_report"}},
		},
		"rubric": rubric("Works on a part of a shared task and explains it.", []sampleCriterion{
			{Name: "Calculations", Marks: 6, Look: "The learner's own part is correct and complete."},
			{Name: "Justification", Marks: 4, Look: "The learner explains their part."},
		}, at.outcomes),
		"publish": t.Status != "draft",
	})
	if due != "" {
		body["due_at"] = due + "T17:00:00+03:00"
	}
	return body
}
