package schoollearners

import (
	"context"
	"fmt"
	"net/http"
	"regexp"
	"strings"
	"testing"

	"github.com/go-chi/chi/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/signup"
)

const mineURL = "/api/v1/learner-invitations/"

// post is an outbox: the emails Maple would have sent.
type post struct{ sent []signup.Message }

func (p *post) Send(_ context.Context, m signup.Message) error {
	p.sent = append(p.sent, m)
	return nil
}

func invited(t *testing.T) (world, *post) {
	w := newWorld(t)
	out := &post{}
	r := chi.NewRouter()
	NewHandler(w.Pool, w.Auth.RequireUser).WithMail(out, "https://maple.test").Mount(r)
	w.Router = r
	w.exec(t, `UPDATE institutions_institution SET verified_at = now() WHERE id = $1`, w.school)
	w.exec(t, `UPDATE accounts_user SET verified_at = now() WHERE id = ANY($1)`, []int64{w.registrar, w.head})
	return w, out
}

// account is a learner on Maple who is at no school.
func (w world) account(t *testing.T, name string, age int) (int64, string) {
	id := w.Person("student", "", 0)
	w.exec(t, `UPDATE accounts_user SET full_name = $2, date_of_birth = current_date - make_interval(years => $3), guardian_status = CASE WHEN $3 < 18 THEN 'approved' ELSE 'not_required' END WHERE id = $1`, id, name, age)
	var email string
	if err := w.Pool.QueryRow(t.Context(), `SELECT email FROM accounts_user WHERE id = $1`, id).Scan(&email); err != nil {
		t.Fatal(err)
	}
	return id, email
}

func (w world) here(t *testing.T, learner int64) bool {
	return w.id(t, `SELECT count(*) FROM institutions_institutionmembership WHERE institution_id = $1 AND user_id = $2 AND status = 'active'`, w.school, learner) == 1
}

func waiting(t *testing.T, page map[string]any) map[string]any {
	t.Helper()
	list := page["invitations"].([]any)
	if len(list) != 1 {
		t.Fatalf("one invitation waits: %v", list)
	}
	return list[0].(map[string]any)
}

func answerURL(id any) string { return fmt.Sprintf("%s%d/answer/", mineURL, int64(id.(float64))) }

// Audit A78 (J01j): a school could not bring in a learner who already had a Maple account.
func TestASchoolInvitesALearnerWhoIsOfAge(t *testing.T) {
	w, out := invited(t)
	noah, email := w.account(t, "Noah Kizza", 19)
	send := map[string]any{"email": " " + strings.ToUpper(email) + " ", "stream_id": w.s1, "message": "Join S1 this term."}
	path := w.url("learner-invitations/")

	w.must(t, w.teacher, http.MethodPost, path, send, http.StatusForbidden)
	w.must(t, w.outsider, http.MethodPost, path, send, http.StatusForbidden)
	w.must(t, w.registrar, http.MethodPost, path, map[string]any{"email": "nobody@testkit.test", "stream_id": w.s1}, http.StatusNotFound)
	w.must(t, w.registrar, http.MethodPost, path, map[string]any{"email": email, "stream_id": 0}, http.StatusBadRequest)
	w.must(t, w.registrar, http.MethodPost, path, send, http.StatusCreated)
	w.must(t, w.registrar, http.MethodPost, path, send, http.StatusConflict)
	if w.here(t, noah) || w.Notes(noah, "school_invite") != 1 || len(out.sent) != 1 || out.sent[0].To != email || !strings.Contains(out.sent[0].Body, "https://maple.test/invitations") {
		t.Fatalf("invited and told, and nothing more yet: %v", out.sent)
	}

	mine := waiting(t, w.must(t, noah, http.MethodGet, mineURL, nil, http.StatusOK))
	if mine["class"] != "S1" || mine["message"] != "Join S1 this term." || mine["yours"] != true || mine["needs_parent"] != false {
		t.Errorf("what the learner sees: %v", mine)
	}
	w.must(t, w.outsider, http.MethodPost, answerURL(mine["id"]), map[string]any{"accept": true}, http.StatusNotFound)
	if got := w.must(t, noah, http.MethodPost, answerURL(mine["id"]), map[string]any{"accept": true}, http.StatusOK); got["status"] != "joined" {
		t.Errorf("answered: %v", got)
	}
	in := w.in(t, noah)
	if !w.here(t, noah) || !in[w.s1] || !in[w.maths] || in[w.art] {
		t.Errorf("in the class and what every learner of it takes: %v", in)
	}
	if n := w.id(t, `SELECT count(*) FROM learner_transitions WHERE learner_id = $1 AND school_id = $2 AND from_kind = 'independent'`, noah, w.school); n != 1 {
		t.Errorf("the move is recorded once: %d", n)
	}
	if w.Notes(w.registrar, "school_invite_answer") != 1 {
		t.Error("whoever invited them is told")
	}
	w.must(t, noah, http.MethodPost, answerURL(mine["id"]), map[string]any{"accept": false}, http.StatusConflict)
	w.must(t, w.registrar, http.MethodPost, path, send, http.StatusConflict)
}

