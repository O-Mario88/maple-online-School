// Package cellmeter counts how the cell of Maple's servers this API runs in is answering: requests, the time they took
// and how many failed, a row a minute. Maple Command's Regions page reads whether each cell is healthy from the rows.
package cellmeter

import (
	"context"
	"fmt"
	"log/slog"
	"net/http"
	"slices"
	"strings"
	"sync"
	"time"

	"github.com/go-chi/chi/v5/middleware"
	"github.com/jackc/pgx/v5/pgxpool"
)

const (
	// healthPath is asked by machines, so it would make a quiet cell look fast.
	healthPath = "/api/health/"
	// kept is how long rows are held.
	kept = 90 * 24 * time.Hour
	// lastWrite is how long the row of a server that is stopping may take.
	lastWrite = 3 * time.Second
)

// Cells are the regions Maple's servers run in.
var Cells = []string{"ea", "wa", "za", "eu"}

// Known is whether a cell is one of Maple's.
func Known(cell string) bool { return slices.Contains(Cells, cell) }

type minute struct{ requests, totalMS, failed int64 }

// Meter counts one server's requests between writes. Several servers of one cell add to the same minute.
type Meter struct {
	cell string
	now  func() time.Time

	mu  sync.Mutex
	was minute
}

// New is a meter for a cell.
func New(cell string) *Meter { return &Meter{cell: cell, now: time.Now} }

// Count is middleware that times each request. One that failed answered 500 or more.
func (m *Meter) Count(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if strings.HasPrefix(r.URL.Path, healthPath) {
			next.ServeHTTP(w, r)
			return
		}
		began, ww := m.now(), middleware.NewWrapResponseWriter(w, r.ProtoMajor)
		defer func() {
			m.mu.Lock()
			defer m.mu.Unlock()
			m.was.requests++
			m.was.totalMS += m.now().Sub(began).Milliseconds()
			if ww.Status() >= http.StatusInternalServerError {
				m.was.failed++
			}
		}()
		next.ServeHTTP(ww, r)
	})
}

func (m *Meter) take() minute {
	m.mu.Lock()
	defer m.mu.Unlock()
	was := m.was
	m.was = minute{}
	return was
}

func (m *Meter) giveBack(x minute) {
	m.mu.Lock()
	defer m.mu.Unlock()
	m.was = minute{m.was.requests + x.requests, m.was.totalMS + x.totalMS, m.was.failed + x.failed}
}

// Write adds what was counted since the last write to this minute's row; what can't be written waits for the next.
func (m *Meter) Write(ctx context.Context, pool *pgxpool.Pool) error {
	x, at := m.take(), m.now().UTC().Truncate(time.Minute)
	_, err := pool.Exec(ctx, `INSERT INTO cell_readings (cell, at, requests, total_ms, failed) VALUES ($1, $2, $3, $4, $5)
		ON CONFLICT (cell, at) DO UPDATE SET requests = cell_readings.requests + EXCLUDED.requests,
			total_ms = cell_readings.total_ms + EXCLUDED.total_ms, failed = cell_readings.failed + EXCLUDED.failed`,
		m.cell, at, x.requests, x.totalMS, x.failed)
	if err != nil {
		m.giveBack(x)
		return fmt.Errorf("cell reading: %w", err)
	}
	if _, err := pool.Exec(ctx, `DELETE FROM cell_readings WHERE cell = $1 AND at < $2`, m.cell, at.Add(-kept)); err != nil {
		return fmt.Errorf("old cell readings: %w", err)
	}
	return nil
}

// Run writes a row a minute until ctx ends, and what was counted since at the end.
func (m *Meter) Run(ctx context.Context, pool *pgxpool.Pool) {
	tick := time.NewTicker(time.Minute)
	defer tick.Stop()
	for {
		if err := m.Write(ctx, pool); err != nil && ctx.Err() == nil {
			slog.Error("cellmeter: write", "cell", m.cell, "err", err)
		}
		select {
		case <-ctx.Done():
			last, cancel := context.WithTimeout(context.WithoutCancel(ctx), lastWrite)
			defer cancel()
			if err := m.Write(last, pool); err != nil {
				slog.Error("cellmeter: last write", "cell", m.cell, "err", err)
			}
			return
		case <-tick.C:
		}
	}
}
