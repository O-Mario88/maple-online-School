package practice

import (
	"errors"
	"fmt"
	"net/http"
	"strconv"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/academic"
	"github.com/O-Mario88/maple-online-School/api/internal/access"
	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/masteryqueue"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
	"github.com/O-Mario88/maple-online-School/api/internal/studyrecs"
)

// A learner's own record on Past Papers: the papers they saved and the attempts they made, which the
// server marks from its own answers. Each learner sees only their own.

const pathRecord = "/api/v1/learner/practice-record/"

const (
	// historyRows is how many attempts the record lists, newest first.
	historyRows = 50
	// progressPapers is how many submitted papers the progress figure averages.
	progressPapers = 5
)

// attemptsPerHour caps how many attempts one learner may store in an hour; a variable so tests can lower it.
var attemptsPerHour int64 = 60

// Attempt is one marked attempt at a paper.
type Attempt struct {
	ID       int64  `json:"id"`
	PaperID  int64  `json:"paper_id"`
	Title    string `json:"title"`
	Mode     string `json:"mode"`
	Answered int    `json:"answered"`
	// Correct and Percent are null while a timed mock is being sat.
	Correct   *int      `json:"correct"`
	Total     int       `json:"total"`
	Percent   *int      `json:"percent"`
	Completed bool      `json:"completed"`
	At        time.Time `json:"at"`
}

// Recorded is one attempt as the record lists it.
type Recorded struct {
	Attempt
	// Score is the marks out of OutOf: the teacher's once they are sent, otherwise those Maple gave the multiple choice.
	// Both are null while a timed mock is being sat. Written is how many written questions the score leaves out.
	Score   *float64 `json:"score"`
	OutOf   *int     `json:"out_of"`
	Written int      `json:"written"`
	// ToMark is whether a teacher has still to mark it.
	ToMark bool `json:"to_mark"`
	// Withdrawn is whether Maple has withdrawn the paper, and WithdrawnAt when, where that is known.
	Withdrawn   bool       `json:"withdrawn"`
	WithdrawnAt *time.Time `json:"withdrawn_at"`
}

// Record is GET /api/v1/learner/practice-record/.
type Record struct {
	Saved    int64      `json:"saved"`
	Sessions int64      `json:"sessions"`
	Attempts []Recorded `json:"attempts"`
	Progress Progress   `json:"progress"`
}

// Progress is the average score of the learner's latest submitted papers; Percent is null before any.
type Progress struct {
	Papers  int  `json:"papers"`
	Percent *int `json:"percent"`
}

type attemptIn struct {
	Answers map[string]int `json:"answers"`
	// Written are the written questions' answers, by question number.
	Written   map[string]string `json:"written"`
	Completed bool              `json:"completed"`
	// Mode is "mock" on a timed mock's sheet, so one sent after the mock has closed is never kept as practice.
	Mode string `json:"mode"`
	// Where the learner was, what they flagged and the time they had left, kept with an unfinished attempt.
	Current     *int  `json:"current"`
	Flagged     []int `json:"flagged"`
	SecondsLeft *int  `json:"seconds_left"`
}

func (h *Handler) mountRecord(r chi.Router) {
	r.Get(pathRecord, h.record)
	r.Put(pathPapers+"{id}/save/", h.save)
	r.Delete(pathPapers+"{id}/save/", h.unsave)
	r.Post(pathPapers+"{id}/attempts/", h.attempt)
	r.Get(pathPapers+"{id}/attempts/{attempt}/", h.sat)
	r.Put(pathPapers+"{id}/place/", h.place)
	r.Post(pathPapers+"{id}/mock/", h.mock)
}

// percent is correct out of total, rounded to the nearest whole number.
func percent(correct, total int) int {
	if total <= 0 {
		return 0
	}
	return (correct*100 + total/2) / total
}

// offered reads the paper the address names, where the learner may open it, answering 404 when there is none.
func (h *Handler) offered(w http.ResponseWriter, r *http.Request) (Paper, bool) {
	id, err := strconv.ParseInt(chi.URLParam(r, "id"), 10, 64)
	if err != nil || id <= 0 {
		notFound(w)
		return Paper{}, false
	}
	curriculum, err := h.curriculumOf(r)
	if err != nil {
		academic.WriteError(w, err)
		return Paper{}, false
	}
	paper, err := h.theirs(r.Context(), identity.UserFrom(r.Context()).ID, id, curriculum)
	switch {
	case errors.Is(err, errNotFound):
		notFound(w)
		return Paper{}, false
	case err != nil:
		serverError(w, err)
		return Paper{}, false
	}
	return paper, true
}

