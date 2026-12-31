package practice

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"

	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/masteryqueue"
	"github.com/O-Mario88/maple-online-School/api/internal/setpapers"
	"github.com/O-Mario88/maple-online-School/api/internal/studyrecs"
)

// A timed mock (migration 00395, docs/learning-framework.md): the paper sat under its own minutes. The clock is the
// server's, so leaving and coming back gives no time back. Answers may be changed, as on paper, and neither marks nor
// solutions are sent until the paper is submitted or its time is up; then what was kept in time is what is marked.

const (
	modePractice = "practice"
	modeMock     = "mock"
	// mockGrace is how long after time is up a sheet sent on the bell may still arrive.
	mockGrace = "30 seconds"
)

var (
	errPracticeOpen = errors.New("practice on the paper is left part-way")
	errNoMock       = errors.New("no mock on the paper")
	errMockOpen     = errors.New("a mock on the paper is under way")
	errTimeUp       = errors.New("the mock's time is up")
	errTimedOnly    = errors.New("a teacher set the paper to be timed")
	errNotOpen      = errors.New("the set paper is not open yet")
	errClosed       = errors.New("the set paper has closed")
	errAlreadySat   = errors.New("the timed sitting is done and the paper not yet open")
)

// validMode is whether a request names a way to sit a paper; one that names none is taken as the sitting under way.
func validMode(mode string) bool { return mode == "" || mode == modePractice || mode == modeMock }

// otherSitting is why a page sitting the paper one way may not write to the sitting under way in the given mode.
func otherSitting(mode string) error {
	if mode == modeMock {
		return errMockOpen
	}
	return errNoMock
}

// wrongSitting answers a request made for a sitting the learner does not have, and says whether it was one.
func wrongSitting(w http.ResponseWriter, err error) bool {
	switch {
	case errors.Is(err, errNoMock):
		httpx.WriteError(w, http.StatusConflict, "no_mock", "You have no timed mock on this paper. Start one first.")
	case errors.Is(err, errMockOpen):
		httpx.WriteError(w, http.StatusConflict, "mock_open", "You have a timed mock under way on this paper. Open the paper again to go on with it.")
	case errors.Is(err, errTimedOnly):
		httpx.WriteError(w, http.StatusConflict, "timed_only", "Your teacher set this paper. You can practise it once its solutions open.")
	case errors.Is(err, errNotOpen):
		httpx.WriteError(w, http.StatusConflict, "not_open", "This paper isn't open yet.")
	case errors.Is(err, errClosed):
		httpx.WriteError(w, http.StatusConflict, "closed", "This paper has closed.")
	case errors.Is(err, errAlreadySat):
		httpx.WriteError(w, http.StatusConflict, "already_sat", "You have sat this paper. You can try it again once its solutions open.")
	default:
		return false
	}
	return true
}

// Clock is POST /api/v1/learner/practice-papers/{id}/mock/: the time the learner has left.
type Clock struct {
	SecondsLeft int `json:"seconds_left"`
}

// sitting is a learner's unfinished attempt at a paper. Over is whether a mock's time, with its grace, has passed.
type sitting struct {
	id      int64
	mode    string
	answers map[string]int
	written map[string]string
	left    int
	over    bool
	// work is the assignment it is for, nil for the learner's own; timed is false only where that gave no time limit.
	work  *int64
	timed bool
}

