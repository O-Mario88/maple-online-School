package teacherattendance

import (
	"bytes"
	"encoding/csv"
	"fmt"
	"mime"
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
)

// kampala is the time the report prints: Maple's classes run on East Africa Time.
var kampala = time.FixedZone("EAT", 3*60*60)

var statusLabels = map[string]string{
	presentEngaged: "Present Engaged", presentPassive: "Present Passive", partial: "Partial",
	late: "Late", absent: "Absent", excused: "Excused",
}

// engagementLevel is how the register names an engagement: High from 70%, Medium from 40%, Low below
// it, and None when the room's provider reported none.
func engagementLevel(pct *int) string {
	switch {
	case pct == nil:
		return "None"
	case *pct >= 70:
		return "High"
	case *pct >= 40:
		return "Medium"
	default:
		return "Low"
	}
}

// report is the register as a CSV file, one row per learner in the register's order.
func (h *Handler) report(w http.ResponseWriter, r *http.Request) {
	sessionID, err := strconv.ParseInt(chi.URLParam(r, "session"), 10, 64)
	if err != nil || sessionID <= 0 {
		httpx.WriteError(w, http.StatusNotFound, "not_found", "That live class doesn't exist.")
		return
	}
	meta, ok := h.allowedHere(w, r, h.pool, sessionID)
	if !ok {
		return
	}
	reg, err := h.load(r.Context(), h.pool, meta)
	if err != nil {
		failed(w, "load the register for its report", err)
		return
	}
	var buf bytes.Buffer
	out := csv.NewWriter(&buf)
	_ = out.Write([]string{"#", "Student", "Cohort", "Attendance Status", "Engagement Level", "Engagement %", "Join Time", "Leave Time", "Duration", "Reason Code", "Notes", "Set By"})
	for i, row := range reg.Students {
		pct := ""
		if row.Engagement != nil {
			pct = strconv.Itoa(*row.Engagement) + "%"
		}
		_ = out.Write([]string{strconv.Itoa(i + 1), row.Name, row.Cohort, statusLabels[row.Status], engagementLevel(row.Engagement), pct,
			clock(row.JoinedAt), clock(row.LeftAt), duration(row.Minutes), row.ReasonCode, row.Notes, row.SetBy})
	}
	out.Flush()
	if err := out.Error(); err != nil {
		failed(w, "write the report", err)
		return
	}
	name := fmt.Sprintf("Attendance %s %s.csv", strings.ReplaceAll(meta.topic, "/", "-"), meta.start.In(kampala).Format("2006-01-02"))
	w.Header().Set("Content-Type", "text/csv; charset=utf-8")
	w.Header().Set("Content-Disposition", attachment(name))
	_, _ = w.Write(buf.Bytes())
}

func clock(t *time.Time) string {
	if t == nil {
		return "—"
	}
	return t.In(kampala).Format("15:04")
}

// duration prints minutes as the register does: "1h 01m", or "38m" under an hour.
func duration(minutes int) string {
	if minutes < 60 {
		return fmt.Sprintf("%dm", minutes)
	}
	return fmt.Sprintf("%dh %02dm", minutes/60, minutes%60)
}

// attachment is the Content-Disposition for a download named name: a topic's dashes and accents go in RFC 2231's
// filename* form, so the header stays ASCII.
func attachment(name string) string {
	return mime.FormatMediaType("attachment", map[string]string{"filename": name})
}
