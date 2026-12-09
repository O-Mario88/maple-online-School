package command_test

import (
	"context"
	"fmt"
	"net/http"
	"strings"
	"testing"
	"time"

	"github.com/O-Mario88/maple-online-School/api/internal/testkit"
)

const supportPath = securityPath + "support/"

// supportTicket stores a ticket raised at a moment in May 2099 and answers its ref and id.
func supportTicket(t *testing.T, w *testkit.World, category, status, assignee string, at time.Time, slaHours int) (string, int64) {
	t.Helper()
	ref := fmt.Sprintf("TK-T%d", hubRef())
	sample(t, w, `INSERT INTO command_support_tickets (ref, position, subject, category, requester, email, tenant, priority, status, created_at, sla_hours,
			assignee, device, ip, ip_place, earlier_messages)
		VALUES ($1, 1, 'Cannot join live class', $2, 'Agnes Nakato', 'agnes.nakato@gmail.com', 'Green Valley Academy', 'High', $3, $4, $5, $6,
			'Chrome 118.0 (Mac OS)', '197.210.12.5', 'Kampala, Uganda', 2)`,
		`DELETE FROM command_support_tickets WHERE ref = $1 AND category = $2 AND status = $3 AND created_at = $4 AND sla_hours = $5 AND assignee = $6`,
		ref, category, status, at, slaHours, assignee)
	var id int64
	if err := w.Pool.QueryRow(t.Context(), `SELECT id FROM command_support_tickets WHERE ref = $1`, ref).Scan(&id); err != nil {
		t.Fatal(err)
	}
	return ref, id
}

// supportTeam puts a team of two on the desk, the second taking L2 escalations, and answers their names.
func supportTeam(t *testing.T, w *testkit.World) (string, string) {
	t.Helper()
	n := hubRef()
	agent, lead := fmt.Sprintf("Alex R%d.", n), fmt.Sprintf("Daniel K%d.", n)
	sample(t, w, `INSERT INTO command_support_team (position, name, photo_key, l2_lead) VALUES ($1, $2, '', false), ($1 + 1, $3, 'faces/john.png', true)`,
		`DELETE FROM command_support_team WHERE position IN ($1, $1 + 1) AND name IN ($2, $3)`, 9000+n%1000*2, agent, lead)
	return agent, lead
}

func ticketByRef(page map[string]any, ref string) map[string]any {
	for _, x := range page["tickets"].([]any) {
		if tk := x.(map[string]any); tk["ref"] == ref {
			return tk
		}
	}
	return nil
}

func TestTheSupportDeskCountsItsTicketsWithWhatWasBroughtForward(t *testing.T) {
	w := commandWorld(t)
	admin := w.Person("admin", "", 0)
	open, id := supportTicket(t, w, "Technical Issue", "Open", "Unassigned", securityDay, 2)
	supportTicket(t, w, "Data Request", "Escalated", "Trust & Safety", securityDay.Add(-30*time.Hour), 1)
	supportTicket(t, w, "AI Copilot", "Open", "Unassigned", securityDay.AddDate(0, -2, 0), 4)
	sample(t, w, `INSERT INTO command_support_messages (ticket_id, position, at, author, body) VALUES ($1, 1, $2, 'Agnes Nakato', 'It says the room is closed.')`,
		`DELETE FROM command_support_messages WHERE ticket_id = $1 AND at = $2`, id, securityDay)
	sample(t, w, `INSERT INTO command_support_days (day, created, resolved, escalated) VALUES ($1, 30, 12, 5)`, `DELETE FROM command_support_days WHERE day = $1`, securityDay.Format("2006-01-02"))
	keepForwardOn(t, w, "support", "total", 340)
	keepForwardOn(t, w, "support", "change:total", 28)
	keepForwardOn(t, w, "support", "category:technical-issue", 108)
	keepForwardOn(t, w, "support", "response_minutes", 252)

	page := auditPage(t, w, admin, http.MethodGet, supportPath+"?from=2099-05-01&to=2099-05-31", nil)
	figures, changes := page["figures"].(map[string]any), page["changes"].(map[string]any)
	if figures["total"] != float64(342) || figures["open"].(float64) < 1 || figures["escalated"].(float64) < 1 || changes["total"] != float64(28) || figures["response_minutes"] != float64(252) {
		t.Errorf("figures %v, changes %v; want the month's 2 tickets on top of 340 brought forward", figures, changes)
	}
	if c := page["categories"].([]any)[0].(map[string]any); c["label"] != "Technical Issue" || c["count"] != float64(109) {
		t.Errorf("first category %v; want Technical Issue with 109", c)
	}
	days := page["days"].([]any)
	if len(days) != 31 || days[19].(map[string]any)["created"] != float64(31) {
		t.Errorf("May 20 %v of %d days; want the 30 brought forward and the ticket raised that day", days[19], len(days))
	}
	tk := ticketByRef(page, open)
	if tk == nil || tk["device"] != "Chrome 118.0 (Mac OS)" || tk["earlier_messages"] != float64(2) || len(tk["messages"].([]any)) != 1 {
		t.Errorf("ticket %v; want its device, its message and the 2 before the records", tk)
	}
	if len(page["tickets"].([]any)) != 2 {
		t.Errorf("%d tickets; want only May's", len(page["tickets"].([]any)))
	}
}