// sitting is a paper offered to the learner that their plan opens. One they have started may always be finished and
// handed in, though a new month or the end of a plan came in between.
func (h *Handler) sitting(w http.ResponseWriter, r *http.Request) (Paper, bool) {
	paper, ok := h.offered(w, r)
	if !ok {
		return Paper{}, false
	}
	var started bool
	if err := h.pool.QueryRow(r.Context(), `SELECT EXISTS (SELECT 1 FROM practice_attempts
		WHERE user_id = $1 AND paper_id = $2 AND NOT completed AND NOT set_aside)`, identity.UserFrom(r.Context()).ID, paper.ID).Scan(&started); err != nil {
		serverError(w, fmt.Errorf("the sitting under way: %w", err))
		return Paper{}, false
	}
	return paper, started || h.gate.Admit(w, r, access.KindPaper, paper.ID)
}

func (h *Handler) save(w http.ResponseWriter, r *http.Request) {
	paper, ok := h.offered(w, r)
	if !ok {
		return
	}
	user := identity.UserFrom(r.Context()).ID
	if err := dbgen.New(h.pool).SavePracticePaper(r.Context(), dbgen.SavePracticePaperParams{UserID: user, PaperID: paper.ID}); err != nil {
		serverError(w, fmt.Errorf("save practice paper %d: %w", paper.ID, err))
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"paper_id": paper.ID, "saved": true})
}

func (h *Handler) unsave(w http.ResponseWriter, r *http.Request) {
	id, err := strconv.ParseInt(chi.URLParam(r, "id"), 10, 64)
	if err != nil || id <= 0 {
		notFound(w)
		return
	}
	user := identity.UserFrom(r.Context()).ID
	if err := dbgen.New(h.pool).UnsavePracticePaper(r.Context(), dbgen.UnsavePracticePaperParams{UserID: user, PaperID: id}); err != nil {
		serverError(w, fmt.Errorf("unsave practice paper %d: %w", id, err))
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

// mark checks the answers against the paper and counts them. Every answer must name one of the paper's
// questions and one of its options.
func mark(paper Paper, answers map[string]int) (answered, correct int, err error) {
	byN := make(map[int]Question, len(paper.Questions))
	for _, q := range paper.Questions {
		byN[q.N] = q
	}
	for key, option := range answers {
		n, convErr := strconv.Atoi(key)
		q, found := byN[n]
		if convErr != nil || !found {
			return 0, 0, fmt.Errorf("question %q is not on this paper", key)
		}
		if option < 0 || option >= len(q.Options) {
			return 0, 0, fmt.Errorf("question %d has no option %d", n, option)
		}
		answered++
		if option == q.key.Answer {
			correct++
		}
	}
	return answered, correct, nil
}

func (h *Handler) attempt(w http.ResponseWriter, r *http.Request) {
	paper, ok := h.sitting(w, r)
	if !ok {
		return
	}
	var in attemptIn
	if err := httpx.DecodeJSON(r, &in); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", err.Error())
		return
	}
	if err := h.walkthroughs(r.Context(), &paper); err != nil {
		serverError(w, err)
		return
	}
	answered, correct, err := mark(paper, in.Answers)
	if err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", err.Error())
		return
	}
	if in.Written, err = checkWritten(paper, in.Written); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", err.Error())
		return
	}
	if err := checkPlace(paper, in); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", err.Error())
		return
	}
	if !validMode(in.Mode) {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Sit the paper as practice or as a mock.")
		return
	}
	if answered+len(in.Written) == 0 && !in.Completed {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "There is nothing to keep until a question is answered.")
		return
	}
	user := identity.UserFrom(r.Context()).ID
	if out, sat, err := h.attemptMock(r.Context(), user, paper, in); wrongSitting(w, err) {
		return
	} else if err != nil {
		serverError(w, err)
		return
	} else if sat {
		httpx.WriteJSON(w, http.StatusCreated, out)
		return
	}
	saved, err := h.store(r, user, paper, in, answered, correct)
	switch {
	case wrongSitting(w, err):
	case errors.Is(err, errTooMany):
		httpx.WriteError(w, http.StatusTooManyRequests, "throttled", "Too many attempts. Try again shortly.")
	case err != nil:
		serverError(w, err)
	default:
		httpx.WriteJSON(w, http.StatusCreated, Kept{Attempt: saved, Solutions: paper.unlocked(answeredIn(in.Answers, in.Written), in.Completed), Answers: sheet(in.Answers), Written: sheet(in.Written)})
	}
}

var errTooMany = errors.New("too many practice attempts")

// sheet is a sheet of answers as it is sent: an empty one is {}, never null.
func sheet[T any](answers map[string]T) map[string]T {
	if answers == nil {
		return map[string]T{}
	}
	return answers
}

