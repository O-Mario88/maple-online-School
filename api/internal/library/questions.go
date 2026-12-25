package library

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
)

// Questions a class's teacher asks about pages of a book Maple holds, met when the reader reaches the last of those
// pages. They belong to one edition, the file they were written on: a new file may have moved its pages, so learners
// aren't asked again until the teacher has checked each question against it.

const (
	questionsPrefix = prefix + "questions/"
	// maxBookQuestions is the most one class is asked in one book: a few for each chapter.
	maxBookQuestions  = 40
	maxQuestionChars  = 300
	maxPassageChars   = 300
	maxQuestionNote   = 1000
	maxQuestionAnswer = 1000
)

// Refusals of a set of questions, or of an answer.
var (
	ErrNewerEdition     = errors.New("library: the book has a newer file")
	ErrQuestionAnswered = errors.New("library: learners have answered this question")
	ErrAlreadyAnswered  = errors.New("library: this question is already answered")
)

// BookQuestions is what one class is asked in a book, as its teacher works on it.
type BookQuestions struct {
	Edition   string         `json:"edition"`
	Questions []BookQuestion `json:"questions"`
}

type BookQuestion struct {
	ID       int64  `json:"id"`
	FromPage int32  `json:"from_page"`
	ToPage   int32  `json:"to_page"`
	Quote    string `json:"quote"`
	Question string `json:"question"`
	Note     string `json:"note"`
	// ToCheck means the book's file has changed since, so learners aren't asked it until its pages are checked.
	ToCheck bool `json:"to_check"`
	// Left is how many learners went on without answering.
	Left    int              `json:"left"`
	Answers []QuestionAnswer `json:"answers"`
}

type QuestionAnswer struct {
	Learner    int64     `json:"learner"`
	Name       string    `json:"name"`
	Answer     string    `json:"answer"`
	AnsweredAt time.Time `json:"answered_at"`
}

// ReaderQuestion is a question as the reader meets it. The teacher's note comes only with their answer.
type ReaderQuestion struct {
	ID         int64   `json:"id"`
	ClassTitle string  `json:"class_title"`
	FromPage   int32   `json:"from_page"`
	ToPage     int32   `json:"to_page"`
	Quote      string  `json:"quote"`
	Question   string  `json:"question"`
	Answer     string  `json:"answer"`
	Skipped    bool    `json:"skipped"`
	Note       *string `json:"note,omitempty"`
}

// BookQuestionsInput is the PUT body: every question the class should have, on the file the teacher saw.
type BookQuestionsInput struct {
	Edition   string              `json:"edition"`
	Questions []BookQuestionInput `json:"questions"`
}

type BookQuestionInput struct {
	// None writes a new question.
	ID       *int64 `json:"id"`
	FromPage int32  `json:"from_page"`
	ToPage   int32  `json:"to_page"`
	Quote    string `json:"quote"`
	Question string `json:"question"`
	Note     string `json:"note"`
	// Checked says the teacher has looked at the question's pages in this edition.
	Checked bool `json:"checked"`
}

// cleaned is the questions with their words trimmed, or a message for a 400.
func (in BookQuestionsInput) cleaned() ([]BookQuestionInput, string) {
	if len(in.Questions) > maxBookQuestions {
		return nil, fmt.Sprintf("Ask a class at most %d questions in one book.", maxBookQuestions)
	}
	out := make([]BookQuestionInput, 0, len(in.Questions))
	ids := map[int64]bool{}
	for _, q := range in.Questions {
		q.Quote, q.Question, q.Note = strings.TrimSpace(q.Quote), strings.TrimSpace(q.Question), strings.TrimSpace(q.Note)
		switch {
		case q.Question == "":
			return nil, "Write each question."
		case utf8.RuneCountInString(q.Question) > maxQuestionChars:
			return nil, fmt.Sprintf("Keep each question under %d characters.", maxQuestionChars)
		case utf8.RuneCountInString(q.Quote) > maxPassageChars:
			return nil, fmt.Sprintf("Keep the words from the page under %d characters.", maxPassageChars)
		case utf8.RuneCountInString(q.Note) > maxQuestionNote:
			return nil, fmt.Sprintf("Keep each note under %d characters.", maxQuestionNote)
		case !validPage(int64(q.FromPage)) || !validPage(int64(q.ToPage)) || q.ToPage < q.FromPage:
			return nil, "Give the pages each question is about, first to last."
		case q.ID != nil && ids[*q.ID]:
			return nil, "The same question is there twice."
		}
		if q.ID != nil {
			ids[*q.ID] = true
		}
		out = append(out, q)
	}
	return out, ""
}

