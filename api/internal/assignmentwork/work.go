package assignmentwork

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"time"
	"unicode/utf8"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/setpapers"
	"github.com/O-Mario88/maple-online-School/api/internal/workattach"
	"github.com/O-Mario88/maple-online-School/api/internal/workrubric"
)

const (
	maxSolution    = 100_000
	maxCode        = 50_000
	maxFinalAnswer = 2_000
	maxLanguage    = 40
)

// Step is one numbered part of the instructions.
type Step struct {
	Title string `json:"title"`
	Body  string `json:"body"`
}

// Check is one line of the learner's checklist.
type Check struct {
	Key   string `json:"key"`
	Title string `json:"title"`
	Sub   string `json:"sub"`
	Done  bool   `json:"done"`
}

// Resource is something to open while working: a page of the app or a stored file at Href.
type Resource struct {
	Title  string `json:"title"`
	Meta   string `json:"meta"`
	Icon   string `json:"icon"`
	Action string `json:"action"`
	Href   string `json:"href"`
	// FileName is what a file is called on the learner's device; empty for a page, or a file that is a PDF.
	FileName string `json:"file_name"`
}

// Viva is the learner's spoken explanation: whether the teacher asked for one, whether it is the whole of the work, and
// how long it may be.
type Viva struct {
	Required   bool     `json:"required"`
	Alone      bool     `json:"alone"`
	MaxSeconds int      `json:"max_seconds"`
	Frame      string   `json:"frame"`
	Tips       []string `json:"tips"`
}

// Work is everything the workspace shows. Status is due, draft, submitted or graded.
type Work struct {
	Ref                string     `json:"ref"`
	AssessmentID       *int64     `json:"assessment_id"`
	Title              string     `json:"title"`
	Subject            string     `json:"subject"`
	Subtitle           string     `json:"subtitle"`
	Kind               string     `json:"kind"`
	DueAt              *time.Time `json:"due_at"`
	Scenario           string     `json:"scenario"`
	Competency         string     `json:"competency"`
	CompetencyTag      string     `json:"competency_tag"`
	Steps              []Step     `json:"steps"`
	Diagram            string     `json:"diagram"`
	Graph              string     `json:"graph"`
	Resources          []Resource `json:"resources"`
	Solution           string     `json:"solution"`
	FinalAnswer        string     `json:"final_answer"`
	Code               string     `json:"code"`
	CodeLanguage       string     `json:"code_language"`
	CodeFilename       string     `json:"code_filename"`
	ExpectedOutput     string     `json:"expected_output"`
	ExpectedOutputHint string     `json:"expected_output_hint"`
	Checklist          []Check    `json:"checklist"`
	Uploads            []Upload   `json:"uploads"`
	Files              []File     `json:"files"`
	Viva               Viva       `json:"viva"`
	AttemptsUsed       int        `json:"attempts_used"`
	AttemptsMax        int        `json:"attempts_max"`
	AssessmentLabel    string     `json:"assessment_label"`
	// Rubric is what the teacher wrote for the work; empty where it is marked by the four RACE criteria.
	Rubric []workrubric.Line `json:"rubric"`
	Weight string            `json:"weight"`
	Status string            `json:"status"`
	// Editable is false once the work is marked or its attempts are used up; Closed once its time has passed and the
	// teacher takes nothing late.
	Editable    bool       `json:"editable"`
	Closed      bool       `json:"closed"`
	ReceiptCode string     `json:"receipt_code"`
	SubmittedAt *time.Time `json:"submitted_at"`
	// LateSeconds is how long after it was due the work came in, 0 in time or while it is still to do.
	LateSeconds int64      `json:"late_seconds"`
	SavedAt     *time.Time `json:"saved_at"`
	// Thinking is null for work that asks for no steps, such as a quick quiz.
	Thinking *Thinking `json:"thinking"`
	// Version names the words as they are here; a save sends it back in If-Match.
	Version string `json:"version"`
	// PeerReview is whether learners read each other's work once it is due.
	PeerReview bool `json:"peer_review"`
	// Timed is the time the teacher gave the work; null for work with no limit.
	Timed *Timed `json:"timed"`
	// Returned is what the teacher asked to be changed, while the learner has the work back; null otherwise.
	Returned *Returned `json:"returned"`
	// Paper is the past paper the work is, which is sat on its own page; null for other work.
	Paper *setpapers.Paper `json:"paper"`
}

