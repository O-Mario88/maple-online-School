// Package learnerscope says which of a learner's two kinds of work a request is for: their school work, or their own
// study. The app names it in the X-Maple-School header, "school" or "personal"; without it a request covers both, as
// before. Both are the learner's own, so the choice only narrows what a list shows and never opens anything.
package learnerscope

import (
	"context"
	"net/http"

	"github.com/O-Mario88/maple-online-School/api/internal/identity"
)

// Header names the work a request is for; teachers' requests name their workspace in the same one.
const Header = "X-Maple-School"

// Scope is the work a request covers.
type Scope int

const (
	// Both is a request that names neither.
	Both Scope = iota
	// School is the work of the learner's schools.
	School
	// Own is what the learner studies by themselves.
	Own
)

const learnerRole = "student"

type key struct{}

// Selected keeps the work a signed-in learner's request names, for handlers further down. It follows requireUser;
// anybody else's header, such as a teacher's reading a learner's progress, says nothing here.
func Selected(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		scope := Both
		if identity.UserFrom(r.Context()).Role == learnerRole {
			scope = named(r.Header.Get(Header))
		}
		next.ServeHTTP(w, r.WithContext(context.WithValue(r.Context(), key{}, scope)))
	})
}

func named(value string) Scope {
	switch value {
	case "school":
		return School
	case "personal":
		return Own
	default:
		return Both
	}
}

// From is the work the request covers.
func From(ctx context.Context) Scope {
	s, _ := ctx.Value(key{}).(Scope)
	return s
}
