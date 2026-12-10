package access

import (
	"context"
	"fmt"
	"slices"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

// WeeklyLiveClasses is how many live classes a learner joins each week after the free month when
// neither their plan nor their school's has live classes. Every plan includes it (mirrors
// mobile/src/lib/access/free.ts).
const WeeklyLiveClasses = 2

// LiveLimitMessage is what a learner sees once the week's free live classes are used.
var LiveLimitMessage = fmt.Sprintf("You've joined your %d free live classes this week. Choose a pass with live classes to join more, or join again from Monday.", WeeklyLiveClasses)

// liveTier is the lowest plan level with every live class (the live room needs Pro).
const liveTier = "pro"

var tierRank = map[string]int{"basic": 1, "pro": 2, "premium": 3}

// opensLive reports whether a standing opens every live class: the free month, or a plan at Pro or above.
func opensLive(s Standing) bool {
	return s.Phase == "trial" || (s.Phase == "paid" && tierRank[s.Tier] >= tierRank[liveTier])
}

// weekStart is the Monday of the Kampala week that t falls in.
func weekStart(t time.Time) time.Time {
	day := dateOnly(t.In(schoolZone))
	return day.AddDate(0, 0, -((int(day.Weekday()) + 6) % 7))
}

// LiveClass is a live class a learner joins: a school class's live session or one of Maple's open classes.
type LiveClass struct {
	Kind string // "session" or "open"
	ID   int64
}

// SessionClass and OpenClass name the two kinds of live class.
func SessionClass(id int64) LiveClass { return LiveClass{Kind: "session", ID: id} }
func OpenClass(id int64) LiveClass    { return LiveClass{Kind: "open", ID: id} }

// LiveAllowance decides whether a learner may join a live class, and keeps count of the free ones.
type LiveAllowance struct {
	pool  *pgxpool.Pool
	store *PostgresStore
}

func NewLiveAllowance(pool *pgxpool.Pool) *LiveAllowance {
	return &LiveAllowance{pool: pool, store: NewPostgresStore(pool)}
}

// AdmitLive reports whether the learner may join the class. Their own plan, or the plan of a school
// they're in a class at, opens every live class in its free month or at Pro; otherwise the join counts
// toward the week's free classes, and a class already joined this week counts once.
func (a *LiveAllowance) AdmitLive(ctx context.Context, learner int64, class LiveClass) (bool, error) {
	now := time.Now().In(schoolZone)
	admitted, err := a.plansOpenLive(ctx, learner, now)
	if err == nil && !admitted {
		admitted, err = a.countJoin(ctx, learner, class, weekStart(now))
	}
	if err != nil || !admitted {
		return false, err
	}
	return true, a.recordIfPaying(ctx, learner, class, now)
}

// recordIfPaying records a learner who pays for their own plan as a B2C attendee of the class, which weighs its
// teacher's share of the live teacher pool (ledger.LiveWeights). Free-month and school learners are not recorded.
func (a *LiveAllowance) recordIfPaying(ctx context.Context, learner int64, class LiveClass, now time.Time) error {
	own, err := a.store.PersonSubscription(ctx, "learner", learner)
	if err != nil {
		return fmt.Errorf("learner plan: %w", err)
	}
	if standingOn(own, now).Phase != "paid" {
		return nil
	}
	if err := a.store.q.RecordB2CLiveAttendance(ctx, dbgen.RecordB2CLiveAttendanceParams{UserID: learner, Kind: class.Kind, ClassID: class.ID}); err != nil {
		return fmt.Errorf("record attendance: %w", err)
	}
	return nil
}

func (a *LiveAllowance) plansOpenLive(ctx context.Context, learner int64, now time.Time) (bool, error) {
	own, err := a.store.PersonSubscription(ctx, "learner", learner)
	if err != nil {
		return false, fmt.Errorf("learner plan: %w", err)
	}
	if opensLive(standingOn(own, now)) {
		return true, nil
	}
	schools, err := a.store.q.LearnerSchools(ctx, learner)
	if err != nil {
		return false, fmt.Errorf("learner schools: %w", err)
	}
	for _, school := range schools {
		theirs, err := a.store.SchoolSubscription(ctx, school)
		if err != nil {
			return false, fmt.Errorf("school plan: %w", err)
		}
		if opensLive(standingOn(theirs, now)) {
			return true, nil
		}
	}
	return false, nil
}

func (a *LiveAllowance) countJoin(ctx context.Context, learner int64, class LiveClass, week time.Time) (bool, error) {
	admitted := false
	err := pgx.BeginFunc(ctx, a.pool, func(tx pgx.Tx) error {
		q := dbgen.New(tx)
		if err := q.LockLiveWeek(ctx, learner); err != nil {
			return fmt.Errorf("lock week: %w", err)
		}
		monday := pgtype.Date{Time: week, Valid: true}
		joined, err := q.LiveJoinsInWeek(ctx, dbgen.LiveJoinsInWeekParams{UserID: learner, WeekStart: monday})
		if err != nil {
			return fmt.Errorf("load week: %w", err)
		}
		again := slices.Contains(joined, dbgen.LiveJoinsInWeekRow{Kind: class.Kind, ClassID: class.ID})
		if !again && len(joined) >= WeeklyLiveClasses {
			return nil
		}
		admitted = true
		return q.RecordLiveJoin(ctx, dbgen.RecordLiveJoinParams{UserID: learner, WeekStart: monday, Kind: class.Kind, ClassID: class.ID})
	})
	if err != nil {
		return false, err
	}
	return admitted, nil
}
