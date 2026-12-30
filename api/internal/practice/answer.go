package practice

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"maps"
	"net/http"
	"slices"
	"strconv"

	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
	"github.com/O-Mario88/maple-online-School/api/internal/studyrecs"
)

// A question's solution (its answer, worked steps, scheme and the teacher's walkthrough) is the server's to keep
// until the learner has answered the question: POST .../answers/ marks one answer, keeps it with the learner's
// sitting and returns the solution. An answer is final, as it is in the exam. Submitting the paper opens them all.

// answerIn is POST /api/v1/learner/practice-papers/{id}/answers/: the question and the option chosen.
type answerIn struct {
	N      int  `json:"n"`
	Option *int `json:"option"`
	// Mode is what the learner's page is sitting: "mock" is never kept as practice, nor "practice" in a mock.
	Mode string `json:"mode"`
}

// Answered is the marked answer with the question's solution. Option is the learner's first answer to the question.
type Answered struct {
	N      int `json:"n"`
	Option int `json:"option"`
	// Correct and Solution are null in a timed mock, which keeps them until the paper is submitted.
	Correct  *bool     `json:"correct"`
	Solution *Solution `json:"solution"`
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
	// Answers is the sheet kept, by question number: what a submitted paper was marked on. A mock's answers sent after
	// its time ran out are not on it.
	Answers map[string]int `json:"answers"`
	// SolutionsOpenOn is the day the solutions open, where a teacher set the paper to be timed and it is not yet due.
	SolutionsOpenOn *string `json:"solutions_open_on"`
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
	case !validMode(in.Mode):
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Sit the paper as practice or as a mock.")
		return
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
	option, mock, err := h.keepAnswer(r.Context(), identity.UserFrom(r.Context()).ID, paper, in)
	switch {
	case wrongSitting(w, err):
	case errors.Is(err, errTimeUp):
		httpx.WriteError(w, http.StatusConflict, "time_up", "Time is up. Your answers so far have been handed in.")
	case errors.Is(err, errTooMany):
		httpx.WriteError(w, http.StatusTooManyRequests, "throttled", "Too many attempts. Try again shortly.")
	case err != nil:
		serverError(w, err)
	case mock:
		httpx.WriteJSON(w, http.StatusOK, Answered{N: in.N, Option: option})
	default:
		correct := option == q.key.Answer
		httpx.WriteJSON(w, http.StatusOK, Answered{N: in.N, Option: option, Correct: &correct, Solution: &q.key})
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

// mayPractise is errTimedOnly while a teacher's timed sitting of the paper comes first.
func mayPractise(ctx context.Context, db dbgen.DBTX, user, paper int64) error {
	rule, err := studyrecs.PaperRuleFor(ctx, db, user, paper)
	if err == nil && rule != nil {
		return errTimedOnly
	}
	return err
}

// keepAnswer keeps the answer with the learner's unfinished attempt at the paper, starting one if there is none,
// and returns the option kept: the first answer where the question was already answered. In a timed mock the answer
// stays the learner's to change, and mock says so.
func (h *Handler) keepAnswer(ctx context.Context, user int64, paper Paper, in answerIn) (kept int, mock bool, err error) {
	n, option := in.N, *in.Option
	kept = option
	var over bool
	err = pgx.BeginFunc(ctx, h.pool, func(tx pgx.Tx) error {
		s, err := unfinished(ctx, tx, user, paper.ID)
		if errors.Is(err, pgx.ErrNoRows) {
			if in.Mode == modeMock {
				return errNoMock
			}
			if err := mayPractise(ctx, tx, user, paper.ID); err != nil {
				return err
			}
			s, err = startSitting(ctx, tx, user, paper, modePractice)
		}
		if err != nil {
			return err
		}
		if in.Mode != "" && in.Mode != s.mode {
			return otherSitting(s.mode)
		}
		if mock = s.mode == modeMock; mock && s.over {
			over = true
			_, err := finishMock(ctx, tx, user, paper, s.id, s.answers)
			return err
		} else if mock {
			return h.answerMock(ctx, tx, paper, s, n, option)
		}
		if err := mayPractise(ctx, tx, user, paper.ID); err != nil {
			return err
		}
		answers := s.answers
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
			WHERE id = $1`, s.id, encoded, answered, correct, n)
		if err != nil {
			return fmt.Errorf("keep the answer to question %d: %w", n, err)
		}
		return studyrecs.PaperSat(ctx, tx, user, paper.ID, slices.Collect(maps.Keys(answers)), false, false)
	})
	if err == nil && over {
		err = errTimeUp
	}
	return kept, mock, err
}

// startSitting starts an unfinished attempt at the paper with nothing answered, within the hourly limit on attempts.
// Where another request started one first, that one is used.
func startSitting(ctx context.Context, tx pgx.Tx, user int64, paper Paper, mode string) (sitting, error) {
	recent, err := dbgen.New(tx).RecentPracticeAttemptCount(ctx, user)
	if err != nil {
		return sitting{}, fmt.Errorf("count recent attempts: %w", err)
	}
	if recent >= attemptsPerHour {
		return sitting{}, errTooMany
	}
	if _, err := tx.Exec(ctx, `INSERT INTO practice_attempts (user_id, paper_id, answers, answered, correct, total, completed, seconds_left, mode, ends_at)
		VALUES ($1, $2, '{}', 0, 0, $3, false, $4::int, $5::text, CASE WHEN $5::text = 'mock' THEN now() + make_interval(secs => $4::int) END) ON CONFLICT (user_id, paper_id) WHERE NOT completed AND NOT set_aside DO NOTHING`,
		user, paper.ID, len(paper.Questions), paper.Minutes*60, mode); err != nil {
		return sitting{}, fmt.Errorf("start a sitting at practice paper %d: %w", paper.ID, err)
	}
	return unfinished(ctx, tx, user, paper.ID)
}
