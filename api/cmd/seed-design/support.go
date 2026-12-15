package main

// Support & Escalations (commandCenter.security): beyond the tickets the security seed stores, each sample ticket's
// conversation (the requester's message and the agent's reply the design shows, with how many came before), its
// internal notes newest first, and the device and address its details show; the support team tickets are handed to,
// with the L2 lead marked and each member's photo from the tickets assigned to them; the chart's daily volume and the
// tiles, tabs, categories and SLA figures from before the records, brought forward (page "support"), with the moment
// they were counted.

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"strconv"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/O-Mario88/maple-online-School/api/internal/command"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

// What SupportViews draws for every ticket but the sample data doesn't carry.
const (
	// sampleConversation is the conversation's length on its tab ("Conversation (4)").
	sampleConversation = 4
	sampleAgentReply   = "Thanks — we're looking into it now. Could you try again in 5 minutes?"
	sampleDevice       = "Chrome 118.0 (Mac OS)"
	sampleIP           = "197.210.12.5"
	sampleIPPlace      = "Kampala, Uganda"
)

type exportedSupport struct {
	Now     string `json:"NOW"`
	Tickets []struct {
		ID, User, Description, Created string
		Notes                          []string `json:"notes"`
	} `json:"tickets"`
	SupportStats []struct {
		Label, Value, Delta, Caption string
		Down                         bool `json:"down"`
	} `json:"supportStats"`
	SupportTabs []struct {
		Label string
		Count int64
	} `json:"supportTabs"`
	Volume struct {
		Created, Resolved, Escalated []int64
	} `json:"volume"`
	Categories []struct {
		Label string
		Count int64
	} `json:"categories"`
	SLA struct {
		Within, Breached int64
	} `json:"sla"`
	SupportAgent string   `json:"supportAgent"`
	L2Lead       string   `json:"l2Lead"`
	Assignees    []string `json:"assignees"`
}

type supportLine struct {
	at           time.Time
	author, body string
}

type supportTicketSeed struct {
	ref      string
	earlier  int32
	messages []supportLine
	notes    []supportLine
}

type supportMemberSeed struct {
	name string
	lead bool
}

type supportDaySeed struct {
	day                          time.Time
	created, resolved, escalated int64
}

// supportSeed is the desk as it is stored.
type supportSeed struct {
	now     time.Time
	tickets []supportTicketSeed
	team    []supportMemberSeed
	days    []supportDaySeed
	figures map[string]int64
	changes map[string]int64
}

// supportTabs and supportTiles name the sample's tabs and tiles by their measure.
var (
	supportTabs  = map[string]string{"All Tickets": "total", "My Tickets": "mine", "Open": "open", "Escalated": "escalated", "Unassigned": "unassigned", "Awaiting Customer": "awaiting", "Resolved": "resolved"}
	supportTiles = map[string]string{"Total Tickets": "total", "Open": "open", "Resolved": "resolved", "Escalated": "escalated", "Avg. Response Time": "response_minutes", "Satisfaction (CSAT)": "csat_tenths"}
)

func supportFromExport(pages pagesExport) (supportSeed, error) {
	var center struct {
		Security exportedSupport `json:"security"`
	}
	if err := json.Unmarshal(pages.Pages["commandCenter"], &center); err != nil {
		return supportSeed{}, fmt.Errorf("read the sample command centre: %w", err)
	}
	e := center.Security
	now, err := time.Parse(time.RFC3339, e.Now)
	if err != nil {
		return supportSeed{}, fmt.Errorf("the sample's moment: %w", err)
	}
	if len(e.Tickets) == 0 {
		return supportSeed{}, errors.New("the sample has no support tickets")
	}
	s := supportSeed{now: now, figures: map[string]int64{}, changes: map[string]int64{}}
	if err := s.readTickets(e); err != nil {
		return supportSeed{}, err
	}
	for _, name := range e.Assignees {
		s.team = append(s.team, supportMemberSeed{name: name, lead: name == e.L2Lead})
	}
	s.readDays(e)
	return s, s.readFigures(e)
}

// readTickets keeps each ticket's conversation and its notes, newest first, a second apart up to the moment.
func (s *supportSeed) readTickets(e exportedSupport) error {
	for _, t := range e.Tickets {
		created, err := time.Parse(time.RFC3339, t.Created)
		if err != nil {
			return fmt.Errorf("ticket %s's creation: %w", t.ID, err)
		}
		seed := supportTicketSeed{ref: t.ID, earlier: sampleConversation - 2, messages: []supportLine{
			{at: created, author: t.User, body: t.Description},
			{at: created, author: e.SupportAgent, body: sampleAgentReply},
		}}
		for i, n := range t.Notes {
			seed.notes = append(seed.notes, supportLine{at: s.now.Add(-time.Duration(i) * time.Second), body: n})
		}
		s.tickets = append(s.tickets, seed)
	}
	return nil
}

