package main

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/O-Mario88/maple-online-School/api/internal/command"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

// Audit Logs (commandCenter.security): the security events stored by seedSecurity, linked into the log's chain
// oldest first with their fingerprints and the browser they came from; the fuller record the sample keeps for its
// first event (the moment to the second, the change, the steps and the events about the same person); the people and
// schools the filters offer; and what the log's tiles show beyond its records, with each tile's change, brought
// forward (maple_brought_forward, page "audit").

const (
	// sampleDetailLayout is how the sample writes the record's moment ("Oct 26, 2026, 14:32:18 (UTC+3)"), less its
	// zone suffix: the "3" in "UTC+3" would be read as the hour.
	sampleDetailLayout = "Jan 2, 2006, 15:04:05"
	sampleDetailZone   = " (UTC+3)"
	// sampleRelatedLayout and sampleStepLayout write a related event's day and a step's time.
	sampleRelatedLayout = "Jan 2, 2006, 15:04"
	sampleStepLayout    = "15:04:05"
	// detailedEvent is the event the sample opens with its fuller record.
	detailedEvent = 1
)

type exportedAudit struct {
	Events []struct {
		N                    int32
		ID, At, User, Action string
	} `json:"events"`
	AuditStats []struct {
		Label, Value, Delta string
		Down                bool `json:"down"`
	} `json:"auditStats"`
	EventDetail *struct {
		Time, IPPlace, Reference, Agent, Details string
		Change                                   struct{ Field, Before, After string }
		Timeline                                 []struct{ Time, Text, By string }
		Related                                  []struct{ When, Text, Who string }
	} `json:"eventDetail"`
	AuditUsers   []string `json:"auditUsers"`
	AuditTenants []string `json:"auditTenants"`
}

type auditLink struct {
	ref, prev, hash string
	seq             int64
	n               int32
}

type auditMoment struct {
	at          time.Time
	label, whom string
}

type auditDetail struct {
	ref, place, field, before, after, reference, details string
	at                                                   time.Time
	steps, related                                       []auditMoment
}

// auditSeed is the log as it is stored.
type auditSeed struct {
	chain          []auditLink
	agent          string
	detail         auditDetail
	users, tenants []string
	figures        map[string]int64
	changes        map[string]int64
}

// auditTiles names the sample's tiles by their measure.
var auditTiles = map[string]string{
	"Total Events": "total", "Critical Events": "critical", "Admin Actions": "admin", "Data Access Events": "data_access", "Authentication Events": "auth",
}

func auditFromExport(pages pagesExport) (auditSeed, error) {
	var center struct {
		Security exportedAudit `json:"security"`
	}
	if err := json.Unmarshal(pages.Pages["commandCenter"], &center); err != nil {
		return auditSeed{}, fmt.Errorf("read the sample command centre: %w", err)
	}
	e := center.Security
	if len(e.Events) == 0 || e.EventDetail == nil {
		return auditSeed{}, errors.New("the sample has no audit events or event detail")
	}
	a := auditSeed{agent: e.EventDetail.Agent, users: e.AuditUsers, tenants: e.AuditTenants, figures: map[string]int64{}, changes: map[string]int64{}}
	if err := a.link(e); err != nil {
		return auditSeed{}, err
	}
	if err := a.readDetail(e); err != nil {
		return auditSeed{}, err
	}
	return a, a.readTiles(e)
}

// link chains the sample's events oldest first, as the design builds its chain (the list shows the newest first).
func (a *auditSeed) link(e exportedAudit) error {
	prev := command.ChainGenesis
	for i := len(e.Events) - 1; i >= 0; i-- {
		ev := e.Events[i]
		at, err := time.Parse(time.RFC3339, ev.At)
		if err != nil {
			return fmt.Errorf("event %s's time: %w", ev.ID, err)
		}
		hash := command.ChainHash(prev, ev.ID, at, ev.User, ev.Action)
		a.chain = append(a.chain, auditLink{ref: ev.ID, prev: prev, hash: hash, seq: int64(len(a.chain) + 1), n: ev.N})
		prev = hash
	}
	return nil
}

