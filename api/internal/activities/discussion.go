package activities

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
	"github.com/O-Mario88/maple-online-School/api/internal/safety"
	"github.com/O-Mario88/maple-online-School/api/internal/squadchat"
)

// A study squad discusses an activity on the Discussion tab of the learner's activity page (Edwin's design of 24
// December 2026). The discussion is the squad's own messages that name the activity (migration 00379), so the
// people who look after the squad read and moderate it with the squad tools they already have.
//
// Who reads and writes follows the teacher's collaboration policy and the learner's own progress, checked on every
// request: "Restricted individual assessments should only permit discussion after the authorised release point."

// The collaboration policies a teacher may set on an activity.
const (
	// DiscussAfterHandIn is work assessed alone: its squads discuss it only once the learner has handed it in.
	DiscussAfterHandIn = "after_hand_in"
	// DiscussOpen lets a squad talk while it works on the first answer. A second part is still answered alone.
	DiscussOpen = "open"
	// DiscussClosed is an activity with no discussion.
	DiscussClosed = "closed"
)

// Why a learner is not sent a discussion, in the words the page shows.
const (
	discussionAfterSubmission = "Discussion opens after submission"
	discussionNone            = "Your teacher has not opened a discussion for this activity."
	discussionAlone           = "This task is done on your own, so it has no discussion."
)

// discussionShown is how many of a discussion's latest messages a page is sent.
const discussionShown = 300

// staffSenderKey marks a message the class's teacher wrote; a member's carries their key in the squad.
const staffSenderKey = "staff"

// turnedDown is a request the discussion turns down for a reason the person is told, under a code the app can read.
type turnedDown struct {
	status    int
	code, msg string
}

func (r turnedDown) Error() string { return r.msg }

// checkDiscussion cleans a collaboration policy. "" is a form that says nothing of it: a new activity is then
// discussed after hand-in, and an edit keeps what is stored.
func checkDiscussion(policy string) (string, error) {
	switch policy {
	case "", DiscussAfterHandIn, DiscussOpen, DiscussClosed:
		return policy, nil
	}
	return "", bad("Choose when squads may discuss this activity: after it is handed in, while they work, or not at all.")
}

// progress is how far a learner is with an activity's work.
type progress struct {
	secondPart bool // the activity has a second part
	partOneIn  bool // the first answer is handed in
	allIn      bool // everything the activity asks is handed in
	squadFirst bool // the squad may talk the second part over before it is answered
}

func progressOf(a Activity, work *dbgen.ActivityAttempt) progress {
	p := progress{secondPart: a.HasSecondPart}
	if work == nil {
		return p
	}
	p.partOneIn = work.Submissions >= 1
	p.squadFirst = a.SecondPart != nil && a.SecondPart.Detail != nil && a.SecondPart.Detail.SquadBefore
	p.allIn = p.partOneIn && (!a.HasSecondPart || work.SecondSubmittedAt.Valid)
	return p
}

// access is what a learner may do in a discussion: closed says why they are sent none of it, and afterHandIn that
// they have handed everything in, so they read what was written for those who have and write for them.
type access struct {
	closed      string
	afterHandIn bool
}

func discussionAccess(policy string, followUp bool, p progress) access {
	switch {
	case followUp:
		// A follow-up task is the independent check of what the learner can do alone.
		return access{closed: discussionAlone}
	case policy == DiscussClosed:
		return access{closed: discussionNone}
	case p.allIn:
		return access{afterHandIn: true}
	case p.partOneIn && p.squadFirst, policy == DiscussOpen && !p.partOneIn:
		return access{}
	}
	// Work assessed alone that is still to hand in, or a second part being answered.
	return access{closed: discussionAfterSubmission}
}

const (
	// DiscussionPosts is how many messages one person may write in a squad's discussions in DiscussionWindow: far
	// more than a learner talking through their working needs, too few to flood a thread other children read.
	DiscussionPosts  = 20
	DiscussionWindow = time.Minute
)