// readDays dates the chart's values from the first of the moment's month.
func (s *supportSeed) readDays(e exportedSupport) {
	first := time.Date(s.now.Year(), s.now.Month(), 1, 0, 0, 0, 0, time.UTC)
	for i, created := range e.Volume.Created {
		d := supportDaySeed{day: first.AddDate(0, 0, i), created: created}
		if i < len(e.Volume.Resolved) {
			d.resolved = e.Volume.Resolved[i]
		}
		if i < len(e.Volume.Escalated) {
			d.escalated = e.Volume.Escalated[i]
		}
		s.days = append(s.days, d)
	}
}

func (s *supportSeed) readFigures(e exportedSupport) error {
	for _, t := range e.SupportTabs {
		if m, ok := supportTabs[t.Label]; ok {
			s.figures[m] = t.Count
		}
	}
	for _, c := range e.Categories {
		s.figures[categoryMeasure(c.Label)] = c.Count
	}
	s.figures["sla_within"], s.figures["sla_breached"] = e.SLA.Within, e.SLA.Breached
	for _, k := range e.SupportStats {
		m, ok := supportTiles[k.Label]
		if !ok {
			continue
		}
		change, err := strconv.ParseInt(strings.TrimSuffix(k.Delta, "%"), 10, 64)
		if err != nil {
			return fmt.Errorf("tile %s's change: %w", k.Label, err)
		}
		if k.Down {
			change = -change
		}
		s.changes[m] = change
		if err := s.readTile(m, k.Value, k.Caption); err != nil {
			return fmt.Errorf("tile %s: %w", k.Label, err)
		}
	}
	return nil
}

// readTile keeps the figures only the tiles carry: the response time in minutes and CSAT in tenths, now and before.
func (s *supportSeed) readTile(measure, value, caption string) error {
	switch measure {
	case "response_minutes":
		var h, m int64
		if _, err := fmt.Sscanf(value, "%dh %dm", &h, &m); err != nil {
			return err
		}
		s.figures[measure] = h*60 + m
	case "csat_tenths":
		now, err := tenths(strings.TrimSuffix(value, " / 5"))
		if err != nil {
			return err
		}
		before, err := tenths(strings.TrimPrefix(caption, "from "))
		if err != nil {
			return err
		}
		s.figures[measure], s.figures["csat_before_tenths"] = now, before
	}
	return nil
}

func tenths(text string) (int64, error) {
	f, err := strconv.ParseFloat(strings.TrimSpace(text), 64)
	return int64(f*10 + 0.5), err
}

// categoryMeasure is how the API names a category's count brought forward.
func categoryMeasure(label string) string {
	return command.CategoryMeasure(label)
}

// forward is what the records don't count: each figure less the records', every change, the moment, and each day's
// volume less the tickets raised that day.
func (s supportSeed) forward(records command.SupportPage) (map[string]int64, []supportDaySeed) {
	out := map[string]int64{command.SupportCountedAt: s.now.Unix()}
	counted := map[string]int64{}
	for k, v := range records.Figures {
		counted[k] = v
	}
	for _, c := range records.Categories {
		counted[categoryMeasure(c.Label)] = c.Count
	}
	for m, n := range s.figures {
		out[m] = max(n-counted[m], 0)
	}
	for _, m := range command.SupportForwardOnly {
		out[m] = s.figures[m]
	}
	for m, n := range s.changes {
		out["change:"+m] = n
	}
	days := make([]supportDaySeed, len(s.days))
	for i, d := range s.days {
		days[i] = d
		if i < len(records.Days) {
			r := records.Days[i]
			days[i].created, days[i].resolved, days[i].escalated = max(d.created-r.Created, 0), max(d.resolved-r.Resolved, 0), max(d.escalated-r.Escalated, 0)
		}
	}
	return out, days
}

func seedSupport(ctx context.Context, pool *pgxpool.Pool, pages pagesExport) error {
	s, err := supportFromExport(pages)
	if err != nil {
		return err
	}
	return pgx.BeginFunc(ctx, pool, func(tx pgx.Tx) error {
		for _, store := range []func(context.Context, pgx.Tx, supportSeed) error{storeSupportConversations, storeSupportTeam, bringSupportForward} {
			if err := store(ctx, tx, s); err != nil {
				return err
			}
		}
		return nil
	})
}

