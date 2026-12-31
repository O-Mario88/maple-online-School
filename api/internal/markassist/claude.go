package markassist

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"os"
	"strings"

	"github.com/anthropics/anthropic-sdk-go/v2"
	"github.com/anthropics/anthropic-sdk-go/v2/config"
	"github.com/anthropics/anthropic-sdk-go/v2/option"
)

const (
	claudeModel = "claude-opus-5-6"
	// An answer names every criterion with its quotes; the model's own working out counts towards this too.
	claudeMaxTokens = 16_000
)

var (
	// ErrNoClaude is a server told to use Claude with nothing to sign in with.
	ErrNoClaude = errors.New("AI_MARKING=claude needs ANTHROPIC_API_KEY, or a sign-in made with `ant auth login` on this computer")
	errDeclined = errors.New("claude declined to answer")
	errCutShort = errors.New("claude's answer was cut short")
)

// Claude is Anthropic's model as the marking assistant.
type Claude struct{ client anthropic.Client }

// NewClaude is Claude with the sign-in this computer holds: a key in ANTHROPIC_API_KEY, or on a developer's own
// computer a sign-in made with `ant auth login`. With neither it refuses, so a server never starts promising suggestions
// it can't get. options are for tests.
func NewClaude(options ...option.RequestOption) (Claude, error) {
	if len(options) == 0 && !claudeSignedIn() {
		return Claude{}, ErrNoClaude
	}
	return Claude{client: anthropic.NewClient(options...)}, nil
}

func claudeSignedIn() bool {
	for _, name := range []string{"ANTHROPIC_API_KEY", "ANTHROPIC_AUTH_TOKEN"} {
		if os.Getenv(name) != "" {
			return true
		}
	}
	found, err := config.LoadConfig()
	return err == nil && found != nil
}

// Name is the record's name for Claude and the model asked.
func (Claude) Name() (string, string) { return "anthropic", claudeModel }

// Suggest asks for one piece of work. A request Claude's own safety check turns away is tried on the model Anthropic
// names for it, inside the same call. The library tries again by itself when the service is busy.
func (c Claude) Suggest(ctx context.Context, w Work) (Draft, Usage, error) {
	sent, err := message(w)
	if err != nil {
		return Draft{}, Usage{}, err
	}
	res, err := c.client.Beta.Messages.New(ctx, anthropic.BetaMessageNewParams{
		Model:     claudeModel,
		MaxTokens: claudeMaxTokens,
		System:    []anthropic.BetaTextBlockParam{{Text: Instructions}},
		Messages:  []anthropic.BetaMessageParam{anthropic.NewBetaUserMessage(anthropic.NewBetaTextBlock(sent))},
		Thinking:  anthropic.BetaThinkingConfigParamUnion{OfAdaptive: &anthropic.BetaThinkingConfigAdaptiveParam{}},
		OutputConfig: anthropic.BetaOutputConfigParam{
			Effort: anthropic.BetaOutputConfigEffortMedium,
			Format: anthropic.BetaJSONOutputFormatParam{Schema: Schema()},
		},
		Fallbacks: anthropic.BetaFallbacksParamOfDefault(),
		Betas:     []anthropic.AnthropicBeta{anthropic.AnthropicBetaServerSideFallback2026_07_01},
	})
	if err != nil {
		return Draft{}, Usage{}, claudeProblem(err)
	}
	used := Usage{InputTokens: res.Usage.InputTokens, OutputTokens: res.Usage.OutputTokens}
	switch res.StopReason {
	case anthropic.BetaStopReasonEndTurn:
	case anthropic.BetaStopReasonRefusal:
		return Draft{}, used, fmt.Errorf("%w: %s", errDeclined, res.StopDetails.Category)
	case anthropic.BetaStopReasonMaxTokens, anthropic.BetaStopReasonModelContextWindowExceeded:
		return Draft{}, used, errCutShort
	default:
		// Among them schema_enforcement_failed: the answer is not in the shape asked for, so none of it is read.
		return Draft{}, used, fmt.Errorf("%w: claude stopped with %q", ErrUnusable, res.StopReason)
	}
	if res.Model != claudeModel {
		slog.Info("marking assistant: another model answered", "asked", claudeModel, "answered", res.Model)
	}
	var answer strings.Builder
	for _, block := range res.Content {
		if text, ok := block.AsAny().(anthropic.BetaTextBlock); ok {
			answer.WriteString(text.Text)
		}
	}
	d, err := decode(answer.String())
	return d, used, err
}

// claudeProblem says what went wrong without the request or its headers, for the log.
func claudeProblem(err error) error {
	var refused *anthropic.Error
	if !errors.As(err, &refused) {
		return fmt.Errorf("ask claude: %w", err)
	}
	what := "refused"
	switch refused.StatusCode {
	case 401, 403:
		what = "the key or sign-in was not accepted"
	case 429:
		what = "too many requests"
	case 400:
		what = "the request was not accepted (the account may be out of credit)"
	}
	return fmt.Errorf("ask claude: %s: status %d, request %s", what, refused.StatusCode, refused.RequestID)
}
