package command

// Maple Command › Security › Data Requests: the privacy requests submitted in a range, newest first, with what was
// decided on each and by whom; the tiles and tabs counted from them plus what Maple counted before these records
// (brought forward, page "privacy"); the scope items' descriptions and the schools the tenant filter offers. The rules
// for deciding are the design's: nothing leaves Maple before the requester (and, for a learner, the guardian) is
// verified; a deletion starts and keeps what the law holds; an export or access request finishes with a download
// window of 72 hours; a rejection needs its reason; a decided request stays decided.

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
	privacyPath = securityPath + "requests/"
	// PrivacyForwardPage names the page's figures brought forward.
	PrivacyForwardPage = "privacy"
	// PrivacyCountedAt is when the figures brought forward were counted (Unix seconds).
	PrivacyCountedAt  = "counted_at"
	privacyLinkWindow = 72 * time.Hour
	maxPrivacyNote    = 2000

	requestCompleted = "Completed"
	requestRejected  = "Rejected"
)

// PrivacyFigures are the tiles; PrivacyTabs the tabs by kind ("other" is only ever brought forward).
var (
	PrivacyFigures = []string{"total", "pending", "processing", "completed", "rejected"}
	PrivacyTabs    = []string{"export", "deletion", "access", "correction", "other"}
)

// legalHoldsByItem are the records the law says to keep even when an account is deleted, and why.
var legalHoldsByItem = map[string]string{
	"Payment History":      "Financial records kept 7 years (tax law)",
	"Exam Results":         "Official results kept for certificate verification",
	"Safeguarding Reports": "Kept until the case is closed plus 6 years",
}

type PrivacyHold struct {
	Item string `json:"item"`
	Why  string `json:"why"`
}

type PrivacyScope struct {
	Item string `json:"item"`
	Info string `json:"info"`
}

type PrivacyRequest struct {
	N                  int32         `json:"n"`
	Ref                string        `json:"ref"`
	Name               string        `json:"name"`
	Email              string        `json:"email"`
	Photo              *string       `json:"photo"`
	Kind               string        `json:"kind"`
	Subject            string        `json:"subject"`
	Reason             string        `json:"reason"`
	Tenant             string        `json:"tenant"`
	SubmittedAt        time.Time     `json:"submitted_at"`
	Due                string        `json:"due"`
	Status             string        `json:"status"`
	Minor              bool          `json:"minor"`
	IdentityVerified   bool          `json:"identity_verified"`
	GuardianVerified   bool          `json:"guardian_verified"`
	Scope              []string      `json:"scope"`
	Holds              []PrivacyHold `json:"holds"`
	Retained           []string      `json:"retained"`
	RequestedBy        string        `json:"requested_by"`
	Flag               string        `json:"flag"`
	Country            string        `json:"country"`
	IP                 string        `json:"ip"`
	Reference          string        `json:"reference"`
	Notes              string        `json:"notes"`
	Note               string        `json:"note"`
	LinkExpires        *time.Time    `json:"link_expires"`
	DecidedAt          *time.Time    `json:"decided_at"`
	DecidedBy          string        `json:"decided_by"`
	IdentityVerifiedBy string        `json:"identity_verified_by"`
	GuardianVerifiedBy string        `json:"guardian_verified_by"`
}

type PrivacyPage struct {
	AsOf     time.Time        `json:"as_of"`
	From     string           `json:"from"`
	To       string           `json:"to"`
	Figures  map[string]int64 `json:"figures"`
	Changes  map[string]int64 `json:"changes"`
	Tabs     map[string]int64 `json:"tabs"`
	Tenants  []string         `json:"tenants"`
	Scopes   []PrivacyScope   `json:"scopes"`
	Requests []PrivacyRequest `json:"requests"`
}

// privacyState is what a decision reads and changes on a request.
type privacyState struct {
	Ref, Kind, Status                         string
	Minor, IdentityVerified, GuardianVerified bool
	Scope, Retained                           []string
	Note                                      string
	LinkExpires                               *time.Time
}

func requestDecided(status string) bool {
	return status == requestCompleted || status == requestRejected
}

// releaseBlock is why the request's data can't leave Maple yet, or "" when it can.
func releaseBlock(r privacyState) string {
	if !r.IdentityVerified {
		return "Verify the requester’s identity first."
	}
	if r.Minor && !r.GuardianVerified {
		return "This involves a minor: verify the parent or guardian and their link to the learner first."
	}
	return ""
}

