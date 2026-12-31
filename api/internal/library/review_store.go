package library

import (
	"context"
	"errors"
	"fmt"
	"slices"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/inbox"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

// queueLimit matches LibraryReviewQueue's LIMIT.
const queueLimit = 200

// Place checks a Maple book chapter's parts and learner's book (N6b), then d's place against the curriculum (§44),
// and sets the curriculum version of its class's level. It returns a message for a 400 when the parts are not all
// confirmed, or the class, subject, topic and outcomes do not fit together.
func (s *PostgresStore) Place(ctx context.Context, d Draft) (Draft, string, error) {
	if msg := d.checkParts(); msg != "" {
		return d, msg, nil
	}
	if msg, err := s.checkCompanion(ctx, d); err != nil || msg != "" {
		return d, msg, err
	}
	return s.place(ctx, d)
}

// place checks the class takes the subject and sets the curriculum version the placement is checked against.
func (s *PostgresStore) place(ctx context.Context, d Draft) (Draft, string, error) {
	d.Outcomes = unique(d.Outcomes)
	d.Version = nil
	if d.ClassLevel == nil || d.Subject == nil {
		return d, "", nil
	}
	takes, err := s.q.ClassTakesSubject(ctx, dbgen.ClassTakesSubjectParams{ClassLevelID: *d.ClassLevel, SubjectID: *d.Subject})
	if err != nil {
		return d, "", fmt.Errorf("class subject: %w", err)
	}
	if !takes {
		return d, "Choose a subject the class takes.", nil
	}
	version, err := s.q.ClassLevelVersion(ctx, *d.ClassLevel)
	switch {
	case err == nil:
		d.Version = &version
	case !errors.Is(err, pgx.ErrNoRows):
		return d, "", fmt.Errorf("curriculum version: %w", err)
	}
	if d.Topic == nil {
		return d, "", nil
	}
	return s.placeOnTopic(ctx, d)
}

// placeOnTopic checks the topic is the class's in the subject and the outcomes are the topic's; an item beyond its
// author on a topic with outcomes names at least one.
func (s *PostgresStore) placeOnTopic(ctx context.Context, d Draft) (Draft, string, error) {
	fits, err := s.q.MappingTopicFits(ctx, dbgen.MappingTopicFitsParams{TopicID: *d.Topic, ClassLevelID: *d.ClassLevel, SubjectID: *d.Subject})
	if err != nil {
		return d, "", fmt.Errorf("topic fits: %w", err)
	}
	if !fits {
		return d, "Choose one of the class's topics in the subject, or name a supplementary topic.", nil
	}
	const outcomesMessage = "Choose the learning outcomes it covers from the topic."
	if len(d.Outcomes) > 0 {
		n, err := s.q.CountTopicCompetencies(ctx, dbgen.CountTopicCompetenciesParams{TopicID: *d.Topic, Ids: d.Outcomes})
		if err != nil {
			return d, "", fmt.Errorf("topic outcomes: %w", err)
		}
		if n != int64(len(d.Outcomes)) {
			return d, outcomesMessage, nil
		}
		return d, "", nil
	}
	if d.Scope != Institution && d.Scope != Global {
		return d, "", nil
	}
	total, err := s.q.TopicOutcomeTotal(ctx, *d.Topic)
	if err != nil {
		return d, "", fmt.Errorf("topic outcome total: %w", err)
	}
	if total > 0 {
		return d, outcomesMessage, nil
	}
	return d, "", nil
}

func unique(ids []int64) []int64 {
	out := slices.Clone(ids)
	slices.Sort(out)
	return slices.Compact(out)
}

// savePlacement writes d's place, clearing any approval: an approval covers the item as it was reviewed.
func savePlacement(ctx context.Context, q *dbgen.Queries, itemID pgtype.UUID, d Draft) error {
	if err := q.SaveItemPlacement(ctx, dbgen.SaveItemPlacementParams{ItemID: itemID, VersionID: id(d.Version), SupplementaryTopic: d.Supplementary}); err != nil {
		return fmt.Errorf("save placement: %w", err)
	}
	if err := q.ClearItemOutcomes(ctx, itemID); err != nil {
		return fmt.Errorf("clear outcomes: %w", err)
	}
	if len(d.Outcomes) == 0 {
		return nil
	}
	if err := q.AddItemOutcomes(ctx, dbgen.AddItemOutcomesParams{ItemID: itemID, Outcomes: d.Outcomes}); err != nil {
		return writeErr(err, "save outcomes")
	}
	return nil
}

func (s *PostgresStore) SchoolReviewsLibrary(ctx context.Context, school int64) (bool, error) {
	on, err := s.q.SchoolReviewsLibrary(ctx, school)
	if err != nil {
		return false, fmt.Errorf("school reviews library: %w", err)
	}
	return on, nil
}

// Decide saves a reviewer's decision: the item's new status, the review, and for an approval, the approval label.
func (s *PostgresStore) Decide(ctx context.Context, by int64, before Item, d Draft, as string, dec Decision) error {
	itemID, err := parseID(before.ID)
	if err != nil {
		return err
	}
	return pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		q := s.q.WithTx(tx)
		if err := updateItem(ctx, q, itemID, d); err != nil {
			return err
		}
		old := draftOf(before)
		if err := logChange(ctx, q, itemID, by, "reviewed", &old, d, dec.Note); err != nil {
			return err
		}
		review, err := q.AddItemReview(ctx, dec.reviewParams(itemID, by, as))
		if err != nil {
			return fmt.Errorf("add review: %w", err)
		}
		if dec.recorded() == decisionApproved && dec.step.next != "" {
			return saveStage(ctx, q, itemID, dec.step.next) // a book is approved only at its final stage
		}
		if err := tellAuthor(ctx, q, before, dec); err != nil {
			return err
		}
		if dec.recorded() != decisionApproved {
			return nil
		}
		if err := q.ApproveItemPlacement(ctx, dbgen.ApproveItemPlacementParams{ReviewID: pgtype.Int8{Int64: review, Valid: true}, ItemID: itemID}); err != nil {
			return fmt.Errorf("approve placement: %w", err)
		}
		if err := q.CarryLibraryApproval(ctx, itemID); err != nil {
			return fmt.Errorf("carry the approval into the curriculum review: %w", err)
		}
		return nil
	})
}