func TestASupportTicketIsEscalatedNotedReassignedAndClosedOnce(t *testing.T) {
	w := commandWorld(t)
	admin := w.Person("admin", "", 0)
	agent, lead := supportTeam(t, w)
	ref, id := supportTicket(t, w, "Technical Issue", "Open", agent, securityDay, 2)
	// The controls change the ticket's status and assignee, so it is removed by id, its notes with it.
	t.Cleanup(func() {
		_, _ = w.Pool.Exec(context.Background(), `DELETE FROM command_support_tickets WHERE id = $1`, id)
	})
	act := func(what string, body any) (int, map[string]any) {
		return w.Call(admin, http.MethodPost, fmt.Sprintf("%stickets/%s/%s/", supportPath, ref, what), body)
	}

	if code, got := act("escalate", map[string]string{"level": "L2"}); code != http.StatusOK || got["status"] != "Escalated" || got["assignee"] != lead {
		t.Fatalf("escalate: %d %v; want it handed to the L2 lead", code, got)
	}
	if code, _ := act("escalate", map[string]string{"level": "L2"}); code != http.StatusConflict {
		t.Errorf("escalating to L2 twice: %d; want a refusal", code)
	}
	if code, _ := act("note", map[string]string{"note": "  "}); code != http.StatusBadRequest {
		t.Errorf("an empty note: %d; want a refusal", code)
	}
	if code, _ := act("note", map[string]string{"note": "Token expired before join."}); code != http.StatusOK {
		t.Errorf("note: %d", code)
	}
	if code, got := act("reassign", nil); code != http.StatusOK || got["assignee"] != agent {
		t.Errorf("reassign: %d %v; want the next on the team after the lead", code, got)
	}
	if code, got := act("close", map[string]string{"resolution": ""}); code != http.StatusBadRequest || got["detail"] != "Write the resolution; the user sees it in their confirmation." {
		t.Errorf("closing without a resolution: %d %v", code, got)
	}
	if code, got := act("close", map[string]string{"resolution": "New token issued; joined fine."}); code != http.StatusOK || got["status"] != "Resolved" {
		t.Errorf("close: %d %v", code, got)
	}
	if code, _ := act("reassign", nil); code != http.StatusConflict {
		t.Errorf("reassigning a resolved ticket: %d; want it to stay closed", code)
	}

	rows, err := w.Pool.Query(t.Context(), `SELECT body, by_name <> '' FROM command_support_notes WHERE ticket_id = $1 ORDER BY at, id`, id)
	if err != nil {
		t.Fatal(err)
	}
	defer rows.Close()
	var notes []string
	for rows.Next() {
		var body string
		var named bool
		if err := rows.Scan(&body, &named); err != nil || !named {
			t.Fatalf("note %q named %v: %v", body, named, err)
		}
		notes = append(notes, body)
	}
	if len(notes) != 4 || !strings.HasPrefix(notes[0], "Escalated to L2 ("+lead+") by ") || notes[2] != "Reassigned to "+agent+"." || notes[3] != "Resolved: New token issued; joined fine." {
		t.Errorf("notes %q; want the escalation, the note, the reassignment and the resolution, each by the admin", notes)
	}
	if code, _ := w.Call(admin, http.MethodPost, supportPath+"tickets/TK-NONE/note/", map[string]string{"note": "x"}); code != http.StatusNotFound {
		t.Errorf("a ticket not on the desk: %d", code)
	}
}
