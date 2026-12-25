package command

// Maple Command › Security › Audit Logs' controls. Seeing the log's emails and IP addresses unmasked and exporting it
// each need a written reason, and each is itself recorded in the log, by the signed-in admin, linked into the chain
// after the newest event; the integrity check recomputes every fingerprint against the stored records.

import (
	"context"
	"fmt"
	"net"
	"net/http"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

const (
	// minRevealReason and minExportReason are the design's shortest reasons (ReasonModal, canExport).
	minRevealReason = 5
	minExportReason = 10
	maxAuditReason  = 200
	maxExportCount  = 1_000_000
	maxAgent        = 200
	auditAdminRole  = "Global Admin"
	revealAction    = "Viewed unmasked audit data"
	exportAction    = "Exported audit logs"
)

type auditExportAnswer struct {
	Ref string `json:"ref"`
}

type auditCheck struct {
	OK       bool   `json:"ok"`
	Count    int    `json:"count"`
	LastHash string `json:"last_hash"`
	BrokenAt string `json:"broken_at"`
}

// readReason reads a reason of at least min characters, the shortest the design accepts.
func readReason(r *http.Request, min int, body any, reason func() string) error {
	if httpx.DecodeJSON(r, body) != nil {
		return refused{http.StatusBadRequest, "invalid", "Send the reason as JSON."}
	}
	text := strings.TrimSpace(reason())
	if len([]rune(text)) < min {
		return refused{http.StatusBadRequest, "reason_needed", fmt.Sprintf("Say why you need it (at least %d characters).", min)}
	}
	if len([]rune(text)) > maxAuditReason {
		return refused{http.StatusBadRequest, "reason_too_long", "Keep the reason under 200 characters."}
	}
	return nil
}

// revealAudit records why the admin needs the log unmasked, then answers it unmasked.
func (h *Handler) revealAudit(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Reason string `json:"reason"`
	}
	if err := readReason(r, minRevealReason, &body, func() string { return body.Reason }); err != nil {
		fail(w, "reveal audit", err)
		return
	}
	if _, _, ok := securityRange(r.URL.Query().Get("from"), r.URL.Query().Get("to"), time.Now().In(eat)); !ok {
		httpx.WriteError(w, http.StatusBadRequest, "bad_range", "Choose a range from one day to another, as 2026-10-01.")
		return
	}
	if _, err := h.recordAudit(r, revealAction, strings.TrimSpace(body.Reason)); err != nil {
		fail(w, "reveal audit", err)
		return
	}
	if page, ok := h.auditFor(w, r, false); ok {
		httpx.WriteJSON(w, http.StatusOK, page)
	}
}

// exportAudit records an export of the events the admin has chosen, with why; the app saves them, masked.
func (h *Handler) exportAudit(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Reason string `json:"reason"`
		Count  int    `json:"count"`
	}
	if err := readReason(r, minExportReason, &body, func() string { return body.Reason }); err != nil {
		fail(w, "export audit", err)
		return
	}
	if body.Count < 0 || body.Count > maxExportCount {
		httpx.WriteError(w, http.StatusBadRequest, "bad_count", "Say how many events are exported.")
		return
	}
	ref, err := h.recordAudit(r, exportAction, fmt.Sprintf("%d events", body.Count))
	if err != nil {
		fail(w, "export audit", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, auditExportAnswer{Ref: ref})
}

// recordAudit links what the signed-in admin did on the log into the chain after its newest event.
func (h *Handler) recordAudit(r *http.Request, action, resource string) (string, error) {
	var ref string
	err := h.inTx(r.Context(), func(q *dbgen.Queries) error {
		var err error
		ref, err = appendAudit(q, r, "Security", action, resource)
		return err
	})
	return ref, err
}

// appendAudit links an event by the signed-in admin into the chain after its newest event, inside the caller's
// transaction, so what was done and its record commit together.
func appendAudit(q *dbgen.Queries, r *http.Request, kind, action, resource string) (string, error) {
	if err := q.LockAuditLog(r.Context()); err != nil {
		return "", fmt.Errorf("lock the log: %w", err)
	}
	last, err := q.AuditLast(r.Context())
	if err != nil {
		return "", fmt.Errorf("the log's newest event: %w", err)
	}
	actor, err := auditActor(r.Context(), q, r)
	if err != nil {
		return "", err
	}
	prev := last.Hash
	if prev == "" {
		prev = ChainGenesis
	}
	n := last.N + 1
	ref := fmt.Sprintf("log_%d", n)
	at := time.Now().Truncate(time.Second)
	return ref, q.AddAuditEvent(r.Context(), dbgen.AddAuditEventParams{
		N: n, Ref: ref, At: stamp(at), Actor: actor.FullName, Email: actor.Email, Role: auditAdminRole, Tenant: "-", Kind: kind,
		Action: action, Resource: resource, Ip: clientIP(r), Severity: "High", Agent: clip(r.UserAgent(), maxAgent),
		Hash: ChainHash(prev, ref, at, actor.FullName, action), PrevHash: prev,
	})
}

func auditActor(ctx context.Context, q *dbgen.Queries, r *http.Request) (dbgen.AuditActorRow, error) {
	a, err := q.AuditActor(ctx, identity.UserFrom(r.Context()).ID)
	if err != nil {
		return dbgen.AuditActorRow{}, fmt.Errorf("the admin: %w", err)
	}
	if strings.TrimSpace(a.FullName) == "" {
		a.FullName = "A Maple admin"
	}
	return a, nil
}

// clientIP is the address the request came from (the proxy's forwarded address where the server trusts it).
func clientIP(r *http.Request) string {
	host, _, err := net.SplitHostPort(r.RemoteAddr)
	if err != nil {
		return clip(r.RemoteAddr, maxAgent)
	}
	return host
}

func clip(text string, max int) string {
	runes := []rune(text)
	if len(runes) > max {
		return string(runes[:max])
	}
	return text
}

// checkAudit recomputes the chain over the stored events, oldest first.
func (h *Handler) checkAudit(w http.ResponseWriter, r *http.Request) {
	rows, err := dbgen.New(h.pool).AuditChain(r.Context())
	if err != nil {
		fail(w, "check audit", fmt.Errorf("the chain: %w", err))
		return
	}
	links := make([]ChainLink, len(rows))
	for i, e := range rows {
		links[i] = ChainLink{Ref: e.Ref, At: e.At.Time, User: e.Actor, Action: e.Action, Hash: e.Hash, PrevHash: e.PrevHash}
	}
	answer := auditCheck{Count: len(links)}
	answer.BrokenAt, answer.OK = VerifyChain(links)
	if len(links) > 0 {
		answer.LastHash = links[len(links)-1].Hash
	}
	httpx.WriteJSON(w, http.StatusOK, answer)
}

// RecordAudit links what the signed-in admin did into the platform's log, for Command pages kept in other packages.
// It runs in the caller's transaction, so the action and its record commit together.
func RecordAudit(tx pgx.Tx, r *http.Request, kind, action, resource string) (string, error) {
	return appendAudit(dbgen.New(tx), r, kind, action, resource)
}
