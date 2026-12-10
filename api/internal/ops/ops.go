// Package ops is Maple's operational layer (docs/audits/maple-platform-quality/18-operational-ai.md):
// what Maple works out for teachers, school leaders, counselors and parents. Students never reach it:
// every /api/v1/ops/* request from a student answers 403, whatever the path. Phase 1 is Module A,
// struggling-student detection, scored deterministically (risk.go) by a nightly sweep; Module B turns
// that risk into recommendations a person accepts or dismisses (recommend.go).
package ops

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"slices"
	"strconv"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/inbox"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
	"github.com/O-Mario88/maple-online-School/api/internal/roles"
	"github.com/O-Mario88/maple-online-School/api/internal/tutoring"
)

const prefix = "/api/v1/ops"

var (
	tiers = []string{"low", "watch", "high", "critical"}
	// ErrNotFound is a snapshot that doesn't exist or isn't the viewer's to see.
	ErrNotFound = errors.New("not found")
)

// Summary is what a sweep did: learners scored, learners newly raised to high or critical, and new
// recommendations for the teachers and parents of learners at watch or worse.
type Summary struct {
	Scored      int `json:"scored"`
	Raised      int `json:"raised"`
	Recommended int `json:"recommended"`
}

type Person struct {
	ID   int64  `json:"id"`
	Name string `json:"name"`
}

// Snapshot is a learner's current risk as a teacher or leader sees it.
type Snapshot struct {
	ID         int64           `json:"id"`
	School     Person          `json:"school"`
	Student    Person          `json:"student"`
	Score      int16           `json:"score"`
	Tier       string          `json:"tier"`
	Drivers    json.RawMessage `json:"drivers"`
	Status     string          `json:"status"`
	ComputedAt time.Time       `json:"computed_at"`
}

type Store interface {
	Snapshots(ctx context.Context, viewer int64, minTier string) ([]Snapshot, error)
	SetStatus(ctx context.Context, viewer, id int64, status string) error
	Recommendations(ctx context.Context, viewer int64, status string) ([]Recommendation, error)
	Accept(ctx context.Context, viewer, id, chosenTutor int64, pay tutoring.Pay) (map[string]any, error)
	Dismiss(ctx context.Context, viewer, id int64) error
}

type PostgresStore struct {
	pool    *pgxpool.Pool
	charger Charger
}

// Charger sends a tutoring booking's waiting payment to its provider (tutoring.PostgresStore).
type Charger interface {
	StartCharge(ctx context.Context, booking int64) error
}

func NewPostgresStore(pool *pgxpool.Pool) *PostgresStore { return &PostgresStore{pool: pool} }

// WithCharger sets who sends a parent's tutoring payment to its provider once the booking is made.
func (s *PostgresStore) WithCharger(c Charger) *PostgresStore {
	s.charger = c
	return s
}

func rank(tier string) int { return slices.Index(tiers, tier) }

// raised is a move into high or critical from a lower tier (or from no snapshot at all).
func raised(previous, current string) bool {
	return rank(current) >= rank("high") && rank(current) > rank(previous)
}

// Sweep scores every learner at every school as of asOf.
func (s *PostgresStore) Sweep(ctx context.Context, asOf time.Time) (Summary, error) {
	schools, err := dbgen.New(s.pool).OpsSchools(ctx)
	if err != nil {
		return Summary{}, fmt.Errorf("schools to sweep: %w", err)
	}
	var total Summary
	for _, school := range schools {
		sum, err := s.SweepSchool(ctx, school, asOf)
		if err != nil {
			return total, fmt.Errorf("school %d: %w", school, err)
		}
		total.Scored += sum.Scored
		total.Raised += sum.Raised
		total.Recommended += sum.Recommended
	}
	return total, nil
}

