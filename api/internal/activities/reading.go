package activities

import (
	"context"
	"errors"
	"fmt"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"unicode/utf8"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/O-Mario88/maple-online-School/api/internal/library"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

// A book report (audit of 24 December 2026, F-28) is an Activity of Integration set as one: a book of the library, the
// chapter or pages and why they are read, answered in parts that fit the way of reading. It is handed in, returned,
// revised and marked as any activity is, so one report can never count twice, and reading to a book's last page never
// completes it.

// What a report's criteria score. Writing is scored only where it is an outcome of the activity.
const (
	aspectUnderstanding = "understanding"
	aspectEvidence      = "evidence"
	aspectReasoning     = "reasoning"
	aspectApplication   = "application"
	aspectWriting       = "writing"
)

// readsFirst is the way of reading of a young reader: they tell what they read about, in a few words or a drawing.
const readsFirst = "first_reader"

const (
	formatBookReport = "book_report"

	maxChapter    = 200
	maxPurpose    = 1000
	maxPage       = 100_000
	maxReferences = 12
	maxSays       = 500
)

var aspects = []string{"", aspectUnderstanding, aspectEvidence, aspectReasoning, aspectApplication, aspectWriting, aspectTeam, aspectContribution}

// ReportCriterion is a criterion Maple proposes for a report.
type ReportCriterion struct {
	Name        string      `json:"name"`
	Aspect      string      `json:"aspect"`
	Evidence    string      `json:"evidence"`
	Descriptors Descriptors `json:"descriptors"`
	MaxMarks    int16       `json:"max_marks"`
}

// Approach is a way of reading with the parts and the criteria Maple proposes for a report on it. A teacher may write
// their own parts and criteria instead.
type Approach struct {
	Key      string            `json:"key"`
	Label    string            `json:"label"`
	Tasks    []string          `json:"tasks"`
	Criteria []ReportCriterion `json:"criteria"`
}

var (
	understands = ReportCriterion{Name: "Understanding", Aspect: aspectUnderstanding, Evidence: "What the pages say, in the learner's own words", MaxMarks: 5,
		Descriptors: Descriptors{FurtherPractice: "Copies the text or misses what it is about", Developing: "Gives part of the main idea in their own words",
			Demonstrating: "Gives the whole main idea accurately in their own words"}}
	givesEvidence = ReportCriterion{Name: "Evidence from the text", Aspect: aspectEvidence, Evidence: "Page references and what each page says", MaxMarks: 5,
		Descriptors: Descriptors{FurtherPractice: "Gives no page, or a page that doesn't support the point", Developing: "Gives a page that supports part of the point",
			Demonstrating: "Gives pages that support each point and says how"}}
	reasons = ReportCriterion{Name: "Reasoning", Aspect: aspectReasoning, Evidence: "What the learner works out from the text, and the question or limit they name", MaxMarks: 5,
		Descriptors: Descriptors{FurtherPractice: "Repeats the text without working anything out", Developing: "Works something out but leaves a step unexplained",
			Demonstrating: "Works something out and explains each step from the text"}}
	applies = ReportCriterion{Name: "Application", Aspect: aspectApplication, Evidence: "The new situation or problem the idea is used in", MaxMarks: 5,
		Descriptors: Descriptors{FurtherPractice: "Doesn't use the idea outside the text", Developing: "Uses the idea in a new situation with a gap or an error",
			Demonstrating: "Uses the idea correctly in a new situation and says why it fits"}}
	fourLines = []ReportCriterion{understands, givesEvidence, reasons, applies}

	approaches = []Approach{
		{Key: "information", Label: "To learn from", Criteria: fourLines, Tasks: []string{
			"Say the main idea of these pages in your own words.",
			"Give the evidence in the pages that supports it. Name the page.",
			"What can you work out from these pages that they don't say directly? Explain how.",
			"Write one question you still have, or one thing these pages leave out.",
			"Use one idea from these pages in a situation you know."}},
		{Key: "story", Label: "A story", Criteria: fourLines, Tasks: []string{
			"Say what happens and what the story is really about, in your own words.",
			"Choose a decision one character makes. What do they want, and why do they decide this?",
			"Which words or events in the text show it? Name the page.",
			"What might have happened if they had decided differently? Say what makes you think so.",
			"Where could what the character learns help someone you know?"}},
		{Key: "textbook", Label: "A textbook chapter", Criteria: fourLines, Tasks: []string{
			"Explain the main idea of the chapter in your own words.",
			"Which example or statement in the chapter shows it best? Name the page.",
			"Explain why one step of that example works.",
			"Write one question you still have, or one case the chapter doesn't cover.",
			"Use the idea to solve a problem that isn't in the book. Show your working."}},
		{Key: readsFirst, Label: "A young reader", Criteria: []ReportCriterion{understands}, Tasks: []string{
			"Tell what you read about. Write a little, or add a photograph of your drawing and say what it shows."}},
	}
)

func approachOf(key string) (Approach, bool) {
	for _, a := range approaches {
		if a.Key == key {
			return a, true
		}
	}
	return Approach{}, false
}

// ReadingInput is what a book report is on. Give the chapter, the pages or both.
type ReadingInput struct {
	ItemID   string `json:"item_id"`
	Chapter  string `json:"chapter"`
	FromPage *int32 `json:"from_page"`
	ToPage   *int32 `json:"to_page"`
	Purpose  string `json:"purpose"`
	Approach string `json:"approach"`
}

// Reading is what a book report is on. Item is null once the book has left the library; Title is what it was called.
// EditionChanged says its file was replaced after the pages were chosen, so the page numbers may no longer fit.
type Reading struct {
	Item           *TaskResource `json:"item"`
	Title          string        `json:"title"`
	Chapter        string        `json:"chapter"`
	FromPage       *int32        `json:"from_page"`
	ToPage         *int32        `json:"to_page"`
	Purpose        string        `json:"purpose"`
	Approach       string        `json:"approach"`
	EditionChanged bool          `json:"edition_changed"`

	edition string
}

// PagesSeen is how many of the pages set Maple saw the learner stay on, for the teacher to know and never a mark: a
// learner may have read a printed copy.
type PagesSeen struct {
	Pages int32 `json:"pages"`
	Read  int32 `json:"read"`
}

// PageReference is evidence from the book: a page and what it says, in the learner's words or a short quotation.
type PageReference struct {
	Page int32  `json:"page"`
	Says string `json:"says"`
}

var errReadingItem = bad("Choose a book your school's learners can open in the library.")

// checkReading cleans a book report's reading and proposes Maple's parts and criteria where the teacher wrote none.
func checkReading(in ActivityInput) (ActivityInput, error) {
	if in.Reading == nil {
		return in, nil
	}
	r := *in.Reading
	r.Chapter, r.Purpose = strings.TrimSpace(r.Chapter), strings.TrimSpace(r.Purpose)
	how, known := approachOf(r.Approach)
	switch {
	case (in.Kind != "" && in.Kind != KindIntegration) || (in.Format != nil && *in.Format != formatBookReport):
		return in, bad("Only a book report is on a reading.")
	case !uuidText.MatchString(r.ItemID):
		return in, errReadingItem
	case !known:
		return in, bad("Choose how the book is read: to learn from, a story, a textbook chapter or a young reader.")
	case r.Purpose == "" || utf8.RuneCountInString(r.Purpose) > maxPurpose:
		return in, bad("Say what the learner reads it for, under %d characters.", maxPurpose)
	case utf8.RuneCountInString(r.Chapter) > maxChapter:
		return in, bad("Keep the chapter under %d characters.", maxChapter)
	case (r.FromPage == nil) != (r.ToPage == nil):
		return in, bad("Give both the first page and the last.")
	case r.FromPage == nil && r.Chapter == "":
		return in, bad("Give the chapter or the pages to read.")
	case r.FromPage != nil && (*r.FromPage < 1 || *r.ToPage < *r.FromPage || *r.ToPage > maxPage):
		return in, bad("Give the pages from the first to the last.")
	}
	format := formatBookReport
	in.Reading, in.Format = &r, &format
	return withProposal(in, how), nil
}

// withProposal fills what the teacher left empty of a report with Maple's own parts and criteria.
func withProposal(in ActivityInput, how Approach) ActivityInput {
	if len(nonBlank(in.Tasks)) == 0 {
		in.Tasks = slices.Clone(how.Tasks)
	}
	if strings.TrimSpace(in.Scenario) == "" {
		in.Scenario = in.Reading.Purpose
	}
	if len(in.EvidenceKinds) == 0 {
		in.EvidenceKinds = []string{"written_report"}
	}
	if len(in.Rubric.Criteria) > 0 {
		return in
	}
	lines := make([]CriterionInput, 0, len(how.Criteria))
	for _, c := range how.Criteria {
		marks := c.MaxMarks
		line := CriterionInput{Name: c.Name, Aspect: c.Aspect, Evidence: c.Evidence, Descriptors: c.Descriptors, MaxMarks: &marks}
		// A report written for one outcome shows it by its understanding; with several, the teacher says which.
		if c.Aspect == aspectUnderstanding && len(in.CompetencyIDs) == 1 {
			outcome := in.CompetencyIDs[0]
			line.CompetencyID = &outcome
		}
		lines = append(lines, line)
	}
	in.Rubric.Criteria = lines
	return in
}

// saveReading writes what a book report is on. One set as something else loses it, an edit that says nothing of it
// keeps it, and a published report is held to it either way.
func saveReading(ctx context.Context, q *dbgen.Queries, id int64, in ActivityInput, who owner) error {
	if in.Format != nil && *in.Format != formatBookReport {
		if err := q.RemoveActivityReading(ctx, id); err != nil {
			return fmt.Errorf("remove the reading: %w", err)
		}
		return nil
	}
	if in.Reading != nil {
		if err := writeReading(ctx, q, id, *in.Reading, who); err != nil {
			return err
		}
	}
	if !in.Publish {
		return nil
	}
	r, err := loadReading(ctx, q, id)
	if err != nil || r == nil {
		return err
	}
	return scoresApart(r.Approach, in.Rubric.Criteria)
}

func writeReading(ctx context.Context, q *dbgen.Queries, id int64, r ReadingInput, who owner) error {
	school := pgtype.Int8{Int64: who.school, Valid: who.origin == "school"}
	found, err := q.TaskResources(ctx, dbgen.TaskResourcesParams{Ids: []string{r.ItemID}, School: school})
	if err != nil {
		return fmt.Errorf("the reading's book: %w", err)
	}
	if len(found) == 0 || found[0].ContentType == videoType {
		return errReadingItem
	}
	book, err := q.ReadingBook(ctx, r.ItemID)
	if err != nil {
		return fmt.Errorf("the reading's edition: %w", err)
	}
	if r.ToPage != nil && book.Pages > 0 && *r.ToPage > book.Pages {
		return bad("The book has %d pages.", book.Pages)
	}
	if err := q.SaveActivityReading(ctx, dbgen.SaveActivityReadingParams{ActivityID: id, ItemID: r.ItemID, Title: book.Title, Edition: book.Edition,
		Chapter: r.Chapter, FromPage: pgInt4(r.FromPage), ToPage: pgInt4(r.ToPage), Purpose: r.Purpose, Approach: r.Approach}); err != nil {
		return fmt.Errorf("save the reading: %w", err)
	}
	return nil
}

// scoresApart holds a published report to a criterion of its own for each thing it is scored on.
func scoresApart(approach string, criteria []CriterionInput) error {
	how, _ := approachOf(approach)
	for _, c := range how.Criteria {
		if !slices.ContainsFunc(criteria, func(in CriterionInput) bool { return in.Aspect == c.Aspect }) {
			return bad("Add a criterion for %s: a book report scores each on its own.", c.Aspect)
		}
	}
	return nil
}

func loadReading(ctx context.Context, q *dbgen.Queries, id int64) (*Reading, error) {
	r, err := q.ActivityReading(ctx, id)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, fmt.Errorf("the reading: %w", err)
	}
	out := &Reading{Title: r.Title, Chapter: r.Chapter, FromPage: int32Ptr(r.FromPage), ToPage: int32Ptr(r.ToPage), Purpose: r.Purpose,
		Approach: r.Approach, EditionChanged: r.EditionChanged, edition: r.Edition}
	if r.ItemID != "" {
		out.Item = &TaskResource{ID: r.ItemID, Title: r.Title, Kind: r.ContentType}
	}
	return out, nil
}

