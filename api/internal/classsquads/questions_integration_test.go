package classsquads

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"image"
	"image/png"
	"mime/multipart"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"
)

func (r runWorld) sends(learner int64, message map[string]any) (int, map[string]any) {
	return r.w.Call(learner, http.MethodPost, "/api/v1/learner/squads/"+r.madeSlug+"/messages/", message)
}

// puts is a message the test needs in the room, by its id.
func (r runWorld) puts(learner int64, message map[string]any) string {
	r.t.Helper()
	code, body := r.sends(learner, message)
	if code != http.StatusCreated {
		r.t.Fatalf("send %v = %d %v", message, code, body)
	}
	return body["id"].(string)
}

// readRoom is the squad's own room as a learner reads it, by message id.
func (r runWorld) readRoom(learner int64) map[string]map[string]any {
	r.t.Helper()
	code, body := r.w.Call(learner, http.MethodGet, "/api/v1/learner/squads/", nil)
	if code != http.StatusOK {
		r.t.Fatalf("read the squads = %d %v", code, body)
	}
	out := map[string]map[string]any{}
	for _, x := range body["squads"].([]any) {
		if s := x.(map[string]any); s["id"] == r.madeSlug {
			for _, m := range s["chat"].([]any) {
				out[m.(map[string]any)["id"].(string)] = m.(map[string]any)
			}
		}
	}
	return out
}

func (r runWorld) counts() (questions, disputes any) {
	r.t.Helper()
	_, body := r.w.Call(r.teacher, http.MethodGet, "/api/v1/class-squads/", nil)
	for _, x := range body["squads"].([]any) {
		if s := x.(map[string]any); int64(s["id"].(float64)) == r.made {
			return s["open_questions"], s["disputes"]
		}
	}
	return nil, nil
}

func newRoom(t *testing.T) runWorld {
	t.Helper()
	r := newRunWorld(t)
	r.openChat()
	return r
}

// Audit S05: "question from a textbook/video, reply, attach working, challenge, pin a correction, reopen."
func TestALearnersQuestionIsAnsweredChallengedAndSettled(t *testing.T) {
	r := newRoom(t)
	book := r.item("Profit and Loss", "textbook", "global", nil)
	elsewhere := map[string]any{"body": "Look here", "source": map[string]any{"ref": "item:00000000-0000-0000-0000-000000000000"}}
	if code, body := r.sends(r.amina, elsewhere); code != http.StatusBadRequest {
		t.Errorf("a source the squad can't open = %d %v", code, body)
	}
	question := r.puts(r.amina, map[string]any{"body": "Why do we divide by cost?", "kind": "question", "source": map[string]any{"ref": book, "at": 18}})
	asked := r.readRoom(r.joel)[question]
	source, _ := asked["source"].(map[string]any)
	if asked["kind"] != "question" || asked["answered"] != false || source == nil || source["title"] != "Profit and Loss" ||
		source["link"] != "/learn/library/"+strings.TrimPrefix(book, "item:")+"?page=18" {
		t.Fatalf("Joel reads the question as %v", asked)
	}
	if q, _ := r.counts(); q != 1.0 {
		t.Errorf("the teacher sees %v questions waiting", q)
	}

	answer := r.puts(r.joel, map[string]any{"body": "Divide by sales.", "reply_to": question})
	if code, body := r.sends(r.amina, map[string]any{"body": "I think not.", "kind": "challenge"}); code != http.StatusBadRequest {
		t.Errorf("a challenge of nothing = %d %v", code, body)
	}
	r.puts(r.amina, map[string]any{"body": "The book divides by cost.", "kind": "challenge", "reply_to": answer})
	if room := r.readRoom(r.joel); room[answer]["disputed"] != true || room[answer]["reply_to"] != question || room[question]["disputed"] != false {
		t.Errorf("the challenged answer reads %v", room[answer])
	}
	if _, d := r.counts(); d != 1.0 {
		t.Errorf("the teacher sees %v disputes", d)
	}

	told := map[int64]int{r.amina: r.w.Notes(r.amina, "study"), r.joel: r.w.Notes(r.joel, "study")}
	for range 2 {
		if code, body := r.post(r.teacher, map[string]any{"text": "Divide the profit by the cost."}, "messages/", answer, "/correct/"); code != http.StatusOK {
			t.Fatalf("correct = %d %v", code, body)
		}
	}
	for who, before := range told {
		if n := r.w.Notes(who, "study") - before; n != 1 {
			t.Errorf("learner %d was told of the correction %d times", who, n)
		}
	}
	if room := r.readRoom(r.joel); room[answer]["disputed"] != false || room[answer]["correction"] != "Divide the profit by the cost." {
		t.Errorf("the corrected answer reads %v", room[answer])
	}

	mark := func(who int64, answered bool) int {
		code, _ := r.w.Call(who, http.MethodPost, "/api/v1/learner/squads/"+r.madeSlug+"/messages/"+question+"/answered/", map[string]any{"answered": answered})
		return code
	}
	if code := mark(r.joel, true); code != http.StatusNotFound {
		t.Errorf("Joel closes Amina's question = %d", code)
	}
	if code := mark(r.amina, true); code != http.StatusOK || r.readRoom(r.joel)[question]["answered"] != true {
		t.Errorf("Amina says it is answered = %d", code)
	}
	if code := mark(r.amina, false); code != http.StatusOK || r.readRoom(r.joel)[question]["reopened"] != true {
		t.Errorf("Amina opens it again = %d", code)
	}

	// A right answer the teacher verifies answers the question too.
	right := r.puts(r.joel, map[string]any{"body": "Divide by cost, the money put in.", "reply_to": question})
	if code, _ := r.post(r.teacher, map[string]any{"verified": true}, "messages/", right, "/verify/"); code != http.StatusOK {
		t.Fatalf("verify = %d", code)
	}
	if room := r.readRoom(r.amina); room[question]["answered"] != true || room[question]["reopened"] != false || room[right]["verified"] != true {
		t.Errorf("after the verified answer = %v", room[question])
	}
	// Whoever challenges what was verified opens the matter again.
	r.puts(r.amina, map[string]any{"body": "Does that hold for a loss?", "kind": "challenge", "reply_to": right})
	if r.readRoom(r.joel)[right]["disputed"] != true {
		t.Error("a later challenge is lost")
	}
}

