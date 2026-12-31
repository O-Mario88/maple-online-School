package subjects

import (
	"fmt"
	"net/http"
	"testing"
)

// A book report, a video-based activity and past-paper practice are published only on their book, video or paper, and
// the learner is told which part of it to use (acceptance audit of 25 December 2026, A96).
func TestAnActivityIsNotPublishedWithoutItsBookVideoOrPaper(t *testing.T) {
	aw := newActivityWorld(t)
	book := aw.shelved(t, "Learner's Book 1", 214)
	video := aw.item("How a trader works out profit", "video", "institution", "published", aw.maths, aw.level, nil, aw.school)
	elsewhere := aw.item("Next door's video", "video", "institution", "published", aw.maths, aw.level, nil, aw.w.School("Next door"))

	set := func(format string, more map[string]any) map[string]any {
		body := aw.water(true)
		body["format"] = format
		for k, v := range more {
			body[k] = v
		}
		return body
	}
	watch := func(item string, from, to any) map[string]any {
		return map[string]any{"video": map[string]any{"item_id": item, "from_minute": from, "to_minute": to}}
	}
	for name, body := range map[string]map[string]any{
		"a book report on no book":           set("book_report", nil),
		"a video-based activity on no video": set("video", nil),
		"past-paper practice on no paper":    set("past_paper", nil),
		"a book watched as a video":          set("video", watch(book, nil, nil)),
		"another school's video":             set("video", watch(elsewhere, nil, nil)),
		"minutes the wrong way round":        set("video", watch(video, 12, 4)),
		"one minute alone":                   set("video", watch(video, 4, nil)),
		"a video on a case study":            set("case_study", watch(video, nil, nil)),
	} {
		if code, out := aw.staff(aw.teacher2, http.MethodPost, "", body); code != http.StatusBadRequest {
			t.Errorf("%s = %d %v", name, code, out["detail"])
		}
	}
	film := aw.report(video, "information")
	if code, out := aw.staff(aw.teacher2, http.MethodPost, "", film); code != http.StatusBadRequest {
		t.Errorf("a report on a video = %d %v", code, out["detail"])
	}

	// A draft may wait for its video, and is held to it when it is published.
	draft := set("video", nil)
	draft["publish"] = false
	code, made := aw.staff(aw.teacher2, http.MethodPost, "", draft)
	if code != http.StatusCreated || made["video"] != nil {
		t.Fatalf("a draft with no video yet = %d %v", code, made)
	}
	at := fmt.Sprintf("%d/", num(made["id"]))
	if code, out := aw.staff(aw.teacher2, http.MethodPut, at, set("video", nil)); code != http.StatusBadRequest {
		t.Errorf("publishing the draft with no video = %d %v", code, out["detail"])
	}
	if code, out := aw.staff(aw.teacher2, http.MethodPut, at, set("video", watch(video, 4, 12))); code != http.StatusOK {
		t.Fatalf("publishing it with one = %d %v", code, out)
	}
	// An edit that says nothing of the video keeps it.
	if code, out := aw.staff(aw.teacher2, http.MethodPut, at, set("video", nil)); code != http.StatusOK || out["video"] == nil {
		t.Errorf("an edit without the video = %d %v", code, out["video"])
	}

	_, view := aw.learnerCall(http.MethodGet, "activities/"+at, nil)
	activity, _ := view["activity"].(map[string]any)
	seen, _ := activity["video"].(map[string]any)
	item, _ := seen["item"].(map[string]any)
	if item["id"] != video || seen["title"] != "How a trader works out profit" || num(seen["from_minute"]) != 4 || num(seen["to_minute"]) != 12 {
		t.Errorf("what the learner is told to watch = %v", seen)
	}

	// Set as something else, it is on no video any more.
	if code, out := aw.staff(aw.teacher2, http.MethodPut, at, set("case_study", nil)); code != http.StatusOK || out["video"] != nil {
		t.Errorf("a case study keeps the video: %d %v", code, out["video"])
	}
}

// The parts Maple proposes ask a learner to name the page, so a page named in an answer is the report's evidence.
func TestAPageNamedInAnAnswerIsEvidenceFromTheBook(t *testing.T) {
	aw := newActivityWorld(t)
	_, made := aw.staff(aw.teacher2, http.MethodPost, "", aw.report(aw.shelved(t, "Learner's Book 2", 214), "textbook"))
	path := fmt.Sprintf("activities/%d/", num(made["id"]))
	hand := func(second string) int {
		aw.learnerCall(http.MethodPut, path+"attempt/", workOf([]string{"A trader compares cost and price.", second, "Each step adds a cost.", "Unsold stock.", "My aunt counts transport."}))
		code, _ := aw.learnerCall(http.MethodPost, path+"attempt/submit/", nil)
		return code
	}
	for _, says := range []string{"The table of costs.", "Page 120 has it.", "She sold 44 bags."} {
		if code := hand(says); code != http.StatusBadRequest {
			t.Errorf("%q handed in as evidence = %d", says, code)
		}
	}
	if code := hand("The table on page 44 shows transport as a cost."); code != http.StatusOK {
		t.Errorf("a page named in an answer = %d", code)
	}
}
