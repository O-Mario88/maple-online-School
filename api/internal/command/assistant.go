package command

import (
	"net/http"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

const assistantPath = "/api/v1/command/marking-assistant/"

// AssistantRecord is how one version of the marking assistant compares with the teachers who marked the same work.
// It counts and names nobody. Criteria are those both marked: Same got the teacher's mark exactly, OverMarked were
// suggested more than the teacher gave and UnderMarked less.
type AssistantRecord struct {
	Provider      string `json:"provider"`
	Model         string `json:"model"`
	PromptVersion string `json:"prompt_version"`
	Asked         int32  `json:"asked"`
	Failed        int32  `json:"failed"`
	Accepted      int32  `json:"accepted"`
	Amended       int32  `json:"amended"`
	Rejected      int32  `json:"rejected"`
	Unsupported   int32  `json:"unsupported"`
	Criteria      int32  `json:"criteria"`
	Same          int32  `json:"same"`
	OverMarked    int32  `json:"over_marked"`
	UnderMarked   int32  `json:"under_marked"`
	// MeanError is how many marks a criterion's suggestion was out by on average; null where there is none to compare.
	MeanError    *float64 `json:"mean_error"`
	InputTokens  int64    `json:"input_tokens"`
	OutputTokens int64    `json:"output_tokens"`
}

// assistant answers with every version's record, the one asked most recently first.
func (h *Handler) assistant(w http.ResponseWriter, r *http.Request) {
	rows, err := dbgen.New(h.pool).MarkingAssistReport(r.Context())
	if err != nil {
		fail(w, "read the marking assistant's record", err)
		return
	}
	out := make([]AssistantRecord, 0, len(rows))
	for _, x := range rows {
		rec := AssistantRecord{Provider: x.Provider, Model: x.Model, PromptVersion: x.PromptVersion, Asked: x.Asked, Failed: x.Failed,
			Accepted: x.Accepted, Amended: x.Amended, Rejected: x.Rejected, Unsupported: x.Unsupported, Criteria: x.Criteria, Same: x.Same,
			OverMarked: x.OverMarked, UnderMarked: x.UnderMarked, InputTokens: x.InputTokens, OutputTokens: x.OutputTokens}
		if x.Criteria > 0 {
			mean := float64(x.MarksOff) / float64(x.Criteria)
			rec.MeanError = &mean
		}
		out = append(out, rec)
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"results": out})
}
