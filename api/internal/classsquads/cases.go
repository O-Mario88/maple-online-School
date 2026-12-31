package classsquads

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/inbox"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
	"github.com/O-Mario88/maple-online-School/api/internal/roles"
	"github.com/O-Mario88/maple-online-School/api/internal/site"
	"github.com/O-Mario88/maple-online-School/api/internal/squadchat"
)

// What a moderator decides about a case.
const (
	keep     = "keep"
	remove   = "remove"
	escalate = "escalate"
)

const (
	// maxNote is the longest note a moderator leaves (the app's NOTE_MAX).
	maxNote = 1000
	// casesShown is how many cases the queue sends, those that wait first; caseContext how many messages on each side
	// of the one a case is about.
	casesShown  = 200
	caseContext = 10
)

// safeguarding are the school's people an escalated case goes to, and the only ones who then decide it.
var safeguarding = []string{"headteacher", "deputy"}

// Ruling is something staff said about a case, with who and when.
type Ruling struct {
	Decision string    `json:"decision,omitempty"`
	At       time.Time `json:"at"`
	By       string    `json:"by"`
	Note     string    `json:"note"`
}

// ThreadMessage is a message in the conversation around a case. Flagged is whether the case is about it.
type ThreadMessage struct {
	ID      int64     `json:"id"`
	Learner *int64    `json:"learner_id"`
	Name    string    `json:"name"`
	Photo   string    `json:"photo"`
	Staff   bool      `json:"staff"`
	Sent    time.Time `json:"sent_at"`
	Text    string    `json:"text"`
	State   string    `json:"state"`
	Flagged bool      `json:"flagged"`
	// File is the working sent with it, which a moderator reads before the squad may; null for none.
	File *squadchat.Attached `json:"file"`
}

// Case is one thing a moderator decides: a message learners reported (or the squad itself, with no message), one
// Maple held, or one staff escalated. Reasons are what the learners wrote; who they are is never sent.
type Case struct {
	ID        int64           `json:"id"`
	Squad     int64           `json:"squad_id"`
	SquadName string          `json:"squad"`
	Class     int64           `json:"class_id"`
	Message   *int64          `json:"message_id"`
	Kind      string          `json:"kind"`
	Opened    time.Time       `json:"opened_at"`
	Reasons   []string        `json:"reasons"`
	Escalated *Ruling         `json:"escalated"`
	Decided   *Ruling         `json:"decided"`
	MayDecide bool            `json:"may_decide"`
	Thread    []ThreadMessage `json:"thread"`
}

// stateOf is whether a message (g) is shown to the squad, held for a decision or taken out.
const stateOf = `CASE WHEN g.removed_at IS NOT NULL THEN 'removed' WHEN g.held_at IS NOT NULL THEN 'held' ELSE 'shown' END`

// notOwn leaves out a case (k) about what $1 wrote as staff: it is not theirs to read, count or decide.
const notOwn = `NOT EXISTS (SELECT 1 FROM study_squad_messages own
	WHERE own.id = k.message_id AND own.from_staff AND own.sender_user_id = $1)`

// leadsSafeguarding is whether $1 is one of the school's safeguarding leads ($2 their roles), for a class c.
const leadsSafeguarding = `EXISTS (SELECT 1 FROM institutions_institutionmembership sg
	WHERE sg.user_id = $1 AND sg.institution_id = c.institution_id AND sg.status = 'active' AND sg.role = ANY($2))`

func (h *Handler) cases(w http.ResponseWriter, r *http.Request) {
	cases, err := h.store.cases(r.Context(), callerOf(r))
	if err != nil {
		fail(w, "read the moderation queue", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"cases": cases})
}

