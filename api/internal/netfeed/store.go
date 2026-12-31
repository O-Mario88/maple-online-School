package netfeed

import (
	"context"
	"errors"
	"fmt"
	"slices"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/O-Mario88/maple-online-School/api/internal/inbox"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
	"github.com/O-Mario88/maple-online-School/api/internal/roles"
)

var (
	ErrNotFound  = errors.New("not found")
	ErrDuplicate = errors.New("already answered")
	ErrBadMedia  = errors.New("media not yours")
)

const feedLimit = 30

// ownLimit bounds the viewer's own posts on the mine tab.
const ownLimit = 500

// Input is a new post as the API receives it.
type Input struct {
	Draft
	Subject, Title, Body, AnswersVisible string
	Due                                  *time.Time
	Images                               []pgtype.UUID
	Resource                             *ResourceInput
	Concept                              *Concept
	// KeyConcepts are what a question's answers should mention; the teacher's review counts them.
	KeyConcepts []string
}

type ResourceInput struct {
	Media            pgtype.UUID
	Name, Size, Kind string
}

type PostgresStore struct {
	pool *pgxpool.Pool
	q    *dbgen.Queries
}

func NewPostgresStore(pool *pgxpool.Pool) *PostgresStore {
	return &PostgresStore{pool: pool, q: dbgen.New(pool)}
}

func places[T any](rows []T, of func(T) Place) []Place {
	out := make([]Place, 0, len(rows))
	for _, r := range rows {
		out = append(out, of(r))
	}
	return out
}

// Viewer gathers everything that decides what this person sees: their classes, schools and follows.
func (s *PostgresStore) Viewer(ctx context.Context, id int64, role string) (Viewer, error) {
	learns, err := s.q.LearnerPlaces(ctx, id)
	if err != nil {
		return Viewer{}, fmt.Errorf("learner places: %w", err)
	}
	teaches, err := s.q.TaughtPlaces(ctx, id)
	if err != nil {
		return Viewer{}, fmt.Errorf("taught places: %w", err)
	}
	staff, err := s.q.MemberSchools(ctx, dbgen.MemberSchoolsParams{UserID: id, Roles: roles.Staff})
	if err != nil {
		return Viewer{}, fmt.Errorf("staff schools: %w", err)
	}
	leads, err := s.q.MemberSchools(ctx, dbgen.MemberSchoolsParams{UserID: id, Roles: roles.Admissions})
	if err != nil {
		return Viewer{}, fmt.Errorf("lead schools: %w", err)
	}
	followed, err := s.q.FollowedSchools(ctx, id)
	if err != nil {
		return Viewer{}, fmt.Errorf("followed schools: %w", err)
	}
	verified, err := s.q.UserVerified(ctx, id)
	if err != nil && !errors.Is(err, pgx.ErrNoRows) {
		return Viewer{}, fmt.Errorf("user verified: %w", err)
	}
	return Viewer{
		ID: id, Role: role, Verified: verified, Staff: staff, Leads: leads, Followed: followed,
		Learns:  places(learns, func(r dbgen.LearnerPlacesRow) Place { return Place{r.ClassID, r.SchoolID, r.LevelID} }),
		Teaches: places(teaches, func(r dbgen.TaughtPlacesRow) Place { return Place{r.ClassID, r.SchoolID, r.LevelID} }),
	}, nil
}

// Feed is the posts the viewer may see on a tab, newest first.
func (s *PostgresStore) Feed(ctx context.Context, v Viewer, tab string) ([]dbgen.VisiblePostsRow, error) {
	p := FeedParams(v)
	p.Tab, p.PageLimit = tab, feedLimit
	if tab == "mine" {
		// The viewer's own posts, all of them up to a bound: their space counts its questions and projects from these.
		p.PageLimit = ownLimit
	}
	rows, err := s.q.VisiblePosts(ctx, p)
	if err != nil {
		return nil, fmt.Errorf("feed: %w", err)
	}
	return rows, nil
}