// unfinished is the learner's unfinished attempt at the paper, locked; pgx.ErrNoRows when there is none.
func unfinished(ctx context.Context, tx pgx.Tx, user, paper int64) (sitting, error) {
	s := sitting{answers: map[string]int{}, written: map[string]string{}}
	var raw, words []byte
	err := tx.QueryRow(ctx, `SELECT id, mode, answers, coalesce(greatest(0, ceil(extract(epoch FROM ends_at - now()))), 0)::int,
		  coalesce(ends_at + $3::interval < now(), false), written, assessment_id,
		  coalesce((SELECT a.paper_timed FROM assessments_assessment a WHERE a.id = assessment_id), true)
		FROM practice_attempts WHERE user_id = $1 AND paper_id = $2 AND NOT completed AND NOT set_aside FOR UPDATE`,
		user, paper, mockGrace).Scan(&s.id, &s.mode, &raw, &s.left, &s.over, &words, &s.work, &s.timed)
	if err != nil {
		return s, err
	}
	if err := json.Unmarshal(raw, &s.answers); err != nil {
		return s, fmt.Errorf("the sitting's answers are not valid: %w", err)
	}
	if err := json.Unmarshal(words, &s.written); err != nil {
		return s, fmt.Errorf("the sitting's written answers are not valid: %w", err)
	}
	return s, nil
}

func (h *Handler) mock(w http.ResponseWriter, r *http.Request) {
	paper, ok := h.offered(w, r)
	if !ok {
		return
	}
	left, started, err := h.startMock(r.Context(), identity.UserFrom(r.Context()).ID, paper)
	switch {
	case wrongSitting(w, err):
	case errors.Is(err, errPracticeOpen):
		httpx.WriteError(w, http.StatusConflict, "practice_open", "You left practice on this paper part-way. Submit it first, then start the timed mock.")
	case errors.Is(err, errTooMany):
		httpx.WriteError(w, http.StatusTooManyRequests, "throttled", "Too many attempts. Try again shortly.")
	case err != nil:
		serverError(w, err)
	case started:
		httpx.WriteJSON(w, http.StatusCreated, Clock{left})
	default:
		httpx.WriteJSON(w, http.StatusOK, Clock{left})
	}
}

// startMock starts a mock, or answers with the clock of the one under way.
func (h *Handler) startMock(ctx context.Context, user int64, paper Paper) (left int, started bool, err error) {
	ranOut := false // a set paper is sat once: finding its time gone hands it in and starts nothing
	err = pgx.BeginFunc(ctx, h.pool, func(tx pgx.Tx) error {
		rule, err := studyrecs.PaperRuleFor(ctx, tx, user, paper.ID)
		if err != nil {
			return err
		}
		if rule != nil && rule.Sat {
			return errAlreadySat
		}
		var set *setpapers.Assigned
		if rule != nil && rule.Assignment != nil && !rule.Assignment.Sat {
			set = rule.Assignment
		}
		s, err := unfinished(ctx, tx, user, paper.ID)
		switch {
		case set != nil && set.Closed && (err != nil || !isFor(s, set)):
			return errClosed
		case set != nil && !set.Open && (err != nil || !isFor(s, set)):
			return errNotOpen
		case err == nil && (s.mode != modeMock && rule != nil || set != nil && !isFor(s, set)):
			// Practice, or a mock of their own, left part-way can't go on, so it makes room for the sitting that was set.
			if _, err := tx.Exec(ctx, `UPDATE practice_attempts SET set_aside = true WHERE id = $1`, s.id); err != nil {
				return fmt.Errorf("set the practice aside: %w", err)
			}
		case err == nil && s.mode != modeMock:
			return errPracticeOpen
		case err == nil && !s.over:
			left = s.left
			return nil
		case err == nil:
			if _, err := finishMock(ctx, tx, user, paper, s, s.answers, s.written); err != nil {
				return err
			}
			if s.work != nil {
				ranOut = true
				return nil
			}
		case !errors.Is(err, pgx.ErrNoRows):
			return err
		}
		s, err = startSitting(ctx, tx, user, paper, modeMock, set)
		if err != nil {
			return err
		}
		if s.mode != modeMock {
			return errPracticeOpen // practice started at the same moment
		}
		left, started = s.left, true
		return nil
	})
	if err == nil && ranOut {
		err = errAlreadySat
	}
	return left, started, err
}

// isFor is whether the sitting is the set paper's.
func isFor(s sitting, set *setpapers.Assigned) bool { return s.work != nil && *s.work == set.ID }

