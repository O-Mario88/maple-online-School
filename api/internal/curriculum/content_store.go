package curriculum

import (
	"context"
	"errors"
	"fmt"
	"slices"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/inbox"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

const contentNoteKind = "content_task"

type contentStore struct {
	pool     *pgxpool.Pool
	coverage *coverageStore
	books    *bookPlanStore
}

// queue is a class's gaps by subject, from the coverage matrix, each with the task working on it.
func (s *contentStore) queue(ctx context.Context, class int64) (*ContentQueue, error) {
	q := dbgen.New(s.pool)
	d, err := s.coverage.load(ctx, q, class, pgtype.Int8{})
	if errors.Is(err, errNoCoverage) {
		return nil, errNoContentTask
	}
	if err != nil {
		return nil, err
	}
	subjects, err := q.CoverageSubjects(ctx, class)
	if err != nil {
		return nil, fmt.Errorf("read the subjects: %w", err)
	}
	rows, err := q.ContentTasks(ctx, dbgen.ContentTasksParams{ClassLevelID: pgtype.Int8{Int64: class, Valid: true}})
	if err != nil {
		return nil, fmt.Errorf("read the tasks: %w", err)
	}
	working := map[gapRef]*ContentTaskBrief{}
	for _, t := range rows {
		if t.Book == bookGuide {
			continue // a teacher's guide chapter fills no gap in the matrix
		}
		ref := gapRef{t.TopicID, t.Kind}
		if stage := stageOf(t); active(stage) && working[ref] == nil {
			working[ref] = &ContentTaskBrief{ID: t.ID, Stage: stage, Assignee: ContentPerson{ID: t.AssigneeID, Name: t.AssigneeName}, DueOn: dateOf(t.DueOn)}
		}
	}
	out := &ContentQueue{Class: CoverageRef{ID: d.class.ID, Name: d.class.Name}, Curriculum: d.curriculum(),
		Subjects: make([]ContentQueueSubject, 0, len(subjects))}
	for _, sub := range subjects {
		topics := d.matrix(sub.ID)
		out.Subjects = append(out.Subjects, ContentQueueSubject{ID: sub.ID, Name: sub.Name, Topics: len(topics), Gaps: gapsOf(topics, d.outcomes, working)})
	}
	return out, nil
}

// list is every task for a platform admin (one class's when class is set), and only their own for anyone else.
func (s *contentStore) list(ctx context.Context, user identity.User, class int64) (*ContentTaskList, error) {
	p := dbgen.ContentTasksParams{}
	if user.Role != platformAdminRole {
		p.AssigneeID = pgtype.Int8{Int64: user.ID, Valid: true}
	}
	if class > 0 {
		p.ClassLevelID = pgtype.Int8{Int64: class, Valid: true}
	}
	tasks, err := s.read(ctx, dbgen.New(s.pool), p, user.ID)
	if err != nil {
		return nil, err
	}
	return &ContentTaskList{Results: tasks}, nil
}

// read turns task rows into tasks with their outcomes, item and review; the viewer's own open tasks carry the items
// of theirs that could answer them.
func (s *contentStore) read(ctx context.Context, q *dbgen.Queries, p dbgen.ContentTasksParams, viewer int64) ([]ContentTask, error) {
	rows, err := q.ContentTasks(ctx, p)
	if err != nil {
		return nil, fmt.Errorf("read the tasks: %w", err)
	}
	ids := make([]int64, 0, len(rows))
	for _, r := range rows {
		ids = append(ids, r.ID)
	}
	outcomes, err := q.ContentTaskOutcomes(ctx, ids)
	if err != nil {
		return nil, fmt.Errorf("read the tasks' outcomes: %w", err)
	}
	out := make([]ContentTask, 0, len(rows))
	for _, r := range rows {
		t := taskOf(r)
		for _, o := range outcomes {
			if o.TaskID == r.ID {
				t.Outcomes = append(t.Outcomes, ContentOutcome{ID: o.ID, Code: o.Code, Description: o.Description})
			}
		}
		if r.AssigneeID == viewer && active(t.Stage) {
			if t.Candidates, err = s.candidates(ctx, q, r); err != nil {
				return nil, err
			}
		}
		out = append(out, t)
	}
	return out, nil
}

func taskOf(r dbgen.ContentTasksRow) ContentTask {
	t := ContentTask{ID: r.ID, Class: CoverageRef{ID: r.ClassLevelID, Name: r.ClassName}, Subject: CoverageRef{ID: r.SubjectID, Name: r.SubjectName},
		Topic: CoverageRef{ID: r.TopicID, Name: r.TopicName}, Kind: r.Kind, Book: r.Book, Outcomes: []ContentOutcome{}, Brief: r.Brief, DueOn: dateOf(r.DueOn),
		Assignee: ContentPerson{ID: r.AssigneeID, Name: r.AssigneeName}, AssignedByName: r.AssignedByName, CreatedAt: r.CreatedAt.Time,
		Stage: stageOf(r), ClosingReason: r.ClosingReason, ClosedByName: r.ClosedByName, Candidates: []ContentTaskItem{}}
	if r.ClosedAt.Valid {
		t.ClosedAt = &r.ClosedAt.Time
	}
	if r.ItemID != "" {
		t.Item = &ContentTaskItem{ID: r.ItemID, Title: r.ItemTitle, ContentType: r.ItemType, PublicationStatus: r.ItemStatus}
		if r.ReviewDecision != "" {
			t.Review = &ContentReview{Decision: r.ReviewDecision, Note: r.ReviewNote, ReviewerName: r.ReviewerName, ReviewedAt: r.ReviewedAt.Time}
		}
	}
	return t
}

func dateOf(d pgtype.Date) *string {
	if !d.Valid {
		return nil
	}
	s := d.Time.Format(dueLayout)
	return &s
}

// candidates are the assignee's Maple-wide items on the task's topic, of its kind, free to answer it.
func (s *contentStore) candidates(ctx context.Context, q *dbgen.Queries, r dbgen.ContentTasksRow) ([]ContentTaskItem, error) {
	rows, err := q.ContentTaskCandidates(ctx, dbgen.ContentTaskCandidatesParams{UserID: r.AssigneeID, TopicID: pgtype.Int8{Int64: r.TopicID, Valid: true}, TaskID: r.ID})
	if err != nil {
		return nil, fmt.Errorf("read the teacher's items: %w", err)
	}
	out := []ContentTaskItem{}
	for _, i := range rows {
		if fitsTask(r.Kind, r.Book, i.ContentType) {
			out = append(out, ContentTaskItem{ID: i.ID, Title: i.Title, ContentType: i.ContentType, PublicationStatus: i.PublicationStatus})
		}
	}
	return out, nil
}

// teachers are those Maple approved for the class's subject.
func (s *contentStore) teachers(ctx context.Context, class, subject int64) (*ContentTeacherList, error) {
	q := dbgen.New(s.pool)
	name, ok, err := subjectName(ctx, q, class, subject)
	if err != nil {
		return nil, err
	}
	if !ok {
		return nil, errBadContent{"The class doesn't take that subject."}
	}
	rows, err := q.QualifiedContentTeachers(ctx, dbgen.QualifiedContentTeachersParams{SubjectName: name})
	if err != nil {
		return nil, fmt.Errorf("read the teachers: %w", err)
	}
	out := &ContentTeacherList{Results: make([]ContentTeacher, 0, len(rows))}
	for _, t := range rows {
		out.Results = append(out.Results, ContentTeacher{ID: t.ID, Name: t.FullName, Levels: t.Levels, OpenTasks: t.OpenTasks})
	}
	return out, nil
}

// create assigns a gap to a teacher, after checking the gap, its outcomes and the teacher, and tells the teacher.
func (s *contentStore) create(ctx context.Context, in ContentTaskInput, due *time.Time, admin int64) (*ContentTask, error) {
	var id int64
	err := pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		q := dbgen.New(tx)
		if err := s.checkPlace(ctx, q, in); err != nil {
			return err
		}
		if err := q.LockTopicForTasks(ctx, in.TopicID); err != nil {
			return fmt.Errorf("lock the topic: %w", err)
		}
		check := s.checkGap
		if in.Book != "" {
			check = s.checkChapter
		}
		version, err := check(ctx, q, in)
		if err != nil {
			return err
		}
		p := dbgen.CreateContentTaskParams{ClassLevelID: in.ClassLevelID, SubjectID: in.SubjectID, TopicID: in.TopicID, CurriculumVersionID: version,
			Kind: in.Kind, Book: in.Book, Brief: in.Brief, AssigneeID: in.AssigneeID, AssignedBy: pgtype.Int8{Int64: admin, Valid: true}}
		if due != nil {
			p.DueOn = pgtype.Date{Time: *due, Valid: true}
		}
		if id, err = q.CreateContentTask(ctx, p); err != nil {
			return fmt.Errorf("create the task: %w", err)
		}
		if err := q.AddContentTaskOutcomes(ctx, dbgen.AddContentTaskOutcomesParams{TaskID: id, OutcomeIds: in.OutcomeIDs}); err != nil {
			return fmt.Errorf("add the task's outcomes: %w", err)
		}
		r, err := s.row(ctx, q, id, identity.User{ID: admin, Role: platformAdminRole})
		if err != nil {
			return err
		}
		return inbox.Notify(ctx, q, in.AssigneeID, inbox.Note{Kind: contentNoteKind,
			Title: "Maple asks you for " + taskWhat(r), Body: in.Brief, Link: "/library-review"})
	})
	if err != nil {
		return nil, err
	}
	return s.one(ctx, id, 0)
}

