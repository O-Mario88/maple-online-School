package institutions

import (
	"net/http"
	"strconv"
	"testing"
)

const instRostersURL = "/api/v1/institutions/rosters/"

func TestSchoolAdminRostersLifecycleAndIsolation(t *testing.T) {
	w := newWorld(t)

	schoolID := w.School("Roster School")
	otherSchool := w.School("Other Roster School")
	head := w.Person("institution", "headteacher", schoolID)
	otherHead := w.Person("institution", "headteacher", otherSchool)
	student := w.Person("student", "student", schoolID)
	track(t, w, schoolID)
	track(t, w, otherSchool)

	// 1. Non-leader gets 403.
	if code, _ := w.Call(student, http.MethodGet, instRostersURL, nil); code != http.StatusForbidden {
		t.Errorf("student get rosters: want 403, got %d", code)
	}

	// 2. Head gets 200 (creates default empty staging batch if none seeded yet).
	code, body := w.Call(head, http.MethodGet, instRostersURL, nil)
	if code != http.StatusOK {
		t.Fatalf("get rosters: %d %v", code, body)
	}
	// Never the sample admin's photo or count (audit finding F-015).
	if me := body["me"].(map[string]any); me["avatar"] != "" || me["notifications"] != float64(0) {
		t.Errorf("a leader with no photo or notifications: %v", me)
	}

	// 3. Add a row with a missing email -> starts as 'Missing email'.
	code, added := w.Call(head, http.MethodPost, instRostersURL+"rows/", map[string]any{
		"audience": "Students",
		"first":    "Amina",
		"last":     "Nambi",
		"cls":      "P4A",
		"dob":      "2015-05-10",
		"gender":   "Female",
		"phone":    "+256 772 555 111",
		"email":    "",
	})
	if code != http.StatusCreated {
		t.Fatalf("add row: %d %v", code, added)
	}
	if added["status"] != "Missing email" {
		t.Errorf("want Missing email, got %v", added["status"])
	}
	rowID := int64(added["id"].(float64))
	rowIDStr := strconv.FormatInt(rowID, 10)

	// 4. Other school's head cannot patch this school's row.
	if code, _ := w.Call(otherHead, http.MethodPatch, instRostersURL+"rows/"+rowIDStr+"/", map[string]any{"email": "hacker@bad.com"}); code != http.StatusNotFound {
		t.Errorf("otherHead patch row: want 404, got %d", code)
	}

	// 5. Fixing email flips status to 'Ready'.
	code, fixed := w.Call(head, http.MethodPatch, instRostersURL+"rows/"+rowIDStr+"/", map[string]any{
		"email": "amina.parent@gmail.com",
	})
	if code != http.StatusOK || fixed["status"] != "Ready" {
		t.Fatalf("fix email: %d %v", code, fixed)
	}

	// 6. Commit/import selected rows -> marks imported and appends Recent Imports history.
	code, imp := w.Call(head, http.MethodPost, instRostersURL+"import/", map[string]any{
		"audience": "Students",
		"ids":      []int64{rowID},
	})
	if code != http.StatusOK || int(imp["imported"].(float64)) != 1 {
		t.Fatalf("import rows: %d %v", code, imp)
	}

	// 7. Dispatch QR / SMS claim codes returns 200 and count.
	code, disp := w.Call(head, http.MethodPost, instRostersURL+"dispatch-codes/", map[string]any{
		"channel": "sms",
		"count":   1,
	})
	if code != http.StatusOK || disp["channel"] != "sms" {
		t.Fatalf("dispatch codes: %d %v", code, disp)
	}

	// 8. Add another row and remove it via /rows/remove/.
	code, extra := w.Call(head, http.MethodPost, instRostersURL+"rows/", map[string]any{
		"first": "Peter", "last": "Kato", "cls": "P4B", "email": "peter@gmail.com",
	})
	if code != http.StatusCreated {
		t.Fatalf("add extra row: %d", code)
	}
	extraID := int64(extra["id"].(float64))
	code, rem := w.Call(head, http.MethodPost, instRostersURL+"rows/remove/", map[string]any{
		"ids": []int64{extraID},
	})
	if code != http.StatusOK || int(rem["removed"].(float64)) != 1 {
		t.Fatalf("remove rows: %d %v", code, rem)
	}
}
