// Package ledgerlock recognises the database refusing a journal dated inside a school's closed financial period
// (migration 00132), so every module that posts can answer it as a conflict rather than a server error.
package ledgerlock

import (
	"errors"

	"github.com/jackc/pgx/v5/pgconn"
)

// Code is the error code the API answers a refused posting with.
const Code = "period_closed"

// Detail is what the person is told.
const Detail = "That day falls in a closed financial period. Choose a later day, or ask the head teacher to reopen the period."

// Closed reports whether err is the database refusing a journal dated inside a closed financial period.
func Closed(err error) bool {
	var pg *pgconn.PgError
	return errors.As(err, &pg) && pg.Code == "P0001" && pg.Message == Code
}
