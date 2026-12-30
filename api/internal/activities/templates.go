package activities

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"slices"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

// A template is a teacher's own form kept to start another activity from. It is no activity: it is checked when an
// activity is written from it, and no learner or other teacher reads it.

const maxTemplates = 200

// Template is a kept form. Form is left out of the list.
type Template struct {
	ID        int64           `json:"id"`
	Title     string          `json:"title"`
	Kind      string          `json:"kind"`
	CreatedAt time.Time       `json:"created_at"`
	Form      json.RawMessage `json:"form,omitempty"`
}

// TemplateInput is a form to keep.
type TemplateInput struct {
	Title string          `json:"title"`
	Kind  string          `json:"kind"`
	Form  json.RawMessage `json:"form"`
}

func checkTemplate(in TemplateInput) (TemplateInput, error) {
	in.Title = strings.TrimSpace(in.Title)
	form, err := checkFormText(in.Form)
	switch {
	case err != nil:
		return in, err
	case in.Title == "" || len(in.Title) > maxTitle:
		return in, bad("Give the template a name of up to %d characters.", maxTitle)
	case !slices.Contains([]string{KindIntegration, KindProject, KindPractical}, in.Kind):
		return in, bad("Choose the kind of activity the template is for.")
	case form == nil:
		return in, bad("There is nothing in this activity to keep yet.")
	}
	in.Form = form
	return in, nil
}

// writesActivities refuses anyone who writes no activities: only a school's teachers and Maple's admins keep templates.
func (s *store) writesActivities(ctx context.Context, user identity.User) error {
	if user.Role == platformAdminRole {
		return nil
	}
	schools, err := teachingSchools(ctx, dbgen.New(s.pool), user.ID)
	if err != nil {
		return err
	}
	if len(schools) == 0 {
		return errForbidden
	}
	return nil
}

func (s *store) templates(ctx context.Context, user identity.User) ([]Template, error) {
	if err := s.writesActivities(ctx, user); err != nil {
		return nil, err
	}
	rows, err := dbgen.New(s.pool).ActivityTemplates(ctx, user.ID)
	if err != nil {
		return nil, fmt.Errorf("activity templates: %w", err)
	}
	out := make([]Template, 0, len(rows))
	for _, r := range rows {
		out = append(out, Template{ID: r.ID, Title: r.Title, Kind: r.Kind, CreatedAt: r.CreatedAt.Time})
	}
	return out, nil
}

func (s *store) template(ctx context.Context, user identity.User, id int64) (Template, error) {
	r, err := dbgen.New(s.pool).ActivityTemplate(ctx, dbgen.ActivityTemplateParams{ID: id, OwnerID: user.ID})
	if errors.Is(err, pgx.ErrNoRows) {
		return Template{}, errNotFound
	}
	if err != nil {
		return Template{}, fmt.Errorf("activity template: %w", err)
	}
	return Template{ID: r.ID, Title: r.Title, Kind: r.Kind, CreatedAt: r.CreatedAt.Time, Form: r.Form}, nil
}

func (s *store) addTemplate(ctx context.Context, user identity.User, in TemplateInput) (Template, error) {
	if err := s.writesActivities(ctx, user); err != nil {
		return Template{}, err
	}
	in, err := checkTemplate(in)
	if err != nil {
		return Template{}, err
	}
	q := dbgen.New(s.pool)
	if n, err := q.CountActivityTemplates(ctx, user.ID); err != nil {
		return Template{}, fmt.Errorf("count templates: %w", err)
	} else if n >= maxTemplates {
		return Template{}, bad("You have %d templates. Remove one you no longer use first.", maxTemplates)
	}
	r, err := q.AddActivityTemplate(ctx, dbgen.AddActivityTemplateParams{OwnerID: user.ID, Title: in.Title, Kind: in.Kind, Form: in.Form})
	if err != nil {
		return Template{}, fmt.Errorf("add template: %w", err)
	}
	return Template{ID: r.ID, Title: r.Title, Kind: r.Kind, CreatedAt: r.CreatedAt.Time, Form: r.Form}, nil
}

func (s *store) removeTemplate(ctx context.Context, user identity.User, id int64) error {
	n, err := dbgen.New(s.pool).RemoveActivityTemplate(ctx, dbgen.RemoveActivityTemplateParams{ID: id, OwnerID: user.ID})
	if err != nil {
		return fmt.Errorf("remove template: %w", err)
	}
	if n == 0 {
		return errNotFound
	}
	return nil
}

func (s *Service) templates(w http.ResponseWriter, r *http.Request) {
	out, err := s.store.templates(r.Context(), identity.UserFrom(r.Context()))
	write(w, http.StatusOK, map[string]any{"results": out}, err)
}

func (s *Service) template(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(r, "id")
	if !ok {
		notFound(w)
		return
	}
	out, err := s.store.template(r.Context(), identity.UserFrom(r.Context()), id)
	write(w, http.StatusOK, out, err)
}

func (s *Service) addTemplate(w http.ResponseWriter, r *http.Request) {
	var in TemplateInput
	if err := httpx.DecodeJSON(r, &in); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Send the template's name, kind and form.")
		return
	}
	out, err := s.store.addTemplate(r.Context(), identity.UserFrom(r.Context()), in)
	write(w, http.StatusCreated, out, err)
}

func (s *Service) removeTemplate(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(r, "id")
	if !ok {
		notFound(w)
		return
	}
	err := s.store.removeTemplate(r.Context(), identity.UserFrom(r.Context()), id)
	write(w, http.StatusOK, map[string]bool{"removed": true}, err)
}
