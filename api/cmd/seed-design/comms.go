package main

// Communications › Messages (commandCenter.comms): the sample's conversations as Maple's inbox keeps them, each with
// when it last moved in Kampala time (the design writes "10:24 AM" for the sample's day, "Yesterday" and "Oct 24"
// before it; conversations on the same earlier day keep the sample's order a minute apart), who started it, the people
// in it with their photos, its messages with the file attached and who reacted in the order the sample lists them,
// the files and links shared in it; and the tiles and tabs from before the records, brought forward (page "comms")
// with the moment they were counted. Only the sample's conversations are put back, so ones admins started stay.

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"path"
	"regexp"
	"strconv"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/O-Mario88/maple-online-School/api/internal/command"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

const (
	commsPhotos = "comms/"
	// earlierHour is when a conversation on an earlier day last moved; the design shows only the day.
	earlierHour = 18
	clockLayout = "03:04 PM"
	shortDay    = "Jan 2"
	longDay     = "Jan 2, 2006"
)

// sampleLinks are the links the design's Links tab shows for the conversation open first.
var sampleLinks = []string{"maple.school/live/p5-maths-review", "maple.school/library/fractions-pack"}

var (
	commsZone        = time.FixedZone("EAT", 3*60*60)
	createdNote      = regexp.MustCompile(`^Created (.+) by (.+)$`)
	commsFirstNumber = regexp.MustCompile(`[\d,]+`)
	commsTiles       = map[string]string{"Total Messages": "messages", "Active Conversations": "conversations", "Announcements Sent": "announcements",
		"Broadcast Messages": "broadcasts", "Pending Responses": "pending"}
	// captionFigures are the figures a tile's caption gives: the reach of announcements and broadcasts' open rate.
	captionFigures = map[string]string{"announcements": "reach", "broadcasts": "open_rate"}
	commsTabNames  = map[string]string{"All Messages": "all", "Unread": "unread", "Mentions": "mentions", "Announcements": "announcements", "Broadcasts": "broadcasts"}
)

type exportedComms struct {
	Now          string `json:"NOW"`
	MessageStats []struct {
		Label, Value, Delta, Caption string
		Down                         bool `json:"down"`
	} `json:"messageStats"`
	ThreadTabs []struct {
		Label string
		Base  *int64 `json:"base"`
	} `json:"threadTabs"`
	Threads []exportedThread `json:"threads"`
}

type exportedMessage struct {
	By, Time, Text string
	Reactions      json.RawMessage `json:"reactions"`
	File           *struct{ Name, Size string }
}

type exportedThread struct {
	ID, Name, Kind, Sub, Icon, Tone, Preview, Time, Created string
	Avatar                                                  *assetRef `json:"avatar"`
	Verified, Archived                                      bool
	Unread, Mentions                                        int32
	Messages                                                []exportedMessage `json:"messages"`
	Participants                                            []struct {
		Name, Role string
		Avatar     *assetRef `json:"avatar"`
		Online     bool
	} `json:"participants"`
	Files []struct{ Name, Meta, Kind string } `json:"files"`
}

type commsReactionSeed struct {
	emoji string
	who   []string
}

type commsMessageSeed struct {
	at                 time.Time
	by, body           string
	fileName, fileSize string
	reactions          []commsReactionSeed
}

type commsPersonSeed struct {
	name, role, photoKey string
	online               bool
}

type commsFileSeed struct {
	name, size, kind string
	on               time.Time
}

type commsThreadSeed struct {
	ref, name, kind, sub, icon, tone, photoKey, preview, createdBy string
	verified, archived                                             bool
	unread, mentions                                               int32
	createdAt                                                      *time.Time
	lastAt                                                         time.Time
	participants                                                   []commsPersonSeed
	messages                                                       []commsMessageSeed
	files                                                          []commsFileSeed
	links                                                          []string
}

// commsSeed is the inbox as it is stored.
type commsSeed struct {
	now     time.Time
	threads []commsThreadSeed
	photos  map[string]string
	figures map[string]int64
	changes map[string]int64
}

