package assignmentwork

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"strings"
	"unicode/utf8"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
)

const (
	stepUnderstand = "understand"
	stepPlan       = "plan"
	stepSolve      = "solve"
	stepReflect    = "reflect"

	// maxThought bounds each of the learner's own notes: their understanding, their plan and their look back.
	maxThought = 2_000
)

var errNotMarked = refusal{status: http.StatusConflict, code: "not_marked", detail: "You can look back once your teacher has marked this work."}

// guidance is the support a teacher sets on the work: how much, and a prompt for any of the steps. The rules are
// activities.CheckGuidance, applied when the work is created.
type guidance struct {
	Mode    string            `json:"mode"`
	Prompts map[string]string `json:"prompts"`
}

// ThinkingStep is one of the framework's steps with the teacher's prompt, "" where there is none. Open is false for
// Reflect until the work is marked.
type ThinkingStep struct {
	Key    string `json:"key"`
	Label  string `json:"label"`
	Prompt string `json:"prompt"`
	Open   bool   `json:"open"`
}

// Thinking is the learner's own thinking around the work: what it asks, how they mean to do it, and what they make of
// it once it is marked. The solution itself is the Solve step.
type Thinking struct {
	Mode          string         `json:"mode"`
	Steps         []ThinkingStep `json:"steps"`
	Understanding string         `json:"understanding"`
	Plan          string         `json:"plan"`
	Reflection    string         `json:"reflection"`
}

// thinking is the steps the work asks for; nil when its teacher asked for none. labels are the framework's, in order.
func (g guidance) thinking(labels []string, marked bool) *Thinking {
	keys := []string{stepUnderstand, stepPlan, stepSolve, stepReflect}
	if g.Mode == "" || len(labels) != len(keys) {
		return nil
	}
	out := &Thinking{Mode: g.Mode, Steps: make([]ThinkingStep, 0, len(keys))}
	for i, key := range keys {
		out.Steps = append(out.Steps, ThinkingStep{Key: key, Label: labels[i], Prompt: g.Prompts[key], Open: key != stepReflect || marked})
	}
	return out
}

// ThinkingOf is the learner's thinking around one of their pieces of work; nil when it asks for no steps.
func ThinkingOf(ctx context.Context, q db, brief int64) (*Thinking, error) {
	b, err := load(ctx, q, brief, false)
	return b.work.Thinking, err
}

// words are the learner's understanding and plan as the teacher reads them above the solution.
func (t *Thinking) words() []string {
	if t == nil {
		return nil
	}
	out := []string{}
	for _, s := range t.Steps {
		said := map[string]string{stepUnderstand: t.Understanding, stepPlan: t.Plan}[s.Key]
		if said = strings.TrimSpace(said); said != "" {
			out = append(out, s.Label+": "+said)
		}
	}
	return out
}

// reflect keeps the learner's look back on marked work, apart from what was handed in and marked.
func (h *Handler) reflect(w http.ResponseWriter, r *http.Request) {
	user, ok := learner(w, r)
	if !ok {
		return
	}
	var in struct {
		Reflection string `json:"reflection"`
	}
	if err := httpx.DecodeJSON(r, &in); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Send your reflection as JSON.")
		return
	}
	in.Reflection = strings.TrimSpace(in.Reflection)
	if utf8.RuneCountInString(in.Reflection) > maxThought {
		fail(w, "read the reflection", tooLong("reflection", maxThought))
		return
	}
	ctx := r.Context()
	err := pgx.BeginFunc(ctx, h.pool, func(tx pgx.Tx) error {
		id, err := Find(ctx, tx, user.ID, chi.URLParam(r, "ref"))
		if err != nil {
			return err
		}
		b, err := load(ctx, tx, id, true)
		if err != nil {
			return err
		}
		switch {
		case b.work.Thinking == nil:
			return errNoSteps
		case b.work.Status != statusGraded:
			return errNotMarked
		}
		if _, err := tx.Exec(ctx, `UPDATE learner_assignment_briefs SET reflection = $2, updated_at = now() WHERE id = $1`, id, in.Reflection); err != nil {
			return fmt.Errorf("keep the reflection: %w", err)
		}
		return nil
	})
	if err != nil {
		fail(w, "keep the reflection", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, in)
}

var errNoSteps = refusal{status: http.StatusBadRequest, code: "no_steps", detail: "This work has no steps to fill in."}

func tooLong(what string, limit int) refusal {
	return refusal{status: http.StatusBadRequest, code: "too_long", detail: fmt.Sprintf("Your %s is too long. Keep it under %d characters.", what, limit)}
}

// pinned is the support the work begins with, to keep with the learner's copy; nil when it asks for no steps.
func (b brief) pinned() (*string, error) {
	if b.work.Thinking == nil {
		return nil, nil
	}
	raw, err := json.Marshal(b.guidance)
	if err != nil {
		return nil, fmt.Errorf("write the support: %w", err)
	}
	text := string(raw)
	return &text, nil
}
