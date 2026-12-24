// Package squadchat is the one rule of whether learners may write in a study squad (Edwin's Study Squad Management
// specification of 24 December 2026): "Squad chat should remain closed by default until the teacher completes the
// required setup." The squad's own room and its discussion of an activity are one chat, so both ask here, on every
// message: a chat that was set up and opened stops taking messages as soon as its class ends, its moderator leaves it
// or the teacher pauses it.
package squadchat

import (
	"context"
	"fmt"
	"time"

	"github.com/jackc/pgx/v5"
)

// A squad's chat is one of these.
const (
	Open   = "open"
	Paused = "paused"
	Closed = "closed"
)

// NotOpen is what a learner reads while a squad's chat has not been opened.
const NotOpen = "Squad chat is not open yet. It opens when your teacher can look after it."

// StaffKey begins the key a teacher's messages in a squad's own room carry; their account's id follows it.
const StaffKey = "staff-"

const today = `(now() AT TIME ZONE 'Africa/Kampala')::date`

// Columns reads a State from study_squads s left-joined to its classes_class c; scan them into State.Dest. The
// moderator counts only while they look after the squad: as the class's teacher, or as its co-moderator who still
// works at the school.
const Columns = `s.class_id IS NOT NULL, s.chat, s.rules <> '',
	COALESCE(c.is_published AND (c.ends_on IS NULL OR c.ends_on >= ` + today + `), false),
	COALESCE(s.starts_on > ` + today + `, false), COALESCE(s.ends_on < ` + today + `, false),
	COALESCE((SELECT COALESCE(NULLIF(md.full_name, ''), 'A teacher') FROM accounts_user md
	           WHERE md.id = s.moderator_id AND (md.id = c.teacher_id OR (md.id = s.co_moderator_id AND EXISTS (
	                 SELECT 1 FROM institutions_institutionmembership mm
	                  WHERE mm.user_id = md.id AND mm.institution_id = c.institution_id AND mm.status = 'active')))), '')`

// State is what decides whether a squad's chat takes messages.
type State struct {
	HasClass    bool
	Chat        string
	RulesSet    bool
	ClassActive bool
	NotStarted  bool
	Over        bool
	Moderator   string
}

// Dest is where Columns are scanned.
func (s *State) Dest() []any {
	return []any{&s.HasClass, &s.Chat, &s.RulesSet, &s.ClassActive, &s.NotStarted, &s.Over, &s.Moderator}
}

// Why is why no member may write just now, or "" when they may. on is whether this API was started with squad chat on.
func (s State) Why(on bool) string {
	switch {
	case !s.HasClass:
		return "This squad has no teacher looking after it, so its chat is closed."
	case !on:
		return NotOpen
	case s.Chat == Paused:
		return "Your teacher has paused this squad's chat. You can still read it."
	case s.Chat != Open:
		return NotOpen
	case !s.ClassActive || s.Over:
		return "This squad has finished, so its chat is closed."
	case s.NotStarted:
		return "This squad has not started yet, so its chat is closed."
	case !s.RulesSet || s.Moderator == "":
		return "No teacher is looking after this chat just now, so it is closed."
	}
	return ""
}

// Querier is a pool or a transaction.
type Querier interface {
	QueryRow(ctx context.Context, sql string, args ...any) pgx.Row
}

// WhyClosed is why this member of the squad may not write in it just now, or "" when they may.
func WhyClosed(ctx context.Context, db Querier, squad, learner int64, on bool) (string, error) {
	var s State
	var mutedUntil *time.Time
	err := db.QueryRow(ctx, `SELECT `+Columns+`,
		       (SELECT m.muted_until FROM study_squad_members m
		         WHERE m.squad_id = s.id AND m.user_id = $2 AND m.muted_until >= `+today+`)
		  FROM study_squads s LEFT JOIN classes_class c ON c.id = s.class_id WHERE s.id = $1`, squad, learner).
		Scan(append(s.Dest(), &mutedUntil)...)
	if err != nil {
		return "", fmt.Errorf("read the squad's chat: %w", err)
	}
	if why := s.Why(on); why != "" {
		return why, nil
	}
	if mutedUntil != nil {
		return "Your teacher has stopped you writing in this squad until the end of " + mutedUntil.Format("2 January") + ". You can still read it.", nil
	}
	return "", nil
}
