package squadchat

import "testing"

func TestAChatTakesMessagesOnlyWithEverythingInPlace(t *testing.T) {
	ready := State{HasClass: true, Chat: Open, RulesSet: true, ClassActive: true, Moderator: "Mr Daniel Kato"}
	if why := ready.Why(true); why != "" {
		t.Fatalf("a chat with everything in place is closed: %q", why)
	}
	if ready.Why(false) == "" {
		t.Error("a chat is open on an API started with squad chat off")
	}
	for name, change := range map[string]func(*State){
		"no class":            func(s *State) { s.HasClass = false },
		"closed":              func(s *State) { s.Chat = Closed },
		"paused":              func(s *State) { s.Chat = Paused },
		"no rules":            func(s *State) { s.RulesSet = false },
		"the class is over":   func(s *State) { s.ClassActive = false },
		"not started":         func(s *State) { s.NotStarted = true },
		"its last day passed": func(s *State) { s.Over = true },
		"no moderator":        func(s *State) { s.Moderator = "" },
	} {
		s := ready
		change(&s)
		if s.Why(true) == "" {
			t.Errorf("%s: the chat is open", name)
		}
	}
}
