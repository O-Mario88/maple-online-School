package main

// Data Requests (commandCenter.security): beyond the requests the security seed stores, each sample request put back
// undecided by anyone here (no note, holds, download window or names), the scope items' descriptions in the sample's
// order, the schools the tenant filter offers, and the tiles' and tabs' figures from before the records with their
// changes, brought forward (page "privacy") with the moment they were counted.

import (
	"bytes"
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

type exportedPrivacy struct {
	Now      string `json:"NOW"`
	Requests []struct {
		ID string `json:"id"`
	} `json:"requests"`
	RequestStats []struct {
		Label string `json:"label"`
		Value string `json:"value"`
		Delta string `json:"delta"`
		Down  bool   `json:"down"`
	} `json:"requestStats"`
	RequestTabs []struct {
		Label string `json:"label"`
		Type  string `json:"type"`
		Count int64  `json:"count"`
	} `json:"requestTabs"`
	RequestTenants []string        `json:"requestTenants"`
	ScopeInfo      json.RawMessage `json:"scopeInfo"`
}

// privacySeed is the register as it is stored.
type privacySeed struct {
	now     time.Time
	refs    []string
	tenants []string
	scopes  []command.PrivacyScope
	figures map[string]int64
	changes map[string]int64
}

// privacyTiles names the sample's tiles by their measure.
var privacyTiles = map[string]string{"Total Requests": "total", "Pending": "pending", "Processing": "processing", "Completed": "completed", "Rejected": "rejected"}

func privacyFromExport(pages pagesExport) (privacySeed, error) {
	var center struct {
		Security exportedPrivacy `json:"security"`
	}
	if err := json.Unmarshal(pages.Pages["commandCenter"], &center); err != nil {
		return privacySeed{}, fmt.Errorf("read the sample command centre: %w", err)
	}
	e := center.Security
	now, err := time.Parse(time.RFC3339, e.Now)
	if err != nil {
		return privacySeed{}, fmt.Errorf("the sample's moment: %w", err)
	}
	p := privacySeed{now: now, refs: []string{}, tenants: e.RequestTenants, figures: map[string]int64{}, changes: map[string]int64{}}
	for _, r := range e.Requests {
		p.refs = append(p.refs, r.ID)
	}
	if p.scopes, err = orderedScopes(e.ScopeInfo); err != nil {
		return privacySeed{}, err
	}
	for _, t := range e.RequestTabs {
		switch {
		case t.Type != "":
			p.figures["tab:"+strings.ToLower(t.Type)] = t.Count
		case t.Label == "Other":
			p.figures["tab:other"] = t.Count
		}
	}
	return p, p.readTiles(e)
}

func (p *privacySeed) readTiles(e exportedPrivacy) error {
	for _, k := range e.RequestStats {
		m, ok := privacyTiles[k.Label]
		if !ok {
			continue
		}
		value, err := strconv.ParseInt(strings.ReplaceAll(k.Value, ",", ""), 10, 64)
		if err != nil {
			return fmt.Errorf("tile %s: %w", k.Label, err)
		}
		change, err := strconv.ParseInt(strings.TrimSuffix(k.Delta, "%"), 10, 64)
		if err != nil {
			return fmt.Errorf("tile %s's change: %w", k.Label, err)
		}
		if k.Down {
			change = -change
		}
		p.figures[m], p.changes[m] = value, change
	}
	return nil
}

// orderedScopes reads the scope items' descriptions in the order the sample writes them.
func orderedScopes(raw json.RawMessage) ([]command.PrivacyScope, error) {
	dec := json.NewDecoder(bytes.NewReader(raw))
	if tok, err := dec.Token(); err != nil || tok != json.Delim('{') {
		return nil, errors.New("the sample's scope descriptions are not an object")
	}
	var scopes []command.PrivacyScope
	for dec.More() {
		key, err := dec.Token()
		if err != nil {
			return nil, fmt.Errorf("a scope item: %w", err)
		}
		var info string
		if err := dec.Decode(&info); err != nil {
			return nil, fmt.Errorf("scope item %v: %w", key, err)
		}
		scopes = append(scopes, command.PrivacyScope{Item: fmt.Sprint(key), Info: info})
	}
	return scopes, nil
}

// forward is what the records don't count: each figure and tab less the records', every change, and the moment.
func (p privacySeed) forward(records command.PrivacyPage) map[string]int64 {
	out := map[string]int64{command.PrivacyCountedAt: p.now.Unix()}
	for _, m := range command.PrivacyFigures {
		out[m] = max(p.figures[m]-records.Figures[m], 0)
		out["change:"+m] = p.changes[m]
	}
	for _, m := range command.PrivacyTabs {
		out["tab:"+m] = max(p.figures["tab:"+m]-records.Tabs[m], 0)
	}
	return out
}

func seedPrivacy(ctx context.Context, pool *pgxpool.Pool, pages pagesExport) error {
	p, err := privacyFromExport(pages)
	if err != nil {
		return err
	}
	return pgx.BeginFunc(ctx, pool, func(tx pgx.Tx) error {
		for _, store := range []func(context.Context, pgx.Tx, privacySeed) error{undecidePrivacyRequests, storePrivacyLists, bringPrivacyForward} {
			if err := store(ctx, tx, p); err != nil {
				return err
			}
		}
		return nil
	})
}

// undecidePrivacyRequests puts the sample's requests back as the sample has them, with nothing decided here.
func undecidePrivacyRequests(ctx context.Context, tx pgx.Tx, p privacySeed) error {
	if _, err := tx.Exec(ctx, `UPDATE command_privacy_requests SET decision_note = '', retained = '{}', link_expires = NULL, decided_at = NULL,
			decided_by = '', identity_verified_by = '', guardian_verified_by = '' WHERE ref = ANY($1)`, p.refs); err != nil {
		return fmt.Errorf("put the sample's requests back: %w", err)
	}
	return nil
}

// storePrivacyLists replaces the scope descriptions and the tenant filter with the sample's.
func storePrivacyLists(ctx context.Context, tx pgx.Tx, p privacySeed) error {
	if _, err := tx.Exec(ctx, `DELETE FROM command_privacy_scopes`); err != nil {
		return fmt.Errorf("clear the scope descriptions: %w", err)
	}
	for i, s := range p.scopes {
		if _, err := tx.Exec(ctx, `INSERT INTO command_privacy_scopes (item, position, info) VALUES ($1, $2, $3)`, s.Item, i+1, s.Info); err != nil {
			return fmt.Errorf("scope item %s: %w", s.Item, err)
		}
	}
	if _, err := tx.Exec(ctx, `DELETE FROM command_privacy_tenants`); err != nil {
		return fmt.Errorf("clear the tenant filter: %w", err)
	}
	for i, name := range p.tenants {
		if _, err := tx.Exec(ctx, `INSERT INTO command_privacy_tenants (position, name) VALUES ($1, $2)`, i+1, name); err != nil {
			return fmt.Errorf("tenant %s: %w", name, err)
		}
	}
	return nil
}

// bringPrivacyForward stores what the sample shows beyond its records, for the moment's month.
func bringPrivacyForward(ctx context.Context, tx pgx.Tx, p privacySeed) error {
	if _, err := tx.Exec(ctx, `DELETE FROM maple_brought_forward WHERE page = $1`, command.PrivacyForwardPage); err != nil {
		return fmt.Errorf("clear the register's figures brought forward: %w", err)
	}
	eat := time.FixedZone("EAT", 3*60*60)
	local := p.now.In(eat)
	first := time.Date(local.Year(), local.Month(), 1, 0, 0, 0, 0, eat)
	records, err := command.PrivacyOf(ctx, dbgen.New(tx), p.now, first, first.AddDate(0, 1, 0))
	if err != nil {
		return err
	}
	for measure, amount := range p.forward(records) {
		if _, err := tx.Exec(ctx, `INSERT INTO maple_brought_forward (page, measure, period, amount) VALUES ($1, $2, 'all', $3)`,
			command.PrivacyForwardPage, measure, amount); err != nil {
			return fmt.Errorf("bring forward %s: %w", measure, err)
		}
	}
	return nil
}
