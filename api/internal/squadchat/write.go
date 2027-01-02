package squadchat

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/inbox"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
	"github.com/O-Mario88/maple-online-School/api/internal/safety"
	"github.com/O-Mario88/maple-online-School/api/internal/squadstudy"
)

// A message in a squad's own room is one of these. A challenge says why another message may be wrong; it never says
// which of the two is right, and neither does how many agree.
const (
	Message   = "message"
	Question  = "question"
	Challenge = "challenge"
)

const (
	maxClientKey = 80
	// MaxPages is how many pages of working one message carries, as many as a scan of an assignment.
	MaxPages = 6
	// NoticeKind is how the inbox files what happens in a squad's room.
	NoticeKind = "study"
	// RoomKind is how it files that there are new messages to read.
	RoomKind  = "squad_chat"
	squadPage = "/learn/squads/"
)

// Refused is a message or change turned down for a reason its writer is told.
type Refused struct {
	Status    int
	Code, Why string
}

func (r Refused) Error() string { return r.Why }

func invalid(why string) error { return Refused{http.StatusBadRequest, "invalid", why} }

// ErrGone is a message that is not in the room, or not for this person to see.
var ErrGone = Refused{http.StatusNotFound, "not_found", "That message isn't here any more."}

// Draft is a message about to be written in a squad's own room.
type Draft struct {
	Squad, Sender int64
	Key           string
	Staff         bool
	Text          string
	Kind          string
	ReplyTo       *int64
	Source        *squadstudy.Point
	// ClientKey is the app's own name for this message: sent again after a lost answer, it is still one message.
	ClientKey string
	// Files are the pages of the writer's working, in order: MaxPages at most.
	Files []File
	// Session is the study session it belongs to. An answer to a session's message belongs to the same one.
	Session *int64
	// Quiet is a message its squad is told of in another way, such as the first ones of a new squad.
	Quiet bool
}

// File is a photograph or PDF of the writer's working.
type File struct {
	Name, ContentType string
	Data              []byte
}

// Written is the message as it was kept. Held says that a moderator sees it before the squad does.
type Written struct {
	ID    int64
	Sent  time.Time
	Held  bool
	Again bool
}

// check cleans a draft and says whether it must wait for a moderator.
func (d *Draft) check() (held bool, err error) {
	d.Text = strings.TrimSpace(d.Text)
	why := ""
	if d.Staff {
		why = safety.Check(d.Text)
	} else {
		// Squads are for children: the server holds every message to the safety rule itself, whatever the app checked.
		why, held = safety.CheckSquad(d.Text)
	}
	if d.Kind == "" {
		d.Kind = Message
	}
	switch {
	case why != "":
		return false, Refused{http.StatusBadRequest, "held_back", why}
	case d.Kind != Message && d.Kind != Question && d.Kind != Challenge:
		return false, invalid("Send a message, a question or a challenge.")
	case d.Kind == Challenge && d.ReplyTo == nil:
		return false, invalid("Say which message you think is wrong, and why.")
	case len(d.Files) > MaxPages:
		return false, invalid(fmt.Sprintf("Send up to %d pages at a time.", MaxPages))
	case len(d.ClientKey) > maxClientKey:
		return false, invalid("That message can't be sent. Try again.")
	case d.Source != nil && d.Source.At != nil && *d.Source.At < 0:
		return false, invalid("Give the page, the time or the question it is about.")
	}
	return held || len(d.Files) > 0, nil
}