// SweepSchool scores a school's active learners, tells their teachers and leaders about each one who
// rose to high or critical risk, and turns the risk of every learner at watch or worse into
// recommendations for their teachers and parents (recommend.go).
func (s *PostgresStore) SweepSchool(ctx context.Context, school int64, asOf time.Time) (Summary, error) {
	var sum Summary
	err := pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		q := dbgen.New(tx)
		at := pgtype.Timestamptz{Time: asOf, Valid: true}
		rows, err := q.RiskMetrics(ctx, dbgen.RiskMetricsParams{School: school, AsOf: at})
		if err != nil {
			return fmt.Errorf("risk metrics: %w", err)
		}
		metrics := make([]Metrics, len(rows))
		for i, r := range rows {
			metrics[i] = Metrics{
				RecentAvg: r.RecentAvg, RecentN: r.RecentN, BaselineAvg: r.BaselineAvg, BaselineN: r.BaselineN,
				RegisterDays: r.RegisterDays, AbsentDays: r.AbsentDays, LateDays: r.LateDays,
				DueCount: r.DueCount, MissingCount: r.MissingCount, LateCount: r.LateCount, TopicPcts: r.TopicPcts,
			}
		}
		med, hasMedian := median(metrics)
		for i, r := range rows {
			risk := Score(metrics[i], med, hasMedian)
			up, err := store(ctx, q, school, r.StudentID, risk, asOf)
			if err != nil {
				return err
			}
			sum.Scored++
			if raised(up.PreviousTier, risk.Tier) {
				sum.Raised++
				if err := alert(ctx, q, school, r.StudentID, r.StudentName, risk); err != nil {
					return err
				}
			}
			if rank(risk.Tier) >= rank("watch") {
				n, err := recommend(ctx, q, school, r.StudentID, risk, at)
				if err != nil {
					return err
				}
				sum.Recommended += n
			}
		}
		return nil
	})
	return sum, err
}

func store(ctx context.Context, q *dbgen.Queries, school, student int64, risk Risk, asOf time.Time) (dbgen.UpsertRiskSnapshotRow, error) {
	drivers, err := json.Marshal(risk.Drivers)
	if err != nil {
		return dbgen.UpsertRiskSnapshotRow{}, fmt.Errorf("drivers: %w", err)
	}
	up, err := q.UpsertRiskSnapshot(ctx, dbgen.UpsertRiskSnapshotParams{
		TenantID: school, StudentID: student, RiskScore: int16(risk.Score), RiskTier: risk.Tier,
		DriversJson: drivers, ComputedAt: pgtype.Timestamptz{Time: asOf, Valid: true},
	})
	if err != nil {
		return up, fmt.Errorf("store risk for %d: %w", student, err)
	}
	return up, nil
}

// why is the drivers in a sentence, from the recorded numbers only.
func why(d Drivers) string {
	var parts []string
	if d.Assessment.Points > 0 {
		parts = append(parts, fmt.Sprintf("recent marks average %.0f%%", d.Assessment.RecentAvg))
	}
	if d.Attendance.Points > 0 {
		parts = append(parts, fmt.Sprintf("absent %d and late %d of %d days", d.Attendance.Absent, d.Attendance.Late, d.Attendance.Days))
	}
	if d.Submissions.Points > 0 {
		parts = append(parts, fmt.Sprintf("%d of %d pieces of work missing and %d late", d.Submissions.Missing, d.Submissions.Due, d.Submissions.Late))
	}
	if d.Topics.Points > 0 {
		parts = append(parts, fmt.Sprintf("%d topic tests failed in a row", d.Topics.FailingStreak))
	}
	return strings.Join(parts, "; ")
}

func alert(ctx context.Context, q *dbgen.Queries, school, student int64, name string, risk Risk) error {
	people, err := q.RiskAlertRecipients(ctx, dbgen.RiskAlertRecipientsParams{School: school, Student: student, LeaderRoles: roles.Leaders})
	if err != nil {
		return fmt.Errorf("alert recipients: %w", err)
	}
	note := inbox.Note{
		Kind:  "risk_alert",
		Title: name + " may be struggling",
		Body:  fmt.Sprintf("Risk is now %s (%d/100): %s.", risk.Tier, risk.Score, why(risk.Drivers)),
		Link:  "/",
	}
	for _, p := range people {
		if err := inbox.Notify(ctx, q, p, note); err != nil {
			return err
		}
	}
	return nil
}

