package command

// Maple Command › Security › Support & Escalations (GET /api/v1/command/security/support/): the tickets raised in the
// range asked (the desk's latest month by default), newest first, each with its conversation and internal notes; the
// tiles and tabs counted from those records plus what was brought forward from before them (maple_brought_forward,
// page "support"), each tile with its change from the month before; tickets by category, within and past their SLA
// at the page's moment, and the daily volume (brought forward by day, plus the records); and the support team tickets
// are handed to. The page's moment is the later of the desk's latest record and when the figures brought forward were
// counted, so a ticket's SLA clock reads as it did then.

import (
	"context"
	"fmt"
	"net/http"
	"time"

	"github.com/jackc/pgx/v5/pgtype"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

const (
	supportPath = securityPath + "support/"
	// SupportForwardPage is where the desk's figures from before its records are brought forward.
	SupportForwardPage = "support"
	// SupportCountedAt is the measure holding when the figures brought forward were counted (Unix seconds).
	SupportCountedAt = "counted_at"
	// supportUnassigned is how a ticket nobody has taken is assigned.
	supportUnassigned = "Unassigned"
	// supportSafety is the queue Trust & Safety escalations go to.
	supportSafety  = "Trust & Safety"
	ticketResolved = "Resolved"
)

// SupportMeasures are counted from the records plus what was brought forward; the last ones are only brought forward.
var (
	SupportMeasures    = []string{"total", "open", "resolved", "escalated", "unassigned", "awaiting", "mine", "sla_within", "sla_breached"}
	SupportForwardOnly = []string{"response_minutes", "csat_tenths", "csat_before_tenths"}
	// SupportChanges are the tiles' changes from the month before, brought forward.
	SupportChanges = []string{"total", "open", "resolved", "escalated", "response_minutes", "csat_tenths"}
	// SupportCategories are the chart's categories in its order; any other category counts as Other.
	SupportCategories = []string{"Technical Issue", "Account & Access", "Billing & Payments", "Content & Curriculum", "AI Copilot", "Safety & Policy", "Other"}
)

type SupportMessage struct {
	At     time.Time `json:"at"`
	Author string    `json:"author"`
	Body   string    `json:"body"`
}

type SupportNote struct {
	At   time.Time `json:"at"`
	Body string    `json:"body"`
	By   string    `json:"by"`
}

type SupportTicket struct {
	N               int32            `json:"n"`
	Ref             string           `json:"ref"`
	Subject         string           `json:"subject"`
	Category        string           `json:"category"`
	Requester       string           `json:"requester"`
	Email           string           `json:"email"`
	Photo           *string          `json:"photo"`
	Tenant          string           `json:"tenant"`
	Priority        string           `json:"priority"`
	Status          string           `json:"status"`
	CreatedAt       time.Time        `json:"created_at"`
	SLAHours        int32            `json:"sla_hours"`
	Assignee        string           `json:"assignee"`
	AssigneePhoto   *string          `json:"assignee_photo"`
	Level           string           `json:"level"`
	Description     string           `json:"description"`
	Room            string           `json:"room"`
	Device          string           `json:"device"`
	IP              string           `json:"ip"`
	IPPlace         string           `json:"ip_place"`
	EarlierMessages int32            `json:"earlier_messages"`
	Messages        []SupportMessage `json:"messages"`
	Notes           []SupportNote    `json:"notes"`
}

type SupportMember struct {
	Name   string  `json:"name"`
	Photo  *string `json:"photo"`
	L2Lead bool    `json:"l2_lead"`
}

type SupportCategory struct {
	Label string `json:"label"`
	Count int64  `json:"count"`
}

type SupportDay struct {
	Day       string `json:"day"`
	Created   int64  `json:"created"`
	Resolved  int64  `json:"resolved"`
	Escalated int64  `json:"escalated"`
}

type SupportPage struct {
	AsOf       time.Time         `json:"as_of"`
	From       string            `json:"from"`
	To         string            `json:"to"`
	Me         string            `json:"me"`
	Figures    map[string]int64  `json:"figures"`
	Changes    map[string]int64  `json:"changes"`
	Categories []SupportCategory `json:"categories"`
	Days       []SupportDay      `json:"days"`
	Team       []SupportMember   `json:"team"`
	Tickets    []SupportTicket   `json:"tickets"`
}

// supportTally is what the records alone count.
type supportTally struct {
	figures    map[string]int64
	categories map[string]int64
}

// supportCounts counts the tickets by tab, category and SLA at the page's moment; "mine" are those assigned to me.
func supportCounts(tickets []SupportTicket, asOf time.Time, me string) supportTally {
	c := supportTally{figures: map[string]int64{}, categories: map[string]int64{}}
	byStatus := map[string]string{"Open": "open", ticketResolved: "resolved", "Escalated": "escalated", "Awaiting Customer": "awaiting"}
	for _, t := range tickets {
		c.figures["total"]++
		if m, ok := byStatus[t.Status]; ok {
			c.figures[m]++
		}
		if t.Assignee == supportUnassigned {
			c.figures["unassigned"]++
		}
		if me != "" && t.Assignee == me {
			c.figures["mine"]++
		}
		if t.Status != ticketResolved && t.CreatedAt.Add(time.Duration(t.SLAHours)*time.Hour).Before(asOf) {
			c.figures["sla_breached"]++
		} else {
			c.figures["sla_within"]++
		}
		c.categories[categoryOf(t.Category)]++
	}
	return c
}

func categoryOf(c string) string {
	for _, known := range SupportCategories {
		if c == known {
			return c
		}
	}
	return "Other"
}

// CategoryMeasure is how a category's count from before the records is brought forward ("category:account-access").
func CategoryMeasure(label string) string {
	slug := make([]rune, 0, len(label))
	dash := false
	for _, r := range label {
		switch {
		case r >= 'A' && r <= 'Z':
			slug, dash = append(slug, r+'a'-'A'), false
		case r >= 'a' && r <= 'z':
			slug, dash = append(slug, r), false
		case !dash && len(slug) > 0:
			slug, dash = append(slug, '-'), true
		}
	}
	if dash {
		slug = slug[:len(slug)-1]
	}
	return "category:" + string(slug)
}

func (h *Handler) supportDesk(w http.ResponseWriter, r *http.Request) {
	q := dbgen.New(h.pool)
	me, err := auditActor(r.Context(), q, r)
	if err != nil {
		fail(w, "support", err)
		return
	}
	fwd, err := q.MapleBroughtForward(r.Context(), SupportForwardPage)
	if err != nil {
		fail(w, "support", fmt.Errorf("brought forward: %w", err))
		return
	}
	f := forwardFrom(fwd)
	asOf, err := supportAsOf(r.Context(), q, f)
	if err != nil {
		fail(w, "support", err)
		return
	}
	from, until, ok := securityRange(r.URL.Query().Get("from"), r.URL.Query().Get("to"), asOf.In(eat))
	if !ok {
		httpx.WriteError(w, http.StatusBadRequest, "bad_range", "Choose a range from one day to another, as 2026-10-01.")
		return
	}
	page, err := SupportOf(r.Context(), q, asOf, from, until, me.FullName)
	if err != nil {
		fail(w, "support", err)
		return
	}
	addSupportForward(&page, f)
	httpx.WriteJSON(w, http.StatusOK, page)
}

// supportAsOf is the later of the desk's latest record and when the figures brought forward were counted.
func supportAsOf(ctx context.Context, q *dbgen.Queries, f forwardOf) (time.Time, error) {
	latest, err := q.SupportLatest(ctx)
	if err != nil {
		return time.Time{}, fmt.Errorf("the desk's latest record: %w", err)
	}
	asOf := latest.Time
	if counted := f.get(SupportCountedAt, allPeriods); counted > 0 && time.Unix(counted, 0).After(asOf) {
		asOf = time.Unix(counted, 0)
	}
	if asOf.IsZero() {
		asOf = time.Now()
	}
	return asOf.UTC(), nil
}

// addSupportForward adds what was brought forward to the records' figures, categories and days.
func addSupportForward(page *SupportPage, f forwardOf) {
	for _, m := range SupportMeasures {
		page.Figures[m] += f.get(m, allPeriods)
	}
	for _, m := range SupportForwardOnly {
		page.Figures[m] = f.get(m, allPeriods)
	}
	for _, m := range SupportChanges {
		page.Changes[m] = f.get("change:"+m, allPeriods)
	}
	for i := range page.Categories {
		page.Categories[i].Count += f.get(CategoryMeasure(page.Categories[i].Label), allPeriods)
	}
}

// SupportOf is the page from its records (and its days' volume) alone.
func SupportOf(ctx context.Context, q *dbgen.Queries, asOf, from, until time.Time, me string) (SupportPage, error) {
	page := SupportPage{AsOf: asOf, From: from.Format(dayLayout), To: until.AddDate(0, 0, -1).Format(dayLayout), Me: me,
		Figures: map[string]int64{}, Changes: map[string]int64{}}
	var err error
	if page.Tickets, err = supportTickets(ctx, q, from, until); err != nil {
		return SupportPage{}, err
	}
	tally := supportCounts(page.Tickets, asOf, me)
	page.Figures = tally.figures
	for _, label := range SupportCategories {
		page.Categories = append(page.Categories, SupportCategory{Label: label, Count: tally.categories[label]})
	}
	if page.Days, err = supportDays(ctx, q, page.Tickets, from, until); err != nil {
		return SupportPage{}, err
	}
	team, err := q.SupportTeam(ctx)
	if err != nil {
		return SupportPage{}, fmt.Errorf("support team: %w", err)
	}
	page.Team = make([]SupportMember, len(team))
	for i, m := range team {
		page.Team[i] = SupportMember{Name: m.Name, Photo: photoURL(m.PhotoKey), L2Lead: m.L2Lead}
	}
	return page, nil
}

func supportTickets(ctx context.Context, q *dbgen.Queries, from, until time.Time) ([]SupportTicket, error) {
	rows, err := q.SupportTickets(ctx, dbgen.SupportTicketsParams{Since: stamp(from), Until: stamp(until)})
	if err != nil {
		return nil, fmt.Errorf("support tickets: %w", err)
	}
	ids := make([]int64, len(rows))
	for i, t := range rows {
		ids[i] = t.ID
	}
	notes, err := q.SupportNotes(ctx, ids)
	if err != nil {
		return nil, fmt.Errorf("support notes: %w", err)
	}
	messages, err := q.SupportMessages(ctx, ids)
	if err != nil {
		return nil, fmt.Errorf("support messages: %w", err)
	}
	byID := map[int64]int{}
	out := make([]SupportTicket, len(rows))
	for i, t := range rows {
		byID[t.ID] = i
		out[i] = SupportTicket{N: t.Position, Ref: t.Ref, Subject: t.Subject, Category: t.Category, Requester: t.Requester, Email: t.Email,
			Photo: photoURL(t.PhotoKey), Tenant: t.Tenant, Priority: t.Priority, Status: t.Status, CreatedAt: t.CreatedAt.Time, SLAHours: t.SlaHours,
			Assignee: t.Assignee, AssigneePhoto: photoURL(t.AssigneePhoto), Level: t.Level, Description: t.Description, Room: t.Room,
			Device: t.Device, IP: t.Ip, IPPlace: t.IpPlace, EarlierMessages: t.EarlierMessages, Messages: []SupportMessage{}, Notes: []SupportNote{}}
	}
	for _, n := range notes {
		if i, ok := byID[n.TicketID]; ok {
			out[i].Notes = append(out[i].Notes, SupportNote{At: n.At.Time, Body: n.Body, By: n.ByName})
		}
	}
	for _, m := range messages {
		if i, ok := byID[m.TicketID]; ok {
			out[i].Messages = append(out[i].Messages, SupportMessage{At: m.At.Time, Author: m.Author, Body: m.Body})
		}
	}
	return out, nil
}

// supportDays is every day of the range: its volume brought forward plus the tickets raised that day, by their state.
func supportDays(ctx context.Context, q *dbgen.Queries, tickets []SupportTicket, from, until time.Time) ([]SupportDay, error) {
	stored, err := q.SupportDays(ctx, dbgen.SupportDaysParams{Since: pgtype.Date{Time: from, Valid: true}, Until: pgtype.Date{Time: until, Valid: true}})
	if err != nil {
		return nil, fmt.Errorf("support volume: %w", err)
	}
	at := map[string]int{}
	var days []SupportDay
	for d := from; d.Before(until); d = d.AddDate(0, 0, 1) {
		key := d.Format(dayLayout)
		at[key] = len(days)
		days = append(days, SupportDay{Day: key})
	}
	for _, s := range stored {
		if i, ok := at[s.Day.Time.Format(dayLayout)]; ok {
			days[i].Created, days[i].Resolved, days[i].Escalated = int64(s.Created), int64(s.Resolved), int64(s.Escalated)
		}
	}
	for _, t := range tickets {
		i, ok := at[t.CreatedAt.In(eat).Format(dayLayout)]
		if !ok {
			continue
		}
		days[i].Created++
		switch t.Status {
		case ticketResolved:
			days[i].Resolved++
		case "Escalated":
			days[i].Escalated++
		}
	}
	return days, nil
}
