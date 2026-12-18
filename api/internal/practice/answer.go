package practice

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"strconv"

	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

// A question's solution (its answer, worked steps, scheme and the teacher's walkthrough) is the server's to keep
// until the learner has answered the question: POST .../answers/ marks one answer, keeps it with the learner's
// sitting and returns the solution. An answer is final, as it is in the exam. Submitting the paper opens them all.

// answerIn is POST /api/v1/learner/practice-papers/{id}/answers/: the question and the option chosen.
type answerIn struct {
	N      int  `json:"n"`
	Option *int `json:"option"`
}

// Answered is the marked answer with the question's solution. Option is the learner's first answer to the question.
type Answered struct {
	N        int      `json:"n"`
	Option   int      `json:"option"`
	Correct  bool     `json:"correct"`
	Solution Solution `json:"solution"`
}

// Unlocked is one question's solution, as a kept attempt returns them.
type Unlocked struct {
	N        int      `json:"n"`
	Solution Solution `json:"solution"`
}

// Kept is POST .../attempts/: the attempt with the solutions it opens, every question's once the paper is submitted.
type Kept struct {
	Attempt
	Solutions []Unlocked `json:"solutions"`
}

// answeredIn is the set of questions a sheet of answers ("2": 1) has answered.
func answeredIn(answers map[string]int) map[int]bool {
	out := make(map[int]bool, len(answers))
	for key := range answers {
		if n, err := strconv.Atoi(key); err == nil {
			out[n] = true
		}
	}
	return out
}

// unlock sends the solutions of the questions answered.
func (p *Paper) unlock(answered map[int]bool) {
	for i := range p.Questions {
		if answered[p.Questions[i].N] {
			s := p.Questions[i].key
			p.Questions[i].Solution = &s
		}
	}
}

// unlocked lists the solutions of the questions answered, or every question's when all is true.
func (p Paper) unlocked(answered map[int]bool, all bool) []Unlocked {
	out := []Unlocked{}
	for _, q := range p.Questions {
		if all || answered[q.N] {
			out = append(out, Unlocked{N: q.N, Solution: q.key})
		}
	}
	return out
}

func (h *Handler) answer(w http.ResponseWriter, r *http.Request) {
	paper, ok := h.offered(w, r)
	if !ok {
		return
	}
	var in answerIn
	if err := httpx.DecodeJSON(r, &in); err != nil || in.Option == nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Send the question's number and the option chosen.")
		return
	}
	q, found := questionNumbered(paper, in.N)
	switch {
	case !found:
		httpx.WriteError(w, http.StatusBadRequest, "invalid", fmt.Sprintf("Question %d is not on this paper.", in.N))
		return
	case *in.Option < 0 || *in.Option >= len(q.Options):
		httpx.WriteError(w, http.StatusBadRequest, "invalid", fmt.Sprintf("Question %d has no option %d.", in.N, *in.Option))
		return
	}
	if err := h.walkthroughs(r.Context(), &paper); err != nil {
		serverError(w, err)
		return
	}
	q, _ = questionNumbered(paper, in.N)
	option, err := h.keepAnswer(r.Context(), identity.UserFrom(r.Context()).ID, paper, in.N, *in.Option)
	switch {
	case errors.Is(err, errTooMany):
		httpx.WriteError(w, http.StatusTooManyRequests, "throttled", "Too many attempts. Try again shortly.")
	case err != nil:
		serverError(w, err)
	default:
		httpx.WriteJSON(w, http.StatusOK, Answered{N: in.N, Option: option, Correct: option == q.key.Answer, Solution: q.key})
	}
}

func questionNumbered(p Paper, n int) (Question, bool) {
	for _, q := range p.Questions {
		if q.N == n {
			return q, true
		}
	}
	return Question{}, false
}

// keepAnswer keeps the answer with the learner's unfinished attempt at the paper, starting one if there is none,
// and returns the option kept: the first answer where the question was already answered.
func (h *Handler) keepAnswer(ctx context.Context, user int64, paper Paper, n, option int) (int, error) {
	kept := option
	err := pgx.BeginFunc(ctx, h.pool, func(tx pgx.Tx) error {
		id, answers, err := unfinished(ctx, tx, user, paper.ID)
		if errors.Is(err, pgx.ErrNoRows) {
			id, answers, err = startSitting(ctx, tx, user, paper)
		}
		if err != nil {
			return err
		}
		key := strconv.Itoa(n)
		if first, done := answers[key]; done {
			kept = first
			return nil
		}
		answers[key] = option
		answered, correct, err := mark(paper, answers)
		if err != nil {
			return err
		}
		encoded, err := json.Marshal(answers)
		if err != nil {
			return fmt.Errorf("encode the answers: %w", err)
		}
		_, err = tx.Exec(ctx, `UPDATE practice_attempts SET answers = $2, answered = $3, correct = $4, current = $5
			WHERE id = $1`, id, encoded, answered, correct, n)
		if err != nil {
			return fmt.Errorf("keep the answer to question %d: %w", n, err)
		}
		return nil
	})
	return kept, err
}

// unfinished is the learner's unfinished attempt at the paper, locked for the answer to be added.
func unfinished(ctx context.Context, tx pgx.Tx, user, paper int64) (int64, map[string]int, error) {
	var id int64
	var raw []byte
	err := tx.QueryRow(ctx, `SELECT id, answers FROM practice_attempts WHERE user_id = $1 AND paper_id = $2 AND NOT completed FOR UPDATE`,
		user, paper).Scan(&id, &raw)
	if err != nil {
		return 0, nil, err
	}
	answers := map[string]int{}
	if err := json.Unmarshal(raw, &answers); err != nil {
		return 0, nil, fmt.Errorf("the sitting's answers are not valid: %w", err)
	}
	return id, answers, nil
}

// startSitting starts an unfinished attempt at the paper with nothing answered, within the hourly limit on attempts.
// Where another request started one first, that one is used.
func startSitting(ctx context.Context, tx pgx.Tx, user int64, paper Paper) (int64, map[string]int, error) {
	recent, err := dbgen.New(tx).RecentPracticeAttemptCount(ctx, user)
	if err != nil {
		return 0, nil, fmt.Errorf("count recent attempts: %w", err)
	}
	if recent >= attemptsPerHour {
		return 0, nil, errTooMany
	}
	if _, err := tx.Exec(ctx, `INSERT INTO practice_attempts (user_id, paper_id, answers, answered, correct, total, completed, seconds_left)
		VALUES ($1, $2, '{}', 0, 0, $3, false, $4) ON CONFLICT (user_id, paper_id) WHERE NOT completed DO NOTHING`,
		user, paper.ID, len(paper.Questions), paper.Minutes*60); err != nil {
		return 0, nil, fmt.Errorf("start a sitting at practice paper %d: %w", paper.ID, err)
	}
	return unfinished(ctx, tx, user, paper.ID)
}