func (h *Handler) mountQuestions(r chi.Router) {
	r.Get(itemsPrefix+"{id}/questions/", h.readerQuestions)
	r.Get(itemsPrefix+"{id}/questions/{class}/", h.classQuestions)
	r.Put(itemsPrefix+"{id}/questions/{class}/", h.setClassQuestions)
	r.Put(questionsPrefix+"{question}/answer/", h.answerQuestion)
}

// ---- the teacher's side -------------------------------------------------------------

// questionedBook is the class and the book in the path, when the viewer runs the class and it may open the book.
func (h *Handler) questionedBook(w http.ResponseWriter, r *http.Request) (Viewer, pgtype.UUID, int64, bool) {
	none := pgtype.UUID{}
	v, ok := h.viewer(w, r)
	if !ok {
		return Viewer{}, none, 0, false
	}
	class, err := strconv.ParseInt(chi.URLParam(r, "class"), 10, 64)
	if err != nil {
		notFound(w)
		return Viewer{}, none, 0, false
	}
	item, ok := h.visible(w, r, v, chi.URLParam(r, "id"))
	if !ok {
		return Viewer{}, none, 0, false
	}
	school, ok := h.classToRun(w, r, v, class)
	if !ok {
		return Viewer{}, none, 0, false
	}
	if item.ContentType == teachersGuide || !shareableWith(item, school, v) {
		badRequest(w, "The class can't open this book, so it can't be asked about it.")
		return Viewer{}, none, 0, false
	}
	itemID, _ := parseID(item.ID)
	return v, itemID, class, true
}

func (h *Handler) classQuestions(w http.ResponseWriter, r *http.Request) {
	if _, item, class, ok := h.questionedBook(w, r); ok {
		h.writeClassQuestions(w, r, item, class)
	}
}

func (h *Handler) writeClassQuestions(w http.ResponseWriter, r *http.Request, item pgtype.UUID, class int64) {
	out, err := h.store.ClassQuestions(r.Context(), item, class)
	switch {
	case errors.Is(err, ErrNoFile):
		noFile(w)
	case err != nil:
		serverError(w, "read book questions", err)
	default:
		httpx.WriteJSON(w, http.StatusOK, out)
	}
}

func noFile(w http.ResponseWriter) {
	httpx.WriteError(w, http.StatusConflict, "no_file", "Maple doesn't hold this book's pages, so a question has nothing to point at.")
}

func (h *Handler) setClassQuestions(w http.ResponseWriter, r *http.Request) {
	v, item, class, ok := h.questionedBook(w, r)
	if !ok {
		return
	}
	var in BookQuestionsInput
	if err := httpx.DecodeJSON(r, &in); err != nil {
		badRequest(w, "The request body must be JSON.")
		return
	}
	questions, msg := in.cleaned()
	if msg != "" {
		badRequest(w, msg)
		return
	}
	switch err := h.store.SetClassQuestions(r.Context(), item, class, v.UserID, in.Edition, questions); {
	case err == nil:
		h.writeClassQuestions(w, r, item, class)
	case errors.Is(err, ErrNoFile):
		noFile(w)
	case errors.Is(err, ErrNewerEdition):
		httpx.WriteError(w, http.StatusConflict, "newer_edition", "This book has a newer file. Open it again to check your questions against its pages.")
	case errors.Is(err, ErrQuestionAnswered):
		httpx.WriteError(w, http.StatusConflict, "answered", "Learners have answered that question, so its words stay. Take it off and write a new one.")
	case errors.Is(err, ErrNotFound):
		badRequest(w, "One of those questions isn't in this book any more. Open the book again.")
	default:
		serverError(w, "set book questions", err)
	}
}

// ---- the reader's side --------------------------------------------------------------

func (h *Handler) readerQuestions(w http.ResponseWriter, r *http.Request) {
	v, item, ok := h.book(w, r)
	if !ok {
		return
	}
	questions, err := h.store.ReaderQuestions(r.Context(), item, v.UserID)
	if err != nil {
		serverError(w, "read a reader's questions", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"questions": questions})
}

