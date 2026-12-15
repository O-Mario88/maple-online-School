package library

import (
	"context"
	"fmt"
	"slices"
	"strconv"
	"unicode/utf8"

	"github.com/jackc/pgx/v5/pgtype"

	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

// Maple's books are reviewed in four stages (docs/curriculum-ncdc.md, N6c), after NCDC's Material Development
// Process: subject review, quality assurance, design and layout, then final approval. Each stage is decided by someone
// other than the book's author and the reviewer who passed the stage before it.
const (
	StageSubject  = "subject_review"
	StageQuality  = "quality_assurance"
	StageDesign   = "design_layout"
	StageFinal    = "final_approval"
	maxConformity = 40
	maxContent    = 60
)

var stages = []string{StageSubject, StageQuality, StageDesign, StageFinal}

var stageWords = map[string]string{
	StageSubject: "subject review", StageQuality: "quality assurance", StageDesign: "design and layout", StageFinal: "final approval",
}

// stageChecks are what a reviewer confirms to pass each stage, in Maple's words from the Textbook Specification
// (pp. 3–13); final approval confirms 6c's checks.
var stageChecks = map[string][]string{
	StageSubject: {"outcomes_present", "planner_order", "time_fits", "syllabus_order", "skills_values"},
	StageQuality: {"facts", "language", "instructions", "assessment_levels", "self_marked", "problem_solving", "revision_integration"},
	StageDesign:  {"pictures", "page_balance", "sensitivity", "readability", "accessibility"},
	StageFinal:   reviewChecks,
}

// Score is a chapter's score at quality assurance: conformity out of 40, content and presentation out of 60.
type Score struct {
	Conformity int `json:"conformity"`
	Content    int `json:"content"`
	Total      int `json:"total"`
}

// ScoreInput is the score a quality assurance reviewer sends.
type ScoreInput struct {
	Conformity *int `json:"conformity"`
	Content    *int `json:"content"`
}

// stagedReview is a staged decision with who made it, kept so the reviewer who passed one stage doesn't decide the next.
type stagedReview struct {
	Review
	reviewerID int64
}

func stageAfter(stage string) string {
	i := slices.Index(stages, stage)
	if i < 0 || i == len(stages)-1 {
		return ""
	}
	return stages[i+1]
}

func stageBefore(stage string) string {
	if i := slices.Index(stages, stage); i > 0 {
		return stages[i-1]
	}
	return ""
}

// checkStage validates a decision on a book at stage, returning a message for a 400. Passing a stage needs its every
// check, and quality assurance a score; returning a book needs a note saying what to change.
func (d Decision) checkStage(stage string) string {
	checks := stageChecks[stage]
	for _, c := range d.Checks {
		if !slices.Contains(checks, c) {
			return "Unknown check " + strconv.Quote(c) + " for " + stageWords[stage] + "."
		}
	}
	if msg := d.checkScore(stage); msg != "" {
		return msg
	}
	switch {
	case utf8.RuneCountInString(d.Note) > maxReviewNote:
		return "Keep the note to 2,000 characters."
	case d.Decision == "approve" && len(checklistOf(stage, d.Checks)) < len(checks):
		return "Confirm every check of " + stageWords[stage] + " before passing it."
	case d.Decision == "approve" && stage == StageQuality && d.Score == nil:
		return "Score the chapter out of 100 before passing quality assurance."
	case d.Decision == "request_changes" && d.Note == "":
		return "Say what the author should change."
	case d.Decision != "approve" && d.Decision != "request_changes":
		return "Pass the stage, or request changes with a note for the author."
	}
	return ""
}

func (d Decision) checkScore(stage string) string {
	switch {
	case d.Score == nil:
		return ""
	case stage != StageQuality:
		return "Only quality assurance scores a chapter."
	case d.Score.Conformity == nil || d.Score.Content == nil,
		*d.Score.Conformity < 0 || *d.Score.Conformity > maxConformity,
		*d.Score.Content < 0 || *d.Score.Content > maxContent:
		return "Score conformity out of 40 and content and presentation out of 60."
	}
	return ""
}

// checklistOf keeps each of stage's checks once, in its order.
func checklistOf(stage string, checks []string) []string {
	out := []string{}
	for _, c := range stageChecks[stage] {
		if slices.Contains(checks, c) {
			out = append(out, c)
		}
	}
	return out
}

// passedBefore is who passed the stage before the book's current one, or 0 at subject review.
func (i Item) passedBefore() int64 {
	if i.ReviewStage == nil {
		return 0
	}
	prev := stageBefore(*i.ReviewStage)
	for k := len(i.stageHistory) - 1; k >= 0 && prev != ""; k-- {
		r := i.stageHistory[k]
		if r.Stage != nil && *r.Stage == prev && r.Decision == decisionApproved {
			return r.reviewerID
		}
	}
	return 0
}

// refusesReviewer says why v may not decide the book's stage, or "".
func (i Item) refusesReviewer(v Viewer) string {
	if i.ReviewStage == nil || i.passedBefore() != v.UserID {
		return ""
	}
	return fmt.Sprintf("You passed its %s, so another reviewer decides its %s.", stageWords[stageBefore(*i.ReviewStage)], stageWords[*i.ReviewStage])
}

// stageOnSave is the stage a Maple book waits at once saved: the stage that returned it, else subject review, so an
// edit to a book passed or in review starts again. Any other item has none.
func stageOnSave(before *Item, d Draft) string {
	if !d.needsParts() || d.Status != UnderReview {
		return ""
	}
	if before != nil && before.PublicationStatus == Rejected && before.ReviewStage != nil {
		return *before.ReviewStage
	}
	return StageSubject
}

func saveStage(ctx context.Context, q *dbgen.Queries, itemID pgtype.UUID, stage string) error {
	if stage == "" {
		if err := q.ClearBookStage(ctx, itemID); err != nil {
			return fmt.Errorf("clear stage: %w", err)
		}
		return nil
	}
	if err := q.SetBookStage(ctx, dbgen.SetBookStageParams{ItemID: itemID, Stage: stage}); err != nil {
		return fmt.Errorf("set stage: %w", err)
	}
	return nil
}

// reviewStep is what a decision records for a book: the stage decided and, when passed, the stage it moves to ("" at
// final approval). It is empty for 6c's one review.
type reviewStep struct {
	stage, next string
}

func (d Decision) reviewParams(itemID pgtype.UUID, by int64, as string) dbgen.AddItemReviewParams {
	p := dbgen.AddItemReviewParams{
		ItemID: itemID, ReviewerID: pgtype.Int8{Int64: by, Valid: true}, ReviewedAs: as, Decision: d.recorded(),
		Checks: checklistOrder(d.Checks), Note: d.Note,
	}
	if d.step.stage == "" {
		return p
	}
	p.Stage = pgtype.Text{String: d.step.stage, Valid: true}
	p.Checks = checklistOf(d.step.stage, d.Checks)
	if d.Score != nil {
		p.ScoreConformity = pgtype.Int2{Int16: int16(*d.Score.Conformity), Valid: true}
		p.ScoreContent = pgtype.Int2{Int16: int16(*d.Score.Content), Valid: true}
	}
	return p
}

func scoreOf(conformity, content pgtype.Int2) *Score {
	if !conformity.Valid || !content.Valid {
		return nil
	}
	c, p := int(conformity.Int16), int(content.Int16)
	return &Score{Conformity: c, Content: p, Total: c + p}
}

func optStage(t pgtype.Text) *string {
	if !t.Valid {
		return nil
	}
	return &t.String
}

// withStages sets each book's stage and its staged decisions, the decisions shown only to those a review is for.
func (s *PostgresStore) withStages(ctx context.Context, v Viewer, items []Item, ids []pgtype.UUID) error {
	at, err := s.q.BookStages(ctx, ids)
	if err != nil {
		return fmt.Errorf("stages: %w", err)
	}
	history, err := s.q.StageReviews(ctx, ids)
	if err != nil {
		return fmt.Errorf("stage reviews: %w", err)
	}
	for i := range items {
		for _, a := range at {
			if a.ItemID == items[i].ID {
				stage := a.Stage
				items[i].ReviewStage = &stage
			}
		}
		for _, r := range history {
			if r.ItemID != items[i].ID {
				continue
			}
			stage := r.Stage
			review := Review{ReviewedAs: r.ReviewedAs, Decision: r.Decision, Checks: r.Checks, Note: r.Note, ReviewerName: r.ReviewerName,
				ReviewedAt: r.ReviewedAt.Time, Stage: &stage, Score: scoreOf(r.ScoreConformity, r.ScoreContent)}
			items[i].stageHistory = append(items[i].stageHistory, stagedReview{Review: review, reviewerID: r.ReviewerID})
			if v.seesReview(items[i]) {
				items[i].StageReviews = append(items[i].StageReviews, review)
			}
		}
	}
	return nil
}