// legalHolds are the scope's items the law keeps, in the scope's order.
func legalHolds(scope []string) []PrivacyHold {
	holds := []PrivacyHold{}
	for _, item := range scope {
		if why, ok := legalHoldsByItem[item]; ok {
			holds = append(holds, PrivacyHold{Item: item, Why: why})
		}
	}
	return holds
}

// decide applies one decision (approve, reject or info) at now, or says why it is refused.
func decide(r privacyState, action, note string, now time.Time) (privacyState, *refused) {
	if requestDecided(r.Status) {
		return r, &refused{http.StatusConflict, "decided", fmt.Sprintf("%s is already %s.", r.Ref, strings.ToLower(r.Status))}
	}
	note = strings.TrimSpace(note)
	if len([]rune(note)) > maxPrivacyNote {
		return r, &refused{http.StatusBadRequest, "note_too_long", "Keep it under 2,000 characters."}
	}
	switch action {
	case "reject":
		if note == "" {
			return r, &refused{http.StatusBadRequest, "reason_needed", "Give a reason; it is kept with the request and in the audit trail."}
		}
		r.Status, r.Note = requestRejected, note
	case "info":
		if note == "" {
			return r, &refused{http.StatusBadRequest, "note_needed", "Say what you need from the requester."}
		}
		r.Status, r.Note = "Under Review", note
	case "approve":
		return approve(r, now)
	default:
		return r, &refused{http.StatusBadRequest, "invalid", "Approve, reject or ask for more information."}
	}
	return r, nil
}

// approve releases the request once it may: a deletion starts, keeping the legal holds; anything else finishes, with
// a download window unless it is a correction.
func approve(r privacyState, now time.Time) (privacyState, *refused) {
	if block := releaseBlock(r); block != "" {
		return r, &refused{http.StatusConflict, "not_verified", block}
	}
	if r.Kind == "Deletion" {
		if r.Status == "Processing" {
			return r, &refused{http.StatusConflict, "processing", fmt.Sprintf("%s is already being deleted.", r.Ref)}
		}
		r.Status, r.Retained = "Processing", []string{}
		for _, h := range legalHolds(r.Scope) {
			r.Retained = append(r.Retained, h.Item)
		}
		return r, nil
	}
	r.Status = requestCompleted
	if r.Kind != "Correction" {
		expires := now.Add(privacyLinkWindow)
		r.LinkExpires = &expires
	}
	return r, nil
}

// verify marks the requester's identity or the guardian as checked, or says why it can't.
func verify(r privacyState, what string) (privacyState, *refused) {
	if requestDecided(r.Status) {
		return r, &refused{http.StatusConflict, "decided", fmt.Sprintf("%s is already %s.", r.Ref, strings.ToLower(r.Status))}
	}
	switch what {
	case "identity":
		if r.IdentityVerified {
			return r, &refused{http.StatusConflict, "already_verified", "The requester’s identity is already verified."}
		}
		r.IdentityVerified = true
	case "guardian":
		if !r.Minor {
			return r, &refused{http.StatusBadRequest, "no_minor", "This request involves no minor, so there is no guardian to verify."}
		}
		if r.GuardianVerified {
			return r, &refused{http.StatusConflict, "already_verified", "The parent or guardian is already verified."}
		}
		r.GuardianVerified = true
	default:
		return r, &refused{http.StatusBadRequest, "invalid", "Verify the identity or the guardian."}
	}
	return r, nil
}

// privacyCounts tallies the records: the tiles by status (a request under review still awaits action, so it counts as
// pending) and the tabs by kind.
func privacyCounts(reqs []PrivacyRequest) map[string]int64 {
	c := map[string]int64{"tab:other": 0}
	for _, r := range reqs {
		c["total"]++
		switch r.Status {
		case "Pending", "Under Review":
			c["pending"]++
		case "Processing":
			c["processing"]++
		case requestCompleted:
			c["completed"]++
		case requestRejected:
			c["rejected"]++
		}
		c["tab:"+strings.ToLower(r.Kind)]++
	}
	return c
}

