package activities

import (
	"context"
	"errors"
	"log/slog"
	"net/http"
	"strconv"
	"strings"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/markassist"
)

const staffPrefix = "/api/v1/activities/"

// Service serves activities: staff routes of their own, and a learner's routes under the Subject Library, which
// first checks that the subject is the learner's.
type Service struct {
	store *store
	// talkLimit holds one person to DiscussionPosts messages in DiscussionWindow, across every discussion they
	// write in, as a learner or as a class's teacher.
	talkLimit func(http.Handler) http.Handler
	// askLimit holds one teacher to AssistAsks requests for a marking suggestion in AssistWindow.
	askLimit func(http.Handler) http.Handler
}

// WithPhotos gives the service links to people's pictures, for the teacher on a learner's activity page.
func (s *Service) WithPhotos(links PhotoLinks) *Service {
	s.store.photos = links
	return s
}

// WithAssistant lets teachers ask for marking suggestions. Without one the page marks as before.
func (s *Service) WithAssistant(a *markassist.Assistant) *Service {
	s.store.assistant = a
	return s
}

// WithSquadChat opens (or keeps closed) writing in a study squad's discussion of an activity. It starts closed, as
// a squad's own chat does: children write to each other there, so it opens only where the people who look after a
// squad can read it. A learner still reads what their teacher wrote.
func (s *Service) WithSquadChat(open bool) *Service {
	s.store.squadChat = open
	return s
}

// New wires the service to the database.
func New(pool *pgxpool.Pool) *Service {
	return &Service{store: &store{pool: pool}, talkLimit: httpx.RateLimitBy(DiscussionPosts, DiscussionWindow, writer),
		askLimit: httpx.RateLimitBy(AssistAsks, AssistWindow, writer)}
}

// writer is who a discussion's limit counts by: the signed-in person, so learners who share a school's connection
// are not counted as one.
func writer(r *http.Request) string {
	return strconv.FormatInt(identity.UserFrom(r.Context()).ID, 10)
}

// Resolve answers a learner's request for one of their subjects, or has answered it (404) when it is not theirs.
type Resolve func(w http.ResponseWriter, r *http.Request) (Place, bool)

// ForSubject is the subject's Activities of Integration the learner may see.
func (s *Service) ForSubject(ctx context.Context, p Place) ([]Summary, error) {
	return s.store.forSubject(ctx, p, KindIntegration)
}

// PracticalsFor is the subject's practicals the learner may see.
func (s *Service) PracticalsFor(ctx context.Context, p Place) ([]Summary, error) {
	return s.store.forSubject(ctx, p, KindPractical)
}