// tellAuthor tells whoever added the item what its reviewer decided, where they can read the note and send it again.
func tellAuthor(ctx context.Context, q *dbgen.Queries, item Item, dec Decision) error {
	note := inbox.Note{Kind: "library", Title: "Approved: " + item.Title, Body: "The library's reviewer approved it. Its readers can open it now.", Link: "/library-review"}
	if dec.recorded() != decisionApproved {
		note.Title, note.Body = "Changes asked for: "+item.Title, "The library's reviewer asked for changes: "+dec.Note
	}
	return inbox.Notify(ctx, q, item.UploadedBy, note)
}

// checklistOrder keeps each check once, in the checklist's order.
func checklistOrder(checks []string) []string {
	out := []string{}
	for _, c := range reviewChecks {
		if slices.Contains(checks, c) {
			out = append(out, c)
		}
	}
	return out
}

// ReviewQueue is what waits for the viewer's decision, oldest first, and the schools whose library they review.
func (s *PostgresStore) ReviewQueue(ctx context.Context, v Viewer) (ReviewQueue, error) {
	q := ReviewQueue{Schools: []ReviewSchool{}, Items: []Item{}, ReviewedLibraries: []int64{}}
	if err := s.reviewedLibraries(ctx, v, &q); err != nil {
		return q, err
	}
	if len(v.Reviewers) > 0 {
		var err error
		if q.Schools, err = s.reviewSchools(ctx, v.Reviewers); err != nil {
			return q, err
		}
	}
	if len(v.Reviewers) == 0 && !v.isAdmin() {
		return q, nil
	}
	waiting, err := s.q.LibraryReviewQueue(ctx, dbgen.LibraryReviewQueueParams{ViewerID: v.UserID, IsAdmin: v.isAdmin(), SchoolIds: v.Reviewers})
	if err != nil {
		return q, fmt.Errorf("review queue: %w", err)
	}
	if len(waiting) == 0 {
		return q, nil
	}
	order := make([]string, len(waiting))
	for i, w := range waiting {
		order[i] = uuidString(w)
	}
	items, _, err := s.List(ctx, v, Filter{IDs: order}, httpx.Page{Number: 1, Limit: queueLimit})
	if err != nil {
		return q, fmt.Errorf("queued items: %w", err)
	}
	slices.SortFunc(items, func(a, b Item) int { return slices.Index(order, a.ID) - slices.Index(order, b.ID) })
	// A book waits for someone other than the reviewer who passed its last stage (N6c).
	q.Items = slices.DeleteFunc(items, func(i Item) bool { return i.refusesReviewer(v) != "" })
	return q, nil
}

