package command

// What a Maple admin does on Trust & Safety: decide a teacher application (approve, block, ask for more information
// or escalate to the Safeguarding Team) under the Verification Queue's rules, take one on or note something on it;
// and decide a case on the other tabs with that tab's four decisions. The case rules are the design's: a closed case
// stays closed (it reopens through an appeal), and removing, restricting, upholding, overturning and dismissing a
// high-risk case need a reason the owner sees. Applications made on Maple are approved on their own record
// (internal/teachapply), and the School Network's posts are published or removed through its moderation
// (internal/netfeed).

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"strings"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
	"github.com/O-Mario88/maple-online-School/api/internal/teachercourses"
)

// caseNext is where each decision leaves a case.
var caseNext = map[string]string{
	"remove": "Removed", "fix": "Needs Review", "dismiss": "Resolved", "resolve": "Resolved", "escalate": "Under Investigation",
	"restrict": "Under Investigation", "uphold": "Upheld", "overturn": "Overturned", "requestInfo": "Open",
}

// caseActions are the four decisions each tab offers.
var caseActions = map[string][]string{
	"Subject Quality":    {"remove", "fix", "dismiss", "resolve"},
	"Copyright & IP":     {"remove", "requestInfo", "escalate", "dismiss"},
	"Minor Safeguarding": {"restrict", "requestInfo", "escalate", "resolve"},
	reportedContentTab:   {"remove", "fix", "escalate", "dismiss"},
	"Appeals":            {"uphold", "requestInfo", "escalate", "overturn"},
}

// caseNeedsReason are the decisions the owner must be told the reason for.
func caseNeedsReason(risk, action string) bool {
	switch action {
	case "remove", "restrict", "uphold", "overturn":
		return true
	case "dismiss":
		return risk == "High"
	}
	return false
}

func lockHubApplication(ctx context.Context, q *dbgen.Queries, ref string) (dbgen.LockHubApplicationRow, []ScreeningCheck, error) {
	if strings.HasPrefix(ref, mapleRefPrefix) {
		return dbgen.LockHubApplicationRow{}, nil, refused{http.StatusConflict, "maple_application",
			"Applications made on Maple are approved or declined on their own record; blocking, asking for more information, escalating, assigning and notes aren't available for them yet."}
	}
	a, err := q.LockHubApplication(ctx, ref)
	if errors.Is(err, pgx.ErrNoRows) {
		return a, nil, refused{http.StatusNotFound, "not_found", "There is no such application."}
	}
	if err != nil {
		return a, nil, fmt.Errorf("lock application: %w", err)
	}
	var results []HubResult
	if err := json.Unmarshal(a.Results, &results); err != nil {
		return a, nil, fmt.Errorf("application results: %w", err)
	}
	return a, hubChecks(results), nil
}

func (h *Handler) recordHub(ctx context.Context, q *dbgen.Queries, r *http.Request, id int64, action, note string, override bool) error {
	name, err := adminName(ctx, q, r)
	if err != nil {
		return err
	}
	if err := q.AddHubDecision(ctx, dbgen.AddHubDecisionParams{
		ApplicationID: id, Action: action, Note: note, Override: override, DecidedBy: userID(r), ByName: name,
	}); err != nil {
		return fmt.Errorf("record %s: %w", action, err)
	}
	return nil
}

// readDecision reads an action and its note, and answers the note or why it can't be used.
func readDecision(w http.ResponseWriter, r *http.Request) (string, string, bool) {
	var in struct {
		Action string `json:"action"`
		Note   string `json:"note"`
	}
	if !readNote(r, &in) {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Send the decision.")
		return "", "", false
	}
	note := strings.TrimSpace(in.Note)
	if len(note) > maxDecisionNote {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Keep the reason under 500 characters.")
		return "", "", false
	}
	return in.Action, note, true
}

func (h *Handler) decideHubApplication(w http.ResponseWriter, r *http.Request) {
	action, note, ok := readDecision(w, r)
	if !ok {
		return
	}
	var status string
	var override bool
	err := h.inTx(r.Context(), func(q *dbgen.Queries) error {
		a, checks, err := lockHubApplication(r.Context(), q, chi.URLParam(r, "ref"))
		if err != nil {
			return err
		}
		if override, err = decision(decidable{Name: a.Name, Status: a.Status, Safeguarding: "clear", Checks: checks}, action, note); err != nil {
			return err
		}
		status = nextStatus[action]
		if err := q.SetHubApplicationStatus(r.Context(), dbgen.SetHubApplicationStatusParams{ID: a.ID, Status: status}); err != nil {
			return fmt.Errorf("set status: %w", err)
		}
		return h.recordHub(r.Context(), q, r, a.ID, action, note, override)
	})
	if err != nil {
		fail(w, "decide application", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"status": status, "override": override})
}

