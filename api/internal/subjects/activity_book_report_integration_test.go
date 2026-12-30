package subjects

import (
	"fmt"
	"net/http"
	"strings"
	"testing"
)

var firstEdition = strings.Repeat("a", 64)

// shelved is a book of the learner's school in the library, with this many pages.
func (aw activityWorld) shelved(t *testing.T, title string, pages int) string {
	t.Helper()
	id := aw.item(title, "textbook", "institution", "published", aw.maths, aw.level, nil, aw.school)
	aw.exec(`INSERT INTO library_files (item_id, content_type, size_bytes, sha256, storage_key, page_count, uploaded_by)
		VALUES ($1::text::uuid, 'application/pdf', 1000, $2, 'library/' || $1::text, $3, $4)`, id, firstEdition, pages, aw.teacher)
	return id
}

// report is a book report on pages 42 to 47 of a book, with nothing else written: Maple's own parts and rubric.
func (aw activityWorld) report(book, approach string) map[string]any {
	return map[string]any{
		"title": "What the market chapter says", "class_level_id": aw.level, "subject_id": aw.maths, "format": "book_report",
		"topic_ids": []int64{aw.topics[0]}, "competency_ids": []int64{aw.outcomes[0]},
		"reading": map[string]any{"item_id": book, "chapter": "Buying and selling", "from_page": 42, "to_page": 47,
			"purpose": "Find out how a trader knows whether a day's work paid.", "approach": approach},
		"publish": true,
	}
}

func workOf(answers []string, references ...map[string]any) map[string]any {
	return map[string]any{"plan": "", "response": "", "work": map[string]any{"step": "solve",
		"understand": map[string]string{"task": "Report on the market chapter", "information": ""},
		"plan":       map[string]any{"strategies": []string{}, "why": "", "steps": []string{}, "prediction": ""},
		"solve":      map[string]any{"answers": answers, "changes": []any{}, "checks": []any{}, "references": references},
		"reflect":    map[string]string{}}}
}

