package main

import (
	"strings"
	"testing"
)

// The teacher designs' bell counts three unread alerts, so the design teacher has five, each opening a real page.
func TestTeacherNoticesMatchTheBell(t *testing.T) {
	notes := teacherNotices()
	if len(notes) != teacherBellCount {
		t.Fatalf("got %d notices, the bell counts %d", len(notes), teacherBellCount)
	}
	for _, n := range notes {
		if n.title == "" || n.body == "" || n.kind == "" || !strings.HasPrefix(n.link, "/") {
			t.Errorf("incomplete notice %+v", n)
		}
	}
}