// MountStaff registers the routes teachers and platform admins use. r already requires a signed-in person.
func (s *Service) MountStaff(r chi.Router) {
	r.Get(staffPrefix, s.list)
	r.Post(staffPrefix, s.create)
	r.Get(staffPrefix+"attempts/", s.waiting)
	r.Get(staffPrefix+"attempts/{id}/", s.attempt)
	r.Get(staffPrefix+"attempts/{id}/files/{file}/", s.staffFile)
	r.Post(staffPrefix+"attempts/{id}/assessment/", s.assess)
	r.Post(staffPrefix+"attempts/{id}/assessment/correction/", s.correct)
	r.With(s.askLimit).Post(staffPrefix+"attempts/{id}/suggestion/", s.suggest)
	r.Put(staffPrefix+"attempts/{id}/working/", s.markLine)
	r.Post(staffPrefix+"attempts/{id}/working/comments/", s.commentLine)
	r.Get(staffPrefix+"attempts/{id}/follow-ups/tasks/", s.followUpTasks)
	r.Get(staffPrefix+"attempts/{id}/independence/", s.independence)
	r.Post(staffPrefix+"attempts/{id}/follow-ups/", s.scheduleFollowUp)
	r.Post(staffPrefix+"follow-ups/{id}/cancel/", s.cancelFollowUp)
	r.Post(staffPrefix+"follow-ups/{id}/reschedule/", s.rescheduleFollowUp)
	r.Post(staffPrefix+"follow-ups/{id}/decision/", s.decideFollowUp)
	r.Get(staffPrefix+"attempts/{id}/follow-up-plan/", s.plan)
	r.Put(staffPrefix+"attempts/{id}/follow-up-plan/", s.savePlan)
	r.Post(staffPrefix+"attempts/{id}/follow-up-plan/schedule/", s.schedulePlan)
	r.Post(staffPrefix+"follow-up-plans/{id}/cancel/", s.cancelPlan)
	r.Post(staffPrefix+"follow-up-plans/{id}/reschedule/", s.reschedulePlan)
	r.Get(staffPrefix+"templates/", s.templates)
	r.Post(staffPrefix+"templates/", s.addTemplate)
	r.Get(staffPrefix+"templates/{id}/", s.template)
	r.Delete(staffPrefix+"templates/{id}/", s.removeTemplate)
	r.Get(staffPrefix+"form/classes/", s.formClasses)
	r.Get(staffPrefix+"form/classes/{id}/", s.formChoices)
	r.Get(staffPrefix+"{id}/", s.get)
	r.Put(staffPrefix+"{id}/", s.replace)
	r.Post(staffPrefix+"{id}/archive/", s.archive)
	r.Post(staffPrefix+"{id}/set/", s.setProject)
	r.Get(staffPrefix+"{id}/submissions/", s.classQueue)
	r.Put(staffPrefix+"{id}/follow-up-rule/", s.setFollowUpRule)
	r.Get(staffPrefix+"{id}/follow-up-candidates/", s.candidates)
	r.Post(staffPrefix+"{id}/follow-up-candidates/", s.confirmFollowUps)
	r.Get(staffPrefix+"{id}/guidance/", s.guidance)
	r.Post(staffPrefix+"{id}/guidance/", s.publishGuidance)
	r.With(s.talkLimit).Post(staffPrefix+"{id}/discussions/{squad}/messages/", s.teacherSays)
	r.Get(followUpDaysPath, s.followUpDays)
	s.mountProjectStaff(r)
	s.mountExerciseStaff(r)
}

// MountLearner registers the learner's activity and project routes under prefix (a subject's address ending in "/"); resolve checks the
// subject is theirs.
func (s *Service) MountLearner(r chi.Router, prefix string, resolve Resolve) {
	base := prefix + "activities/{activity}/"
	r.Get(base, s.learner(resolve, func(r *http.Request, p Place, id int64) (any, error) { return s.store.open(r.Context(), p, id) }))
	r.Post(base+"attempt/", s.learner(resolve, func(r *http.Request, p Place, id int64) (any, error) { return s.store.start(r.Context(), p, id) }))
	r.Put(base+"attempt/", s.learner(resolve, func(r *http.Request, p Place, id int64) (any, error) {
		var in AttemptInput
		if err := httpx.DecodeJSON(r, &in); err != nil {
			return nil, bad("Send your plan, response, evidence and your view of each criterion.")
		}
		read, err := readRevision(r)
		if err != nil {
			return nil, err
		}
		return s.store.save(r.Context(), p, id, in, read)
	}))
	r.Post(base+"attempt/submit/", s.learner(resolve, func(r *http.Request, p Place, id int64) (any, error) { return s.store.submit(r.Context(), p, id) }))
	r.Put(base+"attempt/second-part/", s.learner(resolve, func(r *http.Request, p Place, id int64) (any, error) {
		var in struct {
			Response string `json:"response"`
			// Answers is one answer for each question of a second part that asks questions; left out otherwise.
			Answers []PartAnswer `json:"answers"`
		}
		if err := httpx.DecodeJSON(r, &in); err != nil {
			return nil, bad("Send your answer to the second part.")
		}
		read, err := readRevision(r)
		if err != nil {
			return nil, err
		}
		return s.store.saveSecondPart(r.Context(), p, id, in.Response, in.Answers, read)
	}))
	r.Post(base+"attempt/second-part/submit/", s.learner(resolve, func(r *http.Request, p Place, id int64) (any, error) {
		return s.store.submitSecondPart(r.Context(), p, id)
	}))
	r.Put(base+"attempt/reflection/", s.learner(resolve, func(r *http.Request, p Place, id int64) (any, error) {
		var in struct {
			Reflection string `json:"reflection"`
		}
		if err := httpx.DecodeJSON(r, &in); err != nil {
			return nil, bad("Send your reflection.")
		}
		return s.store.reflect(r.Context(), p, id, in.Reflection)
	}))
	r.Get(base+"discussion/", s.learner(resolve, func(r *http.Request, p Place, id int64) (any, error) {
		return s.store.discussion(r.Context(), p, id)
	}))
	r.With(s.talkLimit).Post(base+"discussion/messages/", s.learnerDoes(http.StatusCreated, resolve, func(r *http.Request, p Place, id int64) (any, error) {
		var in MessageInput
		if err := httpx.DecodeJSON(r, &in); err != nil {
			return nil, bad("Send your message.")
		}
		return s.store.say(r.Context(), p, id, in)
	}))
	s.mountLearnerFiles(r, base, resolve)
	r.Get(prefix+"follow-ups/", s.learnerFollowUps(resolve))
	s.mountProjectLearner(r, prefix, resolve)
	s.mountExerciseLearner(r, prefix, resolve)
}

