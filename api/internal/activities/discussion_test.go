package activities

import "testing"

// A squad's discussion of an activity follows the teacher's collaboration policy (Edwin's design of 24 December
// 2026): work that is assessed alone is discussed only after it is handed in, and a second part is always answered
// alone.
func TestWhoMayDiscussAnActivityAndWhen(t *testing.T) {
	const afterSubmission = "Discussion opens after submission"
	cases := []struct {
		name                 string
		policy               string
		followUp, secondPart bool
		partOneIn, allIn     bool
		closed               string
		afterHandIn          bool
		squadFirst           bool
	}{
		{name: "work assessed alone, not handed in", policy: DiscussAfterHandIn, closed: afterSubmission},
		{name: "work assessed alone, handed in", policy: DiscussAfterHandIn, partOneIn: true, allIn: true, afterHandIn: true},
		{name: "work assessed alone, its second part still to answer", policy: DiscussAfterHandIn, secondPart: true, partOneIn: true, closed: afterSubmission},
		{name: "open while working", policy: DiscussOpen},
		{name: "open, with a second part still ahead", policy: DiscussOpen, secondPart: true},
		{name: "open, the second part being answered alone", policy: DiscussOpen, secondPart: true, partOneIn: true, closed: afterSubmission},
		{name: "open, both parts handed in", policy: DiscussOpen, secondPart: true, partOneIn: true, allIn: true, afterHandIn: true},
		{name: "open, one part handed in", policy: DiscussOpen, partOneIn: true, allIn: true, afterHandIn: true},
		{name: "the squad may talk the second part over", policy: DiscussAfterHandIn, secondPart: true, partOneIn: true, squadFirst: true},
		{name: "the squad waits for the first answer", policy: DiscussAfterHandIn, secondPart: true, squadFirst: true, closed: afterSubmission},
		{name: "no discussion, whatever the second part says", policy: DiscussClosed, secondPart: true, partOneIn: true, squadFirst: true, closed: "Your teacher has not opened a discussion for this activity."},
		{name: "no discussion", policy: DiscussClosed, partOneIn: true, allIn: true, closed: "Your teacher has not opened a discussion for this activity."},
		{name: "a follow-up task is done alone", policy: DiscussOpen, followUp: true, closed: "This task is done on your own, so it has no discussion."},
		{name: "a follow-up task after it is handed in", policy: DiscussOpen, followUp: true, partOneIn: true, allIn: true, closed: "This task is done on your own, so it has no discussion."},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			got := discussionAccess(c.policy, c.followUp, progress{secondPart: c.secondPart, partOneIn: c.partOneIn, allIn: c.allIn, squadFirst: c.squadFirst})
			if got.closed != c.closed || got.afterHandIn != c.afterHandIn {
				t.Errorf("access = %+v, want closed %q, after hand-in %v", got, c.closed, c.afterHandIn)
			}
		})
	}
}

func TestADiscussionPolicyIsOneOfThree(t *testing.T) {
	for _, ok := range []string{"", DiscussAfterHandIn, DiscussOpen, DiscussClosed} {
		if _, err := checkDiscussion(ok); err != nil {
			t.Errorf("policy %q is refused: %v", ok, err)
		}
	}
	for _, bad := range []string{"anyone", "OPEN", " open"} {
		if _, err := checkDiscussion(bad); err == nil {
			t.Errorf("policy %q is taken", bad)
		}
	}
}

// Replies sit under the message that began their thread, in the order they were written; a reply whose thread is
// not on the page (taken out, or not yet released to this learner) is not shown on its own.
func TestRepliesSitUnderTheMessageThatBeganTheirThread(t *testing.T) {
	root := func(id int64) DiscussionMessage { return DiscussionMessage{ID: id, Replies: []DiscussionMessage{}} }
	reply := func(id, parent int64) flatMessage {
		return flatMessage{DiscussionMessage: root(id), parent: parent}
	}
	got := threads([]flatMessage{{DiscussionMessage: root(1)}, reply(2, 1), {DiscussionMessage: root(3)}, reply(4, 1), reply(5, 9)})
	if len(got) != 2 || got[0].ID != 1 || got[1].ID != 3 {
		t.Fatalf("threads = %+v", got)
	}
	if r := got[0].Replies; len(r) != 2 || r[0].ID != 2 || r[1].ID != 4 {
		t.Errorf("the first thread's replies = %+v", r)
	}
	if len(got[1].Replies) != 0 {
		t.Errorf("the second thread's replies = %+v", got[1].Replies)
	}
}
