package command

// Maple Command › Security › Support & Escalations' controls on a ticket, each by the signed-in admin and kept in its
// internal notes with their name: escalate it to L2 (handed to the team's L2 lead) or to Trust & Safety, add a note,
// hand it to the next person on the team, or close it with a resolution. A resolved ticket stays closed.

import (
	"errors"
	"fmt"
	"net/http"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

const (
	maxSupportNote = 2000
	escalateL2     = "L2"
	// needResolution is the design's own refusal (closeTicket).
	needResolution = "Write the resolution; the user sees it in their confirmation."
)

type supportAnswer struct {
	Ref      string `json:"ref"`
	Status   string `json:"status"`
	Assignee string `json:"assignee"`
}

// escalationNote is the design's note for an escalation: who takes it, and who escalated it.
func escalationNote(level, to, by string) string {
	where := level
	if to != level {
		where = fmt.Sprintf("%s (%s)", level, to)
	}
	stop := "."
	if strings.HasSuffix(by, ".") {
		stop = ""
	}
	return fmt.Sprintf("Escalated to %s by %s%s", where, by, stop)
}

// nextMember is who on the team comes after the current assignee (the first, when they aren't on it).
func nextMember(team []SupportMember, current string) (SupportMember, bool) {
	if len(team) == 0 {
		return SupportMember{}, false
	}
	for i, m := range team {
		if m.Name == current {
			return team[(i+1)%len(team)], true
		}
	}
	return team[0], true
}

// ticketChange is what a control does to a locked, unresolved ticket: its new state and the note it leaves.
type ticketChange func(q *dbgen.Queries, t dbgen.SupportTicketForUpdateRow, by string) (dbgen.SetSupportTicketParams, string, error)

// changeTicket applies a control to the ticket named in the path, in one transaction, and answers its new state.
func (h *Handler) changeTicket(w http.ResponseWriter, r *http.Request, what string, change ticketChange) {
	ref := chi.URLParam(r, "ref")
	var answer supportAnswer
	err := h.inTx(r.Context(), func(q *dbgen.Queries) error {
		t, err := q.SupportTicketForUpdate(r.Context(), ref)
		if errors.Is(err, pgx.ErrNoRows) {
			return refused{http.StatusNotFound, "not_found", "That ticket isn't on the desk."}
		}
		if err != nil {
			return fmt.Errorf("ticket %s: %w", ref, err)
		}
		if t.Status == ticketResolved {
			return refused{http.StatusConflict, "resolved", fmt.Sprintf("%s is resolved; it stays closed.", t.Ref)}
		}
		actor, err := auditActor(r.Context(), q, r)
		if err != nil {
			return err
		}
		next, note, err := change(q, t, actor.FullName)
		if err != nil {
			return err
		}
		next.ID = t.ID
		if err := q.SetSupportTicket(r.Context(), next); err != nil {
			return fmt.Errorf("ticket %s: %w", ref, err)
		}
		if err := q.AddSupportNote(r.Context(), dbgen.AddSupportNoteParams{TicketID: t.ID, At: stamp(time.Now()), Body: note, ByName: actor.FullName}); err != nil {
			return fmt.Errorf("ticket %s's note: %w", ref, err)
		}
		answer = supportAnswer{Ref: t.Ref, Status: next.Status, Assignee: next.Assignee}
		return nil
	})
	if err != nil {
		fail(w, what, err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, answer)
}

// unchanged keeps a ticket's state as it is, with its assignee's photo.
func unchanged(q *dbgen.Queries, r *http.Request, t dbgen.SupportTicketForUpdateRow) (dbgen.SetSupportTicketParams, error) {
	photo, err := memberPhoto(q, r, t.Assignee)
	return dbgen.SetSupportTicketParams{Status: t.Status, Assignee: t.Assignee, AssigneePhoto: photo, Level: t.Level}, err
}

func memberPhoto(q *dbgen.Queries, r *http.Request, name string) (string, error) {
	team, err := q.SupportTeam(r.Context())
	if err != nil {
		return "", fmt.Errorf("support team: %w", err)
	}
	for _, m := range team {
		if m.Name == name {
			return m.PhotoKey, nil
		}
	}
	return "", nil
}

func (h *Handler) escalateTicket(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Level string `json:"level"`
	}
	if httpx.DecodeJSON(r, &body) != nil || (body.Level != escalateL2 && body.Level != supportSafety) {
		httpx.WriteError(w, http.StatusBadRequest, "bad_level", "Escalate to L2 or to Trust & Safety.")
		return
	}
	h.changeTicket(w, r, "escalate ticket", func(q *dbgen.Queries, t dbgen.SupportTicketForUpdateRow, by string) (dbgen.SetSupportTicketParams, string, error) {
		to, photo := supportSafety, ""
		if body.Level == escalateL2 {
			team, err := q.SupportTeam(r.Context())
			if err != nil {
				return dbgen.SetSupportTicketParams{}, "", fmt.Errorf("support team: %w", err)
			}
			to = ""
			for _, m := range team {
				if m.L2Lead {
					to, photo = m.Name, m.PhotoKey
				}
			}
			if to == "" {
				return dbgen.SetSupportTicketParams{}, "", refused{http.StatusConflict, "no_lead", "Nobody on the team takes L2 escalations yet."}
			}
		}
		if t.Status == "Escalated" && t.Level == body.Level {
			return dbgen.SetSupportTicketParams{}, "", refused{http.StatusConflict, "already_escalated", fmt.Sprintf("%s is already with %s.", t.Ref, body.Level)}
		}
		return dbgen.SetSupportTicketParams{Status: "Escalated", Assignee: to, AssigneePhoto: photo, Level: body.Level}, escalationNote(body.Level, to, by), nil
	})
}

func (h *Handler) noteTicket(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Note string `json:"note"`
	}
	if httpx.DecodeJSON(r, &body) != nil || strings.TrimSpace(body.Note) == "" {
		httpx.WriteError(w, http.StatusBadRequest, "note_needed", "Write the note.")
		return
	}
	note := strings.TrimSpace(body.Note)
	if len([]rune(note)) > maxSupportNote {
		httpx.WriteError(w, http.StatusBadRequest, "note_too_long", "Keep the note under 2,000 characters.")
		return
	}
	h.changeTicket(w, r, "note ticket", func(q *dbgen.Queries, t dbgen.SupportTicketForUpdateRow, _ string) (dbgen.SetSupportTicketParams, string, error) {
		next, err := unchanged(q, r, t)
		return next, note, err
	})
}