func (h *Handler) privacyDesk(w http.ResponseWriter, r *http.Request) {
	q := dbgen.New(h.pool)
	fwd, err := q.MapleBroughtForward(r.Context(), PrivacyForwardPage)
	if err != nil {
		fail(w, "data requests", fmt.Errorf("brought forward: %w", err))
		return
	}
	f := forwardFrom(fwd)
	asOf, err := privacyAsOf(r.Context(), q, f)
	if err != nil {
		fail(w, "data requests", err)
		return
	}
	from, until, ok := securityRange(r.URL.Query().Get("from"), r.URL.Query().Get("to"), asOf.In(eat))
	if !ok {
		httpx.WriteError(w, http.StatusBadRequest, "bad_range", "Choose a range from one day to another, as 2026-10-01.")
		return
	}
	page, err := PrivacyOf(r.Context(), q, asOf, from, until)
	if err != nil {
		fail(w, "data requests", err)
		return
	}
	for _, m := range PrivacyFigures {
		page.Figures[m] += f.get(m, allPeriods)
		page.Changes[m] = f.get("change:"+m, allPeriods)
	}
	for _, m := range PrivacyTabs {
		page.Tabs[m] += f.get("tab:"+m, allPeriods)
	}
	httpx.WriteJSON(w, http.StatusOK, page)
}

// privacyAsOf is the later of the latest request submitted or decided and when the figures brought forward were counted.
func privacyAsOf(ctx context.Context, q *dbgen.Queries, f forwardOf) (time.Time, error) {
	latest, err := q.PrivacyLatest(ctx)
	if err != nil {
		return time.Time{}, fmt.Errorf("the latest request: %w", err)
	}
	asOf := latest.Time
	if counted := f.get(PrivacyCountedAt, allPeriods); counted > 0 && time.Unix(counted, 0).After(asOf) {
		asOf = time.Unix(counted, 0)
	}
	if asOf.IsZero() {
		asOf = time.Now()
	}
	return asOf.UTC(), nil
}

// PrivacyOf is the page from its records alone.
func PrivacyOf(ctx context.Context, q *dbgen.Queries, asOf, from, until time.Time) (PrivacyPage, error) {
	rows, err := q.PrivacyRequests(ctx, dbgen.PrivacyRequestsParams{Since: stamp(from), Until: stamp(until)})
	if err != nil {
		return PrivacyPage{}, fmt.Errorf("privacy requests: %w", err)
	}
	page := PrivacyPage{AsOf: asOf, From: from.Format(dayLayout), To: until.AddDate(0, 0, -1).Format(dayLayout),
		Figures: map[string]int64{}, Changes: map[string]int64{}, Tabs: map[string]int64{}, Tenants: []string{}, Scopes: []PrivacyScope{},
		Requests: make([]PrivacyRequest, len(rows))}
	for i, r := range rows {
		page.Requests[i] = privacyRequest(r)
	}
	counts := privacyCounts(page.Requests)
	for _, m := range PrivacyFigures {
		page.Figures[m] = counts[m]
	}
	for _, m := range PrivacyTabs {
		page.Tabs[m] = counts["tab:"+m]
	}
	tenants, err := q.PrivacyTenants(ctx)
	if err != nil {
		return PrivacyPage{}, fmt.Errorf("tenant filter: %w", err)
	}
	page.Tenants = append(page.Tenants, tenants...)
	scopes, err := q.PrivacyScopes(ctx)
	if err != nil {
		return PrivacyPage{}, fmt.Errorf("scope items: %w", err)
	}
	for _, s := range scopes {
		page.Scopes = append(page.Scopes, PrivacyScope{Item: s.Item, Info: s.Info})
	}
	return page, nil
}

func privacyRequest(r dbgen.CommandPrivacyRequest) PrivacyRequest {
	out := PrivacyRequest{N: r.Position, Ref: r.Ref, Name: r.Name, Email: r.Email, Photo: photoURL(r.PhotoKey), Kind: r.Kind, Subject: r.Subject,
		Reason: r.Reason, Tenant: r.Tenant, SubmittedAt: r.SubmittedAt.Time, Due: r.Due.Time.Format(dayLayout), Status: r.Status, Minor: r.Minor,
		IdentityVerified: r.IdentityVerified, GuardianVerified: r.GuardianVerified, Scope: nonNil(r.Scope), Holds: legalHolds(r.Scope),
		Retained: nonNil(r.Retained), RequestedBy: r.RequestedBy, Flag: r.Flag, Country: r.Country, IP: r.Ip, Reference: r.Reference, Notes: r.Notes,
		Note: r.DecisionNote, DecidedBy: r.DecidedBy, IdentityVerifiedBy: r.IdentityVerifiedBy, GuardianVerifiedBy: r.GuardianVerifiedBy}
	if r.LinkExpires.Valid {
		t := r.LinkExpires.Time
		out.LinkExpires = &t
	}
	if r.DecidedAt.Valid {
		t := r.DecidedAt.Time
		out.DecidedAt = &t
	}
	return out
}

func nonNil(items []string) []string {
	if items == nil {
		return []string{}
	}
	return items
}
