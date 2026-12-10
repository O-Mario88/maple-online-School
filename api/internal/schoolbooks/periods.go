package schoolbooks

import (
	"errors"
	"net/http"
	"slices"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

const (
	maxPeriodName   = 80
	minReopenReason = 5
	maxReopenReason = 300
)

var (
	// periodClosers close a financial period; periodReopeners alone reopen one.
	periodClosers   = []string{"headteacher", "deputy"}
	periodReopeners = []string{"headteacher"}
)

type periodOut struct {
	ID       int64        `json:"id"`
	Name     string       `json:"name"`
	Start    string       `json:"start"`
	End      string       `json:"end"`
	Status   string       `json:"status"`
	ClosedAt *time.Time   `json:"closed_at"`
	ClosedBy string       `json:"closed_by"`
	Drafts   *int32       `json:"drafts,omitempty"`
	Unrec    *int32       `json:"unreconciled,omitempty"`
	Ready    *bool        `json:"ready,omitempty"`
	History  []periodStep `json:"history,omitempty"`
}

type periodStep struct {
	Action string    `json:"action"`
	Reason string    `json:"reason"`
	By     string    `json:"by"`
	At     time.Time `json:"at"`
}

func periodRow(id int64, name string, start, end pgtype.Date, closedAt pgtype.Timestamptz, closedBy string) periodOut {
	p := periodOut{ID: id, Name: name, Start: start.Time.Format(dateLayout), End: end.Time.Format(dateLayout), Status: "open", ClosedBy: closedBy}
	if closedAt.Valid {
		at := closedAt.Time
		p.Status, p.ClosedAt = "closed", &at
	}
	return p
}

// holds answers whether the signed-in person holds one of these roles at the school.
func (h *Handler) holds(r *http.Request, school int64, allowed []string) (bool, error) {
	held, err := h.q.AttendanceViewerRoles(r.Context(), dbgen.AttendanceViewerRolesParams{InstitutionID: school, UserID: identity.UserFrom(r.Context()).ID})
	if err != nil {
		return false, err
	}
	return slices.ContainsFunc(held, func(role string) bool { return slices.Contains(allowed, role) }), nil
}

// may writes the refusal and answers false unless the signed-in person holds one of these roles.
func (h *Handler) may(w http.ResponseWriter, r *http.Request, school int64, allowed []string, refusal string) bool {
	ok, err := h.holds(r, school, allowed)
	if err != nil {
		serverError(w, "roles", err)
		return false
	}
	if !ok {
		httpx.WriteError(w, http.StatusForbidden, "permission_denied", refusal)
	}
	return ok
}

func (h *Handler) periods(w http.ResponseWriter, r *http.Request) {
	school, ok := h.finance(w, r)
	if !ok {
		return
	}
	rows, err := h.q.SchoolPeriods(r.Context(), school)
	if err != nil {
		serverError(w, "periods", err)
		return
	}
	list := make([]periodOut, 0, len(rows))
	for _, p := range rows {
		list = append(list, periodRow(p.ID, p.Name, p.StartsOn, p.EndsOn, p.ClosedAt, p.ClosedByName))
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"results": list})
}

func (h *Handler) createPeriod(w http.ResponseWriter, r *http.Request) {
	school, ok := h.finance(w, r)
	if !ok {
		return
	}
	var in struct {
		Name  string `json:"name"`
		Start string `json:"start"`
		End   string `json:"end"`
	}
	if err := httpx.DecodeJSON(r, &in); err != nil {
		badRequest(w, "Send the period's name, first day and last day.")
		return
	}
	name := strings.TrimSpace(in.Name)
	start, errStart := time.Parse(dateLayout, in.Start)
	end, errEnd := time.Parse(dateLayout, in.End)
	switch {
	case name == "" || len([]rune(name)) > maxPeriodName:
		badRequest(w, "Name the period in up to 80 characters.")
		return
	case errStart != nil || errEnd != nil:
		badRequest(w, "Give the first and last day as YYYY-MM-DD.")
		return
	case end.Before(start):
		badRequest(w, "The period's last day comes before its first.")
		return
	}
	id, err := h.q.CreatePeriod(r.Context(), dbgen.CreatePeriodParams{
		SchoolID: school, Name: name, StartsOn: pgtype.Date{Time: start, Valid: true}, EndsOn: pgtype.Date{Time: end, Valid: true}, CreatedBy: actor(r),
	})
	var pg *pgconn.PgError
	if errors.As(err, &pg) && pg.Code == "23505" {
		conflict(w, "The school already has a period with that name.")
		return
	}
	if err != nil {
		serverError(w, "create period", err)
		return
	}
	h.writePeriod(w, r, school, id, http.StatusCreated)
}