// finishMock marks the answers, closes the mock, hands it in where a teacher set it, and finishes the study that set it.
func finishMock(ctx context.Context, tx pgx.Tx, user int64, paper Paper, s sitting, answers map[string]int, written map[string]string) (Attempt, error) {
	answered, correct, err := mark(paper, answers)
	if err != nil {
		return Attempt{}, err
	}
	if err := updateMock(ctx, tx, s.id, answers, written, answered, correct, true); err != nil {
		return Attempt{}, err
	}
	if err := setpapers.HandIn(ctx, tx, s.id); err != nil {
		return Attempt{}, err
	}
	if err := masteryqueue.Changed(ctx, tx, user); err != nil {
		return Attempt{}, err
	}
	if err := studyrecs.PaperSat(ctx, tx, user, paper.ID, keysOf(answers, written), true, s.timed); err != nil {
		return Attempt{}, err
	}
	return kept(ctx, tx, paper, s.id, answered, &correct)
}

// open is every solution of the paper and nothing to wait for, or none and the day they open.
func open(ctx context.Context, tx pgx.Tx, user int64, paper Paper) ([]Unlocked, *string, error) {
	rule, err := studyrecs.PaperRuleFor(ctx, tx, user, paper.ID)
	if err != nil {
		return nil, nil, err
	}
	if rule != nil {
		return []Unlocked{}, rule.SolutionsOpenOn, nil
	}
	return paper.unlocked(nil, true), nil, nil
}

func updateMock(ctx context.Context, tx pgx.Tx, id int64, answers map[string]int, written map[string]string, answered, correct int, completed bool) error {
	encoded, words, err := encode(answers, written)
	if err != nil {
		return err
	}
	if _, err := tx.Exec(ctx, `UPDATE practice_attempts SET answers = $2, answered = $3, correct = $4, completed = $5,
		seconds_left = greatest(0, extract(epoch FROM ends_at - now()))::int, written = $6 WHERE id = $1`,
		id, encoded, answered, correct, completed, words); err != nil {
		return fmt.Errorf("keep the mock's answers: %w", err)
	}
	return nil
}

// kept is the mock as its learner reads it: without its marks while it is being sat.
func kept(ctx context.Context, tx pgx.Tx, paper Paper, id int64, answered int, correct *int) (Attempt, error) {
	total := paper.choices()
	out := Attempt{ID: id, PaperID: paper.ID, Title: AttemptTitle(paper.Exam, paper.SubjectName, paper.Year, paper.Paper), Mode: modeMock,
		Answered: answered, Correct: correct, Total: total, Completed: correct != nil}
	if correct != nil {
		p := percent(*correct, total)
		out.Percent = &p
	}
	if err := tx.QueryRow(ctx, `SELECT created_at FROM practice_attempts WHERE id = $1`, id).Scan(&out.At); err != nil {
		return out, fmt.Errorf("read the mock: %w", err)
	}
	return out, nil
}

// answerMock keeps an answer, which stays the learner's to change, without marking it.
func (h *Handler) answerMock(ctx context.Context, tx pgx.Tx, s sitting, in answerIn) error {
	answers, written := with(s, in)
	if err := updateMock(ctx, tx, s.id, answers, written, len(answers), 0, false); err != nil {
		return err
	}
	if _, err := tx.Exec(ctx, `UPDATE practice_attempts SET current = $2 WHERE id = $1`, s.id, in.N); err != nil {
		return fmt.Errorf("keep the place in the mock: %w", err)
	}
	return nil
}