func (a *auditSeed) readDetail(e exportedAudit) error {
	d := e.EventDetail
	at, err := time.ParseInLocation(sampleDetailLayout, strings.TrimSuffix(d.Time, sampleDetailZone), eat)
	if err != nil {
		return fmt.Errorf("the event detail's moment: %w", err)
	}
	a.detail = auditDetail{place: d.IPPlace, field: d.Change.Field, before: d.Change.Before, after: d.Change.After, reference: d.Reference, details: d.Details, at: at}
	for _, ev := range e.Events {
		if ev.N == detailedEvent {
			a.detail.ref = ev.ID
		}
	}
	for _, s := range d.Timeline {
		clock, err := time.ParseInLocation(sampleStepLayout, s.Time, eat)
		if err != nil {
			return fmt.Errorf("the step %q: %w", s.Time, err)
		}
		on := time.Date(at.Year(), at.Month(), at.Day(), clock.Hour(), clock.Minute(), clock.Second(), 0, eat)
		a.detail.steps = append(a.detail.steps, auditMoment{at: on, label: s.Text, whom: s.By})
	}
	for _, r := range d.Related {
		when, err := time.ParseInLocation(sampleRelatedLayout, r.When, eat)
		if err != nil {
			return fmt.Errorf("the related event %q: %w", r.When, err)
		}
		a.detail.related = append(a.detail.related, auditMoment{at: when, label: r.Text, whom: r.Who})
	}
	return nil
}

func (a *auditSeed) readTiles(e exportedAudit) error {
	for _, k := range e.AuditStats {
		measure, ok := auditTiles[k.Label]
		if !ok {
			continue
		}
		n, err := tileCount(k.Value)
		if err != nil {
			return err
		}
		a.figures[measure] = n
		if k.Delta == "" {
			continue
		}
		change, err := changeOf(k.Delta)
		if err != nil {
			return err
		}
		if k.Down {
			change = -change
		}
		a.changes[measure] = change
	}
	return nil
}

// seedAudit links the stored events into the chain and stores the log's record, filters and figures.
func seedAudit(ctx context.Context, pool *pgxpool.Pool, pages pagesExport) error {
	a, err := auditFromExport(pages)
	if err != nil {
		return err
	}
	return pgx.BeginFunc(ctx, pool, func(tx pgx.Tx) error {
		for _, store := range []func(context.Context, pgx.Tx, auditSeed) error{storeAuditChain, storeAuditDetail, storeAuditFilters, bringAuditForward} {
			if err := store(ctx, tx, a); err != nil {
				return err
			}
		}
		return nil
	})
}

// storeAuditChain gives the sample's events their places, numbers and fingerprints; events recorded since keep theirs,
// after the sample's, and the log's sequence carries on from the last.
func storeAuditChain(ctx context.Context, tx pgx.Tx, a auditSeed) error {
	refs := make([]string, len(a.chain))
	for i, l := range a.chain {
		refs[i] = l.ref
	}
	// Out of the way first, so no two events hold a place while they swap.
	if _, err := tx.Exec(ctx, `UPDATE command_security_events SET seq = -seq WHERE ref = ANY($1)`, refs); err != nil {
		return fmt.Errorf("free the chain's places: %w", err)
	}
	for _, l := range a.chain {
		if _, err := tx.Exec(ctx, `UPDATE command_security_events SET seq = $1, n = $2, agent = $3, hash = $4, prev_hash = $5 WHERE ref = $6`,
			l.seq, l.n, a.agent, l.hash, l.prev, l.ref); err != nil {
			return fmt.Errorf("chain %s: %w", l.ref, err)
		}
	}
	if _, err := tx.Exec(ctx, `SELECT setval(pg_get_serial_sequence('command_security_events', 'seq'), (SELECT max(seq) FROM command_security_events))`); err != nil {
		return fmt.Errorf("carry the log's sequence on: %w", err)
	}
	return nil
}