func (h *Handler) answerQuestion(w http.ResponseWriter, r *http.Request) {
	question, err := strconv.ParseInt(chi.URLParam(r, "question"), 10, 64)
	if err != nil {
		notFound(w)
		return
	}
	var in struct {
		Answer string `json:"answer"`
		Skip   bool   `json:"skip"`
	}
	if err := httpx.DecodeJSON(r, &in); err != nil {
		badRequest(w, "The request body must be JSON.")
		return
	}
	answer := strings.TrimSpace(in.Answer)
	if in.Skip == (answer != "") || utf8.RuneCountInString(answer) > maxQuestionAnswer {
		badRequest(w, fmt.Sprintf("Write an answer of up to %d characters, or leave the question.", maxQuestionAnswer))
		return
	}
	// The book must still be one they may open, so an old link gives nothing away.
	user := identity.UserFrom(r.Context()).ID
	item, err := h.store.AskedOf(r.Context(), question, user)
	if errors.Is(err, ErrNotFound) {
		notFound(w)
		return
	}
	if err != nil {
		serverError(w, "find a reader's question", err)
		return
	}
	v, ok := h.viewer(w, r)
	if !ok {
		return
	}
	if _, ok := h.visible(w, r, v, item); !ok {
		return
	}
	switch out, err := h.store.AnswerQuestion(r.Context(), question, user, answer); {
	case errors.Is(err, ErrAlreadyAnswered):
		httpx.WriteError(w, http.StatusConflict, "answered", "You have already answered this question, and a first answer stands.")
	case errors.Is(err, ErrNotFound):
		notFound(w)
	case err != nil:
		serverError(w, "answer a book question", err)
	default:
		httpx.WriteJSON(w, http.StatusOK, out)
	}
}

// ---- the store ----------------------------------------------------------------------

// edition is the fingerprint of the file a book opens, held against a replacement while tx lasts.
func edition(ctx context.Context, tx pgx.Tx, item pgtype.UUID) (string, error) {
	var sha string
	err := tx.QueryRow(ctx, `SELECT sha256 FROM library_files WHERE item_id = $1 FOR SHARE`, item).Scan(&sha)
	if errors.Is(err, pgx.ErrNoRows) {
		return "", ErrNoFile
	}
	if err != nil {
		return "", fmt.Errorf("read the book's file: %w", err)
	}
	return sha, nil
}

// ClassQuestions is what the class is asked in the book, in the order of its pages, with what learners answered.
func (s *PostgresStore) ClassQuestions(ctx context.Context, item pgtype.UUID, class int64) (BookQuestions, error) {
	out := BookQuestions{Questions: []BookQuestion{}}
	err := pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		var err error
		if out.Edition, err = edition(ctx, tx, item); err != nil {
			return err
		}
		if out.Questions, err = questionsOf(ctx, tx, item, class, out.Edition); err != nil {
			return err
		}
		return withAnswers(ctx, tx, out.Questions)
	})
	return out, err
}

func questionsOf(ctx context.Context, tx pgx.Tx, item pgtype.UUID, class int64, now string) ([]BookQuestion, error) {
	rows, err := tx.Query(ctx, `
		SELECT q.id, q.from_page, q.to_page, q.quote, q.question, q.note, q.edition <> $3,
		       (SELECT count(*) FROM library_question_answers a WHERE a.question_id = q.id AND a.skipped)
		FROM library_questions q WHERE q.item_id = $1 AND q.class_id = $2 AND q.retired_at IS NULL
		ORDER BY q.to_page, q.from_page, q.id`, item, class, now)
	if err != nil {
		return nil, fmt.Errorf("read the book's questions: %w", err)
	}
	questions, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (BookQuestion, error) {
		q := BookQuestion{Answers: []QuestionAnswer{}}
		err := row.Scan(&q.ID, &q.FromPage, &q.ToPage, &q.Quote, &q.Question, &q.Note, &q.ToCheck, &q.Left)
		return q, err
	})
	if err != nil {
		return nil, fmt.Errorf("read the book's questions: %w", err)
	}
	return questions, nil
}

