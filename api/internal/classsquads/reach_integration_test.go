package classsquads

import (
	"fmt"
	"net/http"
	"testing"
)

// Audit 7A.6: "Report eligible, invited, joined, blocked, assessed and follow-up counts with denominators ... Include
// learners who could not join in access reporting."
func TestASquadsProgressSaysHowFarItReached(t *testing.T) {
	r := newRunWorld(t)
	r.exec(`UPDATE study_squads SET starts_on = current_date - 10 WHERE id = $1`, r.made)
	r.exec(`UPDATE study_squad_members SET joined_at = now() - interval '10 days' WHERE squad_id = $1`, r.made)
	reach := func() map[string]any {
		t.Helper()
		code, body := r.w.Call(r.teacher, http.MethodGet, r.at("progress/"), nil)
		if code != http.StatusOK {
			t.Fatalf("read the progress = %d %v", code, body)
		}
		return body["reach"].(map[string]any)
	}
	const start = "map[alone:0 assessed:0 blocked:0 declined:0 eligible:4 handed_in:0 invited:0 joined:2 took_part:0 waiting:0]"
	ruth := r.w.Person("student", "student", r.school)
	r.w.Enrol(r.class, ruth)
	if got := fmt.Sprint(reach()); got != start {
		t.Errorf("before anything happens = %v, want %v", got, start)
	}

	// Ruth is asked and says no: she is still among those the squad was for.
	invited := r.row(`INSERT INTO study_squad_invitations (squad_id, learner_id, purpose, alternative, respond_by) VALUES ($1, $2, 'Compare suppliers.', 'Work alone.', current_date + 3) RETURNING id`, r.made, ruth)
	if got := reach(); got["invited"] != 1.0 || got["waiting"] != 1.0 {
		t.Errorf("Ruth asked = %v", got)
	}
	r.exec(`UPDATE study_squad_invitations SET status = 'declined', answered_at = now() WHERE id = $1`, invited)
	// Joel's work with help was marked; Amina's was her own.
	alone, aloneMode := r.check("Comparing suppliers", "independent", "closed")
	helped, helpedMode := r.check("Worked through together", "guided", "closed")
	r.scored(r.amina, alone, aloneMode, 2, 4, 4)
	r.scored(r.joel, helped, helpedMode, 2, 4, 4)
	r.exec(`INSERT INTO study_squad_messages (squad_id, sender_user_id, sender_key, time_label, body) VALUES ($1, $2, 'x', '', 'Transport is a cost')`, r.made, r.amina)
	const after = "map[alone:1 assessed:2 blocked:0 declined:1 eligible:4 handed_in:0 invited:1 joined:2 took_part:1 waiting:0]"
	if got := fmt.Sprint(reach()); got != after {
		t.Errorf("after the squad's work = %v, want %v", got, after)
	}
}