// Write keeps a message in a squad's own room. The caller has checked that its writer may write there.
func Write(ctx context.Context, tx pgx.Tx, d Draft) (Written, error) {
	held, err := d.check()
	if err != nil {
		return Written{}, err
	}
	about := ""
	if d.ReplyTo != nil {
		var session *int64
		if session, about, err = answers(ctx, tx, d.Squad, *d.ReplyTo); err != nil {
			return Written{}, err
		}
		if session != nil {
			d.Session = session
		}
	}
	ref, at := "", (*int32)(nil)
	if d.Source != nil {
		source, err := squadstudy.Sources(ctx, tx, d.Squad, []squadstudy.Point{*d.Source})
		if err != nil {
			return Written{}, err
		}
		if source[0].Link == "" {
			return Written{}, invalid("Point at something the whole squad can open.")
		}
		if err := mayTalk(source[0].OpensOn); err != nil {
			return Written{}, err
		}
		ref, at = d.Source.Ref, d.Source.At
	}
	// A discussion stays about what it began with.
	if about == "" {
		about = ref
	}
	out := Written{Held: held}
	err = tx.QueryRow(ctx, `INSERT INTO study_squad_messages (squad_id, sender_user_id, sender_key, body, from_staff, kind, parent_id, source_ref, source_at, client_key, session_id, about)
		VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
		ON CONFLICT (sender_user_id, client_key) WHERE client_key <> '' DO NOTHING RETURNING id, created_at`,
		d.Squad, d.Sender, d.Key, d.Text, d.Staff, d.Kind, d.ReplyTo, ref, at, d.ClientKey, d.Session, about).Scan(&out.ID, &out.Sent)
	if errors.Is(err, pgx.ErrNoRows) {
		return sentBefore(ctx, tx, d)
	}
	if err != nil {
		return Written{}, fmt.Errorf("store the squad message: %w", err)
	}
	switch {
	case len(d.Files) > 0:
		for i, f := range d.Files {
			if _, err := tx.Exec(ctx, `INSERT INTO study_squad_message_files (message_id, page, name, content_type, bytes) VALUES ($1, $2, $3, $4, $5)`,
				out.ID, i+1, f.Name, f.ContentType, f.Data); err != nil {
				return Written{}, fmt.Errorf("keep the working: %w", err)
			}
		}
		return out, hold(ctx, tx, d.Squad, out.ID, CaseFile, "A learner's working waits for you in a study squad")
	case held:
		return out, HoldLink(ctx, tx, d.Squad, out.ID)
	}
	if _, err := tx.Exec(ctx, `UPDATE study_squads SET messages_count = messages_count + 1 WHERE id = $1 AND NOT $2`, d.Squad, d.Staff); err != nil {
		return Written{}, fmt.Errorf("count the squad message: %w", err)
	}
	// What a teacher writes about a study session has a notice of its own.
	if d.Quiet || (d.Staff && d.Session != nil) {
		return out, nil
	}
	return out, tellRoom(ctx, tx, d.Squad, d.Sender)
}

// tellRoom tells the learners who want to know that there are new messages: one notice for a squad until it is read,
// however many messages come. It carries none of them, nor who wrote.
func tellRoom(ctx context.Context, tx pgx.Tx, squad, writer int64) error {
	rows, err := tx.Query(ctx, `
		SELECT m.user_id, s.name, s.slug FROM study_squad_members m JOIN study_squads s ON s.id = m.squad_id
		  JOIN study_squad_standing_members st ON st.squad_id = m.squad_id AND st.user_id = m.user_id
		 WHERE m.squad_id = $1 AND m.user_id <> $2 AND m.tell_chat
		   AND NOT EXISTS (SELECT 1 FROM inbox_notifications n WHERE n.user_id = m.user_id AND n.read_at IS NULL AND n.kind = $3 AND n.link = $4 || s.slug)`,
		squad, writer, RoomKind, squadPage)
	if err != nil {
		return fmt.Errorf("find who wants a squad's messages: %w", err)
	}
	type reader struct {
		ID         int64
		Name, Slug string
	}
	readers, err := pgx.CollectRows(rows, pgx.RowToStructByPos[reader])
	if err != nil {
		return fmt.Errorf("find who wants a squad's messages: %w", err)
	}
	for _, who := range readers {
		if err := inbox.Notify(ctx, dbgen.New(tx), who.ID, inbox.Note{Kind: RoomKind, Title: "New messages in " + who.Name,
			Body: "Open your squad to read them.", Link: squadPage + who.Slug}); err != nil {
			return err
		}
	}
	return nil
}

// sentBefore is the message this one repeats. The same key with other words is refused, so nothing is lost unseen.
func sentBefore(ctx context.Context, tx pgx.Tx, d Draft) (Written, error) {
	out := Written{Again: true}
	var same bool
	if err := tx.QueryRow(ctx, `SELECT id, created_at, held_at IS NOT NULL, squad_id = $3 AND body = $4 FROM study_squad_messages
		WHERE sender_user_id = $1 AND client_key = $2`, d.Sender, d.ClientKey, d.Squad, d.Text).Scan(&out.ID, &out.Sent, &out.Held, &same); err != nil {
		return Written{}, fmt.Errorf("find the message sent before: %w", err)
	}
	if !same {
		return Written{}, Refused{http.StatusConflict, "conflict", "That message was sent already with other words. Send this one again."}
	}
	return out, nil
}