// checkPlace checks the class takes the subject, the topic is the class's in it and the teacher is approved for the
// subject.
func (s *contentStore) checkPlace(ctx context.Context, q *dbgen.Queries, in ContentTaskInput) error {
	name, ok, err := subjectName(ctx, q, in.ClassLevelID, in.SubjectID)
	if err != nil {
		return err
	}
	if !ok {
		return errBadContent{"The class doesn't take that subject."}
	}
	fits, err := q.TopicInClassSubject(ctx, dbgen.TopicInClassSubjectParams{TopicID: in.TopicID, ClassLevelID: in.ClassLevelID, SubjectID: in.SubjectID})
	if err != nil {
		return fmt.Errorf("check the topic: %w", err)
	}
	if !fits {
		return errBadContent{"Choose one of the class's topics in the subject."}
	}
	teachers, err := q.QualifiedContentTeachers(ctx, dbgen.QualifiedContentTeachersParams{SubjectName: name, UserID: pgtype.Int8{Int64: in.AssigneeID, Valid: true}})
	if err != nil {
		return fmt.Errorf("check the teacher: %w", err)
	}
	if len(teachers) == 0 {
		return errBadContent{"Choose a teacher Maple approved to teach " + name + "."}
	}
	return nil
}

// checkGap checks the topic's kind is a gap nobody is working on and the outcomes are among those it leaves uncovered;
// it returns the curriculum version the gap is on.
func (s *contentStore) checkGap(ctx context.Context, q *dbgen.Queries, in ContentTaskInput) (int64, error) {
	d, err := s.coverage.load(ctx, q, in.ClassLevelID, pgtype.Int8{Int64: in.SubjectID, Valid: true})
	if errors.Is(err, errNoCoverage) {
		return 0, errBadContent{"The class has no verified curriculum to find gaps in."}
	}
	if err != nil {
		return 0, err
	}
	cell, _ := cellFor(d.matrix(in.SubjectID), in.TopicID, in.Kind)
	switch {
	case cell.Status == "not_applicable":
		return 0, errBadContent{"That kind of resource is marked not applicable there."}
	case !slices.Contains(gapStatuses, cell.Status):
		return 0, errBadContent{"That isn't a gap: Maple has it, or it is already in review or in draft."}
	case len(d.outcomes[in.TopicID]) > 0 && len(in.OutcomeIDs) == 0:
		return 0, errBadContent{"Choose the learning outcomes the teacher should cover."}
	}
	for _, o := range in.OutcomeIDs {
		if !slices.Contains(cell.uncovered, o) {
			return 0, errBadContent{"Choose only outcomes of the topic that the gap leaves uncovered."}
		}
	}
	tasks, err := q.ContentTasks(ctx, dbgen.ContentTasksParams{TopicID: pgtype.Int8{Int64: in.TopicID, Valid: true}})
	if err != nil {
		return 0, fmt.Errorf("read the topic's tasks: %w", err)
	}
	for _, t := range tasks {
		if t.Kind == in.Kind && t.Book != bookGuide && active(stageOf(t)) {
			return 0, errContentState{"A teacher is already working on that. Cancel their task first to ask someone else."}
		}
	}
	return d.class.VersionID, nil
}

