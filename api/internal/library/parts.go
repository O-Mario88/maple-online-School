package library

import (
	"context"
	"fmt"
	"slices"
	"strings"

	"github.com/jackc/pgx/v5/pgtype"

	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

// Maple's own books (docs/curriculum-ncdc.md, N6b): a learner's book or teacher's guide for all of Maple is submitted
// with the parts its author confirms it holds, in Maple's words from NCDC's Textbook Specification (pp. 4–8, 12).
const (
	learnersBookType = "textbook"
	teachersGuide    = "teacher_guide"
)

type part struct{ key, words string }

// chapterParts are what every learner's book chapter holds.
var chapterParts = []part{
	{"key_words", "key words"},
	{"competency_outcomes", "competency and learning outcomes on its first page"},
	{"introduction", "introduction"},
	{"activities", "activities in the text, numbered by chapter"},
	{"exercises", "at least five exercises a learner can mark"},
	{"self_assessment", "self-assessment"},
	{"practical_work", "practical, project or home work where the topic calls for it"},
	{"integration", "Activity of Integration as its last activity"},
	{"summary", "summary tied to the outcomes"},
}

// bookParts are what a whole learner's book adds; an author confirms them on the chapter that carries them.
var bookParts = []part{
	{"front_matter", "front matter"},
	{"glossary", "glossary of at most three pages"},
	{"index", "index"},
	{"references", "references"},
}

// guideParts are what every teacher's guide chapter holds.
var guideParts = []part{
	{"background", "background"},
	{"outcomes", "learning outcomes as the syllabus prints them"},
	{"preparation", "points to prepare"},
	{"new_terms", "new terms"},
	{"methods", "methods"},
	{"materials", "materials"},
	{"time", "time"},
	{"procedure", "procedure in the learner's book's order"},
	{"assessment", "assessment"},
	{"follow_up", "follow-up"},
	{"references", "references"},
	{"differentiation", "help for large classes and for high and low achievers"},
	{"answers", "answers to the chapter's exercises"},
}

const companionMessage = "Choose the learner's book for all of Maple that the guide goes with."

// needsParts: a learner's book or teacher's guide for all of Maple. A school's own books keep their one review.
func (d Draft) needsParts() bool {
	return d.Scope == Global && (d.ContentType == learnersBookType || d.ContentType == teachersGuide)
}

func keys(parts []part) []string {
	out := make([]string, 0, len(parts))
	for _, p := range parts {
		out = append(out, p.key)
	}
	return out
}

// checkParts checks a Maple book chapter confirms every part it must hold and none it can't. It returns a message
// for a 400, or "".
func (d Draft) checkParts() string {
	if d.Companion != nil && d.ContentType != teachersGuide {
		return "Only a teacher's guide names the learner's book it goes with."
	}
	if !d.needsParts() {
		return ""
	}
	required, what := chapterParts, "learner's book chapter"
	allowed := keys(slices.Concat(chapterParts, bookParts))
	if d.ContentType == teachersGuide {
		required, what = guideParts, "teacher's guide chapter"
		allowed = keys(guideParts)
	}
	for _, p := range d.Parts {
		if !slices.Contains(allowed, p) {
			return fmt.Sprintf("A %s has no part %q.", what, p)
		}
	}
	var missing []string
	for _, p := range required {
		if !slices.Contains(d.Parts, p.key) {
			missing = append(missing, p.words)
		}
	}
	if len(missing) > 0 {
		return fmt.Sprintf("Confirm the %s holds its %s before submitting it.", what, strings.Join(missing, "; "))
	}
	return ""
}

// checkCompanion checks a teacher's guide's learner's book is a Maple textbook. It returns a message for a 400, or "".
func (s *PostgresStore) checkCompanion(ctx context.Context, d Draft) (string, error) {
	if d.Companion == nil {
		return "", nil
	}
	id, err := parseID(*d.Companion)
	if err != nil {
		return companionMessage, nil
	}
	fits, err := s.q.CompanionBookFits(ctx, id)
	if err != nil {
		return "", fmt.Errorf("companion book: %w", err)
	}
	if !fits {
		return companionMessage, nil
	}
	return "", nil
}

// saveParts keeps a Maple book chapter's confirmed parts and a guide's learner's book; any other item keeps none.
func saveParts(ctx context.Context, q *dbgen.Queries, itemID pgtype.UUID, by int64, d Draft) error {
	if !d.needsParts() {
		if err := q.ClearItemParts(ctx, itemID); err != nil {
			return fmt.Errorf("clear parts: %w", err)
		}
		return nil
	}
	companion := pgtype.UUID{}
	if d.Companion != nil {
		companion, _ = parseID(*d.Companion) // checkCompanion has already parsed it
	}
	err := q.SaveItemParts(ctx, dbgen.SaveItemPartsParams{ItemID: itemID, Parts: d.Parts, CompanionItemID: companion,
		ConfirmedBy: pgtype.Int8{Int64: by, Valid: true}})
	if err != nil {
		return fmt.Errorf("save parts: %w", err)
	}
	return nil
}

// withParts sets each item's confirmed parts and companion book.
func (s *PostgresStore) withParts(ctx context.Context, items []Item, ids []pgtype.UUID) error {
	rows, err := s.q.ItemParts(ctx, ids)
	if err != nil {
		return fmt.Errorf("parts: %w", err)
	}
	byItem := make(map[string]dbgen.ItemPartsRow, len(rows))
	for _, r := range rows {
		byItem[r.ItemID] = r
	}
	for i := range items {
		r, ok := byItem[items[i].ID]
		if !ok {
			continue
		}
		items[i].Parts = slices.Clone(r.Parts)
		if r.Companion != "" {
			c := r.Companion
			items[i].CompanionBook = &c
		}
	}
	return nil
}

// seesGuides: teachers, school staff and administrators open teacher's guides; learners and parents never do, since
// a guide carries the answers.
func (v Viewer) seesGuides() bool { return v.canAuthor() }
