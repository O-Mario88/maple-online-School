package command

// Maple Command › Security (GET /api/v1/command/security/): the dashboard of privileged actions, cross-tenant alerts,
// privacy requests and escalations, read from the day of the audit log's latest event. Its tiles count the records
// (critical and high events in the 30 days to that event, deletion requests still open, escalated tickets, the day's
// failed sign-ins and the alerts not yet resolved) plus what was brought forward from before them (maple_brought_forward,
// page "security"), which also keeps each tile's change from the month before and the admins' 2FA figures (Maple has
// no 2FA of its own yet). The alerts and the three feeds are those of the range asked (the latest event's month by
// default), with every alert not yet resolved.

import (
	"context"
	"fmt"
	"net/http"
	"time"

	"github.com/jackc/pgx/v5/pgtype"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
	"github.com/O-Mario88/maple-online-School/api/internal/site"
)

const (
	securityPath = "/api/v1/command/security/"
	// SecurityForwardPage is where the page's figures from before its records are brought forward.
	SecurityForwardPage = "security"
	// privilegedSpan is how far back the privileged actions tile counts.
	privilegedSpan = 30 * 24 * time.Hour
	dayLayout      = "2006-01-02"
	hoursInDay     = 24
)

// SecurityFigureMeasures are the tiles that count records plus what was brought forward.
var SecurityFigureMeasures = []string{"privileged", "erasure", "escalated", "failed_logins"}

// SecurityForwardOnly are the figures that come only from what was brought forward.
var SecurityForwardOnly = []string{"admins", "admins_without_2fa"}

// SecurityChangeMeasures are the tiles whose change from the month before the page shows.
var SecurityChangeMeasures = []string{"privileged", "escalated", "failed_logins"}

type SecurityStep struct {
	From string    `json:"from"`
	To   string    `json:"to"`
	Note string    `json:"note"`
	By   string    `json:"by"`
	At   time.Time `json:"at"`
}

type SecurityAlert struct {
	Ref      string         `json:"ref"`
	Title    string         `json:"title"`
	Detail   string         `json:"detail"`
	Tenants  string         `json:"tenants"`
	Table    string         `json:"table"`
	RaisedAt time.Time      `json:"raised_at"`
	Status   string         `json:"status"`
	Severity string         `json:"severity"`
	Note     string         `json:"note"`
	Trail    []SecurityStep `json:"trail"`
}

type RlsPolicy struct {
	Table           string `json:"table"`
	Enforced        bool   `json:"enforced"`
	CrossTenantRows int32  `json:"cross_tenant_rows"`
}

type RlsRun struct {
	At        time.Time `json:"at"`
	Scheduled bool      `json:"scheduled"`
	By        string    `json:"by"`
}

type PrivilegedEvent struct {
	Ref      string    `json:"ref"`
	At       time.Time `json:"at"`
	Actor    string    `json:"actor"`
	Photo    *string   `json:"photo"`
	Action   string    `json:"action"`
	Severity string    `json:"severity"`
}

type ErasureRequest struct {
	Ref     string  `json:"ref"`
	Name    string  `json:"name"`
	Photo   *string `json:"photo"`
	Kind    string  `json:"kind"`
	Subject string  `json:"subject"`
	Due     string  `json:"due"`
	Status  string  `json:"status"`
}

type EscalatedTicket struct {
	Ref      string  `json:"ref"`
	Subject  string  `json:"subject"`
	Category string  `json:"category"`
	Photo    *string `json:"photo"`
	Level    string  `json:"level"`
	Assignee string  `json:"assignee"`
	Status   string  `json:"status"`
}

type SecurityPage struct {
	AsOf    time.Time        `json:"as_of"`
	From    string           `json:"from"`
	To      string           `json:"to"`
	Figures map[string]int64 `json:"figures"`
	Changes map[string]int64 `json:"changes"`
	// Alerts are those raised in the range and every one not yet resolved, newest first.
	Alerts     []SecurityAlert   `json:"alerts"`
	Policies   []RlsPolicy       `json:"policies"`
	LastRun    *RlsRun           `json:"last_run"`
	Privileged []PrivilegedEvent `json:"privileged"`
	Erasure    []ErasureRequest  `json:"erasure"`
	Escalated  []EscalatedTicket `json:"escalated"`
	// FailedLogins are the failed sign-ins in each hour of the latest event's day.
	FailedLogins []int32 `json:"failed_logins"`
}

