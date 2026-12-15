package command

// What a Maple admin does in the Verification Queue: decide a screened application (approve, reject, block, ask for
// more information or escalate to the Safeguarding Team), approve many at once, take one on, or note something on
// it. Each is recorded in its audit trail. The rules are the design's: decided applications stay decided, rejecting,
// blocking and asking for information need words, and approving over failed checks or a safeguarding alert needs a
// written override. Applications made on Maple are approved and declined through their own service
// (internal/teachapply).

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
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

const (
	maxDecisionNote = 500
	maxBulkApprove  = 200
)

// nextStatus is where each decision leaves an application.
var nextStatus = map[string]string{"approve": "approved", "reject": "rejected", "block": "blocked", "requestInfo": "info", "escalate": "escalated"}

// decided are the statuses only an appeal changes.
var decided = map[string]bool{"approved": true, "rejected": true, "blocked": true}

// blockersOf are why an application can't simply be approved: failed checks and an open safeguarding alert.
func blockersOf(checks []ScreeningCheck, safeguarding string) []string {
	out := []string{}
	for _, c := range checks {
		if c.State == "fail" {
			out = append(out, c.Label)
		}
	}
	if safeguarding == "alert" {
		out = append(out, "Safeguarding alert open")
	}
	return out
}

// adminName is the signed-in admin as the audit trail names them.
func adminName(ctx context.Context, q *dbgen.Queries, r *http.Request) (string, error) {
	name, err := q.UserFullName(ctx, identity.UserFrom(r.Context()).ID)
	if err != nil {
		return "", fmt.Errorf("admin's name: %w", err)
	}
	if strings.TrimSpace(name) == "" {
		return "A Maple admin", nil
	}
	return name, nil
}

func lockScreening(ctx context.Context, q *dbgen.Queries, ref string) (dbgen.LockScreeningRow, []ScreeningCheck, error) {
	if strings.HasPrefix(ref, mapleRefPrefix) {
		return dbgen.LockScreeningRow{}, nil, refused{http.StatusConflict, "maple_application",
			"Applications made on Maple are approved or declined on their own record; asking for more information and escalating aren't available for them yet."}
	}
	s, err := q.LockScreening(ctx, ref)
	if errors.Is(err, pgx.ErrNoRows) {
		return s, nil, refused{http.StatusNotFound, "not_found", "There is no such application."}
	}
	if err != nil {
		return s, nil, fmt.Errorf("lock screening: %w", err)
	}
	var checks []ScreeningCheck
	if err := json.Unmarshal(s.Checks, &checks); err != nil {
		return s, nil, fmt.Errorf("screening checks: %w", err)
	}
	return s, checks, nil
}

// decidable is what the rules read of an application: its name, where it stands and what is still open on it.
type decidable struct {
	Name, Status, Safeguarding string
	Checks                     []ScreeningCheck
}

func screeningDecidable(s dbgen.LockScreeningRow, checks []ScreeningCheck) decidable {
	return decidable{Name: s.Name, Status: s.Status, Safeguarding: s.Safeguarding, Checks: checks}
}

// decision checks one decision against the rules; it answers whether it is an override.
func decision(s decidable, action, note string) (bool, error) {
	if _, ok := nextStatus[action]; !ok {
		return false, refused{http.StatusBadRequest, "invalid", "Choose approve, reject, block, request information or escalate."}
	}
	if decided[s.Status] {
		return false, refused{http.StatusConflict, "decided", fmt.Sprintf("%s is already %s.", s.Name, s.Status)}
	}
	switch action {
	case "reject", "block":
		if note == "" {
			return false, refused{http.StatusBadRequest, "reason_needed", "Give a reason: the applicant sees it and it goes in the audit log."}
		}
	case "requestInfo":
		if note == "" {
			return false, refused{http.StatusBadRequest, "reason_needed", "Say what is missing: it goes in the audit trail."}
		}
	case "approve":
		if blocked := blockersOf(s.Checks, s.Safeguarding); len(blocked) > 0 {
			if note == "" {
				return false, refused{http.StatusConflict, "blockers",
					"Resolve or override first: " + strings.Join(blocked, ", ") + ". An override needs a written reason."}
			}
			return true, nil
		}
	}
	return false, nil
}