func (s *PostgresStore) ledSchools(ctx context.Context, q *dbgen.Queries, viewer int64) ([]int64, error) {
	ids, err := q.StaffSchoolIDs(ctx, dbgen.StaffSchoolIDsParams{UserID: viewer, StaffRoles: roles.Leaders})
	if err != nil {
		return nil, fmt.Errorf("schools led: %w", err)
	}
	if ids == nil {
		ids = []int64{}
	}
	return ids, nil
}

// Snapshots are the open and acknowledged snapshots the viewer may see, at minTier or worse.
func (s *PostgresStore) Snapshots(ctx context.Context, viewer int64, minTier string) ([]Snapshot, error) {
	q := dbgen.New(s.pool)
	led, err := s.ledSchools(ctx, q, viewer)
	if err != nil {
		return nil, err
	}
	rows, err := q.RiskSnapshotsFor(ctx, dbgen.RiskSnapshotsForParams{LedSchools: led, Viewer: viewer, MinTier: minTier})
	if err != nil {
		return nil, fmt.Errorf("risk snapshots: %w", err)
	}
	out := make([]Snapshot, 0, len(rows))
	for _, r := range rows {
		out = append(out, Snapshot{
			ID: r.ID, School: Person{ID: r.TenantID, Name: r.SchoolName}, Student: Person{ID: r.StudentID, Name: r.StudentName},
			Score: r.RiskScore, Tier: r.RiskTier, Drivers: r.DriversJson, Status: r.Status, ComputedAt: r.ComputedAt.Time,
		})
	}
	return out, nil
}

// SetStatus acknowledges or resolves a snapshot the viewer may see.
func (s *PostgresStore) SetStatus(ctx context.Context, viewer, id int64, status string) error {
	q := dbgen.New(s.pool)
	led, err := s.ledSchools(ctx, q, viewer)
	if err != nil {
		return err
	}
	n, err := q.SetRiskStatus(ctx, dbgen.SetRiskStatusParams{Status: status, Viewer: pgtype.Int8{Int64: viewer, Valid: true}, ID: id, LedSchools: led})
	if err != nil {
		return fmt.Errorf("set risk status: %w", err)
	}
	if n == 0 {
		return ErrNotFound
	}
	return nil
}

// ---- handler -------------------------------------------------------------------

type Handler struct {
	store       Store
	requireUser func(http.Handler) http.Handler
}

func NewHandler(store Store, requireUser func(http.Handler) http.Handler) *Handler {
	return &Handler{store: store, requireUser: requireUser}
}

// noStudents is the boundary: nothing under /api/v1/ops answers a student.
func noStudents(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if identity.UserFrom(r.Context()).Role == "student" {
			httpx.WriteError(w, http.StatusForbidden, "permission_denied", "This is for school staff and parents.")
			return
		}
		next.ServeHTTP(w, r)
	})
}

func notFound(w http.ResponseWriter, _ *http.Request) {
	httpx.WriteError(w, http.StatusNotFound, "not_found", "Not found.")
}

func (h *Handler) Mount(r chi.Router) {
	r.Route(prefix, func(r chi.Router) {
		r.Use(h.requireUser, noStudents)
		r.Get("/risk/", h.risk)
		r.Post("/risk/{id}/acknowledge/", h.setStatus("acknowledged"))
		r.Post("/risk/{id}/resolve/", h.setStatus("resolved"))
		r.Get("/recommendations/", h.recommendations)
		r.Post("/recommendations/{id}/accept/", h.accept)
		r.Post("/recommendations/{id}/dismiss/", h.dismiss)
		r.HandleFunc("/", notFound)
		r.HandleFunc("/*", notFound)
	})
}

func serverError(w http.ResponseWriter, action string, err error) {
	slog.Error("ops: "+action, "err", err)
	httpx.WriteError(w, http.StatusInternalServerError, "server_error", "Something went wrong. Please try again.")
}

