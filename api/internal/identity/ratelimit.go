package identity

import (
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
)

const (
	signInWindow = time.Minute
	// Wrong passwords for one person from one connection, and for everyone from one connection. A school's people share
	// a connection, so only what goes wrong counts: a whole class can sign in at the start of a lesson.
	guessesAPerson     = 10
	guessesAConnection = 100
	// Every sign-in from one connection, right or wrong, because checking a password is slow on purpose.
	signInsAConnection = 600
)

// RateLimit allows each signed-in person limit requests per window. It goes after RequireUser. Counting by address
// would count a whole school as one person.
func RateLimit(limit int, window time.Duration) func(http.Handler) http.Handler {
	return httpx.RateLimitBy(limit, window, func(r *http.Request) string {
		return strconv.FormatInt(UserFrom(r.Context()).ID, 10)
	})
}

// guesses counts wrong passwords, by person and by connection.
type guesses struct {
	person, connection *httpx.Tries
}

func newGuesses() guesses {
	return guesses{person: httpx.NewTries(guessesAPerson, signInWindow), connection: httpx.NewTries(guessesAConnection, signInWindow)}
}

// take uses a try for this person from this address, or reports that none are left. right gives it back.
func (g guesses) take(ip, email string) (right func(), ok bool) {
	person := ip + " " + strings.ToLower(email)
	if !g.person.Take(person) {
		return nil, false
	}
	if !g.connection.Take(ip) {
		g.person.GiveBack(person)
		return nil, false
	}
	return func() {
		g.person.GiveBack(person)
		g.connection.GiveBack(ip)
	}, true
}