// reviewedLibraries finds the viewer's schools that review their items: those that turned review on, less the
// schools the viewer reviews for, whose own items publish straight away.
func (s *PostgresStore) reviewedLibraries(ctx context.Context, v Viewer, q *ReviewQueue) error {
	if len(v.Staff) == 0 {
		return nil
	}
	ids, err := s.q.ReviewedLibraries(ctx, v.Staff)
	if err != nil {
		return fmt.Errorf("reviewed libraries: %w", err)
	}
	for _, id := range ids {
		if !v.reviewsFor(id) {
			q.ReviewedLibraries = append(q.ReviewedLibraries, id)
		}
	}
	return nil
}

func (s *PostgresStore) reviewSchools(ctx context.Context, schools []int64) ([]ReviewSchool, error) {
	rows, err := s.q.LibraryReviewSchools(ctx, schools)
	if err != nil {
		return nil, fmt.Errorf("review schools: %w", err)
	}
	out := make([]ReviewSchool, 0, len(rows))
	for _, r := range rows {
		out = append(out, ReviewSchool{ID: r.ID, Name: r.Name, Required: r.Required, SetByName: r.SetByName, SetAt: optTime(r.SetAt)})
	}
	return out, nil
}

// SetSchoolReview turns a school's library review on or off and returns it as it now stands.
func (s *PostgresStore) SetSchoolReview(ctx context.Context, by, school int64, required bool) (ReviewSchool, error) {
	if err := s.q.SetSchoolLibraryReview(ctx, dbgen.SetSchoolLibraryReviewParams{SchoolID: school, Required: required, SetBy: pgtype.Int8{Int64: by, Valid: true}}); err != nil {
		return ReviewSchool{}, fmt.Errorf("set school review: %w", err)
	}
	got, err := s.reviewSchools(ctx, []int64{school})
	if err != nil {
		return ReviewSchool{}, err
	}
	if len(got) == 0 {
		return ReviewSchool{}, fmt.Errorf("school %d: %w", school, ErrNotFound)
	}
	return got[0], nil
}

// enrich adds each item's place on the curriculum and review, showing a reviewer's note only to those it is for.
func (s *PostgresStore) enrich(ctx context.Context, v Viewer, items []Item) ([]Item, error) {
	out := slices.Clone(items)
	if len(out) == 0 {
		return out, nil
	}
	ids := make([]pgtype.UUID, len(out))
	for i, item := range out {
		ids[i], _ = parseID(item.ID)
	}
	placements, err := s.q.ItemPlacements(ctx, ids)
	if err != nil {
		return nil, fmt.Errorf("placements: %w", err)
	}
	outcomes, err := s.q.ItemOutcomes(ctx, ids)
	if err != nil {
		return nil, fmt.Errorf("outcomes: %w", err)
	}
	reviews, err := s.q.LatestItemReviews(ctx, ids)
	if err != nil {
		return nil, fmt.Errorf("reviews: %w", err)
	}
	for i := range out {
		out[i] = withReview(v, out[i], placements, outcomes, reviews)
	}
	if err := s.withParts(ctx, out, ids); err != nil {
		return nil, err
	}
	if err := s.withStages(ctx, v, out, ids); err != nil {
		return nil, err
	}
	return s.withUsage(ctx, v, out)
}

func withReview(v Viewer, item Item, placements []dbgen.ItemPlacementsRow, outcomes []dbgen.ItemOutcomesRow, reviews []dbgen.LatestItemReviewsRow) Item {
	item.Outcomes = []Outcome{}
	for _, p := range placements {
		if uuidString(p.ItemID) == item.ID {
			item.SupplementaryTopic, item.CurriculumVersion, item.Approved = p.SupplementaryTopic, p.VersionName, p.Approved
		}
	}
	for _, o := range outcomes {
		if uuidString(o.ItemID) == item.ID {
			item.Outcomes = append(item.Outcomes, Outcome{ID: o.ID, Description: o.Description})
		}
	}
	item.Approved = item.Approved && item.PublicationStatus == Published
	item.ReviewStatus = reviewStatus(item)
	if !v.seesReview(item) {
		return item
	}
	for _, r := range reviews {
		if uuidString(r.ItemID) == item.ID {
			item.Review = &Review{ReviewedAs: r.ReviewedAs, Decision: r.Decision, Checks: r.Checks, Note: r.Note, ReviewerName: r.ReviewerName,
				ReviewedAt: r.ReviewedAt.Time, Stage: optStage(r.Stage), Score: scoreOf(r.ScoreConformity, r.ScoreContent)}
		}
	}
	return item
}
