package main

import (
	"net/http"
	"testing"

	"github.com/go-chi/chi/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/account"
	"github.com/O-Mario88/maple-online-School/api/internal/library"
	"github.com/O-Mario88/maple-online-School/api/internal/subjects"
	"github.com/O-Mario88/maple-online-School/api/internal/testkit"
)

// The Projects page and the subjects' project list are two answers, so they need two addresses: mounted
// together, as the API mounts them, each must still answer with its own shape.
func TestLearnerProjectsPageAndSubjectProjectsKeepTheirOwnAddresses(t *testing.T) {
	w := testkit.New(t)
	r := chi.NewRouter()
	r.Group(account.NewHandler(w.Pool, w.Auth.RequireUser).Mount)
	r.Group(subjects.NewHandler(w.Pool, library.NewPostgresStore(w.Pool), w.Auth.RequireUser).Mount)
	w.Router = r
	learner := w.Person("student", "", 0)

	code, body := w.Call(learner, http.MethodGet, "/api/v1/learner/project-board/", nil)
	if _, ok := body["projects"].([]any); code != http.StatusOK || !ok {
		t.Fatalf("Projects page = %d %v, want 200 with projects", code, body)
	}
	code, body = w.Call(learner, http.MethodGet, "/api/v1/learner/projects/", nil)
	if _, ok := body["results"].([]any); code != http.StatusOK || !ok {
		t.Fatalf("subject projects = %d %v, want 200 with results", code, body)
	}
}
