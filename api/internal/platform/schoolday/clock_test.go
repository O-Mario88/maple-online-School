package schoolday

import (
	"io/fs"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"testing"
	"time"
)

func TestNowReadsKampalasClock(t *testing.T) {
	if _, offset := Now().Zone(); offset != 3*60*60 {
		t.Errorf("the clock is %d seconds from UTC, want three hours", offset)
	}
	if d := time.Since(Now()); d < 0 || d > time.Minute {
		t.Errorf("it is %v away from now", d)
	}
}

// A server runs in UTC. A time, day, month or year read straight from its clock is three hours behind the people using
// Maple: a message sent at 08:00 said 5:00 AM, and a teacher could not open the new year's tax statement until 03:00.
func TestNoDateOrTimeIsReadFromTheServersOwnClock(t *testing.T) {
	straight := regexp.MustCompile(`time\.Now\(\)\.(Year|Month|Day|Weekday|YearDay|Hour|Format)\(`)
	err := filepath.WalkDir("../..", func(path string, d fs.DirEntry, err error) error {
		if err != nil || d.IsDir() || !strings.HasSuffix(path, ".go") || strings.HasSuffix(path, "_test.go") {
			return err
		}
		src, err := os.ReadFile(path)
		if err != nil {
			return err
		}
		for i, line := range strings.Split(string(src), "\n") {
			if straight.MatchString(line) {
				t.Errorf("%s:%d reads the server's clock, use schoolday.Now(): %s", path, i+1, strings.TrimSpace(line))
			}
		}
		return nil
	})
	if err != nil {
		t.Fatal(err)
	}
}