func (h *Handler) security(w http.ResponseWriter, r *http.Request) {
	q := dbgen.New(h.pool)
	latest, err := q.SecurityAsOf(r.Context())
	if err != nil {
		fail(w, "security", fmt.Errorf("latest event: %w", err))
		return
	}
	asOf := latest.Time
	from, to, ok := securityRange(r.URL.Query().Get("from"), r.URL.Query().Get("to"), asOf.In(eat))
	if !ok {
		httpx.WriteError(w, http.StatusBadRequest, "bad_range", "Choose a range from one day to another, as 2026-10-01.")
		return
	}
	page, err := SecurityOf(r.Context(), q, asOf, from, to)
	if err != nil {
		fail(w, "security", err)
		return
	}
	fwd, err := q.MapleBroughtForward(r.Context(), SecurityForwardPage)
	if err != nil {
		fail(w, "security", fmt.Errorf("brought forward: %w", err))
		return
	}
	f := forwardFrom(fwd)
	for _, m := range append(SecurityFigureMeasures, SecurityForwardOnly...) {
		page.Figures[m] += f.get(m, allPeriods)
	}
	for _, m := range SecurityChangeMeasures {
		page.Changes[m] = f.get("change:"+m, allPeriods)
	}
	httpx.WriteJSON(w, http.StatusOK, page)
}

// securityRange is the range asked, from the first day's start to the last day's end in Kampala, or the month of the
// latest event when none was asked.
func securityRange(fromDay, toDay string, asOf time.Time) (time.Time, time.Time, bool) {
	if fromDay == "" && toDay == "" {
		first := time.Date(asOf.Year(), asOf.Month(), 1, 0, 0, 0, 0, eat)
		return first, first.AddDate(0, 1, 0), true
	}
	from, err1 := time.ParseInLocation(dayLayout, fromDay, eat)
	to, err2 := time.ParseInLocation(dayLayout, toDay, eat)
	if err1 != nil || err2 != nil || to.Before(from) {
		return time.Time{}, time.Time{}, false
	}
	return from, to.AddDate(0, 0, 1), true
}

// SecurityOf is the page from its records alone.
func SecurityOf(ctx context.Context, q *dbgen.Queries, asOf, from, until time.Time) (SecurityPage, error) {
	page := SecurityPage{AsOf: asOf, From: from.Format(dayLayout), To: until.AddDate(0, 0, -1).Format(dayLayout), Figures: map[string]int64{}, Changes: map[string]int64{}}
	if err := securityFigures(ctx, q, asOf, &page); err != nil {
		return SecurityPage{}, err
	}
	var err error
	if page.Alerts, err = securityAlerts(ctx, q, from, until); err != nil {
		return SecurityPage{}, err
	}
	for _, a := range page.Alerts {
		if a.Status != alertResolved {
			page.Figures["open_alerts"]++
		}
	}
	if err := securityAudit(ctx, q, &page); err != nil {
		return SecurityPage{}, err
	}
	if err := securityFeeds(ctx, q, from, until, &page); err != nil {
		return SecurityPage{}, err
	}
	return page, nil
}

func stamp(t time.Time) pgtype.Timestamptz { return pgtype.Timestamptz{Time: t, Valid: true} }

// securityFigures counts the tiles' records and draws the latest event's day of failed sign-ins.
func securityFigures(ctx context.Context, q *dbgen.Queries, asOf time.Time, page *SecurityPage) error {
	privileged, err := q.SecurityPrivilegedCount(ctx, dbgen.SecurityPrivilegedCountParams{Since: stamp(asOf.Add(-privilegedSpan)), Until: stamp(asOf.Add(time.Second))})
	if err != nil {
		return fmt.Errorf("privileged events: %w", err)
	}
	erasure, err := q.PrivacyOpenDeletions(ctx)
	if err != nil {
		return fmt.Errorf("open deletions: %w", err)
	}
	escalated, err := q.TicketsEscalatedCount(ctx)
	if err != nil {
		return fmt.Errorf("escalated tickets: %w", err)
	}
	local := asOf.In(eat)
	day := time.Date(local.Year(), local.Month(), local.Day(), 0, 0, 0, 0, eat)
	hours, err := q.FailedLoginsBetween(ctx, dbgen.FailedLoginsBetweenParams{Since: stamp(day), Until: stamp(day.AddDate(0, 0, 1))})
	if err != nil {
		return fmt.Errorf("failed sign-ins: %w", err)
	}
	page.FailedLogins = make([]int32, hoursInDay)
	var failed int64
	for _, h := range hours {
		page.FailedLogins[int(h.Hour.Time.Sub(day)/time.Hour)] += h.Count
		failed += int64(h.Count)
	}
	page.Figures["privileged"], page.Figures["erasure"], page.Figures["escalated"], page.Figures["failed_logins"] = privileged, erasure, escalated, failed
	return nil
}