// cases are those of the squads staff looks after, ended ones too, so that ending a squad hides no case: the ones
// that wait first, then the latest decided.
func (s *store) cases(ctx context.Context, staff int64) ([]Case, error) {
	rows, err := s.pool.Query(ctx, `
		SELECT k.id, k.squad_id, q.name, q.class, k.message_id, k.kind, k.opened_at,
		       COALESCE((SELECT array_agg(r.reason ORDER BY r.id) FROM study_squad_reports r WHERE r.case_id = k.id), '{}')::text[],
		       k.escalated_at, COALESCE(eb.full_name, ''), k.escalation_note,
		       k.decided_at, COALESCE(k.decision, ''), COALESCE(db.full_name, ''), k.note,
		       k.decided_at IS NULL AND (k.escalated_at IS NULL OR q.leads)
		  FROM (SELECT s.id, s.name, c.id AS class, EXISTS (SELECT 1 FROM institutions_institutionmembership sg WHERE sg.user_id = $1
		                AND sg.institution_id = c.institution_id AND sg.status = 'active' AND sg.role = ANY($3)) AS leads`+lookedAfterEver+`) q
		  JOIN study_squad_cases k ON k.squad_id = q.id
		  LEFT JOIN accounts_user eb ON eb.id = k.escalated_by
		  LEFT JOIN accounts_user db ON db.id = k.decided_by
		 WHERE `+notOwn+`
		 ORDER BY k.decided_at IS NOT NULL, COALESCE(k.decided_at, k.opened_at) DESC, k.id DESC LIMIT $4`,
		staff, roles.Leaders, safeguarding, casesShown)
	if err != nil {
		return nil, fmt.Errorf("read cases: %w", err)
	}
	out, err := pgx.CollectRows(rows, func(r pgx.CollectableRow) (Case, error) {
		c := Case{Thread: []ThreadMessage{}}
		var escalatedAt, decidedAt *time.Time
		var e, d Ruling
		err := r.Scan(&c.ID, &c.Squad, &c.SquadName, &c.Class, &c.Message, &c.Kind, &c.Opened, &c.Reasons, &escalatedAt, &e.By, &e.Note,
			&decidedAt, &d.Decision, &d.By, &d.Note, &c.MayDecide)
		if escalatedAt != nil {
			e.At, c.Escalated = *escalatedAt, &e
		}
		if decidedAt != nil {
			d.At, c.Decided = *decidedAt, &d
		}
		return c, err
	})
	if err != nil {
		return nil, fmt.Errorf("read cases: %w", err)
	}
	return s.withThreads(ctx, out)
}

// withThreads adds the conversation around each case: the messages on either side of the one it is about in the
// same room or discussion, or the squad's latest for a case about the squad itself.
func (s *store) withThreads(ctx context.Context, cases []Case) ([]Case, error) {
	at, ids := make(map[int64]int, len(cases)), make([]int64, len(cases))
	for i, c := range cases {
		at[c.ID], ids[i] = i, c.ID
	}
	rows, err := s.pool.Query(ctx, `
		SELECT k.id, g.id, g.sender_user_id, COALESCE(NULLIF(u.full_name, ''), mm.display_name, 'Learner'), COALESCE(NULLIF(mm.avatar_asset, ''), $3 || NULLIF(u.photo_key, ''), ''),
		       g.from_staff, g.created_at, g.body, `+stateOf+`, k.message_id IS NOT NULL AND g.id = k.message_id,
		       COALESCE((SELECT f.name FROM study_squad_message_files f WHERE f.message_id = g.id), '')
		  FROM study_squad_cases k
		  LEFT JOIN study_squad_messages about ON about.id = k.message_id
		  CROSS JOIN LATERAL (
		    (SELECT * FROM study_squad_messages a WHERE a.squad_id = k.squad_id AND a.activity_id IS NOT DISTINCT FROM about.activity_id
		        AND (k.message_id IS NULL OR a.id <= k.message_id) ORDER BY a.id DESC LIMIT $2 + 1)
		    UNION ALL
		    (SELECT * FROM study_squad_messages b WHERE b.squad_id = k.squad_id AND b.activity_id IS NOT DISTINCT FROM about.activity_id
		        AND b.id > k.message_id ORDER BY b.id LIMIT $2)) g
		  LEFT JOIN accounts_user u ON u.id = g.sender_user_id
		  LEFT JOIN study_squad_members mm ON mm.squad_id = g.squad_id AND mm.member_key = g.sender_key
		 WHERE k.id = ANY($1) ORDER BY k.id, g.id`, ids, caseContext, site.AssetPrefix)
	if err != nil {
		return nil, fmt.Errorf("read the conversations: %w", err)
	}
	var id int64
	var m ThreadMessage
	var file string
	if _, err := pgx.ForEachRow(rows, []any{&id, &m.ID, &m.Learner, &m.Name, &m.Photo, &m.Staff, &m.Sent, &m.Text, &m.State, &m.Flagged, &file}, func() error {
		m.File = nil
		if file != "" {
			m.File = &squadchat.Attached{Name: file, Path: messageFilePath(cases[at[id]].Squad, m.ID)}
		}
		cases[at[id]].Thread = append(cases[at[id]].Thread, m)
		return nil
	}); err != nil {
		return nil, fmt.Errorf("read the conversations: %w", err)
	}
	return cases, nil
}

