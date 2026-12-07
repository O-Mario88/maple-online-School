package curriculum

import (
	"context"
	"errors"
	"fmt"
	"slices"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

type bookPlanStore struct{ pool *pgxpool.Pool }

type bookRef struct {
	id   int64 // a subject or a topic
	book string
}

// bookData is what a class's book plans are worked out from, for one subject or all.
type bookData struct {
	class      dbgen.CoverageClassRow
	rule       string
	subjects   []dbgen.CoverageSubjectsRow
	topics     []dbgen.BookPlanTopicsRow
	outcomes   map[int64][]ContentOutcome
	items      map[int64][]dbgen.BookChapterItemsRow
	extents    map[bookRef]int
	tasks      map[bookRef]*ContentTaskBrief // a chapter's open task, by topic and book
	plainBooks map[int64]bool                // topics with an open task on their books gap
}

func (s *bookPlanStore) load(ctx context.Context, q *dbgen.Queries, class int64, subject pgtype.Int8) (*bookData, error) {
	head, err := q.CoverageClass(ctx, class)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, errNoContentTask
	}
	if err != nil {
		return nil, fmt.Errorf("read the class: %w", err)
	}
	level, err := q.BookPlanLevel(ctx, class)
	if err != nil {
		return nil, fmt.Errorf("read the class's level: %w", err)
	}
	d := &bookData{class: head, rule: bookRule(level), outcomes: map[int64][]ContentOutcome{}, items: map[int64][]dbgen.BookChapterItemsRow{},
		extents: map[bookRef]int{}, tasks: map[bookRef]*ContentTaskBrief{}, plainBooks: map[int64]bool{}}
	if d.subjects, err = q.CoverageSubjects(ctx, class); err != nil {
		return nil, fmt.Errorf("read the subjects: %w", err)
	}
	if d.topics, err = q.BookPlanTopics(ctx, dbgen.BookPlanTopicsParams{ClassLevelID: class, SubjectID: subject}); err != nil {
		return nil, fmt.Errorf("read the topics: %w", err)
	}
	outcomes, err := q.CoverageOutcomes(ctx, dbgen.CoverageOutcomesParams{ClassLevelID: class, VersionID: head.VersionID, SubjectID: subject})
	if err != nil {
		return nil, fmt.Errorf("read the outcomes: %w", err)
	}
	for _, o := range outcomes {
		d.outcomes[o.TopicID] = append(d.outcomes[o.TopicID], ContentOutcome{ID: o.ID, Code: o.Code, Description: o.Description})
	}
	items, err := q.BookChapterItems(ctx, dbgen.BookChapterItemsParams{ClassLevelID: class, SubjectID: subject, VersionID: pgtype.Int8{Int64: head.VersionID, Valid: true}})
	if err != nil {
		return nil, fmt.Errorf("read the books' items: %w", err)
	}
	for _, i := range items {
		d.items[i.TopicID] = append(d.items[i.TopicID], i)
	}
	extents, err := q.BookPlanExtents(ctx, dbgen.BookPlanExtentsParams{ClassLevelID: class, SubjectID: subject})
	if err != nil {
		return nil, fmt.Errorf("read the books' lengths: %w", err)
	}
	for _, e := range extents {
		d.extents[bookRef{e.SubjectID, e.Book}] = int(e.Pages)
	}
	return d, d.loadTasks(ctx, q, class)
}

// loadTasks keeps each chapter's open task and the topics whose books gap a teacher is filling.
func (d *bookData) loadTasks(ctx context.Context, q *dbgen.Queries, class int64) error {
	rows, err := q.ContentTasks(ctx, dbgen.ContentTasksParams{ClassLevelID: pgtype.Int8{Int64: class, Valid: true}})
	if err != nil {
		return fmt.Errorf("read the tasks: %w", err)
	}
	for _, t := range rows {
		stage := stageOf(t)
		switch {
		case !active(stage) || t.Kind != "books":
		case t.Book == "":
			d.plainBooks[t.TopicID] = true
		case d.tasks[bookRef{t.TopicID, t.Book}] == nil:
			d.tasks[bookRef{t.TopicID, t.Book}] = &ContentTaskBrief{ID: t.ID, Stage: stage,
				Assignee: ContentPerson{ID: t.AssigneeID, Name: t.AssigneeName}, DueOn: dateOf(t.DueOn)}
		}
	}
	return nil
}

