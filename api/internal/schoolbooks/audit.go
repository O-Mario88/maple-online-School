package schoolbooks

import (
	"bytes"
	"encoding/csv"
	"encoding/json"
	"log/slog"
	"net/http"
	"regexp"
	"time"

	"github.com/O-Mario88/maple-online-School/api/internal/finaccess"
	"github.com/O-Mario88/maple-online-School/api/internal/finaudit"
	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

const maxAuditRows = 500

var auditAction = regexp.MustCompile(`^[a-z_]{3,40}$`)

// record adds what the signed-in person just did to the school's finance audit trail. The change itself is already
// kept, so a trail that can't be written is logged rather than undoing it.
func (h *Handler) record(r *http.Request, school int64, action, object string, id int64, ref string, before, after any) {
	err := finaudit.Record(r.Context(), h.q, finaudit.Event{
		School: school, Actor: actor(r), Action: action, Object: object, ObjectID: id, Reference: ref, Before: before, After: after,
	})
	if err != nil {
		slog.Error("school books: audit trail", "school", school, "action", action, "err", err)
	}
}

type auditOut struct {
	At        time.Time      `json:"at"`
	By        string         `json:"by"`
	Action    string         `json:"action"`
	Object    string         `json:"object"`
	Reference string         `json:"reference"`
	Before    map[string]any `json:"before"`
	After     map[string]any `json:"after"`
}

func decodeSnapshot(b []byte) map[string]any {
	if len(b) == 0 {
		return nil
	}
	var m map[string]any
	if err := json.Unmarshal(b, &m); err != nil {
		return map[string]any{"value": string(b)}
	}
	return m
}

// auditTrail answers the school's trail, newest first (?action= narrows it, format=csv downloads it), for those allowed
// to export its reports or to manage who may do what.
func (h *Handler) auditTrail(w http.ResponseWriter, r *http.Request) {
	school, ok := h.finance(w, r, finaccess.View)
	if !ok {
		return
	}
	a, err := finaccess.Load(r.Context(), h.q, school, identity.UserFrom(r.Context()).ID)
	if err != nil {
		serverError(w, "finance access", err)
		return
	}
	if !a.Can(finaccess.Export) && !a.Can(finaccess.Policies) {
		httpx.WriteError(w, http.StatusForbidden, "permission_denied", "Only finance staff allowed to export reports or manage access read the audit trail.")
		return
	}
	action := r.URL.Query().Get("action")
	if action != "" && !auditAction.MatchString(action) {
		badRequest(w, "Name an action such as entry_posted.")
		return
	}
	rows, err := h.q.FinAudit(r.Context(), dbgen.FinAuditParams{SchoolID: school, Action: action, MaxRows: maxAuditRows})
	if err != nil {
		serverError(w, "audit trail", err)
		return
	}
	list := make([]auditOut, 0, len(rows))
	for _, row := range rows {
		list = append(list, auditOut{
			At: row.At.Time, By: row.By, Action: row.Action, Object: row.Object, Reference: row.Reference,
			Before: decodeSnapshot(row.Before), After: decodeSnapshot(row.After),
		})
	}
	if r.URL.Query().Get("format") != "csv" {
		httpx.WriteJSON(w, http.StatusOK, map[string]any{"results": list})
		return
	}
	var buf bytes.Buffer
	out := csv.NewWriter(&buf)
	_ = out.Write([]string{"When", "Who", "Action", "Record", "Reference", "Before", "After"})
	for i, row := range list {
		_ = out.Write([]string{row.At.In(kampala).Format("2006-01-02 15:04"), row.By, row.Action, row.Object, row.Reference, string(rows[i].Before), string(rows[i].After)})
	}
	out.Flush()
	h.record(r, school, "report_exported", "report", 0, "audit-trail.csv", nil, map[string]any{"report": "audit trail", "format": "csv"})
	w.Header().Set("Content-Type", "text/csv; charset=utf-8")
	w.Header().Set("Content-Disposition", `attachment; filename="audit-trail.csv"`)
	_, _ = w.Write(buf.Bytes())
}