func commsFromExport(pages pagesExport) (commsSeed, error) {
	var center struct {
		Comms exportedComms `json:"comms"`
	}
	if err := json.Unmarshal(pages.Pages["commandCenter"], &center); err != nil {
		return commsSeed{}, fmt.Errorf("read the sample command centre: %w", err)
	}
	e := center.Comms
	now, err := time.Parse(time.RFC3339, e.Now)
	if err != nil {
		return commsSeed{}, fmt.Errorf("the sample's moment: %w", err)
	}
	if len(e.Threads) == 0 {
		return commsSeed{}, errors.New("the sample has no conversations")
	}
	c := commsSeed{now: now, photos: map[string]string{}, figures: map[string]int64{}, changes: map[string]int64{}}
	for i, t := range e.Threads {
		th, err := c.thread(t, i+1)
		if err != nil {
			return commsSeed{}, fmt.Errorf("conversation %s: %w", t.ID, err)
		}
		c.threads = append(c.threads, th)
	}
	c.threads[0].links = sampleLinks
	return c, c.readFigures(e)
}

func (c *commsSeed) photoKey(a *assetRef) string {
	if a == nil || a.Path == "" {
		return ""
	}
	key := commsPhotos + strings.ToLower(path.Base(a.Path))
	c.photos[key] = a.Path
	return key
}

// clock reads the design's "09:12 AM" as that time on the sample's day in Kampala.
func (c *commsSeed) clock(label string) (time.Time, bool) {
	t, err := time.ParseInLocation(clockLayout, label, commsZone)
	if err != nil {
		return time.Time{}, false
	}
	today := c.now.In(commsZone)
	return time.Date(today.Year(), today.Month(), today.Day(), t.Hour(), t.Minute(), 0, 0, commsZone), true
}

// at reads when a conversation last moved: a clock on the sample's day, "Yesterday", or a day before it. A day
// without a clock is that day at six in the evening, less a minute for each conversation above it.
func (c *commsSeed) at(label string, position int) (time.Time, error) {
	if at, ok := c.clock(label); ok {
		return at, nil
	}
	today := c.now.In(commsZone)
	on := today.AddDate(0, 0, -1)
	if label != "Yesterday" {
		d, err := time.ParseInLocation(shortDay, label, commsZone)
		if err != nil {
			return time.Time{}, fmt.Errorf("read %q as a time: %w", label, err)
		}
		on = time.Date(today.Year(), d.Month(), d.Day(), 0, 0, 0, 0, commsZone)
		if on.After(today) {
			on = on.AddDate(-1, 0, 0)
		}
	}
	return time.Date(on.Year(), on.Month(), on.Day(), earlierHour, 0, 0, 0, commsZone).Add(-time.Duration(position) * time.Minute), nil
}

func (c *commsSeed) thread(t exportedThread, position int) (commsThreadSeed, error) {
	last, err := c.at(t.Time, position)
	if err != nil {
		return commsThreadSeed{}, err
	}
	th := commsThreadSeed{ref: t.ID, name: t.Name, kind: t.Kind, sub: t.Sub, icon: t.Icon, tone: t.Tone, photoKey: c.photoKey(t.Avatar),
		preview: t.Preview, verified: t.Verified, archived: t.Archived, unread: t.Unread, mentions: t.Mentions, lastAt: last}
	if m := createdNote.FindStringSubmatch(t.Created); m != nil {
		on, err := time.ParseInLocation(longDay, m[1], commsZone)
		if err != nil {
			return commsThreadSeed{}, fmt.Errorf("when it was created: %w", err)
		}
		th.createdAt, th.createdBy = &on, m[2]
	}
	for _, p := range t.Participants {
		th.participants = append(th.participants, commsPersonSeed{name: strings.TrimSuffix(p.Name, " (You)"), role: p.Role, photoKey: c.photoKey(p.Avatar), online: p.Online})
	}
	for _, m := range t.Messages {
		msg, err := c.message(m, last)
		if err != nil {
			return commsThreadSeed{}, err
		}
		th.messages = append(th.messages, msg)
	}
	for _, f := range t.Files {
		size, day, _ := strings.Cut(f.Meta, " · ")
		on, err := time.Parse(longDay, day)
		if err != nil {
			return commsThreadSeed{}, fmt.Errorf("file %s's day: %w", f.Name, err)
		}
		th.files = append(th.files, commsFileSeed{name: f.Name, size: size, kind: f.Kind, on: on})
	}
	return th, nil
}

