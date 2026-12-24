package activities

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"slices"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

// How much support a learner has while doing an activity.
const (
	ModeGuided      = "guided"      // prompts are shown for the steps
	ModeLight       = "light"       // prompts stay folded until the learner opens them
	ModeStructured  = "structured"  // prompts are shown, for work the learner is led through step by step
	ModeIndependent = "independent" // no prompts
	ModeExam        = "exam"        // no prompts and no notes

	maxPrompt = 300
)

var (
	modes = []string{ModeGuided, ModeLight, ModeStructured, ModeIndependent, ModeExam}
	// stepKeys are the framework's four steps, in the order a learner works through them.
	stepKeys = []string{"understand", "plan", "solve", "reflect"}
)

// When a step opens to the learner. Reflect opens with the teacher's feedback, as reflection always has.
const (
	availableAlways        = "always"
	availableAfterFeedback = "after_return_or_assessment"
)

// prompted says whether a level of support puts prompts in front of the learner. Such work never counts as
// independent, and a follow-up task is never done with it.
func prompted(mode string) bool {
	return mode == ModeGuided || mode == ModeLight || mode == ModeStructured
}

var errPromptedFollowUp = bad("A follow-up task is done without prompts. Choose independent or exam.")

// GuidanceInput is the guidance a teacher publishes for an activity: the level of support and, for work with prompts,
// a prompt for any of the four steps, or Detail for the whole of what the teacher's activity form writes.
type GuidanceInput struct {
	Mode            string            `json:"mode"`
	Prompts         map[string]string `json:"prompts"`
	PlaybookAllowed bool              `json:"playbook_allowed"`
	Detail          *GuidanceDetail   `json:"detail"`
}

// Guidance is one published version of an activity's guidance. It holds nothing a learner may not read.
type Guidance struct {
	// BindingVersion counts the activity's versions of guidance from 1. Work stays on the one it started with.
	BindingVersion   int32          `json:"binding_version"`
	Framework        string         `json:"framework"`
	FrameworkVersion int32          `json:"framework_version"`
	Mode             string         `json:"mode"`
	Steps            []GuidanceStep `json:"steps"`
	PlaybookAllowed  bool           `json:"playbook_allowed"`
	PublishedAt      time.Time      `json:"published_at"`
	// Strategies and Checks are what the page offers at Plan and before hand-in, by key; ExplainStrategy needs the
	// learner's reason for the strategy. TaskPrompts is a prompt for each task in order (empty where there is none).
	// AfterMarking is asked with the teacher's feedback, "" for the page's own question.
	Strategies      []string `json:"strategies"`
	ExplainStrategy bool     `json:"explain_strategy"`
	Checks          []string `json:"checks"`
	TaskPrompts     []string `json:"task_prompts"`
	AfterMarking    string   `json:"after_marking"`
}

// GuidanceStep is one of the framework's steps under its label, with the teacher's prompts one by one and as one
// text (empty for work without prompts). A Required step needs a response before hand-in.
type GuidanceStep struct {
	Key          string   `json:"key"`
	Label        string   `json:"label"`
	Prompt       string   `json:"prompt"`
	Availability string   `json:"availability"`
	Prompts      []string `json:"prompts"`
	Required     bool     `json:"required"`
	Photos       bool     `json:"photos"`
}

// StaffGuidance is what a teacher reads: the guidance new work starts on, and how many versions there have been.
type StaffGuidance struct {
	Current  *Guidance `json:"current"`
	Versions int32     `json:"versions"`
}

// CheckGuidance cleans guidance before it is published. Prompts belong to guided work only, and work done under
// exam conditions is done without notes.
func CheckGuidance(in GuidanceInput) (GuidanceInput, error) {
	if !slices.Contains(modes, in.Mode) {
		return in, bad("Choose none, light, guided, structured or exam for the level of support.")
	}
	prompts := make(map[string]string, len(in.Prompts))
	for key, text := range in.Prompts {
		if !slices.Contains(stepKeys, key) {
			return in, bad("A prompt belongs to Understand, Plan, Solve or Reflect.")
		}
		text = strings.TrimSpace(text)
		if len(text) > maxPrompt {
			return in, bad("Keep each prompt under %d characters.", maxPrompt)
		}
		if text != "" {
			prompts[key] = text
		}
	}
	switch {
	case !prompted(in.Mode) && len(prompts) > 0:
		return in, bad("Only guided work has prompts. Remove them, or choose guided.")
	case in.Detail != nil && len(prompts) > 0:
		return in, bad("Send one prompt for each step, or the steps in detail, not both.")
	case in.Mode == ModeExam && in.PlaybookAllowed:
		return in, bad("Work done under exam conditions is done without notes.")
	}
	in.Prompts = prompts
	if in.Detail != nil {
		detail, err := checkGuidanceDetail(*in.Detail)
		if err != nil {
			return in, err
		}
		in.Detail = &detail
	}
	return in, nil
}

