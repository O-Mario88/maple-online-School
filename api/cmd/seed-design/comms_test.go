package main

import (
	"testing"
	"time"

	"github.com/O-Mario88/maple-online-School/api/internal/command"
)

const commsSampleJSON = `{"comms": {
	"NOW": "2026-10-26T07:40:00Z",
	"messageStats": [
		{"label": "Total Messages", "value": "12,842", "delta": "28%", "caption": "vs. last month"},
		{"label": "Active Conversations", "value": "1,248", "delta": "18%", "caption": "with recent activity"},
		{"label": "Announcements Sent", "value": "86", "delta": "42%", "caption": "reach 42,560 users"},
		{"label": "Broadcast Messages", "value": "24", "delta": "33%", "caption": "avg. open rate 78%"},
		{"label": "Pending Responses", "value": "187", "delta": "15%", "caption": "require action"}
	],
	"threadTabs": [{"label": "All Messages", "base": 1248}, {"label": "Unread", "base": 24}, {"label": "Mentions", "base": 18},
		{"label": "Announcements", "base": 86}, {"label": "Broadcasts", "base": 24}, {"label": "Archived"}],
	"threads": [
		{"id": "t1", "name": "Green Valley Academy", "kind": "School", "sub": "School · 6 members", "icon": "people", "tone": "blue",
		 "unread": 3, "mentions": 0, "archived": false, "preview": "Mary: Please review the new lesson plan...", "time": "10:24 AM",
		 "created": "Created Oct 10, 2026 by Mary N.",
		 "messages": [
			{"id": "m1", "by": "Mary N.", "time": "09:12 AM", "text": "Good morning team!", "reactions": {"👍": ["a0", "a1"], "❤️": ["b0"]}, "mentions": [],
			 "file": {"name": "P5_Mathematics_Lesson_Plan.pdf", "size": "2.4 MB"}},
			{"id": "m2", "by": "James Ochieng", "time": "09:28 AM", "text": "This looks good.", "reactions": {}, "mentions": []}
		 ],
		 "participants": [
			{"name": "Mary N. (You)", "role": "Global Administrator", "avatar": {"$asset": "assets/images/mock/pp-mary.png"}, "online": true},
			{"name": "Peter Mwangi", "role": "Teacher", "avatar": {"$asset": "assets/images/mock/pp-okello.png"}, "online": false}
		 ],
		 "files": [{"name": "Assessment_Rubric.docx", "meta": "1.1 MB · Oct 24, 2026", "kind": "doc"}]},
		{"id": "t4", "name": "Sarah Namulindwa", "kind": "Parent", "sub": "Parent · Hope International", "avatar": {"$asset": "assets/images/mock/pp-sarah.png"},
		 "unread": 1, "mentions": 0, "archived": false, "preview": "Thank you for the feedback!", "time": "Yesterday",
		 "messages": [{"id": "m1", "by": "Sarah Namulindwa", "time": "Yesterday", "text": "Thank you for the feedback!", "reactions": {}, "mentions": []}]},
		{"id": "t6", "name": "Maple Support", "kind": "System", "sub": "System", "icon": "headset", "tone": "blue", "verified": true,
		 "unread": 0, "mentions": 0, "archived": false, "preview": "Your refund request has been resolved.", "time": "Oct 24",
		 "messages": [{"id": "m1", "by": "Maple Support", "time": "Oct 24", "text": "Your refund request has been resolved.", "reactions": {}, "mentions": []}]},
		{"id": "t11", "name": "Term 2 Exam Committee", "kind": "Internal", "sub": "Internal · 5 members", "icon": "people", "tone": "grey",
		 "unread": 0, "mentions": 0, "archived": true, "preview": "Committee closed for Term 2.", "time": "Aug 30",
		 "messages": [{"id": "m1", "by": "Mary N.", "time": "Aug 30", "text": "Committee closed for Term 2.", "reactions": {}, "mentions": []}]}
	]
}}`

