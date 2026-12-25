package assignmentwork

import (
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"net/http"
	"strings"
)

// errStale turns away words written over others this device never showed the learner.
var errStale = refusal{status: http.StatusPreconditionFailed, code: "stale_revision", detail: "You changed this work on another device. Reload it, then save again."}

// version is the fingerprint of the words a learner has saved. A device sends back the one it last read, so the same
// work open on two devices is never replaced unseen. Ticks and uploads leave it as it is: they replace no words.
func (b brief) version() (string, error) {
	words := []string{b.work.Solution, b.work.FinalAnswer, b.work.Code, b.work.CodeLanguage}
	if said := b.work.Thinking; said != nil {
		words = append(words, said.Understanding, said.Plan)
	}
	raw, err := json.Marshal(words)
	if err != nil {
		return "", fmt.Errorf("take the work's version: %w", err)
	}
	sum := sha256.Sum256(raw)
	return hex.EncodeToString(sum[:8]), nil
}

// readVersion is the version named in If-Match, "" when an app names none.
func readVersion(r *http.Request) string {
	return strings.Trim(strings.TrimPrefix(strings.TrimSpace(r.Header.Get("If-Match")), "W/"), `"`)
}

// stale refuses a draft with words in it from a device that read an older version.
func (b brief) stale(in draftIn) error {
	if in.read == "" || !in.writes() {
		return nil
	}
	now, err := b.version()
	if err != nil {
		return err
	}
	if now != in.read {
		return errStale
	}
	return nil
}

func (d draftIn) writes() bool {
	return d.Solution != nil || d.FinalAnswer != nil || d.Code != nil || d.CodeLanguage != nil || d.Understanding != nil || d.Plan != nil
}