// extent is a book's length: an admin's, else the specification's for S1–S4, else Maple's default.
func (d *bookData) extent(subject int64, name, book string) BookExtent {
	if pages, ok := d.extents[bookRef{subject, book}]; ok {
		return BookExtent{Book: book, Pages: pages, PagesFrom: pagesFromSet}
	}
	if book == bookLearners && d.rule == ruleSpecification {
		if pages, printed := specExtent(name, d.class.Name); printed {
			return BookExtent{Book: book, Pages: pages, PagesFrom: pagesFromSpecification}
		}
	}
	return BookExtent{Book: book, Pages: defaultBookPages, PagesFrom: pagesFromDefault}
}

// plan is a subject's books, a chapter per topic in planner order.
func (d *bookData) plan(subject int64, name string) BookPlan {
	out := BookPlan{Class: CoverageRef{ID: d.class.ID, Name: d.class.Name}, Subject: CoverageRef{ID: subject, Name: name},
		Curriculum: CoverageCurriculum{ID: d.class.VersionID, ShortName: d.class.CurriculumName}, Rule: d.rule,
		Books: []BookExtent{}, Chapters: []BookChapter{}}
	var topics []dbgen.BookPlanTopicsRow
	periods := []int{}
	for _, t := range d.topics {
		if t.SubjectID == subject {
			topics = append(topics, t)
			periods = append(periods, int(t.Periods))
			out.Periods += int(t.Periods)
		}
	}
	shares := map[string][]int{}
	for _, b := range bookKinds {
		e := d.extent(subject, name, b)
		out.Books = append(out.Books, e)
		shares[b] = chapterPages(e.Pages, periods)
	}
	for i, t := range topics {
		ch := BookChapter{Number: i + 1, Topic: CoverageRef{ID: t.ID, Name: t.Name}, Code: t.Code, Term: positive(t.Term), Periods: positive(t.Periods),
			Competency: t.Competency, Subtopics: t.Subtopics, Outcomes: d.outcomes[t.ID], Books: make([]ChapterInBook, 0, len(bookKinds))}
		if ch.Outcomes == nil {
			ch.Outcomes = []ContentOutcome{}
		}
		for _, b := range bookKinds {
			ch.Books = append(ch.Books, d.chapterIn(t.ID, b, shares[b][i]))
		}
		out.Chapters = append(out.Chapters, ch)
	}
	return out
}

// chapterIn is where a topic's chapter of a book stands.
func (d *bookData) chapterIn(topic int64, book string, pages int) ChapterInBook {
	c := ChapterInBook{Book: book, Pages: pages, Items: []BookChapterItem{}, Task: d.tasks[bookRef{topic, book}]}
	states := []string{}
	for _, i := range d.items[topic] {
		if i.ContentType == bookTypes[book] {
			c.Items = append(c.Items, BookChapterItem{ID: i.ID, Title: i.Title, ContentType: i.ContentType, Status: i.State})
			states = append(states, i.State)
		}
	}
	stage := ""
	if c.Task != nil {
		stage = c.Task.Stage
	}
	c.Status = chapterStatus(states, stage)
	return c
}

func positive(v int32) *int {
	if v <= 0 {
		return nil
	}
	n := int(v)
	return &n
}

// summary is a class's books, subject by subject, with how far each has come.
func (s *bookPlanStore) summary(ctx context.Context, class int64) (*BookPlanSummary, error) {
	d, err := s.load(ctx, dbgen.New(s.pool), class, pgtype.Int8{})
	if err != nil {
		return nil, err
	}
	out := &BookPlanSummary{Class: CoverageRef{ID: d.class.ID, Name: d.class.Name}, Rule: d.rule,
		Curriculum: CoverageCurriculum{ID: d.class.VersionID, ShortName: d.class.CurriculumName}, Subjects: make([]BookPlanSubjectSummary, 0, len(d.subjects))}
	for _, sub := range d.subjects {
		plan := d.plan(sub.ID, sub.Name)
		row := BookPlanSubjectSummary{ID: sub.ID, Name: sub.Name, Books: make([]BookSummary, 0, len(plan.Books))}
		for i, e := range plan.Books {
			b := BookSummary{Book: e.Book, Pages: e.Pages, PagesFrom: e.PagesFrom, Chapters: len(plan.Chapters)}
			for _, ch := range plan.Chapters {
				switch st := ch.Books[i].Status; {
				case st == chapterApproved:
					b.Approved++
				case st != chapterNotStarted:
					b.InProgress++
				}
			}
			row.Books = append(row.Books, b)
		}
		out.Subjects = append(out.Subjects, row)
	}
	return out, nil
}

