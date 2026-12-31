package netfeed

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"slices"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/inbox"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

// The asking teacher's review of a question (Q&A with Learners): how far the class has got, the key
// concepts the answers mention, every answer, and the teacher's controls (edit or close the question,
// mark an answer helpful, remind the learners who haven't answered).

const (
	maxKeyConcepts   = 6
	maxConceptLength = 40
	reminderKind     = "network_reminder"
	questionKind     = "network_question"
	feedbackKind     = "network_feedback"
	moderationKind   = "network_post"
	// Where a reminded learner answers: their School Network learning space.
	reminderLink       = "/network/learning"
	keyConceptsProblem = "List up to 6 key concepts, each under 40 characters."
)

// ErrTooSoon: the teacher already reminded the class within the hour.
var ErrTooSoon = errors.New("reminded recently")

// cleanConcepts trims the key concepts and drops repeats (ignoring case); false when there are too many or one is too long.
func cleanConcepts(in []string) ([]string, bool) {
	out := make([]string, 0, len(in))
	for _, c := range in {
		c = strings.Join(strings.Fields(c), " ")
		if c == "" {
			continue
		}
		if utf8.RuneCountInString(c) > maxConceptLength {
			return nil, false
		}
		if !slices.ContainsFunc(out, func(o string) bool { return strings.EqualFold(o, c) }) {
			out = append(out, c)
		}
	}
	return out, len(out) <= maxKeyConcepts
}

// Mentions reports whether an answer mentions a concept: the concept's words, in order, ignoring case and spacing.
func Mentions(body, concept string) bool {
	norm := func(s string) string { return strings.ToLower(strings.Join(strings.Fields(s), " ")) }
	c := norm(concept)
	return c != "" && strings.Contains(norm(body), c)
}

// Review is everything the teacher's review page shows.
type Review struct {
	Post     dbgen.VisiblePostsRow
	Class    string
	Audience []int64
	Answers  []dbgen.AnswersForRow
}

func reviewed(a dbgen.AnswersForRow) bool { return a.FeedbackAt.Valid }

// asker loads a question the viewer asked; anyone else is refused.
func (s *PostgresStore) asker(ctx context.Context, v Viewer, post int64) (dbgen.VisiblePostsRow, error) {
	r, err := s.One(ctx, v, post)
	if err != nil {
		return r, err
	}
	if r.Kind != "question" || r.AuthorID != v.ID {
		return r, ErrForbidden
	}
	return r, nil
}

// Review is the asking teacher's view of their question.
func (s *PostgresStore) Review(ctx context.Context, v Viewer, post int64) (Review, error) {
	r, err := s.asker(ctx, v, post)
	if err != nil {
		return Review{}, err
	}
	class, err := s.q.QuestionClass(ctx, r.ClassID)
	if err != nil {
		return Review{}, fmt.Errorf("question class: %w", err)
	}
	audience, err := s.q.QuestionAudience(ctx, dbgen.QuestionAudienceParams{Scope: r.Scope, ClassID: r.ClassID, SchoolID: r.SchoolID, LevelID: r.LevelID, TeacherID: r.AuthorID})
	if err != nil {
		return Review{}, fmt.Errorf("question audience: %w", err)
	}
	answers, err := s.q.AnswersFor(ctx, post)
	if err != nil {
		return Review{}, fmt.Errorf("answers: %w", err)
	}
	return Review{Post: r, Class: class, Audience: audience, Answers: answers}, nil
}

// waiting is the learners the question went to who haven't answered.
func (rv Review) waiting() []int64 {
	answered := make(map[int64]bool, len(rv.Answers))
	for _, a := range rv.Answers {
		answered[a.LearnerID] = true
	}
	return slices.DeleteFunc(slices.Clone(rv.Audience), func(id int64) bool { return answered[id] })
}

// SetHelpful marks one answer to the viewer's question helpful, or takes that back; feedback stays as it is.
func (s *PostgresStore) SetHelpful(ctx context.Context, v Viewer, answer int64, helpful bool) error {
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
	if err := s.q.SetHelpful(ctx, dbgen.SetHelpfulParams{ID: answer, Helpful: helpful}); err != nil {
		return fmt.Errorf("helpful: %w", err)
	}
	return nil
}

// SetDraft keeps the feedback the asking teacher has started on an answer, until they send it.
func (s *PostgresStore) SetDraft(ctx context.Context, v Viewer, answer int64, draft string) error {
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
	if err := s.q.SetFeedbackDraft(ctx, dbgen.SetFeedbackDraftParams{ID: answer, FeedbackDraft: draft}); err != nil {
		return fmt.Errorf("feedback draft: %w", err)
	}
	return nil
}