// one reads a task; viewer gets its candidates when it is theirs.
func (s *contentStore) one(ctx context.Context, id, viewer int64) (*ContentTask, error) {
	tasks, err := s.read(ctx, dbgen.New(s.pool), dbgen.ContentTasksParams{ID: pgtype.Int8{Int64: id, Valid: true}}, viewer)
	if err != nil {
		return nil, err
	}
	if len(tasks) == 0 {
		return nil, errNoContentTask
	}
	return &tasks[0], nil
}

// row reads a task's row; a teacher only finds their own.
func (s *contentStore) row(ctx context.Context, q *dbgen.Queries, id int64, user identity.User) (dbgen.ContentTasksRow, error) {
	p := dbgen.ContentTasksParams{ID: pgtype.Int8{Int64: id, Valid: true}}
	if user.Role != platformAdminRole {
		p.AssigneeID = pgtype.Int8{Int64: user.ID, Valid: true}
	}
	rows, err := q.ContentTasks(ctx, p)
	if err != nil {
		return dbgen.ContentTasksRow{}, fmt.Errorf("read the task: %w", err)
	}
	if len(rows) == 0 {
		return dbgen.ContentTasksRow{}, errNoContentTask
	}
	return rows[0], nil
}

// answer links the teacher's library item to their task; the item then waits for Maple's academic review.
func (s *contentStore) answer(ctx context.Context, id, teacher int64, item string) (*ContentTask, error) {
	q := dbgen.New(s.pool)
	r, err := s.row(ctx, q, id, identity.User{ID: teacher})
	if err != nil {
		return nil, err
	}
	if r.AssigneeID != teacher {
		return nil, errNoContentTask
	}
	if stage := stageOf(r); !active(stage) {
		return nil, errContentState{"This task is " + stageWords[stage] + "."}
	}
	fits, err := s.candidates(ctx, q, r)
	if err != nil {
		return nil, err
	}
	if !slices.ContainsFunc(fits, func(c ContentTaskItem) bool { return c.ID == item }) {
		what := kindLabels[r.Kind]
		if r.Book != "" {
			what = "a chapter of the " + bookWords[r.Book]
		}
		return nil, errBadContent{fmt.Sprintf("Choose one of your items for every Maple learner on %s that is %s.", r.TopicName, what)}
	}
	var uid pgtype.UUID
	if err := uid.Scan(item); err != nil {
		return nil, errBadContent{"That isn't a library item."}
	}
	if n, err := q.AnswerContentTask(ctx, dbgen.AnswerContentTaskParams{ItemID: uid, ID: id}); err != nil || n == 0 {
		if err != nil {
			return nil, fmt.Errorf("answer the task: %w", err)
		}
		return nil, errContentState{"This task was closed."}
	}
	return s.one(ctx, id, teacher)
}