func (h *Handler) reassignTicket(w http.ResponseWriter, r *http.Request) {
	h.changeTicket(w, r, "reassign ticket", func(q *dbgen.Queries, t dbgen.SupportTicketForUpdateRow, _ string) (dbgen.SetSupportTicketParams, string, error) {
		rows, err := q.SupportTeam(r.Context())
		if err != nil {
			return dbgen.SetSupportTicketParams{}, "", fmt.Errorf("support team: %w", err)
		}
		team := make([]SupportMember, len(rows))
		photos := map[string]string{}
		for i, m := range rows {
			team[i] = SupportMember{Name: m.Name}
			photos[m.Name] = m.PhotoKey
		}
		next, ok := nextMember(team, t.Assignee)
		if !ok {
			return dbgen.SetSupportTicketParams{}, "", refused{http.StatusConflict, "no_team", "There's nobody on the support team to hand it to."}
		}
		status := t.Status
		if status == "Open" {
			status = "In Progress"
		}
		return dbgen.SetSupportTicketParams{Status: status, Assignee: next.Name, AssigneePhoto: photos[next.Name], Level: t.Level},
			fmt.Sprintf("Reassigned to %s.", next.Name), nil
	})
}

func (h *Handler) closeTicket(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Resolution string `json:"resolution"`
	}
	if httpx.DecodeJSON(r, &body) != nil || strings.TrimSpace(body.Resolution) == "" {
		httpx.WriteError(w, http.StatusBadRequest, "resolution_needed", needResolution)
		return
	}
	resolution := strings.TrimSpace(body.Resolution)
	if len([]rune(resolution)) > maxSupportNote {
		httpx.WriteError(w, http.StatusBadRequest, "resolution_too_long", "Keep the resolution under 2,000 characters.")
		return
	}
	h.changeTicket(w, r, "close ticket", func(q *dbgen.Queries, t dbgen.SupportTicketForUpdateRow, _ string) (dbgen.SetSupportTicketParams, string, error) {
		next, err := unchanged(q, r, t)
		next.Status = ticketResolved
		return next, "Resolved: " + resolution, err
	})
}