// assignHubApplication gives the application to the signed-in admin.
func (h *Handler) assignHubApplication(w http.ResponseWriter, r *http.Request) {
	var name string
	err := h.inTx(r.Context(), func(q *dbgen.Queries) error {
		a, _, err := lockHubApplication(r.Context(), q, chi.URLParam(r, "ref"))
		if err != nil {
			return err
		}
		if err := q.AssignHubApplication(r.Context(), dbgen.AssignHubApplicationParams{ID: a.ID, AssignedTo: userID(r)}); err != nil {
			return fmt.Errorf("assign: %w", err)
		}
		if name, err = adminName(r.Context(), q, r); err != nil {
			return err
		}
		return h.recordHub(r.Context(), q, r, a.ID, "assign", "", false)
	})
	if err != nil {
		fail(w, "assign application", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"assigned_to": name})
}

// noteHubApplication adds a note to the application's audit trail.
func (h *Handler) noteHubApplication(w http.ResponseWriter, r *http.Request) {
	var in struct {
		Note string `json:"note"`
	}
	if !readNote(r, &in) {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Write the note.")
		return
	}
	note := strings.TrimSpace(in.Note)
	if note == "" || len(note) > maxDecisionNote {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Write a note of up to 500 characters.")
		return
	}
	err := h.inTx(r.Context(), func(q *dbgen.Queries) error {
		a, _, err := lockHubApplication(r.Context(), q, chi.URLParam(r, "ref"))
		if err != nil {
			return err
		}
		return h.recordHub(r.Context(), q, r, a.ID, "note", note, false)
	})
	if err != nil {
		fail(w, "note application", err)
		return
	}
	httpx.WriteJSON(w, http.StatusCreated, map[string]any{"note": note})
}

// caseDecision checks a decision on a case against its tab and the rules.
func caseDecision(c dbgen.LockTrustCaseRow, action, note string) error {
	allowed := false
	for _, a := range caseActions[c.Tab] {
		allowed = allowed || a == action
	}
	if !allowed {
		return refused{http.StatusBadRequest, "invalid", "That decision isn't one this tab offers."}
	}
	if !openCase(c.Status) {
		return refused{http.StatusConflict, "closed", fmt.Sprintf("%s is closed (%s). Reopen it through an appeal.", c.Ref, c.Status)}
	}
	if caseNeedsReason(c.Risk, action) && note == "" {
		return refused{http.StatusBadRequest, "reason_needed", "Give a reason: it is shared with the owner and kept in the audit log."}
	}
	return nil
}

func (h *Handler) decideTrustCase(w http.ResponseWriter, r *http.Request) {
	action, note, ok := readDecision(w, r)
	if !ok {
		return
	}
	ref := chi.URLParam(r, "ref")
	if strings.HasPrefix(ref, networkRefPrefix) {
		httpx.WriteError(w, http.StatusConflict, "network_post",
			"School Network posts are published or removed through the network's moderation; warning the author and escalating aren't available for them yet.")
		return
	}
	var status string
	err := pgx.BeginFunc(r.Context(), h.pool, func(tx pgx.Tx) error {
		q := dbgen.New(tx)
		c, err := q.LockTrustCase(r.Context(), ref)
		if errors.Is(err, pgx.ErrNoRows) {
			return refused{http.StatusNotFound, "not_found", "There is no such case."}
		}
		if err != nil {
			return fmt.Errorf("lock case: %w", err)
		}
		if err := caseDecision(c, action, note); err != nil {
			return err
		}
		status = caseNext[action]
		if err := q.SetTrustCase(r.Context(), dbgen.SetTrustCaseParams{ID: c.ID, Status: status, Note: note}); err != nil {
			return fmt.Errorf("set case: %w", err)
		}
		name, err := adminName(r.Context(), q, r)
		if err != nil {
			return err
		}
		if err := q.AddCaseDecision(r.Context(), dbgen.AddCaseDecisionParams{CaseID: c.ID, Action: action, Note: note, DecidedBy: userID(r), ByName: name}); err != nil {
			return fmt.Errorf("record %s: %w", action, err)
		}
		// A teacher's course waiting for its quality check follows the decision.
		return teachercourses.Reviewed(r.Context(), tx, c.ID, action, note)
	})
	if err != nil {
		fail(w, "decide case", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"status": status})
}