// stageWords end "This task is …".
var stageWords = map[string]string{
	stagePublished: "already published", stageDeclined: "declined", stageCancelled: "cancelled",
}

// close declines a task (its teacher) or cancels it (a platform admin), and tells the other side.
func (s *contentStore) close(ctx context.Context, id int64, user identity.User, status, reason string) (*ContentTask, error) {
	err := pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		q := dbgen.New(tx)
		r, err := s.row(ctx, q, id, user)
		if err != nil {
			return err
		}
		if status == "declined" && r.AssigneeID != user.ID {
			return errNoContentTask
		}
		if stage := stageOf(r); !active(stage) {
			return errContentState{"This task is " + stageWords[stage] + "."}
		}
		n, err := q.CloseContentTask(ctx, dbgen.CloseContentTaskParams{Status: status, Reason: reason, ClosedBy: pgtype.Int8{Int64: user.ID, Valid: true}, ID: id})
		if err != nil {
			return fmt.Errorf("close the task: %w", err)
		}
		if n == 0 {
			return errContentState{"This task was closed."}
		}
		return notifyClosed(ctx, q, r, status, reason)
	})
	if err != nil {
		return nil, err
	}
	return s.one(ctx, id, user.ID)
}

// taskWhat names what a task asks for, as in "notes on Cells (S1 Biology)".
func taskWhat(r dbgen.ContentTasksRow) string {
	if r.Book != "" {
		return fmt.Sprintf("the %s chapter on %s (%s %s)", bookWords[r.Book], r.TopicName, r.ClassName, r.SubjectName)
	}
	return fmt.Sprintf("%s on %s (%s %s)", kindLabels[r.Kind], r.TopicName, r.ClassName, r.SubjectName)
}

func notifyClosed(ctx context.Context, q *dbgen.Queries, r dbgen.ContentTasksRow, status, reason string) error {
	what := taskWhat(r)
	if status == "declined" {
		if !r.AssignedBy.Valid {
			return nil
		}
		return inbox.Notify(ctx, q, r.AssignedBy.Int64, inbox.Note{Kind: contentNoteKind,
			Title: r.AssigneeName + " declined " + what, Body: reason, Link: "/command/alignment"})
	}
	return inbox.Notify(ctx, q, r.AssigneeID, inbox.Note{Kind: contentNoteKind,
		Title: "Maple no longer needs " + what, Body: reason, Link: "/library-review"})
}
