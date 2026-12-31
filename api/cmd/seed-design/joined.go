package main

import (
	"context"
	"fmt"

	"github.com/jackc/pgx/v5/pgconn"
)

// joinedBeforeTheWork says that the sample's learners were in their classes before the term's work was set. Seeding
// enrols them on the day it runs, and work due before a learner joined is not work they failed to hand in, so without
// this nobody on a sample teacher's page would be behind. Every new enrolment moves back by the same 90 days, so whose
// class came last stays as it was; one already that old is left alone, so seeding again moves nothing twice.
func joinedBeforeTheWork(ctx context.Context, db interface {
	Exec(context.Context, string, ...any) (pgconn.CommandTag, error)
}) error {
	if _, err := db.Exec(ctx, `UPDATE classes_classenrollment SET enrolled_at = enrolled_at - interval '90 days' WHERE enrolled_at > now() - interval '60 days'`); err != nil {
		return fmt.Errorf("say when the sample's learners joined: %w", err)
	}
	return nil
}