// openCase is a case a decision is about to be made on, held for the transaction.
type openCase struct {
	id        int64
	message   *int64
	escalated bool
	decided   bool
	leads     bool // whether the person deciding is one of the school's safeguarding leads
}

// noteGiven is a moderator's note, which removing and escalating need.
func noteGiven(raw string, needed bool) (string, error) {
	note := strings.TrimSpace(raw)
	switch {
	case needed && note == "":
		return "", invalid("Explain your decision in the private note.")
	case utf8.RuneCountInString(note) > maxNote:
		return "", invalid("Keep the note under 1,000 characters.")
	}
	return note, nil
}

// decide is a moderator's decision on a case.
func (h *Handler) decide(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(r, "case")
	var in struct {
		Decision string `json:"decision"`
		Note     string `json:"note"`
	}
	if !ok {
		notFound(w)
		return
	}
	if err := httpx.DecodeJSON(r, &in); err != nil || (in.Decision != keep && in.Decision != remove && in.Decision != escalate) {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Keep, remove or escalate.")
		return
	}
	staff := callerOf(r)
	h.done(w, pgx.BeginFunc(r.Context(), h.store.pool, func(tx pgx.Tx) error {
		note, err := noteGiven(in.Note, in.Decision != keep)
		if err != nil {
			return err
		}
		var squad int64
		err = tx.QueryRow(r.Context(), `
			SELECT k.squad_id FROM study_squad_cases k JOIN (SELECT s.id`+lookedAfterEver+`) q ON q.id = k.squad_id
			 WHERE k.id = $3 AND `+notOwn, staff, roles.Leaders, id).Scan(&squad)
		if errors.Is(err, pgx.ErrNoRows) {
			return errNotFound
		}
		if err != nil {
			return fmt.Errorf("find the case: %w", err)
		}
		if err := lockSquad(r.Context(), tx, squad); err != nil {
			return err
		}
		c := openCase{id: id}
		if err := tx.QueryRow(r.Context(), `SELECT message_id, escalated_at IS NOT NULL, decided_at IS NOT NULL FROM study_squad_cases WHERE id = $1`,
			id).Scan(&c.message, &c.escalated, &c.decided); err != nil {
			return fmt.Errorf("read the case: %w", err)
		}
		sq, err := everLookedAfter(r.Context(), tx, staff, squad)
		if err != nil {
			return err
		}
		if c.leads, err = isLead(r.Context(), tx, staff, sq.class); err != nil {
			return err
		}
		return settle(r.Context(), tx, sq, staff, c, in.Decision, note)
	}))
}

func isLead(ctx context.Context, tx pgx.Tx, staff, class int64) (bool, error) {
	var leads bool
	if err := tx.QueryRow(ctx, `SELECT `+leadsSafeguarding+` FROM classes_class c WHERE c.id = $3`, staff, safeguarding, class).Scan(&leads); err != nil {
		return false, fmt.Errorf("check who decides: %w", err)
	}
	return leads, nil
}

// settle carries a decision out: the message is shown, taken out or hidden, the reports in the case are answered,
// and the decision is written down. An escalated case is only a safeguarding lead's to decide.
func settle(ctx context.Context, tx pgx.Tx, sq squadRef, staff int64, c openCase, decision, note string) error {
	switch {
	case c.decided:
		return conflict("This case has been decided already.")
	case c.escalated && (decision == escalate || !c.leads):
		return conflict("Your school's headteacher or deputy decides this case now.")
	case decision == remove && c.message == nil:
		return invalid("This report is about the whole squad. Remove a message from the squad's discussion instead.")
	}
	if decision == escalate {
		leads, err := leadsOf(ctx, tx, sq.school, staff)
		if err != nil {
			return err
		}
		if len(leads) == 0 {
			// A teacher must not believe that somebody knows.
			return conflict("Maple has no other headteacher or deputy of your school to tell. Speak to your headteacher yourself.")
		}
		if err := tellLeads(ctx, tx, leads, sq.title+": a moderator has asked you to look at a message."); err != nil {
			return err
		}
	}
	if c.message != nil {
		if err := show(ctx, tx, *c.message, staff, decision, note); err != nil {
			return err
		}
	}
	if decision == escalate {
		if _, err := tx.Exec(ctx, `UPDATE study_squad_cases SET escalated_at = now(), escalated_by = $2, escalation_note = $3 WHERE id = $1`,
			c.id, staff, note); err != nil {
			return fmt.Errorf("escalate the case: %w", err)
		}
	} else {
		if _, err := tx.Exec(ctx, `UPDATE study_squad_cases SET decision = $2, decided_at = now(), decided_by = $3, note = $4 WHERE id = $1`,
			c.id, decision, staff, note); err != nil {
			return fmt.Errorf("decide the case: %w", err)
		}
		if _, err := tx.Exec(ctx, `UPDATE study_squad_reports SET resolved_at = now(), resolved_by = $2, resolution = $3
			WHERE case_id = $1 AND resolved_at IS NULL`, c.id, staff, note); err != nil {
			return fmt.Errorf("answer the reports: %w", err)
		}
	}
	if err := (event{kind: "case_decided", caseID: c.id, reason: note}).write(ctx, tx, sq.id, staff); err != nil {
		return err
	}
	action := "Decided a study squad case"
	if decision == escalate {
		action = "Escalated a study squad case"
	}
	return record(ctx, tx, sq, staff, action, fmt.Sprintf("%s · case %d", sq.title, c.id))
}