// One is a single post, if the viewer may see it.
func (s *PostgresStore) One(ctx context.Context, v Viewer, id int64) (dbgen.VisiblePostsRow, error) {
	p := FeedParams(v)
	p.Tab, p.OnlyID, p.PageLimit = "all", id, 1
	rows, err := s.q.VisiblePosts(ctx, p)
	if err != nil {
		return dbgen.VisiblePostsRow{}, fmt.Errorf("post: %w", err)
	}
	if len(rows) == 0 {
		return dbgen.VisiblePostsRow{}, ErrNotFound
	}
	return rows[0], nil
}

func int8(v int64) pgtype.Int8 { return pgtype.Int8{Int64: v, Valid: v != 0} }

// Create checks the viewer may make the post and saves it, published or waiting for a moderator.
func (s *PostgresStore) Create(ctx context.Context, v Viewer, in Input) (int64, string, error) {
	verified := false
	if in.AsSchool != 0 {
		ok, err := s.q.SchoolVerified(ctx, in.AsSchool)
		if err != nil {
			return 0, "", fmt.Errorf("school verified: %w", err)
		}
		verified = ok
	}
	status, err := CanPost(v, in.Draft, verified)
	if err != nil {
		return 0, "", err
	}
	media := slices.Clone(in.Images)
	if in.Resource != nil && in.Resource.Media.Valid {
		media = append(media, in.Resource.Media)
	}
	if len(media) > 0 {
		owned, err := s.q.OwnedMedia(ctx, dbgen.OwnedMediaParams{Ids: media, Owner: int8(v.ID)})
		if err != nil {
			return 0, "", fmt.Errorf("owned media: %w", err)
		}
		if owned != int64(len(media)) {
			return 0, "", ErrBadMedia
		}
	}
	arg := dbgen.CreatePostParams{
		Author: v.ID, AuthorSchool: int8(in.AsSchool), Kind: in.Kind, Scope: in.Scope, Class: int8(in.Class), School: int8(in.School), Level: int8(in.Level),
		Subject: in.Subject, Title: in.Title, Body: in.Body, AnswersVisible: in.AnswersVisible, Images: in.Images, Status: status,
		KeyConcepts: in.KeyConcepts,
	}
	if arg.KeyConcepts == nil {
		arg.KeyConcepts = []string{}
	}
	if arg.Images == nil {
		arg.Images = []pgtype.UUID{}
	}
	if in.Due != nil {
		arg.DueAt = pgtype.Timestamptz{Time: *in.Due, Valid: true}
	}
	if r := in.Resource; r != nil {
		arg.ResourceMedia, arg.ResourceName, arg.ResourceSize, arg.ResourceKind = r.Media, r.Name, r.Size, r.Kind
	}
	id, err := s.q.CreatePost(ctx, arg)
	if err != nil {
		return 0, "", fmt.Errorf("create post: %w", err)
	}
	if in.Concept != nil {
		if err := s.setConcept(ctx, id, in.Concept); err != nil {
			return 0, "", err
		}
	}
	if in.Kind == "question" && status == statusPublished {
		if err := s.tellAudience(ctx, v.ID, in, id); err != nil {
			return 0, "", err
		}
	}
	return id, status, nil
}

func asPost(r dbgen.VisiblePostsRow) Post {
	p := Post{Author: r.AuthorID, Kind: r.Kind, Scope: r.Scope, Level: r.LevelID.Int64, AnswersVisible: r.AnswersVisible, Closed: r.ClosedAt.Valid}
	if r.DueAt.Valid {
		due := r.DueAt.Time
		p.Due = &due
	}
	return p
}

// Answer saves a learner's one answer to a question they can see.
func (s *PostgresStore) Answer(ctx context.Context, v Viewer, post int64, body string, now time.Time) (int64, error) {
	r, err := s.One(ctx, v, post)
	if err != nil {
		return 0, err
	}
	if err := CanAnswer(v, asPost(r), now); err != nil {
		return 0, err
	}
	id, err := s.q.CreateAnswer(ctx, dbgen.CreateAnswerParams{PostID: post, LearnerID: v.ID, Body: body})
	if errors.Is(err, pgx.ErrNoRows) {
		return 0, ErrDuplicate
	}
	if err != nil {
		return 0, fmt.Errorf("answer: %w", err)
	}
	return id, nil
}