// mayTalk refuses talk of a paper that somebody in the squad still has to sit alone, or whose solutions are still closed.
func mayTalk(opens *string) error {
	if opens == nil {
		return nil
	}
	when := "once everyone who has it has sat it"
	if day, err := time.Parse(time.DateOnly, *opens); err == nil {
		when = "from " + day.Format("Monday 2 January")
	}
	return Refused{http.StatusConflict, "paper_waits", "Learners in this squad are to sit this paper alone, against the clock. The squad can talk about it " + when + "."}
}

// answers finds the message a new one answers, which must be in the squad's own room for its members to read, the study
// session it belongs to and what its discussion is about. A session is answered until the day its squad was told.
func answers(ctx context.Context, tx pgx.Tx, squad, message int64) (session *int64, about string, err error) {
	var over bool
	err = tx.QueryRow(ctx, `SELECT g.session_id, g.about, COALESCE(e.status = 'cancelled' OR e.respond_by <= now(), false)
		  FROM study_squad_messages g LEFT JOIN study_squad_sessions e ON e.id = g.session_id
		 WHERE g.id = $1 AND g.squad_id = $2 AND g.activity_id IS NULL AND g.removed_at IS NULL AND g.held_at IS NULL`, message, squad).Scan(&session, &about, &over)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, "", ErrGone
	}
	if err != nil {
		return nil, "", fmt.Errorf("find the message: %w", err)
	}
	if over {
		return nil, "", Refused{http.StatusConflict, "session_over", "The time to answer this study session has passed. You can still write in your squad."}
	}
	opens, err := squadstudy.Opens(ctx, tx, squad, about)
	if err != nil {
		return nil, "", err
	}
	return session, about, mayTalk(opens)
}

// SetAnswered marks a question answered, or opens it again. Asker is the learner who must have asked it; 0 is the
// teacher who guides the squad.
func SetAnswered(ctx context.Context, tx pgx.Tx, squad, message, asker, by int64, answered bool) error {
	var id int64
	err := tx.QueryRow(ctx, `UPDATE study_squad_messages SET
		       answered_by = CASE WHEN $4 THEN CASE WHEN answered_at IS NULL THEN $5::bigint ELSE answered_by END END,
		       reopened_at = CASE WHEN $4 THEN NULL WHEN answered_at IS NOT NULL THEN now() ELSE reopened_at END,
		       answered_at = CASE WHEN $4 THEN COALESCE(answered_at, now()) END
		 WHERE id = $1 AND squad_id = $2 AND kind = 'question' AND activity_id IS NULL AND removed_at IS NULL AND held_at IS NULL
		   AND ($3::bigint = 0 OR sender_user_id = $3::bigint) RETURNING id`, message, squad, asker, answered, by).Scan(&id)
	if errors.Is(err, pgx.ErrNoRows) {
		return ErrGone
	}
	if err != nil {
		return fmt.Errorf("mark a question: %w", err)
	}
	return nil
}

// TellThread tells the learners a teacher's word on a message concerns: who wrote it, who asked the question it
// answers and who answered or challenged it. The notice carries none of the messages.
func TellThread(ctx context.Context, tx pgx.Tx, message int64, title, body string) error {
	rows, err := tx.Query(ctx, `
		SELECT DISTINCT x.sender_user_id, s.slug FROM study_squad_messages g JOIN study_squads s ON s.id = g.squad_id
		  JOIN study_squad_messages x ON x.squad_id = g.squad_id AND (x.id = g.id OR x.id = g.parent_id OR x.parent_id = g.id)
		  JOIN study_squad_standing_members m ON m.squad_id = s.id AND m.user_id = x.sender_user_id
		 WHERE g.id = $1 AND NOT x.from_staff AND x.removed_at IS NULL`, message)
	if err != nil {
		return fmt.Errorf("find whom a message concerns: %w", err)
	}
	type reader struct {
		ID   int64
		Slug string
	}
	readers, err := pgx.CollectRows(rows, pgx.RowToStructByPos[reader])
	if err != nil {
		return fmt.Errorf("find whom a message concerns: %w", err)
	}
	for _, who := range readers {
		if err := inbox.Notify(ctx, dbgen.New(tx), who.ID, inbox.Note{Kind: NoticeKind, Title: title, Body: body, Link: squadPage + who.Slug}); err != nil {
			return err
		}
	}
	return nil
}