// loadGuidance reads one version of guidance; nil for work that has none.
func loadGuidance(ctx context.Context, q *dbgen.Queries, id pgtype.Int8) (*Guidance, error) {
	if !id.Valid {
		return nil, nil
	}
	g, err := q.GuidanceByID(ctx, id.Int64)
	if err != nil {
		return nil, fmt.Errorf("guidance: %w", err)
	}
	out := &Guidance{BindingVersion: g.Version, Framework: g.FrameworkKey, FrameworkVersion: g.FrameworkVersion, Mode: g.Mode,
		PlaybookAllowed: g.PlaybookAllowed, PublishedAt: g.PublishedAt.Time, Steps: []GuidanceStep{
			{Key: "understand", Label: g.UnderstandLabel, Prompt: g.UnderstandPrompt, Availability: availableAlways},
			{Key: "plan", Label: g.PlanLabel, Prompt: g.PlanPrompt, Availability: availableAlways},
			{Key: "solve", Label: g.SolveLabel, Prompt: g.SolvePrompt, Availability: availableAlways},
			{Key: "reflect", Label: g.ReflectLabel, Prompt: g.ReflectPrompt, Availability: availableAfterFeedback},
		}}
	var detail *GuidanceDetail
	if len(g.Detail) > 0 {
		detail = &GuidanceDetail{}
		if err := decode(g.Detail, detail, "guidance detail"); err != nil {
			return nil, err
		}
	}
	out.fill(detail)
	return out, nil
}

// latestGuidance is the guidance new work on an activity starts on (nil where it has none), and the version count.
func latestGuidance(ctx context.Context, q *dbgen.Queries, activity int64) (*Guidance, int32, error) {
	row, err := q.LatestGuidance(ctx, activity)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, 0, nil
	}
	if err != nil {
		return nil, 0, fmt.Errorf("latest guidance: %w", err)
	}
	g, err := loadGuidance(ctx, q, pgtype.Int8{Int64: row.ID, Valid: true})
	return g, row.Versions, err
}

// publishGuidance adds the activity's next version of guidance. Whoever may manage the activity may publish it.
// Earlier versions stay as they are, and work already started stays on the version it started with.
func (s *store) publishGuidance(ctx context.Context, user identity.User, id int64, in GuidanceInput) (Guidance, error) {
	in, err := CheckGuidance(in)
	if err != nil {
		return Guidance{}, err
	}
	var out Guidance
	err = pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		q := dbgen.New(tx)
		cur, err := s.lockManaged(ctx, q, user, id)
		if err != nil {
			return err
		}
		switch {
		case !slices.Contains(workKinds, cur.Kind):
			return bad("Guidance is for an Activity of Integration or a practical.")
		case cur.Status == "archived":
			return bad("This activity is archived.")
		case cur.FollowUpOnly && prompted(in.Mode):
			return errPromptedFollowUp
		case in.Detail != nil && cur.Kind != KindIntegration:
			return errStepsNeedPage
		case in.Detail != nil && len(in.Detail.TaskPrompts) > int(cur.Tasks):
			return bad("Give each task one prompt at most.")
		}
		g, err := addGuidance(ctx, q, id, in.asPublished(), pgtype.Int8{Int64: user.ID, Valid: true})
		if err != nil {
			return err
		}
		out = *g
		return nil
	})
	return out, err
}

// addGuidance adds the activity's next version of guidance under Maple's framework in force. The caller holds the
// activity's lock.
func addGuidance(ctx context.Context, q *dbgen.Queries, activity int64, in GuidanceInput, by pgtype.Int8) (*Guidance, error) {
	framework, err := q.PublishedFramework(ctx)
	if err != nil {
		return nil, fmt.Errorf("published framework: %w", err)
	}
	var detail []byte
	if in.Detail != nil {
		if detail, err = marshal(in.Detail); err != nil {
			return nil, err
		}
	}
	added, err := q.AddGuidance(ctx, dbgen.AddGuidanceParams{ActivityID: activity, FrameworkID: framework, Mode: in.Mode,
		UnderstandPrompt: in.Prompts["understand"], PlanPrompt: in.Prompts["plan"], SolvePrompt: in.Prompts["solve"],
		ReflectPrompt: in.Prompts["reflect"], PlaybookAllowed: in.PlaybookAllowed, PublishedBy: by, Detail: detail})
	if err != nil {
		return nil, fmt.Errorf("add guidance: %w", err)
	}
	return loadGuidance(ctx, q, pgtype.Int8{Int64: added, Valid: true})
}

// guidance reads an activity's guidance as whoever may manage the activity.
func (s *store) guidance(ctx context.Context, user identity.User, id int64) (StaffGuidance, error) {
	if _, err := s.get(ctx, user, id); err != nil {
		return StaffGuidance{}, err
	}
	current, versions, err := latestGuidance(ctx, dbgen.New(s.pool), id)
	return StaffGuidance{Current: current, Versions: versions}, err
}

func (s *Service) guidance(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(r, "id")
	if !ok {
		notFound(w)
		return
	}
	out, err := s.store.guidance(r.Context(), identity.UserFrom(r.Context()), id)
	write(w, http.StatusOK, out, err)
}

func (s *Service) publishGuidance(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(r, "id")
	if !ok {
		notFound(w)
		return
	}
	var in GuidanceInput
	if err := httpx.DecodeJSON(r, &in); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Send the level of support and any prompts.")
		return
	}
	out, err := s.store.publishGuidance(r.Context(), identity.UserFrom(r.Context()), id, in)
	write(w, http.StatusCreated, out, err)
}
