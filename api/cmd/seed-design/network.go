package main

import (
	"fmt"

	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/network/sample"
)

// seedNetwork lists the School Network's six sample schools (the designs' Lakeview, Riverside and
// the rest) with their profiles, exam centres and vacancies, the same rows `go run ./cmd/seed-network`
// adds to a development database.
func (s *seeder) seedNetwork() error {
	err := pgx.BeginFunc(s.ctx, s.pool, func(tx pgx.Tx) error {
		_, err := tx.Exec(s.ctx, sample.SQL)
		return err
	})
	if err != nil {
		return fmt.Errorf("school network sample schools: %w", err)
	}
	return nil
}