// T05 of the audit of 24 December 2026: an incomplete book report is returned, the original is kept, and a justified
// revision is accepted without counting twice (F-28). Reaching the end of the book never completes it.
func TestABookReportIsReturnedAndRevisedWithoutDoubleCredit(t *testing.T) {
	aw := newActivityWorld(t)
	book := aw.shelved(t, "Business Arithmetic", 214)
	code, out := aw.staff(aw.teacher2, http.MethodPost, "", aw.report(book, "information"))
	if code != http.StatusCreated {
		t.Fatalf("write the report = %d %v", code, out)
	}
	criteria := list(out["rubric"].(map[string]any)["criteria"])
	aspects := []string{}
	for _, c := range criteria {
		aspects = append(aspects, fmt.Sprint(c["aspect"]))
	}
	if got := strings.Join(aspects, " "); got != "understanding evidence reasoning application" {
		t.Errorf("the report is scored on %q", got)
	}
	tasks, _ := out["tasks"].([]any)
	if len(tasks) != 5 || out["scenario"] == "" {
		t.Errorf("Maple's parts for the report = %v, situation %q", tasks, out["scenario"])
	}
	reading, _ := out["reading"].(map[string]any)
	item, _ := reading["item"].(map[string]any)
	if item["id"] != book || reading["title"] != "Business Arithmetic" || num(reading["from_page"]) != 42 || reading["edition_changed"] != false {
		t.Errorf("the reading = %v", reading)
	}

	path := fmt.Sprintf("activities/%d/", num(out["id"]))
	answers := []string{"A trader compares what they spent with what they took.", "The table of costs.", "Transport can turn a profit into a loss.",
		"The chapter leaves out unsold stock.", "My aunt should count her transport."}
	// The whole book read to its last page is no report.
	aw.exec(`INSERT INTO library_page_reads (student_id, item_id, edition, page, seconds) SELECT $1, $2::text::uuid, $3, p, 60 FROM generate_series(1, 214) p`, aw.learner, book, firstEdition)
	if code, body := aw.learnerCall(http.MethodPost, path+"attempt/submit/", nil); code != http.StatusBadRequest {
		t.Errorf("handing in nothing after reading the book = %d %v", code, body)
	}
	page := func(n int, says string) map[string]any { return map[string]any{"page": n, "says": says} }
	if code, _ := aw.learnerCall(http.MethodPut, path+"attempt/", workOf(answers, page(120, "Another chapter"))); code != http.StatusBadRequest {
		t.Errorf("a reference outside the pages set = %d", code)
	}
	if code, _ := aw.learnerCall(http.MethodPut, path+"attempt/", workOf(answers, page(44, " "))); code != http.StatusBadRequest {
		t.Errorf("a page with nothing said of it = %d", code)
	}
	aw.learnerCall(http.MethodPut, path+"attempt/", workOf(answers))
	if code, body := aw.learnerCall(http.MethodPost, path+"attempt/submit/", nil); code != http.StatusBadRequest || !strings.Contains(fmt.Sprint(body["detail"]), "page") {
		t.Errorf("a report without evidence from the pages = %d %v", code, body)
	}
	if code, body := aw.learnerCall(http.MethodPut, path+"attempt/", workOf(answers, page(44, "Transport is a cost"))); code != http.StatusOK {
		t.Fatalf("save = %d %v", code, body)
	}
	code, view := aw.learnerCall(http.MethodPost, path+"attempt/submit/", nil)
	if code != http.StatusOK {
		t.Fatalf("hand in = %d %v", code, view)
	}
	attempt := num(view["attempt"].(map[string]any)["id"])

	mark := func(outcome, level string) (int, map[string]any) {
		results := []map[string]any{}
		for _, c := range criteria {
			results = append(results, map[string]any{"criterion_id": num(c["id"]), "level": level, "marks": 3})
		}
		return aw.staff(aw.teacher2, http.MethodPost, fmt.Sprintf("attempts/%d/assessment/", attempt),
			map[string]any{"outcome": outcome, "feedback": "Say which cost on page 45 supports this.", "criteria": results})
	}
	evidence := func() int64 {
		return aw.scalar(`SELECT count(*) FROM competency_evidence WHERE learner_id = $1 AND competency_id = $2 AND superseded_at IS NULL`, aw.learner, aw.outcomes[0])
	}
	_, staff := aw.staff(aw.teacher2, http.MethodGet, fmt.Sprintf("attempts/%d/", attempt), nil)
	if seen, _ := staff["pages_seen"].(map[string]any); num(seen["pages"]) != 6 || num(seen["read"]) != 6 {
		t.Errorf("what Maple saw read of the pages set = %v", staff["pages_seen"])
	}
	if code, body := mark("returned", "further_practice"); code != http.StatusCreated {
		t.Fatalf("return it = %d %v", code, body)
	}
	if n := evidence(); n != 0 {
		t.Errorf("a returned report counts as evidence %d times", n)
	}
	answers[1] = "Page 45 lists 5,000 for transport beside the stock."
	aw.learnerCall(http.MethodPut, path+"attempt/", workOf(answers, page(44, "Transport is a cost"), page(45, "5,000 for transport")))
	if code, body := aw.learnerCall(http.MethodPost, path+"attempt/submit/", nil); code != http.StatusOK {
		t.Fatalf("hand in again = %d %v", code, body)
	}
	if code, body := mark("assessed", "demonstrating"); code != http.StatusCreated {
		t.Fatalf("assess = %d %v", code, body)
	}
	if n := evidence(); n != 1 {
		t.Errorf("the report counts as evidence %d times, want once", n)
	}
	if code, _ := mark("assessed", "demonstrating"); code == http.StatusCreated {
		t.Error("the same report was assessed twice")
	}
	if code, _ := aw.learnerCall(http.MethodPost, path+"attempt/submit/", nil); code == http.StatusOK {
		t.Error("an assessed report was handed in again")
	}
	first := aw.scalarText(`SELECT response FROM activity_submissions WHERE attempt_id = $1 AND number = 1`, attempt)
	if !strings.Contains(first, "The table of costs.") || !strings.Contains(first, "Page 44: Transport is a cost") || strings.Contains(first, "Page 45") {
		t.Errorf("the original report now reads %q", first)
	}

	// The school replaces the book's file: the report says its page numbers are from the edition before.
	aw.exec(`UPDATE library_files SET sha256 = $2 WHERE item_id = $1::text::uuid`, book, strings.Repeat("b", 64))
	_, again := aw.staff(aw.teacher2, http.MethodGet, fmt.Sprintf("%d/", num(out["id"])), nil)
	if r, _ := again["reading"].(map[string]any); r["edition_changed"] != true {
		t.Errorf("after the book's file was replaced = %v", r)
	}
}

