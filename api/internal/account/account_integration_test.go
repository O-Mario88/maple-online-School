package account

import (
	"context"
	"net/http"
	"testing"

	"github.com/go-chi/chi/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/testkit"
)

func accountWorld(t *testing.T) *testkit.World {
	t.Helper()
	w := testkit.New(t)
	r := chi.NewRouter()
	NewHandler(w.Pool, w.Auth.RequireUser).WithSquadChat(true).Mount(r)
	w.Router = r
	return w
}

func TestALearnerReadsTheirAccountFromTheirSchoolsRecords(t *testing.T) {
	w := accountWorld(t)
	ctx := context.Background()
	school := w.School("Kampala Hill School")
	learner := w.Person("student", "student", school)
	mum := w.Person("parent", "", 0)
	w.LinkParent(mum, learner, "approved")
	dad := w.Person("parent", "", 0)
	w.LinkParent(dad, learner, "pending")
	if _, err := w.Pool.Exec(ctx, `UPDATE accounts_user SET phone = '+256772123418' WHERE id = $1`, learner); err != nil {
		t.Fatal(err)
	}
	if _, err := w.Pool.Exec(ctx, `UPDATE accounts_studentprofile SET student_id_number = 'MLP-UG-2026-004812' WHERE user_id = $1`, learner); err != nil {
		t.Fatal(err)
	}
	var schoolName, mumName string
	_ = w.Pool.QueryRow(ctx, `SELECT name FROM institutions_institution WHERE id = $1`, school).Scan(&schoolName)
	_ = w.Pool.QueryRow(ctx, `SELECT full_name FROM accounts_user WHERE id = $1`, mum).Scan(&mumName)

	code, a := w.Call(learner, http.MethodGet, "/api/v1/learner/account/", nil)
	if code != http.StatusOK {
		t.Fatalf("a learner reads their account: %d %v", code, a)
	}
	if a["school"] != schoolName || a["learner_id"] != "MLP-UG-2026-004812" {
		t.Errorf("the school and learner ID come from the school's records: %v", a)
	}
	// Only an approved guardian is named; the phone shows only its last digits.
	if a["guardian"] != mumName+" (Mum) · approved" {
		t.Errorf("the approved guardian: %v", a["guardian"])
	}
	if a["phone"] != "+256 772 ••• 418" {
		t.Errorf("the phone, masked: %v", a["phone"])
	}
	if a["daily_goal_minutes"] != nil || a["study_time"] != nil {
		t.Errorf("no goal or study time until the learner picks them: %v", a)
	}
}

func TestALearnerWithNoSchoolHasNoSchoolRecords(t *testing.T) {
	w := accountWorld(t)
	learner := w.Person("student", "", 0)
	code, a := w.Call(learner, http.MethodGet, "/api/v1/learner/account/", nil)
	if code != http.StatusOK || a["school"] != nil || a["learner_id"] != nil || a["guardian"] != nil || a["phone"] != nil {
		t.Fatalf("an independent learner: %d %v", code, a)
	}
}

func TestALearnerChangesTheirNameGoalAndStudyTime(t *testing.T) {
	w := accountWorld(t)
	learner := w.Person("student", "", 0)
	body := map[string]any{"full_name": "  Amina Nakato ", "daily_goal_minutes": 30, "study_time": "after_school"}
	code, a := w.Call(learner, http.MethodPut, "/api/v1/learner/account/", body)
	if code != http.StatusOK || a["full_name"] != "Amina Nakato" || a["daily_goal_minutes"] != float64(30) || a["study_time"] != "after_school" {
		t.Fatalf("the saved account is read back: %d %v", code, a)
	}
	var name string
	_ = w.Pool.QueryRow(context.Background(), `SELECT full_name FROM accounts_user WHERE id = $1`, learner).Scan(&name)
	if name != "Amina Nakato" {
		t.Errorf("the name is the account's own: %q", name)
	}
	// Saving again changes the same preferences.
	body["daily_goal_minutes"] = 45
	body["study_time"] = "weekends"
	if code, a := w.Call(learner, http.MethodPut, "/api/v1/learner/account/", body); code != http.StatusOK || a["daily_goal_minutes"] != float64(45) || a["study_time"] != "weekends" {
		t.Errorf("a second save: %d %v", code, a)
	}
}

