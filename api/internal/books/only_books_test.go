package books

import (
	"io/fs"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"testing"
)

// recordsPaid matches SQL that says Maple was paid, or that a plan is paid until a day.
var recordsPaid = regexp.MustCompile(`(?is)insert\s+into\s+maple_payments\b|(?:insert\s+into|update)\s+access_subscriptions\b[^` + "`" + `]*\bpaid_until\s*(?:=|,|\))`)

// A plan counts as paid, and Maple as having received the money, only here, once a provider's signed confirmation
// arrives. A learner once had a year of Premium from a route elsewhere that recorded a payment nobody had asked for.
func TestOnlyTheBooksSayThatAPlanIsPaid(t *testing.T) {
	err := filepath.WalkDir("..", func(path string, d fs.DirEntry, err error) error {
		if err != nil {
			return err
		}
		if d.IsDir() && (d.Name() == "books" || d.Name() == "dbgen" || d.Name() == "testkit") {
			return filepath.SkipDir
		}
		if d.IsDir() || !strings.HasSuffix(path, ".go") || strings.HasSuffix(path, "_test.go") {
			return nil
		}
		source, err := os.ReadFile(path)
		if err != nil {
			return err
		}
		if found := recordsPaid.Find(source); found != nil {
			t.Errorf("%s records a payment to Maple itself: %.90q", path, found)
		}
		return nil
	})
	if err != nil {
		t.Fatal(err)
	}
}