func TestALearnerUnder18NeedsTheirParentsYes(t *testing.T) {
	w, _ := invited(t)
	noah, email := w.account(t, "Noah Kizza", 14)
	parent, stranger := w.Person("parent", "", 0), w.Person("parent", "", 0)
	w.exec(t, `INSERT INTO accounts_studentprofile (onboarding_status, user_id) VALUES ('completed', $1) ON CONFLICT (user_id) DO NOTHING`, noah)
	w.LinkParent(parent, noah, "approved")
	w.LinkParent(stranger, noah, "pending")
	path := w.url("learner-invitations/")
	w.must(t, w.registrar, http.MethodPost, path, map[string]any{"email": email, "stream_id": w.s1}, http.StatusCreated)
	if w.Notes(parent, "school_invite") != 1 || w.Notes(stranger, "school_invite") != 0 {
		t.Error("the linked parent is asked, and nobody else")
	}
	mine := waiting(t, w.must(t, noah, http.MethodGet, mineURL, nil, http.StatusOK))
	if got := w.must(t, noah, http.MethodPost, answerURL(mine["id"]), map[string]any{"accept": true}, http.StatusOK); got["status"] != "waiting" || w.here(t, noah) {
		t.Fatalf("their own yes is not enough: %v", got)
	}
	theirs := waiting(t, w.must(t, parent, http.MethodGet, mineURL, nil, http.StatusOK))
	if theirs["yours"] != false || theirs["learner"] != "Noah Kizza" || theirs["learner_agreed"] != true || theirs["parent_agreed"] != false {
		t.Errorf("what the parent sees: %v", theirs)
	}
	if list := w.must(t, stranger, http.MethodGet, mineURL, nil, http.StatusOK)["invitations"].([]any); len(list) != 0 {
		t.Errorf("a parent the school hasn't confirmed sees nothing: %v", list)
	}
	w.must(t, stranger, http.MethodPost, answerURL(mine["id"]), map[string]any{"accept": true}, http.StatusNotFound)
	if got := w.must(t, parent, http.MethodPost, answerURL(mine["id"]), map[string]any{"accept": true}, http.StatusOK); got["status"] != "joined" || !w.here(t, noah) {
		t.Errorf("both said yes: %v", got)
	}
}

