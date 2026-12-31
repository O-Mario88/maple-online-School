package classsquads

import (
	"context"
	"fmt"
	"net/http"
	"strings"
	"testing"

	"github.com/go-chi/chi/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/account"
	"github.com/O-Mario88/maple-online-School/api/internal/reminders"
	"github.com/O-Mario88/maple-online-School/api/internal/testkit"
)

// squadWorld is a school with a class, its teacher, its headteacher, two learners in the class and in its squad, and
// one message from each.
type squadWorld struct {
	w                    *testkit.World
	school, class, squad int64
	slug                 string
	teacher, head        int64
	amina, joel          int64
	aminaMsg, joelMsg    int64
}

func newSquadWorld(t *testing.T) squadWorld {
	t.Helper()
	w := testkit.New(t)
	r := chi.NewRouter()
	NewHandler(w.Pool, w.Auth.RequireUser).WithSquadChat(true).Mount(r)
	account.NewHandler(w.Pool, w.Auth.RequireUser).WithSquadChat(true).Mount(r)
	reminders.NewHandler(reminders.NewPostgresStore(w.Pool), w.Auth.RequireUser).Mount(r)
	w.Router = r
	ctx := context.Background()

	s := squadWorld{w: w}
	s.school = w.School("Squad Care School")
	s.teacher = w.Person("teacher", "subject_teacher", s.school)
	s.head = w.Person("institution", "headteacher", s.school)
	s.class = w.Class(s.school, s.teacher)
	s.amina = w.Person("student", "student", s.school)
	s.joel = w.Person("student", "student", s.school)
	if err := w.Pool.QueryRow(ctx, `INSERT INTO study_squads (slug, name, class_id) VALUES ('test-care-' || $1::bigint, 'Class squad', $1)
		RETURNING id, slug`, s.class).Scan(&s.squad, &s.slug); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _, _ = w.Pool.Exec(context.Background(), `DELETE FROM study_squads WHERE id = $1`, s.squad) })
	for i, learner := range []int64{s.amina, s.joel} {
		w.Enrol(s.class, learner)
		if _, err := w.Pool.Exec(ctx, `INSERT INTO study_squad_members (squad_id, user_id, member_key, display_name, sort_order)
			VALUES ($1, $2, 'u' || $2::bigint, 'Member', $3)`, s.squad, learner, i); err != nil {
			t.Fatal(err)
		}
	}
	s.aminaMsg = s.message(t, s.amina, "Supplier A costs 80,000 for 120 cards")
	s.joelMsg = s.message(t, s.joel, "Nobody likes your answer")
	return s
}

func (s squadWorld) message(t *testing.T, learner int64, text string) int64 {
	t.Helper()
	var id int64
	if err := s.w.Pool.QueryRow(context.Background(), `INSERT INTO study_squad_messages (squad_id, sender_user_id, sender_key, time_label, body)
		VALUES ($1, $2, 'u' || $2::bigint, '9:00 AM', $3) RETURNING id`, s.squad, learner, text).Scan(&id); err != nil {
		t.Fatal(err)
	}
	return id
}

func (s squadWorld) path(parts ...any) string {
	return fmt.Sprintf("/api/v1/class-squads/%d/", s.squad) + fmt.Sprint(parts...)
}

// logged counts the school's activity entries with this action.
func (s squadWorld) logged(t *testing.T, action string) (int, string) {
	t.Helper()
	var n int
	var detail string
	if err := s.w.Pool.QueryRow(context.Background(), `SELECT count(*), COALESCE(max(detail), '') FROM school_activity
		WHERE school_id = $1 AND kind = 'records' AND action = $2`, s.school, action).Scan(&n, &detail); err != nil {
		t.Fatal(err)
	}
	return n, detail
}

// learnerSquad is the squad as a learner's own page reads it, or nil when it is not among their squads.
func (s squadWorld) learnerSquad(t *testing.T, learner int64) map[string]any {
	t.Helper()
	code, body := s.w.Call(learner, http.MethodGet, "/api/v1/learner/squads/", nil)
	if code != http.StatusOK {
		t.Fatalf("the learner's squads: %d %v", code, body)
	}
	list, _ := body["squads"].([]any)
	for _, one := range list {
		if sq, _ := one.(map[string]any); sq["id"] == s.slug {
			return sq
		}
	}
	return nil
}