// show makes a message what a decision says: shown, taken out, or hidden until the case is decided. The squad's
// count of messages follows the ones its learners can read.
func show(ctx context.Context, tx pgx.Tx, message, staff int64, decision, note string) error {
	var before bool
	if err := tx.QueryRow(ctx, `SELECT removed_at IS NULL AND held_at IS NULL FROM study_squad_messages WHERE id = $1 FOR UPDATE`, message).Scan(&before); err != nil {
		return fmt.Errorf("read the message: %w", err)
	}
	var err error
	switch decision {
	case keep:
		_, err = tx.Exec(ctx, `UPDATE study_squad_messages SET held_at = NULL, removed_at = NULL, removed_by = NULL, removed_reason = '' WHERE id = $1`, message)
	case remove:
		_, err = tx.Exec(ctx, `UPDATE study_squad_messages SET removed_at = now(), removed_by = $2, removed_reason = $3, pinned_at = NULL WHERE id = $1`, message, staff, note)
	case escalate:
		_, err = tx.Exec(ctx, `UPDATE study_squad_messages SET held_at = now(), pinned_at = NULL WHERE id = $1`, message)
	}
	if err != nil {
		return fmt.Errorf("change the message: %w", err)
	}
	after, step := decision == keep, -1
	if after == before {
		return nil
	}
	if after {
		step = 1
	}
	if _, err := tx.Exec(ctx, `UPDATE study_squads s SET messages_count = GREATEST(s.messages_count + $2, 0)
		FROM study_squad_messages g WHERE g.id = $1 AND g.activity_id IS NULL AND s.id = g.squad_id`, message, step); err != nil {
		return fmt.Errorf("count the squad's messages: %w", err)
	}
	return nil
}

// leadsOf are the school's safeguarding leads, without one person: who escalates, or whose message it is.
func leadsOf(ctx context.Context, tx pgx.Tx, school, without int64) ([]int64, error) {
	rows, err := tx.Query(ctx, `SELECT DISTINCT user_id FROM institutions_institutionmembership
		WHERE institution_id = $1 AND status = 'active' AND role = ANY($2) AND user_id <> $3`, school, safeguarding, without)
	if err != nil {
		return nil, fmt.Errorf("find the safeguarding leads: %w", err)
	}
	leads, err := pgx.CollectRows(rows, pgx.RowTo[int64])
	if err != nil {
		return nil, fmt.Errorf("find the safeguarding leads: %w", err)
	}
	return leads, nil
}

// tellLeads tells them that a case waits, without a word of the message or the note.
func tellLeads(ctx context.Context, tx pgx.Tx, leads []int64, body string) error {
	for _, lead := range leads {
		if err := inbox.Notify(ctx, dbgen.New(tx), lead, inbox.Note{Kind: "squad_escalated", Title: "A study squad case needs your decision",
			Body: body, Link: "/teach/squads?tab=moderation"}); err != nil {
			return err
		}
	}
	return nil
}

// lockSquad holds the squad for the transaction, so that two decisions, or a decision and a report, take turns.
func lockSquad(ctx context.Context, tx pgx.Tx, squad int64) error {
	if _, err := tx.Exec(ctx, `SELECT 1 FROM study_squads WHERE id = $1 FOR UPDATE`, squad); err != nil {
		return fmt.Errorf("hold the squad: %w", err)
	}
	return nil
}