func (h *Handler) record(ctx context.Context, q *dbgen.Queries, r *http.Request, id int64, action, note string, override bool) error {
	name, err := adminName(ctx, q, r)
	if err != nil {
		return err
	}
	if err := q.AddScreeningDecision(ctx, dbgen.AddScreeningDecisionParams{
		ScreeningID: id, Action: action, Note: note, Override: override, DecidedBy: userID(r), ByName: name,
	}); err != nil {
		return fmt.Errorf("record %s: %w", action, err)
	}
	return nil
}

func readNote(r *http.Request, in any) bool {
	return httpx.DecodeJSON(r, in) == nil
}

func (h *Handler) decideScreening(w http.ResponseWriter, r *http.Request) {
	var in struct {
		Action string `json:"action"`
		Note   string `json:"note"`
	}
	if !readNote(r, &in) {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Send the decision.")
		return
	}
	note := strings.TrimSpace(in.Note)
	if len(note) > maxDecisionNote {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Keep the reason under 500 characters.")
		return
	}
	var status string
	var override bool
	err := h.inTx(r.Context(), func(q *dbgen.Queries) error {
		s, checks, err := lockScreening(r.Context(), q, chi.URLParam(r, "ref"))
		if err != nil {
			return err
		}
		if override, err = decision(screeningDecidable(s, checks), in.Action, note); err != nil {
			return err
		}
		status = nextStatus[in.Action]
		if err := q.SetScreeningStatus(r.Context(), dbgen.SetScreeningStatusParams{ID: s.ID, Status: status}); err != nil {
			return fmt.Errorf("set status: %w", err)
		}
		return h.record(r.Context(), q, r, s.ID, in.Action, note, override)
	})
	if err != nil {
		fail(w, "decide application", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"status": status, "override": override})
}

// approveScreenings approves many at once; anything decided, with a blocker, or made on Maple is skipped for a person.
func (h *Handler) approveScreenings(w http.ResponseWriter, r *http.Request) {
	var in struct {
		Refs []string `json:"refs"`
	}
	if !readNote(r, &in) || len(in.Refs) == 0 || len(in.Refs) > maxBulkApprove {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Tick between 1 and 200 applications to approve.")
		return
	}
	approved, skipped := []string{}, []string{}
	err := h.inTx(r.Context(), func(q *dbgen.Queries) error {
		for _, ref := range in.Refs {
			s, checks, err := lockScreening(r.Context(), q, ref)
			var no refused
			if errors.As(err, &no) {
				skipped = append(skipped, ref)
				continue
			}
			if err != nil {
				return err
			}
			if _, err := decision(screeningDecidable(s, checks), "approve", ""); err != nil {
				if !errors.As(err, &no) {
					return err
				}
				skipped = append(skipped, ref)
				continue
			}
			if err := q.SetScreeningStatus(r.Context(), dbgen.SetScreeningStatusParams{ID: s.ID, Status: "approved"}); err != nil {
				return fmt.Errorf("approve %s: %w", ref, err)
			}
			if err := h.record(r.Context(), q, r, s.ID, "approve", "", false); err != nil {
				return err
			}
			approved = append(approved, ref)
		}
		return nil
	})
	if err != nil {
		fail(w, "approve applications", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"approved": approved, "skipped": skipped})
}

// assignScreening gives the application to the signed-in admin.
func (h *Handler) assignScreening(w http.ResponseWriter, r *http.Request) {
	var name string
	err := h.inTx(r.Context(), func(q *dbgen.Queries) error {
		s, _, err := lockScreening(r.Context(), q, chi.URLParam(r, "ref"))
		if err != nil {
			return err
		}
		if err := q.AssignScreening(r.Context(), dbgen.AssignScreeningParams{ID: s.ID, AssignedTo: userID(r)}); err != nil {
			return fmt.Errorf("assign: %w", err)
		}
		if name, err = adminName(r.Context(), q, r); err != nil {
			return err
		}
		return h.record(r.Context(), q, r, s.ID, "assign", "", false)
	})
	if err != nil {
		fail(w, "assign application", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"assigned_to": name})
}

// noteScreening adds a note to the application's audit trail.
func (h *Handler) noteScreening(w http.ResponseWriter, r *http.Request) {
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
		s, _, err := lockScreening(r.Context(), q, chi.URLParam(r, "ref"))
		if err != nil {
			return err
		}
		return h.record(r.Context(), q, r, s.ID, "note", note, false)
	})
	if err != nil {
		fail(w, "note application", err)
		return
	}
	httpx.WriteJSON(w, http.StatusCreated, map[string]any{"note": note})
}