func byID(list any, key string, id int64) map[string]any {
	rows, _ := list.([]any)
	for _, r := range rows {
		if row, _ := r.(map[string]any); row[key] == float64(id) {
			return row
		}
	}
	return nil
}

// The academic workflow audit of 24 December found that no teacher or leader could read a class's study squad: the
// class's teacher was answered with no squads and refused in the chat.
func TestTheClassTeacherAndTheSchoolsLeadersReadTheClassSquad(t *testing.T) {
	s := newSquadWorld(t)
	for name, staff := range map[string]int64{"the class's teacher": s.teacher, "the headteacher": s.head} {
		code, body := s.w.Call(staff, http.MethodGet, "/api/v1/class-squads/", nil)
		row := byID(body["squads"], "id", s.squad)
		if code != http.StatusOK || row == nil || row["class_id"] != float64(s.class) || row["members"] != float64(2) ||
			row["messages"] != float64(2) || row["open_cases"] != float64(0) {
			t.Errorf("%s lists the squad with its counts: %d %v", name, code, body)
		}
		code, body = s.w.Call(staff, http.MethodGet, s.path(), nil)
		if code != http.StatusOK {
			t.Fatalf("%s reads the squad: %d %v", name, code, body)
		}
		member := byID(body["members"], "learner_id", s.amina)
		msg := byID(body["messages"], "id", s.joelMsg)
		if member == nil || member["name"] == "" || member["in_class"] != true || member["removed"] != nil {
			t.Errorf("%s sees who is in it, by name: %v", name, body["members"])
		}
		if msg == nil || msg["text"] != "Nobody likes your answer" || msg["learner_id"] != float64(s.joel) || msg["name"] == "" || msg["removed"] != nil {
			t.Errorf("%s reads what was written and by whom: %v", name, body["messages"])
		}
	}

	var teacherName string
	if err := s.w.Pool.QueryRow(context.Background(), `SELECT full_name FROM accounts_user WHERE id = $1`, s.teacher).Scan(&teacherName); err != nil {
		t.Fatal(err)
	}
	if sq := s.learnerSquad(t, s.amina); sq["moderator"] != teacherName {
		t.Errorf("the learners' page names the class's teacher as the one who looks after the squad: %v", sq["moderator"])
	}

	otherSchool := s.w.School("Another School")
	strangers := map[string]int64{
		"a teacher at another school":       s.w.Person("teacher", "subject_teacher", otherSchool),
		"another school's headteacher":      s.w.Person("institution", "headteacher", otherSchool),
		"a teacher here with other classes": s.w.Person("teacher", "subject_teacher", s.school),
		"a parent":                          s.w.Person("parent", "", 0),
		"a learner in the squad":            s.amina,
	}
	for name, person := range strangers {
		if code, body := s.w.Call(person, http.MethodGet, s.path(), nil); code != http.StatusNotFound {
			t.Errorf("%s is told nothing of the squad: %d %v", name, code, body)
		}
		if code, body := s.w.Call(person, http.MethodGet, "/api/v1/class-squads/", nil); code != http.StatusOK || len(body["squads"].([]any)) != 0 {
			t.Errorf("%s has no squads to look after: %d %v", name, code, body)
		}
		if code, _ := s.w.Call(person, http.MethodPost, s.path("messages/", s.joelMsg, "/remove/"), map[string]any{"reason": "Unkind"}); code != http.StatusNotFound {
			t.Errorf("%s cannot take a message out: %d", name, code)
		}
		if code, _ := s.w.Call(person, http.MethodPost, s.path("members/", s.joel, "/remove/"), map[string]any{"reason": "Unkind"}); code != http.StatusNotFound {
			t.Errorf("%s cannot take a learner out: %d", name, code)
		}
	}
	if code, _ := s.w.Call(0, http.MethodGet, s.path(), nil); code != http.StatusUnauthorized {
		t.Errorf("signed out: %d", code)
	}
}