func storeAuditDetail(ctx context.Context, tx pgx.Tx, a auditSeed) error {
	d := a.detail
	var id int64
	if err := tx.QueryRow(ctx, `SELECT id FROM command_security_events WHERE ref = $1`, d.ref).Scan(&id); err != nil {
		return fmt.Errorf("the detailed event %s: %w", d.ref, err)
	}
	for _, table := range []string{"command_security_event_related", "command_security_event_steps", "command_security_event_details"} {
		if _, err := tx.Exec(ctx, `DELETE FROM `+table+` WHERE event_id = $1`, id); err != nil {
			return fmt.Errorf("replace %s: %w", table, err)
		}
	}
	if _, err := tx.Exec(ctx, `INSERT INTO command_security_event_details (event_id, at, ip_place, change_field, change_before, change_after, reference, details)
		VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`, id, d.at, d.place, d.field, d.before, d.after, d.reference, d.details); err != nil {
		return fmt.Errorf("the event's record: %w", err)
	}
	for i, s := range d.steps {
		if _, err := tx.Exec(ctx, `INSERT INTO command_security_event_steps (event_id, position, at, label, by_name) VALUES ($1, $2, $3, $4, $5)`,
			id, i+1, s.at, s.label, s.whom); err != nil {
			return fmt.Errorf("the event's step %d: %w", i+1, err)
		}
	}
	for i, r := range d.related {
		if _, err := tx.Exec(ctx, `INSERT INTO command_security_event_related (event_id, position, at, label, who) VALUES ($1, $2, $3, $4, $5)`,
			id, i+1, r.at, r.label, r.whom); err != nil {
			return fmt.Errorf("the event's related event %d: %w", i+1, err)
		}
	}
	return nil
}

func storeAuditFilters(ctx context.Context, tx pgx.Tx, a auditSeed) error {
	if _, err := tx.Exec(ctx, `DELETE FROM command_audit_filters`); err != nil {
		return fmt.Errorf("replace the log's filters: %w", err)
	}
	for kind, names := range map[string][]string{"user": a.users, "tenant": a.tenants} {
		for i, name := range names {
			if _, err := tx.Exec(ctx, `INSERT INTO command_audit_filters (kind, position, name) VALUES ($1, $2, $3)`, kind, i+1, name); err != nil {
				return fmt.Errorf("the %s filter %q: %w", kind, name, err)
			}
		}
	}
	return nil
}

// bringAuditForward keeps what the tiles show beyond the records of the sample's month.
func bringAuditForward(ctx context.Context, tx pgx.Tx, a auditSeed) error {
	q := dbgen.New(tx)
	asOf, err := q.SecurityAsOf(ctx)
	if err != nil {
		return fmt.Errorf("latest event: %w", err)
	}
	local := a.detail.at
	first := time.Date(local.Year(), local.Month(), 1, 0, 0, 0, 0, eat)
	rec, err := command.AuditOf(ctx, q, asOf.Time, first, first.AddDate(0, 1, 0), true)
	if err != nil {
		return fmt.Errorf("the log's records: %w", err)
	}
	if _, err := tx.Exec(ctx, `DELETE FROM maple_brought_forward WHERE page = $1`, command.AuditForwardPage); err != nil {
		return fmt.Errorf("clear the log's figures brought forward: %w", err)
	}
	for measure, amount := range auditForward(a, rec) {
		if _, err := tx.Exec(ctx, `INSERT INTO maple_brought_forward (page, measure, period, amount) VALUES ($1, $2, 'all', $3)`,
			command.AuditForwardPage, measure, amount); err != nil {
			return fmt.Errorf("bring forward %s: %w", measure, err)
		}
	}
	return nil
}

func auditForward(a auditSeed, rec command.AuditPage) map[string]int64 {
	out := map[string]int64{}
	for m, n := range a.figures {
		out[m] = n - rec.Figures[m]
	}
	for m, change := range a.changes {
		out["change:"+m] = change
	}
	return out
}