// DiscussionMember is someone in the squad today, as the squad names and pictures them. No account id is sent.
type DiscussionMember struct {
	Name  string `json:"name"`
	Photo string `json:"photo"`
}

// DiscussionMessage is one message. Teacher marks the class's teacher, Mine the reader's own; Replies are the
// messages written under it, oldest first (a reply has none of its own).
type DiscussionMessage struct {
	ID      int64               `json:"id"`
	Author  string              `json:"author"`
	Photo   string              `json:"photo"`
	Teacher bool                `json:"teacher"`
	Mine    bool                `json:"mine"`
	Sent    time.Time           `json:"sent_at"`
	Text    string              `json:"text"`
	Replies []DiscussionMessage `json:"replies"`
}

// Discussion is a learner's read of their squad's discussion of an activity. Closed says why none of it is sent
// ("" when it is open to them); WriteClosed why they may read but not write.
type Discussion struct {
	Squad       PageSquad           `json:"squad"`
	Closed      string              `json:"closed"`
	WriteClosed string              `json:"write_closed"`
	Pinned      *DiscussionMessage  `json:"pinned"`
	Messages    []DiscussionMessage `json:"messages"`
	Members     []DiscussionMember  `json:"members"`
}

// MessageInput is a message a learner writes; ReplyTo names the message it answers.
type MessageInput struct {
	Text    string `json:"text"`
	ReplyTo *int64 `json:"reply_to"`
}

// StaffMessageInput is a message the class's teacher writes. Pin puts it at the top of the discussion.
// WhileWorking writes to learners still working on an activity that is discussed while it is worked on; without it
// the message is for learners who have handed in. A reply is read by whoever reads the message it answers.
type StaffMessageInput struct {
	Text         string `json:"text"`
	ReplyTo      *int64 `json:"reply_to"`
	Pin          bool   `json:"pin"`
	WhileWorking bool   `json:"while_working"`
}

// flatMessage is a message as it is stored: parent is the message that began its thread, 0 for one that began one.
type flatMessage struct {
	DiscussionMessage
	parent int64
}

// threads puts each reply under the message that began its thread. A reply whose thread is not among them (taken
// out, or not for this reader) is left out.
func threads(flat []flatMessage) []DiscussionMessage {
	roots := []DiscussionMessage{}
	at := map[int64]int{}
	for _, m := range flat {
		if m.parent == 0 {
			at[m.ID] = len(roots)
			roots = append(roots, m.DiscussionMessage)
		}
	}
	for _, m := range flat {
		if i, ok := at[m.parent]; ok && m.parent != 0 {
			roots[i].Replies = append(roots[i].Replies, m.DiscussionMessage)
		}
	}
	return roots
}

// talk is a learner's squad in the class they read the activity through, and what they may do in its discussion
// as things stand on this request.
type talk struct {
	squad  dbgen.ActivityClassSquadRow
	access access
}

func (s *store) talk(ctx context.Context, q *dbgen.Queries, p Place, id int64) (talk, error) {
	if p.Class == 0 {
		return talk{}, errNotFound
	}
	squad, err := q.ActivityClassSquad(ctx, dbgen.ActivityClassSquadParams{Class: pgtype.Int8{Int64: p.Class, Valid: true}, Learner: p.Learner, Activity: id})
	if errors.Is(err, pgx.ErrNoRows) {
		return talk{}, errNotFound
	}
	if err != nil {
		return talk{}, fmt.Errorf("class squad: %w", err)
	}
	a, err := loadActivity(ctx, q, id)
	if err != nil {
		return talk{}, err
	}
	var work *dbgen.ActivityAttempt
	row, err := q.LearnerAttempt(ctx, dbgen.LearnerAttemptParams{ActivityID: id, LearnerID: p.Learner})
	switch {
	case errors.Is(err, pgx.ErrNoRows):
	case err != nil:
		return talk{}, fmt.Errorf("learner attempt: %w", err)
	default:
		work = &row
	}
	return talk{squad: squad, access: discussionAccess(a.Discussion, a.FollowUpOnly, progressOf(a, work))}, nil
}