// pagesSeen is what Maple saw the learner read of the pages set; nil where no pages were set or the book has no file.
func pagesSeen(ctx context.Context, q *dbgen.Queries, r *Reading, learner int64) (*PagesSeen, error) {
	if r == nil || r.Item == nil || r.FromPage == nil || r.edition == "" {
		return nil, nil
	}
	read, err := q.ReadingPagesSeen(ctx, dbgen.ReadingPagesSeenParams{StudentID: learner, ItemID: r.Item.ID, Edition: r.edition,
		FromPage: *r.FromPage, ToPage: *r.ToPage, Least: library.PageReadSeconds})
	if err != nil {
		return nil, fmt.Errorf("pages seen: %w", err)
	}
	return &PagesSeen{Pages: *r.ToPage - *r.FromPage + 1, Read: read}, nil
}

// checkReferences cleans the evidence a learner gives from the book they were set.
func checkReferences(refs []PageReference, r *Reading) ([]PageReference, error) {
	if len(refs) == 0 {
		return nil, nil
	}
	if r == nil {
		return nil, bad("This activity isn't on a book, so it takes no page references.")
	}
	if len(refs) > maxReferences {
		return nil, bad("Give %d page references at most.", maxReferences)
	}
	out := make([]PageReference, 0, len(refs))
	for _, ref := range refs {
		ref.Says = strings.TrimSpace(ref.Says)
		switch {
		case ref.Page < 1 || ref.Page > maxPage:
			return nil, bad("Give the number of the page.")
		case r.FromPage != nil && (ref.Page < *r.FromPage || ref.Page > *r.ToPage):
			return nil, bad("Page %d is outside the pages you were set, %d to %d.", ref.Page, *r.FromPage, *r.ToPage)
		case ref.Says == "":
			return nil, bad("Say what page %d shows.", ref.Page)
		case len(ref.Says) > maxSays:
			return nil, bad("Keep what each page shows under %d characters.", maxSays)
		}
		out = append(out, ref)
	}
	return out, nil
}

