package main

// The sample's squad discussion in the database. The teacher pins the question and the squad's members write and
// reply through Maple's own API, signed in as themselves, so every message passes the rules a real one does: who may
// write, when, and the safety rule. Only the times are then set, to the sample's.

import (
	"errors"
	"fmt"
	"net/http"
	"strings"
	"time"
)

type sampleMessage struct {
	Author  string          `json:"author"`
	Teacher bool            `json:"teacher"`
	Time    string          `json:"time"`
	Text    string          `json:"text"`
	Replies []sampleMessage `json:"replies"`
}

// threadPost is one message of the sample's thread, in the order the thread reads. answers is the place in that
// order of the message it replies to, or -1.
type threadPost struct {
	author, text, clock string
	teacher             bool
	answers             int
}

const (
	// The sample's discussion is the "open" policy: the squad talks while the first answer is worked on (mockup 1's
	// "Open discussion"), not while the second part is answered (mockup 2's lock), and again once it is handed in.
	sampleDiscussionPolicy = "open"
	// The times in the sample are East African ("3:00 – 3:45 PM EAT").
	sampleZone  = "Africa/Kampala"
	threadClock = "3:04 PM"
	// The teacher pinned the question this long before the first message.
	pinnedBefore = 12 * time.Minute
	// What the API says of a discussion closed while the second part is answered (activities.discussionAfterSubmission).
	closedForPartTwo = "Discussion opens after submission"
)

// thread is the sample's thread in the order it reads: each message, then its replies.
func (a activityPageSample) thread() []threadPost {
	var out []threadPost
	for _, m := range a.Discussion.Messages {
		out = append(out, threadPost{author: m.Author, text: m.Text, clock: m.Time, teacher: m.Teacher, answers: -1})
		root := len(out) - 1
		for _, r := range m.Replies {
			out = append(out, threadPost{author: r.Author, text: r.Text, clock: r.Time, teacher: r.Teacher, answers: root})
		}
	}
	return out
}

// threadTimes gives each clock time of the thread ("3:12 PM") a moment: today's, or yesterday's for the whole thread
// when any of them is still to come today, so nothing is written in the future and the thread stays on one day.
func threadTimes(clocks []string, now time.Time) ([]time.Time, error) {
	out := make([]time.Time, len(clocks))
	late := false
	for i, c := range clocks {
		at, err := time.Parse(threadClock, c)
		if err != nil {
			return nil, fmt.Errorf("the message time %q is not a clock time like 3:12 PM", c)
		}
		out[i] = time.Date(now.Year(), now.Month(), now.Day(), at.Hour(), at.Minute(), 0, 0, now.Location())
		late = late || out[i].After(now)
	}
	if late {
		for i := range out {
			out[i] = out[i].AddDate(0, 0, -1)
		}
	}
	return out, nil
}

// member is the squad member the sample names in short ("Amina N.").
func (a *activityPageSeed) member(short string) (pilotLearner, error) {
	for _, l := range a.others {
		if squadShortName(l.name) == short {
			return l, nil
		}
	}
	return pilotLearner{}, fmt.Errorf("the thread's %s is not one of the squad's other members", short)
}

func (a *activityPageSeed) teacherMessagesPath() string {
	return fmt.Sprintf("/api/v1/activities/%d/discussions/%d/messages/", a.task.id, a.squadID)
}

// says posts one message and answers the id the API stored it under.
func (a *activityPageSeed) says(user int64, path string, body map[string]any, who string) (int64, error) {
	stored, err := a.p.call(user, http.MethodPost, path, body, 0, http.StatusCreated)
	if err != nil {
		return 0, fmt.Errorf("%s writes in the discussion: %w", who, err)
	}
	id, _ := stored["id"].(float64)
	if id == 0 {
		return 0, fmt.Errorf("%s's message was stored without an id", who)
	}
	return int64(id), nil
}