// subject is one subject's books and chapters, when the class takes it.
func (s *bookPlanStore) subject(ctx context.Context, class, subject int64) (*BookPlan, error) {
	return s.subjectWith(ctx, dbgen.New(s.pool), class, subject)
}

func (s *bookPlanStore) subjectWith(ctx context.Context, q *dbgen.Queries, class, subject int64) (*BookPlan, error) {
	plan, _, err := s.planWith(ctx, q, class, subject)
	return plan, err
}

// planWith is the subject's plan with the data it was worked out from.
func (s *bookPlanStore) planWith(ctx context.Context, q *dbgen.Queries, class, subject int64) (*BookPlan, *bookData, error) {
	d, err := s.load(ctx, q, class, pgtype.Int8{Int64: subject, Valid: true})
	if err != nil {
		return nil, nil, err
	}
	i := slices.IndexFunc(d.subjects, func(r dbgen.CoverageSubjectsRow) bool { return r.ID == subject })
	if i < 0 {
		return nil, nil, errNoContentTask
	}
	plan := d.plan(subject, d.subjects[i].Name)
	return &plan, d, nil
}

// setPages keeps an admin's length for a book, or forgets it (0), and returns the subject's plan.
func (s *bookPlanStore) setPages(ctx context.Context, class, subject int64, in BookPagesInput, actor int64) (*BookPlan, error) {
	q := dbgen.New(s.pool)
	if _, ok, err := subjectName(ctx, q, class, subject); err != nil {
		return nil, err
	} else if !ok {
		return nil, errNoContentTask
	}
	var err error
	if in.Pages == 0 {
		err = q.ClearBookPlanExtent(ctx, dbgen.ClearBookPlanExtentParams{ClassLevelID: class, SubjectID: subject, Book: in.Book})
	} else {
		err = q.SetBookPlanExtent(ctx, dbgen.SetBookPlanExtentParams{ClassLevelID: class, SubjectID: subject, Book: in.Book,
			Pages: int16(in.Pages), SetBy: pgtype.Int8{Int64: actor, Valid: true}}) // #nosec G115 -- checkBookPages keeps it 16 to 800
	}
	if err != nil {
		return nil, fmt.Errorf("set the book's length: %w", err)
	}
	return s.subject(ctx, class, subject)
}

// checkChapter checks a book's chapter can be asked for: not approved, nobody writing it, and the outcomes the topic's.
// It returns the curriculum version the plan is on.
func (s *contentStore) checkChapter(ctx context.Context, q *dbgen.Queries, in ContentTaskInput) (int64, error) {
	plan, d, err := s.books.planWith(ctx, q, in.ClassLevelID, in.SubjectID)
	if err != nil {
		return 0, err
	}
	i := slices.IndexFunc(plan.Chapters, func(c BookChapter) bool { return c.Topic.ID == in.TopicID })
	if i < 0 {
		return 0, errBadContent{"Choose one of the class's topics in the subject."}
	}
	ch := plan.Chapters[i]
	place := ch.Books[slices.Index(bookKinds, in.Book)]
	switch {
	case place.Status == chapterApproved:
		return 0, errBadContent{"That chapter of the " + bookWords[in.Book] + " is already approved."}
	case place.Task != nil:
		return 0, errContentState{"A teacher is already writing that chapter. Cancel their task first to ask someone else."}
	case place.Status == chapterInReview:
		return 0, errContentState{"That chapter of the " + bookWords[in.Book] + " already waits in review."}
	case len(ch.Outcomes) > 0 && len(in.OutcomeIDs) == 0:
		return 0, errBadContent{"Choose the learning outcomes the chapter should cover."}
	}
	if in.Book == bookLearners && d.plainBooks[in.TopicID] {
		return 0, errContentState{"A teacher is already filling the topic's books gap. Cancel their task first to ask for the chapter."}
	}
	for _, o := range in.OutcomeIDs {
		if !slices.ContainsFunc(ch.Outcomes, func(c ContentOutcome) bool { return c.ID == o }) {
			return 0, errBadContent{"Choose only the topic's learning outcomes."}
		}
	}
	return plan.Curriculum.ID, nil
}
