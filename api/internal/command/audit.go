package command

// Maple Command › Security › Audit Logs (GET /api/v1/command/security/audit/): the log's events in the range asked
// (the latest event's month by default), newest in the chain first, each with its fingerprint and the one before it,
// and the fuller record some keep; emails and IP addresses masked. Its tiles count the range's events, the critical
// ones, the privileged (critical or high), the reads and exports of data and the sign-ins, plus what was brought
// forward from before the records (maple_brought_forward, page "audit"), with each tile's change from the month before.

import (
	"context"
	"fmt"
	"net/http"
	"strings"
	"time"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

const (
	auditPath = securityPath + "audit/"
	// AuditForwardPage is where the log's figures from before its records are brought forward.
	AuditForwardPage = "audit"
)

// AuditMeasures are the log's tiles, each counted from the records plus what was brought forward, with its change.
var AuditMeasures = []string{"total", "critical", "admin", "data_access", "auth"}

type AuditStep struct {
	At    time.Time `json:"at"`
	Label string    `json:"label"`
	By    string    `json:"by"`
}

type AuditRelated struct {
	At    time.Time `json:"at"`
	Label string    `json:"label"`
	Who   string    `json:"who"`
}

type AuditDetail struct {
	At        time.Time      `json:"at"`
	IPPlace   string         `json:"ip_place"`
	Field     string         `json:"field"`
	Before    string         `json:"before"`
	After     string         `json:"after"`
	Reference string         `json:"reference"`
	Details   string         `json:"details"`
	Steps     []AuditStep    `json:"steps"`
	Related   []AuditRelated `json:"related"`
}

type AuditEvent struct {
	N        int32        `json:"n"`
	Ref      string       `json:"ref"`
	At       time.Time    `json:"at"`
	Actor    string       `json:"actor"`
	Email    string       `json:"email"`
	Photo    *string      `json:"photo"`
	Role     string       `json:"role"`
	Tenant   string       `json:"tenant"`
	Kind     string       `json:"kind"`
	Action   string       `json:"action"`
	Resource string       `json:"resource"`
	IP       string       `json:"ip"`
	Severity string       `json:"severity"`
	Agent    string       `json:"agent"`
	Hash     string       `json:"hash"`
	PrevHash string       `json:"prev_hash"`
	Detail   *AuditDetail `json:"detail"`
}

type AuditPage struct {
	AsOf    time.Time        `json:"as_of"`
	From    string           `json:"from"`
	To      string           `json:"to"`
	Figures map[string]int64 `json:"figures"`
	Changes map[string]int64 `json:"changes"`
	Masked  bool             `json:"masked"`
	Events  []AuditEvent     `json:"events"`
	// Users and Tenants are the people and schools the log's filters offer.
	Users   []string `json:"users"`
	Tenants []string `json:"tenants"`
}

func (h *Handler) auditLog(w http.ResponseWriter, r *http.Request) {
	page, ok := h.auditFor(w, r, true)
	if ok {
		httpx.WriteJSON(w, http.StatusOK, page)
	}
}

// auditFor reads the page for the range asked, with what was brought forward; it has answered when not ok.
func (h *Handler) auditFor(w http.ResponseWriter, r *http.Request, masked bool) (AuditPage, bool) {
	q := dbgen.New(h.pool)
	latest, err := q.SecurityAsOf(r.Context())
	if err != nil {
		fail(w, "audit", fmt.Errorf("latest event: %w", err))
		return AuditPage{}, false
	}
	from, until, ok := securityRange(r.URL.Query().Get("from"), r.URL.Query().Get("to"), latest.Time.In(eat))
	if !ok {
		httpx.WriteError(w, http.StatusBadRequest, "bad_range", "Choose a range from one day to another, as 2026-10-01.")
		return AuditPage{}, false
	}
	page, err := AuditOf(r.Context(), q, latest.Time, from, until, masked)
	if err != nil {
		fail(w, "audit", err)
		return AuditPage{}, false
	}
	fwd, err := q.MapleBroughtForward(r.Context(), AuditForwardPage)
	if err != nil {
		fail(w, "audit", fmt.Errorf("brought forward: %w", err))
		return AuditPage{}, false
	}
	f := forwardFrom(fwd)
	for _, m := range AuditMeasures {
		page.Figures[m] += f.get(m, allPeriods)
		page.Changes[m] = f.get("change:"+m, allPeriods)
	}
	return page, true
}

// AuditOf is the page from its records alone.
func AuditOf(ctx context.Context, q *dbgen.Queries, asOf, from, until time.Time, masked bool) (AuditPage, error) {
	page := AuditPage{AsOf: asOf, From: from.Format(dayLayout), To: until.AddDate(0, 0, -1).Format(dayLayout), Masked: masked,
		Figures: map[string]int64{}, Changes: map[string]int64{}, Users: []string{}, Tenants: []string{}}
	counts, err := q.AuditCounts(ctx, dbgen.AuditCountsParams{Since: stamp(from), Until: stamp(until)})
	if err != nil {
		return AuditPage{}, fmt.Errorf("audit counts: %w", err)
	}
	page.Figures["total"], page.Figures["critical"], page.Figures["admin"] = counts.Total, counts.Critical, counts.Admin
	page.Figures["data_access"], page.Figures["auth"] = counts.DataAccess, counts.Auth
	if page.Events, err = auditEvents(ctx, q, from, until, masked); err != nil {
		return AuditPage{}, err
	}
	filters, err := q.AuditFilters(ctx)
	if err != nil {
		return AuditPage{}, fmt.Errorf("audit filters: %w", err)
	}
	for _, f := range filters {
		if f.Kind == "user" {
			page.Users = append(page.Users, f.Name)
		} else {
			page.Tenants = append(page.Tenants, f.Name)
		}
	}
	return page, nil
}

func auditEvents(ctx context.Context, q *dbgen.Queries, from, until time.Time, masked bool) ([]AuditEvent, error) {
	rows, err := q.AuditEvents(ctx, dbgen.AuditEventsParams{Since: stamp(from), Until: stamp(until)})
	if err != nil {
		return nil, fmt.Errorf("audit events: %w", err)
	}
	ids := make([]int64, len(rows))
	for i, e := range rows {
		ids[i] = e.ID
	}
	details, err := auditDetails(ctx, q, ids, masked)
	if err != nil {
		return nil, err
	}
	out := make([]AuditEvent, len(rows))
	for i, e := range rows {
		out[i] = AuditEvent{N: e.N, Ref: e.Ref, At: e.At.Time, Actor: e.Actor, Email: maskedEmail(e.Email, masked), Photo: photoURL(e.PhotoKey),
			Role: e.Role, Tenant: e.Tenant, Kind: e.Kind, Action: e.Action, Resource: maskedEmail(e.Resource, masked), IP: maskedIP(e.Ip, masked),
			Severity: e.Severity, Agent: e.Agent, Hash: e.Hash, PrevHash: e.PrevHash, Detail: details[e.ID]}
	}
	return out, nil
}

func auditDetails(ctx context.Context, q *dbgen.Queries, ids []int64, masked bool) (map[int64]*AuditDetail, error) {
	rows, err := q.AuditDetails(ctx, ids)
	if err != nil {
		return nil, fmt.Errorf("audit details: %w", err)
	}
	out := map[int64]*AuditDetail{}
	for _, d := range rows {
		out[d.EventID] = &AuditDetail{At: d.At.Time, IPPlace: d.IpPlace, Field: d.ChangeField, Before: d.ChangeBefore, After: d.ChangeAfter,
			Reference: d.Reference, Details: d.Details, Steps: []AuditStep{}, Related: []AuditRelated{}}
	}
	steps, err := q.AuditDetailSteps(ctx, ids)
	if err != nil {
		return nil, fmt.Errorf("audit detail steps: %w", err)
	}
	for _, s := range steps {
		if d := out[s.EventID]; d != nil {
			d.Steps = append(d.Steps, AuditStep{At: s.At.Time, Label: s.Label, By: s.ByName})
		}
	}
	related, err := q.AuditDetailRelated(ctx, ids)
	if err != nil {
		return nil, fmt.Errorf("audit related events: %w", err)
	}
	for _, x := range related {
		if d := out[x.EventID]; d != nil {
			d.Related = append(d.Related, AuditRelated{At: x.At.Time, Label: x.Label, Who: maskedEmail(x.Who, masked)})
		}
	}
	return out, nil
}

// maskedEmail masks anything written as an email while the log is masked.
func maskedEmail(text string, masked bool) string {
	if !masked || !strings.Contains(text, "@") {
		return text
	}
	return MaskEmail(text)
}

func maskedIP(ip string, masked bool) string {
	if !masked {
		return ip
	}
	return MaskIP(ip)
}