// discussion is the learner's read of their squad's discussion of an activity they may open.
func (s *store) discussion(ctx context.Context, p Place, id int64) (Discussion, error) {
	q := dbgen.New(s.pool)
	if err := mayOpen(ctx, q, p, id, workKinds...); err != nil {
		return Discussion{}, err
	}
	t, err := s.talk(ctx, q, p, id)
	if err != nil {
		return Discussion{}, err
	}
	out := Discussion{
		Squad:  PageSquad{Slug: t.squad.Slug, Name: t.squad.Name, Members: t.squad.Members, Faces: []string{}, DiscussionClosed: t.access.closed},
		Closed: t.access.closed, Messages: []DiscussionMessage{}, Members: []DiscussionMember{},
	}
	if t.access.closed != "" {
		return out, nil
	}
	if out.WriteClosed, err = squadchat.WhyClosed(ctx, s.pool, t.squad.ID, p.Learner, s.squadChat); err != nil {
		return Discussion{}, err
	}
	members, err := q.DiscussionMembers(ctx, t.squad.ID)
	if err != nil {
		return Discussion{}, fmt.Errorf("discussion members: %w", err)
	}
	for _, m := range members {
		out.Members = append(out.Members, DiscussionMember{Name: m.Name, Photo: m.Photo})
	}
	flat, pinned, err := s.messages(ctx, q, t.squad.ID, id, p.Learner, t.access.afterHandIn, 0)
	if err != nil {
		return Discussion{}, err
	}
	out.Pinned, out.Messages = pinned, threads(flat)
	return out, nil
}

// messages reads a discussion as one reader is sent it: the messages of its threads, and the message pinned last
// among those the reader may read. A pinned message is not also in a thread. one reads only that message.
func (s *store) messages(ctx context.Context, q *dbgen.Queries, squad, activity, reader int64, handedIn bool, one int64) ([]flatMessage, *DiscussionMessage, error) {
	rows, err := q.DiscussionMessages(ctx, dbgen.DiscussionMessagesParams{Squad: squad, Activity: pgtype.Int8{Int64: activity, Valid: true},
		HandedIn: handedIn, One: one, Shown: discussionShown})
	if err != nil {
		return nil, nil, fmt.Errorf("discussion messages: %w", err)
	}
	photos, err := s.staffPhotos(ctx, q, rows)
	if err != nil {
		return nil, nil, err
	}
	flat := make([]flatMessage, 0, len(rows))
	var pinned *DiscussionMessage
	var pinnedAt time.Time
	for _, r := range rows {
		m := DiscussionMessage{ID: r.ID, Author: r.Author, Photo: r.Face, Teacher: r.FromStaff, Mine: r.SenderID == reader && reader != 0,
			Sent: r.CreatedAt.Time, Text: r.Body, Replies: []DiscussionMessage{}}
		if r.FromStaff {
			m.Photo = photos[r.SenderID]
			if m.Photo == "" && r.Picture != "" {
				m.Photo = picturePrefix + r.Picture
			}
		}
		if !r.PinnedAt.Valid {
			flat = append(flat, flatMessage{DiscussionMessage: m, parent: r.ParentID})
			continue
		}
		if pinned == nil || r.PinnedAt.Time.After(pinnedAt) {
			kept := m
			pinned, pinnedAt = &kept, r.PinnedAt.Time
		}
	}
	return flat, pinned, nil
}