func TestAGuardianWithNoAccountAnswersByTheirLink(t *testing.T) {
	w, out := invited(t)
	noah, email := w.account(t, "Noah Kizza", 14)
	path := w.url("learner-invitations/")
	body := map[string]any{"email": email, "stream_id": w.s1}
	if refused := w.must(t, w.registrar, http.MethodPost, path, body, http.StatusConflict); refused["code"] != "no_parent" {
		t.Errorf("with nobody to ask, say so: %v", refused)
	}
	w.exec(t, `INSERT INTO guardian_consent_requests (learner_id, guardian_email, token_hash, expires_at, decided_at, decision)
		VALUES ($1, 'mum@testkit.test', decode(md5($2) || md5($2), 'hex'), now() + interval '7 days', now(), 'approved')`, noah, email)
	w.must(t, w.registrar, http.MethodPost, path, body, http.StatusCreated)
	var link string
	for _, m := range out.sent {
		if m.To == "mum@testkit.test" {
			link = regexp.MustCompile(`invitation=([A-Za-z0-9_-]{43})`).FindStringSubmatch(m.Body)[1]
		}
	}
	if link == "" {
		t.Fatalf("the guardian who approved the account is asked by email: %v", out.sent)
	}
	page := w.must(t, 0, http.MethodGet, mineURL+"link/"+link+"/", nil, http.StatusOK)
	if page["learner"] != "Noah" || page["school"] == "" || page["class"] != "S1" {
		t.Errorf("what the link opens: %v", page)
	}
	w.must(t, 0, http.MethodGet, mineURL+"link/"+strings.Repeat("A", 43)+"/", nil, http.StatusNotFound)
	if got := w.must(t, 0, http.MethodPost, mineURL+"link/"+link+"/", map[string]any{"accept": true}, http.StatusOK); got["status"] != "waiting" {
		t.Errorf("the learner has still to answer: %v", got)
	}
	w.must(t, 0, http.MethodPost, mineURL+"link/"+link+"/", map[string]any{"accept": true}, http.StatusGone)
	mine := waiting(t, w.must(t, noah, http.MethodGet, mineURL, nil, http.StatusOK))
	w.must(t, noah, http.MethodPost, answerURL(mine["id"]), map[string]any{"accept": true}, http.StatusOK)
	if !w.here(t, noah) {
		t.Error("both said yes")
	}
}

func TestAnInvitationTurnedDownFullOrNotAllowed(t *testing.T) {
	w, _ := invited(t)
	path := w.url("learner-invitations/")
	noah, email := w.account(t, "Noah Kizza", 19)
	w.must(t, w.registrar, http.MethodPost, path, map[string]any{"email": email, "stream_id": w.s1}, http.StatusCreated)
	mine := waiting(t, w.must(t, noah, http.MethodGet, mineURL, nil, http.StatusOK))
	if got := w.must(t, noah, http.MethodPost, answerURL(mine["id"]), map[string]any{"accept": false}, http.StatusOK); got["status"] != "declined" || w.here(t, noah) {
		t.Errorf("turned down: %v", got)
	}
	// Asked again, and by then the class is full: they join the school, in no class, and the school is told.
	w.must(t, w.registrar, http.MethodPost, path, map[string]any{"email": email, "stream_id": w.s1}, http.StatusCreated)
	for i := range 3 {
		w.Enrol(w.s1, w.learner(t, fmt.Sprint("Filler ", i), ""))
	}
	mine = waiting(t, w.must(t, noah, http.MethodGet, mineURL, nil, http.StatusOK))
	w.must(t, noah, http.MethodPost, answerURL(mine["id"]), map[string]any{"accept": true}, http.StatusOK)
	if !w.here(t, noah) || len(w.in(t, noah)) != 0 {
		t.Error("at the school, in no class")
	}
	var told string
	if err := w.Pool.QueryRow(t.Context(), `SELECT body FROM inbox_notifications WHERE user_id = $1 AND kind = 'school_invite_answer' ORDER BY id DESC LIMIT 1`, w.registrar).Scan(&told); err != nil || !strings.Contains(told, "in no class") {
		t.Errorf("told: %q %v", told, err)
	}
	// An unverified school invites nobody.
	w.exec(t, `UPDATE institutions_institution SET verified_at = NULL WHERE id = $1`, w.school)
	_, other := w.account(t, "Other", 19)
	w.must(t, w.registrar, http.MethodPost, path, map[string]any{"email": other, "stream_id": w.s1}, http.StatusForbidden)
}
