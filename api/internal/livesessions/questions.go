package livesessions

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"slices"
	"strconv"
	"strings"
	"unicode/utf8"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
)

// The questions a teacher puts to a live class: a vote, a problem whose solutions the class compares without names,
// and a short task at the end.
const (
	questionVote    = "vote"
	questionCompare = "compare"
	questionExit    = "exit"

	maxQuestions      = 12
	maxQuestionLength = 300
	maxOptionLength   = 120
	minOptions        = 2
	maxOptions        = 4
	maxShared         = 4
	minOpenSeconds    = 15
	maxOpenSeconds    = 1800
)

// exitTaskSeconds is how long the end task takes answers: a day, so a learner whose connection dropped can still answer.
var exitTaskSeconds = 24 * 60 * 60

// ClassQuestion is one question as its teacher sees it. While a vote is open they see how many have answered, not
// what, so they can't steer it.
type ClassQuestion struct {
	ID       int64         `json:"id"`
	Kind     string        `json:"kind"`
	Question string        `json:"question"`
	Options  []string      `json:"options"`
	Correct  *int16        `json:"correct"`
	State    string        `json:"state"`     // draft, open or closed
	ClosesIn *int          `json:"closes_in"` // seconds left of an open one that closes by itself
	Answered int           `json:"answered"`
	Totals   []int         `json:"totals"` // each option's votes, once closed
	Answers  []ClassAnswer `json:"answers"`
}

// ClassAnswer is one learner's answer; only the teacher sees whose it is.
type ClassAnswer struct {
	Learner int64  `json:"learner"`
	Name    string `json:"name"`
	Choice  *int16 `json:"choice"`
	Answer  string `json:"answer"`
	Shared  bool   `json:"shared"`
}

// ClassQuestions is a session's questions and how many learners could answer them.
type ClassQuestions struct {
	Learners  int             `json:"learners"`
	Questions []ClassQuestion `json:"questions"`
}

type questionIn struct {
	Kind     string   `json:"kind"`
	Question string   `json:"question"`
	Options  []string `json:"options"`
	Correct  *int16   `json:"correct"`
}

type openIn struct {
	// Seconds until it closes by itself; none waits for the teacher.
	Seconds *int `json:"seconds"`
}

type shareIn struct {
	Learners []int64 `json:"learners"`
}

// questionRefusal is a change to a class question that can't be made as things stand.
type questionRefusal struct {
	status       int
	code, detail string
}

func (e questionRefusal) Error() string { return e.detail }

func conflict(code, detail string) error { return questionRefusal{http.StatusConflict, code, detail} }

// cleaned trims the question and says what is wrong with it, or nothing.
func (in questionIn) cleaned() (questionIn, string) {
	out := questionIn{Kind: in.Kind, Question: strings.TrimSpace(in.Question), Options: []string{}, Correct: in.Correct}
	if !slices.Contains([]string{questionVote, questionCompare, questionExit}, in.Kind) {
		return out, "Choose a vote, solutions to compare or an end task."
	}
	if n := utf8.RuneCountInString(out.Question); n == 0 || n > maxQuestionLength {
		return out, fmt.Sprintf("Write the question in up to %d characters.", maxQuestionLength)
	}
	if in.Kind != questionVote {
		if len(in.Options) > 0 || in.Correct != nil {
			return out, "Only a vote has options."
		}
		return out, ""
	}
	for _, o := range in.Options {
		o = strings.TrimSpace(o)
		if o == "" || utf8.RuneCountInString(o) > maxOptionLength {
			return out, fmt.Sprintf("Write each option in up to %d characters.", maxOptionLength)
		}
		if slices.Contains(out.Options, o) {
			return out, "Two options are the same."
		}
		out.Options = append(out.Options, o)
	}
	if len(out.Options) < minOptions || len(out.Options) > maxOptions {
		return out, fmt.Sprintf("A vote has %d to %d options.", minOptions, maxOptions)
	}
	if in.Correct != nil && (*in.Correct < 0 || int(*in.Correct) >= len(out.Options)) {
		return out, "Mark one of the options as right, or none."
	}
	return out, ""
}

