package command

// Maple Command › Communications › Messages: Maple's inbox of conversations with schools, teachers, parents and its
// own teams. The page reads every conversation with its people, messages, reactions, files, links, tasks and
// meetings; its tiles count the messages and moving conversations in the period asked for and the inbox's unread
// conversations, and add what was counted before the records (page "comms"), with the change since last month.

import (
	"context"
	"fmt"
	"net/http"
	"regexp"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

const (
	commsPath          = "/api/v1/command/communications/"
	commsThreadsPath   = commsPath + "threads/"
	CommsForwardPage   = "comms"
	CommsCountedAt     = "counted_at"
	maxCommsBody       = 4000
	maxCommsName       = 120
	maxCommsTask       = 500
	commsPreviewLength = 140
	meetingMinutes     = 45
	meetingHour        = 10
	newConversationFor = "New conversation"
)

// CommsFigures are the tiles' measures; CommsTabs the inbox tabs' counts.
var (
	CommsFigures = []string{"messages", "conversations", "announcements", "reach", "broadcasts", "open_rate", "pending"}
	CommsTabs    = []string{"all", "unread", "mentions", "announcements", "broadcasts"}
	mentionName  = regexp.MustCompile(`(?:^|[^\w@])@([A-Z][\w-]*)`)
	reactions    = map[string]bool{"👍": true, "❤️": true}
)

type CommsPerson struct {
	Name   string  `json:"name"`
	Role   string  `json:"role"`
	Photo  *string `json:"photo"`
	Online bool    `json:"online"`
}

type CommsFile struct {
	Name     string `json:"name"`
	Size     string `json:"size"`
	Kind     string `json:"kind"`
	SharedOn string `json:"shared_on"`
}

type CommsTask struct {
	Body string    `json:"body"`
	By   string    `json:"by"`
	At   time.Time `json:"at"`
}

type CommsMeeting struct {
	StartsAt time.Time `json:"starts_at"`
	Minutes  int32     `json:"minutes"`
	By       string    `json:"by"`
	At       time.Time `json:"at"`
}

type CommsReaction struct {
	Emoji string   `json:"emoji"`
	Who   []string `json:"who"`
}

type CommsAttachment struct {
	Name string `json:"name"`
	Size string `json:"size"`
}

type CommsMessage struct {
	ID        int64            `json:"id"`
	By        string           `json:"by"`
	At        time.Time        `json:"at"`
	Body      string           `json:"body"`
	Mentions  []string         `json:"mentions"`
	File      *CommsAttachment `json:"file"`
	Reactions []CommsReaction  `json:"reactions"`
}

type CommsThread struct {
	Ref          string         `json:"ref"`
	Name         string         `json:"name"`
	Kind         string         `json:"kind"`
	Sub          string         `json:"sub"`
	Icon         string         `json:"icon"`
	Tone         string         `json:"tone"`
	Photo        *string        `json:"photo"`
	Verified     bool           `json:"verified"`
	CreatedAt    *time.Time     `json:"created_at"`
	CreatedBy    string         `json:"created_by"`
	Archived     bool           `json:"archived"`
	Muted        bool           `json:"muted"`
	Unread       int32          `json:"unread"`
	Mentions     int32          `json:"mentions"`
	Preview      string         `json:"preview"`
	LastAt       time.Time      `json:"last_at"`
	Participants []CommsPerson  `json:"participants"`
	Files        []CommsFile    `json:"files"`
	Links        []string       `json:"links"`
	Tasks        []CommsTask    `json:"tasks"`
	Meetings     []CommsMeeting `json:"meetings"`
	Messages     []CommsMessage `json:"messages"`
}

type CommsPage struct {
	AsOf    time.Time        `json:"as_of"`
	Figures map[string]int64 `json:"figures"`
	Changes map[string]int64 `json:"changes"`
	Tabs    map[string]int64 `json:"tabs"`
	Threads []CommsThread    `json:"threads"`
}

func invalidComms(detail string) *refused {
	return &refused{http.StatusBadRequest, "invalid", detail}
}

// commsBody is a message as it is kept: trimmed, and from one to 4,000 letters.
func commsBody(text string) (string, *refused) {
	body := strings.TrimSpace(text)
	if body == "" || utf8.RuneCountInString(body) > maxCommsBody {
		return "", invalidComms("Write a message of up to 4,000 characters.")
	}
	return body, nil
}

// newConversation reads "Name: message"; without a name before a colon the conversation is a new one.
func newConversation(text string) (string, string, *refused) {
	text = strings.TrimSpace(text)
	name := newConversationFor
	if i := strings.Index(text, ":"); i > 0 && strings.TrimSpace(text[i+1:]) != "" {
		name, text = strings.TrimSpace(text[:i]), strings.TrimSpace(text[i+1:])
	}
	if utf8.RuneCountInString(name) > maxCommsName {
		return "", "", invalidComms("Name the conversation in up to 120 characters.")
	}
	body, no := commsBody(text)
	if no != nil {
		return "", "", no
	}
	return name, body, nil
}

// commsPreview is how the inbox shows the latest message: the writer's first name, then the message on one line.
func commsPreview(by, body string) string {
	first := by
	if f := strings.Fields(by); len(f) > 0 {
		first = f[0]
	}
	text := []rune(first + ": " + strings.Join(strings.Fields(body), " "))
	if len(text) > commsPreviewLength {
		return string(text[:commsPreviewLength-1]) + "…"
	}
	return string(text)
}

// CommsMentions are the names written after an @ that start with a capital, as the design's composer makes them.
func CommsMentions(body string) []string {
	out := []string{}
	for _, m := range mentionName.FindAllStringSubmatch(body, -1) {
		out = append(out, m[1])
	}
	return out
}

// nextMeeting is ten o'clock tomorrow in Kampala.
func nextMeeting(now time.Time) time.Time {
	d := now.In(eat)
	return time.Date(d.Year(), d.Month(), d.Day()+1, meetingHour, 0, 0, 0, eat)
}

func commsTask(text string) (string, *refused) {
	body := strings.TrimSpace(text)
	if body == "" || utf8.RuneCountInString(body) > maxCommsTask {
		return "", invalidComms("Write the task in up to 500 characters.")
	}
	return body, nil
}

func commsReaction(emoji string) bool { return reactions[emoji] }

func (h *Handler) commsDesk(w http.ResponseWriter, r *http.Request) {
	q := dbgen.New(h.pool)
	fwd, err := q.MapleBroughtForward(r.Context(), CommsForwardPage)
	if err != nil {
		fail(w, "messages", fmt.Errorf("brought forward: %w", err))
		return
	}
	f := forwardFrom(fwd)
	asOf, err := commsAsOf(r.Context(), q, f)
	if err != nil {
		fail(w, "messages", err)
		return
	}
	from, until, ok := securityRange(r.URL.Query().Get("from"), r.URL.Query().Get("to"), asOf.In(eat))
	if !ok {
		httpx.WriteError(w, http.StatusBadRequest, "bad_range", "Choose a range from one day to another, as 2026-10-01.")
		return
	}
	page, err := CommsOf(r.Context(), q, identity.UserFrom(r.Context()).ID, asOf, from, until)
	if err != nil {
		fail(w, "messages", err)
		return
	}
	for _, m := range CommsFigures {
		page.Figures[m] += f.get(m, allPeriods)
		page.Changes[m] = f.get("change:"+m, allPeriods)
	}
	for _, m := range CommsTabs {
		page.Tabs[m] += f.get("tab:"+m, allPeriods)
	}
	httpx.WriteJSON(w, http.StatusOK, page)
}

// commsAsOf is when the inbox last moved, or when its figures were counted if that was later.
func commsAsOf(ctx context.Context, q *dbgen.Queries, f forwardOf) (time.Time, error) {
	latest, err := q.CommsLatest(ctx)
	if err != nil {
		return time.Time{}, fmt.Errorf("the latest conversation: %w", err)
	}
	asOf := latest.Time
	if counted := f.get(CommsCountedAt, allPeriods); counted > 0 && time.Unix(counted, 0).After(asOf) {
		asOf = time.Unix(counted, 0)
	}
	if asOf.Unix() <= 0 {
		asOf = time.Now()
	}
	return asOf.UTC(), nil
}

// CommsOf is the inbox from the records alone: the seeder brings forward what they don't reach.
func CommsOf(ctx context.Context, q *dbgen.Queries, userID int64, asOf, from, until time.Time) (CommsPage, error) {
	period, err := q.CommsPeriod(ctx, dbgen.CommsPeriodParams{Since: stamp(from), Until: stamp(until)})
	if err != nil {
		return CommsPage{}, fmt.Errorf("the period's messages: %w", err)
	}
	inbox, err := q.CommsInbox(ctx)
	if err != nil {
		return CommsPage{}, fmt.Errorf("the inbox: %w", err)
	}
	threads, err := commsThreads(ctx, q, userID)
	if err != nil {
		return CommsPage{}, err
	}
	return CommsPage{
		AsOf:    asOf,
		Figures: map[string]int64{"messages": period.Messages, "conversations": period.Conversations, "pending": inbox.Unread},
		Changes: map[string]int64{},
		Tabs: map[string]int64{"all": inbox.AllThreads, "unread": inbox.Unread, "mentions": inbox.Mentions,
			"announcements": inbox.Announcements, "broadcasts": inbox.Broadcasts},
		Threads: threads,
	}, nil
}

func commsThreads(ctx context.Context, q *dbgen.Queries, userID int64) ([]CommsThread, error) {
	rows, err := q.CommsThreads(ctx, userID)
	if err != nil {
		return nil, fmt.Errorf("conversations: %w", err)
	}
	threads := make([]CommsThread, len(rows))
	byID := make(map[int64]*CommsThread, len(rows))
	for i, t := range rows {
		threads[i] = CommsThread{Ref: t.Ref, Name: t.Name, Kind: t.Kind, Sub: t.Sub, Icon: t.Icon, Tone: t.Tone, Photo: photoURL(t.PhotoKey),
			Verified: t.Verified, CreatedBy: t.CreatedBy, Archived: t.Archived, Muted: t.Muted, Unread: t.Unread, Mentions: t.Mentions,
			Preview: t.Preview, LastAt: t.LastAt.Time.UTC(), Participants: []CommsPerson{}, Files: []CommsFile{}, Links: []string{},
			Tasks: []CommsTask{}, Meetings: []CommsMeeting{}, Messages: []CommsMessage{}}
		if t.CreatedAt.Valid {
			c := t.CreatedAt.Time.UTC()
			threads[i].CreatedAt = &c
		}
		byID[t.ID] = &threads[i]
	}
	if err := commsPeople(ctx, q, byID); err != nil {
		return nil, err
	}
	if err := commsShared(ctx, q, byID); err != nil {
		return nil, err
	}
	if err := commsWork(ctx, q, byID); err != nil {
		return nil, err
	}
	return threads, commsConversation(ctx, q, byID)
}

func commsPeople(ctx context.Context, q *dbgen.Queries, byID map[int64]*CommsThread) error {
	people, err := q.CommsParticipants(ctx)
	if err != nil {
		return fmt.Errorf("participants: %w", err)
	}
	for _, p := range people {
		if t := byID[p.ThreadID]; t != nil {
			t.Participants = append(t.Participants, CommsPerson{Name: p.Name, Role: p.Role, Photo: photoURL(p.PhotoKey), Online: p.Online})
		}
	}
	return nil
}

func commsShared(ctx context.Context, q *dbgen.Queries, byID map[int64]*CommsThread) error {
	files, err := q.CommsFiles(ctx)
	if err != nil {
		return fmt.Errorf("shared files: %w", err)
	}
	for _, f := range files {
		if t := byID[f.ThreadID]; t != nil {
			t.Files = append(t.Files, CommsFile{Name: f.Name, Size: f.Size, Kind: f.Kind, SharedOn: f.SharedOn.Time.Format(dayLayout)})
		}
	}
	links, err := q.CommsLinks(ctx)
	if err != nil {
		return fmt.Errorf("shared links: %w", err)
	}
	for _, l := range links {
		if t := byID[l.ThreadID]; t != nil {
			t.Links = append(t.Links, l.Url)
		}
	}
	return nil
}

func commsWork(ctx context.Context, q *dbgen.Queries, byID map[int64]*CommsThread) error {
	tasks, err := q.CommsTasks(ctx)
	if err != nil {
		return fmt.Errorf("tasks: %w", err)
	}
	for _, k := range tasks {
		if t := byID[k.ThreadID]; t != nil {
			t.Tasks = append(t.Tasks, CommsTask{Body: k.Body, By: k.ByName, At: k.At.Time.UTC()})
		}
	}
	meetings, err := q.CommsMeetings(ctx)
	if err != nil {
		return fmt.Errorf("meetings: %w", err)
	}
	for _, m := range meetings {
		if t := byID[m.ThreadID]; t != nil {
			t.Meetings = append(t.Meetings, CommsMeeting{StartsAt: m.StartsAt.Time.UTC(), Minutes: m.Minutes, By: m.ByName, At: m.At.Time.UTC()})
		}
	}
	return nil
}

// commsConversation adds each conversation's messages, each with its reactions grouped by emoji in the order made.
func commsConversation(ctx context.Context, q *dbgen.Queries, byID map[int64]*CommsThread) error {
	messages, err := q.CommsMessages(ctx)
	if err != nil {
		return fmt.Errorf("messages: %w", err)
	}
	reacted, err := q.CommsReactions(ctx)
	if err != nil {
		return fmt.Errorf("reactions: %w", err)
	}
	grouped := map[int64][]CommsReaction{}
	for _, x := range reacted {
		list := grouped[x.MessageID]
		found := false
		for i := range list {
			if list[i].Emoji == x.Emoji {
				list[i].Who = append(list[i].Who, x.Who)
				found = true
			}
		}
		if !found {
			list = append(list, CommsReaction{Emoji: x.Emoji, Who: []string{x.Who}})
		}
		grouped[x.MessageID] = list
	}
	for _, m := range messages {
		t := byID[m.ThreadID]
		if t == nil {
			continue
		}
		msg := CommsMessage{ID: m.ID, By: m.ByName, At: m.At.Time.UTC(), Body: m.Body, Mentions: nonNil(m.Mentions), Reactions: grouped[m.ID]}
		if msg.Reactions == nil {
			msg.Reactions = []CommsReaction{}
		}
		if m.FileName != "" {
			msg.File = &CommsAttachment{Name: m.FileName, Size: m.FileSize}
		}
		t.Messages = append(t.Messages, msg)
	}
	return nil
}