// withAnswers gives each question the answers learners wrote, by name.
func withAnswers(ctx context.Context, tx pgx.Tx, questions []BookQuestion) error {
	at := make(map[int64]int, len(questions))
	ids := make([]int64, 0, len(questions))
	for i, q := range questions {
		at[q.ID] = i
		ids = append(ids, q.ID)
	}
	rows, err := tx.Query(ctx, `
		SELECT a.question_id, u.id, u.full_name, a.answer, a.answered_at
		FROM library_question_answers a JOIN accounts_user u ON u.id = a.user_id
		WHERE a.question_id = ANY($1) AND NOT a.skipped ORDER BY u.full_name, u.id`, ids)
	if err != nil {
		return fmt.Errorf("read the answers: %w", err)
	}
	var question int64
	var a QuestionAnswer
	if _, err := pgx.ForEachRow(rows, []any{&question, &a.Learner, &a.Name, &a.Answer, &a.AnsweredAt}, func() error {
		q := &questions[at[question]]
		q.Answers = append(q.Answers, a)
		return nil
	}); err != nil {
		return fmt.Errorf("read the answers: %w", err)
	}
	return nil
}

// SetClassQuestions makes these the class's questions in the book. One that learners have answered keeps its words,
// since their answers are to those; its pages and its note may still be put right, and taking it off keeps the answers.
func (s *PostgresStore) SetClassQuestions(ctx context.Context, item pgtype.UUID, class, writer int64, saw string, questions []BookQuestionInput) error {
	return pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		now, err := edition(ctx, tx, item)
		if err != nil {
			return err
		}
		if now != saw {
			return ErrNewerEdition
		}
		// Two tabs saving at once would each take the other's new question off.
		if _, err := tx.Exec(ctx, `SELECT 1 FROM classes_class WHERE id = $1 FOR UPDATE`, class); err != nil {
			return fmt.Errorf("hold the class: %w", err)
		}
		kept := []int64{}
		for _, q := range questions {
			id, err := keepQuestion(ctx, tx, item, class, writer, now, q)
			if err != nil {
				return err
			}
			kept = append(kept, id)
		}
		return takeOffQuestions(ctx, tx, item, class, kept)
	})
}

func keepQuestion(ctx context.Context, tx pgx.Tx, item pgtype.UUID, class, writer int64, now string, q BookQuestionInput) (int64, error) {
	if q.ID == nil {
		var id int64
		if err := tx.QueryRow(ctx, `INSERT INTO library_questions (item_id, class_id, edition, from_page, to_page, quote, question, note, written_by)
			VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING id`,
			item, class, now, q.FromPage, q.ToPage, q.Quote, q.Question, q.Note, writer).Scan(&id); err != nil {
			return 0, fmt.Errorf("write a book question: %w", err)
		}
		return id, nil
	}
	var same, answered bool
	err := tx.QueryRow(ctx, `
		SELECT question = $4, EXISTS (SELECT 1 FROM library_question_answers a WHERE a.question_id = q.id AND NOT a.skipped)
		FROM library_questions q WHERE q.id = $1 AND q.item_id = $2 AND q.class_id = $3 AND q.retired_at IS NULL FOR UPDATE`,
		*q.ID, item, class, q.Question).Scan(&same, &answered)
	if errors.Is(err, pgx.ErrNoRows) {
		return 0, ErrNotFound
	}
	if err != nil {
		return 0, fmt.Errorf("find a book question: %w", err)
	}
	if answered && !same {
		return 0, ErrQuestionAnswered
	}
	// A question from the earlier file moves to this one only when the teacher says they checked it.
	if _, err := tx.Exec(ctx, `UPDATE library_questions SET from_page = $2, to_page = $3, quote = $4, question = $5, note = $6,
		edition = CASE WHEN $7 THEN $8 ELSE edition END WHERE id = $1`,
		*q.ID, q.FromPage, q.ToPage, q.Quote, q.Question, q.Note, q.Checked, now); err != nil {
		return 0, fmt.Errorf("change a book question: %w", err)
	}
	return *q.ID, nil
}

