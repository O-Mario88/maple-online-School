package markassist

import (
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/anthropics/anthropic-sdk-go/v2/option"
)

const claudeAnswer = `{"criteria":[{"criterion":"method","marks":3,"level":"demonstrating","evidence":[{"line":"L1","quote":"12 x 4 = 48"}],` +
	`"why":"The product is right.","next_step":"","certainty":"high","other_method":false}],"strengths":[],"difficulties":[],"interventions":[],"feedback":"Good working."}`

// claudeSaying is a Claude whose every answer is the one given, with what it was asked kept.
func claudeSaying(t *testing.T, status int, stop, text string) (Claude, *http.Request, *map[string]any) {
	t.Helper()
	asked, body := &http.Request{}, &map[string]any{}
	service := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		*asked = *r.Clone(r.Context())
		raw, _ := io.ReadAll(r.Body)
		_ = json.Unmarshal(raw, body)
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(status)
		if status != http.StatusOK {
			_, _ = w.Write([]byte(`{"type":"error","error":{"type":"invalid_request_error","message":"no"}}`))
			return
		}
		_ = json.NewEncoder(w).Encode(map[string]any{"id": "msg_1", "type": "message", "role": "assistant", "model": claudeModel, "stop_reason": stop,
			"content": []any{map[string]any{"type": "thinking", "thinking": "", "signature": "x"}, map[string]any{"type": "text", "text": text}},
			"usage":   map[string]any{"input_tokens": 900, "output_tokens": 120}})
	}))
	t.Cleanup(service.Close)
	c, err := NewClaude(option.WithBaseURL(service.URL), option.WithAPIKey("made-up"), option.WithMaxRetries(0))
	if err != nil {
		t.Fatal(err)
	}
	return c, asked, body
}

func claudeWork() Work {
	four := 4
	return Work{Title: "Area", Criteria: []Criterion{{Key: "method", Name: "Method", MaxMarks: &four}}, Lines: []Line{{Ref: "L1", Text: "12 x 4 = 48", Place: "Answer"}}}
}

func TestClaudeIsAskedForTheRubricAndItsAnswerPassesTheCheck(t *testing.T) {
	c, asked, body := claudeSaying(t, http.StatusOK, "end_turn", claudeAnswer)
	d, used, err := c.Suggest(t.Context(), claudeWork())
	if err != nil {
		t.Fatal(err)
	}
	s, err := Check(d, claudeWork())
	if err != nil || s.Criteria[0].Marks == nil || *s.Criteria[0].Marks != 3 || used != (Usage{InputTokens: 900, OutputTokens: 120}) {
		t.Fatalf("suggestion = %+v, used %+v, %v", s, used, err)
	}
	b := *body
	output, _ := b["output_config"].(map[string]any)
	format, _ := output["format"].(map[string]any)
	if b["model"] != claudeModel || output["effort"] != "medium" || format["type"] != "json_schema" || format["schema"] == nil || b["fallbacks"] != "default" {
		t.Errorf("asked for %v", b)
	}
	if !strings.Contains(asked.Header.Get("anthropic-beta"), "server-side-fallback") {
		t.Errorf("beta header %q", asked.Header.Get("anthropic-beta"))
	}
	if raw, _ := json.Marshal(b["messages"]); !strings.Contains(string(raw), "12 x 4 = 48") {
		t.Errorf("the work was not sent: %s", raw)
	}
}

func TestAnAnswerClaudeDidNotFinishIsNeverUsed(t *testing.T) {
	for stop, want := range map[string]error{"refusal": errDeclined, "max_tokens": errCutShort, "schema_enforcement_failed": ErrUnusable, "something_new": ErrUnusable} {
		c, _, _ := claudeSaying(t, http.StatusOK, stop, claudeAnswer)
		if _, _, err := c.Suggest(t.Context(), claudeWork()); !errors.Is(err, want) {
			t.Errorf("%s: %v, want %v", stop, err, want)
		}
	}
	c, _, _ := claudeSaying(t, http.StatusOK, "end_turn", "not json")
	if _, _, err := c.Suggest(t.Context(), claudeWork()); !errors.Is(err, ErrUnusable) {
		t.Errorf("words that aren't an answer: %v", err)
	}
}

func TestClaudesRefusalIsLoggedWithoutTheKeyOrTheWork(t *testing.T) {
	c, _, _ := claudeSaying(t, http.StatusUnauthorized, "", "")
	_, _, err := c.Suggest(t.Context(), claudeWork())
	if err == nil || !strings.Contains(err.Error(), "not accepted") || strings.Contains(err.Error(), "made-up") || strings.Contains(err.Error(), "12 x 4") {
		t.Errorf("error = %v", err)
	}
}

func TestAServerWithNoSignInRefusesClaude(t *testing.T) {
	t.Setenv("ANTHROPIC_API_KEY", "")
	t.Setenv("ANTHROPIC_AUTH_TOKEN", "")
	t.Setenv("ANTHROPIC_PROFILE", "")
	t.Setenv("ANTHROPIC_CONFIG_DIR", t.TempDir())
	t.Setenv("HOME", t.TempDir())
	if _, err := NewClaude(); !errors.Is(err, ErrNoClaude) {
		t.Errorf("no sign-in: %v", err)
	}
	t.Setenv("ANTHROPIC_API_KEY", "made-up")
	if _, err := NewClaude(); err != nil {
		t.Errorf("with a key: %v", err)
	}
}
