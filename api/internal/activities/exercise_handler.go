package activities

import (
	"context"
	"net/http"
	"strconv"

	"github.com/go-chi/chi/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
)

// ExercisesFor is the subject's exercises the learner may see.
func (s *Service) ExercisesFor(ctx context.Context, p Place) ([]ExerciseSummary, error) {
	return s.store.exercisesFor(ctx, p, nil)
}

// ExercisesOnTopic is the subject's exercises on one topic that the learner may see.
func (s *Service) ExercisesOnTopic(ctx context.Context, p Place, topic int64) ([]ExerciseSummary, error) {
	return s.store.exercisesFor(ctx, p, &topic)
}

// mountExerciseStaff registers the routes teachers and platform admins use to write exercises.
func (s *Service) mountExerciseStaff(r chi.Router) {
	base := staffPrefix + "exercises/"
	r.Get(base, func(w http.ResponseWriter, r *http.Request) {
		out, err := s.store.listExercises(r.Context(), identity.UserFrom(r.Context()))
		write(w, http.StatusOK, map[string]any{"results": out}, err)
	})
	r.Post(base, func(w http.ResponseWriter, r *http.Request) {
		in, err := decodeExercise(r)
		if err != nil {
			write(w, http.StatusBadRequest, nil, err)
			return
		}
		out, err := s.store.createExercise(r.Context(), identity.UserFrom(r.Context()), in)
		write(w, http.StatusCreated, out, err)
	})
	r.Get(base+"places/", func(w http.ResponseWriter, r *http.Request) {
		level, okLevel := queryID(r, "class_level_id")
		subject, okSubject := queryID(r, "subject_id")
		if !okLevel || !okSubject {
			write(w, http.StatusBadRequest, nil, bad("Choose the class and subject."))
			return
		}
		out, err := s.store.exercisePlaces(r.Context(), identity.UserFrom(r.Context()), level, subject)
		write(w, http.StatusOK, out, err)
	})
	r.Get(base+"{id}/", s.staffExercise(func(r *http.Request, user identity.User, id int64) (any, error) {
		return s.store.getExercise(r.Context(), user, id)
	}))
	r.Put(base+"{id}/", s.staffExercise(func(r *http.Request, user identity.User, id int64) (any, error) {
		in, err := decodeExercise(r)
		if err != nil {
			return nil, err
		}
		return s.store.replaceExercise(r.Context(), user, id, in)
	}))
	r.Put(base+"{id}/outcomes/", s.staffExercise(func(r *http.Request, user identity.User, id int64) (any, error) {
		var in OutcomesInput
		if err := httpx.DecodeJSON(r, &in); err != nil {
			return nil, bad("Send the exercise's outcome and each question's.")
		}
		return s.store.confirmOutcomes(r.Context(), user, id, in)
	}))
	r.Post(base+"{id}/archive/", s.staffExercise(func(r *http.Request, user identity.User, id int64) (any, error) {
		return s.store.archiveExercise(r.Context(), user, id)
	}))
}

// queryID is an id the address names after "?".
func queryID(r *http.Request, name string) (int64, bool) {
	id, err := strconv.ParseInt(r.URL.Query().Get(name), 10, 64)
	return id, err == nil && id > 0
}

// mountExerciseLearner registers the learner's exercise routes under prefix, a subject's address ending in "/".
func (s *Service) mountExerciseLearner(r chi.Router, prefix string, resolve Resolve) {
	base := prefix + "exercises/{exercise}/"
	r.Get(base, s.learnerExercise(resolve, func(r *http.Request, p Place, id int64) (any, error) { return s.store.practice(r.Context(), p, id) }))
	r.Post(base+"attempts/", s.learnerExercise(resolve, func(r *http.Request, p Place, id int64) (any, error) {
		var in struct {
			Answers map[string]Answer `json:"answers"`
		}
		if err := httpx.DecodeJSON(r, &in); err != nil {
			return nil, bad("Send an answer to each question.")
		}
		return s.store.tryExercise(r.Context(), p, id, in.Answers)
	}))
	r.Put(base+"attempts/latest/self-check/", s.learnerExercise(resolve, func(r *http.Request, p Place, id int64) (any, error) {
		var in struct {
			Checks map[string]string `json:"checks"`
		}
		if err := httpx.DecodeJSON(r, &in); err != nil {
			return nil, bad("Say how close each written answer came to the model answer.")
		}
		return s.store.selfCheck(r.Context(), p, id, in.Checks)
	}))
	r.Put(base+"attempts/latest/thought/", s.learnerExercise(resolve, func(r *http.Request, p Place, id int64) (any, error) {
		var in struct {
			Thought string `json:"thought"`
		}
		if err := httpx.DecodeJSON(r, &in); err != nil {
			return nil, bad("Send what you think about the question.")
		}
		return s.store.saveThought(r.Context(), p, id, in.Thought)
	}))
}

func (s *Service) staffExercise(fn func(*http.Request, identity.User, int64) (any, error)) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		id, ok := pathID(r, "id")
		if !ok {
			notFound(w)
			return
		}
		out, err := fn(r, identity.UserFrom(r.Context()), id)
		write(w, http.StatusOK, out, err)
	}
}

func (s *Service) learnerExercise(resolve Resolve, fn func(*http.Request, Place, int64) (any, error)) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		id, ok := pathID(r, "exercise")
		if !ok {
			notFound(w)
			return
		}
		p, ok := resolve(w, r)
		if !ok {
			return
		}
		out, err := fn(r, p, id)
		write(w, http.StatusOK, out, err)
	}
}

// decodeExercise reads and cleans an exercise.
func decodeExercise(r *http.Request) (ExerciseInput, error) {
	var in ExerciseInput
	if err := httpx.DecodeJSON(r, &in); err != nil {
		return in, bad("Send the exercise's title, class, subject, topic, difficulty and questions.")
	}
	return CheckExercise(in)
}
