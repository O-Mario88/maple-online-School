package squadchat

import (
	"context"
	"errors"
	"fmt"
	"strconv"

	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/squadstudy"
)

// Disputed is whether a learner's challenge to message g stands that its teacher has not settled since, by verifying or
// correcting it.
const Disputed = `(g.correction = '' AND EXISTS (SELECT 1 FROM study_squad_messages c WHERE c.parent_id = g.id AND c.kind = 'challenge'
	AND c.removed_at IS NULL AND c.held_at IS NULL AND (g.verified_at IS NULL OR c.created_at > g.verified_at)))`

// ThreadColumns reads a Thread from study_squad_messages g; scan them into Thread.Dest.
const ThreadColumns = `g.kind, g.parent_id, g.source_ref, g.source_at, g.answered_at IS NOT NULL, g.reopened_at IS NOT NULL,
	` + Disputed + `,
	COALESCE((SELECT f.name FROM study_squad_message_files f WHERE f.message_id = g.id), ''), g.session_id`

// OpenToLearners is true of a message g that learners may read today: not one about a paper that somebody in the squad
// still has to sit alone.
const OpenToLearners = `(g.about NOT LIKE 'paper:%' OR study_squad_talk_opens(g.squad_id, g.about) IS NULL)`

// Thread is what a message is to the others in the squad's own room.
type Thread struct {
	Kind     string
	ReplyTo  *int64
	Ref      string
	At       *int32
	Answered bool
	Reopened bool
	Disputed bool
	File     string
	Session  *int64
}

// Dest is where ThreadColumns are scanned.
func (t *Thread) Dest() []any {
	return []any{&t.Kind, &t.ReplyTo, &t.Ref, &t.At, &t.Answered, &t.Reopened, &t.Disputed, &t.File, &t.Session}
}

// Attached is a file sent with a message, and where the person reading opens it.
type Attached struct {
	Name string `json:"name"`
	Path string `json:"path"`
}

// Part is a Thread as it is sent. ReplyTo is the message it answers, or "".
type Part struct {
	Kind     string             `json:"kind"`
	ReplyTo  string             `json:"reply_to"`
	Source   *squadstudy.Source `json:"source"`
	Answered bool               `json:"answered"`
	Reopened bool               `json:"reopened"`
	Disputed bool               `json:"disputed"`
	File     *Attached          `json:"file"`
	Session  *int64             `json:"session_id"`
}

// Parts is each thread as it is sent, with what it points at today. path is where the reader opens a message's file.
func Parts(ctx context.Context, db squadstudy.DB, squad int64, ids []int64, threads []Thread, path func(message int64) string) ([]Part, error) {
	var points []squadstudy.Point
	for _, t := range threads {
		if t.Ref != "" {
			points = append(points, squadstudy.Point{Ref: t.Ref, At: t.At})
		}
	}
	var sources []squadstudy.Source
	if len(points) > 0 {
		var err error
		if sources, err = squadstudy.Sources(ctx, db, squad, points); err != nil {
			return nil, err
		}
	}
	out := make([]Part, len(threads))
	next := 0
	for i, t := range threads {
		p := Part{Kind: t.Kind, Answered: t.Answered, Reopened: t.Reopened, Disputed: t.Disputed, Session: t.Session}
		if t.ReplyTo != nil {
			p.ReplyTo = strconv.FormatInt(*t.ReplyTo, 10)
		}
		if t.Ref != "" {
			p.Source = &sources[next]
			next++
		}
		if t.File != "" {
			p.File = &Attached{Name: t.File, Path: path(ids[i])}
		}
		out[i] = p
	}
	return out, nil
}

// FileOf is the file sent with a message of the squad. A moderator reads one that is held or taken out too.
func FileOf(ctx context.Context, db Querier, squad, message int64, moderator bool) (File, error) {
	var f File
	err := db.QueryRow(ctx, `SELECT f.name, f.content_type, f.bytes FROM study_squad_message_files f JOIN study_squad_messages g ON g.id = f.message_id
		WHERE g.id = $1 AND g.squad_id = $2 AND ($3 OR (g.removed_at IS NULL AND g.held_at IS NULL AND `+OpenToLearners+`))`, message, squad, moderator).Scan(&f.Name, &f.ContentType, &f.Data)
	if errors.Is(err, pgx.ErrNoRows) {
		return File{}, ErrGone
	}
	if err != nil {
		return File{}, fmt.Errorf("open a message's file: %w", err)
	}
	return f, nil
}
