package schoolterm

import (
	"fmt"
	"time"

	"github.com/O-Mario88/maple-online-School/api/internal/platform/schoolday"
)

const monthsATerm = 4

// Usual is the term most schools are in on a day: three a year, of four months each with its holiday. It stands in only
// where no school says its own.
func Usual(now time.Time) string {
	return fmt.Sprintf("Term %d", (int(now.In(schoolday.Zone).Month())-1)/monthsATerm+1)
}