// writePeriod answers one period with its closing checklist and its history.
func (h *Handler) writePeriod(w http.ResponseWriter, r *http.Request, school, id int64, status int) {
	p, err := h.q.SchoolPeriod(r.Context(), dbgen.SchoolPeriodParams{SchoolID: school, ID: id})
	if errors.Is(err, pgx.ErrNoRows) {
		httpx.WriteError(w, http.StatusNotFound, "not_found", "Not found.")
		return
	}
	if err != nil {
		serverError(w, "period", err)
		return
	}
	check, err := h.q.PeriodChecklist(r.Context(), dbgen.PeriodChecklistParams{SchoolID: school, StartsOn: p.StartsOn, EndsOn: p.EndsOn})
	if err != nil {
		serverError(w, "period checklist", err)
		return
	}
	steps, err := h.q.PeriodHistory(r.Context(), id)
	if err != nil {
		serverError(w, "period history", err)
		return
	}
	out := periodRow(p.ID, p.Name, p.StartsOn, p.EndsOn, p.ClosedAt, p.ClosedByName)
	ready := check.Drafts == 0 && check.Unreconciled == 0 && ended(p.EndsOn)
	out.Drafts, out.Unrec, out.Ready = &check.Drafts, &check.Unreconciled, &ready
	out.History = make([]periodStep, 0, len(steps))
	for _, s := range steps {
		out.History = append(out.History, periodStep{Action: s.Action, Reason: s.Reason, By: s.ActedByName, At: s.ActedAt.Time})
	}
	httpx.WriteJSON(w, status, out)
}

// ended is true once the period's last day is over in Kampala.
func ended(end pgtype.Date) bool {
	return end.Time.Format(dateLayout) < time.Now().In(kampala).Format(dateLayout)
}

func (h *Handler) period(w http.ResponseWriter, r *http.Request) {
	school, ok := h.finance(w, r)
	if !ok {
		return
	}
	id, ok := pathID(r)
	if !ok {
		httpx.WriteError(w, http.StatusNotFound, "not_found", "Not found.")
		return
	}
	h.writePeriod(w, r, school, id, http.StatusOK)
}

func (h *Handler) closePeriod(w http.ResponseWriter, r *http.Request) {
	school, ok := h.finance(w, r)
	if !ok {
		return
	}
	id, ok := pathID(r)
	if !ok {
		httpx.WriteError(w, http.StatusNotFound, "not_found", "Not found.")
		return
	}
	if !h.may(w, r, school, periodClosers, "Only the head teacher or deputy closes a financial period.") {
		return
	}
	refusal, status, err := h.inTx(r.Context(), func(q *dbgen.Queries) (string, int, error) {
		p, err := q.SchoolPeriod(r.Context(), dbgen.SchoolPeriodParams{SchoolID: school, ID: id})
		if errors.Is(err, pgx.ErrNoRows) {
			return "Not found.", http.StatusNotFound, nil
		}
		if err != nil {
			return "", 0, err
		}
		if p.ClosedAt.Valid {
			return "This period is already closed.", http.StatusConflict, nil
		}
		if !ended(p.EndsOn) {
			return "A period can only be closed once its last day is over.", http.StatusConflict, nil
		}
		check, err := q.PeriodChecklist(r.Context(), dbgen.PeriodChecklistParams{SchoolID: school, StartsOn: p.StartsOn, EndsOn: p.EndsOn})
		if err != nil {
			return "", 0, err
		}
		if check.Drafts > 0 || check.Unreconciled > 0 {
			return "Post or delete the period's draft entries and reconcile its bank statements before closing it.", http.StatusConflict, nil
		}
		if _, err := q.ClosePeriod(r.Context(), dbgen.ClosePeriodParams{SchoolID: school, ID: id, ClosedBy: actor(r)}); err != nil {
			return "", 0, err
		}
		return "", 0, q.LogPeriod(r.Context(), dbgen.LogPeriodParams{PeriodID: id, Action: "closed", Reason: "", ActedBy: actor(r)})
	})
	h.periodAnswer(w, r, school, id, refusal, status, err)
}

func (h *Handler) reopenPeriod(w http.ResponseWriter, r *http.Request) {
	school, ok := h.finance(w, r)
	if !ok {
		return
	}
	id, ok := pathID(r)
	if !ok {
		httpx.WriteError(w, http.StatusNotFound, "not_found", "Not found.")
		return
	}
	if !h.may(w, r, school, periodReopeners, "Only the head teacher reopens a closed financial period.") {
		return
	}
	var in struct {
		Reason string `json:"reason"`
	}
	if err := httpx.DecodeJSON(r, &in); err != nil {
		badRequest(w, "Give the reason for reopening the period.")
		return
	}
	reason := strings.TrimSpace(in.Reason)
	if n := len([]rune(reason)); n < minReopenReason || n > maxReopenReason {
		badRequest(w, "Give the reason for reopening the period in 5 to 300 characters.")
		return
	}
	refusal, status, err := h.inTx(r.Context(), func(q *dbgen.Queries) (string, int, error) {
		n, err := q.ReopenPeriod(r.Context(), dbgen.ReopenPeriodParams{SchoolID: school, ID: id})
		if err != nil {
			return "", 0, err
		}
		if n == 0 {
			return "This period isn't closed.", http.StatusConflict, nil
		}
		return "", 0, q.LogPeriod(r.Context(), dbgen.LogPeriodParams{PeriodID: id, Action: "reopened", Reason: reason, ActedBy: actor(r)})
	})
	h.periodAnswer(w, r, school, id, refusal, status, err)
}

func (h *Handler) periodAnswer(w http.ResponseWriter, r *http.Request, school, id int64, refusal string, status int, err error) {
	if err != nil {
		serverError(w, "period", err)
		return
	}
	if refusal != "" {
		h.refuse(w, refusal, status)
		return
	}
	h.writePeriod(w, r, school, id, http.StatusOK)
}