func TestTheSampleInboxIsReadWithItsTimesPeopleAndReactionsInOrder(t *testing.T) {
	c, err := commsFromExport(commandPagesWith(commsSampleJSON))
	if err != nil {
		t.Fatal(err)
	}
	eat := time.FixedZone("EAT", 3*60*60)
	if len(c.threads) != 4 || !c.now.Equal(time.Date(2026, 10, 26, 7, 40, 0, 0, time.UTC)) {
		t.Fatalf("threads %d, moment %v", len(c.threads), c.now)
	}
	t1, t4, t6, t11 := c.threads[0], c.threads[1], c.threads[2], c.threads[3]
	if !t1.lastAt.Equal(time.Date(2026, 10, 26, 10, 24, 0, 0, eat)) || !t1.messages[0].at.Equal(time.Date(2026, 10, 26, 9, 12, 0, 0, eat)) {
		t.Errorf("t1 at %v, its first message at %v; want Kampala's clock on the sample's day", t1.lastAt, t1.messages[0].at)
	}
	if !t4.lastAt.Equal(time.Date(2026, 10, 25, 17, 58, 0, 0, eat)) || !t4.messages[0].at.Equal(t4.lastAt) {
		t.Errorf("yesterday's conversation at %v, its message at %v", t4.lastAt, t4.messages[0].at)
	}
	if !t6.lastAt.Equal(time.Date(2026, 10, 24, 17, 57, 0, 0, eat)) || !t11.lastAt.Equal(time.Date(2026, 8, 30, 17, 56, 0, 0, eat)) || !t11.archived {
		t.Errorf("dated conversations at %v and %v, the second archived %v", t6.lastAt, t11.lastAt, t11.archived)
	}
	if t1.createdBy != "Mary N." || t1.createdAt == nil || !t1.createdAt.Equal(time.Date(2026, 10, 10, 0, 0, 0, 0, eat)) {
		t.Errorf("created %v by %q", t1.createdAt, t1.createdBy)
	}
	if p := t1.participants[0]; p.name != "Mary N." || p.photoKey != "comms/pp-mary.png" || !p.online || c.photos["comms/pp-mary.png"] != "assets/images/mock/pp-mary.png" {
		t.Errorf("participant %+v; want the name without (You) and the photo kept", p)
	}
	m := t1.messages[0]
	if len(m.reactions) != 2 || m.reactions[0].emoji != "👍" || len(m.reactions[0].who) != 2 || m.reactions[1].emoji != "❤️" || m.fileName != "P5_Mathematics_Lesson_Plan.pdf" || m.fileSize != "2.4 MB" {
		t.Errorf("message %+v; want the sample's reactions in order and its file", m)
	}
	if f := t1.files[0]; f.size != "1.1 MB" || !f.on.Equal(time.Date(2026, 10, 24, 0, 0, 0, 0, time.UTC)) || f.kind != "doc" {
		t.Errorf("file %+v", f)
	}
	if len(t1.links) != 2 || len(t4.links) != 0 || t4.photoKey != "comms/pp-sarah.png" || !t6.verified {
		t.Errorf("links %v / %v, photo %q, verified %v", t1.links, t4.links, t4.photoKey, t6.verified)
	}
}

func TestTheInboxBringsForwardWhatItsRecordsDontCount(t *testing.T) {
	c, err := commsFromExport(commandPagesWith(commsSampleJSON))
	if err != nil {
		t.Fatal(err)
	}
	records := command.CommsPage{Figures: map[string]int64{"messages": 13, "conversations": 10, "pending": 4},
		Tabs: map[string]int64{"all": 10, "unread": 4, "mentions": 2, "announcements": 1}}
	fwd := c.forward(records)
	want := map[string]int64{"messages": 12829, "conversations": 1238, "announcements": 86, "reach": 42560, "broadcasts": 24, "open_rate": 78, "pending": 183,
		"change:messages": 28, "change:pending": 15, "tab:all": 1238, "tab:unread": 20, "tab:mentions": 16, "tab:announcements": 85, "tab:broadcasts": 24,
		command.CommsCountedAt: c.now.Unix()}
	for k, v := range want {
		if fwd[k] != v {
			t.Errorf("%s brought forward %d, want %d", k, fwd[k], v)
		}
	}
}