// Answers is a question's answers as far as the viewer may see them.
func (s *PostgresStore) Answers(ctx context.Context, v Viewer, post int64) (Show, []dbgen.AnswersForRow, error) {
	r, err := s.One(ctx, v, post)
	if err != nil {
		return ShowNone, nil, err
	}
	show := AnswersShown(v, asPost(r), r.Answered)
	if show == ShowNone {
		return show, []dbgen.AnswersForRow{}, nil
	}
	rows, err := s.q.AnswersFor(ctx, post)
	if err != nil {
		return ShowNone, nil, fmt.Errorf("answers: %w", err)
	}
	if show == ShowOwn {
		rows = slices.DeleteFunc(rows, func(a dbgen.AnswersForRow) bool { return a.LearnerID != v.ID })
	}
	if v.ID != r.AuthorID {
		for i := range rows {
			if rows[i].LearnerID != v.ID {
				rows[i].Feedback = ""
				rows[i].Helpful = false
				rows[i].FeedbackAt = pgtype.Timestamptz{}
			}
		}
	}
	return show, rows, nil
}

// Feedback is the asking teacher's word on one answer, with any voice notes and files; sending it again
// replaces what went before.
func (s *PostgresStore) Feedback(ctx context.Context, v Viewer, answer int64, text string, helpful bool, files []Attachment) error {
	a, err := s.q.AnswerPost(ctx, answer)
	if errors.Is(err, pgx.ErrNoRows) {
		return ErrNotFound
	}
	if err != nil {
		return fmt.Errorf("answer post: %w", err)
	}
	if a.AuthorID != v.ID {
		return ErrForbidden
	}
	return pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		q := s.q.WithTx(tx)
		rows, err := s.checkAttachments(ctx, q, v, answer, files)
		if err != nil {
			return err
		}
		if err := q.SetFeedback(ctx, dbgen.SetFeedbackParams{ID: answer, Feedback: text, Helpful: helpful}); err != nil {
			return fmt.Errorf("feedback: %w", err)
		}
		if err := q.ClearFeedbackFiles(ctx, answer); err != nil {
			return fmt.Errorf("clear feedback files: %w", err)
		}
		for _, r := range rows {
			if err := q.AddFeedbackFile(ctx, r); err != nil {
				return fmt.Errorf("feedback file: %w", err)
			}
		}
		// The learner is told their answer has feedback (audit D-27).
		var question string
		if err := tx.QueryRow(ctx, `SELECT COALESCE(NULLIF(title, ''), body) FROM net_posts WHERE id = $1`, a.PostID).Scan(&question); err != nil {
			return fmt.Errorf("question title: %w", err)
		}
		return inbox.Notify(ctx, q, a.LearnerID, inbox.Note{Kind: feedbackKind, Title: "Feedback on your answer: " + question,
			Body: "Your teacher left feedback on your answer.", Link: reminderLink})
	})
}

// React likes, marks helpful, saves or (for a project) joins a post the viewer can see, or takes that back.
func (s *PostgresStore) React(ctx context.Context, v Viewer, post int64, kind string, on bool) error {
	p, err := s.One(ctx, v, post)
	if err != nil {
		return err
	}
	if kind == "join" && p.Kind != "project" {
		return errUnsupported
	}
	if on {
		err = s.q.AddReaction(ctx, dbgen.AddReactionParams{PostID: post, UserID: v.ID, Kind: kind})
	} else {
		err = s.q.RemoveReaction(ctx, dbgen.RemoveReactionParams{PostID: post, UserID: v.ID, Kind: kind})
	}
	if err != nil {
		return fmt.Errorf("reaction: %w", err)
	}
	return nil
}

// Comment adds the viewer's comment; a learner's waits for a moderator.
func (s *PostgresStore) Comment(ctx context.Context, v Viewer, post int64, body string) (int64, string, error) {
	if _, err := s.One(ctx, v, post); err != nil {
		return 0, "", err
	}
	status := statusPublished
	if isLearner(v) {
		status = statusPending
	}
	id, err := s.q.AddComment(ctx, dbgen.AddCommentParams{PostID: post, UserID: v.ID, Body: body, Status: status})
	if err != nil {
		return 0, "", fmt.Errorf("comment: %w", err)
	}
	return id, status, nil
}