// message reads one sample message; one written on a day without a clock is placed when the conversation moved.
func (c *commsSeed) message(m exportedMessage, last time.Time) (commsMessageSeed, error) {
	at, ok := c.clock(m.Time)
	if !ok {
		at = last
	}
	reactions, err := orderedReactions(m.Reactions)
	if err != nil {
		return commsMessageSeed{}, fmt.Errorf("%s's reactions: %w", m.By, err)
	}
	msg := commsMessageSeed{at: at, by: m.By, body: m.Text, reactions: reactions}
	if m.File != nil {
		msg.fileName, msg.fileSize = m.File.Name, m.File.Size
	}
	return msg, nil
}

// orderedReactions reads a message's reactions in the order the sample lists them.
func orderedReactions(raw json.RawMessage) ([]commsReactionSeed, error) {
	out := []commsReactionSeed{}
	if len(raw) == 0 {
		return out, nil
	}
	dec := json.NewDecoder(bytes.NewReader(raw))
	if _, err := dec.Token(); err != nil {
		return nil, err
	}
	for dec.More() {
		key, err := dec.Token()
		if err != nil {
			return nil, err
		}
		var who []string
		if err := dec.Decode(&who); err != nil {
			return nil, err
		}
		out = append(out, commsReactionSeed{emoji: fmt.Sprint(key), who: who})
	}
	return out, nil
}

// readFigures takes the tiles' values and changes, the reach and open rate their captions give, and the tabs' counts.
func (c *commsSeed) readFigures(e exportedComms) error {
	for _, k := range e.MessageStats {
		measure, ok := commsTiles[k.Label]
		if !ok {
			continue
		}
		value, err := wholeOf(k.Value)
		if err != nil {
			return fmt.Errorf("tile %s: %w", k.Label, err)
		}
		c.figures[measure] = value
		change, err := strconv.ParseInt(strings.TrimSuffix(k.Delta, "%"), 10, 64)
		if err != nil {
			return fmt.Errorf("tile %s's change: %w", k.Label, err)
		}
		if k.Down {
			change = -change
		}
		c.changes[measure] = change
		if figure, ok := captionFigures[measure]; ok {
			n, err := wholeOf(commsFirstNumber.FindString(k.Caption))
			if err != nil {
				return fmt.Errorf("tile %s's caption: %w", k.Label, err)
			}
			c.figures[figure] = n
		}
	}
	for _, t := range e.ThreadTabs {
		if m, ok := commsTabNames[t.Label]; ok && t.Base != nil {
			c.figures["tab:"+m] = *t.Base
		}
	}
	return nil
}

func wholeOf(text string) (int64, error) {
	return strconv.ParseInt(strings.ReplaceAll(strings.TrimSpace(text), ",", ""), 10, 64)
}

// forward is what the records don't count of the sample's figures, its changes and when they were counted.
func (c commsSeed) forward(records command.CommsPage) map[string]int64 {
	out := map[string]int64{command.CommsCountedAt: c.now.Unix()}
	for _, m := range command.CommsFigures {
		out[m] = max(c.figures[m]-records.Figures[m], 0)
		out["change:"+m] = c.changes[m]
	}
	for _, m := range command.CommsTabs {
		out["tab:"+m] = max(c.figures["tab:"+m]-records.Tabs[m], 0)
	}
	return out
}

func seedComms(ctx context.Context, pool *pgxpool.Pool, pages pagesExport, appRoot string) (int, error) {
	c, err := commsFromExport(pages)
	if err != nil {
		return 0, err
	}
	err = pgx.BeginFunc(ctx, pool, func(tx pgx.Tx) error {
		if err := storeSiteAssets(ctx, tx, appRoot, c.photos); err != nil {
			return err
		}
		for _, t := range c.threads {
			if err := storeThread(ctx, tx, t); err != nil {
				return fmt.Errorf("conversation %s: %w", t.ref, err)
			}
		}
		return bringCommsForward(ctx, tx, c)
	})
	return len(c.threads), err
}