func TestAMessageTakenOutIsGoneForLearnersKeptForStaffAndRecorded(t *testing.T) {
	s := newSquadWorld(t)
	remove := s.path("messages/", s.joelMsg, "/remove/")
	if code, body := s.w.Call(s.teacher, http.MethodPost, remove, map[string]any{"reason": "  "}); code != http.StatusBadRequest {
		t.Errorf("a reason is needed: %d %v", code, body)
	}
	if code, body := s.w.Call(s.teacher, http.MethodPost, remove, map[string]any{"reason": "Unkind to a classmate"}); code != http.StatusOK {
		t.Fatalf("the teacher takes the message out: %d %v", code, body)
	}
	if code, _ := s.w.Call(s.head, http.MethodPost, remove, map[string]any{"reason": "Again"}); code != http.StatusOK {
		t.Errorf("taking it out again changes nothing: %d", code)
	}

	chat, _ := s.learnerSquad(t, s.amina)["chat"].([]any)
	if len(chat) != 1 || chat[0].(map[string]any)["text"] != "Supplier A costs 80,000 for 120 cards" {
		t.Errorf("learners no longer see it: %v", chat)
	}
	_, body := s.w.Call(s.head, http.MethodGet, s.path(), nil)
	msg := byID(body["messages"], "id", s.joelMsg)
	removed, _ := msg["removed"].(map[string]any)
	if msg["text"] != "Nobody likes your answer" || removed == nil || removed["reason"] != "Unkind to a classmate" || removed["by"] == "" || removed["at"] == nil {
		t.Errorf("staff still read it, with who took it out and why: %v", msg)
	}
	n, detail := s.logged(t, "Removed a study squad message")
	if n != 1 || strings.Contains(detail, "Nobody likes") || strings.Contains(detail, "Unkind") {
		t.Errorf("recorded once in the school's activity log, without the message or the reason: %d %q", n, detail)
	}

	other := newSquadWorld(t)
	if code, _ := s.w.Call(s.teacher, http.MethodPost, s.path("messages/", other.aminaMsg, "/remove/"), map[string]any{"reason": "Unkind"}); code != http.StatusNotFound {
		t.Errorf("a message of another squad is not this squad's: %d", code)
	}
}

func TestALearnerTakenOutOfTheSquadStaysOutUntilPutBack(t *testing.T) {
	s := newSquadWorld(t)
	remove, restore := s.path("members/", s.joel, "/remove/"), s.path("members/", s.joel, "/restore/")
	if code, body := s.w.Call(s.teacher, http.MethodPost, remove, map[string]any{}); code != http.StatusBadRequest {
		t.Errorf("a reason is needed: %d %v", code, body)
	}
	if code, body := s.w.Call(s.teacher, http.MethodPost, remove, map[string]any{"reason": "Repeated unkind messages"}); code != http.StatusOK {
		t.Fatalf("the teacher takes the learner out: %d %v", code, body)
	}

	if s.learnerSquad(t, s.joel) != nil {
		t.Error("the learner no longer reads the squad")
	}
	if code, _ := s.w.Call(s.joel, http.MethodPost, "/api/v1/learner/squads/"+s.slug+"/messages/", map[string]any{"body": "Back again"}); code != http.StatusForbidden {
		t.Errorf("nor writes in it: %d", code)
	}
	if members, _ := s.learnerSquad(t, s.amina)["members"].([]any); len(members) != 1 {
		t.Errorf("classmates no longer see them among its members: %v", members)
	}
	_, body := s.w.Call(s.teacher, http.MethodGet, s.path(), nil)
	removed, _ := byID(body["members"], "learner_id", s.joel)["removed"].(map[string]any)
	if removed == nil || removed["reason"] != "Repeated unkind messages" {
		t.Errorf("staff see that they were taken out and why: %v", body["members"])
	}
	if n, detail := s.logged(t, "Removed a learner from a study squad"); n != 1 || strings.Contains(detail, "unkind") {
		t.Errorf("recorded once, without the reason: %d %q", n, detail)
	}

	if code, body := s.w.Call(s.head, http.MethodPost, restore, nil); code != http.StatusOK {
		t.Fatalf("a leader puts the learner back: %d %v", code, body)
	}
	if s.learnerSquad(t, s.joel) == nil {
		t.Error("the learner reads the squad again")
	}
	if n, _ := s.logged(t, "Put a learner back in a study squad"); n != 1 {
		t.Errorf("putting back is recorded: %d", n)
	}

	stranger := s.w.Person("student", "student", s.school)
	if code, _ := s.w.Call(s.teacher, http.MethodPost, s.path("members/", stranger, "/remove/"), map[string]any{"reason": "x"}); code != http.StatusNotFound {
		t.Errorf("someone who never joined cannot be taken out: %d", code)
	}
}

