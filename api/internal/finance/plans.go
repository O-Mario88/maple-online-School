package finance

import (
	"context"
	"errors"
	"fmt"
	"github.com/O-Mario88/maple-online-School/api/internal/finaccess"
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

// Installment is one step of a term's payment plan: by DueDate, Percent more of each invoice is due.
type Installment struct {
	ID       int64  `json:"id"`
	School   int64  `json:"school"`
	Term     int64  `json:"term"`
	Position int    `json:"position"`
	Title    string `json:"title"`
	DueDate  string `json:"due_date"`
	Percent  int    `json:"percent"`
}

// NewInstallment is a checked step of a plan being set.
type NewInstallment struct {
	Title   string
	Due     time.Time
	Percent int
}

const (
	maxInstallments = 12
	maxPlanTitle    = 80
	wholePlan       = 100
)

type installmentInput struct {
	Title   string `json:"title"`
	DueDate string `json:"due_date"`
	Percent int    `json:"percent"`
}

// checkPlan validates a plan: up to 12 steps, each titled and dated, falling due in order, their
// shares adding up to the whole invoice. An empty plan is valid (it clears the plan).
func checkPlan(items []installmentInput) ([]NewInstallment, string) {
	if len(items) > maxInstallments {
		return nil, "A plan has at most 12 installments."
	}
	out := make([]NewInstallment, 0, len(items))
	total := 0
	for i, it := range items {
		title := strings.TrimSpace(it.Title)
		if title == "" || len(title) > maxPlanTitle {
			return nil, "Give each installment a name, for example First Installment."
		}
		due, err := time.Parse(time.DateOnly, it.DueDate)
		if err != nil {
			return nil, "Each installment's due_date must look like 2026-12-01."
		}
		if it.Percent < 1 || it.Percent > wholePlan {
			return nil, "Each installment is a share from 1% to 100%."
		}
		if i > 0 && !due.After(out[i-1].Due) {
			return nil, "Installments fall due in order, each after the one before."
		}
		total += it.Percent
		out = append(out, NewInstallment{Title: title, Due: due, Percent: it.Percent})
	}
	if len(out) > 0 && total != wholePlan {
		return nil, fmt.Sprintf("The installments add up to %d%%; they must add up to 100%%.", total)
	}
	return out, ""
}

func toInstallment(r dbgen.FinInstallment) Installment {
	return Installment{
		ID: r.ID, School: r.SchoolID, Term: r.TermID, Position: int(r.Position), Title: r.Title,
		DueDate: r.DueDate.Time.Format(time.DateOnly), Percent: int(r.Percent),
	}
}

// Installments lists a school's plans, one term's when term is given, in order.
func (s *PostgresStore) Installments(ctx context.Context, school int64, term *int64) ([]Installment, error) {
	rows, err := s.q.SchoolInstallments(ctx, dbgen.SchoolInstallmentsParams{SchoolID: school, TermID: id(term)})
	if err != nil {
		return nil, fmt.Errorf("list installments: %w", err)
	}
	out := make([]Installment, 0, len(rows))
	for _, r := range rows {
		out = append(out, toInstallment(r))
	}
	return out, nil
}

// SetInstallments replaces one term's plan in a single step.
func (s *PostgresStore) SetInstallments(ctx context.Context, school, term int64, items []NewInstallment) ([]Installment, error) {
	err := pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		q := s.q.WithTx(tx)
		if err := q.ClearInstallments(ctx, dbgen.ClearInstallmentsParams{SchoolID: school, TermID: term}); err != nil {
			return fmt.Errorf("clear installments: %w", err)
		}
		for i, it := range items {
			err := q.AddInstallment(ctx, dbgen.AddInstallmentParams{
				SchoolID: school, TermID: term, Position: int32(i + 1), Title: it.Title,
				DueDate: pgtype.Date{Time: it.Due, Valid: true}, Percent: int32(it.Percent),
			})
			if err != nil {
				return fmt.Errorf("add installment: %w", err)
			}
		}
		return nil
	})
	if err != nil {
		return nil, err
	}
	return s.Installments(ctx, school, &term)
}

// TermSchool is the school a term belongs to.
func (s *PostgresStore) TermSchool(ctx context.Context, term int64) (int64, error) {
	school, err := s.q.TermSchool(ctx, term)
	if errors.Is(err, pgx.ErrNoRows) {
		return 0, ErrNotFound
	}
	return school, err
}

func (h *Handler) listInstallments(w http.ResponseWriter, r *http.Request) {
	v, ok := h.viewer(w, r)
	if !ok {
		return
	}
	school, ok := h.schoolParam(w, r, v)
	if !ok {
		return
	}
	var term *int64
	if t, err := strconv.ParseInt(r.URL.Query().Get("term"), 10, 64); err == nil && t > 0 {
		term = &t
	}
	plan, err := h.store.Installments(r.Context(), school, term)
	if err != nil {
		serverError(w, "list installments", err)
		return
	}
	writeAll(w, plan, len(plan))
}

// setInstallments replaces a term's plan (finance staff). An empty list clears it.
func (h *Handler) setInstallments(w http.ResponseWriter, r *http.Request) {
	v, ok := h.viewer(w, r)
	if !ok {
		return
	}
	var in struct {
		School int64              `json:"school"`
		Term   int64              `json:"term"`
		Items  []installmentInput `json:"items"`
	}
	if err := httpx.DecodeJSON(r, &in); err != nil || in.School <= 0 || in.Term <= 0 {
		badRequest(w, "Send the school, the term and the plan's items.")
		return
	}
	if !v.can(in.School, finaccess.Create) {
		forbidden(w, "Only the school's finance staff set its installment plan.")
		return
	}
	if school, err := h.store.TermSchool(r.Context(), in.Term); err != nil || school != in.School {
		badRequest(w, "That term isn't one of this school's.")
		return
	}
	items, problem := checkPlan(in.Items)
	if problem != "" {
		badRequest(w, problem)
		return
	}
	plan, err := h.store.SetInstallments(r.Context(), in.School, in.Term, items)
	if err != nil {
		serverError(w, "set installments", err)
		return
	}
	writeAll(w, plan, len(plan))
}