// done answers a change that sends nothing back.
func (h *Handler) done(w http.ResponseWriter, err error) {
	var no refused
	var turned squadchat.Refused
	switch {
	case errors.As(err, &turned):
		httpx.WriteError(w, turned.Status, turned.Code, turned.Why)
	case errors.As(err, &no):
		httpx.WriteError(w, no.status, no.code, no.why)
	case errors.Is(err, errNotFound):
		notFound(w)
	case err != nil:
		fail(w, "moderate a class squad", err)
	default:
		httpx.WriteJSON(w, http.StatusOK, map[string]bool{"ok": true})
	}
}

// caseOf is the case about a message that still matters to it: the open one, else the latest that was escalated.
func caseOf(ctx context.Context, tx pgx.Tx, message int64) (openCase, bool, error) {
	c := openCase{message: &message}
	err := tx.QueryRow(ctx, `SELECT id, escalated_at IS NOT NULL, decided_at IS NOT NULL FROM study_squad_cases
		WHERE message_id = $1 AND (decided_at IS NULL OR escalated_at IS NOT NULL)
		ORDER BY decided_at IS NOT NULL, id DESC LIMIT 1 FOR UPDATE`, message).Scan(&c.id, &c.escalated, &c.decided)
	if errors.Is(err, pgx.ErrNoRows) {
		return openCase{}, false, nil
	}
	if err != nil {
		return openCase{}, false, fmt.Errorf("find the message's case: %w", err)
	}
	return c, true, nil
}

// moderated is what staff does to one message outside the queue: take it out, put it back or escalate it. A case
// that waits on the message is decided by it.
func (s *store) moderated(ctx context.Context, sq squadRef, staff, message int64, decision, note string) error {
	return pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		if err := lockSquad(ctx, tx, sq.id); err != nil {
			return err
		}
		var state string
		err := tx.QueryRow(ctx, `SELECT `+stateOf+` FROM study_squad_messages g WHERE g.squad_id = $1 AND g.id = $2 FOR UPDATE`, sq.id, message).Scan(&state)
		if errors.Is(err, pgx.ErrNoRows) {
			return errNotFound
		}
		if err != nil {
			return fmt.Errorf("find the message: %w", err)
		}
		c, found, err := caseOf(ctx, tx, message)
		if err != nil {
			return err
		}
		if found || decision == escalate {
			if c.leads, err = isLead(ctx, tx, staff, sq.class); err != nil {
				return err
			}
		}
		if found && c.decided {
			// The leads decided this message: only they change it again.
			if !c.leads {
				return conflict("Your school's headteacher or deputy decided about this message.")
			}
			found = false
		}
		if found {
			return settle(ctx, tx, sq, staff, c, decision, note)
		}
		switch {
		case decision == escalate:
			c.message = &message
			if c.id, err = squadchat.OpenCase(ctx, tx, sq.id, &message, squadchat.CaseStaff); err != nil {
				return err
			}
			return settle(ctx, tx, sq, staff, c, decision, note)
		case decision == remove && state == "removed", decision == keep && state == "shown":
			return nil
		}
		if err := show(ctx, tx, message, staff, decision, note); err != nil {
			return err
		}
		e, action := event{kind: "message_removed", reason: note}, "Removed a study squad message"
		if decision == keep {
			e.kind, action = "message_restored", "Restored a study squad message"
		}
		if err := e.write(ctx, tx, sq.id, staff); err != nil {
			return err
		}
		return record(ctx, tx, sq, staff, action, fmt.Sprintf("%s · message %d", sq.title, message))
	})
}

func (h *Handler) removeMessage(w http.ResponseWriter, r *http.Request) {
	h.moderateMessage(w, r, remove)
}

func (h *Handler) restoreMessage(w http.ResponseWriter, r *http.Request) {
	h.moderateMessage(w, r, keep)
}

func (h *Handler) escalateMessage(w http.ResponseWriter, r *http.Request) {
	h.moderateMessage(w, r, escalate)
}

func (h *Handler) moderateMessage(w http.ResponseWriter, r *http.Request, decision string) {
	sq, ok := h.squad(w, r)
	if !ok {
		return
	}
	message, ok := pathID(r, "message")
	if !ok {
		notFound(w)
		return
	}
	var in struct {
		Reason string `json:"reason"`
		Note   string `json:"note"`
	}
	if decision != keep {
		if err := httpx.DecodeJSON(r, &in); err != nil {
			httpx.WriteError(w, http.StatusBadRequest, "invalid", "Explain your decision in the private note.")
			return
		}
	}
	note, err := noteGiven(in.Reason+in.Note, decision != keep)
	if err == nil {
		err = h.store.moderated(r.Context(), sq, callerOf(r), message, decision, note)
	}
	h.done(w, err)
}