// store keeps the attempt, replacing the learner's unfinished attempt at the paper, if any.
func (h *Handler) store(r *http.Request, user int64, paper Paper, in attemptIn, answered, correct int) (Attempt, error) {
	ctx := r.Context()
	answers, written, err := encode(in.Answers, in.Written)
	if err != nil {
		return Attempt{}, err
	}
	total := paper.choices()
	var row dbgen.InsertPracticeAttemptRow
	err = pgx.BeginFunc(ctx, h.pool, func(tx pgx.Tx) error {
		if err := mayPractise(ctx, tx, user, paper.ID); err != nil {
			return err
		}
		q := dbgen.New(tx)
		recent, err := q.RecentPracticeAttemptCount(ctx, user)
		if err != nil {
			return fmt.Errorf("count recent attempts: %w", err)
		}
		if recent >= attemptsPerHour {
			return errTooMany
		}
		if err := q.DropUnfinishedPracticeAttempt(ctx, dbgen.DropUnfinishedPracticeAttemptParams{UserID: user, PaperID: paper.ID}); err != nil {
			return fmt.Errorf("drop the unfinished attempt: %w", err)
		}
		row, err = q.InsertPracticeAttempt(ctx, dbgen.InsertPracticeAttemptParams{
			UserID: user, PaperID: paper.ID, Answers: answers, Answered: int32(answered), Correct: int32(correct),
			Total: int32(total), Completed: in.Completed,
		})
		if err != nil {
			return fmt.Errorf("store the attempt at practice paper %d: %w", paper.ID, err)
		}
		if _, err := tx.Exec(ctx, `UPDATE practice_attempts SET written = $2 WHERE id = $1`, row.ID, written); err != nil {
			return fmt.Errorf("keep the written answers: %w", err)
		}
		if err := keepPlace(ctx, tx, row.ID, in); err != nil {
			return err
		}
		if err := masteryqueue.Changed(ctx, tx, user); err != nil {
			return err
		}
		return studyrecs.PaperSat(ctx, tx, user, paper.ID, keysOf(in.Answers, in.Written), in.Completed, false)
	})
	if err != nil {
		return Attempt{}, err
	}
	scored := percent(correct, total)
	return Attempt{
		ID: row.ID, Mode: modePractice, PaperID: paper.ID, Title: AttemptTitle(paper.Exam, paper.SubjectName, paper.Year, paper.Paper), Answered: answered,
		Correct: &correct, Total: total, Percent: &scored, Completed: in.Completed, At: row.CreatedAt.Time,
	}, nil
}

func (h *Handler) record(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	user := identity.UserFrom(ctx).ID
	q := dbgen.New(h.pool)
	counts, err := q.PracticeRecordCounts(ctx, user)
	if err != nil {
		serverError(w, fmt.Errorf("count the practice record: %w", err))
		return
	}
	rows, err := q.PracticeAttempts(ctx, dbgen.PracticeAttemptsParams{UserID: user, MaxRows: historyRows})
	if err != nil {
		serverError(w, fmt.Errorf("read the practice attempts: %w", err))
		return
	}
	scores, err := q.RecentSubmittedPracticeScores(ctx, dbgen.RecentSubmittedPracticeScoresParams{UserID: user, MaxRows: progressPapers})
	if err != nil {
		serverError(w, fmt.Errorf("read the latest scores: %w", err))
		return
	}
	attempts := make([]Recorded, 0, len(rows))
	for _, a := range rows {
		attempts = append(attempts, recorded(a))
	}
	httpx.WriteJSON(w, http.StatusOK, Record{Saved: counts.Saved, Sessions: counts.Sessions, Attempts: attempts, Progress: progressOf(scores)})
}

// recorded is a stored attempt as its learner reads it.
func recorded(a dbgen.PracticeAttemptsRow) Recorded {
	out := Recorded{
		Attempt: Attempt{
			ID: a.ID, PaperID: a.PaperID, Title: AttemptTitle(a.Exam, a.SubjectName, int(a.Year), a.Paper), Mode: a.Mode,
			Answered: int(a.Answered), Total: int(a.Total), Completed: a.Completed, At: a.CreatedAt.Time,
		},
		Written: int(a.Written), ToMark: a.Completed && a.IsSet && !a.Graded && a.Written > 0, Withdrawn: !a.Published,
	}
	if out.Withdrawn && a.WithdrawnAt.Valid {
		out.WithdrawnAt = &a.WithdrawnAt.Time
	}
	if a.Completed || a.Mode == modePractice {
		correct, scored, outOf := int(a.Correct), percent(int(a.Correct), int(a.Total)), int(a.OutOf)
		out.Correct, out.Percent, out.Score, out.OutOf = &correct, &scored, &a.Score, &outOf
	}
	return out
}

// progressOf averages the scores' percentages, rounded to the nearest whole number.
func progressOf(scores []dbgen.RecentSubmittedPracticeScoresRow) Progress {
	if len(scores) == 0 {
		return Progress{}
	}
	sum := 0
	for _, s := range scores {
		sum += percent(int(s.Correct), int(s.Total))
	}
	avg := (sum + len(scores)/2) / len(scores)
	return Progress{Papers: len(scores), Percent: &avg}
}