// staffPhotos links the teachers who wrote among rows to the photo each uploaded, where the service signs them.
func (s *store) staffPhotos(ctx context.Context, q *dbgen.Queries, rows []dbgen.DiscussionMessagesRow) (map[int64]string, error) {
	if s.photos == nil {
		return map[int64]string{}, nil
	}
	seen := map[int64]bool{}
	var ids []int64
	for _, r := range rows {
		if r.FromStaff && r.SenderID != 0 && !seen[r.SenderID] {
			seen[r.SenderID] = true
			ids = append(ids, r.SenderID)
		}
	}
	if len(ids) == 0 {
		return map[int64]string{}, nil
	}
	links, err := s.photos(ctx, q, ids)
	if err != nil {
		return nil, fmt.Errorf("discussion photos: %w", err)
	}
	return links, nil
}

// thread finds where a reply goes: under the message that began the thread of the message it answers. A reply to
// a pinned message begins a thread of its own, since the whole discussion answers the pin. mayRead says whether
// the writer may read a message written for learners who have handed in.
func thread(ctx context.Context, q *dbgen.Queries, squad, activity int64, replyTo *int64, mayRead bool) (pgtype.Int8, *dbgen.DiscussionMessageRow, error) {
	if replyTo == nil {
		return pgtype.Int8{}, nil, nil
	}
	find := func(id int64) (dbgen.DiscussionMessageRow, error) {
		m, err := q.DiscussionMessage(ctx, dbgen.DiscussionMessageParams{ID: id, Squad: squad, Activity: pgtype.Int8{Int64: activity, Valid: true}})
		if errors.Is(err, pgx.ErrNoRows) || (err == nil && m.AfterHandIn && !mayRead) {
			return m, errNotFound
		}
		if err != nil {
			return m, fmt.Errorf("discussion message: %w", err)
		}
		return m, nil
	}
	target, err := find(*replyTo)
	if err != nil {
		return pgtype.Int8{}, nil, err
	}
	if target.Pinned {
		return pgtype.Int8{}, &target, nil
	}
	if target.ParentID == 0 {
		return pgtype.Int8{Int64: target.ID, Valid: true}, &target, nil
	}
	// The thread it sits in must still be there for the writer, or the reply would be written where nobody reads.
	if _, err := find(target.ParentID); err != nil {
		return pgtype.Int8{}, nil, err
	}
	return pgtype.Int8{Int64: target.ParentID, Valid: true}, &target, nil
}

// held cleans a message and holds it to the safety rule: squads are for children, so the server checks every
// message itself, whatever the app checked.
func held(raw string) (string, error) {
	text := strings.TrimSpace(raw)
	if reason := safety.Check(text); reason != "" {
		return "", turnedDown{status: 400, code: "held_back", msg: reason}
	}
	return text, nil
}

// say writes a learner's message in their squad's discussion of an activity.
func (s *store) say(ctx context.Context, p Place, id int64, in MessageInput) (DiscussionMessage, error) {
	q := dbgen.New(s.pool)
	if err := mayOpen(ctx, q, p, id, workKinds...); err != nil {
		return DiscussionMessage{}, err
	}
	t, err := s.talk(ctx, q, p, id)
	if err != nil {
		return DiscussionMessage{}, err
	}
	if t.access.closed != "" {
		return DiscussionMessage{}, turnedDown{status: 403, code: "discussion_closed", msg: t.access.closed}
	}
	why, err := squadchat.WhyClosed(ctx, s.pool, t.squad.ID, p.Learner, s.squadChat)
	if err != nil {
		return DiscussionMessage{}, err
	}
	if why != "" {
		return DiscussionMessage{}, turnedDown{status: 403, code: "chat_closed", msg: why}
	}
	text, err := held(in.Text)
	if err != nil {
		return DiscussionMessage{}, err
	}
	parent, _, err := thread(ctx, q, t.squad.ID, id, in.ReplyTo, t.access.afterHandIn)
	if err != nil {
		return DiscussionMessage{}, err
	}
	key, err := q.MemberKeyInSquad(ctx, dbgen.MemberKeyInSquadParams{Squad: t.squad.ID, Learner: p.Learner})
	if errors.Is(err, pgx.ErrNoRows) {
		return DiscussionMessage{}, errNotFound
	}
	if err != nil {
		return DiscussionMessage{}, fmt.Errorf("member key: %w", err)
	}
	added, err := q.AddDiscussionMessage(ctx, dbgen.AddDiscussionMessageParams{Squad: t.squad.ID, Sender: pgtype.Int8{Int64: p.Learner, Valid: true},
		SenderKey: key, Body: text, Activity: pgtype.Int8{Int64: id, Valid: true}, ParentID: parent, AfterHandIn: t.access.afterHandIn})
	if err != nil {
		return DiscussionMessage{}, fmt.Errorf("add discussion message: %w", err)
	}
	return s.written(ctx, q, t.squad.ID, id, p.Learner, added)
}