// mountQuestions registers the teacher's side; learners answer from their lesson page (package learnerlesson).
func (h *Handler) mountQuestions(r chi.Router) {
	const questions = sessionsPrefix + "{id}/questions/"
	r.Get(questions, h.listQuestions)
	r.Post(questions, h.askQuestion)
	r.Delete(questions+"{question}/", h.changeQuestion(removeQuestion))
	r.Post(questions+"{question}/open/", h.changeQuestion(openQuestion))
	r.Post(questions+"{question}/close/", h.changeQuestion(closeQuestion))
	r.Put(questions+"{question}/shared/", h.changeQuestion(shareSolutions))
}

func (h *Handler) listQuestions(w http.ResponseWriter, r *http.Request) {
	if s, ok := h.questionSession(w, r); ok {
		h.writeQuestions(w, r, s, http.StatusOK)
	}
}

func (h *Handler) questionSession(w http.ResponseWriter, r *http.Request) (Session, bool) {
	v, ok := h.viewer(w, r)
	if !ok {
		return Session{}, false
	}
	return h.runSession(w, r, v, pathID(r))
}

func (h *Handler) writeQuestions(w http.ResponseWriter, r *http.Request, s Session, status int) {
	out, err := h.store.ClassQuestions(r.Context(), s)
	if err != nil {
		serverError(w, "read class questions", err)
		return
	}
	httpx.WriteJSON(w, status, out)
}

func (h *Handler) askQuestion(w http.ResponseWriter, r *http.Request) {
	var in questionIn
	if err := httpx.DecodeJSON(r, &in); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Write a question.")
		return
	}
	in, problem := in.cleaned()
	if problem != "" {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", problem)
		return
	}
	s, ok := h.questionSession(w, r)
	if !ok {
		return
	}
	v, ok := h.viewer(w, r)
	if !ok {
		return
	}
	if err := h.store.AskClass(r.Context(), s, v.UserID, in); err != nil {
		writeQuestionError(w, err)
		return
	}
	h.writeQuestions(w, r, s, http.StatusCreated)
}

// questionChange is one thing a teacher does to a question that is locked for them.
type questionChange func(ctx context.Context, tx pgx.Tx, r *http.Request, s Session, q lockedQuestion) error

// changeQuestion makes one change to a question and answers with the session's questions as they now are.
func (h *Handler) changeQuestion(change questionChange) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		s, ok := h.questionSession(w, r)
		if !ok {
			return
		}
		id, err := strconv.ParseInt(chi.URLParam(r, "question"), 10, 64)
		if err != nil {
			notFound(w)
			return
		}
		if err := h.store.ChangeClassQuestion(r.Context(), s, id, func(tx pgx.Tx, q lockedQuestion) error {
			return change(r.Context(), tx, r, s, q)
		}); err != nil {
			writeQuestionError(w, err)
			return
		}
		h.writeQuestions(w, r, s, http.StatusOK)
	}
}

func writeQuestionError(w http.ResponseWriter, err error) {
	var refusal questionRefusal
	switch {
	case errors.As(err, &refusal):
		httpx.WriteError(w, refusal.status, refusal.code, refusal.detail)
	case errors.Is(err, pgx.ErrNoRows):
		notFound(w)
	default:
		serverError(w, "change a class question", err)
	}
}

// lockedQuestion is a question held while its teacher changes it.
type lockedQuestion struct {
	id       int64
	kind     string
	opened   bool
	closed   bool
	answered int
}