func (s *PostgresStore) Comments(ctx context.Context, v Viewer, post int64) ([]dbgen.CommentsForRow, error) {
	if _, err := s.One(ctx, v, post); err != nil {
		return nil, err
	}
	rows, err := s.q.CommentsFor(ctx, dbgen.CommentsForParams{PostID: post, UserID: v.ID})
	if err != nil {
		return nil, fmt.Errorf("comments: %w", err)
	}
	return rows, nil
}

// Report sends a post the viewer can see to the moderators; it leaves their feed at once.
func (s *PostgresStore) Report(ctx context.Context, v Viewer, post int64, reason string) error {
	if _, err := s.One(ctx, v, post); err != nil {
		return err
	}
	if err := s.q.AddReport(ctx, dbgen.AddReportParams{PostID: post, ReporterID: v.ID, Reason: reason}); err != nil {
		return fmt.Errorf("report: %w", err)
	}
	return nil
}

func moderatesAll(v Viewer) bool { return v.Role == "admin" }

// Queue is what the viewer moderates: their schools' waiting and reported posts, or all of them for Maple.
func (s *PostgresStore) Queue(ctx context.Context, v Viewer) ([]dbgen.ModerationQueueRow, error) {
	if !moderatesAll(v) && len(v.Leads) == 0 {
		return nil, ErrForbidden
	}
	rows, err := s.q.ModerationQueue(ctx, dbgen.ModerationQueueParams{Everyone: moderatesAll(v), Schools: orEmpty(v.Leads)})
	if err != nil {
		return nil, fmt.Errorf("moderation queue: %w", err)
	}
	return rows, nil
}

// Moderate publishes or removes a post the viewer moderates, and closes its reports.
func (s *PostgresStore) Moderate(ctx context.Context, v Viewer, post int64, publish bool) error {
	school, err := s.q.PostPlace(ctx, post)
	if errors.Is(err, pgx.ErrNoRows) {
		return ErrNotFound
	}
	if err != nil {
		return fmt.Errorf("post place: %w", err)
	}
	if !moderatesAll(v) && (school == 0 || !slices.Contains(v.Leads, school)) {
		return ErrForbidden
	}
	status := "removed"
	if publish {
		status = statusPublished
	}
	return pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		q := s.q.WithTx(tx)
		was, err := q.LockPostWriter(ctx, post)
		if err != nil {
			return fmt.Errorf("the post's writer: %w", err)
		}
		if err := q.Moderate(ctx, dbgen.ModerateParams{ID: post, Status: status}); err != nil {
			return fmt.Errorf("moderate: %w", err)
		}
		if err := q.CloseReports(ctx, post); err != nil {
			return fmt.Errorf("close reports: %w", err)
		}
		return tellWriter(ctx, q, was, status)
	})
}

// tellWriter tells whoever wrote the post that it was approved or taken down. A reported post that stays up tells them
// nothing, so nobody learns they were reported.
func tellWriter(ctx context.Context, q *dbgen.Queries, was dbgen.LockPostWriterRow, status string) error {
	if was.Status == status {
		return nil
	}
	note := inbox.Note{Kind: moderationKind, Title: "Your post is on the School Network", Body: "A moderator approved it.", Link: "/network"}
	if status != statusPublished {
		note.Title, note.Body = "Your post isn't shown on the School Network", "A moderator decided it doesn't belong there. Ask your teacher if you'd like to know why."
	}
	return inbox.Notify(ctx, q, was.AuthorID, note)
}

func (s *PostgresStore) Follow(ctx context.Context, v Viewer, school int64, on bool) error {
	var err error
	if on {
		err = s.q.Follow(ctx, dbgen.FollowParams{UserID: v.ID, SchoolID: school})
	} else {
		err = s.q.Unfollow(ctx, dbgen.UnfollowParams{UserID: v.ID, SchoolID: school})
	}
	if err != nil {
		return fmt.Errorf("follow: %w", err)
	}
	return nil
}