// Returned is why a hand-in came back and when it is wanted again.
type Returned struct {
	Note       string    `json:"note"`
	HandInBy   time.Time `json:"hand_in_by"`
	ReturnedAt time.Time `json:"returned_at"`
}

func (h *Handler) getWork(w http.ResponseWriter, r *http.Request) {
	user, ok := learner(w, r)
	if !ok {
		return
	}
	out, err := h.read(r.Context(), user.ID, chi.URLParam(r, "ref"))
	if err != nil {
		fail(w, "open the work", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, out)
}

func (h *Handler) read(ctx context.Context, learnerID int64, ref string) (Work, error) {
	id, err := Find(ctx, h.pool, learnerID, ref)
	if err != nil {
		return Work{}, err
	}
	b, err := load(ctx, h.pool, id, false)
	if err != nil {
		return Work{}, err
	}
	if b.work.Timed.over(time.Now()) && b.work.Status != statusGraded {
		if err := h.closeOver(ctx, id); err != nil {
			return Work{}, err
		}
		if b, err = load(ctx, h.pool, id, false); err != nil {
			return Work{}, err
		}
	}
	rows, err := h.pool.Query(ctx, `SELECT title, meta, icon_asset, action_label, href, '' FROM learner_assignment_resources WHERE brief_id = $1 ORDER BY sort_order, id`, id)
	if err != nil {
		return Work{}, fmt.Errorf("read the resources: %w", err)
	}
	if b.work.Resources, err = pgx.CollectRows(rows, pgx.RowToStructByPos[Resource]); err != nil {
		return Work{}, fmt.Errorf("read the resources: %w", err)
	}
	b.work.Rubric = []workrubric.Line{}
	if b.assessment != nil {
		if b.work.Status == statusSubmitted || b.work.Status == statusGraded {
			if b.work.LateSeconds, err = h.lateness(ctx, *b.assessment, learnerID); err != nil {
				return Work{}, err
			}
		}
		papers, err := setpapers.Of(ctx, h.pool, []int64{*b.assessment})
		if err != nil {
			return Work{}, err
		}
		b.work.Paper = papers[*b.assessment]
		attached, err := workattach.Of(ctx, h.pool, *b.assessment, learnerID, h.files, time.Now())
		if err != nil {
			return Work{}, err
		}
		for _, a := range attached {
			b.work.Resources = append(b.work.Resources, Resource{Title: a.Title, Meta: a.Meta, Action: a.Action, Href: a.Href, FileName: a.FileName})
		}
		if b.work.Rubric, err = workrubric.Of(ctx, h.pool, *b.assessment); err != nil {
			return Work{}, err
		}
		if len(b.work.Rubric) > 0 {
			b.work.AssessmentLabel = workrubric.Label
		}
	}
	c, err := h.current(ctx, h.pool, b)
	if err != nil {
		return Work{}, err
	}
	base := pathAssignments + b.ref + "/"
	b.work.Uploads = c.withPaths(base)
	if b.work.Files, err = c.files(base + "files/"); err != nil {
		return Work{}, err
	}
	b.work.Checklist = b.checklist(nil, c.voice() != nil)
	if b.work.Version, err = b.version(); err != nil {
		return Work{}, err
	}
	if b.shut() {
		return b.work.hidden(), nil
	}
	return b.work, nil
}

// draftIn is what the workspace saves; a field left out is left as it was.
type draftIn struct {
	Solution     *string         `json:"solution"`
	FinalAnswer  *string         `json:"final_answer"`
	Code         *string         `json:"code"`
	CodeLanguage *string         `json:"code_language"`
	Checklist    map[string]bool `json:"checklist"`
	// Understanding and Plan belong to work with steps; anything else refuses them.
	Understanding *string `json:"understanding"`
	Plan          *string `json:"plan"`
	// read is the version of the work this device last read.
	read string
}

func (d draftIn) check() error {
	for _, f := range []struct {
		text *string
		max  int
		what string
	}{{d.Solution, maxSolution, "solution"}, {d.Code, maxCode, "code"}, {d.FinalAnswer, maxFinalAnswer, "final answer"}, {d.CodeLanguage, maxLanguage, "code language"},
		{d.Understanding, maxThought, "understanding"}, {d.Plan, maxThought, "plan"}} {
		if f.text != nil && utf8.RuneCountInString(*f.text) > f.max {
			return tooLong(f.what, f.max)
		}
	}
	return nil
}

func readDraft(r *http.Request) (draftIn, error) {
	var in draftIn
	if err := httpx.DecodeJSON(r, &in); err != nil {
		return in, refusal{status: http.StatusBadRequest, code: "invalid", detail: "Send the work as JSON."}
	}
	in.read = readVersion(r)
	return in, in.check()
}

func (h *Handler) saveWork(w http.ResponseWriter, r *http.Request) {
	user, ok := learner(w, r)
	if !ok {
		return
	}
	in, err := readDraft(r)
	if err != nil {
		fail(w, "read the draft", err)
		return
	}
	ctx := r.Context()
	var id int64
	err = pgx.BeginFunc(ctx, h.pool, func(tx pgx.Tx) error {
		var err error
		if id, err = Find(ctx, tx, user.ID, chi.URLParam(r, "ref")); err != nil {
			return err
		}
		b, err := load(ctx, tx, id, true)
		if err != nil {
			return err
		}
		return h.save(ctx, tx, b, in)
	})
	if err != nil {
		fail(w, "save the draft", err)
		return
	}
	b, err := load(ctx, h.pool, id, false)
	if err != nil {
		fail(w, "read the draft back", err)
		return
	}
	writeStanding(w, http.StatusOK, b)
}

// save keeps what the learner typed and ticked.
func (h *Handler) save(ctx context.Context, tx pgx.Tx, b brief, in draftIn) error {
	if err := b.refuses(); err != nil {
		return err
	}
	if err := b.stale(in); err != nil {
		return err
	}
	if b.work.Thinking == nil && (in.Understanding != nil || in.Plan != nil) {
		return errNoSteps
	}
	support, err := b.pinned()
	if err != nil {
		return err
	}
	c, err := h.current(ctx, tx, b)
	if err != nil {
		return err
	}
	checks, err := json.Marshal(b.checklist(in.Checklist, c.voice() != nil))
	if err != nil {
		return fmt.Errorf("write the checklist: %w", err)
	}
	if _, err := tx.Exec(ctx, `UPDATE learner_assignment_briefs SET editor_draft = COALESCE($2, editor_draft), final_answer = COALESCE($3, final_answer),
			code_draft = COALESCE($4, code_draft), code_language = COALESCE($5, code_language), checklist_json = $6::jsonb,
			understanding = COALESCE($7, understanding), plan = COALESCE($8, plan), guidance = COALESCE(guidance, $9::jsonb),
			status = CASE WHEN status = 'assigned' THEN 'draft' ELSE status END, updated_at = now() WHERE id = $1`,
		b.id, in.Solution, in.FinalAnswer, in.Code, in.CodeLanguage, string(checks), in.Understanding, in.Plan, support); err != nil {
		return fmt.Errorf("save the draft: %w", err)
	}
	return b.touch(ctx, tx)
}

// writeStanding answers a save or a hand-in with where the work stands.
func writeStanding(w http.ResponseWriter, status int, b brief) {
	version, err := b.version()
	if err != nil {
		fail(w, "read the work back", err)
		return
	}
	httpx.WriteJSON(w, status, map[string]any{
		"status": b.work.Status, "saved_at": b.work.SavedAt, "submitted_at": b.work.SubmittedAt, "receipt_code": b.work.ReceiptCode,
		"attempts_used": b.work.AttemptsUsed, "attempts_max": b.work.AttemptsMax, "editable": b.work.Editable, "version": version,
	})
}