// QuestionEdit is the teacher's change to their question; nil fields stay as they are.
type QuestionEdit struct {
	Title, Body *string
	Due         *time.Time
	ClearDue    bool
	KeyConcepts *[]string
	Closed      *bool
}

// EditQuestion changes the viewer's question: its words, due time, key concepts, and whether it is open.
func (s *PostgresStore) EditQuestion(ctx context.Context, v Viewer, post int64, e QuestionEdit) error {
	r, err := s.asker(ctx, v, post)
	if err != nil {
		return err
	}
	arg := dbgen.EditQuestionParams{ID: post, Title: r.Title, Body: r.Body, DueAt: r.DueAt, KeyConcepts: r.KeyConcepts, Closed: r.ClosedAt.Valid}
	if e.Title != nil {
		arg.Title = *e.Title
	}
	if e.Body != nil {
		arg.Body = *e.Body
	}
	if e.Due != nil {
		arg.DueAt = pgtype.Timestamptz{Time: *e.Due, Valid: true}
	}
	if e.ClearDue {
		arg.DueAt = pgtype.Timestamptz{}
	}
	if e.KeyConcepts != nil {
		arg.KeyConcepts = *e.KeyConcepts
	}
	if e.Closed != nil {
		arg.Closed = *e.Closed
	}
	if arg.KeyConcepts == nil {
		arg.KeyConcepts = []string{}
	}
	if err := s.q.EditQuestion(ctx, arg); err != nil {
		return fmt.Errorf("edit question: %w", err)
	}
	return nil
}

// Remind sends each learner the question went to who hasn't answered a note in their inbox, at most once an
// hour; it returns how many were reminded.
func (s *PostgresStore) Remind(ctx context.Context, v Viewer, post int64) (int, error) {
	rv, err := s.Review(ctx, v, post)
	if err != nil {
		return 0, err
	}
	waiting := rv.waiting()
	if len(waiting) == 0 {
		return 0, nil
	}
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return 0, fmt.Errorf("remind: %w", err)
	}
	defer func() { _ = tx.Rollback(ctx) }()
	q := s.q.WithTx(tx)
	if _, err := q.MarkReminded(ctx, post); errors.Is(err, pgx.ErrNoRows) {
		return 0, ErrTooSoon
	} else if err != nil {
		return 0, fmt.Errorf("mark reminded: %w", err)
	}
	note := inbox.Note{Kind: reminderKind, Title: "Your answer is waiting: " + questionTitle(rv.Post),
		Body: rv.Post.AuthorName + " is waiting for your answer" + dueWords(rv.Post.DueAt) + ".", Link: reminderLink}
	for _, id := range waiting {
		if err := inbox.Notify(ctx, q, id, note); err != nil {
			return 0, err
		}
	}
	if err := tx.Commit(ctx); err != nil {
		return 0, fmt.Errorf("remind: %w", err)
	}
	return len(waiting), nil
}

func questionTitle(r dbgen.VisiblePostsRow) string {
	if r.Title != "" {
		return r.Title
	}
	return r.Body
}

var kampala = func() *time.Location {
	if loc, err := time.LoadLocation("Africa/Kampala"); err == nil {
		return loc
	}
	return time.FixedZone("EAT", 3*60*60)
}()

func dueWords(due pgtype.Timestamptz) string {
	if !due.Valid {
		return ""
	}
	return " (due " + due.Time.In(kampala).Format("2 Jan, 3:04 PM") + ")"
}

// tellAudience gives each learner a question went to a notice of it (audit D-27).
func (s *PostgresStore) tellAudience(ctx context.Context, author int64, in Input, post int64) error {
	audience, err := s.q.QuestionAudience(ctx, dbgen.QuestionAudienceParams{Scope: in.Scope, ClassID: int8(in.Class), SchoolID: int8(in.School), LevelID: int8(in.Level), TeacherID: author})
	if err != nil {
		return fmt.Errorf("question audience: %w", err)
	}
	title := in.Title
	if title == "" {
		title = in.Body
	}
	due := pgtype.Timestamptz{}
	if in.Due != nil {
		due = pgtype.Timestamptz{Time: *in.Due, Valid: true}
	}
	note := inbox.Note{Kind: questionKind, Title: "New question: " + title, Body: "Your teacher asked a question" + dueWords(due) + ".", Link: reminderLink}
	for _, id := range audience {
		if err := inbox.Notify(ctx, s.q, id, note); err != nil {
			return fmt.Errorf("question %d: %w", post, err)
		}
	}
	return nil
}

