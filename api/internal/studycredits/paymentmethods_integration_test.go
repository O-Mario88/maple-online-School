package studycredits_test

import (
	"fmt"
	"net/http"
	"testing"

	"github.com/O-Mario88/maple-online-School/api/internal/testkit"
)

const methodsPath = "/api/v1/payment-methods/"

func methods(t *testing.T, w *testkit.World, who int64) []map[string]any {
	t.Helper()
	code, out := w.Call(who, http.MethodGet, methodsPath, nil)
	if code != http.StatusOK {
		t.Fatalf("the methods: %d %v", code, out)
	}
	var list []map[string]any
	for _, m := range out["methods"].([]any) {
		list = append(list, m.(map[string]any))
	}
	return list
}

func addNumber(w *testkit.World, who int64, kind, phone string) (int, map[string]any) {
	return w.Call(who, http.MethodPost, methodsPath, map[string]any{"kind": kind, "phone": phone})
}

func TestALearnerSavesMobileMoneyNumbersAndChoosesTheirPrimary(t *testing.T) {
	w, _ := world(t)
	learner := holderAs(t, w, "student")
	if got := methods(t, w, learner); len(got) != 0 {
		t.Fatalf("nothing saved yet: %v", got)
	}

	code, mtn := addNumber(w, learner, "mtn", "0772 123 456")
	if code != http.StatusCreated {
		t.Fatalf("an MTN number: %d %v", code, mtn)
	}
	m := mtn["method"].(map[string]any)
	if m["kind"] != "mtn" || m["label"] != "MTN Mobile Money" || m["sub"] != "+256 772 123 456" || m["phone"] != "+256772123456" || m["primary"] != true {
		t.Errorf("the first method is primary, written as the page shows it: %v", m)
	}
	code, airtel := addNumber(w, learner, "airtel", "+256701987654")
	if code != http.StatusCreated || airtel["method"].(map[string]any)["primary"] != false || airtel["method"].(map[string]any)["label"] != "Airtel Money" {
		t.Fatalf("an Airtel number: %d %v", code, airtel)
	}
	for _, bad := range []struct{ kind, phone string }{{"mtn", "0701987654"}, {"airtel", "0772000111"}, {"mtn", "12345"}, {"card", "4242424242424242"}} {
		if code, out := addNumber(w, learner, bad.kind, bad.phone); code != http.StatusBadRequest {
			t.Errorf("%s %s is refused: %d %v", bad.kind, bad.phone, code, out)
		}
	}
	if code, _ := addNumber(w, learner, "mtn", "+256 772 123 456"); code != http.StatusConflict {
		t.Errorf("a number saved twice: %d", code)
	}

	mtnID := m["id"].(string)
	airtelID := airtel["method"].(map[string]any)["id"].(string)
	if code, out := w.Call(learner, http.MethodPost, methodsPath+airtelID+"/primary/", nil); code != http.StatusOK {
		t.Fatalf("make Airtel primary: %d %v", code, out)
	}
	primaries := 0
	for _, x := range methods(t, w, learner) {
		if x["primary"] == true {
			primaries++
			if x["id"] != airtelID {
				t.Errorf("Airtel is primary: %v", x)
			}
		}
	}
	if primaries != 1 {
		t.Errorf("one primary method: %d", primaries)
	}

	other := holder(t, w)
	if code, _ := w.Call(other, http.MethodDelete, methodsPath+airtelID+"/", nil); code != http.StatusNotFound {
		t.Errorf("someone else's method: %d", code)
	}
	if code, _ := w.Call(learner, http.MethodDelete, methodsPath+airtelID+"/", nil); code != http.StatusNoContent {
		t.Fatalf("remove the primary: %d", code)
	}
	left := methods(t, w, learner)
	if len(left) != 1 || left[0]["id"] != mtnID || left[0]["primary"] != true {
		t.Errorf("the MTN number is primary again: %v", left)
	}
	if code, _ := w.Call(learner, http.MethodDelete, fmt.Sprintf("%s%s/", methodsPath, "x1"), nil); code != http.StatusNotFound {
		t.Errorf("a made-up id: %d", code)
	}

	teacher := w.Person("teacher", "", 0)
	if code, _ := w.Call(teacher, http.MethodGet, methodsPath, nil); code != http.StatusForbidden {
		t.Errorf("a teacher saves no methods here: %d", code)
	}
}