func TestAMembersReportReachesTheTeacherAndNobodyElse(t *testing.T) {
	s := newSquadWorld(t)
	report := "/api/v1/learner/squads/" + s.slug + "/reports/"
	msg := fmt.Sprint(s.joelMsg)

	if code, body := s.w.Call(s.amina, http.MethodPost, report, map[string]any{"message_id": msg, "reason": " "}); code != http.StatusBadRequest {
		t.Errorf("a report says what is wrong: %d %v", code, body)
	}
	outsider := s.w.Person("student", "student", s.school)
	if code, _ := s.w.Call(outsider, http.MethodPost, report, map[string]any{"reason": "Let me in"}); code != http.StatusForbidden {
		t.Errorf("only a member reports: %d", code)
	}
	other := newSquadWorld(t)
	if code, _ := s.w.Call(s.amina, http.MethodPost, report, map[string]any{"message_id": fmt.Sprint(other.aminaMsg), "reason": "x"}); code != http.StatusNotFound {
		t.Errorf("a message of another squad cannot be reported here: %d", code)
	}

	code, body := s.w.Call(s.amina, http.MethodPost, report, map[string]any{"message_id": msg, "reason": "This was unkind to me"})
	if code != http.StatusCreated || body["id"] == nil || body["notified"] != true {
		t.Fatalf("a member reports a message: %d %v", code, body)
	}
	id := int64(body["id"].(float64))
	if code, again := s.w.Call(s.amina, http.MethodPost, report, map[string]any{"message_id": msg, "reason": "Still unkind"}); code != http.StatusOK || again["id"] != float64(id) {
		t.Errorf("reporting the same message again while it is open adds nothing: %d %v", code, again)
	}
	if n := s.w.Notes(s.teacher, "squad_report"); n != 1 {
		t.Errorf("the class's teacher is told once: %d", n)
	}
	var title, note string
	if err := s.w.Pool.QueryRow(context.Background(), `SELECT title, body FROM inbox_notifications WHERE user_id = $1 AND kind = 'squad_report'`,
		s.teacher).Scan(&title, &note); err != nil {
		t.Fatal(err)
	}
	if strings.Contains(title+note, "unkind") || strings.Contains(title+note, "Nobody likes") {
		t.Errorf("the notice carries neither the report nor the message: %q %q", title, note)
	}
	if sq := s.learnerSquad(t, s.joel); sq["reports"] != nil {
		t.Errorf("other members are not shown reports: %v", sq["reports"])
	}

	queue := func() map[string]any {
		_, body := s.w.Call(s.teacher, http.MethodGet, "/api/v1/class-squads/cases/", nil)
		if list, _ := body["cases"].([]any); len(list) == 1 {
			return list[0].(map[string]any)
		}
		t.Fatalf("the teacher's queue: %v", body)
		return nil
	}
	row := queue()
	if fmt.Sprint(row["reasons"]) != "[This was unkind to me]" || row["message_id"] != float64(s.joelMsg) || row["decided"] != nil {
		t.Fatalf("the teacher reads the report: %v", row)
	}
	_, list := s.w.Call(s.head, http.MethodGet, "/api/v1/class-squads/", nil)
	if byID(list["squads"], "id", s.squad)["open_cases"] != float64(1) {
		t.Errorf("the list counts it as open: %v", list)
	}

	decide := fmt.Sprintf("/api/v1/class-squads/cases/%v/decide/", row["id"])
	if code, body := s.w.Call(s.amina, http.MethodPost, decide, map[string]any{"decision": "keep", "note": "Fine"}); code != http.StatusNotFound {
		t.Errorf("a learner cannot answer a report: %d %v", code, body)
	}
	if code, body := s.w.Call(s.teacher, http.MethodPost, decide, map[string]any{"decision": "keep", "note": "Spoke to both learners"}); code != http.StatusOK {
		t.Fatalf("the teacher answers it: %d %v", code, body)
	}
	if decided, _ := queue()["decided"].(map[string]any); decided == nil || decided["note"] != "Spoke to both learners" || decided["by"] == "" {
		t.Errorf("the answer is kept with who gave it: %v", decided)
	}
	if n, detail := s.logged(t, "Decided a study squad case"); n != 1 || strings.Contains(detail, "Spoke") {
		t.Errorf("recorded once, without the note: %d %q", n, detail)
	}
}