// storeSupportConversations puts back each sample ticket's conversation, notes and details as the design shows them.
func storeSupportConversations(ctx context.Context, tx pgx.Tx, s supportSeed) error {
	for _, t := range s.tickets {
		var id int64
		if err := tx.QueryRow(ctx, `UPDATE command_support_tickets SET device = $2, ip = $3, ip_place = $4, earlier_messages = $5 WHERE ref = $1 RETURNING id`,
			t.ref, sampleDevice, sampleIP, sampleIPPlace, t.earlier).Scan(&id); err != nil {
			return fmt.Errorf("ticket %s's details: %w", t.ref, err)
		}
		if _, err := tx.Exec(ctx, `DELETE FROM command_support_messages WHERE ticket_id = $1`, id); err != nil {
			return fmt.Errorf("clear ticket %s's conversation: %w", t.ref, err)
		}
		for i, m := range t.messages {
			if _, err := tx.Exec(ctx, `INSERT INTO command_support_messages (ticket_id, position, at, author, body) VALUES ($1, $2, $3, $4, $5)`,
				id, i+1, m.at, m.author, m.body); err != nil {
				return fmt.Errorf("ticket %s's message: %w", t.ref, err)
			}
		}
		if _, err := tx.Exec(ctx, `DELETE FROM command_support_notes WHERE ticket_id = $1`, id); err != nil {
			return fmt.Errorf("clear ticket %s's notes: %w", t.ref, err)
		}
		for _, n := range t.notes {
			if _, err := tx.Exec(ctx, `INSERT INTO command_support_notes (ticket_id, at, body) VALUES ($1, $2, $3)`, id, n.at, n.body); err != nil {
				return fmt.Errorf("ticket %s's note: %w", t.ref, err)
			}
		}
	}
	return nil
}

// storeSupportTeam replaces the team, each member's photo taken from a sample ticket assigned to them.
func storeSupportTeam(ctx context.Context, tx pgx.Tx, s supportSeed) error {
	if _, err := tx.Exec(ctx, `DELETE FROM command_support_team`); err != nil {
		return fmt.Errorf("clear the support team: %w", err)
	}
	for i, m := range s.team {
		if _, err := tx.Exec(ctx, `INSERT INTO command_support_team (position, name, photo_key, l2_lead)
			VALUES ($1, $2, COALESCE((SELECT assignee_photo FROM command_support_tickets WHERE assignee = $2 AND assignee_photo <> '' ORDER BY position LIMIT 1), ''), $3)`,
			i+1, m.name, m.lead); err != nil {
			return fmt.Errorf("team member %s: %w", m.name, err)
		}
	}
	return nil
}

// bringSupportForward stores what the sample shows beyond its records, for the moment's month.
func bringSupportForward(ctx context.Context, tx pgx.Tx, s supportSeed) error {
	if _, err := tx.Exec(ctx, `DELETE FROM maple_brought_forward WHERE page = $1`, command.SupportForwardPage); err != nil {
		return fmt.Errorf("clear the desk's figures brought forward: %w", err)
	}
	eat := time.FixedZone("EAT", 3*60*60)
	local := s.now.In(eat)
	first := time.Date(local.Year(), local.Month(), 1, 0, 0, 0, 0, eat)
	records, err := command.SupportOf(ctx, dbgen.New(tx), s.now, first, first.AddDate(0, 1, 0), "")
	if err != nil {
		return err
	}
	fwd, days := s.forward(records)
	for measure, amount := range fwd {
		if _, err := tx.Exec(ctx, `INSERT INTO maple_brought_forward (page, measure, period, amount) VALUES ($1, $2, 'all', $3)`,
			command.SupportForwardPage, measure, amount); err != nil {
			return fmt.Errorf("bring forward %s: %w", measure, err)
		}
	}
	if _, err := tx.Exec(ctx, `DELETE FROM command_support_days`); err != nil {
		return fmt.Errorf("clear the volume brought forward: %w", err)
	}
	for _, d := range days {
		if _, err := tx.Exec(ctx, `INSERT INTO command_support_days (day, created, resolved, escalated) VALUES ($1, $2, $3, $4)`,
			d.day, d.created, d.resolved, d.escalated); err != nil {
			return fmt.Errorf("volume on %s: %w", d.day.Format("2006-01-02"), err)
		}
	}
	return nil
}