func securityAlerts(ctx context.Context, q *dbgen.Queries, from, until time.Time) ([]SecurityAlert, error) {
	rows, err := q.SecurityAlerts(ctx, dbgen.SecurityAlertsParams{Since: stamp(from), Until: stamp(until)})
	if err != nil {
		return nil, fmt.Errorf("alerts: %w", err)
	}
	ids := make([]int64, 0, len(rows))
	for _, a := range rows {
		ids = append(ids, a.ID)
	}
	steps, err := q.SecurityAlertSteps(ctx, ids)
	if err != nil {
		return nil, fmt.Errorf("alert steps: %w", err)
	}
	trails := map[int64][]SecurityStep{}
	for _, s := range steps {
		trails[s.AlertID] = append(trails[s.AlertID], SecurityStep{From: s.FromStatus, To: s.ToStatus, Note: s.Note, By: s.ByName, At: s.At.Time})
	}
	out := make([]SecurityAlert, 0, len(rows))
	for _, a := range rows {
		trail := trails[a.ID]
		if trail == nil {
			trail = []SecurityStep{}
		}
		out = append(out, SecurityAlert{Ref: a.Ref, Title: a.Title, Detail: a.Detail, Tenants: a.Tenants, Table: a.TableName, RaisedAt: a.RaisedAt.Time,
			Status: a.Status, Severity: a.Severity, Note: a.Note, Trail: trail})
	}
	return out, nil
}

func securityAudit(ctx context.Context, q *dbgen.Queries, page *SecurityPage) error {
	policies, err := q.RlsPolicies(ctx)
	if err != nil {
		return fmt.Errorf("policies: %w", err)
	}
	page.Policies = make([]RlsPolicy, 0, len(policies))
	for _, p := range policies {
		page.Policies = append(page.Policies, RlsPolicy{Table: p.TableName, Enforced: p.Enforced, CrossTenantRows: p.CrossTenantRows})
	}
	run, err := q.LatestRlsRun(ctx)
	if err == nil {
		page.LastRun = &RlsRun{At: run.At.Time, Scheduled: run.Scheduled, By: run.ByName}
		return nil
	}
	if isNoRows(err) {
		return nil
	}
	return fmt.Errorf("latest audit run: %w", err)
}

// photoURL is a stored photo's address, if it has one.
func photoURL(key string) *string {
	if !site.ValidAssetKey(key) {
		return nil
	}
	u := site.AssetURL(key)
	return &u
}

func securityFeeds(ctx context.Context, q *dbgen.Queries, from, until time.Time, page *SecurityPage) error {
	events, err := q.SecurityPrivileged(ctx, dbgen.SecurityPrivilegedParams{Since: stamp(from), Until: stamp(until)})
	if err != nil {
		return fmt.Errorf("privileged feed: %w", err)
	}
	page.Privileged = make([]PrivilegedEvent, 0, len(events))
	for _, e := range events {
		page.Privileged = append(page.Privileged, PrivilegedEvent{Ref: e.Ref, At: e.At.Time, Actor: e.Actor, Photo: photoURL(e.PhotoKey), Action: e.Action, Severity: e.Severity})
	}
	requests, err := q.PrivacyErasureFeed(ctx, dbgen.PrivacyErasureFeedParams{Since: stamp(from), Until: stamp(until)})
	if err != nil {
		return fmt.Errorf("erasure feed: %w", err)
	}
	page.Erasure = make([]ErasureRequest, 0, len(requests))
	for _, r := range requests {
		page.Erasure = append(page.Erasure, ErasureRequest{Ref: r.Ref, Name: r.Name, Photo: photoURL(r.PhotoKey), Kind: r.Kind, Subject: r.Subject, Due: r.Due.Time.Format(dayLayout), Status: r.Status})
	}
	tickets, err := q.TicketsEscalatedFeed(ctx, dbgen.TicketsEscalatedFeedParams{Since: stamp(from), Until: stamp(until)})
	if err != nil {
		return fmt.Errorf("escalated feed: %w", err)
	}
	page.Escalated = make([]EscalatedTicket, 0, len(tickets))
	for _, t := range tickets {
		page.Escalated = append(page.Escalated, EscalatedTicket{Ref: t.Ref, Subject: t.Subject, Category: t.Category, Photo: photoURL(t.PhotoKey), Level: t.Level, Assignee: t.Assignee, Status: t.Status})
	}
	return nil
}