// written reads back a message its writer has just stored.
func (s *store) written(ctx context.Context, q *dbgen.Queries, squad, activity, writer, id int64) (DiscussionMessage, error) {
	flat, pinned, err := s.messages(ctx, q, squad, activity, writer, true, id)
	switch {
	case err != nil:
		return DiscussionMessage{}, err
	case pinned != nil:
		return *pinned, nil
	case len(flat) == 1:
		return flat[0].DiscussionMessage, nil
	}
	return DiscussionMessage{}, fmt.Errorf("discussion message %d was not stored", id)
}

// teacherSays writes the class teacher's message in one of their squads' discussion of an activity. Only the
// teacher of the squad's class writes here, and only where that class reads the activity and it has a discussion.
func (s *store) teacherSays(ctx context.Context, user identity.User, activity, squad int64, in StaffMessageInput) (DiscussionMessage, error) {
	q := dbgen.New(s.pool)
	found, err := q.TeachersDiscussionSquad(ctx, dbgen.TeachersDiscussionSquadParams{Activity: activity, Squad: squad, Teacher: user.ID, Kinds: workKinds})
	if errors.Is(err, pgx.ErrNoRows) {
		return DiscussionMessage{}, errNotFound
	}
	if err != nil {
		return DiscussionMessage{}, fmt.Errorf("teacher's discussion squad: %w", err)
	}
	text, err := held(in.Text)
	if err != nil {
		return DiscussionMessage{}, err
	}
	if in.Pin && in.ReplyTo != nil {
		return DiscussionMessage{}, bad("A reply cannot be pinned. Pin a message of its own.")
	}
	if in.WhileWorking && found.Discussion != DiscussOpen {
		return DiscussionMessage{}, bad("This activity is discussed only after it is handed in, so no learner still working would read this.")
	}
	parent, target, err := thread(ctx, q, squad, activity, in.ReplyTo, true)
	if err != nil {
		return DiscussionMessage{}, err
	}
	afterHandIn := !in.WhileWorking
	if target != nil {
		afterHandIn = target.AfterHandIn
	}
	var added int64
	err = pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		qtx := q.WithTx(tx)
		if in.Pin {
			if err := qtx.UnpinDiscussion(ctx, dbgen.UnpinDiscussionParams{Squad: squad, Activity: pgtype.Int8{Int64: activity, Valid: true},
				AfterHandIn: afterHandIn}); err != nil {
				return fmt.Errorf("unpin: %w", err)
			}
		}
		added, err = qtx.AddDiscussionMessage(ctx, dbgen.AddDiscussionMessageParams{Squad: squad, Sender: pgtype.Int8{Int64: user.ID, Valid: true},
			SenderKey: staffSenderKey, Body: text, Activity: pgtype.Int8{Int64: activity, Valid: true}, ParentID: parent, FromStaff: true,
			AfterHandIn: afterHandIn, Pin: in.Pin})
		if err != nil {
			return fmt.Errorf("add discussion message: %w", err)
		}
		return nil
	})
	if err != nil {
		return DiscussionMessage{}, err
	}
	return s.written(ctx, q, squad, activity, user.ID, added)
}