// readRevision reads the revision of their work a device last read from If-Match: 4, "4" or W/"4", as the saved
// menus take it. No header is a client that sends none, which saves as it always did; an unreadable one is refused.
func readRevision(r *http.Request) (*int32, error) {
	raw := strings.TrimSpace(r.Header.Get("If-Match"))
	if raw == "" {
		return nil, nil
	}
	rev, err := strconv.ParseInt(strings.Trim(strings.TrimPrefix(raw, "W/"), `"`), 10, 32)
	if err != nil || rev < 0 {
		return nil, errBadRevision
	}
	read := int32(rev)
	return &read, nil
}

func (s *Service) learner(resolve Resolve, fn func(*http.Request, Place, int64) (any, error)) http.HandlerFunc {
	return s.learnerDoes(http.StatusOK, resolve, fn)
}

// learnerDoes answers a learner's request on one of their activities with status when fn succeeds.
func (s *Service) learnerDoes(status int, resolve Resolve, fn func(*http.Request, Place, int64) (any, error)) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		id, ok := pathID(r, "activity")
		if !ok {
			notFound(w)
			return
		}
		p, ok := resolve(w, r)
		if !ok {
			return
		}
		out, err := fn(r, p, id)
		write(w, status, out, err)
	}
}

// teacherSays takes the class teacher's message in a squad's discussion of an activity.
func (s *Service) teacherSays(w http.ResponseWriter, r *http.Request) {
	activity, ok := pathID(r, "id")
	squad, ok2 := pathID(r, "squad")
	if !ok || !ok2 {
		notFound(w)
		return
	}
	var in StaffMessageInput
	if err := httpx.DecodeJSON(r, &in); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Send the message's text.")
		return
	}
	out, err := s.store.teacherSays(r.Context(), identity.UserFrom(r.Context()), activity, squad, in)
	write(w, http.StatusCreated, out, err)
}

func pathID(r *http.Request, name string) (int64, bool) {
	id, err := strconv.ParseInt(chi.URLParam(r, name), 10, 64)
	return id, err == nil && id > 0
}

func (s *Service) list(w http.ResponseWriter, r *http.Request) {
	out, err := s.store.list(r.Context(), identity.UserFrom(r.Context()))
	write(w, http.StatusOK, map[string]any{"results": out}, err)
}

func (s *Service) create(w http.ResponseWriter, r *http.Request) {
	in, ok := decodeActivity(w, r)
	if !ok {
		return
	}
	out, err := s.store.create(r.Context(), identity.UserFrom(r.Context()), in)
	write(w, http.StatusCreated, out, err)
}