// --- HTTP ---

type reviewAnswerJSON struct {
	ID          int64      `json:"id"`
	LearnerName string     `json:"learner_name"`
	PhotoURL    *string    `json:"photo_url"`
	Body        string     `json:"body"`
	Helpful     bool       `json:"helpful"`
	Feedback    string     `json:"feedback"`
	FeedbackAt  *time.Time `json:"feedback_at"`
	// FeedbackDraft is the feedback the teacher started and hasn't sent; only they see it.
	FeedbackDraft string `json:"feedback_draft"`
	// FeedbackFiles are the voice notes and files sent with the feedback.
	FeedbackFiles []feedbackFileJSON `json:"feedback_files"`
	CreatedAt     time.Time          `json:"created_at"`
}

type reviewQuestionJSON struct {
	ID             int64      `json:"id"`
	Title          string     `json:"title"`
	Body           string     `json:"body"`
	Subject        string     `json:"subject"`
	LevelName      string     `json:"level_name"`
	ClassName      string     `json:"class_name"`
	Status         string     `json:"status"`
	DueAt          *time.Time `json:"due_at"`
	AnswersVisible string     `json:"answers_visible"`
	KeyConcepts    []string   `json:"key_concepts"`
	PictureURL     *string    `json:"picture_url"`
	CreatedAt      time.Time  `json:"created_at"`
}

type progressJSON struct {
	Audience      *int       `json:"audience"`
	Answered      int        `json:"answered"`
	Reviewed      int        `json:"reviewed"`
	NeedsFeedback int        `json:"needs_feedback"`
	NotAnswered   *int       `json:"not_answered"`
	RemindedAt    *time.Time `json:"reminded_at"`
}

type insightJSON struct {
	Concept string  `json:"concept"`
	Count   int     `json:"count"`
	Answers []int64 `json:"answers"`
}

func timePtr(t pgtype.Timestamptz) *time.Time {
	if !t.Valid {
		return nil
	}
	at := t.Time
	return &at
}

func progressOf(rv Review) progressJSON {
	p := progressJSON{Answered: len(rv.Answers), RemindedAt: timePtr(rv.Post.RemindedAt)}
	for _, a := range rv.Answers {
		if reviewed(a) {
			p.Reviewed++
		}
	}
	p.NeedsFeedback = p.Answered - p.Reviewed
	// The class counts everyone who answered and the teacher's learners who haven't yet.
	if rv.Post.Scope == "class" || rv.Post.Scope == "school_level" || rv.Post.Scope == "maple_level" {
		waiting := len(rv.waiting())
		audience := p.Answered + waiting
		p.Audience, p.NotAnswered = &audience, &waiting
	}
	return p
}

func insightsOf(concepts []string, answers []dbgen.AnswersForRow) []insightJSON {
	out := make([]insightJSON, 0, len(concepts))
	for _, c := range concepts {
		in := insightJSON{Concept: c, Answers: []int64{}}
		for _, a := range answers {
			if Mentions(a.Body, c) {
				in.Count++
				in.Answers = append(in.Answers, a.ID)
			}
		}
		out = append(out, in)
	}
	return out
}

func (h *Handler) reviewAnswers(ctx context.Context, rows []dbgen.AnswersForRow) ([]reviewAnswerJSON, error) {
	learners := make([]int64, 0, len(rows))
	for _, a := range rows {
		learners = append(learners, a.LearnerID)
	}
	photos, err := h.links.Links(ctx, learners)
	if err != nil {
		return nil, err
	}
	files, err := h.attachmentsOf(ctx, rows)
	if err != nil {
		return nil, err
	}
	out := make([]reviewAnswerJSON, 0, len(rows))
	for _, a := range rows {
		x := reviewAnswerJSON{ID: a.ID, LearnerName: a.LearnerName, Body: a.Body, Helpful: a.Helpful, Feedback: a.Feedback, FeedbackAt: timePtr(a.FeedbackAt),
			FeedbackDraft: a.FeedbackDraft, FeedbackFiles: files[a.ID], CreatedAt: a.CreatedAt.Time}
		if u, ok := photos[a.LearnerID]; ok {
			x.PhotoURL = &u
		}
		out = append(out, x)
	}
	return out, nil
}