// openQuestion puts a question to the class. It closes the vote or problem before it, so a class has one at a time;
// the end task stays open beside them.
func openQuestion(ctx context.Context, tx pgx.Tx, r *http.Request, s Session, q lockedQuestion) error {
	var in openIn
	if err := httpx.DecodeJSON(r, &in); err != nil || (in.Seconds != nil && (*in.Seconds < minOpenSeconds || *in.Seconds > maxOpenSeconds)) {
		return questionRefusal{http.StatusBadRequest, "invalid", fmt.Sprintf("Give the class %d seconds to %d minutes, or close it yourself.", minOpenSeconds, maxOpenSeconds/60)}
	}
	switch {
	case q.closed:
		return conflict("closed", "The class has already had this question. Write it again to ask it again.")
	case q.opened:
		return conflict("open", "The class already has this question.")
	case s.Status == "cancelled":
		return conflict("cancelled", "This class was cancelled.")
	case s.EndedAt != nil && q.kind != questionExit:
		return conflict("ended", "This class has ended. Only an end task can still be given.")
	}
	seconds := in.Seconds
	if q.kind == questionExit {
		seconds = &exitTaskSeconds
	} else {
		if _, err := tx.Exec(ctx, `UPDATE live_class_questions SET closed_at = now()
			WHERE session_id = $1 AND kind <> 'exit' AND opened_at IS NOT NULL AND closed_at IS NULL`, s.ID); err != nil {
			return fmt.Errorf("close the question before: %w", err)
		}
	}
	if _, err := tx.Exec(ctx, `UPDATE live_class_questions SET opened_at = now(), closes_at = now() + make_interval(secs => $2::int) WHERE id = $1`, q.id, seconds); err != nil {
		return fmt.Errorf("open a class question: %w", err)
	}
	return nil
}

func closeQuestion(ctx context.Context, tx pgx.Tx, _ *http.Request, _ Session, q lockedQuestion) error {
	if !q.opened {
		return conflict("draft", "The class hasn't had this question yet.")
	}
	if _, err := tx.Exec(ctx, `UPDATE live_class_questions SET closed_at = now() WHERE id = $1 AND closed_at IS NULL`, q.id); err != nil {
		return fmt.Errorf("close a class question: %w", err)
	}
	return nil
}

// removeQuestion deletes a question no learner has answered.
func removeQuestion(ctx context.Context, tx pgx.Tx, _ *http.Request, _ Session, q lockedQuestion) error {
	if q.answered > 0 {
		return conflict("answered", "Learners have answered this question, so it stays with the class.")
	}
	if _, err := tx.Exec(ctx, `DELETE FROM live_class_questions WHERE id = $1`, q.id); err != nil {
		return fmt.Errorf("remove a class question: %w", err)
	}
	return nil
}

// shareSolutions sets which written solutions the class sees, without names, once the problem has closed.
func shareSolutions(ctx context.Context, tx pgx.Tx, r *http.Request, _ Session, q lockedQuestion) error {
	var in shareIn
	switch err := httpx.DecodeJSON(r, &in); {
	case err != nil:
		return questionRefusal{http.StatusBadRequest, "invalid", "Choose the solutions to show."}
	case q.kind != questionCompare:
		return questionRefusal{http.StatusBadRequest, "invalid", "Only solutions to compare are shown to the class."}
	case !q.closed:
		return conflict("open", "Close the question first, so every learner answers for themselves.")
	case len(in.Learners) > maxShared:
		return questionRefusal{http.StatusBadRequest, "invalid", fmt.Sprintf("Show up to %d solutions, so the class can compare them.", maxShared)}
	}
	if in.Learners == nil {
		in.Learners = []int64{}
	}
	if _, err := tx.Exec(ctx, `UPDATE live_class_answers SET shared = user_id = ANY($2) WHERE question_id = $1`, q.id, in.Learners); err != nil {
		return fmt.Errorf("show solutions: %w", err)
	}
	return nil
}

// AskClass writes a question for the class; its learners see it once it is opened.
func (s *PostgresStore) AskClass(ctx context.Context, sess Session, writer int64, in questionIn) error {
	tag, err := s.pool.Exec(ctx, `INSERT INTO live_class_questions (session_id, kind, question, options, correct, written_by)
		SELECT $1::bigint, $2, $3, $4, $5, $6
		WHERE (SELECT count(*) FROM live_class_questions WHERE session_id = $1) < $7`,
		sess.ID, in.Kind, in.Question, in.Options, in.Correct, writer, maxQuestions)
	if err != nil {
		return fmt.Errorf("write a class question: %w", err)
	}
	if tag.RowsAffected() == 0 {
		return conflict("full", fmt.Sprintf("A class has up to %d questions.", maxQuestions))
	}
	return nil
}