func TestALearnerSavesTheirNameBeforePickingAGoal(t *testing.T) {
	w := accountWorld(t)
	learner := w.Person("student", "", 0)
	code, a := w.Call(learner, http.MethodPut, "/api/v1/learner/account/", map[string]any{"full_name": "Amina Nakato", "daily_goal_minutes": nil, "study_time": nil})
	if code != http.StatusOK || a["full_name"] != "Amina Nakato" || a["daily_goal_minutes"] != nil || a["study_time"] != nil {
		t.Fatalf("only the name is saved: %d %v", code, a)
	}
}

func TestAnAccountSaveIsChecked(t *testing.T) {
	w := accountWorld(t)
	learner := w.Person("student", "", 0)
	for _, body := range []map[string]any{
		{"full_name": "A", "daily_goal_minutes": 30, "study_time": "evening"},
		{"full_name": "Amina", "daily_goal_minutes": 20, "study_time": "evening"},
		{"full_name": "Amina", "daily_goal_minutes": 30, "study_time": "midnight"},
		{"full_name": "Amina", "daily_goal_minutes": 30, "study_time": nil},
		{"full_name": "Amina", "daily_goal_minutes": nil, "study_time": "evening"},
	} {
		if code, _ := w.Call(learner, http.MethodPut, "/api/v1/learner/account/", body); code != http.StatusBadRequest {
			t.Errorf("%v: want 400, got %d", body, code)
		}
	}
}

func TestOnlyLearnersHaveALearnerAccount(t *testing.T) {
	w := accountWorld(t)
	teacher := w.Person("teacher", "", 0)
	if code, _ := w.Call(teacher, http.MethodGet, "/api/v1/learner/account/", nil); code != http.StatusForbidden {
		t.Errorf("a teacher: want 403, got %d", code)
	}
	if code, _ := w.Call(0, http.MethodGet, "/api/v1/learner/account/", nil); code != http.StatusUnauthorized {
		t.Errorf("a visitor: want 401, got %d", code)
	}
}

func TestALearnerFlipsTheirAccountSwitches(t *testing.T) {
	w := accountWorld(t)
	learner := w.Person("student", "", 0)

	code, a := w.Call(learner, http.MethodGet, "/api/v1/learner/account/", nil)
	want := map[string]any{"low_data": false, "wifi_only_downloads": true, "study_reminders": false, "squad_leaderboard": true, "sms_from_teachers": false}
	if code != http.StatusOK || !sameSwitches(a["settings"], want) {
		t.Fatalf("a new learner's switches start at Maple's defaults: %d %v", code, a["settings"])
	}

	on := map[string]any{"low_data": true, "wifi_only_downloads": false, "study_reminders": true, "squad_leaderboard": false, "sms_from_teachers": true}
	code, a = w.Call(learner, http.MethodPut, "/api/v1/learner/account/settings/", on)
	if code != http.StatusOK || !sameSwitches(a["settings"], on) {
		t.Fatalf("the saved switches come back with the account: %d %v", code, a)
	}
	if _, again := w.Call(learner, http.MethodGet, "/api/v1/learner/account/", nil); !sameSwitches(again["settings"], on) {
		t.Errorf("the switches are kept: %v", again["settings"])
	}

	if code, _ := w.Call(learner, http.MethodPut, "/api/v1/learner/account/settings/", map[string]any{"low_data": true}); code != http.StatusBadRequest {
		t.Errorf("every switch is sent: %d", code)
	}
	teacher := w.Person("teacher", "", 0)
	if code, _ := w.Call(teacher, http.MethodPut, "/api/v1/learner/account/settings/", on); code != http.StatusForbidden {
		t.Errorf("only learners have these switches: %d", code)
	}
}

func sameSwitches(got any, want map[string]any) bool {
	m, ok := got.(map[string]any)
	if !ok || len(m) != len(want) {
		return false
	}
	for k, v := range want {
		if m[k] != v {
			return false
		}
	}
	return true
}