func (h *Handler) risk(w http.ResponseWriter, r *http.Request) {
	tier := r.URL.Query().Get("tier")
	if tier == "" {
		tier = "watch"
	}
	if !slices.Contains(tiers, tier) {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Tier must be low, watch, high or critical.")
		return
	}
	list, err := h.store.Snapshots(r.Context(), identity.UserFrom(r.Context()).ID, tier)
	if err != nil {
		serverError(w, "risk snapshots", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"count": len(list), "next": nil, "previous": nil, "results": list})
}

func (h *Handler) setStatus(status string) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		id, err := strconv.ParseInt(chi.URLParam(r, "id"), 10, 64)
		if err != nil || id <= 0 {
			notFound(w, r)
			return
		}
		err = h.store.SetStatus(r.Context(), identity.UserFrom(r.Context()).ID, id, status)
		switch {
		case errors.Is(err, ErrNotFound):
			notFound(w, r)
		case err != nil:
			serverError(w, "set risk status", err)
		default:
			httpx.WriteJSON(w, http.StatusOK, map[string]any{"id": id, "status": status})
		}
	}
}

var recStatuses = []string{"pending", "accepted", "dismissed"}

func (h *Handler) recommendations(w http.ResponseWriter, r *http.Request) {
	status := r.URL.Query().Get("status")
	if status == "" {
		status = "pending"
	}
	if !slices.Contains(recStatuses, status) {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Status must be pending, accepted or dismissed.")
		return
	}
	list, err := h.store.Recommendations(r.Context(), identity.UserFrom(r.Context()).ID, status)
	if err != nil {
		serverError(w, "recommendations", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"count": len(list), "next": nil, "previous": nil, "results": list})
}

func recID(r *http.Request) int64 {
	id, _ := strconv.ParseInt(chi.URLParam(r, "id"), 10, 64)
	return id
}

func (h *Handler) accept(w http.ResponseWriter, r *http.Request) {
	var in struct {
		Tutor int64 `json:"tutor"`
		tutoring.Pay
	}
	if r.ContentLength != 0 {
		if err := httpx.DecodeJSON(r, &in); err != nil {
			httpx.WriteError(w, http.StatusBadRequest, "invalid", "Send the tutor to book and how to pay, or nothing.")
			return
		}
	}
	outcome, err := h.store.Accept(r.Context(), identity.UserFrom(r.Context()).ID, recID(r), in.Tutor, in.Pay)
	switch {
	case errors.Is(err, ErrNotFound):
		notFound(w, r)
	case errors.Is(err, errChooseTutor):
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Choose one of the suggested tutors.")
	case errors.Is(err, errNotInClass):
		httpx.WriteError(w, http.StatusConflict, "not_in_class", "This learner isn't in one of your classes any more.")
	case errors.Is(err, tutoring.ErrNoTutor):
		httpx.WriteError(w, http.StatusConflict, "tutor_unavailable", "That tutor isn't taking sessions right now. Choose another.")
	case tutoring.IsInvalidPay(err):
		httpx.WriteError(w, http.StatusBadRequest, "invalid", err.Error())
	case errors.Is(err, tutoring.ErrNoProvider), errors.Is(err, tutoring.ErrChargeFailed):
		// The suggestion is accepted and the session booked; only the payment didn't start. It can be paid again.
		httpx.WriteJSON(w, http.StatusOK, map[string]any{"id": recID(r), "status": "accepted", "outcome": outcome,
			"payment": "failed", "detail": "The payment couldn't be started. Pay again from the session."})
	case err != nil:
		serverError(w, "accept recommendation", err)
	default:
		httpx.WriteJSON(w, http.StatusOK, map[string]any{"id": recID(r), "status": "accepted", "outcome": outcome})
	}
}

func (h *Handler) dismiss(w http.ResponseWriter, r *http.Request) {
	err := h.store.Dismiss(r.Context(), identity.UserFrom(r.Context()).ID, recID(r))
	switch {
	case errors.Is(err, ErrNotFound):
		notFound(w, r)
	case err != nil:
		serverError(w, "dismiss recommendation", err)
	default:
		httpx.WriteJSON(w, http.StatusOK, map[string]any{"id": recID(r), "status": "dismissed"})
	}
}
