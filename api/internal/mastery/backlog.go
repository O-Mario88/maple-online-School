package mastery

import (
	"context"
	"errors"
	"fmt"
	"log/slog"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

const (
	// How long an event may wait before Maple's staff are told, on System Operations in Maple Command.
	behindAfterMinutes = 10
	analyticsService   = "Learning analytics"
	behindTitle        = "Marks are waiting to update learners' progress"
	maple              = "Maple"
)

// reportBacklog opens an incident when events have waited longer than behindAfterMinutes, and resolves it once none
// has. One is open at a time, and an admin may move it on by hand meanwhile. It names no learner.
func reportBacklog(ctx context.Context, pool *pgxpool.Pool) error {
	return pgx.BeginFunc(ctx, pool, func(tx pgx.Tx) error {
		// Two servers' dispatchers take turns, so they cannot both open one.
		if _, err := tx.Exec(ctx, `SELECT pg_advisory_xact_lock(hashtext('analytics-backlog'))`); err != nil {
			return fmt.Errorf("wait for the backlog's turn: %w", err)
		}
		var waiting int
		if err := tx.QueryRow(ctx, `
			SELECT count(*) FROM analytics_processing_events
			WHERE status = 'pending' AND attempts > 0 AND occurred_at < now() - $1::int * interval '1 minute'`, behindAfterMinutes).Scan(&waiting); err != nil {
			return fmt.Errorf("count waiting events: %w", err)
		}
		var open int64
		var status string
		err := tx.QueryRow(ctx, `SELECT id, status FROM command_ops_incidents WHERE service = $1 AND title = $2 AND status <> 'Resolved' LIMIT 1`,
			analyticsService, behindTitle).Scan(&open, &status)
		if err != nil && !errors.Is(err, pgx.ErrNoRows) {
			return fmt.Errorf("find the open incident: %w", err)
		}
		switch {
		case waiting > 0 && open == 0:
			slog.Error("mastery outbox: analytics are behind", "events_waiting", waiting)
			return openIncident(ctx, tx)
		case waiting == 0 && open != 0:
			return resolveIncident(ctx, tx, open, status)
		}
		return nil
	})
}

// openIncident puts the incident at the head of the list, with the reference after the last one.
func openIncident(ctx context.Context, tx pgx.Tx) error {
	if _, err := tx.Exec(ctx, `
		INSERT INTO command_ops_incidents (ref, position, severity, title, service, started_at, status)
		SELECT 'INC-' || COALESCE(max(substring(ref FROM '^INC-(\d{1,9})$')::int), 0) + 1, COALESCE(min(position), 1) - 1,
		       'Warning', $1, $2, now(), 'Investigating'
		FROM command_ops_incidents`, behindTitle, analyticsService); err != nil {
		return fmt.Errorf("open the incident: %w", err)
	}
	return nil
}

func resolveIncident(ctx context.Context, tx pgx.Tx, id int64, from string) error {
	if _, err := tx.Exec(ctx, `UPDATE command_ops_incidents SET status = 'Resolved' WHERE id = $1`, id); err != nil {
		return fmt.Errorf("resolve the incident: %w", err)
	}
	if _, err := tx.Exec(ctx, `INSERT INTO command_ops_incident_steps (incident_id, from_status, to_status, by_name) VALUES ($1, $2, 'Resolved', $3)`,
		id, from, maple); err != nil {
		return fmt.Errorf("record how the incident ended: %w", err)
	}
	return nil
}