func (s *Service) get(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(r, "id")
	if !ok {
		notFound(w)
		return
	}
	out, err := s.store.get(r.Context(), identity.UserFrom(r.Context()), id)
	write(w, http.StatusOK, out, err)
}

func (s *Service) replace(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(r, "id")
	if !ok {
		notFound(w)
		return
	}
	in, ok := decodeActivity(w, r)
	if !ok {
		return
	}
	out, err := s.store.replace(r.Context(), identity.UserFrom(r.Context()), id, in)
	write(w, http.StatusOK, out, err)
}

func (s *Service) archive(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(r, "id")
	if !ok {
		notFound(w)
		return
	}
	out, err := s.store.archive(r.Context(), identity.UserFrom(r.Context()), id)
	write(w, http.StatusOK, out, err)
}

func (s *Service) waiting(w http.ResponseWriter, r *http.Request) {
	out, err := s.store.waiting(r.Context(), identity.UserFrom(r.Context()))
	write(w, http.StatusOK, map[string]any{"results": out}, err)
}

func (s *Service) attempt(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(r, "id")
	if !ok {
		notFound(w)
		return
	}
	out, err := s.store.attempt(r.Context(), identity.UserFrom(r.Context()), id)
	write(w, http.StatusOK, out, err)
}

func (s *Service) assess(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(r, "id")
	if !ok {
		notFound(w)
		return
	}
	var in AssessmentInput
	if err := httpx.DecodeJSON(r, &in); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Send the outcome, feedback and a level for each criterion.")
		return
	}
	out, err := s.store.assess(r.Context(), identity.UserFrom(r.Context()), id, in)
	write(w, http.StatusCreated, out, err)
}

// decodeActivity reads and cleans an activity; it has answered when ok is false.
func decodeActivity(w http.ResponseWriter, r *http.Request) (ActivityInput, bool) {
	var in ActivityInput
	if err := httpx.DecodeJSON(r, &in); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Send the activity's title, class, subject and the rest of its fields.")
		return in, false
	}
	in, err := CheckActivity(in)
	if err != nil {
		write(w, http.StatusBadRequest, nil, err)
		return in, false
	}
	return in, true
}

func notFound(w http.ResponseWriter) {
	httpx.WriteError(w, http.StatusNotFound, "not_found", "That activity isn't here, or isn't yours to open.")
}

// write sends v with status, or the error's response.
func write(w http.ResponseWriter, status int, v any, err error) {
	var refused ErrBad
	var turned turnedDown
	switch {
	case errors.As(err, &refused):
		httpx.WriteError(w, http.StatusBadRequest, "invalid", refused.Msg)
	case errors.As(err, &turned):
		httpx.WriteError(w, turned.status, turned.code, turned.msg)
	case errors.Is(err, errNotFound):
		notFound(w)
	case errors.Is(err, errTeammateWrote):
		httpx.WriteError(w, http.StatusPreconditionFailed, "stale_revision", "This was changed since you opened it. Read what is there now, then save again.")
	case errors.Is(err, errStale):
		httpx.WriteError(w, http.StatusPreconditionFailed, "stale_revision", "You changed this work on another device. Reload it, then save again.")
	case errors.Is(err, errHeld):
		httpx.WriteError(w, http.StatusConflict, "follow_up_in_progress", "You're doing a follow-up task on this work. It opens again when you hand the task in.")
	case errors.Is(err, errBadRevision):
		httpx.WriteError(w, http.StatusBadRequest, "revision_required", "Send the revision you last read in If-Match.")
	case errors.Is(err, errForbidden):
		httpx.WriteError(w, http.StatusForbidden, "forbidden", "Only a school's teachers and Maple's platform admins write activities.")
	case err != nil:
		slog.Error("activities", "err", err)
		httpx.WriteError(w, http.StatusInternalServerError, "server_error", "Something went wrong. Please try again.")
	default:
		httpx.WriteJSON(w, status, v)
	}
}