func TestAMessageSentAgainIsStillOneMessage(t *testing.T) {
	r := newRoom(t)
	message := map[string]any{"body": "Cost is 25,000.", "client_key": "phone-1"}
	var both sync.WaitGroup
	ids := make([]any, 2)
	for i := range ids {
		both.Go(func() {
			if code, body := r.sends(r.amina, message); code == http.StatusCreated || code == http.StatusOK {
				ids[i] = body["id"]
			}
		})
	}
	both.Wait()
	if ids[0] == nil || ids[0] != ids[1] || len(r.readRoom(r.joel)) != 1 {
		t.Errorf("sent twice at once: ids %v, %d messages", ids, len(r.readRoom(r.joel)))
	}
	if code, _ := r.sends(r.amina, map[string]any{"body": "Cost is 30,000.", "client_key": "phone-1"}); code != http.StatusConflict {
		t.Errorf("other words under the same key = %d", code)
	}
	if code, _ := r.sends(r.joel, message); code != http.StatusCreated {
		t.Errorf("another learner's own key = %d", code)
	}
}

// told counts the notices with a title that somebody has, none of which may carry a teacher's private note.
func (r runWorld) told(user int64, title string) int {
	r.w.T.Helper()
	var n, leaks int
	if err := r.w.Pool.QueryRow(context.Background(), `SELECT count(*) FILTER (WHERE title = $2), count(*) FILTER (WHERE body LIKE '%family photograph%')
		FROM inbox_notifications WHERE user_id = $1`, user, title).Scan(&n, &leaks); err != nil {
		r.w.T.Fatalf("count the notices: %v", err)
	}
	if leaks > 0 {
		r.w.T.Error("a notice carries the teacher's private note")
	}
	return n
}

// working is a form with a message and the pages of a file, as the app sends it.
func (r runWorld) working(who int64, message map[string]any, name string, pages ...[]byte) (int, map[string]any) {
	r.t.Helper()
	var body bytes.Buffer
	form := multipart.NewWriter(&body)
	words, _ := json.Marshal(message)
	_ = form.WriteField("message", string(words))
	for _, data := range pages {
		part, err := form.CreateFormFile("file", name)
		if err != nil {
			r.t.Fatal(err)
		}
		_, _ = part.Write(data)
	}
	_ = form.Close()
	req := httptest.NewRequest(http.MethodPost, "/api/v1/learner/squads/"+r.madeSlug+"/messages/", &body)
	req.Header.Set("Content-Type", form.FormDataContentType())
	code, raw := r.w.Raw(who, req)
	var out map[string]any
	_ = json.Unmarshal([]byte(raw), &out)
	return code, out
}

func (r runWorld) opens(who int64, path string) int {
	code, _ := r.w.Raw(who, httptest.NewRequest(http.MethodGet, path, nil))
	return code
}

