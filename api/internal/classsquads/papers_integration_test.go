package classsquads

import (
	"net/http"
	"strconv"
	"strings"
	"testing"
	"time"
)

// Audit S18: "Repeat a restricted paper followed by a permitted squad review. Confirm no early release of official
// material or another learner's work."
func TestASquadTalksOfASetPaperOnceItsSolutionsOpen(t *testing.T) {
	r := newRoom(t)
	paper := r.paper("Mathematics Paper 1")
	about := func(text string) map[string]any {
		return map[string]any{"body": text, "kind": "question", "source": map[string]any{"ref": paper, "at": 4}}
	}
	before := r.puts(r.amina, about("Is question 4 on ratio?"))
	answer := r.puts(r.joel, map[string]any{"body": "Yes, 3 to 5.", "reply_to": before})
	other := r.puts(r.joel, map[string]any{"body": "What did we read last week?"})

	// Only Amina has the paper to sit, on a date still to come. Anybody in her squad could pass her an answer.
	board := strings.Split(strings.TrimPrefix(paper, "paper:"), "/")
	sheet := r.row(`INSERT INTO practice_papers (board, subject, year, paper, exam, subject_name, subject_short, section, minutes)
		VALUES ($1, $2, 2019, 'Paper 1', 'UCE', 'Mathematics', 'Maths', 'Section A', 60) RETURNING id`, board[0], board[1])
	r.after(`DELETE FROM practice_papers WHERE id = $1`, sheet)
	due := time.Now().AddDate(0, 0, 6)
	study := r.row(`INSERT INTO study_recommendations (author_id, idempotency_key, subject, skill, goal, criterion, purpose, resource_kind, resource_ref,
		resource_title, effort_minutes, due_on, timed) VALUES ($1, gen_random_uuid()::text, 'Mathematics', 'Ratio', 'Sit it', 'All of it', 'exam_practice',
		'past_paper', 'paper:' || $2::bigint, 'Paper 1', 60, $3::date, true) RETURNING id`, r.teacher, sheet, due)
	r.after(`DELETE FROM study_recommendations WHERE id = $1`, study)
	r.exec(`INSERT INTO study_recommendation_recipients (recommendation_id, learner_id) VALUES ($1, $2)`, study, r.amina)

	refused := func(what, when string, code int, body map[string]any) {
		t.Helper()
		if words, _ := body["detail"].(string); code != http.StatusConflict || body["code"] != "paper_waits" || !strings.Contains(words, when) {
			t.Errorf("%s = %d %v, want it to say %q", what, code, body, when)
		}
	}
	opens := due.AddDate(0, 0, 1).Format("Monday 2 January")
	code, body := r.sends(r.joel, about("Question 4 is 3 to 5"))
	refused("a new question about it", opens, code, body)
	code, body = r.sends(r.joel, map[string]any{"body": "It is 3 to 5", "reply_to": other, "source": map[string]any{"ref": paper}})
	refused("pointing at it in another discussion", opens, code, body)
	id, err := strconv.ParseInt(answer, 10, 64)
	if err != nil {
		t.Fatal(err)
	}
	code, body = r.post(r.teacher, map[string]any{"text": "Well done", "reply_to": id}, "messages/")
	refused("going on with an earlier discussion", opens, code, body)
	if room := r.readRoom(r.amina); room[before] != nil || room[answer] != nil || room[other] == nil {
		t.Errorf("while the paper is to be sat, Amina reads %v", room)
	}

	// With no due date, it waits until she has sat it.
	r.exec(`UPDATE study_recommendations SET due_on = NULL WHERE id = $1`, study)
	code, body = r.sends(r.joel, about("And question 5?"))
	refused("with no date", "once everyone who has it has sat it", code, body)

	r.exec(`UPDATE study_recommendations SET due_on = CURRENT_DATE - 1 WHERE id = $1`, study)
	room := r.readRoom(r.amina)
	if room[before] == nil || room[answer] == nil {
		t.Errorf("the day the solutions open, Amina reads %v", room)
	}
	r.puts(r.joel, map[string]any{"body": "Now we can compare methods.", "reply_to": answer})
}