// takeOffQuestions takes off the class's other questions: one nobody met goes, and one learners met is put aside.
func takeOffQuestions(ctx context.Context, tx pgx.Tx, item pgtype.UUID, class int64, kept []int64) error {
	if _, err := tx.Exec(ctx, `UPDATE library_questions q SET retired_at = now()
		WHERE q.item_id = $1 AND q.class_id = $2 AND q.retired_at IS NULL AND NOT q.id = ANY($3)
		  AND EXISTS (SELECT 1 FROM library_question_answers a WHERE a.question_id = q.id)`, item, class, kept); err != nil {
		return fmt.Errorf("put answered questions aside: %w", err)
	}
	if _, err := tx.Exec(ctx, `DELETE FROM library_questions
		WHERE item_id = $1 AND class_id = $2 AND retired_at IS NULL AND NOT id = ANY($3)`, item, class, kept); err != nil {
		return fmt.Errorf("take questions off: %w", err)
	}
	return nil
}

// askedSQL is the questions a reader ($1) is asked now: of a class they are in, on the file the book opens today.
const askedSQL = `
	FROM library_questions q
	JOIN library_files f ON f.item_id = q.item_id AND f.sha256 = q.edition
	JOIN classes_class c ON c.id = q.class_id
	JOIN classes_classenrollment e ON e.enrolled_class_id = c.id AND e.student_id = $1 AND e.status = 'active'
	LEFT JOIN library_question_answers a ON a.question_id = q.id AND a.user_id = $1
	WHERE q.retired_at IS NULL`

const readerColumns = `SELECT q.id, c.title, q.from_page, q.to_page, q.quote, q.question, COALESCE(a.answer, ''),
	COALESCE(a.skipped, false), CASE WHEN a.answer <> '' THEN q.note END`

// ReaderQuestions is what the reader's classes ask them in the book, in the order of its pages.
func (s *PostgresStore) ReaderQuestions(ctx context.Context, item pgtype.UUID, user int64) ([]ReaderQuestion, error) {
	rows, err := s.pool.Query(ctx, readerColumns+askedSQL+` AND q.item_id = $2 ORDER BY q.to_page, q.from_page, q.id`, user, item)
	if err != nil {
		return nil, fmt.Errorf("read a reader's questions: %w", err)
	}
	questions, err := pgx.CollectRows(rows, pgx.RowToStructByPos[ReaderQuestion])
	if err != nil {
		return nil, fmt.Errorf("read a reader's questions: %w", err)
	}
	return questions, nil
}

// AskedOf is the book a question is about, when the reader is asked it now.
func (s *PostgresStore) AskedOf(ctx context.Context, question, user int64) (string, error) {
	var item pgtype.UUID
	err := s.pool.QueryRow(ctx, `SELECT q.item_id`+askedSQL+` AND q.id = $2`, user, question).Scan(&item)
	if errors.Is(err, pgx.ErrNoRows) {
		return "", ErrNotFound
	}
	if err != nil {
		return "", fmt.Errorf("find a reader's question: %w", err)
	}
	return uuidString(item), nil
}

// AnswerQuestion keeps a reader's answer, or that they left the question when it is empty. A first answer stands.
func (s *PostgresStore) AnswerQuestion(ctx context.Context, question, user int64, answer string) (ReaderQuestion, error) {
	var out ReaderQuestion
	err := pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		// Held so its teacher doesn't take it off as not met while this answer is on its way.
		if _, err := tx.Exec(ctx, `SELECT 1 FROM library_questions WHERE id = $1 FOR SHARE`, question); err != nil {
			return fmt.Errorf("hold the question: %w", err)
		}
		kept, err := tx.Exec(ctx, `INSERT INTO library_question_answers (question_id, user_id, answer, skipped)
			SELECT q.id, $1::bigint, $3::text, $3::text = ''`+askedSQL+` AND q.id = $2
			ON CONFLICT (question_id, user_id) DO UPDATE SET answer = EXCLUDED.answer, skipped = EXCLUDED.skipped, answered_at = now()
			WHERE library_question_answers.skipped`, user, question, answer)
		if err != nil {
			return fmt.Errorf("keep an answer: %w", err)
		}
		rows, err := tx.Query(ctx, readerColumns+askedSQL+` AND q.id = $2`, user, question)
		if err != nil {
			return fmt.Errorf("read an answered question: %w", err)
		}
		out, err = pgx.CollectExactlyOneRow(rows, pgx.RowToStructByPos[ReaderQuestion])
		if errors.Is(err, pgx.ErrNoRows) {
			return ErrNotFound
		}
		if err != nil {
			return fmt.Errorf("read an answered question: %w", err)
		}
		if kept.RowsAffected() == 0 {
			return ErrAlreadyAnswered
		}
		return nil
	})
	return out, err
}