func TestAPhotographOfWorkingWaitsForTheTeacher(t *testing.T) {
	r := newRoom(t)
	var photo bytes.Buffer
	if err := png.Encode(&photo, image.NewGray(image.Rect(0, 0, 40, 30))); err != nil {
		t.Fatal(err)
	}
	message := map[string]any{"body": "My working for the profit."}
	r.exec(`UPDATE study_squads SET allow_files = false WHERE id = $1`, r.made)
	if code, body := r.working(r.amina, message, "page.png", photo.Bytes()); code != http.StatusForbidden || body["code"] != "files_closed" {
		t.Fatalf("a squad that takes no files = %d %v", code, body)
	}
	r.exec(`UPDATE study_squads SET allow_files = true WHERE id = $1`, r.made)
	page := photo.Bytes()
	if code, _ := r.working(r.amina, message, "page.png", page, page, page, page, page, page, page); code != http.StatusBadRequest {
		t.Errorf("seven pages = %d", code)
	}
	if code, _ := r.working(r.amina, message, "notes.txt", []byte("words")); code != http.StatusUnsupportedMediaType {
		t.Errorf("a text file = %d", code)
	}
	code, sent := r.working(r.amina, message, "page.png", page, page)
	if code != http.StatusCreated || sent["held"] != true {
		t.Fatalf("a photograph = %d %v", code, sent)
	}
	id := sent["id"].(string)
	learners := "/api/v1/learner/squads/" + r.madeSlug + "/messages/" + id + "/file/"
	if len(r.readRoom(r.joel)) != 0 || r.opens(r.joel, learners) != http.StatusNotFound {
		t.Error("the squad sees it before the teacher has looked")
	}
	// Whoever sent it sees it waiting, with both pages.
	mine := r.readRoom(r.amina)[id]
	if pages, _ := mine["files"].([]any); mine["held"] != true || len(pages) != 2 || r.opens(r.amina, learners+"?page=2") != http.StatusOK || r.opens(r.amina, learners+"?page=3") != http.StatusNotFound {
		t.Errorf("what Amina sees of her own = %v", mine)
	}
	_, queue := r.w.Call(r.teacher, http.MethodGet, "/api/v1/class-squads/cases/", nil)
	c := queue["cases"].([]any)[0].(map[string]any)
	thread := c["thread"].([]any)
	files, _ := thread[len(thread)-1].(map[string]any)["files"].([]any)
	if c["kind"] != "file" || len(files) != 2 {
		t.Fatalf("the teacher's queue = %v", c)
	}
	file := files[1].(map[string]any)
	if file["image"] != true || r.opens(r.teacher, file["path"].(string)) != http.StatusOK {
		t.Fatalf("the teacher's queue = %v", c)
	}
	if code := r.opens(r.joel, file["path"].(string)); code != http.StatusNotFound {
		t.Errorf("a learner opens the teacher's address = %d", code)
	}
	if code, body := r.w.Call(r.teacher, http.MethodPost, fmt.Sprintf("/api/v1/class-squads/cases/%v/decide/", c["id"]), map[string]any{"decision": "keep"}); code != http.StatusOK {
		t.Fatalf("keep = %d %v", code, body)
	}
	shown, _ := r.readRoom(r.joel)[id]["files"].([]any)
	if len(shown) != 2 || shown[0].(map[string]any)["path"] != learners || r.opens(r.joel, learners) != http.StatusOK || r.opens(r.outsider, learners) != http.StatusForbidden {
		t.Errorf("once kept = %v", r.readRoom(r.joel)[id])
	}
	if n := r.told(r.amina, "The squad can see your working"); n != 1 {
		t.Errorf("Amina was told %d times that her pages are in the squad", n)
	}

	// Pages the teacher takes out go from her chat, and she is told, without the teacher's private note.
	r.working(r.amina, message, "page.png", page)
	_, queue = r.w.Call(r.teacher, http.MethodGet, "/api/v1/class-squads/cases/", nil)
	c = queue["cases"].([]any)[0].(map[string]any)
	if code, body := r.w.Call(r.teacher, http.MethodPost, fmt.Sprintf("/api/v1/class-squads/cases/%v/decide/", c["id"]),
		map[string]any{"decision": "remove", "note": "A family photograph."}); code != http.StatusOK {
		t.Fatalf("remove = %d %v", code, body)
	}
	if n := r.told(r.amina, "Your working was not shared"); n != 1 || len(r.readRoom(r.amina)) != 1 {
		t.Errorf("told %d times, and she reads %v", n, r.readRoom(r.amina))
	}
}