func (h *Handler) review(w http.ResponseWriter, r *http.Request) {
	v, id, err := h.target(r)
	if err != nil {
		fail(w, err)
		return
	}
	rv, err := h.store.Review(r.Context(), v, id)
	if err != nil {
		fail(w, err)
		return
	}
	answers, err := h.reviewAnswers(r.Context(), rv.Answers)
	if err != nil {
		fail(w, err)
		return
	}
	p := rv.Post
	q := reviewQuestionJSON{ID: p.ID, Title: p.Title, Body: p.Body, Subject: p.Subject, LevelName: p.LevelName, ClassName: rv.Class, Status: "open",
		DueAt: timePtr(p.DueAt), AnswersVisible: p.AnswersVisible, KeyConcepts: p.KeyConcepts, CreatedAt: p.CreatedAt.Time}
	if p.ClosedAt.Valid {
		q.Status = "closed"
	}
	if q.KeyConcepts == nil {
		q.KeyConcepts = []string{}
	}
	// The banner shows the question's own banner picture, else its first picture.
	if p.BannerMedia.Valid {
		u := h.links.File(uuidText(p.BannerMedia))
		q.PictureURL = &u
	} else if len(p.Images) > 0 && p.Images[0].Valid {
		u := h.links.File(uuidText(p.Images[0]))
		q.PictureURL = &u
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"question": q, "progress": progressOf(rv), "insights": insightsOf(q.KeyConcepts, rv.Answers), "answers": answers})
}

func (h *Handler) helpful(w http.ResponseWriter, r *http.Request) {
	var in struct {
		Helpful bool `json:"helpful"`
	}
	if err := httpx.DecodeJSON(r, &in); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Send it as JSON.")
		return
	}
	v, id, err := h.target(r)
	if err == nil {
		err = h.store.SetHelpful(r.Context(), v, id, in.Helpful)
	}
	if err != nil {
		fail(w, err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"id": id, "helpful": in.Helpful})
}

func (h *Handler) draft(w http.ResponseWriter, r *http.Request) {
	var in struct {
		Draft string `json:"draft"`
	}
	if err := httpx.DecodeJSON(r, &in); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Send it as JSON.")
		return
	}
	if utf8.RuneCountInString(in.Draft) > maxComment {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Keep feedback under 2,000 characters.")
		return
	}
	v, id, err := h.target(r)
	if err == nil {
		err = h.store.SetDraft(r.Context(), v, id, in.Draft)
	}
	if err != nil {
		fail(w, err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"id": id})
}

type editJSON struct {
	Title       *string    `json:"title"`
	Body        *string    `json:"body"`
	DueAt       *time.Time `json:"due_at"`
	ClearDue    bool       `json:"clear_due"`
	KeyConcepts *[]string  `json:"key_concepts"`
	Status      *string    `json:"status"`
}

func (e editJSON) edit() (QuestionEdit, string) {
	out := QuestionEdit{Due: e.DueAt, ClearDue: e.ClearDue}
	if e.Title != nil {
		t := strings.TrimSpace(*e.Title)
		if utf8.RuneCountInString(t) > maxTitle {
			return out, "Keep the title under 160 characters."
		}
		out.Title = &t
	}
	if e.Body != nil {
		b := strings.TrimSpace(*e.Body)
		if b == "" || utf8.RuneCountInString(b) > maxBody {
			return out, "Write the question (up to 4,000 characters)."
		}
		out.Body = &b
	}
	if e.KeyConcepts != nil {
		c, ok := cleanConcepts(*e.KeyConcepts)
		if !ok {
			return out, keyConceptsProblem
		}
		out.KeyConcepts = &c
	}
	if e.Status != nil {
		if *e.Status != "open" && *e.Status != "closed" {
			return out, "Choose open or closed."
		}
		closed := *e.Status == "closed"
		out.Closed = &closed
	}
	return out, ""
}

func (h *Handler) editQuestion(w http.ResponseWriter, r *http.Request) {
	var in editJSON
	if err := httpx.DecodeJSON(r, &in); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Send it as JSON.")
		return
	}
	e, problem := in.edit()
	if problem != "" {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", problem)
		return
	}
	v, id, err := h.target(r)
	if err == nil {
		err = h.store.EditQuestion(r.Context(), v, id, e)
	}
	if err != nil {
		fail(w, err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"id": id})
}

func (h *Handler) remind(w http.ResponseWriter, r *http.Request) {
	v, id, err := h.target(r)
	if err != nil {
		fail(w, err)
		return
	}
	n, err := h.store.Remind(r.Context(), v, id)
	if errors.Is(err, ErrTooSoon) {
		httpx.WriteError(w, http.StatusTooManyRequests, "too_soon", "You reminded them less than an hour ago. Try again later.")
		return
	}
	if err != nil {
		fail(w, err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"reminded": n})
}