// discussion has the teacher pin the sample's question for those who have handed in, then each message of the
// sample's thread written by its author, and sets their times.
func (a *activityPageSeed) discussion() error {
	posts := a.sample.thread()
	clocks := make([]string, len(posts))
	for i, p := range posts {
		clocks[i] = p.clock
	}
	zone, err := time.LoadLocation(sampleZone)
	if err != nil {
		return err
	}
	times, err := threadTimes(clocks, time.Now().In(zone))
	if err != nil {
		return err
	}
	pinned, err := a.says(a.teacher, a.teacherMessagesPath(), map[string]any{"text": a.sample.Discussion.Pinned.Text, "pin": true}, a.sample.Teacher.Name)
	if err != nil {
		return err
	}
	if err := a.s.exec(`UPDATE study_squad_messages SET created_at = $2, pinned_at = $2 WHERE id = $1`, pinned, times[0].Add(-pinnedBefore)); err != nil {
		return fmt.Errorf("the pinned question's time: %w", err)
	}
	ids := make([]int64, len(posts))
	for i, p := range posts {
		body := map[string]any{"text": p.text}
		if p.answers >= 0 {
			body["reply_to"] = ids[p.answers]
		}
		if p.teacher {
			ids[i], err = a.says(a.teacher, a.teacherMessagesPath(), body, p.author)
		} else {
			var l pilotLearner
			if l, err = a.member(p.author); err != nil {
				return err
			}
			ids[i], err = a.says(l.id, a.p.learnerPath(l, a.task, "discussion/messages/"), body, l.name)
		}
		if err != nil {
			return err
		}
		if err := a.s.exec(`UPDATE study_squad_messages SET created_at = $2 WHERE id = $1`, ids[i], times[i]); err != nil {
			return fmt.Errorf("the time of %s's message: %w", p.author, err)
		}
	}
	return nil
}

// checkDiscussion confirms through the API what each stage reads of the discussion: the whole thread once everything
// is handed in, nothing while the second part is answered, and an open, empty thread while the first answer is
// worked on (what was written after hand-in is not sent to a learner still working).
func (a *activityPageSeed) checkDiscussion() error {
	read := func(l pilotLearner) (map[string]any, error) {
		return a.p.call(l.id, http.MethodGet, a.p.learnerPath(l, a.task, "discussion/"), nil, 0, http.StatusOK)
	}
	whole, err := read(a.others[0])
	if err != nil {
		return err
	}
	pinned, _ := whole["pinned"].(map[string]any)
	messages, _ := whole["messages"].([]any)
	members, _ := whole["members"].([]any)
	replies := 0
	for _, m := range messages {
		one, _ := m.(map[string]any)
		under, _ := one["replies"].([]any)
		replies += len(under)
	}
	var wrong []string
	if whole["closed"] != "" || whole["write_closed"] != "" {
		wrong = append(wrong, fmt.Sprintf("%s reads the discussion as closed: %v, %v", a.others[0].name, whole["closed"], whole["write_closed"]))
	}
	if pinned["text"] != a.sample.Discussion.Pinned.Text || pinned["author"] != a.sample.Teacher.Name {
		wrong = append(wrong, fmt.Sprintf("the pinned question is %v", pinned))
	}
	if top := len(a.sample.Discussion.Messages); len(messages) != top || len(messages)+replies != len(a.sample.thread()) {
		wrong = append(wrong, fmt.Sprintf("the thread has %d messages and %d replies, want %d in all with %d begun", len(messages), replies, len(a.sample.thread()), top))
	}
	if len(members) != len(a.sample.Squad.Members) {
		wrong = append(wrong, fmt.Sprintf("the discussion names %d members, want %d", len(members), len(a.sample.Squad.Members)))
	}
	answering, err := read(a.others[2])
	if err != nil {
		return err
	}
	if kept, _ := answering["messages"].([]any); answering["closed"] != closedForPartTwo || len(kept) != 0 || answering["pinned"] != nil {
		wrong = append(wrong, fmt.Sprintf("%s, answering the second part, reads %v", a.others[2].name, answering))
	}
	working, err := read(a.others[3])
	if err != nil {
		return err
	}
	if kept, _ := working["messages"].([]any); working["closed"] != "" || len(kept) != 0 || working["pinned"] != nil {
		wrong = append(wrong, fmt.Sprintf("%s, still on the first answer, reads %v", a.others[3].name, working))
	}
	if len(wrong) > 0 {
		return errors.New("the sample's discussion is not as planned: " + strings.Join(wrong, "; "))
	}
	return nil
}
