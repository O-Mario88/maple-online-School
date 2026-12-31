package practice

import (
	"encoding/json"
	"fmt"
	"maps"
	"strconv"
	"strings"
	"unicode/utf8"
)

// Written answers. A question of kind "written" is answered in the learner's own words and marked line by line against
// its guide: by the learner's teacher where the paper was set, or by the learner, once they have answered, in practice.

const (
	kindChoice  = "choice"
	kindWritten = "written"
	// maxWritten is how much a learner may write for one question, in characters.
	maxWritten  = 10_000
	tooLongSays = "That answer is too long. Keep it under 10,000 characters."
)

func tooLong(text string) bool { return utf8.RuneCountInString(text) > maxWritten }

func blank(text string) bool { return strings.TrimSpace(text) == "" }

// checkWritten checks what was written against the paper, and leaves out the questions left blank.
func checkWritten(p Paper, written map[string]string) (map[string]string, error) {
	out := make(map[string]string, len(written))
	for key, text := range written {
		n, err := strconv.Atoi(key)
		q, found := questionNumbered(p, n)
		if err != nil || !found || q.Kind != kindWritten {
			return nil, fmt.Errorf("question %q is not answered in writing on this paper", key)
		}
		if tooLong(text) {
			return nil, fmt.Errorf("question %d: %s", n, tooLongSays)
		}
		if !blank(text) {
			out[key] = text
		}
	}
	return out, nil
}

// with is the sitting's answers and the one just given; an empty written one takes the answer back.
func with(s sitting, in answerIn) (map[string]int, map[string]string) {
	answers, written := maps.Clone(s.answers), maps.Clone(s.written)
	key := strconv.Itoa(in.N)
	switch {
	case in.Option != nil:
		answers[key] = *in.Option
	case blank(*in.Text):
		delete(written, key)
	default:
		written[key] = *in.Text
	}
	return answers, written
}

// keysOf is the numbers of the questions answered, either way.
func keysOf(answers map[string]int, written map[string]string) []string {
	out := make([]string, 0, len(answers)+len(written))
	for key := range answers {
		out = append(out, key)
	}
	for key := range written {
		out = append(out, key)
	}
	return out
}

func encode(answers map[string]int, written map[string]string) (chosen, words []byte, err error) {
	if chosen, err = json.Marshal(sheet(answers)); err != nil {
		return nil, nil, fmt.Errorf("encode the answers: %w", err)
	}
	if words, err = json.Marshal(sheet(written)); err != nil {
		return nil, nil, fmt.Errorf("encode the written answers: %w", err)
	}
	return chosen, words, nil
}
