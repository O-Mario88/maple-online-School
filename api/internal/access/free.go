package access

import (
	"context"
	"fmt"
	"net/http"
	"slices"
	"strconv"
	"time"
	"unicode/utf8"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

// What the Free plan opens each month once the free month is over (mirrors mobile/src/lib/access/free.ts). Live classes
// are counted by the week in LiveAllowance, and every library book opens without a limit.
const (
	MonthlyLessons = 5
	MonthlyPapers  = 10
	maxItemName    = 80
)

var freeLimits = map[string]int{"lesson": MonthlyLessons, "paper": MonthlyPapers}

// FreeUse is what a learner has opened on the Free plan this month.
type FreeUse struct {
	Month  string   `json:"month"` // YYYY-MM
	Lesson []string `json:"lesson"`
	Paper  []string `json:"paper"`
	// SetPapers are the papers a teacher set: school work, open whatever the plan and never counted.
	SetPapers []string `json:"set_papers"`
}

func monthStart(t time.Time) time.Time {
	day := dateOnly(t.In(schoolZone))
	return day.AddDate(0, 0, 1-day.Day())
}

// FreeUse is what the learner has opened on the Free plan as of now.
func (s *PostgresStore) FreeUse(ctx context.Context, learner int64, now time.Time) (FreeUse, error) {
	return freeUse(ctx, s.q, learner, now)
}

func freeUse(ctx context.Context, q *dbgen.Queries, learner int64, now time.Time) (FreeUse, error) {
	month := monthStart(now)
	use := FreeUse{Month: month.Format("2006-01"), Lesson: []string{}, Paper: []string{}, SetPapers: []string{}}
	opened, err := q.FreeOpensInMonth(ctx, dbgen.FreeOpensInMonthParams{UserID: learner, Month: pgtype.Date{Time: month, Valid: true}})
	if err != nil {
		return use, fmt.Errorf("free opens: %w", err)
	}
	for _, o := range opened {
		if o.Kind == "lesson" {
			use.Lesson = append(use.Lesson, o.Item)
		} else {
			use.Paper = append(use.Paper, o.Item)
		}
	}
	set, err := q.PapersSetFor(ctx, learner)
	if err != nil {
		return use, fmt.Errorf("papers set: %w", err)
	}
	for _, p := range set {
		use.SetPapers = append(use.SetPapers, strconv.FormatInt(p, 10))
	}
	return use, nil
}

// OpenFree counts a lesson or paper the learner opens on the Free plan. One already opened this month, or a paper a
// teacher set, opens again without counting; opened is false once the month's are used.
func (s *PostgresStore) OpenFree(ctx context.Context, learner int64, kind, item string, now time.Time) (use FreeUse, opened bool, err error) {
	err = pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		q := dbgen.New(tx)
		if err := q.LockFreeMonth(ctx, learner); err != nil {
			return fmt.Errorf("lock month: %w", err)
		}
		var err error
		if use, err = freeUse(ctx, q, learner, now); err != nil {
			return err
		}
		had := &use.Lesson
		if kind == "paper" {
			had = &use.Paper
		}
		if slices.Contains(*had, item) || (kind == "paper" && slices.Contains(use.SetPapers, item)) {
			opened = true
			return nil
		}
		if len(*had) >= freeLimits[kind] {
			return nil
		}
		month := pgtype.Date{Time: monthStart(now), Valid: true}
		if err := q.RecordFreeOpen(ctx, dbgen.RecordFreeOpenParams{UserID: learner, Month: month, Kind: kind, Item: item}); err != nil {
			return fmt.Errorf("record open: %w", err)
		}
		*had, opened = append(*had, item), true
		return nil
	})
	return use, opened, err
}

// openFree is a learner opening a lesson or paper on the Free plan.
func (h *Handler) openFree(w http.ResponseWriter, r *http.Request) {
	user := identity.UserFrom(r.Context())
	if user.Role != personPayer["learner"] {
		httpx.WriteError(w, http.StatusForbidden, "forbidden", "Only a learner has a learner's plan.")
		return
	}
	var in struct {
		Kind string `json:"kind"`
		Item string `json:"item"`
	}
	if err := httpx.DecodeJSON(r, &in); err != nil || freeLimits[in.Kind] == 0 || in.Item == "" || utf8.RuneCountInString(in.Item) > maxItemName {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Send kind (lesson or paper) and the item opened.")
		return
	}
	use, opened, err := h.store.OpenFree(r.Context(), user.ID, in.Kind, in.Item, time.Now())
	switch {
	case err != nil:
		serverError(w, err)
	case !opened:
		httpx.WriteError(w, http.StatusConflict, "used_up", fmt.Sprintf("You've opened your %d free %ss this month. Choose a plan to open more, or come back next month.", freeLimits[in.Kind], in.Kind))
	default:
		httpx.WriteJSON(w, http.StatusOK, use)
	}
}
