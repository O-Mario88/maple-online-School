package assignmentwork

import (
	"net/http"
	"testing"
)

// save sends work from a device that last read the version it names ("" sends none, as an older app does).
func (r room) save(version string, draft map[string]any) (int, map[string]any) {
	r.T.Helper()
	return r.CallWithHeaders(r.learner, http.MethodPut, r.path+"/work/", draft, sentFrom(version))
}

func (r room) handIn(version string, draft map[string]any) (int, map[string]any) {
	r.T.Helper()
	return r.CallWithHeaders(r.learner, http.MethodPost, r.path+"/submit/", draft, sentFrom(version))
}

func sentFrom(version string) map[string]string {
	if version == "" {
		return nil
	}
	return map[string]string{"If-Match": `"` + version + `"`}
}

func versionOf(t *testing.T, body map[string]any) string {
	t.Helper()
	v, _ := body["version"].(string)
	if v == "" {
		t.Fatalf("no version in %v", body)
	}
	return v
}

func TestWorkFromAnotherDeviceIsNeverReplacedUnseen(t *testing.T) {
	r := newRoom(t, `{}`)
	opened := versionOf(t, r.work())
	code, body := r.save(opened, map[string]any{"solution": "From the phone"})
	if code != http.StatusOK {
		t.Fatalf("the phone's save = %d %v", code, body)
	}
	phone := versionOf(t, body)
	if phone == opened || phone != versionOf(t, r.work()) {
		t.Errorf("version after a save = %q, was %q, reads %q", phone, opened, versionOf(t, r.work()))
	}

	// The laptop opened the page before the phone saved.
	laptop := map[string]any{"solution": "From the laptop"}
	if code, body := r.save(opened, laptop); code != http.StatusPreconditionFailed || body["code"] != "stale_revision" {
		t.Errorf("the laptop's save = %d %v, want 412", code, body)
	}
	if code, body := r.handIn(opened, laptop); code != http.StatusPreconditionFailed || body["code"] != "stale_revision" {
		t.Errorf("the laptop's hand-in = %d %v, want 412", code, body)
	}
	if w := r.work(); w["solution"] != "From the phone" || w["status"] != "draft" {
		t.Errorf("kept = %v (%v)", w["solution"], w["status"])
	}

	// Once it has read the phone's words it may save and hand in.
	both := map[string]any{"solution": "From the phone\n\nFrom the laptop"}
	code, body = r.save(phone, both)
	if code != http.StatusOK {
		t.Fatalf("the joined save = %d %v", code, body)
	}
	joined := versionOf(t, body)
	if code, body := r.handIn(joined, both); code != http.StatusCreated {
		t.Fatalf("hand-in = %d %v", code, body)
	}
	// Its answer was lost, so the same hand-in comes again: one receipt.
	if code, body := r.handIn(joined, both); code != http.StatusOK {
		t.Errorf("the same hand-in again = %d %v", code, body)
	}
}

func TestTickingAndUploadingDoNotMakeAnotherDevicesWordsOutOfDate(t *testing.T) {
	r := newRoom(t, `{}`)
	opened := versionOf(t, r.work())
	if code, _ := r.save(opened, map[string]any{"checklist": map[string]bool{"work": true}}); code != http.StatusOK {
		t.Fatalf("tick = %d", code)
	}
	if code, body := r.save(opened, map[string]any{"solution": "A"}); code != http.StatusOK {
		t.Errorf("save after a tick = %d %v", code, body)
	}
}

func TestAnAppThatNamesNoVersionStillSaves(t *testing.T) {
	r := newRoom(t, `{}`)
	for _, words := range []string{"One", "Two"} {
		if code, body := r.save("", map[string]any{"solution": words}); code != http.StatusOK {
			t.Errorf("save %q = %d %v", words, code, body)
		}
	}
}