// What a book report asks fits why it is read, and one that can't be scored or done is not published.
func TestABookReportFitsItsReadingAndItsReader(t *testing.T) {
	aw := newActivityWorld(t)
	book := aw.shelved(t, "Business Arithmetic", 214)
	elsewhere := aw.shelved(t, "Another school's book", 60)
	aw.exec(`UPDATE resources_contentitem SET owner_institution_id = $1 WHERE id = $2::text::uuid`, aw.w.School("Next door"), elsewhere)

	change := func(approach string, edit func(body, reading map[string]any)) (int, map[string]any) {
		body := aw.report(book, approach)
		edit(body, body["reading"].(map[string]any))
		return aw.staff(aw.teacher2, http.MethodPost, "", body)
	}
	line := func(aspect string, outcome any) map[string]any {
		return map[string]any{"name": "Line " + aspect, "aspect": aspect, "competency_id": outcome,
			"descriptors": map[string]string{"further_practice": "a", "developing": "b", "demonstrating": "c"}}
	}
	all := []any{line("understanding", nil), line("evidence", aw.outcomes[0]), line("reasoning", nil), line("application", nil)}
	for name, edit := range map[string]func(body, reading map[string]any){
		"another school's book":       func(_, r map[string]any) { r["item_id"] = elsewhere },
		"no purpose":                  func(_, r map[string]any) { r["purpose"] = " " },
		"no chapter or pages":         func(_, r map[string]any) { r["chapter"], r["from_page"], r["to_page"] = "", nil, nil },
		"pages past the book's end":   func(_, r map[string]any) { r["to_page"] = 300 },
		"pages the wrong way round":   func(_, r map[string]any) { r["from_page"] = 90 },
		"a way of reading not listed": func(_, r map[string]any) { r["approach"] = "skim" },
		"another kind of activity":    func(b, _ map[string]any) { b["format"] = "case_study" },
		"application not scored":      func(b, _ map[string]any) { b["rubric"] = map[string]any{"criteria": all[:3]} },
		"writing scored with no outcome for it": func(b, _ map[string]any) {
			b["rubric"] = map[string]any{"criteria": append(append([]any{}, all...), line("writing", nil))}
		},
	} {
		if code, out := change("information", edit); code != http.StatusBadRequest {
			t.Errorf("%s = %d %v", name, code, out)
		}
	}
	if code, out := change("information", func(b, _ map[string]any) {
		b["rubric"] = map[string]any{"criteria": append(append([]any{}, all...), line("writing", aw.outcomes[0]))}
	}); code != http.StatusCreated {
		t.Errorf("writing scored as a stated outcome = %d %v", code, out)
	}

	// An edit that says nothing of the reading keeps it, and is held to it.
	_, made := change("textbook", func(_, _ map[string]any) {})
	id := num(made["id"])
	edit := aw.report(book, "textbook")
	delete(edit, "reading")
	edit["tasks"], edit["scenario"], edit["evidence_kinds"] = made["tasks"], "A trader's day", []string{"written_report"}
	edit["rubric"] = map[string]any{"criteria": all[:2]}
	if code, out := aw.staff(aw.teacher2, http.MethodPut, fmt.Sprintf("%d/", id), edit); code != http.StatusBadRequest {
		t.Errorf("an edit that stops scoring reasoning = %d %v", code, out)
	}
	edit["rubric"] = map[string]any{"criteria": all}
	if _, out := aw.staff(aw.teacher2, http.MethodPut, fmt.Sprintf("%d/", id), edit); out["reading"] == nil {
		t.Errorf("an edit without the reading dropped it: %v", out)
	}

	// A young reader tells what they read in one short answer and needs no page number.
	code, young := change("first_reader", func(_, _ map[string]any) {})
	if tasks, _ := young["tasks"].([]any); code != http.StatusCreated || len(tasks) != 1 {
		t.Fatalf("a young reader's report = %d %v", code, young)
	}
	path := fmt.Sprintf("activities/%d/", num(young["id"]))
	aw.learnerCall(http.MethodPut, path+"attempt/", workOf([]string{"The woman sold maize and counted her money."}))
	if code, body := aw.learnerCall(http.MethodPost, path+"attempt/submit/", nil); code != http.StatusOK {
		t.Errorf("a young reader hands in = %d %v", code, body)
	}

	// Work with no reading takes no page references.
	_, water := aw.staff(aw.teacher2, http.MethodPost, "", aw.water(true))
	if code, _ := aw.learnerCall(http.MethodPut, fmt.Sprintf("activities/%d/attempt/", num(water["id"])),
		workOf([]string{"15", "", ""}, map[string]any{"page": 3, "says": "x"})); code != http.StatusBadRequest {
		t.Errorf("a page reference in work without a reading = %d", code)
	}
}