// ChangeClassQuestion holds the session's questions while one of them changes, so two can't open at once.
func (s *PostgresStore) ChangeClassQuestion(ctx context.Context, sess Session, id int64, change func(pgx.Tx, lockedQuestion) error) error {
	return pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		if _, err := tx.Exec(ctx, `SELECT id FROM live_class_questions WHERE session_id = $1 ORDER BY id FOR UPDATE`, sess.ID); err != nil {
			return fmt.Errorf("hold the class's questions: %w", err)
		}
		q := lockedQuestion{id: id}
		if err := tx.QueryRow(ctx, `SELECT q.kind, q.opened_at IS NOT NULL, live_class_question_closed(q.closes_at, q.closed_at),
			(SELECT count(*) FROM live_class_answers a WHERE a.question_id = q.id)
			FROM live_class_questions q WHERE q.id = $1 AND q.session_id = $2`, id, sess.ID).Scan(&q.kind, &q.opened, &q.closed, &q.answered); err != nil {
			return fmt.Errorf("find a class question: %w", err)
		}
		return change(tx, q)
	})
}

// ClassQuestions reads a session's questions as its teacher sees them.
func (s *PostgresStore) ClassQuestions(ctx context.Context, sess Session) (ClassQuestions, error) {
	out := ClassQuestions{Questions: []ClassQuestion{}}
	if err := s.pool.QueryRow(ctx, `SELECT count(*) FROM classes_classenrollment WHERE enrolled_class_id = $1 AND status = 'active'`,
		sess.class).Scan(&out.Learners); err != nil {
		return out, fmt.Errorf("count the class: %w", err)
	}
	rows, err := s.pool.Query(ctx, `SELECT id, kind, question, options, correct, live_class_question_seconds(closes_at, closed_at),
		CASE WHEN opened_at IS NULL THEN 'draft' WHEN live_class_question_closed(closes_at, closed_at) THEN 'closed' ELSE 'open' END
		FROM live_class_questions WHERE session_id = $1 ORDER BY id`, sess.ID)
	if err != nil {
		return out, fmt.Errorf("read class questions: %w", err)
	}
	if out.Questions, err = pgx.CollectRows(rows, func(row pgx.CollectableRow) (ClassQuestion, error) {
		q := ClassQuestion{Totals: []int{}, Answers: []ClassAnswer{}}
		return q, row.Scan(&q.ID, &q.Kind, &q.Question, &q.Options, &q.Correct, &q.ClosesIn, &q.State)
	}); err != nil {
		return out, fmt.Errorf("read class questions: %w", err)
	}
	answers, err := s.classAnswers(ctx, sess.ID)
	if err != nil {
		return out, err
	}
	for i := range out.Questions {
		out.Questions[i] = withAnswers(out.Questions[i], answers[out.Questions[i].ID])
	}
	return out, nil
}

// withAnswers adds what the teacher may see of a question's answers now.
func withAnswers(q ClassQuestion, answers []ClassAnswer) ClassQuestion {
	q.Answered = len(answers)
	if q.Kind == questionVote && q.State != "closed" {
		return q
	}
	q.Answers = append(q.Answers, answers...)
	if q.Kind != questionVote {
		return q
	}
	q.Totals = make([]int, len(q.Options))
	for _, a := range answers {
		if a.Choice != nil && int(*a.Choice) < len(q.Totals) {
			q.Totals[*a.Choice]++
		}
	}
	return q
}

func (s *PostgresStore) classAnswers(ctx context.Context, session int64) (map[int64][]ClassAnswer, error) {
	rows, err := s.pool.Query(ctx, `SELECT a.question_id, a.user_id, u.full_name, a.choice, a.answer, a.shared
		FROM live_class_answers a JOIN live_class_questions q ON q.id = a.question_id JOIN accounts_user u ON u.id = a.user_id
		WHERE q.session_id = $1 ORDER BY u.full_name, u.id`, session)
	if err != nil {
		return nil, fmt.Errorf("read class answers: %w", err)
	}
	defer rows.Close()
	out := map[int64][]ClassAnswer{}
	for rows.Next() {
		var question int64
		var a ClassAnswer
		if err := rows.Scan(&question, &a.Learner, &a.Name, &a.Choice, &a.Answer, &a.Shared); err != nil {
			return nil, fmt.Errorf("scan a class answer: %w", err)
		}
		out[question] = append(out[question], a)
	}
	return out, rows.Err()
}