// storeThread puts a sample conversation back as the design shows it, replacing what was kept of it.
func storeThread(ctx context.Context, tx pgx.Tx, t commsThreadSeed) error {
	if _, err := tx.Exec(ctx, `DELETE FROM command_comms_threads WHERE ref = $1`, t.ref); err != nil {
		return fmt.Errorf("clear it: %w", err)
	}
	var id int64
	if err := tx.QueryRow(ctx, `INSERT INTO command_comms_threads (ref, name, kind, sub, icon, tone, photo_key, verified, created_at, created_by,
			archived, unread, mentions, preview, last_at) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15) RETURNING id`,
		t.ref, t.name, t.kind, t.sub, t.icon, t.tone, t.photoKey, t.verified, t.createdAt, t.createdBy, t.archived, t.unread, t.mentions,
		t.preview, t.lastAt).Scan(&id); err != nil {
		return err
	}
	for i, p := range t.participants {
		if _, err := tx.Exec(ctx, `INSERT INTO command_comms_participants (thread_id, position, name, role, photo_key, online) VALUES ($1, $2, $3, $4, $5, $6)`,
			id, i+1, p.name, p.role, p.photoKey, p.online); err != nil {
			return fmt.Errorf("participant %s: %w", p.name, err)
		}
	}
	for _, m := range t.messages {
		if err := storeMessage(ctx, tx, id, m); err != nil {
			return err
		}
	}
	for i, f := range t.files {
		if _, err := tx.Exec(ctx, `INSERT INTO command_comms_files (thread_id, position, name, size, kind, shared_on) VALUES ($1, $2, $3, $4, $5, $6)`,
			id, i+1, f.name, f.size, f.kind, f.on); err != nil {
			return fmt.Errorf("file %s: %w", f.name, err)
		}
	}
	for i, l := range t.links {
		if _, err := tx.Exec(ctx, `INSERT INTO command_comms_links (thread_id, position, url) VALUES ($1, $2, $3)`, id, i+1, l); err != nil {
			return fmt.Errorf("link %s: %w", l, err)
		}
	}
	return nil
}

func storeMessage(ctx context.Context, tx pgx.Tx, thread int64, m commsMessageSeed) error {
	var id int64
	if err := tx.QueryRow(ctx, `INSERT INTO command_comms_messages (thread_id, at, by_name, body, mentions, file_name, file_size)
			VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id`, thread, m.at, m.by, m.body, command.CommsMentions(m.body), m.fileName, m.fileSize).Scan(&id); err != nil {
		return fmt.Errorf("%s's message: %w", m.by, err)
	}
	for _, r := range m.reactions {
		for _, who := range r.who {
			if _, err := tx.Exec(ctx, `INSERT INTO command_comms_reactions (message_id, emoji, who) VALUES ($1, $2, $3)`, id, r.emoji, who); err != nil {
				return fmt.Errorf("%s's reaction: %w", m.by, err)
			}
		}
	}
	return nil
}

func bringCommsForward(ctx context.Context, tx pgx.Tx, c commsSeed) error {
	if _, err := tx.Exec(ctx, `DELETE FROM maple_brought_forward WHERE page = $1`, command.CommsForwardPage); err != nil {
		return fmt.Errorf("clear the inbox's figures brought forward: %w", err)
	}
	local := c.now.In(commsZone)
	first := time.Date(local.Year(), local.Month(), 1, 0, 0, 0, 0, commsZone)
	records, err := command.CommsOf(ctx, dbgen.New(tx), 0, c.now, first, first.AddDate(0, 1, 0))
	if err != nil {
		return err
	}
	for measure, amount := range c.forward(records) {
		if _, err := tx.Exec(ctx, `INSERT INTO maple_brought_forward (page, measure, period, amount) VALUES ($1, $2, 'all', $3)`,
			command.CommsForwardPage, measure, amount); err != nil {
			return fmt.Errorf("bring forward %s: %w", measure, err)
		}
	}
	return nil
}