var pageNamed = regexp.MustCompile(`(?i)\b(?:pages?|pp?)\.?\s*(\d{1,6})\b`)

// namesPage reports whether an answer names a page of those set, as the parts Maple proposes ask it to.
func namesPage(answers []string, r *Reading) bool {
	for _, a := range answers {
		for _, m := range pageNamed.FindAllStringSubmatch(a, -1) {
			n, err := strconv.Atoi(m[1])
			if err == nil && n >= 1 && (r.FromPage == nil || (n >= int(*r.FromPage) && n <= int(*r.ToPage))) {
				return true
			}
		}
	}
	return false
}

// reportReady says what a finished book report still lacks: evidence from the pages, but for a young reader. A page
// named in an answer is evidence as much as one given apart.
func reportReady(w *Work, r *Reading) error {
	switch {
	case r == nil:
		return nil
	case w == nil:
		return bad("Answer each part of the report before you hand in.")
	case r.Approach == readsFirst || len(w.Solve.References) > 0 || namesPage(w.Solve.Answers, r):
		return nil
	}
	return bad("Name the page that supports what you say in one of your answers, such as “page %d”, before you hand in.", firstPage(r))
}

// firstPage is a page to name as an example: the first one set.
func firstPage(r *Reading) int32 {
	if r.FromPage == nil {
		return 1
	}
	return *r.FromPage
}
