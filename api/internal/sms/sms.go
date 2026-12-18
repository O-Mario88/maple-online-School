// Package sms records text messages to learners who asked for their teachers' messages by SMS
// (the switch on their account page). Maple has no SMS provider yet: every text is recorded in
// sms_outbox with the provider "sandbox" and nothing leaves the machine, as parent claim codes are
// (internal/rosterimport). A real provider would send what the outbox holds.
package sms

import (
	"context"
	"fmt"
	"strings"
	"unicode/utf8"

	"github.com/jackc/pgx/v5/pgtype"

	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

// MaxRunes keeps a text to two SMS segments.
const MaxRunes = 306

// Text is what the learner's phone shows: Maple, the note's title, then its message, cut to MaxRunes.
func Text(title, body string) string {
	t := "Maple: " + strings.TrimSpace(title) + "."
	if b := strings.TrimSpace(body); b != "" {
		t += " " + b
	}
	if utf8.RuneCountInString(t) <= MaxRunes {
		return t
	}
	return string([]rune(t)[:MaxRunes-1]) + "…"
}

// TeacherMessage records a teacher's message to a learner as a text, when the learner asked for texts
// and has a phone. It says whether one was recorded.
func TeacherMessage(ctx context.Context, q *dbgen.Queries, learner, school, teacher int64, title, body string) (bool, error) {
	n, err := q.QueueLearnerSMS(ctx, dbgen.QueueLearnerSMSParams{
		SchoolID: pgtype.Int8{Int64: school, Valid: school != 0},
		Body:     Text(title, body),
		SentBy:   pgtype.Int8{Int64: teacher, Valid: teacher != 0},
		Learner:  learner,
	})
	if err != nil {
		return false, fmt.Errorf("record the text: %w", err)
	}
	return n > 0, nil
}