// attemptMock is POST .../attempts/ for a learner sitting a mock: leaving it keeps the sheet and the place, and
// submitting it, or its time being up, marks it. A mock's sheet sent after the mock has closed, or sent twice, answers
// with the mock as it was marked. sat is false for practice.
func (h *Handler) attemptMock(ctx context.Context, user int64, paper Paper, in attemptIn) (out Kept, sat bool, err error) {
	err = pgx.BeginFunc(ctx, h.pool, func(tx pgx.Tx) error {
		s, err := unfinished(ctx, tx, user, paper.ID)
		if err != nil && !errors.Is(err, pgx.ErrNoRows) {
			return err
		}
		if err != nil || s.mode != modeMock {
			if in.Mode != modeMock {
				return nil
			}
			sat = true
			if out.Attempt, out.Answers, out.Written, err = lastMock(ctx, tx, user, paper); err != nil {
				return err
			}
			if out.ToMark, err = setpapers.ToMark(ctx, tx, out.ID); err != nil {
				return err
			}
			out.Solutions, out.SolutionsOpenOn, err = open(ctx, tx, user, paper)
			return err
		}
		if in.Mode == modePractice {
			return errMockOpen
		}
		sat = true
		out.Solutions = []Unlocked{}
		switch {
		case s.over:
			out.Answers, out.Written = s.answers, s.written
			out.Attempt, err = finishMock(ctx, tx, user, paper, s, s.answers, s.written)
		case in.Completed:
			out.Answers, out.Written = sheet(in.Answers), sheet(in.Written)
			out.Attempt, err = finishMock(ctx, tx, user, paper, s, in.Answers, in.Written)
		default:
			if err := keepPlace(ctx, tx, s.id, in); err != nil {
				return err
			}
			if err := updateMock(ctx, tx, s.id, in.Answers, in.Written, len(in.Answers), 0, false); err != nil {
				return err
			}
			out.Answers, out.Written = sheet(in.Answers), sheet(in.Written)
			out.Attempt, err = kept(ctx, tx, paper, s.id, len(in.Answers), nil)
			return err
		}
		if err != nil {
			return err
		}
		if out.ToMark, err = setpapers.ToMark(ctx, tx, out.ID); err != nil {
			return err
		}
		out.Solutions, out.SolutionsOpenOn, err = open(ctx, tx, user, paper)
		return err
	})
	return out, sat, err
}

// lastMock is the learner's latest marked mock at the paper, with the answers it was marked on.
func lastMock(ctx context.Context, tx pgx.Tx, user int64, paper Paper) (Attempt, map[string]int, map[string]string, error) {
	var id int64
	var answered, correct int
	var raw, words []byte
	err := tx.QueryRow(ctx, `SELECT id, answered, correct, answers, written FROM practice_attempts
		WHERE user_id = $1 AND paper_id = $2 AND completed AND mode = 'mock' ORDER BY id DESC LIMIT 1`, user, paper.ID).Scan(&id, &answered, &correct, &raw, &words)
	if errors.Is(err, pgx.ErrNoRows) {
		return Attempt{}, nil, nil, errNoMock
	}
	if err != nil {
		return Attempt{}, nil, nil, fmt.Errorf("read the latest mock: %w", err)
	}
	answers, written := map[string]int{}, map[string]string{}
	if err := json.Unmarshal(raw, &answers); err != nil {
		return Attempt{}, nil, nil, fmt.Errorf("the mock's answers are not valid: %w", err)
	}
	if err := json.Unmarshal(words, &written); err != nil {
		return Attempt{}, nil, nil, fmt.Errorf("the mock's written answers are not valid: %w", err)
	}
	out, err := kept(ctx, tx, paper, id, answered, &correct)
	return out, answers, written, err
}

// closeOver marks the learner's mock at the paper once its time is up, for a learner who never came back to submit.
func (h *Handler) closeOver(ctx context.Context, user int64, paper Paper) error {
	return pgx.BeginFunc(ctx, h.pool, func(tx pgx.Tx) error {
		s, err := unfinished(ctx, tx, user, paper.ID)
		if errors.Is(err, pgx.ErrNoRows) || err == nil && !s.over {
			return nil
		}
		if err != nil {
			return err
		}
		_, err = finishMock(ctx, tx, user, paper, s, s.answers, s.written)
		return err
	})
}
